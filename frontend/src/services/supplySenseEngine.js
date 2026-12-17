/**
 * Pure domain logic and state transitions for SupplySense AI.
 */

import {
  INITIAL_CATEGORIES,
  INITIAL_PREP_BATCHES,
  INITIAL_PRODUCTS,
  INITIAL_SALES_BATCHES,
  INITIAL_SALES_RECORDS,
  INITIAL_STOCK_BALANCES,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_SUPPLIER_PRODUCTS,
  INITIAL_SUPPLIERS,
  INITIAL_USERS,
} from '../data/seedData';
import {
  analyzePrepRows,
  correctPrepRow,
  resolveAbnormalRow,
  resolveDuplicateRow,
  standardizeBatchDates,
  standardizeBatchNamesAndCategories,
} from './salesPrepEngine';
import { computeAiDataSignature, generateProductForecast } from './demandForecastEngine';

export const ROLE_DEFINITIONS = {
  admin: {
    label: 'Administrator',
    badgeClass: 'bg-[#E6F7F1] text-[#007F55]',
    permissions: [
      'manage_users',
      'manage_products',
      'manage_suppliers',
      'manage_inventory',
      'record_movements',
      'import_sales',
      'prepare_data',
      'view_forecasts',
      'view_all',
    ],
  },
  inventory_manager: {
    label: 'Inventory Manager',
    badgeClass: 'bg-blue-50 text-blue-700',
    permissions: [
      'manage_products',
      'manage_inventory',
      'record_movements',
      'prepare_data',
      'view_forecasts',
      'view_all',
    ],
  },
  purchasing_officer: {
    label: 'Purchasing Officer',
    badgeClass: 'bg-amber-50 text-amber-800',
    permissions: ['manage_suppliers', 'view_forecasts', 'view_all'],
  },
  data_import: {
    label: 'Data Import User',
    badgeClass: 'bg-teal-50 text-teal-700',
    permissions: ['import_sales', 'prepare_data', 'view_forecasts', 'view_all'],
  },
};

function buildInitialPrepBatches(products, categories, salesRecords) {
  return INITIAL_PREP_BATCHES.map((batch) => ({
    ...batch,
    rows: analyzePrepRows(batch.rawRows, {
      products,
      categories,
      existingSalesRecords: salesRecords,
    }),
  }));
}

export function createInitialState() {
  const categories = structuredClone(INITIAL_CATEGORIES);
  const products = structuredClone(INITIAL_PRODUCTS);
  const salesRecords = structuredClone(INITIAL_SALES_RECORDS);
  const prepBatches = buildInitialPrepBatches(products, categories, salesRecords);

  const initialForecasts = {};
  products
    .filter((p) => p.isActive)
    .forEach((p) => {
      const f = generateProductForecast({ product: p, salesRecords, horizonDays: 30 });
      if (f.supported) {
        initialForecasts[p.id] = f;
      }
    });

  return {
    users: structuredClone(INITIAL_USERS),
    revokedTokens: [],
    activeSession: null,
    categories,
    products,
    suppliers: structuredClone(INITIAL_SUPPLIERS),
    supplierProducts: structuredClone(INITIAL_SUPPLIER_PRODUCTS),
    stockBalances: structuredClone(INITIAL_STOCK_BALANCES),
    stockMovements: structuredClone(INITIAL_STOCK_MOVEMENTS),
    salesBatches: structuredClone(INITIAL_SALES_BATCHES),
    salesRecords,
    prepBatches,
    forecastSnapshot: {
      dataSignature: computeAiDataSignature(salesRecords),
      horizonDays: 30,
      generatedAt: new Date().toISOString(),
      byProductId: initialForecasts,
    },
    previousForecastSnapshot: null,
  };
}

export function hasPermission(user, permission) {
  if (!user || !user.isActive) return false;
  const def = ROLE_DEFINITIONS[user.role];
  return def ? def.permissions.includes(permission) : false;
}

export function assertPermission(state, token, permission) {
  const user = getAuthenticatedUser(state, token);
  if (!hasPermission(user, permission)) {
    throw new Error(`Access denied: role "${ROLE_DEFINITIONS[user.role]?.label || user.role}" lacks "${permission}" permission.`);
  }
  return user;
}

