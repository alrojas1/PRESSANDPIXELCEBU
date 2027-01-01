import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../data/defaultCatalog';
import { MASTER_COST_ASSUMPTIONS, MASTER_SECTIONS } from '../data/masterPricingData';
import { CatalogItem, MasterSectionId, ProductCategory } from '../types/printshop';
import { formatPHP, getLocalDateISO } from '../utils/formatters';
import { usePersistedSectionState } from '../utils/storage';
import { MasterImportModal } from './MasterImportModal';
import { NumericCostInput } from './NumericCostInput';

interface MasterPricingViewProps {
  catalog: CatalogItem[];
  activeQuoteQuantities: Record<string, number>;
  onAddMasterItem: (item: CatalogItem) => void;
  onImportMasterItems: (
    itemsToSave: CatalogItem[],
    summary: { updatedCount: number; addedCount: number; fileName: string }
  ) => void;
  onUpdateCatalogItem: (itemId: string, patch: Partial<CatalogItem>) => void;
  onDeleteCatalogItem: (itemId: string) => void;
  onAddToQuote: (itemId: string) => void;
  onSyncAllMasterRates: () => void;
  onAutoCategorize: () => void;
}

type MasterFilterSection = 'All' | MasterSectionId | 'FloorAlerts';

interface MasterDraft extends Record<string, unknown> {
  searchQuery: string;
  sectionFilter: MasterFilterSection;
  showMargins: boolean;
  editUnlocked: boolean;
  showAddForm: boolean;
  newSection: MasterSectionId;
  newCategory?: ProductCategory;
  newName: string;
  newBlankCost: string;
  newTotalCost: string;
  newDirectRetail: string;
  newDirectMinFloor: string;
  newReseller1_9: string;
  newReseller10_50: string;
  newReseller51Plus: string;
  newResellerMinFloor: string;
  newMandatoryMsrp: string;
  newStockQty: string;
}

const DEFAULT_MASTER_DRAFT: MasterDraft = {
  searchQuery: '',
  sectionFilter: 'All',
  showMargins: true,
  editUnlocked: false,
  showAddForm: false,
  newSection: 'mugs_drinkware',
  newCategory: 'Mugs',
  newName: '',
  newBlankCost: '',
  newTotalCost: '',
  newDirectRetail: '',
  newDirectMinFloor: '',
  newReseller1_9: '',
  newReseller10_50: '',
  newReseller51Plus: '',
  newResellerMinFloor: '',
  newMandatoryMsrp: '',
  newStockQty: '25',
};

const SECTION_TO_CATEGORY: Record<MasterSectionId, ProductCategory> = {
  mugs_drinkware: 'Mugs',
  apparel_caps: 'Apparel',
  accessories_textiles: 'Desk & Gifts',
  cardboard_ceramics_metal: 'Awards & Decor',
  glass_plaques: 'Awards & Decor',
};

function categoryToSection(
  category: ProductCategory,
  current?: MasterSectionId
): MasterSectionId {
  if (category === 'Mugs') return 'mugs_drinkware';
  if (category === 'Apparel') return 'apparel_caps';
  if (category === 'Awards & Decor') {
    return current === 'glass_plaques' ? 'glass_plaques' : 'cardboard_ceramics_metal';
  }
  return 'accessories_textiles';
}

