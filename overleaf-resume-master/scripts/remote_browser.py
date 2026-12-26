"""Headless interactive Overleaf login browser for the admin dashboard.

Runs inside overleaf-resume-master/.venv and speaks newline-delimited JSON over
stdin/stdout. The FastAPI backend relays screenshots and click/key events so the
user can sign in to Overleaf directly inside the /login Setup window, even when
the backend runs on a headless EC2 server.

Commands:
    {"cmd": "start"}
    {"cmd": "screenshot"}
    {"cmd": "action", "type": "click", "x": 0.5, "y": 0.5}
    {"cmd": "action", "type": "text", "text": "..."}
    {"cmd": "action", "type": "key", "key": "Enter"}
    {"cmd": "action", "type": "scroll", "dy": 320}
    {"cmd": "action", "type": "reload"}
    {"cmd": "action", "type": "back"}
    {"cmd": "stop"}
"""

from __future__ import annotations

import asyncio
import base64
import json
import sys
import traceback
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from playwright.async_api import async_playwright  # noqa: E402

from overleaf_mcp import config  # noqa: E402

VIEWPORT = {"width": 1280, "height": 800}
# Cloud VMs (EC2, containers) often block Chromium's sandbox and have a tiny
# /dev/shm. These standard headless flags keep Chromium stable there.
CHROMIUM_ARGS = [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
]
ALLOWED_KEYS = {
    "Enter",
    "Tab",
    "Backspace",
    "Delete",
    "Escape",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
}


def _emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def _friendly_error(exc: Exception) -> str:
    text = str(exc) or exc.__class__.__name__
    lowered = text.lower()
    if "executable doesn't exist" in lowered or "playwright install" in lowered:
        return (
            "Playwright Chromium is not installed on the server. Run "
            "`cd overleaf-resume-master && .venv/bin/python -m playwright install chromium`, then try again."
        )
    if "missing dependencies" in lowered or "install-deps" in lowered:
        return (
            "Server is missing system libraries for Chromium. Run "
            "`cd overleaf-resume-master && .venv/bin/python -m playwright install --with-deps chromium`, then try again."
        )
    if "target page, context or browser has been closed" in lowered or "browser has been closed" in lowered:
        return (
            "Chromium closed immediately on the server. Install its system libraries with "
            "`cd overleaf-resume-master && .venv/bin/python -m playwright install --with-deps chromium`, "
            "restart the backend, and try again. If it still fails, check overleaf-resume-master/.auth/remote_browser.log."
        )
    first_line = next((line.strip() for line in text.splitlines() if line.strip()), text)
    return first_line[:500]


