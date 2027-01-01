#!/bin/sh
# 如果误用 `sh deploy.sh`，自动切换到 Bash。下面使用了 Bash 的 pipefail 和 [[ ... ]]。
if [ -z "${BASH_VERSION:-}" ]; then
  exec bash "$0" "$@"
fi

# =============================================================================
# 部署流程
#
# 1. 检查 Git、Docker 和部署锁，避免两个部署同时操作同一个容器。
# 2. 拉取当前代码仓库的最新提交；构建失败时，线上旧服务不会停止。
# 3. 读取 db/.env（首次迁移旧配置），确认启动所需变量存在。
# 4. 首次部署时创建 blog、game、db 三个持久化目录；按配置克隆两个资源仓库。
# 5. 构建一个带时间戳的候选镜像。
# 6. 将旧 next 容器改名为 next-deploy-backup，再启动新的 next 容器。
# 7. 在容器内访问首页；成功后标记候选镜像为 next-site:latest，并删除旧容器。
# 8. 任一后续步骤失败时，删除新容器、恢复旧容器，并释放部署锁。
#
# 常用命令：
#   bash deploy.sh
#   HOST_PORT=8080 bash deploy.sh
#   DEPLOY_ENV_FILE=/etc/next-site.env bash deploy.sh
# =============================================================================

set -Eeuo pipefail

# cleanup() 需要在 main() 退出后读取这些值，因此不使用 local。
CONTAINER_NAME='next'
LATEST_IMAGE='next-site:latest'
BACKUP_CONTAINER='next-deploy-backup'
CANDIDATE_IMAGE=''
LOCK_DIR=''
TEMP_ENV_FILE=''
DB_BACKUP_DIR=''
OLD_CONTAINER_RUNNING=false
OLD_CONTAINER_RENAMED=false
NEW_CONTAINER_STARTED=false
DEPLOY_SUCCEEDED=false

# 部署失败或被 Ctrl+C 中断时执行。
cleanup() {
  local exit_status=$?
  trap - EXIT INT TERM
  set +e

  if [[ "$DEPLOY_SUCCEEDED" != true ]]; then
    # 新容器未通过健康检查时，先移除它。
    [[ "$NEW_CONTAINER_STARTED" != true ]] || docker rm -f "$CONTAINER_NAME" >/dev/null

    # A failed candidate may already have applied SQL migrations. Preserve
    # its state, restore the coherent old backup, then restart the old image.
    if [[ "$NEW_CONTAINER_STARTED" == true && -n "$DB_BACKUP_DIR" ]]; then
      if ! restore_runtime_database; then
        echo "数据库回退失败；旧容器保留，需从私有备份核对后恢复。" >&2
        OLD_CONTAINER_RUNNING=false
      fi
    fi

    # 旧容器已改名时恢复其名称；原本在运行时也恢复运行状态。
    if [[ "$OLD_CONTAINER_RENAMED" == true ]]; then
      echo '部署失败，正在恢复旧容器……' >&2
      if docker rename "$BACKUP_CONTAINER" "$CONTAINER_NAME" && [[ "$OLD_CONTAINER_RUNNING" == true ]]; then
        docker start "$CONTAINER_NAME"
      fi
    elif [[ "$OLD_CONTAINER_RUNNING" == true ]]; then
      docker start "$CONTAINER_NAME" >/dev/null
    fi
  fi

  # 临时环境文件、候选镜像和目录锁都不应该遗留。
  [[ -z "$TEMP_ENV_FILE" ]] || rm -f "$TEMP_ENV_FILE"
  [[ -z "$CANDIDATE_IMAGE" ]] || docker image rm "$CANDIDATE_IMAGE" >/dev/null 2>&1
  [[ -z "$LOCK_DIR" ]] || rmdir "$LOCK_DIR"
  exit "$exit_status"
}

# 从私有配置文件读取一个 KEY=value。该文件不是 shell 脚本，绝不 source 执行。
env_value() {
  awk -v key="$1" 'index($0, key "=") == 1 { sub(/^[^=]*=/, ""); print; exit }' "$ENV_FILE"
}

