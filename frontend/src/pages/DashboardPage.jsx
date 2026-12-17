import React, { useMemo } from 'react';
import { AlertTriangle, ArrowUpRight, CheckCircle2, FileCheck2, TrendingUp } from 'lucide-react';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import { getInventoryRows } from '../services/supplySenseEngine';

function formatPkr(amount) {
  if (amount >= 1_000_000) return `PKR ${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `PKR ${Math.round(amount).toLocaleString()}`;
  return `PKR ${amount}`;
}

export function DashboardPage({ onNavigate }) {
  const { state, currentUser } = useApp();

  const metrics = useMemo(() => {
    const inventoryRows = getInventoryRows(state);
    const totalAvailable = inventoryRows.reduce((s, r) => s + r.available, 0);
    const totalOnHand = inventoryRows.reduce((s, r) => s + r.onHand, 0);
    const inventoryValue = inventoryRows.reduce((s, r) => s + r.stockValue, 0);
    const lowOrRisk = inventoryRows.filter((r) => r.riskStatus !== 'In Stock');
    const totalSalesRevenue = state.salesRecords.reduce((s, r) => s + r.totalAmount, 0);
    const totalSalesUnits = state.salesRecords.reduce((s, r) => s + r.quantity, 0);

    const categoryStock = state.categories.map((cat) => {
      const units = inventoryRows
        .filter((r) => r.categoryName === cat.name)
        .reduce((s, r) => s + r.available, 0);
      return { name: cat.name, units };
    });

    const salesByDateMap = {};
    state.salesRecords.forEach((rec) => {
      salesByDateMap[rec.saleDate] = (salesByDateMap[rec.saleDate] || 0) + rec.totalAmount;
    });
    const salesSeries = Object.entries(salesByDateMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([date, amount]) => ({ label: date.slice(5), amount }));

    const topProducts = [...state.products]
      .filter((p) => p.isActive)
      .sort((a, b) => b.unitsSold * b.unitPrice - a.unitsSold * a.unitPrice)
      .slice(0, 4);

    return {
      totalProducts: state.products.length,
      activeProducts: state.products.filter((p) => p.isActive).length,
      totalAvailable,
      totalOnHand,
      inventoryValue,
      lowOrRisk,
      totalSalesRevenue,
      totalSalesUnits,
      categoryStock,
      salesSeries,
      topProducts,
    };
  }, [state]);

  const maxSalesBar = Math.max(1, ...metrics.salesSeries.map((s) => s.amount));
  const maxCatBar = Math.max(1, ...metrics.categoryStock.map((c) => c.units));

  const exportSummaryCsv = () => {
    const rows = [
      ['SKU', 'Name', 'Category', 'On Hand', 'Reserved', 'Incoming', 'Available', 'Status'],
      ...getInventoryRows(state).map((r) => [
        r.sku,
        `"${r.name}"`,
        r.categoryName,
        r.onHand,
        r.reserved,
        r.incoming,
        r.available,
        r.riskStatus,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'supplysense_inventory_snapshot.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Dashboard</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Good day, {currentUser?.fullName} · Live overview of your products, stock, suppliers &amp; sales.
          </p>
        </div>

        <button
          type="button"
          onClick={exportSummaryCsv}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#007F55] transition-colors cursor-pointer"
        >
          <span>Export report</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total products"
          value={metrics.totalProducts.toLocaleString()}
          subtitle={`${metrics.activeProducts} active SKUs across ${state.categories.length} categories`}
          tone="emerald"
        />
        <StatCard
          label="Available stock"
          value={`${metrics.totalAvailable.toLocaleString()} units`}
          subtitle={`${metrics.totalOnHand.toLocaleString()} total units on hand`}
          tone="emerald"
        />
        <StatCard
          label="Inventory value"
          value={formatPkr(metrics.inventoryValue)}
          subtitle="Cost valuation across active SKUs"
          tone="emerald"
        />
        <StatCard
          label="Imported sales"
          value={formatPkr(metrics.totalSalesRevenue)}
          subtitle={`${metrics.totalSalesUnits.toLocaleString()} units across ${state.salesRecords.length} verified records`}
          tone="emerald"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-[#0D1633]">Sales performance</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Recent sales dates · {state.salesBatches.length} confirmed import batch(es)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales-import')}
              className="text-xs font-semibold text-[#009966] hover:underline cursor-pointer"
            >
              Import sales →
            </button>
          </div>

          <div className="mt-8 flex h-44 items-end justify-between gap-3 px-2">
            {metrics.salesSeries.map((bar, idx) => {
              const heightPct = Math.max(16, Math.round((bar.amount / maxSalesBar) * 100));
              const isLatest = idx === metrics.salesSeries.length - 1;
              return (
                <div key={bar.label} className="flex flex-1 flex-col items-center gap-2 h-full justify-end">
                  <div className="text-[10px] font-semibold text-slate-400">
                    {Math.round(bar.amount / 1000)}k
                  </div>
                  <div
                    title={`${bar.label}: PKR ${bar.amount.toLocaleString()}`}
                    style={{ height: `${heightPct}%` }}
                    className={`w-full max-w-[34px] rounded-xl transition-all ${
                      isLatest ? 'bg-[#009966]' : 'bg-[#A7E9CF]'
                    }`}
                  />
                  <div className="text-[11px] font-medium text-slate-500">{bar.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-[#0D1633]">Inventory distribution by category</h2>
              <p className="mt-0.5 text-xs text-slate-400">Available units across product categories</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#009966] hover:underline cursor-pointer"
            >
              View stock →
            </button>
          </div>

          <div className="mt-7 space-y-4">
            {metrics.categoryStock.map((cat) => {
              const pct = Math.round((cat.units / maxCatBar) * 100);
              return (
                <div key={cat.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0D1633]">{cat.name}</span>
                    <span className="font-medium text-slate-500">{cat.units.toLocaleString()} units available</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-[#FAF9F4]">
                    <div
                      className="h-full rounded-full bg-[#009966]/85 transition-all"
                      style={{ width: `${Math.max(6, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold text-[#0D1633]">Top-selling products</h2>
              <p className="mt-0.5 text-[11px] text-slate-400">Name · SKU · Units sold · Revenue</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-semibold text-[#009966] hover:underline cursor-pointer"
            >
              Manage catalogue
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#EAE8DF]">
            {metrics.topProducts.map((p, i) => {
              const rev = p.unitsSold * p.unitPrice;
              return (
                <div key={p.id} className="flex items-center justify-between py-3.5 gap-3">
                  <div className="min-w-0 flex-1 font-semibold text-sm text-[#0D1633] truncate">{p.name}</div>
                  <div className="text-xs font-mono text-slate-400 w-20">{p.sku}</div>
                  <div className="text-xs font-medium text-slate-700 w-14 text-right">
                    {p.unitsSold.toLocaleString()}
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      i === 0 ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#E6F7F1] text-[#007F55]'
                    }`}
                  >
                    {formatPkr(rev)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE8DF] bg-white p-6">
          <h2 className="text-[15px] font-bold text-[#0D1633]">Operational insights</h2>
          <p className="mt-0.5 text-xs text-slate-400">Recommended actions based on current data</p>

          <div className="mt-4 space-y-3">
            <button
              type="button"
              onClick={() => onNavigate('forecasting')}
              className="flex w-full items-center gap-3.5 rounded-xl bg-[#E6F7F1]/70 p-3.5 text-left hover:bg-[#E6F7F1] transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#009966] text-white">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div className="text-xs font-medium text-[#0D1633]">
                AI Demand Forecasting active across {state.products.filter((p) => p.isActive).length} SKUs using {state.salesRecords.filter((r) => r.aiReady !== false).length} approved sales records.
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="flex w-full items-center gap-3.5 rounded-xl bg-[#FAF9F4] p-3.5 text-left hover:bg-[#FEF3C7]/40 transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div className="text-xs font-medium text-[#0D1633]">
                {metrics.lowOrRisk.length > 0
                  ? `${metrics.lowOrRisk.length} product(s) are below reorder point (${metrics.lowOrRisk.map((x) => x.sku).join(', ')}).`
                  : 'All products are currently above reorder thresholds.'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('data-prep')}
              className="flex w-full items-center gap-3.5 rounded-xl bg-[#FAF9F4] p-3.5 text-left hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D1633] text-white">
                <FileCheck2 className="h-4 w-4" />
              </div>
              <div className="text-xs font-medium text-[#0D1633]">
                {(state.prepBatches || []).filter((b) => b.status === 'pending_cleaning').length} staged sales batch(es) ready for validation, cleaning &amp; AI-readiness approval.
              </div>
            </button>

            <div className="flex items-center gap-2 pt-1 text-[11.5px] text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-[#009966]" />
              <span>
                {state.suppliers.filter((s) => s.isActive).length} active suppliers ·{' '}
                {state.supplierProducts.length} product-supplier sourcing links configured.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
