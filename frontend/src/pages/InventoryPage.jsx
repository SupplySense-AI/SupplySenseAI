import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import { getInventoryRows } from '../services/supplySenseEngine';

export function InventoryPage() {
  const { state, can, globalSearch, updateStockAllocation } = useApp();
  const canManageInv = can('manage_inventory');

  const [riskFilter, setRiskFilter] = useState('ALL');
  const [allocModal, setAllocModal] = useState({ open: false, row: null });
  const [allocForm, setAllocForm] = useState({
    action: 'reserve',
    quantity: '10',
    reference: 'ORD-ALLOC-01',
  });
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const rows = useMemo(
    () =>
      getInventoryRows(state, {
        search: globalSearch,
        riskFilter,
      }),
    [state, globalSearch, riskFilter]
  );

  const summary = useMemo(() => {
    const all = getInventoryRows(state);
    return {
      totalSkus: all.length,
      inStock: all.filter((r) => r.riskStatus === 'In Stock').length,
      lowStock: all.filter((r) => r.riskStatus === 'Low Stock').length,
      stockoutRisk: all.filter((r) => r.riskStatus === 'Stockout Risk').length,
      totalAvailable: all.reduce((acc, r) => acc + r.available, 0),
      totalReserved: all.reduce((acc, r) => acc + r.reserved, 0),
      totalIncoming: all.reduce((acc, r) => acc + r.incoming, 0),
    };
  }, [state]);

  const openAllocModal = (row) => {
    setAllocModal({ open: true, row });
    setAllocForm({
      action: 'reserve',
      quantity: '5',
      reference: 'ALLOC-2026',
    });
    setFeedback({ type: '', text: '' });
  };

  const handleSaveAlloc = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await updateStockAllocation({
        productId: allocModal.row.productId,
        action: allocForm.action,
        quantity: parseInt(allocForm.quantity, 10),
        reference: allocForm.reference,
      });
      setAllocModal({ open: false, row: null });
      setFeedback({ type: 'success', text: `Updated stock allocation for ${allocModal.row.name}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const riskBadgeClass = (status) => {
    if (status === 'In Stock') return 'bg-[#E6F7F1] text-[#007F55]';
    if (status === 'Low Stock') return 'bg-[#FEF3C7] text-[#92400E]';
    return 'bg-red-50 text-red-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Inventory Management</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Track on-hand, reserved, incoming &amp; available stock levels across products.
          </p>
        </div>
      </div>

      {feedback.text && !allocModal.open && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-[#009966]/30 bg-[#E6F7F1] text-[#007F55]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Available units"
          value={summary.totalAvailable.toLocaleString()}
          subtitle={`On-Hand − Reserved (${summary.totalReserved} reserved)`}
        />
        <StatCard
          label="Incoming stock"
          value={summary.totalIncoming.toLocaleString()}
          subtitle="Expected inbound replenishments"
        />
        <StatCard label="In stock SKUs" value={summary.inStock} subtitle={`Out of ${summary.totalSkus} products`} />
        <StatCard
          label="Low / Stockout risk"
          value={summary.lowStock + summary.stockoutRisk}
          subtitle={`${summary.stockoutRisk} critical · ${summary.lowStock} low`}
          tone={summary.stockoutRisk > 0 ? 'amber' : 'emerald'}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE8DF] bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'In Stock', 'Low Stock', 'Stockout Risk'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setRiskFilter(status)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                riskFilter === status ? 'bg-[#0D1633] text-white' : 'bg-[#FAF9F4] text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {status === 'ALL' ? 'All Stock Statuses' : status}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">SKU</th>
                <th className="px-5 py-3.5">Product</th>
                <th className="px-5 py-3.5 text-right">On-Hand</th>
                <th className="px-5 py-3.5 text-right">Reserved</th>
                <th className="px-5 py-3.5 text-right">Available</th>
                <th className="px-5 py-3.5 text-right">Incoming</th>
                <th className="px-5 py-3.5 text-right">Projected</th>
                <th className="px-5 py-3.5">Status</th>
                {canManageInv && <th className="px-5 py-3.5 text-right">Allocate</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE8DF]">
              {rows.map((r) => (
                <tr key={r.productId} className="hover:bg-[#FAF9F4]/60">
                  <td className="px-5 py-3.5 font-mono font-semibold text-slate-500">{r.sku}</td>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-[#0D1633]">{r.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {r.categoryName} · Reorder Pt: {r.reorderPoint}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-[#0D1633]">{r.onHand}</td>
                  <td className="px-5 py-3.5 text-right font-medium text-amber-700">{r.reserved}</td>
                  <td className="px-5 py-3.5 text-right font-bold text-[#009966]">{r.available}</td>
                  <td className="px-5 py-3.5 text-right font-medium text-blue-700">+{r.incoming}</td>
                  <td className="px-5 py-3.5 text-right font-semibold text-slate-700">{r.projected}</td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${riskBadgeClass(r.riskStatus)}`}>
                      {r.riskStatus}
                    </span>
                  </td>
                  {canManageInv && (
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openAllocModal(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#EAE8DF] px-2.5 py-1 text-[11px] font-semibold text-[#0D1633] hover:bg-[#E6F7F1] cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3 w-3" /> Reserved / Incoming
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={allocModal.open}
        onClose={() => setAllocModal({ open: false, row: null })}
        title={`Stock Allocation — ${allocModal.row?.name || ''}`}
        subtitle="Maintain reserved & incoming stock separately from on-hand balances."
      >
        <form onSubmit={handleSaveAlloc} className="space-y-3.5 text-xs">
          {feedback.text && allocModal.open && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{feedback.text}</div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Action *</label>
              <select
                value={allocForm.action}
                onChange={(e) => setAllocForm({ ...allocForm, action: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              >
                <option value="reserve">Reserve Stock (Hold for Order)</option>
                <option value="release">Release Reserved Stock</option>
                <option value="add_incoming">Add Incoming Delivery</option>
                <option value="clear_incoming">Reduce Incoming Delivery</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                required
                value={allocForm.quantity}
                onChange={(e) => setAllocForm({ ...allocForm, quantity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Reference</label>
            <input
              type="text"
              value={allocForm.reference}
              onChange={(e) => setAllocForm({ ...allocForm, reference: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAllocModal({ open: false, row: null })}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              Apply Update
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
