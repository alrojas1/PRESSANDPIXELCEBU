import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { INITIAL_PRODUCTS, PRODUCT_CATEGORIES } from '../data/defaultCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CatalogItem,
  CustomerDetails,
  MasterSectionId,
  OrderStatus,
  PricingSettings,
  ProductCategory,
  SavedOrder,
  ShopProfile,
} from '../types/printshop';

const createdAtCache = new Map<string, unknown>();

const ALLOWED_STATUSES: OrderStatus[] = [
  'Quoted (Pending DP)',
  '50% DP Paid — In Production',
  'Ready for Pickup / Delivery',
  'Fully Paid — Completed',
  'Cancelled',
];

const ALLOWED_DELIVERY: CustomerDetails['deliveryMethod'][] = [
  'Pickup (Cebu Studio)',
  'Lalamove / Maxim',
  'GrabExpress',
  'LBC / J&T Nationwide',
];

const ALLOWED_MASTER_SECTIONS: MasterSectionId[] = [
  'mugs_drinkware',
  'apparel_caps',
  'accessories_textiles',
  'cardboard_ceramics_metal',
  'glass_plaques',
];

export function sanitizeFirestoreId(raw: string, fallback = 'item'): string {
  const cleaned = (raw || fallback).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : fallback;
  return str.slice(0, maxLen);
}

function clampMapKeys<T>(
  obj: Record<string, T> | undefined,
  maxKeys = 100
): Record<string, T> {
  const entries = Object.entries(obj || {}).slice(0, maxKeys);
  const out: Record<string, T> = {};
  for (const [k, v] of entries) {
    out[k.slice(0, 128)] = v;
  }
  return out;
}

