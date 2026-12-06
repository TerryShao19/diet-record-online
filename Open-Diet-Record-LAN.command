#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "请先准备 Python 3.9 或更新版本，再打开此文件。"
  read -r -p "按回车关闭。" _
  exit 1
fi
ts=/Applications/Tailscale.app/Contents/MacOS/Tailscale
tailnet=""
tsname=""
if [ -x "$ts" ]; then
  tailnet=$("$ts" ip -4 2>/dev/null | head -n 1)
  tsname=$("$ts" status --json 2>/dev/null | python3 -c 'import json,sys;print(json.load(sys.stdin)["Self"].get("DNSName","").rstrip("."))' 2>/dev/null)
fi
echo "手机访问地址、用户名和密码会显示在下方。退出时按 Control-C。"
args=(--lan)
[ -n "$tailnet" ] && args+=(--host "$tailnet")
[ -n "$tsname" ] && args+=(--host "$tsname")
if [ -n "$tsname" ]; then
  echo "Tailscale HTTPS 地址：https://$tsname/（需先开启 Tailscale Serve）"
fi
if [ -n "$tailnet" ]; then
  echo "Tailscale 直连地址：http://$tailnet:8784/"
fi
python3 diet_record.py "${args[@]}" --open
status=$?
if [ "$status" -ne 0 ]; then
  echo
  read -r -p "服务已退出（代码 $status）。按回车关闭窗口。" _
fi
