import React from 'react';
import {
  ArrowLeftRight,
  Boxes,
  FileCheck2,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { BrandLockup } from './Logo';
import { useApp } from '../context/AppContext';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory Management', icon: Boxes },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'movements', label: 'Stock Movements', icon: ArrowLeftRight },
  { id: 'forecasting', label: 'Demand Forecasting', icon: TrendingUp },
  { id: 'suppliers', label: 'Supplier Management', icon: Truck },
  { id: 'sales-import', label: 'Sales Data Import', icon: FileSpreadsheet },
  { id: 'data-prep', label: 'Data Preparation', icon: FileCheck2 },
  { id: 'settings', label: 'Settings & Access', icon: Settings },
];

export function Sidebar({ activePage, onNavigate, mobileOpen, onCloseMobile }) {
  const { currentUser, roleMeta, logout } = useApp();

  const content = (
    <aside className="flex h-full w-64 flex-col justify-between bg-[#0D1633] text-slate-300 select-none">
      <div>
        <div className="flex items-center justify-between px-5 pt-6 pb-7">
          <BrandLockup dark />
        </div>

        <nav className="space-y-1 px-3" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = activePage === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile?.();
                }}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] font-medium transition-colors ${
                  active
                    ? 'bg-[#1A2750] text-[#34D399]'
                    : 'text-slate-300 hover:bg-[#162247] hover:text-white'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full transition-colors ${
                    active ? 'bg-[#10B981]' : 'bg-slate-500/60 group-hover:bg-slate-300'
                  }`}
                />
                <Icon className={`h-4 w-4 ${active ? 'text-[#34D399]' : 'text-slate-400 group-hover:text-slate-200'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4 space-y-3">
        <button
          type="button"
          onClick={() => {
            onNavigate('settings');
            onCloseMobile?.();
          }}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-[#162247] transition-colors"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#009966]/20 text-xs font-bold text-[#34D399]">
            {currentUser?.fullName?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">{currentUser?.fullName}</div>
            <div className="truncate text-[11px] text-slate-400">{roleMeta?.label}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-red-500/15 hover:text-red-300 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Secure Logout</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block lg:shrink-0">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#0D1633]/60 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
