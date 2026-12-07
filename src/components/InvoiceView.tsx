import React, { useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Copy, Download, Printer, Save, X } from 'lucide-react';
import { OFFICIAL_BANNER_URL } from '../data/defaultCatalog';
import {
  CustomerDetails,
  OrderStatus,
  PricingSettings,
  QuoteTotals,
  ShopProfile,
} from '../types/printshop';
import { formatCompactDate, formatPHP, resolveOrderPayments } from '../utils/formatters';
import { downloadInvoicePdf } from '../utils/pdfInvoice';
import { BrandLogoMark } from './BrandBanner';

const ORDER_STATUSES: OrderStatus[] = [
  'Quoted (Pending DP)',
  '50% DP Paid — In Production',
  'Ready for Pickup / Delivery',
  'Fully Paid — Completed',
  'Cancelled',
];

interface InvoiceViewProps {
  shop: ShopProfile;
  invoiceNumber: string;
  onChangeInvoiceNumber: (val: string) => void;
  documentType: 'Quotation' | 'Sales Invoice';
  onChangeDocumentType: (val: 'Quotation' | 'Sales Invoice') => void;
  customer: CustomerDetails;
  onChangeCustomer: (next: CustomerDetails) => void;
  pricing: PricingSettings;
  totals: QuoteTotals;
  dpPaidAmount: number;
  downpaymentPaid: number;
  deliveryPaidAmount: number;
  orderStatus: OrderStatus;
  editingOrderId: string | null;
  onUpdateInvoicePayments: (patch: {
    downpaymentPaid?: number;
    deliveryPaidAmount?: number;
    orderStatus?: OrderStatus;
    documentType?: 'Quotation' | 'Sales Invoice';
  }) => void;
  copied: boolean;
  onCopyQuote: () => void;
  onSaveOrder: () => void;
  onSaveAsNewOrder: () => void;
  onBackToCalculator: () => void;
}

