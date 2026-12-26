# EC2 Deployment Guide

The app is one service: `backend/api.py` (FastAPI) serves the JSON API **and** the
built React frontend (`dist/`) on port **8500**. The frontend calls `fetch("/chat")`
with a relative URL, so once both are served by the same FastAPI process on EC2,
everything works from a single URL:

- `http://<EC2_PUBLIC_IP>:8500/` — portfolio website
- `http://<EC2_PUBLIC_IP>:8500/chat` — chatbot API (POST)
- `http://<EC2_PUBLIC_IP>:8500/health` — health check

> **Security warning:** API keys that were shared in chat or screenshots must be
> treated as compromised. Revoke and regenerate the GitHub token, Google API key,
> Mem0 key, Qdrant API key, and Gmail app password **before** putting new values
> in `backend/.env`. Never commit `.env` (it is already in `.gitignore`).

## 1. Push the updated code to GitHub (from your Windows machine)

The deployment files are in this repo (`backend/`, `deploy/`, `.env.example`).
Commit and push them:

```powershell
cd C:\Users\dhruv\OneDrive\Desktop\taher-ai-portfolio
git add -A
git commit -m "Prepare for EC2 deployment"
git push origin main
```

## 2. Open the port in the EC2 Security Group

In AWS Console → **EC2 → Instances → (your instance) → Security → Security groups**:

1. Click the security group → **Edit inbound rules** → **Add rule**
2. Type: **Custom TCP**
3. Port range: **8500**
4. Source: **0.0.0.0/0** (or your IP for testing)
5. Save rules

If you later put Nginx on port 80 (optional section below), open ports 80 and 443 instead.

## 3. Run the setup script on EC2

In your EC2 Instance Connect terminal (the browser terminal from your screenshot):

```bash
# 1. Clone the repo (public, so no token needed)
cd ~
git clone https://github.com/dhruvgoel45/taher-ai-portfolio.git
cd taher-ai-portfolio

# 2. First run: installs system packages, uv, Python 3.12, dependencies,
#    and creates backend/.env from the example.
bash deploy/setup-ec2.sh

# 3. Fill in your NEW (rotated) credentials
nano backend/.env
# Ctrl+O, Enter to save; Ctrl+X to exit

# 4. Run setup again: builds frontend, installs systemd service, starts app
bash deploy/setup-ec2.sh
```

What the script does:

- Installs `git`, `curl`, `nodejs`, `npm`, and creates a 2 GB swap file on 1 GB RAM instances
- Installs `uv` and creates `backend/.venv` with Python 3.12
- Installs `backend/requirements.txt` without pip cache (saves disk space)
- Runs `npm ci && npm run build` at the repo root → creates `dist/`
- Installs `/etc/systemd/system/portfolio-chatbot.service` and starts it
- `backend/.env` is set to `chmod 600`

## 4. Verify

From the EC2 terminal:

```bash
curl http://127.0.0.1:8500/health
# {"message":"fen a 3chiri hh"}

sudo systemctl status portfolio-chatbot
sudo journalctl -u portfolio-chatbot -f     # live logs, Ctrl+C to exit
```

From your browser:

- `http://13.203.159.106:8500/` → portfolio loads, chat widget works
- `http://13.203.159.106:8500/health` → JSON health response

> The public IP can change if you stop/start the instance. Use an Elastic IP
> (or a domain) for a stable address.

## Day-to-day commands

```bash
# Restart / stop / start
sudo systemctl restart portfolio-chatbot
sudo systemctl stop portfolio-chatbot
sudo systemctl start portfolio-chatbot

# Logs
sudo journalctl -u portfolio-chatbot -n 100 --no-pager
sudo journalctl -u portfolio-chatbot -f

# Deploy new code after pushing from your PC
cd ~/taher-ai-portfolio
git pull
bash deploy/setup-ec2.sh

# Edit secrets
nano backend/.env
sudo systemctl restart portfolio-chatbot
```

## Optional: Nginx on port 80 + HTTPS

If you have a domain pointing at the EC2 Elastic IP, run the helper script to
configure Nginx (reverse proxy `127.0.0.1:8500`) and obtain a Let's Encrypt
certificate (ports 80/443 must be open in the Security Group):

```bash
CERTBOT_EMAIL=you@example.com bash deploy/setup-nginx.sh your-domain.com www.your-domain.com
```

Manual equivalent:

