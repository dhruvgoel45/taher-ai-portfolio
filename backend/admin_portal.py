"""Admin portal API: login, job-application tracker, and Overleaf resume bridge.

Everything here uses only the Python standard library + FastAPI so it can be
tested and maintained independently from the CrewAI chatbot stack.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from pydantic import BaseModel

router = APIRouter()

SESSION_COOKIE = "dg_admin_session"
SESSION_TTL_SECONDS = 7 * 24 * 60 * 60

VALID_STATUSES = ("saved", "applied", "interview", "offer", "rejected", "withdrawn")
VALID_PRIORITIES = ("low", "medium", "high")

BASE_DIR = Path(__file__).resolve().parent


# ── Storage ──────────────────────────────────────────────────────────────────

def _db_path() -> Path:
    raw = os.getenv("DATABASE_PATH", "").strip()
    path = Path(raw).expanduser() if raw else BASE_DIR / "data" / "applications.db"
    if not path.is_absolute():
        path = BASE_DIR / path
    return path


@contextmanager
def _db() -> Iterator[sqlite3.Connection]:
    path = _db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=15)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with _db() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS applications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                company TEXT NOT NULL,
                role TEXT NOT NULL,
                job_url TEXT NOT NULL DEFAULT '',
                location TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'saved',
                priority TEXT NOT NULL DEFAULT 'medium',
                applied_date TEXT NOT NULL DEFAULT '',
                next_step_date TEXT NOT NULL DEFAULT '',
                resume_project_id TEXT NOT NULL DEFAULT '',
                resume_label TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_applications_updated ON applications(updated_at)")


init_db()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


# ── Auth helpers ─────────────────────────────────────────────────────────────

def _b64encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64decode(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def _session_secret_configured() -> bool:
    secret = os.getenv("SESSION_SECRET", "").strip()
    return bool(secret) and "replace_me" not in secret.lower()


def _session_secret() -> bytes:
    secret = os.getenv("SESSION_SECRET", "").strip()
    if _session_secret_configured():
        return secret.encode("utf-8")
    # Fall back to a password-derived secret so logins work with only ADMIN_* set.
    # Setting SESSION_SECRET is recommended; changing it signs everyone out.
    return hashlib.sha256(("dg-portfolio-admin:" + os.getenv("ADMIN_PASSWORD", "")).encode("utf-8")).digest()


def _env_file_path() -> Path:
    raw = os.getenv("ENV_FILE", "").strip()
    if raw:
        path = Path(raw).expanduser()
        if not path.is_absolute():
            path = BASE_DIR / path
        return path.resolve()
    return (BASE_DIR / ".env").resolve()


def _env_file_writable() -> bool:
    path = _env_file_path()
    try:
        if path.exists():
            return path.is_file() and os.access(path, os.W_OK)
        return path.parent.exists() and os.access(path.parent, os.W_OK)
    except OSError:
        return False


def _write_env_value(key: str, value: str) -> None:
    """Update or append one KEY=value line in backend/.env atomically.

    Other lines and comments are preserved. Only safe key/value characters are
    accepted so nothing can inject extra environment variables or newlines.
    """
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
        raise ValueError("Invalid environment key.")
    if not value or any(ch in value for ch in "\r\n\x00"):
        raise ValueError("Invalid environment value.")

    path = _env_file_path()
    try:
        existing = path.read_text(encoding="utf-8") if path.exists() else ""
    except OSError as exc:
        raise OSError(f"Could not read {path.name}: {exc}") from exc

    lines = existing.splitlines()
    pattern = re.compile(rf"^\s*(?:export\s+)?{re.escape(key)}\s*=")
    updated = False
    for index, line in enumerate(lines):
        if pattern.match(line):
            lines[index] = f"{key}={value}"
            updated = True
    if not updated:
        lines.append(f"{key}={value}")
    text = "\n".join(lines).rstrip("\n") + "\n"

    tmp_path: str | None = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(prefix=".env.", dir=str(path.parent))
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
        try:
            os.chmod(tmp_path, 0o600)
        except OSError:
            pass
        os.replace(tmp_path, path)
    except OSError as exc:
        if tmp_path:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        raise OSError(f"Could not write {path.name}: {exc}") from exc


def _set_session_cookie(response: Response, token: str, request: Request) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        httponly=True,
        max_age=SESSION_TTL_SECONDS,
        path="/",
        samesite="lax",
        secure=_is_https(request),
    )


def _create_session_token(email: str) -> str:
    payload = _b64encode(
        json.dumps(
            {"sub": email, "exp": int(time.time()) + SESSION_TTL_SECONDS},
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signature = _b64encode(hmac.new(_session_secret(), payload.encode("ascii"), hashlib.sha256).digest())
    return f"{payload}.{signature}"


def _verify_session_token(token: str | None) -> str | None:
    if not token or "." not in token:
        return None
    payload, signature = token.rsplit(".", 1)
    expected = _b64encode(hmac.new(_session_secret(), payload.encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        data = json.loads(_b64decode(payload))
    except Exception:
        return None
    if int(data.get("exp", 0)) < int(time.time()):
        return None
    subject = str(data.get("sub") or "").strip()
    return subject or None


def _token_from_request(request: Request) -> str | None:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        return token
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return None


def _current_admin(request: Request) -> str | None:
    return _verify_session_token(_token_from_request(request))


def require_admin(request: Request) -> str:
    email = _current_admin(request)
    if not email:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated.")
    return email


def _admin_credentials() -> tuple[str, str]:
    email = os.getenv("ADMIN_EMAIL", "").strip()
    password = os.getenv("ADMIN_PASSWORD", "")
    if not email or not password or "replace_me" in email.lower() or "replace_me" in password.lower():
        return "", ""
    return email, password


def _is_https(request: Request) -> bool:
    forwarded = request.headers.get("x-forwarded-proto", "")
    scheme = forwarded.split(",")[0].strip() if forwarded else request.url.scheme
    return scheme == "https"


# Simple in-memory brute-force guard (per process; resets on restart).
_failed_logins: dict[str, list[float]] = {}
LOGIN_WINDOW_SECONDS = 10 * 60
LOGIN_MAX_FAILURES = 10


def _client_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _too_many_attempts(key: str) -> bool:
    cutoff = time.time() - LOGIN_WINDOW_SECONDS
    attempts = [t for t in _failed_logins.get(key, []) if t > cutoff]
    _failed_logins[key] = attempts
    return len(attempts) >= LOGIN_MAX_FAILURES


def _record_failure(key: str) -> None:
    _failed_logins.setdefault(key, []).append(time.time())


# ── Auth endpoints ───────────────────────────────────────────────────────────

class LoginPayload(BaseModel):
    email: str = ""
    password: str = ""


@router.get("/api/auth/me")
def auth_me(request: Request) -> dict[str, Any]:
    email = _current_admin(request)
    return {"authenticated": bool(email), "email": email}


@router.post("/api/auth/login")
def auth_login(payload: LoginPayload, request: Request, response: Response) -> dict[str, Any]:
    admin_email, admin_password = _admin_credentials()
    if not admin_email or not admin_password:
        raise HTTPException(
            status_code=503,
            detail="Admin login is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env and restart the server.",
        )

    key = _client_key(request)
    if _too_many_attempts(key):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Please wait a few minutes and try again.")

    email_ok = hmac.compare_digest(payload.email.strip().lower(), admin_email.lower())
    password_ok = hmac.compare_digest(payload.password, admin_password)
    if not (email_ok and password_ok):
        _record_failure(key)
        raise HTTPException(status_code=401, detail="Incorrect email or password.")

    _failed_logins.pop(key, None)
    token = _create_session_token(admin_email)
    _set_session_cookie(response, token, request)
    return {"authenticated": True, "email": admin_email}


@router.post("/api/auth/logout")
def auth_logout(response: Response) -> dict[str, Any]:
    response.delete_cookie(key=SESSION_COOKIE, path="/", samesite="lax")
    return {"authenticated": False}


# ── Admin setup / security ───────────────────────────────────────────────────

@router.get("/api/admin/security")
def admin_security(_: str = Depends(require_admin)) -> dict[str, Any]:
    return {
        "session_secret_configured": _session_secret_configured(),
        "env_file_writable": _env_file_writable(),
    }


@router.post("/api/admin/session-secret")
def rotate_session_secret(
    request: Request,
    response: Response,
    email: str = Depends(require_admin),
) -> dict[str, Any]:
    """Generate a strong session secret, write it to backend/.env, and re-issue this session's cookie."""
    if not _env_file_writable():
        raise HTTPException(
            status_code=500,
            detail=(
                "backend/.env is not writable by the backend process. "
                f"Check permissions on {_env_file_path().name} in the backend folder."
            ),
        )
    new_secret = secrets.token_hex(32)
    try:
        _write_env_value("SESSION_SECRET", new_secret)
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    os.environ["SESSION_SECRET"] = new_secret
    # Rotate the current browser's cookie so this admin stays signed in;
    # every other existing session is invalidated by the new signing key.
    _set_session_cookie(response, _create_session_token(email), request)
    return {
        "ok": True,
        "session_secret_configured": True,
        "message": "New session secret generated and saved to backend/.env. Other sessions were signed out.",
    }


