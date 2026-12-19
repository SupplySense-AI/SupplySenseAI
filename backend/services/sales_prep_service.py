"""Sprint 2 Sales Data Preparation Service using Pandas & NumPy for cleaning, validation & quality reporting."""

from datetime import datetime
import re
from typing import Any
import numpy as np

from services.sales_import_service import make_sales_fingerprint


def standardize_date_value(raw_val: Any) -> tuple[bool, str, bool]:
    s = str(raw_val or "").strip()
    if not s:
        return False, "", False

    if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        try:
            datetime.strptime(s, "%Y-%m-%d")
            return True, s, False
        except ValueError:
            return False, s, False

    if re.match(r"^\d{4}/\d{2}/\d{2}$", s):
        iso = s.replace("/", "-")
        try:
            datetime.strptime(iso, "%Y-%m-%d")
            return True, iso, True
        except ValueError:
            return False, s, False

    m = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$", s)
    if m:
        first, second, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        month, day = (second, first) if (first > 12 and second <= 12) else (first, second)
        try:
            dt = datetime(year, month, day)
            return True, dt.strftime("%Y-%m-%d"), True
        except ValueError:
            return False, s, False

    for fmt in ("%b %d, %Y", "%b %d %Y", "%B %d, %Y"):
        try:
            dt = datetime.strptime(s, fmt)
            return True, dt.strftime("%Y-%m-%d"), True
        except ValueError:
            continue

    return False, s, False