export function getAuthenticatedUser(state, token) {
  if (!token || state.revokedTokens.includes(token)) {
    throw new Error('Authentication required. Please log in.');
  }
  if (!state.activeSession || state.activeSession.token !== token) {
    throw new Error('Invalid or expired session.');
  }
  const user = state.users.find((u) => u.id === state.activeSession.userId);
  if (!user || !user.isActive) {
    throw new Error('User account is unavailable or deactivated.');
  }
  return user;
}

// ---------- Authentication, RBAC, Logout, Profile ----------

export function authenticateUser(state, email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = state.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user || user.password !== password) {
    throw new Error('Invalid email or password.');
  }
  if (!user.isActive) {
    throw new Error('This account has been deactivated by an administrator.');
  }
  const token = `ss_tok_${user.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nextState = {
    ...state,
    activeSession: {
      token,
      userId: user.id,
      createdAt: new Date().toISOString(),
    },
  };
  return { state: nextState, user, token };
}

export function registerUser(state, { fullName, companyName, email, password, role = 'inventory_manager' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!fullName || fullName.trim().length < 2) throw new Error('Full name must be at least 2 characters.');
  if (!cleanEmail.includes('@')) throw new Error('Please enter a valid work email address.');
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (!ROLE_DEFINITIONS[role]) throw new Error('Please select a valid role.');
  if (state.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error('An account with this email already exists.');
  }

  const nextId = Math.max(0, ...state.users.map((u) => u.id)) + 1;
  const newUser = {
    id: nextId,
    fullName: fullName.trim(),
    email: cleanEmail,
    password,
    role,
    companyName: (companyName || 'Acme Retail').trim(),
    phone: '',
    department: 'Operations',
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  const token = `ss_tok_${newUser.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nextState = {
    ...state,
    users: [...state.users, newUser],
    activeSession: { token, userId: newUser.id, createdAt: new Date().toISOString() },
  };
  return { state: nextState, user: newUser, token };
}

export function adminCreateUser(state, token, { fullName, email, password, role, department = 'Operations', phone = '' }) {
  const admin = assertPermission(state, token, 'manage_users');
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!fullName || fullName.trim().length < 2) throw new Error('Full name must be at least 2 characters.');
  if (!cleanEmail.includes('@')) throw new Error('Please enter a valid work email address.');
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (!ROLE_DEFINITIONS[role]) throw new Error(`Invalid role "${role}".`);
  if (state.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error('A user with this email already exists.');
  }

  const nextId = Math.max(0, ...state.users.map((u) => u.id)) + 1;
  const newUser = {
    id: nextId,
    fullName: fullName.trim(),
    email: cleanEmail,
    password,
    role,
    companyName: admin.companyName || 'Acme Retail',
    phone: phone.trim(),
    department: department.trim() || 'Operations',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  return { state: { ...state, users: [...state.users, newUser] }, user: newUser };
}

export function logoutSession(state, token) {
  const revoked = token && !state.revokedTokens.includes(token)
    ? [...state.revokedTokens, token]
    : state.revokedTokens;
  return {
    ...state,
    revokedTokens: revoked,
    activeSession: null,
  };
}

export function updateUserProfile(state, token, { fullName, companyName, phone, department, newPassword }) {
  const user = getAuthenticatedUser(state, token);
  if (!fullName || fullName.trim().length < 2) throw new Error('Full name must be at least 2 characters.');
  if (!companyName || companyName.trim().length < 2) throw new Error('Company name is required.');
  if (newPassword && newPassword.length < 6) throw new Error('New password must be at least 6 characters.');

  const updatedUsers = state.users.map((u) =>
    u.id === user.id
      ? {
          ...u,
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          phone: (phone || '').trim(),
          department: (department || 'Operations').trim(),
          password: newPassword ? newPassword : u.password,
        }
      : u
  );
  return {
    state: { ...state, users: updatedUsers },
    user: updatedUsers.find((u) => u.id === user.id),
  };
}

