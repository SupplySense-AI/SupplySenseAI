import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Sliders } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';

export function StockMovementsPage() {
  const { state, can, globalSearch, recordReceipt, recordDispatchOrAdjustment } = useApp();
  const canRecord = can('record_movements');

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [modalMode, setModalMode] = useState(null); // 'receipt' | 'dispatch' | 'adjustment' | null
  const [form, setForm] = useState({
    productId: state.products[0]?.id || '',
    quantity: '25',
    direction: 'decrease',
    reference: '',
    notes: '',
    consumeIncoming: false,
  });
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const prodMap = useMemo(() => Object.fromEntries(state.products.map((p) => [p.id, p])), [state.products]);

  const currentProductStock = useMemo(() => {
    const bal = state.stockBalances.find((b) => b.productId === Number(form.productId));
    return bal || { onHand: 0, reserved: 0, incoming: 0 };
  }, [state.stockBalances, form.productId]);

  const filteredMovements = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return state.stockMovements.filter((m) => {
      if (typeFilter !== 'ALL' && m.type !== typeFilter) return false;
      if (q) {
        const prod = prodMap[m.productId];
        const hay = `${prod?.name || ''} ${prod?.sku || ''} ${m.reference} ${m.performedBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.stockMovements, typeFilter, globalSearch, prodMap]);

  const stats = useMemo(() => {
    const receipts = state.stockMovements
      .filter((m) => m.type === 'receipt')
      .reduce((acc, m) => acc + m.quantityDelta, 0);
    const dispatches = state.stockMovements
      .filter((m) => m.type === 'dispatch')
      .reduce((acc, m) => acc + Math.abs(m.quantityDelta), 0);
    const adjustments = state.stockMovements.filter((m) => m.type === 'adjustment').length;
    return { total: state.stockMovements.length, receipts, dispatches, adjustments };
  }, [state.stockMovements]);

  const openModal = (mode) => {
    setFeedback({ type: '', text: '' });
    setForm({
      productId: state.products[0]?.id || '',
      quantity: '15',
      direction: 'decrease',
      reference: mode === 'receipt' ? 'PO-2026-120' : mode === 'dispatch' ? 'ORD-9100' : 'ADJ-2026-040',
      notes: '',
      consumeIncoming: mode === 'receipt',
    });
    setModalMode(mode);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const qty = parseInt(form.quantity, 10);
      if (modalMode === 'receipt') {
        const res = await recordReceipt({
          productId: Number(form.productId),
          quantity: qty,
          reference: form.reference,
          notes: form.notes,
          consumeIncoming: form.consumeIncoming,
        });
        setFeedback({
          type: 'success',
          text: `Receipt logged (+${qty} units). Updated on-hand balance: ${res.balance.onHand}.`,
        });
      } else {
        const delta = modalMode === 'dispatch' ? -Math.abs(qty) : form.direction === 'decrease' ? -Math.abs(qty) : Math.abs(qty);
        const res = await recordDispatchOrAdjustment({
          productId: Number(form.productId),
          type: modalMode,
          quantityDelta: delta,
          reference: form.reference,
          notes: form.notes,
        });
        setFeedback({
          type: 'success',
          text: `${modalMode === 'dispatch' ? 'Dispatch' : 'Adjustment'} logged (${delta > 0 ? `+${delta}` : delta} units). Balance: ${res.balance.onHand}.`,
        });
      }
      setModalMode(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const typeBadge = (t) => {
    if (t === 'receipt') return 'bg-[#E6F7F1] text-[#007F55]';
    if (t === 'dispatch') return 'bg-amber-50 text-amber-800';
    if (t === 'adjustment') return 'bg-blue-50 text-blue-700';
    return 'bg-slate-100 text-slate-600';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Stock Movements</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Record stock receipts, dispatches &amp; adjustments with negative-stock protection.
          </p>
        </div>

        {canRecord && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openModal('receipt')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#009966] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              <ArrowDownLeft className="h-3.5 w-3.5" /> Record receipt
            </button>
            <button
              type="button"
              onClick={() => openModal('dispatch')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
            >
              <ArrowUpRight className="h-3.5 w-3.5 text-amber-600" /> Record dispatch
            </button>
            <button
              type="button"
              onClick={() => openModal('adjustment')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
            >
              <Sliders className="h-3.5 w-3.5 text-blue-600" /> Adjustment
            </button>
          </div>
        )}
      </div>

      {!canRecord && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Read-only audit log: only <strong>Administrators</strong> and <strong>Inventory Managers</strong> can record stock movements.
        </div>
      )}

      {feedback.text && !modalMode && (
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
        <StatCard label="Incoming receipts" value={`+${stats.receipts.toLocaleString()}`} subtitle="Units added via receipts" />
        <StatCard label="Outgoing dispatches" value={stats.dispatches.toLocaleString()} subtitle="Units fulfilled / dispatched" tone="amber" />
        <StatCard label="Adjustments logged" value={stats.adjustments} subtitle="Cycle count & variance logs" tone="slate" />
        <StatCard label="Total movement entries" value={stats.total} subtitle="Immutable audit history" />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#EAE8DF] bg-white p-3.5">
        {['ALL', 'receipt', 'dispatch', 'adjustment', 'reserve', 'release', 'add_incoming'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer ${
              typeFilter === t ? 'bg-[#0D1633] text-white' : 'bg-[#FAF9F4] text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            {t === 'ALL' ? 'All Movements' : t.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5">Product</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5 text-right">Qty Change</th>
                <th className="px-5 py-3.5 text-right">Balance After</th>
                <th className="px-5 py-3.5">Reference &amp; Notes</th>
                <th className="px-5 py-3.5">Performed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE8DF]">
              {filteredMovements.map((m) => {
                const prod = prodMap[m.productId];
                return (
                  <tr key={m.id} className="hover:bg-[#FAF9F4]/60">
                    <td className="px-5 py-3.5 text-slate-500 whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#0D1633]">{prod?.name || 'Unknown'}</div>
                      <div className="font-mono text-[11px] text-slate-400">{prod?.sku}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${typeBadge(m.type)}`}>
                        {m.type.replace('_', ' ')}
                      </span>
                    </td>
                    <td
                      className={`px-5 py-3.5 text-right font-bold ${
                        m.quantityDelta > 0 ? 'text-[#009966]' : 'text-amber-700'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-[#0D1633]">{m.balanceAfter}</td>
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-[11px] font-semibold text-[#0D1633]">{m.reference}</div>
                      {m.notes && <div className="text-[11px] text-slate-400">{m.notes}</div>}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{m.performedBy}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(modalMode)}
        onClose={() => setModalMode(null)}
        title={
          modalMode === 'receipt'
            ? 'Record Stock Receipt'
            : modalMode === 'dispatch'
              ? 'Record Stock Dispatch'
              : 'Record Stock Adjustment'
        }
        subtitle="All movements are validated against available stock balances and logged to the audit trail."
      >
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {feedback.text && modalMode && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{feedback.text}</div>
          )}

          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Product *</label>
            <select
              value={form.productId}
              onChange={(e) => setForm({ ...form, productId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl bg-[#FAF9F4] border border-[#EAE8DF] px-3.5 py-2.5 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Current product stock:</span>
            <span className="font-semibold text-[#0D1633]">
              On-Hand: {currentProductStock.onHand} · Reserved: {currentProductStock.reserved} · Available:{' '}
              <span className="text-[#009966]">
                {Math.max(0, currentProductStock.onHand - currentProductStock.reserved)}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {modalMode === 'adjustment' && (
              <div>
                <label className="block font-semibold text-[#0D1633] mb-1">Adjustment Direction *</label>
                <select
                  value={form.direction}
                  onChange={(e) => setForm({ ...form, direction: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
                >
                  <option value="decrease">Decrease (−) Shrinkage / Damage</option>
                  <option value="increase">Increase (+) Audit Found Stock</option>
                </select>
              </div>
            )}

            <div className={modalMode === 'adjustment' ? '' : 'col-span-1'}>
              <label className="block font-semibold text-[#0D1633] mb-1">Quantity *</label>
              <input
                type="number"
                min="1"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>

            <div className={modalMode === 'adjustment' ? 'col-span-2' : ''}>
              <label className="block font-semibold text-[#0D1633] mb-1">Source / Reference *</label>
              <input
                type="text"
                required
                value={form.reference}
                onChange={(e) => setForm({ ...form, reference: e.target.value })}
                placeholder="e.g., PO-2026-120 or ORD-9100"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>

          {modalMode === 'receipt' && (
            <label className="flex items-center gap-2 font-semibold text-[#0D1633] cursor-pointer">
              <input
                type="checkbox"
                checked={form.consumeIncoming}
                onChange={(e) => setForm({ ...form, consumeIncoming: e.target.checked })}
                className="h-4 w-4 accent-[#009966]"
              />
              <span>Deduct received quantity from pending Incoming balance</span>
            </label>
          )}

          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional delivery or inspection remarks..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              Confirm Movement
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
