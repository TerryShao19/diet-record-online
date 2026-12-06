# 饮食记录 · 联网版

Mac 运行本地服务，iPhone / iPad 通过同一 Wi-Fi 或 Tailscale 访问同一份 SQLite 数据库。没有第三方云，不需要付费服务，但需要 Mac 开机保持运行。

## 和离线版的区别

- **联网版（本仓库）**：Mac 是唯一数据源；手机、平板和 Mac 读写同一份数据库，保存后自动同步。依赖 Mac 常开和网络工具（局域网或 Tailscale）。
- **离线版**：[diet-record-offline](https://github.com/TerryShao19/diet-record-offline)。每台设备各自存储，用导出/导入文件手动同步，不需要 Mac 常开，也不需要 Tailscale。

如果只想在 iPhone 上独立使用，请用离线版。两个版本的数据不要混用。

## 快速开始

需要 Python 3.9 或更新版本，不需要安装第三方 Python 包。

### 只在 Mac 上使用

```bash
python3 diet_record.py --open
```

打开 `http://127.0.0.1:8784/`，数据保存在 `~/Library/Application Support/DietRecord/diet-record.sqlite3`。

### 同一 Wi-Fi 下用手机访问

双击 `Open-Diet-Record-LAN.command`。终端会显示局域网地址、用户名和密码；手机 Safari 打开该地址，输入一次凭据即可。

### 不在同一 Wi-Fi：Tailscale

Mac 与 iPhone / iPad 登录同一个 Tailscale 账号，双击 `Open-Diet-Record-LAN.command`。脚本会自动读取 Tailscale 地址并加入允许列表，终端会显示访问地址、用户名和密码。

Tailscale 是点对点加密隧道，不需要把端口映射到公网。远程使用时 Mac 要保持开机且不睡眠，终端窗口不要关。

## 账号与端口

- 默认端口 `8784`，可用 `--port` 修改；同一时间只运行一个实例。
- 用户名和密码默认生成在 `~/Library/Application Support/DietRecord/lan-username` 和 `lan-password`，权限仅本人可读。
- 修改账号：`python3 diet_record.py --set-auth`；只换密码：`python3 diet_record.py --new-password`。
- 局域网模式使用 HTTP，只建议在可信 Wi-Fi 下开启，不要做公网端口映射。

## 同步与备份

- 每次保存写入同一个 SQLite；页面回到前台、重新聚焦以及每 30 秒会拉取其他设备的更新，顶部「立即同步」可以手动推拉。
- 两台设备几乎同时修改时会弹出冲突：可以选择数据库版本或本机覆盖。建议一台改完再换另一台。
- 「设置 → 数据」可导出 JSON 备份、记录 CSV 和食品 CSV；备份也可导入离线版，或把离线版的数据合并进来。
- 服务端使用 revision 做乐观并发控制，冲突时返回 409，不会静默覆盖。

## 代码

- `diet_record.py`：Python 标准库 HTTP 服务、Basic Auth、Host 白名单、SQLite 单行 JSON 存储。
- `dist/`：前端页面、离线缓存和图标。
- `Open-Diet-Record.command`：本机启动。
- `Open-Diet-Record-LAN.command`：局域网 / Tailscale 启动。

本仓库是联网版源码，不部署 GitHub Pages；GitHub Pages 无法运行 Python 服务端。网页版请使用离线版仓库。