export function assignUserRole(state, token, targetUserId, newRole, isActive) {
  const admin = assertPermission(state, token, 'manage_users');
  if (!ROLE_DEFINITIONS[newRole]) {
    throw new Error(`Invalid role "${newRole}".`);
  }
  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error('Target user not found.');
  if (target.id === admin.id && newRole !== 'admin') {
    throw new Error('You cannot remove your own Administrator role while signed in.');
  }
  if (target.id === admin.id && isActive === false) {
    throw new Error('You cannot deactivate your own active session.');
  }

  const updatedUsers = state.users.map((u) =>
    u.id === targetUserId
      ? { ...u, role: newRole, isActive: isActive !== undefined ? isActive : u.isActive }
      : u
  );
  return { ...state, users: updatedUsers };
}

// ---------- Products & Categories ----------

export function createCategory(state, token, { name, description }) {
  assertPermission(state, token, 'manage_products');
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) throw new Error('Category name must be at least 2 characters.');
  if (state.categories.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(`Category "${cleanName}" already exists.`);
  }
  const nextId = Math.max(0, ...state.categories.map((c) => c.id)) + 1;
  const category = { id: nextId, name: cleanName, description: (description || '').trim() };
  return { state: { ...state, categories: [...state.categories, category] }, category };
}

export function createProduct(state, token, payload) {
  assertPermission(state, token, 'manage_products');
  const sku = String(payload.sku || '').trim().toUpperCase();
  const name = String(payload.name || '').trim();
  const unitPrice = Number(payload.unitPrice);
  const costPrice = Number(payload.costPrice);
  const reorderPoint = Number(payload.reorderPoint ?? 20);

  if (sku.length < 2) throw new Error('Product SKU must be at least 2 characters.');
  if (name.length < 2) throw new Error('Product name must be at least 2 characters.');
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error('Unit price must be greater than 0.');
  if (!Number.isFinite(costPrice) || costPrice < 0) throw new Error('Cost price cannot be negative.');
  if (!Number.isInteger(reorderPoint) || reorderPoint < 0) throw new Error('Reorder point must be 0 or greater.');
  if (state.products.some((p) => p.sku.toUpperCase() === sku)) {
    throw new Error(`SKU "${sku}" already exists in the catalogue.`);
  }

  const nextId = Math.max(0, ...state.products.map((p) => p.id)) + 1;
  const product = {
    id: nextId,
    sku,
    name,
    categoryId: payload.categoryId ? Number(payload.categoryId) : null,
    unitPrice,
    costPrice,
    reorderPoint,
    unit: (payload.unit || 'pcs').trim(),
    description: (payload.description || '').trim(),
    isActive: payload.isActive !== false,
    unitsSold: 0,
    updatedAt: new Date().toISOString(),
  };

  return { state: { ...state, products: [product, ...state.products] }, product };
}

export function updateProduct(state, token, productId, payload) {
  assertPermission(state, token, 'manage_products');
  const existing = state.products.find((p) => p.id === productId);
  if (!existing) throw new Error('Product not found.');

  const sku = String(payload.sku ?? existing.sku).trim().toUpperCase();
  const name = String(payload.name ?? existing.name).trim();
  const unitPrice = Number(payload.unitPrice ?? existing.unitPrice);
  const costPrice = Number(payload.costPrice ?? existing.costPrice);
  const reorderPoint = Number(payload.reorderPoint ?? existing.reorderPoint);

  if (sku.length < 2) throw new Error('Product SKU must be at least 2 characters.');
  if (name.length < 2) throw new Error('Product name must be at least 2 characters.');
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error('Unit price must be greater than 0.');
  if (!Number.isFinite(costPrice) || costPrice < 0) throw new Error('Cost price cannot be negative.');
  if (state.products.some((p) => p.sku.toUpperCase() === sku && p.id !== productId)) {
    throw new Error(`SKU "${sku}" is already assigned to another product.`);
  }

  const updated = {
    ...existing,
    sku,
    name,
    categoryId: payload.categoryId !== undefined ? (payload.categoryId ? Number(payload.categoryId) : null) : existing.categoryId,
    unitPrice,
    costPrice,
    reorderPoint,
    unit: (payload.unit ?? existing.unit).trim(),
    description: (payload.description ?? existing.description).trim(),
    isActive: payload.isActive !== undefined ? payload.isActive : existing.isActive,
    updatedAt: new Date().toISOString(),
  };

  return {
    state: { ...state, products: state.products.map((p) => (p.id === productId ? updated : p)) },
    product: updated,
  };
}

