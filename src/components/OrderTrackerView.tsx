import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { OrderStatus, SavedOrder } from '../types/printshop';
import {
  exportOrdersToCSV,
  formatCompactDate,
  formatPHP,
  resolveOrderPayments,
} from '../utils/formatters';

interface OrderTrackerViewProps {
  orders: SavedOrder[];
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  onUpdatePayment: (orderId: string, paidAmount: number) => void;
  onLoadOrder: (order: SavedOrder) => void;
  onViewInvoice: (order: SavedOrder) => void;
  onDuplicateOrder: (order: SavedOrder) => void;
  onDeleteOrder: (orderId: string) => void;
  onImportOrders: (imported: SavedOrder[]) => void;
  onStartNewQuote: () => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Quoted (Pending DP)',
  '50% DP Paid — In Production',
  'Ready for Pickup / Delivery',
  'Fully Paid — Completed',
  'Cancelled',
];

function statusStyle(status: OrderStatus): string {
  switch (status) {
    case 'Fully Paid — Completed':
      return 'text-emerald-700 bg-emerald-50 border-emerald-200';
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

export const OrderTrackerView: React.FC<OrderTrackerViewProps> = ({
  orders,
  onUpdateStatus,
  onUpdatePayment,
  onLoadOrder,
  onViewInvoice,
  onDuplicateOrder,
  onDeleteOrder,
  onImportOrders,
  onStartNewQuote,
}) => {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentDraft, setPaymentDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredOrders = useMemo(() => {
    const raw = searchQuery.trim().toLowerCase();
    const q = raw.startsWith('#') ? raw.slice(1) : raw;
    return orders.filter((order) => {
      if (statusFilter !== 'All' && order.status !== statusFilter) return false;
      if (q) {
        const clientName = (order.customer.name || 'Walk-in / Online Client').toLowerCase();
        const invoiceNum = order.invoiceNumber.toLowerCase();
        const contact = (order.customer.contact || '').toLowerCase();
        if (!clientName.includes(q) && !invoiceNum.includes(q) && !contact.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [orders, statusFilter, searchQuery]);

  const portfolioMetrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'Cancelled');
    const totalRevenue = activeOrders.reduce((s, o) => s + o.totals.grandTotal, 0);
    const totalCollected = activeOrders.reduce(
      (s, o) => s + Math.min(o.dpPaidAmount, o.totals.grandTotal),
      0
    );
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
    link.download = `press-pixel-cebu-orders-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed)) {
          onImportOrders(parsed);
        }
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const startEditPayment = (order: SavedOrder) => {
    setEditingPaymentId(order.id);
    setPaymentDraft(String(order.dpPaidAmount));
  };

  const commitPayment = (orderId: string) => {
    const val = Math.max(0, Number(paymentDraft) || 0);
    onUpdatePayment(orderId, val);
    setEditingPaymentId(null);
  };

  return (
    <div className="space-y-5">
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
              Export to Excel (.csv) matching Press &amp; Pixel Order Tracker columns, or record GCash/Maya payments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

            <button
              type="button"
              onClick={onStartNewQuote}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Quote</span>
            </button>
          </div>
        </div>

        {/* Dedicated Search Bar */}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search orders by client name or invoice number"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by client name or invoice # (e.g. Sugbo, PP-2026...)"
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
                ? 'Build a quote in the calculator and click Save to Tracker to log orders for Excel export.'
                : 'Try adjusting your client name, invoice number, or status filter.'}
            </p>
            {orders.length === 0 ? (
              <button
                type="button"
                onClick={onStartNewQuote}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Quote</span>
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
                  const balance = Math.max(0, order.totals.grandTotal - order.dpPaidAmount);
                  const isSettled = balance <= 0.01 && order.totals.grandTotal > 0;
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
                              step="10"
                              value={paymentDraft}
                              onChange={(e) => setPaymentDraft(e.target.value)}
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
                          (() => {
                            const payments = resolveOrderPayments({
                              grandTotal: order.totals.grandTotal,
                              requiredDownpayment: order.totals.requiredDownpayment,
                              dpPaidAmount: order.dpPaidAmount,
                              downpaymentPaid: order.downpaymentPaid,
                              deliveryPaidAmount: order.deliveryPaidAmount,
                              status: order.status,
                            });
                            return (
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
                                    <button
                                      type="button"
                                      title="Mark full balance paid"
                                      onClick={() => onUpdatePayment(order.id, order.totals.grandTotal)}
                                      className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 hover:underline cursor-pointer"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      <span>Settle</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()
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
                            title="Open Printable Invoice"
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
