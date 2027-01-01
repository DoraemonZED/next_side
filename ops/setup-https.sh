#!/usr/bin/env bash
# Enable a free, automatically renewed certificate for a running next-site.
# Usage: bash ops/setup-https.sh [enable|status] [domain]
set -Eeuo pipefail
umask 077
MODE="${1:-enable}"
DOMAIN="${2:-aw2433.top}"
[[ "$MODE" == enable || "$MODE" == status ]] || { echo "Usage: $0 [enable|status] [domain]"; exit 2; }
[[ "$DOMAIN" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z]{2,}$ ]] || { echo 'Invalid domain'; exit 2; }

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT="$(dirname "$REPO")"
DB_DIR="${DB_DIR:-$PARENT/db}"
ENV_FILE="$DB_DIR/.env"
PROXY_DIR="$PARENT/next-caddy"
PROXY_NAME='next-site-caddy'
IMAGE='caddy:2-alpine'
BACKEND=3000
TIMER='next-site-auto-update.timer'
RESTART_TIMER=false
trap 'if $RESTART_TIMER; then systemctl start "$TIMER"; fi' EXIT

status() {
  docker ps --filter "name=^/$PROXY_NAME$" --format '{{.Names}} {{.Status}}'
  docker port next 3000/tcp
  curl -fsS --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" -o /dev/null -w 'HTTPS %{http_code}; certificate verification %{ssl_verify_result}\n' "https://$DOMAIN/"
  curl -sS --max-time 10 --resolve "$DOMAIN:80:127.0.0.1" -o /dev/null -w 'HTTP %{http_code} -> %{redirect_url}\n' "http://$DOMAIN/"
  openssl s_client -connect 127.0.0.1:443 -servername "$DOMAIN" </dev/null 2>/dev/null | openssl x509 -noout -issuer -subject -dates
}
if [[ "$MODE" == status ]]; then status; exit; fi

[[ -r "$ENV_FILE" && -f "$DB_DIR/db.sqlite3" ]] || { echo 'Deploy the app and restore db/.env first.' >&2; exit 1; }
binding="$(docker port next 3000/tcp)"
if [[ "$binding" == "127.0.0.1:$BACKEND" ]]; then old_backend="$BACKEND"
elif grep -qx '0.0.0.0:80' <<<"$binding"; then old_backend=80
else echo 'Unexpected app port; refusing to replace another binding.' >&2; exit 1
fi
install -d -m 700 "$PROXY_DIR"
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull "$IMAGE"

# First acquire TLS on 443 while the existing HTTP site is still available.
config() {
  local file="$PROXY_DIR/$1" port="$2" stage="$3"
  {
    echo '{'
    echo '  acme_ca https://acme-v02.api.letsencrypt.org/directory'
    [[ "$stage" != true ]] || echo '  auto_https disable_redirects'
    echo '}'
    echo "$DOMAIN {"
    echo '  tls {'
    if [[ "$stage" == true ]]; then
      echo '    issuer acme {'
      echo '      disable_http_challenge'
      echo '    }'
    else
      echo '    issuer acme'
    fi
    echo '  }'
    [[ "$stage" == true ]] || echo '  header Strict-Transport-Security "max-age=86400"'
    echo "  reverse_proxy 127.0.0.1:$port"
    echo '}'
  } >"$file"
  chmod 600 "$file"
}
validate() {
  docker run --rm -v "$PROXY_DIR:/etc/caddy:ro" "$IMAGE" caddy validate --config "/etc/caddy/$1" --adapter caddyfile >/dev/null
}
apply_proxy() {
  local file="$1"
  validate "$file"
  cp "$PROXY_DIR/$file" "$PROXY_DIR/Caddyfile.tmp"
  chmod 600 "$PROXY_DIR/Caddyfile.tmp"
  mv "$PROXY_DIR/Caddyfile.tmp" "$PROXY_DIR/Caddyfile"
  if docker container inspect "$PROXY_NAME" >/dev/null 2>&1; then
    [[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$PROXY_NAME")" == host ]] || { echo 'Unexpected proxy network'; return 1; }
    [[ "$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/etc/caddy"}}{{.Source}}{{end}}{{end}}' "$PROXY_NAME")" == "$PROXY_DIR" ]] || { echo 'Unexpected proxy config mount'; return 1; }
    if [[ "$(docker inspect --format '{{.State.Running}}' "$PROXY_NAME")" != true ]]; then docker start "$PROXY_NAME" >/dev/null; fi
    docker exec "$PROXY_NAME" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  else
    docker run -d --init --name "$PROXY_NAME" --network host --restart unless-stopped \
      -v "$PROXY_DIR:/etc/caddy:ro" -v next-site-caddy-data:/data -v next-site-caddy-config:/config "$IMAGE" >/dev/null
  fi
}
wait_tls() {
  local end=$((SECONDS+150))
  while ((SECONDS < end)); do
    curl -fsS --connect-timeout 3 --max-time 6 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/" >/dev/null 2>&1 && return 0
    sleep 3
  done
  docker logs --tail 15 "$PROXY_NAME" >&2
  return 1
}
# Update only deployment keys while holding the same SQLite write lock as resume snapshots.
write_settings() {
  python3 - "$ENV_FILE" "$DB_DIR/db.sqlite3" "$1" "$2" <<'PY'
import os, pathlib, sqlite3, sys, tempfile
path=pathlib.Path(sys.argv[1]); db=sqlite3.connect(sys.argv[2],timeout=15)
db.execute("BEGIN IMMEDIATE")
try:
    lines=path.read_text().splitlines()
    kept=[x for x in lines if x.split("=",1)[0] not in ("HOST_PORT","SITE_HTTPS_ENABLED")]
    body="\n".join(kept+[f"HOST_PORT={sys.argv[3]}",f"SITE_HTTPS_ENABLED={sys.argv[4]}"])+"\n"
    fd,tmp=tempfile.mkstemp(prefix=".https-env-",dir=path.parent)
    try:
        with os.fdopen(fd,"w") as f:
            f.write(body); f.flush(); os.fsync(f.fileno())
        os.chmod(tmp,0o600); os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)
    db.commit()
