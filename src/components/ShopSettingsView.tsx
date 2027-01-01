import React, { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Calendar,
  CalendarPlus,
  CloudUpload,
  Download,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  LogOut,
  RefreshCw,
  RotateCcw,
  Share2,
  Sheet,
  Trash2,
  Upload,
} from 'lucide-react';
import { OFFICIAL_BANNER_URL } from '../data/defaultCatalog';
import { CatalogItem, ExpenseItem, SavedOrder, ShopProfile, SupplyItem } from '../types/printshop';
import { getLocalDateISO } from '../utils/formatters';
import {
  CalendarEventSummary,
  CalendarSummary,
  DriveFileSummary,
  STUDIO_DRIVE_EMAIL,
  STUDIO_DRIVE_FOLDER_NAME,
} from '../utils/googleWorkspace';
import { ActiveSessionState, WorkspaceBackupPayload } from '../utils/storage';
import { BrandLogoMark } from './BrandBanner';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface ShopSettingsViewProps {
  shop: ShopProfile;
  catalog: CatalogItem[];
  orders: SavedOrder[];
  supplies?: SupplyItem[];
  expenses?: ExpenseItem[];
  activeSession: ActiveSessionState;
  authUser: User | null;
  hasWorkspaceToken: boolean;
  authLoading: boolean;
  authError?: string | null;
  onDismissAuthError?: () => void;
  driveFiles: DriveFileSummary[];
  studioDriveFolder: DriveFileSummary | null;
  driveBusy: boolean;
  calendars: CalendarSummary[];
  calendarEvents: CalendarEventSummary[];
  calendarBusy: boolean;
  lastSpreadsheetUrl: string | null;
  onUpdateShop: (next: ShopProfile) => void;
  onResetCatalogDefaults: () => void;
  onRestoreFullBackup: (payload: WorkspaceBackupPayload) => void;
  onGoogleSignIn: (requestWorkspace?: boolean, loginHint?: string) => void;
  onConnectStudioDrive: () => void;
  onShareStudioDriveFolder: () => void;
  onLogout: () => void;
  onSyncAllToFirestore: () => void;
  onRefreshDriveFiles: () => void;
  onCreateDriveBackup: () => void;
  onOverwriteDriveBackup: (file: DriveFileSummary) => void;
  onRestoreDriveBackup: (file: DriveFileSummary) => void;
  onTrashDriveFile: (file: DriveFileSummary) => void;
  onPickWithGooglePicker: (mode: 'backup' | 'spreadsheet' | 'all') => void;
  onCreateOrdersSheet: () => void;
  onSyncAllOrdersToCalendar: () => void;
  onRefreshCalendar: () => void;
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
        const isCompatibleRaw = /^data:image\/(png|jpe?g)[;,]/i.test(rawDataUrl);
        resolve(!isCompatibleRaw || outUrl.length < rawDataUrl.length ? outUrl : rawDataUrl);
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
  supplies = [],
  expenses = [],
  activeSession,
  authUser,
  hasWorkspaceToken,
  authLoading,
  authError,
  onDismissAuthError,
  driveFiles,
  studioDriveFolder,
  driveBusy,
  calendars,
  calendarEvents,
  calendarBusy,
  lastSpreadsheetUrl,
  onUpdateShop,
  onResetCatalogDefaults,
  onRestoreFullBackup,
  onGoogleSignIn,
  onConnectStudioDrive,
  onShareStudioDriveFolder,
  onLogout,
  onSyncAllToFirestore,
  onRefreshDriveFiles,
  onCreateDriveBackup,
  onOverwriteDriveBackup,
  onRestoreDriveBackup,
  onTrashDriveFile,
  onPickWithGooglePicker,
  onCreateOrdersSheet,
  onSyncAllOrdersToCalendar,
  onRefreshCalendar,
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
      supplies,
      expenses,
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
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    setBackupNotice(
      'Exported full backup including settings, inventory, supplies, expenses, orders & active draft.'
    );
  };

  const handleRestoreBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as WorkspaceBackupPayload;
        if (
          parsed &&
          (parsed.shop ||
            parsed.catalog ||
            parsed.orders ||
            parsed.supplies ||
            parsed.expenses ||
            parsed.session)
        ) {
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

        <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <img
                src="/pwa-192x192.png"
                alt="Press & Pixel Cebu app icon"
                className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-cover shadow-2xs"
              />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Download &amp; Install App (Offline Ready)
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Install Press &amp; Pixel Cebu on Android, iPhone/iPad, Windows, or Mac. Opens in its own app window with quick shortcuts and works even without internet.
                </p>
              </div>
            </div>
            <PWAInstallButton variant="panel" />
          </div>
        </section>

        {/* Cloud Account, Google Drive, Google Sheets & Google Calendar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            Google Account, Drive, Sheets &amp; Calendar Sync
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Sign in with Google to save your studio data to the cloud, store backups in Google Drive, export orders to Google Sheets, or schedule due dates on Google Calendar.
          </p>

          {authError && (
            <div className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>{authError}</span>
              {onDismissAuthError && (
                <button
                  type="button"
                  onClick={onDismissAuthError}
                  className="shrink-0 font-semibold text-amber-800 hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {!authUser ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <GoogleSignInButton
                onClick={() => onGoogleSignIn(false)}
                disabled={authLoading}
                label={authLoading ? 'Signing in...' : 'Sign in with Google'}
              />
              <button
                type="button"
                onClick={() => onGoogleSignIn(false, STUDIO_DRIVE_EMAIL)}
                disabled={authLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <span>Sign in as {STUDIO_DRIVE_EMAIL}</span>
              </button>
              <button
                type="button"
                onClick={onConnectStudioDrive}
                disabled={authLoading || driveBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>Connect {STUDIO_DRIVE_EMAIL} Drive</span>
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-900">
                    {authUser.displayName || 'Google Account'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{authUser.email}</div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              {(authUser.email?.toLowerCase() !== STUDIO_DRIVE_EMAIL || !hasWorkspaceToken) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5">
                  <div className="min-w-0 text-xs text-slate-700">
                    <div className="font-semibold text-slate-900">
                      Studio Account: {STUDIO_DRIVE_EMAIL}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Sign in directly or connect Google Drive to save backups and Sheets into the &ldquo;{STUDIO_DRIVE_FOLDER_NAME}&rdquo; folder.
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600">
                      If Google blocks Drive access, add <span className="font-mono font-medium">{STUDIO_DRIVE_EMAIL}</span> under{' '}
                      <a
                        href="https://console.cloud.google.com/auth/audience?project=gen-lang-client-0530693603"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        Google Cloud Test users
                      </a>{' '}
                      first.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {authUser.email?.toLowerCase() !== STUDIO_DRIVE_EMAIL && (
                      <button
                        type="button"
                        onClick={() => onGoogleSignIn(false, STUDIO_DRIVE_EMAIL)}
                        disabled={authLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <span>Switch to {STUDIO_DRIVE_EMAIL}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onConnectStudioDrive}
                      disabled={authLoading || driveBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Connect {STUDIO_DRIVE_EMAIL} Drive</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onSyncAllToFirestore}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  <span>Sync Orders to Cloud</span>
                </button>

                {!hasWorkspaceToken ? (
                  <GoogleSignInButton
                    onClick={() => onGoogleSignIn(true)}
                    disabled={authLoading}
                    label="Connect Drive, Sheets & Calendar"
                    compact
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onCreateDriveBackup}
                      disabled={driveBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Save Backup to Drive</span>
                    </button>

                    <button
                      type="button"
                      onClick={onCreateOrdersSheet}
                      disabled={driveBusy || orders.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Sheet className="h-3.5 w-3.5" />
                      <span>Export Orders to Sheets</span>
                    </button>

                    <button
                      type="button"
                      onClick={onSyncAllOrdersToCalendar}
                      disabled={calendarBusy || orders.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>Sync Orders to Calendar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPickWithGooglePicker('all')}
                      disabled={driveBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Browse with Google Picker</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onRefreshDriveFiles();
                        onRefreshCalendar();
                      }}
                      disabled={driveBusy || calendarBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${driveBusy || calendarBusy ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh Workspace</span>
                    </button>
                  </>
                )}
              </div>

              {hasWorkspaceToken && (studioDriveFolder || authUser.email?.toLowerCase() === STUDIO_DRIVE_EMAIL) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900">
                      {studioDriveFolder?.name || STUDIO_DRIVE_FOLDER_NAME}
                    </span>
                    <span className="ml-1.5 text-[11px] text-slate-500">
                      ({studioDriveFolder?.owners?.[0]?.emailAddress || authUser.email})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {studioDriveFolder?.webViewLink && (
                      <a
                        href={studioDriveFolder.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Open Folder</span>
                      </a>
                    )}
                    {authUser.email?.toLowerCase() === STUDIO_DRIVE_EMAIL && (
                      <button
                        type="button"
                        onClick={onShareStudioDriveFolder}
                        disabled={driveBusy}
                        className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                      >
                        <Share2 className="h-3 w-3" />
                        <span>Share Folder with Team</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {hasWorkspaceToken && calendars.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Calendar className="h-3.5 w-3.5 text-blue-700" />
                    <span>
                      {calendars.length} writable calendar(s) · {calendarEvents.length} upcoming event(s) loaded
                    </span>
                  </span>
                  <a
                    href="https://calendar.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Open Google Calendar</span>
                  </a>
                </div>
              )}

              {lastSpreadsheetUrl && (
                <a
                  href={lastSpreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Exported Google Sheet</span>
                </a>
              )}

              {hasWorkspaceToken && driveFiles.length > 0 && (
                <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-3">
                  <div className="text-xs font-semibold text-slate-700">
                    Recent Google Drive Backups &amp; Sheets
                  </div>
                  <div className="max-h-52 space-y-1.5 overflow-y-auto">
                    {driveFiles.map((file) => {
                      const isJson =
                        file.mimeType === 'application/json' ||
                        file.name.toLowerCase().endsWith('.json');
                      return (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900">{file.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {file.modifiedTime
                                ? `Modified ${new Date(file.modifiedTime).toLocaleDateString()}`
                                : 'Google Drive file'}
                              {file.owners?.[0]?.emailAddress
                                ? ` · ${file.owners[0].emailAddress}`
                                : ''}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {isJson && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onRestoreDriveBackup(file)}
                                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOverwriteDriveBackup(file)}
                                  className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                                >
                                  Update
                                </button>
                              </>
                            )}
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${file.name} in Google`}
                                className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onTrashDriveFile(file)}
                              aria-label={`Remove ${file.name}`}
                              className="rounded border border-slate-200 bg-white p-1 text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
