"""Sprint 2 Sales Data Preparation & Quality Reporting API endpoints."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from auth import require_permission
from database import get_db
from models import Category, PrepBatch, PrepRow, Product, SalesImportBatch, SalesRecord, User
from schemas import PrepResolutionRequest, PrepRowUpdateRequest, PrepStageRequest
from services.sales_prep_service import (
    analyze_prep_batch,
    compute_quality_report,
    standardize_date_value,
    _norm_token,
)

router = APIRouter(prefix="/api/prep", tags=["Sales Data Preparation"])


def serialize_prep_batch(batch: PrepBatch, db: Session) -> dict:
    products = db.query(Product).all()
    categories = db.query(Category).all()
    existing_sales = db.query(SalesRecord).all()
    analyzed_rows = analyze_prep_batch(batch.rows, products, categories, existing_sales)
    return {
        "id": batch.id,
        "fileName": batch.file_name,
        "uploadedBy": batch.uploaded_by,
        "status": batch.status,
        "approvedCount": batch.approved_count,
        "approvedAt": batch.approved_at.isoformat() if batch.approved_at else None,
        "createdAt": batch.created_at.isoformat() if batch.created_at else None,
        "rows": analyzed_rows,
        "qualityReport": compute_quality_report(analyzed_rows),
    }


def _get_batch(db: Session, batch_id: int) -> PrepBatch:
    batch = db.query(PrepBatch).options(joinedload(PrepBatch.rows)).filter(PrepBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preparation batch not found.")
    return batch


@router.get("/batches")
def list_prep_batches(
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    batches = db.query(PrepBatch).options(joinedload(PrepBatch.rows)).order_by(PrepBatch.id.desc()).all()
    return [serialize_prep_batch(b, db) for b in batches]


@router.post("/stage", status_code=status.HTTP_201_CREATED)
def stage_for_preparation(
    payload: PrepStageRequest,
    actor: User = Depends(require_permission("import_sales")),
    db: Session = Depends(get_db),
):
    if not payload.rawRows:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file has no rows to stage.")

    batch = PrepBatch(file_name=payload.fileName, uploaded_by=actor.full_name, status="pending_cleaning")
    db.add(batch)
    db.flush()

    for idx, r in enumerate(payload.rawRows):
        db.add(
            PrepRow(
                batch_id=batch.id,
                row_number=idx + 2,
                raw_date=str(r.saleDate or ""),
                sale_date=str(r.saleDate or ""),
                sku=str(r.sku or ""),
                product_name=str(r.productName or ""),
                category_name=str(r.categoryName or ""),
                quantity=str(r.quantity if r.quantity is not None else ""),
                unit_price=str(r.unitPrice if r.unitPrice is not None else ""),
                order_ref=str(r.orderRef or ""),
            )
        )

    db.commit()
    db.refresh(batch)
    return serialize_prep_batch(_get_batch(db, batch.id), db)


@router.post("/batches/{batch_id}/standardize-dates")
def standardize_dates(
    batch_id: int,
    _user: User = Depends(require_permission("prepare_data")),
    db: Session = Depends(get_db),
):
    batch = _get_batch(db, batch_id)
    for row in batch.rows:
        valid, std, changed = standardize_date_value(row.sale_date or row.raw_date)
        if valid and changed:
            row.raw_date = std
            row.sale_date = std
            row.is_corrected = True
    db.commit()
    return serialize_prep_batch(_get_batch(db, batch_id), db)


@router.post("/batches/{batch_id}/standardize-names")
def standardize_names_and_categories(
    batch_id: int,
    _user: User = Depends(require_permission("prepare_data")),
    db: Session = Depends(get_db),
):
    batch = _get_batch(db, batch_id)
    products = db.query(Product).all()
    categories = db.query(Category).all()
    cat_by_id = {c.id: c.name for c in categories}
    cat_by_norm = {_norm_token(c.name): c.name for c in categories}
    prod_by_sku = {p.sku.upper(): p for p in products}
    prod_by_norm = {_norm_token(p.name): p for p in products}

    for row in batch.rows:
        sku = str(row.sku or "").strip().upper()
        matched = prod_by_sku.get(sku) or prod_by_norm.get(_norm_token(row.product_name))
        if matched:
            approved_cat = cat_by_id.get(matched.category_id, "Uncategorized")
            if row.product_name != matched.name or row.category_name != approved_cat:
                row.product_name = matched.name
                row.category_name = approved_cat
                row.is_corrected = True
        else:
            norm_cat = cat_by_norm.get(_norm_token(row.category_name))
            if norm_cat and row.category_name != norm_cat:
                row.category_name = norm_cat
                row.is_corrected = True

    db.commit()
    return serialize_prep_batch(_get_batch(db, batch_id), db)


@router.patch("/batches/{batch_id}/rows/{row_id}")
def edit_prep_row(
    batch_id: int,
    row_id: int,
    payload: PrepRowUpdateRequest,
    _user: User = Depends(require_permission("prepare_data")),
    db: Session = Depends(get_db),
):
    row = db.query(PrepRow).filter(PrepRow.id == row_id, PrepRow.batch_id == batch_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preparation row not found.")

    if payload.saleDate is not None:
        row.sale_date = payload.saleDate.strip()
        row.raw_date = payload.saleDate.strip()
    if payload.sku is not None:
        sku_clean = payload.sku.strip().upper()
        row.sku = sku_clean
        prod = db.query(Product).filter(Product.sku == sku_clean).first()
        if prod:
            if payload.productName is None:
                row.product_name = prod.name
            if payload.categoryName is None and prod.category_id:
                cat = db.query(Category).filter(Category.id == prod.category_id).first()
                if cat:
                    row.category_name = cat.name
    if payload.productName is not None:
        row.product_name = payload.productName.strip()
    if payload.categoryName is not None:
        row.category_name = payload.categoryName.strip()
    if payload.quantity is not None:
        row.quantity = str(payload.quantity)
    if payload.unitPrice is not None:
        row.unit_price = str(payload.unitPrice)
    if payload.orderRef is not None:
        row.order_ref = payload.orderRef.strip()

    row.is_corrected = True
    db.commit()
    return serialize_prep_batch(_get_batch(db, batch_id), db)


@router.post("/batches/{batch_id}/rows/{row_id}/duplicate")
def resolve_duplicate_row(
    batch_id: int,
    row_id: int,
    payload: PrepResolutionRequest,
    _user: User = Depends(require_permission("prepare_data")),
    db: Session = Depends(get_db),
):
    if payload.action not in {"removed", "keep"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Action must be 'removed' or 'keep'.")
    row = db.query(PrepRow).filter(PrepRow.id == row_id, PrepRow.batch_id == batch_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preparation row not found.")
    row.duplicate_action = payload.action
    row.is_corrected = True
    db.commit()
    return serialize_prep_batch(_get_batch(db, batch_id), db)


@router.post("/batches/{batch_id}/rows/{row_id}/abnormal")
def resolve_abnormal_row(
    batch_id: int,
    row_id: int,
    payload: PrepResolutionRequest,
    _user: User = Depends(require_permission("prepare_data")),
    db: Session = Depends(get_db),
):
    if payload.action not in {"approved"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Action must be 'approved'.")
    row = db.query(PrepRow).filter(PrepRow.id == row_id, PrepRow.batch_id == batch_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Preparation row not found.")
    row.abnormal_action = payload.action
    row.is_corrected = True
    db.commit()
    return serialize_prep_batch(_get_batch(db, batch_id), db)


@router.post("/batches/{batch_id}/approve")
def approve_batch_for_ai(
    batch_id: int,
    actor: User = Depends(require_permission("prepare_data")),
    db: Session = Depends(get_db),
):
    batch = _get_batch(db, batch_id)
    products = db.query(Product).all()
    categories = db.query(Category).all()
    existing_sales = db.query(SalesRecord).all()
    analyzed = analyze_prep_batch(batch.rows, products, categories, existing_sales)

    approved_rows = [r for r in analyzed if r["isApprovedForAi"] and r["status"] == "valid"]
    if not approved_rows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No validated and approved rows are ready for AI processing. Fix flagged issues first.",
        )

    removed_count = sum(1 for r in analyzed if r["status"] == "removed" or r["duplicateType"])
    skipped_count = sum(1 for r in analyzed if not r["isApprovedForAi"] and r["status"] != "removed")

    sales_batch = SalesImportBatch(
        file_name=batch.file_name,
        uploaded_by=actor.full_name,
        status="ai_ready",
        total_rows=len(analyzed),
        imported_rows=len(approved_rows),
        duplicate_rows=removed_count,
        rejected_rows=skipped_count,
    )
    db.add(sales_batch)
    db.flush()

    created_records = []
    for r in approved_rows:
        qty = int(r["quantity"])
        price = float(r["unitPrice"])
        rec = SalesRecord(
            batch_id=sales_batch.id,
            sale_date=r["saleDate"],
            sku=r["sku"],
            product_name=r["productName"],
            quantity=qty,
            unit_price=price,
            total_amount=round(qty * price, 2),
            order_ref=r["orderRef"],
            fingerprint=r["fingerprint"],
            ai_ready=True,
        )
        db.add(rec)
        created_records.append(rec)

    batch.status = "approved_ai_ready" if skipped_count == 0 else "partially_approved"
    batch.approved_count = len(approved_rows)
    batch.approved_at = datetime.now(timezone.utc)

    db.commit()
    for rec in created_records:
        db.refresh(rec)

    return {
        "batch": serialize_prep_batch(_get_batch(db, batch_id), db),
        "approvedCount": len(approved_rows),
        "skippedCount": skipped_count,
        "salesBatch": {
            "id": sales_batch.id,
            "fileName": sales_batch.file_name,
            "uploadedBy": sales_batch.uploaded_by,
            "status": sales_batch.status,
            "totalRows": sales_batch.total_rows,
            "importedRows": sales_batch.imported_rows,
            "duplicateRows": sales_batch.duplicate_rows,
            "rejectedRows": sales_batch.rejected_rows,
            "createdAt": sales_batch.created_at.isoformat() if sales_batch.created_at else None,
        },
        "newSalesRecords": [
            {
                "id": rec.id,
                "batchId": rec.batch_id,
                "saleDate": rec.sale_date,
                "sku": rec.sku,
                "productName": rec.product_name,
                "quantity": rec.quantity,
                "unitPrice": rec.unit_price,
                "totalAmount": rec.total_amount,
                "orderRef": rec.order_ref,
                "fingerprint": rec.fingerprint,
                "aiReady": rec.ai_ready,
            }
            for rec in created_records
        ],
    }
