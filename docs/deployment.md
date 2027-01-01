# 墨客服务器部署与迁移

本文适用于 Ubuntu 24.04 LTS、单台服务器、域名 `aw2433.top`。以下命令在服务器 root 用户下执行（现有 systemd unit 使用 `/root/next_side`）。新服务器不需要安装宿主机 Node.js、Nginx、MySQL、Redis 或 Jenkins。

## 1. 部署架构

```text
浏览器（https://aw2433.top）
  │ TCP 443（HTTP 80 自动跳转）
  ▼
Caddy（next-site-caddy 容器）
  │ HTTP 127.0.0.1:3000
  ▼
Next.js（next 容器，内部 3000）
  ├── /app/blog    ← /root/blog（独立 Git 仓库）
  ├── /app/game    ← /root/game（独立 Git 仓库）
  └── /app/db      ← /root/db（SQLite + 私有配置）

systemd timer ── 定期检查主站 Git main ── deploy.sh
Next.js       ── 定期检查 blog/game Git ── 快进更新资源
Caddy         ── ACME ── Let's Encrypt 免费证书及自动续期
```

旧版由 Next.js 直接监听公网 80；现版由 Caddy 承担反向代理和 TLS 终止。2027-01-01 核对服务器：运行中的容器只有 `next`、`next-site-caddy`，未检测到宿主机 Nginx 安装或运行，无需配置 Nginx。

| 进程 / 服务 | 作用 | 启动方式 |
|---|---|---|
| `docker.service` | 容器运行时 | systemd 开机启动 |
| `next` | Next.js、API、SQLite | `deploy.sh`；`--restart always` |
| `next-site-caddy` | 反向代理、证书管理 | `ops/setup-https.sh`；`--restart unless-stopped` |
| `next-site-auto-update.timer` | 开机约 2 分钟后、之后每轮结束约 60 秒检查代码 | systemd 开机启动 |
| `next-site-auto-update.service` | 一次性拉取并部署任务 | timer 触发，平时 inactive 正常 |

公网只需开放 SSH（按实际管理端口限制来源）、TCP 80/443；UDP 443 可选用于 HTTP/3。应用 3000 和 Caddy 管理接口 2019 均仅监听本机回环地址，不应开放公网。

## 2. 服务器准备