def _norm_token(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[_-]+", " ", str(text or "").strip().lower()))


def _compute_sku_baselines(existing_records: list, prep_rows: list) -> dict[str, dict[str, float]]:
    qty_by_sku: dict[str, list[int]] = {}
    for rec in existing_records:
        sku = str(rec.sku or "").strip().upper()
        if sku and rec.quantity > 0:
            qty_by_sku.setdefault(sku, []).append(int(rec.quantity))

    for row in prep_rows:
        sku = str(row.sku or "").strip().upper()
        try:
            q = float(row.quantity)
            if sku and q.is_integer() and 0 < int(q) < 300:
                qty_by_sku.setdefault(sku, []).append(int(q))
        except Exception:
            pass

    baselines = {}
    for sku, vals in qty_by_sku.items():
        arr = np.array(vals, dtype=float)
        baselines[sku] = {
            "mean": float(np.mean(arr)),
            "std": float(np.std(arr)),
            "count": len(vals),
        }
    return baselines


def analyze_prep_batch(
    prep_rows: list,
    products: list,
    categories: list,
    existing_sales_records: list,
) -> list[dict]:
    cat_by_id = {c.id: c for c in categories}
    cat_by_norm = {_norm_token(c.name): c for c in categories}
    prod_by_sku = {p.sku.upper(): p for p in products}
    prod_by_norm = {_norm_token(p.name): p for p in products}

    existing_fps = {r.fingerprint for r in existing_sales_records}
    baselines = _compute_sku_baselines(existing_sales_records, prep_rows)
    seen_fps: set[str] = set()

    analyzed = []
    for row in prep_rows:
        missing_cols = []
        invalid_fields = []

        raw_date = str(row.sale_date or row.raw_date or "").strip()
        raw_sku = str(row.sku or "").strip().upper()
        raw_name = str(row.product_name or "").strip()
        raw_cat = str(row.category_name or "").strip()
        raw_qty = str(row.quantity or "").strip()
        raw_price = str(row.unit_price or "").strip()
        order_ref = str(row.order_ref or "").strip()

        if not raw_date:
            missing_cols.append("date")
        if not raw_sku:
            missing_cols.append("sku")
        if not raw_qty:
            missing_cols.append("quantity")
        if not raw_price:
            missing_cols.append("unitPrice")

        date_valid, date_std, date_changed = standardize_date_value(raw_date)
        date_needs_std = False
        if raw_date:
            if not date_valid:
                invalid_fields.append({"field": "date", "message": f'Unsupported or invalid date "{raw_date}"'})
            elif date_changed:
                date_needs_std = True

        qty_val = None
        if "quantity" not in missing_cols:
            try:
                qf = float(raw_qty)
                if qf.is_integer() and int(qf) > 0:
                    qty_val = int(qf)
                else:
                    invalid_fields.append({"field": "quantity", "message": f'Quantity must be a positive integer (got "{raw_qty}")'})
            except Exception:
                invalid_fields.append({"field": "quantity", "message": f'Quantity must be a positive integer (got "{raw_qty}")'})

        price_val = None
        if "unitPrice" not in missing_cols:
            try:
                pf = float(raw_price)
                if pf > 0:
                    price_val = round(pf, 2)
                else:
                    invalid_fields.append({"field": "unitPrice", "message": f'Unit price must be greater than 0 (got "{raw_price}")'})
            except Exception:
                invalid_fields.append({"field": "unitPrice", "message": f'Unit price must be greater than 0 (got "{raw_price}")'})

        matched_prod = prod_by_sku.get(raw_sku)
        sku_unmapped = bool(raw_sku and not matched_prod)

        product_name = raw_name or (matched_prod.name if matched_prod else "")
        category_name = raw_cat or (
            cat_by_id[matched_prod.category_id].name
            if matched_prod and matched_prod.category_id in cat_by_id
            else ""
        )

        name_needs_std = False
        cat_needs_std = False
        if matched_prod:
            approved_name = matched_prod.name
            approved_cat = cat_by_id[matched_prod.category_id].name if matched_prod.category_id in cat_by_id else "Uncategorized"
            if product_name and product_name != approved_name:
                name_needs_std = True
            if category_name and category_name != approved_cat:
                cat_needs_std = True
        elif product_name:
            by_name = prod_by_norm.get(_norm_token(product_name))
            if by_name and product_name != by_name.name:
                name_needs_std = True
            by_cat = cat_by_norm.get(_norm_token(category_name))
            if by_cat and category_name != by_cat.name:
                cat_needs_std = True

        is_abnormal = False
        abnormal_reason = ""
        if qty_val is not None:
            bl = baselines.get(raw_sku)
            if bl and bl["count"] >= 2:
                high_thresh = max(bl["mean"] + max(3.0 * bl["std"], bl["mean"] * 2.5), 180.0)
                if qty_val > high_thresh:
                    is_abnormal = True
                    abnormal_reason = f"Quantity {qty_val} far exceeds typical SKU average ({round(bl['mean'])} units)"
            elif qty_val >= 250:
                is_abnormal = True
                abnormal_reason = f"Unusually high transaction quantity ({qty_val} units)"

            if not is_abnormal and price_val is not None and matched_prod:
                if price_val > matched_prod.unit_price * 3 or price_val < matched_prod.unit_price * 0.2:
                    is_abnormal = True
                    abnormal_reason = f"Unit price PKR {price_val} deviates sharply from catalogue price (PKR {matched_prod.unit_price})"

        canonical_date = date_std if date_valid else raw_date
        has_core = len(missing_cols) == 0 and len(invalid_fields) == 0 and bool(canonical_date)
        fp = (
            make_sales_fingerprint(canonical_date, raw_sku, qty_val, price_val, order_ref)
            if has_core and qty_val is not None and price_val is not None
            else f"UNRESOLVED_{row.id}"
        )

        dup_type = None
        if has_core and row.duplicate_action != "removed":
            if fp in existing_fps:
                dup_type = "existing"
            elif fp in seen_fps:
                dup_type = "in_batch"
            else:
                seen_fps.add(fp)

        abnormal_resolved = (not is_abnormal) or (row.abnormal_action == "approved")
        dup_resolved = (dup_type is None) or (row.duplicate_action in {"keep", "removed"})

        status = "valid"
        if row.duplicate_action == "removed":
            status = "removed"
        elif missing_cols or invalid_fields:
            status = "invalid"
        elif sku_unmapped:
            status = "unmapped"
        elif dup_type and not dup_resolved:
            status = "duplicate"
        elif is_abnormal and not abnormal_resolved:
            status = "abnormal"
        elif date_needs_std or name_needs_std or cat_needs_std:
            status = "needs_standardization"

        analyzed.append(
            {
                "id": row.id,
                "rowNumber": row.row_number,
                "rawDate": row.raw_date,
                "saleDate": raw_date,
                "standardizedDatePreview": date_std if date_valid else "",
                "sku": raw_sku,
                "productName": product_name,
                "categoryName": category_name,
                "quantity": qty_val if qty_val is not None else raw_qty,
                "unitPrice": price_val if price_val is not None else raw_price,
                "orderRef": order_ref,
                "fingerprint": fp,
                "missingColumns": missing_cols,
                "invalidFields": invalid_fields,
                "skuUnmapped": sku_unmapped,
                "dateNeedsStandardization": date_needs_std,
                "nameNeedsStandardization": name_needs_std,
                "categoryNeedsStandardization": cat_needs_std,
                "isAbnormal": is_abnormal,
                "abnormalReason": abnormal_reason,
                "duplicateType": dup_type,
                "duplicateAction": row.duplicate_action,
                "abnormalAction": row.abnormal_action,
                "status": status,
                "isCorrected": bool(row.is_corrected),
                "isApprovedForAi": status == "valid",
            }
        )
    return analyzed


def compute_quality_report(analyzed_rows: list[dict]) -> dict:
    active = [r for r in analyzed_rows if r["status"] != "removed"]
    ai_ready = sum(1 for r in active if r["isApprovedForAi"])
    score = round((ai_ready / len(active)) * 100) if active else 0
    return {
        "totalRows": len(analyzed_rows),
        "activeRows": len(active),
        "missingRows": sum(1 for r in active if len(r["missingColumns"]) > 0),
        "invalidRows": sum(1 for r in active if len(r["invalidFields"]) > 0),
        "unmappedRows": sum(1 for r in active if r["skuUnmapped"]),
        "needsStandardization": sum(
            1
            for r in active
            if r["dateNeedsStandardization"] or r["nameNeedsStandardization"] or r["categoryNeedsStandardization"]
        ),
        "abnormalRows": sum(1 for r in active if r["isAbnormal"] and r["abnormalAction"] != "approved"),
        "duplicateRows": sum(1 for r in active if r["duplicateType"] and r["duplicateAction"] != "keep"),
        "removedDuplicates": sum(1 for r in analyzed_rows if r["status"] == "removed"),
        "correctedRows": sum(1 for r in analyzed_rows if r["isCorrected"]),
        "aiReadyRows": ai_ready,
        "qualityScore": score,
        "canApproveBatch": ai_ready > 0,
    }
