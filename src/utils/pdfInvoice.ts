import { jsPDF } from 'jspdf';
import {
  OFFICIAL_BANNER_URL,
  OFFICIAL_LOGO_URL,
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
import { formatCompactDate, resolveOrderPayments } from './formatters';

let cachedOfficialLogoPng: string | null = null;
let logoPreloadInFlight = false;
let cachedOfficialBannerPng: string | null = null;
let bannerPreloadInFlight = false;
let cachedWatermarkPng: string | null = null;
let watermarkPreloadInFlight = false;
let cachedStudioQrPng: string | null = null;
let studioQrPreloadInFlight = false;
let cachedInstagramQrPng: string | null = null;
let instagramQrPreloadInFlight = false;
let cachedMessengerQrPng: string | null = null;
let messengerQrPreloadInFlight = false;

function preloadOfficialLogo(sourceUrl = OFFICIAL_WATERMARK_LOGO_URL, isFallback = false): void {
  if (typeof window === 'undefined' || cachedOfficialLogoPng || logoPreloadInFlight) return;
  logoPreloadInFlight = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    logoPreloadInFlight = false;
    try {
      const size = 240;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      const scale = Math.min(size / (img.width || 1), size / (img.height || 1));
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      cachedOfficialLogoPng = canvas.toDataURL('image/png');
    } catch {
      // Ignore canvas security/loading errors
    }
  };
  img.onerror = () => {
    logoPreloadInFlight = false;
    if (!isFallback) {
      preloadOfficialLogo(OFFICIAL_LOGO_URL, true);
    }
  };
  img.src = sourceUrl;
}

function preloadOfficialBanner(sourceUrl = OFFICIAL_BANNER_URL): void {
  if (typeof window === 'undefined' || cachedOfficialBannerPng || bannerPreloadInFlight) return;
  bannerPreloadInFlight = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    bannerPreloadInFlight = false;
    try {
      const targetW = img.naturalWidth || img.width || 2000;
      const targetH = img.naturalHeight || img.height || 576;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#080d2e';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      cachedOfficialBannerPng = canvas.toDataURL('image/jpeg', 0.94);
    } catch {
      // Ignore canvas security/loading errors
    }
  };
  img.onerror = () => {
    bannerPreloadInFlight = false;
  };
  img.src = sourceUrl;
}

function preloadWatermarkLogo(sourceUrl = OFFICIAL_WATERMARK_LOGO_URL): void {
  if (typeof window === 'undefined' || cachedWatermarkPng || watermarkPreloadInFlight) return;
  watermarkPreloadInFlight = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    watermarkPreloadInFlight = false;
    try {
      const size = 340;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.globalAlpha = 0.085;
      const scale = Math.min(size / (img.width || 1), size / (img.height || 1));
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      ctx.globalAlpha = 1;
      cachedWatermarkPng = canvas.toDataURL('image/png');
    } catch {
      // Ignore canvas security/loading errors
    }
  };
  img.onerror = () => {
    watermarkPreloadInFlight = false;
  };
  img.src = sourceUrl;
}

function preloadQrTile(
  sourceUrl: string,
  options: {
    mode: 'contain-white' | 'crop-bottom-black';
    trimBottomPx?: number;
    isInFlight: () => boolean;
    setInFlight: (val: boolean) => void;
    hasCached: () => boolean;
    setCached: (dataUrl: string) => void;
  }
): void {
  if (typeof window === 'undefined' || options.hasCached() || options.isInFlight()) return;
  options.setInFlight(true);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    options.setInFlight(false);
    try {
      const size = 280;
      const pad = 10;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const natW = img.naturalWidth || img.width || size;
      const natH = img.naturalHeight || img.height || size;

      if (options.mode === 'crop-bottom-black') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, size, size);
        const sq = Math.min(natW, natH);
        const sx = Math.max(0, Math.floor((natW - sq) / 2));
        const sy = Math.max(0, natH - sq);
        ctx.drawImage(img, sx, sy, sq, sq, pad, pad, size - pad * 2, size - pad * 2);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        const trimBottom = options.trimBottomPx ?? 0;
        const srcH = Math.max(1, natH - trimBottom);
        const inner = size - pad * 2;
        const scale = Math.min(inner / natW, inner / srcH);
        const dw = natW * scale;
        const dh = srcH * scale;
        ctx.drawImage(img, 0, 0, natW, srcH, (size - dw) / 2, (size - dh) / 2, dw, dh);
      }

      options.setCached(canvas.toDataURL('image/png'));
    } catch {
      // Ignore canvas security/loading errors
    }
  };
  img.onerror = () => {
    options.setInFlight(false);
  };
  img.src = sourceUrl;
}

