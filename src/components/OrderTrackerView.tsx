import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sheet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CustomerDetails,
  OrderDetailsPatch,
  OrderStatus,
  QuickOrderInput,
  SavedOrder,
} from '../types/printshop';
import {
  exportOrdersToCSV,
  formatCompactDate,
  formatPHP,
  generateInvoiceNumber,
  getEffectiveUnitPrice,
  getLocalDateISO,
  resolveOrderPayments,
} from '../utils/formatters';
import { CalendarEventSummary, CalendarSummary } from '../utils/googleWorkspace';
import { usePersistedSectionState } from '../utils/storage';

export interface UnsavedQuoteInfo {
  invoiceNumber: string;
  customerName: string;
  grandTotal: number;
  totalUnits: number;
}

interface OrderTrackerViewProps {
  orders: SavedOrder[];
  catalog: CatalogItem[];
  invoicePrefix: string;
  unsavedQuoteInfo: UnsavedQuoteInfo | null;
  hasWorkspaceToken: boolean;
  calendars: CalendarSummary[];
  selectedCalendarId: string;
  calendarEvents: CalendarEventSummary[];
  calendarBusy: boolean;
  onSaveActiveQuote: () => void;
  onCreateOrder: (input: QuickOrderInput) => void;
  onUpdateOrderDetails: (orderId: string, patch: OrderDetailsPatch) => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  onUpdatePayment: (orderId: string, paidAmount: number) => void;
  onLoadOrder: (order: SavedOrder) => void;
  onViewInvoice: (order: SavedOrder) => void;
  onDuplicateOrder: (order: SavedOrder) => void;
  onDeleteOrder: (orderId: string) => void;
  onImportOrders: (imported: SavedOrder[]) => void;
  onStartNewQuote: () => void;
  onExportGoogleSheet: () => void;
  onSyncPickedGoogleSheet: () => void;
  onSelectCalendar: (calendarId: string) => void;
  onRefreshCalendar: () => void;
  onSyncOrderToCalendar: (order: SavedOrder) => void;
  onSyncAllOrdersToCalendar: () => void;
  onDeleteCalendarEvent: (ev: CalendarEventSummary) => void;
  onGoogleSignIn: () => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Quoted (Pending DP)',
  '50% DP Paid — In Production',
  'Fully Paid — In Production',
  'Ready for Pickup / Delivery',
  'Fully Paid — Completed',
  'Cancelled',
];

const DELIVERY_METHODS: CustomerDetails['deliveryMethod'][] = [
  'Pickup (Cebu Studio)',
  'Lalamove / Maxim',
  'GrabExpress',
  'LBC / J&T Nationwide',
];

function statusStyle(status: OrderStatus): string {
  switch (status) {
    case 'Fully Paid — Completed':
      return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    case 'Fully Paid — In Production':
      return 'text-teal-700 bg-teal-50 border-teal-200';
    case 'Ready for Pickup / Delivery':
      return 'text-blue-700 bg-blue-50 border-blue-200';
    case '50% DP Paid — In Production':
      return 'text-violet-700 bg-violet-50 border-violet-200';
    case 'Quoted (Pending DP)':
      return 'text-amber-700 bg-amber-50 border-amber-200';
    case 'Cancelled':
      return 'text-red-700 bg-red-50 border-red-200';
  }
}

interface QuickAddOrderDraft {
  isOpen: boolean;
  invoiceNumber: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customerName: string;
  contact: string;
  orderDate: string;
  dueDate: string;
  deliveryMethod: CustomerDetails['deliveryMethod'];
  catalogItemId: string;
  customItemName: string;
  qty: string;
  unitPrice: string;
  unitCost: string;
  layoutFee: string;
  downpaymentPaid: string;
  deliveryPaidAmount: string;
  status: OrderStatus;
  notes: string;
}

interface EditOrderDraft {
  orderId: string | null;
  invoiceNumber: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customerName: string;
  contact: string;
  orderDate: string;
  dueDate: string;
  deliveryMethod: CustomerDetails['deliveryMethod'];
  downpaymentPaid: string;
  deliveryPaidAmount: string;
  status: OrderStatus;
  notes: string;
}

interface OrderTrackerDraft extends Record<string, unknown> {
  statusFilter: 'All' | OrderStatus;
  searchQuery: string;
  editingPaymentId: string | null;
  paymentDraft: string;
  quickAdd: QuickAddOrderDraft;
  editOrder: EditOrderDraft;
}

