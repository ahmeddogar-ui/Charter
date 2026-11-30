from typing import Annotated, TypeAlias

from fastapi import Depends
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

# SQLAlchemy's defaults, named because main.py admits one API request per
# connection (limit_api_concurrency).
POOL_SIZE = 5
MAX_OVERFLOW = 10
DB_CONNECTIONS = POOL_SIZE + MAX_OVERFLOW

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    pool_size=POOL_SIZE,
    max_overflow=MAX_OVERFLOW,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


DbSession: TypeAlias = Annotated[Session, Depends(get_db)]
