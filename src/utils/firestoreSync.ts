import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import {
  INITIAL_PRODUCTS,
  isPermanentlyRemovedOrder,
  normalizeShopProfile,
  PRODUCT_CATEGORIES,
} from '../data/defaultCatalog';
import {
  SUPPLY_CATEGORIES,
  SUPPLY_INNER_UNITS,
  SUPPLY_PACKAGE_TYPES,
  SUPPLY_STATUSES,
} from '../data/supplyPresets';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CatalogItem,
  CustomerDetails,
  ExpenseCategory,
  ExpenseItem,
  ExpensePaymentMethod,
  MasterSectionId,
  OrderStatus,
  PricingSettings,
  ProductCategory,
  SavedOrder,
  ShopProfile,
  SupplyCategory,
  SupplyInnerUnit,
  SupplyItem,
  SupplyPackageType,
  SupplyStatus,
} from '../types/printshop';

export const SHARED_STUDIO_ID = 'press-pixel-cebu';
export const STUDIO_MEMBER_EMAILS = [
  'pressandpixelcebu@gmail.com',
  'alrothegreat@gmail.com',
  'alrodagreat@gmail.com',
  'rojas.bakeshop@gmail.com',
  'jalromes1234@gmail.com',
] as const;

export function isStudioMemberEmail(email?: string | null): boolean {
  if (!email) return false;
  return (STUDIO_MEMBER_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

const docMetaCache = new Map<string, { createdAt: unknown; ownerId: string; studioId?: string }>();

export function clearDocMetaCache(): void {
  docMetaCache.clear();
}

function getWorkspaceTarget(uid: string): {
  isSharedStudio: boolean;
  rootCol: 'studios' | 'users';
  rootId: string;
} {
  if (isStudioMemberEmail(auth.currentUser?.email)) {
    return {
      isSharedStudio: true,
      rootCol: 'studios',
      rootId: SHARED_STUDIO_ID,
    };
  }
  return {
    isSharedStudio: false,
    rootCol: 'users',
    rootId: uid,
  };
}

const ALLOWED_STATUSES: OrderStatus[] = [
  'Quoted (Pending DP)',
  '50% DP Paid — In Production',
  'Fully Paid — In Production',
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

const ALLOWED_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Blank Stock',
  'Supplies & Paper',
  'Printer Ink',
  'Packaging & Boxes',
  'Utilities & Rent',
  'Delivery & Shipping',
  'Equipment & Maintenance',
  'Owner Salary',
  'Marketing & Misc',
];

const ALLOWED_EXPENSE_PAYMENTS: ExpensePaymentMethod[] = [
  'GCash',
  'Maya',
  'Cash',
  'Bank Transfer',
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

export function hasActiveVerifiedSession(expectedUid: string): boolean {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return false;
  return sanitizeFirestoreId(current.uid) === sanitizeFirestoreId(expectedUid);
}

export async function ensureUserAccountDoc(user: User): Promise<void> {
  if (!hasActiveVerifiedSession(user.uid)) return;
  const uid = sanitizeFirestoreId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data();
      docMetaCache.set(path, { createdAt: existing.createdAt, ownerId: uid });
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
    if (!hasActiveVerifiedSession(user.uid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  if (isStudioMemberEmail(user.email) && hasActiveVerifiedSession(user.uid)) {
    const studioPath = `studios/${SHARED_STUDIO_ID}`;
    const studioRef = doc(db, 'studios', SHARED_STUDIO_ID);
    try {
      const studioSnap = await getDoc(studioRef);
      if (!studioSnap.exists()) {
        await setDoc(studioRef, {
          id: SHARED_STUDIO_ID,
          name: 'PRESS & PIXEL CEBU',
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (!hasActiveVerifiedSession(user.uid)) return;
      handleFirestoreError(error, OperationType.WRITE, studioPath);
    }
  }
}

export async function pushShopProfileToCloud(
  rawUid: string,
  shop: ShopProfile
): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const path = `${target.rootCol}/${target.rootId}/private/shopProfile`;
  const ref = doc(db, target.rootCol, target.rootId, 'private', 'shopProfile');

  await writeDocWithMetaRetry(rawUid, ref, path, uid, (meta) => {
    const hasValidServerMeta = Boolean(meta && meta.createdAt != null && meta.ownerId);
    return {
      ownerId: hasValidServerMeta ? meta!.ownerId : uid,
      ...(target.isSharedStudio ? { studioId: meta?.studioId || SHARED_STUDIO_ID } : {}),
      businessName: clampString((shop.businessName || '').trim() || 'PRESS & PIXEL', 120),
      subBrand: clampString(shop.subBrand, 120),
      tagline: clampString(shop.tagline, 200),
      address: clampString(shop.address, 240),
      phone: clampString(shop.phone, 120),
      email: clampString(shop.email, 160),
      accountName: clampString(shop.accountName, 120),
      gcashNumber: clampString(shop.gcashNumber, 120),
      mayaNumber: clampString(shop.mayaNumber, 120),
      leadTimeNote: clampString(shop.leadTimeNote, 240),
      invoicePrefix: clampString((shop.invoicePrefix || '').trim() || 'PP', 24),
      clientUpdatedAt: clampString(new Date().toISOString(), 64),
      createdAt: hasValidServerMeta ? meta!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  });
}

export async function pushOrderToCloud(
  rawUid: string,
  order: SavedOrder
): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  if (isPermanentlyRemovedOrder(order)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const orderId = sanitizeFirestoreId(order.id, `ord-${Date.now()}`);
  const path = `${target.rootCol}/${target.rootId}/orders/${orderId}`;
  const ref = doc(db, target.rootCol, target.rootId, 'orders', orderId);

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

  await writeDocWithMetaRetry(rawUid, ref, path, uid, (meta) => {
    const hasValidServerMeta = Boolean(meta && meta.createdAt != null && meta.ownerId);
    return {
      ownerId: hasValidServerMeta ? meta!.ownerId : uid,
      ...(target.isSharedStudio ? { studioId: meta?.studioId || SHARED_STUDIO_ID } : {}),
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
      createdAt: hasValidServerMeta ? meta!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  });
}

export async function deleteOrderFromCloud(rawUid: string, rawOrderId: string): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const orderId = sanitizeFirestoreId(rawOrderId);
  const path = `${target.rootCol}/${target.rootId}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, target.rootCol, target.rootId, 'orders', orderId));
    docMetaCache.delete(path);
    if (target.isSharedStudio) {
      await deleteDoc(doc(db, 'users', uid, 'orders', orderId)).catch(() => {});
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushCatalogItemToCloud(
  rawUid: string,
  item: CatalogItem
): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const itemId = sanitizeFirestoreId(item.id, `item-${Date.now()}`);
  const path = `${target.rootCol}/${target.rootId}/catalog/${itemId}`;
  const ref = doc(db, target.rootCol, target.rootId, 'catalog', itemId);

  await writeDocWithMetaRetry(rawUid, ref, path, uid, (meta) => {
    const hasValidServerMeta = Boolean(meta && meta.createdAt != null && meta.ownerId);
    const safeNonNeg = (val: unknown, fallback = 0): number => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const safeNullableNonNeg = (val: unknown): number | null => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return null;
      return Math.max(0, val);
    };
    return {
      ownerId: hasValidServerMeta ? meta!.ownerId : uid,
      ...(target.isSharedStudio ? { studioId: meta?.studioId || SHARED_STUDIO_ID } : {}),
      id: itemId,
      name: clampString(item.name.trim() || 'Print Product', 160),
      category: clampString(item.category || 'Custom', 64),
      unitLabel: clampString((item.unitLabel || '').trim() || 'pc', 32),
      cost: safeNonNeg(item.cost, 0),
      blankCost: safeNullableNonNeg(item.blankCost),
      defaultQty: safeNonNeg(item.defaultQty, 1),
      manualPrice: safeNullableNonNeg(item.manualPrice),
      stockQty: safeNonNeg(item.stockQty, 0),
      lowStockThreshold: safeNonNeg(item.lowStockThreshold, 0),
      soldCount: safeNonNeg(item.soldCount, 0),
      isCustom: Boolean(item.isCustom),
      masterSection: item.masterSection ? clampString(item.masterSection, 64) : null,
      directRetail: safeNullableNonNeg(item.directRetail),
      directMinFloor: safeNullableNonNeg(item.directMinFloor),
      resellerBuy1_9: safeNullableNonNeg(item.resellerBuy1_9),
      resellerBuy10_50: safeNullableNonNeg(item.resellerBuy10_50),
      resellerBuy51Plus: safeNullableNonNeg(item.resellerBuy51Plus),
      resellerMinFloor: safeNullableNonNeg(item.resellerMinFloor),
      mandatoryMsrp: safeNullableNonNeg(item.mandatoryMsrp),
      createdAt: hasValidServerMeta ? meta!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  });
}

export async function deleteCatalogItemFromCloud(rawUid: string, rawItemId: string): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const itemId = sanitizeFirestoreId(rawItemId);
  const path = `${target.rootCol}/${target.rootId}/catalog/${itemId}`;
  try {
    await deleteDoc(doc(db, target.rootCol, target.rootId, 'catalog', itemId));
    docMetaCache.delete(path);
    if (target.isSharedStudio) {
      await deleteDoc(doc(db, 'users', uid, 'catalog', itemId)).catch(() => {});
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function isPermissionDeniedFirestoreError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (code === 'permission-denied') return true;
  const msg = error instanceof Error ? error.message : String(error);
  return /missing or insufficient permissions/i.test(msg);
}

async function fetchServerDocMeta(
  ref: ReturnType<typeof doc>,
  path: string,
  fallbackUid: string
): Promise<{ createdAt: unknown; ownerId: string; studioId?: string } | null> {
  let existingSnap;
  try {
    existingSnap = await getDocFromServer(ref);
  } catch (err) {
    // Fallback to standard getDoc only when offline/unavailable, not permission errors
    if (isPermissionDeniedFirestoreError(err)) {
      throw err;
    }
    existingSnap = await getDoc(ref);
  }
  if (!existingSnap.exists()) {
    docMetaCache.delete(path);
    return null;
  }
  const d = existingSnap.data();
  if (d && d.createdAt != null && typeof d.ownerId === 'string' && d.ownerId.length > 0) {
    const meta = {
      createdAt: d.createdAt,
      ownerId: d.ownerId,
      ...(typeof d.studioId === 'string' && d.studioId.length > 0 ? { studioId: d.studioId } : {}),
    };
    docMetaCache.set(path, meta);
    return meta;
  }
  return {
    createdAt: null,
    ownerId: fallbackUid,
  };
}

async function writeDocWithMetaRetry(
  rawUid: string,
  ref: ReturnType<typeof doc>,
  path: string,
  fallbackUid: string,
  buildPayload: (
    meta: { createdAt: unknown; ownerId: string; studioId?: string } | null
  ) => Record<string, unknown>
): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  let meta = docMetaCache.get(path) ?? null;
  if (!meta || meta.createdAt == null) {
    try {
      meta = await fetchServerDocMeta(ref, path, fallbackUid);
    } catch (error) {
      if (!hasActiveVerifiedSession(rawUid)) return;
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  let attemptedOp =
    meta && meta.createdAt != null ? OperationType.UPDATE : OperationType.CREATE;
  try {
    await setDoc(ref, buildPayload(meta));
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) return;

    if (isPermissionDeniedFirestoreError(error)) {
      docMetaCache.delete(path);
      try {
        const refreshed = await fetchServerDocMeta(ref, path, fallbackUid);
        if (refreshed && refreshed.createdAt != null) {
          attemptedOp = OperationType.UPDATE;
          await setDoc(ref, buildPayload(refreshed));
          return;
        }
      } catch (retryError) {
        if (!hasActiveVerifiedSession(rawUid)) return;
        handleFirestoreError(retryError, attemptedOp, path);
      }
    }

    handleFirestoreError(error, attemptedOp, path);
  }
}

export async function pushSupplyToCloud(
  rawUid: string,
  supply: SupplyItem
): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const supplyId = sanitizeFirestoreId(supply.id, `sup-${Date.now()}`);
  const path = `${target.rootCol}/${target.rootId}/supplies/${supplyId}`;
  const ref = doc(db, target.rootCol, target.rootId, 'supplies', supplyId);

  const safeCategory: SupplyCategory = SUPPLY_CATEGORIES.includes(supply.category)
    ? supply.category
    : 'Printer Ink';
  const safePackageType: SupplyPackageType = SUPPLY_PACKAGE_TYPES.includes(supply.packageType)
    ? supply.packageType
    : 'Pack';
  const safeInnerUnit: SupplyInnerUnit = SUPPLY_INNER_UNITS.includes(supply.innerUnit)
    ? supply.innerUnit
    : 'pcs';
  const safeStatus: SupplyStatus = SUPPLY_STATUSES.includes(supply.status)
    ? supply.status
    : 'In Use (Opened)';

  const packCount = Math.min(100000, Math.max(1, Math.round(Number(supply.packCount) || 1)));
  const unitsPerPack = Math.min(100000, Math.max(1, Math.round(Number(supply.unitsPerPack) || 1)));
  const remainingUnits = Math.min(
    10000000,
    Math.max(0, Number(supply.remainingUnits ?? packCount * unitsPerPack) || 0)
  );
  const rawCost = Number(supply.costPerPack);
  const costPerPack = Number.isFinite(rawCost) ? Math.max(0, rawCost) : 0;

  await writeDocWithMetaRetry(rawUid, ref, path, uid, (meta) => {
    const hasValidServerMeta = Boolean(meta && meta.createdAt != null && meta.ownerId);
    return {
      ownerId: hasValidServerMeta ? meta!.ownerId : uid,
      ...(target.isSharedStudio ? { studioId: meta?.studioId || SHARED_STUDIO_ID } : {}),
      id: supplyId,
      itemName: clampString((supply.itemName || '').trim() || 'Studio Supply', 160),
      category: safeCategory,
      variantColor: clampString(supply.variantColor || '', 80),
      specSize: clampString(supply.specSize || '', 80),
      packageType: safePackageType,
      packCount,
      unitsPerPack,
      innerUnit: safeInnerUnit,
      remainingUnits,
      costPerPack,
      supplier: clampString(supply.supplier || '', 160),
      purchaseDate: clampString(supply.purchaseDate || '', 32),
      openedDate: clampString(supply.openedDate || '', 32),
      finishedDate: clampString(supply.finishedDate || '', 32),
      status: safeStatus,
      notes: clampString(supply.notes || '', 500),
      clientCreatedAt: clampString(supply.createdAt || new Date().toISOString(), 64),
      clientUpdatedAt: clampString(supply.updatedAt || new Date().toISOString(), 64),
      createdAt: hasValidServerMeta ? meta!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  });
}

export async function deleteSupplyFromCloud(rawUid: string, rawSupplyId: string): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const supplyId = sanitizeFirestoreId(rawSupplyId);
  const path = `${target.rootCol}/${target.rootId}/supplies/${supplyId}`;
  try {
    await deleteDoc(doc(db, target.rootCol, target.rootId, 'supplies', supplyId));
    docMetaCache.delete(path);
    if (target.isSharedStudio) {
      await deleteDoc(doc(db, 'users', uid, 'supplies', supplyId)).catch(() => {});
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushExpenseToCloud(
  rawUid: string,
  expense: ExpenseItem
): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const expenseId = sanitizeFirestoreId(expense.id, `exp-${Date.now()}`);
  const path = `${target.rootCol}/${target.rootId}/expenses/${expenseId}`;
  const ref = doc(db, target.rootCol, target.rootId, 'expenses', expenseId);

  const safeCategory: ExpenseCategory = ALLOWED_EXPENSE_CATEGORIES.includes(expense.category)
    ? expense.category
    : 'Blank Stock';
  const safePayment: ExpensePaymentMethod = ALLOWED_EXPENSE_PAYMENTS.includes(expense.paymentMethod)
    ? expense.paymentMethod
    : 'GCash';
  const rawAmount = Number(expense.amount);
  const amount = Number.isFinite(rawAmount) ? Math.min(100000000, Math.max(0, Number(rawAmount.toFixed(2)))) : 0;

  await writeDocWithMetaRetry(rawUid, ref, path, uid, (meta) => {
    const hasValidServerMeta = Boolean(meta && meta.createdAt != null && meta.ownerId);
    return {
      ownerId: hasValidServerMeta ? meta!.ownerId : uid,
      ...(target.isSharedStudio ? { studioId: meta?.studioId || SHARED_STUDIO_ID } : {}),
      id: expenseId,
      date: clampString(expense.date || '', 32),
      receiptRef: clampString(expense.receiptRef || '', 80),
      description: clampString((expense.description || '').trim() || 'Expense', 200),
      category: safeCategory,
      paymentMethod: safePayment,
      amount,
      supplier: clampString(expense.supplier || '', 160),
      notes: clampString(expense.notes || '', 500),
      clientCreatedAt: clampString(expense.createdAt || new Date().toISOString(), 64),
      clientUpdatedAt: clampString(expense.updatedAt || new Date().toISOString(), 64),
      createdAt: hasValidServerMeta ? meta!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  });
}

export async function deleteExpenseFromCloud(rawUid: string, rawExpenseId: string): Promise<void> {
  if (!hasActiveVerifiedSession(rawUid)) return;
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const expenseId = sanitizeFirestoreId(rawExpenseId);
  const path = `${target.rootCol}/${target.rootId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, target.rootCol, target.rootId, 'expenses', expenseId));
    docMetaCache.delete(path);
    if (target.isSharedStudio) {
      await deleteDoc(doc(db, 'users', uid, 'expenses', expenseId)).catch(() => {});
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function hydrateExpenseFromFirestore(
  data: Record<string, any>,
  docPath: string
): ExpenseItem {
  if (data.createdAt && typeof data.ownerId === 'string') {
    docMetaCache.set(docPath, {
      createdAt: data.createdAt,
      ownerId: data.ownerId,
      ...(typeof data.studioId === 'string' && data.studioId.length > 0
        ? { studioId: data.studioId }
        : {}),
    });
  }
  return {
    id: String(data.id),
    date: String(data.date || ''),
    receiptRef: String(data.receiptRef || ''),
    description: String(data.description || 'Expense'),
    category: ALLOWED_EXPENSE_CATEGORIES.includes(data.category) ? data.category : 'Blank Stock',
    paymentMethod: ALLOWED_EXPENSE_PAYMENTS.includes(data.paymentMethod)
      ? data.paymentMethod
      : 'GCash',
    amount: Math.max(0, Number(data.amount) || 0),
    supplier: String(data.supplier || ''),
    notes: String(data.notes || ''),
    createdAt: String(data.clientCreatedAt || new Date().toISOString()),
    updatedAt: String(data.clientUpdatedAt || new Date().toISOString()),
  };
}

function hydrateSupplyFromFirestore(
  data: Record<string, any>,
  docPath: string
): SupplyItem {
  if (data.createdAt && typeof data.ownerId === 'string') {
    docMetaCache.set(docPath, {
      createdAt: data.createdAt,
      ownerId: data.ownerId,
      ...(typeof data.studioId === 'string' && data.studioId.length > 0
        ? { studioId: data.studioId }
        : {}),
    });
  }
  const packCount = Math.max(1, Number(data.packCount) || 1);
  const unitsPerPack = Math.max(1, Number(data.unitsPerPack) || 1);
  return {
    id: String(data.id),
    itemName: String(data.itemName || 'Studio Supply'),
    category: SUPPLY_CATEGORIES.includes(data.category) ? data.category : 'Printer Ink',
    variantColor: String(data.variantColor || 'N/A (Standard)'),
    specSize: String(data.specSize || 'Standard / One Size'),
    packageType: SUPPLY_PACKAGE_TYPES.includes(data.packageType) ? data.packageType : 'Pack',
    packCount,
    unitsPerPack,
    innerUnit: SUPPLY_INNER_UNITS.includes(data.innerUnit) ? data.innerUnit : 'pcs',
    remainingUnits: Math.max(0, Number(data.remainingUnits ?? packCount * unitsPerPack) || 0),
    costPerPack: Math.max(0, Number(data.costPerPack) || 0),
    supplier: String(data.supplier || ''),
    purchaseDate: String(data.purchaseDate || ''),
    openedDate: String(data.openedDate || ''),
    finishedDate: String(data.finishedDate || ''),
    status: SUPPLY_STATUSES.includes(data.status) ? data.status : 'In Use (Opened)',
    notes: String(data.notes || ''),
    createdAt: String(data.clientCreatedAt || new Date().toISOString()),
    updatedAt: String(data.clientUpdatedAt || new Date().toISOString()),
  };
}

function hydrateSavedOrderFromFirestore(
  data: Record<string, any>,
  docPath: string
): SavedOrder {
  if (data.createdAt && typeof data.ownerId === 'string') {
    docMetaCache.set(docPath, {
      createdAt: data.createdAt,
      ownerId: data.ownerId,
      ...(typeof data.studioId === 'string' && data.studioId.length > 0
        ? { studioId: data.studioId }
        : {}),
    });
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

function extractCatalogOverride(
  data: Record<string, any>,
  docPath: string
): Partial<CatalogItem> {
  if (data.createdAt && typeof data.ownerId === 'string') {
    docMetaCache.set(docPath, {
      createdAt: data.createdAt,
      ownerId: data.ownerId,
      ...(typeof data.studioId === 'string' && data.studioId.length > 0
        ? { studioId: data.studioId }
        : {}),
    });
  }
  return {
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
  };
}

export async function fetchCloudWorkspaceSnapshot(rawUid: string): Promise<{
  shopPatch: Partial<ShopProfile> | null;
  shopClientUpdatedAt: string | null;
  orders: SavedOrder[];
  catalogOverrides: Partial<CatalogItem>[];
  supplies: SupplyItem[];
  expenses: ExpenseItem[];
}> {
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const filterField = target.isSharedStudio ? 'studioId' : 'ownerId';
  const shopPath = `${target.rootCol}/${target.rootId}/private/shopProfile`;
  const ordersPath = `${target.rootCol}/${target.rootId}/orders`;
  const catalogPath = `${target.rootCol}/${target.rootId}/catalog`;
  const suppliesPath = `${target.rootCol}/${target.rootId}/supplies`;
  const expensesPath = `${target.rootCol}/${target.rootId}/expenses`;

  let shopPatch: Partial<ShopProfile> | null = null;
  let shopClientUpdatedAt: string | null = null;
  const orders: SavedOrder[] = [];
  const catalogOverrides: Partial<CatalogItem>[] = [];
  const supplies: SupplyItem[] = [];
  const expenses: ExpenseItem[] = [];

  if (!hasActiveVerifiedSession(rawUid)) {
    return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
  }

  try {
    const shopSnap = await getDoc(doc(db, target.rootCol, target.rootId, 'private', 'shopProfile'));
    if (shopSnap.exists()) {
      const d = shopSnap.data();
      if (d.createdAt && typeof d.ownerId === 'string') {
        docMetaCache.set(shopPath, {
          createdAt: d.createdAt,
          ownerId: d.ownerId,
          ...(typeof d.studioId === 'string' && d.studioId.length > 0
            ? { studioId: d.studioId }
            : {}),
        });
      }
      if (typeof d.clientUpdatedAt === 'string') {
        shopClientUpdatedAt = d.clientUpdatedAt;
      }
      shopPatch = normalizeShopProfile({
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
      });
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) {
      return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
    }
    handleFirestoreError(error, OperationType.GET, shopPath);
  }

  if (!hasActiveVerifiedSession(rawUid)) {
    return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
  }

  try {
    const q = query(
      collection(db, target.rootCol, target.rootId, 'orders'),
      where(filterField, '==', target.rootId),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const hydrated = hydrateSavedOrderFromFirestore(
        d.data(),
        `${target.rootCol}/${target.rootId}/orders/${d.id}`
      );
      if (isPermanentlyRemovedOrder(hydrated)) {
        void deleteOrderFromCloud(rawUid, hydrated.id).catch(() => {});
        continue;
      }
      orders.push(hydrated);
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) {
      return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
    }
    handleFirestoreError(error, OperationType.LIST, ordersPath);
  }

  if (!hasActiveVerifiedSession(rawUid)) {
    return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
  }

  try {
    const q = query(
      collection(db, target.rootCol, target.rootId, 'catalog'),
      where(filterField, '==', target.rootId),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      catalogOverrides.push(
        extractCatalogOverride(
          d.data(),
          `${target.rootCol}/${target.rootId}/catalog/${d.id}`
        )
      );
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) {
      return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
    }
    handleFirestoreError(error, OperationType.LIST, catalogPath);
  }

  if (!hasActiveVerifiedSession(rawUid)) {
    return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
  }

  try {
    const q = query(
      collection(db, target.rootCol, target.rootId, 'supplies'),
      where(filterField, '==', target.rootId),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      supplies.push(
        hydrateSupplyFromFirestore(
          d.data(),
          `${target.rootCol}/${target.rootId}/supplies/${d.id}`
        )
      );
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) {
      return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
    }
    handleFirestoreError(error, OperationType.LIST, suppliesPath);
  }

  if (!hasActiveVerifiedSession(rawUid)) {
    return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
  }

  try {
    const q = query(
      collection(db, target.rootCol, target.rootId, 'expenses'),
      where(filterField, '==', target.rootId),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      expenses.push(
        hydrateExpenseFromFirestore(
          d.data(),
          `${target.rootCol}/${target.rootId}/expenses/${d.id}`
        )
      );
    }
  } catch (error) {
    if (!hasActiveVerifiedSession(rawUid)) {
      return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
    }
    handleFirestoreError(error, OperationType.LIST, expensesPath);
  }

  // One-time non-destructive migration from user's legacy /users/{uid} workspace into /studios/press-pixel-cebu
  const migrationFlagKey = `ppc_studio_migrated_${uid}`;
  const alreadyMigrated =
    typeof localStorage !== 'undefined' && localStorage.getItem(migrationFlagKey) === '1';

  if (target.isSharedStudio && !alreadyMigrated && hasActiveVerifiedSession(rawUid)) {
    try {
      if (!shopPatch) {
        const legacyShopSnap = await getDoc(doc(db, 'users', uid, 'private', 'shopProfile')).catch(
          () => null
        );
        if (legacyShopSnap?.exists()) {
          const d = legacyShopSnap.data();
          if (typeof d.clientUpdatedAt === 'string') {
            shopClientUpdatedAt = d.clientUpdatedAt;
          }
          shopPatch = normalizeShopProfile({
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
          });
          await pushShopProfileToCloud(rawUid, shopPatch as ShopProfile).catch(() => {});
        }
      }

      const existingOrderIds = new Set(orders.map((o) => o.id));
      const legacyOrdersSnap = await getDocs(
        query(collection(db, 'users', uid, 'orders'), where('ownerId', '==', uid), limit(200))
      ).catch(() => null);
      if (legacyOrdersSnap) {
        for (const d of legacyOrdersSnap.docs) {
          const hydrated = hydrateSavedOrderFromFirestore(d.data(), `users/${uid}/orders/${d.id}`);
          if (isPermanentlyRemovedOrder(hydrated)) {
            await deleteDoc(doc(db, 'users', uid, 'orders', d.id)).catch(() => {});
            continue;
          }
          if (!existingOrderIds.has(hydrated.id)) {
            orders.push(hydrated);
            await pushOrderToCloud(rawUid, hydrated).catch(() => {});
          }
        }
      }

      const existingCatalogIds = new Set(catalogOverrides.map((c) => c.id).filter(Boolean));
      const legacyCatalogSnap = await getDocs(
        query(collection(db, 'users', uid, 'catalog'), where('ownerId', '==', uid), limit(200))
      ).catch(() => null);
      if (legacyCatalogSnap) {
        for (const d of legacyCatalogSnap.docs) {
          const data = d.data();
          const item = extractCatalogOverride(data, `users/${uid}/catalog/${d.id}`);
          if (item.id && !existingCatalogIds.has(item.id) && item.name) {
            catalogOverrides.push(item);
            await pushCatalogItemToCloud(rawUid, {
              id: item.id,
              name: item.name,
              category: (item.category as ProductCategory) || 'Custom',
              unitLabel: item.unitLabel || 'pc',
              cost: Number(item.cost) || 0,
              blankCost: item.blankCost,
              defaultQty: Number(item.defaultQty) || 1,
              manualPrice: item.manualPrice ?? null,
              stockQty: Number(item.stockQty) || 0,
              lowStockThreshold: Number(item.lowStockThreshold) || 5,
              soldCount: Number(item.soldCount) || 0,
              isCustom: Boolean(item.isCustom),
              masterSection: item.masterSection,
              directRetail: item.directRetail,
              directMinFloor: item.directMinFloor,
              resellerBuy1_9: item.resellerBuy1_9,
              resellerBuy10_50: item.resellerBuy10_50,
              resellerBuy51Plus: item.resellerBuy51Plus,
              resellerMinFloor: item.resellerMinFloor,
              mandatoryMsrp: item.mandatoryMsrp,
            }).catch(() => {});
          }
        }
      }

      const existingSupplyIds = new Set(supplies.map((s) => s.id));
      const legacySuppliesSnap = await getDocs(
        query(collection(db, 'users', uid, 'supplies'), where('ownerId', '==', uid), limit(200))
      ).catch(() => null);
      if (legacySuppliesSnap) {
        for (const d of legacySuppliesSnap.docs) {
          const hydrated = hydrateSupplyFromFirestore(d.data(), `users/${uid}/supplies/${d.id}`);
          if (!existingSupplyIds.has(hydrated.id)) {
            supplies.push(hydrated);
            await pushSupplyToCloud(rawUid, hydrated).catch(() => {});
          }
        }
      }

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(migrationFlagKey, '1');
      }
    } catch {
      // Non-fatal legacy read check; shared studio remains active
    }
  }

  return { shopPatch, shopClientUpdatedAt, orders, catalogOverrides, supplies, expenses };
}

export function subscribeCloudOrders(
  rawUid: string,
  onOrders: (cloudOrders: SavedOrder[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!hasActiveVerifiedSession(rawUid)) {
    return () => {};
  }
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const filterField = target.isSharedStudio ? 'studioId' : 'ownerId';
  const ordersPath = `${target.rootCol}/${target.rootId}/orders`;
  const liveQuery = query(
    collection(db, target.rootCol, target.rootId, 'orders'),
    where(filterField, '==', target.rootId),
    limit(200)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const cloudOrders: SavedOrder[] = [];
      for (const d of snapshot.docs) {
        const hydrated = hydrateSavedOrderFromFirestore(
          d.data(),
          `${target.rootCol}/${target.rootId}/orders/${d.id}`
        );
        if (isPermanentlyRemovedOrder(hydrated)) {
          void deleteOrderFromCloud(rawUid, hydrated.id).catch(() => {});
          continue;
        }
        cloudOrders.push(hydrated);
      }
      onOrders(cloudOrders);
    },
    (error) => {
      if (!hasActiveVerifiedSession(rawUid)) {
        return;
      }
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

export function subscribeCloudSupplies(
  rawUid: string,
  onSupplies: (cloudSupplies: SupplyItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!hasActiveVerifiedSession(rawUid)) {
    return () => {};
  }
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const filterField = target.isSharedStudio ? 'studioId' : 'ownerId';
  const suppliesPath = `${target.rootCol}/${target.rootId}/supplies`;
  const liveQuery = query(
    collection(db, target.rootCol, target.rootId, 'supplies'),
    where(filterField, '==', target.rootId),
    limit(200)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const cloudSupplies = snapshot.docs.map((d) =>
        hydrateSupplyFromFirestore(
          d.data(),
          `${target.rootCol}/${target.rootId}/supplies/${d.id}`
        )
      );
      onSupplies(cloudSupplies);
    },
    (error) => {
      if (!hasActiveVerifiedSession(rawUid)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, suppliesPath);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

export function subscribeCloudCatalog(
  rawUid: string,
  onCatalog: (cloudOverrides: Partial<CatalogItem>[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!hasActiveVerifiedSession(rawUid)) {
    return () => {};
  }
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const filterField = target.isSharedStudio ? 'studioId' : 'ownerId';
  const catalogPath = `${target.rootCol}/${target.rootId}/catalog`;
  const liveQuery = query(
    collection(db, target.rootCol, target.rootId, 'catalog'),
    where(filterField, '==', target.rootId),
    limit(200)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const cloudOverrides = snapshot.docs.map((d) =>
        extractCatalogOverride(
          d.data(),
          `${target.rootCol}/${target.rootId}/catalog/${d.id}`
        )
      );
      onCatalog(cloudOverrides);
    },
    (error) => {
      if (!hasActiveVerifiedSession(rawUid)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, catalogPath);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

export function subscribeCloudShopProfile(
  rawUid: string,
  onShop: (shopPatch: Partial<ShopProfile>, clientUpdatedAt: string | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!hasActiveVerifiedSession(rawUid)) {
    return () => {};
  }
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const shopPath = `${target.rootCol}/${target.rootId}/private/shopProfile`;
  const ref = doc(db, target.rootCol, target.rootId, 'private', 'shopProfile');

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      if (d.createdAt && typeof d.ownerId === 'string') {
        docMetaCache.set(shopPath, {
          createdAt: d.createdAt,
          ownerId: d.ownerId,
          ...(typeof d.studioId === 'string' && d.studioId.length > 0
            ? { studioId: d.studioId }
            : {}),
        });
      }
      const clientUpdatedAt =
        typeof d.clientUpdatedAt === 'string' ? d.clientUpdatedAt : null;
      const shopPatch = normalizeShopProfile({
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
      });
      onShop(shopPatch, clientUpdatedAt);
    },
    (error) => {
      if (!hasActiveVerifiedSession(rawUid)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.GET, shopPath);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

export function subscribeCloudExpenses(
  rawUid: string,
  onExpenses: (cloudExpenses: ExpenseItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!hasActiveVerifiedSession(rawUid)) {
    return () => {};
  }
  const uid = sanitizeFirestoreId(rawUid);
  const target = getWorkspaceTarget(uid);
  const filterField = target.isSharedStudio ? 'studioId' : 'ownerId';
  const expensesPath = `${target.rootCol}/${target.rootId}/expenses`;
  const liveQuery = query(
    collection(db, target.rootCol, target.rootId, 'expenses'),
    where(filterField, '==', target.rootId),
    limit(200)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const cloudExpenses = snapshot.docs.map((d) =>
        hydrateExpenseFromFirestore(
          d.data(),
          `${target.rootCol}/${target.rootId}/expenses/${d.id}`
        )
      );
      onExpenses(cloudExpenses);
    },
    (error) => {
      if (!hasActiveVerifiedSession(rawUid)) {
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, expensesPath);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}
