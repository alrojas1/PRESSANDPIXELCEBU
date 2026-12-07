import React, { useMemo } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Unlock,
  X,
} from 'lucide-react';
import { MASTER_COST_ASSUMPTIONS, MASTER_SECTIONS } from '../data/masterPricingData';
import { CatalogItem, MasterSectionId } from '../types/printshop';
import { formatPHP, getLocalDateISO } from '../utils/formatters';
import { usePersistedSectionState } from '../utils/storage';

interface MasterPricingViewProps {
  catalog: CatalogItem[];
  activeQuoteQuantities: Record<string, number>;
  onUpdateCatalogItem: (itemId: string, patch: Partial<CatalogItem>) => void;
  onAddToQuote: (itemId: string) => void;
  onSyncAllMasterRates: () => void;
}

type MasterFilterSection = 'All' | MasterSectionId | 'FloorAlerts';

interface MasterDraft extends Record<string, unknown> {
  searchQuery: string;
  sectionFilter: MasterFilterSection;
  showMargins: boolean;
  editUnlocked: boolean;
}

const DEFAULT_MASTER_DRAFT: MasterDraft = {
  searchQuery: '',
  sectionFilter: 'All',
  showMargins: true,
  editUnlocked: false,
};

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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MasterPricingView: React.FC<MasterPricingViewProps> = ({
  catalog,
  activeQuoteQuantities,
  onUpdateCatalogItem,
  onAddToQuote,
  onSyncAllMasterRates,
}) => {
  const [draft, setDraft] = usePersistedSectionState<MasterDraft>('master', DEFAULT_MASTER_DRAFT);
  const { searchQuery, sectionFilter, showMargins, editUnlocked } = draft;

  const setSearchQuery = (val: string) =>
    setDraft((prev) => ({ ...prev, searchQuery: val }));
  const setSectionFilter = (val: MasterFilterSection) =>
    setDraft((prev) => ({ ...prev, sectionFilter: val }));
  const setShowMargins = (val: boolean) =>
    setDraft((prev) => ({ ...prev, showMargins: val }));
  const setEditUnlocked = (val: boolean) =>
    setDraft((prev) => ({ ...prev, editUnlocked: val }));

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
    return (
      <input
        type="number"
        min={0}
        step="any"
        aria-label={`${item.name} ${field}`}
        value={safeVal}
        onChange={(e) => {
          const parsed = Math.max(0, Number(e.target.value) || 0);
          onUpdateCatalogItem(item.id, { [field]: parsed });
        }}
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
              onClick={onSyncAllMasterRates}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync v13 Master Rates</span>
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
                              <button
                                type="button"
                                onClick={() => onAddToQuote(item.id)}
                                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                <span>{qtyInQuote > 0 ? `Added (${qtyInQuote})` : 'Quote'}</span>
                              </button>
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
    </div>
  );
};
