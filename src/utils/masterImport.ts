import * as XLSX from 'xlsx';
import { MASTER_SECTIONS } from '../data/masterPricingData';
import { CatalogItem, MasterSectionId, ProductCategory } from '../types/printshop';
import { getLocalDateISO } from './formatters';

export const SECTION_TO_CATEGORY_MAP: Record<MasterSectionId, ProductCategory> = {
  mugs_drinkware: 'Mugs',
  apparel_caps: 'Apparel',
  accessories_textiles: 'Textile & Caps',
  cardboard_ceramics_metal: 'Awards & Decor',
  glass_plaques: 'Awards & Decor',
};

export interface ParsedMasterRow {
  rowIndex: number;
  id?: string;
  name: string;
  masterSection?: MasterSectionId;
  category?: ProductCategory;
  unitLabel?: string;
  blankCost?: number;
  cost?: number;
  directRetail?: number;
  directMinFloor?: number;
  resellerBuy1_9?: number;
  resellerBuy10_50?: number;
  resellerBuy51Plus?: number;
  resellerMinFloor?: number;
  mandatoryMsrp?: number;
  stockQty?: number;
  lowStockThreshold?: number;
  manualPrice?: number | null;
}

export interface ParsedMasterWorkbook {
  fileName: string;
  fileType: 'excel' | 'csv' | 'json';
  sheetNames: string[];
  selectedSheet: string;
  rows: ParsedMasterRow[];
  detectedColumns: string[];
  rawBuffer?: ArrayBuffer;
}

export interface MasterImportOptions {
  addNew: boolean;
  updateExisting: boolean;
  preserveBlankFields: boolean;
  defaultSection: MasterSectionId;
}

export interface MasterImportPlanRow {
  action: 'update' | 'add' | 'unchanged' | 'skip';
  existingItem?: CatalogItem;
  row: ParsedMasterRow;
  mergedItem: CatalogItem;
  changedFields: string[];
}

const COLUMN_ALIASES: Record<keyof ParsedMasterRow, string[]> = {
  rowIndex: [],
  id: ['id', 'itemid', 'catalogid', 'docid'],
  name: [
    'itemdescription',
    'itemname',
    'productname',
    'description',
    'product',
    'item',
    'name',
    'skudescription',
    'title',
  ],
  masterSection: ['section', 'mastersection', 'group', 'productgroup', 'sheetsection'],
  category: ['category', 'type', 'productcategory'],
  unitLabel: ['unitlabel', 'unit', 'uom', 'per'],
  blankCost: ['blankcost', 'basecost', 'rawcost', 'blank', 'suppliercost', 'materialcost'],
  cost: [
    'totalunitcost',
    'totalcost',
    'unitcost',
    'productioncost',
    'landedcost',
    'cost',
  ],
  directRetail: [
    'directretail19',
    'directretail',
    'direct19',
    'directprice',
    'retail19',
    'retailprice',
    'retail',
    'sellingprice',
    'price',
  ],
  directMinFloor: ['directminfloor', 'directfloor', 'minfloor', 'retailfloor'],
  resellerBuy1_9: [
    'resellerbuy19',
    'reseller19',
    'resellerbuy1to9',
    'resellertier1',
    'resellerprice19',
  ],
  resellerBuy10_50: [
    'resellerbuy1050',
    'reseller1050',
    'resellerbuy10to50',
    'resellertier2',
    'resellerprice1050',
  ],
  resellerBuy51Plus: [
    'resellerbuy51',
    'resellerbuy51plus',
    'reseller51',
    'reseller51plus',
    'wholesale51',
    'wholesaleprice',
    'wholesale',
  ],
  resellerMinFloor: ['resellerminfloor', 'resellerfloor', 'wholesalefloor'],
  mandatoryMsrp: ['mandatorymsrp', 'msrp', 'suggestedretail', 'srp', 'recommendedretail'],
  stockQty: ['stockleft', 'stockqty', 'stock', 'onhand', 'quantity', 'qty', 'inventory'],
  lowStockThreshold: ['lowstockthreshold', 'lowstock', 'reorderlevel', 'minstock'],
  manualPrice: ['manualprice', 'overrideprice'],
};

