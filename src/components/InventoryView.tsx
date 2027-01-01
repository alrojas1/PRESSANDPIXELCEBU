import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../data/defaultCatalog';
import {
  CatalogItem,
  PricingSettings,
  ProductCategory,
} from '../types/printshop';
import { formatPHP, getEffectiveUnitPrice } from '../utils/formatters';
import { usePersistedSectionState } from '../utils/storage';
import { NumericCostInput } from './NumericCostInput';

interface InventoryViewProps {
  catalog: CatalogItem[];
  pricing: PricingSettings;
  activeQuoteQuantities: Record<string, number>;
  alreadyDeductedMap: Record<string, number>;
  onAddInventoryItem: (item: CatalogItem) => void;
  onUpdateCatalogItem: (itemId: string, patch: Partial<CatalogItem>) => void;
  onRecordDirectSale: (itemId: string, qtySold: number) => void;
  onDeleteItem: (itemId: string) => void;
}

type StockStatusFilter = 'All' | 'Needs Restock' | 'In Stock' | 'Low Stock' | 'Out of Stock';

interface InventoryDraft extends Record<string, unknown> {
  searchQuery: string;
  stockFilter: StockStatusFilter;
  categoryFilter: 'All' | ProductCategory;
  newName: string;
  newCategory: ProductCategory;
  newCost: string;
  newPrice: string;
  newStock: string;
  newLowThreshold: string;
}

const DEFAULT_INVENTORY_DRAFT: InventoryDraft = {
  searchQuery: '',
  stockFilter: 'All',
  categoryFilter: 'All',
  newName: '',
  newCategory: 'Custom',
  newCost: '',
  newPrice: '',
  newStock: '25',
  newLowThreshold: '10',
};

