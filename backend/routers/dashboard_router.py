"""Workspace bootstrap endpoint supplying authenticated React UI state from PostgreSQL."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from auth import ROLE_PERMISSIONS, get_current_user
from database import get_db
from models import (
    Category,
    ForecastSnapshot,
    PrepBatch,
    Product,
    SalesImportBatch,
    SalesRecord,
    StockBalance,
    StockMovement,
    Supplier,
    SupplierProduct,
    User,
)
from routers.inventory_router import serialize_balance, serialize_movement
from routers.prep_router import serialize_prep_batch
from routers.products_router import serialize_category, serialize_product
from routers.sales_router import serialize_batch, serialize_record
from routers.suppliers_router import serialize_link, serialize_supplier
from schemas import serialize_user
from services.forecasting_service import build_forecast_snapshot, compute_ai_data_signature

router = APIRouter(prefix="/api", tags=["Workspace"])


@router.get("/workspace/bootstrap")
def bootstrap_workspace(
    ctx: tuple[User, dict] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user, _ = ctx
    users = db.query(User).order_by(User.id.asc()).all()
    categories = db.query(Category).order_by(Category.name.asc()).all()
    products = db.query(Product).options(joinedload(Product.category)).order_by(Product.id.desc()).all()
    suppliers = db.query(Supplier).order_by(Supplier.is_active.desc(), Supplier.on_time_rate.desc()).all()
    links = db.query(SupplierProduct).order_by(SupplierProduct.id.asc()).all()
    balances = db.query(StockBalance).order_by(StockBalance.product_id.asc()).all()
    movements = db.query(StockMovement).order_by(StockMovement.id.desc()).all()
    sales_batches = db.query(SalesImportBatch).order_by(SalesImportBatch.id.desc()).all()
    sales_records = db.query(SalesRecord).order_by(SalesRecord.id.desc()).all()
    prep_batches = db.query(PrepBatch).options(joinedload(PrepBatch.rows)).order_by(PrepBatch.id.desc()).all()

    latest_fc = db.query(ForecastSnapshot).filter(ForecastSnapshot.is_previous == False).order_by(ForecastSnapshot.id.desc()).first()  # noqa: E712
    prev_fc = db.query(ForecastSnapshot).filter(ForecastSnapshot.is_previous == True).order_by(ForecastSnapshot.id.desc()).first()  # noqa: E712

    if not latest_fc:
        snap = build_forecast_snapshot(products, sales_records, horizon_days=30)
        latest_fc = ForecastSnapshot(data_signature=snap["dataSignature"], horizon_days=30, payload_json=snap, is_previous=False)
        db.add(latest_fc)
        db.commit()
        db.refresh(latest_fc)

    # Admins see full user list; non-admins only see active display metadata safely
    visible_users = (
        [serialize_user(u) for u in users]
        if current_user.role == "admin"
        else [serialize_user(current_user)]
    )

    return {
        "currentUser": serialize_user(current_user),
        "permissions": sorted(ROLE_PERMISSIONS.get(current_user.role, set())),
        "users": visible_users,
        "categories": [serialize_category(c) for c in categories],
        "products": [serialize_product(p) for p in products],
        "suppliers": [serialize_supplier(s) for s in suppliers],
        "supplierProducts": [serialize_link(l) for l in links],
        "stockBalances": [serialize_balance(b) for b in balances],
        "stockMovements": [serialize_movement(m) for m in movements],
        "salesBatches": [serialize_batch(b) for b in sales_batches],
        "salesRecords": [serialize_record(r) for r in sales_records],
        "prepBatches": [serialize_prep_batch(b, db) for b in prep_batches],
        "forecastSnapshot": latest_fc.payload_json,
        "previousForecastSnapshot": prev_fc.payload_json if prev_fc else None,
        "currentAiDataSignature": compute_ai_data_signature(sales_records),
    }
