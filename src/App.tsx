import { useEffect, useMemo, useState } from 'react';
import { BrandBanner } from './components/BrandBanner';
import { InventoryView } from './components/InventoryView';
import { InvoiceView } from './components/InvoiceView';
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
import {
  ActiveTab,
  CatalogItem,
  CustomerDetails,
  OrderStatus,
  PricingSettings,
  SavedOrder,
  ShopProfile,
} from './types/printshop';
import {
  buildCopyQuoteText,
  calculateQuoteTotals,
  generateInvoiceNumber,
  resolveOrderPayments,
} from './utils/formatters';

const STORAGE_KEYS = {
  SHOP: 'ppc_sub_shop_v2',
  CATALOG: 'ppc_sub_catalog_v2',
  ORDERS: 'ppc_sub_orders_v2',
  SEEDED: 'ppc_sub_orders_seeded_v2',
};

function getTodayDateString(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function createBlankCustomer(): CustomerDetails {
  return {
    name: '',
    contact: '',
    orderDate: getTodayDateString(0),
    dueDate: getTodayDateString(3),
    deliveryMethod: 'Pickup (Cebu Studio)',
    notes: '',
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('calculator');

  const [shop, setShop] = useState<ShopProfile>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SHOP);
      if (raw) return { ...DEFAULT_SHOP_PROFILE, ...JSON.parse(raw) };
    } catch {
      // Fallback to default
    }
    return DEFAULT_SHOP_PROFILE;
  });

  const [catalog, setCatalog] = useState<CatalogItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CATALOG);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const defaultsMap = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
          return parsed.map((item: CatalogItem) => {
            const fallback = defaultsMap.get(item.id);
            return {
              ...item,
              priceTiers: fallback?.priceTiers ?? item.priceTiers,
              stockQty:
                typeof item.stockQty === 'number'
                  ? item.stockQty
                  : fallback?.stockQty ?? 25,
              lowStockThreshold:
                typeof item.lowStockThreshold === 'number'
                  ? item.lowStockThreshold
                  : fallback?.lowStockThreshold ?? 10,
              soldCount:
                typeof item.soldCount === 'number'
                  ? item.soldCount
                  : fallback?.soldCount ?? 0,
            };
          });
        }
      }
    } catch {
      // Fallback to default
    }
    return INITIAL_PRODUCTS;
  });

  const [orders, setOrders] = useState<SavedOrder[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
      const alreadySeeded = localStorage.getItem(STORAGE_KEYS.SEEDED);
      if (!alreadySeeded) {
        const seeded = createSeedOrders();
        localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
        localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(seeded));
        return seeded;
      }
    } catch {
      // Fallback
    }
    return [];
  });

  // Pre-loaded sample quote: 10 Yasen White Mugs, 10 Kanvas Dri-Fit White, 1 Crystal Plaque TY-1 = ₱2,765.00
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState<string>(() =>
    generateInvoiceNumber(shop.invoicePrefix)
  );
  const [documentType, setDocumentType] = useState<'Quotation' | 'Sales Invoice'>('Quotation');
  const [customer, setCustomer] = useState<CustomerDetails>(createBlankCustomer);
  const [pricing, setPricing] = useState<PricingSettings>(createDefaultPricing);
  const [quantities, setQuantities] = useState<Record<string, number>>(getDefaultQuantities);
  const [downpaymentPaid, setDownpaymentPaid] = useState<number>(0);
  const [deliveryPaidAmount, setDeliveryPaidAmount] = useState<number>(0);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Quoted (Pending DP)');
  const dpPaidAmount = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));

  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SHOP, JSON.stringify(shop));
    } catch {
      // Ignore storage quota errors
    }
  }, [shop]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CATALOG, JSON.stringify(catalog));
    } catch {
      // Ignore storage quota errors
    }
  }, [catalog]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
      localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    } catch {
      // Ignore storage quota errors
    }
  }, [orders]);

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

  const handleChangeQty = (itemId: string, qty: number) => {
    setQuantities((prev) => {
      if (qty <= 0) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return { ...prev, [itemId]: qty };
    });
  };

  const handleUpdateCatalogItem = (itemId: string, patch: Partial<CatalogItem>) => {
    setCatalog((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    );
  };

  const handleAddCustomItem = (item: CatalogItem, initialQty: number) => {
    setCatalog((prev) => [item, ...prev]);
    setQuantities((prev) => ({ ...prev, [item.id]: initialQty }));
    showToast(`Added "${item.name}" to quote.`);
  };

  const handleDeleteCustomItem = (itemId: string) => {
    setCatalog((prev) => prev.filter((item) => item.id !== itemId));
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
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
      showToast('Unable to access clipboard.');
    }
  };

  const applyStockDeltas = (
    prevDeducted: Record<string, number>,
    nextDeducted: Record<string, number>
  ) => {
    const allIds = new Set([...Object.keys(prevDeducted), ...Object.keys(nextDeducted)]);
    if (allIds.size === 0) return;

    setCatalog((prev) =>
      prev.map((item) => {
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
    const existing = editingOrderId ? orders.find((o) => o.id === editingOrderId) : null;

    if (existing) {
      const prevDeducted = existing.stockDeducted ?? existing.quantities ?? {};
      const nextDeducted =
        existing.status === 'Cancelled' ? {} : { ...quantities };
      applyStockDeltas(prevDeducted, nextDeducted);

      const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
      let nextStatus = orderStatus;
      if (totalReceived >= totals.grandTotal && totals.grandTotal > 0) {
        nextStatus = 'Fully Paid — Completed';
      } else if (
        downpaymentPaid >= totals.requiredDownpayment &&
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
        catalogSnapshot: catalog.map((c) => ({ ...c })),
        pricing: { ...pricing },
        totals,
        dpPaidAmount: totalReceived,
        downpaymentPaid,
        deliveryPaidAmount,
        status: nextStatus,
        updatedAt: now,
      };
      setOrderStatus(nextStatus);
      setOrders((prev) => prev.map((o) => (o.id === existing.id ? updated : o)));
      showToast(`Updated ${invoiceNumber} & synced inventory stock!`);
    } else {
      const nextDeducted = { ...quantities };
      applyStockDeltas({}, nextDeducted);

      const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
      const initialStatus: OrderStatus =
        totalReceived >= totals.grandTotal && totals.grandTotal > 0
          ? 'Fully Paid — Completed'
          : downpaymentPaid >= totals.requiredDownpayment && downpaymentPaid > 0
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
        catalogSnapshot: catalog.map((c) => ({ ...c })),
        pricing: { ...pricing },
        totals,
        dpPaidAmount: totalReceived,
        downpaymentPaid,
        deliveryPaidAmount,
        status: initialStatus,
        createdAt: now,
        updatedAt: now,
      };
      setOrderStatus(initialStatus);
      setOrders((prev) => [newOrder, ...prev]);
      setEditingOrderId(newOrder.id);
      showToast(`Saved ${newOrder.invoiceNumber} & deducted inventory stock!`);
    }
  };

  const handleLoadOrder = (order: SavedOrder, targetTab: ActiveTab = 'calculator') => {
    setCatalog((prev) => {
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
    setOrders((prev) => [copy, ...prev]);
    showToast(`Duplicated order as ${newRef} & updated inventory.`);
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    const target = orders.find((o) => o.id === orderId);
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

      setOrders((prev) =>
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
      return;
    }

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, status, updatedAt: new Date().toISOString() } : o
      )
    );
  };

  const handleUpdateOrderPayment = (orderId: string, paidAmount: number) => {
    const target = orders.find((o) => o.id === orderId);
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
    setOrders((prev) =>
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
    showToast('Payment record updated.');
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
        setOrders((prev) =>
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
      setOrders((prev) =>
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

  const handleDeleteOrder = (orderId: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (target && target.status !== 'Cancelled') {
      const prevDeducted = target.stockDeducted ?? target.quantities ?? {};
      applyStockDeltas(prevDeducted, {});
    }
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
    if (editingOrderId === orderId) {
      setEditingOrderId(null);
    }
    showToast('Order removed and stock restored.');
  };

  const handleAddInventoryItem = (item: CatalogItem) => {
    setCatalog((prev) => [item, ...prev]);
    showToast(`Added "${item.name}" (${item.stockQty} in stock) to Inventory.`);
  };

  const handleRecordDirectSale = (itemId: string, qtySold: number) => {
    const target = catalog.find((i) => i.id === itemId);
    if (!target || target.stockQty <= 0) return;
    const actualSold = Math.min(qtySold, target.stockQty);
    setCatalog((prev) =>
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
    setOrders((prev) => {
      const existingIds = new Set(prev.map((o) => o.id));
      const fresh = valid.filter((v) => !existingIds.has(v.id));
      return [...fresh, ...prev];
    });
    showToast(`Imported ${valid.length} orders.`);
  };

  const handleResetCatalogDefaults = () => {
    setCatalog(INITIAL_PRODUCTS);
    showToast('Blank costs restored to default prices.');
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
              hasItems={hasActiveQuote}
              onCopyQuote={handleCopyQuote}
              onOpenInvoice={() => setActiveTab('invoice')}
              onSaveOrder={handleSaveOrder}
              onResetDefaultQuote={handleResetDefaultQuote}
              onClearAll={handleClearAll}
            />
            <QuoteCalculatorView
              shop={shop}
              onUpdateShop={setShop}
              invoiceNumber={invoiceNumber}
              onChangeInvoiceNumber={setInvoiceNumber}
              customer={customer}
              onChangeCustomer={setCustomer}
              pricing={pricing}
              onChangePricing={setPricing}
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
            onChangeInvoiceNumber={setInvoiceNumber}
            documentType={documentType}
            onChangeDocumentType={setDocumentType}
            customer={customer}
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

        {activeTab === 'settings' && (
          <ShopSettingsView
            shop={shop}
            onUpdateShop={setShop}
            onResetCatalogDefaults={handleResetCatalogDefaults}
          />
        )}
      </main>

      <footer className="no-print mx-auto max-w-[1280px] px-4 py-6 text-center text-xs text-slate-400 sm:px-6">
        {shop.businessName} {shop.subBrand} · {shop.tagline} · Quotes, invoices, and orders are saved locally in your browser.
      </footer>
    </div>
  );
}
