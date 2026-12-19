"""Pydantic schemas for request validation and response serialization."""

import re
from typing import Any, List, Optional
from pydantic import BaseModel, Field, field_validator

VALID_ROLES = {
    "admin",
    "inventory_manager",
    "purchasing_officer",
    "data_import",
}

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_email(v: str) -> str:
    clean = str(v or "").strip().lower()
    if not _EMAIL_RE.match(clean):
        raise ValueError("Please enter a valid email address.")
    return clean


class LoginRequest(BaseModel):
    email: str
    password: str = Field(..., min_length=4, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class RegisterRequest(BaseModel):
    fullName: str = Field(..., min_length=2, max_length=120)
    companyName: str = Field(default="Acme Retail", min_length=2, max_length=140)
    email: str
    password: str = Field(..., min_length=6, max_length=128)
    role: str = Field(default="inventory_manager")

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str) -> str:
        if v not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(sorted(VALID_ROLES))}")
        return v


class AdminCreateUserRequest(BaseModel):
    fullName: str = Field(..., min_length=2, max_length=120)
    email: str
    password: str = Field(..., min_length=6, max_length=128)
    role: str
    department: str = Field(default="Operations", max_length=80)
    phone: str = Field(default="", max_length=40)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str) -> str:
        if v not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(sorted(VALID_ROLES))}")
        return v


class ProfileUpdateRequest(BaseModel):
    fullName: str = Field(..., min_length=2, max_length=120)
    companyName: str = Field(..., min_length=2, max_length=140)
    phone: str = Field(default="", max_length=40)
    department: str = Field(default="Operations", max_length=80)
    newPassword: Optional[str] = Field(default=None, min_length=6, max_length=128)


class UserRoleUpdateRequest(BaseModel):
    role: str
    isActive: Optional[bool] = None

    @field_validator("role")
    @classmethod
    def check_role(cls, v: str) -> str:
        if v not in VALID_ROLES:
            raise ValueError(f"Role must be one of: {', '.join(sorted(VALID_ROLES))}")
        return v


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: str = Field(default="", max_length=400)


class ProductCreate(BaseModel):
    sku: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=2, max_length=180)
    categoryId: Optional[int] = None
    unitPrice: float = Field(..., gt=0)
    costPrice: float = Field(..., ge=0)
    reorderPoint: int = Field(default=20, ge=0)
    unit: str = Field(default="pcs", min_length=1, max_length=32)
    description: str = Field(default="", max_length=1000)
    isActive: bool = True


class ProductUpdate(BaseModel):
    sku: Optional[str] = Field(default=None, min_length=2, max_length=64)
    name: Optional[str] = Field(default=None, min_length=2, max_length=180)
    categoryId: Optional[int] = None
    unitPrice: Optional[float] = Field(default=None, gt=0)
    costPrice: Optional[float] = Field(default=None, ge=0)
    reorderPoint: Optional[int] = Field(default=None, ge=0)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=32)
    description: Optional[str] = Field(default=None, max_length=1000)
    isActive: Optional[bool] = None


class SupplierCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    contactPerson: str = Field(..., min_length=2, max_length=120)
    email: str
    phone: str = Field(..., min_length=5, max_length=40)
    categoryFocus: str = Field(default="General", max_length=100)
    address: str = Field(default="", max_length=255)
    onTimeRate: float = Field(default=92.0, ge=0, le=100)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class SupplierUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    contactPerson: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[str] = None
    phone: Optional[str] = Field(default=None, min_length=5, max_length=40)
    categoryFocus: Optional[str] = Field(default=None, max_length=100)
    address: Optional[str] = Field(default=None, max_length=255)
    onTimeRate: Optional[float] = Field(default=None, ge=0, le=100)
    isActive: Optional[bool] = None

    @field_validator("email")
    @classmethod
    def check_email(cls, v: Optional[str]) -> Optional[str]:
        return _validate_email(v) if v is not None else None


class SupplierProductLinkCreate(BaseModel):
    supplierId: int
    productId: int
    unitCost: float = Field(..., gt=0)
    leadTimeDays: int = Field(..., ge=1, le=365)
    minOrderQty: int = Field(default=10, ge=1)
    isPreferred: bool = False


class StockReceiptRequest(BaseModel):
    productId: int
    quantity: int = Field(..., gt=0)
    reference: str = Field(..., min_length=2, max_length=120)
    notes: str = Field(default="", max_length=500)
    consumeIncoming: bool = False


class StockDispatchAdjustRequest(BaseModel):
    productId: int
    type: str  # dispatch | adjustment
    quantityDelta: int
    reference: str = Field(..., min_length=2, max_length=120)
    notes: str = Field(default="", max_length=500)

    @field_validator("type")
    @classmethod
    def check_type(cls, v: str) -> str:
        if v not in {"dispatch", "adjustment"}:
            raise ValueError("Movement type must be dispatch or adjustment.")
        return v

    @field_validator("quantityDelta")
    @classmethod
    def check_non_zero(cls, v: int) -> int:
        if v == 0:
            raise ValueError("Quantity delta cannot be zero.")
        return v


class StockAllocationRequest(BaseModel):
    productId: int
    action: str  # reserve | release | add_incoming | clear_incoming
    quantity: int = Field(..., gt=0)
    reference: str = Field(default="Allocation update", max_length=120)

    @field_validator("action")
    @classmethod
    def check_action(cls, v: str) -> str:
        allowed = {"reserve", "release", "add_incoming", "clear_incoming"}
        if v not in allowed:
            raise ValueError(f"Action must be one of: {', '.join(sorted(allowed))}")
        return v


class SalesPreviewRowIn(BaseModel):
    rowNumber: int
    saleDate: str
    sku: str
    productName: str
    quantity: Optional[int] = None
    unitPrice: Optional[float] = None
    totalAmount: Optional[float] = None
    orderRef: str = ""
    fingerprint: str
    status: str  # valid | duplicate_db | duplicate_file | invalid
    issues: List[str] = []


class SalesConfirmRequest(BaseModel):
    fileName: str
    rows: List[SalesPreviewRowIn]
    skipDuplicates: bool = True


class PrepRawRowIn(BaseModel):
    saleDate: Any = ""
    sku: Any = ""
    productName: Any = ""
    categoryName: Any = ""
    quantity: Any = ""
    unitPrice: Any = ""
    orderRef: Any = ""


class PrepStageRequest(BaseModel):
    fileName: str
    rawRows: List[PrepRawRowIn]


class PrepRowUpdateRequest(BaseModel):
    saleDate: Optional[str] = None
    sku: Optional[str] = None
    productName: Optional[str] = None
    categoryName: Optional[str] = None
    quantity: Optional[Any] = None
    unitPrice: Optional[Any] = None
    orderRef: Optional[str] = None


class PrepResolutionRequest(BaseModel):
    action: str


class ForecastCompareRequest(BaseModel):
    productIds: List[int]
    horizonDays: int = 30


class ForecastRegenerateRequest(BaseModel):
    horizonDays: int = 30


def serialize_user(u) -> dict:
    return {
        "id": u.id,
        "fullName": u.full_name,
        "email": u.email,
        "role": u.role,
        "companyName": u.company_name,
        "phone": u.phone,
        "department": u.department,
        "isActive": u.is_active,
        "createdAt": u.created_at.isoformat() if u.created_at else None,
    }
