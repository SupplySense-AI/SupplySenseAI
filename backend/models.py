"""PostgreSQL ORM models for SupplySense AI (Sprint 1 & Sprint 2)."""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from database import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(40), nullable=False, default="inventory_manager")
    company_name = Column(String(140), nullable=False, default="Acme Retail")
    phone = Column(String(40), nullable=False, default="")
    department = Column(String(80), nullable=False, default="Operations")
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id = Column(Integer, primary_key=True, index=True)
    jti = Column(String(128), unique=True, index=True, nullable=False)
    revoked_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    description = Column(Text, default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    products = relationship("Product", back_populates="category")


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(64), unique=True, index=True, nullable=False)
    name = Column(String(180), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    unit_price = Column(Float, nullable=False, default=0.0)
    cost_price = Column(Float, nullable=False, default=0.0)
    reorder_point = Column(Integer, nullable=False, default=20)
    unit = Column(String(32), nullable=False, default="pcs")
    description = Column(Text, nullable=False, default="")
    is_active = Column(Boolean, default=True, nullable=False)
    units_sold = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    category = relationship("Category", back_populates="products")
    supplier_links = relationship("SupplierProduct", back_populates="product", cascade="all, delete-orphan")
    stock_balance = relationship("StockBalance", back_populates="product", uselist=False, cascade="all, delete-orphan")
    stock_movements = relationship("StockMovement", back_populates="product", cascade="all, delete-orphan")


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), unique=True, nullable=False)
    contact_person = Column(String(120), nullable=False, default="")
    email = Column(String(180), nullable=False, default="")
    phone = Column(String(40), nullable=False, default="")
    category_focus = Column(String(100), nullable=False, default="General")
    address = Column(String(255), nullable=False, default="")
    on_time_rate = Column(Float, nullable=False, default=92.0)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    product_links = relationship("SupplierProduct", back_populates="supplier", cascade="all, delete-orphan")


class SupplierProduct(Base):
    __tablename__ = "supplier_products"
    __table_args__ = (UniqueConstraint("supplier_id", "product_id", name="uq_supplier_product"),)

    id = Column(Integer, primary_key=True, index=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    unit_cost = Column(Float, nullable=False)
    lead_time_days = Column(Integer, nullable=False, default=5)
    min_order_qty = Column(Integer, nullable=False, default=10)
    is_preferred = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    supplier = relationship("Supplier", back_populates="product_links")
    product = relationship("Product", back_populates="supplier_links")


class StockBalance(Base):
    __tablename__ = "stock_balances"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), unique=True, nullable=False)
    on_hand = Column(Integer, nullable=False, default=0)
    reserved = Column(Integer, nullable=False, default=0)
    incoming = Column(Integer, nullable=False, default=0)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    product = relationship("Product", back_populates="stock_balance")


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    movement_type = Column(String(32), nullable=False)  # receipt | dispatch | adjustment | reserve | release | add_incoming | clear_incoming
    quantity_delta = Column(Integer, nullable=False)
    balance_after = Column(Integer, nullable=False)
    reference = Column(String(120), nullable=False, default="")
    notes = Column(Text, nullable=False, default="")
    performed_by = Column(String(120), nullable=False, default="System")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    product = relationship("Product", back_populates="stock_movements")


class SalesImportBatch(Base):
    __tablename__ = "sales_import_batches"

    id = Column(Integer, primary_key=True, index=True)
    file_name = Column(String(255), nullable=False)
    uploaded_by = Column(String(120), nullable=False)
    status = Column(String(32), nullable=False, default="confirmed")  # confirmed | ai_ready | rejected
    total_rows = Column(Integer, nullable=False, default=0)
    imported_rows = Column(Integer, nullable=False, default=0)
    duplicate_rows = Column(Integer, nullable=False, default=0)
    rejected_rows = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    records = relationship("SalesRecord", back_populates="batch", cascade="all, delete-orphan")


class SalesRecord(Base):
    __tablename__ = "sales_records"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("sales_import_batches.id", ondelete="CASCADE"), nullable=True)
    sale_date = Column(String(32), index=True, nullable=False)
    sku = Column(String(64), index=True, nullable=False)
    product_name = Column(String(180), nullable=False, default="")
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    order_ref = Column(String(80), nullable=False, default="")
    fingerprint = Column(String(128), index=True, nullable=False)
    ai_ready = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    batch = relationship("SalesImportBatch", back_populates="records")


class PrepBatch(Base):
    __tablename__ = "prep_batches"

    id = Column(Integer, primary_key=True, index=True)
    file_name = Column(String(255), nullable=False)
    uploaded_by = Column(String(120), nullable=False)
    status = Column(String(40), nullable=False, default="pending_cleaning")
    approved_count = Column(Integer, nullable=False, default=0)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    rows = relationship("PrepRow", back_populates="batch", cascade="all, delete-orphan", order_by="PrepRow.row_number.asc()")


class PrepRow(Base):
    __tablename__ = "prep_rows"

    id = Column(Integer, primary_key=True, index=True)
    batch_id = Column(Integer, ForeignKey("prep_batches.id", ondelete="CASCADE"), nullable=False)
    row_number = Column(Integer, nullable=False)
    raw_date = Column(String(64), nullable=False, default="")
    sale_date = Column(String(64), nullable=False, default="")
    sku = Column(String(64), nullable=False, default="")
    product_name = Column(String(180), nullable=False, default="")
    category_name = Column(String(100), nullable=False, default="")
    quantity = Column(String(64), nullable=False, default="")
    unit_price = Column(String(64), nullable=False, default="")
    order_ref = Column(String(80), nullable=False, default="")
    duplicate_action = Column(String(32), nullable=True)  # null | removed | keep
    abnormal_action = Column(String(32), nullable=True)   # null | approved
    is_corrected = Column(Boolean, default=False, nullable=False)

    batch = relationship("PrepBatch", back_populates="rows")


class ForecastSnapshot(Base):
    __tablename__ = "forecast_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    data_signature = Column(String(128), nullable=False)
    horizon_days = Column(Integer, nullable=False, default=30)
    payload_json = Column(JSON, nullable=False)
    is_previous = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
