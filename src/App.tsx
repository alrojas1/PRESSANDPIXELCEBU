import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { BrandBanner } from './components/BrandBanner';
import { BudgetView } from './components/BudgetView';
import { ConfirmDialogState, ConfirmModal } from './components/ConfirmModal';
import { InventoryView } from './components/InventoryView';
import { InvoiceView } from './components/InvoiceView';
import { MasterPricingView } from './components/MasterPricingView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrderTrackerView } from './components/OrderTrackerView';
import { QuoteCalculatorView } from './components/QuoteCalculatorView';
import { ShopSettingsView } from './components/ShopSettingsView';
import { SuppliesView } from './components/SuppliesView';
import { TopBar } from './components/TopBar';
import {
  createDefaultPricing,
  DEFAULT_SHOP_PROFILE,
  getDefaultQuantities,
  INITIAL_PRODUCTS,
  isPermanentlyRemovedOrder,
  normalizeShopProfile,
  PERMANENTLY_REMOVED_ORDER_IDS,
} from './data/defaultCatalog';
import { createStarterSupplies, getSupplyTotalUnits } from './data/supplyPresets';
import { MASTER_CATALOG_ENTRIES, MASTER_ENTRY_MAP, masterEntryToCatalogItem } from './data/masterPricingData';
import { autoCategorizeCatalogItems, getCorrectPlacementForMugItem } from './utils/masterImport';
import {
  formatGoogleAuthError,
  getAccessToken,
  googleSignIn,
  initAuth,
  isFirestoreOfflineError,
  logout,
  subscribeAccessToken,
  testConnection,
} from './lib/firebase';
import {
  ActiveTab,
  CatalogItem,
  CustomerDetails,
  ExpenseItem,
  OrderDetailsPatch,
  OrderStatus,
  PricingSettings,
  QuickOrderInput,
  SavedOrder,
  ShopProfile,
  SupplyItem,
} from './types/printshop';
import {
  clearDocMetaCache,
  deleteCatalogItemFromCloud,
  deleteExpenseFromCloud,
  deleteOrderFromCloud,
  deleteSupplyFromCloud,
  ensureUserAccountDoc,
  fetchCloudWorkspaceSnapshot,
  hasActiveVerifiedSession,
  isStudioMemberEmail,
  pushCatalogItemToCloud,
  pushExpenseToCloud,
  pushOrderToCloud,
  pushShopProfileToCloud,
  pushSupplyToCloud,
  STUDIO_MEMBER_EMAILS,
  subscribeCloudCatalog,
  subscribeCloudExpenses,
  subscribeCloudOrders,
  subscribeCloudShopProfile,
  subscribeCloudSupplies,
} from './utils/firestoreSync';
import {
  buildCopyQuoteText,
  calculateQuoteTotals,
  generateInvoiceNumber,
  getLocalDateISO,
  resolveOrderPayments,
} from './utils/formatters';
import {
  CalendarEventSummary,
  CalendarSummary,
  createDriveBackup,
  createOrdersSpreadsheet,
  deleteCalendarEvent,
  downloadDriveBackupJson,
  DriveFileSummary,
  findExistingStudioDriveFolder,
  findOrCreateStudioDriveFolder,
  getSpreadsheetMetadata,
  listDriveBackupAndSheetFiles,
  listUpcomingCalendarEvents,
  listUserCalendars,
  moveFileToDriveFolder,
  openGooglePicker,
  shareDriveFolderWithTeam,
  STUDIO_DRIVE_EMAIL,
  STUDIO_DRIVE_FOLDER_NAME,
  syncOrdersToExistingSheet,
  trashDriveFile,
  updateDriveBackup,
  upsertOrderCalendarEvent,
} from './utils/googleWorkspace';
import {
  ActiveSessionState,
  clearPendingDeletedExpenseId,
  clearPendingDeletedOrderId,
  clearPendingDeletedSupplyId,
  compactSavedOrders,
  freeLegacyLocalStorageQuota,
  getLocalKeyTimestamp,
  getMaxOrderUpdatedAt,
  getPendingDeletedExpenseIds,
  getPendingDeletedOrderIds,
  getPendingDeletedSupplyIds,
  idbGetTimestamps,
  idbMirrorGet,
  queuePendingDeletedExpenseId,
  queuePendingDeletedOrderId,
  queuePendingDeletedSupplyId,
  readStorageJson,
  recoverDraftsFromIdb,
  STORAGE_KEYS,
  WorkspaceBackupPayload,
  writeStorageJson,
} from './utils/storage';

function createBlankCustomer(): CustomerDetails {
  return {
    name: '',
    contact: '',
    orderDate: getLocalDateISO(0),
    dueDate: getLocalDateISO(3),
    deliveryMethod: 'Pickup (Cebu Studio)',
    notes: '',
  };
}

const VALID_TABS: ActiveTab[] = [
  'calculator',
  'invoice',
  'orders',
  'inventory',
  'supplies',
  'master',
  'budget',
  'settings',
];
const PENDING_CATALOG_SYNC_KEY = 'ppc_sub_pending_catalog_v2';
const PENDING_CATALOG_DELETES_KEY = 'ppc_sub_pending_catalog_deletes_v2';
const REMOVED_CATALOG_KEY = 'ppc_sub_removed_catalog_v2';
const PENDING_ORDER_SYNC_KEY = 'ppc_sub_pending_orders_v2';
const PENDING_SUPPLY_SYNC_KEY = 'ppc_sub_pending_supplies_v2';
const PENDING_EXPENSE_SYNC_KEY = 'ppc_sub_pending_expenses_v2';
const PENDING_SHOP_SYNC_KEY = 'ppc_sub_pending_shop_v2';

function getPendingIdList(storageKey: string): string[] {
  const raw = readStorageJson<string[]>(storageKey);
  return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.length > 0) : [];
}

function queuePendingId(storageKey: string, id: string): void {
  const current = getPendingIdList(storageKey);
  if (current.includes(id)) return;
  writeStorageJson(storageKey, [...current, id].slice(-300), true);
}

function clearPendingId(storageKey: string, id: string): void {
  const current = getPendingIdList(storageKey);
  if (!current.includes(id)) return;
  writeStorageJson(
    storageKey,
    current.filter((entry) => entry !== id),
    true
  );
}

function getPendingCatalogSyncIds(): string[] {
  return getPendingIdList(PENDING_CATALOG_SYNC_KEY);
}

function queuePendingCatalogSyncId(itemId: string): void {
  queuePendingId(PENDING_CATALOG_SYNC_KEY, itemId);
}

function clearPendingCatalogSyncId(itemId: string): void {
  clearPendingId(PENDING_CATALOG_SYNC_KEY, itemId);
}

function getPendingDeletedCatalogIds(): string[] {
  return getPendingIdList(PENDING_CATALOG_DELETES_KEY);
}

function queuePendingDeletedCatalogId(itemId: string): void {
  queuePendingId(PENDING_CATALOG_DELETES_KEY, itemId);
}

function clearPendingDeletedCatalogId(itemId: string): void {
  clearPendingId(PENDING_CATALOG_DELETES_KEY, itemId);
}

function getRemovedCatalogIds(): string[] {
  return getPendingIdList(REMOVED_CATALOG_KEY);
}

function addRemovedCatalogId(itemId: string): void {
  queuePendingId(REMOVED_CATALOG_KEY, itemId);
}

function clearRemovedCatalogId(itemId: string): void {
  clearPendingId(REMOVED_CATALOG_KEY, itemId);
}

function clearAllRemovedCatalogIds(): void {
  writeStorageJson(REMOVED_CATALOG_KEY, [], true);
}

function getPendingOrderSyncIds(): string[] {
  return getPendingIdList(PENDING_ORDER_SYNC_KEY);
}

function queuePendingOrderSyncId(orderId: string): void {
  queuePendingId(PENDING_ORDER_SYNC_KEY, orderId);
}

function clearPendingOrderSyncId(orderId: string): void {
  clearPendingId(PENDING_ORDER_SYNC_KEY, orderId);
}

function getPendingSupplySyncIds(): string[] {
  return getPendingIdList(PENDING_SUPPLY_SYNC_KEY);
}

function queuePendingSupplySyncId(supplyId: string): void {
  queuePendingId(PENDING_SUPPLY_SYNC_KEY, supplyId);
}

function clearPendingSupplySyncId(supplyId: string): void {
  clearPendingId(PENDING_SUPPLY_SYNC_KEY, supplyId);
}

function getPendingExpenseSyncIds(): string[] {
  return getPendingIdList(PENDING_EXPENSE_SYNC_KEY);
}

function queuePendingExpenseSyncId(expenseId: string): void {
  queuePendingId(PENDING_EXPENSE_SYNC_KEY, expenseId);
}

function clearPendingExpenseSyncId(expenseId: string): void {
  clearPendingId(PENDING_EXPENSE_SYNC_KEY, expenseId);
}

function getPendingShopSync(): boolean {
  return readStorageJson<boolean>(PENDING_SHOP_SYNC_KEY) === true;
}

function setPendingShopSync(pending: boolean): void {
  writeStorageJson(PENDING_SHOP_SYNC_KEY, pending, true);
}

const LEGACY_FLOOR_FIX_FLAG = 'ppc_migrated_v14_floor_guard';
const LEGACY_BULK50_FLAG = 'ppc_migrated_v14_bulk50';
const LEGACY_SINGLE_DIRECT_FLAG = 'ppc_migrated_v16_single_direct_price';
const LEGACY_BULK_5_10_FLAG = 'ppc_migrated_v17_bulk_5_10';
const LEGACY_GAMING_PAD_280_FLAG = 'ppc_migrated_v18_gaming_pad_280';
const LEGACY_RESTORE_ZERO_COSTS_FLAG = 'ppc_migrated_v19_restore_zero_costs';
const LEGACY_BULK_11_FLAG = 'ppc_migrated_v20_bulk_11';

function normalizePricingDefaults(raw?: Partial<PricingSettings> | null): PricingSettings {
  const merged: PricingSettings = raw
    ? { ...createDefaultPricing(), ...raw }
    : createDefaultPricing();
  try {
    if (typeof window !== 'undefined' && !window.localStorage.getItem(LEGACY_BULK50_FLAG)) {
      if (merged.bulkDiscount50 === 30) {
        merged.bulkDiscount50 = 20;
      }
      window.localStorage.setItem(LEGACY_BULK50_FLAG, 'true');
    }
    if (typeof window !== 'undefined' && !window.localStorage.getItem(LEGACY_SINGLE_DIRECT_FLAG)) {
      merged.useMsrpRetail = false;
      window.localStorage.setItem(LEGACY_SINGLE_DIRECT_FLAG, 'true');
    }
    if (typeof window !== 'undefined' && !window.localStorage.getItem(LEGACY_BULK_5_10_FLAG)) {
      if (merged.bulkDiscount10 === 15) merged.bulkDiscount10 = 5;
      if (merged.bulkDiscount50 === 20 || merged.bulkDiscount50 === 30) merged.bulkDiscount50 = 10;
      window.localStorage.setItem(LEGACY_BULK_5_10_FLAG, 'true');
    }
    if (typeof window !== 'undefined' && !window.localStorage.getItem(LEGACY_BULK_11_FLAG)) {
      if (merged.bulkThreshold === 10 || merged.bulkThreshold === 20) {
        merged.bulkThreshold = 11;
      }
      window.localStorage.setItem(LEGACY_BULK_11_FLAG, 'true');
    }
  } catch {
    // Ignore storage access errors
  }
  return merged;
}

function normalizeCatalogItems(rawList: CatalogItem[]): CatalogItem[] {
  const defaultsMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
  const seenIds = new Set<string>();
  let needsFloorGuardMigration = false;
  let needsGamingPad280Migration = false;
  try {
    needsFloorGuardMigration =
      typeof window !== 'undefined' && !window.localStorage.getItem(LEGACY_FLOOR_FIX_FLAG);
    needsGamingPad280Migration =
      typeof window !== 'undefined' && !window.localStorage.getItem(LEGACY_GAMING_PAD_280_FLAG);
  } catch {
    needsFloorGuardMigration = false;
    needsGamingPad280Migration = false;
  }

  const normalized = rawList.map((item) => {
    seenIds.add(item.id);
    const fallback = defaultsMap.get(item.id);
    const master = MASTER_ENTRY_MAP.get(item.id);

    const isLegacyBrokenFloorDefault =
      needsFloorGuardMigration &&
      master &&
      ((item.id === 'rock-photo-large' && item.directRetail === 320 && item.directMinFloor === 333) ||
        (item.id === 'metal-sheet-frame-l34' && item.directRetail === 240 && item.directMinFloor === 252));

    const isLegacyGamingPadDefault =
      needsGamingPad280Migration &&
      master &&
      item.id === 'mousepad-gaming-3mm' &&
      item.directRetail === 210;

    const isZeroMasterCost =
      Boolean(master && master.totalUnitCost > 0) &&
      (typeof item.cost !== 'number' || !Number.isFinite(item.cost) || item.cost <= 0);

    const mugFix = getCorrectPlacementForMugItem(item);
    if (isLegacyBrokenFloorDefault || isLegacyGamingPadDefault || isZeroMasterCost || mugFix) {
      queuePendingCatalogSyncId(item.id);
    }

    return {
      ...item,
      priceTiers: master ? undefined : fallback?.priceTiers ?? item.priceTiers,
      category: mugFix ? mugFix.category : item.category,
      masterSection: mugFix
        ? mugFix.masterSection
        : item.masterSection ?? master?.masterSection ?? fallback?.masterSection,
      cost: isZeroMasterCost && master
        ? master.totalUnitCost
        : typeof item.cost === 'number' && Number.isFinite(item.cost)
        ? item.cost
        : master?.totalUnitCost ?? fallback?.cost ?? 0,
      blankCost:
        typeof item.blankCost === 'number' && item.blankCost > 0
          ? item.blankCost
          : master?.blankCost ?? fallback?.blankCost,
      directRetail:
        isLegacyBrokenFloorDefault || isLegacyGamingPadDefault
          ? master.directRetail
          : typeof item.directRetail === 'number'
          ? item.directRetail
          : master?.directRetail ?? fallback?.directRetail,
      directMinFloor:
        typeof item.directMinFloor === 'number'
          ? item.directMinFloor
          : master?.directMinFloor ?? fallback?.directMinFloor,
      resellerBuy1_9: isLegacyBrokenFloorDefault
        ? master.resellerBuy1_9
        : typeof item.resellerBuy1_9 === 'number'
        ? item.resellerBuy1_9
        : master?.resellerBuy1_9 ?? fallback?.resellerBuy1_9,
      resellerBuy10_50: isLegacyBrokenFloorDefault
        ? master.resellerBuy10_50
        : typeof item.resellerBuy10_50 === 'number'
        ? item.resellerBuy10_50
        : master?.resellerBuy10_50 ?? fallback?.resellerBuy10_50,
      resellerBuy51Plus: isLegacyBrokenFloorDefault
        ? master.resellerBuy51Plus
        : typeof item.resellerBuy51Plus === 'number'
        ? item.resellerBuy51Plus
        : master?.resellerBuy51Plus ?? fallback?.resellerBuy51Plus,
      resellerMinFloor:
        typeof item.resellerMinFloor === 'number'
          ? item.resellerMinFloor
          : master?.resellerMinFloor ?? fallback?.resellerMinFloor,
      mandatoryMsrp:
        typeof item.mandatoryMsrp === 'number'
          ? item.mandatoryMsrp
          : master?.mandatoryMsrp ?? fallback?.mandatoryMsrp,
      stockQty:
        typeof item.stockQty === 'number' ? item.stockQty : fallback?.stockQty ?? 25,
      lowStockThreshold:
        typeof item.lowStockThreshold === 'number'
          ? item.lowStockThreshold
          : fallback?.lowStockThreshold ?? 10,
      soldCount:
        typeof item.soldCount === 'number' ? item.soldCount : fallback?.soldCount ?? 0,
    };
  });

  if (needsFloorGuardMigration) {
    try {
      window.localStorage.setItem(LEGACY_FLOOR_FIX_FLAG, 'true');
    } catch {
      // Ignore storage access errors
    }
  }
  if (needsGamingPad280Migration) {
    try {
      window.localStorage.setItem(LEGACY_GAMING_PAD_280_FLAG, 'true');
    } catch {
      // Ignore storage access errors
    }
  }
  try {
    window.localStorage.setItem(LEGACY_RESTORE_ZERO_COSTS_FLAG, 'true');
  } catch {
    // Ignore storage access errors
  }

  const removedIds = new Set(getRemovedCatalogIds());
  // Append any newly added Master Reference (v13 Sync) items not yet in stored catalog (unless explicitly deleted)
  const missingMasterItems = MASTER_CATALOG_ENTRIES.filter(
    (m) => !seenIds.has(m.id) && !removedIds.has(m.id)
  ).map(masterEntryToCatalogItem);

  return [...normalized.filter((item) => !removedIds.has(item.id)), ...missingMasterItems];
}

