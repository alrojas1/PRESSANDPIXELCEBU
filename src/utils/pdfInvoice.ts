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

interface PdfImageAsset {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

const IMAGE_LOAD_TIMEOUT_MS = 4500;
const PDF_ASSET_CACHE = new Map<string, PdfImageAsset>();
const PDF_ASSET_IN_FLIGHT = new Map<string, Promise<PdfImageAsset | null>>();

function loadHtmlImage(sourceUrl: string, timeoutMs = IMAGE_LOAD_TIMEOUT_MS): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || !sourceUrl) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);

    const isExternalHttp =
      /^https?:\/\//i.test(sourceUrl) &&
      !sourceUrl.startsWith(window.location.origin);
    if (isExternalHttp) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(img)).catch(() => finish(img));
      } else {
        finish(img);
      }
    };
    img.onerror = () => finish(null);
    img.src = sourceUrl;
  });
}

function getCachedAsset(
  cacheKey: string,
  loader: () => Promise<PdfImageAsset | null>
): Promise<PdfImageAsset | null> {
  const cached = PDF_ASSET_CACHE.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const inFlight = PDF_ASSET_IN_FLIGHT.get(cacheKey);
  if (inFlight) return inFlight;

  const promise = loader()
    .then((asset) => {
      if (asset) {
        PDF_ASSET_CACHE.set(cacheKey, asset);
      }
      return asset;
    })
    .finally(() => {
      PDF_ASSET_IN_FLIGHT.delete(cacheKey);
    });

  PDF_ASSET_IN_FLIGHT.set(cacheKey, promise);
  return promise;
}

function detectSupportedDataUrlFormat(dataUrl: string): 'PNG' | 'JPEG' | null {
  if (/^data:image\/png[;,]/i.test(dataUrl)) return 'PNG';
  if (/^data:image\/jpe?g[;,]/i.test(dataUrl)) return 'JPEG';
  return null;
}

async function normalizeLogoSource(
  sourceUrl: string,
  fallbackUrl?: string
): Promise<PdfImageAsset | null> {
  let img = await loadHtmlImage(sourceUrl);
  if (!img && fallbackUrl && fallbackUrl !== sourceUrl) {
    img = await loadHtmlImage(fallbackUrl);
  }
  if (!img) return null;

  try {
    const size = 180;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    const natW = img.naturalWidth || img.width || size;
    const natH = img.naturalHeight || img.height || size;
    const scale = Math.min(size / natW, size / natH);
    const w = natW * scale;
    const h = natH * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      format: 'PNG',
      width: size,
      height: size,
    };
  } catch {
    return null;
  }
}

async function normalizeBannerSource(sourceUrl: string): Promise<PdfImageAsset | null> {
  const img = await loadHtmlImage(sourceUrl);
  if (!img) return null;

  try {
    const natW = img.naturalWidth || img.width || 2000;
    const natH = img.naturalHeight || img.height || 576;
    const maxW = 1280;
    const scale = natW > maxW ? maxW / natW : 1;
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#080d2e';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.82),
      format: 'JPEG',
      width: targetW,
      height: targetH,
    };
  } catch {
    return null;
  }
}

async function normalizeWatermarkSource(
  sourceUrl: string,
  fallbackUrl?: string
): Promise<PdfImageAsset | null> {
  let img = await loadHtmlImage(sourceUrl);
  if (!img && fallbackUrl && fallbackUrl !== sourceUrl) {
    img = await loadHtmlImage(fallbackUrl);
  }
  if (!img) return null;

  try {
    const size = 240;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = 0.08;
    const natW = img.naturalWidth || img.width || size;
    const natH = img.naturalHeight || img.height || size;
    const scale = Math.min(size / natW, size / natH);
    const w = natW * scale;
    const h = natH * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    ctx.globalAlpha = 1;
    return {
      dataUrl: canvas.toDataURL('image/png'),
      format: 'PNG',
      width: size,
      height: size,
    };
  } catch {
    return null;
  }
}

async function normalizeQrSource(
  sourceUrl: string,
  mode: 'contain-white' | 'crop-bottom-black',
  trimBottomPx = 0
): Promise<PdfImageAsset | null> {
  const img = await loadHtmlImage(sourceUrl);
  if (!img) return null;

  try {
    const size = 220;
    const pad = 8;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const natW = img.naturalWidth || img.width || size;
    const natH = img.naturalHeight || img.height || size;

    if (mode === 'crop-bottom-black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, size, size);
      const sq = Math.min(natW, natH);
      const sx = Math.max(0, Math.floor((natW - sq) / 2));
      const sy = Math.max(0, natH - sq);
      ctx.drawImage(img, sx, sy, sq, sq, pad, pad, size - pad * 2, size - pad * 2);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      const srcH = Math.max(1, natH - trimBottomPx);
      const inner = size - pad * 2;
      const scale = Math.min(inner / natW, inner / srcH);
      const dw = natW * scale;
      const dh = srcH * scale;
      ctx.drawImage(img, 0, 0, natW, srcH, (size - dw) / 2, (size - dh) / 2, dw, dh);
    }

    return {
      dataUrl: canvas.toDataURL('image/png'),
      format: 'PNG',
      width: size,
      height: size,
    };
  } catch {
    return null;
  }
}

