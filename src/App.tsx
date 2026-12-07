import { useEffect, useMemo, useRef, useState } from 'react';
import { BrandBanner } from './components/BrandBanner';
import { InventoryView } from './components/InventoryView';
import { InvoiceView } from './components/InvoiceView';
import { MasterPricingView } from './components/MasterPricingView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrderTrackerView } from './components/OrderTrackerView';
import { QuoteCalculatorView } from './components/QuoteCalculatorView';
import { ShopSettingsView } from './components/ShopSettingsView';
import { TopBar } from './components/TopBar';
import {
  createDefaultPricing,
  createSeedOrders,
  DEFAULT_SHOP_PROFILE,
  getDefaultQuantities,
  INITIAL_PRODUCTS,
} from './data/defaultCatalog';
import { MASTER_CATALOG_ENTRIES, MASTER_ENTRY_MAP, masterEntryToCatalogItem } from './data/masterPricingData';
import {
  ActiveTab,
  CatalogItem,
  CustomerDetails,
  OrderDetailsPatch,
  OrderStatus,
  PricingSettings,
  QuickOrderInput,
  SavedOrder,
  ShopProfile,
} from './types/printshop';
import {
  buildCopyQuoteText,
  calculateQuoteTotals,
  generateInvoiceNumber,
  getLocalDateISO,
  resolveOrderPayments,
} from './utils/formatters';
import {
  ActiveSessionState,
  getLocalKeyTimestamp,
  idbGetTimestamps,
  idbMirrorGet,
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

const VALID_TABS: ActiveTab[] = ['calculator', 'invoice', 'orders', 'inventory', 'master', 'settings'];

function normalizeCatalogItems(rawList: CatalogItem[]): CatalogItem[] {
  const defaultsMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
  const seenIds = new Set<string>();

  const normalized = rawList.map((item) => {
    seenIds.add(item.id);
    const fallback = defaultsMap.get(item.id);
    const master = MASTER_ENTRY_MAP.get(item.id);
    return {
      ...item,
      priceTiers: fallback?.priceTiers ?? item.priceTiers,
      masterSection: item.masterSection ?? master?.masterSection ?? fallback?.masterSection,
      blankCost:
        typeof item.blankCost === 'number'
          ? item.blankCost
          : master?.blankCost ?? fallback?.blankCost,
      directRetail:
        typeof item.directRetail === 'number'
          ? item.directRetail
          : master?.directRetail ?? fallback?.directRetail,
      directMinFloor:
        typeof item.directMinFloor === 'number'
          ? item.directMinFloor
          : master?.directMinFloor ?? fallback?.directMinFloor,
      resellerBuy1_9:
        typeof item.resellerBuy1_9 === 'number'
          ? item.resellerBuy1_9
          : master?.resellerBuy1_9 ?? fallback?.resellerBuy1_9,
      resellerBuy10_50:
        typeof item.resellerBuy10_50 === 'number'
          ? item.resellerBuy10_50
          : master?.resellerBuy10_50 ?? fallback?.resellerBuy10_50,
      resellerBuy51Plus:
        typeof item.resellerBuy51Plus === 'number'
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

  // Append any newly added Master Reference (v13 Sync) items not yet in stored catalog
  const missingMasterItems = MASTER_CATALOG_ENTRIES.filter((m) => !seenIds.has(m.id)).map(
    masterEntryToCatalogItem
  );

  return [...normalized, ...missingMasterItems];
}

export default function App() {
  const missingInLocalRef = useRef({
    shop: false,
    catalog: false,
    orders: false,
    session: false,
  });
  const userMutatedRef = useRef({
    shop: false,
    catalog: false,
    orders: false,
    session: false,
  });
  const idbRecoveryDoneRef = useRef(false);
  const seededInitialOrdersRef = useRef(false);

  const [shop, setShop] = useState<ShopProfile>(() => {
    const parsed = readStorageJson<Partial<ShopProfile>>(STORAGE_KEYS.SHOP);
    if (!parsed) missingInLocalRef.current.shop = true;
    return parsed ? { ...DEFAULT_SHOP_PROFILE, ...parsed } : DEFAULT_SHOP_PROFILE;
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
    const parsed = readStorageJson<SavedOrder[]>(STORAGE_KEYS.ORDERS);
    if (Array.isArray(parsed)) return parsed;
    missingInLocalRef.current.orders = true;
    try {
      const alreadySeeded = localStorage.getItem(STORAGE_KEYS.SEEDED);
      if (!alreadySeeded) {
        const seeded = createSeedOrders();
        seededInitialOrdersRef.current = true;
        localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
        return seeded;
      }
    } catch {
      // Fallback
    }
    return [];
  });

  const [savedSession] = useState<ActiveSessionState | null>(() => {
    const s = readStorageJson<ActiveSessionState>(STORAGE_KEYS.SESSION);
    if (!s) missingInLocalRef.current.session = true;
    return s;
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    savedSession?.activeTab && VALID_TABS.includes(savedSession.activeTab)
      ? savedSession.activeTab
      : 'calculator'
  );

  // Pre-loaded sample quote: 10 Yasen White Mugs, 10 Kanvas Dri-Fit White, 1 Crystal Plaque TY-1 = ₱2,765.00
  const [editingOrderId, setEditingOrderId] = useState<string | null>(() =>
    typeof savedSession?.editingOrderId === 'string' ? savedSession.editingOrderId : null
  );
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
    savedSession?.pricing
      ? { ...createDefaultPricing(), ...savedSession.pricing }
      : createDefaultPricing()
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

  useEffect(() => {
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.shop) return;
    writeStorageJson(STORAGE_KEYS.SHOP, shop);
  }, [shop]);

  useEffect(() => {
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.catalog) return;
    writeStorageJson(STORAGE_KEYS.CATALOG, catalog);
  }, [catalog]);

  useEffect(() => {
    if (!idbRecoveryDoneRef.current && missingInLocalRef.current.orders) return;
    writeStorageJson(STORAGE_KEYS.ORDERS, orders);
    try {
      localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    } catch {
      // Ignore storage quota errors
    }
  }, [orders]);

  useEffect(() => {
    if (!sessionMountedRef.current) {
      sessionMountedRef.current = true;
      if (!idbRecoveryDoneRef.current && missingInLocalRef.current.session) return;
    } else {
      userMutatedRef.current.session = true;
      missingInLocalRef.current.session = false;
    }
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
      let recoveredSession = false;

      if (
        !userMutatedRef.current.shop &&
        (missingInLocalRef.current.shop ||
          (idbMeta[STORAGE_KEYS.SHOP] ?? 0) > getLocalKeyTimestamp(STORAGE_KEYS.SHOP))
      ) {
        const idbShop = await idbMirrorGet<Partial<ShopProfile>>(STORAGE_KEYS.SHOP);
        if (!cancelled && !userMutatedRef.current.shop && idbShop) {
          const mergedShop = { ...DEFAULT_SHOP_PROFILE, ...idbShop };
          recoveredShop = true;
          latestSnapshotRef.current.shop = mergedShop;
          setShop(mergedShop);
          writeStorageJson(STORAGE_KEYS.SHOP, mergedShop, false);
        }
      }

      if (
        !userMutatedRef.current.catalog &&
        (missingInLocalRef.current.catalog ||
          (idbMeta[STORAGE_KEYS.CATALOG] ?? 0) > getLocalKeyTimestamp(STORAGE_KEYS.CATALOG))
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

      if (
        !userMutatedRef.current.orders &&
        (missingInLocalRef.current.orders ||
          (idbMeta[STORAGE_KEYS.ORDERS] ?? 0) > getLocalKeyTimestamp(STORAGE_KEYS.ORDERS))
      ) {
        const idbOrders = await idbMirrorGet<SavedOrder[]>(STORAGE_KEYS.ORDERS);
        if (!cancelled && !userMutatedRef.current.orders && Array.isArray(idbOrders)) {
          recoveredOrders = true;
          latestSnapshotRef.current.orders = idbOrders;
          setOrders(idbOrders);
          writeStorageJson(STORAGE_KEYS.ORDERS, idbOrders, false);
          try {
            localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
          } catch {
            // Ignore storage quota errors
          }
        }
      }

      if (
        !userMutatedRef.current.session &&
        (missingInLocalRef.current.session ||
          (idbMeta[STORAGE_KEYS.SESSION] ?? 0) > getLocalKeyTimestamp(STORAGE_KEYS.SESSION))
      ) {
        const idbSession = await idbMirrorGet<ActiveSessionState>(STORAGE_KEYS.SESSION);
        if (!cancelled && !userMutatedRef.current.session && idbSession) {
          recoveredSession = true;
          latestSnapshotRef.current.session = idbSession;
          if (idbSession.activeTab && VALID_TABS.includes(idbSession.activeTab)) {
            setActiveTab(idbSession.activeTab);
          }
          setEditingOrderId(idbSession.editingOrderId ?? null);
          if (idbSession.invoiceNumber) setInvoiceNumber(idbSession.invoiceNumber);
          if (idbSession.documentType) setDocumentType(idbSession.documentType);
          if (idbSession.customer) setCustomer({ ...createBlankCustomer(), ...idbSession.customer });
          if (idbSession.pricing) setPricing({ ...createDefaultPricing(), ...idbSession.pricing });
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

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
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

    commitOrders((prev) =>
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
    if (editingOrderId && (quantities[itemId] || 0) > 0) {
      const nextTotals = calculateQuoteTotals(nextCatalog, quantities, pricing);
      commitOrders((prev) =>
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
    }
  };

  const handleAddCustomItem = (item: CatalogItem, initialQty: number) => {
    const nextCatalog = commitCatalog((prev) => [item, ...prev]);
    const nextQuantities = { ...quantities, [item.id]: initialQty };
    setQuantities(nextQuantities);
    syncLinkedOrderWithItems(nextCatalog, nextQuantities);
    showToast(`Added "${item.name}" to quote.`);
  };

  const handleDeleteCustomItem = (itemId: string) => {
    const nextCatalog = commitCatalog((prev) => prev.filter((item) => item.id !== itemId));
    const nextQuantities = { ...quantities };
    delete nextQuantities[itemId];
    setQuantities(nextQuantities);
    syncLinkedOrderWithItems(nextCatalog, nextQuantities);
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

    return commitCatalog(
      sourceCatalog.map((item) => {
        if (!allIds.has(item.id)) return item;
        const delta = (nextDeducted[item.id] || 0) - (prevDeducted[item.id] || 0);
        if (delta === 0) return item;
        return {
          ...item,
          stockQty: Math.max(0, item.stockQty - delta),
          soldCount: Math.max(0, (item.soldCount || 0) + delta),
        };
      })
    );
  };

  const handleSaveOrder = () => {
    if (totals.grandTotal <= 0) {
      showToast('Add at least one item or fee before saving.');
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
        nextStatus = 'Fully Paid — Completed';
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
      showToast(`Updated ${invoiceNumber} & synced inventory stock!`);
    } else {
      const nextDeducted = { ...quantities };
      const syncedCatalog = applyStockDeltas({}, nextDeducted);
      const syncedTotals = calculateQuoteTotals(syncedCatalog, quantities, pricing);

      const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
      const initialStatus: OrderStatus =
        totalReceived >= syncedTotals.grandTotal && syncedTotals.grandTotal > 0
          ? 'Fully Paid — Completed'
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
      setEditingOrderId(newOrder.id);
      showToast(`Saved ${newOrder.invoiceNumber} & deducted inventory stock!`);
    }
  };

  const handleLoadOrder = (order: SavedOrder, targetTab: ActiveTab = 'calculator') => {
    commitCatalog((prev) => {
      const existingIds = new Set(prev.map((i) => i.id));
      const missingItems = order.catalogSnapshot
        .filter((i) => !existingIds.has(i.id))
        .map((i) => ({
          ...i,
          stockQty: typeof i.stockQty === 'number' ? i.stockQty : 0,
          lowStockThreshold: typeof i.lowStockThreshold === 'number' ? i.lowStockThreshold : 5,
          soldCount: typeof i.soldCount === 'number' ? i.soldCount : 0,
        }));
      return missingItems.length > 0 ? [...missingItems, ...prev] : prev;
    });
    const resolved = resolveOrderPayments({
      grandTotal: order.totals.grandTotal,
      requiredDownpayment: order.totals.requiredDownpayment,
      dpPaidAmount: order.dpPaidAmount,
      downpaymentPaid: order.downpaymentPaid,
      deliveryPaidAmount: order.deliveryPaidAmount,
      status: order.status,
    });
    setEditingOrderId(order.id);
    setInvoiceNumber(order.invoiceNumber);
    setDocumentType(order.documentType);
    setCustomer({ ...order.customer });
    setPricing({ ...order.pricing });
    setQuantities({ ...order.quantities });
    setDownpaymentPaid(resolved.downpaymentPaid);
    setDeliveryPaidAmount(resolved.deliveryPaidAmount);
    setOrderStatus(order.status);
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
      }
      const nextTotal = Number((nextDp + nextDelivery).toFixed(2));

      commitOrders((prev) =>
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

      if (editingOrderId === orderId) {
        setOrderStatus(status);
        setDownpaymentPaid(nextDp);
        setDeliveryPaidAmount(nextDelivery);
      }
      showToast(`Saved status: ${status}`);
      return;
    }

    commitOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, status, updatedAt: new Date().toISOString() } : o
      )
    );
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
    commitOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        let nextStatus: OrderStatus = o.status;
        if (paidAmount >= o.totals.grandTotal && o.totals.grandTotal > 0) {
          nextStatus = 'Fully Paid — Completed';
        } else if (
          paidAmount >= o.totals.requiredDownpayment &&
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

    const lineItem: CatalogItem = existingCatalogItem
      ? {
          ...existingCatalogItem,
          manualPrice:
            input.unitPrice > 0 ? Number(input.unitPrice) : existingCatalogItem.manualPrice,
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
    } else if (totalReceived >= orderTotals.grandTotal && orderTotals.grandTotal > 0) {
      resolvedStatus = 'Fully Paid — Completed';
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
      nextStatus === 'Fully Paid — Completed' &&
      target.totals.grandTotal > 0 &&
      nextTotal < target.totals.grandTotal
    ) {
      nextDelivery = Math.max(0, Number((target.totals.grandTotal - nextDp).toFixed(2)));
      nextTotal = Number((nextDp + nextDelivery).toFixed(2));
    } else if (nextTotal >= target.totals.grandTotal && target.totals.grandTotal > 0) {
      nextStatus = 'Fully Paid — Completed';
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

    commitOrders((prev) =>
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
        nextStatus = 'Fully Paid — Completed';
      } else if (
        nextDp >= totals.requiredDownpayment &&
        nextDp > 0 &&
        nextStatus === 'Quoted (Pending DP)'
      ) {
        nextStatus = '50% DP Paid — In Production';
      }
    } else if (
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
        commitOrders((prev) =>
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
      }
      return;
    }

    setDownpaymentPaid(nextDp);
    setDeliveryPaidAmount(nextDelivery);
    setOrderStatus(nextStatus);
    if (patch.documentType) setDocumentType(patch.documentType);

    if (editingOrderId) {
      commitOrders((prev) =>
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
    }
  };

  const handleChangeCustomer = (next: CustomerDetails) => {
    setCustomer(next);
    if (editingOrderId) {
      commitOrders((prev) =>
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
    }
  };

  const handleChangeInvoiceNumber = (val: string) => {
    setInvoiceNumber(val);
    if (editingOrderId) {
      commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? { ...o, invoiceNumber: val, updatedAt: new Date().toISOString() }
            : o
        )
      );
    }
  };

  const handleChangeDocumentType = (val: 'Quotation' | 'Sales Invoice') => {
    setDocumentType(val);
    if (editingOrderId) {
      commitOrders((prev) =>
        prev.map((o) =>
          o.id === editingOrderId
            ? { ...o, documentType: val, updatedAt: new Date().toISOString() }
            : o
        )
      );
    }
  };

  const handleChangePricing = (next: PricingSettings) => {
    setPricing(next);
    if (editingOrderId) {
      const nextTotals = calculateQuoteTotals(latestSnapshotRef.current.catalog, quantities, next);
      commitOrders((prev) =>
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
    }
  };

  const handleDeleteOrder = (orderId: string) => {
    const target = latestSnapshotRef.current.orders.find((o) => o.id === orderId);
    if (target && target.status !== 'Cancelled') {
      const prevDeducted = target.stockDeducted ?? target.quantities ?? {};
      applyStockDeltas(prevDeducted, {});
    }
    commitOrders((prev) => prev.filter((o) => o.id !== orderId));
    if (editingOrderId === orderId) {
      setEditingOrderId(null);
    }
    showToast('Order removed and stock restored.');
  };

  const handleAddInventoryItem = (item: CatalogItem) => {
    commitCatalog((prev) => [item, ...prev]);
    showToast(`Added "${item.name}" (${item.stockQty} in stock) to Inventory.`);
  };

  const handleRecordDirectSale = (itemId: string, qtySold: number) => {
    const target = latestSnapshotRef.current.catalog.find((i) => i.id === itemId);
    if (!target || target.stockQty <= 0) return;
    const actualSold = Math.min(qtySold, target.stockQty);
    commitCatalog((prev) =>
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
    showToast(`Sold ${actualSold}× ${target.name} (${target.stockQty - actualSold} left).`);
  };

  const handleImportOrders = (imported: SavedOrder[]) => {
    const valid = imported.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.invoiceNumber === 'string' &&
        item.totals
    );
    if (valid.length === 0) {
      showToast('No valid orders found in imported file.');
      return;
    }
    let addedCount = 0;
    commitOrders((prev) => {
      const existingIds = new Set(prev.map((o) => o.id));
      const fresh = valid.filter((v) => !existingIds.has(v.id));
      addedCount = fresh.length;
      return [...fresh, ...prev];
    });
    showToast(
      addedCount > 0
        ? `Imported and saved ${addedCount} orders.`
        : 'All orders in file are already in your tracker.'
    );
  };

  const handleResetCatalogDefaults = () => {
    commitCatalog(INITIAL_PRODUCTS);
    showToast('Blank costs restored to default prices.');
  };

  const handleSyncAllMasterRates = () => {
    commitCatalog((prev) => {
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
    showToast('Synced all 46 items to Master Costing & Pricing v13 rates (stock kept intact).');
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
      commitShop({ ...DEFAULT_SHOP_PROFILE, ...payload.shop });
    }
    if (Array.isArray(payload.catalog) && payload.catalog.length > 0) {
      commitCatalog(normalizeCatalogItems(payload.catalog));
    }
    if (Array.isArray(payload.orders)) {
      const validOrders = payload.orders.filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.invoiceNumber === 'string' &&
          item.totals
      );
      commitOrders(validOrders);
    }
    if (payload.session) {
      const s = payload.session;
      if (s.activeTab && VALID_TABS.includes(s.activeTab)) setActiveTab(s.activeTab);
      setEditingOrderId(s.editingOrderId ?? null);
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
  const activeEditingOrder = editingOrderId
    ? orders.find((o) => o.id === editingOrderId)
    : null;
  const alreadyDeductedMap = activeEditingOrder?.stockDeducted ?? {};

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onPrimarySave={handleSaveOrder}
        orderCount={orders.length}
        activeItemCount={hasActiveQuote ? Math.max(1, totals.itemCount) : 0}
        logoUrl={shop.customLogoDataUrl}
      />

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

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
              hasItems={hasActiveQuote}
              onCopyQuote={handleCopyQuote}
              onOpenInvoice={() => setActiveTab('invoice')}
              onSaveOrder={handleSaveOrder}
              onResetDefaultQuote={handleResetDefaultQuote}
              onClearAll={handleClearAll}
            />
            <QuoteCalculatorView
              shop={shop}
              onUpdateShop={commitShop}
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
            onUpdateInvoicePayments={handleUpdateInvoicePayments}
            copied={copied}
            onCopyQuote={handleCopyQuote}
            onSaveOrder={handleSaveOrder}
            onBackToCalculator={() => setActiveTab('calculator')}
          />
        )}

        {activeTab === 'orders' && (
          <OrderTrackerView
            orders={orders}
            catalog={catalog}
            invoicePrefix={shop.invoicePrefix}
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

        {activeTab === 'master' && (
          <MasterPricingView
            catalog={catalog}
            activeQuoteQuantities={quantities}
            onUpdateCatalogItem={handleUpdateCatalogItem}
            onAddToQuote={handleAddFromMasterToQuote}
            onSyncAllMasterRates={handleSyncAllMasterRates}
          />
        )}

        {activeTab === 'settings' && (
          <ShopSettingsView
            shop={shop}
            catalog={catalog}
            orders={orders}
            activeSession={currentSession}
            onUpdateShop={commitShop}
            onResetCatalogDefaults={handleResetCatalogDefaults}
            onRestoreFullBackup={handleRestoreFullBackup}
          />
        )}
      </main>

      <footer className="no-print mx-auto max-w-[1280px] px-4 py-6 text-center text-xs text-slate-400 sm:px-6">
        {shop.businessName} {shop.subBrand} · {shop.tagline} · All inventory, invoices, orders, settings &amp; active edits save automatically in your browser.
      </footer>
    </div>
  );
}
