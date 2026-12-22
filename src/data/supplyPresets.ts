import {
  SupplyCategory,
  SupplyInnerUnit,
  SupplyItem,
  SupplyPackageType,
  SupplyStatus,
} from '../types/printshop';

export const SUPPLY_CATEGORIES: SupplyCategory[] = [
  'Printer Ink',
  'Sublimation Paper',
  'Thermal Tape & Press Tools',
  'Blank Stock (Cartons / Packs)',
  'Packaging & Shipping',
  'Cleaning & Maintenance',
];

export const SUPPLY_PACKAGE_TYPES: SupplyPackageType[] = [
  'Bottle',
  'Pack',
  'Ream',
  'Pad',
  'Carton / Box',
  'Roll',
  'Set',
  'Piece',
];

export const SUPPLY_INNER_UNITS: SupplyInnerUnit[] = [
  'ml',
  'sheets',
  'pcs',
  'meters',
  'rolls',
  'grams',
];

export const SUPPLY_STATUSES: SupplyStatus[] = [
  'In Stock (Sealed)',
  'In Use (Opened)',
  'Low — Buy Soon',
  'Finished / Empty',
];

export const SUPPLY_COLOR_OPTIONS: string[] = [
  'N/A (Standard)',
  'Black (K)',
  'Cyan (C)',
  'Magenta (M)',
  'Yellow (Y)',
  'CMYK 4-Color Set',
  'White',
  'Amber / Heat Clear',
  'Black & Blue Ink',
  'Assorted Colors',
];

export const SUPPLY_SIZE_OPTIONS: string[] = [
  '70 ml Bottle',
  '100 ml Bottle',
  '140 ml Bottle',
  '250 ml Bottle',
  '500 ml Bottle',
  '1 Liter Bottle',
  'A4 (8.3" x 11.7")',
  'A3 (11.7" x 16.5")',
  'Letter / Short (8.5" x 11")',
  'Legal / Long (8.5" x 14")',
  'Mug Strip Pre-Cut',
  '10mm x 33m Roll',
  '12mm x 33m Roll',
  '20mm x 33m Roll',
  '25mm x 33m Roll',
  '11oz Standard',
  '15oz Mug',
  'Small – XL Mixed',
  'Standard / One Size',
];

export const SUPPLY_SUPPLIER_OPTIONS: string[] = [
  'Yasen / Print Supplies PH',
  'Cebu Local Ink Supplier',
  'Shopee / Lazada',
  'Mandaue / Colon Hardware',
  'Direct Wholesaler',
];

export interface SupplyQuickPreset {
  id: string;
  label: string;
  itemName: string;
  category: SupplyCategory;
  variantColor: string;
  specSize: string;
  packageType: SupplyPackageType;
  packCount: number;
  unitsPerPack: number;
  innerUnit: SupplyInnerUnit;
  defaultStatus: SupplyStatus;
  defaultCostPerPack: number;
  defaultSupplier: string;
  defaultNotes: string;
}