export const InvoiceView: React.FC<InvoiceViewProps> = ({
  shop,
  invoiceNumber,
  onChangeInvoiceNumber,
  documentType,
  onChangeDocumentType,
  customer,
  onChangeCustomer,
  pricing,
  totals,
  dpPaidAmount,
  downpaymentPaid,
  deliveryPaidAmount,
  orderStatus,
  editingOrderId,
  onUpdateInvoicePayments,
  copied,
  onCopyQuote,
  onSaveOrder,
  onSaveAsNewOrder,
  onBackToCalculator,
}) => {
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const payments = resolveOrderPayments({
    grandTotal: totals.grandTotal,
    requiredDownpayment: totals.requiredDownpayment,
    dpPaidAmount,
    downpaymentPaid,
    deliveryPaidAmount,
    status: orderStatus,
  });
  const isCompletedOrDelivered =
    orderStatus === 'Fully Paid — Completed' || payments.isFullyPaid;
  const hasAnyLine = totals.lines.length > 0 || totals.layoutFee > 0;
  const canSaveOrder = hasAnyLine || customer.name.trim() !== '' || customer.contact.trim() !== '';

  const handleDownloadPdf = () => {
    if (!hasAnyLine) return;
    const filename = downloadInvoicePdf({
      shop,
      invoiceNumber,
      documentType,
      customer,
      pricing,
      totals,
      dpPaidAmount: payments.totalReceived,
      downpaymentPaid: payments.downpaymentPaid,
      deliveryPaidAmount: payments.deliveryPaidAmount,
      orderStatus,
    });
    setPrintNotice(`Downloaded ${filename}. Open the file to print or send to your client.`);
  };

  const handlePrint = () => {
    if (!hasAnyLine) return;
    let printDialogOpened = false;
    const onBeforePrint = () => {
      printDialogOpened = true;
    };
    window.addEventListener('beforeprint', onBeforePrint);

    try {
      window.print();
    } catch {
      // Blocked in restricted iframe; fallback below handles PDF export
    }

    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!printDialogOpened) {
        const filename = downloadInvoicePdf({
          shop,
          invoiceNumber,
          documentType,
          customer,
          pricing,
          totals,
          dpPaidAmount: payments.totalReceived,
          downpaymentPaid: payments.downpaymentPaid,
          deliveryPaidAmount: payments.deliveryPaidAmount,
          orderStatus,
        });
        setPrintNotice(
          `Preview iframe blocked the browser print dialog, so ${filename} was downloaded automatically — open it to print, or press Ctrl+P / ⌘P.`
        );
      }
    }, 200);
  };

  const handleMarkCompletedAndDelivered = () => {
    const remainingAfterDp = Math.max(
      0,
      Number((totals.grandTotal - payments.downpaymentPaid).toFixed(2))
    );
    onUpdateInvoicePayments({
      downpaymentPaid: payments.downpaymentPaid,
      deliveryPaidAmount: remainingAfterDp,
      orderStatus: 'Fully Paid — Completed',
      documentType: 'Sales Invoice',
    });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar (hidden in print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToCalculator}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Calculator</span>
          </button>

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            {(
              [
                { value: 'Quotation', label: 'Order Summary & Payment Note' },
                { value: 'Sales Invoice', label: 'Acknowledgement Receipt' },
              ] as const
            ).map((doc) => (
              <button
                key={doc.value}
                type="button"
                onClick={() => onChangeDocumentType(doc.value)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  documentType === doc.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {doc.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
            <span>Ref #</span>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => onChangeInvoiceNumber(e.target.value)}
              className="w-36 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCopyQuote}
            disabled={!hasAnyLine}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copied ? 'Copied' : 'Copy Text Quote'}</span>
          </button>

          <button
            type="button"
            onClick={onSaveOrder}
            disabled={!canSaveOrder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{editingOrderId ? 'Update Order' : 'Save to Tracker'}</span>
          </button>

          {editingOrderId && (
            <button
              type="button"
              onClick={onSaveAsNewOrder}
              disabled={!canSaveOrder}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-45 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save as New</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!hasAnyLine}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={!hasAnyLine}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-45 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Customer Info & Payment Settlement Controls (hidden in print) */}
      <section
        aria-label="Invoice customer and payment settlement"
        className="no-print space-y-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5"
      >
        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 pb-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Customer Name</span>
            <input
              type="text"
              value={customer.name}
              onChange={(e) => onChangeCustomer({ ...customer, name: e.target.value })}
              placeholder="e.g. Juan Dela Cruz"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Contact / Messenger</span>
            <input
              type="text"
              value={customer.contact}
              onChange={(e) => onChangeCustomer({ ...customer, contact: e.target.value })}
              placeholder="e.g. 0917 555 0192"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Fulfillment Method</span>
            <select
              value={customer.deliveryMethod}
              onChange={(e) =>
                onChangeCustomer({
                  ...customer,
                  deliveryMethod: e.target.value as CustomerDetails['deliveryMethod'],
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="Pickup (Cebu Studio)">Pickup (Cebu Studio)</option>
              <option value="Lalamove / Maxim">Lalamove / Maxim</option>
              <option value="GrabExpress">GrabExpress</option>
              <option value="LBC / J&T Nationwide">LBC / J&amp;T Nationwide</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Order Notes</span>
            <input
              type="text"
              value={customer.notes}
              onChange={(e) => onChangeCustomer({ ...customer, notes: e.target.value })}
              placeholder="Color, print placement, address..."
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <label className="flex flex-col gap-1 lg:col-span-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Downpayment Paid (₱)</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateInvoicePayments({
                    downpaymentPaid: Number(totals.requiredDownpayment.toFixed(2)),
                    orderStatus:
                      orderStatus === 'Quoted (Pending DP)'
                        ? '50% DP Paid — In Production'
                        : orderStatus,
                  })
                }
                disabled={!hasAnyLine}
                className="text-[11px] font-semibold text-violet-700 hover:underline disabled:opacity-40 cursor-pointer"
              >
                Use {pricing.downpaymentPercent}% DP ({formatPHP(totals.requiredDownpayment)})
              </button>
            </div>
            <input
              type="number"
              min={0}
              step="any"
              value={payments.downpaymentPaid}
              onChange={(e) => {
                const val = Math.max(0, Number(e.target.value) || 0);
                onUpdateInvoicePayments({ downpaymentPaid: val });
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 lg:col-span-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Paid Upon / After Delivery (₱)</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateInvoicePayments({
                    deliveryPaidAmount: Math.max(
                      0,
                      Number((totals.grandTotal - payments.downpaymentPaid).toFixed(2))
                    ),
                  })
                }
                disabled={!hasAnyLine}
                className="text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-40 cursor-pointer"
              >
                Fill Balance
              </button>
            </div>
            <input
              type="number"
              min={0}
              step="any"
              value={payments.deliveryPaidAmount}
              onChange={(e) => {
                const val = Math.max(0, Number(e.target.value) || 0);
                onUpdateInvoicePayments({ deliveryPaidAmount: val });
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 lg:col-span-3">
            <span className="text-xs font-semibold text-slate-600">Order Status</span>
            <select
              value={orderStatus}
              onChange={(e) =>
                onUpdateInvoicePayments({ orderStatus: e.target.value as OrderStatus })
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1 lg:col-span-3">
            <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
              <span>Total Received:</span>
              <strong className="font-mono text-emerald-700">
                {formatPHP(payments.totalReceived)}
              </strong>
            </div>
            <button
              type="button"
              onClick={handleMarkCompletedAndDelivered}
              disabled={!hasAnyLine || (isCompletedOrDelivered && payments.isFullyPaid)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {isCompletedOrDelivered
                  ? 'Completed & Delivered'
                  : 'Mark Delivered & Paid'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {printNotice && (
        <div
          role="status"
          className="no-print flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900"
        >
          <span>{printNotice}</span>
          <button
            type="button"
            aria-label="Dismiss print notice"
            onClick={() => setPrintNotice(null)}
            className="rounded p-1 text-blue-700 hover:bg-blue-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Printable Invoice Sheet */}
      <article className="print-only-sheet mx-auto max-w-[820px] rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-8 md:p-10 print:p-0">
        <header className="relative overflow-hidden flex flex-col justify-between gap-4 rounded-xl bg-[#0b113a] p-4 text-white sm:flex-row sm:items-center sm:gap-6 sm:p-6 print:flex-row print:items-center print:[print-color-adjust:exact]">
          <img
            src={shop.customBannerDataUrl || OFFICIAL_BANNER_URL}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b113a]/90 via-[#151552]/80 to-[#0b113a]/85"
          />

          <div className="relative z-10 flex min-w-0 items-center gap-3.5 sm:gap-4">
            <BrandLogoMark customLogoUrl={shop.customLogoDataUrl} className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
            <div className="min-w-0">
              <h1 className="font-display break-words text-lg font-extrabold tracking-wide text-white sm:text-xl">
                {shop.businessName} {shop.subBrand}
              </h1>
              <p className="break-words text-[11px] font-semibold tracking-widest text-slate-200 uppercase">
                {shop.tagline}
              </p>
              <p className="mt-1 break-words text-xs text-slate-200/90">{shop.address}</p>
            </div>
          </div>

          <div className="relative z-10 shrink-0 text-left sm:text-right print:text-right">
            <div className="text-xs font-bold tracking-widest text-amber-200 uppercase">
              {documentType === 'Quotation'
                ? 'ORDER SUMMARY & PAYMENT NOTE'
                : 'ACKNOWLEDGEMENT RECEIPT'}
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
              #{invoiceNumber}
            </div>
            <div className="mt-1 text-xs text-slate-200 tabular-nums">
              Date: {formatCompactDate(customer.orderDate)} · Due: {formatCompactDate(customer.dueDate)}
            </div>
          </div>
        </header>

        {/* Client & Fulfillment Grid */}
        <section className="grid grid-cols-1 gap-4 border-b border-slate-200 py-5 sm:grid-cols-2 print:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Billed To
            </div>
            <div className="mt-1 break-words text-sm font-bold text-slate-900">
              {customer.name.trim().normalize('NFKD').normalize('NFC') || 'Walk-in / Online Client'}
            </div>
            <div className="mt-0.5 break-words text-xs text-slate-600">
              Contact: {customer.contact.trim().normalize('NFKD').normalize('NFC') || '—'}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Order Summary &amp; Fulfillment
            </div>
            <div className="mt-1 break-words text-sm font-bold text-slate-900">
              {customer.deliveryMethod} · {totals.totalUnits} pcs
            </div>
            <div className="mt-0.5 break-words text-xs text-slate-600">
              Status:{' '}
              <span
                className={
                  isCompletedOrDelivered
                    ? 'font-semibold text-emerald-700'
                    : 'font-medium text-slate-700'
                }
              >
                {isCompletedOrDelivered ? 'Completed & Delivered — Paid in Full' : orderStatus}
              </span>
            </div>
            {customer.notes.trim() && (
              <div className="mt-0.5 break-words text-xs text-slate-500">
                {customer.notes.trim().normalize('NFKD').normalize('NFC')}
              </div>
            )}
          </div>
        </section>

        {/* Line Items Table */}
        <section className="py-5">
          {!hasAnyLine ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
              No items selected in quote. Return to the Quote Calculator to add items.
            </div>
          ) : (
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[460px] border-collapse text-left print:min-w-0">
                <thead>
                  <tr className="border-b-2 border-slate-300 bg-slate-100 text-[11px] font-bold tracking-wider text-slate-600 uppercase">
                    <th className="px-3 py-2.5">Item Description</th>
                    <th className="px-2 py-2.5 text-center">Qty</th>
                    <th className="px-2 py-2.5 text-right">Unit Price</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {totals.lines.map((line) => (
                  <tr key={line.item.id}>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">{line.item.name}</div>
                      <div className="text-xs text-slate-500">
                        {line.item.category} ·{' '}
                        {line.isManualPrice
                          ? 'Custom Price'
                          : line.tierLabel ||
                            (line.isBulk ? `Bulk (${pricing.bulkThreshold}+)` : 'Retail')}
                      </div>
                    </td>
                    <td className="px-2 py-3 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {line.qty}
                    </td>
                    <td className="px-2 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatPHP(line.unitPrice)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatPHP(line.lineSubtotal)}
                    </td>
                  </tr>
                ))}

                {totals.layoutFee > 0 && (
                  <tr>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">Custom Graphic Layout Fee</div>
                      <div className="text-xs text-slate-500">Design &amp; print preparation</div>
                    </td>
                    <td className="px-2 py-3 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      1
                    </td>
                    <td className="px-2 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatPHP(totals.layoutFee)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatPHP(totals.layoutFee)}
                    </td>
                  </tr>
                )}

                {pricing.rushEnabled && totals.rushFeeAmount > 0 && (
                  <tr>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-orange-800">
                        Rush Order Priority Fee (+{pricing.rushPercent}%)
                      </div>
                      <div className="text-xs text-slate-500">Express turnaround</div>
                    </td>
                    <td className="px-2 py-3 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      1
                    </td>
                    <td className="px-2 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatPHP(totals.rushFeeAmount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm font-semibold text-orange-800 tabular-nums">
                      {formatPHP(totals.rushFeeAmount)}
                    </td>
                  </tr>
                )}
              </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Payment Details & Totals */}
        <section className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 sm:grid-cols-2 sm:gap-8 print:grid-cols-2">
          <div className="min-w-0 space-y-2.5 text-xs text-slate-600">
            <div className="font-bold tracking-wider text-slate-900 uppercase">
              Payment Instructions
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1">
              <div>
                <span className="font-semibold text-slate-800">Account Name:</span>{' '}
                <span>{shop.accountName || '—'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">GCash:</span>{' '}
                <span className="font-mono text-slate-900">{shop.gcashNumber || '—'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">Maya:</span>{' '}
                <span className="font-mono text-slate-900">{shop.mayaNumber || '—'}</span>
              </div>
            </div>
            <p className="text-slate-500">{shop.leadTimeNote}</p>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between text-slate-600">
              <span>Total Units</span>
              <span className="font-mono font-semibold tabular-nums">{totals.totalUnits} pcs</span>
            </div>

            <div className="flex items-center justify-between border-y-2 border-slate-900 py-2.5 text-base font-extrabold text-slate-900">
              <span>TOTAL AMOUNT</span>
              <span className="font-mono text-lg text-blue-700 tabular-nums">
                {formatPHP(totals.grandTotal)}
              </span>
            </div>

            {!payments.isFullyPaid && (
              <div className="flex items-center justify-between pt-1 text-xs font-bold text-violet-700">
                <span>{pricing.downpaymentPercent}% Downpayment Required</span>
                <span className="font-mono tabular-nums">
                  {formatPHP(totals.requiredDownpayment)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Downpayment Paid by Client</span>
              <span className="font-mono tabular-nums">
                {formatPHP(payments.downpaymentPaid)}
              </span>
            </div>

            {(payments.deliveryPaidAmount > 0 || isCompletedOrDelivered) && (
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Paid Upon / After Delivery</span>
                <span className="font-mono tabular-nums">
                  {formatPHP(payments.deliveryPaidAmount)}
                </span>
              </div>
            )}

            {(payments.totalReceived > 0 || isCompletedOrDelivered) && (
              <div className="flex items-center justify-between rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800">
                <span>
                  {isCompletedOrDelivered
                    ? 'Total Amount Received (Completed & Delivered)'
                    : 'Total Amount Received'}
                </span>
                <span className="font-mono tabular-nums">
                  {formatPHP(payments.totalReceived)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-dashed border-slate-300 pt-2 text-sm font-bold text-slate-900">
              <span>
                {payments.isFullyPaid
                  ? 'Remaining Balance Due (Paid in Full)'
                  : payments.totalReceived > 0
                  ? 'Remaining Balance Due'
                  : 'Balance Upon Completion / Delivery'}
              </span>
              <span className="font-mono tabular-nums">
                {formatPHP(payments.remainingBalance)}
              </span>
            </div>
          </div>
        </section>

        <footer className="mt-8 border-t border-slate-100 pt-4 text-center text-[11px] text-slate-400 space-y-1">
          <div>Thank you for supporting {shop.businessName} {shop.subBrand}!</div>
          <div className="text-[10px] text-slate-400">
            For internal tracking and payment acknowledgment only. Not a BIR-registered invoice.
          </div>
        </footer>
      </article>
    </div>
  );
};
