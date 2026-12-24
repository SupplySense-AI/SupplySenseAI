import React, { useMemo, useState } from 'react';
import { Edit2, Link2, Plus, Power, Star, Trash2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';

const EMPTY_SUPPLIER = {
  name: '',
  contactPerson: '',
  email: '',
  phone: '',
  categoryFocus: 'Electronics',
  address: '',
  onTimeRate: '92',
};

export function SuppliersPage() {
  const {
    state,
    can,
    globalSearch,
    addSupplier,
    editSupplier,
    saveSupplierProductLink,
    deleteSupplierProductLink,
  } = useApp();
  const canManage = can('manage_suppliers');

  const [tab, setTab] = useState('directory');
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [supForm, setSupForm] = useState(EMPTY_SUPPLIER);
  const [linkForm, setLinkForm] = useState({
    productId: state.products[0]?.id || '',
    supplierId: state.suppliers[0]?.id || '',
    unitCost: '',
    leadTimeDays: '5',
    minOrderQty: '20',
    isPreferred: false,
  });
  const [compareProductId, setCompareProductId] = useState('ALL');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const filteredSuppliers = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return state.suppliers.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.categoryFocus.toLowerCase().includes(q)
      );
    });
  }, [state.suppliers, globalSearch]);

  const enrichedLinks = useMemo(() => {
    const supMap = Object.fromEntries(state.suppliers.map((s) => [s.id, s]));
    const prodMap = Object.fromEntries(state.products.map((p) => [p.id, p]));
    return state.supplierProducts
      .map((l) => ({
        ...l,
        supplier: supMap[l.supplierId],
        product: prodMap[l.productId],
      }))
      .filter((l) => l.supplier && l.product)
      .filter((l) => (compareProductId === 'ALL' ? true : String(l.productId) === String(compareProductId)));
  }, [state.supplierProducts, state.suppliers, state.products, compareProductId]);

  const activeSuppliers = state.suppliers.filter((s) => s.isActive);
  const avgOnTime = activeSuppliers.length
    ? (activeSuppliers.reduce((acc, s) => acc + s.onTimeRate, 0) / activeSuppliers.length).toFixed(1)
    : '0.0';

  const openCreateSupplier = () => {
    setEditingSupplier(null);
    setSupForm(EMPTY_SUPPLIER);
    setFeedback({ type: '', text: '' });
    setSupplierModalOpen(true);
  };

  const openEditSupplier = (s) => {
    setEditingSupplier(s);
    setSupForm({
      name: s.name,
      contactPerson: s.contactPerson,
      email: s.email,
      phone: s.phone,
      categoryFocus: s.categoryFocus,
      address: s.address,
      onTimeRate: String(s.onTimeRate),
    });
    setFeedback({ type: '', text: '' });
    setSupplierModalOpen(true);
  };

  const handleSaveSupplier = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const payload = {
        ...supForm,
        onTimeRate: Number(supForm.onTimeRate),
      };
      if (editingSupplier) {
        await editSupplier(editingSupplier.id, payload);
        setFeedback({ type: 'success', text: `Updated supplier "${supForm.name}".` });
      } else {
        await addSupplier(payload);
        setFeedback({ type: 'success', text: `Created supplier "${supForm.name}".` });
      }
      setSupplierModalOpen(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const toggleActive = async (supplier) => {
    try {
      await editSupplier(supplier.id, { isActive: !supplier.isActive });
      setFeedback({
        type: 'success',
        text: `Supplier "${supplier.name}" ${supplier.isActive ? 'deactivated' : 'reactivated'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSaveLink = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await saveSupplierProductLink({
        productId: Number(linkForm.productId),
        supplierId: Number(linkForm.supplierId),
        unitCost: Number(linkForm.unitCost),
        leadTimeDays: parseInt(linkForm.leadTimeDays, 10),
        minOrderQty: parseInt(linkForm.minOrderQty, 10),
        isPreferred: linkForm.isPreferred,
      });
      setLinkModalOpen(false);
      setFeedback({ type: 'success', text: 'Supplier-product sourcing link saved.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const statusPillClass = (label, isActive) => {
    if (!isActive) return 'bg-slate-100 text-slate-500';
    if (label === 'Preferred' || label === 'Active') return 'bg-[#E6F7F1] text-[#007F55]';
    if (label === 'Review') return 'bg-[#FEF3C7] text-[#92400E]';
    return 'bg-red-50 text-red-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Supplier Management</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Supplier directory &amp; product-supplier linking with unit cost, lead times &amp; MOQ.
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFeedback({ type: '', text: '' });
                setLinkForm({
                  productId: state.products[0]?.id || '',
                  supplierId: activeSuppliers[0]?.id || state.suppliers[0]?.id || '',
                  unitCost: String(state.products[0]?.costPrice || 1000),
                  leadTimeDays: '4',
                  minOrderQty: '20',
                  isPreferred: false,
                });
                setLinkModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-[#009966]" />
              <span>Link product</span>
            </button>
            <button
              type="button"
              onClick={openCreateSupplier}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#007F55] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add supplier</span>
            </button>
          </div>
        )}
      </div>

      {!canManage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Read-only view: only <strong>Administrators</strong> and <strong>Purchasing Officers</strong> can edit suppliers or product sourcing links.
        </div>
      )}

      {feedback.text && !supplierModalOpen && !linkModalOpen && (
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
        <StatCard label="Active suppliers" value={activeSuppliers.length} subtitle="Verified vendor profiles" />
        <StatCard label="Avg. on-time rate" value={`${avgOnTime}%`} subtitle="Across active suppliers" />
        <StatCard
          label="Product-supplier links"
          value={state.supplierProducts.length}
          subtitle="Comparable sourcing options"
        />
        <StatCard
          label="Inactive suppliers"
          value={state.suppliers.length - activeSuppliers.length}
          subtitle="Deactivated accounts"
          tone="slate"
        />
      </div>

      <div className="flex items-center gap-2 border-b border-[#EAE8DF]">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            tab === 'directory'
              ? 'border-[#009966] text-[#009966]'
              : 'border-transparent text-slate-500 hover:text-[#0D1633]'
          }`}
        >
          Supplier Directory
        </button>
        <button
          type="button"
          onClick={() => setTab('linking')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            tab === 'linking'
              ? 'border-[#009966] text-[#009966]'
              : 'border-transparent text-slate-500 hover:text-[#0D1633]'
          }`}
        >
          Supplier-Product Sourcing &amp; Comparison
        </button>
      </div>

      {tab === 'directory' ? (
        <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Supplier</th>
                  <th className="px-5 py-3.5">Contact</th>
                  <th className="px-5 py-3.5">Focus</th>
                  <th className="px-5 py-3.5 text-right">On-Time Rate</th>
                  <th className="px-5 py-3.5 text-right">Linked SKUs</th>
                  <th className="px-5 py-3.5">Status</th>
                  {canManage && <th className="px-5 py-3.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE8DF]">
                {filteredSuppliers.map((s) => {
                  const linkCount = state.supplierProducts.filter((l) => l.supplierId === s.id).length;
                  return (
                    <tr key={s.id} className="hover:bg-[#FAF9F4]/60 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#0D1633]">{s.name}</div>
                        <div className="text-[11px] text-slate-400">{s.address || 'Pakistan'}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-700">{s.contactPerson}</div>
                        <div className="text-[11px] text-slate-400">
                          {s.email} · {s.phone}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{s.categoryFocus}</td>
                      <td className="px-5 py-3.5 text-right font-semibold text-[#0D1633]">{s.onTimeRate.toFixed(1)}%</td>
                      <td className="px-5 py-3.5 text-right font-medium text-slate-700">{linkCount}</td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusPillClass(
                            s.statusLabel,
                            s.isActive
                          )}`}
                        >
                          {s.isActive ? s.statusLabel : 'Inactive'}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-5 py-3.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => openEditSupplier(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EAE8DF] px-2.5 py-1 text-[11px] font-semibold text-[#0D1633] hover:bg-[#E6F7F1] cursor-pointer"
                          >
                            <Edit2 className="h-3 w-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleActive(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EAE8DF] px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Power className="h-3 w-3" />
                            {s.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#EAE8DF] bg-white p-4">
            <div className="text-xs text-slate-600">
              Compare multiple suppliers per product by <strong>Unit Cost</strong>, <strong>Lead Time</strong>, and{' '}
              <strong>MOQ</strong>.
            </div>
            <select
              value={compareProductId}
              onChange={(e) => setCompareProductId(e.target.value)}
              className="rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3 py-2 text-xs font-semibold text-[#0D1633] focus:border-[#009966] focus:outline-none"
            >
              <option value="ALL">All Products ({state.supplierProducts.length} links)</option>
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Product (SKU)</th>
                    <th className="px-5 py-3.5">Supplier</th>
                    <th className="px-5 py-3.5 text-right">Unit Cost</th>
                    <th className="px-5 py-3.5 text-right">Lead Time</th>
                    <th className="px-5 py-3.5 text-right">Min Order Qty</th>
                    <th className="px-5 py-3.5">Priority</th>
                    {canManage && <th className="px-5 py-3.5 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE8DF]">
                  {enrichedLinks.map((l) => (
                    <tr key={l.id} className="hover:bg-[#FAF9F4]/60">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#0D1633]">{l.product.name}</div>
                        <div className="font-mono text-[11px] text-slate-400">{l.product.sku}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[#0D1633]">{l.supplier.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {l.supplier.onTimeRate.toFixed(1)}% on-time · {l.supplier.isActive ? 'Active' : 'Inactive'}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-[#0D1633]">
                        PKR {l.unitCost.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-right text-slate-700">{l.leadTimeDays} days</td>
                      <td className="px-5 py-3.5 text-right text-slate-700">{l.minOrderQty} units</td>
                      <td className="px-5 py-3.5">
                        {l.isPreferred ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F7F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#007F55]">
                            <Star className="h-3 w-3 fill-current" /> Preferred
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                            Secondary
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteSupplierProductLink(l.id);
                                setFeedback({ type: 'success', text: 'Supplier-product link removed.' });
                              } catch (err) {
                                setFeedback({ type: 'error', text: err.message });
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Unlink
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title={editingSupplier ? `Edit Supplier (${editingSupplier.name})` : 'Add New Supplier'}
        subtitle="Maintain centralized vendor details and contact information."
      >
        <form onSubmit={handleSaveSupplier} className="space-y-3.5 text-xs">
          {feedback.text && supplierModalOpen && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{feedback.text}</div>
          )}
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Supplier Company Name *</label>
            <input
              type="text"
              required
              value={supForm.name}
              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Contact Person *</label>
              <input
                type="text"
                required
                value={supForm.contactPerson}
                onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Category Focus</label>
              <input
                type="text"
                value={supForm.categoryFocus}
                onChange={(e) => setSupForm({ ...supForm, categoryFocus: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Email *</label>
              <input
                type="email"
                required
                value={supForm.email}
                onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Phone *</label>
              <input
                type="text"
                required
                value={supForm.phone}
                onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Address / City</label>
              <input
                type="text"
                value={supForm.address}
                onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">On-Time Rate (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={supForm.onTimeRate}
                onChange={(e) => setSupForm({ ...supForm, onTimeRate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSupplierModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              {editingSupplier ? 'Save Changes' : 'Create Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title="Link Supplier to Product"
        subtitle="Configure unit cost, lead time, and MOQ for sourcing comparison."
      >
        <form onSubmit={handleSaveLink} className="space-y-3.5 text-xs">
          {feedback.text && linkModalOpen && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{feedback.text}</div>
          )}
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Product *</label>
            <select
              value={linkForm.productId}
              onChange={(e) => setLinkForm({ ...linkForm, productId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Supplier *</label>
            <select
              value={linkForm.supplierId}
              onChange={(e) => setLinkForm({ ...linkForm, supplierId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            >
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.isActive ? `${s.onTimeRate}% on-time` : 'Inactive'})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Unit Cost (PKR) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={linkForm.unitCost}
                onChange={(e) => setLinkForm({ ...linkForm, unitCost: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Lead Time (Days) *</label>
              <input
                type="number"
                min="1"
                required
                value={linkForm.leadTimeDays}
                onChange={(e) => setLinkForm({ ...linkForm, leadTimeDays: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">MOQ (Units) *</label>
              <input
                type="number"
                min="1"
                required
                value={linkForm.minOrderQty}
                onChange={(e) => setLinkForm({ ...linkForm, minOrderQty: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 font-semibold text-[#0D1633] cursor-pointer">
            <input
              type="checkbox"
              checked={linkForm.isPreferred}
              onChange={(e) => setLinkForm({ ...linkForm, isPreferred: e.target.checked })}
              className="h-4 w-4 accent-[#009966]"
            />
            <span>Mark as Preferred Supplier for this product</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLinkModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              Save Sourcing Link
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
