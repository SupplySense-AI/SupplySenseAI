import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  ROLE_DEFINITIONS,
  adminCreateUser,
  approvePrepBatchToAi,
  assignUserRole,
  authenticateUser,
  confirmSalesImport,
  createCategory,
  createInitialState,
  createProduct,
  createSupplier,
  editPrepBatchRow,
  hasPermission,
  linkSupplierProduct,
  logoutSession,
  recordStockDispatchOrAdjustment,
  recordStockReceipt,
  regenerateForecasts,
  registerUser,
  removeSupplierProductLink,
  resolvePrepAbnormal,
  resolvePrepDuplicate,
  runPrepStandardizeDates,
  runPrepStandardizeNames,
  stageRawSalesForPreparation,
  updateProduct,
  updateReservedOrIncoming,
  updateSupplier,
  updateUserProfile,
} from '../services/supplySenseEngine';
import { computeAiDataSignature } from '../services/demandForecastEngine';

const STORAGE_KEY = 'supplysense_ai_workspace_state_v3';

const AppContext = createContext(null);

function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.products)) {
      return createInitialState();
    }
    parsed.users = parsed.users.map((u) => {
      if (u.fullName === 'Laiba Tariq') return { ...u, fullName: 'Ms Laiba' };
      if (u.fullName === 'Ayesha Khan') return { ...u, fullName: 'Iqra Shahzad' };
      return u;
    });
    if (Array.isArray(parsed.stockMovements)) {
      parsed.stockMovements = parsed.stockMovements.map((m) =>
        m.performedBy === 'Laiba Tariq'
          ? { ...m, performedBy: 'Ms Laiba' }
          : m.performedBy === 'Ayesha Khan'
            ? { ...m, performedBy: 'Iqra Shahzad' }
            : m
      );
    }
    if (Array.isArray(parsed.salesBatches)) {
      parsed.salesBatches = parsed.salesBatches.map((b) =>
        b.uploadedBy === 'Ayesha Khan' ? { ...b, uploadedBy: 'Iqra Shahzad' } : b
      );
    }
    if (Array.isArray(parsed.prepBatches)) {
      parsed.prepBatches = parsed.prepBatches.map((b) =>
        b.uploadedBy === 'Ayesha Khan' ? { ...b, uploadedBy: 'Iqra Shahzad' } : b
      );
    }
    if (!Array.isArray(parsed.prepBatches)) {
      const fresh = createInitialState();
      parsed.prepBatches = fresh.prepBatches;
      parsed.forecastSnapshot = fresh.forecastSnapshot;
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

export function AppProvider({ children }) {
  const [state, setState] = useState(loadPersistedState);
  const [globalSearch, setGlobalSearch] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const currentUser = useMemo(() => {
    const sess = state.activeSession;
    if (!sess || state.revokedTokens.includes(sess.token)) return null;
    const u = state.users.find((item) => item.id === sess.userId);
    return u && u.isActive ? u : null;
  }, [state]);

  const token = currentUser ? state.activeSession?.token : null;
  const can = (permission) => hasPermission(currentUser, permission);

  const currentAiDataSignature = useMemo(
    () => computeAiDataSignature(state.salesRecords),
    [state.salesRecords]
  );

  const forecastsOutdated = useMemo(
    () => Boolean(state.forecastSnapshot && state.forecastSnapshot.dataSignature !== currentAiDataSignature),
    [state.forecastSnapshot, currentAiDataSignature]
  );

  const actions = {
    login: (email, password) => {
      const res = authenticateUser(state, email, password);
      setState(res.state);
      return res.user;
    },
    register: (payload) => {
      const res = registerUser(state, payload);
      setState(res.state);
      return res.user;
    },
    createUserByAdmin: (payload) => {
      const res = adminCreateUser(state, token, payload);
      setState(res.state);
      return res.user;
    },
    logout: () => {
      setState((prev) => logoutSession(prev, prev.activeSession?.token));
    },
    updateProfile: (payload) => {
      const res = updateUserProfile(state, token, payload);
      setState(res.state);
      return res.user;
    },
    assignRole: (targetUserId, newRole, isActive) => {
      const next = assignUserRole(state, token, targetUserId, newRole, isActive);
      setState(next);
    },
    addCategory: (payload) => {
      const res = createCategory(state, token, payload);
      setState(res.state);
      return res.category;
    },
    addProduct: (payload) => {
      const res = createProduct(state, token, payload);
      setState(res.state);
      return res.product;
    },
    editProduct: (productId, payload) => {
      const res = updateProduct(state, token, productId, payload);
      setState(res.state);
      return res.product;
    },
    addSupplier: (payload) => {
      const res = createSupplier(state, token, payload);
      setState(res.state);
      return res.supplier;
    },
    editSupplier: (supplierId, payload) => {
      const res = updateSupplier(state, token, supplierId, payload);
      setState(res.state);
      return res.supplier;
    },
    saveSupplierProductLink: (payload) => {
      const res = linkSupplierProduct(state, token, payload);
      setState(res.state);
      return res.link;
    },
    deleteSupplierProductLink: (linkId) => {
      const next = removeSupplierProductLink(state, token, linkId);
      setState(next);
    },
    recordReceipt: (payload) => {
      const res = recordStockReceipt(state, token, payload);
      setState(res.state);
      return res;
    },
    recordDispatchOrAdjustment: (payload) => {
      const res = recordStockDispatchOrAdjustment(state, token, payload);
      setState(res.state);
      return res;
    },
    updateStockAllocation: (payload) => {
      const res = updateReservedOrIncoming(state, token, payload);
      setState(res.state);
      return res;
    },
    confirmSalesUpload: (payload) => {
      const res = confirmSalesImport(state, token, payload);
      setState(res.state);
      return res;
    },
    stageSalesForPrep: (payload) => {
      const res = stageRawSalesForPreparation(state, token, payload);
      setState(res.state);
      return res.prepBatch;
    },
    standardizePrepDates: (batchId) => {
      const next = runPrepStandardizeDates(state, token, batchId);
      setState(next);
    },
    standardizePrepNames: (batchId) => {
      const next = runPrepStandardizeNames(state, token, batchId);
      setState(next);
    },
    updatePrepRow: (batchId, rowId, patch) => {
      const next = editPrepBatchRow(state, token, batchId, rowId, patch);
      setState(next);
    },
    handlePrepDuplicate: (batchId, rowId, action) => {
      const next = resolvePrepDuplicate(state, token, batchId, rowId, action);
      setState(next);
    },
    handlePrepAbnormal: (batchId, rowId, action) => {
      const next = resolvePrepAbnormal(state, token, batchId, rowId, action);
      setState(next);
    },
    approveBatchForAi: (batchId) => {
      const res = approvePrepBatchToAi(state, token, batchId);
      setState(res.state);
      return res;
    },
    refreshForecasts: (horizonDays = 30) => {
      const res = regenerateForecasts(state, token, horizonDays);
      setState(res.state);
      return res.forecastSnapshot;
    },
  };

  return (
    <AppContext.Provider
      value={{
        state,
        currentUser,
        roleMeta: currentUser ? ROLE_DEFINITIONS[currentUser.role] : null,
        can,
        globalSearch,
        setGlobalSearch,
        currentAiDataSignature,
        forecastsOutdated,
        ...actions,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
