import React, { useMemo } from 'react';
import { Minus, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../data/defaultCatalog';
import {
  CatalogItem,
  CustomerDetails,
  PricingSettings,
  ProductCategory,
  QuoteTotals,
  ShopProfile,
} from '../types/printshop';
import { formatPHP, getEffectiveUnitPrice, getItemFloorStatus } from '../utils/formatters';
import { usePersistedSectionState } from '../utils/storage';

interface QuoteCalculatorViewProps {
  shop: ShopProfile;
  onUpdateShop: (next: ShopProfile) => void;
  invoiceNumber: string;
  onChangeInvoiceNumber: (val: string) => void;
  customer: CustomerDetails;
  onChangeCustomer: (next: CustomerDetails) => void;
  pricing: PricingSettings;
  onChangePricing: (next: PricingSettings) => void;
  catalog: CatalogItem[];
  quantities: Record<string, number>;
  alreadyDeductedMap: Record<string, number>;
  onChangeQty: (itemId: string, qty: number) => void;
  onUpdateCatalogItem: (itemId: string, patch: Partial<CatalogItem>) => void;
  onAddCustomItem: (item: CatalogItem, initialQty: number) => void;
  onDeleteCustomItem: (itemId: string) => void;
  totals: QuoteTotals;
}

interface CalculatorDraft extends Record<string, unknown> {
  selectedCategory: 'All' | ProductCategory;
  searchQuery: string;
  showActiveOnly: boolean;
  customName: string;
  customCost: string;
  customPrice: string;
  customQty: string;
}

const DEFAULT_CALCULATOR_DRAFT: CalculatorDraft = {
  selectedCategory: 'All',
  searchQuery: '',
  showActiveOnly: false,
  customName: '',
  customCost: '',
  customPrice: '',
  customQty: '1',
};

export const QuoteCalculatorView: React.FC<QuoteCalculatorViewProps> = ({
  shop,
  onUpdateShop,
  invoiceNumber,
  onChangeInvoiceNumber,
  customer,
  onChangeCustomer,
  pricing,
  onChangePricing,
  catalog,
  quantities,
  alreadyDeductedMap,
  onChangeQty,
  onUpdateCatalogItem,
  onAddCustomItem,
  onDeleteCustomItem,
  totals,
}) => {
  const [draft, setDraft] = usePersistedSectionState<CalculatorDraft>(
    'calculator',
    DEFAULT_CALCULATOR_DRAFT
  );
  const {
    selectedCategory,
    searchQuery,
    showActiveOnly,
    customName,
    customCost,
    customPrice,
    customQty,
  } = draft;

  const setSelectedCategory = (val: 'All' | ProductCategory) =>
    setDraft((prev) => ({ ...prev, selectedCategory: val }));
  const setSearchQuery = (val: string) =>
    setDraft((prev) => ({ ...prev, searchQuery: val }));
  const setShowActiveOnly = (val: boolean | ((prev: boolean) => boolean)) =>
    setDraft((prev) => ({
      ...prev,
      showActiveOnly: typeof val === 'function' ? val(prev.showActiveOnly) : val,
    }));
  const setCustomName = (val: string) => setDraft((prev) => ({ ...prev, customName: val }));
  const setCustomCost = (val: string) => setDraft((prev) => ({ ...prev, customCost: val }));
  const setCustomPrice = (val: string) => setDraft((prev) => ({ ...prev, customPrice: val }));
  const setCustomQty = (val: string) => setDraft((prev) => ({ ...prev, customQty: val }));

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      const qty = quantities[item.id] || 0;
      if (showActiveOnly && qty <= 0) return false;
      if (q) {
        const hay = `${item.name} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, selectedCategory, searchQuery, showActiveOnly, quantities]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: 0 };
    for (const cat of PRODUCT_CATEGORIES) counts[cat] = 0;
    for (const item of catalog) {
      const qty = quantities[item.id] || 0;
      if (qty > 0) {
        counts.All += 1;
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
    }
    return counts;
  }, [catalog, quantities]);

  const handleCreateCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customName.trim();
    if (!trimmedName) return;

    const parsedCost = Math.max(0, Number(customCost) || 0);
    const parsedPrice = Number(customPrice);
    const parsedQty = Math.max(1, Math.round(Number(customQty) || 1));

    const newItem: CatalogItem = {
      id: `custom-${Date.now()}`,
      name: trimmedName,
      category: 'Custom',
      unitLabel: 'pc',
      cost: parsedCost,
      defaultQty: parsedQty,
      manualPrice: !Number.isNaN(parsedPrice) && customPrice.trim() !== '' && parsedPrice > 0 ? parsedPrice : null,
      stockQty: Math.max(parsedQty, 20),
      lowStockThreshold: 5,
      soldCount: 0,
      isCustom: true,
    };

    onAddCustomItem(newItem, parsedQty);
    setDraft((prev) => ({
      ...prev,
      customName: '',
      customCost: '',
      customPrice: '',
      customQty: '1',
    }));
  };

  const maxChartTotal = useMemo(
    () => Math.max(...totals.chartLines.map((l) => l.total), 1),
    [totals.chartLines]
  );

  const feeSubNotes: string[] = [];
  if (totals.layoutFee > 0) feeSubNotes.push(`${formatPHP(totals.layoutFee)} layout`);
  if (pricing.rushEnabled && totals.rushFeeAmount > 0) {
    feeSubNotes.push(`${formatPHP(totals.rushFeeAmount)} rush`);
  }

  return (
    <div className="space-y-5">
      {/* Customer & Invoice Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Customer &amp; Invoice Details</h2>
          <span className="text-xs text-slate-500">
            Auto-fills your PDF Invoice &amp; Excel Order Tracker
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Quote / Invoice #</span>
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => onChangeInvoiceNumber(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Customer Name</span>
            <input
              type="text"
              value={customer.name}
              onChange={(e) => onChangeCustomer({ ...customer, name: e.target.value })}
              placeholder="e.g. Juan Dela Cruz / BPO Team"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Contact / Messenger / Viber</span>
            <input
              type="text"
              value={customer.contact}
              onChange={(e) => onChangeCustomer({ ...customer, contact: e.target.value })}
              placeholder="e.g. 0917 555 0192"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Order Date</span>
            <input
              type="date"
              value={customer.orderDate}
              onChange={(e) => onChangeCustomer({ ...customer, orderDate: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Target Release Date</span>
            <input
              type="date"
              value={customer.dueDate}
              onChange={(e) => onChangeCustomer({ ...customer, dueDate: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Fulfillment Method</span>
            <select
              value={customer.deliveryMethod}
              onChange={(e) =>
                onChangeCustomer({
                  ...customer,
                  deliveryMethod: e.target.value as CustomerDetails['deliveryMethod'],
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="Pickup (Cebu Studio)">Pickup (Cebu Studio)</option>
              <option value="Lalamove / Maxim">Lalamove / Maxim</option>
              <option value="GrabExpress">GrabExpress</option>
              <option value="LBC / J&T Nationwide">LBC / J&amp;T Nationwide</option>
            </select>
          </label>
        </div>
      </section>

      {/* 4-Column KPI Summary Strip */}
      <section aria-label="Quote summary metrics" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Customer Quote</div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {formatPHP(totals.grandTotal)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {totals.totalUnits} pcs ({totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'})
            {feeSubNotes.length > 0 ? ` · Incl. ${feeSubNotes.join(' + ')}` : ''}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">
            {pricing.downpaymentPercent}% Downpayment
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-violet-700 tabular-nums">
            {formatPHP(totals.requiredDownpayment)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Balance: {formatPHP(totals.balanceDue)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Production Cost</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-800 tabular-nums">
            {formatPHP(totals.totalCost)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Blanks + consumables</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Net Profit</div>
          <div
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              totals.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
            }`}
          >
            {formatPHP(totals.netProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {totals.profitMarginPercent.toFixed(1)}% gross margin
          </div>
        </div>
      </section>

      {/* Markup, Bulk Discounts, Layout Fee & Rush Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pricing Tier Mode, Bulk Discounts, Layout &amp; Rush Fee
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {(pricing.customerType ?? 'direct') === 'reseller'
                ? 'Reseller Tiers active: uses Master Sheet 1–9, 10–50, and 51+ partner rates'
                : `Direct Client rates active · ${pricing.bulkDiscount10 ?? 15}% off at 10–49 pcs · ${pricing.bulkDiscount50 ?? 30}% off at 50+ pcs`}
            </span>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            {(
              [
                { id: 'direct', label: 'Direct Client' },
                { id: 'reseller', label: 'Reseller / Partner' },
              ] as const
            ).map((mode) => {
              const active = (pricing.customerType ?? 'direct') === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onChangePricing({ ...pricing, customerType: mode.id })}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-blue-800 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* Retail Markup */}
          <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Retail Markup (%)</span>
              <span className="font-mono text-slate-900 tabular-nums">{pricing.retailMarkup}%</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={250}
                step={5}
                value={pricing.retailMarkup}
                onChange={(e) =>
                  onChangePricing({
                    ...pricing,
                    retailMarkup: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="flex-1 accent-blue-700"
              />
              <input
                type="number"
                min={0}
                max={500}
                value={pricing.retailMarkup}
                onChange={(e) =>
                  onChangePricing({
                    ...pricing,
                    retailMarkup: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-sm font-semibold tabular-nums"
              />
            </div>
          </div>

          {/* Bulk Discount Tiers (10-49 pcs & 50+ pcs) */}
          <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Bulk Discounts Off Retail</span>
              <span className="font-mono text-blue-700 tabular-nums">
                -{pricing.bulkDiscount10 ?? 15}% / -{pricing.bulkDiscount50 ?? 30}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-500">10–49 pcs (%)</span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  step="1"
                  value={pricing.bulkDiscount10 ?? 15}
                  onChange={(e) =>
                    onChangePricing({
                      ...pricing,
                      bulkDiscount10: Math.min(90, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-sm font-semibold text-blue-700 tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-500">50+ pcs (%)</span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  step="1"
                  value={pricing.bulkDiscount50 ?? 30}
                  onChange={(e) =>
                    onChangePricing({
                      ...pricing,
                      bulkDiscount50: Math.min(90, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-sm font-semibold text-blue-700 tabular-nums"
                />
              </label>
            </div>
          </div>

          {/* Custom Layout Fee */}
          <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Custom Layout Fee (₱)</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {formatPHP(pricing.layoutFee)}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={2000}
                step={50}
                value={pricing.layoutFee}
                onChange={(e) =>
                  onChangePricing({
                    ...pricing,
                    layoutFee: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="flex-1 accent-blue-700"
              />
              <input
                type="number"
                min={0}
                step={50}
                value={pricing.layoutFee}
                onChange={(e) =>
                  onChangePricing({
                    ...pricing,
                    layoutFee: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-right font-mono text-sm font-semibold tabular-nums"
              />
            </div>
          </div>

          {/* Rush Order Fee Toggle */}
          <div
            className={`flex flex-col justify-between rounded-lg border p-3.5 transition-colors ${
              pricing.rushEnabled
                ? 'border-orange-300 bg-orange-50'
                : 'border-orange-200/80 bg-orange-50/40'
            }`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-orange-900">
                <input
                  type="checkbox"
                  checked={pricing.rushEnabled}
                  onChange={(e) =>
                    onChangePricing({ ...pricing, rushEnabled: e.target.checked })
                  }
                  className="h-4 w-4 cursor-pointer accent-orange-600"
                />
                <span>Rush Order Fee</span>
              </label>
              <span className="font-mono text-xs font-semibold text-orange-700 tabular-nums">
                {pricing.rushEnabled
                  ? `+${pricing.rushPercent}% (${formatPHP(totals.rushFeeAmount)})`
                  : 'OFF'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="range"
                min={5}
                max={100}
                step={5}
                disabled={!pricing.rushEnabled}
                value={pricing.rushPercent}
                onChange={(e) =>
                  onChangePricing({
                    ...pricing,
                    rushPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="flex-1 accent-orange-600 disabled:opacity-45"
              />
              <input
                type="number"
                min={0}
                max={100}
                disabled={!pricing.rushEnabled}
                value={pricing.rushPercent}
                onChange={(e) =>
                  onChangePricing({
                    ...pricing,
                    rushPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="w-20 rounded-md border border-orange-200 bg-white px-2 py-1.5 text-right font-mono text-sm font-semibold text-orange-900 tabular-nums disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Payment Details Card (GCash / Maya / Aldrin Rojas) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            Payment Details (Shown on PDF Invoice &amp; Copied Quote)
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={pricing.includePaymentInCopy}
              onChange={(e) =>
                onChangePricing({ ...pricing, includePaymentInCopy: e.target.checked })
              }
              className="h-4 w-4 cursor-pointer accent-blue-700"
            />
            <span>Include in Copy Quote</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Account Name</span>
            <input
              type="text"
              value={shop.accountName}
              onChange={(e) => onUpdateShop({ ...shop, accountName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">GCash Number(s)</span>
            <input
              type="text"
              value={shop.gcashNumber}
              onChange={(e) => onUpdateShop({ ...shop, gcashNumber: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Maya Number</span>
            <input
              type="text"
              value={shop.mayaNumber}
              onChange={(e) => onUpdateShop({ ...shop, mayaNumber: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Turnaround / Lead Time</span>
            <input
              type="text"
              value={shop.leadTimeNote}
              onChange={(e) => onUpdateShop({ ...shop, leadTimeNote: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* Stacked Production Cost vs. Net Profit Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Production Cost vs. Net Profit by Active Line
            </h2>
            <p className="text-xs text-slate-500">
              Stacked breakdown across quoted items, layout fee &amp; rush fee (₱)
            </p>
          </div>
          <div className="flex items-center gap-5 text-xs font-semibold text-slate-700">
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-xs bg-slate-500" />
              Production Cost
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-xs bg-emerald-500" />
              Net Profit
            </span>
          </div>
        </div>

        {totals.chartLines.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            No active quote items or fees. Increase item quantities or add a layout fee to inspect cost and profit.
          </div>
        ) : (
          <div className="space-y-3">
            {totals.chartLines.map((line) => {
              const costPct = Math.min(100, Math.max(0, (line.cost / maxChartTotal) * 100));
              const profitPct = Math.min(
                100 - costPct,
                Math.max(0, (line.profit / maxChartTotal) * 100)
              );

              return (
                <div key={line.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{line.name}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      Cost {formatPHP(line.cost)} ·{' '}
                      <strong
                        className={line.profit >= 0 ? 'text-emerald-600' : 'text-red-600'}
                      >
                        Profit {formatPHP(line.profit)}
                      </strong>{' '}
                      · Total {formatPHP(line.total)}
                    </span>
                  </div>
                  <div
                    className="flex h-5 w-full overflow-hidden rounded-md bg-slate-100"
                    title={`Cost: ${formatPHP(line.cost)} | Profit: ${formatPHP(line.profit)}`}
                  >
                    <div
                      style={{ width: `${costPct}%` }}
                      className="h-full bg-slate-500 transition-all duration-200"
                    />
                    <div
                      style={{ width: `${profitPct}%` }}
                      className="h-full bg-emerald-500 transition-all duration-200"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Product Quote Lines Table & Custom Item Creator */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Product Quote Lines (Unit Cost &amp; Price are editable)
            </h2>
            <p className="text-xs text-slate-500">
              Edit supplier blank cost or override unit selling price inline anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products..."
                className="w-48 rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowActiveOnly((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showActiveOnly
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {showActiveOnly
                ? `Active Only (${totals.itemCount})`
                : `Active Items (${totals.itemCount})`}
            </button>
          </div>
        </div>

        {/* Add Custom Item Bar */}
        <form
          onSubmit={handleCreateCustomItem}
          className="mb-5 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 lg:grid-cols-12 lg:items-end"
        >
          <label className="col-span-2 flex flex-col gap-1 lg:col-span-5">
            <span className="text-xs font-semibold text-slate-600">Add Custom Item Name</span>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Tumbler 20oz / BPO Hoodie Print-Only"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Unit Cost (₱)</span>
            <input
              type="number"
              min={0}
              step="any"
              value={customCost}
              onChange={(e) => setCustomCost(e.target.value)}
              placeholder="0.00"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Unit Price (₱)</span>
            <input
              type="number"
              min={0}
              step="0.5"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder="Auto markup"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="col-span-1 flex flex-col gap-1 lg:col-span-1">
            <span className="text-xs font-semibold text-slate-600">Qty</span>
            <input
              type="number"
              min={1}
              value={customQty}
              onChange={(e) => setCustomQty(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-right font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
            />
          </label>

          <div className="col-span-1 lg:col-span-2">
            <button
              type="submit"
              disabled={!customName.trim()}
              className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-blue-700 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Item</span>
            </button>
          </div>
        </form>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Product categories"
          className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'All'}
            onClick={() => setSelectedCategory('All')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            All{categoryCounts.All > 0 ? ` (${categoryCounts.All})` : ''}
          </button>

          {PRODUCT_CATEGORIES.map((category) => {
            const count = categoryCounts[category] || 0;
            const isSelected = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {category}
                {count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        {/* Product Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <th className="py-2.5 pr-3">Item &amp; Category</th>
                <th className="px-2 py-2.5 text-right">Stock Left</th>
                <th className="px-3 py-2.5 text-center">Qty</th>
                <th className="px-2 py-2.5">Tier</th>
                <th className="px-2 py-2.5 text-right">Unit Cost (₱)</th>
                <th className="px-2 py-2.5 text-right">Unit Price (₱)</th>
                <th className="px-2 py-2.5 text-right">Line Total</th>
                <th className="py-2.5 pl-2 text-right">Line Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredCatalog.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No products match your filter.
                  </td>
                </tr>
              ) : (
                filteredCatalog.map((item) => {
                  const qty = quantities[item.id] || 0;
                  const isActive = qty > 0;
                  const { unitPrice, isBulk, isManualPrice, tierLabel } = getEffectiveUnitPrice(
                    item,
                    qty,
                    pricing
                  );
                  const autoPrice = getEffectiveUnitPrice(
                    { ...item, manualPrice: null },
                    qty,
                    pricing
                  ).unitPrice;
                  const lineTotal = unitPrice * qty;
                  const lineCost = item.cost * qty;
                  const lineProfit = lineTotal - lineCost;

                  const alreadyDeducted = alreadyDeductedMap[item.id] || 0;
                  const pendingDeduction = qty - alreadyDeducted;
                  const stockLeft = item.stockQty - pendingDeduction;
                  const isShort = stockLeft < 0;
                  const isOut = stockLeft <= 0;
                  const isLow = stockLeft > 0 && stockLeft <= item.lowStockThreshold;

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isActive ? 'bg-blue-50/45' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{item.name}</span>
                          {item.isCustom && (
                            <button
                              type="button"
                              title="Remove custom item"
                              onClick={() => onDeleteCustomItem(item.id)}
                              className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span>{item.category}</span>
                          {item.priceTiers && item.priceTiers.length > 0 && (
                            <span className="ml-1.5 text-slate-400 tabular-nums">
                              ·{' '}
                              {item.priceTiers
                                .map(
                                  (t) =>
                                    `₱${t.unitPrice} (${
                                      t.maxQty != null ? `${t.minQty}–${t.maxQty}` : `${t.minQty}+`
                                    })`
                                )
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-2 py-2.5 text-right text-xs tabular-nums">
                        <div
                          className={`font-mono font-bold ${
                            isShort || isOut
                              ? 'text-red-600'
                              : isLow
                              ? 'text-amber-600'
                              : 'text-slate-800'
                          }`}
                        >
                          {Math.max(0, stockLeft)} {item.unitLabel}
                          {Math.max(0, stockLeft) === 1 ? '' : 's'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {isShort
                            ? `Short by ${Math.abs(stockLeft)}`
                            : pendingDeduction > 0
                            ? `${item.stockQty} − ${pendingDeduction} ordered`
                            : isOut
                            ? 'Out of stock'
                            : isLow
                            ? 'Low stock'
                            : 'Available'}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="mx-auto flex w-fit items-center overflow-hidden rounded-md border border-slate-200 bg-white">
                          <button
                            type="button"
                            aria-label={`Decrease ${item.name} quantity`}
                            onClick={() => onChangeQty(item.id, Math.max(0, qty - 1))}
                            className="flex h-7 w-7 items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            aria-label={`${item.name} quantity`}
                            value={qty}
                            onChange={(e) =>
                              onChangeQty(
                                item.id,
                                Math.max(0, Math.round(Number(e.target.value) || 0))
                              )
                            }
                            className="h-7 w-14 border-x border-slate-200 text-center font-mono text-xs font-bold text-slate-900 tabular-nums focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Increase ${item.name} quantity`}
                            onClick={() => onChangeQty(item.id, qty + 1)}
                            className="flex h-7 w-7 items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="px-2 py-2.5 text-xs">
                        {isManualPrice ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-violet-700">Custom ₱</span>
                            <button
                              type="button"
                              title={`Revert to auto price (${formatPHP(autoPrice)})`}
                              onClick={() =>
                                onUpdateCatalogItem(item.id, { manualPrice: null })
                              }
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-500 hover:text-blue-700 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Auto</span>
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`whitespace-nowrap tabular-nums ${
                              isBulk ? 'font-semibold text-blue-700' : 'text-slate-600'
                            }`}
                          >
                            {tierLabel}
                          </span>
                        )}
                      </td>

                      <td className="px-2 py-2.5 text-right">
                        <div className="flex flex-col items-end">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            aria-label={`${item.name} unit cost`}
                            value={item.cost}
                            onChange={(e) =>
                              onUpdateCatalogItem(item.id, {
                                cost: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-24 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                          {typeof item.blankCost === 'number' && (
                            <span className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                              Blank {formatPHP(item.blankCost)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-2 py-2.5 text-right">
                        {(() => {
                          const floorCheck = getItemFloorStatus(
                            item,
                            unitPrice,
                            pricing.customerType ?? 'direct'
                          );
                          return (
                            <div className="flex flex-col items-end">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                aria-label={`${item.name} unit selling price`}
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
                                className={`w-24 rounded border bg-white px-2 py-1 text-right font-mono text-xs font-bold tabular-nums focus:border-blue-600 focus:outline-none ${
                                  floorCheck.isBelowFloor
                                    ? 'border-amber-400 text-amber-800'
                                    : 'border-slate-200 text-slate-900'
                                }`}
                              />
                              {floorCheck.isBelowFloor && floorCheck.minFloor !== null ? (
                                <span className="mt-0.5 text-[10px] font-semibold text-amber-700 tabular-nums">
                                  Below floor {formatPHP(floorCheck.minFloor)}
                                </span>
                              ) : floorCheck.msrp !== null ? (
                                <span className="mt-0.5 text-[10px] text-emerald-700 tabular-nums">
                                  MSRP {formatPHP(floorCheck.msrp)}
                                </span>
                              ) : null}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="px-2 py-2.5 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                        {isActive ? formatPHP(lineTotal) : '—'}
                      </td>

                      <td
                        className={`py-2.5 pl-2 text-right font-mono text-xs font-bold tabular-nums ${
                          !isActive
                            ? 'text-slate-400'
                            : lineProfit >= 0
                            ? 'text-emerald-600'
                            : 'text-red-600'
                        }`}
                      >
                        {isActive ? formatPHP(lineProfit) : '—'}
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
