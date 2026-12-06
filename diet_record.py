#!/usr/bin/env python3
"""Serve the Diet Record interface and its single-user SQLite store."""
import argparse
import base64
import getpass
import hmac
import json
import secrets
import socket
import sqlite3
import sys
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "dist" if (ROOT / "dist").is_dir() else ROOT.parent / "dist"
MAX_BODY = 16 * 1024 * 1024


def read_store(database):
    with sqlite3.connect(database, timeout=5) as connection:
        row = connection.execute("SELECT rev, body FROM records WHERE id=1").fetchone()
    return {"revision": row[0], "state": json.loads(row[1])} if row else {"revision": 0, "state": None}


def write_store(database, expected, state):
    body = json.dumps(state, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    with sqlite3.connect(database, timeout=5) as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute("SELECT rev FROM records WHERE id=1").fetchone()
        existing = row[0] if row else 0
        if expected != existing:
            return None
        revision = existing + 1
        connection.execute(
            "INSERT INTO records(id, rev, body) VALUES(1, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET rev=excluded.rev, body=excluded.body",
            (revision, body),
        )
    return revision


def lan_password(data_dir, rotate=False):
    path = data_dir / "lan-password"
    if not rotate:
        try:
            existing = path.read_text(encoding="utf-8").strip()
            if 4 <= len(existing) <= 200:
                return existing
        except OSError:
            pass
    password = secrets.token_urlsafe(12)
    path.write_text(password + "\n", encoding="utf-8")
    try:
        path.chmod(0o600)
    except OSError:
        pass
    return password


def lan_username(data_dir):
    path = data_dir / "lan-username"
    try:
        name = path.read_text(encoding="utf-8").strip()
        if 1 <= len(name) <= 64 and ":" not in name:
            return name
    except OSError:
        pass
    return "diet"


def save_auth(data_dir, username, password):
    for name, value in (("lan-username", username), ("lan-password", password)):
        path = data_dir / name
        path.write_text(value + "\n", encoding="utf-8")
        try:
            path.chmod(0o600)
        except OSError:
            pass


def allowed_host_set(port, address, extra):
    hosts = set()
    bases = ["localhost", "127.0.0.1"]
    if address:
        bases.append(address)
    bases.extend(extra)
    for base in bases:
        base = base.strip().lower()
        if "://" in base:
            base = urlsplit(base).netloc
        if not base:
            continue
        hosts.update({base, f"{base}:{port}", f"{base}:443"})
    return hosts


def valid_state(state):
    if not isinstance(state, dict):
        return False
    return (isinstance(state.get("settings"), dict)
            and isinstance(state.get("days"), dict)
            and all(isinstance(state.get(key), list)
                    for key in ("foods", "venues", "entries", "templates", "categories")))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, database, data_dir, auth_required, allowed_hosts, **kwargs):
        self.database = database
        self.data_dir = data_dir
        self.auth_required = auth_required
        self.allowed_hosts = allowed_hosts
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def allowed(self):
        if self.headers.get("Host", "").lower() not in self.allowed_hosts:
            self.send_error(400, "Unrecognized host")
            return False
        expected = None
        if self.auth_required:
            credentials = (lan_username(self.data_dir) + ":" + lan_password(self.data_dir)).encode("utf-8")
            expected = base64.b64encode(credentials).decode("ascii")
        received = self.headers.get("Authorization", "")
        if expected is not None and not hmac.compare_digest(received, "Basic " + expected):
            self.send_response(401)
            self.send_header("WWW-Authenticate", 'Basic realm="Diet Record"')
            self.send_header("Content-Length", "0")
            self.end_headers()
            return False
        return True

    def send_bytes(self, payload, mime, code=200):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def send_json(self, value, code=200):
        self.send_bytes(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode(), "application/json; charset=utf-8", code)

    def serve_read(self):
        if not self.allowed():
            return
        path = urlsplit(self.path).path
        if path == "/api/state":
            try:
                self.send_json(read_store(self.database))
            except sqlite3.Error:
                self.send_json({"error": "store_unavailable"}, 503)
        elif path in ("/", "/index.html"):
            html = (STATIC / "index.html").read_bytes()
            html = html.replace(b'<html lang="zh-CN">', b'<html lang="zh-CN" data-local-backend="sqlite">', 1)
            self.send_bytes(html, "text/html; charset=utf-8")
        elif self.command == "HEAD":
            super().do_HEAD()
        else:
            super().do_GET()

    do_GET = serve_read
    do_HEAD = serve_read

    def do_PUT(self):
        if not self.allowed():
            return
        if urlsplit(self.path).path != "/api/state":
            self.send_error(404)
            return
        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc.lower() != self.headers.get("Host", "").lower():
            self.send_json({"error": "origin_mismatch"}, 403)
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json({"error": "expected_json"}, 415)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                self.send_json({"error": "invalid_length"}, 413)
                return
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict) or type(data.get("revision")) is not int or not valid_state(data.get("state")):
                raise ValueError("invalid record")
            revision = write_store(self.database, data["revision"], data["state"])
        except (ValueError, TypeError, UnicodeError, RecursionError):
            self.send_json({"error": "invalid_record"}, 400)
            return
        except sqlite3.Error:
            self.send_json({"error": "store_unavailable"}, 503)
            return
        if revision is None:
            self.send_json({"error": "revision_conflict"}, 409)
        else:
            self.send_json({"revision": revision})


