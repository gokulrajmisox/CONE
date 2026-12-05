import asyncio
import os

from alembic import context
from dotenv import load_dotenv

from app.database import engine_for, metadata

load_dotenv()


def run(connection):
    context.configure(connection=connection, target_metadata=metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def online():
    dsn = os.getenv("MIGRATION_DATABASE_URL") or os.getenv("DATABASE_URL")
    if not dsn:
        raise RuntimeError("Set MIGRATION_DATABASE_URL or DATABASE_URL")
    engine = engine_for(dsn, migration=True)
    try:
        async with engine.connect() as connection:
            await connection.run_sync(run)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    context.configure(dialect_name="postgresql", literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    asyncio.run(online())
