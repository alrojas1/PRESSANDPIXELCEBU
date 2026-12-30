import {
  CatalogItem,
  ChartBreakdownLine,
  ComputedLineItem,
  CustomerDetails,
  OrderStatus,
  PricingSettings,
  QuoteTotals,
  SavedOrder,
  ShopProfile,
} from '../types/printshop';

export interface ResolvedOrderPayments {
  downpaymentPaid: number;
  deliveryPaidAmount: number;
  totalReceived: number;
  remainingBalance: number;
  isFullyPaid: boolean;
}

export function resolveOrderPayments(params: {
  grandTotal: number;
  requiredDownpayment: number;
  dpPaidAmount: number;
  downpaymentPaid?: number;
  deliveryPaidAmount?: number;
  status?: OrderStatus;
}): ResolvedOrderPayments {
  const grandTotal = Math.max(0, Number(params.grandTotal) || 0);
  const requiredDp = Math.max(0, Number(params.requiredDownpayment) || 0);
  const legacyTotal = Math.max(0, Number(params.dpPaidAmount) || 0);

  let downpaymentPaid: number;
  let deliveryPaidAmount: number;

  if (params.downpaymentPaid !== undefined || params.deliveryPaidAmount !== undefined) {
    downpaymentPaid = Math.max(0, Number(params.downpaymentPaid) || 0);
    deliveryPaidAmount = Math.max(0, Number(params.deliveryPaidAmount) || 0);
  } else if (
    params.status === 'Fully Paid — Completed' ||
    (grandTotal > 0 && legacyTotal > requiredDp + 0.01)
  ) {
    downpaymentPaid = Math.min(legacyTotal, requiredDp > 0 ? requiredDp : legacyTotal);
    deliveryPaidAmount = Math.max(0, Number((legacyTotal - downpaymentPaid).toFixed(2)));
  } else {
    downpaymentPaid = legacyTotal;
    deliveryPaidAmount = 0;
  }

  const totalReceived = Number((downpaymentPaid + deliveryPaidAmount).toFixed(2));
  const remainingBalance = Math.max(0, Number((grandTotal - totalReceived).toFixed(2)));
  const isFullyPaid = grandTotal > 0 && remainingBalance <= 0.01;

  return {
    downpaymentPaid: Number(downpaymentPaid.toFixed(2)),
    deliveryPaidAmount: Number(deliveryPaidAmount.toFixed(2)),
    totalReceived,
    remainingBalance,
    isFullyPaid,
  };
}

