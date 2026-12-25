import os
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")

AUTH_DIR = PROJECT_ROOT / ".auth"
STORAGE_STATE_PATH = AUTH_DIR / "storage_state.json"

OVERLEAF_BASE_URL = "https://www.overleaf.com"
HEADLESS = os.environ.get("HEADLESS", "false").strip().lower() == "true"
PROJECTS_DIR = PROJECT_ROOT / "projects"
