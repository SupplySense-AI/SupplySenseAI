"""FastAPI API Integration Tests for Sprint 1 (Auth, RBAC, Products, Suppliers, Inventory, Sales Import)."""


def test_auth_login_rbac_profile_and_logout(client, login_headers):
    bad = client.post("/api/auth/login", json={"email": "admin@supplysense.ai", "password": "wrong"})
    assert bad.status_code == 401

    admin_hdr = login_headers("admin@supplysense.ai")
    boot = client.get("/api/workspace/bootstrap", headers=admin_hdr)
    assert boot.status_code == 200
    assert boot.json()["currentUser"]["email"] == "admin@supplysense.ai"

    created = client.post(
        "/api/users",
        headers=admin_hdr,
        json={
            "fullName": "Sara Tariq",
            "email": "sara@acmeretail.pk",
            "password": "Password@123",
            "role": "purchasing_officer",
            "department": "Procurement",
        },
    )
    assert created.status_code == 201
    assert created.json()["role"] == "purchasing_officer"

    inv_hdr = login_headers("inventory@supplysense.ai")
    forbidden = client.get("/api/users", headers=inv_hdr)
    assert forbidden.status_code == 403

    prof = client.put(
        "/api/auth/profile",
        headers=inv_hdr,
        json={
            "fullName": "Ms Laiba",
            "companyName": "Acme Retail PK",
            "phone": "+92 301 9998887",
            "department": "Inventory Operations",
        },
    )
    assert prof.status_code == 200
    assert prof.json()["companyName"] == "Acme Retail PK"

    out = client.post("/api/auth/logout", headers=inv_hdr)
    assert out.status_code == 200
    after_logout = client.get("/api/auth/me", headers=inv_hdr)
    assert after_logout.status_code == 401


def test_products_suppliers_and_linking(client, login_headers):
    admin_hdr = login_headers("admin@supplysense.ai")

    cat = client.post("/api/categories", headers=admin_hdr, json={"name": "Wearables", "description": "Smart bands"})
    assert cat.status_code == 201
    cat_id = cat.json()["id"]

    prod = client.post(
        "/api/products",
        headers=admin_hdr,
        json={
            "sku": "WB-9001",
            "name": "Fitness Band Lite",
            "categoryId": cat_id,
            "unitPrice": 4800,
            "costPrice": 3000,
            "reorderPoint": 30,
        },
    )
    assert prod.status_code == 201
    prod_id = prod.json()["id"]

    # Duplicate SKU blocked
    dup = client.post(
        "/api/products",
        headers=admin_hdr,
        json={"sku": "WB-9001", "name": "Dup", "unitPrice": 1000, "costPrice": 500},
    )
    assert dup.status_code == 400

    # Supplier + linking
    sup = client.post(
        "/api/suppliers",
        headers=admin_hdr,
        json={
            "name": "Crescent Tech",
            "contactPerson": "Hamza Ali",
            "email": "hamza@crescent.pk",
            "phone": "+92 321 4455667",
            "onTimeRate": 96.5,
        },
    )
    assert sup.status_code == 201
    sup_id = sup.json()["id"]

    link = client.post(
        "/api/supplier-products",
        headers=admin_hdr,
        json={
            "supplierId": sup_id,
            "productId": prod_id,
            "unitCost": 2950,
            "leadTimeDays": 4,
            "minOrderQty": 20,
            "isPreferred": True,
        },
    )
    assert link.status_code == 201
    assert link.json()["isPreferred"] is True


def test_inventory_movements_and_negative_stock_prevention(client, login_headers):
    inv_hdr = login_headers("inventory@supplysense.ai")

    # Product 4 starts at onHand=68, reserved=17
    rec = client.post(
        "/api/inventory/receipt",
        headers=inv_hdr,
        json={"productId": 4, "quantity": 20, "reference": "PO-2026-200", "consumeIncoming": True},
    )
    assert rec.status_code == 201
    assert rec.json()["balance"]["onHand"] == 88

    disp = client.post(
        "/api/inventory/movement",
        headers=inv_hdr,
        json={"productId": 4, "type": "dispatch", "quantityDelta": -10, "reference": "ORD-9910"},
    )
    assert disp.status_code == 201
    assert disp.json()["balance"]["onHand"] == 78

    # Negative stock prevented
    neg = client.post(
        "/api/inventory/movement",
        headers=inv_hdr,
        json={"productId": 4, "type": "dispatch", "quantityDelta": -200, "reference": "ORD-9911"},
    )
    assert neg.status_code == 400
    assert "Negative stock prevented" in neg.json()["detail"]

    # Reserved stock protection
    res_block = client.post(
        "/api/inventory/movement",
        headers=inv_hdr,
        json={"productId": 4, "type": "dispatch", "quantityDelta": -65, "reference": "ORD-9912"},
    )
    assert res_block.status_code == 400
    assert "reserved" in res_block.json()["detail"]


def test_sales_csv_upload_preview_and_duplicate_detection(client, login_headers):
    sales_hdr = login_headers("salesdata@supplysense.ai")

    # Unsupported file rejected
    bad_fmt = client.post(
        "/api/sales/preview",
        headers=sales_hdr,
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert bad_fmt.status_code == 400

    # Missing required columns rejected
    missing_col = client.post(
        "/api/sales/preview",
        headers=sales_hdr,
        files={"file": ("bad.csv", b"date,sku,notes\n2026-12-01,EL-2048,test\n", "text/csv")},
    )
    assert missing_col.status_code == 422
    assert "quantity" in missing_col.json()["detail"]["missingColumns"]

    # Valid CSV with 1 valid, 1 DB duplicate, 1 in-file duplicate, 1 invalid row
    csv_bytes = (
        "date,sku,quantity,unit_price,order_ref\n"
        "2026-11-30,EL-2048,10,8500,INV-9500\n"
        "2026-11-24,EL-2048,38,8500,INV-9001\n"
        "2026-11-30,EL-2048,10,8500,INV-9500\n"
        "bad-date,EL-2031,-5,12500,INV-9501\n"
    ).encode("utf-8")

    prev = client.post(
        "/api/sales/preview",
        headers=sales_hdr,
        files={"file": ("upload.csv", csv_bytes, "text/csv")},
    )
    assert prev.status_code == 200
    data = prev.json()
    assert data["summary"]["validRows"] == 1
    assert data["summary"]["duplicateDbRows"] == 1
    assert data["summary"]["duplicateFileRows"] == 1
    assert data["summary"]["invalidRows"] == 1

    conf = client.post(
        "/api/sales/confirm",
        headers=sales_hdr,
        json={"fileName": "upload.csv", "rows": data["previewRows"], "skipDuplicates": True},
    )
    assert conf.status_code == 201
    assert conf.json()["batch"]["importedRows"] == 1