function exportMasterPricingToCSV(items: CatalogItem[]) {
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
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const sectionTitles = new Map(MASTER_SECTIONS.map((s) => [s.id, s.shortTitle]));

  const lines = [
    headers.map(esc).join(','),
    ...items.map((item) =>
      [
        item.masterSection ? sectionTitles.get(item.masterSection) ?? item.category : item.category,
        item.name,
        (item.blankCost ?? item.cost).toFixed(2),
        item.cost.toFixed(2),
        (item.directRetail ?? 0).toFixed(2),
        (item.directMinFloor ?? 0).toFixed(2),
        (item.resellerBuy1_9 ?? 0).toFixed(2),
        (item.resellerBuy10_50 ?? 0).toFixed(2),
        (item.resellerBuy51Plus ?? 0).toFixed(2),
        (item.resellerMinFloor ?? 0).toFixed(2),
        (item.mandatoryMsrp ?? 0).toFixed(2),
        item.stockQty,
      ]
        .map(esc)
        .join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Press_and_Pixel_Master_Pricing_v13_${getLocalDateISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const MasterPricingView: React.FC<MasterPricingViewProps> = ({
  catalog,
  activeQuoteQuantities,
  onAddMasterItem,
  onImportMasterItems,
  onUpdateCatalogItem,
  onDeleteCatalogItem,
  onAddToQuote,
  onSyncAllMasterRates,
  onAutoCategorize,
}) => {
  const [draft, setDraft] = usePersistedSectionState<MasterDraft>('master', DEFAULT_MASTER_DRAFT);
  const [showImportModal, setShowImportModal] = useState(false);
  const { searchQuery, sectionFilter, showMargins, editUnlocked } = draft;
  const showAddForm = Boolean(draft.showAddForm);

  const setSearchQuery = (val: string) =>
    setDraft((prev) => ({ ...prev, searchQuery: val }));
  const setSectionFilter = (val: MasterFilterSection) =>
    setDraft((prev) => ({ ...prev, sectionFilter: val }));
  const setShowMargins = (val: boolean) =>
    setDraft((prev) => ({ ...prev, showMargins: val }));
  const setEditUnlocked = (val: boolean) =>
    setDraft((prev) => ({ ...prev, editUnlocked: val }));
  const setShowAddForm = (val: boolean) =>
    setDraft((prev) => ({ ...prev, showAddForm: val }));

  const handleAddMasterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = (draft.newName || '').trim();
    if (!trimmedName) return;
    const section = draft.newSection || 'mugs_drinkware';
    const blankCost = Math.max(0, Number(draft.newBlankCost) || 0);
    const totalCost = Math.max(0, Number(draft.newTotalCost) || blankCost);
    const directRetail = Math.max(0, Number(draft.newDirectRetail) || 0);
    const directMinFloor = Math.max(0, Number(draft.newDirectMinFloor) || 0);
    const resellerBuy1_9 = Math.max(0, Number(draft.newReseller1_9) || 0);
    const resellerBuy10_50 = Math.max(0, Number(draft.newReseller10_50) || 0);
    const resellerBuy51Plus = Math.max(0, Number(draft.newReseller51Plus) || 0);
    const resellerMinFloor = Math.max(0, Number(draft.newResellerMinFloor) || 0);
    const mandatoryMsrp = Math.max(0, Number(draft.newMandatoryMsrp) || 0);
    const stockQty = Math.max(0, Math.round(Number(draft.newStockQty) || 0));

    const newItem: CatalogItem = {
      id: `mst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      category: draft.newCategory || SECTION_TO_CATEGORY[section] || 'Custom',
      unitLabel: 'pc',
      cost: totalCost,
      blankCost,
      defaultQty: 0,
      manualPrice: null,
      stockQty,
      lowStockThreshold: 10,
      soldCount: 0,
      isCustom: true,
      masterSection: section,
      directRetail,
      directMinFloor,
      resellerBuy1_9,
      resellerBuy10_50,
      resellerBuy51Plus,
      resellerMinFloor,
      mandatoryMsrp,
    };

    onAddMasterItem(newItem);
    setDraft((prev) => ({
      ...prev,
      showAddForm: false,
      newName: '',
      newBlankCost: '',
      newTotalCost: '',
      newDirectRetail: '',
      newDirectMinFloor: '',
      newReseller1_9: '',
      newReseller10_50: '',
      newReseller51Plus: '',
      newResellerMinFloor: '',
      newMandatoryMsrp: '',
      newStockQty: '25',
    }));
  };

  const masterItems = useMemo(() => {
    const validSections = new Set(MASTER_SECTIONS.map((s) => s.id));
    return catalog.filter(
      (item) => item.masterSection !== undefined && validSections.has(item.masterSection)
    );
  }, [catalog]);

  const floorAlerts = useMemo(
    () =>
      masterItems.filter(
        (item) =>
          typeof item.directRetail === 'number' &&
          typeof item.directMinFloor === 'number' &&
          item.directRetail < item.directMinFloor
      ),
    [masterItems]
  );

  const metrics = useMemo(() => {
    let directMarginSum = 0;
    let reseller51MarginSum = 0;
    let directCount = 0;
    let resellerCount = 0;

    for (const item of masterItems) {
      if (typeof item.directRetail === 'number' && item.directRetail > 0) {
        directMarginSum += ((item.directRetail - item.cost) / item.directRetail) * 100;
        directCount += 1;
      }
      if (typeof item.resellerBuy51Plus === 'number' && item.resellerBuy51Plus > 0) {
        reseller51MarginSum +=
          ((item.resellerBuy51Plus - item.cost) / item.resellerBuy51Plus) * 100;
        resellerCount += 1;
      }
    }

    return {
      totalItems: masterItems.length,
      avgDirectMarginPct: directCount > 0 ? directMarginSum / directCount : 0,
      avgReseller51MarginPct: resellerCount > 0 ? reseller51MarginSum / resellerCount : 0,
      floorAlertCount: floorAlerts.length,
    };
  }, [masterItems, floorAlerts]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return masterItems.filter((item) => {
      if (sectionFilter === 'FloorAlerts') {
        const isAlert =
          typeof item.directRetail === 'number' &&
          typeof item.directMinFloor === 'number' &&
          item.directRetail < item.directMinFloor;
        if (!isAlert) return false;
      } else if (sectionFilter !== 'All' && item.masterSection !== sectionFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [masterItems, sectionFilter, searchQuery]);

  const groupedSections = useMemo(() => {
    return MASTER_SECTIONS.map((sec) => ({
      section: sec,
      items: filteredItems.filter((item) => item.masterSection === sec.id),
    })).filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const renderNumberCell = (
    item: CatalogItem,
    field:
      | 'blankCost'
      | 'cost'
      | 'directRetail'
      | 'directMinFloor'
      | 'resellerBuy1_9'
      | 'resellerBuy10_50'
      | 'resellerBuy51Plus'
      | 'resellerMinFloor'
      | 'mandatoryMsrp',
    value: number | undefined,
    extraClass = 'text-slate-800'
  ) => {
    const safeVal = value ?? 0;
    if (!editUnlocked) {
      return <span className={`font-mono text-xs tabular-nums ${extraClass}`}>{formatPHP(safeVal)}</span>;
    }
    const clearsManualPrice =
      field === 'directRetail' ||
      field === 'resellerBuy1_9' ||
      field === 'resellerBuy10_50' ||
      field === 'resellerBuy51Plus';
    return (
      <NumericCostInput
        value={safeVal}
        allowZero={false}
        ariaLabel={`${item.name} ${field}`}
        onCommit={(parsed) =>
          onUpdateCatalogItem(item.id, {
            [field]: parsed,
            ...(clearsManualPrice ? { manualPrice: null } : {}),
          })
        }
        className="w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
      />
    );
  };

  return (
    <div className="space-y-5">
      {/* Overhead & Buffer Assumptions Strip (matching Owner Master Copy header) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-lg font-extrabold tracking-tight text-red-700 uppercase">
                Complete Internal Master Costing &amp; Pricing Reference (v13 Sync)
              </h2>
              <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-red-700 uppercase">
                Owner Master Copy
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Official studio baseline for blank costs, consumable overhead, direct floors, reseller tiers (1–9, 10–50, 51+), and mandatory MSRP.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{showAddForm ? 'Close Add Form' : 'Add Master Item'}</span>
            </button>

            <button
              type="button"
              onClick={() => setEditUnlocked(!editUnlocked)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                editUnlocked
                  ? 'border-blue-600 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {editUnlocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              <span>{editUnlocked ? 'Editing Unlocked' : 'Unlock Rate Edits'}</span>
            </button>

            <button
              type="button"
              onClick={onAutoCategorize}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 whitespace-nowrap cursor-pointer"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>Auto-Categorize</span>
            </button>

            <button
              type="button"
              onClick={onSyncAllMasterRates}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync v13 Master Rates</span>
            </button>

            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Price File</span>
            </button>

            <button
              type="button"
              onClick={() => exportMasterPricingToCSV(filteredItems)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Export Master (.csv)</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddMasterSubmit}
            className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4 lg:grid-cols-12"
          >
            <div className="col-span-2 lg:col-span-12 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                Add New Master Pricing Item (Auto-saved draft even offline)
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <label className="col-span-2 flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-slate-600">Section</span>
              <select
                value={draft.newSection || 'mugs_drinkware'}
                onChange={(e) => {
                  const sec = e.target.value as MasterSectionId;
                  setDraft((prev) => ({
                    ...prev,
                    newSection: sec,
                    newCategory: SECTION_TO_CATEGORY[sec],
                  }));
                }}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {MASTER_SECTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortTitle}
                  </option>
                ))}
              </select>
            </label>

            <label className="col-span-2 flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-slate-600">Tab Category</span>
              <select
                value={draft.newCategory || SECTION_TO_CATEGORY[draft.newSection || 'mugs_drinkware']}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    newCategory: e.target.value as ProductCategory,
                  }))
                }
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="col-span-2 flex flex-col gap-1 lg:col-span-4">
              <span className="text-[11px] font-semibold text-slate-600">Item Description</span>
              <input
                type="text"
                value={draft.newName || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, newName: e.target.value }))}
                placeholder="e.g. Sublimation Tumbler 20oz Matte"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-slate-600">Blank Cost (₱)</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newBlankCost || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, newBlankCost: e.target.value }))}
                placeholder="0.00"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-slate-600">Total Cost (₱)</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newTotalCost || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, newTotalCost: e.target.value }))}
                placeholder="0.00"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-slate-600">Direct Retail</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newDirectRetail || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, newDirectRetail: e.target.value }))}
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
              <span className="text-[11px] font-semibold text-slate-600">Direct Floor</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newDirectMinFloor || ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, newDirectMinFloor: e.target.value }))
                }
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
              <span className="text-[11px] font-semibold text-slate-600">Res. 1–9</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newReseller1_9 || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, newReseller1_9: e.target.value }))}
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
              <span className="text-[11px] font-semibold text-slate-600">Res. 10–50</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newReseller10_50 || ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, newReseller10_50: e.target.value }))
                }
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
              <span className="text-[11px] font-semibold text-slate-600">Res. 51+</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newReseller51Plus || ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, newReseller51Plus: e.target.value }))
                }
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
              <span className="text-[11px] font-semibold text-slate-600">Res. Floor</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newResellerMinFloor || ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, newResellerMinFloor: e.target.value }))
                }
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
              <span className="text-[11px] font-semibold text-slate-600">MSRP</span>
              <input
                type="number"
                min={0}
                step="any"
                value={draft.newMandatoryMsrp || ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, newMandatoryMsrp: e.target.value }))
                }
                placeholder="0"
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
              <span className="text-[11px] font-semibold text-slate-600">Stock</span>
              <input
                type="number"
                min={0}
                value={draft.newStockQty || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, newStockQty: e.target.value }))}
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <div className="col-span-2 flex items-end lg:col-span-2">
              <button
                type="submit"
                disabled={!(draft.newName || '').trim()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Save Item</span>
              </button>
            </div>
          </form>
        )}

        {/* Standard Production Overhead Strip */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-red-200 bg-red-50/60 px-4 py-2.5 text-xs font-semibold text-red-900 sm:grid-cols-3 lg:grid-cols-6 tabular-nums">
          <div>
            Ink: <span className="font-mono font-bold">₱{MASTER_COST_ASSUMPTIONS.inkPerUnit}/unit</span>
          </div>
          <div>
            Paper: <span className="font-mono font-bold">₱{MASTER_COST_ASSUMPTIONS.paperPerUnit}/unit</span>
          </div>
          <div>
            Elec: <span className="font-mono font-bold">₱{MASTER_COST_ASSUMPTIONS.elecPerUnit}/unit</span>
          </div>
          <div>
            Labor: <span className="font-mono font-bold">₱{MASTER_COST_ASSUMPTIONS.laborPerUnit}/unit</span>
          </div>
          <div>
            Pack: <span className="font-mono font-bold">₱{MASTER_COST_ASSUMPTIONS.packPerUnit}/unit</span>
          </div>
          <div>
            Drinkware Buffer:{' '}
            <span className="font-mono font-bold">+₱{MASTER_COST_ASSUMPTIONS.drinkwareBuffer.toFixed(2)}</span>
          </div>
        </div>
      </section>

      {/* 4-Column Summary KPIs */}
      <section aria-label="Master pricing overview metrics" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Tracked Master SKUs</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.totalItems} items
          </div>
          <div className="mt-1 text-xs text-slate-500">Across 5 sublimation product groups</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Avg Direct Retail Margin</div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {metrics.avgDirectMarginPct.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-slate-500">Direct Retail (1–9) vs Total Unit Cost</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Avg Reseller 51+ Margin</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums">
            {metrics.avgReseller51MarginPct.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-slate-500">High-volume wholesale tier margin</div>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            metrics.floorAlertCount > 0
              ? 'border-amber-300 bg-amber-50/70'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">Direct Floor Guard</div>
          <div
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              metrics.floorAlertCount > 0 ? 'text-amber-800' : 'text-emerald-600'
            }`}
          >
            {metrics.floorAlertCount} {metrics.floorAlertCount === 1 ? 'alert' : 'alerts'}
          </div>
          <div className="mt-1 text-xs text-amber-900">
            {metrics.floorAlertCount > 0
              ? 'Direct Retail is below Direct Min Floor'
              : 'All direct prices safely above floor'}
          </div>
        </div>
      </section>

      {/* Main Master Rate Sheet */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search master pricing table"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search item, SKU (e.g. BL-01, TY-1, SH-04, 11oz)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear master search"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={showMargins}
                onChange={(e) => setShowMargins(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-blue-700"
              />
              <span>Show Unit Profit</span>
            </label>

            <span className="text-xs font-medium text-slate-500 tabular-nums">
              Showing {filteredItems.length} of {masterItems.length} items
            </span>
          </div>
        </div>

        {/* Section Filter Tabs */}
        <div
          role="tablist"
          aria-label="Master catalog sections"
          className="mb-5 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionFilter === 'All'}
            onClick={() => setSectionFilter('All')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sectionFilter === 'All'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            All ({masterItems.length})
          </button>

          {MASTER_SECTIONS.map((sec) => {
            const count = masterItems.filter((i) => i.masterSection === sec.id).length;
            const active = sectionFilter === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSectionFilter(sec.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {sec.shortTitle} ({count})
              </button>
            );
          })}

          {metrics.floorAlertCount > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={sectionFilter === 'FloorAlerts'}
              onClick={() => setSectionFilter('FloorAlerts')}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sectionFilter === 'FloorAlerts'
                  ? 'bg-amber-700 text-white'
                  : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Floor Alerts ({metrics.floorAlertCount})</span>
            </button>
          )}
        </div>

        {groupedSections.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            No items match your search or section filter.
          </div>
        ) : (
          <div className="space-y-7">
            {groupedSections.map(({ section, items }) => (
              <div key={section.id}>
                <h3 className="mb-2 border-b-2 border-slate-800 pb-1.5 text-xs font-extrabold tracking-wide text-slate-900 uppercase sm:text-sm">
                  {section.title}
                </h3>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[1060px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-100 text-[10px] font-bold tracking-wider text-slate-700 uppercase">
                        <th className="px-3 py-2.5">Item Description</th>
                        <th className="px-2 py-2.5 text-right">Blank Cost</th>
                        <th className="px-2 py-2.5 text-right">Total Unit Cost</th>
                        <th className="px-2 py-2.5 text-right">Direct Retail (1–9)</th>
                        <th className="bg-amber-100/75 px-2 py-2.5 text-right text-amber-950">
                          Direct Min Floor
                        </th>
                        <th className="px-2 py-2.5 text-right">Reseller (1–9)</th>
                        <th className="px-2 py-2.5 text-right">Reseller (10–50)</th>
                        <th className="px-2 py-2.5 text-right">Reseller (51+)</th>
                        <th className="bg-amber-100/75 px-2 py-2.5 text-right text-amber-950">
                          Reseller Min Floor
                        </th>
                        <th className="bg-emerald-800 px-2.5 py-2.5 text-right text-white">
                          Mandatory MSRP
                        </th>
                        <th className="px-2.5 py-2.5 text-right">Quote</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200 text-xs">
                      {items.map((item) => {
                        const directRetail = item.directRetail ?? 0;
                        const directFloor = item.directMinFloor ?? 0;
                        const reseller51 = item.resellerBuy51Plus ?? 0;
                        const isDirectBelowFloor =
                          typeof item.directRetail === 'number' &&
                          typeof item.directMinFloor === 'number' &&
                          directRetail < directFloor;
                        const directProfit = directRetail - item.cost;
                        const reseller51Profit = reseller51 - item.cost;
                        const qtyInQuote = activeQuoteQuantities[item.id] || 0;

                        return (
                          <tr key={item.id} className="hover:bg-slate-50/80">
                            <td className="px-3 py-2.5">
                              {editUnlocked ? (
                                <div className="space-y-1">
                                  <input
                                    type="text"
                                    aria-label={`${item.name} description`}
                                    value={item.name}
                                    onChange={(e) =>
                                      onUpdateCatalogItem(item.id, { name: e.target.value })
                                    }
                                    className="w-full min-w-[180px] rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                                  />
                                  <div className="flex flex-wrap items-center gap-1">
                                    <select
                                      aria-label={`${item.name} section`}
                                      value={item.masterSection || 'mugs_drinkware'}
                                      onChange={(e) => {
                                        const sec = e.target.value as MasterSectionId;
                                        onUpdateCatalogItem(item.id, {
                                          masterSection: sec,
                                          category: SECTION_TO_CATEGORY[sec] ?? item.category,
                                        });
                                      }}
                                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 focus:border-blue-600 focus:outline-none"
                                    >
                                      {MASTER_SECTIONS.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.shortTitle}
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      aria-label={`${item.name} tab category`}
                                      value={item.category}
                                      onChange={(e) => {
                                        const nextCat = e.target.value as ProductCategory;
                                        onUpdateCatalogItem(item.id, {
                                          category: nextCat,
                                          masterSection: categoryToSection(nextCat, item.masterSection),
                                        });
                                      }}
                                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 focus:border-blue-600 focus:outline-none"
                                    >
                                      {PRODUCT_CATEGORIES.map((cat) => (
                                        <option key={cat} value={cat}>
                                          {cat}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="font-semibold text-slate-900">{item.name}</div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                                    <span>Stock: {item.stockQty} pcs</span>
                                    {isDirectBelowFloor && (
                                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                        <AlertTriangle className="h-3 w-3" />
                                        <span>Direct below floor</span>
                                      </span>
                                    )}
                                  </div>
                                </>
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              {renderNumberCell(item, 'blankCost', item.blankCost ?? item.cost, 'text-slate-600')}
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              {renderNumberCell(item, 'cost', item.cost, 'font-bold text-slate-900')}
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              <div className="flex flex-col items-end">
                                {renderNumberCell(
                                  item,
                                  'directRetail',
                                  item.directRetail,
                                  isDirectBelowFloor
                                    ? 'font-bold text-amber-800'
                                    : 'font-bold text-slate-900'
                                )}
                                {showMargins && directRetail > 0 && (
                                  <span
                                    className={`font-mono text-[10px] tabular-nums ${
                                      directProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                                    }`}
                                  >
                                    +{formatPHP(directProfit)}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="bg-amber-50/85 px-2 py-2.5 text-right">
                              {renderNumberCell(
                                item,
                                'directMinFloor',
                                item.directMinFloor,
                                'font-bold text-amber-950'
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              {renderNumberCell(
                                item,
                                'resellerBuy1_9',
                                item.resellerBuy1_9,
                                'text-slate-800'
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              {renderNumberCell(
                                item,
                                'resellerBuy10_50',
                                item.resellerBuy10_50,
                                'font-semibold text-blue-800'
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-right">
                              <div className="flex flex-col items-end">
                                {renderNumberCell(
                                  item,
                                  'resellerBuy51Plus',
                                  item.resellerBuy51Plus,
                                  'font-semibold text-blue-900'
                                )}
                                {showMargins && reseller51 > 0 && (
                                  <span
                                    className={`font-mono text-[10px] tabular-nums ${
                                      reseller51Profit >= 0 ? 'text-emerald-700' : 'text-red-600'
                                    }`}
                                  >
                                    +{formatPHP(reseller51Profit)}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="bg-amber-50/85 px-2 py-2.5 text-right">
                              {renderNumberCell(
                                item,
                                'resellerMinFloor',
                                item.resellerMinFloor,
                                'font-bold text-amber-950'
                              )}
                            </td>

                            <td className="bg-emerald-900 px-2.5 py-2.5 text-right">
                              {renderNumberCell(
                                item,
                                'mandatoryMsrp',
                                item.mandatoryMsrp,
                                'font-bold text-white'
                              )}
                            </td>

                            <td className="px-2.5 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onAddToQuote(item.id)}
                                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>{qtyInQuote > 0 ? `Added (${qtyInQuote})` : 'Quote'}</span>
                                </button>
                                {editUnlocked && (
                                  <button
                                    type="button"
                                    title={`Remove ${item.name}`}
                                    aria-label={`Remove ${item.name}`}
                                    onClick={() => onDeleteCatalogItem(item.id)}
                                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <MasterImportModal
        open={showImportModal}
        catalog={catalog}
        onClose={() => setShowImportModal(false)}
        onConfirmImport={onImportMasterItems}
      />
    </div>
  );
};
