import React, { useMemo, useState } from 'react';
import { Edit2, FolderPlus, Plus, Search, Tag } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { useApp } from '../context/AppContext';
import { filterProducts } from '../services/supplySenseEngine';

const EMPTY_PRODUCT = {
  sku: '',
  name: '',
  categoryId: '',
  unitPrice: '',
  costPrice: '',
  reorderPoint: '25',
  unit: 'pcs',
  description: '',
  isActive: true,
};

export function ProductsPage() {
  const { state, can, globalSearch, addProduct, editProduct, addCategory } = useApp();
  const canManage = can('manage_products');

  const [localSearch, setLocalSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [catForm, setCatForm] = useState({ name: '', description: '' });
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const effectiveSearch = localSearch || globalSearch;

  const filteredProducts = useMemo(
    () =>
      filterProducts(state.products, {
        search: effectiveSearch,
        categoryId: selectedCategory,
        status: statusFilter,
      }),
    [state.products, effectiveSearch, selectedCategory, statusFilter]
  );

  const catMap = useMemo(
    () => Object.fromEntries(state.categories.map((c) => [c.id, c.name])),
    [state.categories]
  );

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm({ ...EMPTY_PRODUCT, categoryId: state.categories[0]?.id || '' });
    setFeedback({ type: '', text: '' });
    setProductModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setForm({
      sku: product.sku,
      name: product.name,
      categoryId: product.categoryId || '',
      unitPrice: String(product.unitPrice),
      costPrice: String(product.costPrice),
      reorderPoint: String(product.reorderPoint),
      unit: product.unit,
      description: product.description || '',
      isActive: product.isActive,
    });
    setFeedback({ type: '', text: '' });
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const payload = {
        ...form,
        categoryId: form.categoryId ? Number(form.categoryId) : null,
        unitPrice: Number(form.unitPrice),
        costPrice: Number(form.costPrice),
        reorderPoint: parseInt(form.reorderPoint, 10),
      };
      if (editingProduct) {
        await editProduct(editingProduct.id, payload);
        setFeedback({ type: 'success', text: `Updated product "${payload.name}" (${payload.sku}).` });
      } else {
        await addProduct(payload);
        setFeedback({ type: 'success', text: `Added new product "${payload.name}" (${payload.sku}).` });
      }
      setProductModalOpen(false);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const created = await addCategory(catForm);
      setCatForm({ name: '', description: '' });
      setCategoryModalOpen(false);
      setFeedback({ type: 'success', text: `Created category "${created.name}".` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const activeCount = state.products.filter((p) => p.isActive).length;
  const archivedCount = state.products.length - activeCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0D1633]">Products</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Product catalogue · Create, edit, categorize &amp; filter SKUs.
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCategoryModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE8DF] bg-white px-4 py-2.5 text-xs font-semibold text-[#0D1633] hover:bg-slate-50 cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5 text-[#009966]" />
              <span>Add category</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#009966] px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#007F55] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add product</span>
            </button>
          </div>
        )}
      </div>

      {!canManage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Read-only view: only <strong>Administrators</strong> and <strong>Inventory Managers</strong> can create or edit products.
        </div>
      )}

      {feedback.text && !productModalOpen && !categoryModalOpen && (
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
        <StatCard label="Total products" value={state.products.length} subtitle="All catalogued SKUs" />
        <StatCard label="Active products" value={activeCount} subtitle="Available for operations" />
        <StatCard label="Categories" value={state.categories.length} subtitle="Product groupings" />
        <StatCard label="Archived" value={archivedCount} subtitle="Inactive SKUs" tone="slate" />
      </div>

      <div className="rounded-2xl border border-[#EAE8DF] bg-white p-4 space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search by SKU, product name, or description..."
              className="w-full rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] py-2 pl-9 pr-3 text-xs text-[#0D1633] focus:border-[#009966] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[#EAE8DF] bg-[#FAF9F4] px-3 py-2 text-xs font-medium text-[#0D1633] focus:border-[#009966] focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="ARCHIVED">Archived Only</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-1">
            <Tag className="h-3 w-3" /> Category:
          </span>
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              selectedCategory === 'ALL'
                ? 'bg-[#0D1633] text-white'
                : 'bg-[#FAF9F4] text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            All ({state.products.length})
          </button>
          {state.categories.map((cat) => {
            const count = state.products.filter((p) => p.categoryId === cat.id).length;
            const active = String(selectedCategory) === String(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(String(cat.id))}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active ? 'bg-[#009966] text-white' : 'bg-[#FAF9F4] text-slate-600 hover:bg-[#E6F7F1]'
                }`}
              >
                {cat.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#EAE8DF] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE8DF] bg-[#FAF9F4] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">SKU</th>
                <th className="px-5 py-3.5">Product</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5 text-right">Unit Price</th>
                <th className="px-5 py-3.5 text-right">Cost Price</th>
                <th className="px-5 py-3.5 text-right">Reorder Pt</th>
                <th className="px-5 py-3.5">Status</th>
                {canManage && <th className="px-5 py-3.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE8DF]">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="px-5 py-10 text-center text-slate-400">
                    No products match the current search or category filter.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAF9F4]/60 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-semibold text-slate-500">{p.sku}</td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#0D1633]">{p.name}</div>
                      {p.description && (
                        <div className="mt-0.5 max-w-xs truncate text-[11px] text-slate-400">{p.description}</div>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-full bg-[#FAF9F4] border border-[#EAE8DF] px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {catMap[p.categoryId] || 'Uncategorized'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-[#0D1633]">
                      PKR {p.unitPrice.toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 text-right text-slate-500">
                      PKR {p.costPrice.toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium text-slate-700">
                      {p.reorderPoint} {p.unit}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          p.isActive ? 'bg-[#E6F7F1] text-[#007F55]' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Archived'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#EAE8DF] px-2.5 py-1 text-[11px] font-semibold text-[#0D1633] hover:bg-[#E6F7F1] hover:border-[#009966]/30 cursor-pointer"
                        >
                          <Edit2 className="h-3 w-3" />
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? `Edit Product (${editingProduct.sku})` : 'Add New Product'}
        subtitle="All required product fields are validated before saving."
      >
        <form onSubmit={handleSaveProduct} className="space-y-3.5 text-xs">
          {feedback.text && productModalOpen && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {feedback.text}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">SKU *</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="e.g., EL-2099"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Category *</label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              >
                <option value="">Uncategorized</option>
                {state.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Product Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Noise Cancelling Earbuds"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Unit Price (PKR) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={form.unitPrice}
                onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Cost Price (PKR) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.costPrice}
                onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Reorder Point *</label>
              <input
                type="number"
                min="0"
                required
                value={form.reorderPoint}
                onChange={(e) => setForm({ ...form, reorderPoint: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="block font-semibold text-[#0D1633] mb-1">Unit</label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="pcs, box, kg"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2 pt-5 font-semibold text-[#0D1633] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 accent-[#009966]"
              />
              <span>Active in catalogue</span>
            </label>
          </div>

          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              {editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title="Add Product Category"
        subtitle="Organize products for filtering and reporting."
      >
        <form onSubmit={handleCreateCategory} className="space-y-3.5 text-xs">
          {feedback.text && categoryModalOpen && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {feedback.text}
            </div>
          )}
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Category Name *</label>
            <input
              type="text"
              required
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              placeholder="e.g., Smart Wearables"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#0D1633] mb-1">Description</label>
            <input
              type="text"
              value={catForm.description}
              onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#009966] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCategoryModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#009966] px-5 py-2 font-semibold text-white hover:bg-[#007F55] cursor-pointer"
            >
              Create Category
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