export function filterProducts(products, { search = '', categoryId = 'ALL', status = 'ALL' } = {}) {
  const q = search.trim().toLowerCase();
  return products.filter((p) => {
    if (categoryId !== 'ALL' && String(p.categoryId) !== String(categoryId)) return false;
    if (status === 'ACTIVE' && !p.isActive) return false;
    if (status === 'ARCHIVED' && p.isActive) return false;
    if (q) {
      const match =
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });
}

// ---------- Suppliers & Supplier-Product Linking ----------

export function createSupplier(state, token, payload) {
  assertPermission(state, token, 'manage_suppliers');
  const name = String(payload.name || '').trim();
  const contactPerson = String(payload.contactPerson || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const phone = String(payload.phone || '').trim();

  if (name.length < 2) throw new Error('Supplier name is required.');
  if (contactPerson.length < 2) throw new Error('Contact person is required.');
  if (!email.includes('@')) throw new Error('Valid supplier email is required.');
  if (phone.length < 5) throw new Error('Valid phone number is required.');
  if (state.suppliers.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`Supplier "${name}" already exists.`);
  }

  const onTimeRate = Math.min(100, Math.max(0, Number(payload.onTimeRate ?? 92)));
  const nextId = Math.max(0, ...state.suppliers.map((s) => s.id)) + 1;
  const supplier = {
    id: nextId,
    name,
    contactPerson,
    email,
    phone,
    categoryFocus: (payload.categoryFocus || 'General').trim(),
    address: (payload.address || '').trim(),
    onTimeRate,
    statusLabel: onTimeRate >= 96 ? 'Preferred' : onTimeRate >= 90 ? 'Active' : onTimeRate >= 85 ? 'Review' : 'At risk',
    isActive: true,
  };
  return { state: { ...state, suppliers: [supplier, ...state.suppliers] }, supplier };
}

export function updateSupplier(state, token, supplierId, payload) {
  assertPermission(state, token, 'manage_suppliers');
  const existing = state.suppliers.find((s) => s.id === supplierId);
  if (!existing) throw new Error('Supplier not found.');

  const name = String(payload.name ?? existing.name).trim();
  if (name.length < 2) throw new Error('Supplier name is required.');
  if (state.suppliers.some((s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== supplierId)) {
    throw new Error(`Supplier "${name}" already exists.`);
  }

  const onTimeRate = Math.min(100, Math.max(0, Number(payload.onTimeRate ?? existing.onTimeRate)));
  const isActive = payload.isActive !== undefined ? payload.isActive : existing.isActive;
  const updated = {
    ...existing,
    name,
    contactPerson: String(payload.contactPerson ?? existing.contactPerson).trim(),
    email: String(payload.email ?? existing.email).trim().toLowerCase(),
    phone: String(payload.phone ?? existing.phone).trim(),
    categoryFocus: String(payload.categoryFocus ?? existing.categoryFocus).trim(),
    address: String(payload.address ?? existing.address).trim(),
    onTimeRate,
    isActive,
    statusLabel: !isActive
      ? 'Inactive'
      : onTimeRate >= 96
        ? 'Preferred'
        : onTimeRate >= 90
          ? 'Active'
          : onTimeRate >= 85
            ? 'Review'
            : 'At risk',
  };

  return {
    state: { ...state, suppliers: state.suppliers.map((s) => (s.id === supplierId ? updated : s)) },
    supplier: updated,
  };
}

export function linkSupplierProduct(state, token, { supplierId, productId, unitCost, leadTimeDays, minOrderQty, isPreferred }) {
  assertPermission(state, token, 'manage_suppliers');
  const sId = Number(supplierId);
  const pId = Number(productId);
  const cost = Number(unitCost);
  const lead = Number(leadTimeDays);
  const moq = Number(minOrderQty ?? 10);

  if (!state.suppliers.some((s) => s.id === sId)) throw new Error('Selected supplier not found.');
  if (!state.products.some((p) => p.id === pId)) throw new Error('Selected product not found.');
  if (!Number.isFinite(cost) || cost <= 0) throw new Error('Supplier unit cost must be greater than 0.');
  if (!Number.isInteger(lead) || lead < 1) throw new Error('Lead time must be at least 1 day.');
  if (!Number.isInteger(moq) || moq < 1) throw new Error('Minimum order quantity must be at least 1.');

  let nextLinks = [...state.supplierProducts];
  if (isPreferred) {
    nextLinks = nextLinks.map((l) => (l.productId === pId ? { ...l, isPreferred: false } : l));
  }

  const existingIdx = nextLinks.findIndex((l) => l.supplierId === sId && l.productId === pId);
  let link;
  if (existingIdx >= 0) {
    link = { ...nextLinks[existingIdx], unitCost: cost, leadTimeDays: lead, minOrderQty: moq, isPreferred: Boolean(isPreferred) };
    nextLinks[existingIdx] = link;
  } else {
    const nextId = Math.max(0, ...nextLinks.map((l) => l.id)) + 1;
    link = { id: nextId, supplierId: sId, productId: pId, unitCost: cost, leadTimeDays: lead, minOrderQty: moq, isPreferred: Boolean(isPreferred) };
    nextLinks.push(link);
  }

  return { state: { ...state, supplierProducts: nextLinks }, link };
}

export function removeSupplierProductLink(state, token, linkId) {
  assertPermission(state, token, 'manage_suppliers');
  return {
    ...state,
    supplierProducts: state.supplierProducts.filter((l) => l.id !== linkId),
  };
}

// ---------- Inventory, Stock Movements & Calculations ----------

export function computeAvailable(onHand, reserved) {
  return Math.max(0, Number(onHand) - Number(reserved));
}

export function computeProjected(onHand, reserved, incoming) {
  return computeAvailable(onHand, reserved) + Math.max(0, Number(incoming));
}

export function getInventoryRows(state, { search = '', riskFilter = 'ALL' } = {}) {
  const q = search.trim().toLowerCase();
  const catMap = Object.fromEntries(state.categories.map((c) => [c.id, c.name]));

  const rows = state.products.map((product) => {
    const bal = state.stockBalances.find((b) => b.productId === product.id) || {
      onHand: 0,
      reserved: 0,
      incoming: 0,
    };

    const onHand = bal.onHand;
    const reserved = bal.reserved;
    const incoming = bal.incoming;
    const available = computeAvailable(onHand, reserved);
    const projected = computeProjected(onHand, reserved, incoming);
    const stockValue = onHand * product.costPrice;

    let riskStatus = 'In Stock';
    if (available === 0 || available < product.reorderPoint * 0.4) {
      riskStatus = 'Stockout Risk';
    } else if (available < product.reorderPoint) {
      riskStatus = 'Low Stock';
    }

    return {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      categoryName: catMap[product.categoryId] || 'Uncategorized',
      unit: product.unit,
      unitPrice: product.unitPrice,
      costPrice: product.costPrice,
      reorderPoint: product.reorderPoint,
      onHand,
      reserved,
      incoming,
      available,
      projected,
      stockValue,
      riskStatus,
      isActive: product.isActive,
    };
  });

  return rows.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q) && !r.sku.toLowerCase().includes(q)) return false;
    if (riskFilter !== 'ALL' && r.riskStatus !== riskFilter) return false;
    return true;
  });
}

