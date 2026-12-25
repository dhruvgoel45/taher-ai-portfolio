from __future__ import annotations

import re

from mcp.server.mcpserver import MCPServer

from . import config
from .overleaf_client import OverleafClient

mcp = MCPServer("overleaf-resume")


def _slugify(name: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9]+", "_", name).strip("_")
    return slug or "project"


@mcp.tool()
async def overleaf_login_status() -> str:
    """Check whether the saved Overleaf browser session is still valid."""
    if not config.STORAGE_STATE_PATH.exists():
        return "No saved session found. Run `python scripts/overleaf_login.py` to log in."
    async with OverleafClient() as client:
        logged_in = await client.is_logged_in()
    return "Logged in." if logged_in else "Session expired. Run `python scripts/overleaf_login.py` again."


@mcp.tool()
async def overleaf_list_projects() -> list[dict]:
    """List the Overleaf account's projects as {project_id, name}.

    You have multiple resume projects in Overleaf - use this first to find
    the project_id of whichever one you want to pull or push.
    """
    async with OverleafClient() as client:
        return await client.list_projects()


@mcp.tool()
async def overleaf_pull(project_id: str, local_dir: str = "") -> str:
    """Download one Overleaf project's source files into a local folder.

    project_id is required (call overleaf_list_projects first to pick one -
    there is no single default project, since multiple resume projects
    exist in this account). If local_dir is omitted, files land in
    projects/<project name>/ under this repo, so different projects don't
    collide. Backs up any existing local .tex/.cls/.sty/.bib files in the
    destination under .backups/ before overwriting.
    """
    async with OverleafClient() as client:
        if not local_dir:
            projects = await client.list_projects()
            name = next((p["name"] for p in projects if p["project_id"] == project_id), project_id)
            local_dir = str(config.PROJECTS_DIR.relative_to(config.PROJECT_ROOT) / _slugify(name))
        dest_dir = config.PROJECT_ROOT / local_dir
        dest_dir.mkdir(parents=True, exist_ok=True)
        files = await client.pull(project_id, dest_dir)
    return f"Pulled {len(files)} file(s) into {local_dir}: {', '.join(files)}"


@mcp.tool()
async def overleaf_push(project_id: str, file_path: str) -> str:
    """Push a local file's current content back into an Overleaf project's online editor.

    project_id is required (call overleaf_list_projects first to pick one).
    file_path is relative to this repo's root, e.g.
    "projects/<your-project-name>/resume.tex".
    """
    local_path = config.PROJECT_ROOT / file_path
    if not local_path.exists():
        return f"Local file not found: {local_path}"
    async with OverleafClient() as client:
        await client.push(project_id, local_path)
    return f"Pushed {file_path} to Overleaf project {project_id}."


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
