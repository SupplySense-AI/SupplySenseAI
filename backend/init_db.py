"""Database bootstrap helper: creates PostgreSQL database if missing, creates tables, and seeds initial data."""

from urllib.parse import urlparse
import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT

from database import Base, DATABASE_URL, SessionLocal, engine
import models  # noqa: F401
from seed import seed_database


def ensure_postgres_database_exists() -> None:
    if not DATABASE_URL.startswith("postgresql"):
        return

    parsed = urlparse(DATABASE_URL.replace("+psycopg2", ""))
    db_name = parsed.path.lstrip("/") or "supplysense_ai"
    user = parsed.username or "postgres"
    password = parsed.password or ""
    host = parsed.hostname or "localhost"
    port = parsed.port or 5432

    conn = psycopg2.connect(dbname="postgres", user=user, password=password, host=host, port=port)
    conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (db_name,))
            if not cur.fetchone():
                cur.execute(f'CREATE DATABASE "{db_name}"')
                print(f"Created PostgreSQL database '{db_name}'.")
            else:
                print(f"PostgreSQL database '{db_name}' already exists.")
    finally:
        conn.close()


def init_db() -> None:
    ensure_postgres_database_exists()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        print("Database tables verified and initial seed data ready.")
    finally:
        db.close()


if __name__ == "__main__":
    init_db()
