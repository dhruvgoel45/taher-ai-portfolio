"""One-time (and re-run-on-expiry) interactive Overleaf login.

Opens a real browser window to Overleaf's login page. Log in by hand so
any 2FA/email verification is handled normally. On success, saves the
session to .auth/storage_state.json for the MCP server to reuse.

Uses the installed Chrome/Edge browser (not Playwright's bundled Chromium)
with automation signals reduced, because Google rejects "Sign in with Google"
inside Playwright's default browser as "This browser or app may not be secure".
A persistent profile under .auth/browser_profile also remembers the session
between runs.
"""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from playwright.async_api import async_playwright  # noqa: E402

from overleaf_mcp import config  # noqa: E402

PROFILE_DIR = config.AUTH_DIR / "browser_profile"


def _channel_candidates() -> list[str | None]:
    """Prefer a real installed browser; fall back to bundled Chromium."""
    if sys.platform == "win32":
        program_files = [os.environ.get("PROGRAMFILES", r"C:\Program Files")]
        program_files.append(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"))
        local_app_data = os.environ.get("LOCALAPPDATA", "")
        channels: list[str | None] = []
        chrome_paths = [Path(p) / "Google" / "Chrome" / "Application" / "chrome.exe" for p in program_files]
        if local_app_data:
            chrome_paths.append(Path(local_app_data) / "Google" / "Chrome" / "Application" / "chrome.exe")
        if any(path.exists() for path in chrome_paths):
            channels.append("chrome")
        edge_paths = [Path(p) / "Microsoft" / "Edge" / "Application" / "msedge.exe" for p in program_files]
        if any(path.exists() for path in edge_paths):
            channels.append("msedge")
        channels.append(None)
        return channels
    return ["chrome", "msedge", None]


async def _launch_context(playwright):
    """Launch a persistent browser, trying real Chrome/Edge before Chromium."""
    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    last_error: Exception | None = None
    for channel in _channel_candidates():
        options: dict = {
            "user_data_dir": str(PROFILE_DIR),
            "headless": False,
            "no_viewport": True,
            "args": ["--disable-blink-features=AutomationControlled", "--start-maximized"],
            "ignore_default_args": ["--enable-automation"],
        }
        if channel:
            options["channel"] = channel
        try:
            context = await playwright.chromium.launch_persistent_context(**options)
            await context.add_init_script(
                "Object.defineProperty(navigator, 'webdriver', { get: () => undefined });"
            )
            label = channel or "bundled Chromium"
            print(f"Opened {label}.")
            return context
        except Exception as exc:
            last_error = exc
            continue
    raise RuntimeError(f"Could not launch a browser for Overleaf login: {last_error}")


async def main() -> None:
    config.AUTH_DIR.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        context = await _launch_context(p)
        try:
            page = context.pages[0] if context.pages else await context.new_page()
            await page.goto(f"{config.OVERLEAF_BASE_URL}/login", wait_until="domcontentloaded")

            print("Log in to Overleaf in the opened browser window.")
            print("Use email + password, or Sign in with Google.")
            print("Keep the window open until your projects page loads.")
            print("Waiting for login to complete...")

            try:
                await page.wait_for_url(f"{config.OVERLEAF_BASE_URL}/project*", timeout=0)
            except Exception as exc:
                if "closed" in str(exc).lower():
                    print("Browser window was closed before login completed. Run the script again to retry.")
                    return
                raise

            await context.storage_state(path=str(config.STORAGE_STATE_PATH))
            print(f"Session saved to {config.STORAGE_STATE_PATH}")
        finally:
            await context.close()


if __name__ == "__main__":
    asyncio.run(main())
