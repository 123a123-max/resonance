FROM node:20-alpine AS web
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
# 仅取 Linux x64 静态 ffmpeg（服务端转 MP4 用），不打包进前端
RUN npm install --no-save @ffmpeg-installer/linux-x64@4.1.0
COPY . .
RUN npm run build

FROM python:3.12-alpine
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_NO_COMPILE=1
WORKDIR /app
# 只装运行必需依赖；不装 uvicorn[standard] 的 uvloop/httptools/watchfiles 等扩展
RUN pip install --no-cache-dir --no-compile \
        fastapi==0.165.2 \
        sqlalchemy==2.1.10 \
        python-multipart==0.0.34 \
        pillow-heif==1.8.1 \
        uvicorn==0.56.0
COPY backend backend
COPY --from=web /web/dist dist
COPY --from=web /web/node_modules/@ffmpeg-installer/linux-x64/ffmpeg /usr/local/bin/ffmpeg
RUN chmod 755 /usr/local/bin/ffmpeg
RUN mkdir -p /data && chown -R 10001:10001 /app /data
ENV PLOG_DATA_DIR=/data
USER 10001
EXPOSE 8000
CMD ["sh", "-c", "uvicorn main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000}"]