function getOrInitBalance(balances, productId) {
  const existing = balances.find((b) => b.productId === productId);
  if (existing) return { balance: existing, isNew: false };
  const nextId = Math.max(0, ...balances.map((b) => b.id)) + 1;
  return {
    balance: { id: nextId, productId, onHand: 0, reserved: 0, incoming: 0 },
    isNew: true,
  };
}

export function recordStockReceipt(state, token, { productId, quantity, reference, notes = '', consumeIncoming = false }) {
  const actor = assertPermission(state, token, 'record_movements');
  const pId = Number(productId);
  const qty = Number(quantity);

  if (!state.products.some((p) => p.id === pId)) throw new Error('Selected product not found.');
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Receipt quantity must be a positive whole number.');
  if (!reference || reference.trim().length < 2) throw new Error('Receipt source/reference (e.g., PO number) is required.');

  const { balance, isNew } = getOrInitBalance(state.stockBalances, pId);
  const nextOnHand = balance.onHand + qty;
  const nextIncoming = consumeIncoming ? Math.max(0, balance.incoming - qty) : balance.incoming;
  const updatedBalance = { ...balance, onHand: nextOnHand, incoming: nextIncoming };

  const nextBalances = isNew
    ? [...state.stockBalances, updatedBalance]
    : state.stockBalances.map((b) => (b.id === balance.id ? updatedBalance : b));

  const nextMovId = Math.max(0, ...state.stockMovements.map((m) => m.id)) + 1;
  const movement = {
    id: nextMovId,
    productId: pId,
    type: 'receipt',
    quantityDelta: qty,
    balanceAfter: nextOnHand,
    reference: reference.trim(),
    notes: notes.trim(),
    performedBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      stockBalances: nextBalances,
      stockMovements: [movement, ...state.stockMovements],
    },
    movement,
    balance: updatedBalance,
  };
}