export const SUPPLY_QUICK_PRESETS: SupplyQuickPreset[] = [
  {
    id: 'ink-black',
    label: 'Sublimation Ink — Black (K)',
    itemName: 'Sublimation Printer Ink',
    category: 'Printer Ink',
    variantColor: 'Black (K)',
    specSize: '100 ml Bottle',
    packageType: 'Bottle',
    packCount: 1,
    unitsPerPack: 100,
    innerUnit: 'ml',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 250,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: 'Epson L121 / L3210 pigment/sublimation tank refill',
  },
  {
    id: 'ink-cyan',
    label: 'Sublimation Ink — Cyan (C)',
    itemName: 'Sublimation Printer Ink',
    category: 'Printer Ink',
    variantColor: 'Cyan (C)',
    specSize: '100 ml Bottle',
    packageType: 'Bottle',
    packCount: 1,
    unitsPerPack: 100,
    innerUnit: 'ml',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 250,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: 'C tank sublimation ink refill bottle',
  },
  {
    id: 'ink-magenta',
    label: 'Sublimation Ink — Magenta (M)',
    itemName: 'Sublimation Printer Ink',
    category: 'Printer Ink',
    variantColor: 'Magenta (M)',
    specSize: '100 ml Bottle',
    packageType: 'Bottle',
    packCount: 1,
    unitsPerPack: 100,
    innerUnit: 'ml',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 250,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: 'M tank sublimation ink refill bottle',
  },
  {
    id: 'ink-yellow',
    label: 'Sublimation Ink — Yellow (Y)',
    itemName: 'Sublimation Printer Ink',
    category: 'Printer Ink',
    variantColor: 'Yellow (Y)',
    specSize: '100 ml Bottle',
    packageType: 'Bottle',
    packCount: 1,
    unitsPerPack: 100,
    innerUnit: 'ml',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 250,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: 'Y tank sublimation ink refill bottle',
  },
  {
    id: 'paper-a4',
    label: 'Sublimation Transfer Paper (A4 Pack)',
    itemName: 'Sublimation Transfer Paper',
    category: 'Sublimation Paper',
    variantColor: 'White',
    specSize: 'A4 (8.3" x 11.7")',
    packageType: 'Pack',
    packCount: 1,
    unitsPerPack: 100,
    innerUnit: 'sheets',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 195,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: '100 sheets per pack — fast-dry A4 sublimation sheets',
  },
  {
    id: 'paper-a3',
    label: 'Sublimation Transfer Paper (A3 Pack)',
    itemName: 'Sublimation Transfer Paper',
    category: 'Sublimation Paper',
    variantColor: 'White',
    specSize: 'A3 (11.7" x 16.5")',
    packageType: 'Pack',
    packCount: 1,
    unitsPerPack: 100,
    innerUnit: 'sheets',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 380,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: '100 sheets per pack — large apparel / plaque prints',
  },
  {
    id: 'thermal-tape',
    label: 'Thermal / Heat-Resistant Sublimation Tape',
    itemName: 'Thermal / Heat-Resistant Tape',
    category: 'Thermal Tape & Press Tools',
    variantColor: 'Amber / Heat Clear',
    specSize: '10mm x 33m Roll',
    packageType: 'Roll',
    packCount: 1,
    unitsPerPack: 33,
    innerUnit: 'meters',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 65,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: 'Secures transfer paper to mugs & blanks before heat press',
  },
  {
    id: 'mug-carton',
    label: 'Yasen White Ceramic Mug 11oz (Carton)',
    itemName: 'Yasen White Ceramic Mug (11oz)',
    category: 'Blank Stock (Cartons / Packs)',
    variantColor: 'White',
    specSize: '11oz Standard',
    packageType: 'Carton / Box',
    packCount: 1,
    unitsPerPack: 36,
    innerUnit: 'pcs',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 1260,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: 'Standard 1 carton = 36 coated 11oz mugs',
  },
  {
    id: 'magic-mug-carton',
    label: 'Yasen Magic / Inner Color Mug 11oz (Carton)',
    itemName: 'Yasen Inner Color / Magic Mug (11oz)',
    category: 'Blank Stock (Cartons / Packs)',
    variantColor: 'Assorted Colors',
    specSize: '11oz Standard',
    packageType: 'Carton / Box',
    packCount: 1,
    unitsPerPack: 36,
    innerUnit: 'pcs',
    defaultStatus: 'In Stock (Sealed)',
    defaultCostPerPack: 1980,
    defaultSupplier: 'Yasen / Print Supplies PH',
    defaultNotes: '36 pcs per master carton',
  },
  {
    id: 'teflon-butcher-ream',
    label: 'Protective Butcher / Tissue Paper (Ream)',
    itemName: 'Protective Blowout / Butcher Paper',
    category: 'Thermal Tape & Press Tools',
    variantColor: 'White',
    specSize: 'A4 (8.3" x 11.7")',
    packageType: 'Ream',
    packCount: 1,
    unitsPerPack: 500,
    innerUnit: 'sheets',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 240,
    defaultSupplier: 'Mandaue / Colon Hardware',
    defaultNotes: '1 ream = 500 sheets for heat press platen protection',
  },
  {
    id: 'mug-boxes-pack',
    label: 'Individual Mug Gift Boxes (Pack)',
    itemName: 'White Mug Gift Box',
    category: 'Packaging & Shipping',
    variantColor: 'White',
    specSize: '11oz Standard',
    packageType: 'Pack',
    packCount: 1,
    unitsPerPack: 50,
    innerUnit: 'pcs',
    defaultStatus: 'In Use (Opened)',
    defaultCostPerPack: 350,
    defaultSupplier: 'Shopee / Lazada',
    defaultNotes: '50 foldable window/white boxes per bundle',
  },
];