async function resolveCustomOrDefaultBanner(
  customBannerDataUrl?: string | null
): Promise<PdfImageAsset | null> {
  if (customBannerDataUrl && customBannerDataUrl.trim()) {
    const directFormat = detectSupportedDataUrlFormat(customBannerDataUrl);
    const cacheKey = `banner:custom:${customBannerDataUrl.slice(0, 64)}:${customBannerDataUrl.length}`;
    if (directFormat) {
      return getCachedAsset(cacheKey, async () => {
        const img = await loadHtmlImage(customBannerDataUrl);
        if (!img) return null;
        return {
          dataUrl: customBannerDataUrl,
          format: directFormat,
          width: img.naturalWidth || img.width || 2000,
          height: img.naturalHeight || img.height || 576,
        };
      });
    }
    return getCachedAsset(cacheKey, () => normalizeBannerSource(customBannerDataUrl));
  }
  return getCachedAsset(`banner:official:${OFFICIAL_BANNER_URL}`, () =>
    normalizeBannerSource(OFFICIAL_BANNER_URL)
  );
}

async function resolveCustomOrDefaultLogo(
  customLogoDataUrl?: string | null
): Promise<PdfImageAsset | null> {
  if (customLogoDataUrl && customLogoDataUrl.trim()) {
    const cacheKey = `logo:custom:${customLogoDataUrl.slice(0, 64)}:${customLogoDataUrl.length}`;
    return getCachedAsset(cacheKey, () =>
      normalizeLogoSource(customLogoDataUrl, OFFICIAL_WATERMARK_LOGO_URL)
    );
  }
  return getCachedAsset(`logo:official:${OFFICIAL_WATERMARK_LOGO_URL}`, () =>
    normalizeLogoSource(OFFICIAL_WATERMARK_LOGO_URL, OFFICIAL_LOGO_URL)
  );
}

async function resolveWatermark(
  customLogoDataUrl?: string | null
): Promise<PdfImageAsset | null> {
  if (customLogoDataUrl && customLogoDataUrl.trim()) {
    const cacheKey = `watermark:custom:${customLogoDataUrl.slice(0, 64)}:${customLogoDataUrl.length}`;
    return getCachedAsset(cacheKey, () =>
      normalizeWatermarkSource(customLogoDataUrl, OFFICIAL_WATERMARK_LOGO_URL)
    );
  }
  return getCachedAsset(`watermark:official:${OFFICIAL_WATERMARK_LOGO_URL}`, () =>
    normalizeWatermarkSource(OFFICIAL_WATERMARK_LOGO_URL, OFFICIAL_LOGO_URL)
  );
}

function loadDefaultAssetsInBackground(): void {
  if (typeof window === 'undefined') return;
  void resolveCustomOrDefaultLogo(null);
  void resolveCustomOrDefaultBanner(null);
  void resolveWatermark(null);
  void getCachedAsset(`qr:studio:${QR_STUDIO_HUB_URL}`, () =>
    normalizeQrSource(QR_STUDIO_HUB_URL, 'contain-white')
  );
  void getCachedAsset(`qr:instagram:${QR_INSTAGRAM_URL}`, () =>
    normalizeQrSource(QR_INSTAGRAM_URL, 'contain-white', 4)
  );
  void getCachedAsset(`qr:messenger:${QR_MESSENGER_URL}`, () =>
    normalizeQrSource(QR_MESSENGER_URL, 'crop-bottom-black')
  );
}

loadDefaultAssetsInBackground();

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

