"""Inventory balances, reserved/incoming allocation, and stock movements endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from auth import require_permission
from database import get_db
from models import Product, StockBalance, StockMovement, User
from schemas import StockAllocationRequest, StockDispatchAdjustRequest, StockReceiptRequest

router = APIRouter(prefix="/api", tags=["Inventory & Stock Movements"])


def serialize_balance(b: StockBalance) -> dict:
    return {
        "id": b.id,
        "productId": b.product_id,
        "onHand": b.on_hand,
        "reserved": b.reserved,
        "incoming": b.incoming,
    }


def serialize_movement(m: StockMovement) -> dict:
    return {
        "id": m.id,
        "productId": m.product_id,
        "type": m.movement_type,
        "quantityDelta": m.quantity_delta,
        "balanceAfter": m.balance_after,
        "reference": m.reference,
        "notes": m.notes,
        "performedBy": m.performed_by,
        "createdAt": m.created_at.isoformat() if m.created_at else None,
    }


def _get_or_create_balance(db: Session, product_id: int) -> StockBalance:
    if not db.query(Product).filter(Product.id == product_id).first():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected product not found.")
    bal = db.query(StockBalance).filter(StockBalance.product_id == product_id).first()
    if not bal:
        bal = StockBalance(product_id=product_id, on_hand=0, reserved=0, incoming=0)
        db.add(bal)
        db.flush()
    return bal


@router.get("/inventory/balances")
def list_balances(
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    balances = db.query(StockBalance).order_by(StockBalance.product_id.asc()).all()
    return [serialize_balance(b) for b in balances]


@router.get("/inventory/movements")
def list_movements(
    _user: User = Depends(require_permission("view_all")),
    db: Session = Depends(get_db),
):
    moves = db.query(StockMovement).order_by(StockMovement.id.desc()).all()
    return [serialize_movement(m) for m in moves]


@router.post("/inventory/receipt", status_code=status.HTTP_201_CREATED)
def record_receipt(
    payload: StockReceiptRequest,
    actor: User = Depends(require_permission("record_movements")),
    db: Session = Depends(get_db),
):
    bal = _get_or_create_balance(db, payload.productId)
    bal.on_hand += payload.quantity
    if payload.consumeIncoming:
        bal.incoming = max(0, bal.incoming - payload.quantity)

    mov = StockMovement(
        product_id=payload.productId,
        movement_type="receipt",
        quantity_delta=payload.quantity,
        balance_after=bal.on_hand,
        reference=payload.reference.strip(),
        notes=payload.notes.strip(),
        performed_by=actor.full_name,
    )
    db.add(mov)
    db.commit()
    db.refresh(bal)
    db.refresh(mov)
    return {"balance": serialize_balance(bal), "movement": serialize_movement(mov)}


@router.post("/inventory/movement", status_code=status.HTTP_201_CREATED)
def record_dispatch_or_adjustment(
    payload: StockDispatchAdjustRequest,
    actor: User = Depends(require_permission("record_movements")),
    db: Session = Depends(get_db),
):
    if payload.type == "dispatch" and payload.quantityDelta > 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dispatch delta must reduce stock (negative delta).")

    bal = _get_or_create_balance(db, payload.productId)
    next_on_hand = bal.on_hand + payload.quantityDelta

    if next_on_hand < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Negative stock prevented: only {bal.on_hand} units currently on hand.",
        )
    if next_on_hand < bal.reserved:
        avail = max(0, bal.on_hand - bal.reserved)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Operation blocked: {bal.reserved} units are reserved (available to dispatch: {avail}).",
        )

    bal.on_hand = next_on_hand
    mov = StockMovement(
        product_id=payload.productId,
        movement_type=payload.type,
        quantity_delta=payload.quantityDelta,
        balance_after=next_on_hand,
        reference=payload.reference.strip(),
        notes=payload.notes.strip(),
        performed_by=actor.full_name,
    )
    db.add(mov)
    db.commit()
    db.refresh(bal)
    db.refresh(mov)
    return {"balance": serialize_balance(bal), "movement": serialize_movement(mov)}


@router.post("/inventory/allocate")
def allocate_stock(
    payload: StockAllocationRequest,
    actor: User = Depends(require_permission("manage_inventory")),
    db: Session = Depends(get_db),
):
    bal = _get_or_create_balance(db, payload.productId)
    qty = payload.quantity

    if payload.action == "reserve":
        avail = max(0, bal.on_hand - bal.reserved)
        if qty > avail:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot reserve {qty} units: only {avail} available units in stock.",
            )
        bal.reserved += qty
        delta = qty
    elif payload.action == "release":
        if qty > bal.reserved:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot release {qty} units: only {bal.reserved} units currently reserved.",
            )
        bal.reserved -= qty
        delta = -qty
    elif payload.action == "add_incoming":
        bal.incoming += qty
        delta = qty
    else:  # clear_incoming
        bal.incoming = max(0, bal.incoming - qty)
        delta = -qty

    mov = StockMovement(
        product_id=payload.productId,
        movement_type=payload.action,
        quantity_delta=delta,
        balance_after=bal.on_hand,
        reference=payload.reference.strip(),
        notes=f"Updated {payload.action.replace('_', ' ')} quantity",
        performed_by=actor.full_name,
    )
    db.add(mov)
    db.commit()
    db.refresh(bal)
    db.refresh(mov)
    return {"balance": serialize_balance(bal), "movement": serialize_movement(mov)}
