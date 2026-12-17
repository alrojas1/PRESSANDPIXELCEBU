import { CatalogItem, PricingSettings, ProductCategory, SavedOrder, ShopProfile } from '../types/printshop';
import { calculateQuoteTotals } from '../utils/formatters';
import { MASTER_CATALOG_ENTRIES, MASTER_ENTRY_MAP, masterEntryToCatalogItem } from './masterPricingData';

export const OFFICIAL_LOGO_URL = '/assets/aistudio/1794104651076_b22ccdbe.jpg';
export const OFFICIAL_WATERMARK_LOGO_URL = '/pwa-512x512.png';
export const OFFICIAL_BANNER_URL =
  '/assets/aistudio/7e3fc3f4-f6db-431c-bbc3-b940cd52718b_fe6f39be.jpeg';
export const QR_STUDIO_HUB_URL = '/assets/aistudio/qr-code_1e1438e3.png';
export const QR_INSTAGRAM_URL = '/assets/aistudio/Screenshot_20261205_214328_4ff70bda.jpg';
export const QR_MESSENGER_URL = '/assets/aistudio/Screenshot_20261202_205101_3fe364e3.jpg';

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
  address: 'c/o Mimi Bakeshop , T. Padilla Street · Cebu City',
  phone: '0945-844-9555 / 0968-347-6683',
  email: 'pressandpixelcebu@gmail.com',
  accountName: 'Aldrin Rojas',
  gcashNumber: '0945-844-9555 / 0968-347-6683',
  mayaNumber: '0968-347-6683',
  leadTimeNote: '50% downpayment required to start production. Lead time: 3–5 business days.',
  invoicePrefix: 'PP',
  customLogoDataUrl: null,
  customBannerDataUrl: null,
};

const LEGACY_DEFAULT_ADDRESSES = new Set([
  'Custom Sublimation Printing · Cebu City',
  'Custom Sublimation Printing • Cebu City',
]);

export function normalizeShopProfile(raw?: Partial<ShopProfile> | null): ShopProfile {
  const merged = raw ? { ...DEFAULT_SHOP_PROFILE, ...raw } : { ...DEFAULT_SHOP_PROFILE };
  if (typeof merged.address === 'string' && LEGACY_DEFAULT_ADDRESSES.has(merged.address.trim())) {
    merged.address = DEFAULT_SHOP_PROFILE.address;
  }
  return merged;
}

