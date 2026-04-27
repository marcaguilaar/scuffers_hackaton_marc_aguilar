"""Cliente SQLAlchemy contra la misma DB que Prisma. El agente lee
del schema generado por Prisma, no migra él mismo."""
from __future__ import annotations

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from .settings import settings


_engine: Engine | None = None


def engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = create_engine(settings.database_url, pool_pre_ping=True, future=True)
    return _engine


def ping() -> bool:
    with engine().connect() as conn:
        conn.execute(text("SELECT 1"))
    return True