# ── Application tracker ──────────────────────────────────────────────────────

class ApplicationPayload(BaseModel):
    company: str = ""
    role: str = ""
    job_url: str = ""
    location: str = ""
    source: str = ""
    status: str = "saved"
    priority: str = "medium"
    applied_date: str = ""
    next_step_date: str = ""
    resume_project_id: str = ""
    resume_label: str = ""
    notes: str = ""


DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _clean_text(value: str, field: str, max_len: int, required: bool = False) -> str:
    cleaned = (value or "").strip()
    if required and not cleaned:
        raise HTTPException(status_code=422, detail=f"{field} is required.")
    if len(cleaned) > max_len:
        raise HTTPException(status_code=422, detail=f"{field} must be under {max_len} characters.")
    return cleaned


def _clean_date(value: str, field: str) -> str:
    cleaned = (value or "").strip()
    if cleaned and not DATE_RE.match(cleaned):
        raise HTTPException(status_code=422, detail=f"{field} must use the YYYY-MM-DD format.")
    return cleaned


def _clean_url(value: str) -> str:
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) > 2000:
        raise HTTPException(status_code=422, detail="Job URL is too long.")
    if re.search(r"[\s\x00-\x1f\x7f]", cleaned):
        raise HTTPException(status_code=422, detail="Job URL cannot contain spaces.")
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", cleaned):
        if not re.match(r"^https?://", cleaned, flags=re.IGNORECASE):
            raise HTTPException(status_code=422, detail="Job URL must start with http:// or https://.")
    else:
        cleaned = "https://" + cleaned
    try:
        parsed = urlsplit(cleaned)
        _ = parsed.port
    except ValueError:
        raise HTTPException(status_code=422, detail="Job URL is not a valid web address.")
    if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=422, detail="Job URL must start with http:// or https://.")
    return cleaned