function preloadAllQrTiles(): void {
  preloadQrTile(QR_STUDIO_HUB_URL, {
    mode: 'contain-white',
    isInFlight: () => studioQrPreloadInFlight,
    setInFlight: (val) => {
      studioQrPreloadInFlight = val;
    },
    hasCached: () => Boolean(cachedStudioQrPng),
    setCached: (dataUrl) => {
      cachedStudioQrPng = dataUrl;
    },
  });
  preloadQrTile(QR_INSTAGRAM_URL, {
    mode: 'contain-white',
    trimBottomPx: 4,
    isInFlight: () => instagramQrPreloadInFlight,
    setInFlight: (val) => {
      instagramQrPreloadInFlight = val;
    },
    hasCached: () => Boolean(cachedInstagramQrPng),
    setCached: (dataUrl) => {
      cachedInstagramQrPng = dataUrl;
    },
  });
  preloadQrTile(QR_MESSENGER_URL, {
    mode: 'crop-bottom-black',
    isInFlight: () => messengerQrPreloadInFlight,
    setInFlight: (val) => {
      messengerQrPreloadInFlight = val;
    },
    hasCached: () => Boolean(cachedMessengerQrPng),
    setCached: (dataUrl) => {
      cachedMessengerQrPng = dataUrl;
    },
  });
}

preloadOfficialLogo();
preloadOfficialBanner();
preloadWatermarkLogo();
preloadAllQrTiles();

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

/**
 * Normalizes Unicode styled text (e.g. mobile/Messenger bold/italic fonts like 𝗠𝗮𝗿𝗶𝗮),
 * smart punctuation, and currency symbols into clean WinAnsi-safe text for jsPDF Helvetica
 * so characters never render as garbled surrogate bytes (e.g. Ø5Ü...).
 */
