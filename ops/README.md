# 个人网站自动更新（服务器 systemd）

## 三个仓库，两类更新方式

- 主站代码：`DoraemonZED/next_side` 的 `main`。服务器定期 fetch，仅远端有新提交或先前部署失败时先快进本地分支，再运行目标提交中的 `deploy.sh`。候选镜像先构建，健康检查后才切换；旧服务不因普通构建失败而停止。
- 博客和游戏：各自独立的内容仓库，由应用统一自动快进同步。博客更新检索索引，游戏更新静态资源，不需重新构建镜像。见 [资源仓库说明](../docs/content-repositories.md)。

没有 Jenkins、没有新的公网 webhook、没有在 GitHub 增加服务器登录凭据。服务器每约60秒检查，而非 GitHub Webhook 的瞬间通知；真正构建仍需等待构建完成。

## 服务器安装

实际部署目录为 `/root/next_side`，运行容器 `next`，博客/游戏/数据库目录继续使用已有持久化挂载。首次部署迁移旧 .env.local 至同级 db/.env；之后维护私有 db/.env，不在主站提交配置。

在服务器取得当前 main 后：

```bash
cd /root/next_side
install -m 0755 ops/next-site-auto-update.sh /usr/local/sbin/next-site-auto-update
install -m 0644 ops/next-site-auto-update.service /etc/systemd/system/
install -m 0644 ops/next-site-auto-update.timer /etc/systemd/system/
systemd-analyze verify /etc/systemd/system/next-site-auto-update.service /etc/systemd/system/next-site-auto-update.timer
systemctl daemon-reload
systemctl enable --now next-site-auto-update.timer
systemctl start next-site-auto-update.service
```

脚本以成功部署后的提交 SHA 为依据，避免 Git 已更新但构建失败后错误地报告“已部署”。相同失败提交延迟10分钟再试；新提交允许立即更新。本地工作树非干净、分支/远端异常、非快进时停止并记录日志，不强制重置。服务与现有部署锁共同避免并行部署。

## 日常查看和暂停

```bash
systemctl list-timers next-site-auto-update.timer
systemctl status next-site-auto-update.service --no-pager
journalctl -u next-site-auto-update.service -n 100 --no-pager
systemctl disable --now next-site-auto-update.timer
```

需要重新启用时执行 `systemctl enable --now next-site-auto-update.timer`。更新本目录的脚本或 unit 后，重新使用上面的 install 三条命令并执行 daemon-reload。

遇到部署失败，先检查日志及 `deploy.sh` 的安全回退。不要删持久化数据库、强制覆盖 Git 或盲目清理 Docker。部署程序的旧容器、服务日志、回退指南见项目 README。