export function formatPHP(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return (
    '₱' +
    Number(safe).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function getLocalDateISO(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatCompactDate(isoDate: string): string {
  if (!isoDate) return '—';
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  const parsed = ymdMatch
    ? new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]))
    : new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export interface OrderPricingBreakdown {
  retailPrice: number;
  discountPct: number;
  discountApplied: string;
  finalUnitPrice: number;
  totalOrder: number;
}

export function calculateOrderPricing(
  baseCost: number,
  quantity: number,
  markupPct = 0.5,
  discount10Pct = 0.05,
  discount50Pct = 0.1
): OrderPricingBreakdown {
  const safeCost = Math.max(0, Number.isFinite(baseCost) ? baseCost : 0);
  const safeQty = Math.max(0, Number.isFinite(quantity) ? quantity : 0);
  const retailPrice = safeCost * (1 + Math.max(0, markupPct));

  let discountPct = 0;
  if (safeQty >= 50) {
    discountPct = Math.min(1, Math.max(0, discount50Pct));
  } else if (safeQty >= 11) {
    discountPct = Math.min(1, Math.max(0, discount10Pct));
  }

  const unitPrice = retailPrice * (1 - discountPct);
  const totalOrder = unitPrice * safeQty;

  return {
    retailPrice: Number(retailPrice.toFixed(2)),
    discountPct,
    discountApplied: `${Math.round(discountPct * 100)}%`,
    finalUnitPrice: Number(unitPrice.toFixed(2)),
    totalOrder: Number(totalOrder.toFixed(2)),
  };
}

export function calcAutoUnitPrice(
  cost: number,
  qtyOrIsBulk: number | boolean,
  pricing: PricingSettings
): number {
  const qty = typeof qtyOrIsBulk === 'number' ? qtyOrIsBulk : qtyOrIsBulk ? 11 : 1;
  const markupPct = Math.max(0, pricing.retailMarkup) / 100;
  const d10 = Math.max(0, pricing.bulkDiscount10 ?? 5) / 100;
  const d50 = Math.max(0, pricing.bulkDiscount50 ?? 10) / 100;
  return calculateOrderPricing(cost, qty, markupPct, d10, d50).finalUnitPrice;
}

export function getEffectiveUnitPrice(
  item: CatalogItem,
  qty: number,
  pricing: PricingSettings
): {
  unitPrice: number;
  isBulk: boolean;
  isManualPrice: boolean;
  tierLabel: string;
  discountApplied: string;
} {
  const effectiveQty = Math.max(1, qty);
  const customerType = pricing.customerType ?? 'direct';
  const isBulk = effectiveQty >= (pricing.bulkThreshold || 11);

  if (item.manualPrice !== null && item.manualPrice !== undefined) {
    return {
      unitPrice: Number(Math.max(0, item.manualPrice).toFixed(2)),
      isBulk,
      isManualPrice: true,
      tierLabel: 'Custom Price',
      discountApplied: 'Custom',
    };
  }

  // Reseller / Partner tiered schedule from Owner Master Reference (v13 Sync)
  if (
    customerType === 'reseller' &&
    typeof item.resellerBuy1_9 === 'number' &&
    typeof item.resellerBuy10_50 === 'number' &&
    typeof item.resellerBuy51Plus === 'number'
  ) {
    if (effectiveQty >= 51) {
      return {
        unitPrice: Number(item.resellerBuy51Plus.toFixed(2)),
        isBulk: true,
        isManualPrice: false,
        tierLabel: 'Reseller (51+)',
        discountApplied: 'Reseller 51+',
      };
    }
    if (effectiveQty >= 10) {
      return {
        unitPrice: Number(item.resellerBuy10_50.toFixed(2)),
        isBulk: true,
        isManualPrice: false,
        tierLabel: 'Reseller (10–50)',
        discountApplied: 'Reseller 10–50',
      };
    }
    return {
      unitPrice: Number(item.resellerBuy1_9.toFixed(2)),
      isBulk: false,
      isManualPrice: false,
      tierLabel: 'Reseller (1–9)',
      discountApplied: '0%',
    };
  }

  if (item.priceTiers && item.priceTiers.length > 0) {
    const sorted = [...item.priceTiers].sort((a, b) => a.minQty - b.minQty);
    const matched =
      sorted.find(
        (t) =>
          effectiveQty >= t.minQty &&
          (t.maxQty === undefined || t.maxQty === null || effectiveQty <= t.maxQty)
      ) ?? sorted[0];

    const tierLabel =
      matched.label ||
      (matched.maxQty != null ? `${matched.minQty}–${matched.maxQty} pcs` : `${matched.minQty}+ pcs`);

    return {
      unitPrice: Number(Math.max(0, matched.unitPrice).toFixed(2)),
      isBulk: matched.minQty >= (pricing.bulkThreshold || 11),
      isManualPrice: false,
      tierLabel,
      discountApplied: 'Tiered',
    };
  }

  const d10 = Math.max(0, pricing.bulkDiscount10 ?? 5) / 100;
  const d50 = Math.max(0, pricing.bulkDiscount50 ?? 10) / 100;

  // Use official Master Direct Retail (1-10) as the single Direct Client rate anchor
  if (typeof item.directRetail === 'number' && item.directRetail > 0) {
    const discountPct = effectiveQty >= 50 ? Math.min(1, d50) : effectiveQty >= 11 ? Math.min(1, d10) : 0;
    const rawUnitPrice = Number((item.directRetail * (1 - discountPct)).toFixed(2));
    const minFloor = typeof item.directMinFloor === 'number' && item.directMinFloor > 0 ? item.directMinFloor : null;
    const hitFloorGuard = minFloor !== null && rawUnitPrice < minFloor;
    const unitPrice = hitFloorGuard ? Number(minFloor!.toFixed(2)) : rawUnitPrice;
    const discountLabel = `${Math.round(discountPct * 100)}%`;
    const tierLabel = hitFloorGuard
      ? `${effectiveQty >= 50 ? '50+' : effectiveQty >= 11 ? '11+' : 'Direct'} (Floor)`
      : effectiveQty >= 50 && discountPct > 0
      ? `50+ (-${discountLabel})`
      : effectiveQty >= 11 && discountPct > 0
      ? `11+ (-${discountLabel})`
      : 'Direct Retail';

    return {
      unitPrice,
      isBulk: effectiveQty >= 11,
      isManualPrice: false,
      tierLabel,
      discountApplied: hitFloorGuard ? 'Floor' : discountLabel,
    };
  }

  const markupPct = Math.max(0, pricing.retailMarkup) / 100;
  const result = calculateOrderPricing(item.cost, effectiveQty, markupPct, d10, d50);

  const tierLabel =
    effectiveQty >= 50 && d50 > 0
      ? `50+ (-${result.discountApplied})`
      : effectiveQty >= 11 && d10 > 0
      ? `11+ (-${result.discountApplied})`
      : 'Retail';

  return {
    unitPrice: result.finalUnitPrice,
    isBulk: effectiveQty >= 11,
    isManualPrice: false,
    tierLabel,
    discountApplied: result.discountApplied,
  };
}

export function getItemFloorStatus(
  item: CatalogItem,
  unitPrice: number,
  customerType: 'direct' | 'reseller' = 'direct'
): {
  minFloor: number | null;
  msrp: number | null;
  isBelowFloor: boolean;
} {
  const minFloor =
    customerType === 'reseller'
      ? Number.isFinite(item.cost) && item.cost > 0
        ? Number(item.cost.toFixed(2))
        : null
      : typeof item.directMinFloor === 'number'
      ? item.directMinFloor
      : null;
  const msrp = typeof item.mandatoryMsrp === 'number' ? item.mandatoryMsrp : null;
  const isBelowFloor = minFloor !== null && unitPrice + 0.001 < minFloor;
  return { minFloor, msrp, isBelowFloor };
}

export function calculateQuoteTotals(
  catalog: CatalogItem[],
  quantities: Record<string, number>,
  pricing: PricingSettings
): QuoteTotals {
  const lines: ComputedLineItem[] = [];
  const chartLines: ChartBreakdownLine[] = [];

  for (const item of catalog) {
    const qty = Math.max(0, Number(quantities[item.id] || 0));
    if (qty <= 0) continue;

    const { unitPrice, isBulk, isManualPrice, tierLabel, discountApplied } = getEffectiveUnitPrice(
      item,
      qty,
      pricing
    );
    const lineCost = Number((item.cost * qty).toFixed(2));
    const lineSubtotal = Number((unitPrice * qty).toFixed(2));
    const lineProfit = Number((lineSubtotal - lineCost).toFixed(2));

    lines.push({
      item,
      qty,
      isBulk,
      isManualPrice,
      tierLabel,
      discountApplied,
      unitPrice,
      lineCost,
      lineSubtotal,
      lineProfit,
    });

    chartLines.push({
      id: item.id,
      name: `${item.name} (${qty} ${qty === 1 ? 'pc' : 'pcs'})`,
      cost: lineCost,
      profit: lineProfit,
      total: lineSubtotal,
    });
  }

  const layoutFee = Math.max(0, Number(pricing.layoutFee || 0));
  if (layoutFee > 0) {
    chartLines.push({
      id: 'fee-layout',
      name: 'Custom Layout Fee',
      cost: 0,
      profit: layoutFee,
      total: layoutFee,
    });
  }

  const totalUnits = lines.reduce((sum, l) => sum + l.qty, 0);
  const itemsSubtotal = Number(lines.reduce((sum, l) => sum + l.lineSubtotal, 0).toFixed(2));
  const totalCost = Number(lines.reduce((sum, l) => sum + l.lineCost, 0).toFixed(2));

  const subtotalBeforeRush = Number((itemsSubtotal + layoutFee).toFixed(2));
  const rushFeeAmount = pricing.rushEnabled
    ? Math.round((subtotalBeforeRush * (Math.max(0, pricing.rushPercent) / 100)) / 5) * 5
    : 0;

  if (pricing.rushEnabled && rushFeeAmount > 0) {
    chartLines.push({
      id: 'fee-rush',
      name: `Rush Order Fee (+${pricing.rushPercent}%)`,
      cost: 0,
      profit: rushFeeAmount,
      total: rushFeeAmount,
    });
  }

  const grandTotal = Number((subtotalBeforeRush + rushFeeAmount).toFixed(2));
  const dpPct = Math.max(0, Math.min(100, pricing.downpaymentPercent));
  const requiredDownpayment = Number((grandTotal * (dpPct / 100)).toFixed(2));
  const balanceDue = Math.max(0, Number((grandTotal - requiredDownpayment).toFixed(2)));
  const netProfit = Number((grandTotal - totalCost).toFixed(2));
  const profitMarginPercent = grandTotal > 0 ? (netProfit / grandTotal) * 100 : 0;

  return {
    lines,
    chartLines,
    itemCount: lines.length,
    totalUnits,
    itemsSubtotal,
    layoutFee: Number(layoutFee.toFixed(2)),
    subtotalBeforeRush,
    rushFeeAmount,
    grandTotal,
    requiredDownpayment,
    balanceDue,
    totalCost,
    netProfit,
    profitMarginPercent,
  };
}

export function buildCopyQuoteText(
  shop: ShopProfile,
  invoiceNumber: string,
  customer: CustomerDetails,
  pricing: PricingSettings,
  totals: QuoteTotals
): string {
  const lines: string[] = [
    `${shop.businessName} ${shop.subBrand}`,
    shop.tagline,
    '------------------------',
    `QUOTE #: ${invoiceNumber}`,
    `DATE: ${customer.orderDate}`,
  ];

  if (customer.name.trim()) {
    lines.push(`CLIENT: ${customer.name.trim()}`);
  }
  lines.push('------------------------');
  lines.push('ORDER DETAILS:');

  if (totals.lines.length === 0 && totals.layoutFee === 0) {
    lines.push('No items selected yet.');
  } else {
    for (const line of totals.lines) {
      lines.push(
        `• ${line.item.name} x${line.qty} @ ${formatPHP(line.unitPrice)} = ${formatPHP(
          line.lineSubtotal
        )}`
      );
    }
    if (totals.layoutFee > 0) {
      lines.push(`• Custom Layout Fee = ${formatPHP(totals.layoutFee)}`);
    }
    if (pricing.rushEnabled && totals.rushFeeAmount > 0) {
      lines.push(`• Rush Order Fee (+${pricing.rushPercent}%) = ${formatPHP(totals.rushFeeAmount)}`);
    }
    lines.push('------------------------');
    lines.push(`TOTAL QUOTE: ${formatPHP(totals.grandTotal)}`);
    lines.push(
      `${pricing.downpaymentPercent}% Downpayment Required: ${formatPHP(
        totals.requiredDownpayment
      )}`
    );
    lines.push(`Balance Upon Completion: ${formatPHP(totals.balanceDue)}`);

    if (pricing.includePaymentInCopy) {
      lines.push('------------------------');
      lines.push('PAYMENT DETAILS:');
      if (shop.accountName.trim()) lines.push(`Account Name: ${shop.accountName.trim()}`);
      if (shop.gcashNumber.trim()) lines.push(`GCash: ${shop.gcashNumber.trim()}`);
      if (shop.mayaNumber.trim()) lines.push(`Maya: ${shop.mayaNumber.trim()}`);
      if (shop.leadTimeNote.trim()) lines.push(`Lead Time: ${shop.leadTimeNote.trim()}`);
    }
  }

  return lines.join('\n');
}

export function generateInvoiceNumber(prefix: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  const cleanPrefix = (prefix || 'PP').trim().toUpperCase();
  return `${cleanPrefix}-${y}${m}${d}-${rand}`;
}

export function exportOrdersToCSV(orders: SavedOrder[]): void {
  const headers = [
    'Quote / Invoice #',
    'Order Date',
    'Customer Name',
    'Contact / Messenger',
    'Product / Merchandise & Quantity',
    'Total Quantity (pcs)',
    'Production Cost (PHP)',
    'Total Order Amount (PHP)',
    'Required DP (PHP)',
    'Total Paid (PHP)',
    'Remaining Balance (PHP)',
    'Net Profit (PHP)',
    'Order Status',
  ];

  const escapeCSV = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;

  const csvLines = [
    headers.map(escapeCSV).join(','),
    ...orders.map((o) => {
      const itemsSummary =
        o.totals.lines.map((l) => `${l.item.name} (${l.qty} pcs)`).join('; ') || 'Custom Fee Only';
      const payments = resolveOrderPayments({
        grandTotal: o.totals.grandTotal,
        requiredDownpayment: o.totals.requiredDownpayment,
        dpPaidAmount: o.dpPaidAmount,
        downpaymentPaid: o.downpaymentPaid,
        deliveryPaidAmount: o.deliveryPaidAmount,
        status: o.status,
      });
      return [
        o.invoiceNumber,
        o.customer.orderDate,
        o.customer.name || 'Walk-in / Online Client',
        o.customer.contact || '—',
        itemsSummary,
        o.totals.totalUnits,
        o.totals.totalCost.toFixed(2),
        o.totals.grandTotal.toFixed(2),
        o.totals.requiredDownpayment.toFixed(2),
        payments.totalReceived.toFixed(2),
        payments.remainingBalance.toFixed(2),
        o.totals.netProfit.toFixed(2),
        o.status,
      ]
        .map(escapeCSV)
        .join(',');
    }),
  ];

  // UTF-8 BOM so Excel displays ₱ cleanly
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Press_and_Pixel_Order_Tracker_${getLocalDateISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
