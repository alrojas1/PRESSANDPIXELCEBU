import React from 'react';
import { User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import { OFFICIAL_LOGO_URL } from '../data/defaultCatalog';
import { ActiveTab } from '../types/printshop';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onPrimarySave: () => void;
  orderCount: number;
  activeItemCount: number;
  lowSuppliesCount?: number;
  logoUrl?: string | null;
  authUser: User | null;
  authLoading?: boolean;
  onGoogleSignIn: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onPrimarySave,
  orderCount,
  activeItemCount,
  lowSuppliesCount = 0,
  logoUrl,
  authUser,
  authLoading = false,
  onGoogleSignIn,
  onLogout,
}) => {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'calculator', label: 'Quote Calculator' },
    { id: 'invoice', label: 'Invoice Preview' },
    { id: 'orders', label: `Order Tracker (${orderCount})` },
    { id: 'inventory', label: 'Inventory' },
    {
      id: 'supplies',
      label: lowSuppliesCount > 0 ? `Supplies & Ink (${lowSuppliesCount})` : 'Supplies & Ink',
    },
    { id: 'master', label: 'Master Pricing' },
    { id: 'budget', label: 'Budget' },
    { id: 'settings', label: 'Shop Settings' },
  ];

  const resolvedLogo = logoUrl || OFFICIAL_LOGO_URL;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectTab('calculator')}
          className="inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer hover:text-blue-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <img
            src={resolvedLogo}
            alt="Press & Pixel Cebu logo"
            className="h-9 w-9 rounded-lg border border-slate-200 bg-white object-cover shadow-2xs"
          />
          <span>Press &amp; Pixel Cebu</span>
        </button>

        <nav
          aria-label="Primary workspace navigation"
          className="hidden md:flex items-center gap-1 text-xs xl:text-sm font-medium text-slate-600 overflow-x-auto"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`relative rounded-md px-2 py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-50/80 text-blue-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2.5 bottom-0.5 h-0.5 bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          {authUser ? (
            <div className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700">
              <span className="max-w-[120px] truncate font-medium">
                {authUser.displayName || authUser.email}
              </span>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="hidden sm:block">
              <GoogleSignInButton
                onClick={onGoogleSignIn}
                disabled={authLoading}
                label={authLoading ? 'Signing in...' : 'Sign in'}
                compact
              />
            </div>
          )}
          <button
            type="button"
            onClick={onPrimarySave}
            disabled={activeItemCount === 0}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Save Order
          </button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav
        aria-label="Mobile workspace navigation"
        className="flex md:hidden items-center gap-2 overflow-x-auto border-t border-slate-100 px-4 py-1.5 text-xs font-medium text-slate-600"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
              className={`relative rounded-md px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                isActive
                  ? 'bg-blue-50/80 text-blue-800 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2.5 bottom-0.5 h-0.5 bg-blue-700"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