export function recordStockDispatchOrAdjustment(state, token, { productId, type, quantityDelta, reference, notes = '' }) {
  const actor = assertPermission(state, token, 'record_movements');
  const pId = Number(productId);
  const delta = Number(quantityDelta);

  if (!['dispatch', 'adjustment'].includes(type)) throw new Error('Movement type must be dispatch or adjustment.');
  if (!state.products.some((p) => p.id === pId)) throw new Error('Selected product not found.');
  if (!Number.isInteger(delta) || delta === 0) throw new Error('Quantity must be a non-zero integer.');
  if (type === 'dispatch' && delta > 0) throw new Error('Dispatch delta must reduce stock (negative delta).');
  if (!reference || reference.trim().length < 2) throw new Error('Reference code is required.');

  const { balance, isNew } = getOrInitBalance(state.stockBalances, pId);
  const nextOnHand = balance.onHand + delta;

  if (nextOnHand < 0) {
    throw new Error(`Negative stock prevented: only ${balance.onHand} units currently on hand.`);
  }
  if (nextOnHand < balance.reserved) {
    throw new Error(
      `Operation blocked: ${balance.reserved} units are reserved (available to dispatch: ${computeAvailable(balance.onHand, balance.reserved)}).`
    );
  }

  const updatedBalance = { ...balance, onHand: nextOnHand };
  const nextBalances = isNew
    ? [...state.stockBalances, updatedBalance]
    : state.stockBalances.map((b) => (b.id === balance.id ? updatedBalance : b));

  const nextMovId = Math.max(0, ...state.stockMovements.map((m) => m.id)) + 1;
  const movement = {
    id: nextMovId,
    productId: pId,
    type,
    quantityDelta: delta,
    balanceAfter: nextOnHand,
    reference: reference.trim(),
    notes: notes.trim(),
    performedBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      stockBalances: nextBalances,
      stockMovements: [movement, ...state.stockMovements],
    },
    movement,
    balance: updatedBalance,
  };
}

export function updateReservedOrIncoming(state, token, { productId, action, quantity, reference = 'Allocation update' }) {
  const actor = assertPermission(state, token, 'manage_inventory');
  const pId = Number(productId);
  const qty = Number(quantity);

  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Quantity must be a positive whole number.');
  const { balance, isNew } = getOrInitBalance(state.stockBalances, pId);
  let nextReserved = balance.reserved;
  let nextIncoming = balance.incoming;

  if (action === 'reserve') {
    const avail = computeAvailable(balance.onHand, balance.reserved);
    if (qty > avail) {
      throw new Error(`Cannot reserve ${qty} units: only ${avail} available units in stock.`);
    }
    nextReserved += qty;
  } else if (action === 'release') {
    if (qty > balance.reserved) {
      throw new Error(`Cannot release ${qty} units: only ${balance.reserved} units currently reserved.`);
    }
    nextReserved -= qty;
  } else if (action === 'add_incoming') {
    nextIncoming += qty;
  } else if (action === 'clear_incoming') {
    nextIncoming = Math.max(0, balance.incoming - qty);
  } else {
    throw new Error('Invalid stock allocation action.');
  }

  const updatedBalance = { ...balance, reserved: nextReserved, incoming: nextIncoming };
  const nextBalances = isNew
    ? [...state.stockBalances, updatedBalance]
    : state.stockBalances.map((b) => (b.id === balance.id ? updatedBalance : b));

  const nextMovId = Math.max(0, ...state.stockMovements.map((m) => m.id)) + 1;
  const movement = {
    id: nextMovId,
    productId: pId,
    type: action,
    quantityDelta: action === 'release' || action === 'clear_incoming' ? -qty : qty,
    balanceAfter: balance.onHand,
    reference: reference.trim(),
    notes: `Updated ${action.replace('_', ' ')} quantity`,
    performedBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      stockBalances: nextBalances,
      stockMovements: [movement, ...state.stockMovements],
    },
    balance: updatedBalance,
  };
}

