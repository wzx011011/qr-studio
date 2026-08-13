#!/usr/bin/env bash
# qr-studio 全栈一键部署到 NAS
# 用法: bash deploy/deploy.sh
#
# 流程: build 前端 -> 同步 compose/nginx -> 同步后端源码 -> 原子同步 dist->html
#       -> 确保 JWT_SECRET -> (首次)迁移旧容器 -> docker compose up -d --build -> 健康检查
set -euo pipefail

# ===== 配置 =====
REMOTE="nas"
REMOTE_DIR="/volume1/docker/qr-studio"
LOCAL_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$LOCAL_DIR/.." && pwd)"
DIST_DIR="$PROJECT_DIR/dist"
BACKEND_DIR="$PROJECT_DIR/backend"
DOCKER="/volume1/@appstore/ContainerManager/usr/bin/docker"
HEALTH_FRONT="http://127.0.0.1:8181/"
PUBLIC_URL="https://5945.top:30009/"

log() { printf '\033[36m[deploy]\033[0m %s\n' "$*"; }
err() { printf '\033[31m[error]\033[0m %s\n' "$*" >&2; }

# ===== 1. 构建前端 =====
log "构建前端 (npm run build)..."
( cd "$PROJECT_DIR" && npm run build )
[ -f "$DIST_DIR/index.html" ] || { err "dist/index.html 不存在,构建失败"; exit 1; }

# ===== 2. 同步 compose + nginx.conf =====
log "同步 docker-compose.yml 与 nginx.conf 到 NAS..."
ssh "$REMOTE" "mkdir -p '$REMOTE_DIR'"
scp -q "$LOCAL_DIR/docker-compose.yml" "$LOCAL_DIR/nginx.conf" "$REMOTE:$REMOTE_DIR/"

# ===== 3. 同步后端源码(排除本地 node_modules / 运行时数据)=====
log "同步后端源码 -> backend/..."
ssh "$REMOTE" "rm -rf '$REMOTE_DIR/backend.new' && mkdir -p '$REMOTE_DIR/backend.new'"
tar -C "$BACKEND_DIR" \
  --exclude=node_modules --exclude=data --exclude=uploads --exclude=dist --exclude=.env \
  -czf - . | ssh "$REMOTE" "tar -C '$REMOTE_DIR/backend.new' -xzf -"
ssh "$REMOTE" "rm -rf '$REMOTE_DIR/backend' && mv '$REMOTE_DIR/backend.new' '$REMOTE_DIR/backend'"

# ===== 4. 同步 dist -> html(保留目录 inode,避免 nginx bind mount 失效)=====
log "同步 dist -> html..."
ssh "$REMOTE" "mkdir -p '$REMOTE_DIR/html' && rm -rf '$REMOTE_DIR/html'/* '$REMOTE_DIR/html'/.[!.]* 2>/dev/null; true"
tar -C "$DIST_DIR" -czf - . | ssh "$REMOTE" "tar -C '$REMOTE_DIR/html' -xzf -"

# ===== 5. 确保 JWT_SECRET(.env 不存在则生成)=====
log "确保 JWT_SECRET..."
ssh "$REMOTE" "cd '$REMOTE_DIR' && { [ -f .env ] || echo \"JWT_SECRET=\$(openssl rand -hex 32)\" > .env; }"

# ===== 6. 确保数据目录存在(bind mount 需要)=====
log "确保数据目录 data/ uploads/..."
ssh "$REMOTE" "mkdir -p '$REMOTE_DIR/data' '$REMOTE_DIR/uploads'"

# ===== 7. 迁移旧手动容器(首次从单容器升级到 compose)=====
if ssh "$REMOTE" "$DOCKER inspect qr-studio >/dev/null 2>&1"; then
  LEGACY=$(ssh "$REMOTE" "$DOCKER inspect qr-studio --format '{{index .Config.Labels \"com.docker.compose.project\"}}' 2>/dev/null || true")
  if [ -z "$LEGACY" ]; then
    log "检测到旧手动容器 qr-studio,迁移到 compose..."
    ssh "$REMOTE" "$DOCKER stop qr-studio >/dev/null 2>&1 || true; $DOCKER rm qr-studio >/dev/null 2>&1 || true"
  fi
fi

# ===== 7. 构建后端镜像 + 启动 =====
log "构建后端镜像并启动 (docker compose up -d --build)..."
ssh "$REMOTE" "cd '$REMOTE_DIR' && $DOCKER compose up -d --build"

# ===== 8. 健康检查(后端启动较慢,重试等待)=====
log "健康检查(后端启动需几秒,重试中)..."
for i in $(seq 1 20); do
  FE=$(ssh "$REMOTE" "curl -s -o /dev/null -w '%{http_code}' '$HEALTH_FRONT'" 2>/dev/null || true)
  API=$(ssh "$REMOTE" "curl -s -o /dev/null -w '%{http_code}' 'http://127.0.0.1:8181/api/share/__hc__'" 2>/dev/null || true)
  if [ "$FE" = "200" ] && [ "$API" = "404" ]; then
    log "✅ 前端 200 / 后端 API 路由通(第 $i 次探测)"
    log "完成。对外入口: $PUBLIC_URL"
    exit 0
  fi
  sleep 2
done
err "健康检查失败(前端=$FE 后端=$API),查看日志: ssh $REMOTE \"$DOCKER logs qr-studio-backend --tail 50\""
exit 1
