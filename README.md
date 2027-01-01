# 墨客 · 个人网站

Next.js 单体应用：博客、游戏、大模型学习和个人简历。无需另建后端服务或数据库进程。

## 数据放在哪里

| 内容 | 存储 | 恢复方式 |
|---|---|---|
| 应用、数据库 schema/迁移 SQL、公开教材 | 主站 Git 仓库 | clone，部署 |
| 博客 Markdown、配图及元数据 | 独立 blog Git 仓库 | 按配置 clone / 快进同步 |
| 游戏 ZIP、静态文件、清单 | 独立 game Git 仓库 | 按配置 clone / 快进同步 |
| 简历、账户、文章互动指标 | db/db.sqlite3 | 从私有备份恢复；空库执行迁移 |
| JWT、邮箱、GitHub 配置、简历恢复副本 | db/.env | 从私有备份恢复；不得上传 Git |

开发默认使用项目内的 `blog/`、`game/`、`db/`；生产默认使用主站仓库的同级目录并挂载到容器。代码或镜像都不包含这些目录。博客索引可从资源重建；互动指标和已编辑账户不能仅靠 Git 恢复。

## 本地开发

```bash
pnpm install
mkdir -p blog game db
chmod 700 db
# 首次才执行：复制模板并填写实际值；已有配置不覆盖。
test -f db/.env || cp .env.example db/.env
chmod 600 db/.env
pnpm dev
```

开发时如需完整内容，将配置中的两个资源仓库分别 clone 到 `blog/`、`game/`（空库首次可在后台重建博客索引）。访问 http://localhost:3000。旧安装的 `.env.local` 可首次复制到 `db/.env`，确认运行后将旧文件移出代码目录。构建阶段使用内存数据库，不读取 db/.env 或真实简历。

## 部署 / 换服务器

完整流程见 [服务器部署与迁移](docs/deployment.md)：服务器准备、目录、私有配置、Docker、Caddy 免费 HTTPS、Git 自动部署及数据恢复。生产使用两个容器（Next.js 与 Caddy），不需要 Nginx 或独立数据库服务。

博客与游戏的独立更新机制见 [资源仓库](docs/content-repositories.md)。

## 数据库升级

`migrations/schema.sql` 是最新完整结构，末尾的 `PRAGMA user_version` 是结构版本。启动时空库直接执行 schema；已有库自动按版本执行新增 SQL，同一事务内更新版本，失败回滚并拒绝启动。每次改表：更新 schema，增加一个下版本号的 `NNN_name.sql` 并递增版本。旧的历史 SQL 保留在 `migrations/history/`，仍需升级的版本不要移走。

## 简历与隐私

简历仅使用结构化 SQLite 表：个人信息与简介、教育、工作、项目、技能和工程能力。访客只可看服务端渲染的已展示字段；登录并完成邮箱验证码后可编辑，私有联系方式可逐项选择公开。旧 JSON 编辑器、独立 PDF 生成服务和导出文件已移除。简历可直接使用同一模板的「打印 / PDF」按钮，通过浏览器保存 A4 PDF。旧数据迁移核验后仅在私有迁移备份中保留，日常使用结构化表。

保存时先事务写数据库，后原子更新 `db/.env` 内的 RESUME_DATA_B64（Base64 只是编码，不是加密）。数据库优先，只在新空库中从恢复副本初始化；备份同步失败不覆盖数据库，下次启动会重试。不要手改该变量。旧版 JSON 迁移已经完成，新库不创建废弃表。老版本备份在 2027-01-01 结构化重构之前的，须先升级到结构化简历再恢复。数据库和配置必须一起私下备份：恢复副本只能恢复简历，无法恢复文章计数、已更改账户。配置改动后重启应用。

## 备份 / 回滚

- 常规部署在私有 `db/deploy-backups/` 留下旧数据库和配置副本；建议把 `db/` 的一致性备份加密保存在另一台设备。在线 SQLite 应使用 SQLite backup API，或者停止应用后复制 DB、WAL 和 SHM。
- `bash recover-deploy.sh --dry-run` 查看中断部署恢复步骤；必要时无参数执行。失败的常规部署会恢复旧容器及部署前 SQLite；失败候选版本的数据也保留在私有备份中，避免丢失切换期间的写入。
- `bash reset-init.sh --yes --dry-run` 预览数据库重建；去掉 dry-run 会备份旧库并重置账户和文章互动指标，简历从私有快照恢复。不要删除资源仓库。
- 不要把私有备份、.env、导出简历或数据库放入代码仓库、公开资源仓库或 Docker 构建上下文。

## 样式与前端结构

`src/app/globals.css` 只负责按顺序加载主题、文档、站点布局、弹窗及交互样式；首页独立入口为 `home.css`，各职责样式在 `src/app/styles/`，简历使用自身样式。两种博客列表共用 `BlogListing`。修改样式先找所属文件，沿用现有主题变量，不在末尾叠加无用覆盖。

## 大模型学习

`/llm-learning/` 是独立静态教材，91 课，保留本地书籍排版。更新教材：在教材项目执行 `node scripts/build.cjs` 与 `python3 scripts/check.py`，再在主站执行 `python3 ops/export-llm-learning.py ~/Desktop/minimind学习`。提交生成的公开 HTML 和资源，勿手改导出文件。
