import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import {
  buildSalesPreview,
  downloadSampleExcelFile,
  generateSampleSalesCsv,
  parseCsvText,
  parseSpreadsheetBuffer,
  validateFileFormat,
  validateRequiredColumns,
} from '../services/salesImportParser';

export function SalesImportPage({ onNavigate }) {
  const { state, can, previewSalesUpload, confirmSalesUpload, stageSalesForPrep } = useApp();
  const canImport = can('import_sales');

  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState('');
  const [columnError, setColumnError] = useState(null);
  const [previewState, setPreviewState] = useState(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [banner, setBanner] = useState({ type: '', text: '' });

  const handleFile = async (file) => {
    if (!file) return;
    setFileError('');
    setColumnError(null);
    setBanner({ type: '', text: '' });

    const fmt = validateFileFormat(file.name, file.size);
    if (!fmt.valid) {
      setFileError(fmt.error);
      setPreviewState(null);
      return;
    }

    try {
      // Parse raw rows locally too so "Send to Data Preparation" has raw columns available
      let rawParsed = { headers: [], rows: [], resolvedColumns: {} };
      try {
        rawParsed =
          fmt.extension === '.csv'
            ? parseCsvText(await file.text())
            : parseSpreadsheetBuffer(await file.arrayBuffer());
        const cc = validateRequiredColumns(rawParsed.headers);
        rawParsed.resolvedColumns = cc.resolvedColumns;
      } catch {
        // Backend preview handles authoritative parsing & errors
      }

      const backendPreview = await previewSalesUpload(file);
      setColumnError(null);
      setPreviewState({
        fileName: backendPreview.fileName || file.name,
        previewRows: backendPreview.previewRows,
        summary: backendPreview.summary,
        rawRows: rawParsed.rows,
        resolvedColumns: rawParsed.resolvedColumns,
      });
    } catch (err) {
      if (err.detail && Array.isArray(err.detail.missingColumns)) {
        setColumnError({
          fileName: file.name,
          missing: err.detail.missingColumns,
          found: err.detail.foundHeaders || [],
        });
      } else {
        setFileError(err.message);
      }
      setPreviewState(null);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const csv = generateSampleSalesCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'supplysense_sales_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    if (!previewState) return;
    try {
      const res = await confirmSalesUpload({
        fileName: previewState.fileName,
        previewRows: previewState.previewRows,
        skipDuplicates,
      });
      setPreviewState(null);
      setBanner({
        type: 'success',
        text: `Import complete for "${res.batch.fileName}": ${res.batch.importedRows} imported, ${res.batch.duplicateRows} duplicate(s) skipped, ${res.batch.rejectedRows} invalid row(s) rejected.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCancelPreview = () => {
    setPreviewState(null);
    setColumnError(null);
    setFileError('');
    setBanner({ type: 'info', text: 'Import cancelled. No records were written.' });
  };

  const statusPill = (status) => {
    if (status === 'valid') return 'bg-[#E6F7F1] text-[#007F55]';
    if (status === 'duplicate_db') return 'bg-[#FEF3C7] text-[#92400E]';
    if (status === 'duplicate_file') return 'bg-amber-100 text-amber-900';
    return 'bg-red-50 text-red-700';
  };

  const statusLabel = (status) => {
    if (status === 'valid') return 'Valid';
    if (status === 'duplicate_db') return 'Duplicate (Existing)';
    if (status === 'duplicate_file') return 'Duplicate (In-File)';
    return 'Invalid Row';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Sales Data Import</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            CSV/Excel upload, format &amp; column validation, preview &amp; duplicate detection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsvTemplate}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#009966]" /> CSV Template
          </button>
          <button
            type="button"
            onClick={downloadSampleExcelFile}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#009966]" /> Excel (.xlsx) Template
          </button>
        </div>
      </div>

      {!canImport && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Read-only view: only <strong>Administrators</strong> and <strong>Data Import Users</strong> can upload and confirm sales files.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Imported sales rows" value={state.salesRecords.length} subtitle="Verified clean transactions" />
        <StatCard label="Import batches" value={state.salesBatches.length} subtitle="Logged file uploads" />
        <StatCard
          label="Duplicates prevented"
          value={state.salesBatches.reduce((acc, b) => acc + b.duplicateRows, 0)}
          subtitle="Caught by fingerprint check"
        />
        <StatCard
          label="Supported formats"
          value=".CSV / .XLSX"
          subtitle="Required: date, sku, quantity, unit_price"
          tone="slate"
        />
      </div>

      {banner.text && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : banner.type === 'info'
                ? 'border-slate-200 bg-white text-slate-700'
                : 'border-[#009966]/30 bg-[#E6F7F1] text-[#007F55]'
          }`}
        >
          {banner.text}
        </div>
      )}

      {canImport && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed bg-white p-8 text-center transition-colors ${
            dragOver ? 'border-[#009966] bg-[#E6F7F1]/40' : 'border-[#EAE8DF]'
          }`}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F7F1] text-[#009966]">
            <UploadCloud className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-sm font-bold text-[#0D1633]">
            Drag &amp; drop a sales CSV or Excel file here
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Required columns: <code className="font-mono text-[#0D1633]">date</code>,{' '}
            <code className="font-mono text-[#0D1633]">sku</code>,{' '}
            <code className="font-mono text-[#0D1633]">quantity</code>,{' '}
            <code className="font-mono text-[#0D1633]">unit_price</code> (optional:{' '}
            <code className="font-mono">order_ref</code>, <code className="font-mono">product_name</code>)
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#007F55]">
              <span>Choose File (.csv, .xlsx, .xls)</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      )}

      {fileError && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          <XCircle className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <div className="font-bold">File Validation Failed</div>
            <div className="mt-0.5">{fileError}</div>
          </div>
        </div>
      )}

      {columnError && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <div className="font-bold">Missing Required Sales Columns in &ldquo;{columnError.fileName}&rdquo;</div>
            <div className="mt-1">
              Missing columns:{' '}
              {columnError.missing.map((col) => (
                <span key={col} className="mr-1.5 inline-block rounded bg-red-100 px-2 py-0.5 font-mono font-semibold text-red-800">
                  {col}
                </span>
              ))}
            </div>
            <div className="mt-1 text-[11px] text-amber-800">
              Detected headers: {columnError.found.join(', ') || '(none)'}
            </div>
          </div>
        </div>
      )}

      {previewState && (
        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-5 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#0D1633]">
                Preview: {previewState.fileName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-[#007F55]">
                  <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" />
                  {previewState.summary.validRows} Valid
                </span>
                <span className="font-semibold text-amber-700">
                  {previewState.summary.duplicateDbRows + previewState.summary.duplicateFileRows} Duplicate(s)
                </span>
                <span className="font-semibold text-red-700">
                  {previewState.summary.invalidRows} Invalid
                </span>
                <span className="text-slate-400">({previewState.summary.totalRows} total rows)</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-[#0D1633] cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="h-4 w-4 accent-[#009966]"
                />
                <span>Skip duplicate rows</span>
              </label>
              <button
                type="button"
                onClick={handleCancelPreview}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const cols = previewState.resolvedColumns || {};
                    const rawRows =
                      previewState.rawRows && previewState.rawRows.length > 0
                        ? previewState.rawRows.map((r) => ({
                            saleDate: r[cols.date] ?? '',
                            sku: r[cols.sku] ?? '',
                            productName: cols.product_name ? r[cols.product_name] : '',
                            categoryName: r.category || r.Category || '',
                            quantity: r[cols.quantity] ?? '',
                            unitPrice: r[cols.unit_price] ?? '',
                            orderRef: cols.order_ref ? r[cols.order_ref] : '',
                          }))
                        : previewState.previewRows.map((r) => ({
                            saleDate: r.saleDate,
                            sku: r.sku,
                            productName: r.productName,
                            categoryName: '',
                            quantity: r.quantity ?? '',
                            unitPrice: r.unitPrice ?? '',
                            orderRef: r.orderRef || '',
                          }));
                    await stageSalesForPrep({ fileName: previewState.fileName, rawRows });
                    setPreviewState(null);
                    if (onNavigate) onNavigate('data-prep');
                  } catch (err) {
                    setBanner({ type: 'error', text: err.message });
                  }
                }}
                className="rounded-xl border border-[#009966] bg-[#E6F7F1] px-4 py-2 text-xs font-semibold text-[#007F55] hover:bg-[#D1FAE5] cursor-pointer"
              >
                Send to Data Preparation
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={previewState.summary.validRows === 0 && skipDuplicates}
                className="rounded-xl bg-[#009966] px-5 py-2 text-xs font-semibold text-white hover:bg-[#007F55] disabled:opacity-40 cursor-pointer"
              >
                Confirm Import
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#EAE8DF]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Row</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Unit Price</th>
                  <th className="px-4 py-2.5">Order Ref</th>
                  <th className="px-4 py-2.5">Validation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE8DF]">
                {previewState.previewRows.map((row) => (
                  <tr key={row.rowNumber} className="hover:bg-[#FAF9F4]/60">
                    <td className="px-4 py-2.5 font-mono text-slate-400">#{row.rowNumber}</td>
                    <td className="px-4 py-2.5">{row.saleDate || '—'}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#0D1633]">{row.sku || '—'}</td>
                    <td className="px-4 py-2.5">{row.productName}</td>
                    <td className="px-4 py-2.5 text-right">{row.quantity ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      {row.unitPrice !== null ? `PKR ${row.unitPrice.toLocaleString()}` : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{row.orderRef || '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusPill(row.status)}`}>
                        {statusLabel(row.status)}
                      </span>
                      {row.issues.length > 0 && (
                        <div className="mt-0.5 text-[10.5px] text-slate-500">{row.issues.join(' · ')}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-5">
          <h2 className="text-[15px] font-bold text-[#0D1633]">Import History</h2>
          <p className="mt-0.5 text-xs text-slate-400">Audit trail of uploaded sales files &amp; summaries</p>
          <div className="mt-4 space-y-2.5">
            {state.salesBatches.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#0D1633] truncate">{b.fileName}</div>
                  <div className="text-[11px] text-slate-500">
                    By {b.uploadedBy} · {new Date(b.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="text-right shrink-0 ml-3">
                  <div className="font-bold text-[#009966]">{b.importedRows} imported</div>
                  <div className="text-[10.5px] text-slate-400">
                    {b.duplicateRows} dup · {b.rejectedRows} invalid
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-5">
          <h2 className="text-[15px] font-bold text-[#0D1633]">Recent Verified Sales Records</h2>
          <p className="mt-0.5 text-xs text-slate-400">Latest confirmed transactions ready for analytics</p>
          <div className="mt-4 divide-y divide-[#EAE8DF] max-h-64 overflow-y-auto">
            {state.salesRecords.slice(0, 10).map((r) => (
              <div key={r.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <div className="font-semibold text-[#0D1633]">
                    {r.productName} <span className="font-mono text-[11px] text-slate-400">({r.sku})</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {r.saleDate} · {r.orderRef || 'No Ref'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-[#0D1633]">{r.quantity} units</div>
                  <div className="text-[11px] text-[#009966] font-semibold">
                    PKR {r.totalAmount.toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
