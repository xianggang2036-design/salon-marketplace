FROM oven/bun:1
WORKDIR /app
COPY . .
ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000
CMD ["bun", "dist/server.js"]
