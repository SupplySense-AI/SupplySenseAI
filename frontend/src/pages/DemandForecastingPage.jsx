import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  GitCompare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import {
  SUPPORTED_FORECAST_PERIODS,
  compareProductForecasts,
  generateProductForecast,
} from '../services/demandForecastEngine';

function formatPkr(amount) {
  if (amount >= 1_000_000) return `PKR ${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `PKR ${Math.round(amount).toLocaleString()}`;
  return `PKR ${amount}`;
}

export function DemandForecastingPage({ onNavigate }) {
  const { state, forecastsOutdated, refreshForecasts } = useApp();

  const activeProducts = useMemo(() => state.products.filter((p) => p.isActive), [state.products]);
  const [selectedProductId, setSelectedProductId] = useState(activeProducts[0]?.id || state.products[0]?.id);
  const [horizonDays, setHorizonDays] = useState(30);
  const [viewMode, setViewMode] = useState('single'); // 'single' | 'compare'
  const [compareIds, setCompareIds] = useState(() => activeProducts.slice(0, 4).map((p) => p.id));
  const [updateMessage, setUpdateMessage] = useState('');

  const selectedProduct = useMemo(
    () => state.products.find((p) => p.id === Number(selectedProductId)) || activeProducts[0],
    [state.products, selectedProductId, activeProducts]
  );

  const activeForecast = useMemo(
    () =>
      generateProductForecast({
        product: selectedProduct,
        salesRecords: state.salesRecords,
        horizonDays,
      }),
    [selectedProduct, state.salesRecords, horizonDays]
  );

  const allProductForecasts = useMemo(
    () =>
      activeProducts.map((p) => ({
        product: p,
        forecast: generateProductForecast({
          product: p,
          salesRecords: state.salesRecords,
          horizonDays,
        }),
      })),
    [activeProducts, state.salesRecords, horizonDays]
  );

  const supportedForecasts = useMemo(
    () => allProductForecasts.filter((item) => item.forecast.supported),
    [allProductForecasts]
  );

  const comparisonRows = useMemo(
    () =>
      compareProductForecasts({
        products: state.products,
        salesRecords: state.salesRecords,
        productIds: compareIds,
        horizonDays,
      }),
    [state.products, state.salesRecords, compareIds, horizonDays]
  );

  const avgConfidence = useMemo(() => {
    if (supportedForecasts.length === 0) return '—';
    const avg =
      supportedForecasts.reduce((acc, item) => acc + item.forecast.metrics.confidencePct, 0) /
      supportedForecasts.length;
    return `${avg.toFixed(1)}%`;
  }, [supportedForecasts]);

  const totalProjectedUnitsAll = useMemo(
    () => supportedForecasts.reduce((acc, item) => acc + item.forecast.totalPredictedUnits, 0),
    [supportedForecasts]
  );

  const previousForSelected = state.previousForecastSnapshot?.byProductId?.[selectedProduct?.id];

  const handleRegenerateAll = async () => {
    try {
      await refreshForecasts(horizonDays);
      setUpdateMessage(`Demand forecasts regenerated using the latest ${state.salesRecords.filter((r) => r.aiReady !== false).length} approved sales records.`);
    } catch (err) {
      setUpdateMessage(err.message);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['SKU', 'Product', 'Horizon (Days)', 'Predicted Units', 'Lower Bound', 'Upper Bound', 'Confidence %', 'MAPE %', 'Projected Revenue (PKR)'],
      ...supportedForecasts.map(({ forecast: f }) => [
        f.sku,
        `"${f.productName}"`,
        f.horizonDays,
        f.totalPredictedUnits,
        f.totalLowerUnits,
        f.totalUpperUnits,
        f.metrics.confidencePct,
        f.metrics.mape,
        f.projectedRevenue,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplysense_demand_forecast_${horizonDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleCompareProduct = (id) => {
    setCompareIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  // Chart bars combining historical actuals + upcoming forecast window (sample up to 14 points for crisp display)
  const chartPoints = useMemo(() => {
    if (!activeForecast.supported) return [];
    const hist = activeForecast.historySeries.slice(-6).map((h) => ({
      label: h.date.slice(5),
      value: h.quantity,
      kind: 'historical',
      lower: h.quantity,
      upper: h.quantity,
    }));

    const fcSeries = activeForecast.forecastSeries;
    const step = fcSeries.length <= 7 ? 1 : fcSeries.length <= 14 ? 2 : fcSeries.length <= 30 ? 4 : 12;
    const sampledFc = [];
    for (let i = 0; i < fcSeries.length; i += step) {
      const slice = fcSeries.slice(i, i + step);
      const avgVal = Math.round(slice.reduce((a, b) => a + b.predicted, 0) / slice.length);
      const avgLow = Math.round(slice.reduce((a, b) => a + b.lowerBound, 0) / slice.length);
      const avgHigh = Math.round(slice.reduce((a, b) => a + b.upperBound, 0) / slice.length);
      sampledFc.push({
        label: slice[0].date.slice(5),
        value: avgVal,
        kind: 'forecast',
        lower: avgLow,
        upper: avgHigh,
      });
    }
    return [...hist, ...sampledFc];
  }, [activeForecast]);

  const maxChartVal = Math.max(1, ...chartPoints.map((p) => p.upper));

  return (
    <div className="space-y-6">
      {/* Page Title & Action Row matching PID9 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Demand Forecasting</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            AI-powered predictions from cleaned &amp; approved sales history for smarter replenishment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRegenerateAll}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              forecastsOutdated
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'border border-[#EAE8DF] bg-white text-[#0D1633] hover:bg-slate-50'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{forecastsOutdated ? 'Update Forecasts (New Data)' : 'Regenerate Forecasts'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#007F55] transition-colors cursor-pointer"
          >
            <span>Export data</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Automatic Update Notification Banner */}
      {forecastsOutdated && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-medium">
            <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              Newly approved sales data is available. Click <strong>Update Forecasts</strong> to regenerate predictions with the latest records.
            </span>
          </div>
          <button
            type="button"
            onClick={handleRegenerateAll}
            className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-700 cursor-pointer shrink-0"
          >
            Regenerate Now
          </button>
        </div>
      )}

      {updateMessage && (
        <div className="rounded-xl border border-[#009966]/30 bg-[#E6F7F1] px-4 py-2.5 text-xs font-medium text-[#007F55]">
          {updateMessage}
        </div>
      )}

      {/* 4 KPI Cards matching PID9 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Forecast horizon"
          value={`${horizonDays} days`}
          subtitle="Selectable 7d · 14d · 30d · 90d windows"
        />
        <StatCard
          label="Products forecasted"
          value={supportedForecasts.length}
          subtitle={`Out of ${activeProducts.length} active SKUs`}
        />
        <StatCard
          label="Projected demand"
          value={`${totalProjectedUnitsAll.toLocaleString()} units`}
          subtitle={`Across next ${horizonDays} days`}
        />
        <StatCard
          label="Avg. confidence"
          value={avgConfidence}
          subtitle={
            activeForecast.supported
              ? `${activeForecast.metrics.uncertaintyLevel} · MAPE ${activeForecast.metrics.mape}%`
              : 'Select supported SKU'
          }
        />
      </div>

      {/* Controls Bar: Product Selector + Forecast Period + View Mode */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#EAE8DF] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="sr-only" htmlFor="forecast-product-select">Select Product</label>
            <select
              id="forecast-product-select"
              value={selectedProduct?.id || ''}
              onChange={(e) => setSelectedProductId(Number(e.target.value))}
              className="rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3.5 py-2 text-xs font-semibold text-[#0D1633] focus:border-[#009966] focus:outline-none"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} {!p.isActive ? '(Archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-[#FAF9F4] p-1 border border-[#EAE8DF]">
            {SUPPORTED_FORECAST_PERIODS.map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setHorizonDays(days)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  horizonDays === days
                    ? 'bg-[#009966] text-white'
                    : 'text-slate-600 hover:text-[#0D1633]'
                }`}
              >
                {days} Days
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('single')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              viewMode === 'single' ? 'bg-[#0D1633] text-white' : 'bg-[#FAF9F4] text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" /> Forecast &amp; Insights
          </button>
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              viewMode === 'compare' ? 'bg-[#0D1633] text-white' : 'bg-[#FAF9F4] text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <GitCompare className="h-3.5 w-3.5" /> Compare Products
          </button>
        </div>
      </div>

      {viewMode === 'single' ? (
        !activeForecast.supported ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-xs text-amber-900 space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm">
              <AlertCircle className="h-5 w-5 text-amber-600" />
              <span>Forecast Unavailable for Selected Product</span>
            </div>
            <p>{activeForecast.reason}</p>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('data-prep')}
                className="rounded-xl bg-[#009966] px-4 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
              >
                Go to Data Preparation →
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Middle Charts & Metrics Row matching PID9 */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {/* Historical vs Predicted Demand Visualization */}
              <div className="lg:col-span-2 rounded-2xl border border-[#EAE8DF] bg-white p-6">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-[15px] font-bold text-[#0D1633]">
                      Actual vs predicted demand — {activeForecast.productName} ({activeForecast.sku})
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Model: {activeForecast.modelName} · {activeForecast.approvedDaysCount} approved sales days · MAPE {activeForecast.metrics.mape}%
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#A7E9CF]" /> Historical Actual
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#009966]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#009966]" /> AI Predicted
                    </span>
                  </div>
                </div>

                <div className="mt-7 flex h-52 items-end justify-between gap-2 px-1">
                  {chartPoints.map((pt, idx) => {
                    const heightPct = Math.max(14, Math.round((pt.value / maxChartVal) * 100));
                    const isForecast = pt.kind === 'forecast';
                    return (
                      <div key={`${pt.label}-${idx}`} className="flex flex-1 flex-col items-center gap-1.5 h-full justify-end">
                        <div className="text-[10px] font-semibold text-slate-500">
                          {pt.value}
                        </div>
                        <div
                          title={
                            isForecast
                              ? `${pt.label}: Predicted ${pt.value} units/day (95% CI: ${pt.lower}–${pt.upper})`
                              : `${pt.label}: Actual ${pt.value} units`
                          }
                          style={{ height: `${heightPct}%` }}
                          className={`w-full max-w-[30px] rounded-xl transition-all ${
                            isForecast ? 'bg-[#009966]' : 'bg-[#A7E9CF]'
                          }`}
                        />
                        <div className="text-[10px] font-medium text-slate-400 truncate max-w-full">
                          {pt.label}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Confidence & Uncertainty Strip */}
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-[#EAE8DF] pt-4 text-xs">
                  <div>
                    <div className="text-slate-400">Predicted {horizonDays}d Total</div>
                    <div className="mt-0.5 font-bold text-[#0D1633]">
                      {activeForecast.totalPredictedUnits.toLocaleString()} units
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Confidence Interval</div>
                    <div className="mt-0.5 font-bold text-[#009966]">
                      {activeForecast.totalLowerUnits.toLocaleString()} – {activeForecast.totalUpperUnits.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Confidence Score</div>
                    <div className="mt-0.5 font-bold text-[#0D1633]">
                      {activeForecast.metrics.confidencePct}% ({activeForecast.metrics.uncertaintyLevel})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Model Error (RMSE / MAE)</div>
                    <div className="mt-0.5 font-bold text-[#0D1633]">
                      {activeForecast.metrics.rmse} / {activeForecast.metrics.mae}
                    </div>
                  </div>
                </div>
              </div>

              {/* Explainable AI Forecast Explanation Card matching PID9 */}
              <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6 flex flex-col justify-between">
                <div>
                  <h2 className="text-[15px] font-bold text-[#0D1633]">AI forecast explanation</h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Key feature contributions driving this prediction
                  </p>

                  <div className="mt-4 space-y-3">
                    {activeForecast.featureContributions.map((fc, i) => (
                      <div
                        key={fc.feature}
                        className={`rounded-xl p-3.5 ${i === 0 ? 'bg-[#E6F7F1]/75' : 'bg-[#FAF9F4]'}`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#0D1633]">{fc.feature}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                              fc.direction === 'positive'
                                ? 'bg-[#E6F7F1] text-[#007F55]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {fc.weightPct}% weight
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">{fc.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {previousForSelected && previousForSelected.totalPredictedUnits !== activeForecast.totalPredictedUnits && (
                  <div className="mt-4 rounded-xl border border-[#009966]/30 bg-[#E6F7F1]/60 p-3 text-[11px] text-[#007F55]">
                    <strong>Updated vs Previous Forecast:</strong> {previousForSelected.totalPredictedUnits} →{' '}
                    <strong>{activeForecast.totalPredictedUnits} units</strong> (
                    {activeForecast.totalPredictedUnits - previousForSelected.totalPredictedUnits >= 0 ? '+' : ''}
                    {activeForecast.totalPredictedUnits - previousForSelected.totalPredictedUnits} units)
                  </div>
                )}
              </div>
            </div>

            {/* Product-Level Forecast Table matching PID9 bottom-left */}
            <div className="rounded-2xl border border-[#EAE8DF] bg-white overflow-hidden">
              <div className="border-b border-[#EAE8DF] px-6 py-4 flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-bold text-[#0D1633]">Product-level forecast ({horizonDays} days)</h2>
                  <p className="text-xs text-slate-400">Click any product row to inspect its chart &amp; explanation</p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#009966]">
                  <ShieldCheck className="h-4 w-4" /> Grounded in AI-ready sales records
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Product</th>
                      <th className="px-5 py-3">SKU</th>
                      <th className="px-5 py-3 text-right">Predicted Demand</th>
                      <th className="px-5 py-3 text-right">Range (95% CI)</th>
                      <th className="px-5 py-3 text-right">Projected Revenue</th>
                      <th className="px-5 py-3 text-right">Trend</th>
                      <th className="px-5 py-3 text-right">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE8DF]">
                    {supportedForecasts.map(({ product, forecast: f }) => {
                      const selected = product.id === selectedProduct?.id;
                      return (
                        <tr
                          key={product.id}
                          onClick={() => setSelectedProductId(product.id)}
                          className={`cursor-pointer transition-colors ${
                            selected ? 'bg-[#E6F7F1]/45' : 'hover:bg-[#FAF9F4]/70'
                          }`}
                        >
                          <td className="px-5 py-3.5 font-semibold text-[#0D1633]">{f.productName}</td>
                          <td className="px-5 py-3.5 font-mono text-slate-400">{f.sku}</td>
                          <td className="px-5 py-3.5 text-right font-bold text-[#0D1633]">
                            {f.totalPredictedUnits.toLocaleString()} units
                          </td>
                          <td className="px-5 py-3.5 text-right text-slate-500">
                            {f.totalLowerUnits.toLocaleString()}–{f.totalUpperUnits.toLocaleString()}
                          </td>
                          <td className="px-5 py-3.5 text-right font-semibold text-[#0D1633]">
                            {formatPkr(f.projectedRevenue)}
                          </td>
                          <td
                            className={`px-5 py-3.5 text-right font-semibold ${
                              f.growthPct >= 0 ? 'text-[#009966]' : 'text-amber-700'
                            }`}
                          >
                            {f.growthPct >= 0 ? `+${f.growthPct}%` : `${f.growthPct}%`}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                f.metrics.confidencePct >= 88
                                  ? 'bg-[#E6F7F1] text-[#007F55]'
                                  : 'bg-[#FEF3C7] text-[#92400E]'
                              }`}
                            >
                              {f.metrics.confidencePct}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )
      ) : (
        /* Multi-Product Forecast Comparison Mode */
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#EAE8DF] bg-white p-5">
            <h2 className="text-sm font-bold text-[#0D1633]">Select products to compare ({horizonDays}-day horizon)</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {supportedForecasts.map(({ product }) => {
                const checked = compareIds.includes(product.id);
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => toggleCompareProduct(product.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#009966] text-white'
                        : 'bg-[#FAF9F4] border border-[#EAE8DF] text-slate-600 hover:bg-[#E6F7F1]'
                    }`}
                  >
                    {checked && <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>
                      {product.name} ({product.sku})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6">
              <h3 className="text-[15px] font-bold text-[#0D1633]">Expected demand comparison ({horizonDays} days)</h3>
              <p className="mt-0.5 text-xs text-slate-400">Predicted total units across selected SKUs</p>

              <div className="mt-6 space-y-4">
                {(() => {
                  const maxUnits = Math.max(1, ...comparisonRows.map((c) => c.totalPredictedUnits));
                  return comparisonRows.map((c) => {
                    const pct = Math.round((c.totalPredictedUnits / maxUnits) * 100);
                    return (
                      <div key={c.productId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#0D1633]">
                            {c.productName} <span className="font-mono text-slate-400">({c.sku})</span>
                          </span>
                          <span className="font-bold text-[#009966]">
                            {c.totalPredictedUnits.toLocaleString()} units ({formatPkr(c.projectedRevenue)})
                          </span>
                        </div>
                        <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#FAF9F4]">
                          <div
                            className="h-full rounded-full bg-[#009966] transition-all"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
              <div className="border-b border-[#EAE8DF] px-5 py-4">
                <h3 className="text-[15px] font-bold text-[#0D1633]">Side-by-side comparison metrics</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3 text-right">Daily Avg</th>
                      <th className="px-4 py-3 text-right">{horizonDays}d Total</th>
                      <th className="px-4 py-3 text-right">Growth</th>
                      <th className="px-4 py-3 text-right">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE8DF]">
                    {comparisonRows.map((c) => (
                      <tr key={c.productId}>
                        <td className="px-4 py-3 font-semibold text-[#0D1633]">{c.productName}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{c.avgDailyPredicted}/day</td>
                        <td className="px-4 py-3 text-right font-bold text-[#0D1633]">
                          {c.totalPredictedUnits.toLocaleString()}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-semibold ${
                            c.growthPct >= 0 ? 'text-[#009966]' : 'text-amber-700'
                          }`}
                        >
                          {c.growthPct >= 0 ? `+${c.growthPct}%` : `${c.growthPct}%`}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#007F55]">
                          {c.metrics.confidencePct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
