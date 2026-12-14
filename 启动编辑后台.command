#!/bin/bash
# 双击即可启动 tideyzhang 本地可视化编辑后台，并自动打开浏览器

set -e
cd "$(dirname "$0")"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

PORT="${ADMIN_PORT:-4322}"
URL="http://127.0.0.1:${PORT}"

if ! command -v node >/dev/null 2>&1; then
  echo "未检测到 Node.js，请先确认已安装 Node.js 20 或 22。"
  read -r -p "按回车键退出..."
  exit 1
fi

echo "正在启动 tideyzhang 可视化编辑后台..."
(sleep 1 && open "${URL}") &

ADMIN_PORT="${PORT}" exec node admin/server.mjs
