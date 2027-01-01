import { useEffect, useRef, useState } from 'react';
import {
  ActiveTab,
  CatalogItem,
  CustomerDetails,
  ExpenseItem,
  OrderStatus,
  PricingSettings,
  SavedOrder,
  ShopProfile,
  SupplyItem,
} from '../types/printshop';

export const STORAGE_KEYS = {
  SHOP: 'ppc_sub_shop_v2',
  CATALOG: 'ppc_sub_catalog_v2',
  ORDERS: 'ppc_sub_orders_v2',
  SEEDED: 'ppc_sub_orders_seeded_v2',
  SUPPLIES: 'ppc_sub_supplies_v2',
  SUPPLIES_SEEDED: 'ppc_sub_supplies_seeded_v2',
  EXPENSES: 'ppc_sub_expenses_v2',
  SESSION: 'ppc_sub_session_v2',
  UI_DRAFTS: 'ppc_sub_ui_drafts_v2',
  META: 'ppc_sub_meta_v2',
  DELETED_ORDERS: 'ppc_sub_deleted_orders_v2',
  DELETED_SUPPLIES: 'ppc_sub_deleted_supplies_v2',
  DELETED_EXPENSES: 'ppc_sub_deleted_expenses_v2',
} as const;

const LEGACY_STORAGE_KEYS = [
  'ppc_sub_shop_v1',
  'ppc_sub_catalog_v1',
  'ppc_sub_orders_v1',
  'ppc_sub_orders_seeded_v1',
  'ppc_sub_session_v1',
];

export interface ActiveSessionState {
  activeTab: ActiveTab;
  editingOrderId: string | null;
  invoiceNumber: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customer: CustomerDetails;
  pricing: PricingSettings;
  quantities: Record<string, number>;
  downpaymentPaid: number;
  deliveryPaidAmount: number;
  orderStatus: OrderStatus;
  updatedAt?: string;
}

export interface WorkspaceBackupPayload {
  version: number;
  exportedAt: string;
  shop: ShopProfile;
  catalog: CatalogItem[];
  orders: SavedOrder[];
  supplies?: SupplyItem[];
  expenses?: ExpenseItem[];
  session: ActiveSessionState;
}

const IDB_NAME = 'press_pixel_cebu_db';
const IDB_STORE = 'kv_store';
const IDB_VERSION = 1;
const DRAFTS_RECOVERED_EVENT = 'ppc-idb-drafts-recovered';

type TimestampMap = Record<string, number>;

let idbWriteQueue: Promise<void> = Promise.resolve();
let pendingIdbMeta: TimestampMap = {};
let draftsMemoryCache: Record<string, unknown> | null = null;
let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function readLocalTimestamps(): TimestampMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.META);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as TimestampMap) : {};
  } catch {
    return {};
  }
}

function writeLocalTimestamp(key: string, ts: number): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readLocalTimestamps();
    current[key] = ts;
    window.localStorage.setItem(STORAGE_KEYS.META, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalKeyTimestamp(key: string): number {
  return readLocalTimestamps()[key] ?? 0;
}

export function compactSavedOrders(list: SavedOrder[]): SavedOrder[] {
  return list.map((order) => {
    if (!order || !Array.isArray(order.catalogSnapshot)) return order;
    const qtyMap = order.quantities || {};
    const activeIds = new Set(Object.keys(qtyMap).filter((id) => (qtyMap[id] || 0) > 0));
    if (order.catalogSnapshot.length <= activeIds.size + 2) return order;
    return {
      ...order,
      catalogSnapshot: order.catalogSnapshot.filter((c) => activeIds.has(c.id)),
    };
  });
}

export function getMaxOrderUpdatedAt(list: SavedOrder[]): number {
  let maxTs = 0;
  for (const order of list) {
    const parsed = Date.parse(order?.updatedAt || order?.createdAt || '');
    if (!Number.isNaN(parsed) && parsed > maxTs) {
      maxTs = parsed;
    }
  }
  return maxTs;
}

export function getPendingDeletedOrderIds(): string[] {
  const raw = readStorageJson<string[]>(STORAGE_KEYS.DELETED_ORDERS);
  return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.length > 0) : [];
}

export function queuePendingDeletedOrderId(orderId: string): string[] {
  const existing = getPendingDeletedOrderIds();
  if (existing.includes(orderId)) return existing;
  const next = [...existing, orderId].slice(-200);
  writeStorageJson(STORAGE_KEYS.DELETED_ORDERS, next, true);
  return next;
}