- 安装 Ubuntu 24.04 LTS，确保磁盘有足够空间构建镜像并保存回滚备份。
- DNS：将域名 A 记录指向新服务器公网 IPv4；只有可用 IPv6 才配置 AAAA。删除指向旧服务器的解析记录，等待 DNS 生效。
- 云防火墙及主机防火墙允许上述入口端口；确保可出站访问 GitHub、Docker Hub、软件包仓库、ACME 和邮箱 SMTP（默认 587）。不要在未确认 SSH 规则前启用防火墙。
- 80/443 不应被其他网站服务占用。换服务器时先在新机器验证回环服务，再切换 DNS 并申请证书。旧机器保留可回退，最终切换期间停止旧站写入，避免数据分叉。
- 安装 Docker Engine + Buildx（参照 [Docker 官方 Ubuntu 安装步骤](https://docs.docker.com/engine/install/ubuntu/)）。本项目不依赖 Compose。

```bash
apt update
apt install -y git curl ca-certificates openssl python3 util-linux procps
# 全新 Ubuntu：添加 Docker 官方软件源；已有可靠 Docker 安装的服务器跳过。
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' "$(dpkg --print-architecture)" "$VERSION_CODENAME" > /etc/apt/sources.list.d/docker.list
apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin
systemctl enable --now docker
docker info
docker buildx version
ss -lntp | grep -E ':(80|443|3000|2019) ' || true
```

## 3. 获取代码与准备数据

```bash
cd /root
git clone --branch main https://github.com/DoraemonZED/next_side.git next_side
cd /root/next_side
install -d -m 700 /root/db
```

三个仓库各自独立：

| 仓库 | 作用 |
|---|---|
| [next_side](https://github.com/DoraemonZED/next_side) | 程序、Dockerfile、脚本、公开教材 |
| [blog](https://github.com/DoraemonZED/blog) | 博客内容和图片 |
| [game](https://github.com/DoraemonZED/game) | 游戏文件和清单 |

生产目录（主站与资源目录同级，不是主站仓库的子目录）：

```text
/root/
├── next_side/             主站 clone；代码与部署脚本
├── blog/                  deploy.sh 按 BLOG_REPO 初始化
├── game/                  deploy.sh 按 GAME_REPO 初始化
├── db/                    0700，私有持久化目录
│   ├── .env               0600，启动配置及简历恢复副本
│   ├── db.sqlite3          首次启动自动创建或从备份恢复
│   └── deploy-backups/     部署时自动创建的回滚备份
└── next-caddy/             HTTPS 脚本创建（0700）
    ├── Caddyfile           实际运行配置
    ├── final.caddy         最终配置候选文件
    └── stage.caddy         HTTP 转 HTTPS 时的临时配置（按需）
```

systemd 自动更新另外使用 `/usr/local/sbin/next-site-auto-update`、`/etc/systemd/system/next-site-auto-update.{service,timer}`、`/var/lib/next-site-auto-update/`（成功部署 SHA、失败重试状态）。

**迁移旧站**：先将旧服务器的完整、私有一致性 `db/` 备份恢复到 `/root/db/`（包含隐藏的 `.env`）。如 blog/game 有未推送的内容，也要迁移相应工作区，不能只依赖远端。

**全新站点**：从模板创建配置，填入真实值。已有配置不要覆盖。

```bash
cd /root/next_side
test -f /root/db/.env || install -m 600 .env.example /root/db/.env
chmod 700 /root/db
chmod 600 /root/db/.env
# 如果恢复了数据库，同时限制数据库文件的权限
test ! -f /root/db/db.sqlite3 || chmod 600 /root/db/db.sqlite3
```

## 4. 配置 `/root/db/.env`

使用 `vi /root/db/.env` 或其他编辑器，不带引号，每行一个 `KEY=value`，不将文件当 shell 脚本执行。模板：[.env.example](../.env.example)。

| 配置项 | 值 / 作用 |
|---|---|
| `JWT_SECRET` | **必填**；随机密钥，可用 `openssl rand -hex 32` 生成。恢复时保留原值，否则旧会话失效 |
| `JWT_EXPIRES_HOURS` | 默认 24 |
| `QQ_EMAIL_USER` | **必填**；发件邮箱账号 |
| `QQ_EMAIL_PASS` | **必填**；SMTP 授权码，不是普通登录密码 |
| `QQ_SMTP_HOST` | 默认 `smtp.qq.com` |
| `QQ_SMTP_PORT` | 默认 587（STARTTLS）；按邮箱服务商配置 |
| `LOGIN_VERIFICATION_EMAIL` | 验证码、简历访客提醒及完整恢复包唯一收件邮箱，不填默认发件账号 |
| `QQ_RESUME_VISIT_ENABLED` | 默认 true；设 false 停用简历访客每日首次访问提醒 |
| `INITIAL_ADMIN_USERNAME` | 默认 admin，空用户表首次初始化使用 |
| `INITIAL_ADMIN_PASSWORD` | **必填**；首次创建管理员的密码，已有用户时不会重置 |
| `GITHUB_PAT` | 后台编辑博客/游戏并推送时必填；授权两个内容仓库的 Contents 读写权限即可。公开仓库匿名拉取不需要 |
| `BLOG_REPO` | `https://github.com/DoraemonZED/blog.git` |
| `GAME_REPO` | `https://github.com/DoraemonZED/game.git` |
| `BLOG_GIT_BRANCH` / `GAME_GIT_BRANCH` | `main` |
| `BLOG_AUTO_SYNC_ENABLED` / `GAME_AUTO_SYNC_ENABLED` | `true` |
| `BLOG_AUTO_SYNC_INTERVAL_SECONDS` / `GAME_AUTO_SYNC_INTERVAL_SECONDS` | `60`，支持 10–86400 秒 |
| `HOST_PORT` | 默认 80；HTTPS 生产为 `127.0.0.1:3000` |
| `SITE_HTTPS_ENABLED` | 默认 false；HTTPS 生产为 `true`，使认证 Cookie 带 Secure |
| `RESUME_DATA_B64` | 简历恢复副本，由应用自动维护；新空库可从此恢复简历，不手改 |

密码、JWT、PAT、实际邮箱、简历和数据库均不得提交 Git 或发送到公开位置。Base64 不是加密。Git 资源仓库地址不得嵌入凭据。主站生产默认公开 HTTPS 地址，自动更新脚本会校验该 origin。

## 5. 首次运行与 HTTPS

新服务器可以从一开始只绑定回环端口：在 `/root/db/.env` 中确认以下两项各出现一次（从备份恢复 HTTPS 配置时通常已有）：

```dotenv
HOST_PORT=127.0.0.1:3000
SITE_HTTPS_ENABLED=true
```

然后执行：

```bash
cd /root/next_side
bash deploy.sh
curl -fsS http://127.0.0.1:3000/ -o /dev/null
# DNS 指向该服务器且 80/443 可用后执行
bash ops/setup-https.sh enable aw2433.top
bash ops/setup-https.sh status aw2433.top
```

应用镜像以 Dockerfile 中的 `node:24-alpine` 构建，运行镜像标记 `next-site:latest`，无需宿主机安装 Node 或 pnpm。`deploy.sh` 负责快进主站代码、按配置 clone 博客/游戏、在 Docker 内编译 Next.js、挂载数据以及启动服务。应用首次运行创建 SQLite 结构和管理员；已有数据库按 `PRAGMA user_version` 自动顺序执行 SQL 迁移。候选镜像构建期间旧服务仍运行，切换时会有短暂停机；首页和简历须返回 200，未登录简历管理接口须返回 401 才确认部署成功。失败时回退旧容器和部署前数据库（见第 8 节）。

如果旧服务器原来直接对外开放 80，不必手改配置：正常运行的 HTTP 应用使用同一 HTTPS 脚本升级，先在 443 尝试签发证书，通过验证后再把 Next.js 改到回环端口、开启 Secure Cookie，最后启用 HTTP 跳转。脚本可重复执行；配置已正确时不重建应用。

最终 Caddyfile 由脚本生成，不需手工创建：

```caddyfile
{
  acme_ca https://acme-v02.api.letsencrypt.org/directory
}
aw2433.top {
  tls {
    issuer acme
  }
  header Strict-Transport-Security "max-age=86400"
  reverse_proxy 127.0.0.1:3000
}
```

| Caddy 容器配置 | 实际值 |
|---|---|
| 镜像 | `caddy:2-alpine` |
| 网络 | host，直接监听宿主机端口 |
| 配置挂载 | `/root/next-caddy:/etc/caddy:ro` |
| 证书及 ACME 数据 | Docker named volume `next-site-caddy-data:/data` |
| 配置状态 | Docker named volume `next-site-caddy-config:/config` |

Caddy 自动申请、维护及续签 Let's Encrypt 免费证书，并把 HTTP 308 跳转到 HTTPS；无需 Certbot、cron、付费证书。续期需要域名仍指向本机、公网验证端口可达、Caddy 持续运行。不要删除命名卷或反复重新签发。换服务器可安全迁移证书卷，也可交由新 Caddy 重新签发（注意 CA 频率限制）。参见 [Caddy Automatic HTTPS](https://caddyserver.com/docs/automatic-https)。

## 6. 安装 Git 自动部署

首次应用与 HTTPS 验证通过后，安装 systemd 定时任务（若已有 Docker 自动部署，不重新执行初始化 SHA 的命令）：

```bash
cd /root/next_side
install -m 0755 ops/next-site-auto-update.sh /usr/local/sbin/next-site-auto-update
install -m 0644 ops/next-site-auto-update.service /etc/systemd/system/
install -m 0644 ops/next-site-auto-update.timer /etc/systemd/system/
systemd-analyze verify /etc/systemd/system/next-site-auto-update.service /etc/systemd/system/next-site-auto-update.timer
systemctl daemon-reload

# 仅首次安装 timer，并且刚刚确认当前 HEAD 已成功部署时，记录已有版本，
# 避免安装 timer 后无意义地再构建一次；不可将未部署的 SHA 写入。
install -d -m 700 /var/lib/next-site-auto-update
git rev-parse HEAD > /var/lib/next-site-auto-update/deployed-revision
systemctl enable --now next-site-auto-update.timer
systemctl start next-site-auto-update.service
```

以后只需在开发电脑正常推送 Git：

- 主站 `main`：服务器每约 60 秒检查，快进后用新提交的 `deploy.sh` 自动构建与部署。失败的相同提交延迟 600 秒再试，新的提交可立即尝试；仅记录健康检查通过的版本。
- 博客、游戏：应用内分别同步对应仓库，默认每 60 秒检查一次，博客刷新索引、游戏实时读取资源，不重建应用。后台修改也会提交并推送。详见 [独立内容仓库](content-repositories.md)。
- 修改 `ops/next-site-auto-update.sh` 或 unit 文件后，需要在服务器重新执行前三条 `install` 和 `systemctl daemon-reload`；不手工写 deployed-revision。修改普通应用代码无需人工操作。
- `db/.env` 是私有配置，不随 Git 部署覆盖；修改普通启动变量后需重新执行 `deploy.sh` 使新容器读到新值。

主站、博客、游戏自动同步都不强制覆盖脏工作区、非快进分支或本地独有提交。没有公网 webhook、没有 Jenkins。

## 7. 检查与日常维护

```bash
cd /root/next_side
docker ps
docker port next 3000/tcp      # 127.0.0.1:3000
bash ops/setup-https.sh status aw2433.top
systemctl list-timers next-site-auto-update.timer
systemctl status next-site-auto-update.service --no-pager
journalctl -u next-site-auto-update.service -n 100 --no-pager
docker logs --tail 100 next
docker logs --tail 100 next-site-caddy
git rev-parse HEAD
cat /var/lib/next-site-auto-update/deployed-revision
```

从另一台电脑检查公网：

```bash
curl -sSI http://aw2433.top/    # 308，Location 为 HTTPS
curl -fsS -o /dev/null -w '%{http_code}\n' https://aw2433.top/
curl -s -o /dev/null -w '%{http_code}\n' https://aw2433.top/api/resume/content/  # 401
```

另在浏览器验证博客、游戏、大模型学习、简历和管理员邮箱验证码。不在日志或截图中展示私有配置。

| 故障 | 首先查看 |
|---|---|
| HTTPS 签发失败 / 即将过期 | Caddy 日志、DNS A/AAAA、80/443、防火墙、证书命名卷 |
| HTTPS 502 | `next` 容器日志和回环 3000 是否正常 |
| 自动部署失败 | systemd 日志、Git 工作区状态、磁盘空间 |
| 博客/游戏未更新 | 应用 `[blog-auto-sync]` / `[game-auto-sync]` 日志、分支和 PAT |
| 验证码/邮箱备份失败 | SMTP 配置、授权码、出口端口及收件邮箱 |

## 8. 备份、迁移与回滚

Git 可以重建代码与已提交资源，不能重建已编辑账户、访问计数或实际私人数据。网站后台的邮件备份只发送一致性的 SQLite 文件，不发送 `.env`；后者须另行私下备份。

**完整迁移**：先暂停自动更新，等待当前部署完成，再停应用以取得一致性的数据库、WAL/SHM（若存在）及 `.env`，将 `/root/db/` 私下加密保存到另一台设备。Caddy 证书卷含私钥，也应独立保护。确保旧站点写入已同步或停止，再恢复新站，按第 3–7 节完成部署。

```bash
systemctl stop next-site-auto-update.timer
systemctl is-active next-site-auto-update.service
# 确认 service 已结束（inactive 或 failed），且无手动部署，再执行：
docker stop next
umask 077
tar -C /root -czf /root/moke-db-backup-$(date +%Y%m%d-%H%M%S).tar.gz db
# 如果只是备份，不是最终迁移，则立即恢复运行
docker start next
systemctl start next-site-auto-update.timer
```

管理菜单的「发送完整备份到邮箱」生成普通 ZIP，内含 `db/db.sqlite3`（一致性快照）与 `db/.env`（简历恢复副本同一版本）。不包含历史回滚包；仅发送配置的管理员邮箱，邮件采用 TLS，不设解压密码。

备份归档含凭据与简历，不要上传公开 Git 或长期仅保存在原服务器；传输前加密。新服务器在创建任何应用容器前解包到 `/root/`，恢复权限。2027-01-01 结构化简历改造之前的旧数据库需要按当时迁移流程升级，不能直接当作当前版本恢复。只剩 `.env` 时可重建简历，无法恢复访问统计及已有账号变更。

**普通部署失败**：`deploy.sh` 自动保留旧数据库与配置快照在 `db/deploy-backups/`，健康检查失败后恢复旧容器；失败候选数据另存，不盲目丢弃。若回退数据库本身失败，旧容器保留，必须手工核对备份后恢复。强制中断部署时，不直接删除容器或数据：

```bash
cd /root/next_side
systemctl stop next-site-auto-update.timer
# 确认没有正常进行中的部署，先预览恢复脚本：
bash recover-deploy.sh --dry-run
```

确认为残留进程/部署锁才运行 `bash recover-deploy.sh`，它不是数据库恢复工具；判断数据库是否与旧镜像匹配后再部署。验证健康后恢复 timer。不要随意删除 `next-deploy-backup`、证书卷、数据库、执行 Git 强制重置或 `docker system prune --volumes`。

`reset-init.sh` 不是日常部署命令：它会重建数据库，重置账号及互动指标，仅从恢复副本初始化简历。只有明确需要重置时，使用 `DB_DIR=/root/db bash reset-init.sh --yes --dry-run` 预览，备份并暂停 timer 后才真正执行。
