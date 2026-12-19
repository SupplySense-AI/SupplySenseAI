"""Sprint 2 AI Demand Forecasting REST API endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from auth import require_permission
from database import get_db
from models import ForecastSnapshot, Product, SalesRecord, User
from schemas import ForecastCompareRequest, ForecastRegenerateRequest
from services.forecasting_service import (
    build_forecast_snapshot,
    compute_ai_data_signature,
    generate_product_forecast,
)

router = APIRouter(prefix="/api/forecasts", tags=["AI Demand Forecasting"])


@router.get("/product/{product_id}")
def forecast_single_product(
    product_id: int,
    horizonDays: int = Query(default=30),
    _user: User = Depends(require_permission("view_forecasts")),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    sales = db.query(SalesRecord).all()
    return generate_product_forecast(product, sales, horizon_days=horizonDays)


@router.post("/compare")
def compare_forecasts(
    payload: ForecastCompareRequest,
    _user: User = Depends(require_permission("view_forecasts")),
    db: Session = Depends(get_db),
):
    products = db.query(Product).filter(Product.id.in_(payload.productIds)).all()
    sales = db.query(SalesRecord).all()
    prod_map = {p.id: p for p in products}
    results = []
    for pid in payload.productIds:
        p = prod_map.get(pid)
        if p:
            res = generate_product_forecast(p, sales, horizon_days=payload.horizonDays)
            if res.get("supported"):
                results.append(res)
    return results


@router.get("/snapshot")
def get_latest_snapshot(
    _user: User = Depends(require_permission("view_forecasts")),
    db: Session = Depends(get_db),
):
    sales = db.query(SalesRecord).all()
    current_sig = compute_ai_data_signature(sales)
    latest = db.query(ForecastSnapshot).filter(ForecastSnapshot.is_previous == False).order_by(ForecastSnapshot.id.desc()).first()  # noqa: E712
    previous = db.query(ForecastSnapshot).filter(ForecastSnapshot.is_previous == True).order_by(ForecastSnapshot.id.desc()).first()  # noqa: E712

    if not latest:
        products = db.query(Product).all()
        snap = build_forecast_snapshot(products, sales, horizon_days=30)
        latest = ForecastSnapshot(data_signature=snap["dataSignature"], horizon_days=30, payload_json=snap, is_previous=False)
        db.add(latest)
        db.commit()
        db.refresh(latest)

    return {
        "currentAiDataSignature": current_sig,
        "forecastsOutdated": latest.data_signature != current_sig,
        "forecastSnapshot": latest.payload_json,
        "previousForecastSnapshot": previous.payload_json if previous else None,
    }


@router.post("/regenerate")
def regenerate_forecasts(
    payload: ForecastRegenerateRequest,
    _user: User = Depends(require_permission("view_forecasts")),
    db: Session = Depends(get_db),
):
    products = db.query(Product).all()
    sales = db.query(SalesRecord).all()
    snap = build_forecast_snapshot(products, sales, horizon_days=payload.horizonDays)

    current = db.query(ForecastSnapshot).filter(ForecastSnapshot.is_previous == False).order_by(ForecastSnapshot.id.desc()).first()  # noqa: E712
    if current:
        db.query(ForecastSnapshot).filter(ForecastSnapshot.is_previous == True).delete()  # noqa: E712
        current.is_previous = True

    new_row = ForecastSnapshot(
        data_signature=snap["dataSignature"],
        horizon_days=snap["horizonDays"],
        payload_json=snap,
        is_previous=False,
    )
    db.add(new_row)
    db.commit()

    return {
        "forecastSnapshot": snap,
        "previousForecastSnapshot": current.payload_json if current else None,
        "forecastsOutdated": False,
    }