function createEmptyQuickAddDraft(): QuickAddOrderDraft {
  return {
    isOpen: false,
    invoiceNumber: '',
    documentType: 'Quotation',
    customerName: '',
    contact: '',
    orderDate: getLocalDateISO(0),
    dueDate: getLocalDateISO(3),
    deliveryMethod: 'Pickup (Cebu Studio)',
    catalogItemId: '',
    customItemName: '',
    qty: '1',
    unitPrice: '',
    unitCost: '',
    layoutFee: '0',
    downpaymentPaid: '0',
    deliveryPaidAmount: '0',
    status: 'Quoted (Pending DP)',
    notes: '',
  };
}

function createEmptyEditOrderDraft(): EditOrderDraft {
  return {
    orderId: null,
    invoiceNumber: '',
    documentType: 'Quotation',
    customerName: '',
    contact: '',
    orderDate: getLocalDateISO(0),
    dueDate: getLocalDateISO(3),
    deliveryMethod: 'Pickup (Cebu Studio)',
    downpaymentPaid: '0',
    deliveryPaidAmount: '0',
    status: 'Quoted (Pending DP)',
    notes: '',
  };
}

const DEFAULT_ORDER_TRACKER_DRAFT: OrderTrackerDraft = {
  statusFilter: 'All',
  searchQuery: '',
  editingPaymentId: null,
  paymentDraft: '',
  quickAdd: createEmptyQuickAddDraft(),
  editOrder: createEmptyEditOrderDraft(),
};