class RemoteBrowser:
    def __init__(self) -> None:
        self._playwright = None
        self._browser = None
        self._context = None
        self._active = None
        self._closed = False

    def _open_pages(self) -> list:
        if self._context is None:
            return []
        return [page for page in self._context.pages if not page.is_closed()]

    def _handle_page(self, page) -> None:
        self._active = page
        page.on("dialog", lambda dialog: asyncio.create_task(self._accept_dialog(dialog)))
        page.on("close", self._handle_page_close)

    def _handle_page_close(self, _page) -> None:
        pages = self._open_pages()
        if self._active is None or self._active.is_closed():
            self._active = pages[-1] if pages else None

    @staticmethod
    async def _accept_dialog(dialog) -> None:
        try:
            await dialog.accept()
        except Exception:
            pass

    def _current_page(self):
        pages = self._open_pages()
        if not pages:
            self._active = None
            return None
        if self._active is None or self._active.is_closed():
            self._active = pages[-1]
        return self._active

    @staticmethod
    def _is_logged_in_url(url: str) -> bool:
        try:
            parsed = urlsplit(url)
        except ValueError:
            return False
        host = (parsed.hostname or "").lower()
        if host != "overleaf.com" and not host.endswith(".overleaf.com"):
            return False
        path = parsed.path or ""
        return path == "/project" or path.startswith("/project/")

    def _logged_in_page(self):
        for page in self._open_pages():
            try:
                if self._is_logged_in_url(page.url):
                    return page
            except Exception:
                continue
        return None

    async def _snapshot_result(self) -> dict:
        page = self._current_page()
        if page is None:
            raise RuntimeError("The login browser window was closed. Click Sign in to Overleaf to reopen it.")
        logged_in = self._logged_in_page()
        if logged_in is not None:
            config.AUTH_DIR.mkdir(parents=True, exist_ok=True)
            await self._context.storage_state(path=str(config.STORAGE_STATE_PATH))
            return {
                "connected": True,
                "url": logged_in.url,
                "message": "Signed in to Overleaf. Session saved.",
            }

        last_error: Exception | None = None
        for attempt in range(4):
            try:
                image = await page.screenshot(type="jpeg", quality=64, timeout=15000)
                return {
                    "connected": False,
                    "image": base64.b64encode(image).decode("ascii"),
                    "url": page.url,
                }
            except Exception as exc:  # Page may be mid-navigation; retry briefly.
                last_error = exc
                if page.is_closed():
                    break
                await page.wait_for_timeout(300 + attempt * 150)
        raise RuntimeError(_friendly_error(last_error or RuntimeError("Could not capture the browser view.")))

    async def start(self) -> dict:
        config.AUTH_DIR.mkdir(parents=True, exist_ok=True)
        self._closed = False
        self._playwright = await async_playwright().start()
        try:
            self._browser = await self._playwright.chromium.launch(
                headless=True,
                args=CHROMIUM_ARGS,
                timeout=60000,
            )
            # Reuse the saved Overleaf session/cookies when available so the
            # browser opens already signed in (or at least remembers accounts).
            storage_state = str(config.STORAGE_STATE_PATH) if config.STORAGE_STATE_PATH.exists() else None
            context_kwargs = {
                "viewport": VIEWPORT,
                "device_scale_factor": 1,
                "locale": "en-US",
            }
            if storage_state:
                context_kwargs["storage_state"] = storage_state
            self._context = await self._browser.new_context(**context_kwargs)
            self._context.on("page", self._handle_page)
            page = await self._context.new_page()
            self._active = page
            await page.goto(f"{config.OVERLEAF_BASE_URL}/login", wait_until="domcontentloaded", timeout=45000)
            await page.wait_for_timeout(900)
            return await self._snapshot_result()
        except Exception:
            await self.close()
            raise

    async def screenshot(self) -> dict:
        return await self._snapshot_result()

    async def action(self, payload: dict) -> dict:
        page = self._current_page()
        if page is None:
            raise RuntimeError("The login browser window was closed. Click Sign in to Overleaf to reopen it.")

        action_type = str(payload.get("type") or "")
        if action_type == "click":
            try:
                x = float(payload.get("x"))
                y = float(payload.get("y"))
            except (TypeError, ValueError):
                raise ValueError("Invalid click coordinates.")
            if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
                raise ValueError("Click coordinates are out of range.")
            await page.mouse.click(x * VIEWPORT["width"], y * VIEWPORT["height"])
            await page.wait_for_timeout(220)
        elif action_type == "text":
            text = str(payload.get("text") or "")
            if text:
                await page.keyboard.insert_text(text[:4000])
        elif action_type == "key":
            key = str(payload.get("key") or "")
            if key not in ALLOWED_KEYS:
                raise ValueError("Unsupported key.")
            await page.keyboard.press(key)
            await page.wait_for_timeout(120)
        elif action_type == "scroll":
            try:
                dy = int(payload.get("dy") or 0)
            except (TypeError, ValueError):
                raise ValueError("Invalid scroll amount.")
            dy = max(-2400, min(2400, dy))
            await page.mouse.wheel(0, dy)
            await page.wait_for_timeout(120)
        elif action_type == "reload":
            await page.reload(wait_until="domcontentloaded", timeout=45000)
            await page.wait_for_timeout(500)
        elif action_type == "back":
            await page.go_back(wait_until="domcontentloaded", timeout=45000)
            await page.wait_for_timeout(300)
        else:
            raise ValueError("Unsupported browser action.")
        return {"done": True}

    async def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            if self._context is not None:
                await self._context.close()
        except Exception:
            pass
        try:
            if self._browser is not None:
                await self._browser.close()
        except Exception:
            pass
        try:
            if self._playwright is not None:
                await self._playwright.stop()
        except Exception:
            pass
        self._active = None
        self._context = None
        self._browser = None
        self._playwright = None


async def main() -> None:
    browser = RemoteBrowser()
    try:
        while True:
            line = await asyncio.to_thread(sys.stdin.readline)
            if not line:
                break
            try:
                request = json.loads(line)
            except json.JSONDecodeError:
                _emit({"id": None, "ok": False, "error": "Invalid request from backend."})
                continue
            request_id = request.get("id")
            command = request.get("cmd")
            try:
                if command == "start":
                    result = await browser.start()
                elif command == "screenshot":
                    result = await browser.screenshot()
                elif command == "action":
                    result = await browser.action(request)
                elif command == "stop":
                    result = {"stopped": True}
                    _emit({"id": request_id, "ok": True, **result})
                    break
                else:
                    raise ValueError("Unknown command.")
                _emit({"id": request_id, "ok": True, **result})
            except Exception as exc:
                traceback.print_exc(file=sys.stderr)
                sys.stderr.flush()
                _emit({"id": request_id, "ok": False, "error": _friendly_error(exc)})
    finally:
        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
