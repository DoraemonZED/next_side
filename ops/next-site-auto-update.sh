#!/usr/bin/env bash
# Poll only the trusted main branch. Reuse deploy.sh's fast-forward, candidate
# image, health check and rollback; only record a revision after deployment succeeds.
set -Eeuo pipefail
export GIT_TERMINAL_PROMPT=0 GIT_PAGER=cat

REPO="${NEXT_SITE_DIR:-/root/next_side}"
EXPECTED_REMOTE="${NEXT_SITE_REMOTE:-https://github.com/DoraemonZED/next_side.git}"
STATE="${NEXT_SITE_STATE_DIR:-/var/lib/next-site-auto-update}"
LOCK="${NEXT_SITE_LOCK_FILE:-/run/lock/next-site-auto-update.lock}"
BRANCH=main
RETRY_SECONDS="${NEXT_SITE_RETRY_SECONDS:-600}"

log() { printf '%s %s\n' "$(date -Is)" "$*"; }
install -d -m 0700 "$STATE"
exec 9>"$LOCK"
flock -n 9 || exit 0

[[ -d "$REPO/.git" && -f "$REPO/deploy.sh" ]] || { log "Unrecognized checkout; skipping."; exit 1; }
cd "$REPO"
[[ "$(git branch --show-current)" == "$BRANCH" ]] || { log "Skipping: checkout is not main."; exit 1; }
[[ "$(git remote get-url origin)" == "$EXPECTED_REMOTE" ]] || { log "Skipping: unexpected origin."; exit 1; }
# Never overwrite server-side changes, including unexpected untracked files.
[[ -z "$(git status --porcelain --untracked-files=normal)" ]] || { log "Skipping: working tree is not clean."; exit 1; }
# A manual deployment already in progress has its own lock.
[[ ! -d .deploy.lock ]] || { log "Manual deployment in progress; skipping."; exit 0; }

# Use existing Git credentials. No token is written to this script or logs.
timeout 90s git fetch --quiet --no-tags origin "$BRANCH"
target="$(git rev-parse "refs/remotes/origin/$BRANCH")"
head="$(git rev-parse HEAD)"
[[ "$(git merge-base "$head" "$target")" == "$head" ]] || { log "Skipping: local main is not an ancestor of remote main."; exit 1; }

deployed="$(cat "$STATE/deployed-revision" 2>/dev/null || true)"
if [[ "$target" == "$deployed" && "$head" == "$target" ]]; then
  log "No new main commit."
  exit 0
fi

# Do not continuously rebuild the same failed revision. A newer commit can deploy immediately.
failed_revision= failed_at=0
if [[ -r "$STATE/failed-revision" ]]; then
  read -r failed_revision failed_at < "$STATE/failed-revision" || true
fi
now="$(date +%s)"
if [[ "$failed_revision" == "$target" && "$failed_at" =~ ^[0-9]+$ ]] &&
   (( now - failed_at < RETRY_SECONDS )); then
  exit 0
fi

log "New target ${target:0:12} (last successful ${deployed:0:12}); deploying."
# Deploy with the script belonging to the target revision, not the previous one.
git merge --ff-only "$target"
if NEXT_SITE_SKIP_PULL=1 bash ./deploy.sh; then
  actual="$(git rev-parse HEAD)"
  printf '%s\n' "$actual" > "$STATE/deployed-revision.tmp"
  mv "$STATE/deployed-revision.tmp" "$STATE/deployed-revision"
  rm -f "$STATE/failed-revision"
  log "Deployment succeeded: $actual"
else
  result=$?
  printf '%s %s\n' "$target" "$(date +%s)" > "$STATE/failed-revision.tmp"
  mv "$STATE/failed-revision.tmp" "$STATE/failed-revision"
  log "Deployment failed (exit $result). Retrying same revision after $RETRY_SECONDS seconds; inspect deploy.sh rollback and journal."
  exit "$result"
fi