export const InventoryView: React.FC<InventoryViewProps> = ({
  catalog,
  pricing,
  activeQuoteQuantities,
  alreadyDeductedMap,
  onAddInventoryItem,
  onUpdateCatalogItem,
  onRecordDirectSale,
  onDeleteItem,
}) => {
  const [draft, setDraft] = usePersistedSectionState<InventoryDraft>(
    'inventory',
    DEFAULT_INVENTORY_DRAFT
  );
  const {
    searchQuery,
    stockFilter,
    categoryFilter,
    newName,
    newCategory,
    newCost,
    newPrice,
    newStock,
    newLowThreshold,
  } = draft;

  const setSearchQuery = (val: string) =>
    setDraft((prev) => ({ ...prev, searchQuery: val }));
  const setStockFilter = (
    val: StockStatusFilter | ((prev: StockStatusFilter) => StockStatusFilter)
  ) =>
    setDraft((prev) => ({
      ...prev,
      stockFilter: typeof val === 'function' ? val(prev.stockFilter) : val,
    }));
  const setCategoryFilter = (val: 'All' | ProductCategory) =>
    setDraft((prev) => ({ ...prev, categoryFilter: val }));
  const setNewName = (val: string) => setDraft((prev) => ({ ...prev, newName: val }));
  const setNewCategory = (val: ProductCategory) =>
    setDraft((prev) => ({ ...prev, newCategory: val }));
  const setNewCost = (val: string) => setDraft((prev) => ({ ...prev, newCost: val }));
  const setNewPrice = (val: string) => setDraft((prev) => ({ ...prev, newPrice: val }));
  const setNewStock = (val: string) => setDraft((prev) => ({ ...prev, newStock: val }));
  const setNewLowThreshold = (val: string) =>
    setDraft((prev) => ({ ...prev, newLowThreshold: val }));

  const inventoryMetrics = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let totalSoldUnits = 0;
    let totalSoldRevenueEst = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const item of catalog) {
      const stock = Math.max(0, item.stockQty);
      const { unitPrice } = getEffectiveUnitPrice(item, 1, pricing);
      totalUnits += stock;
      totalCostValue += item.cost * stock;
      totalRetailValue += unitPrice * stock;
      totalSoldUnits += item.soldCount || 0;
      totalSoldRevenueEst += (item.soldCount || 0) * unitPrice;
      if (stock <= 0) {
        outOfStockCount += 1;
      } else if (stock <= item.lowStockThreshold) {
        lowStockCount += 1;
      }
    }

    return {
      totalSkus: catalog.length,
      totalUnits,
      totalCostValue,
      totalRetailValue,
      totalSoldUnits,
      totalSoldRevenueEst,
      lowStockCount,
      outOfStockCount,
      lowOrOutCount: lowStockCount + outOfStockCount,
    };
  }, [catalog, pricing]);

  const getStockStatus = (item: CatalogItem): 'In Stock' | 'Low Stock' | 'Out of Stock' => {
    if (item.stockQty <= 0) return 'Out of Stock';
    if (item.stockQty <= item.lowStockThreshold) return 'Low Stock';
    return 'In Stock';
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      const status = getStockStatus(item);
      if (stockFilter === 'Needs Restock') {
        if (item.stockQty > item.lowStockThreshold) return false;
      } else if (stockFilter !== 'All' && status !== stockFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, categoryFilter, stockFilter, searchQuery]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    const parsedCost = Math.max(0, Number(newCost) || 0);
    const parsedPrice = Number(newPrice);
    const hasManualPrice = newPrice.trim() !== '' && !Number.isNaN(parsedPrice) && parsedPrice >= 0;
    const parsedStock = Math.max(0, Math.round(Number(newStock) || 0));
    const parsedThreshold = Math.max(0, Math.round(Number(newLowThreshold) || 5));

    const item: CatalogItem = {
      id: `inv-${Date.now()}`,
      name: trimmed,
      category: newCategory,
      unitLabel: 'pc',
      cost: parsedCost,
      defaultQty: 0,
      manualPrice: hasManualPrice ? parsedPrice : null,
      stockQty: parsedStock,
      lowStockThreshold: parsedThreshold,
      soldCount: 0,
      isCustom: true,
    };

    onAddInventoryItem(item);
    setDraft((prev) => ({
      ...prev,
      newName: '',
      newCost: '',
      newPrice: '',
      newStock: '25',
      newLowThreshold: '10',
    }));
  };

  return (
    <div className="space-y-5">
      {/* 4-Column Inventory KPI Strip */}
      <section aria-label="Inventory summary metrics" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Total Stock on Hand</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {inventoryMetrics.totalUnits.toLocaleString('en-PH')} pcs
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Across {inventoryMetrics.totalSkus} tracked items
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Inventory Cost Value</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-800 tabular-nums">
            {formatPHP(inventoryMetrics.totalCostValue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Capital tied in blanks &amp; stock</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Retail Stock Value</div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {formatPHP(inventoryMetrics.totalRetailValue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Projected sales at retail rates</div>
        </div>

        <div
          className={`rounded-xl border p-4 transition-colors ${
            inventoryMetrics.outOfStockCount > 0
              ? 'border-red-200 bg-red-50/45'
              : inventoryMetrics.lowStockCount > 0
              ? 'border-amber-200 bg-amber-50/55'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">Units Sold &amp; Alerts</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums">
            {inventoryMetrics.totalSoldUnits.toLocaleString('en-PH')} sold
          </div>
          <div
            className={`mt-1 flex items-center gap-1.5 text-xs tabular-nums ${
              inventoryMetrics.outOfStockCount > 0
                ? 'font-semibold text-red-700'
                : inventoryMetrics.lowStockCount > 0
                ? 'font-semibold text-amber-800'
                : 'text-slate-500'
            }`}
          >
            {inventoryMetrics.lowOrOutCount > 0 ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {inventoryMetrics.lowStockCount} low stock · {inventoryMetrics.outOfStockCount} out of stock
                </span>
              </>
            ) : (
              <span>All stock levels healthy</span>
            )}
          </div>
        </div>
      </section>

      {/* Add New Inventory Item Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Add New Inventory Item</h2>
            <p className="text-xs text-slate-500">
              New items sync automatically with the Quote Calculator and deduct stock on every sale or saved order.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddSubmit}
          className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 lg:grid-cols-12 lg:items-end"
        >
          <label className="col-span-2 flex flex-col gap-1 lg:col-span-3">
            <span className="text-xs font-semibold text-slate-600">Item Name</span>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Sublimation Tumbler 20oz"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Category</span>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Unit Cost (₱)</span>
            <input
              type="number"
              min={0}
              step="any"
              value={newCost}
              onChange={(e) => setNewCost(e.target.value)}
              placeholder="0.00"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
            <span className="text-xs font-semibold text-slate-600">Price (₱)</span>
            <input
              type="number"
              min={0}
              step="1"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="Auto"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
            <span className="text-xs font-semibold text-slate-600">Stock</span>
            <input
              type="number"
              min={0}
              value={newStock}
              onChange={(e) => setNewStock(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
            <span className="text-xs font-semibold text-slate-600">Min Alert</span>
            <input
              type="number"
              min={0}
              value={newLowThreshold}
              onChange={(e) => setNewLowThreshold(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <div className="col-span-2 lg:col-span-2">
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              <PackagePlus className="h-4 w-4" />
              <span>Add to Inventory</span>
            </button>
          </div>
        </form>
      </section>

      {/* Low Stock Attention Strip */}
      {inventoryMetrics.lowOrOutCount > 0 && (
        <section
          role="status"
          aria-label="Low stock alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/75 px-4 py-3"
        >
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong className="font-semibold">
                {inventoryMetrics.lowOrOutCount}{' '}
                {inventoryMetrics.lowOrOutCount === 1 ? 'item is' : 'items are'} at or below the low-stock threshold
              </strong>{' '}
              — highlighted below for restocking.
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              setStockFilter((prev) => (prev === 'Needs Restock' ? 'All' : 'Needs Restock'))
            }
            className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {stockFilter === 'Needs Restock'
              ? 'Show All Items'
              : `Filter Needs Restock (${inventoryMetrics.lowOrOutCount})`}
          </button>
        </section>
      )}

      {/* Inventory Stock Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Live Stock &amp; Sales Inventory Ledger
            </h2>
            <p className="text-xs text-slate-500">
              Items at or below their minimum stock threshold are highlighted automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search inventory items"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item name..."
                className="w-52 rounded-lg border border-slate-200 bg-white py-1.5 pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear inventory search"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | ProductCategory)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="All">All Categories</option>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Stock Level Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter inventory by stock status"
          className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3"
        >
          {(['All', 'Needs Restock', 'In Stock', 'Low Stock', 'Out of Stock'] as const).map((tab) => {
            const count =
              tab === 'All'
                ? catalog.length
                : tab === 'Needs Restock'
                ? catalog.filter((item) => item.stockQty <= item.lowStockThreshold).length
                : catalog.filter((item) => getStockStatus(item) === tab).length;
            const active = stockFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStockFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {tab} ({count})
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <th className="py-2.5 pr-3 pl-2">Item &amp; Category</th>
                <th className="px-2 py-2.5 text-right">Cost (₱)</th>
                <th className="px-2 py-2.5 text-right">Selling Price (₱)</th>
                <th className="px-3 py-2.5 text-center">Stock On Hand</th>
                <th className="px-2 py-2.5 text-right">Total Sold</th>
                <th className="px-2 py-2.5 text-right">Stock Value</th>
                <th className="px-2 py-2.5">Status</th>
                <th className="py-2.5 pr-2 pl-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No inventory items match your current filter.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const status = getStockStatus(item);
                  const isOutOfStock = item.stockQty <= 0;
                  const isLowStock = item.stockQty > 0 && item.stockQty <= item.lowStockThreshold;
                  const isAtOrBelowThreshold = item.stockQty <= item.lowStockThreshold;

                  const { unitPrice, isManualPrice } = getEffectiveUnitPrice(item, 1, pricing);
                  const autoResult = getEffectiveUnitPrice(
                    { ...item, manualPrice: null },
                    1,
                    pricing
                  );
                  const stockCostVal = item.cost * item.stockQty;
                  const stockRetailVal = unitPrice * item.stockQty;

                  const draftQty = activeQuoteQuantities[item.id] || 0;
                  const alreadyDeducted = alreadyDeductedMap[item.id] || 0;
                  const pendingReserve = Math.max(0, draftQty - alreadyDeducted);

                  const rowBgClass = isOutOfStock
                    ? 'bg-red-50/75 hover:bg-red-50'
                    : isLowStock
                    ? 'bg-amber-50/75 hover:bg-amber-50'
                    : 'hover:bg-slate-50/70';

                  const stepperBorderClass = isOutOfStock
                    ? 'border-red-300 bg-white'
                    : isLowStock
                    ? 'border-amber-300 bg-white'
                    : 'border-slate-200 bg-white';

                  const stockTextClass = isOutOfStock
                    ? 'text-red-700'
                    : isLowStock
                    ? 'text-amber-800'
                    : 'text-slate-900';

                  return (
                    <tr
                      key={item.id}
                      data-low-stock={isAtOrBelowThreshold ? 'true' : 'false'}
                      className={`transition-colors ${rowBgClass}`}
                    >
                      <td className="py-3 pr-3 pl-2">
                        <div className="flex items-center gap-1.5">
                          {isAtOrBelowThreshold && (
                            <AlertTriangle
                              aria-label={isOutOfStock ? 'Out of stock warning' : 'Low stock warning'}
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isOutOfStock ? 'text-red-600' : 'text-amber-600'
                              }`}
                            />
                          )}
                          <input
                            type="text"
                            aria-label={`${item.name} item name`}
                            value={item.name}
                            onChange={(e) =>
                              onUpdateCatalogItem(item.id, { name: e.target.value })
                            }
                            className="w-full min-w-[160px] rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:border-slate-200 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none"
                          />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500 pl-1.5">
                          <select
                            aria-label={`${item.name} category`}
                            value={item.category}
                            onChange={(e) => {
                              const nextCat = e.target.value as ProductCategory;
                              const nextSection =
                                nextCat === 'Mugs'
                                  ? 'mugs_drinkware'
                                  : nextCat === 'Apparel'
                                  ? 'apparel_caps'
                                  : nextCat === 'Awards & Decor'
                                  ? item.masterSection === 'glass_plaques'
                                    ? 'glass_plaques'
                                    : 'cardboard_ceramics_metal'
                                  : 'accessories_textiles';
                              onUpdateCatalogItem(item.id, {
                                category: nextCat,
                                masterSection: nextSection,
                              });
                            }}
                            className="rounded border border-transparent bg-transparent py-0.5 text-xs text-slate-600 hover:border-slate-200 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none cursor-pointer"
                          >
                            {PRODUCT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          {isAtOrBelowThreshold && (
                            <span
                              className={`font-medium tabular-nums ${
                                isOutOfStock ? 'text-red-700' : 'text-amber-800'
                              }`}
                            >
                              · {isOutOfStock ? 'Restock urgently' : `At/below min (${item.lowStockThreshold})`}
                            </span>
                          )}
                          {pendingReserve > 0 && (
                            <span className="font-medium text-blue-700 tabular-nums">
                              · {pendingReserve} queued in active quote
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-2 py-3 text-right">
                        <NumericCostInput
                          value={item.cost}
                          allowZero={Boolean(item.isCustom)}
                          ariaLabel={`${item.name} cost`}
                          onCommit={(nextCost) =>
                            onUpdateCatalogItem(item.id, { cost: nextCost })
                          }
                          className="w-24 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums focus:border-blue-600 focus:outline-none"
                        />
                      </td>

                      <td className="px-2 py-3 text-right">
                        <div className="flex flex-col items-end gap-0.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${item.name} selling price`}
                            value={unitPrice}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (raw === '') {
                                onUpdateCatalogItem(item.id, { manualPrice: null });
                              } else {
                                onUpdateCatalogItem(item.id, {
                                  manualPrice: Math.max(0, Number(raw) || 0),
                                });
                              }
                            }}
                            className="w-24 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                          {isManualPrice ? (
                            <button
                              type="button"
                              onClick={() => onUpdateCatalogItem(item.id, { manualPrice: null })}
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-violet-700 hover:underline cursor-pointer"
                              title={`Revert to auto price (${formatPHP(autoResult.unitPrice)})`}
                            >
                              <RotateCcw className="h-2.5 w-2.5" />
                              <span>Custom · Reset</span>
                            </button>
                          ) : item.priceTiers && item.priceTiers.length > 0 ? (
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              Tiered (₱{Math.min(...item.priceTiers.map((t) => t.unitPrice))}–₱
                              {Math.max(...item.priceTiers.map((t) => t.unitPrice))})
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {autoResult.tierLabel === 'Retail'
                                ? `Auto (${pricing.retailMarkup}%)`
                                : autoResult.tierLabel}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center justify-center gap-1.5">
                            <div
                              className={`flex items-center overflow-hidden rounded-md border ${stepperBorderClass}`}
                            >
                              <button
                                type="button"
                                aria-label={`Decrease stock for ${item.name}`}
                                onClick={() =>
                                  onUpdateCatalogItem(item.id, {
                                    stockQty: Math.max(0, item.stockQty - 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                aria-label={`${item.name} stock quantity`}
                                value={item.stockQty}
                                onChange={(e) =>
                                  onUpdateCatalogItem(item.id, {
                                    stockQty: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                  })
                                }
                                className={`h-7 w-14 border-x border-slate-200 text-center font-mono text-xs font-bold tabular-nums focus:outline-none ${stockTextClass}`}
                              />
                              <button
                                type="button"
                                aria-label={`Increase stock for ${item.name}`}
                                onClick={() =>
                                  onUpdateCatalogItem(item.id, { stockQty: item.stockQty + 1 })
                                }
                                className="flex h-7 w-7 items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <button
                              type="button"
                              title="Restock +10 units"
                              onClick={() =>
                                onUpdateCatalogItem(item.id, { stockQty: item.stockQty + 10 })
                              }
                              className="rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              +10
                            </button>
                          </div>

                          <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <span>Min alert:</span>
                            <input
                              type="number"
                              min={0}
                              aria-label={`${item.name} low stock threshold`}
                              value={item.lowStockThreshold}
                              onChange={(e) =>
                                onUpdateCatalogItem(item.id, {
                                  lowStockThreshold: Math.max(
                                    0,
                                    Math.round(Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 text-center font-mono text-[11px] font-semibold text-slate-700 tabular-nums focus:border-blue-600 focus:outline-none"
                            />
                          </label>
                        </div>
                      </td>

                      <td className="px-2 py-3 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                        {item.soldCount || 0} pcs
                      </td>

                      <td className="px-2 py-3 text-right">
                        <div className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {formatPHP(stockRetailVal)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          Cost: {formatPHP(stockCostVal)}
                        </div>
                      </td>

                      <td className="px-2 py-3">
                        {status === 'Out of Stock' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-700 whitespace-nowrap">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>Out of Stock</span>
                          </span>
                        ) : status === 'Low Stock' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 whitespace-nowrap">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span className="tabular-nums">Low Stock (≤ {item.lowStockThreshold})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>In Stock</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 pr-2 pl-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={item.stockQty <= 0}
                            onClick={() => onRecordDirectSale(item.id, 1)}
                            title="Record 1 direct sale (deducts 1 from stock & adds to sold count)"
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                          >
                            <ShoppingBag className="h-3 w-3" />
                            <span>Sell 1</span>
                          </button>

                          <button
                            type="button"
                            title={`Remove ${item.name}`}
                            aria-label={`Remove ${item.name}`}
                            onClick={() => onDeleteItem(item.id)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
