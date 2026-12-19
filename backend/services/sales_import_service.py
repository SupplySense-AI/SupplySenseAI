"""Sales CSV / Excel parsing, file format validation, column checking, and duplicate detection using Pandas."""

import io
import os
from typing import Any
import pandas as pd

ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls"}

REQUIRED_COLUMN_ALIASES = {
    "date": ["date", "sale_date", "transaction_date", "order_date"],
    "sku": ["sku", "product_sku", "item_sku", "product_code"],
    "quantity": ["quantity", "qty", "units", "units_sold"],
    "unit_price": ["unit_price", "price", "selling_price", "rate"],
}

OPTIONAL_COLUMN_ALIASES = {
    "order_ref": ["order_ref", "order_id", "invoice_no", "reference"],
    "product_name": ["product_name", "product", "item_name", "name"],
    "category": ["category", "category_name"],
}


def make_sales_fingerprint(sale_date: str, sku: str, quantity: int, unit_price: float, order_ref: str = "") -> str:
    return f"{sale_date}|{sku.strip().upper()}|{int(quantity)}|{float(unit_price):.2f}|{str(order_ref or '').strip().upper()}"


def validate_file_format(file_name: str, file_size: int) -> tuple[bool, str, str | None]:
    if not file_name:
        return False, "", "No file uploaded."
    _, ext = os.path.splitext(file_name.strip().lower())
    if ext not in ALLOWED_EXTENSIONS:
        return (
            False,
            ext,
            f"Unsupported file format '{ext or 'unknown'}'. Please upload a .csv, .xlsx, or .xls file.",
        )
    if file_size == 0:
        return False, ext, "The uploaded file is empty (0 bytes)."
    return True, ext, None


def normalize_header(h: Any) -> str:
    return str(h or "").strip().lower().replace(" ", "_").replace("-", "_")


def validate_required_columns(raw_headers: list[str]) -> dict:
    norm_map = {}
    for orig in raw_headers:
        norm = normalize_header(orig)
        if norm:
            norm_map[norm] = orig

    resolved = {}
    missing = []
    for canonical, aliases in REQUIRED_COLUMN_ALIASES.items():
        match = next((a for a in aliases if a in norm_map), None)
        if match:
            resolved[canonical] = norm_map[match]
        else:
            missing.append(canonical)

    for canonical, aliases in OPTIONAL_COLUMN_ALIASES.items():
        match = next((a for a in aliases if a in norm_map), None)
        if match:
            resolved[canonical] = norm_map[match]

    return {
        "valid": len(missing) == 0,
        "missingColumns": missing,
        "resolvedColumns": resolved,
        "foundHeaders": [str(h) for h in raw_headers],
    }


def parse_sales_file_bytes(file_bytes: bytes, ext: str) -> tuple[list[str], list[dict]]:
    buf = io.BytesIO(file_bytes)
    if ext == ".csv":
        df = pd.read_csv(buf, dtype=str, keep_default_na=False)
    else:
        df = pd.read_excel(buf, dtype=str, keep_default_na=False)

    df = df.dropna(how="all")
    headers = [str(c).strip() for c in df.columns.tolist()]
    rows = df.to_dict(orient="records")
    return headers, rows


def _normalize_date(val: Any) -> str:
    s = str(val or "").strip()
    if not s:
        return ""
    try:
        dt = pd.to_datetime(s, errors="raise")
        return dt.strftime("%Y-%m-%d")
    except Exception:
        return ""


def build_sales_preview(
    raw_rows: list[dict],
    resolved_cols: dict,
    existing_fingerprints: set[str],
    products_by_sku: dict,
) -> dict:
    seen_in_file: set[str] = set()
    preview_rows = []

    for idx, raw in enumerate(raw_rows):
        row_number = idx + 2
        issues = []

        raw_date = raw.get(resolved_cols["date"], "")
        sale_date = _normalize_date(raw_date)
        if not sale_date:
            issues.append(f'Invalid or missing date ("{raw_date}")')

        sku = str(raw.get(resolved_cols["sku"], "")).strip().upper()
        if not sku:
            issues.append("Missing product SKU")

        raw_qty = str(raw.get(resolved_cols["quantity"], "")).strip()
        qty_val = None
        try:
            q_num = float(raw_qty)
            if q_num.is_integer() and int(q_num) > 0:
                qty_val = int(q_num)
            else:
                issues.append(f'Quantity must be a positive integer (got "{raw_qty}")')
        except Exception:
            issues.append(f'Quantity must be a positive integer (got "{raw_qty}")')

        raw_price = str(raw.get(resolved_cols["unit_price"], "")).strip()
        price_val = None
        try:
            p_num = float(raw_price)
            if p_num >= 0:
                price_val = round(p_num, 2)
            else:
                issues.append(f'Unit price must be non-negative (got "{raw_price}")')
        except Exception:
            issues.append(f'Unit price must be a valid number (got "{raw_price}")')

        order_ref = str(raw.get(resolved_cols.get("order_ref", ""), "")).strip() if "order_ref" in resolved_cols else ""
        matched_prod = products_by_sku.get(sku)
        pname = (
            str(raw.get(resolved_cols.get("product_name", ""), "")).strip()
            if "product_name" in resolved_cols and str(raw.get(resolved_cols.get("product_name", ""), "")).strip()
            else (matched_prod.name if matched_prod else (sku or "Unknown SKU"))
        )

        if len(issues) == 0 and qty_val is not None and price_val is not None:
            fp = make_sales_fingerprint(sale_date, sku, qty_val, price_val, order_ref)
        else:
            fp = f"INVALID_{row_number}"

        status = "valid"
        if issues:
            status = "invalid"
        elif fp in existing_fingerprints:
            status = "duplicate_db"
            issues.append("Matches an existing imported sales record")
        elif fp in seen_in_file:
            status = "duplicate_file"
            issues.append("Duplicate row inside uploaded file")
        else:
            seen_in_file.add(fp)

        preview_rows.append(
            {
                "rowNumber": row_number,
                "saleDate": sale_date or str(raw_date),
                "sku": sku,
                "productName": pname,
                "quantity": qty_val,
                "unitPrice": price_val,
                "totalAmount": round(qty_val * price_val, 2) if not issues and qty_val is not None and price_val is not None else None,
                "orderRef": order_ref,
                "fingerprint": fp,
                "status": status,
                "issues": issues,
            }
        )

    summary = {
        "totalRows": len(preview_rows),
        "validRows": sum(1 for r in preview_rows if r["status"] == "valid"),
        "duplicateDbRows": sum(1 for r in preview_rows if r["status"] == "duplicate_db"),
        "duplicateFileRows": sum(1 for r in preview_rows if r["status"] == "duplicate_file"),
        "invalidRows": sum(1 for r in preview_rows if r["status"] == "invalid"),
    }
    return {"previewRows": preview_rows, "summary": summary}
