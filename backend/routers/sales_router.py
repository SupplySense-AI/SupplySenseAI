"""Sales CSV/Excel upload validation, preview, duplicate detection, and confirmation endpoints."""

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from auth import require_permission
from database import get_db
from models import Product, SalesImportBatch, SalesRecord, User
from schemas import SalesConfirmRequest
from services.sales_import_service import (
    build_sales_preview,
    parse_sales_file_bytes,
    validate_file_format,
    validate_required_columns,
)

router = APIRouter(prefix="/api/sales", tags=["Sales Data Import"])


def serialize_batch(b: SalesImportBatch) -> dict:
    return {
        "id": b.id,
        "fileName": b.file_name,
        "uploadedBy": b.uploaded_by,
        "status": b.status,
        "totalRows": b.total_rows,
        "importedRows": b.imported_rows,
        "duplicateRows": b.duplicate_rows,
        "rejectedRows": b.rejected_rows,
        "createdAt": b.created_at.isoformat() if b.created_at else None,
    }


def serialize_record(r: SalesRecord) -> dict:
    return {
        "id": r.id,
        "batchId": r.batch_id,
        "saleDate": r.sale_date,
        "sku": r.sku,
        "productName": r.product_name,
        "quantity": r.quantity,
        "unitPrice": r.unit_price,
        "totalAmount": r.total_amount,
        "orderRef": r.order_ref,
        "fingerprint": r.fingerprint,
        "aiReady": r.ai_ready,
    }


@router.get("/batches")
def list_sales_batches(
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    batches = db.query(SalesImportBatch).order_by(SalesImportBatch.id.desc()).all()
    return [serialize_batch(b) for b in batches]


@router.get("/records")
def list_sales_records(
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    records = db.query(SalesRecord).order_by(SalesRecord.id.desc()).all()
    return [serialize_record(r) for r in records]


@router.post("/preview")
async def preview_sales_upload(
    file: UploadFile = File(...),
    _user: User = Depends(require_permission("import_sales")),
    db: Session = Depends(get_db),
):
    raw_bytes = await file.read()
    valid_fmt, ext, fmt_err = validate_file_format(file.filename or "", len(raw_bytes))
    if not valid_fmt:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=fmt_err)

    try:
        headers, rows = parse_sales_file_bytes(raw_bytes, ext)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Could not parse file: {exc}")

    col_check = validate_required_columns(headers)
    if not col_check["valid"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Missing required sales columns.",
                "missingColumns": col_check["missingColumns"],
                "foundHeaders": col_check["foundHeaders"],
            },
        )

    existing_fps = {r.fingerprint for r in db.query(SalesRecord.fingerprint).all()}
    products_by_sku = {p.sku.upper(): p for p in db.query(Product).all()}
    preview = build_sales_preview(rows, col_check["resolvedColumns"], existing_fps, products_by_sku)
    return {
        "fileName": file.filename,
        **preview,
    }


@router.post("/confirm", status_code=status.HTTP_201_CREATED)
def confirm_sales_import(
    payload: SalesConfirmRequest,
    actor: User = Depends(require_permission("import_sales")),
    db: Session = Depends(get_db),
):
    if not payload.rows:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No sales rows available to import.")

    new_records = []
    duplicate_count = 0
    rejected_count = 0

    for row in payload.rows:
        if row.status == "invalid":
            rejected_count += 1
            continue
        if row.status in {"duplicate_db", "duplicate_file"}:
            duplicate_count += 1
            if payload.skipDuplicates:
                continue
        if row.quantity is None or row.unitPrice is None:
            rejected_count += 1
            continue

        total = row.totalAmount if row.totalAmount is not None else round(row.quantity * row.unitPrice, 2)
        new_records.append(
            SalesRecord(
                sale_date=row.saleDate,
                sku=row.sku.strip().upper(),
                product_name=row.productName.strip(),
                quantity=row.quantity,
                unit_price=row.unitPrice,
                total_amount=total,
                order_ref=row.orderRef.strip(),
                fingerprint=row.fingerprint,
                ai_ready=True,
            )
        )

    batch = SalesImportBatch(
        file_name=payload.fileName,
        uploaded_by=actor.full_name,
        status="confirmed" if new_records else "rejected",
        total_rows=len(payload.rows),
        imported_rows=len(new_records),
        duplicate_rows=duplicate_count,
        rejected_rows=rejected_count,
    )
    db.add(batch)
    db.flush()

    for rec in new_records:
        rec.batch_id = batch.id
        db.add(rec)

    db.commit()
    db.refresh(batch)
    for rec in new_records:
        db.refresh(rec)

    return {
        "batch": serialize_batch(batch),
        "importedRecords": [serialize_record(r) for r in new_records],
    }
