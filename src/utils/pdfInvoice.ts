import { jsPDF } from 'jspdf';
import {
  CustomerDetails,
  OrderStatus,
  PricingSettings,
  QuoteTotals,
  ShopProfile,
} from '../types/printshop';
import { formatCompactDate, resolveOrderPayments } from './formatters';

interface PdfInvoiceParams {
  shop: ShopProfile;
  invoiceNumber: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customer: CustomerDetails;
  pricing: PricingSettings;
  totals: QuoteTotals;
  dpPaidAmount: number;
  downpaymentPaid?: number;
  deliveryPaidAmount?: number;
  orderStatus?: OrderStatus;
}

function formatPdfPHP(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return (
    'PHP ' +
    Number(safe).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function asciiSafe(text: string): string {
  return text
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '-')
    .replace(/₱/g, 'PHP ')
    .trim();
}

export function downloadInvoicePdf({
  shop,
  invoiceNumber,
  documentType,
  customer,
  pricing,
  totals,
  dpPaidAmount,
  downpaymentPaid,
  deliveryPaidAmount,
  orderStatus,
}: PdfInvoiceParams): string {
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
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Header Banner
  doc.setFillColor(15, 23, 66);
  doc.roundedRect(margin, y, contentWidth, 28, 3, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(asciiSafe(`${shop.businessName} ${shop.subBrand}`), margin + 6, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(asciiSafe(shop.tagline.toUpperCase()), margin + 6, y + 15.5);
  doc.text(asciiSafe(shop.address), margin + 6, y + 21);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(253, 230, 138);
  const docHeading =
    documentType === 'Quotation' ? 'ORDER QUOTE / ESTIMATE' : 'ORDER RECEIPT / INVOICE';
  doc.text(docHeading, pageWidth - margin - 6, y + 9, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(`#${asciiSafe(invoiceNumber)}`, pageWidth - margin - 6, y + 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(
    asciiSafe(
      `Date: ${formatCompactDate(customer.orderDate)} | Due: ${formatCompactDate(customer.dueDate)}`
    ),
    pageWidth - margin - 6,
    y + 22,
    { align: 'right' }
  );

  y += 35;

  // Client & Fulfillment Info Boxes
  const halfWidth = (contentWidth - 6) / 2;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, halfWidth, 22, 2, 2, 'FD');
  doc.roundedRect(margin + halfWidth + 6, y, halfWidth, 22, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO', margin + 4, y + 6);
  doc.text('ORDER SUMMARY & FULFILLMENT', margin + halfWidth + 10, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    asciiSafe(customer.name.trim() || 'Walk-in / Online Client'),
    margin + 4,
    y + 12.5,
    { maxWidth: halfWidth - 8 }
  );
  doc.text(
    asciiSafe(
      isCompletedOrDelivered
        ? `${customer.deliveryMethod} - ${totals.totalUnits} pcs (Completed & Delivered)`
        : `${customer.deliveryMethod} - ${totals.totalUnits} pcs`
    ),
    margin + halfWidth + 10,
    y + 12.5,
    { maxWidth: halfWidth - 8 }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    asciiSafe(`Contact: ${customer.contact.trim() || '-'}`),
    margin + 4,
    y + 18,
    { maxWidth: halfWidth - 8 }
  );
  doc.text(
    asciiSafe(customer.notes.trim() || 'Sublimation print quality verified prior to release.'),
    margin + halfWidth + 10,
    y + 18,
    { maxWidth: halfWidth - 8 }
  );

  y += 29;

  // Table Header
  const colDescX = margin + 3;
  const colQtyX = margin + contentWidth - 66;
  const colUnitX = margin + contentWidth - 36;
  const colAmtX = pageWidth - margin - 3;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 8, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.line(margin, y + 8, pageWidth - margin, y + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('ITEM DESCRIPTION', colDescX, y + 5.5);
    doc.text('QTY', colQtyX, y + 5.5, { align: 'center' });
    doc.text('UNIT PRICE', colUnitX, y + 5.5, { align: 'right' });
    doc.text('AMOUNT', colAmtX, y + 5.5, { align: 'right' });
    y += 10;
  };

  drawTableHeader();

  const ensureSpace = (needed: number) => {
    if (y + needed > 272) {
      doc.addPage();
      y = 16;
      drawTableHeader();
    }
  };

  // Line items
  for (const line of totals.lines) {
    ensureSpace(12);
    const tierLabel = line.isManualPrice
      ? 'Custom Price'
      : line.tierLabel || (line.isBulk ? `Bulk (${pricing.bulkThreshold}+)` : 'Retail');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(asciiSafe(line.item.name), colDescX, y + 4.5, { maxWidth: 96 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(asciiSafe(`${line.item.category} - ${tierLabel}`), colDescX, y + 9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(String(line.qty), colQtyX, y + 6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(formatPdfPHP(line.unitPrice), colUnitX, y + 6, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(formatPdfPHP(line.lineSubtotal), colAmtX, y + 6, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 11.5, pageWidth - margin, y + 11.5);
    y += 13;
  }

  if (totals.layoutFee > 0) {
    ensureSpace(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Custom Graphic Layout Fee', colDescX, y + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Design & print preparation', colDescX, y + 9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('1', colQtyX, y + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(formatPdfPHP(totals.layoutFee), colUnitX, y + 6, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatPdfPHP(totals.layoutFee), colAmtX, y + 6, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 11.5, pageWidth - margin, y + 11.5);
    y += 13;
  }

  if (pricing.rushEnabled && totals.rushFeeAmount > 0) {
    ensureSpace(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(154, 52, 18);
    doc.text(`Rush Order Priority Fee (+${pricing.rushPercent}%)`, colDescX, y + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Express turnaround', colDescX, y + 9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('1', colQtyX, y + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(formatPdfPHP(totals.rushFeeAmount), colUnitX, y + 6, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(154, 52, 18);
    doc.text(formatPdfPHP(totals.rushFeeAmount), colAmtX, y + 6, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 11.5, pageWidth - margin, y + 11.5);
    y += 13;
  }

  y += 4;
  ensureSpace(46);

  // Payment Instructions & Totals Footer Block
  const leftWidth = contentWidth * 0.5 - 4;
  const rightX = margin + contentWidth * 0.54;
  const rightEnd = pageWidth - margin;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PAYMENT INSTRUCTIONS', margin, y + 4);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y + 7, leftWidth, 23, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(asciiSafe(`Account Name: ${shop.accountName || '-'}`), margin + 4, y + 13);
  doc.text(asciiSafe(`GCash: ${shop.gcashNumber || '-'}`), margin + 4, y + 19);
  doc.text(asciiSafe(`Maya: ${shop.mayaNumber || '-'}`), margin + 4, y + 25);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(asciiSafe(shop.leadTimeNote), margin, y + 35, { maxWidth: leftWidth });

  // Totals Breakdown (Right Column)
  let ty = y + 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Total Units', rightX, ty);
  doc.setFont('helvetica', 'bold');
  doc.text(`${totals.totalUnits} pcs`, rightEnd, ty, { align: 'right' });

  ty += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(rightX, ty, rightEnd, ty);

  ty += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL AMOUNT', rightX, ty);
  doc.setTextColor(29, 78, 216);
  doc.text(formatPdfPHP(totals.grandTotal), rightEnd, ty, { align: 'right' });

  ty += 3;
  doc.line(rightX, ty, rightEnd, ty);
  doc.setLineWidth(0.2);

  if (!payments.isFullyPaid) {
    ty += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(109, 40, 217);
    doc.text(`${pricing.downpaymentPercent}% Downpayment Required`, rightX, ty);
    doc.text(formatPdfPHP(totals.requiredDownpayment), rightEnd, ty, { align: 'right' });
  }

  ty += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Downpayment Paid by Client', rightX, ty);
  doc.text(formatPdfPHP(payments.downpaymentPaid), rightEnd, ty, { align: 'right' });

  if (payments.deliveryPaidAmount > 0 || isCompletedOrDelivered) {
    ty += 5.5;
    doc.setTextColor(51, 65, 85);
    doc.text('Paid Upon / After Delivery', rightX, ty);
    doc.text(formatPdfPHP(payments.deliveryPaidAmount), rightEnd, ty, { align: 'right' });
  }

  if (payments.totalReceived > 0 || isCompletedOrDelivered) {
    ty += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(4, 120, 87);
    doc.text(
      isCompletedOrDelivered ? 'TOTAL RECEIVED (COMPLETED)' : 'Total Amount Received',
      rightX,
      ty
    );
    doc.text(formatPdfPHP(payments.totalReceived), rightEnd, ty, { align: 'right' });
  }

  ty += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    payments.isFullyPaid
      ? 'Remaining Balance Due'
      : payments.totalReceived > 0
      ? 'Remaining Balance Due'
      : 'Balance Upon Completion / Delivery',
    rightX,
    ty
  );
  doc.text(
    formatPdfPHP(payments.remainingBalance),
    rightEnd,
    ty,
    { align: 'right' }
  );

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    asciiSafe(`Thank you for supporting ${shop.businessName} ${shop.subBrand}!`),
    pageWidth / 2,
    284,
    { align: 'center' }
  );

  const safeFileBase = (invoiceNumber || 'Press-Pixel-Invoice')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `${safeFileBase || 'Invoice'}.pdf`;
  doc.save(filename);
  return filename;
}
