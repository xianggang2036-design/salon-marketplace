#!/bin/sh
set -eu

DATA_DIR="${KEFU_DATA_DIR:-/tmp/kefu-data}"
DB_PATH="$DATA_DIR/kefu.db"
PORT="${PORT:-10000}"
mkdir -p "$DATA_DIR"

# 容器重启/迁移后先从 R2 恢复；没有历史备份时正常冷启动
if [ ! -f "$DB_PATH" ]; then
  echo "[start] restoring SQLite from R2 if available..."
  litestream restore -if-db-not-exists -config /etc/litestream.yml "$DB_PATH" || echo "[start] no restorable backup, starting fresh"
fi

DB_EXISTED=0
if [ -f "$DB_PATH" ]; then
  DB_EXISTED=1
fi

# 已有库：先启动复制再启动应用，避免迁移写锁导致 Litestream 初始化失败
if [ "$DB_EXISTED" = "1" ]; then
  echo "[start] starting Litestream replication to R2 before app..."
  litestream replicate -config /etc/litestream.yml &
  LITESTREAM_PID=$!
  sleep 1
fi

bun /app/dist/server.js &
APP_PID=$!

# 等待应用完成建库和迁移
i=0
while [ "$i" -lt 60 ]; do
  if curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    echo "[start] app is healthy"
    break
  fi
  sleep 1
  i=$((i + 1))
done

# 冷启动：等应用建库完成后再启动复制
if [ "$DB_EXISTED" = "0" ]; then
  if [ -f "$DB_PATH" ]; then
    echo "[start] starting Litestream replication to R2..."
    litestream replicate -config /etc/litestream.yml &
    LITESTREAM_PID=$!
  else
    echo "[start] database was not created; Litestream not started"
    LITESTREAM_PID=""
  fi
fi

cleanup() {
  [ -n "$LITESTREAM_PID" ] && kill "$LITESTREAM_PID" 2>/dev/null || true
  kill "$APP_PID" 2>/dev/null || true
}
trap cleanup INT TERM

wait "$APP_PID"