export const OrderTrackerView: React.FC<OrderTrackerViewProps> = ({
  orders,
  catalog,
  invoicePrefix,
  unsavedQuoteInfo,
  hasWorkspaceToken,
  calendars,
  selectedCalendarId,
  calendarEvents,
  calendarBusy,
  onSaveActiveQuote,
  onCreateOrder,
  onUpdateOrderDetails,
  onUpdateStatus,
  onUpdatePayment,
  onLoadOrder,
  onViewInvoice,
  onDuplicateOrder,
  onDeleteOrder,
  onImportOrders,
  onStartNewQuote,
  onExportGoogleSheet,
  onSyncPickedGoogleSheet,
  onSelectCalendar,
  onRefreshCalendar,
  onSyncOrderToCalendar,
  onSyncAllOrdersToCalendar,
  onDeleteCalendarEvent,
  onGoogleSignIn,
}) => {
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [showCalendarPanel, setShowCalendarPanel] = useState(false);
  const [draft, setDraft] = usePersistedSectionState<OrderTrackerDraft>(
    'orders',
    DEFAULT_ORDER_TRACKER_DRAFT
  );
  const statusFilter = draft.statusFilter ?? 'All';
  const searchQuery = draft.searchQuery ?? '';
  const editingPaymentId = draft.editingPaymentId ?? null;
  const paymentDraft = draft.paymentDraft ?? '';
  const quickAdd: QuickAddOrderDraft = {
    ...createEmptyQuickAddDraft(),
    ...(draft.quickAdd ?? {}),
  };
  const editOrder: EditOrderDraft = {
    ...createEmptyEditOrderDraft(),
    ...(draft.editOrder ?? {}),
  };
  const activeEditTarget = useMemo(
    () => (editOrder.orderId ? orders.find((o) => o.id === editOrder.orderId) ?? null : null),
    [orders, editOrder.orderId]
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const setStatusFilter = (val: 'All' | OrderStatus) =>
    setDraft((prev) => ({ ...prev, statusFilter: val }));
  const setSearchQuery = (val: string) =>
    setDraft((prev) => ({ ...prev, searchQuery: val }));
  const setPaymentDraft = (val: string) =>
    setDraft((prev) => ({ ...prev, paymentDraft: val }));
  const updateQuickAdd = (patch: Partial<QuickAddOrderDraft>) =>
    setDraft((prev) => ({
      ...prev,
      quickAdd: { ...createEmptyQuickAddDraft(), ...(prev.quickAdd ?? {}), ...patch },
    }));
  const updateEditOrder = (patch: Partial<EditOrderDraft>) =>
    setDraft((prev) => ({
      ...prev,
      editOrder: { ...createEmptyEditOrderDraft(), ...(prev.editOrder ?? {}), ...patch },
    }));

  const filteredOrders = useMemo(() => {
    const raw = searchQuery.trim().toLowerCase();
    const q = raw.startsWith('#') ? raw.slice(1) : raw;
    return orders.filter((order) => {
      if (statusFilter !== 'All' && order.status !== statusFilter) return false;
      if (q) {
        const clientName = (order.customer.name || 'Walk-in / Online Client').toLowerCase();
        const invoiceNum = order.invoiceNumber.toLowerCase();
        const contact = (order.customer.contact || '').toLowerCase();
        const notes = (order.customer.notes || '').toLowerCase();
        if (
          !clientName.includes(q) &&
          !invoiceNum.includes(q) &&
          !contact.includes(q) &&
          !notes.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [orders, statusFilter, searchQuery]);

  const portfolioMetrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'Cancelled');
    const totalRevenue = activeOrders.reduce((s, o) => s + o.totals.grandTotal, 0);
    const totalCollected = activeOrders.reduce((s, o) => {
      const payments = resolveOrderPayments({
        grandTotal: o.totals.grandTotal,
        requiredDownpayment: o.totals.requiredDownpayment,
        dpPaidAmount: o.dpPaidAmount,
        downpaymentPaid: o.downpaymentPaid,
        deliveryPaidAmount: o.deliveryPaidAmount,
        status: o.status,
      });
      return s + Math.min(payments.totalReceived, o.totals.grandTotal);
    }, 0);
    const totalBalance = Math.max(0, totalRevenue - totalCollected);
    const totalProfit = activeOrders.reduce((s, o) => s + o.totals.netProfit, 0);
    return {
      totalRevenue,
      totalCollected,
      totalBalance,
      totalProfit,
      activeCount: activeOrders.length,
    };
  }, [orders]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(orders, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `press-pixel-cebu-orders-${getLocalDateISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed)) {
          onImportOrders(parsed);
        } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { orders?: unknown }).orders)) {
          onImportOrders((parsed as { orders: SavedOrder[] }).orders);
        } else {
          setImportError('Unrecognized file format. Choose an Orders JSON export or full backup file.');
        }
      } catch {
        setImportError('Invalid JSON file. Could not parse imported orders.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const startEditPayment = (order: SavedOrder) => {
    const payments = resolveOrderPayments({
      grandTotal: order.totals.grandTotal,
      requiredDownpayment: order.totals.requiredDownpayment,
      dpPaidAmount: order.dpPaidAmount,
      downpaymentPaid: order.downpaymentPaid,
      deliveryPaidAmount: order.deliveryPaidAmount,
      status: order.status,
    });
    setDraft((prev) => ({
      ...prev,
      editingPaymentId: order.id,
      paymentDraft: String(payments.totalReceived),
    }));
  };

  const commitPayment = (orderId: string) => {
    const val = Math.max(0, Number(paymentDraft) || 0);
    onUpdatePayment(orderId, val);
    setDraft((prev) => ({ ...prev, editingPaymentId: null, paymentDraft: '' }));
  };

  const handleToggleQuickAdd = () => {
    if (quickAdd.isOpen) {
      updateQuickAdd({ isOpen: false });
    } else {
      updateQuickAdd({
        isOpen: true,
        invoiceNumber: quickAdd.invoiceNumber || generateInvoiceNumber(invoicePrefix),
        orderDate: quickAdd.orderDate || getLocalDateISO(0),
        dueDate: quickAdd.dueDate || getLocalDateISO(3),
      });
    }
  };

  const handleQuickSelectProduct = (itemId: string) => {
    if (!itemId) {
      updateQuickAdd({ catalogItemId: '' });
      return;
    }
    const found = catalog.find((c) => c.id === itemId);
    if (!found) {
      updateQuickAdd({ catalogItemId: itemId });
      return;
    }
    const parsedQty = Math.max(1, Math.round(Number(quickAdd.qty) || 1));
    const { unitPrice } = getEffectiveUnitPrice(found, parsedQty, {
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
    });
    updateQuickAdd({
      catalogItemId: itemId,
      customItemName: found.name,
      unitPrice: String(unitPrice),
      unitCost: String(found.cost),
    });
  };

  const handleQuickQtyChange = (val: string) => {
    const parsedQty = Math.max(1, Math.round(Number(val) || 1));
    if (quickAdd.catalogItemId) {
      const found = catalog.find((c) => c.id === quickAdd.catalogItemId);
      if (found) {
        const { unitPrice } = getEffectiveUnitPrice(found, parsedQty, {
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
        });
        updateQuickAdd({ qty: val, unitPrice: String(unitPrice) });
        return;
      }
    }
    updateQuickAdd({ qty: val });
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.round(Number(quickAdd.qty) || 1));
    const unitPrice = Math.max(0, Number(quickAdd.unitPrice) || 0);
    const unitCost = Math.max(0, Number(quickAdd.unitCost) || 0);
    const layoutFee = Math.max(0, Number(quickAdd.layoutFee) || 0);
    const hasAnyDetail =
      Boolean(quickAdd.catalogItemId) ||
      quickAdd.customItemName.trim() !== '' ||
      quickAdd.customerName.trim() !== '' ||
      unitPrice > 0 ||
      layoutFee > 0;

    if (!hasAnyDetail) {
      setQuickAddError('Enter a customer name, select a product, or type a job description first.');
      return;
    }

    setQuickAddError(null);
    onCreateOrder({
      invoiceNumber: quickAdd.invoiceNumber.trim() || generateInvoiceNumber(invoicePrefix),
      documentType: quickAdd.documentType,
      customer: {
        name: quickAdd.customerName.trim() || 'Walk-in / Online Client',
        contact: quickAdd.contact.trim(),
        orderDate: quickAdd.orderDate || getLocalDateISO(0),
        dueDate: quickAdd.dueDate || getLocalDateISO(3),
        deliveryMethod: quickAdd.deliveryMethod,
        notes: quickAdd.notes.trim(),
      },
      catalogItemId: quickAdd.catalogItemId,
      customItemName: quickAdd.customItemName.trim() || 'Custom Print Job',
      qty,
      unitPrice,
      unitCost,
      layoutFee,
      downpaymentPaid: Math.max(0, Number(quickAdd.downpaymentPaid) || 0),
      deliveryPaidAmount: Math.max(0, Number(quickAdd.deliveryPaidAmount) || 0),
      status: quickAdd.status,
    });

    setDraft((prev) => ({
      ...prev,
      quickAdd: createEmptyQuickAddDraft(),
    }));
  };

  const handleOpenEditOrder = (order: SavedOrder) => {
    const payments = resolveOrderPayments({
      grandTotal: order.totals.grandTotal,
      requiredDownpayment: order.totals.requiredDownpayment,
      dpPaidAmount: order.dpPaidAmount,
      downpaymentPaid: order.downpaymentPaid,
      deliveryPaidAmount: order.deliveryPaidAmount,
      status: order.status,
    });
    updateEditOrder({
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      documentType: order.documentType,
      customerName: order.customer.name,
      contact: order.customer.contact,
      orderDate: order.customer.orderDate,
      dueDate: order.customer.dueDate,
      deliveryMethod: order.customer.deliveryMethod,
      downpaymentPaid: String(payments.downpaymentPaid),
      deliveryPaidAmount: String(payments.deliveryPaidAmount),
      status: order.status,
      notes: order.customer.notes,
    });
  };

  const handleSaveEditOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrder.orderId) return;
    onUpdateOrderDetails(editOrder.orderId, {
      invoiceNumber: editOrder.invoiceNumber,
      documentType: editOrder.documentType,
      customer: {
        name: editOrder.customerName,
        contact: editOrder.contact,
        orderDate: editOrder.orderDate || getLocalDateISO(0),
        dueDate: editOrder.dueDate || getLocalDateISO(3),
        deliveryMethod: editOrder.deliveryMethod,
        notes: editOrder.notes,
      },
      downpaymentPaid: Math.max(0, Number(editOrder.downpaymentPaid) || 0),
      deliveryPaidAmount: Math.max(0, Number(editOrder.deliveryPaidAmount) || 0),
      status: editOrder.status,
    });
    updateEditOrder(createEmptyEditOrderDraft());
  };

  const quickQtyNum = Math.max(1, Math.round(Number(quickAdd.qty) || 1));
  const quickUnitPriceNum = Math.max(0, Number(quickAdd.unitPrice) || 0);
  const quickLayoutNum = Math.max(0, Number(quickAdd.layoutFee) || 0);
  const quickEstimatedTotal = quickQtyNum * quickUnitPriceNum + quickLayoutNum;

  return (
    <div className="space-y-5">
      {unsavedQuoteInfo && (
        <section
          aria-label="Unsaved quote draft reminder"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div>
            <span className="font-bold">Unsaved Quote Draft in Calculator: </span>
            <span>
              #{unsavedQuoteInfo.invoiceNumber} · {unsavedQuoteInfo.customerName} ·{' '}
              {unsavedQuoteInfo.totalUnits} pcs ({formatPHP(unsavedQuoteInfo.grandTotal)})
            </span>
          </div>
          <button
            type="button"
            onClick={onSaveActiveQuote}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Active Quote to Tracker</span>
          </button>
        </section>
      )}

      {/* Portfolio KPI Strip */}
      <section aria-label="Order tracker metrics" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Booked Order Value</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatPHP(portfolioMetrics.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {portfolioMetrics.activeCount} active orders
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Collected Payments</div>
          <div className="mt-1 font-mono text-2xl font-bold text-violet-700 tabular-nums">
            {formatPHP(portfolioMetrics.totalCollected)}
          </div>
          <div className="mt-1 text-xs text-slate-500">50% downpayments &amp; settled orders</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Receivable Balance</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {formatPHP(portfolioMetrics.totalBalance)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Due upon pickup or delivery</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Estimated Net Profit</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums">
            {formatPHP(portfolioMetrics.totalProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500">After blanks &amp; consumables</div>
        </div>
      </section>

      {/* Main Tracker Table Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Saved Quotes &amp; Excel Order Tracker Log
            </h2>
            <p className="text-xs text-slate-500">
              Log orders directly, sync to Google Sheets, or export to Excel (.csv). All entries save automatically offline and to your account.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleQuickAdd}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                quickAdd.isOpen
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-blue-700 text-white hover:bg-blue-800'
              }`}
            >
              {quickAdd.isOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{quickAdd.isOpen ? 'Close Quick Add' : 'Quick Add Order'}</span>
            </button>

            <button
              type="button"
              onClick={onStartNewQuote}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Multi-Item Calculator</span>
            </button>

            {hasWorkspaceToken ? (
              <>
                <button
                  type="button"
                  onClick={onExportGoogleSheet}
                  disabled={orders.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Sheet className="h-3.5 w-3.5" />
                  <span>New Google Sheet</span>
                </button>
                <button
                  type="button"
                  onClick={onSyncPickedGoogleSheet}
                  disabled={orders.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Sync to Picked Sheet</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCalendarPanel((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    showCalendarPanel
                      ? 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                      : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>
                    {showCalendarPanel
                      ? 'Hide Calendar Schedule'
                      : `Google Calendar (${calendarEvents.length})`}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onGoogleSignIn}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap cursor-pointer"
              >
                <Sheet className="h-3.5 w-3.5" />
                <span>Connect Sheets &amp; Calendar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => exportOrdersToCSV(filteredOrders.length > 0 ? filteredOrders : orders)}
              disabled={orders.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Export Excel (.csv)</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={orders.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>JSON Backup</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>

        {importError && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800 cursor-pointer"
              aria-label="Dismiss import error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Google Calendar Production Schedule Panel */}
        {hasWorkspaceToken && showCalendarPanel && (
          <div className="mb-5 rounded-xl border border-blue-200 bg-slate-50/80 p-4">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Calendar className="h-4 w-4 text-blue-700" />
                  <span>Google Calendar Production &amp; Delivery Schedule</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Sync order due dates directly to Google Calendar or remove outdated events.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {calendars.length > 0 && (
                  <select
                    aria-label="Select target Google Calendar"
                    value={selectedCalendarId}
                    onChange={(e) => onSelectCalendar(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
                  >
                    {calendars.map((cal) => (
                      <option key={cal.id} value={cal.id}>
                        {cal.summary}
                        {cal.primary ? ' (Primary)' : ''}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={onSyncAllOrdersToCalendar}
                  disabled={calendarBusy || orders.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <span>Sync Active Due Dates</span>
                </button>
                <button
                  type="button"
                  onClick={onRefreshCalendar}
                  disabled={calendarBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${calendarBusy ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {calendarEvents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
                {calendarBusy
                  ? 'Loading Google Calendar events...'
                  : 'No upcoming events found from the last 7 days onward. Click "Sync Active Due Dates" or "Cal" on any order to add due dates.'}
              </div>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {calendarEvents.map((ev) => {
                  const rawDate = ev.start?.date || ev.start?.dateTime?.slice(0, 10) || '';
                  const isOrderEvent = Boolean(ev.extendedProperties?.private?.ppcOrderId);
                  return (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-blue-700 tabular-nums">
                            {rawDate ? formatCompactDate(rawDate) : 'Scheduled'}
                          </span>
                          <span className="truncate font-semibold text-slate-900">
                            {ev.summary || '(No title)'}
                          </span>
                          {isOrderEvent && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                              Order Due
                            </span>
                          )}
                        </div>
                        {ev.location && (
                          <div className="mt-0.5 truncate text-[11px] text-slate-500">
                            {ev.location}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${ev.summary} in Google Calendar`}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteCalendarEvent(ev)}
                          aria-label={`Delete ${ev.summary || 'event'} from Google Calendar`}
                          className="rounded border border-slate-200 bg-white p-1 text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Quick Add Order Form (Draft Persisted Across Close/Reopen) */}
        {quickAdd.isOpen && (
          <form
            onSubmit={handleQuickAddSubmit}
            className="mb-5 rounded-xl border border-blue-200 bg-blue-50/45 p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Quick Add Order to Tracker
                </h3>
                <p className="text-xs text-slate-500">
                  Draft saves automatically as you type. Saving deducts catalog stock if a catalog product is selected.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-blue-800 tabular-nums">
                Est. Total: {formatPHP(quickEstimatedTotal)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Customer Name</span>
                <input
                  type="text"
                  value={quickAdd.customerName}
                  onChange={(e) => updateQuickAdd({ customerName: e.target.value })}
                  placeholder="e.g. Maria Santos"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Contact / Messenger</span>
                <input
                  type="text"
                  value={quickAdd.contact}
                  onChange={(e) => updateQuickAdd({ contact: e.target.value })}
                  placeholder="e.g. 0917 555 0192"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Reference #</span>
                <input
                  type="text"
                  value={quickAdd.invoiceNumber}
                  onChange={(e) => updateQuickAdd({ invoiceNumber: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Fulfillment Method</span>
                <select
                  value={quickAdd.deliveryMethod}
                  onChange={(e) =>
                    updateQuickAdd({
                      deliveryMethod: e.target.value as CustomerDetails['deliveryMethod'],
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {DELIVERY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 lg:col-span-2">
                <span className="text-xs font-semibold text-slate-600">Select Product (or leave Custom)</span>
                <select
                  value={quickAdd.catalogItemId}
                  onChange={(e) => handleQuickSelectProduct(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Custom Item / Job Description</option>
                  {catalog.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.stockQty} left)
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 lg:col-span-2">
                <span className="text-xs font-semibold text-slate-600">Item / Job Name</span>
                <input
                  type="text"
                  value={quickAdd.customItemName}
                  onChange={(e) => updateQuickAdd({ customItemName: e.target.value })}
                  placeholder="e.g. 15 White Mugs Sublimation"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Qty (pcs)</span>
                <input
                  type="number"
                  min={1}
                  value={quickAdd.qty}
                  onChange={(e) => handleQuickQtyChange(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Unit Price (₱)</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={quickAdd.unitPrice}
                  onChange={(e) => updateQuickAdd({ unitPrice: e.target.value })}
                  placeholder="0.00"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Unit Cost (₱)</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={quickAdd.unitCost}
                  onChange={(e) => updateQuickAdd({ unitCost: e.target.value })}
                  placeholder="0.00"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Layout Fee (₱)</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={quickAdd.layoutFee}
                  onChange={(e) => updateQuickAdd({ layoutFee: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Order Date</span>
                <input
                  type="date"
                  value={quickAdd.orderDate}
                  onChange={(e) => updateQuickAdd({ orderDate: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Target Due Date</span>
                <input
                  type="date"
                  value={quickAdd.dueDate}
                  onChange={(e) => updateQuickAdd({ dueDate: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold text-slate-600">
                  <span>DP / Advance Paid (₱)</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const total =
                          Math.max(1, Math.round(Number(quickAdd.qty) || 1)) *
                            Math.max(0, Number(quickAdd.unitPrice) || 0) +
                          Math.max(0, Number(quickAdd.layoutFee) || 0);
                        updateQuickAdd({
                          downpaymentPaid: (total * 0.5).toFixed(2),
                          deliveryPaidAmount: '0',
                          status: '50% DP Paid — In Production',
                        });
                      }}
                      className="text-[10px] font-bold text-violet-700 hover:underline cursor-pointer"
                    >
                      50% DP
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        const total =
                          Math.max(1, Math.round(Number(quickAdd.qty) || 1)) *
                            Math.max(0, Number(quickAdd.unitPrice) || 0) +
                          Math.max(0, Number(quickAdd.layoutFee) || 0);
                        updateQuickAdd({
                          downpaymentPaid: total.toFixed(2),
                          deliveryPaidAmount: '0',
                          status: 'Fully Paid — In Production',
                        });
                      }}
                      className="text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                    >
                      Full · In Prod
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={quickAdd.downpaymentPaid}
                  onChange={(e) => updateQuickAdd({ downpaymentPaid: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Order Status</span>
                <select
                  value={quickAdd.status}
                  onChange={(e) => updateQuickAdd({ status: e.target.value as OrderStatus })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-4">
                <span className="text-xs font-semibold text-slate-600">Design / Order Notes</span>
                <input
                  type="text"
                  value={quickAdd.notes}
                  onChange={(e) => updateQuickAdd({ notes: e.target.value })}
                  placeholder="Optional print specs, pickup instructions, GCash ref..."
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
            </div>

            {quickAddError && (
              <p className="mt-2.5 text-xs font-semibold text-red-700">{quickAddError}</p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuickAddError(null);
                  setDraft((prev) => ({ ...prev, quickAdd: createEmptyQuickAddDraft() }));
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Order to Tracker</span>
              </button>
            </div>
          </form>
        )}

        {/* Inline Edit Order Details Panel (Draft Persisted Across Close/Reopen) */}
        {activeEditTarget && (
          <form
            onSubmit={handleSaveEditOrder}
            className="mb-5 rounded-xl border border-violet-200 bg-violet-50/45 p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Edit Order Details — {editOrder.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  Update client info, payment breakdown, dates, or notes directly in Order Tracker.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onLoadOrder(activeEditTarget);
                    updateEditOrder(createEmptyEditOrderDraft());
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Edit Items in Calculator</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateEditOrder(createEmptyEditOrderDraft())}
                  className="rounded p-1 text-slate-500 hover:bg-violet-100 hover:text-slate-800 cursor-pointer"
                  aria-label="Close edit panel"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Customer Name</span>
                <input
                  type="text"
                  value={editOrder.customerName}
                  onChange={(e) => updateEditOrder({ customerName: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Contact / Messenger</span>
                <input
                  type="text"
                  value={editOrder.contact}
                  onChange={(e) => updateEditOrder({ contact: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Reference #</span>
                <input
                  type="text"
                  value={editOrder.invoiceNumber}
                  onChange={(e) => updateEditOrder({ invoiceNumber: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Document Header</span>
                <select
                  value={editOrder.documentType}
                  onChange={(e) =>
                    updateEditOrder({
                      documentType: e.target.value as 'Quotation' | 'Sales Invoice',
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="Quotation">Order Summary &amp; Payment Note</option>
                  <option value="Sales Invoice">Acknowledgement Receipt</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Order Date</span>
                <input
                  type="date"
                  value={editOrder.orderDate}
                  onChange={(e) => updateEditOrder({ orderDate: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Due Date</span>
                <input
                  type="date"
                  value={editOrder.dueDate}
                  onChange={(e) => updateEditOrder({ dueDate: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Fulfillment Method</span>
                <select
                  value={editOrder.deliveryMethod}
                  onChange={(e) =>
                    updateEditOrder({
                      deliveryMethod: e.target.value as CustomerDetails['deliveryMethod'],
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {DELIVERY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Status</span>
                <select
                  value={editOrder.status}
                  onChange={(e) => updateEditOrder({ status: e.target.value as OrderStatus })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold text-slate-600">
                  <span>DP / Advance Paid (₱)</span>
                  {activeEditTarget && (
                    <button
                      type="button"
                      onClick={() =>
                        updateEditOrder({
                          downpaymentPaid: activeEditTarget.totals.grandTotal.toFixed(2),
                          deliveryPaidAmount: '0',
                          status: 'Fully Paid — In Production',
                        })
                      }
                      className="text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                    >
                      Full · In Prod
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={editOrder.downpaymentPaid}
                  onChange={(e) => updateEditOrder({ downpaymentPaid: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Delivery / Final Paid (₱)</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={editOrder.deliveryPaidAmount}
                  onChange={(e) => updateEditOrder({ deliveryPaidAmount: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-600">Notes / Specifications</span>
                <input
                  type="text"
                  value={editOrder.notes}
                  onChange={(e) => updateEditOrder({ notes: e.target.value })}
                  placeholder="Design notes, pickup schedule, reference..."
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => updateEditOrder(createEmptyEditOrderDraft())}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Order Changes</span>
              </button>
            </div>
          </form>
        )}

        {/* Dedicated Search Bar */}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search orders by client name or invoice number"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by client name, notes, or invoice # (e.g. Sugbo, PP-2026...)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="text-xs font-medium text-slate-500 tabular-nums">
            Showing {filteredOrders.length} of {orders.length}{' '}
            {orders.length === 1 ? 'order' : 'orders'}
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter orders by status"
          className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3"
        >
          {(['All', ...ORDER_STATUSES] as const).map((status) => {
            const count =
              status === 'All'
                ? orders.length
                : orders.filter((o) => o.status === status).length;
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {status} ({count})
              </button>
            );
          })}
        </div>

        {filteredOrders.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {orders.length === 0
                ? 'No saved orders yet'
                : 'No orders match your current search or status filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {orders.length === 0
                ? 'Click Quick Add Order above or build a quote in the calculator to log orders.'
                : 'Try adjusting your client name, invoice number, or status filter.'}
            </p>
            {orders.length === 0 ? (
              <button
                type="button"
                onClick={handleToggleQuickAdd}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Quick Add Order</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('All');
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear Search &amp; Filters</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <th className="py-2.5 pr-3">Quote # &amp; Date</th>
                  <th className="px-2 py-2.5">Customer &amp; Products</th>
                  <th className="px-2 py-2.5">Due Date</th>
                  <th className="px-2 py-2.5 text-right">Total Order</th>
                  <th className="px-2 py-2.5 text-right">Paid / Balance</th>
                  <th className="px-2 py-2.5">Status</th>
                  <th className="py-2.5 pl-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredOrders.map((order) => {
                  const payments = resolveOrderPayments({
                    grandTotal: order.totals.grandTotal,
                    requiredDownpayment: order.totals.requiredDownpayment,
                    dpPaidAmount: order.dpPaidAmount,
                    downpaymentPaid: order.downpaymentPaid,
                    deliveryPaidAmount: order.deliveryPaidAmount,
                    status: order.status,
                  });
                  const balance = payments.remainingBalance;
                  const isSettled = payments.isFullyPaid;
                  const firstItems = order.totals.lines
                    .slice(0, 2)
                    .map((l) => `${l.qty}× ${l.item.name}`)
                    .join(', ');
                  const extraCount = Math.max(0, order.totals.lines.length - 2);

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 align-top">
                        <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {order.invoiceNumber}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatCompactDate(order.customer.orderDate)}
                        </div>
                      </td>

                      <td className="px-2 py-3 align-top">
                        <div className="font-semibold text-slate-900">
                          {order.customer.name || 'Walk-in / Online Client'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {order.customer.contact || order.customer.deliveryMethod}
                        </div>
                        <div className="mt-1 text-xs text-slate-600">
                          {firstItems || 'Custom Fee Only'}
                          {extraCount > 0 ? ` +${extraCount} more` : ''}
                        </div>
                        {order.customer.notes && (
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {order.customer.notes}
                          </div>
                        )}
                      </td>

                      <td className="px-2 py-3 align-top text-xs text-slate-700 tabular-nums">
                        <div className="font-medium">{formatCompactDate(order.customer.dueDate)}</div>
                        <div className="text-slate-500">
                          {order.pricing.rushEnabled ? 'Rush Order' : order.customer.deliveryMethod}
                        </div>
                      </td>

                      <td className="px-2 py-3 align-top text-right">
                        <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {formatPHP(order.totals.grandTotal)}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-emerald-600 tabular-nums">
                          Profit {formatPHP(order.totals.netProfit)}
                        </div>
                      </td>

                      <td className="px-2 py-3 align-top text-right">
                        {editingPaymentId === order.id ? (
                          <div className="flex items-center justify-end gap-1">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={paymentDraft}
                              onChange={(e) => setPaymentDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitPayment(order.id);
                                } else if (e.key === 'Escape') {
                                  setDraft((prev) => ({
                                    ...prev,
                                    editingPaymentId: null,
                                    paymentDraft: '',
                                  }));
                                }
                              }}
                              className="w-24 rounded border border-blue-500 px-2 py-1 text-right font-mono text-xs tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitPayment(order.id)}
                              className="rounded bg-blue-700 px-2 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div>
                            <div className="font-mono text-xs font-semibold text-violet-700 tabular-nums">
                              Received: {formatPHP(payments.totalReceived)}
                            </div>
                            {payments.totalReceived > 0 && (
                              <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                                DP {formatPHP(payments.downpaymentPaid)}
                                {payments.deliveryPaidAmount > 0
                                  ? ` · Deliv ${formatPHP(payments.deliveryPaidAmount)}`
                                  : ''}
                              </div>
                            )}
                            <div className="mt-0.5 flex items-center justify-end gap-2 text-[11px]">
                              <span
                                className={`font-mono tabular-nums ${
                                  isSettled ? 'font-semibold text-emerald-600' : 'text-slate-500'
                                }`}
                              >
                                {isSettled ? 'Fully Paid' : `Bal: ${formatPHP(balance)}`}
                              </span>
                              <button
                                type="button"
                                onClick={() => startEditPayment(order)}
                                className="font-semibold text-blue-700 hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              {!isSettled && (
                                <>
                                  <button
                                    type="button"
                                    title="Customer paid full amount upfront — keep In Production"
                                    onClick={() =>
                                      onUpdateStatus(order.id, 'Fully Paid — In Production')
                                    }
                                    className="font-semibold text-teal-700 hover:underline cursor-pointer"
                                  >
                                    Full · Prod
                                  </button>
                                  <button
                                    type="button"
                                    title="Mark full balance paid & completed"
                                    onClick={() => onUpdatePayment(order.id, order.totals.grandTotal)}
                                    className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 hover:underline cursor-pointer"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>Settle</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="px-2 py-3 align-top">
                        <select
                          aria-label={`Order status for ${order.invoiceNumber}`}
                          value={order.status}
                          onChange={(e) =>
                            onUpdateStatus(order.id, e.target.value as OrderStatus)
                          }
                          className={`rounded-md border px-2 py-1 text-xs font-semibold focus:outline-none cursor-pointer ${statusStyle(
                            order.status
                          )}`}
                        >
                          {ORDER_STATUSES.map((s) => (
                            <option key={s} value={s} className="bg-white text-slate-900">
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 pl-2 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Edit Order Details"
                            onClick={() => handleOpenEditOrder(order)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            title="Open Printable Receipt / Summary"
                            onClick={() => onViewInvoice(order)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </button>

                          <button
                            type="button"
                            title="Load into Calculator"
                            onClick={() => onLoadOrder(order)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>Load</span>
                          </button>

                          <button
                            type="button"
                            title="Schedule or Update Due Date in Google Calendar"
                            onClick={() => onSyncOrderToCalendar(order)}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            <span>Cal</span>
                          </button>

                          <button
                            type="button"
                            title="Duplicate Order"
                            onClick={() => onDuplicateOrder(order)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            title="Delete Order"
                            onClick={() => onDeleteOrder(order.id)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
