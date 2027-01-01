import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  Instagram,
  Loader2,
  MessageCircle,
  Printer,
  QrCode,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import {
  OFFICIAL_BANNER_URL,
  OFFICIAL_WATERMARK_LOGO_URL,
  QR_INSTAGRAM_URL,
  QR_MESSENGER_URL,
  QR_STUDIO_HUB_URL,
} from '../data/defaultCatalog';
import {
  CustomerDetails,
  OrderStatus,
  PricingSettings,
  QuoteTotals,
  ShopProfile,
} from '../types/printshop';
import { formatCompactDate, formatPHP, resolveOrderPayments } from '../utils/formatters';
import {
  generateInvoicePdfBlob,
  savePdfBlob,
} from '../utils/pdfInvoice';

const ORDER_STATUSES: OrderStatus[] = [
  'Quoted (Pending DP)',
  '50% DP Paid — In Production',
  'Fully Paid — In Production',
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
  const [printNotice, setPrintNotice] = useState<{
    message: string;
    tone: 'info' | 'error';
  } | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{
    blob: Blob;
    url: string;
    filename: string;
    reason: string;
  } | null>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement | null>(null);
  const cleanupPrintRef = useRef<(() => void) | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cleanupPrintRef.current?.();
      cleanupPrintRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pdfPreview?.url) {
        URL.revokeObjectURL(pdfPreview.url);
      }
    };
  }, [pdfPreview?.url]);

  const payments = resolveOrderPayments({
    grandTotal: totals.grandTotal,
    requiredDownpayment: totals.requiredDownpayment,
    dpPaidAmount,
    downpaymentPaid,
    deliveryPaidAmount,
    status: orderStatus,
  });
  const isPaidInProduction = orderStatus === 'Fully Paid — In Production';
  const isCompletedOrDelivered =
    orderStatus === 'Fully Paid — Completed' ||
    (payments.isFullyPaid && !isPaidInProduction && orderStatus !== 'Ready for Pickup / Delivery');
  const hasAnyLine =
    totals.lines.length > 0 ||
    totals.layoutFee > 0 ||
    (pricing.rushEnabled && totals.rushFeeAmount > 0);
  const canSaveOrder = hasAnyLine || customer.name.trim() !== '' || customer.contact.trim() !== '';

  const buildPdfParams = () => ({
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

  const generatePdfWithTimeout = async (): Promise<{ blob: Blob; filename: string }> => {
    let timeoutId: number | undefined;
    try {
      return await Promise.race([
        generateInvoicePdfBlob(buildPdfParams()),
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(
            () => reject(new Error('PDF generation timed out.')),
            15000
          );
        }),
      ]);
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    }
  };

  const openPdfPrintModal = async (reason: string) => {
    try {
      const { blob, filename } = await generatePdfWithTimeout();
      if (!isMountedRef.current) return;
      const url = URL.createObjectURL(blob);
      setPdfPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { blob, url, filename, reason };
      });
    } catch {
      if (isMountedRef.current) {
        setPrintNotice({
          tone: 'error',
          message: 'Could not prepare the print PDF. Please try Download PDF again.',
        });
      }
    }
  };

  const closePdfPreview = () => {
    setPdfPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setPrintNotice(null);
    try {
      const { blob, filename } = await generatePdfWithTimeout();
      savePdfBlob(blob, filename);
      if (isMountedRef.current) {
        setPrintNotice({
          tone: 'info',
          message: `Downloaded ${filename}. Open the file to print or send to your client.`,
        });
      }
    } catch {
      if (isMountedRef.current) {
        setPrintNotice({
          tone: 'error',
          message: 'Could not generate the PDF right now. Please try again.',
        });
      }
    } finally {
      if (isMountedRef.current) {
        setIsDownloadingPdf(false);
      }
    }
  };

  const triggerDirectWindowPrint = (onBlocked?: () => void) => {
    cleanupPrintRef.current?.();
    cleanupPrintRef.current = null;

    const originalTitle = document.title;
    const cleanRef = (invoiceNumber || 'Invoice').trim().replace(/[^\w\- ]+/g, '');
    document.title = `${cleanRef || 'Invoice'} - ${shop.businessName} ${shop.subBrand}`;

    let printDialogOpened = false;
    let fallbackTimer: number | null = null;
    let titleRestoreTimer: number | null = null;

    const restoreTitle = () => {
      if (document.title !== originalTitle) {
        document.title = originalTitle;
      }
    };

    const cleanup = () => {
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (titleRestoreTimer !== null) {
        window.clearTimeout(titleRestoreTimer);
        titleRestoreTimer = null;
      }
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      restoreTitle();
      if (cleanupPrintRef.current === cleanup) {
        cleanupPrintRef.current = null;
      }
    };

    const onBeforePrint = () => {
      printDialogOpened = true;
    };

    const onAfterPrint = () => {
      printDialogOpened = true;
      cleanup();
      if (isMountedRef.current) {
        setIsPrinting(false);
      }
    };

    cleanupPrintRef.current = cleanup;
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    let printThrew = false;
    try {
      // Must be called synchronously inside the click handler to keep browser user activation
      window.print();
    } catch {
      printThrew = true;
    }

    fallbackTimer = window.setTimeout(() => {
      if (printThrew || !printDialogOpened) {
        cleanup();
        if (onBlocked) {
          onBlocked();
        } else if (isMountedRef.current) {
          setIsPrinting(false);
        }
      } else {
        if (isMountedRef.current) {
          setIsPrinting(false);
        }
        titleRestoreTimer = window.setTimeout(() => {
          cleanup();
        }, 5000);
      }
    }, 500);
  };

  const handlePrint = () => {
    if (isPrinting) return;
    setIsPrinting(true);
    setPrintNotice(null);

    triggerDirectWindowPrint(() => {
      void (async () => {
        try {
          await openPdfPrintModal(
            'Your browser blocked the direct print dialog in this view. Use the ready-to-print A4 PDF below to print or save it directly.'
          );
        } finally {
          if (isMountedRef.current) {
            setIsPrinting(false);
          }
        }
      })();
    });
  };

  const handlePrintFromPdfFrame = () => {
    const frameWindow = pdfIframeRef.current?.contentWindow;
    if (!frameWindow) {
      if (pdfPreview) {
        savePdfBlob(pdfPreview.blob, pdfPreview.filename);
        setPdfPreview((prev) =>
          prev
            ? {
                ...prev,
                reason: `Downloaded ${prev.filename}. Open it on your device to print.`,
              }
            : null
        );
      }
      return;
    }
    try {
      frameWindow.focus();
      frameWindow.print();
    } catch {
      if (pdfPreview) {
        savePdfBlob(pdfPreview.blob, pdfPreview.filename);
        setPdfPreview((prev) =>
          prev
            ? {
                ...prev,
                reason: `Browser blocked direct PDF printing — downloaded ${prev.filename} instead. Open it to print.`,
              }
            : null
        );
      }
    }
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
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToCalculator}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Calculator</span>
          </button>

          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5">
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
                className={`rounded-md px-3 py-1 text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  documentType === doc.value
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {doc.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-[13px] font-bold text-slate-800">
            <span>Ref #</span>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => onChangeInvoiceNumber(e.target.value)}
              className="w-36 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-[13px] font-bold text-slate-950 focus:border-blue-700 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCopyQuote}
            disabled={!hasAnyLine}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-900 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-700" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            <span>{copied ? 'Copied' : 'Copy Text Quote'}</span>
          </button>

          <button
            type="button"
            onClick={onSaveOrder}
            disabled={!canSaveOrder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-900 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{editingOrderId ? 'Update Order' : 'Save to Tracker'}</span>
          </button>

          {editingOrderId && (
            <button
              type="button"
              onClick={onSaveAsNewOrder}
              disabled={!canSaveOrder}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-[13px] font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>Save as New</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={isDownloadingPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-900 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-wait cursor-pointer"
          >
            {isDownloadingPdf ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>{isDownloadingPdf ? 'Preparing PDF...' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={isPrinting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-[13px] font-bold text-white hover:bg-blue-800 disabled:opacity-60 disabled:cursor-wait cursor-pointer"
          >
            {isPrinting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Printer className="h-4 w-4" />
            )}
            <span>{isPrinting ? 'Opening Print...' : 'Print'}</span>
          </button>
        </div>
      </div>

      {!hasAnyLine && (
        <div
          role="note"
          className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950"
        >
          <span>
            No priced items are selected yet — you can still click <strong>Download PDF</strong> or <strong>Print</strong> for a blank/draft sheet, or add items in Quote Calculator.
          </span>
          <button
            type="button"
            onClick={onBackToCalculator}
            className="font-bold text-amber-900 underline hover:text-amber-700 cursor-pointer"
          >
            Add Items
          </button>
        </div>
      )}

      {/* Customer Info & Payment Settlement Controls (hidden in print) */}
      <section
        aria-label="Invoice customer and payment settlement"
        className="no-print space-y-3.5 rounded-xl border border-slate-300 bg-white px-4 py-4"
      >
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 pb-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-bold text-slate-800">Customer Name</span>
            <input
              type="text"
              value={customer.name}
              onChange={(e) => onChangeCustomer({ ...customer, name: e.target.value })}
              placeholder="e.g. Juan Dela Cruz"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-950 placeholder:font-normal placeholder:text-slate-500 focus:border-blue-700 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-bold text-slate-800">Contact / Messenger</span>
            <input
              type="text"
              value={customer.contact}
              onChange={(e) => onChangeCustomer({ ...customer, contact: e.target.value })}
              placeholder="e.g. 0917 555 0192"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-950 placeholder:font-normal placeholder:text-slate-500 focus:border-blue-700 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-bold text-slate-800">Fulfillment Method</span>
            <select
              value={customer.deliveryMethod}
              onChange={(e) =>
                onChangeCustomer({
                  ...customer,
                  deliveryMethod: e.target.value as CustomerDetails['deliveryMethod'],
                })
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-950 focus:border-blue-700 focus:outline-none"
            >
              <option value="Pickup (Cebu Studio)">Pickup (Cebu Studio)</option>
              <option value="Lalamove / Maxim">Lalamove / Maxim</option>
              <option value="GrabExpress">GrabExpress</option>
              <option value="LBC / J&T Nationwide">LBC / J&amp;T Nationwide</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-bold text-slate-800">Order Notes</span>
            <input
              type="text"
              value={customer.notes}
              onChange={(e) => onChangeCustomer({ ...customer, notes: e.target.value })}
              placeholder="Color, print placement, address..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-950 placeholder:font-normal placeholder:text-slate-500 focus:border-blue-700 focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <label className="flex flex-col gap-1 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[13px] font-bold text-slate-800">
              <span>Downpayment / Advance Paid (₱)</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateInvoicePayments({
                      downpaymentPaid: Number(totals.requiredDownpayment.toFixed(2)),
                      deliveryPaidAmount: 0,
                      orderStatus:
                        orderStatus === 'Quoted (Pending DP)' ||
                        orderStatus === 'Fully Paid — In Production'
                          ? '50% DP Paid — In Production'
                          : orderStatus,
                    })
                  }
                  disabled={!hasAnyLine}
                  className="text-[11px] font-bold text-violet-800 hover:underline disabled:opacity-40 cursor-pointer"
                >
                  Use {pricing.downpaymentPercent}% DP
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateInvoicePayments({
                      downpaymentPaid: Number(totals.grandTotal.toFixed(2)),
                      deliveryPaidAmount: 0,
                      orderStatus: 'Fully Paid — In Production',
                      documentType: 'Sales Invoice',
                    })
                  }
                  disabled={!hasAnyLine}
                  className="text-[11px] font-bold text-teal-700 hover:underline disabled:opacity-40 cursor-pointer"
                >
                  Paid Full — In Prod
                </button>
              </div>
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
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-right font-mono text-sm font-bold text-slate-950 tabular-nums focus:border-blue-700 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 lg:col-span-3">
            <div className="flex items-center justify-between text-[13px] font-bold text-slate-800">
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
                className="text-xs font-bold text-emerald-800 hover:underline disabled:opacity-40 cursor-pointer"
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
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-right font-mono text-sm font-bold text-slate-950 tabular-nums focus:border-blue-700 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 lg:col-span-3">
            <span className="text-[13px] font-bold text-slate-800">Order Status</span>
            <select
              value={orderStatus}
              onChange={(e) =>
                onUpdateInvoicePayments({ orderStatus: e.target.value as OrderStatus })
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-950 focus:border-blue-700 focus:outline-none"
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1 lg:col-span-3">
            <div className="flex items-center justify-between text-[13px] font-bold text-slate-800 tabular-nums">
              <span>Total Received:</span>
              <strong className="font-mono text-sm font-extrabold text-emerald-800">
                {formatPHP(payments.totalReceived)}
              </strong>
            </div>
            <button
              type="button"
              onClick={handleMarkCompletedAndDelivered}
              disabled={!hasAnyLine || (isCompletedOrDelivered && payments.isFullyPaid)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-[13px] font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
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
          role={printNotice.tone === 'error' ? 'alert' : 'status'}
          className={`no-print flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            printNotice.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          <span>{printNotice.message}</span>
          <button
            type="button"
            aria-label="Dismiss print notice"
            onClick={() => setPrintNotice(null)}
            className={`rounded p-1 cursor-pointer ${
              printNotice.tone === 'error'
                ? 'text-red-700 hover:bg-red-100'
                : 'text-blue-700 hover:bg-blue-100'
            }`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Printable Invoice Sheet */}
      <article className="print-only-sheet relative overflow-hidden mx-auto max-w-[820px] rounded-xl border border-slate-300 bg-white p-5 shadow-xs sm:p-8 md:p-10 print:max-w-none print:w-full print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="print-avoid-break relative z-10 space-y-3 print:space-y-1.5 print:[print-color-adjust:exact]">
          {/* First Section (Topmost): Wide Official Press & Pixel Banner with Motto */}
          <div className="w-full overflow-hidden rounded-xl border border-slate-900/15 bg-[#080d2e] shadow-xs print:rounded-lg print:shadow-none">
            <img
              src={shop.customBannerDataUrl || OFFICIAL_BANNER_URL}
              alt={`${shop.businessName} ${shop.subBrand} — ${shop.tagline}`}
              referrerPolicy="no-referrer"
              className="block h-auto w-full object-contain print:mx-auto print:max-h-[34mm]"
            />
          </div>

          {/* Second Section: Two Dark Rounded Cards Side-by-Side (Parallel) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.52fr_1fr] sm:items-stretch print:grid-cols-[1.52fr_1fr] print:items-stretch print:gap-2">
            {/* Left Card: Official White Logo Box + Company Information */}
            <div className="flex min-w-0 items-center gap-3 rounded-xl bg-[#0b1224] p-3.5 text-white shadow-xs md:gap-3.5 md:p-4 print:rounded-lg print:gap-2.5 print:p-2.5">
              <div className="flex h-[74px] w-[74px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1.5 md:h-[86px] md:w-[86px] print:h-[62px] print:w-[62px] print:p-1">
                <img
                  src={shop.customLogoDataUrl || OFFICIAL_WATERMARK_LOGO_URL}
                  alt={`${shop.businessName} ${shop.subBrand} logo`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5 text-left print:space-y-0">
                <h1 className="font-display break-words text-[15px] font-extrabold tracking-wide text-white leading-tight md:text-[17px] print:text-[13.5px]">
                  {shop.businessName} {shop.subBrand}
                </h1>
                <p className="break-words text-[10px] font-extrabold tracking-[0.06em] text-amber-300 uppercase leading-snug md:text-[11px] print:text-[8.5px]">
                  {shop.tagline}
                </p>
                <div className="space-y-0.5 pt-1 text-[10.5px] font-medium text-slate-100 leading-snug md:text-[12px] print:pt-0.5 print:space-y-0 print:text-[9.5px] print:leading-tight">
                  <p className="break-words">{shop.address}</p>
                  {shop.phone && <p className="break-words tabular-nums">{shop.phone}</p>}
                  {shop.email && (
                    <p className="break-all text-sky-200 sm:break-words print:break-words">
                      {shop.email}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Right Card: Order Summary & Payment Note */}
            <div className="flex min-w-0 flex-col justify-between rounded-xl bg-[#0b1224] p-3.5 text-white shadow-xs md:p-4 print:rounded-lg print:p-2.5">
              <div>
                <div className="text-[10.5px] font-extrabold tracking-wider text-amber-300 uppercase md:text-[11.5px] print:text-[9px]">
                  {documentType === 'Quotation'
                    ? 'ORDER SUMMARY & PAYMENT NOTE'
                    : 'ACKNOWLEDGEMENT RECEIPT'}
                </div>
                <div className="mt-1 font-mono text-lg font-extrabold text-white tabular-nums md:text-xl print:mt-0.5 print:text-[15px]">
                  #{invoiceNumber}
                </div>
              </div>

              <div className="mt-2.5 space-y-1 border-t border-white/15 pt-2 text-[11px] md:text-xs print:mt-1.5 print:space-y-0.5 print:pt-1 print:text-[9.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-300">Order Date</span>
                  <span className="font-bold text-white tabular-nums">
                    {formatCompactDate(customer.orderDate)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-300">Due Date</span>
                  <span className="font-bold text-white tabular-nums">
                    {formatCompactDate(customer.dueDate)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-300">Status</span>
                  <span
                    className={`text-right font-bold ${
                      isCompletedOrDelivered
                        ? 'text-emerald-300'
                        : isPaidInProduction
                        ? 'text-teal-300'
                        : 'text-amber-200'
                    }`}
                  >
                    {isCompletedOrDelivered ? 'Completed & Paid in Full' : orderStatus}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Body Content Wrapper with Centered Press & Pixel Logo Watermark */}
        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden"
          >
            <img
              src={shop.customLogoDataUrl || OFFICIAL_WATERMARK_LOGO_URL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-[320px] max-w-[68%] sm:w-[400px] object-contain opacity-[0.075] mix-blend-multiply"
            />
          </div>

          {/* Client & Fulfillment Grid */}
          <section className="print-avoid-break relative z-10 grid grid-cols-1 gap-4 border-b border-slate-300 py-5 sm:grid-cols-2 print:grid-cols-2 print:gap-2.5 print:py-2.5">
          <div className="min-w-0 rounded-lg border border-slate-300 bg-slate-50/80 p-4 print:p-2.5">
            <div className="text-xs font-extrabold tracking-wider text-slate-700 uppercase print:text-[9px]">
              Billed To
            </div>
            <div className="mt-1.5 break-words text-base font-extrabold text-slate-950 print:mt-0.5 print:text-[12px]">
              {customer.name.trim().normalize('NFKD').normalize('NFC') || 'Walk-in / Online Client'}
            </div>
            <div className="mt-1 break-words text-sm font-semibold text-slate-800 print:mt-0.5 print:text-[10.5px]">
              <span className="font-bold text-slate-950">Contact:</span>{' '}
              {customer.contact.trim().normalize('NFKD').normalize('NFC') || '—'}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-300 bg-slate-50/80 p-4 print:p-2.5">
            <div className="text-xs font-extrabold tracking-wider text-slate-700 uppercase print:text-[9px]">
              Order Summary &amp; Fulfillment
            </div>
            <div className="mt-1.5 break-words text-base font-extrabold text-slate-950 print:mt-0.5 print:text-[12px]">
              {customer.deliveryMethod} · {totals.totalUnits} pcs
            </div>
            <div className="mt-1 break-words text-sm font-semibold text-slate-800 print:mt-0.5 print:text-[10.5px]">
              <span className="font-bold text-slate-950">Status:</span>{' '}
              <span
                className={
                  isCompletedOrDelivered
                    ? 'font-extrabold text-emerald-800'
                    : isPaidInProduction
                    ? 'font-extrabold text-teal-800'
                    : 'font-bold text-slate-900'
                }
              >
                {isCompletedOrDelivered ? 'Completed & Delivered — Paid in Full' : orderStatus}
              </span>
            </div>
            {customer.notes.trim() && (
              <div className="mt-1 break-words text-sm font-semibold text-slate-800 print:mt-0.5 print:text-[10.5px]">
                <span className="font-bold text-slate-950">Notes:</span>{' '}
                {customer.notes.trim().normalize('NFKD').normalize('NFC')}
              </div>
            )}
          </div>
        </section>

        {/* Line Items Table */}
        <section className="relative z-10 py-5 print:py-2.5">
          {!hasAnyLine ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/85 px-4 py-10 text-center text-sm font-semibold text-slate-700 print:py-5 print:text-xs">
              No items selected in quote. Return to the Quote Calculator to add items.
            </div>
          ) : (
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[460px] border-collapse text-left print:min-w-0">
                <thead className="print:table-header-group">
                  <tr className="border-b-2 border-slate-800 bg-slate-100/85 text-xs font-extrabold tracking-wider text-slate-900 uppercase print:text-[9.5px]">
                    <th className="w-[52%] px-3 py-3 print:px-2 print:py-1.5">Item Description</th>
                    <th className="w-[10%] px-2 py-3 text-center print:py-1.5">Qty</th>
                    <th className="w-[19%] px-2 py-3 text-right print:py-1.5">Unit Price</th>
                    <th className="w-[19%] px-3 py-3 text-right print:px-2 print:py-1.5">Amount</th>
                  </tr>
                </thead>
              <tbody className="divide-y divide-slate-300 text-sm print:text-[11px]">
                {totals.lines.map((line) => (
                  <tr key={line.item.id}>
                    <td className="px-3 py-3.5 print:px-2 print:py-1.5">
                      <div className="text-[15px] font-bold text-slate-950 print:text-[11.5px] print:leading-tight">{line.item.name}</div>
                      <div className="mt-0.5 text-[13px] font-semibold text-slate-700 print:mt-0 print:text-[9.5px]">
                        {line.item.category} ·{' '}
                        {line.isManualPrice
                          ? 'Custom Price'
                          : line.tierLabel ||
                            (line.isBulk ? `Bulk (${pricing.bulkThreshold}+)` : 'Retail')}
                      </div>
                    </td>
                    <td className="px-2 py-3.5 text-center font-mono text-sm font-bold text-slate-950 tabular-nums print:py-1.5 print:text-[11px]">
                      {line.qty}
                    </td>
                    <td className="px-2 py-3.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums print:py-1.5 print:text-[11px]">
                      {formatPHP(line.unitPrice)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-[15px] font-bold text-slate-950 tabular-nums print:px-2 print:py-1.5 print:text-[11.5px]">
                      {formatPHP(line.lineSubtotal)}
                    </td>
                  </tr>
                ))}

                {totals.layoutFee > 0 && (
                  <tr>
                    <td className="px-3 py-3.5 print:px-2 print:py-1.5">
                      <div className="text-[15px] font-bold text-slate-950 print:text-[11.5px] print:leading-tight">Custom Graphic Layout Fee</div>
                      <div className="mt-0.5 text-[13px] font-semibold text-slate-700 print:mt-0 print:text-[9.5px]">Design &amp; print preparation</div>
                    </td>
                    <td className="px-2 py-3.5 text-center font-mono text-sm font-bold text-slate-950 tabular-nums print:py-1.5 print:text-[11px]">
                      1
                    </td>
                    <td className="px-2 py-3.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums print:py-1.5 print:text-[11px]">
                      {formatPHP(totals.layoutFee)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-[15px] font-bold text-slate-950 tabular-nums print:px-2 print:py-1.5 print:text-[11.5px]">
                      {formatPHP(totals.layoutFee)}
                    </td>
                  </tr>
                )}

                {pricing.rushEnabled && totals.rushFeeAmount > 0 && (
                  <tr>
                    <td className="px-3 py-3.5 print:px-2 print:py-1.5">
                      <div className="text-[15px] font-bold text-orange-900 print:text-[11.5px] print:leading-tight">
                        Rush Order Priority Fee (+{pricing.rushPercent}%)
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold text-slate-700 print:mt-0 print:text-[9.5px]">Express turnaround</div>
                    </td>
                    <td className="px-2 py-3.5 text-center font-mono text-sm font-bold text-slate-950 tabular-nums print:py-1.5 print:text-[11px]">
                      1
                    </td>
                    <td className="px-2 py-3.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums print:py-1.5 print:text-[11px]">
                      {formatPHP(totals.rushFeeAmount)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-[15px] font-bold text-orange-900 tabular-nums print:px-2 print:py-1.5 print:text-[11.5px]">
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
        <section className="print-avoid-break relative z-10 grid grid-cols-1 gap-6 border-t-2 border-slate-300 pt-5 sm:grid-cols-2 sm:gap-8 print:grid-cols-2 print:gap-4 print:pt-2.5">
          <div className="min-w-0 space-y-2.5 text-sm text-slate-800 print:space-y-1.5 print:text-[10.5px]">
            <div className="text-xs font-extrabold tracking-wider text-slate-950 uppercase print:text-[9.5px]">
              Payment Instructions
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-50/80 p-4 space-y-1.5 print:p-2.5 print:space-y-0.5">
              <div>
                <span className="font-bold text-slate-950">Account Name:</span>{' '}
                <span className="font-bold text-slate-900">{shop.accountName || '—'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-950">GCash:</span>{' '}
                <span className="font-mono font-bold text-slate-950">{shop.gcashNumber || '—'}</span>
              </div>
              <div>
                <span className="font-bold text-slate-950">Maya:</span>{' '}
                <span className="font-mono font-bold text-slate-950">{shop.mayaNumber || '—'}</span>
              </div>
            </div>
            <p className="text-[13px] font-semibold text-slate-800 print:text-[9.5px] print:leading-snug">{shop.leadTimeNote}</p>
          </div>

          <div className="space-y-2.5 text-sm print:space-y-1 print:text-[10.5px]">
            <div className="flex items-center justify-between text-sm font-bold text-slate-800 print:text-[10.5px]">
              <span>Total Units</span>
              <span className="font-mono font-extrabold text-slate-950 tabular-nums">{totals.totalUnits} pcs</span>
            </div>

            <div className="flex items-center justify-between border-y-2 border-slate-950 py-3 text-base font-extrabold text-slate-950 print:py-1.5 print:text-[12.5px]">
              <span>TOTAL AMOUNT</span>
              <span className="font-mono text-xl font-extrabold text-blue-800 tabular-nums print:text-[15px]">
                {formatPHP(totals.grandTotal)}
              </span>
            </div>

            {!payments.isFullyPaid && (
              <div className="flex items-center justify-between pt-1 text-sm font-bold text-violet-900 print:pt-0.5 print:text-[10.5px]">
                <span>{pricing.downpaymentPercent}% Downpayment Required</span>
                <span className="font-mono font-extrabold tabular-nums">
                  {formatPHP(totals.requiredDownpayment)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-sm font-bold text-slate-800 print:text-[10.5px]">
              <span>
                {isPaidInProduction || (payments.downpaymentPaid >= totals.grandTotal && totals.grandTotal > 0)
                  ? 'Full Payment Paid (Advance)'
                  : 'Downpayment Paid by Client'}
              </span>
              <span className="font-mono font-bold text-slate-950 tabular-nums">
                {formatPHP(payments.downpaymentPaid)}
              </span>
            </div>

            {(payments.deliveryPaidAmount > 0 || isCompletedOrDelivered) && (
              <div className="flex items-center justify-between text-sm font-bold text-slate-800 print:text-[10.5px]">
                <span>Paid Upon / After Delivery</span>
                <span className="font-mono font-bold text-slate-950 tabular-nums">
                  {formatPHP(payments.deliveryPaidAmount)}
                </span>
              </div>
            )}

            {(payments.totalReceived > 0 || isCompletedOrDelivered) && (
              <div className="flex items-center justify-between rounded-md border border-emerald-300 bg-emerald-50/90 px-3 py-2 text-sm font-extrabold text-emerald-900 print:px-2 print:py-1 print:text-[10.5px]">
                <span>
                  {isCompletedOrDelivered
                    ? 'Total Amount Received (Completed & Delivered)'
                    : isPaidInProduction
                    ? 'Total Amount Received (Paid in Full — In Production)'
                    : 'Total Amount Received'}
                </span>
                <span className="font-mono font-extrabold tabular-nums">
                  {formatPHP(payments.totalReceived)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between border-t-2 border-dashed border-slate-400 pt-2.5 text-base font-extrabold text-slate-950 print:pt-1.5 print:text-[11.5px]">
              <span>
                {payments.isFullyPaid
                  ? 'Remaining Balance Due (Paid in Full)'
                  : payments.totalReceived > 0
                  ? 'Remaining Balance Due'
                  : 'Balance Upon Completion / Delivery'}
              </span>
              <span className="font-mono font-extrabold tabular-nums">
                {formatPHP(payments.remainingBalance)}
              </span>
            </div>
          </div>
        </section>

        {/* Social Media & Studio QR Showcase */}
        <section
          aria-label="Connect & Scan Press and Pixel Cebu Social Pages"
          className="relative z-10 mt-6 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs print:mt-2.5 print:rounded-lg print:break-inside-avoid print:[print-color-adjust:exact]"
        >
          <div className="flex flex-col gap-2 bg-[#0b1224] px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between print:flex-row print:items-center print:justify-between print:px-3 print:py-1.5">
            <div className="min-w-0 space-y-0.5 print:space-y-0">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-[0.08em] text-amber-300 uppercase print:text-[8px]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300 print:h-2.5 print:w-2.5" />
                <span>See the Magic Behind Every Print · Scan to Explore</span>
              </div>
              <h2 className="font-display text-sm font-extrabold tracking-tight text-white sm:text-[15px] print:text-[11px]">
                Curious how your custom order comes to life?
              </h2>
              <p className="text-[11px] font-medium text-slate-300 print:hidden">
                Point your phone camera at any code below for real order showcases, pressing reels, bundle promos &amp; fast artwork chat.
              </p>
            </div>
            <div className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md border border-amber-300/35 bg-white/10 px-2.5 py-1.5 text-[10px] font-extrabold tracking-wider text-amber-200 uppercase sm:self-center print:px-2 print:py-1 print:text-[8px]">
              <QrCode className="h-3.5 w-3.5 text-amber-300 print:h-2.5 print:w-2.5" />
              <span>Scan Any Tile</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 bg-slate-50/90 p-3.5 sm:grid-cols-3 sm:p-4 print:grid-cols-3 print:gap-2 print:p-2">
            {/* Tile 1: Official Studio Hub */}
            <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs print:rounded-md">
              <div className="h-1.5 w-full bg-gradient-to-r from-cyan-500 via-blue-600 to-fuchsia-600 print:h-1" />
              <div className="flex flex-1 flex-col items-center p-3 text-center print:p-1.5">
                <div className="flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-blue-700 uppercase print:text-[8px]">
                  <Globe className="h-3 w-3 shrink-0 print:h-2.5 print:w-2.5" />
                  <span>01 · Studio Hub</span>
                </div>
                <div className="mt-2 aspect-square w-36 overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5 shadow-2xs sm:w-32 md:w-36 print:mt-1 print:w-[68px] print:rounded print:p-0.5">
                  <img
                    src={QR_STUDIO_HUB_URL}
                    alt="Press and Pixel Cebu Studio Hub QR Code"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="mt-2 text-xs font-extrabold text-slate-950 print:mt-1 print:text-[9.5px]">
                  Press &amp; Pixel Page
                </div>
                <p className="mt-0.5 text-[11px] font-medium leading-snug text-slate-600 print:mt-0 print:text-[8px] print:leading-tight">
                  Browse finished prints, merch packages &amp; seasonal promos.
                </p>
              </div>
            </div>

            {/* Tile 2: Instagram */}
            <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs print:rounded-md">
              <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600 print:h-1" />
              <div className="flex flex-1 flex-col items-center p-3 text-center print:p-1.5">
                <div className="flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-rose-600 uppercase print:text-[8px]">
                  <Instagram className="h-3 w-3 shrink-0 print:h-2.5 print:w-2.5" />
                  <span>02 · Instagram</span>
                </div>
                <div className="mt-2 aspect-square w-36 overflow-hidden rounded-lg border border-rose-200 bg-white p-1.5 shadow-2xs sm:w-32 md:w-36 print:mt-1 print:w-[68px] print:rounded print:p-0.5">
                  <img
                    src={QR_INSTAGRAM_URL}
                    alt="Press and Pixel Cebu Instagram QR Code (@press.pixelcebu)"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="mt-2 text-xs font-extrabold text-slate-950 print:mt-1 print:text-[9.5px]">
                  @press.pixelcebu
                </div>
                <p className="mt-0.5 text-[11px] font-medium leading-snug text-slate-600 print:mt-0 print:text-[8px] print:leading-tight">
                  Watch pressing reels, color tests &amp; custom gift ideas.
                </p>
              </div>
            </div>

            {/* Tile 3: Messenger */}
            <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs print:rounded-md">
              <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-sky-500 to-indigo-600 print:h-1" />
              <div className="flex flex-1 flex-col items-center p-3 text-center print:p-1.5">
                <div className="flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-sky-700 uppercase print:text-[8px]">
                  <MessageCircle className="h-3 w-3 shrink-0 print:h-2.5 print:w-2.5" />
                  <span>03 · Messenger</span>
                </div>
                <div className="mt-2 aspect-square w-36 overflow-hidden rounded-lg border border-slate-900/20 bg-black p-1 shadow-2xs sm:w-32 md:w-36 print:mt-1 print:w-[68px] print:rounded print:p-0.5">
                  <img
                    src={QR_MESSENGER_URL}
                    alt="Press and Pixels Messenger QR Code (@PressPixelCebu)"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-bottom"
                  />
                </div>
                <div className="mt-2 text-xs font-extrabold text-slate-950 print:mt-1 print:text-[9.5px]">
                  @PressPixelCebu
                </div>
                <p className="mt-0.5 text-[11px] font-medium leading-snug text-slate-600 print:mt-0 print:text-[8px] print:leading-tight">
                  Send designs directly, check rush slots &amp; track pickups.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 bg-slate-100/80 px-4 py-2 text-center text-[11px] font-semibold text-slate-700 print:py-1 print:text-[8.5px]">
            Tag <span className="font-extrabold text-slate-950">@press.pixelcebu</span> when you unbox your prints — we love featuring our clients&apos; creations!
          </div>
        </section>

        <footer className="print-avoid-break relative z-10 mt-8 border-t border-slate-300 pt-4 text-center space-y-1 print:mt-2.5 print:pt-2 print:space-y-0.5">
          <div className="text-sm font-bold text-slate-900 print:text-[10.5px]">
            Thank you for supporting {shop.businessName} {shop.subBrand}!
          </div>
          <div className="text-xs font-semibold text-slate-700 print:text-[9px]">
            For internal tracking and payment acknowledgment only. Not a BIR-registered invoice.
          </div>
        </footer>
        </div>
      </article>

      {/* Embedded Ready-to-Print PDF Fallback Modal */}
      {pdfPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-print-modal-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-2xs sm:p-5"
        >
          <div className="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <h2 id="pdf-print-modal-title" className="text-sm font-extrabold text-slate-900 sm:text-base">
                  Ready to Print — {pdfPreview.filename}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {pdfPreview.reason}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close print preview"
                onClick={closePdfPreview}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-5">
              <button
                type="button"
                onClick={() => savePdfBlob(pdfPreview.blob, pdfPreview.filename)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Download PDF to Print</span>
              </button>

              <button
                type="button"
                onClick={handlePrintFromPdfFrame}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>Print PDF</span>
              </button>

              <button
                type="button"
                onClick={() => triggerDirectWindowPrint()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <span>Try Browser Print (Ctrl+P)</span>
              </button>
            </div>

            <div className="flex-1 bg-slate-200 p-2 sm:p-3">
              <iframe
                ref={pdfIframeRef}
                src={pdfPreview.url}
                title={`Printable preview for ${pdfPreview.filename}`}
                className="h-full w-full rounded-lg border border-slate-300 bg-white shadow-xs"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
