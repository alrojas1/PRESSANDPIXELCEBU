import { CatalogItem, PricingSettings, ProductCategory, SavedOrder, ShopProfile } from '../types/printshop';
import { calculateQuoteTotals } from '../utils/formatters';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Mugs',
  'Apparel',
  'Textile & Caps',
  'Desk & Gifts',
  'Awards & Decor',
  'Custom',
];

export const DEFAULT_SHOP_PROFILE: ShopProfile = {
  businessName: 'PRESS & PIXEL',
  subBrand: 'CEBU',
  tagline: 'WHERE CREATIVITY MEETS QUALITY',
  address: 'Custom Sublimation Printing · Cebu City',
  phone: '0945-844-9555 / 0968-347-6683',
  email: 'pressandpixelcebu@gmail.com',
  accountName: 'Aldrin Rojas',
  gcashNumber: '0945-844-9555 / 0968-347-6683',
  mayaNumber: '0968-347-6683',
  leadTimeNote: '50% downpayment required to start production. Lead time: 3–5 business days.',
  invoicePrefix: 'PP',
  customLogoDataUrl: null,
};

export const INITIAL_PRODUCTS: CatalogItem[] = [
  {
    id: 'mug-white',
    name: 'Yasen White Mug (11oz)',
    category: 'Mugs',
    unitLabel: 'pc',
    cost: 42.00,
    defaultQty: 10,
    manualPrice: null,
    priceTiers: [
      { minQty: 1, maxQty: 9, unitPrice: 100, label: '1–9 pcs' },
      { minQty: 10, maxQty: 29, unitPrice: 80, label: '10–29 pcs' },
      { minQty: 30, maxQty: 49, unitPrice: 70, label: '30–49 pcs' },
      { minQty: 50, maxQty: null, unitPrice: 60, label: '50+ pcs' },
    ],
    stockQty: 72,
    lowStockThreshold: 15,
    soldCount: 10,
  },
  { id: 'mug-inner', name: 'Inner Color Mug (11oz)', category: 'Mugs', unitLabel: 'pc', cost: 54.00, defaultQty: 0, manualPrice: null, stockQty: 36, lowStockThreshold: 10, soldCount: 0 },
  { id: 'mug-frosted', name: 'Clear / Frosted Mug (11oz)', category: 'Mugs', unitLabel: 'pc', cost: 80.00, defaultQty: 0, manualPrice: null, stockQty: 24, lowStockThreshold: 8, soldCount: 0 },
  { id: 'mug-magic', name: 'Magic Mug Black (Glossy)', category: 'Mugs', unitLabel: 'pc', cost: 88.00, defaultQty: 0, manualPrice: null, stockQty: 21, lowStockThreshold: 10, soldCount: 15 },
  { id: 'drifit-white', name: 'Kanvas Dri-Fit White (S–XL)', category: 'Apparel', unitLabel: 'pc', cost: 71.50, defaultQty: 10, manualPrice: null, stockQty: 60, lowStockThreshold: 15, soldCount: 10 },
  { id: 'drifit-black', name: 'Kanvas Dri-Fit Black (S–XL)', category: 'Apparel', unitLabel: 'pc', cost: 78.50, defaultQty: 0, manualPrice: null, stockQty: 45, lowStockThreshold: 15, soldCount: 0 },
  { id: 'polo-all', name: 'Active Polo All Colors (S–XL)', category: 'Apparel', unitLabel: 'pc', cost: 211.50, defaultQty: 0, manualPrice: null, stockQty: 30, lowStockThreshold: 10, soldCount: 0 },
  { id: 'hoodie-all', name: 'Hoodie Jacket All Colors (S–XL)', category: 'Apparel', unitLabel: 'pc', cost: 407.50, defaultQty: 0, manualPrice: null, stockQty: 15, lowStockThreshold: 5, soldCount: 15 },
  { id: 'cap-mesh', name: 'Mesh Cap (Single Color)', category: 'Textile & Caps', unitLabel: 'pc', cost: 62.50, defaultQty: 0, manualPrice: null, stockQty: 40, lowStockThreshold: 10, soldCount: 0 },
  { id: 'mousepad', name: 'Mouse Pad (3mm)', category: 'Desk & Gifts', unitLabel: 'pc', cost: 30.50, defaultQty: 0, manualPrice: null, stockQty: 50, lowStockThreshold: 10, soldCount: 0 },
  { id: 'ref-magnet', name: 'Aluminum Ref Magnet', category: 'Desk & Gifts', unitLabel: 'pc', cost: 35.50, defaultQty: 0, manualPrice: null, stockQty: 80, lowStockThreshold: 20, soldCount: 0 },
  { id: 'puzzle-a4', name: 'Puzzle A4 (Cardboard)', category: 'Desk & Gifts', unitLabel: 'pc', cost: 52.50, defaultQty: 0, manualPrice: null, stockQty: 25, lowStockThreshold: 8, soldCount: 0 },
  { id: 'plate-8', name: 'Coated Plate 8" with Stand', category: 'Awards & Decor', unitLabel: 'pc', cost: 107.50, defaultQty: 0, manualPrice: null, stockQty: 18, lowStockThreshold: 5, soldCount: 0 },
  { id: 'crystal-bl01', name: 'Crystal Frame BL-01 (8")', category: 'Awards & Decor', unitLabel: 'pc', cost: 152.50, defaultQty: 0, manualPrice: null, stockQty: 14, lowStockThreshold: 5, soldCount: 0 },
  { id: 'crystal-ty1', name: 'Crystal Plaque TY-1', category: 'Awards & Decor', unitLabel: 'pc', cost: 432.50, defaultQty: 1, manualPrice: null, stockQty: 11, lowStockThreshold: 4, soldCount: 1 },
];

