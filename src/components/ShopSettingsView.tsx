import React, { useRef, useState } from 'react';
import { Download, ImagePlus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { OFFICIAL_BANNER_URL } from '../data/defaultCatalog';
import { CatalogItem, SavedOrder, ShopProfile } from '../types/printshop';
import { getLocalDateISO } from '../utils/formatters';
import { ActiveSessionState, WorkspaceBackupPayload } from '../utils/storage';
import { BrandLogoMark } from './BrandBanner';
import { PWAInstallButton } from './PWAInstallButton';

interface ShopSettingsViewProps {
  shop: ShopProfile;
  catalog: CatalogItem[];
  orders: SavedOrder[];
  activeSession: ActiveSessionState;
  onUpdateShop: (next: ShopProfile) => void;
  onResetCatalogDefaults: () => void;
  onRestoreFullBackup: (payload: WorkspaceBackupPayload) => void;
}

function resizeLogoDataUrl(
  rawDataUrl: string,
  maxDimension = 320,
  outputMime: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      if (outputMime === 'image/jpeg') {
        ctx.fillStyle = '#0b113a';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        const outUrl =
          outputMime === 'image/jpeg'
            ? canvas.toDataURL('image/jpeg', 0.85)
            : canvas.toDataURL('image/png');
        resolve(outUrl.length < rawDataUrl.length ? outUrl : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export const ShopSettingsView: React.FC<ShopSettingsViewProps> = ({
  shop,
  catalog,
  orders,
  activeSession,
  onUpdateShop,
  onResetCatalogDefaults,
  onRestoreFullBackup,
}) => {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [catalogResetDone, setCatalogResetDone] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const optimized = await resizeLogoDataUrl(reader.result, 256, 'image/png');
        onUpdateShop({ ...shop, customLogoDataUrl: optimized });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const optimized = await resizeLogoDataUrl(reader.result, 960, 'image/jpeg');
        onUpdateShop({ ...shop, customBannerDataUrl: optimized });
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

  const handleExportFullBackup = () => {
    const payload: WorkspaceBackupPayload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      shop,
      catalog,
      orders,
      session: activeSession,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `press-pixel-cebu-full-backup-${getLocalDateISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupNotice('Exported full backup including settings, inventory, orders & active draft.');
  };

  const handleRestoreBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as WorkspaceBackupPayload;
        if (parsed && (parsed.shop || parsed.catalog || parsed.orders || parsed.session)) {
          onRestoreFullBackup(parsed);
          setBackupNotice('Backup restored and saved automatically.');
        } else {
          setBackupNotice('Invalid backup file format.');
        }
      } catch {
        setBackupNotice('Could not read backup JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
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

      {/* Logo, Banner & Catalog Controls */}
      <div className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Studio Profile Logo &amp; Banner</h2>
          <p className="mt-1 text-xs text-slate-500">
            Your Press &amp; Pixel Cebu profile logo and cover banner are permanently embedded across the header, quote banner, and invoices.
          </p>

          <div className="mt-4 flex items-center gap-4">
            <div className="rounded-xl bg-slate-900 p-1.5">
              <BrandLogoMark customLogoUrl={shop.customLogoDataUrl} className="h-16 w-16" />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Replace Profile Logo</span>
              </button>

              {shop.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateShop({ ...shop, customLogoDataUrl: null })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Revert to Official Logo</span>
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

          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-2 text-xs font-semibold text-slate-600">Cover Banner</div>
            <img
              src={shop.customBannerDataUrl || OFFICIAL_BANNER_URL}
              alt="Press & Pixel Cebu banner preview"
              className="w-full rounded-lg border border-slate-200 object-cover"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Replace Banner</span>
              </button>

              {shop.customBannerDataUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateShop({ ...shop, customBannerDataUrl: null })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Revert to Official Banner</span>
                </button>
              )}
              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                onChange={handleBannerUpload}
                className="hidden"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Catalog Pricing Maintenance</h2>
          <p className="mt-1 text-xs text-slate-500">
            Inline edits to supplier blank costs or manual unit prices are saved automatically. Restore all default sublimation products and Master v13 rates anytime.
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

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Full Workspace Backup &amp; Restore</h2>
          <p className="mt-1 text-xs text-slate-500">
            All edits to inventory, invoices, orders, and studio settings save automatically on this device. Export a file copy anytime to transfer or safeguard everything.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportFullBackup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export All Data (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Restore Backup</span>
            </button>

            <PWAInstallButton variant="panel" />
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json"
              onChange={handleRestoreBackupFile}
              className="hidden"
            />
          </div>

          {backupNotice && (
            <p className="mt-2.5 text-xs font-medium text-blue-700">{backupNotice}</p>
          )}
        </section>
      </div>
    </div>
  );
};
