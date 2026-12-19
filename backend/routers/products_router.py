"""Product catalogue and category management endpoints."""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from auth import require_permission
from database import get_db
from models import Category, Product, StockBalance, User
from schemas import CategoryCreate, ProductCreate, ProductUpdate

router = APIRouter(prefix="/api", tags=["Products & Categories"])


def serialize_category(c: Category) -> dict:
    return {"id": c.id, "name": c.name, "description": c.description}


def serialize_product(p: Product) -> dict:
    return {
        "id": p.id,
        "sku": p.sku,
        "name": p.name,
        "categoryId": p.category_id,
        "categoryName": p.category.name if p.category else "Uncategorized",
        "unitPrice": p.unit_price,
        "costPrice": p.cost_price,
        "reorderPoint": p.reorder_point,
        "unit": p.unit,
        "description": p.description,
        "isActive": p.is_active,
        "unitsSold": p.units_sold,
        "updatedAt": p.updated_at.isoformat() if p.updated_at else None,
    }


@router.get("/categories")
def list_categories(
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    cats = db.query(Category).order_by(Category.name.asc()).all()
    return [serialize_category(c) for c in cats]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    _user: User = Depends(require_permission("manage_products")),
    db: Session = Depends(get_db),
):
    name_clean = payload.name.strip()
    if db.query(Category).filter(Category.name.ilike(name_clean)).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'Category "{name_clean}" already exists.')
    cat = Category(name=name_clean, description=payload.description.strip())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return serialize_category(cat)


@router.get("/products")
def list_products(
    search: Optional[str] = Query(default=None),
    categoryId: Optional[int] = Query(default=None),
    activeOnly: Optional[bool] = Query(default=None),
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    query = db.query(Product).options(joinedload(Product.category))
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(or_(Product.name.ilike(term), Product.sku.ilike(term), Product.description.ilike(term)))
    if categoryId is not None:
        query = query.filter(Product.category_id == categoryId)
    if activeOnly is not None:
        query = query.filter(Product.is_active == activeOnly)

    products = query.order_by(Product.id.desc()).all()
    return [serialize_product(p) for p in products]


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    _user: User = Depends(require_permission("manage_products")),
    db: Session = Depends(get_db),
):
    sku_clean = payload.sku.strip().upper()
    if db.query(Product).filter(Product.sku == sku_clean).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'SKU "{sku_clean}" already exists in the catalogue.')
    if payload.categoryId is not None and not db.query(Category).filter(Category.id == payload.categoryId).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected category does not exist.")

    product = Product(
        sku=sku_clean,
        name=payload.name.strip(),
        category_id=payload.categoryId,
        unit_price=payload.unitPrice,
        cost_price=payload.costPrice,
        reorder_point=payload.reorderPoint,
        unit=payload.unit.strip(),
        description=payload.description.strip(),
        is_active=payload.isActive,
    )
    db.add(product)
    db.flush()
    db.add(StockBalance(product_id=product.id, on_hand=0, reserved=0, incoming=0))
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.put("/products/{product_id}")
def update_product(
    product_id: int,
    payload: ProductUpdate,
    _user: User = Depends(require_permission("manage_products")),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")

    if payload.sku is not None:
        sku_clean = payload.sku.strip().upper()
        if db.query(Product).filter(Product.sku == sku_clean, Product.id != product_id).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'SKU "{sku_clean}" is already assigned to another product.')
        product.sku = sku_clean
    if payload.categoryId is not None:
        if not db.query(Category).filter(Category.id == payload.categoryId).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected category does not exist.")
        product.category_id = payload.categoryId
    if payload.name is not None:
        product.name = payload.name.strip()
    if payload.unitPrice is not None:
        product.unit_price = payload.unitPrice
    if payload.costPrice is not None:
        product.cost_price = payload.costPrice
    if payload.reorderPoint is not None:
        product.reorder_point = payload.reorderPoint
    if payload.unit is not None:
        product.unit = payload.unit.strip()
    if payload.description is not None:
        product.description = payload.description.strip()
    if payload.isActive is not None:
        product.is_active = payload.isActive

    db.commit()
    db.refresh(product)
    return serialize_product(product)