const RAW_STARTER_OVERRIDES: CatalogItem[] = [
  {
    id: 'mug-white',
    name: 'Yasen White Mug (11oz)',
    category: 'Mugs',
    unitLabel: 'pc',
    cost: 60.00,
    blankCost: 35.00,
    defaultQty: 10,
    manualPrice: null,
    stockQty: 72,
    lowStockThreshold: 15,
    soldCount: 10,
  },
  { id: 'mug-inner', name: 'Inner Color Mug (11oz)', category: 'Mugs', unitLabel: 'pc', cost: 54.00, defaultQty: 0, manualPrice: null, stockQty: 36, lowStockThreshold: 10, soldCount: 0 },
  { id: 'mug-frosted', name: 'Frosted Mug 11oz', category: 'Mugs', unitLabel: 'pc', cost: 95.00, blankCost: 70.00, defaultQty: 0, manualPrice: null, stockQty: 24, lowStockThreshold: 8, soldCount: 0 },
  { id: 'mug-magic', name: 'Magic Mug Black 11oz (Glossy)', category: 'Mugs', unitLabel: 'pc', cost: 103.00, blankCost: 78.00, defaultQty: 0, manualPrice: null, stockQty: 21, lowStockThreshold: 10, soldCount: 15 },
  { id: 'drifit-white', name: 'Kanvas DriFit T-shirt White S-XL', category: 'Apparel', unitLabel: 'pc', cost: 85.00, blankCost: 60.00, defaultQty: 10, manualPrice: null, stockQty: 60, lowStockThreshold: 15, soldCount: 10 },
  { id: 'drifit-black', name: 'Kanvas DriFit T-shirt Black S-XL', category: 'Apparel', unitLabel: 'pc', cost: 91.00, blankCost: 66.00, defaultQty: 0, manualPrice: null, stockQty: 45, lowStockThreshold: 15, soldCount: 0 },
  { id: 'polo-all', name: 'Active Polo All Colors (S–XL)', category: 'Apparel', unitLabel: 'pc', cost: 211.50, defaultQty: 0, manualPrice: null, stockQty: 30, lowStockThreshold: 10, soldCount: 0 },
  { id: 'hoodie-all', name: 'Hoodie Jacket All Colors (S–XL)', category: 'Apparel', unitLabel: 'pc', cost: 407.50, defaultQty: 0, manualPrice: null, stockQty: 15, lowStockThreshold: 5, soldCount: 15 },
  { id: 'cap-mesh', name: 'Trucker Cap Mesh Solid', category: 'Textile & Caps', unitLabel: 'pc', cost: 75.80, blankCost: 55.00, defaultQty: 0, manualPrice: null, stockQty: 40, lowStockThreshold: 10, soldCount: 0 },
  { id: 'mousepad', name: 'Mouse Pad 3mm Standard', category: 'Desk & Gifts', unitLabel: 'pc', cost: 48.00, blankCost: 23.00, defaultQty: 0, manualPrice: null, stockQty: 50, lowStockThreshold: 10, soldCount: 0 },
  { id: 'ref-magnet', name: 'Aluminum Ref Magnet Series (BT-001 to BT-016)', category: 'Desk & Gifts', unitLabel: 'pc', cost: 47.40, blankCost: 28.00, defaultQty: 0, manualPrice: null, stockQty: 80, lowStockThreshold: 20, soldCount: 0 },
  { id: 'puzzle-a4', name: 'Puzzle 5R / A4', category: 'Desk & Gifts', unitLabel: 'pc', cost: 65.00, blankCost: 40.00, defaultQty: 0, manualPrice: null, stockQty: 25, lowStockThreshold: 8, soldCount: 0 },
  { id: 'plate-8', name: 'Coated Plates 8" / 10" with Stand', category: 'Awards & Decor', unitLabel: 'pc', cost: 135.00, blankCost: 110.00, defaultQty: 0, manualPrice: null, stockQty: 18, lowStockThreshold: 5, soldCount: 0 },
  { id: 'crystal-bl01', name: 'Crystal Frame BL-01 / 02 / 04 / 16 / 25 / 31', category: 'Awards & Decor', unitLabel: 'pc', cost: 185.00, blankCost: 160.00, defaultQty: 0, manualPrice: null, stockQty: 14, lowStockThreshold: 5, soldCount: 0 },
  { id: 'crystal-ty1', name: 'Crystal Plaque Series TY-1 to TY-15', category: 'Awards & Decor', unitLabel: 'pc', cost: 453.00, blankCost: 420.00, defaultQty: 1, manualPrice: null, stockQty: 11, lowStockThreshold: 4, soldCount: 1 },
];

const STARTER_OVERRIDES: CatalogItem[] = RAW_STARTER_OVERRIDES.map((item) => {
  const master = MASTER_ENTRY_MAP.get(item.id);
  return master
    ? {
        ...masterEntryToCatalogItem(master),
        ...item,
        masterSection: master.masterSection,
        directRetail: master.directRetail,
        directMinFloor: master.directMinFloor,
        resellerBuy1_9: master.resellerBuy1_9,
        resellerBuy10_50: master.resellerBuy10_50,
        resellerBuy51Plus: master.resellerBuy51Plus,
        resellerMinFloor: master.resellerMinFloor,
        mandatoryMsrp: master.mandatoryMsrp,
      }
    : item;
});

const starterIds = new Set(STARTER_OVERRIDES.map((i) => i.id));
export const INITIAL_PRODUCTS: CatalogItem[] = [
  ...STARTER_OVERRIDES,
  ...MASTER_CATALOG_ENTRIES.filter((m) => !starterIds.has(m.id)).map(masterEntryToCatalogItem),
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
    customerType: 'direct',
    useMsrpRetail: false,
    retailMarkup: 50,
    bulkMarkup: 65,
    bulkThreshold: 11,
    bulkDiscount10: 5,
    bulkDiscount50: 10,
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
      catalogSnapshot: INITIAL_PRODUCTS.filter((p) => (sampleQty[p.id] || 0) > 0),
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
      catalogSnapshot: INITIAL_PRODUCTS.filter((p) => (bpoQty[p.id] || 0) > 0),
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