// ---------- Sales Import & Data Preparation Pipeline ----------

export function confirmSalesImport(state, token, { fileName, previewRows, skipDuplicates = true }) {
  const actor = assertPermission(state, token, 'import_sales');
  if (!Array.isArray(previewRows) || previewRows.length === 0) {
    throw new Error('No sales rows available to import.');
  }

  let nextBatchId = Math.max(0, ...state.salesBatches.map((b) => b.id)) + 1;
  let nextRecId = Math.max(0, ...state.salesRecords.map((r) => r.id)) + 1;

  const newRecords = [];
  let duplicateCount = 0;
  let rejectedCount = 0;

  for (const row of previewRows) {
    if (row.status === 'invalid') {
      rejectedCount += 1;
      continue;
    }
    if (row.status === 'duplicate_db' || row.status === 'duplicate_file') {
      duplicateCount += 1;
      if (skipDuplicates) continue;
    }
    newRecords.push({
      id: nextRecId++,
      batchId: nextBatchId,
      saleDate: row.saleDate,
      sku: row.sku,
      productName: row.productName,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
      totalAmount: row.totalAmount,
      orderRef: row.orderRef || '',
      fingerprint: row.fingerprint,
      aiReady: true,
    });
  }

  const batch = {
    id: nextBatchId,
    fileName,
    uploadedBy: actor.fullName,
    status: newRecords.length > 0 ? 'confirmed' : 'rejected',
    totalRows: previewRows.length,
    importedRows: newRecords.length,
    duplicateRows: duplicateCount,
    rejectedRows: rejectedCount,
    createdAt: new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      salesBatches: [batch, ...state.salesBatches],
      salesRecords: [...newRecords, ...state.salesRecords],
    },
    batch,
    importedRecords: newRecords,
  };
}

export function stageRawSalesForPreparation(state, token, { fileName, rawRows }) {
  const actor = assertPermission(state, token, 'import_sales');
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw new Error('Uploaded file has no rows to stage for preparation.');
  }

  const nextId = Math.max(0, ...(state.prepBatches || []).map((b) => b.id)) + 1;
  const analyzedRows = analyzePrepRows(
    rawRows.map((r, idx) => ({
      id: nextId * 1000 + idx + 1,
      rowNumber: idx + 2,
      saleDate: r.saleDate ?? r.date ?? '',
      sku: r.sku ?? '',
      productName: r.productName ?? '',
      categoryName: r.categoryName ?? '',
      quantity: r.quantity ?? '',
      unitPrice: r.unitPrice ?? '',
      orderRef: r.orderRef ?? '',
    })),
    {
      products: state.products,
      categories: state.categories,
      existingSalesRecords: state.salesRecords,
    }
  );

  const prepBatch = {
    id: nextId,
    fileName,
    uploadedBy: actor.fullName,
    createdAt: new Date().toISOString(),
    status: 'pending_cleaning',
    rows: analyzedRows,
  };

  return {
    state: {
      ...state,
      prepBatches: [prepBatch, ...(state.prepBatches || [])],
    },
    prepBatch,
  };
}

function updatePrepBatchRows(state, batchId, transformFn) {
  const context = {
    products: state.products,
    categories: state.categories,
    existingSalesRecords: state.salesRecords,
  };
  const prepBatches = (state.prepBatches || []).map((batch) => {
    if (batch.id !== batchId) return batch;
    return {
      ...batch,
      rows: transformFn(batch.rows, context),
    };
  });
  return { ...state, prepBatches };
}

export function runPrepStandardizeDates(state, token, batchId) {
  assertPermission(state, token, 'prepare_data');
  return updatePrepBatchRows(state, batchId, standardizeBatchDates);
}

export function runPrepStandardizeNames(state, token, batchId) {
  assertPermission(state, token, 'prepare_data');
  return updatePrepBatchRows(state, batchId, standardizeBatchNamesAndCategories);
}