const VALID_CATEGORIES = new Set<ProductCategory>([
  'Mugs',
  'Apparel',
  'Textile & Caps',
  'Awards & Decor',
  'Custom',
]);

function normalizeHeader(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/\(php\)|\(₱\)|php|₱/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractLeadingSku(name: string): string | null {
  const match = /^\s*([a-z]{1,4}-\d{1,3}[a-z]?)\b/i.exec(name);
  return match ? match[1].toUpperCase() : null;
}

function parseOptionalNumber(raw: unknown): number | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Number(raw.toFixed(2))) : undefined;
  }
  const str = String(raw).trim();
  if (!str || str === '-' || str === '—' || /^n\/?a$/i.test(str)) return undefined;
  const cleaned = str.replace(/[₱,\s]/g, '').replace(/php/gi, '');
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.max(0, Number(num.toFixed(2))) : undefined;
}

function resolveSectionId(raw: unknown): MasterSectionId | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = String(raw).trim();
  if (!str) return undefined;
  const lower = str.toLowerCase();

  for (const sec of MASTER_SECTIONS) {
    if (sec.id === lower || sec.shortTitle.toLowerCase() === lower || sec.title.toLowerCase() === lower) {
      return sec.id;
    }
  }
  if (/glass|plaque|crystal|acrylic/.test(lower)) return 'glass_plaques';
  if (/cardboard|ceramic|metal|plate|award|decor|tile|slate|aluminum|alum/.test(lower)) {
    return 'cardboard_ceramics_metal';
  }
  if (/mug|drinkware|tumbler|flask|bottle|coaster|glassware|cup/.test(lower)) {
    return 'mugs_drinkware';
  }
  if (/apparel|shirt|jersey|hoodie|jacket|polo|cap|hat|wear/.test(lower)) {
    return 'apparel_caps';
  }
  if (/textile|bag|tote|pouch|pillow|towel|lanyard|mousepad|accessor|apron|canvas/.test(lower)) {
    return 'accessories_textiles';
  }
  return undefined;
}

function resolveCategory(raw: unknown): ProductCategory | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = String(raw).trim();
  if (!str) return undefined;
  if (VALID_CATEGORIES.has(str as ProductCategory)) return str as ProductCategory;
  const lower = str.toLowerCase();
  if (lower.includes('mug') || lower.includes('drink')) return 'Mugs';
  if (lower.includes('apparel') || lower.includes('shirt') || lower.includes('jersey')) return 'Apparel';
  if (lower.includes('textile') || lower.includes('cap') || lower.includes('tote') || lower.includes('bag')) {
    return 'Textile & Caps';
  }
  if (lower.includes('award') || lower.includes('decor') || lower.includes('plaque') || lower.includes('glass')) {
    return 'Awards & Decor';
  }
  if (lower.includes('custom')) return 'Custom';
  return undefined;
}

function matchHeaderToField(header: string): keyof ParsedMasterRow | null {
  if (!header) return null;
  const entries = Object.entries(COLUMN_ALIASES) as [keyof ParsedMasterRow, string[]][];
  // First pass: exact alias match
  for (const [field, aliases] of entries) {
    if (aliases.includes(header)) return field;
  }
  // Second pass: safe prefix/contains match for longer spreadsheet labels
  for (const [field, aliases] of entries) {
    if (field === 'id' || field === 'rowIndex' || field === 'cost' || field === 'name') continue;
    for (const alias of aliases) {
      if (alias.length >= 6 && header.includes(alias)) return field;
    }
  }
  return null;
}

function isLikelySectionHeaderRow(cells: unknown[]): MasterSectionId | null {
  const nonEmpty = cells
    .map((c) => String(c ?? '').trim())
    .filter(Boolean);
  if (nonEmpty.length === 0 || nonEmpty.length > 2) return null;
  const combined = nonEmpty.join(' ');
  const hasNumberValue = cells.some((c) => {
    const str = String(c ?? '').trim();
    return str !== '' && parseOptionalNumber(c) !== undefined;
  });
  if (hasNumberValue) return null;
  if (/section\s*\d+|mugs|apparel|textiles|ceramics|plaques|drinkware|accessories|awards/i.test(combined)) {
    return resolveSectionId(combined) ?? null;
  }
  return null;
}

