"""FastAPI application entrypoint for SupplySense AI (3-layer backend)."""

from contextlib import asynccontextmanager
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from database import Base, SessionLocal, engine
import models  # noqa: F401
from routers import (
    auth_router,
    dashboard_router,
    forecasting_router,
    inventory_router,
    prep_router,
    products_router,
    sales_router,
    suppliers_router,
)
from seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("TESTING") != "1":
        try:
            Base.metadata.create_all(bind=engine)
            db = SessionLocal()
            try:
                seed_database(db)
            finally:
                db.close()
        except Exception as exc:
            print(f"[SupplySense AI] Database initialization deferred/failed: {exc}")
    yield


app = FastAPI(
    title="SupplySense AI API",
    description="Python + FastAPI + PostgreSQL + ML REST API for Inventory, Data Preparation & Demand Forecasting",
    version="2.0.0",
    lifespan=lifespan,
)

DEFAULT_ORIGINS = [
    "https://supplysenseai.supplysenseai4.workers.dev",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
raw_origins = os.getenv("CORS_ORIGINS") or os.getenv("ORIGIN_CORS") or ""
env_origins = [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]
origins = list(dict.fromkeys([*DEFAULT_ORIGINS, *env_origins]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(products_router.router)
app.include_router(suppliers_router.router)
app.include_router(inventory_router.router)
app.include_router(sales_router.router)
app.include_router(prep_router.router)
app.include_router(forecasting_router.router)
app.include_router(dashboard_router.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "SupplySense AI Backend"}
