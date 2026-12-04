#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/flowfits/web-be"
SERVICE="flowfits-web-be.service"
HEALTH_URL="http://127.0.0.1:5000/api/health"

cd "$APP_DIR"

echo "[deploy] fetching origin/main"
git fetch --prune origin main
git reset --hard origin/main

echo "[deploy] installing dependencies"
npm ci --omit=dev --no-audit --no-fund

echo "[deploy] restarting $SERVICE"
sudo systemctl restart "$SERVICE"

echo "[deploy] waiting for health check"
for i in $(seq 1 30); do
  if curl -fsS "$HEALTH_URL" >/dev/null; then
    echo "[deploy] healthy"
    exit 0
  fi
  sleep 1
done

echo "[deploy] health check failed" >&2
sudo systemctl status "$SERVICE" --no-pager -l | tail -60 >&2 || true
exit 1
