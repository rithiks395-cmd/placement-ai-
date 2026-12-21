import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from sqlalchemy import inspect, text

from app.api import auth, avatars, interviews, management, practice, reports, resumes, roles
from app.core.config import get_settings
from app.database.session import Base, SessionLocal, engine
from app.services.seed import seed_initial_data


def _ensure_schema_columns() -> None:
    insp = inspect(engine)
    migrations = [
        ("interview_sessions", "interviewer_profile", "VARCHAR(48) DEFAULT 'male-hr'"),
        ("interview_sessions", "interviewer_panel", "JSON DEFAULT '[]'"),
        ("interview_sessions", "interviewer_personality", "VARCHAR(32) DEFAULT 'hr'"),
        ("interview_sessions", "target_duration_minutes", "INTEGER DEFAULT 15"),
        ("interview_sessions", "visual_metrics", "JSON DEFAULT '{}'"),
        ("interview_turns", "interviewer_emotion", "VARCHAR(32) DEFAULT 'attentive'"),
        ("interview_turns", "conversational_reaction", "TEXT DEFAULT ''"),
        ("interview_turns", "speaker_profile_id", "VARCHAR(48) DEFAULT 'hr-1'"),
    ]
    with engine.begin() as conn:
        for table, col, ddl in migrations:
            if insp.has_table(table):
                existing = {c["name"] for c in insp.get_columns(table)}
                if col not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="PLACEMENT AI API",
        version="1.0.0",
        description="Next-generation AI Interview & Placement Readiness Ecosystem API",
        lifespan=lifespan,
    )

    origins = [
        settings.frontend_origin,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5190",
        "http://127.0.0.1:5190",
        "http://localhost:5250",
        "http://127.0.0.1:5250",
        "http://localhost:4173",
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(set(origins)),
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Lightweight sliding-window rate limiter per client IP
    request_buckets: dict[str, deque[float]] = defaultdict(deque)
    limit_per_min = int(settings.rate_limit_default.split("/")[0])

    @app.middleware("http")
    async def rate_limit_middleware(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            ip = request.client.host if request.client else "unknown"
            now = time.monotonic()
            bucket = request_buckets[ip]
            while bucket and now - bucket[0] > 60.0:
                bucket.popleft()
            if len(bucket) >= limit_per_min:
                return JSONResponse(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    content={"detail": "Rate limit exceeded. Please wait a moment."},
                )
            bucket.append(now)
        return await call_next(request)

    @app.get("/health")
    def health():
        return {"status": "ok", "service": settings.app_name}

    api_prefix = "/api"
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(avatars.router, prefix=api_prefix)
    app.include_router(resumes.router, prefix=api_prefix)
    app.include_router(roles.router, prefix=api_prefix)
    app.include_router(interviews.router, prefix=api_prefix)
    app.include_router(reports.router, prefix=api_prefix)
    app.include_router(practice.router, prefix=api_prefix)
    app.include_router(management.router, prefix=api_prefix)

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
