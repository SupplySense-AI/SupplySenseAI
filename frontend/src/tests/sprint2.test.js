/**
 * Automated Verification Suite for Sales Data Preparation & AI Demand Forecasting
 * Covers Sprint 2 Extended Test Cases (TID7-TID12 / S2-19 to S2-24).
 */
import { describe, expect, it } from 'vitest';
import {
  approvePrepBatchToAi,
  authenticateUser,
  createInitialState,
  editPrepBatchRow,
  regenerateForecasts,
  resolvePrepAbnormal,
  resolvePrepDuplicate,
  runPrepStandardizeDates,
  runPrepStandardizeNames,
  stageRawSalesForPreparation,
} from '../services/supplySenseEngine';
import {
  computeDataQualityReport,
  standardizeDateValue,
} from '../services/salesPrepEngine';
import {
  compareProductForecasts,
  computeAiDataSignature,
  generateProductForecast,
} from '../services/demandForecastEngine';

describe('Sales Data Preparation & Validation (TID7, TID8, TID9)', () => {
  it('detects missing values, invalid fields, unknown SKUs, standardizes dates/names, and catches abnormal spikes', () => {
    const initial = createInitialState();
    const { state: s1, token } = authenticateUser(initial, 'admin@supplysense.ai', 'Password@123');

    const batch = s1.prepBatches[0];
    const reportBefore = computeDataQualityReport(batch.rows);

    // Seeded prep batch contains missing unitPrice, invalid negative qty, unmapped SKU, mixed date formats, casing mismatch, abnormal qty=480, and a duplicate
    expect(reportBefore.missingRows).toBeGreaterThanOrEqual(1);
    expect(reportBefore.invalidRows).toBeGreaterThanOrEqual(1);
    expect(reportBefore.unmappedRows).toBeGreaterThanOrEqual(1);
    expect(reportBefore.abnormalRows).toBeGreaterThanOrEqual(1);
    expect(reportBefore.duplicateRows).toBeGreaterThanOrEqual(1);

    // Date standardization (PREP-04)
    expect(standardizeDateValue('12/01/2026').standardized).toBe('2026-12-01');
    expect(standardizeDateValue('2026/12/02').standardized).toBe('2026-12-02');

    const s2 = runPrepStandardizeDates(s1, token, batch.id);
    const s3 = runPrepStandardizeNames(s2, token, batch.id);

    const row101 = s3.prepBatches[0].rows.find((r) => r.id === 101);
    expect(row101.saleDate).toBe('2026-12-01');
    expect(row101.productName).toBe('Wireless Headphones');
    expect(row101.categoryName).toBe('Electronics');
    expect(row101.status).toBe('valid');

    // Inline correction & revalidation (PREP-07) + SKU mapping (PREP-03)
    const s4 = editPrepBatchRow(s3, token, batch.id, 102, {
      quantity: 22,
      unitPrice: 12500,
    });
    const row102 = s4.prepBatches[0].rows.find((r) => r.id === 102);
    expect(row102.status).toBe('valid');

    const s5 = editPrepBatchRow(s4, token, batch.id, 103, { sku: 'AC-1082' });
    const row103 = s5.prepBatches[0].rows.find((r) => r.id === 103);
    expect(row103.skuUnmapped).toBe(false);
    expect(row103.status).toBe('valid');

    // Abnormal value approval & duplicate removal (PREP-06, PREP-08)
    const s6 = resolvePrepAbnormal(s5, token, batch.id, 104, 'approved');
    expect(s6.prepBatches[0].rows.find((r) => r.id === 104).status).toBe('valid');

    const s7 = resolvePrepDuplicate(s6, token, batch.id, 105, 'removed');
    expect(s7.prepBatches[0].rows.find((r) => r.id === 105).status).toBe('removed');

    const reportAfter = computeDataQualityReport(s7.prepBatches[0].rows);
    expect(reportAfter.aiReadyRows).toBe(5);
    expect(reportAfter.qualityScore).toBe(100);

    // Approve AI-ready dataset (PREP-10)
    const { state: s8, approvedCount } = approvePrepBatchToAi(s7, token, batch.id);
    expect(approvedCount).toBe(5);
    expect(s8.salesRecords.length).toBe(s1.salesRecords.length + 5);
  });

  it('stages a newly uploaded raw batch and blocks approval if zero rows are valid', () => {
    const initial = createInitialState();
    const { state: s1, token } = authenticateUser(initial, 'salesdata@supplysense.ai', 'Password@123');
    const { state: s2, prepBatch } = stageRawSalesForPreparation(s1, token, {
      fileName: 'bad_upload.csv',
      rawRows: [
        { saleDate: 'not-a-date', sku: 'UNKNOWN-1', quantity: -5, unitPrice: '' },
      ],
    });
    expect(prepBatch.rows[0].status).toBe('invalid');
    expect(() => approvePrepBatchToAi(s2, token, prepBatch.id)).toThrow(/No validated and approved rows/);
  });
});

