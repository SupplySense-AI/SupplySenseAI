"""Supplier profiles and supplier-product linking endpoints."""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from auth import require_permission
from database import get_db
from models import Product, Supplier, SupplierProduct, User
from schemas import SupplierCreate, SupplierProductLinkCreate, SupplierUpdate

router = APIRouter(prefix="/api", tags=["Suppliers & Sourcing"])


def _status_label(rate: float, active: bool) -> str:
    if not active:
        return "Inactive"
    if rate >= 96:
        return "Preferred"
    if rate >= 90:
        return "Active"
    if rate >= 85:
        return "Review"
    return "At risk"


def serialize_supplier(s: Supplier) -> dict:
    return {
        "id": s.id,
        "name": s.name,
        "contactPerson": s.contact_person,
        "email": s.email,
        "phone": s.phone,
        "categoryFocus": s.category_focus,
        "address": s.address,
        "onTimeRate": s.on_time_rate,
        "statusLabel": _status_label(s.on_time_rate, s.is_active),
        "isActive": s.is_active,
    }


def serialize_link(l: SupplierProduct) -> dict:
    return {
        "id": l.id,
        "supplierId": l.supplier_id,
        "productId": l.product_id,
        "unitCost": l.unit_cost,
        "leadTimeDays": l.lead_time_days,
        "minOrderQty": l.min_order_qty,
        "isPreferred": l.is_preferred,
    }


@router.get("/suppliers")
def list_suppliers(
    search: Optional[str] = Query(default=None),
    isActive: Optional[bool] = Query(default=None),
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    query = db.query(Supplier)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(or_(Supplier.name.ilike(term), Supplier.contact_person.ilike(term), Supplier.category_focus.ilike(term)))
    if isActive is not None:
        query = query.filter(Supplier.is_active == isActive)
    suppliers = query.order_by(Supplier.is_active.desc(), Supplier.on_time_rate.desc()).all()
    return [serialize_supplier(s) for s in suppliers]


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: SupplierCreate,
    _user: User = Depends(require_permission("manage_suppliers")),
    db: Session = Depends(get_db),
):
    name_clean = payload.name.strip()
    if db.query(Supplier).filter(Supplier.name.ilike(name_clean)).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'Supplier "{name_clean}" already exists.')
    supplier = Supplier(
        name=name_clean,
        contact_person=payload.contactPerson.strip(),
        email=payload.email.lower().strip(),
        phone=payload.phone.strip(),
        category_focus=payload.categoryFocus.strip(),
        address=payload.address.strip(),
        on_time_rate=payload.onTimeRate,
        is_active=True,
    )
    db.add(supplier)
    db.commit()
    db.refresh(supplier)
    return serialize_supplier(supplier)


@router.put("/suppliers/{supplier_id}")
def update_supplier(
    supplier_id: int,
    payload: SupplierUpdate,
    _user: User = Depends(require_permission("manage_suppliers")),
    db: Session = Depends(get_db),
):
    supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not supplier:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supplier not found.")
    if payload.name is not None:
        name_clean = payload.name.strip()
        if db.query(Supplier).filter(Supplier.name.ilike(name_clean), Supplier.id != supplier_id).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'Supplier "{name_clean}" already exists.')
        supplier.name = name_clean
    if payload.contactPerson is not None:
        supplier.contact_person = payload.contactPerson.strip()
    if payload.email is not None:
        supplier.email = payload.email.lower().strip()
    if payload.phone is not None:
        supplier.phone = payload.phone.strip()
    if payload.categoryFocus is not None:
        supplier.category_focus = payload.categoryFocus.strip()
    if payload.address is not None:
        supplier.address = payload.address.strip()
    if payload.onTimeRate is not None:
        supplier.on_time_rate = payload.onTimeRate
    if payload.isActive is not None:
        supplier.is_active = payload.isActive

    db.commit()
    db.refresh(supplier)
    return serialize_supplier(supplier)


@router.get("/supplier-products")
def list_supplier_products(
    productId: Optional[int] = Query(default=None),
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    query = db.query(SupplierProduct)
    if productId is not None:
        query = query.filter(SupplierProduct.product_id == productId)
    links = query.order_by(SupplierProduct.product_id.asc(), SupplierProduct.is_preferred.desc()).all()
    return [serialize_link(l) for l in links]


@router.post("/supplier-products", status_code=status.HTTP_201_CREATED)
def upsert_supplier_product_link(
    payload: SupplierProductLinkCreate,
    _user: User = Depends(require_permission("manage_suppliers")),
    db: Session = Depends(get_db),
):
    if not db.query(Supplier).filter(Supplier.id == payload.supplierId).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected supplier not found.")
    if not db.query(Product).filter(Product.id == payload.productId).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected product not found.")

    if payload.isPreferred:
        db.query(SupplierProduct).filter(SupplierProduct.product_id == payload.productId).update({"is_preferred": False})

    existing = (
        db.query(SupplierProduct)
        .filter(SupplierProduct.supplier_id == payload.supplierId, SupplierProduct.product_id == payload.productId)
        .first()
    )
    if existing:
        existing.unit_cost = payload.unitCost
        existing.lead_time_days = payload.leadTimeDays
        existing.min_order_qty = payload.minOrderQty
        existing.is_preferred = payload.isPreferred
        link = existing
    else:
        link = SupplierProduct(
            supplier_id=payload.supplierId,
            product_id=payload.productId,
            unit_cost=payload.unitCost,
            lead_time_days=payload.leadTimeDays,
            min_order_qty=payload.minOrderQty,
            is_preferred=payload.isPreferred,
        )
        db.add(link)

    db.commit()
    db.refresh(link)
    return serialize_link(link)


@router.delete("/supplier-products/{link_id}")
def delete_supplier_product_link(
    link_id: int,
    _user: User = Depends(require_permission("manage_suppliers")),
    db: Session = Depends(get_db),
):
    link = db.query(SupplierProduct).filter(SupplierProduct.id == link_id).first()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supplier-product link not found.")
    db.delete(link)
    db.commit()
    return {"message": "Supplier-product link removed."}