def lan_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as connection:
        connection.connect(("192.0.2.1", 9))
        return connection.getsockname()[0]


def main():
    parser = argparse.ArgumentParser(description="饮食记录本地服务")
    parser.add_argument("--port", type=int, default=8784)
    parser.add_argument("--open", action="store_true", help="启动后打开浏览器")
    parser.add_argument("--lan", action="store_true", help="同一可信局域网内允许手机访问")
    parser.add_argument("--host", action="append", default=[], metavar="HOST",
                        help="额外允许的主机名，用于 Tailscale 等远程访问（可重复）")
    parser.add_argument("--new-password", action="store_true", help="重新生成访问密码")
    parser.add_argument("--set-auth", action="store_true", help="修改手机访问的用户名和密码")
    parser.add_argument("--data-dir", type=Path, default=Path.home() / "Library" / "Application Support" / "DietRecord")
    args = parser.parse_args()
    args.data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    if args.set_auth:
        current = lan_username(args.data_dir)
        username = input(f"用户名（回车保留 {current}）：").strip() or current
        if not 1 <= len(username) <= 64 or ":" in username or not all(33 <= ord(c) <= 126 for c in username):
            parser.error("用户名需为 1–64 个英文字符，且不能包含冒号。")
        password = getpass.getpass("新密码（至少 4 位）：")
        confirm = getpass.getpass("再输一次：")
        if password != confirm:
            parser.error("两次输入的密码不一致。")
        if not 4 <= len(password) <= 200 or not all(33 <= ord(c) <= 126 for c in password):
            parser.error("密码需为 4–200 个英文字符，不能包含空格。")
        save_auth(args.data_dir, username, password)
        print("已保存，立即生效；手机可能需要重新输入用户名和密码。", flush=True)
        return
    database=args.data_dir / "diet-record.sqlite3"
    with sqlite3.connect(database) as connection:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY CHECK(id=1), rev INTEGER NOT NULL, body TEXT NOT NULL)")
    try:
        address = lan_address() if args.lan else None
    except OSError:
        parser.error("无法确定局域网地址。请连接 Wi-Fi，或去掉 --lan 仅在 Mac 上运行。")
    username = lan_username(args.data_dir)
    password = lan_password(args.data_dir, args.new_password) if (args.lan or args.host or args.new_password) else None
    hosts=allowed_host_set(args.port, address, args.host)
    handler=partial(Handler,database=database,data_dir=args.data_dir,auth_required=password is not None,allowed_hosts=hosts)
    try:
        server=ThreadingHTTPServer(("0.0.0.0" if args.lan else "127.0.0.1",args.port),handler)
    except OSError as error:
        parser.error(f"无法监听端口 {args.port}。请关闭已经运行的窗口，或改用 --port。({error})")
    url=f"http://127.0.0.1:{args.port}/"
    print("饮食记录",url,flush=True)
    print("数据库",database,flush=True)
    if address:
        print(f"同一 Wi-Fi 下的 iPhone 地址  http://{address}:{args.port}/",flush=True)
    if password:
        print(f"用户名 {username}    密码 {password}",flush=True)
        print(f"登录信息保存在 {args.data_dir / 'lan-username'} 和 lan-password，可用 --set-auth 修改",flush=True)
    if args.host:
        print("额外允许的主机名  " + "、".join(args.host),flush=True)
        print(f"远程访问可用 Tailscale 转发到本机 {args.port} 端口（见 Readme 的多端同步说明）",flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    if sys.version_info < (3, 9):
        raise SystemExit("请使用 Python 3.9 或更新版本。")
    main()