except Exception:
    db.rollback(); raise
finally:
    db.close()
PY
}
config final.caddy "$BACKEND" false
validate final.caddy
if [[ "$old_backend" == 80 ]]; then
  config stage.caddy 80 true
  apply_proxy stage.caddy
  wait_tls || { echo 'Certificate check failed; original HTTP deployment remains unchanged.' >&2; exit 1; }
fi
if systemctl is-active --quiet "$TIMER"; then
  systemctl stop "$TIMER"; RESTART_TIMER=true
fi
update_state="$(systemctl is-active next-site-auto-update.service || true)"
if [[ "$update_state" == active || "$update_state" == activating ]]; then
  echo 'Automatic deployment is in progress; run again afterwards.' >&2
  exit 1
fi
old_port="$(sed -n 's/^HOST_PORT=//p' "$ENV_FILE" | head -1)"; old_port="${old_port:-80}"
old_tls="$(sed -n 's/^SITE_HTTPS_ENABLED=//p' "$ENV_FILE" | head -1)"; old_tls="${old_tls:-false}"
write_settings "127.0.0.1:$BACKEND" true
if [[ "$old_backend" != "$BACKEND" || "$old_tls" != true ]]; then
  if ! HOST_PORT="127.0.0.1:$BACKEND" NEXT_SITE_SKIP_PULL=1 bash "$REPO/deploy.sh"; then
    write_settings "$old_port" "$old_tls"
    echo 'App deployment failed; restored original settings.' >&2; exit 1
  fi
  # Only mark a healthy, deployed revision; the updater should not rebuild it again.
  if [[ -d /var/lib/next-site-auto-update && "$REPO" == /root/next_side ]]; then
    git -C "$REPO" rev-parse HEAD >/var/lib/next-site-auto-update/deployed-revision.tmp
    mv /var/lib/next-site-auto-update/deployed-revision.tmp /var/lib/next-site-auto-update/deployed-revision
    rm -f /var/lib/next-site-auto-update/failed-revision
  fi
fi
if ! apply_proxy final.caddy; then
  # Keep HTTPS available even if port 80 unexpectedly conflicts.
  config stage.caddy "$BACKEND" true
  apply_proxy stage.caddy
  echo 'HTTP redirect could not start; HTTPS still serves the app.' >&2; exit 1
fi
wait_tls
[[ "$(curl -sS --max-time 10 --resolve "$DOMAIN:80:127.0.0.1" -o /dev/null -w '%{http_code} %{redirect_url}' "http://$DOMAIN/")" == "308 https://$DOMAIN/" ]]
status
