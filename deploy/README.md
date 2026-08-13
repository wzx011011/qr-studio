# qr-studio NAS 部署

纯前端静态站点,部署到 NAS 的 nginx 容器,经宿主反向代理对外提供。

## 架构

```
本地 dist/ ──(deploy.sh 同步)──► NAS /volume1/docker/qr-studio/html/  (只读挂载)
                                            │
                                 容器 qr-studio (nginx:alpine)   127.0.0.1:8181→80
                                            │
                                 宿主 nginx 反代 :30009 (HTTPS)  ──► https://5945.top:30009/
```

## 前提

- `~/.ssh/config` 已配置 `nas` 别名(免密登录 NAS)。
- 本地已执行 `npm install`。
- NAS 部署目录 `/volume1/docker/qr-studio/`、对外反代 `:30009 → 8181` 已就绪。

## 日常部署

改完代码后,在项目根目录执行:

```bash
bash deploy/deploy.sh
```

脚本会:构建 → 同步 compose/nginx.conf → 原子更新 html → `docker compose up -d` → 健康检查。
内容更新无需重启容器,nginx 直接读取新的静态文件。

## 首次迁移(已自动处理)

现有 `qr-studio` 是手动 `docker run` 启动的。脚本首次运行会检测到容器无 compose 标签,
自动 `stop + rm` 旧容器,再由 `docker compose up -d` 接管。后续运行走幂等路径。

## 运维命令

```bash
# 群晖 docker 完整路径
DOCKER=/volume1/@appstore/ContainerManager/usr/bin/docker

# 查看状态
ssh nas "cd /volume1/docker/qr-studio && $DOCKER compose ps"

# 查看日志
ssh nas "$DOCKER logs qr-studio --tail 50"

# 重启容器(nginx.conf 改动后由 compose 自动重建,通常无需手动)
ssh nas "cd /volume1/docker/qr-studio && $DOCKER compose restart"
```

## 备注

- 对外反代 `:30009` 由宿主自定义 nginx 提供(非 DSM 原生反向代理),入口已就绪,部署脚本不动它。
- `dist/` 在 `.gitignore` 中,脚本每次重新构建。