export function editPrepBatchRow(state, token, batchId, rowId, patch) {
  assertPermission(state, token, 'prepare_data');
  return updatePrepBatchRows(state, batchId, (rows, ctx) => correctPrepRow(rows, rowId, patch, ctx));
}

export function resolvePrepDuplicate(state, token, batchId, rowId, action) {
  assertPermission(state, token, 'prepare_data');
  return updatePrepBatchRows(state, batchId, (rows, ctx) => resolveDuplicateRow(rows, rowId, action, ctx));
}

export function resolvePrepAbnormal(state, token, batchId, rowId, action) {
  assertPermission(state, token, 'prepare_data');
  return updatePrepBatchRows(state, batchId, (rows, ctx) => resolveAbnormalRow(rows, rowId, action, ctx));
}

export function approvePrepBatchToAi(state, token, batchId) {
  const actor = assertPermission(state, token, 'prepare_data');
  const batch = (state.prepBatches || []).find((b) => b.id === batchId);
  if (!batch) throw new Error('Preparation batch not found.');

  const approvedRows = batch.rows.filter((r) => r.isApprovedForAi && r.status === 'valid');
  if (approvedRows.length === 0) {
    throw new Error('No validated and approved rows are ready for AI processing. Fix flagged issues first.');
  }

  let nextRecId = Math.max(0, ...state.salesRecords.map((r) => r.id)) + 1;
  let nextSalesBatchId = Math.max(0, ...state.salesBatches.map((b) => b.id)) + 1;

  const newSalesRecords = approvedRows.map((r) => ({
    id: nextRecId++,
    batchId: nextSalesBatchId,
    saleDate: r.saleDate,
    sku: r.sku,
    productName: r.productName,
    quantity: Number(r.quantity),
    unitPrice: Number(r.unitPrice),
    totalAmount: Math.round(Number(r.quantity) * Number(r.unitPrice) * 100) / 100,
    orderRef: r.orderRef || '',
    fingerprint: r.fingerprint,
    aiReady: true,
  }));

  const salesBatchRecord = {
    id: nextSalesBatchId,
    fileName: batch.fileName,
    uploadedBy: actor.fullName,
    status: 'ai_ready',
    totalRows: batch.rows.length,
    importedRows: newSalesRecords.length,
    duplicateRows: batch.rows.filter((r) => r.status === 'removed' || r.duplicateType).length,
    rejectedRows: batch.rows.filter((r) => !r.isApprovedForAi && r.status !== 'removed').length,
    createdAt: new Date().toISOString(),
  };

  const remainingUnapproved = batch.rows.filter((r) => !r.isApprovedForAi && r.status !== 'removed').length;
  const updatedPrepBatches = state.prepBatches.map((b) =>
    b.id === batchId
      ? {
          ...b,
          status: remainingUnapproved === 0 ? 'approved_ai_ready' : 'partially_approved',
          approvedAt: new Date().toISOString(),
          approvedCount: newSalesRecords.length,
        }
      : b
  );

  return {
    state: {
      ...state,
      salesBatches: [salesBatchRecord, ...state.salesBatches],
      salesRecords: [...newSalesRecords, ...state.salesRecords],
      prepBatches: updatedPrepBatches,
    },
    approvedCount: newSalesRecords.length,
    skippedCount: remainingUnapproved,
  };
}

export function regenerateForecasts(state, token, horizonDays = 30) {
  assertPermission(state, token, 'view_forecasts');
  const nextByProduct = {};
  state.products
    .filter((p) => p.isActive)
    .forEach((p) => {
      const f = generateProductForecast({
        product: p,
        salesRecords: state.salesRecords,
        horizonDays,
      });
      if (f.supported) {
        nextByProduct[p.id] = f;
      }
    });

  const nextSnapshot = {
    dataSignature: computeAiDataSignature(state.salesRecords),
    horizonDays,
    generatedAt: new Date().toISOString(),
    byProductId: nextByProduct,
  };

  return {
    state: {
      ...state,
      previousForecastSnapshot: state.forecastSnapshot || null,
      forecastSnapshot: nextSnapshot,
    },
    forecastSnapshot: nextSnapshot,
  };
}