export function clearPendingDeletedOrderId(orderId: string): string[] {
  const existing = getPendingDeletedOrderIds();
  if (!existing.includes(orderId)) return existing;
  const next = existing.filter((id) => id !== orderId);
  writeStorageJson(STORAGE_KEYS.DELETED_ORDERS, next, true);
  return next;
}

export function getPendingDeletedSupplyIds(): string[] {
  const raw = readStorageJson<string[]>(STORAGE_KEYS.DELETED_SUPPLIES);
  return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.length > 0) : [];
}

export function queuePendingDeletedSupplyId(supplyId: string): string[] {
  const existing = getPendingDeletedSupplyIds();
  if (existing.includes(supplyId)) return existing;
  const next = [...existing, supplyId].slice(-200);
  writeStorageJson(STORAGE_KEYS.DELETED_SUPPLIES, next, true);
  return next;
}

export function clearPendingDeletedSupplyId(supplyId: string): string[] {
  const existing = getPendingDeletedSupplyIds();
  if (!existing.includes(supplyId)) return existing;
  const next = existing.filter((id) => id !== supplyId);
  writeStorageJson(STORAGE_KEYS.DELETED_SUPPLIES, next, true);
  return next;
}

export function getPendingDeletedExpenseIds(): string[] {
  const raw = readStorageJson<string[]>(STORAGE_KEYS.DELETED_EXPENSES);
  return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.length > 0) : [];
}

export function queuePendingDeletedExpenseId(expenseId: string): string[] {
  const existing = getPendingDeletedExpenseIds();
  if (existing.includes(expenseId)) return existing;
  const next = [...existing, expenseId].slice(-200);
  writeStorageJson(STORAGE_KEYS.DELETED_EXPENSES, next, true);
  return next;
}

export function clearPendingDeletedExpenseId(expenseId: string): string[] {
  const existing = getPendingDeletedExpenseIds();
  if (!existing.includes(expenseId)) return existing;
  const next = existing.filter((id) => id !== expenseId);
  writeStorageJson(STORAGE_KEYS.DELETED_EXPENSES, next, true);
  return next;
}

export function freeLegacyLocalStorageQuota(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
    const rawOrders = window.localStorage.getItem(STORAGE_KEYS.ORDERS);
    if (rawOrders && rawOrders.length > 60_000) {
      const parsed = JSON.parse(rawOrders);
      if (Array.isArray(parsed)) {
        const compacted = compactSavedOrders(parsed as SavedOrder[]);
        window.localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(compacted));
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });

  return cachedDbPromise;
}

export function idbMirrorSet(
  key: string,
  value: unknown,
  savedAt?: number
): Promise<void> {
  const ts = savedAt ?? Date.now();
  pendingIdbMeta = { ...pendingIdbMeta, [key]: ts };

  idbWriteQueue = idbWriteQueue
    .then(async () => {
      const db = await openIdb();
      if (!db) return;
      try {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          const store = tx.objectStore(IDB_STORE);
          store.put(value, key);
          const metaReq = store.get(STORAGE_KEYS.META);
          metaReq.onsuccess = () => {
            const existingMeta =
              metaReq.result && typeof metaReq.result === 'object'
                ? (metaReq.result as TimestampMap)
                : {};
            const merged: TimestampMap = {
              ...existingMeta,
              ...pendingIdbMeta,
              [key]: Math.max(existingMeta[key] ?? 0, pendingIdbMeta[key] ?? ts, ts),
            };
            pendingIdbMeta = merged;
            store.put(merged, STORAGE_KEYS.META);
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        });
      } catch {
        // Reset cached handle if connection became invalid
        cachedDbPromise = null;
      }
    })
    .catch(() => {
      cachedDbPromise = null;
    });

  return idbWriteQueue;
}

export async function idbMirrorGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    cachedDbPromise = null;
    return null;
  }
}

export async function idbGetTimestamps(): Promise<TimestampMap> {
  const meta = await idbMirrorGet<TimestampMap>(STORAGE_KEYS.META);
  return meta && typeof meta === 'object' ? { ...meta, ...pendingIdbMeta } : { ...pendingIdbMeta };
}