export function getDefaultQuantities(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const p of INITIAL_PRODUCTS) {
    if (p.defaultQty > 0) {
      map[p.id] = p.defaultQty;
    }
  }
  return map;
}

export function createDefaultPricing(): PricingSettings {
  return {
    retailMarkup: 50,
    bulkMarkup: 65,
    bulkThreshold: 10,
    bulkDiscount10: 15,
    bulkDiscount50: 30,
    layoutFee: 0,
    downpaymentPercent: 50,
    rushEnabled: false,
    rushPercent: 25,
    includePaymentInCopy: true,
  };
}

export function createSeedOrders(): SavedOrder[] {
  const samplePricing = createDefaultPricing();
  const sampleQty = getDefaultQuantities();
  const sampleTotals = calculateQuoteTotals(INITIAL_PRODUCTS, sampleQty, samplePricing);

  const bpoQty: Record<string, number> = {
    'hoodie-all': 15,
    'mug-magic': 15,
  };
  const bpoPricing: PricingSettings = {
    ...createDefaultPricing(),
    layoutFee: 350,
    rushEnabled: true,
    rushPercent: 25,
  };
  const bpoTotals = calculateQuoteTotals(INITIAL_PRODUCTS, bpoQty, bpoPricing);

  return [
    {
      id: 'ord-seed-sample',
      invoiceNumber: 'PP-20261127-101',
      documentType: 'Quotation',
      customer: {
        name: 'Sugbo Events & Corporate',
        contact: '0917 842 1190 · Messenger',
        orderDate: '2026-11-27',
        dueDate: '2026-11-30',
        deliveryMethod: 'Pickup (Cebu Studio)',
        notes: '10 Yasen White Mugs, 10 Kanvas Dri-Fit White, 1 Crystal Plaque TY-1.',
      },
      quantities: sampleQty,
      stockDeducted: { ...sampleQty },
      catalogSnapshot: INITIAL_PRODUCTS,
      pricing: samplePricing,
      totals: sampleTotals,
      dpPaidAmount: sampleTotals.requiredDownpayment,
      downpaymentPaid: sampleTotals.requiredDownpayment,
      deliveryPaidAmount: 0,
      status: '50% DP Paid — In Production',
      createdAt: '2026-11-27T01:10:00.000Z',
      updatedAt: '2026-11-27T01:10:00.000Z',
    },
    {
      id: 'ord-seed-bpo',
      invoiceNumber: 'PP-20261126-204',
      documentType: 'Sales Invoice',
      customer: {
        name: 'IT Park BPO Team Building',
        contact: '0928 310 4421',
        orderDate: '2026-11-26',
        dueDate: '2026-11-28',
        deliveryMethod: 'Lalamove / Maxim',
        notes: 'Rush hoodie & magic mug bundle for team awarding.',
      },
      quantities: bpoQty,
      stockDeducted: { ...bpoQty },
      catalogSnapshot: INITIAL_PRODUCTS,
      pricing: bpoPricing,
      totals: bpoTotals,
      dpPaidAmount: bpoTotals.grandTotal,
      downpaymentPaid: bpoTotals.requiredDownpayment,
      deliveryPaidAmount: Number((bpoTotals.grandTotal - bpoTotals.requiredDownpayment).toFixed(2)),
      status: 'Fully Paid — Completed',
      createdAt: '2026-11-26T08:15:00.000Z',
      updatedAt: '2026-11-26T17:45:00.000Z',
    },
  ];
}
