import React from 'react';
import { Check, Copy, Eraser, FileText, RotateCcw, Save } from 'lucide-react';
import { OFFICIAL_BANNER_URL, OFFICIAL_LOGO_URL } from '../data/defaultCatalog';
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
  onSaveAsNewOrder: () => void;
  onResetDefaultQuote: () => void;
  onClearAll: () => void;
}

export const BrandLogoMark: React.FC<{ customLogoUrl: string | null; className?: string }> = ({
  customLogoUrl,
  className = 'w-16 h-16',
}) => {
  const src = customLogoUrl || OFFICIAL_LOGO_URL;
  return (
    <img
      src={src}
      alt="Press & Pixel Cebu logo"
      referrerPolicy="no-referrer"
      className={`${className} rounded-xl border border-white/25 bg-white object-cover shadow-xs`}
    />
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
  onSaveAsNewOrder,
  onResetDefaultQuote,
  onClearAll,
}) => {
  const bannerSrc = shop.customBannerDataUrl || OFFICIAL_BANNER_URL;

  return (
    <section
      aria-label="Press & Pixel Cebu studio banner"
      className="no-print mb-5 overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-[#0b113a] via-[#1e1b6b] to-[#31105f] text-white shadow-sm"
    >
      <div className="flex flex-col lg:flex-row lg:items-stretch">
        {/* Official Cover Banner Artwork */}
        <div className="relative shrink-0 bg-[#0b113a] lg:w-[390px] xl:w-[440px]">
          <img
            src={bannerSrc}
            alt="Press & Pixel Cebu banner"
            referrerPolicy="no-referrer"
            className="h-auto w-full object-cover sm:max-h-52 lg:h-full lg:max-h-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 hidden w-12 bg-gradient-to-r from-transparent to-[#0f1349] lg:block"
          />
        </div>

        {/* Profile Identity & Quick Workspace Actions */}
        <div className="flex flex-1 flex-col justify-between gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <BrandLogoMark
                customLogoUrl={shop.customLogoDataUrl}
                className="h-14 w-14 shrink-0"
              />
              <div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h1 className="font-display text-lg font-extrabold tracking-wide text-white sm:text-xl">
                    {shop.businessName} {shop.subBrand}
                  </h1>
                  <span className="font-mono text-xs font-medium text-amber-200 tabular-nums">
                    #{invoiceNumber}
                    {editingOrderId ? ' · Editing Order' : ''}
                  </span>
                </div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-200 uppercase">
                  {shop.tagline}
                </p>
                <p className="mt-0.5 text-xs text-slate-300">{shop.address}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/15 pt-3">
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

            {editingOrderId && (
              <button
                type="button"
                onClick={onSaveAsNewOrder}
                disabled={!hasItems}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/45 bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save as New</span>
              </button>
            )}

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
      </div>
    </section>
  );
};