describe('AI Demand Forecasting, Comparison, Explanations & Auto-Updates (TID10, TID11, TID12)', () => {
  it('generates forecasts across supported periods, handles unsupported product/periods, and exposes explanations & confidence', () => {
    const state = createInitialState();
    const headphones = state.products.find((p) => p.sku === 'EL-2048');
    const archived = state.products.find((p) => !p.isActive);

    const f7 = generateProductForecast({ product: headphones, salesRecords: state.salesRecords, horizonDays: 7 });
    const f30 = generateProductForecast({ product: headphones, salesRecords: state.salesRecords, horizonDays: 30 });
    const f90 = generateProductForecast({ product: headphones, salesRecords: state.salesRecords, horizonDays: 90 });

    expect(f7.supported).toBe(true);
    expect(f30.supported).toBe(true);
    expect(f90.supported).toBe(true);
    expect(f7.forecastSeries).toHaveLength(7);
    expect(f30.forecastSeries).toHaveLength(30);
    expect(f90.forecastSeries).toHaveLength(90);
    expect(f30.totalPredictedUnits).toBeGreaterThan(f7.totalPredictedUnits);
    expect(f30.totalLowerUnits).toBeLessThanOrEqual(f30.totalPredictedUnits);
    expect(f30.totalUpperUnits).toBeGreaterThanOrEqual(f30.totalPredictedUnits);
    expect(f30.featureContributions.length).toBeGreaterThanOrEqual(3);
    expect(f30.metrics.confidencePct).toBeGreaterThan(60);

    // Unsupported product or period checks (AI-01..AI-03 Decision Table)
    const archivedRes = generateProductForecast({ product: archived, salesRecords: state.salesRecords, horizonDays: 30 });
    expect(archivedRes.supported).toBe(false);

    const badPeriodRes = generateProductForecast({ product: headphones, salesRecords: state.salesRecords, horizonDays: 120 });
    expect(badPeriodRes.supported).toBe(false);

    // Multi-product comparison (AI-05)
    const compared = compareProductForecasts({
      products: state.products,
      salesRecords: state.salesRecords,
      productIds: [1, 2, 3],
      horizonDays: 30,
    });
    expect(compared).toHaveLength(3);
  });

  it('detects newly approved sales data and regenerates updated forecasts (AI-08)', () => {
    const initial = createInitialState();
    const { state: s1, token } = authenticateUser(initial, 'admin@supplysense.ai', 'Password@123');
    const sigBefore = computeAiDataSignature(s1.salesRecords);
    expect(s1.forecastSnapshot.dataSignature).toBe(sigBefore);

    // Stage and approve higher recent sales for Smart Watch Pro (EL-2031)
    const { state: s2, prepBatch } = stageRawSalesForPreparation(s1, token, {
      fileName: 'dec_surge.csv',
      rawRows: [
        { saleDate: '2026-12-01', sku: 'EL-2031', quantity: 65, unitPrice: 12500, orderRef: 'INV-9951' },
        { saleDate: '2026-12-02', sku: 'EL-2031', quantity: 70, unitPrice: 12500, orderRef: 'INV-9952' },
      ],
    });
    const { state: s3 } = approvePrepBatchToAi(s2, token, prepBatch.id);

    const sigAfter = computeAiDataSignature(s3.salesRecords);
    expect(sigAfter).not.toBe(sigBefore);

    const { state: s4, forecastSnapshot } = regenerateForecasts(s3, token, 30);
    expect(forecastSnapshot.dataSignature).toBe(sigAfter);
    expect(s4.previousForecastSnapshot.byProductId[2].totalPredictedUnits).not.toBe(
      forecastSnapshot.byProductId[2].totalPredictedUnits
    );
  });
});