export default function App() {
  const missingInLocalRef = useRef({
    shop: false,
    catalog: false,
    orders: false,
    supplies: false,
    expenses: false,
    session: false,
  });
  const userMutatedRef = useRef({
    shop: false,
    catalog: false,
    orders: false,
    supplies: false,
    expenses: false,
    session: false,
  });
  const idbRecoveryDoneRef = useRef(false);
  const seededInitialOrdersRef = useRef(false);
  const seededInitialSuppliesRef = useRef(false);

  const [shop, setShop] = useState<ShopProfile>(() => {
    const parsed = readStorageJson<Partial<ShopProfile>>(STORAGE_KEYS.SHOP);
    if (!parsed) missingInLocalRef.current.shop = true;
    return normalizeShopProfile(parsed);
  });

  const [catalog, setCatalog] = useState<CatalogItem[]>(() => {
    const parsed = readStorageJson<CatalogItem[]>(STORAGE_KEYS.CATALOG);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return normalizeCatalogItems(parsed);
    }
    missingInLocalRef.current.catalog = true;
    return INITIAL_PRODUCTS;
  });

  const [orders, setOrders] = useState<SavedOrder[]>(() => {
    freeLegacyLocalStorageQuota();
    const parsed = readStorageJson<SavedOrder[]>(STORAGE_KEYS.ORDERS);
    if (Array.isArray(parsed)) {
      const compacted = compactSavedOrders(parsed);
      const removed = compacted.filter((o) => isPermanentlyRemovedOrder(o));
      const kept = compacted.filter((o) => !isPermanentlyRemovedOrder(o));
      if (removed.length > 0) {
        for (const r of removed) {
          clearPendingOrderSyncId(r.id);
          queuePendingDeletedOrderId(r.id);
        }
        writeStorageJson(STORAGE_KEYS.ORDERS, kept, true);
      }
      return kept;
    }
    missingInLocalRef.current.orders = true;
    try {
      localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    } catch {
      // Fallback
    }
    return [];
  });

  const [supplies, setSupplies] = useState<SupplyItem[]>(() => {
    const parsed = readStorageJson<SupplyItem[]>(STORAGE_KEYS.SUPPLIES);
    if (Array.isArray(parsed)) return parsed;
    missingInLocalRef.current.supplies = true;
    try {
      const alreadySeeded = localStorage.getItem(STORAGE_KEYS.SUPPLIES_SEEDED);
      if (!alreadySeeded) {
        const seeded = createStarterSupplies('2026-12-01T00:00:00.000Z');
        seededInitialSuppliesRef.current = true;
        localStorage.setItem(STORAGE_KEYS.SUPPLIES_SEEDED, 'true');
        return seeded;
      }
    } catch {
      // Fallback
    }
    return [];
  });

  const [expenses, setExpenses] = useState<ExpenseItem[]>(() => {
    const parsed = readStorageJson<ExpenseItem[]>(STORAGE_KEYS.EXPENSES);
    if (Array.isArray(parsed)) return parsed;
    missingInLocalRef.current.expenses = true;
    return [];
  });

  const [savedSession] = useState<ActiveSessionState | null>(() => {
    const s = readStorageJson<ActiveSessionState>(STORAGE_KEYS.SESSION);
    if (!s) missingInLocalRef.current.session = true;
    return s;
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const paramTab = new URLSearchParams(window.location.search).get('tab') as ActiveTab | null;
      if (paramTab && VALID_TABS.includes(paramTab)) {
        return paramTab;
      }
    }
    return savedSession?.activeTab && VALID_TABS.includes(savedSession.activeTab)
      ? savedSession.activeTab
      : 'calculator';
  });

  const [editingOrderId, setEditingOrderId] = useState<string | null>(() => {
    if (typeof savedSession?.editingOrderId !== 'string') return null;
    if ((PERMANENTLY_REMOVED_ORDER_IDS as readonly string[]).includes(savedSession.editingOrderId)) {
      return null;
    }
    return savedSession.editingOrderId;
  });
  const [invoiceNumber, setInvoiceNumber] = useState<string>(() =>
    typeof savedSession?.invoiceNumber === 'string' && savedSession.invoiceNumber.trim()
      ? savedSession.invoiceNumber
      : generateInvoiceNumber(shop.invoicePrefix)
  );
  const [documentType, setDocumentType] = useState<'Quotation' | 'Sales Invoice'>(() =>
    savedSession?.documentType === 'Sales Invoice' ? 'Sales Invoice' : 'Quotation'
  );
  const [customer, setCustomer] = useState<CustomerDetails>(() =>
    savedSession?.customer
      ? { ...createBlankCustomer(), ...savedSession.customer }
      : createBlankCustomer()
  );
  const [pricing, setPricing] = useState<PricingSettings>(() =>
    normalizePricingDefaults(savedSession?.pricing)
  );
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    savedSession?.quantities && typeof savedSession.quantities === 'object'
      ? savedSession.quantities
      : getDefaultQuantities()
  );
  const [downpaymentPaid, setDownpaymentPaid] = useState<number>(() =>
    typeof savedSession?.downpaymentPaid === 'number'
      ? Math.max(0, savedSession.downpaymentPaid)
      : 0
  );
  const [deliveryPaidAmount, setDeliveryPaidAmount] = useState<number>(() =>
    typeof savedSession?.deliveryPaidAmount === 'number'
      ? Math.max(0, savedSession.deliveryPaidAmount)
      : 0
  );
  const [orderStatus, setOrderStatus] = useState<OrderStatus>(() =>
    savedSession?.orderStatus ?? 'Quoted (Pending DP)'
  );
  const dpPaidAmount = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));

  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [studioDriveFolder, setStudioDriveFolder] = useState<DriveFileSummary | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [calendars, setCalendars] = useState<CalendarSummary[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('primary');
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventSummary[]>([]);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [lastSpreadsheetUrl, setLastSpreadsheetUrl] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const shopSyncTimerRef = useRef<number | null>(null);
  const catalogSyncTimersRef = useRef<Map<string, number>>(new Map());
  const orderSyncTimersRef = useRef<Map<string, number>>(new Map());
  const supplySyncTimersRef = useRef<Map<string, number>>(new Map());
  const expenseSyncTimersRef = useRef<Map<string, number>>(new Map());
  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;

  const currentSession: ActiveSessionState = useMemo(
    () => ({
      activeTab,
      editingOrderId,
      invoiceNumber,
      documentType,
      customer,
      pricing,
      quantities,
      downpaymentPaid,
      deliveryPaidAmount,
      orderStatus,
      updatedAt: new Date().toISOString(),
    }),
    [
      activeTab,
      editingOrderId,
      invoiceNumber,
      documentType,
      customer,
      pricing,
      quantities,
      downpaymentPaid,
      deliveryPaidAmount,
      orderStatus,
    ]
  );

  const latestSnapshotRef = useRef({
    shop,
    catalog,
    orders,
    supplies,
    expenses,
    session: currentSession,
  });
  latestSnapshotRef.current.session = currentSession;
  const sessionMountedRef = useRef(false);

  const commitShop = (updater: ShopProfile | ((prev: ShopProfile) => ShopProfile)): ShopProfile => {
    userMutatedRef.current.shop = true;
    missingInLocalRef.current.shop = false;
    const prev = latestSnapshotRef.current.shop;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    latestSnapshotRef.current.shop = next;
    writeStorageJson(STORAGE_KEYS.SHOP, next, true);
    setShop(next);
    return next;
  };

  const commitCatalog = (
    updater: CatalogItem[] | ((prev: CatalogItem[]) => CatalogItem[])
  ): CatalogItem[] => {
    userMutatedRef.current.catalog = true;
    missingInLocalRef.current.catalog = false;
    const prev = latestSnapshotRef.current.catalog;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    latestSnapshotRef.current.catalog = next;
    writeStorageJson(STORAGE_KEYS.CATALOG, next, true);
    setCatalog(next);
    return next;
  };

  const commitOrders = (
    updater: SavedOrder[] | ((prev: SavedOrder[]) => SavedOrder[])
  ): SavedOrder[] => {
    userMutatedRef.current.orders = true;
    missingInLocalRef.current.orders = false;
    const prev = latestSnapshotRef.current.orders;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    latestSnapshotRef.current.orders = next;
    writeStorageJson(STORAGE_KEYS.ORDERS, next, true);
    try {
      localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    } catch {
      // Ignore storage quota errors
    }
    setOrders(next);
    return next;
  };

  const commitSupplies = (
    updater: SupplyItem[] | ((prev: SupplyItem[]) => SupplyItem[])
  ): SupplyItem[] => {
    userMutatedRef.current.supplies = true;
    missingInLocalRef.current.supplies = false;
    const prev = latestSnapshotRef.current.supplies;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    latestSnapshotRef.current.supplies = next;
    writeStorageJson(STORAGE_KEYS.SUPPLIES, next, true);
    try {
      localStorage.setItem(STORAGE_KEYS.SUPPLIES_SEEDED, 'true');
    } catch {
      // Ignore storage quota errors
    }
    setSupplies(next);
    return next;
  };

  const commitExpenses = (
    updater: ExpenseItem[] | ((prev: ExpenseItem[]) => ExpenseItem[])
  ): ExpenseItem[] => {
    userMutatedRef.current.expenses = true;
    missingInLocalRef.current.expenses = false;
    const prev = latestSnapshotRef.current.expenses;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    latestSnapshotRef.current.expenses = next;
    writeStorageJson(STORAGE_KEYS.EXPENSES, next, true);
    setExpenses(next);
    return next;
  };

  const shopMountedRef = useRef(false);
  const catalogMountedRef = useRef(false);
  const ordersMountedRef = useRef(false);
  const suppliesMountedRef = useRef(false);
  const expensesMountedRef = useRef(false);

  useEffect(() => {
    if (!shopMountedRef.current) {
      shopMountedRef.current = true;
      return;
    }
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.shop) return;
    writeStorageJson(STORAGE_KEYS.SHOP, shop);
  }, [shop]);

  useEffect(() => {
    if (!catalogMountedRef.current) {
      catalogMountedRef.current = true;
      return;
    }
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.catalog) return;
    writeStorageJson(STORAGE_KEYS.CATALOG, catalog);
  }, [catalog]);

  useEffect(() => {
    if (!ordersMountedRef.current) {
      ordersMountedRef.current = true;
      return;
    }
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.orders) return;
    writeStorageJson(STORAGE_KEYS.ORDERS, orders);
    try {
      localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    } catch {
      // Ignore storage quota errors
    }
  }, [orders]);

  useEffect(() => {
    if (!suppliesMountedRef.current) {
      suppliesMountedRef.current = true;
      return;
    }
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.supplies) return;
    writeStorageJson(STORAGE_KEYS.SUPPLIES, supplies);
    try {
      localStorage.setItem(STORAGE_KEYS.SUPPLIES_SEEDED, 'true');
    } catch {
      // Ignore storage quota errors
    }
  }, [supplies]);

  useEffect(() => {
    if (!expensesMountedRef.current) {
      expensesMountedRef.current = true;
      return;
    }
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.expenses) return;
    writeStorageJson(STORAGE_KEYS.EXPENSES, expenses);
  }, [expenses]);

  useEffect(() => {
    if (!sessionMountedRef.current) {
      sessionMountedRef.current = true;
      return;
    }
    userMutatedRef.current.session = true;
    missingInLocalRef.current.session = false;
    writeStorageJson(STORAGE_KEYS.SESSION, currentSession);
  }, [currentSession]);

  // Recover from IndexedDB if localStorage was cleared or holds older data (e.g. quota failure)
  useEffect(() => {
    let cancelled = false;
    const recoverFromIdb = async () => {
      const idbMeta = await idbGetTimestamps();
      let recoveredShop = false;
      let recoveredCatalog = false;
      let recoveredOrders = false;
      let recoveredSupplies = false;
      let recoveredExpenses = false;
      let recoveredSession = false;

      const shopLocalTs = getLocalKeyTimestamp(STORAGE_KEYS.SHOP);
      const shopIdbTs = idbMeta[STORAGE_KEYS.SHOP] ?? 0;
      if (
        !userMutatedRef.current.shop &&
        (missingInLocalRef.current.shop ||
          (shopLocalTs > 0 && shopIdbTs > shopLocalTs) ||
          (shopLocalTs === 0 && shopIdbTs > 0))
      ) {
        const idbShop = await idbMirrorGet<Partial<ShopProfile>>(STORAGE_KEYS.SHOP);
        if (!cancelled && !userMutatedRef.current.shop && idbShop) {
          const mergedShop = normalizeShopProfile(idbShop);
          recoveredShop = true;
          latestSnapshotRef.current.shop = mergedShop;
          setShop(mergedShop);
          writeStorageJson(STORAGE_KEYS.SHOP, mergedShop, false);
        }
      }

      const catalogLocalTs = getLocalKeyTimestamp(STORAGE_KEYS.CATALOG);
      const catalogIdbTs = idbMeta[STORAGE_KEYS.CATALOG] ?? 0;
      if (
        !userMutatedRef.current.catalog &&
        (missingInLocalRef.current.catalog ||
          (catalogLocalTs > 0 && catalogIdbTs > catalogLocalTs) ||
          (catalogLocalTs === 0 && catalogIdbTs > 0))
      ) {
        const idbCatalog = await idbMirrorGet<CatalogItem[]>(STORAGE_KEYS.CATALOG);
        if (!cancelled && !userMutatedRef.current.catalog && Array.isArray(idbCatalog) && idbCatalog.length > 0) {
          const mergedCatalog = normalizeCatalogItems(idbCatalog);
          recoveredCatalog = true;
          latestSnapshotRef.current.catalog = mergedCatalog;
          setCatalog(mergedCatalog);
          writeStorageJson(STORAGE_KEYS.CATALOG, mergedCatalog, false);
        }
      }

      const ordersLocalTs = getLocalKeyTimestamp(STORAGE_KEYS.ORDERS);
      const ordersIdbTs = idbMeta[STORAGE_KEYS.ORDERS] ?? 0;
      if (
        !userMutatedRef.current.orders &&
        (missingInLocalRef.current.orders ||
          (ordersLocalTs > 0 && ordersIdbTs > ordersLocalTs) ||
          (ordersLocalTs === 0 && ordersIdbTs > 0))
      ) {
        const idbOrders = await idbMirrorGet<SavedOrder[]>(STORAGE_KEYS.ORDERS);
        if (!cancelled && !userMutatedRef.current.orders && Array.isArray(idbOrders)) {
          const compactedRaw = compactSavedOrders(idbOrders);
          const removedIdb = compactedRaw.filter((o) => isPermanentlyRemovedOrder(o));
          const compactedIdb = compactedRaw.filter((o) => !isPermanentlyRemovedOrder(o));
          for (const r of removedIdb) {
            clearPendingOrderSyncId(r.id);
            queuePendingDeletedOrderId(r.id);
          }
          const shouldApply =
            missingInLocalRef.current.orders ||
            (ordersLocalTs > 0 && ordersIdbTs > ordersLocalTs) ||
            getMaxOrderUpdatedAt(compactedIdb) >
              getMaxOrderUpdatedAt(latestSnapshotRef.current.orders);

          if (shouldApply) {
            recoveredOrders = true;
            latestSnapshotRef.current.orders = compactedIdb;
            setOrders(compactedIdb);
            writeStorageJson(STORAGE_KEYS.ORDERS, compactedIdb, removedIdb.length > 0);
            try {
              localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
            } catch {
              // Ignore storage quota errors
            }
          } else if (removedIdb.length > 0) {
            writeStorageJson(STORAGE_KEYS.ORDERS, latestSnapshotRef.current.orders, true);
          }
        }
      }

      const sessionLocalTs = getLocalKeyTimestamp(STORAGE_KEYS.SESSION);
      const sessionIdbTs = idbMeta[STORAGE_KEYS.SESSION] ?? 0;
      if (
        !userMutatedRef.current.session &&
        (missingInLocalRef.current.session ||
          (sessionLocalTs > 0 && sessionIdbTs > sessionLocalTs) ||
          (sessionLocalTs === 0 && sessionIdbTs > 0))
      ) {
        const idbSession = await idbMirrorGet<ActiveSessionState>(STORAGE_KEYS.SESSION);
        if (!cancelled && !userMutatedRef.current.session && idbSession) {
          recoveredSession = true;
          latestSnapshotRef.current.session = idbSession;
          if (idbSession.activeTab && VALID_TABS.includes(idbSession.activeTab)) {
            setActiveTab(idbSession.activeTab);
          }
          setEditingOrderId(
            idbSession.editingOrderId &&
              !(PERMANENTLY_REMOVED_ORDER_IDS as readonly string[]).includes(
                idbSession.editingOrderId
              )
              ? idbSession.editingOrderId
              : null
          );
          if (idbSession.invoiceNumber) setInvoiceNumber(idbSession.invoiceNumber);
          if (idbSession.documentType) setDocumentType(idbSession.documentType);
          if (idbSession.customer) setCustomer({ ...createBlankCustomer(), ...idbSession.customer });
          if (idbSession.pricing) setPricing(normalizePricingDefaults(idbSession.pricing));
          if (idbSession.quantities) setQuantities(idbSession.quantities);
          if (typeof idbSession.downpaymentPaid === 'number') {
            setDownpaymentPaid(Math.max(0, idbSession.downpaymentPaid));
          }
          if (typeof idbSession.deliveryPaidAmount === 'number') {
            setDeliveryPaidAmount(Math.max(0, idbSession.deliveryPaidAmount));
          }
          if (idbSession.orderStatus) setOrderStatus(idbSession.orderStatus);
          writeStorageJson(STORAGE_KEYS.SESSION, idbSession, false);
        }
      }

      const suppliesLocalTs = getLocalKeyTimestamp(STORAGE_KEYS.SUPPLIES);
      const suppliesIdbTs = idbMeta[STORAGE_KEYS.SUPPLIES] ?? 0;
      if (
        !userMutatedRef.current.supplies &&
        (missingInLocalRef.current.supplies ||
          (suppliesLocalTs > 0 && suppliesIdbTs > suppliesLocalTs) ||
          (suppliesLocalTs === 0 && suppliesIdbTs > 0))
      ) {
        const idbSupplies = await idbMirrorGet<SupplyItem[]>(STORAGE_KEYS.SUPPLIES);
        if (!cancelled && !userMutatedRef.current.supplies && Array.isArray(idbSupplies)) {
          recoveredSupplies = true;
          latestSnapshotRef.current.supplies = idbSupplies;
          setSupplies(idbSupplies);
          writeStorageJson(STORAGE_KEYS.SUPPLIES, idbSupplies, false);
          try {
            localStorage.setItem(STORAGE_KEYS.SUPPLIES_SEEDED, 'true');
          } catch {
            // Ignore quota errors
          }
        }
      }

      const expensesLocalTs = getLocalKeyTimestamp(STORAGE_KEYS.EXPENSES);
      const expensesIdbTs = idbMeta[STORAGE_KEYS.EXPENSES] ?? 0;
      if (
        !userMutatedRef.current.expenses &&
        (missingInLocalRef.current.expenses ||
          (expensesLocalTs > 0 && expensesIdbTs > expensesLocalTs) ||
          (expensesLocalTs === 0 && expensesIdbTs > 0))
      ) {
        const idbExpenses = await idbMirrorGet<ExpenseItem[]>(STORAGE_KEYS.EXPENSES);
        if (!cancelled && !userMutatedRef.current.expenses && Array.isArray(idbExpenses)) {
          recoveredExpenses = true;
          latestSnapshotRef.current.expenses = idbExpenses;
          setExpenses(idbExpenses);
          writeStorageJson(STORAGE_KEYS.EXPENSES, idbExpenses, false);
        }
      }

      await recoverDraftsFromIdb();
      if (!cancelled) {
        idbRecoveryDoneRef.current = true;
        const snap = latestSnapshotRef.current;
        if (missingInLocalRef.current.shop && !recoveredShop) {
          writeStorageJson(STORAGE_KEYS.SHOP, snap.shop);
        }
        if (missingInLocalRef.current.catalog && !recoveredCatalog) {
          writeStorageJson(STORAGE_KEYS.CATALOG, snap.catalog);
        }
        if ((missingInLocalRef.current.orders || seededInitialOrdersRef.current) && !recoveredOrders) {
          writeStorageJson(STORAGE_KEYS.ORDERS, snap.orders);
        }
        if (missingInLocalRef.current.supplies && !recoveredSupplies) {
          writeStorageJson(STORAGE_KEYS.SUPPLIES, snap.supplies);
        }
        if (missingInLocalRef.current.expenses && !recoveredExpenses) {
          writeStorageJson(STORAGE_KEYS.EXPENSES, snap.expenses);
        }
        if (missingInLocalRef.current.session && !recoveredSession) {
          writeStorageJson(STORAGE_KEYS.SESSION, snap.session);
        }
      }
    };
    void recoverFromIdb();
    return () => {
      cancelled = true;
    };
  }, []);

  // Flush everything synchronously on tab close / app switch / mobile backgrounding
  useEffect(() => {
    const flushAll = () => {
      const snap = latestSnapshotRef.current;
      writeStorageJson(STORAGE_KEYS.SHOP, snap.shop, true);
      writeStorageJson(STORAGE_KEYS.CATALOG, snap.catalog, true);
      writeStorageJson(STORAGE_KEYS.ORDERS, snap.orders, true);
      writeStorageJson(STORAGE_KEYS.SUPPLIES, snap.supplies, true);
      writeStorageJson(STORAGE_KEYS.EXPENSES, snap.expenses, true);
      writeStorageJson(STORAGE_KEYS.SESSION, snap.session, true);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushAll();
    };
    window.addEventListener('pagehide', flushAll);
    window.addEventListener('beforeunload', flushAll);
    window.addEventListener('blur', flushAll);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('freeze', flushAll);
    return () => {
      flushAll();
      window.removeEventListener('pagehide', flushAll);
      window.removeEventListener('beforeunload', flushAll);
      window.removeEventListener('blur', flushAll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('freeze', flushAll);
    };
  }, []);

  // Cross-browser-tab offline sync (keeps browser tabs & installed PWA window aligned in real time)
  useEffect(() => {
    const handleCrossTabStorage = (e: StorageEvent) => {
      if (!e.newValue || !e.key) return;
      try {
        if (e.key === STORAGE_KEYS.SHOP && !getPendingShopSync()) {
          const parsed = JSON.parse(e.newValue) as Partial<ShopProfile>;
          if (parsed && typeof parsed === 'object') {
            const nextShop = normalizeShopProfile(parsed);
            if (JSON.stringify(nextShop) !== JSON.stringify(latestSnapshotRef.current.shop)) {
              latestSnapshotRef.current.shop = nextShop;
              setShop(nextShop);
            }
          }
        } else if (e.key === STORAGE_KEYS.CATALOG) {
          const parsed = JSON.parse(e.newValue) as CatalogItem[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            const nextCatalog = normalizeCatalogItems(parsed);
            if (
              JSON.stringify(nextCatalog) !== JSON.stringify(latestSnapshotRef.current.catalog)
            ) {
              latestSnapshotRef.current.catalog = nextCatalog;
              setCatalog(nextCatalog);
            }
          }
        } else if (e.key === STORAGE_KEYS.ORDERS) {
          const parsed = JSON.parse(e.newValue) as SavedOrder[];
          if (Array.isArray(parsed)) {
            const nextOrders = compactSavedOrders(
              parsed.filter((o) => !isPermanentlyRemovedOrder(o))
            );
            if (
              JSON.stringify(nextOrders) !== JSON.stringify(latestSnapshotRef.current.orders)
            ) {
              latestSnapshotRef.current.orders = nextOrders;
              setOrders(nextOrders);
            }
          }
        } else if (e.key === STORAGE_KEYS.SUPPLIES) {
          const parsed = JSON.parse(e.newValue) as SupplyItem[];
          if (
            Array.isArray(parsed) &&
            JSON.stringify(parsed) !== JSON.stringify(latestSnapshotRef.current.supplies)
          ) {
            latestSnapshotRef.current.supplies = parsed;
            setSupplies(parsed);
          }
        } else if (e.key === STORAGE_KEYS.EXPENSES) {
          const parsed = JSON.parse(e.newValue) as ExpenseItem[];
          if (
            Array.isArray(parsed) &&
            JSON.stringify(parsed) !== JSON.stringify(latestSnapshotRef.current.expenses)
          ) {
            latestSnapshotRef.current.expenses = parsed;
            setExpenses(parsed);
          }
        }
      } catch {
        // Ignore malformed external storage events
      }
    };
    window.addEventListener('storage', handleCrossTabStorage);
    return () => {
      window.removeEventListener('storage', handleCrossTabStorage);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Auth listener & in-memory Workspace token sync
  useEffect(() => {
    const unsubToken = subscribeAccessToken((token) => setWorkspaceToken(token));
    const unsubAuth = initAuth((user, token) => {
      setAuthUser(user);
      setWorkspaceToken(token);
      setAuthReady(true);
      if (!user) {
        setDriveFiles([]);
        setStudioDriveFolder(null);
        setCalendars([]);
        setCalendarEvents([]);
        setSelectedCalendarId('primary');
      }
    });
    return () => {
      unsubToken();
      unsubAuth();
    };
  }, []);

  // Merge cloud Firestore workspace when signed in, flush offline deletes/edits, & listen for updates
  useEffect(() => {
    if (!authReady || !authUser || !authUser.emailVerified) return;
    let cancelled = false;
    let unsubscribeOrders: (() => void) | undefined;
    let unsubscribeSupplies: (() => void) | undefined;
    let unsubscribeExpenses: (() => void) | undefined;
    let unsubscribeCatalog: (() => void) | undefined;
    let unsubscribeShop: (() => void) | undefined;
    let bootstrapRetryTimer: number | null = null;
    let bootstrapAttempts = 0;

    const clearBootstrapRetry = () => {
      if (bootstrapRetryTimer !== null) {
        window.clearTimeout(bootstrapRetryTimer);
        bootstrapRetryTimer = null;
      }
    };

    const scheduleBootstrapRetry = () => {
      if (cancelled || bootstrapRetryTimer !== null || unsubscribeOrders) return;
      const delayMs = Math.min(60000, 15000 * Math.pow(2, Math.min(bootstrapAttempts, 2)));
      bootstrapAttempts += 1;
      bootstrapRetryTimer = window.setTimeout(() => {
        bootstrapRetryTimer = null;
        if (!cancelled && !unsubscribeOrders && navigator.onLine) {
          void bootstrapCloud(true);
        }
      }, delayMs);
    };

    const getDeletedIdSet = () => new Set(getPendingDeletedOrderIds());

    const purgeSeedFlagKey = 'ppc_purged_seed_orders_v1';
    const flushPendingOrderDeletions = async (uid: string): Promise<void> => {
      const pendingSet = new Set(getPendingDeletedOrderIds());
      const alreadyPurgedSeeds =
        typeof localStorage !== 'undefined' && localStorage.getItem(purgeSeedFlagKey) === '1';
      if (!alreadyPurgedSeeds) {
        for (const seedId of PERMANENTLY_REMOVED_ORDER_IDS) {
          pendingSet.add(seedId);
          clearPendingOrderSyncId(seedId);
        }
      }
      let allSeedsPurged = true;
      for (const delId of pendingSet) {
        try {
          await deleteOrderFromCloud(uid, delId);
          clearPendingDeletedOrderId(delId);
        } catch {
          if ((PERMANENTLY_REMOVED_ORDER_IDS as readonly string[]).includes(delId)) {
            allSeedsPurged = false;
          }
          // Keep tombstone queued if offline or transient error
        }
      }
      if (!alreadyPurgedSeeds && allSeedsPurged && typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(purgeSeedFlagKey, '1');
        } catch {
          // Ignore storage quota errors
        }
      }
    };

    const flushPendingCatalogDeletions = async (uid: string): Promise<void> => {
      const pending = getPendingDeletedCatalogIds();
      for (const delId of pending) {
        try {
          await deleteCatalogItemFromCloud(uid, delId);
          clearPendingDeletedCatalogId(delId);
        } catch {
          // Keep tombstone queued if offline or transient error
        }
      }
    };

    const flushPendingSupplyDeletions = async (uid: string): Promise<void> => {
      const pending = getPendingDeletedSupplyIds();
      for (const delId of pending) {
        try {
          await deleteSupplyFromCloud(uid, delId);
          clearPendingDeletedSupplyId(delId);
        } catch {
          // Keep tombstone queued if offline or transient error
        }
      }
    };

    const flushPendingExpenseDeletions = async (uid: string): Promise<void> => {
      const pending = getPendingDeletedExpenseIds();
      for (const delId of pending) {
        try {
          await deleteExpenseFromCloud(uid, delId);
          clearPendingDeletedExpenseId(delId);
        } catch {
          // Keep tombstone queued if offline or transient error
        }
      }
    };

    const mergeExpensesByUpdatedAt = (
      localList: ExpenseItem[],
      cloudList: ExpenseItem[]
    ): ExpenseItem[] => {
      const deletedSet = new Set(getPendingDeletedExpenseIds());
      const pendingSet = new Set(getPendingExpenseSyncIds());
      const merged = new Map<string, ExpenseItem>();
      for (const e of localList) {
        if (!deletedSet.has(e.id)) {
          merged.set(e.id, e);
        }
      }
      for (const ce of cloudList) {
        if (deletedSet.has(ce.id)) continue;
        const existingLocal = merged.get(ce.id);
        if (existingLocal && pendingSet.has(existingLocal.id)) continue;
        const cloudTs = Date.parse(ce.updatedAt || ce.createdAt || '') || 0;
        const localTs = existingLocal
          ? Date.parse(existingLocal.updatedAt || existingLocal.createdAt || '') || 0
          : -1;
        if (!existingLocal || cloudTs > localTs) {
          merged.set(ce.id, ce);
        }
      }
      return Array.from(merged.values()).sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
        const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
        return tb - ta;
      });
    };

    const mergeSuppliesByUpdatedAt = (
      localList: SupplyItem[],
      cloudList: SupplyItem[]
    ): SupplyItem[] => {
      const deletedSet = new Set(getPendingDeletedSupplyIds());
      const pendingSet = new Set(getPendingSupplySyncIds());
      const merged = new Map<string, SupplyItem>();
      for (const s of localList) {
        if (!deletedSet.has(s.id)) {
          merged.set(s.id, s);
        }
      }
      for (const cs of cloudList) {
        if (deletedSet.has(cs.id)) continue;
        const existingLocal = merged.get(cs.id);
        if (existingLocal && pendingSet.has(existingLocal.id)) continue;
        const cloudTs = Date.parse(cs.updatedAt || cs.createdAt || '') || 0;
        const localTs = existingLocal
          ? Date.parse(existingLocal.updatedAt || existingLocal.createdAt || '') || 0
          : -1;
        if (!existingLocal || cloudTs > localTs) {
          merged.set(cs.id, cs);
        }
      }
      return Array.from(merged.values()).sort((a, b) => {
        const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
        const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
        return tb - ta;
      });
    };

    const mergeOrdersByUpdatedAt = (localList: SavedOrder[], cloudList: SavedOrder[]): SavedOrder[] => {
      const deletedSet = getDeletedIdSet();
      const pendingSet = new Set(getPendingOrderSyncIds());
      const merged = new Map<string, SavedOrder>();
      for (const o of localList) {
        if (!deletedSet.has(o.id) && !isPermanentlyRemovedOrder(o)) {
          merged.set(o.id, o);
        }
      }
      for (const co of cloudList) {
        if (deletedSet.has(co.id) || isPermanentlyRemovedOrder(co)) continue;
        const existingLocal = merged.get(co.id);
        if (existingLocal && pendingSet.has(existingLocal.id)) continue;
        const cloudTs = Date.parse(co.updatedAt || '') || 0;
        const localTs = existingLocal ? Date.parse(existingLocal.updatedAt || '') || 0 : -1;
        if (!existingLocal || cloudTs > localTs) {
          merged.set(co.id, co);
        }
      }
      return compactSavedOrders(Array.from(merged.values())).sort((a, b) => {
        const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
        const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
        return tb - ta;
      });
    };

    const pushPendingLocalChangesToCloud = async (snap?: Awaited<ReturnType<typeof fetchCloudWorkspaceSnapshot>>) => {
      if (!navigator.onLine || cancelled) return;
      await flushPendingOrderDeletions(authUser.uid);
      await flushPendingCatalogDeletions(authUser.uid);
      await flushPendingSupplyDeletions(authUser.uid);
      await flushPendingExpenseDeletions(authUser.uid);
      if (cancelled) return;

      const snapshot = snap ?? (await fetchCloudWorkspaceSnapshot(authUser.uid));
      if (cancelled) return;

      const localShopTs = getLocalKeyTimestamp(STORAGE_KEYS.SHOP);
      const cloudShopTs = snapshot.shopClientUpdatedAt
        ? Date.parse(snapshot.shopClientUpdatedAt) || 0
        : 0;
      if (getPendingShopSync() || localShopTs > cloudShopTs) {
        try {
          await pushShopProfileToCloud(authUser.uid, latestSnapshotRef.current.shop);
          setPendingShopSync(false);
        } catch {
          setPendingShopSync(true);
        }
      }

      const localOrders = latestSnapshotRef.current.orders.filter(
        (o) => !isPermanentlyRemovedOrder(o)
      );
      const pendingOrderIds = new Set(getPendingOrderSyncIds());
      const cloudById = new Map(snapshot.orders.map((o) => [o.id, o]));
      for (let idx = 0; idx < localOrders.length; idx += 1) {
        const lo = localOrders[idx];
        const co = cloudById.get(lo.id);
        const localTs = Date.parse(lo.updatedAt || '') || 0;
        const cloudTs = co ? Date.parse(co.updatedAt || '') || 0 : -1;
        const shouldPush = pendingOrderIds.has(lo.id) || (idx < 40 && (!co || localTs > cloudTs));
        if (shouldPush) {
          try {
            await pushOrderToCloud(authUser.uid, lo);
            clearPendingOrderSyncId(lo.id);
          } catch {
            queuePendingOrderSyncId(lo.id);
          }
        }
      }

      const overrideIds = new Set(snapshot.catalogOverrides.map((c) => c.id).filter(Boolean));
      const pendingCatalogIds = new Set(getPendingCatalogSyncIds());
      for (const item of latestSnapshotRef.current.catalog) {
        if (pendingCatalogIds.has(item.id) || (item.isCustom && !overrideIds.has(item.id))) {
          try {
            await pushCatalogItemToCloud(authUser.uid, item);
            clearPendingCatalogSyncId(item.id);
          } catch {
            // Keep queued if transient error
          }
        }
      }

      const pendingSupplyIds = new Set(getPendingSupplySyncIds());
      const cloudSuppliesById = new Map(snapshot.supplies.map((s) => [s.id, s]));
      const skipSeededStarterPush =
        seededInitialSuppliesRef.current &&
        !userMutatedRef.current.supplies &&
        snapshot.supplies.length > 0;
      if (!skipSeededStarterPush) {
        for (const ls of latestSnapshotRef.current.supplies) {
          const cs = cloudSuppliesById.get(ls.id);
          const localTs = Date.parse(ls.updatedAt || ls.createdAt || '') || 0;
          const cloudTs = cs ? Date.parse(cs.updatedAt || cs.createdAt || '') || 0 : -1;
          if (pendingSupplyIds.has(ls.id) || !cs || localTs > cloudTs) {
            try {
              await pushSupplyToCloud(authUser.uid, ls);
              clearPendingSupplySyncId(ls.id);
            } catch {
              queuePendingSupplySyncId(ls.id);
            }
          }
        }
      }

      const pendingExpenseIds = new Set(getPendingExpenseSyncIds());
      const cloudExpensesById = new Map(snapshot.expenses.map((e) => [e.id, e]));
      for (const le of latestSnapshotRef.current.expenses) {
        const ce = cloudExpensesById.get(le.id);
        const localTs = Date.parse(le.updatedAt || le.createdAt || '') || 0;
        const cloudTs = ce ? Date.parse(ce.updatedAt || ce.createdAt || '') || 0 : -1;
        if (pendingExpenseIds.has(le.id) || !ce || localTs > cloudTs) {
          try {
            await pushExpenseToCloud(authUser.uid, le);
            clearPendingExpenseSyncId(le.id);
          } catch {
            queuePendingExpenseSyncId(le.id);
          }
        }
      }
    };

    const bootstrapCloud = async (forceReachabilityCheck = false) => {
      if (!navigator.onLine || cancelled || !hasActiveVerifiedSession(authUser.uid)) return;
      try {
        const reachable = await testConnection(forceReachabilityCheck);
        if (!reachable || cancelled || !hasActiveVerifiedSession(authUser.uid)) {
          if (!cancelled && hasActiveVerifiedSession(authUser.uid)) {
            scheduleBootstrapRetry();
          }
          return;
        }

        await authUser.getIdToken();
        if (cancelled || !hasActiveVerifiedSession(authUser.uid)) return;

        await ensureUserAccountDoc(authUser);
        if (cancelled || !hasActiveVerifiedSession(authUser.uid)) return;

        await flushPendingOrderDeletions(authUser.uid);
        await flushPendingCatalogDeletions(authUser.uid);
        await flushPendingSupplyDeletions(authUser.uid);
        await flushPendingExpenseDeletions(authUser.uid);
        const snap = await fetchCloudWorkspaceSnapshot(authUser.uid);
        if (cancelled || !hasActiveVerifiedSession(authUser.uid)) return;

        const localShopTs = getLocalKeyTimestamp(STORAGE_KEYS.SHOP);
        const cloudShopTs = snap.shopClientUpdatedAt
          ? Date.parse(snap.shopClientUpdatedAt) || 0
          : 0;
        const hasPendingShop = getPendingShopSync();
        if (
          snap.shopPatch &&
          !userMutatedRef.current.shop &&
          !hasPendingShop &&
          (missingInLocalRef.current.shop || cloudShopTs >= localShopTs)
        ) {
          commitShop((prev) => normalizeShopProfile({ ...prev, ...snap.shopPatch }));
        } else if (hasPendingShop || localShopTs > cloudShopTs) {
          void pushShopProfileToCloud(authUser.uid, latestSnapshotRef.current.shop)
            .then(() => setPendingShopSync(false))
            .catch(() => setPendingShopSync(true));
        }

        const mergeCatalogOverrides = (
          prevCatalog: CatalogItem[],
          cloudOverrides: Partial<CatalogItem>[]
        ): CatalogItem[] => {
          const pendingCatalogSet = new Set(getPendingCatalogSyncIds());
          const deletedCatalogSet = new Set([
            ...getPendingDeletedCatalogIds(),
            ...getRemovedCatalogIds(),
          ]);
          const overrideMap = new Map(
            cloudOverrides
              .filter((c) => c.id && !deletedCatalogSet.has(c.id))
              .map((c) => [c.id!, c])
          );
          const seen = new Set<string>();
          const merged = prevCatalog
            .filter((item) => !deletedCatalogSet.has(item.id))
            .map((item) => {
              seen.add(item.id);
              if (pendingCatalogSet.has(item.id)) return item;
              const ov = overrideMap.get(item.id);
              if (!ov) return item;
              const master = MASTER_ENTRY_MAP.get(item.id);
              const isCloudLegacyRate =
                (item.id === 'rock-photo-large' &&
                  ov.directRetail === 320 &&
                  ov.directMinFloor === 333) ||
                (item.id === 'metal-sheet-frame-l34' &&
                  ov.directRetail === 240 &&
                  ov.directMinFloor === 252) ||
                (item.id === 'mousepad-gaming-3mm' && ov.directRetail === 210);
              const isCloudZeroMasterCost =
                Boolean(master && master.totalUnitCost > 0) &&
                ov.cost !== undefined &&
                (typeof ov.cost !== 'number' || !Number.isFinite(ov.cost) || ov.cost <= 0);
              const nextItem: CatalogItem =
                isCloudLegacyRate || isCloudZeroMasterCost
                  ? {
                      ...item,
                      ...ov,
                      directRetail:
                        isCloudLegacyRate && master
                          ? master.directRetail
                          : ov.directRetail ?? item.directRetail,
                      cost:
                        isCloudZeroMasterCost && master
                          ? master.totalUnitCost
                          : ov.cost ?? item.cost,
                      blankCost:
                        typeof ov.blankCost === 'number' && ov.blankCost > 0
                          ? ov.blankCost
                          : item.blankCost,
                    }
                  : { ...item, ...ov };
              const mugFix = getCorrectPlacementForMugItem(nextItem);
              if (mugFix) {
                queuePendingCatalogSyncId(nextItem.id);
                return {
                  ...nextItem,
                  category: mugFix.category,
                  masterSection: mugFix.masterSection,
                };
              }
              if (isCloudLegacyRate || isCloudZeroMasterCost) {
                queuePendingCatalogSyncId(item.id);
              }
              return nextItem;
            });
          for (const ov of cloudOverrides) {
            if (ov.id && !deletedCatalogSet.has(ov.id) && !seen.has(ov.id) && ov.name) {
              const incoming: CatalogItem = {
                id: ov.id,
                name: ov.name,
                category: (ov.category as CatalogItem['category']) || 'Custom',
                unitLabel: ov.unitLabel || 'pc',
                cost: Number(ov.cost) || 0,
                blankCost: ov.blankCost,
                defaultQty: Number(ov.defaultQty) || 1,
                manualPrice: ov.manualPrice ?? null,
                stockQty: Number(ov.stockQty) || 0,
                lowStockThreshold: Number(ov.lowStockThreshold) || 5,
                soldCount: Number(ov.soldCount) || 0,
                isCustom: Boolean(ov.isCustom),
                masterSection: ov.masterSection,
                directRetail: ov.directRetail,
                directMinFloor: ov.directMinFloor,
                resellerBuy1_9: ov.resellerBuy1_9,
                resellerBuy10_50: ov.resellerBuy10_50,
                resellerBuy51Plus: ov.resellerBuy51Plus,
                resellerMinFloor: ov.resellerMinFloor,
                mandatoryMsrp: ov.mandatoryMsrp,
              };
              const mugFix = getCorrectPlacementForMugItem(incoming);
              if (mugFix) {
                queuePendingCatalogSyncId(incoming.id);
                incoming.category = mugFix.category;
                incoming.masterSection = mugFix.masterSection;
              }
              merged.unshift(incoming);
            }
          }
          return merged;
        };

        if (snap.catalogOverrides.length > 0) {
          commitCatalog((prev) => mergeCatalogOverrides(prev, snap.catalogOverrides));
        }

        // Bi-directional merge: keep newer local orders AND pull missing non-deleted cloud orders
        const localOrders = latestSnapshotRef.current.orders;
        const merged = mergeOrdersByUpdatedAt(localOrders, snap.orders);
        if (
          JSON.stringify(merged.map((o) => [o.id, o.updatedAt])) !==
          JSON.stringify(localOrders.map((o) => [o.id, o.updatedAt]))
        ) {
          latestSnapshotRef.current.orders = merged;
          writeStorageJson(STORAGE_KEYS.ORDERS, merged, true);
          setOrders(merged);
        }

        // Bi-directional merge for supplies (avoid letting auto-seeded starter rows override cloud data)
        const localSupplies = latestSnapshotRef.current.supplies;
        const deletedSupplySet = new Set(getPendingDeletedSupplyIds());
        const mergedSupplies =
          seededInitialSuppliesRef.current &&
          !userMutatedRef.current.supplies &&
          snap.supplies.length > 0
            ? snap.supplies
                .filter((s) => !deletedSupplySet.has(s.id))
                .sort((a, b) => {
                  const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
                  const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
                  return tb - ta;
                })
            : mergeSuppliesByUpdatedAt(localSupplies, snap.supplies);
        if (
          seededInitialSuppliesRef.current &&
          !userMutatedRef.current.supplies &&
          snap.supplies.length > 0
        ) {
          seededInitialSuppliesRef.current = false;
        }
        if (
          JSON.stringify(mergedSupplies.map((s) => [s.id, s.updatedAt])) !==
          JSON.stringify(localSupplies.map((s) => [s.id, s.updatedAt]))
        ) {
          latestSnapshotRef.current.supplies = mergedSupplies;
          writeStorageJson(STORAGE_KEYS.SUPPLIES, mergedSupplies, true);
          setSupplies(mergedSupplies);
        }

        const localExpenses = latestSnapshotRef.current.expenses;
        const mergedExpenses = mergeExpensesByUpdatedAt(localExpenses, snap.expenses);
        if (
          JSON.stringify(mergedExpenses.map((e) => [e.id, e.updatedAt])) !==
          JSON.stringify(localExpenses.map((e) => [e.id, e.updatedAt]))
        ) {
          latestSnapshotRef.current.expenses = mergedExpenses;
          writeStorageJson(STORAGE_KEYS.EXPENSES, mergedExpenses, true);
          setExpenses(mergedExpenses);
        }

        await pushPendingLocalChangesToCloud(snap);
        clearBootstrapRetry();
        bootstrapAttempts = 0;

        unsubscribeOrders = subscribeCloudOrders(
          authUser.uid,
          (liveCloudOrders) => {
            if (cancelled) return;
            const currentLocal = latestSnapshotRef.current.orders;
            const nextMerged = mergeOrdersByUpdatedAt(currentLocal, liveCloudOrders);
            if (
              JSON.stringify(nextMerged.map((o) => [o.id, o.updatedAt])) !==
              JSON.stringify(currentLocal.map((o) => [o.id, o.updatedAt]))
            ) {
              latestSnapshotRef.current.orders = nextMerged;
              writeStorageJson(STORAGE_KEYS.ORDERS, nextMerged, true);
              setOrders(nextMerged);
            }
          },
          (err) => {
            if (isFirestoreOfflineError(err)) {
              console.warn('Firestore live orders listener paused while offline.');
            } else {
              console.error('Firestore live orders listener error:', err);
            }
          }
        );

        unsubscribeSupplies = subscribeCloudSupplies(
          authUser.uid,
          (liveCloudSupplies) => {
            if (cancelled) return;
            const currentLocal = latestSnapshotRef.current.supplies;
            const nextMerged = mergeSuppliesByUpdatedAt(currentLocal, liveCloudSupplies);
            if (
              JSON.stringify(nextMerged.map((s) => [s.id, s.updatedAt])) !==
              JSON.stringify(currentLocal.map((s) => [s.id, s.updatedAt]))
            ) {
              latestSnapshotRef.current.supplies = nextMerged;
              writeStorageJson(STORAGE_KEYS.SUPPLIES, nextMerged, true);
              setSupplies(nextMerged);
            }
          },
          (err) => {
            if (isFirestoreOfflineError(err)) {
              console.warn('Firestore live supplies listener paused while offline.');
            } else {
              console.error('Firestore live supplies listener error:', err);
            }
          }
        );

        unsubscribeExpenses = subscribeCloudExpenses(
          authUser.uid,
          (liveCloudExpenses) => {
            if (cancelled) return;
            const currentLocal = latestSnapshotRef.current.expenses;
            const nextMerged = mergeExpensesByUpdatedAt(currentLocal, liveCloudExpenses);
            if (
              JSON.stringify(nextMerged.map((e) => [e.id, e.updatedAt])) !==
              JSON.stringify(currentLocal.map((e) => [e.id, e.updatedAt]))
            ) {
              latestSnapshotRef.current.expenses = nextMerged;
              writeStorageJson(STORAGE_KEYS.EXPENSES, nextMerged, true);
              setExpenses(nextMerged);
            }
          },
          (err) => {
            if (isFirestoreOfflineError(err)) {
              console.warn('Firestore live expenses listener paused while offline.');
            } else {
              console.error('Firestore live expenses listener error:', err);
            }
          }
        );

        unsubscribeCatalog = subscribeCloudCatalog(
          authUser.uid,
          (liveCloudOverrides) => {
            if (cancelled || liveCloudOverrides.length === 0) return;
            const currentLocal = latestSnapshotRef.current.catalog;
            const nextMerged = mergeCatalogOverrides(currentLocal, liveCloudOverrides);
            if (JSON.stringify(nextMerged) !== JSON.stringify(currentLocal)) {
              latestSnapshotRef.current.catalog = nextMerged;
              writeStorageJson(STORAGE_KEYS.CATALOG, nextMerged, true);
              setCatalog(nextMerged);
            }
          },
          (err) => {
            if (isFirestoreOfflineError(err)) {
              console.warn('Firestore live catalog listener paused while offline.');
            } else {
              console.error('Firestore live catalog listener error:', err);
            }
          }
        );

        unsubscribeShop = subscribeCloudShopProfile(
          authUser.uid,
          (liveShopPatch, clientUpdatedAt) => {
            if (cancelled || getPendingShopSync()) return;
            const localTs = getLocalKeyTimestamp(STORAGE_KEYS.SHOP);
            const cloudTs = clientUpdatedAt ? Date.parse(clientUpdatedAt) || 0 : 0;
            if (cloudTs > 0 && cloudTs < localTs) return;
            const currentShop = latestSnapshotRef.current.shop;
            const nextShop = normalizeShopProfile({ ...currentShop, ...liveShopPatch });
            if (JSON.stringify(nextShop) !== JSON.stringify(currentShop)) {
              latestSnapshotRef.current.shop = nextShop;
              writeStorageJson(STORAGE_KEYS.SHOP, nextShop, true);
              setShop(nextShop);
            }
          },
          (err) => {
            if (isFirestoreOfflineError(err)) {
              console.warn('Firestore live shop profile listener paused while offline.');
            } else {
              console.error('Firestore live shop profile listener error:', err);
            }
          }
        );
      } catch (err) {
        if (cancelled || !hasActiveVerifiedSession(authUser.uid)) {
          return;
        }
        if (isFirestoreOfflineError(err)) {
          console.warn('Cloud bootstrap deferred while offline; local workspace data preserved.');
          scheduleBootstrapRetry();
        } else {
          console.error('Cloud bootstrap error:', err);
        }
      }
    };

    const flushDebouncedCloudSyncs = () => {
      if (cancelled || !hasActiveVerifiedSession(authUser.uid) || !navigator.onLine) return;
      if (shopSyncTimerRef.current) {
        window.clearTimeout(shopSyncTimerRef.current);
        shopSyncTimerRef.current = null;
        void pushShopProfileToCloud(authUser.uid, latestSnapshotRef.current.shop)
          .then(() => setPendingShopSync(false))
          .catch(() => setPendingShopSync(true));
      }
      orderSyncTimersRef.current.forEach((timer, id) => {
        window.clearTimeout(timer);
        orderSyncTimersRef.current.delete(id);
        const latestOrder = latestSnapshotRef.current.orders.find((o) => o.id === id);
        if (latestOrder) {
          void pushOrderToCloud(authUser.uid, latestOrder)
            .then(() => clearPendingOrderSyncId(id))
            .catch(() => queuePendingOrderSyncId(id));
        }
      });
      catalogSyncTimersRef.current.forEach((timer, id) => {
        window.clearTimeout(timer);
        catalogSyncTimersRef.current.delete(id);
        const latestItem = latestSnapshotRef.current.catalog.find((c) => c.id === id);
        if (latestItem) {
          void pushCatalogItemToCloud(authUser.uid, latestItem)
            .then(() => clearPendingCatalogSyncId(id))
            .catch(() => queuePendingCatalogSyncId(id));
        }
      });
      supplySyncTimersRef.current.forEach((timer, id) => {
        window.clearTimeout(timer);
        supplySyncTimersRef.current.delete(id);
        const latestSupply = latestSnapshotRef.current.supplies.find((s) => s.id === id);
        if (latestSupply) {
          void pushSupplyToCloud(authUser.uid, latestSupply)
            .then(() => clearPendingSupplySyncId(id))
            .catch(() => queuePendingSupplySyncId(id));
        }
      });
      expenseSyncTimersRef.current.forEach((timer, id) => {
        window.clearTimeout(timer);
        expenseSyncTimersRef.current.delete(id);
        const latestExpense = latestSnapshotRef.current.expenses.find((e) => e.id === id);
        if (latestExpense) {
          void pushExpenseToCloud(authUser.uid, latestExpense)
            .then(() => clearPendingExpenseSyncId(id))
            .catch(() => queuePendingExpenseSyncId(id));
        }
      });
    };

    const handleVisibilityFlush = () => {
      if (document.visibilityState === 'hidden') {
        flushDebouncedCloudSyncs();
      }
    };

    const handleOnlineReconnect = () => {
      clearBootstrapRetry();
      flushDebouncedCloudSyncs();
      if (!unsubscribeOrders) {
        void bootstrapCloud(true);
      } else {
        void pushPendingLocalChangesToCloud().catch(() => {});
      }
    };

    window.addEventListener('online', handleOnlineReconnect);
    window.addEventListener('pagehide', flushDebouncedCloudSyncs);
    window.addEventListener('beforeunload', flushDebouncedCloudSyncs);
    document.addEventListener('visibilitychange', handleVisibilityFlush);
    void bootstrapCloud(false);
    return () => {
      cancelled = true;
      clearBootstrapRetry();
      window.removeEventListener('online', handleOnlineReconnect);
      window.removeEventListener('pagehide', flushDebouncedCloudSyncs);
      window.removeEventListener('beforeunload', flushDebouncedCloudSyncs);
      document.removeEventListener('visibilitychange', handleVisibilityFlush);
      if (unsubscribeOrders) unsubscribeOrders();
      if (unsubscribeSupplies) unsubscribeSupplies();
      if (unsubscribeExpenses) unsubscribeExpenses();
      if (unsubscribeCatalog) unsubscribeCatalog();
      if (unsubscribeShop) unsubscribeShop();
    };
  }, [authReady, authUser]);

  const syncSingleOrderCloud = (order: SavedOrder) => {
    const existingTimer = orderSyncTimersRef.current.get(order.id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      orderSyncTimersRef.current.delete(order.id);
    }
    const user = authUserRef.current;
    if (user && user.emailVerified && navigator.onLine) {
      void pushOrderToCloud(user.uid, order)
        .then(() => {
          clearPendingOrderSyncId(order.id);
        })
        .catch(() => {
          queuePendingOrderSyncId(order.id);
        });
    } else {
      queuePendingOrderSyncId(order.id);
    }
  };

  const scheduleOrderCloudSync = (order: SavedOrder, delayMs = 900) => {
    // Queue immediately so closing, reloading, or going offline before debounce finishes never drops edits
    queuePendingOrderSyncId(order.id);
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !navigator.onLine) {
      return;
    }
    const prevTimer = orderSyncTimersRef.current.get(order.id);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      orderSyncTimersRef.current.delete(order.id);
      const activeUser = authUserRef.current;
      const latestOrder = latestSnapshotRef.current.orders.find((o) => o.id === order.id);
      if (activeUser && activeUser.emailVerified && navigator.onLine && latestOrder) {
        void pushOrderToCloud(activeUser.uid, latestOrder)
          .then(() => {
            clearPendingOrderSyncId(latestOrder.id);
          })
          .catch(() => {
            queuePendingOrderSyncId(latestOrder.id);
          });
      }
    }, delayMs);
    orderSyncTimersRef.current.set(order.id, timer);
  };

  const syncSingleCatalogItemCloud = (item: CatalogItem) => {
    clearPendingDeletedCatalogId(item.id);
    clearRemovedCatalogId(item.id);
    // Queue immediately before debounce so reloads/offline drops preserve every edit
    queuePendingCatalogSyncId(item.id);
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !navigator.onLine) {
      return;
    }
    const prevTimer = catalogSyncTimersRef.current.get(item.id);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      catalogSyncTimersRef.current.delete(item.id);
      const activeUser = authUserRef.current;
      const latestItem = latestSnapshotRef.current.catalog.find((c) => c.id === item.id);
      if (activeUser && activeUser.emailVerified && navigator.onLine && latestItem) {
        void pushCatalogItemToCloud(activeUser.uid, latestItem)
          .then(() => {
            clearPendingCatalogSyncId(latestItem.id);
          })
          .catch(() => {
            queuePendingCatalogSyncId(latestItem.id);
          });
      }
    }, 800);
    catalogSyncTimersRef.current.set(item.id, timer);
  };

  const syncSingleSupplyCloud = (supply: SupplyItem) => {
    clearPendingDeletedSupplyId(supply.id);
    // Queue immediately before debounce so reloads/offline drops preserve every edit
    queuePendingSupplySyncId(supply.id);
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !navigator.onLine) {
      return;
    }
    const prevTimer = supplySyncTimersRef.current.get(supply.id);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      supplySyncTimersRef.current.delete(supply.id);
      const activeUser = authUserRef.current;
      const latestSupply = latestSnapshotRef.current.supplies.find((s) => s.id === supply.id);
      if (activeUser && activeUser.emailVerified && navigator.onLine && latestSupply) {
        void pushSupplyToCloud(activeUser.uid, latestSupply)
          .then(() => {
            clearPendingSupplySyncId(latestSupply.id);
          })
          .catch(() => {
            queuePendingSupplySyncId(latestSupply.id);
          });
      }
    }, 750);
    supplySyncTimersRef.current.set(supply.id, timer);
  };

  const syncSingleExpenseCloud = (expense: ExpenseItem) => {
    clearPendingDeletedExpenseId(expense.id);
    queuePendingExpenseSyncId(expense.id);
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !navigator.onLine) {
      return;
    }
    const prevTimer = expenseSyncTimersRef.current.get(expense.id);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      expenseSyncTimersRef.current.delete(expense.id);
      const activeUser = authUserRef.current;
      const latestExpense = latestSnapshotRef.current.expenses.find((e) => e.id === expense.id);
      if (activeUser && activeUser.emailVerified && navigator.onLine && latestExpense) {
        void pushExpenseToCloud(activeUser.uid, latestExpense)
          .then(() => {
            clearPendingExpenseSyncId(latestExpense.id);
          })
          .catch(() => {
            queuePendingExpenseSyncId(latestExpense.id);
          });
      }
    }, 600);
    expenseSyncTimersRef.current.set(expense.id, timer);
  };

  const handleUpdateShopWithCloud = (nextShop: ShopProfile) => {
    commitShop(nextShop);
    // Queue immediately before debounce so reloads/offline drops preserve studio settings
    setPendingShopSync(true);
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !navigator.onLine) {
      return;
    }
    if (shopSyncTimerRef.current) window.clearTimeout(shopSyncTimerRef.current);
    shopSyncTimerRef.current = window.setTimeout(() => {
      shopSyncTimerRef.current = null;
      const activeUser = authUserRef.current;
      if (activeUser && activeUser.emailVerified && navigator.onLine) {
        void pushShopProfileToCloud(activeUser.uid, latestSnapshotRef.current.shop)
          .then(() => {
            setPendingShopSync(false);
          })
          .catch(() => {
            setPendingShopSync(true);
          });
      }
    }, 1000);
  };

  const refreshDriveFilesList = async (tokenOverride?: string | null) => {
    if (!navigator.onLine) return;
    const token = tokenOverride ?? (await getAccessToken());
    if (!token) return;
    setDriveBusy(true);
    try {
      const [files, folder] = await Promise.all([
        listDriveBackupAndSheetFiles(token),
        findExistingStudioDriveFolder(token).catch(() => null),
      ]);
      setDriveFiles(files);
      setStudioDriveFolder(folder);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to list Google Drive files.');
    } finally {
      setDriveBusy(false);
    }
  };

  const refreshCalendarData = async (
    tokenOverride?: string | null,
    calendarIdOverride?: string
  ) => {
    if (!navigator.onLine) return;
    const token = tokenOverride ?? (await getAccessToken());
    if (!token) return;
    setCalendarBusy(true);
    try {
      const userCalendars = await listUserCalendars(token);
      setCalendars(userCalendars);
      const preferredId =
        calendarIdOverride ||
        (userCalendars.some((c) => c.id === selectedCalendarId)
          ? selectedCalendarId
          : userCalendars.find((c) => c.primary)?.id || userCalendars[0]?.id || 'primary');
      setSelectedCalendarId(preferredId);
      const events = await listUpcomingCalendarEvents(token, preferredId);
      setCalendarEvents(events);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load Google Calendar schedule.');
    } finally {
      setCalendarBusy(false);
    }
  };

  const handleSelectCalendar = (calendarId: string) => {
    setSelectedCalendarId(calendarId);
    void refreshCalendarData(null, calendarId);
  };

  const handleGoogleSignIn = async (requestWorkspace = false, loginHint?: string) => {
    if (!navigator.onLine) {
      const msg = 'You are currently offline. Connect to the internet to sign in with Google.';
      setAuthError(msg);
      showToast(msg);
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { user, accessToken } = await googleSignIn(requestWorkspace, loginHint);
      setAuthUser(user);
      setWorkspaceToken(accessToken);
      setAuthError(null);
      const label = user.email || user.displayName || 'Google user';
      if (accessToken) {
        showToast(
          user.email?.toLowerCase() === STUDIO_DRIVE_EMAIL
            ? `Connected ${STUDIO_DRIVE_EMAIL} Google Drive, Sheets & Calendar.`
            : `Signed in as ${label}. Drive, Sheets & Calendar connected.`
        );
        void refreshDriveFilesList(accessToken);
        void refreshCalendarData(accessToken);
      } else if (isStudioMemberEmail(user.email)) {
        setStudioDriveFolder(null);
        showToast(`Signed in as ${label}. Connected to shared Press & Pixel Cebu studio sync.`);
      } else {
        setStudioDriveFolder(null);
        showToast(`Signed in as ${label}.`);
      }
    } catch (err) {
      const msg = formatGoogleAuthError(err, requestWorkspace);
      setAuthError(msg);
      showToast(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConnectStudioDrive = async () => {
    if (!navigator.onLine) {
      const msg = 'You are currently offline. Connect to the internet to link Google Drive.';
      setAuthError(msg);
      showToast(msg);
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { user, accessToken } = await googleSignIn(true, STUDIO_DRIVE_EMAIL);
      setAuthUser(user);
      setWorkspaceToken(accessToken);
      setAuthError(null);
      if (accessToken) {
        setDriveBusy(true);
        try {
          const folder = await findOrCreateStudioDriveFolder(accessToken);
          setStudioDriveFolder(folder);
          const files = await listDriveBackupAndSheetFiles(accessToken);
          setDriveFiles(files);
          void refreshCalendarData(accessToken);
          showToast(
            `Connected ${user.email || STUDIO_DRIVE_EMAIL} Google Drive (${folder.name}).`
          );
        } catch (driveErr) {
          const msg =
            driveErr instanceof Error
              ? driveErr.message
              : `Signed in as ${user.email || STUDIO_DRIVE_EMAIL}, but Drive folder setup failed.`;
          setAuthError(msg);
          showToast(msg);
        } finally {
          setDriveBusy(false);
        }
      }
    } catch (err) {
      const msg = formatGoogleAuthError(err, true);
      setAuthError(msg);
      showToast(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleShareStudioDriveFolder = async () => {
    const token = await getAccessToken();
    if (!token) {
      await handleConnectStudioDrive();
      return;
    }
    let folder = studioDriveFolder;
    if (!folder) {
      setDriveBusy(true);
      try {
        folder = await findOrCreateStudioDriveFolder(token);
        setStudioDriveFolder(folder);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to prepare studio Drive folder.');
        setDriveBusy(false);
        return;
      } finally {
        setDriveBusy(false);
      }
    }
    const targetFolder = folder;
    const myEmail = authUser?.email?.toLowerCase() || '';
    const teammates = STUDIO_MEMBER_EMAILS.filter((email) => email.toLowerCase() !== myEmail);
    setConfirmDialog({
      title: 'Share Studio Drive Folder with Team?',
      description: `Grant Editor access to the Google Drive folder "${targetFolder.name}" so your team can save, view, and restore the same backups and Sheets.`,
      details: [
        `Folder: ${targetFolder.name}`,
        ...teammates.map((email) => `Editor: ${email}`),
      ],
      confirmLabel: 'Share Folder',
      tone: 'primary',
      onConfirm: async () => {
        const freshToken = await getAccessToken();
        if (!freshToken) {
          showToast('Google Drive session expired. Please reconnect.');
          return;
        }
        const res = await shareDriveFolderWithTeam(freshToken, targetFolder.id, [...teammates]);
        if (res.failed.length === 0) {
          showToast(
            `Shared "${targetFolder.name}" with ${res.shared.length} studio account(s).`
          );
        } else {
          showToast(
            `Shared with ${res.shared.length} account(s); could not share with: ${res.failed.join(', ')}.`
          );
        }
      },
    });
  };

  const handleLogout = async () => {
    await logout();
    clearDocMetaCache();
    setAuthUser(null);
    setAuthError(null);
    setWorkspaceToken(null);
    setDriveFiles([]);
    setStudioDriveFolder(null);
    setCalendars([]);
    setCalendarEvents([]);
    setSelectedCalendarId('primary');
    showToast('Signed out of Google account. Local offline data remains saved.');
  };

  const handleSyncAllToFirestore = async () => {
    if (!navigator.onLine) {
      showToast('You are offline. All edits are saved locally and will sync when back online.');
      return;
    }
    if (!authUser) {
      await handleGoogleSignIn(false);
      return;
    }
    if (!authUser.emailVerified) {
      showToast('Please verify your Google email address before syncing.');
      return;
    }
    try {
      const reachable = await testConnection(true);
      if (!reachable) {
        showToast(
          'Cloud Firestore backend is temporarily unreachable. Your data is saved locally and will sync when reconnected.'
        );
        return;
      }
      await ensureUserAccountDoc(authUser);
      for (const delId of getPendingDeletedOrderIds()) {
        await deleteOrderFromCloud(authUser.uid, delId);
        clearPendingDeletedOrderId(delId);
      }
      for (const delCatalogId of getPendingDeletedCatalogIds()) {
        await deleteCatalogItemFromCloud(authUser.uid, delCatalogId);
        clearPendingDeletedCatalogId(delCatalogId);
      }
      for (const delSupplyId of getPendingDeletedSupplyIds()) {
        await deleteSupplyFromCloud(authUser.uid, delSupplyId);
        clearPendingDeletedSupplyId(delSupplyId);
      }
      await pushShopProfileToCloud(authUser.uid, latestSnapshotRef.current.shop);
      setPendingShopSync(false);
      const allOrders = latestSnapshotRef.current.orders.filter(
        (o) => !isPermanentlyRemovedOrder(o)
      );
      await Promise.all(
        allOrders.map(async (o) => {
          await pushOrderToCloud(authUser.uid, o);
          clearPendingOrderSyncId(o.id);
        })
      );
      const defaultsMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
      const pendingCatalogSet = new Set(getPendingCatalogSyncIds());
      const modifiedCatalog = latestSnapshotRef.current.catalog.filter((item) => {
        if (pendingCatalogSet.has(item.id)) return true;
        const def = defaultsMap.get(item.id);
        return !def || JSON.stringify(item) !== JSON.stringify(def);
      });
      await Promise.all(
        modifiedCatalog.map(async (item) => {
          await pushCatalogItemToCloud(authUser.uid, item);
          clearPendingCatalogSyncId(item.id);
        })
      );
      const allSupplies = latestSnapshotRef.current.supplies;
      await Promise.all(
        allSupplies.map(async (sup) => {
          await pushSupplyToCloud(authUser.uid, sup);
          clearPendingSupplySyncId(sup.id);
        })
      );
      const allExpenses = latestSnapshotRef.current.expenses;
      await Promise.all(
        allExpenses.map(async (exp) => {
          await pushExpenseToCloud(authUser.uid, exp);
          clearPendingExpenseSyncId(exp.id);
        })
      );
      showToast(
        `Synced ${allOrders.length} order(s), ${modifiedCatalog.length} catalog item(s), ${allSupplies.length} supply log(s), ${allExpenses.length} expense(s) & studio settings to Firestore.`
      );
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        showToast(
          'Cloud Firestore backend is temporarily unreachable. All changes are safely saved locally.'
        );
      } else {
        showToast(err instanceof Error ? err.message : 'Cloud sync failed.');
      }
    }
  };

  const buildBackupPayload = (): WorkspaceBackupPayload => ({
    version: 2,
    exportedAt: new Date().toISOString(),
    shop: latestSnapshotRef.current.shop,
    catalog: latestSnapshotRef.current.catalog,
    orders: latestSnapshotRef.current.orders,
    supplies: latestSnapshotRef.current.supplies,
    expenses: latestSnapshotRef.current.expenses,
    session: latestSnapshotRef.current.session,
  });

  const handleCreateDriveBackup = async () => {
    const token = await getAccessToken();
    if (!token) {
      await handleConnectStudioDrive();
      return;
    }
    setDriveBusy(true);
    try {
      let folder = studioDriveFolder;
      if (!folder) {
        folder = await findOrCreateStudioDriveFolder(token).catch(() => null);
        if (folder) setStudioDriveFolder(folder);
      }
      const filename = `press-pixel-cebu-backup-${getLocalDateISO()}.json`;
      await createDriveBackup(token, buildBackupPayload(), filename, folder?.id);
      showToast(
        folder
          ? `Saved ${filename} to "${folder.name}" in Google Drive.`
          : `Saved ${filename} to your Google Drive.`
      );
      await refreshDriveFilesList(token);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Drive backup failed.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleOverwriteDriveBackup = (file: DriveFileSummary) => {
    setConfirmDialog({
      title: 'Overwrite Google Drive Backup?',
      description: `Replace the contents of "${file.name}" in your Google Drive with your current studio orders, inventory, and settings?`,
      details: [
        `File: ${file.name}`,
        `Current Orders: ${latestSnapshotRef.current.orders.length}`,
      ],
      confirmLabel: 'Overwrite File',
      tone: 'primary',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          showToast('Google Workspace session expired. Please reconnect.');
          return;
        }
        await updateDriveBackup(token, file.id, buildBackupPayload());
        showToast(`Updated "${file.name}" in Google Drive.`);
        await refreshDriveFilesList(token);
      },
    });
  };

  const handleRestoreDriveBackup = (file: DriveFileSummary) => {
    setConfirmDialog({
      title: 'Restore Backup from Google Drive?',
      description: `Restoring "${file.name}" will replace your current local settings, inventory, and orders with the saved backup.`,
      details: [`Backup File: ${file.name}`],
      confirmLabel: 'Restore Workspace',
      tone: 'primary',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          showToast('Google Workspace session expired. Please reconnect.');
          return;
        }
        const payload = await downloadDriveBackupJson(token, file.id);
        handleRestoreFullBackup(payload);
      },
    });
  };

  const handleTrashDriveFile = (file: DriveFileSummary) => {
    setConfirmDialog({
      title: 'Move Google Drive File to Trash?',
      description: `Move "${file.name}" to your Google Drive Trash? You can still recover it from Drive Trash for 30 days.`,
      details: [`File: ${file.name}`],
      confirmLabel: 'Move to Trash',
      tone: 'danger',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          showToast('Google Workspace session expired. Please reconnect.');
          return;
        }
        await trashDriveFile(token, file.id);
        setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
        showToast(`Moved "${file.name}" to Google Drive Trash.`);
      },
    });
  };

  const handleCreateOrdersSheet = async () => {
    const token = await getAccessToken();
    if (!token) {
      await handleGoogleSignIn(true);
      return;
    }
    const allOrders = latestSnapshotRef.current.orders;
    if (allOrders.length === 0) {
      showToast('Add at least one order before exporting to Google Sheets.');
      return;
    }
    setDriveBusy(true);
    try {
      const result = await createOrdersSpreadsheet(token, allOrders);
      let folder = studioDriveFolder;
      if (!folder) {
        folder = await findOrCreateStudioDriveFolder(token).catch(() => null);
        if (folder) setStudioDriveFolder(folder);
      }
      if (folder) {
        await moveFileToDriveFolder(token, result.spreadsheetId, folder.id).catch(() => undefined);
      }
      setLastSpreadsheetUrl(result.spreadsheetUrl);
      showToast(
        folder
          ? `Exported ${allOrders.length} order(s) to Google Sheet inside "${folder.name}".`
          : `Exported ${allOrders.length} order(s) to a new Google Sheet.`
      );
      await refreshDriveFilesList(token);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Sheets export failed.');
    } finally {
      setDriveBusy(false);
    }
  };

  const confirmAndSyncSpreadsheet = async (token: string, spreadsheetId: string, name: string) => {
    const meta = await getSpreadsheetMetadata(token, spreadsheetId);
    const firstTab = meta.sheets[0]?.title || 'Orders Tracker';
    const allOrders = latestSnapshotRef.current.orders;
    setConfirmDialog({
      title: 'Update Google Sheet with Order Tracker?',
      description: `Replace rows in tab "${firstTab}" of "${meta.title || name}" with all ${allOrders.length} saved order(s)?`,
      details: [
        `Spreadsheet: ${meta.title || name}`,
        `Target Sheet Tab: ${firstTab}`,
        `Orders to Write: ${allOrders.length}`,
      ],
      confirmLabel: 'Sync Orders to Sheet',
      tone: 'primary',
      onConfirm: async () => {
        const res = await syncOrdersToExistingSheet(token, spreadsheetId, firstTab, allOrders);
        setLastSpreadsheetUrl(res.spreadsheetUrl);
        showToast(`Synced ${allOrders.length} order(s) to "${meta.title}" (${firstTab}).`);
      },
    });
  };

  const handlePickWithGooglePicker = async (mode: 'backup' | 'spreadsheet' | 'all' = 'all') => {
    const token = await getAccessToken();
    if (!token) {
      await handleGoogleSignIn(true);
      return;
    }
    try {
      const picked = await openGooglePicker(token, mode);
      if (!picked) return;
      if (
        picked.mimeType === 'application/vnd.google-apps.spreadsheet' ||
        mode === 'spreadsheet'
      ) {
        await confirmAndSyncSpreadsheet(token, picked.id, picked.name);
      } else if (
        picked.mimeType === 'application/json' ||
        picked.name.toLowerCase().endsWith('.json')
      ) {
        handleRestoreDriveBackup({
          id: picked.id,
          name: picked.name,
          mimeType: picked.mimeType,
          webViewLink: picked.url,
        });
      } else {
        showToast(`Selected "${picked.name}". Pick a .json backup to restore or a Google Sheet to sync.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Picker failed.');
    }
  };

  const getSelectedCalendarName = () =>
    calendars.find((c) => c.id === selectedCalendarId)?.summary || 'Primary Google Calendar';

  const handleSyncOrderToCalendar = async (order: SavedOrder) => {
    const token = await getAccessToken();
    if (!token) {
      await handleGoogleSignIn(true);
      return;
    }
    const calName = getSelectedCalendarName();
    setConfirmDialog({
      title: 'Schedule Order in Google Calendar?',
      description: `Create or update the due-date event for #${order.invoiceNumber} (${order.customer.name || 'Walk-in Client'}) in "${calName}"?`,
      details: [
        `Order #: ${order.invoiceNumber}`,
        `Due Date: ${order.customer.dueDate || order.customer.orderDate}`,
        `Fulfillment: ${order.customer.deliveryMethod}`,
        `Calendar: ${calName}`,
      ],
      confirmLabel: 'Sync Event to Calendar',
      tone: 'primary',
      onConfirm: async () => {
        const freshToken = await getAccessToken();
        if (!freshToken) {
          showToast('Google Workspace session expired. Please reconnect.');
          return;
        }
        const res = await upsertOrderCalendarEvent(freshToken, order, selectedCalendarId);
        showToast(
          `${res.action === 'updated' ? 'Updated' : 'Added'} Google Calendar event for #${order.invoiceNumber}.`
        );
        await refreshCalendarData(freshToken, selectedCalendarId);
      },
    });
  };

  const handleSyncAllOrdersToCalendar = async () => {
    const token = await getAccessToken();
    if (!token) {
      await handleGoogleSignIn(true);
      return;
    }
    const activeOrders = latestSnapshotRef.current.orders.filter((o) => o.status !== 'Cancelled');
    if (activeOrders.length === 0) {
      showToast('No active orders to sync to Google Calendar.');
      return;
    }
    const calName = getSelectedCalendarName();
    setConfirmDialog({
      title: 'Sync All Active Orders to Google Calendar?',
      description: `Create or update Google Calendar due-date events for ${activeOrders.length} active order(s) in "${calName}"?`,
      details: [
        `Active Orders: ${activeOrders.length}`,
        `Target Calendar: ${calName}`,
        'Existing order events are updated in place without duplicates.',
      ],
      confirmLabel: 'Sync Orders to Calendar',
      tone: 'primary',
      onConfirm: async () => {
        const freshToken = await getAccessToken();
        if (!freshToken) {
          showToast('Google Workspace session expired. Please reconnect.');
          return;
        }
        let createdCount = 0;
        let updatedCount = 0;
        for (const order of activeOrders) {
          const res = await upsertOrderCalendarEvent(freshToken, order, selectedCalendarId);
          if (res.action === 'updated') updatedCount += 1;
          else createdCount += 1;
        }
        showToast(
          `Synced ${activeOrders.length} order(s) to Google Calendar (${createdCount} added, ${updatedCount} updated).`
        );
        await refreshCalendarData(freshToken, selectedCalendarId);
      },
    });
  };

  const handleDeleteCalendarEvent = (ev: CalendarEventSummary) => {
    const calName = getSelectedCalendarName();
    const when = ev.start?.date || ev.start?.dateTime || 'Scheduled date';
    setConfirmDialog({
      title: 'Delete Google Calendar Event?',
      description: `Permanently delete "${ev.summary || 'Untitled Event'}" from "${calName}"?`,
      details: [`Event: ${ev.summary || 'Untitled Event'}`, `When: ${when}`, `Calendar: ${calName}`],
      confirmLabel: 'Delete Event',
      tone: 'danger',
      onConfirm: async () => {
        const freshToken = await getAccessToken();
        if (!freshToken) {
          showToast('Google Workspace session expired. Please reconnect.');
          return;
        }
        await deleteCalendarEvent(freshToken, ev.id, selectedCalendarId);
        setCalendarEvents((prev) => prev.filter((item) => item.id !== ev.id));
        showToast(`Deleted "${ev.summary || 'Calendar event'}" from Google Calendar.`);
      },
    });
  };

  const totals = useMemo(
    () => calculateQuoteTotals(catalog, quantities, pricing),
    [catalog, quantities, pricing]
  );

  const syncLinkedOrderWithItems = (
    nextCatalog: CatalogItem[],
    nextQuantities: Record<string, number>
  ) => {
    if (!editingOrderId) return;
    const existing = latestSnapshotRef.current.orders.find((o) => o.id === editingOrderId);
    if (!existing) return;

    const prevDeducted = existing.stockDeducted ?? (existing.status === 'Cancelled' ? {} : existing.quantities);
    const nextDeducted = existing.status === 'Cancelled' ? {} : { ...nextQuantities };
    const syncedCatalog = applyStockDeltas(prevDeducted, nextDeducted, nextCatalog);
    const nextTotals = calculateQuoteTotals(syncedCatalog, nextQuantities, pricing);

    const updatedOrders = commitOrders((prev) =>
      prev.map((o) =>
        o.id === existing.id
          ? {
              ...o,
              quantities: { ...nextQuantities },
              stockDeducted: nextDeducted,
              catalogSnapshot: syncedCatalog
                .filter((c) => (nextQuantities[c.id] || 0) > 0)
                .map((c) => ({ ...c })),
              totals: nextTotals,
              updatedAt: new Date().toISOString(),
            }
          : o
      )
    );
    const linked = updatedOrders.find((o) => o.id === existing.id);
    if (linked) scheduleOrderCloudSync(linked);
  };

  const handleChangeQty = (itemId: string, qty: number) => {
    const nextQuantities = { ...quantities };
    if (qty <= 0) {
      delete nextQuantities[itemId];
    } else {
      nextQuantities[itemId] = qty;
    }
    setQuantities(nextQuantities);
    syncLinkedOrderWithItems(latestSnapshotRef.current.catalog, nextQuantities);
  };

  const handleUpdateCatalogItem = (itemId: string, patch: Partial<CatalogItem>) => {
    const nextCatalog = commitCatalog((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    );
    const updatedItem = nextCatalog.find((item) => item.id === itemId);
    if (updatedItem) {
      syncSingleCatalogItemCloud(updatedItem);
    }
    if (editingOrderId && (quantities[itemId] || 0) > 0) {
      const nextTotals = calculateQuoteTotals(nextCatalog, quantities, pricing);
      const updatedOrders = commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? {
                ...o,
                catalogSnapshot: nextCatalog
                  .filter((c) => (quantities[c.id] || 0) > 0)
                  .map((c) => ({ ...c })),
                totals: nextTotals,
                updatedAt: new Date().toISOString(),
              }
            : o
        )
      );
      const linked = updatedOrders.find((o) => o.id === editingOrderId);
      if (linked) scheduleOrderCloudSync(linked);
    }
  };

  const handleAddCustomItem = (item: CatalogItem, initialQty: number) => {
    const nextCatalog = commitCatalog((prev) => [item, ...prev]);
    syncSingleCatalogItemCloud(item);
    const nextQuantities = { ...quantities, [item.id]: initialQty };
    setQuantities(nextQuantities);
    syncLinkedOrderWithItems(nextCatalog, nextQuantities);
    showToast(`Added "${item.name}" to quote.`);
  };

  const handleDeleteCustomItem = (itemId: string) => {
    const pendingTimer = catalogSyncTimersRef.current.get(itemId);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      catalogSyncTimersRef.current.delete(itemId);
    }
    clearPendingCatalogSyncId(itemId);
    queuePendingDeletedCatalogId(itemId);
    addRemovedCatalogId(itemId);
    const deletedItem = latestSnapshotRef.current.catalog.find((item) => item.id === itemId);
    const nextCatalog = commitCatalog((prev) => prev.filter((item) => item.id !== itemId));
    const user = authUserRef.current;
    if (user && user.emailVerified && navigator.onLine) {
      void deleteCatalogItemFromCloud(user.uid, itemId)
        .then(() => {
          clearPendingDeletedCatalogId(itemId);
        })
        .catch(() => {});
    }
    const nextQuantities = { ...quantities };
    delete nextQuantities[itemId];
    setQuantities(nextQuantities);
    syncLinkedOrderWithItems(nextCatalog, nextQuantities);
    if (deletedItem) {
      showToast(`Removed "${deletedItem.name}" from catalog & inventory.`);
    }
  };

  const handleResetDefaultQuote = () => {
    setEditingOrderId(null);
    setInvoiceNumber(generateInvoiceNumber(shop.invoicePrefix));
    setDocumentType('Quotation');
    setCustomer(createBlankCustomer());
    setPricing(createDefaultPricing());
    setQuantities(getDefaultQuantities());
    setDownpaymentPaid(0);
    setDeliveryPaidAmount(0);
    setOrderStatus('Quoted (Pending DP)');
    showToast('Reset to default sample quote.');
  };

  const handleClearAll = () => {
    setEditingOrderId(null);
    setInvoiceNumber(generateInvoiceNumber(shop.invoicePrefix));
    setDocumentType('Quotation');
    setCustomer(createBlankCustomer());
    setPricing(createDefaultPricing());
    setQuantities({});
    setDownpaymentPaid(0);
    setDeliveryPaidAmount(0);
    setOrderStatus('Quoted (Pending DP)');
    showToast('Cleared all quote items.');
  };

  const handleCopyQuote = async () => {
    if (totals.lines.length === 0 && totals.layoutFee === 0) return;
    const text = buildCopyQuoteText(shop, invoiceNumber, customer, pricing, totals);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('Quote copied to clipboard!');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const copiedOk = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (copiedOk) {
          setCopied(true);
          showToast('Quote copied to clipboard!');
          setTimeout(() => setCopied(false), 2200);
          return;
        }
      } catch {
        // Ignore fallback failure
      }
      showToast('Unable to access clipboard.');
    }
  };

  const applyStockDeltas = (
    prevDeducted: Record<string, number>,
    nextDeducted: Record<string, number>,
    baseCatalog?: CatalogItem[]
  ): CatalogItem[] => {
    const allIds = new Set([...Object.keys(prevDeducted), ...Object.keys(nextDeducted)]);
    const sourceCatalog = baseCatalog ?? latestSnapshotRef.current.catalog;
    if (allIds.size === 0) return sourceCatalog;

    const changedItems: CatalogItem[] = [];
    const nextCatalog = commitCatalog(
      sourceCatalog.map((item) => {
        if (!allIds.has(item.id)) return item;
        const delta = (nextDeducted[item.id] || 0) - (prevDeducted[item.id] || 0);
        if (delta === 0) return item;
        const updated = {
          ...item,
          stockQty: Math.max(0, item.stockQty - delta),
          soldCount: Math.max(0, (item.soldCount || 0) + delta),
        };
        changedItems.push(updated);
        return updated;
      })
    );
    for (const item of changedItems) {
      syncSingleCatalogItemCloud(item);
    }
    return nextCatalog;
  };

  const handleSaveOrder = () => {
    const hasClientInfo = customer.name.trim() !== '' || customer.contact.trim() !== '';
    if (totals.grandTotal <= 0 && !hasClientInfo) {
      showToast('Add at least one item, fee, or customer name before saving.');
      return;
    }

    const now = new Date().toISOString();
    const existing = editingOrderId
      ? latestSnapshotRef.current.orders.find((o) => o.id === editingOrderId)
      : null;

    if (existing) {
      const prevDeducted = existing.stockDeducted ?? existing.quantities ?? {};
      const nextDeducted =
        existing.status === 'Cancelled' ? {} : { ...quantities };
      const syncedCatalog = applyStockDeltas(prevDeducted, nextDeducted);
      const syncedTotals = calculateQuoteTotals(syncedCatalog, quantities, pricing);

      const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
      let nextStatus = orderStatus;
      if (totalReceived >= syncedTotals.grandTotal && syncedTotals.grandTotal > 0) {
        if (
          nextStatus !== 'Fully Paid — In Production' &&
          nextStatus !== 'Ready for Pickup / Delivery'
        ) {
          nextStatus = 'Fully Paid — Completed';
        }
      } else if (
        downpaymentPaid >= syncedTotals.requiredDownpayment &&
        downpaymentPaid > 0 &&
        nextStatus === 'Quoted (Pending DP)'
      ) {
        nextStatus = '50% DP Paid — In Production';
      }

      const updated: SavedOrder = {
        ...existing,
        invoiceNumber,
        documentType,
        customer,
        quantities: { ...quantities },
        stockDeducted: nextDeducted,
        catalogSnapshot: syncedCatalog
          .filter((c) => (quantities[c.id] || 0) > 0)
          .map((c) => ({ ...c })),
        pricing: { ...pricing },
        totals: syncedTotals,
        dpPaidAmount: totalReceived,
        downpaymentPaid,
        deliveryPaidAmount,
        status: nextStatus,
        updatedAt: now,
      };
      setOrderStatus(nextStatus);
      commitOrders((prev) => prev.map((o) => (o.id === existing.id ? updated : o)));
      syncSingleOrderCloud(updated);
      showToast(`Updated ${invoiceNumber} & saved to Order Tracker!`);
    } else {
      const nextDeducted = { ...quantities };
      const syncedCatalog = applyStockDeltas({}, nextDeducted);
      const syncedTotals = calculateQuoteTotals(syncedCatalog, quantities, pricing);

      const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
      const initialStatus: OrderStatus =
        totalReceived >= syncedTotals.grandTotal && syncedTotals.grandTotal > 0
          ? orderStatus === 'Fully Paid — In Production' ||
            orderStatus === 'Ready for Pickup / Delivery'
            ? orderStatus
            : 'Fully Paid — Completed'
          : downpaymentPaid >= syncedTotals.requiredDownpayment && downpaymentPaid > 0
          ? '50% DP Paid — In Production'
          : orderStatus;

      const newOrder: SavedOrder = {
        id: `ord-${Date.now()}`,
        invoiceNumber,
        documentType,
        customer: {
          ...customer,
          name: customer.name.trim() || 'Walk-in / Online Client',
        },
        quantities: { ...quantities },
        stockDeducted: nextDeducted,
        catalogSnapshot: syncedCatalog
          .filter((c) => (quantities[c.id] || 0) > 0)
          .map((c) => ({ ...c })),
        pricing: { ...pricing },
        totals: syncedTotals,
        dpPaidAmount: totalReceived,
        downpaymentPaid,
        deliveryPaidAmount,
        status: initialStatus,
        createdAt: now,
        updatedAt: now,
      };
      setOrderStatus(initialStatus);
      commitOrders((prev) => [newOrder, ...prev]);
      syncSingleOrderCloud(newOrder);
      setEditingOrderId(newOrder.id);
      showToast(`Saved ${newOrder.invoiceNumber} to Order Tracker!`);
    }
  };

  const handleSaveAsNewOrder = () => {
    const hasClientInfo = customer.name.trim() !== '' || customer.contact.trim() !== '';
    if (totals.grandTotal <= 0 && !hasClientInfo) {
      showToast('Add at least one item, fee, or customer name before saving.');
      return;
    }

    const now = new Date().toISOString();
    const existing = editingOrderId
      ? latestSnapshotRef.current.orders.find((o) => o.id === editingOrderId)
      : null;

    const nextInvoiceRef =
      existing && existing.invoiceNumber === invoiceNumber
        ? generateInvoiceNumber(shop.invoicePrefix)
        : invoiceNumber.trim() || generateInvoiceNumber(shop.invoicePrefix);

    const nextDeducted = { ...quantities };
    const syncedCatalog = applyStockDeltas({}, nextDeducted);
    const syncedTotals = calculateQuoteTotals(syncedCatalog, quantities, pricing);

    const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
    const initialStatus: OrderStatus =
      totalReceived >= syncedTotals.grandTotal && syncedTotals.grandTotal > 0
        ? orderStatus === 'Fully Paid — In Production' ||
          orderStatus === 'Ready for Pickup / Delivery'
          ? orderStatus
          : 'Fully Paid — Completed'
        : downpaymentPaid >= syncedTotals.requiredDownpayment && downpaymentPaid > 0
        ? '50% DP Paid — In Production'
        : orderStatus;

    const newOrder: SavedOrder = {
      id: `ord-${Date.now()}`,
      invoiceNumber: nextInvoiceRef,
      documentType,
      customer: {
        ...customer,
        name: customer.name.trim() || 'Walk-in / Online Client',
      },
      quantities: { ...quantities },
      stockDeducted: nextDeducted,
      catalogSnapshot: syncedCatalog
        .filter((c) => (quantities[c.id] || 0) > 0)
        .map((c) => ({ ...c })),
      pricing: { ...pricing },
      totals: syncedTotals,
      dpPaidAmount: totalReceived,
      downpaymentPaid,
      deliveryPaidAmount,
      status: initialStatus,
      createdAt: now,
      updatedAt: now,
    };
    setInvoiceNumber(nextInvoiceRef);
    setOrderStatus(initialStatus);
    commitOrders((prev) => [newOrder, ...prev]);
    syncSingleOrderCloud(newOrder);
    setEditingOrderId(newOrder.id);
    showToast(`Saved new order ${newOrder.invoiceNumber} to Order Tracker!`);
  };

  const handleLoadOrder = (order: SavedOrder, targetTab: ActiveTab = 'calculator') => {
    const snapshot = Array.isArray(order.catalogSnapshot) ? order.catalogSnapshot : [];
    if (snapshot.length > 0) {
      commitCatalog((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        const missingItems = snapshot
          .filter((i) => i && typeof i.id === 'string' && !existingIds.has(i.id))
          .map((i) => ({
            ...i,
            stockQty: typeof i.stockQty === 'number' ? i.stockQty : 0,
            lowStockThreshold: typeof i.lowStockThreshold === 'number' ? i.lowStockThreshold : 5,
            soldCount: typeof i.soldCount === 'number' ? i.soldCount : 0,
          }));
        return missingItems.length > 0 ? [...missingItems, ...prev] : prev;
      });
    }
    const resolved = resolveOrderPayments({
      grandTotal: order.totals?.grandTotal ?? 0,
      requiredDownpayment: order.totals?.requiredDownpayment ?? 0,
      dpPaidAmount: order.dpPaidAmount ?? 0,
      downpaymentPaid: order.downpaymentPaid,
      deliveryPaidAmount: order.deliveryPaidAmount,
      status: order.status,
    });
    setEditingOrderId(order.id);
    setInvoiceNumber(order.invoiceNumber || generateInvoiceNumber(shop.invoicePrefix));
    setDocumentType(order.documentType === 'Sales Invoice' ? 'Sales Invoice' : 'Quotation');
    setCustomer({ ...createBlankCustomer(), ...(order.customer || {}) });
    setPricing(normalizePricingDefaults(order.pricing));
    setQuantities(order.quantities && typeof order.quantities === 'object' ? { ...order.quantities } : {});
    setDownpaymentPaid(resolved.downpaymentPaid);
    setDeliveryPaidAmount(resolved.deliveryPaidAmount);
    setOrderStatus(order.status || 'Quoted (Pending DP)');
    setActiveTab(targetTab);
  };

  const handleDuplicateOrder = (order: SavedOrder) => {
    const newRef = generateInvoiceNumber(shop.invoicePrefix);
    const now = new Date().toISOString();
    const nextDeducted = { ...order.quantities };
    applyStockDeltas({}, nextDeducted);
    const copy: SavedOrder = {
      ...order,
      id: `ord-${Date.now()}`,
      invoiceNumber: newRef,
      stockDeducted: nextDeducted,
      dpPaidAmount: 0,
      downpaymentPaid: 0,
      deliveryPaidAmount: 0,
      status: 'Quoted (Pending DP)',
      createdAt: now,
      updatedAt: now,
    };
    commitOrders((prev) => [copy, ...prev]);
    syncSingleOrderCloud(copy);
    showToast(`Duplicated order as ${newRef} & updated inventory.`);
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    const target = latestSnapshotRef.current.orders.find((o) => o.id === orderId);
    if (target) {
      const prevDeducted = target.stockDeducted ?? (target.status === 'Cancelled' ? {} : target.quantities);
      const nextDeducted = status === 'Cancelled' ? {} : { ...target.quantities };
      applyStockDeltas(prevDeducted, nextDeducted);

      const resolved = resolveOrderPayments({
        grandTotal: target.totals.grandTotal,
        requiredDownpayment: target.totals.requiredDownpayment,
        dpPaidAmount: target.dpPaidAmount,
        downpaymentPaid: target.downpaymentPaid,
        deliveryPaidAmount: target.deliveryPaidAmount,
        status: target.status,
      });

      let nextDp = resolved.downpaymentPaid;
      let nextDelivery = resolved.deliveryPaidAmount;
      if (status === 'Fully Paid — Completed' && target.totals.grandTotal > 0 && !resolved.isFullyPaid) {
        nextDelivery = Math.max(0, Number((target.totals.grandTotal - nextDp).toFixed(2)));
      } else if (
        status === 'Fully Paid — In Production' &&
        target.totals.grandTotal > 0 &&
        !resolved.isFullyPaid
      ) {
        nextDp = Number(target.totals.grandTotal.toFixed(2));
        nextDelivery = 0;
      }
      const nextTotal = Number((nextDp + nextDelivery).toFixed(2));

      const updatedList = commitOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status,
                stockDeducted: nextDeducted,
                dpPaidAmount: nextTotal,
                downpaymentPaid: nextDp,
                deliveryPaidAmount: nextDelivery,
                updatedAt: new Date().toISOString(),
              }
            : o
        )
      );
      const updatedOrder = updatedList.find((o) => o.id === orderId);
      if (updatedOrder) syncSingleOrderCloud(updatedOrder);

      if (editingOrderId === orderId) {
        setOrderStatus(status);
        setDownpaymentPaid(nextDp);
        setDeliveryPaidAmount(nextDelivery);
      }
      showToast(`Saved status: ${status}`);
      return;
    }

    const fallbackUpdated = commitOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, status, updatedAt: new Date().toISOString() } : o
      )
    );
    const fallbackOrder = fallbackUpdated.find((o) => o.id === orderId);
    if (fallbackOrder) syncSingleOrderCloud(fallbackOrder);
  };

  const handleUpdateOrderPayment = (orderId: string, paidAmount: number) => {
    const target = latestSnapshotRef.current.orders.find((o) => o.id === orderId);
    let updatedDp = paidAmount;
    let updatedDelivery = 0;

    if (target) {
      const existing = resolveOrderPayments({
        grandTotal: target.totals.grandTotal,
        requiredDownpayment: target.totals.requiredDownpayment,
        dpPaidAmount: target.dpPaidAmount,
        downpaymentPaid: target.downpaymentPaid,
        deliveryPaidAmount: target.deliveryPaidAmount,
        status: target.status,
      });

      if (paidAmount >= existing.downpaymentPaid && existing.downpaymentPaid > 0) {
        updatedDp = existing.downpaymentPaid;
        updatedDelivery = Number((paidAmount - updatedDp).toFixed(2));
      } else if (
        paidAmount >= target.totals.grandTotal &&
        target.totals.grandTotal > 0 &&
        existing.downpaymentPaid === 0
      ) {
        updatedDp = 0;
        updatedDelivery = Number(paidAmount.toFixed(2));
      } else {
        updatedDp = Number(paidAmount.toFixed(2));
        updatedDelivery = 0;
      }
    }

    let resolvedStatusForActive: OrderStatus | null = null;
    const updatedList = commitOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        let nextStatus: OrderStatus = o.status;
        if (paidAmount >= o.totals.grandTotal && o.totals.grandTotal > 0) {
          if (
            o.status !== 'Fully Paid — In Production' &&
            o.status !== 'Ready for Pickup / Delivery'
          ) {
            nextStatus = 'Fully Paid — Completed';
          }
        } else if (
          o.status === 'Fully Paid — Completed' ||
          o.status === 'Fully Paid — In Production'
        ) {
          nextStatus =
            paidAmount >= o.totals.requiredDownpayment && paidAmount > 0
              ? '50% DP Paid — In Production'
              : 'Quoted (Pending DP)';
        } else if (
          paidAmount >= o.totals.requiredDownpayment &&
          paidAmount > 0 &&
          o.status === 'Quoted (Pending DP)'
        ) {
          nextStatus = '50% DP Paid — In Production';
        }
        resolvedStatusForActive = nextStatus;
        return {
          ...o,
          dpPaidAmount: Number(paidAmount.toFixed(2)),
          downpaymentPaid: updatedDp,
          deliveryPaidAmount: updatedDelivery,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      })
    );
    const updatedOrder = updatedList.find((o) => o.id === orderId);
    if (updatedOrder) syncSingleOrderCloud(updatedOrder);
    if (editingOrderId === orderId) {
      setDownpaymentPaid(updatedDp);
      setDeliveryPaidAmount(updatedDelivery);
      if (resolvedStatusForActive) setOrderStatus(resolvedStatusForActive);
    }
    showToast('Payment record saved.');
  };

  const handleQuickCreateOrder = (input: QuickOrderInput) => {
    const now = new Date().toISOString();
    const qty = Math.max(1, Math.round(input.qty || 1));
    const orderPricing: PricingSettings = {
      ...createDefaultPricing(),
      layoutFee: Math.max(0, input.layoutFee || 0),
    };

    const existingCatalogItem = input.catalogItemId
      ? latestSnapshotRef.current.catalog.find((c) => c.id === input.catalogItemId)
      : null;

    const hasExplicitPrice = Number.isFinite(input.unitPrice) && input.unitPrice > 0;
    const hasExplicitCost = Number.isFinite(input.unitCost) && input.unitCost > 0;

    const lineItem: CatalogItem = existingCatalogItem
      ? {
          ...existingCatalogItem,
          cost: hasExplicitCost ? Number(input.unitCost) : existingCatalogItem.cost,
          manualPrice: hasExplicitPrice ? Number(input.unitPrice) : existingCatalogItem.manualPrice,
        }
      : {
          id: `tracker-custom-${Date.now()}`,
          name: input.customItemName.trim() || 'Custom Print Job',
          category: 'Custom',
          unitLabel: 'pc',
          cost: Math.max(0, input.unitCost || 0),
          defaultQty: qty,
          manualPrice: Math.max(0, input.unitPrice || 0),
          stockQty: 0,
          lowStockThreshold: 0,
          soldCount: qty,
          isCustom: true,
        };

    const orderQuantities: Record<string, number> = { [lineItem.id]: qty };
    const orderTotals = calculateQuoteTotals([lineItem], orderQuantities, orderPricing);
    const nextDeducted: Record<string, number> =
      existingCatalogItem && input.status !== 'Cancelled' ? { [existingCatalogItem.id]: qty } : {};

    if (existingCatalogItem && input.status !== 'Cancelled') {
      applyStockDeltas({}, nextDeducted);
    }

    let dp = Math.max(0, input.downpaymentPaid || 0);
    let deliv = Math.max(0, input.deliveryPaidAmount || 0);
    let totalReceived = Number((dp + deliv).toFixed(2));
    let resolvedStatus = input.status;

    if (
      resolvedStatus === 'Fully Paid — Completed' &&
      orderTotals.grandTotal > 0 &&
      totalReceived < orderTotals.grandTotal
    ) {
      deliv = Math.max(0, Number((orderTotals.grandTotal - dp).toFixed(2)));
      totalReceived = Number((dp + deliv).toFixed(2));
    } else if (
      resolvedStatus === 'Fully Paid — In Production' &&
      orderTotals.grandTotal > 0 &&
      totalReceived < orderTotals.grandTotal
    ) {
      dp = Number(orderTotals.grandTotal.toFixed(2));
      deliv = 0;
      totalReceived = dp;
    } else if (totalReceived >= orderTotals.grandTotal && orderTotals.grandTotal > 0) {
      if (
        resolvedStatus !== 'Fully Paid — In Production' &&
        resolvedStatus !== 'Ready for Pickup / Delivery'
      ) {
        resolvedStatus = 'Fully Paid — Completed';
      }
    } else if (
      dp >= orderTotals.requiredDownpayment &&
      dp > 0 &&
      resolvedStatus === 'Quoted (Pending DP)'
    ) {
      resolvedStatus = '50% DP Paid — In Production';
    }

    const newOrder: SavedOrder = {
      id: `ord-${Date.now()}`,
      invoiceNumber: input.invoiceNumber?.trim() || generateInvoiceNumber(shop.invoicePrefix),
      documentType: input.documentType,
      customer: {
        ...input.customer,
        name: input.customer.name.trim() || 'Walk-in / Online Client',
      },
      quantities: orderQuantities,
      stockDeducted: nextDeducted,
      catalogSnapshot: [lineItem],
      pricing: orderPricing,
      totals: orderTotals,
      dpPaidAmount: totalReceived,
      downpaymentPaid: dp,
      deliveryPaidAmount: deliv,
      status: resolvedStatus,
      createdAt: now,
      updatedAt: now,
    };

    commitOrders((prev) => [newOrder, ...prev]);
    syncSingleOrderCloud(newOrder);
    showToast(`Saved ${newOrder.invoiceNumber} to Order Tracker!`);
  };

  const handleUpdateOrderDetails = (orderId: string, patch: OrderDetailsPatch) => {
    const target = latestSnapshotRef.current.orders.find((o) => o.id === orderId);
    if (!target) return;

    const prevDeducted =
      target.stockDeducted ?? (target.status === 'Cancelled' ? {} : target.quantities);
    const nextDeducted = patch.status === 'Cancelled' ? {} : { ...target.quantities };
    applyStockDeltas(prevDeducted, nextDeducted);

    let nextDp = Math.max(0, Number(patch.downpaymentPaid || 0));
    let nextDelivery = Math.max(0, Number(patch.deliveryPaidAmount || 0));
    let nextTotal = Number((nextDp + nextDelivery).toFixed(2));
    let nextStatus = patch.status;

    if (
      target.status !== 'Fully Paid — Completed' &&
      patch.status === 'Fully Paid — Completed' &&
      target.totals.grandTotal > 0 &&
      nextTotal < target.totals.grandTotal
    ) {
      nextDelivery = Math.max(0, Number((target.totals.grandTotal - nextDp).toFixed(2)));
      nextTotal = Number((nextDp + nextDelivery).toFixed(2));
    } else if (
      target.status !== 'Fully Paid — In Production' &&
      patch.status === 'Fully Paid — In Production' &&
      target.totals.grandTotal > 0 &&
      nextTotal < target.totals.grandTotal
    ) {
      nextDp = Number(target.totals.grandTotal.toFixed(2));
      nextDelivery = 0;
      nextTotal = nextDp;
    } else if (nextTotal >= target.totals.grandTotal && target.totals.grandTotal > 0) {
      if (
        nextStatus !== 'Fully Paid — In Production' &&
        nextStatus !== 'Ready for Pickup / Delivery'
      ) {
        nextStatus = 'Fully Paid — Completed';
      }
    } else if (
      (nextStatus === 'Fully Paid — Completed' || nextStatus === 'Fully Paid — In Production') &&
      nextTotal < target.totals.grandTotal &&
      target.totals.grandTotal > 0
    ) {
      nextStatus =
        nextDp >= target.totals.requiredDownpayment && nextDp > 0
          ? '50% DP Paid — In Production'
          : 'Quoted (Pending DP)';
    } else if (
      nextDp >= target.totals.requiredDownpayment &&
      nextDp > 0 &&
      nextStatus === 'Quoted (Pending DP)'
    ) {
      nextStatus = '50% DP Paid — In Production';
    }

    const updatedRef = patch.invoiceNumber.trim() || target.invoiceNumber;
    const updatedCustomer: CustomerDetails = {
      ...patch.customer,
      name: patch.customer.name.trim() || 'Walk-in / Online Client',
    };

    const updatedList = commitOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              invoiceNumber: updatedRef,
              documentType: patch.documentType,
              customer: updatedCustomer,
              stockDeducted: nextDeducted,
              dpPaidAmount: nextTotal,
              downpaymentPaid: nextDp,
              deliveryPaidAmount: nextDelivery,
              status: nextStatus,
              updatedAt: new Date().toISOString(),
            }
          : o
      )
    );
    const updatedOrder = updatedList.find((o) => o.id === orderId);
    if (updatedOrder) syncSingleOrderCloud(updatedOrder);

    if (editingOrderId === orderId) {
      setInvoiceNumber(updatedRef);
      setDocumentType(patch.documentType);
      setCustomer(updatedCustomer);
      setDownpaymentPaid(nextDp);
      setDeliveryPaidAmount(nextDelivery);
      setOrderStatus(nextStatus);
    }

    showToast(`Saved updated details for ${updatedRef}.`);
  };

  const handleUpdateInvoicePayments = (patch: {
    downpaymentPaid?: number;
    deliveryPaidAmount?: number;
    orderStatus?: OrderStatus;
    documentType?: 'Quotation' | 'Sales Invoice';
  }) => {
    const nextDp = patch.downpaymentPaid !== undefined ? Math.max(0, patch.downpaymentPaid) : downpaymentPaid;
    const nextDelivery =
      patch.deliveryPaidAmount !== undefined
        ? Math.max(0, patch.deliveryPaidAmount)
        : deliveryPaidAmount;
    const nextTotal = Number((nextDp + nextDelivery).toFixed(2));

    let nextStatus = patch.orderStatus ?? orderStatus;
    if (patch.orderStatus === undefined) {
      if (nextTotal >= totals.grandTotal && totals.grandTotal > 0) {
        if (
          orderStatus !== 'Fully Paid — In Production' &&
          orderStatus !== 'Ready for Pickup / Delivery'
        ) {
          nextStatus = 'Fully Paid — Completed';
        }
      } else if (
        (orderStatus === 'Fully Paid — Completed' || orderStatus === 'Fully Paid — In Production') &&
        totals.grandTotal > 0
      ) {
        nextStatus =
          nextDp >= totals.requiredDownpayment && nextDp > 0
            ? '50% DP Paid — In Production'
            : 'Quoted (Pending DP)';
      } else if (
        nextDp >= totals.requiredDownpayment &&
        nextDp > 0 &&
        nextStatus === 'Quoted (Pending DP)'
      ) {
        nextStatus = '50% DP Paid — In Production';
      }
    } else if (
      orderStatus !== 'Fully Paid — In Production' &&
      patch.orderStatus === 'Fully Paid — In Production' &&
      patch.downpaymentPaid === undefined &&
      nextTotal < totals.grandTotal &&
      totals.grandTotal > 0
    ) {
      const settledAdvance = Number(totals.grandTotal.toFixed(2));
      setDownpaymentPaid(settledAdvance);
      setDeliveryPaidAmount(0);
      setOrderStatus(nextStatus);
      if (patch.documentType) setDocumentType(patch.documentType);

      if (editingOrderId) {
        const updatedList = commitOrders((prev) =>
          prev.map((o) =>
            o.id === editingOrderId
              ? {
                  ...o,
                  status: nextStatus,
                  documentType: patch.documentType ?? o.documentType,
                  dpPaidAmount: settledAdvance,
                  downpaymentPaid: settledAdvance,
                  deliveryPaidAmount: 0,
                  updatedAt: new Date().toISOString(),
                }
              : o
          )
        );
        const linked = updatedList.find((o) => o.id === editingOrderId);
        if (linked) scheduleOrderCloudSync(linked);
      }
      return;
    } else if (
      orderStatus !== 'Fully Paid — Completed' &&
      patch.orderStatus === 'Fully Paid — Completed' &&
      patch.deliveryPaidAmount === undefined &&
      nextTotal < totals.grandTotal &&
      totals.grandTotal > 0
    ) {
      const settledDelivery = Math.max(0, Number((totals.grandTotal - nextDp).toFixed(2)));
      setDownpaymentPaid(nextDp);
      setDeliveryPaidAmount(settledDelivery);
      setOrderStatus(nextStatus);
      if (patch.documentType) setDocumentType(patch.documentType);

      if (editingOrderId) {
        const settledTotal = Number((nextDp + settledDelivery).toFixed(2));
        const updatedList = commitOrders((prev) =>
          prev.map((o) =>
            o.id === editingOrderId
              ? {
                  ...o,
                  status: nextStatus,
                  documentType: patch.documentType ?? o.documentType,
                  dpPaidAmount: settledTotal,
                  downpaymentPaid: nextDp,
                  deliveryPaidAmount: settledDelivery,
                  updatedAt: new Date().toISOString(),
                }
              : o
          )
        );
        const linked = updatedList.find((o) => o.id === editingOrderId);
        if (linked) scheduleOrderCloudSync(linked);
      }
      return;
    }

    setDownpaymentPaid(nextDp);
    setDeliveryPaidAmount(nextDelivery);
    setOrderStatus(nextStatus);
    if (patch.documentType) setDocumentType(patch.documentType);

    if (editingOrderId) {
      const updatedList = commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? {
                ...o,
                status: nextStatus,
                documentType: patch.documentType ?? o.documentType,
                dpPaidAmount: nextTotal,
                downpaymentPaid: nextDp,
                deliveryPaidAmount: nextDelivery,
                updatedAt: new Date().toISOString(),
              }
            : o
        )
      );
      const linked = updatedList.find((o) => o.id === editingOrderId);
      if (linked) scheduleOrderCloudSync(linked);
    }
  };

  const handleChangeCustomer = (next: CustomerDetails) => {
    setCustomer(next);
    if (editingOrderId) {
      const updatedList = commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? {
                ...o,
                customer: next,
                updatedAt: new Date().toISOString(),
              }
            : o
        )
      );
      const linked = updatedList.find((o) => o.id === editingOrderId);
      if (linked) scheduleOrderCloudSync(linked);
    }
  };

  const handleChangeInvoiceNumber = (val: string) => {
    setInvoiceNumber(val);
    if (editingOrderId) {
      const updatedList = commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? { ...o, invoiceNumber: val, updatedAt: new Date().toISOString() }
            : o
        )
      );
      const linked = updatedList.find((o) => o.id === editingOrderId);
      if (linked) scheduleOrderCloudSync(linked);
    }
  };

  const handleChangeDocumentType = (val: 'Quotation' | 'Sales Invoice') => {
    setDocumentType(val);
    if (editingOrderId) {
      const updatedList = commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? { ...o, documentType: val, updatedAt: new Date().toISOString() }
            : o
        )
      );
      const linked = updatedList.find((o) => o.id === editingOrderId);
      if (linked) scheduleOrderCloudSync(linked);
    }
  };

  const handleChangePricing = (next: PricingSettings) => {
    setPricing(next);
    if (editingOrderId) {
      const nextTotals = calculateQuoteTotals(latestSnapshotRef.current.catalog, quantities, next);
      const updatedList = commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? {
                ...o,
                pricing: next,
                totals: nextTotals,
                updatedAt: new Date().toISOString(),
              }
            : o
        )
      );
      const linked = updatedList.find((o) => o.id === editingOrderId);
      if (linked) scheduleOrderCloudSync(linked);
    }
  };

  const handleDeleteOrder = (orderId: string) => {
    const pendingTimer = orderSyncTimersRef.current.get(orderId);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      orderSyncTimersRef.current.delete(orderId);
    }
    const target = latestSnapshotRef.current.orders.find((o) => o.id === orderId);
    if (target && target.status !== 'Cancelled') {
      const prevDeducted = target.stockDeducted ?? target.quantities ?? {};
      applyStockDeltas(prevDeducted, {});
    }
    commitOrders((prev) => prev.filter((o) => o.id !== orderId));
    clearPendingOrderSyncId(orderId);
    queuePendingDeletedOrderId(orderId);
    const user = authUserRef.current;
    if (user && user.emailVerified && navigator.onLine) {
      void deleteOrderFromCloud(user.uid, orderId)
        .then(() => {
          clearPendingDeletedOrderId(orderId);
        })
        .catch(() => {});
    }
    if (editingOrderId === orderId) {
      setEditingOrderId(null);
    }
    showToast('Order removed and stock restored.');
  };

  const handleAddInventoryItem = (item: CatalogItem) => {
    clearRemovedCatalogId(item.id);
    clearPendingDeletedCatalogId(item.id);
    commitCatalog((prev) => [item, ...prev]);
    syncSingleCatalogItemCloud(item);
    showToast(`Added "${item.name}" (${item.stockQty} in stock) to Inventory.`);
  };

  const handleAddMasterItem = (item: CatalogItem) => {
    clearRemovedCatalogId(item.id);
    clearPendingDeletedCatalogId(item.id);
    commitCatalog((prev) => [item, ...prev]);
    syncSingleCatalogItemCloud(item);
    showToast(`Added "${item.name}" to Master Pricing & Inventory.`);
  };

  const handleRecordDirectSale = (itemId: string, qtySold: number) => {
    const target = latestSnapshotRef.current.catalog.find((i) => i.id === itemId);
    if (!target || target.stockQty <= 0) return;
    const actualSold = Math.min(qtySold, target.stockQty);
    const updatedCatalog = commitCatalog((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              stockQty: Math.max(0, item.stockQty - actualSold),
              soldCount: (item.soldCount || 0) + actualSold,
            }
          : item
      )
    );
    const updatedItem = updatedCatalog.find((i) => i.id === itemId);
    if (updatedItem) syncSingleCatalogItemCloud(updatedItem);
    showToast(`Sold ${actualSold}× ${target.name} (${target.stockQty - actualSold} left).`);
  };

  const handleImportOrders = (imported: SavedOrder[]) => {
    const valid = imported.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.invoiceNumber === 'string' &&
        item.totals &&
        !isPermanentlyRemovedOrder(item)
    );
    if (valid.length === 0) {
      showToast('No valid orders found in imported file.');
      return;
    }
    let freshOrders: SavedOrder[] = [];
    commitOrders((prev) => {
      const existingIds = new Set(prev.map((o) => o.id));
      freshOrders = valid.filter((v) => !existingIds.has(v.id));
      return [...freshOrders, ...prev];
    });
    for (const o of freshOrders) {
      clearPendingDeletedOrderId(o.id);
      syncSingleOrderCloud(o);
    }
    showToast(
      freshOrders.length > 0
        ? `Imported and saved ${freshOrders.length} orders.`
        : 'All orders in file are already in your tracker.'
    );
  };

  const syncOpenOrderTotalsWithCatalog = (nextCatalog: CatalogItem[]) => {
    if (!editingOrderId) return;
    const hasActiveItem = Object.keys(quantities).some((id) => (quantities[id] || 0) > 0);
    if (!hasActiveItem) return;
    const nextTotals = calculateQuoteTotals(nextCatalog, quantities, pricing);
    const updatedOrders = commitOrders((prev) =>
      prev.map((o) =>
        o.id === editingOrderId
          ? {
              ...o,
              catalogSnapshot: nextCatalog
                .filter((c) => (quantities[c.id] || 0) > 0)
                .map((c) => ({ ...c })),
              totals: nextTotals,
              updatedAt: new Date().toISOString(),
            }
          : o
      )
    );
    const linked = updatedOrders.find((o) => o.id === editingOrderId);
    if (linked) scheduleOrderCloudSync(linked);
  };

  const handleResetCatalogDefaults = () => {
    clearAllRemovedCatalogIds();
    const prevMap = new Map(latestSnapshotRef.current.catalog.map((i) => [i.id, i]));
    const next = commitCatalog(INITIAL_PRODUCTS);
    syncOpenOrderTotalsWithCatalog(next);
    for (const item of next) {
      const prev = prevMap.get(item.id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
        syncSingleCatalogItemCloud(item);
      }
    }
    showToast('Blank costs restored to default prices.');
  };

  const handleSyncAllMasterRates = () => {
    clearAllRemovedCatalogIds();
    const prevMap = new Map(latestSnapshotRef.current.catalog.map((i) => [i.id, i]));
    const next = commitCatalog((prev) => {
      const seen = new Set<string>();
      const updated = prev.map((item) => {
        seen.add(item.id);
        const master = MASTER_ENTRY_MAP.get(item.id);
        if (!master) return item;
        return {
          ...item,
          name: item.id === 'mug-white' ? item.name : master.name,
          category: master.category,
          cost: master.totalUnitCost,
          blankCost: master.blankCost,
          manualPrice: null,
          masterSection: master.masterSection,
          directRetail: master.directRetail,
          directMinFloor: master.directMinFloor,
          resellerBuy1_9: master.resellerBuy1_9,
          resellerBuy10_50: master.resellerBuy10_50,
          resellerBuy51Plus: master.resellerBuy51Plus,
          resellerMinFloor: master.resellerMinFloor,
          mandatoryMsrp: master.mandatoryMsrp,
        };
      });
      const missing = MASTER_CATALOG_ENTRIES.filter((m) => !seen.has(m.id)).map(
        masterEntryToCatalogItem
      );
      return [...updated, ...missing];
    });
    syncOpenOrderTotalsWithCatalog(next);
    for (const item of next) {
      const prev = prevMap.get(item.id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
        syncSingleCatalogItemCloud(item);
      }
    }
    showToast(`Synced all ${next.length} items to Master Costing & Pricing v13 rates (stock kept intact).`);
  };

  const handleAutoCategorizeCatalog = () => {
    const { nextCatalog, changedItems, movedCount, priceUpdatedCount } = autoCategorizeCatalogItems(
      latestSnapshotRef.current.catalog
    );
    if (changedItems.length === 0) {
      showToast('All items are already in the right section, tab, and pricing baseline.');
      return;
    }

    for (const item of changedItems) {
      clearRemovedCatalogId(item.id);
      clearPendingDeletedCatalogId(item.id);
      queuePendingCatalogSyncId(item.id);
    }

    commitCatalog(nextCatalog);
    syncOpenOrderTotalsWithCatalog(nextCatalog);

    const user = authUserRef.current;
    const isOnlineSignedIn = Boolean(user && user.emailVerified && navigator.onLine);
    if (isOnlineSignedIn && user) {
      const uid = user.uid;
      void (async () => {
        const BATCH_SIZE = 5;
        for (let i = 0; i < changedItems.length; i += BATCH_SIZE) {
          if (!navigator.onLine || authUserRef.current?.uid !== uid) break;
          const chunk = changedItems.slice(i, i + BATCH_SIZE);
          await Promise.allSettled(
            chunk.map(async (item) => {
              try {
                await pushCatalogItemToCloud(uid, item);
                clearPendingCatalogSyncId(item.id);
              } catch {
                queuePendingCatalogSyncId(item.id);
              }
            })
          );
        }
      })();
    }

    const parts: string[] = [];
    if (movedCount > 0) parts.push(`${movedCount} categorized`);
    if (priceUpdatedCount > 0) parts.push(`${priceUpdatedCount} prices backfilled`);
    showToast(
      `Updated ${changedItems.length} item(s) (${parts.join(', ')}). ${
        isOnlineSignedIn ? 'Auto-saved locally & syncing to cloud.' : 'Auto-saved offline (will sync when online).'
      }`
    );
  };

  const handleImportMasterItems = (
    itemsToSave: CatalogItem[],
    summary: { updatedCount: number; addedCount: number; fileName: string }
  ) => {
    if (itemsToSave.length === 0) return;

    const incomingMap = new Map(itemsToSave.map((item) => [item.id, item]));
    for (const item of itemsToSave) {
      clearRemovedCatalogId(item.id);
      clearPendingDeletedCatalogId(item.id);
      // Queue immediately so offline imports are preserved across reloads and sync once online
      queuePendingCatalogSyncId(item.id);
    }

    const nextAfterImport = commitCatalog((prev) => {
      const seen = new Set<string>();
      const updated = prev.map((existing) => {
        const replacement = incomingMap.get(existing.id);
        if (replacement) {
          seen.add(existing.id);
          return replacement;
        }
        return existing;
      });
      const added = itemsToSave.filter((item) => !seen.has(item.id));
      return [...added, ...updated];
    });
    syncOpenOrderTotalsWithCatalog(nextAfterImport);

    const user = authUserRef.current;
    const isOnlineSignedIn = Boolean(user && user.emailVerified && navigator.onLine);
    if (isOnlineSignedIn && user) {
      const uid = user.uid;
      void (async () => {
        const BATCH_SIZE = 5;
        for (let i = 0; i < itemsToSave.length; i += BATCH_SIZE) {
          if (!navigator.onLine || authUserRef.current?.uid !== uid) break;
          const chunk = itemsToSave.slice(i, i + BATCH_SIZE);
          await Promise.allSettled(
            chunk.map(async (item) => {
              try {
                await pushCatalogItemToCloud(uid, item);
                clearPendingCatalogSyncId(item.id);
              } catch {
                queuePendingCatalogSyncId(item.id);
              }
            })
          );
        }
      })();
    }

    const parts: string[] = [];
    if (summary.updatedCount > 0) parts.push(`${summary.updatedCount} updated`);
    if (summary.addedCount > 0) parts.push(`${summary.addedCount} added`);
    showToast(
      `Imported ${itemsToSave.length} item(s) (${parts.join(', ')}) from ${summary.fileName}. ${
        isOnlineSignedIn ? 'Auto-saved locally & syncing to cloud.' : 'Auto-saved offline (will sync when online).'
      }`
    );
  };

  const handleAddFromMasterToQuote = (itemId: string) => {
    const target = catalog.find((i) => i.id === itemId);
    const nextQty = (quantities[itemId] || 0) + 1;
    handleChangeQty(itemId, nextQty);
    if (target) {
      showToast(`Added ${target.name} to quote (${nextQty} pcs).`);
    }
  };

  const handleRestoreFullBackup = (payload: WorkspaceBackupPayload) => {
    if (payload.shop) {
      handleUpdateShopWithCloud(normalizeShopProfile(payload.shop));
    }
    if (Array.isArray(payload.catalog) && payload.catalog.length > 0) {
      const restoredCatalog = commitCatalog(normalizeCatalogItems(payload.catalog));
      const defaultsMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
      for (const item of restoredCatalog) {
        const def = defaultsMap.get(item.id);
        if (!def || JSON.stringify(def) !== JSON.stringify(item)) {
          syncSingleCatalogItemCloud(item);
        }
      }
    }
    if (Array.isArray(payload.orders)) {
      const validOrders = payload.orders.filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.invoiceNumber === 'string' &&
          item.totals &&
          !isPermanentlyRemovedOrder(item)
      );
      commitOrders(validOrders);
      for (const o of validOrders) {
        clearPendingDeletedOrderId(o.id);
        syncSingleOrderCloud(o);
      }
    }
    if (Array.isArray(payload.supplies)) {
      const validSupplies = payload.supplies.filter(
        (s) => s && typeof s.id === 'string' && typeof s.itemName === 'string'
      );
      commitSupplies(validSupplies);
      for (const sup of validSupplies) {
        clearPendingDeletedSupplyId(sup.id);
        syncSingleSupplyCloud(sup);
      }
    }
    if (Array.isArray(payload.expenses)) {
      const validExpenses = payload.expenses.filter(
        (e) =>
          e &&
          typeof e.id === 'string' &&
          typeof e.description === 'string' &&
          typeof e.amount === 'number'
      );
      commitExpenses(validExpenses);
      for (const exp of validExpenses) {
        clearPendingDeletedExpenseId(exp.id);
        syncSingleExpenseCloud(exp);
      }
    }
    if (payload.session) {
      const s = payload.session;
      if (s.activeTab && VALID_TABS.includes(s.activeTab)) setActiveTab(s.activeTab);
      setEditingOrderId(
        s.editingOrderId &&
          !(PERMANENTLY_REMOVED_ORDER_IDS as readonly string[]).includes(s.editingOrderId)
          ? s.editingOrderId
          : null
      );
      if (s.invoiceNumber) setInvoiceNumber(s.invoiceNumber);
      if (s.documentType) setDocumentType(s.documentType);
      if (s.customer) setCustomer({ ...createBlankCustomer(), ...s.customer });
      if (s.pricing) setPricing({ ...createDefaultPricing(), ...s.pricing });
      if (s.quantities) setQuantities(s.quantities);
      if (typeof s.downpaymentPaid === 'number') setDownpaymentPaid(Math.max(0, s.downpaymentPaid));
      if (typeof s.deliveryPaidAmount === 'number') {
        setDeliveryPaidAmount(Math.max(0, s.deliveryPaidAmount));
      }
      if (s.orderStatus) setOrderStatus(s.orderStatus);
    }
    showToast('Restored full workspace backup (settings, inventory, orders & active draft).');
  };

  const hasActiveQuote = totals.lines.length > 0 || totals.layoutFee > 0;
  const hasAnyClientInfo = customer.name.trim() !== '' || customer.contact.trim() !== '';
  const hasUnsavedCustomerOrQuote = !editingOrderId && (hasActiveQuote || hasAnyClientInfo);
  const activeEditingOrder = editingOrderId
    ? orders.find((o) => o.id === editingOrderId)
    : null;
  const alreadyDeductedMap = activeEditingOrder?.stockDeducted ?? {};

  const handleAddSupply = (item: SupplyItem) => {
    commitSupplies((prev) => [item, ...prev]);
    syncSingleSupplyCloud(item);
    showToast(`Logged ${item.itemName} (${item.variantColor !== 'N/A (Standard)' ? item.variantColor : item.specSize}).`);
  };

  const handleUpdateSupply = (supplyId: string, patch: Partial<SupplyItem>) => {
    const nowIso = new Date().toISOString();
    let updatedItem: SupplyItem | null = null;
    commitSupplies((prev) =>
      prev.map((item) => {
        if (item.id !== supplyId) return item;
        updatedItem = { ...item, ...patch, updatedAt: nowIso };
        return updatedItem;
      })
    );
    if (updatedItem) {
      syncSingleSupplyCloud(updatedItem);
    }
  };

  const handleDeleteSupply = (supplyId: string) => {
    const target = supplies.find((s) => s.id === supplyId);
    const pendingTimer = supplySyncTimersRef.current.get(supplyId);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      supplySyncTimersRef.current.delete(supplyId);
    }
    clearPendingSupplySyncId(supplyId);
    queuePendingDeletedSupplyId(supplyId);
    commitSupplies((prev) => prev.filter((s) => s.id !== supplyId));
    const user = authUserRef.current;
    if (user && user.emailVerified && navigator.onLine) {
      void deleteSupplyFromCloud(user.uid, supplyId)
        .then(() => {
          clearPendingDeletedSupplyId(supplyId);
        })
        .catch(() => {
          // Tombstone preserved offline
        });
    }
    if (target) {
      showToast(`Removed ${target.itemName} from supply log.`);
    }
  };

  const handleLoadStarterSupplies = () => {
    const starter = createStarterSupplies();
    commitSupplies(starter);
    for (const s of starter) {
      syncSingleSupplyCloud(s);
    }
    showToast('Loaded starter studio supplies (4 CMYK inks, A4 paper, thermal tape & mug carton).');
  };

  const handleAddExpense = (item: ExpenseItem) => {
    commitExpenses((prev) =>
      [item, ...prev.filter((e) => e.id !== item.id)].sort((a, b) => b.date.localeCompare(a.date))
    );
    syncSingleExpenseCloud(item);
    showToast(`Logged ${item.category}: ${item.description}.`);
  };

  const handleUpdateExpense = (expenseId: string, patch: Partial<ExpenseItem>) => {
    const nowIso = new Date().toISOString();
    let updatedItem: ExpenseItem | null = null;
    commitExpenses((prev) =>
      prev
        .map((item) => {
          if (item.id !== expenseId) return item;
          updatedItem = { ...item, ...patch, updatedAt: nowIso };
          return updatedItem;
        })
        .sort((a, b) => b.date.localeCompare(a.date))
    );
    if (updatedItem) {
      syncSingleExpenseCloud(updatedItem);
      showToast('Updated receipt entry.');
    }
  };

  const handleImportReceiptsBatch = (items: ExpenseItem[]) => {
    if (items.length === 0) return;
    let addedCount = 0;
    const toSync: ExpenseItem[] = [];
    commitExpenses((prev) => {
      const existingIds = new Set(prev.map((e) => e.id));
      const fresh = items.filter((item) => !existingIds.has(item.id));
      addedCount = fresh.length;
      toSync.push(...fresh);
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].sort((a, b) => b.date.localeCompare(a.date));
    });
    for (const exp of toSync) {
      syncSingleExpenseCloud(exp);
    }
    if (addedCount > 0) {
      showToast(`Added ${addedCount} receipt item(s) to your Budget log.`);
    } else {
      showToast('Those receipt items are already logged.');
    }
  };

  const handleDeleteExpense = (expenseId: string) => {
    const target = expenses.find((e) => e.id === expenseId);
    const pendingTimer = expenseSyncTimersRef.current.get(expenseId);
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      expenseSyncTimersRef.current.delete(expenseId);
    }
    clearPendingExpenseSyncId(expenseId);
    queuePendingDeletedExpenseId(expenseId);
    commitExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    const user = authUserRef.current;
    if (user && user.emailVerified && navigator.onLine) {
      void deleteExpenseFromCloud(user.uid, expenseId)
        .then(() => {
          clearPendingDeletedExpenseId(expenseId);
        })
        .catch(() => {
          // Tombstone preserved offline
        });
    }
    if (target) {
      showToast(`Removed "${target.description}" from expense log.`);
    }
  };

  const lowSuppliesCount = useMemo(() => {
    return supplies.filter((s) => {
      if (s.status === 'Finished / Empty') return false;
      if (s.status === 'Low — Buy Soon') return true;
      const total = getSupplyTotalUnits(s);
      return total > 0 && s.remainingUnits / total <= 0.25;
    }).length;
  }, [supplies]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onPrimarySave={handleSaveOrder}
        orderCount={orders.length}
        activeItemCount={
          hasActiveQuote || hasAnyClientInfo ? Math.max(1, totals.itemCount) : 0
        }
        lowSuppliesCount={lowSuppliesCount}
        logoUrl={shop.customLogoDataUrl}
        authUser={authUser}
        authLoading={authLoading}
        onGoogleSignIn={() => handleGoogleSignIn(false)}
        onLogout={handleLogout}
      />

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Explicit Confirmation Modal for Workspace API Mutations */}
      <ConfirmModal
        dialog={confirmDialog}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmDialog(null);
        }}
        onConfirm={async () => {
          if (!confirmDialog) return;
          setConfirmBusy(true);
          try {
            await confirmDialog.onConfirm();
            setConfirmDialog(null);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Action failed.');
          } finally {
            setConfirmBusy(false);
          }
        }}
      />

      {/* Live Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-5 bottom-5 z-50 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <main className="mx-auto max-w-[1280px] px-4 py-5 sm:px-6">
        {activeTab === 'calculator' && (
          <>
            <BrandBanner
              shop={shop}
              invoiceNumber={invoiceNumber}
              editingOrderId={editingOrderId}
              copied={copied}
              hasItems={hasActiveQuote || hasAnyClientInfo}
              onCopyQuote={handleCopyQuote}
              onOpenInvoice={() => setActiveTab('invoice')}
              onSaveOrder={handleSaveOrder}
              onSaveAsNewOrder={handleSaveAsNewOrder}
              onResetDefaultQuote={handleResetDefaultQuote}
              onClearAll={handleClearAll}
            />
            <QuoteCalculatorView
              shop={shop}
              onUpdateShop={handleUpdateShopWithCloud}
              invoiceNumber={invoiceNumber}
              onChangeInvoiceNumber={handleChangeInvoiceNumber}
              customer={customer}
              onChangeCustomer={handleChangeCustomer}
              pricing={pricing}
              onChangePricing={handleChangePricing}
              catalog={catalog}
              quantities={quantities}
              alreadyDeductedMap={alreadyDeductedMap}
              onChangeQty={handleChangeQty}
              onUpdateCatalogItem={handleUpdateCatalogItem}
              onAddCustomItem={handleAddCustomItem}
              onDeleteCustomItem={handleDeleteCustomItem}
              totals={totals}
            />
          </>
        )}

        {activeTab === 'invoice' && (
          <InvoiceView
            shop={shop}
            invoiceNumber={invoiceNumber}
            onChangeInvoiceNumber={handleChangeInvoiceNumber}
            documentType={documentType}
            onChangeDocumentType={handleChangeDocumentType}
            customer={customer}
            onChangeCustomer={handleChangeCustomer}
            pricing={pricing}
            totals={totals}
            dpPaidAmount={dpPaidAmount}
            downpaymentPaid={downpaymentPaid}
            deliveryPaidAmount={deliveryPaidAmount}
            orderStatus={orderStatus}
            editingOrderId={editingOrderId}
            onUpdateInvoicePayments={handleUpdateInvoicePayments}
            copied={copied}
            onCopyQuote={handleCopyQuote}
            onSaveOrder={handleSaveOrder}
            onSaveAsNewOrder={handleSaveAsNewOrder}
            onBackToCalculator={() => setActiveTab('calculator')}
          />
        )}

        {activeTab === 'orders' && (
          <OrderTrackerView
            orders={orders}
            catalog={catalog}
            invoicePrefix={shop.invoicePrefix}
            unsavedQuoteInfo={
              hasUnsavedCustomerOrQuote
                ? {
                    invoiceNumber,
                    customerName: customer.name.trim() || 'Walk-in / Online Client',
                    grandTotal: totals.grandTotal,
                    totalUnits: totals.totalUnits,
                  }
                : null
            }
            hasWorkspaceToken={Boolean(workspaceToken)}
            calendars={calendars}
            selectedCalendarId={selectedCalendarId}
            calendarEvents={calendarEvents}
            calendarBusy={calendarBusy}
            onSaveActiveQuote={handleSaveOrder}
            onCreateOrder={handleQuickCreateOrder}
            onUpdateOrderDetails={handleUpdateOrderDetails}
            onUpdateStatus={handleUpdateOrderStatus}
            onUpdatePayment={handleUpdateOrderPayment}
            onLoadOrder={(order) => handleLoadOrder(order, 'calculator')}
            onViewInvoice={(order) => handleLoadOrder(order, 'invoice')}
            onDuplicateOrder={handleDuplicateOrder}
            onDeleteOrder={handleDeleteOrder}
            onImportOrders={handleImportOrders}
            onStartNewQuote={() => {
              handleClearAll();
              setActiveTab('calculator');
            }}
            onExportGoogleSheet={handleCreateOrdersSheet}
            onSyncPickedGoogleSheet={() => handlePickWithGooglePicker('spreadsheet')}
            onSelectCalendar={handleSelectCalendar}
            onRefreshCalendar={() => void refreshCalendarData()}
            onSyncOrderToCalendar={handleSyncOrderToCalendar}
            onSyncAllOrdersToCalendar={handleSyncAllOrdersToCalendar}
            onDeleteCalendarEvent={handleDeleteCalendarEvent}
            onGoogleSignIn={() => handleGoogleSignIn(true)}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryView
            catalog={catalog}
            pricing={pricing}
            activeQuoteQuantities={quantities}
            alreadyDeductedMap={alreadyDeductedMap}
            onAddInventoryItem={handleAddInventoryItem}
            onUpdateCatalogItem={handleUpdateCatalogItem}
            onRecordDirectSale={handleRecordDirectSale}
            onDeleteItem={handleDeleteCustomItem}
          />
        )}

        {activeTab === 'supplies' && (
          <SuppliesView
            supplies={supplies}
            onAddSupply={handleAddSupply}
            onUpdateSupply={handleUpdateSupply}
            onDeleteSupply={handleDeleteSupply}
            onLoadStarterKit={handleLoadStarterSupplies}
            onSyncAllToFirestore={handleSyncAllToFirestore}
          />
        )}

        {activeTab === 'master' && (
          <MasterPricingView
            catalog={catalog}
            activeQuoteQuantities={quantities}
            onAddMasterItem={handleAddMasterItem}
            onImportMasterItems={handleImportMasterItems}
            onUpdateCatalogItem={handleUpdateCatalogItem}
            onDeleteCatalogItem={handleDeleteCustomItem}
            onAddToQuote={handleAddFromMasterToQuote}
            onSyncAllMasterRates={handleSyncAllMasterRates}
            onAutoCategorize={handleAutoCategorizeCatalog}
          />
        )}

        {activeTab === 'budget' && (
          <BudgetView
            orders={orders}
            expenses={expenses}
            onAddExpense={handleAddExpense}
            onUpdateExpense={handleUpdateExpense}
            onImportReceiptsBatch={handleImportReceiptsBatch}
            onDeleteExpense={handleDeleteExpense}
          />
        )}

        {activeTab === 'settings' && (
          <ShopSettingsView
            shop={shop}
            catalog={catalog}
            orders={orders}
            supplies={supplies}
            expenses={expenses}
            activeSession={currentSession}
            authUser={authUser}
            hasWorkspaceToken={Boolean(workspaceToken)}
            authLoading={authLoading}
            authError={authError}
            onDismissAuthError={() => setAuthError(null)}
            driveFiles={driveFiles}
            studioDriveFolder={studioDriveFolder}
            driveBusy={driveBusy}
            calendars={calendars}
            calendarEvents={calendarEvents}
            calendarBusy={calendarBusy}
            lastSpreadsheetUrl={lastSpreadsheetUrl}
            onUpdateShop={handleUpdateShopWithCloud}
            onResetCatalogDefaults={handleResetCatalogDefaults}
            onRestoreFullBackup={handleRestoreFullBackup}
            onGoogleSignIn={handleGoogleSignIn}
            onConnectStudioDrive={handleConnectStudioDrive}
            onShareStudioDriveFolder={handleShareStudioDriveFolder}
            onLogout={handleLogout}
            onSyncAllToFirestore={handleSyncAllToFirestore}
            onRefreshDriveFiles={() => refreshDriveFilesList()}
            onCreateDriveBackup={handleCreateDriveBackup}
            onOverwriteDriveBackup={handleOverwriteDriveBackup}
            onRestoreDriveBackup={handleRestoreDriveBackup}
            onTrashDriveFile={handleTrashDriveFile}
            onPickWithGooglePicker={handlePickWithGooglePicker}
            onCreateOrdersSheet={handleCreateOrdersSheet}
            onSyncAllOrdersToCalendar={handleSyncAllOrdersToCalendar}
            onRefreshCalendar={() => void refreshCalendarData()}
          />
        )}
      </main>

      <footer className="no-print mx-auto max-w-[1280px] px-4 py-6 text-center text-xs text-slate-400 sm:px-6">
        {shop.businessName} {shop.subBrand} · {shop.tagline} · All inventory, invoices, orders, settings &amp; active edits save automatically offline and to your cloud account.
      </footer>
    </div>
  );
}