# Both resource repositories use the same setup and authentication rules.
# Public resources can be cloned anonymously; the editor needs a PAT to write blog updates.
git_with_content_credentials() {
  local token askpass exit_status
  token="$(env_value GITHUB_PAT)"
  if [[ -z "$token" ]]; then
    GIT_TERMINAL_PROMPT=0 git "$@"
    return
  fi
  askpass="$(mktemp)"
  chmod 700 "$askpass"
  printf '%s\n' '#!/bin/sh' 'case "$1" in' '  *Username*|*username*) printf "%s\n" x-access-token ;;' '  *) printf "%s\n" "$GITHUB_PAT" ;;' 'esac' > "$askpass"
  if GIT_ASKPASS="$askpass" GIT_TERMINAL_PROMPT=0 GITHUB_PAT="$token" git "$@"; then
    exit_status=0
  else
    exit_status=$?
  fi
  rm -f "$askpass"
  return "$exit_status"
}

initialize_content_repository() {
  local kind="$1" directory="$2" repository branch origin
  repository="$(env_value "${kind}_REPO")"
  branch="$(env_value "${kind}_GIT_BRANCH")"
  branch="${branch:-main}"
  [[ -n "$repository" ]] || { mkdir -p "$directory"; return; }
  [[ "$repository" == https://* && "$repository" != *'@'* ]] || { echo "$kind 仓库需配置不含凭据的 HTTPS 地址。" >&2; return 1; }
  git check-ref-format --branch "$branch" >/dev/null
  if [[ -d "$directory/.git" ]]; then
    origin="$(git -C "$directory" remote get-url origin)"
    [[ "${origin%.git}" == "${repository%.git}" && "$(git -C "$directory" branch --show-current)" == "$branch" ]] || {
      echo "$kind 目录的远端或分支与配置不一致，未覆盖。" >&2; return 1;
    }
    # Existing content sync happens inside the app under its process lock.
    if [[ -n "$(git -C "$directory" status --porcelain --untracked-files=normal)" ]]; then
      echo "$kind 存在未提交修改，将保留原样；应用不会自动覆盖。" >&2
    fi
    return
  fi
  if [[ -d "$directory" ]] && [[ -n "$(find "$directory" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
    echo "$kind 目录非空且不是 Git 仓库，未覆盖。" >&2
    return 1
  fi
  rmdir "$directory" 2>/dev/null || true
  git_with_content_credentials clone --single-branch --branch "$branch" "$repository" "$directory"
}

# Migrate startup configuration once into the private database volume.
# The resume snapshot is never copied into the container environment.
prepare_runtime_env() {
  local legacy="$ENV_FILE" destination="$DB_DIR/.env"
  mkdir -p "$DB_DIR"
  chmod 700 "$DB_DIR"
  if [[ ! -f "$destination" ]]; then
    [[ -r "$legacy" ]] || { echo "首次部署请将 .env.example 填写为 $destination（或提供 DEPLOY_ENV_FILE）。" >&2; return 1; }
    (umask 077; cp "$legacy" "$destination.tmp"; chmod 600 "$destination.tmp"; mv "$destination.tmp" "$destination")
  fi
  chmod 600 "$destination"
  ENV_FILE="$destination"
  for key in JWT_SECRET QQ_EMAIL_USER QQ_EMAIL_PASS INITIAL_ADMIN_PASSWORD; do
    grep -Eq "^${key}=.+" "$ENV_FILE" || { echo "运行配置缺少非空的 $key。" >&2; return 1; }
  done
}

# Copy a coherent rollback backup while the old container is stopped.
backup_runtime_database() {
  [[ -f "$DB_DIR/db.sqlite3" ]] || return 0
  local backup="$DB_DIR/deploy-backups/$(date +%Y%m%d-%H%M%S)-$$"
  (umask 077; mkdir -p "$backup"; for part in db.sqlite3 db.sqlite3-wal db.sqlite3-shm .env; do
    [[ ! -f "$DB_DIR/$part" ]] || { cp "$DB_DIR/$part" "$backup/$part"; chmod 600 "$backup/$part"; }
  done)
  DB_BACKUP_DIR="$backup"
  echo "已保存私有部署前备份。"
}

restore_runtime_database() {
  local failed="$DB_BACKUP_DIR/failed-candidate"
  (umask 077; mkdir -m 700 "$failed" || exit 1
    # Retain any changes made by the failed candidate for later recovery.
    for part in db.sqlite3 db.sqlite3-wal db.sqlite3-shm .env; do
      [[ ! -f "$DB_DIR/$part" ]] || mv "$DB_DIR/$part" "$failed/$part" || exit 1
    done
    for part in db.sqlite3 db.sqlite3-wal db.sqlite3-shm .env; do
      [[ ! -f "$DB_BACKUP_DIR/$part" ]] || cp -p "$DB_BACKUP_DIR/$part" "$DB_DIR/$part" || exit 1
    done)
}

# 使用容器内的 HTTP 请求检查 Next.js 已经就绪。
wait_for_service() {
  local deadline=$((SECONDS + STARTUP_TIMEOUT))
  while (( SECONDS < deadline )); do
    if docker exec "$CONTAINER_NAME" node -e '
      const http = require("node:http");
      async function check(path, expected) {
        return new Promise((resolve, reject) => {
          const req = http.get("http://127.0.0.1:3000" + path, res => {
            res.resume();
            res.on("end", () => res.statusCode === expected ? resolve() : reject(new Error("health check")));
          });
          req.setTimeout(3000, () => req.destroy());
          req.on("error", reject);
        });
      }
      Promise.all([check("/",200),check("/resume/",200),check("/api/resume/content/",401)])
        .then(() => process.exit(0)).catch(() => process.exit(1));
    ' >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done

  echo "服务未在 ${STARTUP_TIMEOUT} 秒内就绪；可用 docker logs $CONTAINER_NAME 查看日志。" >&2
  return 1
}

main() {
  # ----- 1. 定位代码仓库并准备配置。 -----
  cd "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
  local repository_dir="$PWD"
  local parent_dir
  parent_dir="$(dirname "$repository_dir")"

  ENV_FILE="${DEPLOY_ENV_FILE:-$repository_dir/.env.local}"
  HOST_PORT="${HOST_PORT:-}"
  STARTUP_TIMEOUT="${STARTUP_TIMEOUT:-120}"
  BLOG_DIR="${BLOG_DIR:-$parent_dir/blog}"
  GAME_DIR="${GAME_DIR:-$parent_dir/game}"
  DB_DIR="${DB_DIR:-$parent_dir/db}"
  CANDIDATE_IMAGE="next-site:deploy-$(date +%s)-$$"

  # ----- 2. 检查依赖并取得同级目录锁。 -----
  for command in git docker; do
    command -v "$command" >/dev/null || { echo "缺少命令：$command" >&2; exit 1; }
  done
  [[ "$STARTUP_TIMEOUT" =~ ^[1-9][0-9]*$ ]] || { echo 'STARTUP_TIMEOUT 必须为正整数。' >&2; exit 1; }
  docker info >/dev/null

  LOCK_DIR="$repository_dir/.deploy.lock"
  mkdir "$LOCK_DIR" 2>/dev/null || { echo "部署锁已存在：$LOCK_DIR；确认没有部署进程后再移除。" >&2; exit 1; }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  # ----- 3. 更新代码；不允许覆盖服务器上手工修改过的已跟踪文件。 -----
  echo '拉取当前分支最新代码……'
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || {
    echo '存在未提交的已跟踪文件修改，请先处理后再部署。' >&2
    exit 1
  }
  if [[ "${NEXT_SITE_SKIP_PULL:-0}" != 1 ]]; then
    local previous_revision
    previous_revision="$(git rev-parse HEAD)"
    git pull --ff-only
    if [[ "$(git rev-parse HEAD)" != "$previous_revision" ]]; then
      # The Git pull may have updated this script. Release the lock and use it.
      rmdir "$LOCK_DIR"
      LOCK_DIR=''
      trap - EXIT INT TERM
      NEXT_SITE_SKIP_PULL=1 exec bash "$repository_dir/deploy.sh"
    fi
  fi

  # ----- 4. 私有配置与现有容器检查。 -----
  local old_container_exists=false
  if docker container inspect "$BACKUP_CONTAINER" >/dev/null 2>&1; then
    echo "存在上次遗留的 $BACKUP_CONTAINER，请检查并恢复或移除后重试。" >&2
    exit 1
  fi
  if docker container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
    old_container_exists=true
    OLD_CONTAINER_RUNNING="$(docker inspect --format '{{.State.Running}}' "$CONTAINER_NAME")"
  fi

  prepare_runtime_env
  HOST_PORT="${HOST_PORT:-$(env_value HOST_PORT)}"
  HOST_PORT="${HOST_PORT:-80}"

  # ----- 5. 准备独立资源目录 -----
  initialize_content_repository BLOG "$BLOG_DIR"
  initialize_content_repository GAME "$GAME_DIR"
  mkdir -p "$BLOG_DIR" "$GAME_DIR" "$DB_DIR"
  BLOG_DIR="$(cd "$BLOG_DIR" && pwd)"
  GAME_DIR="$(cd "$GAME_DIR" && pwd)"
  DB_DIR="$(cd "$DB_DIR" && pwd)"

  # ----- 6. 构建候选镜像。旧服务持续运行到构建完成。 -----
  echo '构建镜像，旧服务继续运行……'
  docker build -t "$CANDIDATE_IMAGE" .

  # ----- 7. 切换容器：先保留旧容器作回退，再启动新容器。 -----
  if [[ "$old_container_exists" == true ]]; then
    docker stop "$CONTAINER_NAME"
    backup_runtime_database
    docker rename "$CONTAINER_NAME" "$BACKUP_CONTAINER"
    OLD_CONTAINER_RENAMED=true
  fi

  # Do not pass private resume content through docker inspect or into app process env.
  TEMP_ENV_FILE="$(mktemp)"
  chmod 600 "$TEMP_ENV_FILE"
  grep -E '^(JWT_|QQ_|LOGIN_VERIFICATION_EMAIL=|INITIAL_ADMIN_|GITHUB_PAT=|BLOG_|GAME_|SITE_HTTPS_ENABLED=)' "$ENV_FILE" > "$TEMP_ENV_FILE"
  echo '启动新服务……'
  NEW_CONTAINER_STARTED=true
  docker run -d --init --name "$CONTAINER_NAME" -u root -p "$HOST_PORT:3000" \
    --mount "type=bind,source=$BLOG_DIR,target=/app/blog" \
    --mount "type=bind,source=$GAME_DIR,target=/app/game" \
    --mount "type=bind,source=$DB_DIR,target=/app/db" \
    --env-file "$TEMP_ENV_FILE" \
    -e PORT=3000 \
    -e HOSTNAME=0.0.0.0 \
    --restart always \
    "$CANDIDATE_IMAGE"

  # ----- 8. 只有健康检查成功才确认新版本，并删除旧容器。 -----
  wait_for_service
  docker tag "$CANDIDATE_IMAGE" "$LATEST_IMAGE"
  DEPLOY_SUCCEEDED=true
  [[ "$OLD_CONTAINER_RENAMED" != true ]] || docker rm "$BACKUP_CONTAINER" || echo "服务已部署，但旧容器清理失败：$BACKUP_CONTAINER" >&2

  echo "部署成功：容器 ${CONTAINER_NAME}，镜像 ${LATEST_IMAGE}"
  echo "持久化目录：blog=${BLOG_DIR}，game=${GAME_DIR}，db=${DB_DIR}"
}

main "$@"
