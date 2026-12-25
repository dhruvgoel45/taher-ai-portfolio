"""One-time (and re-run-on-expiry) interactive Overleaf login.

Opens a real browser window to Overleaf's login page. Log in by hand so
any 2FA/email verification is handled normally. On success, saves the
session to .auth/storage_state.json for the MCP server to reuse.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from playwright.async_api import async_playwright  # noqa: E402

from overleaf_mcp import config  # noqa: E402


async def main() -> None:
    config.AUTH_DIR.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=False)
        context = await browser.new_context()
        page = await context.new_page()
        await page.goto(f"{config.OVERLEAF_BASE_URL}/login")

        print("Log in to Overleaf in the opened browser window.")
        print("Waiting for login to complete...")

        await page.wait_for_url(f"{config.OVERLEAF_BASE_URL}/project*", timeout=0)

        await context.storage_state(path=str(config.STORAGE_STATE_PATH))
        print(f"Session saved to {config.STORAGE_STATE_PATH}")

        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