function parseMatrixRows(matrix: unknown[][]): {
  rows: ParsedMasterRow[];
  detectedColumns: string[];
} {
  if (matrix.length === 0) return { rows: [], detectedColumns: [] };

  // Scan the first 12 rows to locate the real header row (handles title/overhead banners above table)
  let headerRowIdx = 0;
  let bestScore = -1;
  let bestMap = new Map<number, keyof ParsedMasterRow>();

  const scanLimit = Math.min(matrix.length, 12);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r] || [];
    const colMap = new Map<number, keyof ParsedMasterRow>();
    const usedFields = new Set<keyof ParsedMasterRow>();
    for (let c = 0; c < row.length; c++) {
      const norm = normalizeHeader(row[c]);
      const field = matchHeaderToField(norm);
      if (field && !usedFields.has(field)) {
        colMap.set(c, field);
        usedFields.add(field);
      }
    }
    const score = colMap.size + (usedFields.has('name') ? 3 : 0);
    if (score > bestScore && colMap.size >= 2) {
      bestScore = score;
      headerRowIdx = r;
      bestMap = colMap;
    }
  }

  if (bestMap.size === 0) {
    return { rows: [], detectedColumns: [] };
  }

  const headerCells = matrix[headerRowIdx] || [];
  const detectedColumns = Array.from(bestMap.keys()).map((colIdx) =>
    String(headerCells[colIdx] ?? '').trim()
  );

  const parsed: ParsedMasterRow[] = [];
  let activeSection: MasterSectionId | undefined;

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];
    const allBlank = rawRow.every((cell) => String(cell ?? '').trim() === '');
    if (allBlank) continue;

    // Detect embedded section banner rows (e.g., "SECTION 1: MUGS & DRINKWARE")
    const bannerSec = isLikelySectionHeaderRow(rawRow);
    if (bannerSec) {
      activeSection = bannerSec;
      continue;
    }

    const rowObj: ParsedMasterRow = {
      rowIndex: r + 1,
      name: '',
    };

    for (const [colIdx, field] of bestMap.entries()) {
      const val = rawRow[colIdx];
      switch (field) {
        case 'id': {
          const id = String(val ?? '').trim();
          if (id) rowObj.id = id;
          break;
        }
        case 'name': {
          rowObj.name = String(val ?? '').trim().slice(0, 160);
          break;
        }
        case 'masterSection': {
          const sec = resolveSectionId(val);
          if (sec) {
            rowObj.masterSection = sec;
          } else {
            const cat = resolveCategory(val);
            if (cat && !rowObj.category) rowObj.category = cat;
          }
          break;
        }
        case 'category': {
          const cat = resolveCategory(val);
          if (cat) rowObj.category = cat;
          const sec = resolveSectionId(val);
          if (sec && !rowObj.masterSection) rowObj.masterSection = sec;
          break;
        }
        case 'unitLabel': {
          const u = String(val ?? '').trim().slice(0, 24);
          if (u) rowObj.unitLabel = u;
          break;
        }
        case 'blankCost':
          rowObj.blankCost = parseOptionalNumber(val);
          break;
        case 'cost':
          rowObj.cost = parseOptionalNumber(val);
          break;
        case 'directRetail':
          rowObj.directRetail = parseOptionalNumber(val);
          break;
        case 'directMinFloor':
          rowObj.directMinFloor = parseOptionalNumber(val);
          break;
        case 'resellerBuy1_9':
          rowObj.resellerBuy1_9 = parseOptionalNumber(val);
          break;
        case 'resellerBuy10_50':
          rowObj.resellerBuy10_50 = parseOptionalNumber(val);
          break;
        case 'resellerBuy51Plus':
          rowObj.resellerBuy51Plus = parseOptionalNumber(val);
          break;
        case 'resellerMinFloor':
          rowObj.resellerMinFloor = parseOptionalNumber(val);
          break;
        case 'mandatoryMsrp':
          rowObj.mandatoryMsrp = parseOptionalNumber(val);
          break;
        case 'stockQty': {
          const s = parseOptionalNumber(val);
          if (s !== undefined) rowObj.stockQty = Math.round(s);
          break;
        }
        case 'lowStockThreshold': {
          const t = parseOptionalNumber(val);
          if (t !== undefined) rowObj.lowStockThreshold = Math.round(t);
          break;
        }
        case 'manualPrice': {
          const mp = parseOptionalNumber(val);
          if (mp !== undefined) rowObj.manualPrice = mp;
          break;
        }
        default:
          break;
      }
    }

    if (!rowObj.name) continue;
    // Skip summary/footer rows that commonly appear at the bottom of Excel sheets
    if (/^(total|grand total|average|notes?:|prepared by)/i.test(rowObj.name)) continue;

    if (!rowObj.masterSection && activeSection) {
      rowObj.masterSection = activeSection;
    }

    parsed.push(rowObj);
  }

  return { rows: parsed, detectedColumns };
}

