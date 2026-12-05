"""Sanitized operator entry point for database checks and migrations."""
import argparse
import asyncio
import os

from alembic import command
from alembic.config import Config
from dotenv import load_dotenv
from sqlalchemy import text

from .database import engine_for


async def verify():
    engine = engine_for(os.environ["DATABASE_URL"])
    try:
        async with engine.connect() as connection:
            if await connection.scalar(text("SELECT 1")) != 1:
                raise RuntimeError("Invalid readiness result")
    finally:
        await engine.dispose()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--migrate", action="store_true")
    args = parser.parse_args()
    load_dotenv()
    if not os.getenv("DATABASE_URL", "").strip():
        parser.exit(1, "Set DATABASE_URL in the current PowerShell session or in backend/.env. "
                    "See docs/DEMO_GUIDE.md for setup.\n")
    try:
        if args.migrate:
            command.upgrade(Config("alembic.ini"), "head")
            print("Database schema is at Alembic head.")
        else:
            asyncio.run(verify())
            print("PostgreSQL is reachable.")
    except Exception as error:
        print(f"Database operation failed ({type(error).__name__}).")
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
