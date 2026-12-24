import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { DashboardPage } from './pages/DashboardPage';
import { DemandForecastingPage } from './pages/DemandForecastingPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import { ProductsPage } from './pages/ProductsPage';
import { SalesDataPrepPage } from './pages/SalesDataPrepPage';
import { SalesImportPage } from './pages/SalesImportPage';
import { SettingsPage } from './pages/SettingsPage';
import { StockMovementsPage } from './pages/StockMovementsPage';
import { SuppliersPage } from './pages/SuppliersPage';

function WorkspaceShell() {
  const { currentUser, loadingSession, refreshWorkspace } = useApp();
  const [activePage, setActivePage] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavigate = (page) => {
    setActivePage(page);
    refreshWorkspace({ silent: true });
  };

  if (loadingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F4] text-[#0D1633]">
        <div className="rounded-2xl border border-[#EAE8DF] bg-white px-6 py-4 text-sm font-semibold shadow-xs">
          Connecting to SupplySense AI workspace...
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage onNavigate={handleNavigate} />;
      case 'inventory':
        return <InventoryPage />;
      case 'products':
        return <ProductsPage />;
      case 'movements':
        return <StockMovementsPage />;
      case 'forecasting':
        return <DemandForecastingPage onNavigate={handleNavigate} />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'sales-import':
        return <SalesImportPage onNavigate={handleNavigate} />;
      case 'data-prep':
        return <SalesDataPrepPage onNavigate={handleNavigate} />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage onNavigate={handleNavigate} />;
    }
  };

  return (
    <div className="flex min-h-screen bg-[#FAF9F4] text-[#0D1633]">
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileMenu={() => setMobileOpen(true)} onNavigate={handleNavigate} />
        <main className="flex-1 p-4 sm:p-7 max-w-[1440px] w-full mx-auto">{renderPage()}</main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <WorkspaceShell />
    </AppProvider>
  );
}
