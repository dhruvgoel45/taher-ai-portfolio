#!/usr/bin/env bash
# Put the portfolio behind Nginx on ports 80/443 with a Let's Encrypt certificate.
#
# Prerequisites:
#   - Elastic IP associated with the instance
#   - Ports 80 and 443 open in the EC2 Security Group
#   - DNS A record for the domain (and www) pointing to the Elastic IP
#
# Usage (on EC2, as ubuntu user):
#   CERTBOT_EMAIL=you@example.com bash deploy/setup-nginx.sh yourdomain.com www.yourdomain.com
#
# Safe to re-run.
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Usage: CERTBOT_EMAIL=you@example.com bash deploy/setup-nginx.sh <domain> [www.domain ...]" >&2
  exit 1
fi
shift || true
EXTRA_DOMAINS=("$@")

if [ "$(id -u)" -eq 0 ]; then
  echo "Run this as the ubuntu user, not root (the script calls sudo internally)." >&2
  exit 1
fi

echo "==> Installing nginx + certbot"
sudo apt-get update -y
sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo apt-get clean

echo "==> Checking DNS for $DOMAIN"
if getent hosts "$DOMAIN" >/dev/null 2>&1; then
  getent hosts "$DOMAIN" || true
else
  echo "WARNING: $DOMAIN does not resolve yet. Create the DNS A record first, then rerun." >&2
  echo "Nginx will still be configured for HTTP; certificate issuance will fail until DNS propagates." >&2
fi

SERVER_NAMES="$DOMAIN"
for d in "${EXTRA_DOMAINS[@]}"; do
  SERVER_NAMES="$SERVER_NAMES $d"
done

echo "==> Configuring Nginx reverse proxy to 127.0.0.1:8500"
sudo tee /etc/nginx/sites-available/portfolio >/dev/null <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $SERVER_NAMES;

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:8500;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 180s;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/portfolio /etc/nginx/sites-enabled/portfolio
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx

if command -v ufw >/dev/null 2>&1 && sudo ufw status 2>/dev/null | grep -q "Status: active"; then
  sudo ufw allow 'Nginx Full'
fi

echo "==> Requesting Let's Encrypt certificate"
CERTBOT_ARGS=(-d "$DOMAIN" --non-interactive --agree-tos --redirect)
for d in "${EXTRA_DOMAINS[@]}"; do
  CERTBOT_ARGS+=(-d "$d")
done
if [ -n "${CERTBOT_EMAIL:-}" ]; then
  CERTBOT_ARGS+=(--email "$CERTBOT_EMAIL")
else
  CERTBOT_ARGS+=(--register-unsafely-without-email)
fi

if ! sudo certbot --nginx "${CERTBOT_ARGS[@]}"; then
  echo >&2
  echo "Certificate issuance failed. Common causes:" >&2
  echo "  - DNS not pointing to the Elastic IP yet (wait for propagation)" >&2
  echo "  - Port 80 blocked in the EC2 Security Group" >&2
  echo "Nginx is already serving HTTP. After fixing DNS/SG, run:" >&2
  echo "  sudo certbot --nginx -d $DOMAIN ${EXTRA_DOMAINS[*]:-}" >&2
  exit 1
fi

sudo systemctl reload nginx
echo
echo "Done. Open: https://$DOMAIN"