function parseJsonMasterItems(text: string): {
  rows: ParsedMasterRow[];
  detectedColumns: string[];
} {
  const raw = JSON.parse(text) as unknown;
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null && Array.isArray((raw as { catalog?: unknown[] }).catalog)
      ? (raw as { catalog: unknown[] }).catalog
      : typeof raw === 'object' && raw !== null && Array.isArray((raw as { items?: unknown[] }).items)
        ? (raw as { items: unknown[] }).items
        : [];

  const rows: ParsedMasterRow[] = [];
  list.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const name = String(obj.name ?? obj.itemDescription ?? obj.description ?? '').trim().slice(0, 160);
    if (!name) return;
    const masterSection =
      resolveSectionId(obj.masterSection ?? obj.section) ?? resolveSectionId(obj.category);
    rows.push({
      rowIndex: idx + 1,
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      name,
      masterSection,
      category: resolveCategory(obj.category),
      unitLabel: typeof obj.unitLabel === 'string' ? obj.unitLabel.trim().slice(0, 24) : undefined,
      blankCost: parseOptionalNumber(obj.blankCost),
      cost: parseOptionalNumber(obj.cost ?? obj.totalUnitCost),
      directRetail: parseOptionalNumber(obj.directRetail),
      directMinFloor: parseOptionalNumber(obj.directMinFloor),
      resellerBuy1_9: parseOptionalNumber(obj.resellerBuy1_9),
      resellerBuy10_50: parseOptionalNumber(obj.resellerBuy10_50),
      resellerBuy51Plus: parseOptionalNumber(obj.resellerBuy51Plus),
      resellerMinFloor: parseOptionalNumber(obj.resellerMinFloor),
      mandatoryMsrp: parseOptionalNumber(obj.mandatoryMsrp),
      stockQty:
        parseOptionalNumber(obj.stockQty) !== undefined
          ? Math.round(parseOptionalNumber(obj.stockQty)!)
          : undefined,
      lowStockThreshold:
        parseOptionalNumber(obj.lowStockThreshold) !== undefined
          ? Math.round(parseOptionalNumber(obj.lowStockThreshold)!)
          : undefined,
      manualPrice:
        obj.manualPrice === null ? null : parseOptionalNumber(obj.manualPrice),
    });
  });

  return {
    rows,
    detectedColumns: ['JSON Item Fields'],
  };
}

export function parseWorkbookSheet(
  buffer: ArrayBuffer,
  fileName: string,
  preferredSheet?: string
): ParsedMasterWorkbook {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('The uploaded spreadsheet has no readable sheets.');
  }
  const selectedSheet =
    preferredSheet && sheetNames.includes(preferredSheet) ? preferredSheet : sheetNames[0];
  const sheet = wb.Sheets[selectedSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  const { rows, detectedColumns } = parseMatrixRows(matrix);
  const ext = fileName.toLowerCase().split('.').pop() || '';
  return {
    fileName,
    fileType: ext === 'csv' || ext === 'tsv' ? 'csv' : 'excel',
    sheetNames,
    selectedSheet,
    rows,
    detectedColumns,
    rawBuffer: buffer,
  };
}

