import React, { useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import { ShopProfile } from '../types/printshop';
import { BrandLogoMark } from './BrandBanner';

interface ShopSettingsViewProps {
  shop: ShopProfile;
  onUpdateShop: (next: ShopProfile) => void;
  onResetCatalogDefaults: () => void;
}

export const ShopSettingsView: React.FC<ShopSettingsViewProps> = ({
  shop,
  onUpdateShop,
  onResetCatalogDefaults,
}) => {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [catalogResetDone, setCatalogResetDone] = useState(false);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateShop({ ...shop, customLogoDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleResetCatalog = () => {
    onResetCatalogDefaults();
    setCatalogResetDone(true);
    setTimeout(() => setCatalogResetDone(false), 2500);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Studio Identity & Payment Info */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-900">Studio Profile &amp; Payment Accounts</h2>
          <p className="text-xs text-slate-500">
            Customize your studio header, Cebu contact information, and GCash / Maya payment lines printed on invoices.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Business Name</span>
            <input
              type="text"
              value={shop.businessName}
              onChange={(e) => onUpdateShop({ ...shop, businessName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Location / Sub-Brand</span>
            <input
              type="text"
              value={shop.subBrand}
              onChange={(e) => onUpdateShop({ ...shop, subBrand: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Studio Tagline</span>
            <input
              type="text"
              value={shop.tagline}
              onChange={(e) => onUpdateShop({ ...shop, tagline: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Studio Address / Subtitle</span>
            <input
              type="text"
              value={shop.address}
              onChange={(e) => onUpdateShop({ ...shop, address: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Phone / Viber / WhatsApp</span>
            <input
              type="text"
              value={shop.phone}
              onChange={(e) => onUpdateShop({ ...shop, phone: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Email Address</span>
            <input
              type="email"
              value={shop.email}
              onChange={(e) => onUpdateShop({ ...shop, email: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Account Name</span>
            <input
              type="text"
              value={shop.accountName}
              onChange={(e) => onUpdateShop({ ...shop, accountName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">GCash Number(s)</span>
            <input
              type="text"
              value={shop.gcashNumber}
              onChange={(e) => onUpdateShop({ ...shop, gcashNumber: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Maya Number</span>
            <input
              type="text"
              value={shop.mayaNumber}
              onChange={(e) => onUpdateShop({ ...shop, mayaNumber: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Invoice Ref Prefix</span>
            <input
              type="text"
              value={shop.invoicePrefix}
              onChange={(e) => onUpdateShop({ ...shop, invoicePrefix: e.target.value.toUpperCase() })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Default Terms &amp; Lead Time Note</span>
            <input
              type="text"
              value={shop.leadTimeNote}
              onChange={(e) => onUpdateShop({ ...shop, leadTimeNote: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* Logo & Catalog Controls */}
      <div className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Custom Studio Logo</h2>
          <p className="mt-1 text-xs text-slate-500">
            Upload your Press &amp; Pixel PNG/JPG logo to replace the embedded swoosh-and-pixel mark in the banner and PDF invoices.
          </p>

          <div className="mt-4 flex items-center gap-4">
            <div className="rounded-xl bg-slate-900 p-2">
              <BrandLogoMark customLogoUrl={shop.customLogoDataUrl} className="h-16 w-16" />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Use Image File</span>
              </button>

              {shop.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateShop({ ...shop, customLogoDataUrl: null })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Revert to Default</span>
                </button>
              )}
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Catalog Pricing Maintenance</h2>
          <p className="mt-1 text-xs text-slate-500">
            Inline edits to supplier blank costs or manual unit prices are saved automatically. Restore default 15 sublimation products anytime.
          </p>

          <button
            type="button"
            onClick={handleResetCatalog}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{catalogResetDone ? 'Catalog Restored to Defaults' : 'Restore Default Blank Costs'}</span>
          </button>
        </section>
      </div>
    </div>
  );
};
