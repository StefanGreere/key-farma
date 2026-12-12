import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")

def _database_url():
    url = os.environ.get("DATABASE_URL", "").strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url

def _split_list(value):
    return [item.strip() for item in value.split(",") if item.strip()]

class Config:
    JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "change-me-in-local-env")
    SECRET_KEY = JWT_SECRET_KEY
    JWT_EXPIRES_HOURS = int(os.environ.get("JWT_EXPIRES_HOURS", "8"))

    SQLALCHEMY_DATABASE_URI = _database_url()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True, "pool_recycle": 300}

    CORS_ORIGINS = _split_list(os.environ.get("CORS_ORIGINS", "http://localhost:4200"))

    # jobul de degradare al actualitatii (T19)
    SCHEDULER_ENABLED = os.environ.get("SCHEDULER_ENABLED", "1") == "1"
    FRESHNESS_JOB_MINUTES = int(os.environ.get("FRESHNESS_JOB_MINUTES", "15"))