import React from 'react';
import { LogOut, Menu, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function Header({ onOpenMobileMenu, onNavigate }) {
  const { currentUser, roleMeta, globalSearch, setGlobalSearch, logout, refreshWorkspace, syncing } = useApp();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#EAE8DF] bg-white px-4 sm:px-7">
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search products, SKUs, suppliers, or movements..."
            className="w-full rounded-xl border border-transparent bg-[#FAF9F4] py-2 pl-9 pr-4 text-sm text-[#0D1633] placeholder:text-slate-400 focus:border-[#009966]/40 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4 ml-4">
        <button
          type="button"
          onClick={() => refreshWorkspace({ silent: false })}
          title="Sync latest data from PostgreSQL backend"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE8DF] bg-[#FAF9F4] px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-[#E6F7F1] hover:text-[#007F55] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-[#009966]' : ''}`} />
          <span className="hidden sm:inline">{syncing ? 'Syncing...' : 'Sync'}</span>
        </button>

        <div className="hidden md:flex items-center gap-2 rounded-full border border-[#EAE8DF] bg-[#FAF9F4] px-3 py-1 text-xs font-semibold text-[#0D1633]">
          <span className="h-2 w-2 rounded-full bg-[#009966]" />
          <span>{currentUser?.companyName || 'Acme Retail'}</span>
        </div>

        <span
          className={`hidden md:inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            roleMeta?.badgeClass || 'bg-[#E6F7F1] text-[#007F55]'
          }`}
        >
          <ShieldCheck className="h-3 w-3" />
          {roleMeta?.label}
        </span>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          title="View profile & workspace settings"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E6F7F1] text-sm font-bold text-[#007F55] ring-1 ring-[#009966]/20 hover:bg-[#D1FAE5] transition-colors cursor-pointer"
        >
          {currentUser?.fullName?.charAt(0)?.toUpperCase() || 'A'}
        </button>

        <button
          type="button"
          onClick={logout}
          title="Log out"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#EAE8DF] px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0D1633] transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Logout</span>
        </button>
      </div>
    </header>
  );
}
