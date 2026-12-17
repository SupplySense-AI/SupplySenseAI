/**
 * Sales Data Preparation Engine
 * Handles missing value detection, invalid record validation, SKU mapping,
 * date standardization, product/category standardization, abnormal value detection,
 * inline correction & revalidation, duplicate handling, quality reporting, and AI-readiness approval.
 */

import { makeSalesFingerprint } from './salesImportParser';

const SUPPORTED_DATE_FORMATS = [
  /^\d{4}-\d{2}-\d{2}$/, // YYYY-MM-DD
  /^\d{4}\/\d{2}\/\d{2}$/, // YYYY/MM/DD
  /^\d{1,2}\/\d{1,2}\/\d{4}$/, // MM/DD/YYYY or DD/MM/YYYY
  /^\d{1,2}-\d{1,2}-\d{4}$/, // DD-MM-YYYY
  /^[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}$/, // Nov 24, 2026
];

export function standardizeDateValue(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return { valid: false, standardized: '', changed: false };
  }
  const str = String(rawValue).trim();
  if (!str) return { valid: false, standardized: '', changed: false };

  // Already ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return { valid: true, standardized: str, changed: false };
    }
    return { valid: false, standardized: str, changed: false };
  }

  // YYYY/MM/DD
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(str)) {
    const iso = str.replace(/\//g, '-');
    const d = new Date(`${iso}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return { valid: true, standardized: iso, changed: true };
    }
  }

  // Slash or dash numeric DD/MM/YYYY or MM/DD/YYYY
  const slashDash = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashDash) {
    const first = Number(slashDash[1]);
    const second = Number(slashDash[2]);
    const year = Number(slashDash[3]);
    let month = first;
    let day = second;
    // If first > 12, it must be DD/MM/YYYY
    if (first > 12 && second <= 12) {
      day = first;
      month = second;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const check = new Date(`${iso}T00:00:00`);
      if (!Number.isNaN(check.getTime()) && check.getMonth() + 1 === month && check.getDate() === day) {
        return { valid: true, standardized: iso, changed: true };
      }
    }
    return { valid: false, standardized: str, changed: false };
  }

  // Named month format or generic Date
  if (SUPPORTED_DATE_FORMATS.some((re) => re.test(str))) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      const iso = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
      return { valid: true, standardized: iso, changed: true };
    }
  }

  return { valid: false, standardized: str, changed: false };
}

function normalizeToken(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function computeSkuBaselines(existingAiReadyRecords = [], rawRows = []) {
  const quantitiesBySku = {};

  existingAiReadyRecords.forEach((r) => {
    const sku = String(r.sku || '').trim().toUpperCase();
    const q = Number(r.quantity);
    if (sku && Number.isFinite(q) && q > 0) {
      if (!quantitiesBySku[sku]) quantitiesBySku[sku] = [];
      quantitiesBySku[sku].push(q);
    }
  });

  rawRows.forEach((r) => {
    const sku = String(r.sku || '').trim().toUpperCase();
    const q = Number(r.quantity);
    if (sku && Number.isFinite(q) && q > 0 && q < 300) {
      if (!quantitiesBySku[sku]) quantitiesBySku[sku] = [];
      quantitiesBySku[sku].push(q);
    }
  });

  const stats = {};
  for (const [sku, list] of Object.entries(quantitiesBySku)) {
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    const variance = list.reduce((a, v) => a + (v - mean) ** 2, 0) / list.length;
    const std = Math.sqrt(variance);
    stats[sku] = { mean, std, count: list.length };
  }
  return stats;
}

export function analyzePrepRows(
  rawRows,
  {
    products = [],
    categories = [],
    existingSalesRecords = [],
    autoStandardizeDates = false,
    autoStandardizeNames = false,
  } = {}
) {
  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
  const catByNorm = Object.fromEntries(categories.map((c) => [normalizeToken(c.name), c]));
  const prodBySku = Object.fromEntries(products.map((p) => [p.sku.toUpperCase(), p]));
  const prodByNormName = Object.fromEntries(products.map((p) => [normalizeToken(p.name), p]));

  const existingFingerprints = new Set(existingSalesRecords.map((r) => r.fingerprint));
  const skuBaselines = computeSkuBaselines(existingSalesRecords, rawRows);
  const seenFingerprints = new Set();

  return rawRows.map((row, index) => {
    const rowId = row.id ?? index + 1;
    const rowNumber = row.rowNumber ?? index + 1;

    const missingColumns = [];
    const invalidFields = [];

    const rawDate = row.rawDate !== undefined ? row.rawDate : row.saleDate;
    const rawSku = String(row.sku ?? '').trim().toUpperCase();
    const rawName = String(row.productName ?? '').trim();
    const rawCategory = String(row.categoryName ?? '').trim();
    const rawQty = row.quantity;
    const rawPrice = row.unitPrice;
    const orderRef = String(row.orderRef ?? '').trim();

    // Missing values check
    if (!String(rawDate ?? '').trim()) missingColumns.push('date');
    if (!rawSku) missingColumns.push('sku');
    if (rawQty === '' || rawQty === null || rawQty === undefined) missingColumns.push('quantity');
    if (rawPrice === '' || rawPrice === null || rawPrice === undefined) missingColumns.push('unitPrice');

    // Date validation & standardization
    const dateCheck = standardizeDateValue(rawDate);
    let saleDate = String(rawDate ?? '').trim();
    let dateNeedsStandardization = false;
    if (String(rawDate ?? '').trim()) {
      if (!dateCheck.valid) {
        invalidFields.push({ field: 'date', message: `Unsupported or invalid date "${rawDate}"` });
      } else if (dateCheck.changed) {
        if (autoStandardizeDates) {
          saleDate = dateCheck.standardized;
        } else {
          dateNeedsStandardization = true;
        }
      }
    }

    // Quantity validation
    const qtyNum = rawQty === '' || rawQty === null || rawQty === undefined ? NaN : Number(rawQty);
    if (!missingColumns.includes('quantity')) {
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        invalidFields.push({ field: 'quantity', message: `Quantity must be a positive integer (got "${rawQty}")` });
      }
    }

    // Price validation
    const priceNum = rawPrice === '' || rawPrice === null || rawPrice === undefined ? NaN : Number(rawPrice);
    if (!missingColumns.includes('unitPrice')) {
      if (!Number.isFinite(priceNum) || priceNum <= 0) {
        invalidFields.push({ field: 'unitPrice', message: `Unit price must be greater than 0 (got "${rawPrice}")` });
      }
    }

    // SKU mapping check
    const matchedProduct = rawSku ? prodBySku[rawSku] : null;
    const skuUnmapped = Boolean(rawSku && !matchedProduct);

    // Product name & category standardization check
    let productName = rawName || (matchedProduct ? matchedProduct.name : '');
    let categoryName = rawCategory || (matchedProduct && catById[matchedProduct.categoryId] ? catById[matchedProduct.categoryId].name : '');
    let nameNeedsStandardization = false;
    let categoryNeedsStandardization = false;

    if (matchedProduct) {
      const approvedName = matchedProduct.name;
      const approvedCat = catById[matchedProduct.categoryId]?.name || 'Uncategorized';
      if (productName && productName !== approvedName && normalizeToken(productName) === normalizeToken(approvedName)) {
        if (autoStandardizeNames) {
          productName = approvedName;
        } else {
          nameNeedsStandardization = true;
        }
      } else if (productName && productName !== approvedName) {
        if (autoStandardizeNames) {
          productName = approvedName;
        } else {
          nameNeedsStandardization = true;
        }
      }
      if (categoryName && categoryName !== approvedCat) {
        if (autoStandardizeNames) {
          categoryName = approvedCat;
        } else {
          categoryNeedsStandardization = true;
        }
      }
    } else if (productName) {
      const byName = prodByNormName[normalizeToken(productName)];
      if (byName && productName !== byName.name) {
        if (autoStandardizeNames) productName = byName.name;
        else nameNeedsStandardization = true;
      }
      const byCat = catByNorm[normalizeToken(categoryName)];
      if (byCat && categoryName !== byCat.name) {
        if (autoStandardizeNames) categoryName = byCat.name;
        else categoryNeedsStandardization = true;
      }
    }

    // Abnormal sales detection
    let isAbnormal = false;
    let abnormalReason = '';
    if (Number.isInteger(qtyNum) && qtyNum > 0) {
      const baseline = skuBaselines[rawSku];
      if (baseline && baseline.count >= 2) {
        const highThreshold = Math.max(baseline.mean + Math.max(3 * baseline.std, baseline.mean * 2.5), 180);
        if (qtyNum > highThreshold) {
          isAbnormal = true;
          abnormalReason = `Quantity ${qtyNum} far exceeds typical SKU average (${Math.round(baseline.mean)} units)`;
        }
      } else if (qtyNum >= 250) {
        isAbnormal = true;
        abnormalReason = `Unusually high transaction quantity (${qtyNum} units)`;
      }
      if (!isAbnormal && Number.isFinite(priceNum) && matchedProduct) {
        if (priceNum > matchedProduct.unitPrice * 3 || priceNum < matchedProduct.unitPrice * 0.2) {
          isAbnormal = true;
          abnormalReason = `Unit price PKR ${priceNum} deviates sharply from catalogue price (PKR ${matchedProduct.unitPrice})`;
        }
      }
    }

    // Duplicate detection (only when core fields are parseable)
    const canonicalDateForFp = dateCheck.valid ? dateCheck.standardized : saleDate;
    const hasCoreValues =
      missingColumns.length === 0 &&
      invalidFields.length === 0 &&
      Boolean(canonicalDateForFp);
    const fingerprint = hasCoreValues
      ? makeSalesFingerprint(canonicalDateForFp, rawSku, qtyNum, priceNum, orderRef)
      : `UNRESOLVED_${rowId}`;

    let duplicateType = null;
    if (hasCoreValues && row.duplicateAction !== 'removed') {
      if (existingFingerprints.has(fingerprint)) {
        duplicateType = 'existing';
      } else if (seenFingerprints.has(fingerprint)) {
        duplicateType = 'in_batch';
      } else {
        seenFingerprints.add(fingerprint);
      }
    }

    const abnormalResolved = !isAbnormal || row.abnormalAction === 'approved';
    const duplicateResolved = !duplicateType || row.duplicateAction === 'keep' || row.duplicateAction === 'removed';

    let status = 'valid';
    if (row.duplicateAction === 'removed') {
      status = 'removed';
    } else if (missingColumns.length > 0 || invalidFields.length > 0) {
      status = 'invalid';
    } else if (skuUnmapped) {
      status = 'unmapped';
    } else if (duplicateType && !duplicateResolved) {
      status = 'duplicate';
    } else if (isAbnormal && !abnormalResolved) {
      status = 'abnormal';
    } else if (dateNeedsStandardization || nameNeedsStandardization || categoryNeedsStandardization) {
      status = 'needs_standardization';
    }

    return {
      ...row,
      id: rowId,
      rowNumber,
      rawDate: autoStandardizeDates && dateCheck.valid ? saleDate : String(rawDate ?? ''),
      saleDate,
      standardizedDatePreview: dateCheck.valid ? dateCheck.standardized : '',
      sku: rawSku,
      productName,
      categoryName,
      quantity: Number.isFinite(qtyNum) ? qtyNum : '',
      unitPrice: Number.isFinite(priceNum) ? priceNum : '',
      orderRef,
      fingerprint,
      missingColumns,
      invalidFields,
      skuUnmapped,
      dateNeedsStandardization,
      nameNeedsStandardization,
      categoryNeedsStandardization,
      isAbnormal,
      abnormalReason,
      duplicateType,
      status,
      isCorrected: Boolean(row.isCorrected),
      isApprovedForAi: status === 'valid',
    };
  });
}

export function standardizeBatchDates(rows, context) {
  const updated = rows.map((r) => {
    const check = standardizeDateValue(r.saleDate || r.rawDate);
    if (check.valid && check.changed) {
      return { ...r, rawDate: check.standardized, saleDate: check.standardized, isCorrected: true };
    }
    return r;
  });
  return analyzePrepRows(updated, { ...context, autoStandardizeDates: true });
}

export function standardizeBatchNamesAndCategories(rows, context) {
  return analyzePrepRows(rows, { ...context, autoStandardizeNames: true }).map((r) =>
    r.nameNeedsStandardization || r.categoryNeedsStandardization ? { ...r, isCorrected: true } : r
  );
}

export function correctPrepRow(rows, rowId, patch, context) {
  const nextRows = rows.map((r) => {
    if (r.id !== rowId) return r;
    const nextSku = patch.sku !== undefined ? String(patch.sku).trim().toUpperCase() : r.sku;
    const matchedProd = context.products?.find((p) => p.sku.toUpperCase() === nextSku);
    const catName =
      matchedProd && context.categories
        ? context.categories.find((c) => c.id === matchedProd.categoryId)?.name || r.categoryName
        : patch.categoryName ?? r.categoryName;

    return {
      ...r,
      ...patch,
      rawDate: patch.saleDate !== undefined ? patch.saleDate : r.rawDate,
      sku: nextSku,
      productName:
        patch.productName !== undefined
          ? patch.productName
          : matchedProd && patch.sku !== undefined
            ? matchedProd.name
            : r.productName,
      categoryName: catName,
      isCorrected: true,
    };
  });
  return analyzePrepRows(nextRows, context);
}

export function resolveDuplicateRow(rows, rowId, action, context) {
  const nextRows = rows.map((r) =>
    r.id === rowId ? { ...r, duplicateAction: action, isCorrected: true } : r
  );
  return analyzePrepRows(nextRows, context);
}

export function resolveAbnormalRow(rows, rowId, action, context) {
  const nextRows = rows.map((r) =>
    r.id === rowId ? { ...r, abnormalAction: action, isCorrected: true } : r
  );
  return analyzePrepRows(nextRows, context);
}

export function computeDataQualityReport(rows) {
  const activeRows = rows.filter((r) => r.status !== 'removed');
  const totalRows = rows.length;
  const missingRows = activeRows.filter((r) => r.missingColumns.length > 0).length;
  const invalidRows = activeRows.filter((r) => r.invalidFields.length > 0).length;
  const unmappedRows = activeRows.filter((r) => r.skuUnmapped).length;
  const needsStandardization = activeRows.filter(
    (r) => r.dateNeedsStandardization || r.nameNeedsStandardization || r.categoryNeedsStandardization
  ).length;
  const abnormalRows = activeRows.filter((r) => r.isAbnormal && r.abnormalAction !== 'approved').length;
  const duplicateRows = activeRows.filter((r) => Boolean(r.duplicateType) && r.duplicateAction !== 'keep').length;
  const removedDuplicates = rows.filter((r) => r.status === 'removed').length;
  const correctedRows = rows.filter((r) => r.isCorrected).length;
  const aiReadyRows = activeRows.filter((r) => r.isApprovedForAi).length;
  const qualityScore = activeRows.length > 0 ? Math.round((aiReadyRows / activeRows.length) * 100) : 0;

  return {
    totalRows,
    activeRows: activeRows.length,
    missingRows,
    invalidRows,
    unmappedRows,
    needsStandardization,
    abnormalRows,
    duplicateRows,
    removedDuplicates,
    correctedRows,
    aiReadyRows,
    qualityScore,
    canApproveBatch: aiReadyRows > 0,
  };
}
