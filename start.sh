#!/bin/sh
set -eu

DATA_DIR="${KEFU_DATA_DIR:-/tmp/kefu-data}"
DB_PATH="$DATA_DIR/kefu.db"
mkdir -p "$DATA_DIR"

# 容器重启/迁移后先从 R2 恢复；没有历史备份时正常冷启动
if [ ! -f "$DB_PATH" ]; then
  echo "[start] restoring SQLite from R2 if available..."
  litestream restore -if-db-not-exists -config /etc/litestream.yml "$DB_PATH" || echo "[start] no restorable backup, starting fresh"
fi

bun /app/dist/server.js &
APP_PID=$!

# 等应用完成建库和迁移后再开始持续复制
i=0
while [ ! -f "$DB_PATH" ] && [ "$i" -lt 30 ]; do
  sleep 1
  i=$((i + 1))
done

if [ -f "$DB_PATH" ]; then
  echo "[start] starting Litestream replication to R2..."
  litestream replicate -config /etc/litestream.yml &
  LITESTREAM_PID=$!
else
  echo "[start] database was not created; Litestream not started"
  LITESTREAM_PID=""
fi

cleanup() {
  [ -n "$LITESTREAM_PID" ] && kill "$LITESTREAM_PID" 2>/dev/null || true
  kill "$APP_PID" 2>/dev/null || true
}
trap cleanup INT TERM

wait "$APP_PID"