def _clean_application(payload: ApplicationPayload) -> dict[str, Any]:
    status_value = payload.status.strip().lower()
    if status_value not in VALID_STATUSES:
        raise HTTPException(status_code=422, detail=f"Status must be one of: {', '.join(VALID_STATUSES)}.")
    priority = payload.priority.strip().lower()
    if priority not in VALID_PRIORITIES:
        raise HTTPException(status_code=422, detail=f"Priority must be one of: {', '.join(VALID_PRIORITIES)}.")
    return {
        "company": _clean_text(payload.company, "Company", 200, required=True),
        "role": _clean_text(payload.role, "Role", 200, required=True),
        "job_url": _clean_url(payload.job_url),
        "location": _clean_text(payload.location, "Location", 200),
        "source": _clean_text(payload.source, "Source", 100),
        "status": status_value,
        "priority": priority,
        "applied_date": _clean_date(payload.applied_date, "Applied date"),
        "next_step_date": _clean_date(payload.next_step_date, "Next step date"),
        "resume_project_id": _clean_text(payload.resume_project_id, "Resume project", 120),
        "resume_label": _clean_text(payload.resume_label, "Resume label", 200),
        "notes": _clean_text(payload.notes, "Notes", 5000),
    }


def _fetch_application(conn: sqlite3.Connection, app_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM applications WHERE id = ?", (app_id,)).fetchone()
    return dict(row) if row else None


@router.get("/api/applications")
def list_applications(_: str = Depends(require_admin)) -> dict[str, Any]:
    with _db() as conn:
        rows = conn.execute("SELECT * FROM applications ORDER BY updated_at DESC, id DESC").fetchall()
    applications = [dict(row) for row in rows]
    return {"applications": applications, "count": len(applications)}


@router.post("/api/applications", status_code=201)
def create_application(payload: ApplicationPayload, _: str = Depends(require_admin)) -> dict[str, Any]:
    data = _clean_application(payload)
    now = _now_iso()
    with _db() as conn:
        cursor = conn.execute(
            """
            INSERT INTO applications (
                company, role, job_url, location, source, status, priority,
                applied_date, next_step_date, resume_project_id, resume_label,
                notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["company"], data["role"], data["job_url"], data["location"], data["source"],
                data["status"], data["priority"], data["applied_date"], data["next_step_date"],
                data["resume_project_id"], data["resume_label"], data["notes"], now, now,
            ),
        )
        app_id = int(cursor.lastrowid)
        created = _fetch_application(conn, app_id)
    return {"application": created}


@router.put("/api/applications/{app_id}")
def update_application(app_id: int, payload: ApplicationPayload, _: str = Depends(require_admin)) -> dict[str, Any]:
    data = _clean_application(payload)
    now = _now_iso()
    with _db() as conn:
        exists = conn.execute("SELECT id FROM applications WHERE id = ?", (app_id,)).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail="Application not found.")
        conn.execute(
            """
            UPDATE applications SET
                company = ?, role = ?, job_url = ?, location = ?, source = ?,
                status = ?, priority = ?, applied_date = ?, next_step_date = ?,
                resume_project_id = ?, resume_label = ?, notes = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                data["company"], data["role"], data["job_url"], data["location"], data["source"],
                data["status"], data["priority"], data["applied_date"], data["next_step_date"],
                data["resume_project_id"], data["resume_label"], data["notes"], now, app_id,
            ),
        )
        updated = _fetch_application(conn, app_id)
    return {"application": updated}


