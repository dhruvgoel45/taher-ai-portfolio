#!/usr/bin/env bash
# Deploy the portfolio chatbot (FastAPI backend + React frontend) on Ubuntu EC2.
#
# Usage (from the repo root, as the ubuntu user, NOT with sudo):
#   bash deploy/setup-ec2.sh
#
# Safe to re-run: it reuses the existing venv, .env and systemd service.
set -euo pipefail

APP_DIR="${APP_DIR:-/home/ubuntu/taher-ai-portfolio}"
APP_USER="${APP_USER:-ubuntu}"
SERVICE_NAME="portfolio-chatbot"
BACKEND_DIR="$APP_DIR/backend"
PYTHON_VERSION="3.12"

if [ "$(id -u)" -eq 0 ]; then
  echo "Run this as the normal ubuntu user (not root / sudo). The script calls sudo internally." >&2
  exit 1
fi

if [ ! -d "$BACKEND_DIR" ]; then
  echo "Backend not found at $BACKEND_DIR. Run this from the repo root, or set APP_DIR=/path/to/repo." >&2
  exit 1
fi

echo "==> Installing system packages"
sudo apt-get update -y
sudo apt-get install -y git curl ca-certificates python3-venv nodejs npm
sudo apt-get clean

echo "==> Ensuring swap (1 GB instances only — keep disk free on 2 GB+ instances)"
if ! sudo swapon --show | grep -q .; then
  if [ "$(awk '/MemTotal/ {print $2}' /proc/meminfo)" -lt 1500000 ]; then
    echo "Creating 1G swapfile..."
    sudo fallocate -l 1G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=1024
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
    sudo swapon /swapfile
    grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
  fi
fi

echo "==> Installing uv (Python package manager)"
if [ ! -x "$HOME/.local/bin/uv" ]; then
  curl -LsSf https://astral.sh/uv/install.sh | sh
fi
export PATH="$HOME/.local/bin:$PATH"

echo "==> Cleaning stale caches before Python install"
rm -rf "$HOME/.cache/uv" "$HOME/.cache/pip"

# Some EC2 images mount a small tmpfs on /tmp; extract wheels under $HOME
# (root filesystem) so large packages like pyarrow/lancedb can unpack.
export TMPDIR="$HOME/.uv-tmp"
mkdir -p "$TMPDIR"
rm -rf "$TMPDIR"/*

echo "==> Creating Python $PYTHON_VERSION environment"
cd "$BACKEND_DIR"
uv python install "$PYTHON_VERSION"
uv venv --python "$PYTHON_VERSION" .venv

echo "==> Installing Python dependencies (first run can take several minutes)"
df -h / "$TMPDIR" | tail -n 2
uv pip install --python .venv/bin/python --no-cache -r requirements.txt
rm -rf "$TMPDIR"

if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
  echo
  echo "Created $BACKEND_DIR/.env"
  echo "Fill in your real keys, then run the script again:"
  echo "  nano $BACKEND_DIR/.env"
  echo "  bash $APP_DIR/deploy/setup-ec2.sh"
  exit 0
fi
chmod 600 .env

echo "==> Validating $BACKEND_DIR/.env"
if ! .venv/bin/python - <<'PY'
from dotenv import dotenv_values

vals = dotenv_values(".env")
required = [
    "GITHUB_TOKEN",
    "GOOGLE_API_KEY",
    "MEM0_API_KEY",
    "GMAIL_APP_PASSWORD",
    "QDRANT_URL",
    "QDRANT_API_KEY",
    "ADMIN_EMAIL",
    "ADMIN_PASSWORD",
    "SESSION_SECRET",
]
bad = []
for key in required:
    value = (vals.get(key) or "").strip().strip('"').strip("'")
    if not value or "replace_me" in value or "your-cluster" in value:
        bad.append(key)
if bad:
    print("Missing or placeholder values in backend/.env: " + ", ".join(bad))
    raise SystemExit(1)
print("backend/.env looks complete")
PY
then
  echo "Fix the keys listed above in $BACKEND_DIR/.env (KEY=value, no spaces, no quotes needed) and rerun." >&2
  exit 1
fi

echo "==> Building frontend"
cd "$APP_DIR"
npm ci --no-audit --no-fund
npm run build
# Free disk space on small EC2 volumes; dependencies are reinstalled on next deploy.
rm -rf node_modules "$HOME/.npm"

echo "==> Opening port 8500 in ufw (if ufw is active)"
if command -v ufw >/dev/null 2>&1 && sudo ufw status 2>/dev/null | grep -q "Status: active"; then
  sudo ufw allow 8500/tcp
fi

echo "==> Installing systemd service"
sudo sed \
  -e "s|/home/ubuntu/taher-ai-portfolio|$APP_DIR|g" \
  -e "s|User=ubuntu|User=$APP_USER|g" \
  -e "s|Group=ubuntu|Group=$APP_USER|g" \
  "$APP_DIR/deploy/portfolio-chatbot.service" | sudo tee "/etc/systemd/system/$SERVICE_NAME.service" > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable "$SERVICE_NAME"
sudo systemctl restart "$SERVICE_NAME"

sleep 3
sudo systemctl --no-pager --lines=20 status "$SERVICE_NAME" || true
echo
echo "Done. Health check: curl http://127.0.0.1:8500/health"
echo "Logs: sudo journalctl -u $SERVICE_NAME -f"
