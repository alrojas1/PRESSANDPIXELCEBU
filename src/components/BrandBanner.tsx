import React from 'react';
import { Check, Copy, Eraser, FileText, RotateCcw, Save } from 'lucide-react';
import { ShopProfile } from '../types/printshop';

interface BrandBannerProps {
  shop: ShopProfile;
  invoiceNumber: string;
  editingOrderId: string | null;
  copied: boolean;
  hasItems: boolean;
  onCopyQuote: () => void;
  onOpenInvoice: () => void;
  onSaveOrder: () => void;
  onResetDefaultQuote: () => void;
  onClearAll: () => void;
}

export const BrandLogoMark: React.FC<{ customLogoUrl: string | null; className?: string }> = ({
  customLogoUrl,
  className = 'w-16 h-16',
}) => {
  if (customLogoUrl) {
    return (
      <img
        src={customLogoUrl}
        alt="Press & Pixel Cebu logo"
        referrerPolicy="no-referrer"
        className={`${className} rounded-lg object-contain bg-white/95 p-1`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 120 120"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Warm creative swoosh */}
      <path d="M46 84 C32 66, 20 52, 16 32 C26 36, 36 48, 46 72 Z" fill="#ef4444" />
      <path d="M46 74 C34 54, 26 36, 28 18 C38 26, 44 42, 48 64 Z" fill="#f97316" />
      <path d="M48 64 C40 46, 38 30, 42 14 C48 24, 51 38, 51 56 Z" fill="#facc15" />
      {/* Floating pixel grid */}
      <rect x="65" y="30" width="9" height="9" rx="1.5" fill="#4ade80" />
      <rect x="79" y="30" width="9" height="9" rx="1.5" fill="#22d3ee" />
      <rect x="93" y="30" width="9" height="9" rx="1.5" fill="#38bdf8" />
      <rect x="58" y="17" width="8" height="8" rx="1.5" fill="#facc15" />
      <rect x="72" y="17" width="8" height="8" rx="1.5" fill="#34d399" />
      <rect x="86" y="17" width="8" height="8" rx="1.5" fill="#06b6d4" />
      {/* Cyan press U-mark */}
      <path
        d="M46 54 L46 86 C46 105, 60 116, 78 116 C96 116, 110 105, 110 86 L110 44 L94 44 L94 85 C94 95, 87 101, 78 101 C69 101, 62 95, 62 85 L62 54 Z"
        fill="#38bdf8"
      />
    </svg>
  );
};

export const BrandBanner: React.FC<BrandBannerProps> = ({
  shop,
  invoiceNumber,
  editingOrderId,
  copied,
  hasItems,
  onCopyQuote,
  onOpenInvoice,
  onSaveOrder,
  onResetDefaultQuote,
  onClearAll,
}) => {
  return (
    <section
      aria-label="Press & Pixel Cebu studio banner"
      className="no-print mb-5 rounded-xl bg-gradient-to-br from-[#0b113a] via-[#1e1b6b] via-45% to-[#ea580c] px-5 py-4 text-white shadow-sm"
    >
      <div className="flex flex-col gap-4 lg:oflex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <BrandLogoMark customLogoUrl={shop.customLogoDataUrl} className="h-16 w-16 shrink-0" />
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="font-display text-xl font-extrabold tracking-wide text-white sm:text-2xl">
                {shop.businessName}
              </h1>
              <span className="font-mono text-xs font-medium text-white/80 tabular-nums">
                {invoiceNumber}
                {editingOrderId ? ' · Editing Order' : ''}
              </span>
            </div>
            <div className="my-1 flex items-center gap-2.5 text-xs font-bold tracking-[0.25em] text-slate-100">
              <span aria-hidden="true" className="h-px w-8 bg-white/70" />
              <span>{shop.subBrand}</span>
              <span aria-hidden="true" className="h-px w-8 bg-white/70" />
            </div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-slate-200 uppercase">
              {shop.tagline}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCopyQuote}
            disabled={!hasItems}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied Quote' : 'Copy Quote'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenInvoice}
            disabled={!hasItems}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/50 bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>PDF Receipt / Invoice</span>
          </button>

          <button
            type="button"
            onClick={onSaveOrder}
            disabled={!hasItems}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300/45 bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-600 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{editingOrderId ? 'Update Order' : 'Save to Tracker'}</span>
          </button>

          <button
            type="button"
            onClick={onResetDefaultQuote}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Quote</span>
          </button>

          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200/40 bg-red-600/80 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-600 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Clear All</span>
          </button>
        </div>
      </div>
    </section>
  );
};