```bash
sudo apt-get install -y nginx

sudo tee /etc/nginx/sites-available/portfolio > /dev/null <<'EOF'
server {
    listen 80;
    server_name your-domain.com;

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:8500;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/portfolio /etc/nginx/sites-enabled/portfolio
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Then open ports 80/443 in the Security Group and (optionally) enable HTTPS:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

When using a custom domain, add it to `ALLOWED_ORIGINS` in `backend/.env` only if
the frontend is hosted on a different origin. Same-origin (domain serving both
frontend and API) does not need CORS changes.

## Admin portal (`/login`) and Overleaf resumes

The private job-application tracker lives at `/login`. It stores data in SQLite
at `backend/data/applications.db` (gitignored; back this file up).

1. Add these values to `backend/.env` and restart the service:

   ```bash
   ADMIN_EMAIL=you@example.com
   ADMIN_PASSWORD=use-a-long-password
   ```

   `SESSION_SECRET` is optional — once signed in, open **Setup** in the
   `/login` header and click **Generate & save secret**. It creates a random
   64-character secret, writes it into `backend/.env` safely (other values are
   preserved), signs out other browsers, and keeps your current session alive.
   You can also set `SESSION_SECRET=$(openssl rand -hex 32)` manually.

2. Overleaf MCP setup (the `overleaf-resume-master` folder is part of the repo
   source, but its `.venv`, `.auth` session and pulled `projects/` are local):

   ```bash
   cd ~/taher-ai-portfolio/overleaf-resume-master
   python3 -m venv .venv
   .venv/bin/python -m pip install -r requirements.txt
   .venv/bin/python -m playwright install --with-deps chromium
   mkdir -p .auth
   ```

3. Save an Overleaf login session. Open **Setup → Sign in in new tab** on
   `/login`. A normal browser tab opens `/login/overleaf`, where the server's
   headless Chromium login page is streamed full-size. Because the backend runs
   on EC2, the Overleaf/Google page itself still renders in the server browser
   (not your PC's browser), so it is a live view rather than a native Overleaf
   page; click the fields, type/paste your credentials, and the session is saved
   automatically once you reach your projects. The saved session is reused the
   next time you reconnect, and closing the tab without signing in stops the
   server browser. Restarting the backend is not required.

   If you prefer a native browser window on your own PC, run:

   ```powershell
   overleaf-resume-master\.venv\Scripts\python.exe overleaf-resume-master\scripts\overleaf_login.py
   ```

   and upload `overleaf-resume-master/.auth/storage_state.json` through the
   **Upload storage_state.json** button in **Setup**, or copy it over SSH:

   ```powershell
   scp -i "C:\Users\dhruv\Downloads\portfolio.pem" `
     overleaf-resume-master\.auth\storage_state.json `
     ubuntu@<EC2_IP>:~/taher-ai-portfolio/overleaf-resume-master/.auth/storage_state.json
   ```

   If the sign-in tab reports missing Chromium libraries on EC2, run
   `.venv/bin/python -m playwright install --with-deps chromium` inside
   `overleaf-resume-master` and restart the service.

4. Restart the backend and refresh `/login`. The **Resume library** section
   lists Overleaf projects, lets you pull source files into
   `overleaf-resume-master/projects/`, and link a resume project to each
   application.

For coding-agent use, the repo root has `.mcp.json` (Claude-style) and
`opencode.json` (OpenCode) pointing at the same MCP server. The backend calls
the same actions through `overleaf-resume-master/scripts/mcp_bridge.py`, so the
website dashboard and the MCP tools share one Overleaf session.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Browser can't connect / times out | Add inbound TCP 8500 in the EC2 Security Group (or 80/443 with Nginx). |
| `502`/connection refused from Nginx | `sudo systemctl status portfolio-chatbot` and check `journalctl` logs. |
| Service exits immediately on boot | Usually missing/bad `backend/.env`. Run `cd ~/taher-ai-portfolio/backend && .venv/bin/python -c "import api"` to see the error. |
| Chat replies fail with 500 | Check API keys in `backend/.env` (Gemini/Mem0/Qdrant) and outbound internet access; check logs. |
| Install killed / out of memory | Ensure swap exists (`free -h`; rerun setup script to create it). |
| Overleaf sign-in says Chromium closed immediately | Install Chromium system libraries: `cd ~/taher-ai-portfolio/overleaf-resume-master && .venv/bin/python -m playwright install --with-deps chromium`, then `sudo systemctl restart portfolio-chatbot`. Check `overleaf-resume-master/.auth/remote_browser.log` if it persists. |
| Disk quota exceeded / write failed extracting wheel in `/tmp` | `/tmp` is a small tmpfs on some images; the setup script now uses `$HOME/.uv-tmp` via `TMPDIR`. Free `/tmp` (`sudo rm -rf /tmp/.tmp*`) and rerun `bash deploy/setup-ec2.sh`. |
| Disk full during install | `sudo apt-get clean`, `uv cache clean`, `rm -rf node_modules`, or grow the EBS volume. |
| Port already in use | `sudo lsof -i :8500`; the systemd service owns it — stop any manual `python api.py` / `uvicorn` you started earlier. |
| Frontend not updating | Re-run `npm run build` (via the setup script) — FastAPI serves the contents of repo-root `dist/`. |

## Notes about local vs production

- Locally, `python backend/api.py` starts on port 8500 and serves `dist/` too — run
  `npm run build` first. Vite dev (`npm run dev`, port 5173) does not proxy `/chat`
  by default, so use the built app on 8500 when testing the chatbot.
- Set `PORT=8500` (or another port) in `backend/.env` to change the backend port.
- `FRONTEND_DIST` env var can override the `dist/` location if needed.
