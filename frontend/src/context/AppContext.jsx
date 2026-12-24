import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ROLE_DEFINITIONS, hasPermission } from '../services/supplySenseEngine';
import { computeAiDataSignature } from '../services/demandForecastEngine';
import { api, getStoredToken, setStoredToken } from '../services/api';

const EMPTY_WORKSPACE = {
  users: [],
  categories: [],
  products: [],
  suppliers: [],
  supplierProducts: [],
  stockBalances: [],
  stockMovements: [],
  salesBatches: [],
  salesRecords: [],
  prepBatches: [],
  forecastSnapshot: null,
  previousForecastSnapshot: null,
  currentAiDataSignature: '',
};

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, setState] = useState(EMPTY_WORKSPACE);
  const [currentUser, setCurrentUser] = useState(null);
  const [loadingSession, setLoadingSession] = useState(() => Boolean(getStoredToken()));
  const [syncing, setSyncing] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const applyBootstrap = useCallback((boot) => {
    setCurrentUser(boot.currentUser || null);
    setState({
      users: boot.users || [],
      categories: boot.categories || [],
      products: boot.products || [],
      suppliers: boot.suppliers || [],
      supplierProducts: boot.supplierProducts || [],
      stockBalances: boot.stockBalances || [],
      stockMovements: boot.stockMovements || [],
      salesBatches: boot.salesBatches || [],
      salesRecords: boot.salesRecords || [],
      prepBatches: boot.prepBatches || [],
      forecastSnapshot: boot.forecastSnapshot || null,
      previousForecastSnapshot: boot.previousForecastSnapshot || null,
      currentAiDataSignature: boot.currentAiDataSignature || '',
    });
  }, []);

  const refreshWorkspace = useCallback(async ({ silent = false } = {}) => {
    if (!getStoredToken()) {
      setCurrentUser(null);
      setState(EMPTY_WORKSPACE);
      setLoadingSession(false);
      return null;
    }
    if (!silent) setSyncing(true);
    try {
      const boot = await api.bootstrapWorkspace();
      applyBootstrap(boot);
      return boot;
    } catch {
      if (!getStoredToken()) {
        setCurrentUser(null);
        setState(EMPTY_WORKSPACE);
      }
      return null;
    } finally {
      setSyncing(false);
      setLoadingSession(false);
    }
  }, [applyBootstrap]);

  // Restore session on page load
  useEffect(() => {
    if (getStoredToken()) {
      refreshWorkspace({ silent: false });
    } else {
      setLoadingSession(false);
    }
  }, [refreshWorkspace]);

  // Auto-sync with Railway PostgreSQL when tab regains focus or every 30s while signed in
  useEffect(() => {
    if (!currentUser) return undefined;

    const handleFocus = () => {
      refreshWorkspace({ silent: true });
    };
    window.addEventListener('focus', handleFocus);
    const timer = setInterval(() => {
      refreshWorkspace({ silent: true });
    }, 30000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      clearInterval(timer);
    };
  }, [currentUser, refreshWorkspace]);

  const can = useCallback((permission) => hasPermission(currentUser, permission), [currentUser]);

  const currentAiDataSignature = useMemo(
    () => state.currentAiDataSignature || computeAiDataSignature(state.salesRecords),
    [state.currentAiDataSignature, state.salesRecords]
  );

  const forecastsOutdated = useMemo(
    () => Boolean(state.forecastSnapshot && state.forecastSnapshot.dataSignature !== currentAiDataSignature),
    [state.forecastSnapshot, currentAiDataSignature]
  );

  const actions = {
    refreshWorkspace,

    login: async (email, password) => {
      const res = await api.login(email, password);
      setStoredToken(res.access_token);
      await refreshWorkspace({ silent: false });
      return res.user;
    },

    register: async (payload) => {
      const res = await api.register(payload);
      setStoredToken(res.access_token);
      await refreshWorkspace({ silent: false });
      return res.user;
    },

    logout: async () => {
      try {
        if (getStoredToken()) {
          await api.logout();
        }
      } catch {
        // Always clear local session even if server already expired token
      } finally {
        setStoredToken(null);
        setCurrentUser(null);
        setState(EMPTY_WORKSPACE);
      }
    },

    createUserByAdmin: async (payload) => {
      const created = await api.createUserByAdmin(payload);
      await refreshWorkspace({ silent: true });
      return created;
    },

    updateProfile: async (payload) => {
      const updated = await api.updateProfile(payload);
      await refreshWorkspace({ silent: true });
      return updated;
    },

    assignRole: async (targetUserId, newRole, isActive) => {
      await api.assignUserRole(targetUserId, newRole, isActive);
      await refreshWorkspace({ silent: true });
    },

    addCategory: async (payload) => {
      const created = await api.createCategory(payload);
      await refreshWorkspace({ silent: true });
      return created;
    },

    addProduct: async (payload) => {
      const created = await api.createProduct(payload);
      await refreshWorkspace({ silent: true });
      return created;
    },

    editProduct: async (productId, payload) => {
      const updated = await api.updateProduct(productId, payload);
      await refreshWorkspace({ silent: true });
      return updated;
    },

    addSupplier: async (payload) => {
      const created = await api.createSupplier(payload);
      await refreshWorkspace({ silent: true });
      return created;
    },

    editSupplier: async (supplierId, payload) => {
      const updated = await api.updateSupplier(supplierId, payload);
      await refreshWorkspace({ silent: true });
      return updated;
    },

    saveSupplierProductLink: async (payload) => {
      const link = await api.linkSupplierProduct(payload);
      await refreshWorkspace({ silent: true });
      return link;
    },

    deleteSupplierProductLink: async (linkId) => {
      await api.deleteSupplierProductLink(linkId);
      await refreshWorkspace({ silent: true });
    },

    recordReceipt: async (payload) => {
      const res = await api.recordReceipt(payload);
      await refreshWorkspace({ silent: true });
      return res;
    },

    recordDispatchOrAdjustment: async (payload) => {
      const res = await api.recordDispatchOrAdjustment(payload);
      await refreshWorkspace({ silent: true });
      return res;
    },

    updateStockAllocation: async (payload) => {
      const res = await api.allocateStock(payload);
      await refreshWorkspace({ silent: true });
      return res;
    },

    previewSalesUpload: async (file) => api.previewSalesFile(file),

    confirmSalesUpload: async (payload) => {
      const res = await api.confirmSalesImport({
        fileName: payload.fileName,
        rows: payload.previewRows,
        skipDuplicates: payload.skipDuplicates,
      });
      await refreshWorkspace({ silent: true });
      return res;
    },

    stageSalesForPrep: async (payload) => {
      const prepBatch = await api.stageSalesForPrep(payload);
      await refreshWorkspace({ silent: true });
      return prepBatch;
    },

    standardizePrepDates: async (batchId) => {
      await api.standardizePrepDates(batchId);
      await refreshWorkspace({ silent: true });
    },

    standardizePrepNames: async (batchId) => {
      await api.standardizePrepNames(batchId);
      await refreshWorkspace({ silent: true });
    },

    updatePrepRow: async (batchId, rowId, patch) => {
      await api.updatePrepRow(batchId, rowId, patch);
      await refreshWorkspace({ silent: true });
    },

    handlePrepDuplicate: async (batchId, rowId, action) => {
      await api.resolvePrepDuplicate(batchId, rowId, action);
      await refreshWorkspace({ silent: true });
    },

    handlePrepAbnormal: async (batchId, rowId, action) => {
      await api.resolvePrepAbnormal(batchId, rowId, action);
      await refreshWorkspace({ silent: true });
    },

    approveBatchForAi: async (batchId) => {
      const res = await api.approveBatchForAi(batchId);
      await refreshWorkspace({ silent: true });
      return res;
    },

    fetchProductForecast: async (productId, horizonDays = 30) =>
      api.getProductForecast(productId, horizonDays),

    fetchForecastComparison: async (productIds, horizonDays = 30) =>
      api.compareForecasts(productIds, horizonDays),

    refreshForecasts: async (horizonDays = 30) => {
      const res = await api.regenerateForecasts(horizonDays);
      await refreshWorkspace({ silent: true });
      return res.forecastSnapshot;
    },
  };

  return (
    <AppContext.Provider
      value={{
        state,
        currentUser,
        loadingSession,
        syncing,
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