export async function ensureUserAccountDoc(user: User): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data();
      createdAtCache.set(path, existing.createdAt);
      await setDoc(ref, {
        uid,
        email: clampString(user.email, 256, ''),
        displayName: clampString(user.displayName || user.email || 'Studio Operator', 160),
        createdAt: existing.createdAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        email: clampString(user.email, 256, ''),
        displayName: clampString(user.displayName || user.email || 'Studio Operator', 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushShopProfileToCloud(
  rawUid: string,
  shop: ShopProfile
): Promise<void> {
  const uid = sanitizeFirestoreId(rawUid);
  const path = `users/${uid}/private/shopProfile`;
  const ref = doc(db, 'users', uid, 'private', 'shopProfile');

  try {
    let createdAt = createdAtCache.get(path);
    if (!createdAt) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        createdAt = existingSnap.data().createdAt;
        createdAtCache.set(path, createdAt);
      }
    }

    await setDoc(ref, {
      ownerId: uid,
      businessName: clampString(shop.businessName.trim() || 'PRESS & PIXEL', 120),
      subBrand: clampString(shop.subBrand, 120),
      tagline: clampString(shop.tagline, 200),
      address: clampString(shop.address, 240),
      phone: clampString(shop.phone, 120),
      email: clampString(shop.email, 160),
      accountName: clampString(shop.accountName, 120),
      gcashNumber: clampString(shop.gcashNumber, 120),
      mayaNumber: clampString(shop.mayaNumber, 120),
      leadTimeNote: clampString(shop.leadTimeNote, 240),
      invoicePrefix: clampString(shop.invoicePrefix.trim() || 'PP', 24),
      clientUpdatedAt: clampString(new Date().toISOString(), 64),
      createdAt: createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushOrderToCloud(
  rawUid: string,
  order: SavedOrder
): Promise<void> {
  const uid = sanitizeFirestoreId(rawUid);
  const orderId = sanitizeFirestoreId(order.id, `ord-${Date.now()}`);
  const path = `users/${uid}/orders/${orderId}`;
  const ref = doc(db, 'users', uid, 'orders', orderId);

  const deliveryMethod = ALLOWED_DELIVERY.includes(order.customer.deliveryMethod)
    ? order.customer.deliveryMethod
    : 'Pickup (Cebu Studio)';
  const status = ALLOWED_STATUSES.includes(order.status)
    ? order.status
    : 'Quoted (Pending DP)';

  const compactLineItems = (order.totals?.lines || []).slice(0, 100).map((line) => ({
    itemId: clampString(line.item.id, 128),
    name: clampString(line.item.name, 160),
    category: clampString(line.item.category, 64),
    unitLabel: clampString(line.item.unitLabel || 'pc', 32),
    cost: Math.max(0, Number(line.item.cost) || 0),
    qty: Math.max(0, Number(line.qty) || 0),
    isBulk: Boolean(line.isBulk),
    isManualPrice: Boolean(line.isManualPrice),
    tierLabel: clampString(line.tierLabel || '', 64),
    unitPrice: Math.max(0, Number(line.unitPrice) || 0),
    lineCost: Math.max(0, Number(line.lineCost) || 0),
    lineSubtotal: Math.max(0, Number(line.lineSubtotal) || 0),
    lineProfit: Number(line.lineProfit) || 0,
  }));

  const safePricing = {
    customerType: order.pricing.customerType ?? 'direct',
    useMsrpRetail: false,
    retailMarkup: Number(order.pricing.retailMarkup) || 0,
    bulkMarkup: Number(order.pricing.bulkMarkup) || 0,
    bulkThreshold: Number(order.pricing.bulkThreshold) || 11,
    bulkDiscount10: Number(order.pricing.bulkDiscount10 ?? 5),
    bulkDiscount50: Number(order.pricing.bulkDiscount50 ?? 10),
    layoutFee: Math.max(0, Number(order.pricing.layoutFee) || 0),
    downpaymentPercent: Number(order.pricing.downpaymentPercent) || 50,
    rushEnabled: Boolean(order.pricing.rushEnabled),
    rushPercent: Number(order.pricing.rushPercent) || 0,
    includePaymentInCopy: Boolean(order.pricing.includePaymentInCopy),
  };

  const safeTotals = {
    itemCount: Math.max(0, Number(order.totals?.itemCount) || 0),
    totalUnits: Math.max(0, Number(order.totals?.totalUnits) || 0),
    itemsSubtotal: Math.max(0, Number(order.totals?.itemsSubtotal) || 0),
    layoutFee: Math.max(0, Number(order.totals?.layoutFee) || 0),
    subtotalBeforeRush: Math.max(0, Number(order.totals?.subtotalBeforeRush) || 0),
    rushFeeAmount: Math.max(0, Number(order.totals?.rushFeeAmount) || 0),
    grandTotal: Math.max(0, Number(order.totals?.grandTotal) || 0),
    requiredDownpayment: Math.max(0, Number(order.totals?.requiredDownpayment) || 0),
    balanceDue: Math.max(0, Number(order.totals?.balanceDue) || 0),
    totalCost: Math.max(0, Number(order.totals?.totalCost) || 0),
    netProfit: Number(order.totals?.netProfit) || 0,
    profitMarginPercent: Number(order.totals?.profitMarginPercent) || 0,
  };

  try {
    let createdAt = createdAtCache.get(path);
    if (!createdAt) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        createdAt = existingSnap.data().createdAt;
        createdAtCache.set(path, createdAt);
      }
    }

    await setDoc(ref, {
      ownerId: uid,
      id: orderId,
      invoiceNumber: clampString(order.invoiceNumber.trim() || orderId, 64),
      documentType: order.documentType === 'Sales Invoice' ? 'Sales Invoice' : 'Quotation',
      customerName: clampString(order.customer.name || 'Walk-in / Online Client', 160),
      customerContact: clampString(order.customer.contact || '', 160),
      orderDate: clampString(order.customer.orderDate || '', 32),
      dueDate: clampString(order.customer.dueDate || '', 32),
      deliveryMethod,
      notes: clampString(order.customer.notes || '', 500),
      lineItems: compactLineItems,
      quantities: clampMapKeys(order.quantities, 100),
      stockDeducted: clampMapKeys(order.stockDeducted ?? order.quantities, 100),
      pricing: safePricing,
      totals: safeTotals,
      dpPaidAmount: Math.max(0, Number(order.dpPaidAmount) || 0),
      downpaymentPaid: Math.max(0, Number(order.downpaymentPaid) || 0),
      deliveryPaidAmount: Math.max(0, Number(order.deliveryPaidAmount) || 0),
      status,
      clientCreatedAt: clampString(order.createdAt || new Date().toISOString(), 64),
      clientUpdatedAt: clampString(order.updatedAt || new Date().toISOString(), 64),
      createdAt: createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteOrderFromCloud(rawUid: string, rawOrderId: string): Promise<void> {
  const uid = sanitizeFirestoreId(rawUid);
  const orderId = sanitizeFirestoreId(rawOrderId);
  const path = `users/${uid}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'orders', orderId));
    createdAtCache.delete(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushCatalogItemToCloud(
  rawUid: string,
  item: CatalogItem
): Promise<void> {
  const uid = sanitizeFirestoreId(rawUid);
  const itemId = sanitizeFirestoreId(item.id, `item-${Date.now()}`);
  const path = `users/${uid}/catalog/${itemId}`;
  const ref = doc(db, 'users', uid, 'catalog', itemId);

  try {
    let createdAt = createdAtCache.get(path);
    if (!createdAt) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        createdAt = existingSnap.data().createdAt;
        createdAtCache.set(path, createdAt);
      }
    }

    await setDoc(ref, {
      ownerId: uid,
      id: itemId,
      name: clampString(item.name.trim() || 'Print Product', 160),
      category: clampString(item.category || 'Custom', 64),
      unitLabel: clampString(item.unitLabel || 'pc', 32),
      cost: Math.max(0, Number(item.cost) || 0),
      blankCost:
        typeof item.blankCost === 'number' ? Math.max(0, item.blankCost) : null,
      defaultQty: Math.max(0, Number(item.defaultQty) || 1),
      manualPrice:
        typeof item.manualPrice === 'number' ? Math.max(0, item.manualPrice) : null,
      stockQty: Math.max(0, Number(item.stockQty) || 0),
      lowStockThreshold: Math.max(0, Number(item.lowStockThreshold) || 0),
      soldCount: Math.max(0, Number(item.soldCount) || 0),
      isCustom: Boolean(item.isCustom),
      masterSection: item.masterSection ? clampString(item.masterSection, 64) : null,
      directRetail:
        typeof item.directRetail === 'number' ? Math.max(0, item.directRetail) : null,
      directMinFloor:
        typeof item.directMinFloor === 'number' ? Math.max(0, item.directMinFloor) : null,
      resellerBuy1_9:
        typeof item.resellerBuy1_9 === 'number' ? Math.max(0, item.resellerBuy1_9) : null,
      resellerBuy10_50:
        typeof item.resellerBuy10_50 === 'number' ? Math.max(0, item.resellerBuy10_50) : null,
      resellerBuy51Plus:
        typeof item.resellerBuy51Plus === 'number' ? Math.max(0, item.resellerBuy51Plus) : null,
      resellerMinFloor:
        typeof item.resellerMinFloor === 'number' ? Math.max(0, item.resellerMinFloor) : null,
      mandatoryMsrp:
        typeof item.mandatoryMsrp === 'number' ? Math.max(0, item.mandatoryMsrp) : null,
      createdAt: createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCatalogItemFromCloud(rawUid: string, rawItemId: string): Promise<void> {
  const uid = sanitizeFirestoreId(rawUid);
  const itemId = sanitizeFirestoreId(rawItemId);
  const path = `users/${uid}/catalog/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'catalog', itemId));
    createdAtCache.delete(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function hydrateSavedOrderFromFirestore(
  data: Record<string, any>,
  docPath: string
): SavedOrder {
  if (data.createdAt) {
    createdAtCache.set(docPath, data.createdAt);
  }
  const defaultCatalogMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
  const rawLines = Array.isArray(data.lineItems) ? data.lineItems : [];

  const catalogSnapshot: CatalogItem[] = [];
  const lines = rawLines.map((rawLine: any) => {
    const baseItem = defaultCatalogMap.get(rawLine.itemId);
    const catalogItem: CatalogItem = baseItem
      ? { ...baseItem, cost: Number(rawLine.cost) || baseItem.cost }
      : {
          id: String(rawLine.itemId || 'custom'),
          name: String(rawLine.name || 'Custom Print Job'),
          category: (rawLine.category as CatalogItem['category']) || 'Custom',
          unitLabel: String(rawLine.unitLabel || 'pc'),
          cost: Math.max(0, Number(rawLine.cost) || 0),
          defaultQty: Math.max(1, Number(rawLine.qty) || 1),
          manualPrice: Number(rawLine.unitPrice) || 0,
          stockQty: 0,
          lowStockThreshold: 0,
          soldCount: 0,
          isCustom: true,
        };
    catalogSnapshot.push(catalogItem);
    return {
      item: catalogItem,
      qty: Number(rawLine.qty) || 0,
      isBulk: Boolean(rawLine.isBulk),
      isManualPrice: Boolean(rawLine.isManualPrice),
      tierLabel: rawLine.tierLabel ? String(rawLine.tierLabel) : undefined,
      unitPrice: Number(rawLine.unitPrice) || 0,
      lineCost: Number(rawLine.lineCost) || 0,
      lineSubtotal: Number(rawLine.lineSubtotal) || 0,
      lineProfit: Number(rawLine.lineProfit) || 0,
    };
  });

  const rawTotals = data.totals || {};
  const chartLines = lines.map((l) => ({
    id: l.item.id,
    name: `${l.qty}× ${l.item.name}`,
    cost: l.lineCost,
    profit: l.lineProfit,
    total: l.lineSubtotal,
  }));

  if ((Number(rawTotals.layoutFee) || 0) > 0) {
    const lf = Number(rawTotals.layoutFee);
    chartLines.push({
      id: 'layout-fee',
      name: 'Custom Graphic Layout Fee',
      cost: 0,
      profit: lf,
      total: lf,
    });
  }
  if ((Number(rawTotals.rushFeeAmount) || 0) > 0) {
    const rf = Number(rawTotals.rushFeeAmount);
    chartLines.push({
      id: 'rush-fee',
      name: 'Rush Order Priority Fee',
      cost: 0,
      profit: rf,
      total: rf,
    });
  }

  return {
    id: String(data.id),
    invoiceNumber: String(data.invoiceNumber || ''),
    documentType: data.documentType === 'Sales Invoice' ? 'Sales Invoice' : 'Quotation',
    customer: {
      name: String(data.customerName || 'Walk-in / Online Client'),
      contact: String(data.customerContact || ''),
      orderDate: String(data.orderDate || ''),
      dueDate: String(data.dueDate || ''),
      deliveryMethod: ALLOWED_DELIVERY.includes(data.deliveryMethod)
        ? data.deliveryMethod
        : 'Pickup (Cebu Studio)',
      notes: String(data.notes || ''),
    },
    quantities: (data.quantities as Record<string, number>) || {},
    stockDeducted: (data.stockDeducted as Record<string, number>) || {},
    catalogSnapshot,
    pricing: data.pricing
      ? {
          ...(data.pricing as PricingSettings),
          useMsrpRetail:
            typeof data.pricing.useMsrpRetail === 'boolean'
              ? data.pricing.useMsrpRetail
              : false,
        }
      : {
          customerType: 'direct',
          useMsrpRetail: false,
          retailMarkup: 50,
          bulkMarkup: 35,
          bulkThreshold: 11,
          bulkDiscount10: 5,
          bulkDiscount50: 10,
          layoutFee: 0,
          downpaymentPercent: 50,
          rushEnabled: false,
          rushPercent: 25,
          includePaymentInCopy: true,
        },
    totals: {
      lines,
      chartLines,
      itemCount: Number(rawTotals.itemCount) || lines.length,
      totalUnits: Number(rawTotals.totalUnits) || 0,
      itemsSubtotal: Number(rawTotals.itemsSubtotal) || 0,
      layoutFee: Number(rawTotals.layoutFee) || 0,
      subtotalBeforeRush: Number(rawTotals.subtotalBeforeRush) || 0,
      rushFeeAmount: Number(rawTotals.rushFeeAmount) || 0,
      grandTotal: Number(rawTotals.grandTotal) || 0,
      requiredDownpayment: Number(rawTotals.requiredDownpayment) || 0,
      balanceDue: Number(rawTotals.balanceDue) || 0,
      totalCost: Number(rawTotals.totalCost) || 0,
      netProfit: Number(rawTotals.netProfit) || 0,
      profitMarginPercent: Number(rawTotals.profitMarginPercent) || 0,
    },
    dpPaidAmount: Math.max(0, Number(data.dpPaidAmount) || 0),
    downpaymentPaid: Math.max(0, Number(data.downpaymentPaid) || 0),
    deliveryPaidAmount: Math.max(0, Number(data.deliveryPaidAmount) || 0),
    status: ALLOWED_STATUSES.includes(data.status)
      ? data.status
      : 'Quoted (Pending DP)',
    createdAt: String(data.clientCreatedAt || new Date().toISOString()),
    updatedAt: String(data.clientUpdatedAt || new Date().toISOString()),
  };
}

export async function fetchCloudWorkspaceSnapshot(rawUid: string): Promise<{
  shopPatch: Partial<ShopProfile> | null;
  shopClientUpdatedAt: string | null;
  orders: SavedOrder[];
  catalogOverrides: Partial<CatalogItem>[];
}> {
  const uid = sanitizeFirestoreId(rawUid);
  const shopPath = `users/${uid}/private/shopProfile`;
  const ordersPath = `users/${uid}/orders`;
  const catalogPath = `users/${uid}/catalog`;

  let shopPatch: Partial<ShopProfile> | null = null;
  let shopClientUpdatedAt: string | null = null;
  try {
    const shopSnap = await getDoc(doc(db, 'users', uid, 'private', 'shopProfile'));
    if (shopSnap.exists()) {
      const d = shopSnap.data();
      if (d.createdAt) createdAtCache.set(shopPath, d.createdAt);
      if (typeof d.clientUpdatedAt === 'string') {
        shopClientUpdatedAt = d.clientUpdatedAt;
      }
      shopPatch = {
        businessName: d.businessName,
        subBrand: d.subBrand,
        tagline: d.tagline,
        address: d.address,
        phone: d.phone,
        email: d.email,
        accountName: d.accountName,
        gcashNumber: d.gcashNumber,
        mayaNumber: d.mayaNumber,
        leadTimeNote: d.leadTimeNote,
        invoicePrefix: d.invoicePrefix,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, shopPath);
  }

  const orders: SavedOrder[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'orders'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      orders.push(hydrateSavedOrderFromFirestore(d.data(), `users/${uid}/orders/${d.id}`));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ordersPath);
  }

  const catalogOverrides: Partial<CatalogItem>[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'catalog'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      if (data.createdAt) {
        createdAtCache.set(`users/${uid}/catalog/${d.id}`, data.createdAt);
      }
      catalogOverrides.push({
        id: data.id,
        ...(typeof data.name === 'string' ? { name: data.name } : {}),
        ...(typeof data.category === 'string' &&
        PRODUCT_CATEGORIES.includes(data.category as ProductCategory)
          ? { category: data.category as ProductCategory }
          : {}),
        ...(typeof data.unitLabel === 'string' ? { unitLabel: data.unitLabel } : {}),
        ...(typeof data.cost === 'number' && Number.isFinite(data.cost) ? { cost: data.cost } : {}),
        ...(typeof data.blankCost === 'number' && Number.isFinite(data.blankCost)
          ? { blankCost: data.blankCost }
          : {}),
        ...(typeof data.defaultQty === 'number' ? { defaultQty: data.defaultQty } : {}),
        ...(data.manualPrice === null || typeof data.manualPrice === 'number'
          ? { manualPrice: data.manualPrice }
          : {}),
        ...(typeof data.stockQty === 'number' ? { stockQty: data.stockQty } : {}),
        ...(typeof data.lowStockThreshold === 'number'
          ? { lowStockThreshold: data.lowStockThreshold }
          : {}),
        ...(typeof data.soldCount === 'number' ? { soldCount: data.soldCount } : {}),
        ...(typeof data.isCustom === 'boolean' ? { isCustom: data.isCustom } : {}),
        ...(typeof data.masterSection === 'string' &&
        ALLOWED_MASTER_SECTIONS.includes(data.masterSection as MasterSectionId)
          ? { masterSection: data.masterSection as MasterSectionId }
          : {}),
        ...(typeof data.directRetail === 'number' ? { directRetail: data.directRetail } : {}),
        ...(typeof data.directMinFloor === 'number'
          ? { directMinFloor: data.directMinFloor }
          : {}),
        ...(typeof data.resellerBuy1_9 === 'number'
          ? { resellerBuy1_9: data.resellerBuy1_9 }
          : {}),
        ...(typeof data.resellerBuy10_50 === 'number'
          ? { resellerBuy10_50: data.resellerBuy10_50 }
          : {}),
        ...(typeof data.resellerBuy51Plus === 'number'
          ? { resellerBuy51Plus: data.resellerBuy51Plus }
          : {}),
        ...(typeof data.resellerMinFloor === 'number'
          ? { resellerMinFloor: data.resellerMinFloor }
          : {}),
        ...(typeof data.mandatoryMsrp === 'number'
          ? { mandatoryMsrp: data.mandatoryMsrp }
          : {}),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, catalogPath);
  }

  return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides };
}

export function subscribeCloudOrders(
  rawUid: string,
  onOrders: (cloudOrders: SavedOrder[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = sanitizeFirestoreId(rawUid);
  const ordersPath = `users/${uid}/orders`;
  const liveQuery = query(
    collection(db, 'users', uid, 'orders'),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const cloudOrders = snapshot.docs.map((d) =>
        hydrateSavedOrderFromFirestore(d.data(), `users/${uid}/orders/${d.id}`)
      );
      onOrders(cloudOrders);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, ordersPath);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}