export function getTodayLocalDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDateDays(startStr: string, endStr: string): number | null {
  if (!startStr || !endStr) return null;
  const start = Date.parse(`${startStr.slice(0, 10)}T00:00:00`);
  const end = Date.parse(`${endStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.round((end - start) / 86_400_000));
}

export function getSupplyTotalUnits(item: Pick<SupplyItem, 'packCount' | 'unitsPerPack'>): number {
  return Math.max(1, Math.round((item.packCount || 1) * (item.unitsPerPack || 1)));
}

export function getSupplySignature(item: Pick<SupplyItem, 'itemName' | 'variantColor' | 'specSize'>): string {
  return `${item.itemName.trim().toLowerCase()}|${item.variantColor.trim().toLowerCase()}|${item.specSize.trim().toLowerCase()}`;
}

export function computeAvgLifespanMap(supplies: SupplyItem[]): Record<string, { avgDays: number; cycles: number }> {
  const grouped = new Map<string, number[]>();
  for (const s of supplies) {
    if (s.status !== 'Finished / Empty' || !s.finishedDate) continue;
    const startDate = s.openedDate || s.purchaseDate;
    const days = diffDateDays(startDate, s.finishedDate);
    if (days !== null) {
      const sig = getSupplySignature(s);
      const list = grouped.get(sig) ?? [];
      list.push(Math.max(1, days));
      grouped.set(sig, list);
    }
  }
  const result: Record<string, { avgDays: number; cycles: number }> = {};
  for (const [sig, list] of grouped.entries()) {
    const sum = list.reduce((a, b) => a + b, 0);
    result[sig] = {
      avgDays: Math.round(sum / list.length),
      cycles: list.length,
    };
  }
  return result;
}

export function createStarterSupplies(timestampIso?: string): SupplyItem[] {
  const today = getTodayLocalDateStr();
  const nowIso = timestampIso || new Date().toISOString();
  const starterIds = [
    'ink-black',
    'ink-cyan',
    'ink-magenta',
    'ink-yellow',
    'paper-a4',
    'thermal-tape',
    'mug-carton',
  ];
  return starterIds
    .map((pid) => SUPPLY_QUICK_PRESETS.find((p) => p.id === pid))
    .filter((p): p is SupplyQuickPreset => Boolean(p))
    .map((preset, idx) => {
      const total = preset.packCount * preset.unitsPerPack;
      return {
        id: `sup-${preset.id}-${idx + 1}`,
        itemName: preset.itemName,
        category: preset.category,
        variantColor: preset.variantColor,
        specSize: preset.specSize,
        packageType: preset.packageType,
        packCount: preset.packCount,
        unitsPerPack: preset.unitsPerPack,
        innerUnit: preset.innerUnit,
        remainingUnits: total,
        costPerPack: preset.defaultCostPerPack,
        supplier: preset.defaultSupplier,
        purchaseDate: today,
        openedDate: preset.defaultStatus === 'In Use (Opened)' ? today : '',
        finishedDate: '',
        status: preset.defaultStatus,
        notes: preset.defaultNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });
}
