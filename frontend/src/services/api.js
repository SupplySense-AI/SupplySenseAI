/**
 * REST API Client connecting React frontend to the FastAPI + PostgreSQL backend.
 */

const TOKEN_STORAGE_KEY = 'supplysense_ai_jwt_token';

function resolveApiBaseUrl() {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      return 'https://supplysenseai-production.up.railway.app';
    }
  }
  return 'http://127.0.0.1:8000';
}

export const API_BASE_URL = resolveApiBaseUrl();

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function apiRequest(path, { method = 'GET', body, isFormData = false, auth = true } = {}) {
  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`Unable to reach server (${API_BASE_URL}). Please check your connection.`);
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') {
      setStoredToken(null);
    }
    const detail = data?.detail;
    if (typeof detail === 'string') {
      throw new Error(detail);
    }
    if (detail && typeof detail === 'object') {
      const err = new Error(detail.message || 'Request validation failed.');
      err.detail = detail;
      throw err;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      throw new Error(detail.map((d) => d.msg).join(', '));
    }
    throw new Error(`Request failed with status ${response.status}`);
  }

  return data;
}

export const api = {
  // Authentication & Users
  login: (email, password) =>
    apiRequest('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  register: (payload) =>
    apiRequest('/api/auth/register', { method: 'POST', body: payload, auth: false }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  updateProfile: (payload) =>
    apiRequest('/api/auth/profile', { method: 'PUT', body: payload }),
  createUserByAdmin: (payload) =>
    apiRequest('/api/users', { method: 'POST', body: payload }),
  assignUserRole: (userId, role, isActive) =>
    apiRequest(`/api/users/${userId}/role`, {
      method: 'PATCH',
      body: { role, isActive },
    }),

  // Workspace bootstrap (loads all live PostgreSQL tables)
  bootstrapWorkspace: () => apiRequest('/api/workspace/bootstrap'),

  // Categories & Products
  createCategory: (payload) =>
    apiRequest('/api/categories', { method: 'POST', body: payload }),
  createProduct: (payload) =>
    apiRequest('/api/products', { method: 'POST', body: payload }),
  updateProduct: (productId, payload) =>
    apiRequest(`/api/products/${productId}`, { method: 'PUT', body: payload }),

  // Suppliers & Product Linking
  createSupplier: (payload) =>
    apiRequest('/api/suppliers', { method: 'POST', body: payload }),
  updateSupplier: (supplierId, payload) =>
    apiRequest(`/api/suppliers/${supplierId}`, { method: 'PUT', body: payload }),
  linkSupplierProduct: (payload) =>
    apiRequest('/api/supplier-products', { method: 'POST', body: payload }),
  deleteSupplierProductLink: (linkId) =>
    apiRequest(`/api/supplier-products/${linkId}`, { method: 'DELETE' }),

  // Inventory & Stock Movements
  recordReceipt: (payload) =>
    apiRequest('/api/inventory/receipt', { method: 'POST', body: payload }),
  recordDispatchOrAdjustment: (payload) =>
    apiRequest('/api/inventory/movement', { method: 'POST', body: payload }),
  allocateStock: (payload) =>
    apiRequest('/api/inventory/allocate', { method: 'POST', body: payload }),

  // Sales CSV/Excel Import
  previewSalesFile: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest('/api/sales/preview', { method: 'POST', body: fd, isFormData: true });
  },
  confirmSalesImport: (payload) =>
    apiRequest('/api/sales/confirm', { method: 'POST', body: payload }),

  // Sales Data Preparation
  stageSalesForPrep: (payload) =>
    apiRequest('/api/prep/stage', { method: 'POST', body: payload }),
  standardizePrepDates: (batchId) =>
    apiRequest(`/api/prep/batches/${batchId}/standardize-dates`, { method: 'POST' }),
  standardizePrepNames: (batchId) =>
    apiRequest(`/api/prep/batches/${batchId}/standardize-names`, { method: 'POST' }),
  updatePrepRow: (batchId, rowId, patch) =>
    apiRequest(`/api/prep/batches/${batchId}/rows/${rowId}`, { method: 'PATCH', body: patch }),
  resolvePrepDuplicate: (batchId, rowId, action) =>
    apiRequest(`/api/prep/batches/${batchId}/rows/${rowId}/duplicate`, {
      method: 'POST',
      body: { action },
    }),
  resolvePrepAbnormal: (batchId, rowId, action) =>
    apiRequest(`/api/prep/batches/${batchId}/rows/${rowId}/abnormal`, {
      method: 'POST',
      body: { action },
    }),
  approveBatchForAi: (batchId) =>
    apiRequest(`/api/prep/batches/${batchId}/approve`, { method: 'POST' }),

  // AI Demand Forecasting
  getProductForecast: (productId, horizonDays = 30) =>
    apiRequest(`/api/forecasts/product/${productId}?horizonDays=${horizonDays}`),
  compareForecasts: (productIds, horizonDays = 30) =>
    apiRequest('/api/forecasts/compare', {
      method: 'POST',
      body: { productIds, horizonDays },
    }),
  getForecastSnapshot: () => apiRequest('/api/forecasts/snapshot'),
  regenerateForecasts: (horizonDays = 30) =>
    apiRequest('/api/forecasts/regenerate', {
      method: 'POST',
      body: { horizonDays },
    }),
};
