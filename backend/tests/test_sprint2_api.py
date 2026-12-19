"""FastAPI API Integration Tests for Sprint 2 (Sales Data Preparation & ML Demand Forecasting)."""


def test_sprint2_data_preparation_cleaning_and_ai_approval(client, login_headers):
    admin_hdr = login_headers("admin@supplysense.ai")

    batches = client.get("/api/prep/batches", headers=admin_hdr)
    assert batches.status_code == 200
    batch = batches.json()[0]
    batch_id = batch["id"]
    assert batch["qualityReport"]["missingRows"] >= 1
    assert batch["qualityReport"]["unmappedRows"] >= 1
    assert batch["qualityReport"]["abnormalRows"] >= 1
    assert batch["qualityReport"]["duplicateRows"] >= 1

    # Standardize dates & names
    r1 = client.post(f"/api/prep/batches/{batch_id}/standardize-dates", headers=admin_hdr)
    assert r1.status_code == 200
    r2 = client.post(f"/api/prep/batches/{batch_id}/standardize-names", headers=admin_hdr)
    assert r2.status_code == 200

    rows = r2.json()["rows"]
    row_by_num = {r["rowNumber"]: r for r in rows}
    assert row_by_num[2]["saleDate"] == "2026-12-01"
    assert row_by_num[2]["status"] == "valid"

    # Inline edit missing/invalid row #3 and unmapped SKU row #4
    r3 = client.patch(
        f"/api/prep/batches/{batch_id}/rows/{row_by_num[3]['id']}",
        headers=admin_hdr,
        json={"quantity": 22, "unitPrice": 12500},
    )
    assert r3.status_code == 200

    r4 = client.patch(
        f"/api/prep/batches/{batch_id}/rows/{row_by_num[4]['id']}",
        headers=admin_hdr,
        json={"sku": "AC-1082"},
    )
    assert r4.status_code == 200

    # Approve abnormal spike row #5 and remove duplicate row #6
    r5 = client.post(
        f"/api/prep/batches/{batch_id}/rows/{row_by_num[5]['id']}/abnormal",
        headers=admin_hdr,
        json={"action": "approved"},
    )
    assert r5.status_code == 200

    r6 = client.post(
        f"/api/prep/batches/{batch_id}/rows/{row_by_num[6]['id']}/duplicate",
        headers=admin_hdr,
        json={"action": "removed"},
    )
    assert r6.status_code == 200
    assert r6.json()["qualityReport"]["qualityScore"] == 100
    assert r6.json()["qualityReport"]["aiReadyRows"] == 5

    # Approve AI-ready batch
    approved = client.post(f"/api/prep/batches/{batch_id}/approve", headers=admin_hdr)
    assert approved.status_code == 200
    assert approved.json()["approvedCount"] == 5


def test_sprint2_ml_demand_forecasting_and_regeneration(client, login_headers):
    inv_hdr = login_headers("inventory@supplysense.ai")

    # Single product forecast (7d vs 30d)
    f7 = client.get("/api/forecasts/product/1?horizonDays=7", headers=inv_hdr)
    f30 = client.get("/api/forecasts/product/1?horizonDays=30", headers=inv_hdr)
    assert f7.status_code == 200
    assert f30.status_code == 200
    d7, d30 = f7.json(), f30.json()
    assert d7["supported"] is True
    assert d30["supported"] is True
    assert len(d7["forecastSeries"]) == 7
    assert len(d30["forecastSeries"]) == 30
    assert d30["totalPredictedUnits"] > d7["totalPredictedUnits"]
    assert len(d30["featureContributions"]) >= 3
    assert d30["metrics"]["confidencePct"] > 60

    # Unsupported archived product (id=8) & unsupported period
    arch = client.get("/api/forecasts/product/8?horizonDays=30", headers=inv_hdr)
    assert arch.status_code == 200
    assert arch.json()["supported"] is False

    bad_period = client.get("/api/forecasts/product/1?horizonDays=120", headers=inv_hdr)
    assert bad_period.status_code == 200
    assert bad_period.json()["supported"] is False

    # Multi-product comparison
    cmp_res = client.post(
        "/api/forecasts/compare",
        headers=inv_hdr,
        json={"productIds": [1, 2, 3], "horizonDays": 30},
    )
    assert cmp_res.status_code == 200
    assert len(cmp_res.json()) == 3

    # Stage & approve new sales -> snapshot becomes outdated -> regenerate forecasts
    sales_hdr = login_headers("salesdata@supplysense.ai")
    staged = client.post(
        "/api/prep/stage",
        headers=sales_hdr,
        json={
            "fileName": "dec_surge.csv",
            "rawRows": [
                {"saleDate": "2026-12-01", "sku": "EL-2031", "quantity": 65, "unitPrice": 12500, "orderRef": "INV-9951"},
                {"saleDate": "2026-12-02", "sku": "EL-2031", "quantity": 70, "unitPrice": 12500, "orderRef": "INV-9952"},
            ],
        },
    )
    assert staged.status_code == 201
    new_batch_id = staged.json()["id"]
    app_res = client.post(f"/api/prep/batches/{new_batch_id}/approve", headers=sales_hdr)
    assert app_res.status_code == 200

    snap_check = client.get("/api/forecasts/snapshot", headers=inv_hdr)
    assert snap_check.status_code == 200
    assert snap_check.json()["forecastsOutdated"] is True

    regen = client.post("/api/forecasts/regenerate", headers=inv_hdr, json={"horizonDays": 30})
    assert regen.status_code == 200
    assert regen.json()["forecastsOutdated"] is False
    assert regen.json()["previousForecastSnapshot"] is not None