function sanitizePdfText(text: string): string {
  if (!text) return '';
  return text
    .normalize('NFKD')
    .normalize('NFC')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '-')
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/×/g, 'x')
    .replace(/₱/g, 'PHP ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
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
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Header Banner (showcases official Press & Pixel Cebu banner with motto + crisp document info)
  if (!cachedOfficialLogoPng && !shop.customLogoDataUrl) {
    preloadOfficialLogo();
  }
  if (!cachedOfficialBannerPng && !shop.customBannerDataUrl) {
    preloadOfficialBanner();
  }
  if (!cachedWatermarkPng) {
    preloadWatermarkLogo();
  }
  preloadAllQrTiles();

  const bannerData = shop.customBannerDataUrl || cachedOfficialBannerPng;
  const logoData = shop.customLogoDataUrl || cachedOfficialLogoPng;

  const titleText = sanitizePdfText(`${shop.businessName} ${shop.subBrand}`) || 'PRESS & PIXEL CEBU';
  const taglineText = sanitizePdfText(shop.tagline.toUpperCase());
  const addressText = sanitizePdfText(shop.address);
  const contactLineText = sanitizePdfText(
    [shop.phone, shop.email].filter(Boolean).join(' | ')
  );
  const docHeading =
    documentType === 'Quotation'
      ? 'ORDER SUMMARY & PAYMENT NOTE'
      : 'ACKNOWLEDGEMENT RECEIPT';
  const refText = `#${sanitizePdfText(invoiceNumber) || 'DRAFT'}`;
  const datesText = sanitizePdfText(
    `Date: ${formatCompactDate(customer.orderDate)} | Due: ${formatCompactDate(customer.dueDate)}`
  );

  let headerHeight = 44;

  if (bannerData) {
    let topBandHeight = Number(((contentWidth * 576) / 2000).toFixed(1));
    try {
      const props = doc.getImageProperties(bannerData);
      if (props.width > 0 && props.height > 0) {
        topBandHeight = Math.min(
          60,
          Number(((contentWidth * props.height) / props.width).toFixed(1))
        );
      }
    } catch {
      // Fall back to default 2000x576 aspect ratio
    }
    const gapBetween = 3.5;

    // 1. Topmost Wide Official Banner (exact natural aspect ratio)
    try {
      doc.addImage(bannerData, margin, y, contentWidth, topBandHeight);
    } catch {
      // Skip banner image if format is unsupported
    }

    // 2. Two Parallel Dark Rounded Cards Side-by-Side (1.52fr Left / 1fr Right)
    const rowY = y + topBandHeight + gapBetween;
    const cardGap = 3.5;
    const leftCardW = Number((((contentWidth - cardGap) * 1.52) / 2.52).toFixed(2));
    const rightCardW = Number((contentWidth - cardGap - leftCardW).toFixed(2));
    const logoBoxSize = 21.5;
    const infoX = margin + 3.5 + logoBoxSize + 3;
    const infoMaxW = leftCardW - (logoBoxSize + 10);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    const titleLines = doc.splitTextToSize(titleText, infoMaxW) as string[];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    const tagLines = taglineText ? (doc.splitTextToSize(taglineText, infoMaxW) as string[]) : [];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    const addrLines = addressText ? (doc.splitTextToSize(addressText, infoMaxW) as string[]) : [];
    const phoneText = sanitizePdfText(shop.phone || '');
    const emailText = sanitizePdfText(shop.email || '');
    const phoneLines = phoneText ? (doc.splitTextToSize(phoneText, infoMaxW) as string[]) : [];
    const emailLines = emailText ? (doc.splitTextToSize(emailText, infoMaxW) as string[]) : [];

    const companyTextH =
      titleLines.length * 4 +
      (tagLines.length > 0 ? tagLines.length * 3.1 + 1.4 : 0) +
      (addrLines.length + phoneLines.length + emailLines.length) * 3.3;
    const cardH = Math.max(33, companyTextH + 8);

    doc.setFillColor(11, 18, 36);
    doc.roundedRect(margin, rowY, leftCardW, cardH, 2.5, 2.5, 'F');
    doc.roundedRect(margin + leftCardW + cardGap, rowY, rightCardW, cardH, 2.5, 2.5, 'F');

    // Left Card: White Square Logo Box + Company Details
    if (logoData) {
      try {
        const logoX = margin + 3.5;
        const logoY = rowY + (cardH - logoBoxSize) / 2;
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(logoX, logoY, logoBoxSize, logoBoxSize, 1.5, 1.5, 'F');
        doc.addImage(logoData, logoX + 1, logoY + 1, logoBoxSize - 2, logoBoxSize - 2);
      } catch {
        // Skip logo image if format is unsupported
      }
    }

    let lyHead = rowY + (cardH - companyTextH) / 2 + 2.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(titleLines, infoX, lyHead);
    lyHead += titleLines.length * 4;

    if (tagLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(252, 211, 77);
      doc.text(tagLines, infoX, lyHead);
      lyHead += tagLines.length * 3.1 + 1.4;
    }

    if (addrLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(241, 245, 249);
      doc.text(addrLines, infoX, lyHead);
      lyHead += addrLines.length * 3.3;
    }

    if (phoneLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(226, 232, 240);
      doc.text(phoneLines, infoX, lyHead);
      lyHead += phoneLines.length * 3.3;
    }

    if (emailLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(186, 230, 253);
      doc.text(emailLines, infoX, lyHead);
    }

    // Right Card: Order Summary & Payment Note with Aligned Key-Value Rows
    const rightCardX = margin + leftCardW + cardGap;
    const rightEdge = rightCardX + rightCardW - 3.5;
    const rightInnerW = rightCardW - 7;
    let ryHead = rowY + 6.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(252, 211, 77);
    doc.text(docHeading, rightCardX + 3.5, ryHead, { maxWidth: rightInnerW });

    ryHead += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(255, 255, 255);
    doc.text(refText, rightCardX + 3.5, ryHead, { maxWidth: rightInnerW });

    const dividerY = rowY + cardH - 15;
    doc.setDrawColor(51, 65, 85);
    doc.line(rightCardX + 3.5, dividerY, rightEdge, dividerY);

    let kvY = dividerY + 4.1;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(203, 213, 225);
    doc.text('Order Date', rightCardX + 3.5, kvY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(formatCompactDate(customer.orderDate)), rightEdge, kvY, {
      align: 'right',
    });

    kvY += 3.9;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text('Due Date', rightCardX + 3.5, kvY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(formatCompactDate(customer.dueDate)), rightEdge, kvY, {
      align: 'right',
    });

    kvY += 3.9;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text('Status', rightCardX + 3.5, kvY);
    doc.setFont('helvetica', 'bold');
    if (isCompletedOrDelivered) {
      doc.setTextColor(134, 239, 172);
    } else {
      doc.setTextColor(253, 230, 138);
    }
    doc.text(
      sanitizePdfText(isCompletedOrDelivered ? 'Completed & Paid in Full' : orderStatus || 'Quoted'),
      rightEdge,
      kvY,
      { align: 'right', maxWidth: rightInnerW - 14 }
    );

    headerHeight = topBandHeight + gapBetween + cardH;
  } else {
    const hasLogo = Boolean(logoData);
    const logoOffset = hasLogo ? 22 : 0;
    const leftHeaderMaxW = contentWidth * 0.56 - logoOffset;
    const rightHeaderMaxW = contentWidth * 0.4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    const titleLines = doc.splitTextToSize(titleText, leftHeaderMaxW) as string[];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const taglineLines = taglineText ? (doc.splitTextToSize(taglineText, leftHeaderMaxW) as string[]) : [];
    const combinedAddr = [addressText, contactLineText].filter(Boolean).join(' | ');
    const addressLines = combinedAddr ? (doc.splitTextToSize(combinedAddr, leftHeaderMaxW) as string[]) : [];

    const leftHeaderHeight =
      6 + titleLines.length * 5.5 + taglineLines.length * 4.2 + addressLines.length * 4.2 + 5;
    headerHeight = Math.max(30, leftHeaderHeight);

    doc.setFillColor(15, 23, 66);
    doc.roundedRect(margin, y, contentWidth, headerHeight, 3, 3, 'F');

    if (logoData) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(pageWidth - margin - 24, y + 5, 19, 19, 2, 2, 'F');
        doc.addImage(logoData, pageWidth - margin - 23.5, y + 5.5, 18, 18);
      } catch {
        // Skip logo image if data format is unsupported
      }
    }

    let hy = y + 9;
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(titleLines, margin + 6, hy);
    hy += titleLines.length * 5.5;

    if (taglineLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(253, 224, 71);
      doc.text(taglineLines, margin + 6, hy);
      hy += taglineLines.length * 4.2;
    }

    if (addressLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(226, 232, 240);
      doc.text(addressLines, margin + 6, hy);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(253, 224, 71);
    doc.text(docHeading, pageWidth - margin - 28, y + 9, {
      align: 'right',
      maxWidth: rightHeaderMaxW,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(255, 255, 255);
    doc.text(refText, pageWidth - margin - 28, y + 16, {
      align: 'right',
      maxWidth: rightHeaderMaxW,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(241, 245, 249);
    doc.text(datesText, pageWidth - margin - 28, y + 22, {
      align: 'right',
      maxWidth: rightHeaderMaxW,
    });
  }

  y += headerHeight + 6;

  // Client & Fulfillment Info Boxes with dynamic text wrapping (never overflows or overlaps)
  const halfWidth = (contentWidth - 6) / 2;
  const boxInnerWidth = halfWidth - 8;

  const clientNameRaw = sanitizePdfText(customer.name) || 'Walk-in / Online Client';
  const contactRaw = `Contact: ${sanitizePdfText(customer.contact) || '-'}`;
  const fulfillmentRaw = sanitizePdfText(
    `${customer.deliveryMethod} - ${totals.totalUnits} ${totals.totalUnits === 1 ? 'pc' : 'pcs'}`
  );
  const statusRaw = sanitizePdfText(
    `Status: ${
      isCompletedOrDelivered
        ? 'Completed & Delivered - Paid in Full'
        : orderStatus || 'Quoted (Pending DP)'
    }`
  );
  const notesRaw = sanitizePdfText(customer.notes);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const clientNameLines = doc.splitTextToSize(clientNameRaw, boxInnerWidth) as string[];
  const fulfillmentLines = doc.splitTextToSize(fulfillmentRaw, boxInnerWidth) as string[];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const contactLines = doc.splitTextToSize(contactRaw, boxInnerWidth) as string[];
  const statusLines = doc.splitTextToSize(statusRaw, boxInnerWidth) as string[];
  const notesLines = notesRaw ? (doc.splitTextToSize(notesRaw, boxInnerWidth) as string[]) : [];

  const leftHeight = 10 + clientNameLines.length * 4.5 + 1.5 + contactLines.length * 4 + 4;
  const rightHeight =
    10 +
    fulfillmentLines.length * 4.5 +
    1.5 +
    statusLines.length * 4 +
    (notesLines.length > 0 ? 1 + notesLines.length * 4 : 0) +
    4;
  const infoBoxHeight = Math.max(24, leftHeight, rightHeight);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, halfWidth, infoBoxHeight, 2, 2, 'FD');
  doc.roundedRect(margin + halfWidth + 6, y, halfWidth, infoBoxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO', margin + 4, y + 6);
  doc.text('ORDER SUMMARY & FULFILLMENT', margin + halfWidth + 10, y + 6);

  // Left box content
  let ly = y + 11.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(clientNameLines, margin + 4, ly);
  ly += clientNameLines.length * 4.5 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(contactLines, margin + 4, ly);

  // Right box content
  let ry = y + 11.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(fulfillmentLines, margin + halfWidth + 10, ry);
  ry += fulfillmentLines.length * 4.5 + 1.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (isCompletedOrDelivered) {
    doc.setTextColor(4, 120, 87);
  } else {
    doc.setTextColor(71, 85, 105);
  }
  doc.text(statusLines, margin + halfWidth + 10, ry);
  ry += statusLines.length * 4;

  if (notesLines.length > 0) {
    ry += 1;
    doc.setTextColor(100, 116, 139);
    doc.text(notesLines, margin + halfWidth + 10, ry);
  }

  y += infoBoxHeight + 7;

  const drawBodyWatermark = () => {
    if (!cachedWatermarkPng) return;
    try {
      const wmSize = 104;
      const wmX = (pageWidth - wmSize) / 2;
      const wmY = Math.max(y + 12, (pageHeight - wmSize) / 2 + 8);
      doc.addImage(cachedWatermarkPng, wmX, wmY, wmSize, wmSize);
    } catch {
      // Skip watermark if unsupported
    }
  };

  drawBodyWatermark();

  // Table Header
  const colDescX = margin + 3;
  const colQtyX = margin + contentWidth - 66;
  const colUnitX = margin + contentWidth - 36;
  const colAmtX = pageWidth - margin - 3;
  const descMaxWidth = contentWidth - 82;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 8, 'F');
    doc.setDrawColor(30, 41, 59);
    doc.line(margin, y + 8, pageWidth - margin, y + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('ITEM DESCRIPTION', colDescX, y + 5.5);
    doc.text('QTY', colQtyX, y + 5.5, { align: 'center' });
    doc.text('UNIT PRICE', colUnitX, y + 5.5, { align: 'right' });
    doc.text('AMOUNT', colAmtX, y + 5.5, { align: 'right' });
    y += 10;
  };

  drawTableHeader();

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 20) {
      doc.addPage();
      y = 16;
      drawBodyWatermark();
      drawTableHeader();
    }
  };

  // Line items with dynamic multi-line wrapping
  for (const line of totals.lines) {
    const tierLabel = line.isManualPrice
      ? 'Custom Price'
      : line.tierLabel || (line.isBulk ? `Bulk (${pricing.bulkThreshold}+)` : 'Retail');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const nameLines = doc.splitTextToSize(
      sanitizePdfText(line.item.name) || 'Custom Item',
      descMaxWidth
    ) as string[];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const subLines = doc.splitTextToSize(
      sanitizePdfText(`${line.item.category} - ${tierLabel}`),
      descMaxWidth
    ) as string[];

    const rowHeight = Math.max(13, 4.5 + nameLines.length * 4.2 + subLines.length * 3.5 + 2.5);
    ensureSpace(rowHeight + 2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(nameLines, colDescX, y + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(subLines, colDescX, y + 4.5 + nameLines.length * 4.2 + 0.5);

    const numY = y + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(String(line.qty), colQtyX, numY, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(formatPdfPHP(line.unitPrice), colUnitX, numY, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(formatPdfPHP(line.lineSubtotal), colAmtX, numY, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowHeight - 1.5, pageWidth - margin, y + rowHeight - 1.5);
    y += rowHeight;
  }

  if (totals.layoutFee > 0) {
    ensureSpace(14);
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
    ensureSpace(14);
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
  if (y + 58 > pageHeight - 16) {
    doc.addPage();
    y = 16;
  }

  // Payment Instructions & Totals Footer Block
  const leftWidth = contentWidth * 0.48;
  const rightX = margin + contentWidth * 0.52;
  const rightEnd = pageWidth - margin;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PAYMENT INSTRUCTIONS', margin, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const accLines = doc.splitTextToSize(
    sanitizePdfText(`Account Name: ${shop.accountName || '-'}`),
    leftWidth - 8
  ) as string[];
  const gcashLines = doc.splitTextToSize(
    sanitizePdfText(`GCash: ${shop.gcashNumber || '-'}`),
    leftWidth - 8
  ) as string[];
  const mayaLines = doc.splitTextToSize(
    sanitizePdfText(`Maya: ${shop.mayaNumber || '-'}`),
    leftWidth - 8
  ) as string[];
  const payBoxHeight = Math.max(
    23,
    6 + (accLines.length + gcashLines.length + mayaLines.length) * 5 + 3
  );

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y + 7, leftWidth, payBoxHeight, 2, 2, 'FD');

  let py = y + 13;
  doc.setTextColor(51, 65, 85);
  doc.text(accLines, margin + 4, py);
  py += accLines.length * 5;
  doc.text(gcashLines, margin + 4, py);
  py += gcashLines.length * 5;
  doc.text(mayaLines, margin + 4, py);

  const leadTimeLines = doc.splitTextToSize(
    sanitizePdfText(shop.leadTimeNote),
    leftWidth
  ) as string[];
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(leadTimeLines, margin, y + 7 + payBoxHeight + 5);
  const leftBottomY = y + 7 + payBoxHeight + 5 + leadTimeLines.length * 3.5;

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
  doc.text(formatPdfPHP(payments.remainingBalance), rightEnd, ty, { align: 'right' });

  // Social Media & Studio QR Showcase Block
  const qrBlockHeight = 47;
  let qrBoxY = Math.max(leftBottomY, ty + 3) + 4;
  if (qrBoxY + qrBlockHeight > pageHeight - 19) {
    doc.addPage();
    y = 16;
    qrBoxY = 16;
    drawBodyWatermark();
  }

  // Outer card frame + body surface
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, qrBoxY, contentWidth, qrBlockHeight, 2.5, 2.5, 'FD');

  // Dark Navy Header Ribbon
  const qrHeaderH = 10.5;
  doc.setFillColor(11, 18, 36);
  doc.roundedRect(margin, qrBoxY, contentWidth, qrHeaderH, 2.5, 2.5, 'F');
  doc.rect(margin, qrBoxY + qrHeaderH - 2.5, contentWidth, 2.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.3);
  doc.setTextColor(252, 211, 77);
  doc.text('SEE THE MAGIC BEHIND EVERY PRINT - SCAN TO EXPLORE', margin + 3.5, qrBoxY + 4.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    'Curious how your custom order comes to life? Point your camera at any code!',
    margin + 3.5,
    qrBoxY + 8.4
  );

  // 3 Parallel QR Cards
  const tileGap = 3;
  const tilePadX = 3.5;
  const tileW = (contentWidth - tilePadX * 2 - tileGap * 2) / 3;
  const tileY = qrBoxY + qrHeaderH + 1.8;
  const tileH = 30.2;

  const qrTiles: Array<{
    image: string | null;
    channel: string;
    title: string;
    teaser: string;
    accent: [number, number, number];
    darkFrame?: boolean;
  }> = [
    {
      image: cachedStudioQrPng,
      channel: '01 - STUDIO HUB',
      title: 'Press & Pixel Page',
      teaser: 'Finished prints & bundle promos',
      accent: [37, 99, 235],
    },
    {
      image: cachedInstagramQrPng,
      channel: '02 - INSTAGRAM',
      title: '@press.pixelcebu',
      teaser: 'Pressing reels & custom gift ideas',
      accent: [225, 29, 72],
    },
    {
      image: cachedMessengerQrPng,
      channel: '03 - MESSENGER',
      title: '@PressPixelCebu',
      teaser: 'Fast artwork chat & rush slots',
      accent: [14, 165, 233],
      darkFrame: true,
    },
  ];

  qrTiles.forEach((tile, index) => {
    const tx = margin + tilePadX + index * (tileW + tileGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(tx, tileY, tileW, tileH, 1.8, 1.8, 'FD');

    // Top color accent bar
    doc.setFillColor(tile.accent[0], tile.accent[1], tile.accent[2]);
    doc.rect(tx + 0.5, tileY + 0.4, tileW - 1, 1.1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(tile.accent[0], tile.accent[1], tile.accent[2]);
    doc.text(tile.channel, tx + tileW / 2, tileY + 4.1, { align: 'center' });

    const qrBoxSize = 18.2;
    const qrX = tx + (tileW - qrBoxSize) / 2;
    const qrImgY = tileY + 5.1;

    if (tile.darkFrame) {
      doc.setFillColor(0, 0, 0);
      doc.roundedRect(qrX, qrImgY, qrBoxSize, qrBoxSize, 1.2, 1.2, 'F');
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(qrX, qrImgY, qrBoxSize, qrBoxSize, 1.2, 1.2, 'FD');
    }

    if (tile.image) {
      try {
        doc.addImage(tile.image, qrX + 0.6, qrImgY + 0.6, qrBoxSize - 1.2, qrBoxSize - 1.2);
      } catch {
        // Ignore image placement issues
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(tile.title, tx + tileW / 2, tileY + 26.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.6);
    doc.setTextColor(71, 85, 105);
    doc.text(tile.teaser, tx + tileW / 2, tileY + 29, { align: 'center', maxWidth: tileW - 3 });
  });

  // Bottom invitation line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(51, 65, 85);
  doc.text(
    'Tag @press.pixelcebu when you unbox your prints - we love featuring your creations!',
    pageWidth / 2,
    qrBoxY + qrBlockHeight - 1.6,
    { align: 'center' }
  );

  // Footer
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    sanitizePdfText(`Thank you for supporting ${shop.businessName} ${shop.subBrand}!`),
    pageWidth / 2,
    pageHeight - 14,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'For internal tracking and payment acknowledgment only. Not a BIR-registered invoice.',
    pageWidth / 2,
    pageHeight - 9.5,
    { align: 'center' }
  );

  const safeFileBase = (sanitizePdfText(invoiceNumber) || 'Press-Pixel-Invoice')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `${safeFileBase || 'Invoice'}.pdf`;
  doc.save(filename);
  return filename;
}
