#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
  echo "请先准备 Python 3.9 或更新版本，再打开此文件。"
  read -r -p "按回车关闭。" _
  exit 1
fi
python3 diet_record.py --open
status=$?
if [ "$status" -ne 0 ]; then
  echo
  read -r -p "服务已退出（代码 $status）。按回车关闭窗口。" _
fi
