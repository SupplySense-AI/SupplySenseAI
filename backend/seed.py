"""Initial workspace seed data for PostgreSQL (Acme Retail — Sprint 1 & Sprint 2)."""

from sqlalchemy.orm import Session
from auth import hash_password
from models import (
    Category,
    ForecastSnapshot,
    PrepBatch,
    PrepRow,
    Product,
    SalesImportBatch,
    SalesRecord,
    StockBalance,
    StockMovement,
    Supplier,
    SupplierProduct,
    User,
)
from services.forecasting_service import build_forecast_snapshot


def seed_database(db: Session) -> None:
    if db.query(User).count() > 0:
        return

    # 1. Users (M. Abubakar, Ms Laiba, Noor-ul-ain Iqbal, Iqra Shahzad)
    users = [
        User(
            full_name="M. Abubakar",
            email="admin@supplysense.ai",
            password_hash=hash_password("Password@123"),
            role="admin",
            company_name="Acme Retail",
            phone="+92 300 1234567",
            department="Executive & System Admin",
            is_active=True,
        ),
        User(
            full_name="Ms Laiba",
            email="inventory@supplysense.ai",
            password_hash=hash_password("Password@123"),
            role="inventory_manager",
            company_name="Acme Retail",
            phone="+92 301 2345678",
            department="Inventory Operations",
            is_active=True,
        ),
        User(
            full_name="Noor-ul-ain Iqbal",
            email="purchasing@supplysense.ai",
            password_hash=hash_password("Password@123"),
            role="purchasing_officer",
            company_name="Acme Retail",
            phone="+92 302 3456789",
            department="Procurement",
            is_active=True,
        ),
        User(
            full_name="Iqra Shahzad",
            email="salesdata@supplysense.ai",
            password_hash=hash_password("Password@123"),
            role="data_import",
            company_name="Acme Retail",
            phone="+92 304 5678901",
            department="Sales Analytics",
            is_active=True,
        ),
    ]
    db.add_all(users)
    db.flush()

    # 2. Categories
    categories = [
        Category(name="Electronics", description="Audio, wearables, and smart consumer electronics"),
        Category(name="Accessories", description="USB-C hubs, GaN chargers, and mobile peripherals"),
        Category(name="Home Goods", description="Smart lighting and compact workspace essentials"),
        Category(name="Office Tech", description="Keyboards, ergonomic mice, and desk hardware"),
    ]
    db.add_all(categories)
    db.flush()
    cat_map = {c.name: c.id for c in categories}

    # 3. Products
    products = [
        Product(sku="EL-2048", name="Wireless Headphones", category_id=cat_map["Electronics"], unit_price=8500.0, cost_price=5400.0, reorder_point=80, unit="pcs", description="Active noise-cancelling Bluetooth 5.3 over-ear headphones.", is_active=True, units_sold=1248),
        Product(sku="EL-2031", name="Smart Watch Pro", category_id=cat_map["Electronics"], unit_price=12500.0, cost_price=8200.0, reorder_point=60, unit="pcs", description="AMOLED fitness & health tracking smartwatch with 7-day battery.", is_active=True, units_sold=864),
        Product(sku="AC-1082", name="USB-C Hub", category_id=cat_map["Accessories"], unit_price=3200.0, cost_price=1850.0, reorder_point=100, unit="pcs", description="7-in-1 aluminum USB-C multiport adapter with 4K HDMI & PD.", is_active=True, units_sold=642),
        Product(sku="EL-1028", name="Bluetooth Speaker", category_id=cat_map["Electronics"], unit_price=6400.0, cost_price=4100.0, reorder_point=90, unit="pcs", description="IPX7 waterproof portable stereo speaker with 24h playback.", is_active=True, units_sold=518),
        Product(sku="OT-3015", name="Mechanical Keyboard", category_id=cat_map["Office Tech"], unit_price=9800.0, cost_price=6300.0, reorder_point=45, unit="pcs", description="Hot-swappable wireless tactile mechanical keyboard.", is_active=True, units_sold=389),
        Product(sku="AC-1140", name="65W GaN Fast Charger", category_id=cat_map["Accessories"], unit_price=4100.0, cost_price=2400.0, reorder_point=110, unit="pcs", description="Dual-port USB-C PD 3.0 GaN wall adapter.", is_active=True, units_sold=472),
        Product(sku="HG-4012", name="Smart Desk Lamp", category_id=cat_map["Home Goods"], unit_price=5200.0, cost_price=3100.0, reorder_point=40, unit="pcs", description="Dimmable LED desk lamp with ambient light sensor.", is_active=True, units_sold=294),
        Product(sku="OT-3099", name="Ergonomic Vertical Mouse", category_id=cat_map["Office Tech"], unit_price=4600.0, cost_price=2750.0, reorder_point=50, unit="pcs", description="Wireless dual-mode ergonomic mouse for all-day comfort.", is_active=False, units_sold=145),
    ]
    db.add_all(products)
    db.flush()
    prod_map = {p.sku: p for p in products}

    # 4. Suppliers
    suppliers = [
        Supplier(name="Northstar Supply", contact_person="Tariq Mahmood", email="orders@northstarsupply.pk", phone="+92 42 35781122", category_focus="Electronics", address="Gulberg III, Lahore", on_time_rate=98.2, is_active=True),
        Supplier(name="Vertex Wholesale", contact_person="Sanaullah Sheikh", email="sales@vertexwholesale.pk", phone="+92 21 34529910", category_focus="Accessories", address="Saddar Tech Market, Karachi", on_time_rate=94.8, is_active=True),
        Supplier(name="Apex Distribution", contact_person="Kamran Raza", email="dispatch@apexdist.pk", phone="+92 51 2824411", category_focus="Home Goods", address="Blue Area, Islamabad", on_time_rate=88.1, is_active=True),
        Supplier(name="PrimeSource Co.", contact_person="Bilal Ahmed", email="support@primesource.pk", phone="+92 42 36689900", category_focus="Electronics", address="Johar Town, Lahore", on_time_rate=82.4, is_active=True),
    ]
    db.add_all(suppliers)
    db.flush()
    sup_map = {s.name: s for s in suppliers}

    # 5. Supplier-Product Links
    links = [
        SupplierProduct(supplier_id=sup_map["Northstar Supply"].id, product_id=prod_map["EL-2048"].id, unit_cost=5400.0, lead_time_days=4, min_order_qty=20, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["PrimeSource Co."].id, product_id=prod_map["EL-2048"].id, unit_cost=5250.0, lead_time_days=8, min_order_qty=40, is_preferred=False),
        SupplierProduct(supplier_id=sup_map["Northstar Supply"].id, product_id=prod_map["EL-2031"].id, unit_cost=8200.0, lead_time_days=5, min_order_qty=15, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["Vertex Wholesale"].id, product_id=prod_map["AC-1082"].id, unit_cost=1850.0, lead_time_days=3, min_order_qty=30, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["PrimeSource Co."].id, product_id=prod_map["AC-1082"].id, unit_cost=1920.0, lead_time_days=6, min_order_qty=20, is_preferred=False),
        SupplierProduct(supplier_id=sup_map["Northstar Supply"].id, product_id=prod_map["EL-1028"].id, unit_cost=4100.0, lead_time_days=4, min_order_qty=20, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["Vertex Wholesale"].id, product_id=prod_map["OT-3015"].id, unit_cost=6300.0, lead_time_days=5, min_order_qty=15, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["Vertex Wholesale"].id, product_id=prod_map["AC-1140"].id, unit_cost=2400.0, lead_time_days=3, min_order_qty=25, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["Apex Distribution"].id, product_id=prod_map["HG-4012"].id, unit_cost=3100.0, lead_time_days=6, min_order_qty=15, is_preferred=True),
        SupplierProduct(supplier_id=sup_map["Apex Distribution"].id, product_id=prod_map["OT-3099"].id, unit_cost=2750.0, lead_time_days=7, min_order_qty=20, is_preferred=True),
    ]
    db.add_all(links)

    # 6. Stock Balances (product-level, no warehouse)
    balances = [
        StockBalance(product_id=prod_map["EL-2048"].id, on_hand=447, reserved=65, incoming=120),
        StockBalance(product_id=prod_map["EL-2031"].id, on_hand=165, reserved=30, incoming=50),
        StockBalance(product_id=prod_map["AC-1082"].id, on_hand=405, reserved=55, incoming=100),
        StockBalance(product_id=prod_map["EL-1028"].id, on_hand=68, reserved=17, incoming=60),
        StockBalance(product_id=prod_map["OT-3015"].id, on_hand=95, reserved=10, incoming=30),
        StockBalance(product_id=prod_map["AC-1140"].id, on_hand=92, reserved=20, incoming=120),
        StockBalance(product_id=prod_map["HG-4012"].id, on_hand=78, reserved=8, incoming=25),
        StockBalance(product_id=prod_map["OT-3099"].id, on_hand=112, reserved=14, incoming=0),
    ]
    db.add_all(balances)

    # 7. Stock Movements
    movements = [
        StockMovement(product_id=prod_map["EL-2048"].id, movement_type="receipt", quantity_delta=100, balance_after=447, reference="PO-2026-104", notes="Received replenishment shipment from Northstar Supply", performed_by="Ms Laiba"),
        StockMovement(product_id=prod_map["EL-2031"].id, movement_type="dispatch", quantity_delta=-24, balance_after=165, reference="ORD-8821", notes="Retail storefront fulfillment batch", performed_by="Ms Laiba"),
        StockMovement(product_id=prod_map["AC-1082"].id, movement_type="receipt", quantity_delta=150, balance_after=405, reference="PO-2026-109", notes="Restocked USB-C Hubs via Vertex Wholesale", performed_by="M. Abubakar"),
        StockMovement(product_id=prod_map["EL-1028"].id, movement_type="adjustment", quantity_delta=-4, balance_after=68, reference="ADJ-2026-019", notes="Cycle count variance adjustment after audit", performed_by="Ms Laiba"),
    ]
    db.add_all(movements)

    # 8. Sales Import Batch & Approved Historical Sales Records
    batch = SalesImportBatch(
        file_name="november_2026_baseline_sales.csv",
        uploaded_by="Iqra Shahzad",
        status="confirmed",
        total_rows=28,
        imported_rows=28,
        duplicate_rows=0,
        rejected_rows=0,
    )
    db.add(batch)
    db.flush()

    raw_sales = [
        ("2026-11-24", "EL-2048", "Wireless Headphones", 38, 8500.0, "INV-9001"),
        ("2026-11-25", "EL-2048", "Wireless Headphones", 42, 8500.0, "INV-9002"),
        ("2026-11-26", "EL-2048", "Wireless Headphones", 40, 8500.0, "INV-9003"),
        ("2026-11-27", "EL-2048", "Wireless Headphones", 46, 8500.0, "INV-9004"),
        ("2026-11-28", "EL-2048", "Wireless Headphones", 52, 8500.0, "INV-9005"),
        ("2026-11-29", "EL-2048", "Wireless Headphones", 49, 8500.0, "INV-9006"),
        ("2026-11-30", "EL-2048", "Wireless Headphones", 55, 8500.0, "INV-9007"),
        ("2026-11-25", "EL-2031", "Smart Watch Pro", 24, 12500.0, "INV-9011"),
        ("2026-11-26", "EL-2031", "Smart Watch Pro", 28, 12500.0, "INV-9012"),
        ("2026-11-27", "EL-2031", "Smart Watch Pro", 26, 12500.0, "INV-9013"),
        ("2026-11-28", "EL-2031", "Smart Watch Pro", 31, 12500.0, "INV-9014"),
        ("2026-11-29", "EL-2031", "Smart Watch Pro", 29, 12500.0, "INV-9015"),
        ("2026-11-30", "EL-2031", "Smart Watch Pro", 34, 12500.0, "INV-9016"),
        ("2026-11-26", "AC-1082", "USB-C Hub", 58, 3200.0, "INV-9021"),
        ("2026-11-27", "AC-1082", "USB-C Hub", 64, 3200.0, "INV-9022"),
        ("2026-11-28", "AC-1082", "USB-C Hub", 60, 3200.0, "INV-9023"),
        ("2026-11-29", "AC-1082", "USB-C Hub", 69, 3200.0, "INV-9024"),
        ("2026-11-30", "AC-1082", "USB-C Hub", 72, 3200.0, "INV-9025"),
        ("2026-11-27", "EL-1028", "Bluetooth Speaker", 28, 6400.0, "INV-9031"),
        ("2026-11-28", "EL-1028", "Bluetooth Speaker", 31, 6400.0, "INV-9032"),
        ("2026-11-29", "EL-1028", "Bluetooth Speaker", 35, 6400.0, "INV-9033"),
        ("2026-11-30", "EL-1028", "Bluetooth Speaker", 33, 6400.0, "INV-9034"),
        ("2026-11-28", "OT-3015", "Mechanical Keyboard", 19, 9800.0, "INV-9041"),
        ("2026-11-29", "OT-3015", "Mechanical Keyboard", 22, 9800.0, "INV-9042"),
        ("2026-11-30", "OT-3015", "Mechanical Keyboard", 24, 9800.0, "INV-9043"),
        ("2026-11-28", "AC-1140", "65W GaN Fast Charger", 48, 4100.0, "INV-9051"),
        ("2026-11-29", "AC-1140", "65W GaN Fast Charger", 52, 4100.0, "INV-9052"),
        ("2026-11-30", "AC-1140", "65W GaN Fast Charger", 56, 4100.0, "INV-9053"),
    ]
    sales_objs = []
    for sdate, sku, pname, qty, price, oref in raw_sales:
        sales_objs.append(
            SalesRecord(
                batch_id=batch.id,
                sale_date=sdate,
                sku=sku,
                product_name=pname,
                quantity=qty,
                unit_price=price,
                total_amount=round(qty * price, 2),
                order_ref=oref,
                fingerprint=f"{sdate}|{sku}|{qty}|{price:.2f}|{oref}",
                ai_ready=True,
            )
        )
    db.add_all(sales_objs)
    db.flush()

    # 9. Initial Sprint 2 Data Preparation Batch
    prep_batch = PrepBatch(
        file_name="december_pos_raw_upload.csv",
        uploaded_by="Iqra Shahzad",
        status="pending_cleaning",
    )
    db.add(prep_batch)
    db.flush()

    prep_rows = [
        PrepRow(batch_id=prep_batch.id, row_number=2, raw_date="12/01/2026", sale_date="12/01/2026", sku="EL-2048", product_name="wireless headphones", category_name="electronics", quantity="58", unit_price="8500", order_ref="INV-9201"),
        PrepRow(batch_id=prep_batch.id, row_number=3, raw_date="2026-12-02", sale_date="2026-12-02", sku="EL-2031", product_name="Smart Watch Pro", category_name="Electronics", quantity="-4", unit_price="", order_ref="INV-9202"),
        PrepRow(batch_id=prep_batch.id, row_number=4, raw_date="2026/12/02", sale_date="2026/12/02", sku="PRD-UNKNOWN-99", product_name="USB C Multiport Hub", category_name="accessories", quantity="35", unit_price="3200", order_ref="INV-9203"),
        PrepRow(batch_id=prep_batch.id, row_number=5, raw_date="2026-12-03", sale_date="2026-12-03", sku="EL-2048", product_name="Wireless Headphones", category_name="Electronics", quantity="480", unit_price="8500", order_ref="INV-9204"),
        PrepRow(batch_id=prep_batch.id, row_number=6, raw_date="2026-11-30", sale_date="2026-11-30", sku="EL-2048", product_name="Wireless Headphones", category_name="Electronics", quantity="55", unit_price="8500", order_ref="INV-9007"),
        PrepRow(batch_id=prep_batch.id, row_number=7, raw_date="2026-12-03", sale_date="2026-12-03", sku="AC-1082", product_name="USB-C Hub", category_name="Accessories", quantity="68", unit_price="3200", order_ref="INV-9206"),
    ]
    db.add_all(prep_rows)
    db.flush()

    # 10. Initial Forecast Snapshot (XGBoost / scikit-learn)
    snapshot = build_forecast_snapshot(products, sales_objs, horizon_days=30)
    db.add(
        ForecastSnapshot(
            data_signature=snapshot["dataSignature"],
            horizon_days=snapshot["horizonDays"],
            payload_json=snapshot,
            is_previous=False,
        )
    )

    db.commit()
