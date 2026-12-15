FROM oven/bun:1

WORKDIR /app

# Litestream 用于把 SQLite 持续备份到 Cloudflare R2（免费额度内）
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL https://github.com/benbjohnson/litestream/releases/download/v0.5.21/litestream-0.5.21-linux-x86_64.tar.gz -o /tmp/litestream.tar.gz \
 && tar -xzf /tmp/litestream.tar.gz -C /usr/local/bin litestream \
 && chmod +x /usr/local/bin/litestream \
 && rm -f /tmp/litestream.tar.gz

COPY . .
COPY litestream.yml /etc/litestream.yml
RUN chmod +x /app/start.sh

# Hostless 容器以非 root 运行，数据目录放在可写的 /tmp
ENV PORT=10000
ENV KEFU_DATA_DIR=/tmp/kefu-data

CMD ["/app/start.sh"]
