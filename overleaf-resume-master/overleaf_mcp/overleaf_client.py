"""Playwright automation of the real Overleaf web UI.

There is no public API for free-plan overleaf.com projects, so this drives
the actual logged-in browser session the same way a human would (menu ->
download source, click a file -> edit -> autosave) instead of reverse
engineering Overleaf's private internal endpoints. The selectors below are
best-effort against Overleaf's current UI and may need small tweaks if
Overleaf changes it - run with HEADLESS=false in .env to watch and adjust.
"""

from __future__ import annotations

import shutil
import zipfile
from datetime import datetime
from pathlib import Path

from playwright.async_api import Browser, BrowserContext, Page, async_playwright

from . import config


class OverleafAuthError(RuntimeError):
    pass


class OverleafClient:
    def __init__(self) -> None:
        self._playwright = None
        self._browser: Browser | None = None
        self._context: BrowserContext | None = None

    async def __aenter__(self) -> "OverleafClient":
        if not config.STORAGE_STATE_PATH.exists():
            raise OverleafAuthError(
                "No saved Overleaf session found. Run `python scripts/overleaf_login.py` first."
            )
        self._playwright = await async_playwright().start()
        self._browser = await self._playwright.chromium.launch(headless=config.HEADLESS)
        self._context = await self._browser.new_context(storage_state=str(config.STORAGE_STATE_PATH))
        await self._context.grant_permissions(["clipboard-read", "clipboard-write"])
        return self

    async def __aexit__(self, *exc) -> None:
        if self._context:
            await self._context.close()
        if self._browser:
            await self._browser.close()
        if self._playwright:
            await self._playwright.stop()

    async def _new_page(self) -> Page:
        assert self._context is not None
        return await self._context.new_page()

    async def is_logged_in(self) -> bool:
        page = await self._new_page()
        try:
            await page.goto(f"{config.OVERLEAF_BASE_URL}/project", wait_until="domcontentloaded")
            return "/login" not in page.url
        finally:
            await page.close()

    async def list_projects(self) -> list[dict]:
        page = await self._new_page()
        try:
            await page.goto(f"{config.OVERLEAF_BASE_URL}/project", wait_until="networkidle")
            if "/login" in page.url:
                raise OverleafAuthError("Session expired. Run `python scripts/overleaf_login.py` again.")

            links = page.locator('a[href^="/project/"]')
            count = await links.count()
            seen: dict[str, str] = {}
            for i in range(count):
                el = links.nth(i)
                href = await el.get_attribute("href")
                if not href:
                    continue
                project_id = href.split("/project/")[-1].split("/")[0].split("?")[0]
                if not project_id or project_id in seen:
                    continue
                name = (await el.inner_text()).strip()
                if name:
                    seen[project_id] = name
            return [{"project_id": pid, "name": name} for pid, name in seen.items()]
        finally:
            await page.close()

    async def pull(self, project_id: str, dest_dir: Path) -> list[str]:
        page = await self._new_page()
        try:
            await page.goto(f"{config.OVERLEAF_BASE_URL}/project/{project_id}", wait_until="networkidle")
            if "/login" in page.url:
                raise OverleafAuthError("Session expired. Run `python scripts/overleaf_login.py` again.")

            await page.get_by_role("button", name="File", exact=True).click()
            await page.get_by_role("menuitem", name="Download").hover()
            async with page.expect_download() as download_info:
                await page.get_by_role("menuitem", name="Download as source (.zip)").click()
            download = await download_info.value

            config.AUTH_DIR.mkdir(parents=True, exist_ok=True)
            tmp_zip = config.AUTH_DIR / f"{project_id}_source.zip"
            await download.save_as(str(tmp_zip))

            self._backup_existing(dest_dir)

            extracted: list[str] = []
            with zipfile.ZipFile(tmp_zip) as zf:
                for member in zf.namelist():
                    if member.endswith("/"):
                        continue
                    target = dest_dir / member
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(member) as src, open(target, "wb") as out:
                        shutil.copyfileobj(src, out)
                    extracted.append(member)
            tmp_zip.unlink(missing_ok=True)
            return extracted
        finally:
            await page.close()

    @staticmethod
    def _backup_existing(dest_dir: Path) -> Path | None:
        existing = [
            p for p in dest_dir.glob("*") if p.is_file() and p.suffix in {".tex", ".cls", ".sty", ".bib"}
        ]
        if not existing:
            return None
        backup_dir = dest_dir / ".backups" / datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_dir.mkdir(parents=True, exist_ok=True)
        for f in existing:
            shutil.copy2(f, backup_dir / f.name)
        return backup_dir

    @staticmethod
    def _project_relative_parts(local_path: Path) -> list[str]:
        """Path parts of local_path as they appear in Overleaf's file tree.

        Local files live at projects/<project-dir>/<...path inside project>,
        mirroring the zip layout `pull` extracts (e.g. "src/education.tex").
        The leading projects/<project-dir> segment isn't part of the Overleaf
        tree, so it's dropped; anything outside PROJECTS_DIR falls back to
        just the bare filename (old behavior).
        """
        try:
            rel = local_path.relative_to(config.PROJECTS_DIR)
        except ValueError:
            return [local_path.name]
        parts = rel.parts[1:]
        return list(parts) if parts else [local_path.name]

    @staticmethod
    async def _expand_folders(page: Page, folder_names: list[str]) -> None:
        for folder_name in folder_names:
            folder_item = page.get_by_role("treeitem", name=folder_name)
            await folder_item.wait_for(timeout=15000)
            if await folder_item.get_attribute("aria-expanded") == "false":
                await folder_item.click()
                await page.wait_for_timeout(300)

    async def push(self, project_id: str, local_path: Path) -> None:
        content = local_path.read_text(encoding="utf-8")
        rel_parts = self._project_relative_parts(local_path)
        filename = rel_parts[-1]
        folder_names = rel_parts[:-1]

        page = await self._new_page()
        try:
            await page.goto(f"{config.OVERLEAF_BASE_URL}/project/{project_id}", wait_until="networkidle")
            if "/login" in page.url:
                raise OverleafAuthError("Session expired. Run `python scripts/overleaf_login.py` again.")

            await self._expand_folders(page, folder_names)
            await page.get_by_role("treeitem", name=filename).click()
            editor = page.locator(".cm-content")
            await editor.click()
            await page.keyboard.press("Control+A")
            await page.keyboard.press("Delete")

            await page.evaluate("text => navigator.clipboard.writeText(text)", content)
            await page.keyboard.press("Control+V")

            await page.wait_for_timeout(1500)
            await page.get_by_text("Saved", exact=False).wait_for(timeout=15000)
        finally:
            await page.close()
