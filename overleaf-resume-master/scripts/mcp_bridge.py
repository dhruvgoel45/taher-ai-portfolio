"""JSON CLI bridge for the portfolio admin API.

The MCP server speaks stdio for coding agents; this tiny wrapper exposes the same
Overleaf actions as one-shot JSON commands so the FastAPI backend can run them
inside this repo's own virtualenv:

    python scripts/mcp_bridge.py status
    python scripts/mcp_bridge.py projects
    python scripts/mcp_bridge.py pull <project_id>
    python scripts/mcp_bridge.py push <project_id> <file_path>

Every command prints exactly one JSON object to stdout.
"""

from __future__ import annotations

import asyncio
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from overleaf_mcp import config  # noqa: E402
from overleaf_mcp.overleaf_client import OverleafAuthError, OverleafClient  # noqa: E402

PROJECT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _slugify(name: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_")
    return slug or "project"


def _emit(data: dict) -> None:
    print(json.dumps(data, ensure_ascii=False), flush=True)


def _project_id(raw: str) -> str:
    cleaned = (raw or "").strip()
    if not PROJECT_ID_RE.match(cleaned):
        raise ValueError("Invalid Overleaf project id.")
    return cleaned


async def _run(action: str, args: list[str]) -> dict:
    if action == "status":
        if not config.STORAGE_STATE_PATH.exists():
            return {
                "logged_in": False,
                "message": "No saved Overleaf session found. Run `scripts/overleaf_login.py` to log in.",
            }
        async with OverleafClient() as client:
            logged_in = await client.is_logged_in()
        return {
            "logged_in": logged_in,
            "message": "Logged in to Overleaf." if logged_in else "Overleaf session expired. Run `scripts/overleaf_login.py` again.",
        }

    if action == "projects":
        async with OverleafClient() as client:
            projects = await client.list_projects()
        return {"projects": projects}

    if action == "pull":
        if not args:
            raise ValueError("Missing project_id.")
        project_id = _project_id(args[0])
        async with OverleafClient() as client:
            projects = await client.list_projects()
            name = next((p["name"] for p in projects if p["project_id"] == project_id), project_id)
            dest_dir = config.PROJECTS_DIR / _slugify(name)
            dest_dir.mkdir(parents=True, exist_ok=True)
            files = await client.pull(project_id, dest_dir)
        return {
            "ok": True,
            "name": name,
            "local_dir": dest_dir.relative_to(config.PROJECT_ROOT).as_posix(),
            "files": files,
        }

    if action == "push":
        if len(args) < 2:
            raise ValueError("Usage: push <project_id> <file_path>")
        project_id = _project_id(args[0])
        file_path = args[1].strip()
        local_path = (config.PROJECT_ROOT / file_path).resolve()
        try:
            local_path.relative_to(config.PROJECTS_DIR.resolve())
        except ValueError:
            raise ValueError("file_path must point to a file inside the Overleaf projects/ directory.")
        if not local_path.is_file():
            raise ValueError(f"Local file not found: {file_path}")
        async with OverleafClient() as client:
            await client.push(project_id, local_path)
        return {"ok": True, "message": f"Pushed {file_path} to Overleaf project {project_id}."}

    raise ValueError(f"Unknown action: {action}")


def main() -> None:
    action = sys.argv[1] if len(sys.argv) > 1 else "status"
    args = sys.argv[2:]
    try:
        _emit(asyncio.run(_run(action, args)))
    except OverleafAuthError as exc:
        _emit({"error": str(exc)})
        sys.exit(1)
    except Exception as exc:
        _emit({"error": str(exc)})
        sys.exit(1)


if __name__ == "__main__":
    main()
