# 运维脚本

服务器首次安装、HTTPS、systemd 自动部署、日常检查及换服务器流程统一见 [部署与迁移文档](../docs/deployment.md)。

- `next-site-auto-update.sh` / `*.service` / `*.timer`：主站自动部署。
- `setup-https.sh`：启动 Caddy、免费证书、自动续期与状态检查。
- `test-*.cjs`：内容、迁移和简历存储验证。
- `check-interactions.cjs` / `check-performance.cjs`：浏览体验检查，见 [性能说明](performance.md)。
- `export-llm-learning.py`：从教材项目导出静态课程。