export async function parseMasterPricingFile(
  file: File,
  preferredSheet?: string
): Promise<ParsedMasterWorkbook> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const { rows, detectedColumns } = parseJsonMasterItems(text);
    return {
      fileName: file.name,
      fileType: 'json',
      sheetNames: ['JSON'],
      selectedSheet: 'JSON',
      rows,
      detectedColumns,
    };
  }

  const buffer = await file.arrayBuffer();
  return parseWorkbookSheet(buffer, file.name, preferredSheet);
}

function makeSafeImportId(name: string, index: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  const rand = Math.random().toString(36).slice(2, 6);
  return `mst-${slug || 'item'}-${index}-${rand}`.slice(0, 120);
}

function numbersDiffer(a: number | undefined, b: number | undefined): boolean {
  return Math.abs((a ?? 0) - (b ?? 0)) > 0.004;
}

export function buildMasterImportPlan(
  rows: ParsedMasterRow[],
  catalog: CatalogItem[],
  options: MasterImportOptions
): MasterImportPlanRow[] {
  const byId = new Map<string, CatalogItem>();
  const byNormName = new Map<string, CatalogItem>();
  const bySku = new Map<string, CatalogItem | 'ambiguous'>();

  for (const item of catalog) {
    byId.set(item.id, item);
    byNormName.set(normalizeName(item.name), item);
    const sku = extractLeadingSku(item.name);
    if (sku) {
      bySku.set(sku, bySku.has(sku) ? 'ambiguous' : item);
    }
  }

  const plan: MasterImportPlanRow[] = [];
  const usedIds = new Set<string>(catalog.map((c) => c.id));

  rows.forEach((row, idx) => {
    let existing: CatalogItem | undefined;
    if (row.id && byId.has(row.id)) {
      existing = byId.get(row.id);
    } else {
      const normName = normalizeName(row.name);
      existing = byNormName.get(normName);
      if (!existing) {
        const sku = extractLeadingSku(row.name);
        if (sku) {
          const skuMatch = bySku.get(sku);
          if (skuMatch && skuMatch !== 'ambiguous') {
            existing = skuMatch;
          }
        }
      }
    }

    if (existing) {
      const changedFields: string[] = [];
      const next: CatalogItem = { ...existing };

      if (row.name && row.name !== existing.name) {
        next.name = row.name;
        changedFields.push('Name');
      }

      const targetSection = row.masterSection ?? existing.masterSection ?? options.defaultSection;
      if (row.masterSection && row.masterSection !== existing.masterSection) {
        next.masterSection = targetSection;
        changedFields.push('Section');
      } else if (!existing.masterSection) {
        next.masterSection = targetSection;
        changedFields.push('Section');
      }

      if (row.category && row.category !== existing.category) {
        next.category = row.category;
        changedFields.push('Category');
      } else if (row.masterSection && row.masterSection !== existing.masterSection) {
        next.category = SECTION_TO_CATEGORY_MAP[row.masterSection] ?? next.category;
      }

      if (row.unitLabel && row.unitLabel !== existing.unitLabel) {
        next.unitLabel = row.unitLabel;
        changedFields.push('Unit');
      }

      const applyNum = (
        field:
          | 'blankCost'
          | 'cost'
          | 'directRetail'
          | 'directMinFloor'
          | 'resellerBuy1_9'
          | 'resellerBuy10_50'
          | 'resellerBuy51Plus'
          | 'resellerMinFloor'
          | 'mandatoryMsrp'
          | 'stockQty'
          | 'lowStockThreshold',
        label: string
      ) => {
        const incoming = row[field];
        if (incoming === undefined) {
          if (!options.preserveBlankFields && field !== 'stockQty' && field !== 'lowStockThreshold') {
            if (numbersDiffer(existing[field], 0)) {
              next[field] = 0;
              changedFields.push(label);
            }
          }
          return;
        }
        if (numbersDiffer(existing[field], incoming)) {
          next[field] = incoming;
          changedFields.push(label);
        }
      };

      applyNum('blankCost', 'Blank Cost');
      applyNum('cost', 'Unit Cost');
      applyNum('directRetail', 'Direct Retail');
      applyNum('directMinFloor', 'Direct Floor');
      applyNum('resellerBuy1_9', 'Reseller 1-9');
      applyNum('resellerBuy10_50', 'Reseller 10-50');
      applyNum('resellerBuy51Plus', 'Reseller 51+');
      applyNum('resellerMinFloor', 'Reseller Floor');
      applyNum('mandatoryMsrp', 'MSRP');
      applyNum('stockQty', 'Stock');
      applyNum('lowStockThreshold', 'Low Stock');

      if (row.manualPrice !== undefined && row.manualPrice !== existing.manualPrice) {
        next.manualPrice = row.manualPrice;
        changedFields.push('Manual Price');
      }

      if (!options.updateExisting) {
        plan.push({
          action: 'skip',
          existingItem: existing,
          row,
          mergedItem: existing,
          changedFields,
        });
      } else if (changedFields.length === 0) {
        plan.push({
          action: 'unchanged',
          existingItem: existing,
          row,
          mergedItem: existing,
          changedFields: [],
        });
      } else {
        plan.push({
          action: 'update',
          existingItem: existing,
          row,
          mergedItem: next,
          changedFields,
        });
      }
      return;
    }

    // New item
    const section = row.masterSection ?? options.defaultSection;
    const blankCost = row.blankCost ?? row.cost ?? 0;
    const totalCost = row.cost ?? row.blankCost ?? 0;
    const sanitizedIncomingId =
      row.id && /^[a-zA-Z0-9_-]{1,128}$/.test(row.id) && !usedIds.has(row.id)
        ? row.id
        : null;
    const newId = sanitizedIncomingId ?? makeSafeImportId(row.name, idx + 1);
    usedIds.add(newId);

    const newItem: CatalogItem = {
      id: newId,
      name: row.name,
      category: row.category ?? SECTION_TO_CATEGORY_MAP[section] ?? 'Custom',
      unitLabel: row.unitLabel || 'pc',
      cost: totalCost,
      blankCost,
      defaultQty: 0,
      manualPrice: row.manualPrice ?? null,
      stockQty: row.stockQty ?? 0,
      lowStockThreshold: row.lowStockThreshold ?? 10,
      soldCount: 0,
      isCustom: true,
      masterSection: section,
      directRetail: row.directRetail ?? 0,
      directMinFloor: row.directMinFloor ?? 0,
      resellerBuy1_9: row.resellerBuy1_9 ?? 0,
      resellerBuy10_50: row.resellerBuy10_50 ?? 0,
      resellerBuy51Plus: row.resellerBuy51Plus ?? 0,
      resellerMinFloor: row.resellerMinFloor ?? 0,
      mandatoryMsrp: row.mandatoryMsrp ?? 0,
    };

    plan.push({
      action: options.addNew ? 'add' : 'skip',
      row,
      mergedItem: newItem,
      changedFields: ['New Item'],
    });
  });

  return plan;
}

export function downloadMasterTemplateCsv(): void {
  const headers = [
    'Section',
    'Item Description',
    'Blank Cost (PHP)',
    'Total Unit Cost (PHP)',
    'Direct Retail 1-9 (PHP)',
    'Direct Min Floor (PHP)',
    'Reseller Buy 1-9 (PHP)',
    'Reseller Buy 10-50 (PHP)',
    'Reseller Buy 51+ (PHP)',
    'Reseller Min Floor (PHP)',
    'Mandatory MSRP (PHP)',
    'Stock Left',
  ];
  const sampleRows = [
    ['Mugs & Drinkware', 'BL-01 Standard White Mug 11oz', '42.00', '64.50', '150.00', '130.00', '125.00', '105.00', '95.00', '90.00', '180.00', '50'],
    ['Apparel & Caps', 'Sample Dry-Fit Shirt White XL', '95.00', '145.00', '320.00', '280.00', '250.00', '220.00', '195.00', '185.00', '350.00', '20'],
  ];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...sampleRows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Press_and_Pixel_Master_Import_Template_${getLocalDateISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