@router.delete("/api/applications/{app_id}")
def delete_application(app_id: int, _: str = Depends(require_admin)) -> dict[str, Any]:
    with _db() as conn:
        cursor = conn.execute("DELETE FROM applications WHERE id = ?", (app_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Application not found.")
    return {"deleted": True, "id": app_id}


# ── Overleaf MCP bridge ──────────────────────────────────────────────────────

PROJECT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _overleaf_dir() -> Path:
    raw = os.getenv("OVERLEAF_DIR", "").strip()
    if raw:
        return Path(raw).expanduser().resolve()
    return (BASE_DIR.parent / "overleaf-resume-master").resolve()


def _overleaf_paths() -> tuple[Path, Path | None, bool]:
    base = _overleaf_dir()
    candidates = [
        base / ".venv" / "Scripts" / "python.exe",
        base / ".venv" / "bin" / "python",
    ]
    python_bin = next((p for p in candidates if p.exists()), None)
    bridge = base / "scripts" / "mcp_bridge.py"
    configured = bool(python_bin and bridge.exists())
    has_session = (base / ".auth" / "storage_state.json").exists()
    return base, (python_bin if configured else None), has_session


# A login browser launched from the dashboard runs on the machine hosting the
# backend. It only works when that machine has a desktop display (e.g. running
# locally on Windows/macOS, or Linux with DISPLAY). On a headless EC2 box use
# the "upload storage_state.json" fallback instead.
_overleaf_login_proc: subprocess.Popen[bytes] | None = None
OVERLEAF_SESSION_MAX_BYTES = 2 * 1024 * 1024

# In-dashboard interactive login: a headless Playwright browser runs inside
# overleaf-resume-master/.venv and the backend relays screenshots and input
# events. This works on headless EC2 because no desktop display is needed.
_remote_browser_proc: asyncio.subprocess.Process | None = None
_remote_browser_seq = 0
_remote_browser_window_mode = False
_remote_browser_locks: dict[int, asyncio.Lock] = {}
REMOTE_BROWSER_MAX_LINE = 8 * 1024 * 1024


def _remote_browser_lock() -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    lock = _remote_browser_locks.get(id(loop))
    if lock is None:
        lock = asyncio.Lock()
        _remote_browser_locks[id(loop)] = lock
    return lock


def _remote_browser_log_path() -> Path:
    return _overleaf_dir() / ".auth" / "remote_browser.log"


def _remote_browser_log_tail() -> str:
    try:
        raw = _remote_browser_log_path().read_text(encoding="utf-8", errors="replace")
        lines = [line.strip() for line in raw.splitlines() if line.strip()]
        return "\n".join(lines[-6:])[-800:]
    except OSError:
        return ""


def _remote_browser_active() -> bool:
    proc = _remote_browser_proc
    return proc is not None and proc.returncode is None


def _overleaf_login_log_path() -> Path:
    return _overleaf_dir() / ".auth" / "login.log"


def _display_available() -> bool:
    if os.name == "nt" or sys.platform == "darwin":
        return True
    return bool(os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY") or os.getenv("OVERLEAF_FORCE_HEADFUL"))


def _overleaf_login_state() -> dict[str, Any]:
    global _overleaf_login_proc
    proc = _overleaf_login_proc
    if proc is None:
        return {"running": False, "exit_code": None, "log_tail": ""}
    running = proc.poll() is None
    if running:
        return {"running": True, "exit_code": None, "log_tail": ""}
    log_tail = ""
    try:
        raw = _overleaf_login_log_path().read_text(encoding="utf-8", errors="replace")
        lines = [line.strip() for line in raw.splitlines() if line.strip()]
        log_tail = "\n".join(lines[-8:])[-1200:]
    except OSError:
        pass
    # Keep the finished process handle so status polls can still report the log
    # tail even if one response is missed. The next login launch replaces it.
    return {"running": False, "exit_code": proc.returncode, "log_tail": log_tail}


def _extract_json_line(output: str) -> Any:
    for line in reversed(output.splitlines()):
        line = line.strip()
        if not line:
            continue
        if line[0] in "{[":
            try:
                return json.loads(line)
            except json.JSONDecodeError:
                continue
    return None


async def _run_overleaf_bridge(action: str, *args: str, timeout: float = 90) -> dict[str, Any]:
    base, python_bin, _ = _overleaf_paths()
    bridge = base / "scripts" / "mcp_bridge.py"
    if python_bin is None:
        raise HTTPException(
            status_code=503,
            detail=(
                "Overleaf MCP is not set up on this server. Follow overleaf-resume-master/README.md "
                "(create .venv, install requirements, run playwright install chromium), then log in once."
            ),
        )
    env = os.environ.copy()
    env["HEADLESS"] = "true"
    env["PYTHONIOENCODING"] = "utf-8"
    proc: asyncio.subprocess.Process | None = None
    try:
        proc = await asyncio.create_subprocess_exec(
            str(python_bin), str(bridge), action, *args,
            cwd=str(base), env=env,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        if proc is not None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
        raise HTTPException(status_code=504, detail="Overleaf request timed out. Try again in a moment.")
    except OSError as exc:
        raise HTTPException(status_code=503, detail=f"Could not start the Overleaf bridge: {exc}")

    out = (stdout or b"").decode("utf-8", "replace").strip()
    err = (stderr or b"").decode("utf-8", "replace").strip()
    data = _extract_json_line(out)
    if isinstance(data, dict) and data.get("error"):
        raise HTTPException(status_code=400, detail=str(data["error"]))
    if proc.returncode != 0 or not isinstance(data, dict):
        detail = err.splitlines()[-1] if err else "The Overleaf bridge did not return a valid response."
        raise HTTPException(status_code=502, detail=detail)
    return data


class OverleafProjectPayload(BaseModel):
    project_id: str = ""


class OverleafPushPayload(BaseModel):
    project_id: str = ""
    file_path: str = ""


def _validate_project_id(project_id: str) -> str:
    cleaned = project_id.strip()
    if not PROJECT_ID_RE.match(cleaned):
        raise HTTPException(status_code=422, detail="Invalid Overleaf project id.")
    return cleaned


@router.get("/api/overleaf/status")
async def overleaf_status(_: str = Depends(require_admin)) -> dict[str, Any]:
    login_state = _overleaf_login_state()
    base, python_bin, has_session = _overleaf_paths()
    remote_active = _remote_browser_active()
    runtime: dict[str, Any] = {
        "login_running": login_state["running"],
        "browser_launch_supported": _display_available(),
        "remote_login_supported": bool(python_bin and (base / "scripts" / "remote_browser.py").is_file()),
        "remote_login_active": remote_active,
        "remote_login_window": bool(remote_active and _remote_browser_window_mode),
    }
    if login_state["log_tail"]:
        runtime["login_log"] = login_state["log_tail"]

    if python_bin is None:
        return {
            "configured": False,
            "logged_in": False,
            "message": "Overleaf MCP is not set up on this server. Follow overleaf-resume-master/README.md to install it and save a login session.",
            **runtime,
        }
    if login_state["running"]:
        return {
            "configured": True,
            "logged_in": False,
            "message": "Waiting for you to finish signing in to Overleaf in the opened browser window…",
            **runtime,
        }
    if _remote_browser_active():
        return {
            "configured": True,
            "logged_in": False,
            "message": "The Overleaf sign-in browser is open in Setup. Finish signing in there.",
            **runtime,
        }
    if not has_session:
        return {
            "configured": True,
            "logged_in": False,
            "message": "No saved Overleaf session yet. Sign in from Setup or upload a saved storage_state.json.",
            **runtime,
        }
    try:
        data = await _run_overleaf_bridge("status", timeout=45)
        return {
            "configured": True,
            "logged_in": bool(data.get("logged_in")),
            "message": str(data.get("message") or ""),
            **runtime,
        }
    except HTTPException as exc:
        return {"configured": True, "logged_in": False, "message": str(exc.detail), **runtime}


@router.post("/api/overleaf/login")
async def overleaf_start_login(_: str = Depends(require_admin)) -> dict[str, Any]:
    global _overleaf_login_proc
    base, python_bin, _ = _overleaf_paths()
    script = base / "scripts" / "overleaf_login.py"
    if python_bin is None or not script.is_file():
        raise HTTPException(
            status_code=503,
            detail="Overleaf MCP is not set up on this server. Install its virtualenv, dependencies, and Playwright Chromium first.",
        )
    if not _display_available():
        raise HTTPException(
            status_code=409,
            detail=(
                "This server has no desktop display, so it cannot open a login browser window. "
                "Run scripts/overleaf_login.py on your computer, then upload the saved storage_state.json here."
            ),
        )
    current = _overleaf_login_proc
    if current is not None and current.poll() is None:
        return {"started": True, "message": "A login browser window is already open. Finish signing in there."}

    auth_dir = base / ".auth"
    auth_dir.mkdir(parents=True, exist_ok=True)
    log_path = auth_dir / "login.log"
    env = os.environ.copy()
    env["HEADLESS"] = "false"
    env["PYTHONIOENCODING"] = "utf-8"
    popen_kwargs: dict[str, Any] = {}
    if os.name == "nt":
        popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    else:
        popen_kwargs["start_new_session"] = True
    try:
        with open(log_path, "wb") as log_handle:
            proc = subprocess.Popen(
                [str(python_bin), str(script)],
                cwd=str(base),
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=log_handle,
                stderr=subprocess.STDOUT,
                **popen_kwargs,
            )
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not launch the Overleaf login browser: {exc}")
    _overleaf_login_proc = proc
    return {
        "started": True,
        "message": "Login browser opened on the machine running the backend. Sign in to Overleaf in that window.",
    }


@router.post("/api/overleaf/session")
async def overleaf_upload_session(
    file: UploadFile = File(...),
    _: str = Depends(require_admin),
) -> dict[str, Any]:
    base, python_bin, _ = _overleaf_paths()
    if python_bin is None:
        raise HTTPException(
            status_code=503,
            detail="Overleaf MCP is not set up on this server. Install its virtualenv, dependencies, and Playwright Chromium first.",
        )
    raw = await file.read(OVERLEAF_SESSION_MAX_BYTES + 1)
    if len(raw) > OVERLEAF_SESSION_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Session file is too large (max 2 MB).")
    if not raw.strip():
        raise HTTPException(status_code=422, detail="The uploaded session file is empty.")
    try:
        data = json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise HTTPException(status_code=422, detail="The uploaded file is not valid JSON.")
    if (
        not isinstance(data, dict)
        or not isinstance(data.get("cookies"), list)
        or not isinstance(data.get("origins"), list)
    ):
        raise HTTPException(
            status_code=422,
            detail="Upload the Playwright storage_state.json file created by overleaf_login.py.",
        )
    if not data["cookies"]:
        raise HTTPException(status_code=422, detail="The session file does not contain any login cookies.")

    auth_dir = base / ".auth"
    target = auth_dir / "storage_state.json"
    tmp_path = auth_dir / "storage_state.json.tmp"
    try:
        auth_dir.mkdir(parents=True, exist_ok=True)
        tmp_path.write_bytes(raw)
        try:
            os.chmod(tmp_path, 0o600)
        except OSError:
            pass
        os.replace(tmp_path, target)
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not save the Overleaf session file: {exc}")

    try:
        data_status = await _run_overleaf_bridge("status", timeout=45)
        logged_in = bool(data_status.get("logged_in"))
        message = str(data_status.get("message") or ("Logged in to Overleaf." if logged_in else "Overleaf rejected this session."))
    except HTTPException as exc:
        return {
            "ok": False,
            "logged_in": False,
            "message": f"Session file saved, but verification failed: {exc.detail}",
        }
    return {"ok": logged_in, "logged_in": logged_in, "message": message}


# ── In-dashboard Overleaf sign-in browser ────────────────────────────────────

class OverleafBrowserActionPayload(BaseModel):
    type: str = ""
    x: float | None = None
    y: float | None = None
    text: str | None = None
    key: str | None = None
    dy: int | None = None
    capture: bool = True


async def _stop_remote_browser_locked() -> None:
    global _remote_browser_proc, _remote_browser_window_mode
    proc = _remote_browser_proc
    _remote_browser_proc = None
    _remote_browser_window_mode = False
    if proc is None:
        return
    try:
        if proc.returncode is None and proc.stdin is not None:
            try:
                proc.stdin.write(b'{"id":0,"cmd":"stop"}\n')
                await proc.stdin.drain()
            except (BrokenPipeError, ConnectionResetError, RuntimeError):
                pass
        if proc.returncode is None:
            try:
                await asyncio.wait_for(proc.wait(), timeout=4)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()
    except ProcessLookupError:
        pass


async def _remote_browser_request_locked(payload: dict[str, Any], timeout: float = 75) -> dict[str, Any]:
    """Send one JSON request to the running remote-browser process and read its reply."""
    global _remote_browser_seq
    proc = _remote_browser_proc
    if proc is None or proc.returncode is not None or proc.stdin is None or proc.stdout is None:
        if proc is not None:
            _remote_browser_proc_cleanup()
        raise HTTPException(
            status_code=409,
            detail="The Overleaf sign-in browser is not running. Click \"Sign in inside dashboard\" to reopen it.",
        )
    _remote_browser_seq += 1
    request = {**payload, "id": _remote_browser_seq}
    try:
        proc.stdin.write((json.dumps(request) + "\n").encode("utf-8"))
        await proc.stdin.drain()
        raw = await asyncio.wait_for(proc.stdout.readline(), timeout=timeout)
    except asyncio.TimeoutError:
        await _stop_remote_browser_locked()
        raise HTTPException(status_code=504, detail="The Overleaf sign-in browser stopped responding. Reopen it and try again.")
    except (BrokenPipeError, ConnectionResetError, OSError, RuntimeError):
        await _stop_remote_browser_locked()
        raise HTTPException(status_code=502, detail="The Overleaf sign-in browser closed unexpectedly. Reopen it and try again.")
    if not raw:
        code = proc.returncode
        await _stop_remote_browser_locked()
        detail = _remote_browser_log_tail() or f"The Overleaf sign-in browser exited (code {code})."
        raise HTTPException(status_code=502, detail=detail)
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except json.JSONDecodeError:
        await _stop_remote_browser_locked()
        raise HTTPException(status_code=502, detail="The Overleaf sign-in browser returned an invalid response.")
    if not isinstance(data, dict) or not data.get("ok"):
        message = str((data or {}).get("error") if isinstance(data, dict) else "") or "Overleaf sign-in browser action failed."
        raise HTTPException(status_code=502, detail=message)
    return data


def _remote_browser_proc_cleanup() -> None:
    global _remote_browser_proc
    proc = _remote_browser_proc
    _remote_browser_proc = None
    if proc is not None and proc.returncode is None:
        try:
            proc.kill()
        except ProcessLookupError:
            pass


async def _launch_remote_browser_locked(base: Path, python_bin: Path, script: Path) -> dict[str, Any]:
    global _remote_browser_proc
    auth_dir = base / ".auth"
    try:
        auth_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not create the Overleaf auth folder: {exc}")
    env = os.environ.copy()
    env["HEADLESS"] = "true"
    env["PYTHONIOENCODING"] = "utf-8"
    log_path = _remote_browser_log_path()
    try:
        log_handle = open(log_path, "wb")
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not open the Overleaf browser log: {exc}")
    try:
        proc = await asyncio.create_subprocess_exec(
            str(python_bin), str(script),
            cwd=str(base), env=env,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=log_handle,
            limit=REMOTE_BROWSER_MAX_LINE,
        )
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not start the Overleaf sign-in browser: {exc}")
    finally:
        log_handle.close()
    _remote_browser_proc = proc
    try:
        return await _remote_browser_request_locked({"cmd": "start"}, timeout=75)
    except HTTPException as exc:
        log_tail = _remote_browser_log_tail()
        await _stop_remote_browser_locked()
        detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
        if log_tail and log_tail not in detail:
            detail = f"{detail}\n\nBrowser log:\n{log_tail}"
        raise HTTPException(status_code=exc.status_code, detail=detail) from exc


async def _finalize_remote_snapshot_locked(data: dict[str, Any]) -> dict[str, Any]:
    """Stop the remote browser once login succeeded, and lock down the saved session file."""
    if not data.get("connected"):
        return data
    await _stop_remote_browser_locked()
    try:
        session_file = _overleaf_dir() / ".auth" / "storage_state.json"
        if session_file.exists():
            os.chmod(session_file, 0o600)
    except OSError:
        pass
    return data


@router.post("/api/overleaf/browser/start")
async def overleaf_browser_start(window: bool = False, _: str = Depends(require_admin)) -> dict[str, Any]:
    global _remote_browser_window_mode
    base, python_bin, _ = _overleaf_paths()
    script = base / "scripts" / "remote_browser.py"
    if python_bin is None or not script.is_file():
        raise HTTPException(
            status_code=503,
            detail=(
                "The in-dashboard Overleaf sign-in browser is not available on this server. "
                "Install overleaf-resume-master requirements and Playwright Chromium, then restart the backend."
            ),
        )
    async with _remote_browser_lock():
        if _remote_browser_active():
            try:
                data = await _remote_browser_request_locked({"cmd": "screenshot"})
                _remote_browser_window_mode = window
            except HTTPException:
                await _stop_remote_browser_locked()
                _remote_browser_window_mode = window
                data = await _launch_remote_browser_locked(base, python_bin, script)
        else:
            await _stop_remote_browser_locked()
            _remote_browser_window_mode = window
            data = await _launch_remote_browser_locked(base, python_bin, script)
        if data.get("connected") and not data.get("image"):
            # Already signed in; no interactive panel needed.
            await _stop_remote_browser_locked()
        else:
            data = await _finalize_remote_snapshot_locked(data)
    return data


@router.get("/api/overleaf/browser/screenshot")
async def overleaf_browser_screenshot(_: str = Depends(require_admin)) -> dict[str, Any]:
    async with _remote_browser_lock():
        data = await _remote_browser_request_locked({"cmd": "screenshot"})
        data = await _finalize_remote_snapshot_locked(data)
    return data


@router.post("/api/overleaf/browser/action")
async def overleaf_browser_action(
    payload: OverleafBrowserActionPayload,
    _: str = Depends(require_admin),
) -> dict[str, Any]:
    action_type = payload.type.strip()
    if action_type not in {"click", "text", "key", "scroll", "reload", "back"}:
        raise HTTPException(status_code=422, detail="Unsupported browser action.")
    request: dict[str, Any] = {"cmd": "action", "type": action_type}
    if action_type == "click":
        if payload.x is None or payload.y is None:
            raise HTTPException(status_code=422, detail="Click coordinates are required.")
        request["x"] = payload.x
        request["y"] = payload.y
    elif action_type == "text":
        request["text"] = (payload.text or "")[:4000]
    elif action_type == "key":
        request["key"] = payload.key or ""
    elif action_type == "scroll":
        request["dy"] = payload.dy or 0

    async with _remote_browser_lock():
        await _remote_browser_request_locked(request)
        if payload.capture:
            data = await _remote_browser_request_locked({"cmd": "screenshot"})
            data = await _finalize_remote_snapshot_locked(data)
            return data
        # Input-only actions (typing/scroll) skip the screenshot for speed; the
        # dashboard polls for a fresh frame shortly afterwards.
        return {"ok": True, "action": action_type}


@router.post("/api/overleaf/browser/close")
async def overleaf_browser_close(_: str = Depends(require_admin)) -> dict[str, Any]:
    async with _remote_browser_lock():
        await _stop_remote_browser_locked()
    return {"closed": True}


@router.get("/api/overleaf/projects")
async def overleaf_projects(_: str = Depends(require_admin)) -> dict[str, Any]:
    data = await _run_overleaf_bridge("projects", timeout=90)
    projects = data.get("projects", [])
    return {"projects": projects if isinstance(projects, list) else []}


@router.post("/api/overleaf/pull")
async def overleaf_pull(payload: OverleafProjectPayload, _: str = Depends(require_admin)) -> dict[str, Any]:
    project_id = _validate_project_id(payload.project_id)
    return await _run_overleaf_bridge("pull", project_id, timeout=180)


@router.post("/api/overleaf/push")
async def overleaf_push(payload: OverleafPushPayload, _: str = Depends(require_admin)) -> dict[str, Any]:
    project_id = _validate_project_id(payload.project_id)
    file_path = payload.file_path.strip()
    if not file_path:
        raise HTTPException(status_code=422, detail="file_path is required.")
    return await _run_overleaf_bridge("push", project_id, file_path, timeout=120)