export function savePdfBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Keep URL alive long enough for mobile/iframe download managers to finish reading
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export async function generateInvoicePdfBlob(
  params: PdfInvoiceParams
): Promise<{ blob: Blob; filename: string }> {
  const {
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
  } = params;
  const [bannerAsset, logoAsset, watermarkAsset, studioQrAsset, instagramQrAsset, messengerQrAsset] =
    await Promise.all([
      resolveCustomOrDefaultBanner(shop.customBannerDataUrl),
      resolveCustomOrDefaultLogo(shop.customLogoDataUrl),
      resolveWatermark(shop.customLogoDataUrl),
      getCachedAsset(`qr:studio:${QR_STUDIO_HUB_URL}`, () =>
        normalizeQrSource(QR_STUDIO_HUB_URL, 'contain-white')
      ),
      getCachedAsset(`qr:instagram:${QR_INSTAGRAM_URL}`, () =>
        normalizeQrSource(QR_INSTAGRAM_URL, 'contain-white', 4)
      ),
      getCachedAsset(`qr:messenger:${QR_MESSENGER_URL}`, () =>
        normalizeQrSource(QR_MESSENGER_URL, 'crop-bottom-black')
      ),
    ]);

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

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const titleText = sanitizePdfText(`${shop.businessName} ${shop.subBrand}`) || 'PRESS & PIXEL CEBU';
  const refLabel = sanitizePdfText(invoiceNumber) || 'DRAFT';
  doc.setProperties({
    title: `${refLabel} - ${titleText}`,
    subject:
      documentType === 'Quotation'
        ? 'Order Summary & Payment Note'
        : 'Acknowledgement Receipt',
    author: titleText,
    creator: titleText,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const totalItemRows =
    totals.lines.length +
    (totals.layoutFee > 0 ? 1 : 0) +
    (pricing.rushEnabled && totals.rushFeeAmount > 0 ? 1 : 0);
  const isCompact = totalItemRows >= 6;
  const isDense = totalItemRows >= 10;

  const margin = isDense ? 8 : 10;
  const contentWidth = pageWidth - margin * 2;
  const footerReserve = 12;
  let y = isDense ? 7 : 8;

  const taglineText = sanitizePdfText(shop.tagline.toUpperCase());
  const addressText = sanitizePdfText(shop.address);
  const contactLineText = sanitizePdfText(
    [shop.phone, shop.email].filter(Boolean).join(' | ')
  );
  const docHeading =
    documentType === 'Quotation'
      ? 'ORDER SUMMARY & PAYMENT NOTE'
      : 'ACKNOWLEDGEMENT RECEIPT';
  const refText = `#${refLabel}`;
  const datesText = sanitizePdfText(
    `Date: ${formatCompactDate(customer.orderDate)} | Due: ${formatCompactDate(customer.dueDate)}`
  );

  let headerHeight = 36;

  if (bannerAsset) {
    const maxBannerH = isDense ? 24 : isCompact ? 29 : 34;
    const aspectRatio =
      bannerAsset.width > 0 && bannerAsset.height > 0
        ? bannerAsset.height / bannerAsset.width
        : 576 / 2000;
    const rawBannerH = Number((contentWidth * aspectRatio).toFixed(1));
    const topBandHeight = Math.min(maxBannerH, rawBannerH);
    const drawBannerW =
      rawBannerH > maxBannerH
        ? Number((topBandHeight / aspectRatio).toFixed(1))
        : contentWidth;
    const drawBannerX = margin + (contentWidth - drawBannerW) / 2;
    const gapBetween = isDense ? 2 : 2.5;

    // 1. Topmost Wide Official Banner (exact natural aspect ratio inside full-width dark frame)
    doc.setFillColor(8, 13, 46);
    doc.roundedRect(margin, y, contentWidth, topBandHeight, 2, 2, 'F');
    try {
      doc.addImage(
        bannerAsset.dataUrl,
        bannerAsset.format,
        drawBannerX,
        y,
        drawBannerW,
        topBandHeight,
        undefined,
        'FAST'
      );
    } catch {
      // Skip banner image if unsupported
    }

    // 2. Two Parallel Dark Rounded Cards Side-by-Side (1.52fr Left / 1fr Right)
    const rowY = y + topBandHeight + gapBetween;
    const cardGap = 2.5;
    const leftCardW = Number((((contentWidth - cardGap) * 1.52) / 2.52).toFixed(2));
    const rightCardW = Number((contentWidth - cardGap - leftCardW).toFixed(2));
    const rightCardX = margin + leftCardW + cardGap;
    const rightEdge = rightCardX + rightCardW - 3;
    const rightInnerW = rightCardW - 6;
    const logoBoxSize = isDense ? 15 : 17.5;
    const infoX = margin + 3 + logoBoxSize + 2.5;
    const infoMaxW = leftCardW - (logoBoxSize + 8.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 8.5 : 9.2);
    const titleLines = doc.splitTextToSize(titleText, infoMaxW) as string[];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    const tagLines = taglineText ? (doc.splitTextToSize(taglineText, infoMaxW) as string[]) : [];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    const addrLines = addressText ? (doc.splitTextToSize(addressText, infoMaxW) as string[]) : [];
    const phoneText = sanitizePdfText(shop.phone || '');
    const emailText = sanitizePdfText(shop.email || '');
    const phoneLines = phoneText ? (doc.splitTextToSize(phoneText, infoMaxW) as string[]) : [];
    const emailLines = emailText ? (doc.splitTextToSize(emailText, infoMaxW) as string[]) : [];

    const companyTextH =
      titleLines.length * 3.5 +
      (tagLines.length > 0 ? tagLines.length * 2.7 + 0.9 : 0) +
      (addrLines.length + phoneLines.length + emailLines.length) * 2.8;

    // Measure right card dynamically so wrapped Status/heading text never clips or overflows
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    const rightHeadingLines = doc.splitTextToSize(docHeading, rightInnerW) as string[];
    doc.setFontSize(10.2);
    const rightRefLines = doc.splitTextToSize(refText, rightInnerW) as string[];
    doc.setFontSize(6.4);
    const statusBadgeText = sanitizePdfText(
      isCompletedOrDelivered ? 'Completed & Paid in Full' : orderStatus || 'Quoted'
    );
    const statusBadgeLines = doc.splitTextToSize(statusBadgeText, Math.max(20, rightInnerW - 12)) as string[];

    const rightTopH = 4.6 + rightHeadingLines.length * 2.9 + 1 + rightRefLines.length * 4 + 1.8;
    const rightKvH = 3.4 + 3.2 + 3.2 + statusBadgeLines.length * 2.8 + 1.5;
    const cardH = Math.max(isDense ? 23 : 26, companyTextH + 5.5, rightTopH + rightKvH);

    doc.setFillColor(11, 18, 36);
    doc.roundedRect(margin, rowY, leftCardW, cardH, 2, 2, 'F');
    doc.roundedRect(rightCardX, rowY, rightCardW, cardH, 2, 2, 'F');

    // Left Card: White Square Logo Box + Company Details
    if (logoAsset) {
      try {
        const logoX = margin + 3;
        const logoY = rowY + (cardH - logoBoxSize) / 2;
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(logoX, logoY, logoBoxSize, logoBoxSize, 1.3, 1.3, 'F');
        doc.addImage(
          logoAsset.dataUrl,
          logoAsset.format,
          logoX + 0.8,
          logoY + 0.8,
          logoBoxSize - 1.6,
          logoBoxSize - 1.6,
          undefined,
          'FAST'
        );
      } catch {
        // Skip logo image if unsupported
      }
    }

    let lyHead = rowY + (cardH - companyTextH) / 2 + 2.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isDense ? 8.5 : 9.2);
    doc.setTextColor(255, 255, 255);
    doc.text(titleLines, infoX, lyHead);
    lyHead += titleLines.length * 3.5;

    if (tagLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(252, 211, 77);
      doc.text(tagLines, infoX, lyHead);
      lyHead += tagLines.length * 2.7 + 0.9;
    }

    if (addrLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(241, 245, 249);
      doc.text(addrLines, infoX, lyHead);
      lyHead += addrLines.length * 2.8;
    }

    if (phoneLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(226, 232, 240);
      doc.text(phoneLines, infoX, lyHead);
      lyHead += phoneLines.length * 2.8;
    }

    if (emailLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(186, 230, 253);
      doc.text(emailLines, infoX, lyHead);
    }

    // Right Card: Order Summary & Payment Note with Aligned Key-Value Rows
    let ryHead = rowY + 4.8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(252, 211, 77);
    doc.text(rightHeadingLines, rightCardX + 3, ryHead);

    ryHead += rightHeadingLines.length * 2.9 + 1.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(255, 255, 255);
    doc.text(rightRefLines, rightCardX + 3, ryHead);

    const dividerY = rowY + cardH - rightKvH;
    doc.setDrawColor(51, 65, 85);
    doc.line(rightCardX + 3, dividerY, rightEdge, dividerY);

    let kvY = dividerY + 3.4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(203, 213, 225);
    doc.text('Order Date', rightCardX + 3, kvY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(formatCompactDate(customer.orderDate)), rightEdge, kvY, {
      align: 'right',
    });

    kvY += 3.2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text('Due Date', rightCardX + 3, kvY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(formatCompactDate(customer.dueDate)), rightEdge, kvY, {
      align: 'right',
    });

    kvY += 3.2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text('Status', rightCardX + 3, kvY);
    doc.setFont('helvetica', 'bold');
    if (isCompletedOrDelivered) {
      doc.setTextColor(134, 239, 172);
    } else if (isPaidInProduction) {
      doc.setTextColor(94, 234, 212);
    } else {
      doc.setTextColor(253, 230, 138);
    }
    doc.text(statusBadgeLines, rightEdge, kvY, { align: 'right' });

    headerHeight = topBandHeight + gapBetween + cardH;
  } else {
    const hasLogo = Boolean(logoAsset);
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

    if (logoAsset) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(pageWidth - margin - 24, y + 5, 19, 19, 2, 2, 'F');
        doc.addImage(
          logoAsset.dataUrl,
          logoAsset.format,
          pageWidth - margin - 23.5,
          y + 5.5,
          18,
          18,
          undefined,
          'FAST'
        );
      } catch {
        // Skip logo image if unsupported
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

  y += headerHeight + (isDense ? 2.5 : 3.5);

  // Client & Fulfillment Info Boxes with dynamic text wrapping
  const infoGap = 3.5;
  const halfWidth = (contentWidth - infoGap) / 2;
  const boxInnerWidth = halfWidth - 6;

  const clientNameRaw = sanitizePdfText(customer.name) || 'Walk-in / Online Client';
  const contactRaw = `Contact: ${sanitizePdfText(customer.contact) || '-'}`;
  const fulfillmentRaw = sanitizePdfText(
    `${customer.deliveryMethod} - ${totals.totalUnits} ${totals.totalUnits === 1 ? 'pc' : 'pcs'}`
  );
  const statusRaw = sanitizePdfText(
    `Status: ${
      isCompletedOrDelivered
        ? 'Completed & Delivered - Paid in Full'
        : isPaidInProduction
        ? 'Fully Paid - In Production'
        : orderStatus || 'Quoted (Pending DP)'
    }`
  );
  const notesRaw = sanitizePdfText(customer.notes);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 7.8 : 8.5);
  const clientNameLines = doc.splitTextToSize(clientNameRaw, boxInnerWidth) as string[];
  const fulfillmentLines = doc.splitTextToSize(fulfillmentRaw, boxInnerWidth) as string[];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.8 : 7.3);
  const contactLines = doc.splitTextToSize(contactRaw, boxInnerWidth) as string[];
  const statusLines = doc.splitTextToSize(statusRaw, boxInnerWidth) as string[];
  const notesLines = notesRaw
    ? (doc.splitTextToSize(`Notes: ${notesRaw}`, boxInnerWidth) as string[])
    : [];

  const leftHeight = 7.2 + clientNameLines.length * 3.6 + 0.8 + contactLines.length * 3.1 + 2.5;
  const rightHeight =
    7.2 +
    fulfillmentLines.length * 3.6 +
    0.8 +
    statusLines.length * 3.1 +
    (notesLines.length > 0 ? 0.8 + notesLines.length * 3.1 : 0) +
    2.5;
  const infoBoxHeight = Math.max(17.5, leftHeight, rightHeight);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, halfWidth, infoBoxHeight, 1.8, 1.8, 'FD');
  doc.roundedRect(margin + halfWidth + infoGap, y, halfWidth, infoBoxHeight, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO', margin + 3, y + 4.3);
  doc.text('ORDER SUMMARY & FULFILLMENT', margin + halfWidth + infoGap + 3, y + 4.3);

  // Left box content
  let ly = y + 8.3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 7.8 : 8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(clientNameLines, margin + 3, ly);
  ly += clientNameLines.length * 3.6 + 0.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.8 : 7.3);
  doc.setTextColor(71, 85, 105);
  doc.text(contactLines, margin + 3, ly);

  // Right box content
  let ry = y + 8.3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isDense ? 7.8 : 8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(fulfillmentLines, margin + halfWidth + infoGap + 3, ry);
  ry += fulfillmentLines.length * 3.6 + 0.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isDense ? 6.8 : 7.3);
  if (isCompletedOrDelivered) {
    doc.setTextColor(4, 120, 87);
  } else if (isPaidInProduction) {
    doc.setTextColor(15, 118, 110);
  } else {
    doc.setTextColor(71, 85, 105);
  }
  doc.text(statusLines, margin + halfWidth + infoGap + 3, ry);
  ry += statusLines.length * 3.1;

  if (notesLines.length > 0) {
    ry += 0.8;
    doc.setTextColor(100, 116, 139);
    doc.text(notesLines, margin + halfWidth + infoGap + 3, ry);
  }

  y += infoBoxHeight + (isDense ? 2.5 : 3.5);

  const drawBodyWatermark = () => {
    if (!watermarkAsset) return;
    try {
      const wmSize = 86;
      const wmX = (pageWidth - wmSize) / 2;
      const wmY = Math.max(y + 4, (pageHeight - wmSize) / 2 + 6);
      if (wmY + wmSize > pageHeight - footerReserve) return;
      doc.addImage(
        watermarkAsset.dataUrl,
        watermarkAsset.format,
        wmX,
        wmY,
        wmSize,
        wmSize,
        undefined,
        'FAST'
      );
    } catch {
      // Skip watermark if unsupported
    }
  };

  drawBodyWatermark();

  // Table Header
  const colDescX = margin + 2.5;
  const colQtyX = margin + contentWidth - 62;
  const colUnitX = margin + contentWidth - 33;
  const colAmtX = pageWidth - margin - 2.5;
  const descMaxWidth = contentWidth - 76;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 6.2, 'F');
    doc.setDrawColor(30, 41, 59);
    doc.line(margin, y + 6.2, pageWidth - margin, y + 6.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('ITEM DESCRIPTION', colDescX, y + 4.3);
    doc.text('QTY', colQtyX, y + 4.3, { align: 'center' });
    doc.text('UNIT PRICE', colUnitX, y + 4.3, { align: 'right' });
    doc.text('AMOUNT', colAmtX, y + 4.3, { align: 'right' });
    y += 7.4;
  };

  drawTableHeader();

  const ensureSpace = (needed: number, repeatTableHeader = true) => {
    if (y + needed > pageHeight - footerReserve) {
      doc.addPage();
      y = 10;
      drawBodyWatermark();
      if (repeatTableHeader) {
        drawTableHeader();
      }
    }
  };

  const hasAnyLine =
    totals.lines.length > 0 ||
    totals.layoutFee > 0 ||
    (pricing.rushEnabled && totals.rushFeeAmount > 0);

  if (!hasAnyLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No line items added yet.', pageWidth / 2, y + 6, { align: 'center' });
    y += 12;
  }

  const rowTitleFont = isDense ? 7.3 : isCompact ? 7.8 : 8.3;
  const rowSubFont = isDense ? 6.1 : 6.6;
  const rowNumFont = isDense ? 7.3 : isCompact ? 7.8 : 8.2;
  const rowTitleStep = isDense ? 3.1 : 3.4;
  const rowSubStep = isDense ? 2.6 : 2.9;
  const rowMinH = isDense ? 6.8 : isCompact ? 7.8 : 9;

  // Line items with dynamic multi-line wrapping
  for (const line of totals.lines) {
    const tierLabel = line.isManualPrice
      ? 'Custom Price'
      : line.tierLabel || (line.isBulk ? `Bulk (${pricing.bulkThreshold}+)` : 'Retail');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowTitleFont);
    const nameLines = doc.splitTextToSize(
      sanitizePdfText(line.item.name) || 'Custom Item',
      descMaxWidth
    ) as string[];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(rowSubFont);
    const subLines = doc.splitTextToSize(
      sanitizePdfText(`${line.item.category} - ${tierLabel}`),
      descMaxWidth
    ) as string[];

    const rowHeight = Math.max(
      rowMinH,
      3.1 + nameLines.length * rowTitleStep + subLines.length * rowSubStep + 1.4
    );
    ensureSpace(rowHeight + 1.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowTitleFont);
    doc.setTextColor(15, 23, 42);
    doc.text(nameLines, colDescX, y + 3.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(rowSubFont);
    doc.setTextColor(100, 116, 139);
    doc.text(subLines, colDescX, y + 3.1 + nameLines.length * rowTitleStep + 0.3);

    const numY = y + Math.min(4.6, rowHeight / 2 + 0.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowNumFont);
    doc.setTextColor(15, 23, 42);
    doc.text(String(line.qty), colQtyX, numY, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(formatPdfPHP(line.unitPrice), colUnitX, numY, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(formatPdfPHP(line.lineSubtotal), colAmtX, numY, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowHeight - 1, pageWidth - margin, y + rowHeight - 1);
    y += rowHeight;
  }

  if (totals.layoutFee > 0) {
    ensureSpace(rowMinH + 1.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowTitleFont);
    doc.setTextColor(15, 23, 42);
    doc.text('Custom Graphic Layout Fee', colDescX, y + 3.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(rowSubFont);
    doc.setTextColor(100, 116, 139);
    doc.text('Design & print preparation', colDescX, y + 3.1 + rowTitleStep + 0.3);

    const numY = y + Math.min(4.6, rowMinH / 2 + 0.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowNumFont);
    doc.setTextColor(15, 23, 42);
    doc.text('1', colQtyX, numY, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(formatPdfPHP(totals.layoutFee), colUnitX, numY, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatPdfPHP(totals.layoutFee), colAmtX, numY, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowMinH - 1, pageWidth - margin, y + rowMinH - 1);
    y += rowMinH;
  }

  if (pricing.rushEnabled && totals.rushFeeAmount > 0) {
    ensureSpace(rowMinH + 1.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowTitleFont);
    doc.setTextColor(154, 52, 18);
    doc.text(`Rush Order Priority Fee (+${pricing.rushPercent}%)`, colDescX, y + 3.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(rowSubFont);
    doc.setTextColor(100, 116, 139);
    doc.text('Express turnaround', colDescX, y + 3.1 + rowTitleStep + 0.3);

    const numY = y + Math.min(4.6, rowMinH / 2 + 0.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(rowNumFont);
    doc.setTextColor(15, 23, 42);
    doc.text('1', colQtyX, numY, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(formatPdfPHP(totals.rushFeeAmount), colUnitX, numY, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(154, 52, 18);
    doc.text(formatPdfPHP(totals.rushFeeAmount), colAmtX, numY, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowMinH - 1, pageWidth - margin, y + rowMinH - 1);
    y += rowMinH;
  }

  y += isDense ? 2 : 3;
  ensureSpace(46, false);

  // Payment Instructions & Totals Footer Block
  const leftWidth = contentWidth * 0.45;
  const rightX = margin + contentWidth * 0.49;
  const rightEnd = pageWidth - margin;
  const rightLabelMaxW = Math.max(36, rightEnd - rightX - 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text('PAYMENT INSTRUCTIONS', margin, y + 3.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  const accLines = doc.splitTextToSize(
    sanitizePdfText(`Account Name: ${shop.accountName || '-'}`),
    leftWidth - 6
  ) as string[];
  const gcashLines = doc.splitTextToSize(
    sanitizePdfText(`GCash: ${shop.gcashNumber || '-'}`),
    leftWidth - 6
  ) as string[];
  const mayaLines = doc.splitTextToSize(
    sanitizePdfText(`Maya: ${shop.mayaNumber || '-'}`),
    leftWidth - 6
  ) as string[];
  const payBoxHeight = Math.max(
    16,
    4 + (accLines.length + gcashLines.length + mayaLines.length) * 3.9 + 2
  );

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y + 5, leftWidth, payBoxHeight, 1.8, 1.8, 'FD');

  let py = y + 9.2;
  doc.setTextColor(51, 65, 85);
  doc.text(accLines, margin + 3, py);
  py += accLines.length * 3.9;
  doc.text(gcashLines, margin + 3, py);
  py += gcashLines.length * 3.9;
  doc.text(mayaLines, margin + 3, py);

  const leadTimeLines = doc.splitTextToSize(
    sanitizePdfText(shop.leadTimeNote),
    leftWidth
  ) as string[];
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(leadTimeLines, margin, y + 5 + payBoxHeight + 3.6);
  const leftBottomY = y + 5 + payBoxHeight + 3.6 + leadTimeLines.length * 2.8;

  // Totals Breakdown (Right Column with wrap-safe labels so amounts never collide)
  let ty = y + 3.2;
  const drawTotalsRow = (
    label: string,
    valueText: string,
    fontSize: number,
    labelColor: [number, number, number],
    valueColor: [number, number, number],
    boldLabel = true,
    extraGap = 1.1
  ) => {
    doc.setFont('helvetica', boldLabel ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const wrapped = doc.splitTextToSize(label, rightLabelMaxW) as string[];
    doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
    doc.text(wrapped, rightX, ty);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
    doc.text(valueText, rightEnd, ty, { align: 'right' });
    const lineHeight = fontSize * 0.39;
    ty += wrapped.length * lineHeight + extraGap;
  };

  drawTotalsRow('Total Units', `${totals.totalUnits} pcs`, 7.8, [71, 85, 105], [15, 23, 42], false, 0.2);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(rightX, ty, rightEnd, ty);

  ty += 4.3;
  drawTotalsRow(
    'TOTAL AMOUNT',
    formatPdfPHP(totals.grandTotal),
    9.4,
    [15, 23, 42],
    [29, 78, 216],
    true,
    -1.1
  );
  doc.line(rightX, ty, rightEnd, ty);
  doc.setLineWidth(0.2);
  ty += 3.9;

  if (!payments.isFullyPaid) {
    drawTotalsRow(
      `${pricing.downpaymentPercent}% Downpayment Required`,
      formatPdfPHP(totals.requiredDownpayment),
      7.5,
      [109, 40, 217],
      [109, 40, 217],
      true,
      1.1
    );
  }

  drawTotalsRow(
    isPaidInProduction || (payments.downpaymentPaid >= totals.grandTotal && totals.grandTotal > 0)
      ? 'Full Payment Paid (Advance)'
      : 'Downpayment Paid by Client',
    formatPdfPHP(payments.downpaymentPaid),
    7.5,
    [51, 65, 85],
    [15, 23, 42],
    true,
    1.1
  );

  if (payments.deliveryPaidAmount > 0 || isCompletedOrDelivered) {
    drawTotalsRow(
      'Paid Upon / After Delivery',
      formatPdfPHP(payments.deliveryPaidAmount),
      7.5,
      [51, 65, 85],
      [15, 23, 42],
      true,
      1.1
    );
  }

  if (payments.totalReceived > 0 || isCompletedOrDelivered) {
    drawTotalsRow(
      isCompletedOrDelivered
        ? 'TOTAL RECEIVED (COMPLETED)'
        : isPaidInProduction
        ? 'TOTAL RECEIVED (PAID IN FULL)'
        : 'Total Amount Received',
      formatPdfPHP(payments.totalReceived),
      7.9,
      [4, 120, 87],
      [4, 120, 87],
      true,
      1.4
    );
  }

  drawTotalsRow(
    payments.isFullyPaid
      ? 'Remaining Balance Due (Paid in Full)'
      : payments.totalReceived > 0
      ? 'Remaining Balance Due'
      : 'Balance Upon Completion / Delivery',
    formatPdfPHP(payments.remainingBalance),
    8.1,
    [15, 23, 42],
    [15, 23, 42],
    true,
    1
  );

  // Social Media & Studio QR Showcase Block (auto-compact to stay on 1 A4 page whenever possible)
  const contentBottom = Math.max(leftBottomY, ty + 1);
  const gapBeforeQr = isDense ? 2.5 : 3.5;
  let qrBoxY = contentBottom + gapBeforeQr;
  const availableBelow = pageHeight - footerReserve - qrBoxY;
  let qrBlockHeight = isDense ? 28 : isCompact ? 31 : 34.5;

  if (availableBelow >= 27 && availableBelow < qrBlockHeight) {
    qrBlockHeight = Math.max(27, Number(availableBelow.toFixed(1)));
  } else if (qrBoxY + qrBlockHeight > pageHeight - footerReserve) {
    doc.addPage();
    y = 10;
    qrBoxY = 10;
    qrBlockHeight = 34.5;
    drawBodyWatermark();
  }

  // Outer card frame + body surface
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, qrBoxY, contentWidth, qrBlockHeight, 2, 2, 'FD');

  // Dark Navy Header Ribbon
  const qrHeaderH = qrBlockHeight < 29 ? 6.4 : qrBlockHeight < 32 ? 7.2 : 7.6;
  doc.setFillColor(11, 18, 36);
  doc.roundedRect(margin, qrBoxY, contentWidth, qrHeaderH, 2, 2, 'F');
  doc.rect(margin, qrBoxY + qrHeaderH - 2, contentWidth, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(qrHeaderH < 7 ? 5.2 : 5.5);
  doc.setTextColor(252, 211, 77);
  doc.text(
    'SEE THE MAGIC BEHIND EVERY PRINT - SCAN TO EXPLORE',
    margin + 3,
    qrBoxY + (qrHeaderH < 7 ? 2.6 : 2.9)
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(qrHeaderH < 7 ? 6.4 : 6.9);
  doc.setTextColor(255, 255, 255);
  doc.text(
    'Curious how your custom order comes to life? Point your camera at any code!',
    margin + 3,
    qrBoxY + qrHeaderH - 1.4
  );

  // 3 Parallel QR Cards
  const tileGap = 2.5;
  const tilePadX = 2.8;
  const tileW = (contentWidth - tilePadX * 2 - tileGap * 2) / 3;
  const tileY = qrBoxY + qrHeaderH + 0.9;
  const tileH = qrBlockHeight - qrHeaderH - 4.1;

  const qrTiles: Array<{
    image: PdfImageAsset | null;
    channel: string;
    title: string;
    teaser: string;
    accent: [number, number, number];
    darkFrame?: boolean;
  }> = [
    {
      image: studioQrAsset,
      channel: '01 - STUDIO HUB',
      title: 'Press & Pixel Page',
      teaser: 'Finished prints & bundle promos',
      accent: [37, 99, 235],
    },
    {
      image: instagramQrAsset,
      channel: '02 - INSTAGRAM',
      title: '@press.pixelcebu',
      teaser: 'Pressing reels & custom gift ideas',
      accent: [225, 29, 72],
    },
    {
      image: messengerQrAsset,
      channel: '03 - MESSENGER',
      title: '@PressPixelCebu',
      teaser: 'Fast artwork chat & rush slots',
      accent: [14, 165, 233],
      darkFrame: true,
    },
  ];

  const qrBoxSize = Math.max(8.0, Math.min(14.5, Number((tileH - 8.2).toFixed(1))));

  qrTiles.forEach((tile, index) => {
    const tx = margin + tilePadX + index * (tileW + tileGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.22);
    doc.roundedRect(tx, tileY, tileW, tileH, 1.4, 1.4, 'FD');

    // Top color accent bar
    doc.setFillColor(tile.accent[0], tile.accent[1], tile.accent[2]);
    doc.rect(tx + 0.4, tileY + 0.35, tileW - 0.8, 0.85, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.0);
    doc.setTextColor(tile.accent[0], tile.accent[1], tile.accent[2]);
    doc.text(tile.channel, tx + tileW / 2, tileY + 2.9, { align: 'center' });

    const qrX = tx + (tileW - qrBoxSize) / 2;
    const qrImgY = tileY + 3.5;

    if (tile.darkFrame) {
      doc.setFillColor(0, 0, 0);
      doc.roundedRect(qrX, qrImgY, qrBoxSize, qrBoxSize, 1, 1, 'F');
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(qrX, qrImgY, qrBoxSize, qrBoxSize, 1, 1, 'FD');
    }

    if (tile.image) {
      try {
        doc.addImage(
          tile.image.dataUrl,
          tile.image.format,
          qrX + 0.45,
          qrImgY + 0.45,
          qrBoxSize - 0.9,
          qrBoxSize - 0.9,
          undefined,
          'FAST'
        );
      } catch {
        // Ignore image placement issues
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.0);
    doc.setTextColor(15, 23, 42);
    doc.text(tile.title, tx + tileW / 2, qrImgY + qrBoxSize + 2.2, {
      align: 'center',
      maxWidth: tileW - 2.5,
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.8);
    doc.setTextColor(71, 85, 105);
    doc.text(tile.teaser, tx + tileW / 2, qrImgY + qrBoxSize + 4.1, {
      align: 'center',
      maxWidth: tileW - 2.5,
    });
  });

  // Bottom invitation line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    'Tag @press.pixelcebu when you unbox your prints - we love featuring your creations!',
    pageWidth / 2,
    qrBoxY + qrBlockHeight - 1.1,
    { align: 'center' }
  );

  // Draw Footer & Page Numbers consistently on every page
  const totalPages = doc.getNumberOfPages();
  const thankYouLine = sanitizePdfText(`Thank you for supporting ${shop.businessName} ${shop.subBrand}!`);
  const disclaimerLine =
    'For internal tracking and payment acknowledgment only. Not a BIR-registered invoice.';

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(thankYouLine, pageWidth / 2, pageHeight - 8.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(71, 85, 105);
    doc.text(disclaimerLine, pageWidth / 2, pageHeight - 4.8, { align: 'center' });

    if (totalPages > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 4.8, {
        align: 'right',
      });
    }
  }

  const safeFileBase = (sanitizePdfText(invoiceNumber) || 'Press-Pixel-Invoice')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `${safeFileBase || 'Invoice'}.pdf`;
  const blob = doc.output('blob');
  return { blob, filename };
}

export async function downloadInvoicePdf(params: PdfInvoiceParams): Promise<string> {
  const { blob, filename } = await generateInvoicePdfBlob(params);
  savePdfBlob(blob, filename);
  return filename;
}