export function readStorageJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeStorageJson(
  key: string,
  value: unknown,
  mirrorToIdb = true
): boolean {
  const ts = Date.now();
  let ok = false;
  if (typeof window !== 'undefined') {
    const serialized = JSON.stringify(value);
    try {
      window.localStorage.setItem(key, serialized);
      writeLocalTimestamp(key, ts);
      ok = true;
    } catch {
      freeLegacyLocalStorageQuota();
      try {
        window.localStorage.setItem(key, serialized);
        writeLocalTimestamp(key, ts);
        ok = true;
      } catch {
        ok = false;
      }
    }
  }
  if (mirrorToIdb) {
    void idbMirrorSet(key, value, ts);
  }
  return ok;
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    const alreadyPersisted = await navigator.storage.persisted?.();
    if (alreadyPersisted) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

function getAllDraftsSnapshot(): Record<string, unknown> {
  if (draftsMemoryCache !== null) return draftsMemoryCache;
  const fromLocal = readStorageJson<Record<string, unknown>>(STORAGE_KEYS.UI_DRAFTS);
  draftsMemoryCache = fromLocal && typeof fromLocal === 'object' ? { ...fromLocal } : {};
  return draftsMemoryCache;
}

export async function recoverDraftsFromIdb(): Promise<void> {
  const existing = readStorageJson<Record<string, unknown>>(STORAGE_KEYS.UI_DRAFTS);
  const localTs = getLocalKeyTimestamp(STORAGE_KEYS.UI_DRAFTS);
  const idbMeta = await idbGetTimestamps();
  const idbTs = idbMeta[STORAGE_KEYS.UI_DRAFTS] ?? 0;

  if (existing && (localTs === 0 || idbTs <= localTs)) {
    draftsMemoryCache = { ...existing, ...(draftsMemoryCache ?? {}) };
    return;
  }

  const idbDrafts = await idbMirrorGet<Record<string, unknown>>(STORAGE_KEYS.UI_DRAFTS);
  if (idbDrafts && typeof idbDrafts === 'object') {
    const merged = { ...idbDrafts, ...(draftsMemoryCache ?? {}) };
    draftsMemoryCache = merged;
    writeStorageJson(STORAGE_KEYS.UI_DRAFTS, merged, false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(DRAFTS_RECOVERED_EVENT));
    }
  }
}

function readDraftSection<T>(sectionKey: string): Partial<T> | null {
  const allDrafts = getAllDraftsSnapshot();
  const section = allDrafts[sectionKey];
  if (!section || typeof section !== 'object') return null;
  return section as Partial<T>;
}

function writeDraftSection<T>(sectionKey: string, value: T, mirrorToIdb = true): void {
  const current = getAllDraftsSnapshot();
  const next = { ...current, [sectionKey]: value };
  draftsMemoryCache = next;
  writeStorageJson(STORAGE_KEYS.UI_DRAFTS, next, mirrorToIdb);
}

/**
 * Persists form drafts, search filters, and tab UI state synchronously to localStorage
 * and mirrors to IndexedDB, flushing on blur/pagehide/beforeunload/visibilitychange.
 */
export function usePersistedSectionState<T extends Record<string, unknown>>(
  sectionKey: string,
  defaults: T
): [T, (updater: T | ((prev: T) => T)) => void] {
  const hadDraftsOnMountRef = useRef<boolean>(
    readDraftSection<T>(sectionKey) !== null
  );
  const readyToOverwriteEmptyRef = useRef<boolean>(hadDraftsOnMountRef.current);

  const [state, setState] = useState<T>(() => {
    const saved = readDraftSection<T>(sectionKey);
    return saved ? { ...defaults, ...saved } : defaults;
  });

  const latestRef = useRef<T>(state);
  latestRef.current = state;

  const updateState = (updater: T | ((prev: T) => T)) => {
    readyToOverwriteEmptyRef.current = true;
    const prev = latestRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    latestRef.current = next;
    writeDraftSection(sectionKey, next, true);
    setState(next);
  };

  useEffect(() => {
    if (!readyToOverwriteEmptyRef.current) return;
    writeDraftSection(sectionKey, state, true);
  }, [sectionKey, state]);

  useEffect(() => {
    const flush = () => {
      if (!readyToOverwriteEmptyRef.current) return;
      writeDraftSection(sectionKey, latestRef.current, true);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const onDraftsRecovered = () => {
      const recovered = readDraftSection<T>(sectionKey);
      if (recovered) {
        readyToOverwriteEmptyRef.current = true;
        const merged = { ...defaults, ...recovered };
        latestRef.current = merged;
        setState(merged);
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('blur', flush);
    window.addEventListener(DRAFTS_RECOVERED_EVENT, onDraftsRecovered);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('freeze', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('blur', flush);
      window.removeEventListener(DRAFTS_RECOVERED_EVENT, onDraftsRecovered);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('freeze', flush);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionKey]);

  return [state, updateState];
}
