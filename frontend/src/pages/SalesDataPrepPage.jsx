import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Download,
  Edit3,
  FileCheck2,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import {
  parseCsvText,
  parseSpreadsheetBuffer,
  validateFileFormat,
  validateRequiredColumns,
} from '../services/salesImportParser';
import { computeDataQualityReport } from '../services/salesPrepEngine';

export function SalesDataPrepPage({ onNavigate }) {
  const {
    state,
    can,
    globalSearch,
    stageSalesForPrep,
    standardizePrepDates,
    standardizePrepNames,
    updatePrepRow,
    handlePrepDuplicate,
    handlePrepAbnormal,
    approveBatchForAi,
  } = useApp();

  const canPrepare = can('prepare_data');
  const canImport = can('import_sales');

  const prepBatches = state.prepBatches || [];
  const [selectedBatchId, setSelectedBatchId] = useState(prepBatches[0]?.id || null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [editingRow, setEditingRow] = useState(null);
  const [editForm, setEditForm] = useState({
    saleDate: '',
    sku: '',
    productName: '',
    categoryName: '',
    quantity: '',
    unitPrice: '',
    orderRef: '',
  });
  const [banner, setBanner] = useState({ type: '', text: '' });

  const activeBatch = useMemo(
    () => prepBatches.find((b) => b.id === selectedBatchId) || prepBatches[0] || null,
    [prepBatches, selectedBatchId]
  );

  const report = useMemo(
    () => (activeBatch ? computeDataQualityReport(activeBatch.rows) : null),
    [activeBatch]
  );

  const filteredRows = useMemo(() => {
    if (!activeBatch) return [];
    const q = globalSearch.trim().toLowerCase();
    return activeBatch.rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.sku} ${r.productName} ${r.categoryName} ${r.saleDate} ${r.orderRef}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeBatch, statusFilter, globalSearch]);

  const handleUploadNewToPrep = async (file) => {
    if (!file) return;
    setBanner({ type: '', text: '' });
    const fmt = validateFileFormat(file.name, file.size);
    if (!fmt.valid) {
      setBanner({ type: 'error', text: fmt.error });
      return;
    }
    try {
      const parsed =
        fmt.extension === '.csv'
          ? parseCsvText(await file.text())
          : parseSpreadsheetBuffer(await file.arrayBuffer());
      const colCheck = validateRequiredColumns(parsed.headers);
      if (!colCheck.valid) {
        setBanner({
          type: 'error',
          text: `Missing required columns in "${file.name}": ${colCheck.missingColumns.join(', ')}`,
        });
        return;
      }
      const cols = colCheck.resolvedColumns;
      const rawRows = parsed.rows.map((r) => ({
        saleDate: r[cols.date],
        sku: r[cols.sku],
        productName: cols.product_name ? r[cols.product_name] : '',
        categoryName: r.category || r.Category || '',
        quantity: r[cols.quantity],
        unitPrice: r[cols.unit_price],
        orderRef: cols.order_ref ? r[cols.order_ref] : '',
      }));
      const created = await stageSalesForPrep({ fileName: file.name, rawRows });
      setSelectedBatchId(created.id);
      setBanner({
        type: 'success',
        text: `Loaded "${file.name}" into Data Preparation for quality validation & cleaning.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const openEditRow = (row) => {
    setEditingRow(row);
    setEditForm({
      saleDate: row.saleDate || '',
      sku: row.sku || '',
      productName: row.productName || '',
      categoryName: row.categoryName || '',
      quantity: row.quantity === '' ? '' : String(row.quantity),
      unitPrice: row.unitPrice === '' ? '' : String(row.unitPrice),
      orderRef: row.orderRef || '',
    });
  };

  const handleSaveRowEdit = async (e) => {
    e.preventDefault();
    if (!activeBatch || !editingRow) return;
    try {
      await updatePrepRow(activeBatch.id, editingRow.id, {
        saleDate: editForm.saleDate,
        sku: editForm.sku,
        productName: editForm.productName,
        categoryName: editForm.categoryName,
        quantity: editForm.quantity === '' ? '' : Number(editForm.quantity),
        unitPrice: editForm.unitPrice === '' ? '' : Number(editForm.unitPrice),
        orderRef: editForm.orderRef,
      });
      setEditingRow(null);
      setBanner({
        type: 'success',
        text: `Row #${editingRow.rowNumber} updated and revalidated.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleApproveAiReady = async () => {
    if (!activeBatch) return;
    try {
      const res = await approveBatchForAi(activeBatch.id);
      setBanner({
        type: 'success',
        text: `Approved ${res.approvedCount} validated record(s) for AI Demand Forecasting${
          res.skippedCount > 0 ? ` (${res.skippedCount} unresolved row(s) excluded)` : ''
        }.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleDownloadQualityReport = () => {
    if (!activeBatch || !report) return;
    const lines = [
      ['SupplySense AI — Sales Data Quality Report'],
      ['Batch File', activeBatch.fileName],
      ['Quality Score', `${report.qualityScore}%`],
      ['Total Rows', report.totalRows],
      ['AI-Ready Approved Rows', report.aiReadyRows],
      ['Missing Value Rows', report.missingRows],
      ['Invalid Records', report.invalidRows],
      ['Unmapped SKU Rows', report.unmappedRows],
      ['Needs Standardization', report.needsStandardization],
      ['Abnormal Values Flagged', report.abnormalRows],
      ['Pending Duplicates', report.duplicateRows],
      ['Removed Duplicates', report.removedDuplicates],
      ['Corrected Rows', report.correctedRows],
      [],
      ['Row', 'Date', 'SKU', 'Product', 'Category', 'Qty', 'Unit Price', 'Status', 'Notes'],
      ...activeBatch.rows.map((r) => [
        r.rowNumber,
        r.saleDate,
        r.sku,
        `"${r.productName || ''}"`,
        `"${r.categoryName || ''}"`,
        r.quantity,
        r.unitPrice,
        r.status,
        `"${[
          ...r.missingColumns.map((c) => `Missing ${c}`),
          ...r.invalidFields.map((f) => f.message),
          r.skuUnmapped ? 'Unknown SKU' : '',
          r.abnormalReason || '',
          r.duplicateType ? `Duplicate (${r.duplicateType})` : '',
        ]
          .filter(Boolean)
          .join('; ')}"`,
      ]),
    ];
    const csv = lines.map((l) => l.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data_quality_report_${activeBatch.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (status) => {
    switch (status) {
      case 'valid':
        return { label: 'AI-Ready', cls: 'bg-[#E6F7F1] text-[#007F55]' };
      case 'invalid':
        return { label: 'Invalid / Missing', cls: 'bg-red-50 text-red-700' };
      case 'unmapped':
        return { label: 'Unmapped SKU', cls: 'bg-[#FEF3C7] text-[#92400E]' };
      case 'needs_standardization':
        return { label: 'Needs Standardization', cls: 'bg-blue-50 text-blue-700' };
      case 'abnormal':
        return { label: 'Abnormal Value', cls: 'bg-amber-100 text-amber-900' };
      case 'duplicate':
        return { label: 'Duplicate', cls: 'bg-purple-50 text-purple-700' };
      case 'removed':
        return { label: 'Removed', cls: 'bg-slate-100 text-slate-400 line-through' };
      default:
        return { label: status, cls: 'bg-slate-100 text-slate-600' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Sales Data Preparation</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Detect missing or invalid records, standardize formats, map SKUs, inspect anomalies &amp; approve AI-ready datasets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report && (
            <button
              type="button"
              onClick={handleDownloadQualityReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#009966]" /> Quality Report
            </button>
          )}

          {canImport && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#0D1633] hover:bg-slate-50">
              <UploadCloud className="h-3.5 w-3.5 text-[#009966]" />
              <span>Stage CSV/Excel</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  handleUploadNewToPrep(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          )}

          {canPrepare && activeBatch && (
            <button
              type="button"
              onClick={handleApproveAiReady}
              disabled={!report?.canApproveBatch}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#007F55] disabled:opacity-40 cursor-pointer"
            >
              <FileCheck2 className="h-4 w-4" />
              <span>Approve AI-Ready ({report?.aiReadyRows || 0})</span>
            </button>
          )}
        </div>
      </div>

      {!canPrepare && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Read-only view: only <strong>Administrators</strong>, <strong>Inventory Managers</strong>, and{' '}
          <strong>Data Import Users</strong> can clean and approve sales preparation batches.
        </div>
      )}

      {banner.text && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-[#009966]/30 bg-[#E6F7F1] text-[#007F55]'
          }`}
        >
          <span>{banner.text}</span>
          {banner.type === 'success' && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('forecasting')}
              className="shrink-0 font-bold underline hover:opacity-80 cursor-pointer"
            >
              Open Demand Forecasting →
            </button>
          )}
        </div>
      )}

      {report && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Data quality score"
            value={`${report.qualityScore}%`}
            subtitle={`${report.aiReadyRows} of ${report.activeRows} active rows ready`}
            tone={report.qualityScore >= 80 ? 'emerald' : 'amber'}
          />
          <StatCard
            label="Missing & invalid"
            value={report.missingRows + report.invalidRows + report.unmappedRows}
            subtitle={`${report.missingRows} missing · ${report.invalidRows} invalid · ${report.unmappedRows} unmapped`}
            tone={report.missingRows + report.invalidRows + report.unmappedRows > 0 ? 'amber' : 'emerald'}
          />
          <StatCard
            label="Abnormal & duplicates"
            value={report.abnormalRows + report.duplicateRows}
            subtitle={`${report.abnormalRows} outliers · ${report.duplicateRows} pending duplicates`}
            tone={report.abnormalRows + report.duplicateRows > 0 ? 'amber' : 'emerald'}
          />
          <StatCard
            label="Cleaned & corrected"
            value={report.correctedRows}
            subtitle={`${report.removedDuplicates} duplicate(s) removed`}
          />
        </div>
      )}

      {/* Batch Selector & Automated Standardization Actions */}
      {activeBatch && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#EAE8DF] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={activeBatch.id}
              onChange={(e) => setSelectedBatchId(Number(e.target.value))}
              className="rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3 py-2 text-xs font-semibold text-[#0D1633] focus:border-[#009966] focus:outline-none"
            >
              {prepBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.fileName} ({b.status.replace(/_/g, ' ')})
                </option>
              ))}
            </select>

            <span className="text-[11px] text-slate-500">
              Uploaded by <strong>{activeBatch.uploadedBy}</strong>
            </span>
          </div>

          {canPrepare && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await standardizePrepDates(activeBatch.id);
                    setBanner({ type: 'success', text: 'Standardized supported date formats to YYYY-MM-DD.' });
                  } catch (err) {
                    setBanner({ type: 'error', text: err.message });
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3.5 py-2 text-xs font-semibold text-[#0D1633] hover:bg-[#E6F7F1] cursor-pointer"
              >
                <CalendarCheck className="h-3.5 w-3.5 text-[#009966]" /> Standardize Dates
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await standardizePrepNames(activeBatch.id);
                    setBanner({ type: 'success', text: 'Standardized inconsistent product names and categories.' });
                  } catch (err) {
                    setBanner({ type: 'error', text: err.message });
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3.5 py-2 text-xs font-semibold text-[#0D1633] hover:bg-[#E6F7F1] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#009966]" /> Standardize Names &amp; Categories
              </button>
            </div>
          )}
        </div>
      )}

      {/* Filter Pills */}
      {activeBatch && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `All (${activeBatch.rows.length})` },
            { id: 'invalid', label: 'Invalid / Missing' },
            { id: 'unmapped', label: 'Unmapped SKU' },
            { id: 'needs_standardization', label: 'Needs Standardization' },
            { id: 'abnormal', label: 'Abnormal Values' },
            { id: 'duplicate', label: 'Duplicates' },
            { id: 'valid', label: 'AI-Ready' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === pill.id
                  ? 'bg-[#0D1633] text-white'
                  : 'bg-white border border-[#EAE8DF] text-slate-600 hover:bg-[#E6F7F1]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      )}

      {/* Interactive Cleaning Table */}
      {activeBatch && (
        <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Row</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">SKU Mapping</th>
                  <th className="px-4 py-3.5">Product &amp; Category</th>
                  <th className="px-4 py-3.5 text-right">Qty</th>
                  <th className="px-4 py-3.5 text-right">Unit Price</th>
                  <th className="px-4 py-3.5">Detected Issues</th>
                  <th className="px-4 py-3.5">Status</th>
                  {canPrepare && <th className="px-4 py-3.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE8DF]">
                {filteredRows.map((row) => {
                  const badge = statusBadge(row.status);
                  const missingDate = row.missingColumns.includes('date');
                  const missingQty = row.missingColumns.includes('quantity');
                  const missingPrice = row.missingColumns.includes('unitPrice');

                  return (
                    <tr
                      key={row.id}
                      className={`${row.status === 'removed' ? 'opacity-50 bg-slate-50' : 'hover:bg-[#FAF9F4]/60'}`}
                    >
                      <td className="px-4 py-3.5 font-mono text-slate-400">#{row.rowNumber}</td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 font-mono ${
                            missingDate
                              ? 'border border-red-300 bg-red-50 text-red-700'
                              : row.dateNeedsStandardization
                                ? 'bg-blue-50 text-blue-700'
                                : 'text-[#0D1633]'
                          }`}
                        >
                          {missingDate ? 'MISSING' : row.saleDate}
                        </span>
                        {row.dateNeedsStandardization && row.standardizedDatePreview && (
                          <div className="mt-0.5 text-[10px] text-blue-600">
                            → {row.standardizedDatePreview}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {row.skuUnmapped && canPrepare && row.status !== 'removed' ? (
                          <select
                            value=""
                            onChange={async (e) => {
                              if (e.target.value) {
                                try {
                                  await updatePrepRow(activeBatch.id, row.id, { sku: e.target.value });
                                } catch (err) {
                                  setBanner({ type: 'error', text: err.message });
                                }
                              }
                            }}
                            className="rounded-lg border border-amber-300 bg-[#FEF3C7]/60 px-2 py-1 text-[11px] font-semibold text-[#92400E] focus:outline-none"
                          >
                            <option value="">Map {row.sku} → Select SKU</option>
                            {state.products.map((p) => (
                              <option key={p.id} value={p.sku}>
                                {p.sku} — {p.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-mono font-semibold text-[#0D1633]">{row.sku || 'MISSING'}</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className={`font-semibold ${row.nameNeedsStandardization ? 'text-blue-700' : 'text-[#0D1633]'}`}>
                          {row.productName || '—'}
                        </div>
                        <div className={`text-[11px] ${row.categoryNeedsStandardization ? 'text-blue-600' : 'text-slate-400'}`}>
                          {row.categoryName || 'Uncategorized'}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                            missingQty || row.invalidFields.some((f) => f.field === 'quantity')
                              ? 'border border-red-300 bg-red-50 text-red-700'
                              : row.isAbnormal && row.abnormalAction !== 'approved'
                                ? 'bg-amber-100 text-amber-900'
                                : 'text-[#0D1633]'
                          }`}
                        >
                          {missingQty ? 'MISSING' : row.quantity}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 font-semibold ${
                            missingPrice || row.invalidFields.some((f) => f.field === 'unitPrice')
                              ? 'border border-red-300 bg-red-50 text-red-700'
                              : 'text-[#0D1633]'
                          }`}
                        >
                          {missingPrice ? 'MISSING' : `PKR ${Number(row.unitPrice).toLocaleString()}`}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 max-w-[230px]">
                        <div className="space-y-0.5 text-[11px] text-slate-600">
                          {row.missingColumns.length > 0 && (
                            <div className="text-red-700">Missing: {row.missingColumns.join(', ')}</div>
                          )}
                          {row.invalidFields.map((f, idx) => (
                            <div key={idx} className="text-red-700">
                              {f.message}
                            </div>
                          ))}
                          {row.skuUnmapped && <div className="text-amber-800">Unknown SKU identifier</div>}
                          {row.isAbnormal && <div className="text-amber-800">{row.abnormalReason}</div>}
                          {row.duplicateType && (
                            <div className="text-purple-700">
                              {row.duplicateType === 'existing'
                                ? 'Duplicates an approved record'
                                : 'Duplicate within this batch'}
                            </div>
                          )}
                          {row.dateNeedsStandardization && <div className="text-blue-700">Date format needs standardization</div>}
                          {(row.nameNeedsStandardization || row.categoryNeedsStandardization) && (
                            <div className="text-blue-700">Name/category casing inconsistent</div>
                          )}
                          {row.status === 'valid' && (
                            <span className="inline-flex items-center gap-1 text-[#007F55]">
                              <CheckCircle2 className="h-3 w-3" /> Validated &amp; clean
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>

                      {canPrepare && (
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                          {row.status !== 'removed' && (
                            <button
                              type="button"
                              onClick={() => openEditRow(row)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#EAE8DF] px-2.5 py-1 text-[11px] font-semibold text-[#0D1633] hover:bg-[#E6F7F1] cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                          )}

                          {row.status === 'duplicate' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await handlePrepDuplicate(activeBatch.id, row.id, 'removed');
                                } catch (err) {
                                  setBanner({ type: 'error', text: err.message });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          )}

                          {row.status === 'abnormal' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await handlePrepAbnormal(activeBatch.id, row.id, 'approved');
                                } catch (err) {
                                  setBanner({ type: 'error', text: err.message });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-semibold text-[#92400E] hover:bg-amber-200 cursor-pointer"
                            >
                              <AlertTriangle className="h-3 w-3" /> Approve Spike
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Data Quality Report Summary Card */}
      {report && (
        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-[#0D1633]">Sales Data Quality Report</h2>
              <p className="text-xs text-slate-400">
                Only validated and approved records enter the AI-ready dataset for Demand Forecasting.
              </p>
            </div>
            <span className="inline-flex rounded-full bg-[#E6F7F1] px-3 py-1 text-xs font-bold text-[#007F55]">
              {report.aiReadyRows} / {report.activeRows} Approved for AI
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            <div className="rounded-xl bg-[#FAF9F4] p-3">
              <div className="text-slate-500">Missing Values</div>
              <div className="mt-1 text-lg font-bold text-[#0D1633]">{report.missingRows}</div>
            </div>
            <div className="rounded-xl bg-[#FAF9F4] p-3">
              <div className="text-slate-500">Invalid Records</div>
              <div className="mt-1 text-lg font-bold text-[#0D1633]">{report.invalidRows}</div>
            </div>
            <div className="rounded-xl bg-[#FAF9F4] p-3">
              <div className="text-slate-500">Unmapped SKUs</div>
              <div className="mt-1 text-lg font-bold text-[#0D1633]">{report.unmappedRows}</div>
            </div>
            <div className="rounded-xl bg-[#FAF9F4] p-3">
              <div className="text-slate-500">Abnormal Spikes</div>
              <div className="mt-1 text-lg font-bold text-[#0D1633]">{report.abnormalRows}</div>
            </div>
            <div className="rounded-xl bg-[#FAF9F4] p-3">
              <div className="text-slate-500">Duplicates</div>
              <div className="mt-1 text-lg font-bold text-[#0D1633]">{report.duplicateRows + report.removedDuplicates}</div>
            </div>
            <div className="rounded-xl bg-[#FAF9F4] p-3">
              <div className="text-slate-500">Corrected Rows</div>
              <div className="mt-1 text-lg font-bold text-[#009966]">{report.correctedRows}</div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Row Correction & Revalidation Modal */}
      <Modal
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={`Edit & Revalidate Row #${editingRow?.rowNumber || ''}`}
        subtitle="Corrected values are revalidated automatically against catalogue and formatting rules."
      >
        <form onSubmit={handleSaveRowEdit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Sale Date (YYYY-MM-DD) *</label>
              <input
                type="text"
                required
                value={editForm.saleDate}
                onChange={(e) => setEditForm({ ...editForm, saleDate: e.target.value })}
                placeholder="2026-12-03"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Mapped Product SKU *</label>
              <select
                value={editForm.sku}
                onChange={(e) => setEditForm({ ...editForm, sku: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              >
                <option value="">Select approved SKU...</option>
                {state.products.map((p) => (
                  <option key={p.id} value={p.sku}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                required
                value={editForm.quantity}
                onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Unit Price (PKR) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={editForm.unitPrice}
                onChange={(e) => setEditForm({ ...editForm, unitPrice: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Order Reference</label>
            <input
              type="text"
              value={editForm.orderRef}
              onChange={(e) => setEditForm({ ...editForm, orderRef: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingRow(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              Save &amp; Revalidate
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
