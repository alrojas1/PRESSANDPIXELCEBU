import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Droplets,
  Edit3,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeAvgLifespanMap,
  diffDateDays,
  getSupplySignature,
  getSupplyTotalUnits,
  getTodayLocalDateStr,
  SUPPLY_CATEGORIES,
  SUPPLY_COLOR_OPTIONS,
  SUPPLY_INNER_UNITS,
  SUPPLY_PACKAGE_TYPES,
  SUPPLY_QUICK_PRESETS,
  SUPPLY_SIZE_OPTIONS,
  SUPPLY_STATUSES,
  SUPPLY_SUPPLIER_OPTIONS,
} from '../data/supplyPresets';
import {
  SupplyCategory,
  SupplyInnerUnit,
  SupplyItem,
  SupplyPackageType,
  SupplyStatus,
} from '../types/printshop';
import { formatCompactDate, formatPHP } from '../utils/formatters';
import { usePersistedSectionState } from '../utils/storage';

interface SuppliesViewProps {
  supplies: SupplyItem[];
  onAddSupply: (item: SupplyItem) => void;
  onUpdateSupply: (supplyId: string, patch: Partial<SupplyItem>) => void;
  onDeleteSupply: (supplyId: string) => void;
  onLoadStarterKit: () => void;
  onSyncAllToFirestore?: () => Promise<void> | void;
}

type StatusTabFilter = 'Active' | 'All' | 'Low — Buy Soon' | 'In Stock (Sealed)' | 'Finished / Empty';

interface SupplyDraftState extends Record<string, unknown> {
  searchQuery: string;
  categoryFilter: 'All' | SupplyCategory;
  statusFilter: StatusTabFilter;
  presetId: string;
  itemName: string;
  category: SupplyCategory;
  variantColor: string;
  customColor: string;
  specSize: string;
  customSize: string;
  packageType: SupplyPackageType;
  packCount: string;
  unitsPerPack: string;
  innerUnit: SupplyInnerUnit;
  costPerPack: string;
  supplier: string;
  purchaseDate: string;
  openedDate: string;
  status: SupplyStatus;
  notes: string;
  showForm: boolean;
  editState: SupplyEditState | null;
}

interface SupplyEditState {
  id: string;
  itemName: string;
  category: SupplyCategory;
  variantColor: string;
  customColor: string;
  specSize: string;
  customSize: string;
  packageType: SupplyPackageType;
  packCount: string;
  unitsPerPack: string;
  innerUnit: SupplyInnerUnit;
  remainingUnits: string;
  costPerPack: string;
  supplier: string;
  purchaseDate: string;
  openedDate: string;
  finishedDate: string;
  status: SupplyStatus;
  notes: string;
}

function createDefaultDraft(): SupplyDraftState {
  const firstPreset = SUPPLY_QUICK_PRESETS[0];
  const today = getTodayLocalDateStr();
  return {
    searchQuery: '',
    categoryFilter: 'All',
    statusFilter: 'Active',
    presetId: firstPreset.id,
    itemName: firstPreset.itemName,
    category: firstPreset.category,
    variantColor: firstPreset.variantColor,
    customColor: '',
    specSize: firstPreset.specSize,
    customSize: '',
    packageType: firstPreset.packageType,
    packCount: String(firstPreset.packCount),
    unitsPerPack: String(firstPreset.unitsPerPack),
    innerUnit: firstPreset.innerUnit,
    costPerPack: String(firstPreset.defaultCostPerPack),
    supplier: firstPreset.defaultSupplier,
    purchaseDate: today,
    openedDate: today,
    status: firstPreset.defaultStatus,
    notes: firstPreset.defaultNotes,
    showForm: false,
    editState: null,
  };
}

const INK_COLOR_DOT: Record<string, string> = {
  'Black (K)': 'bg-slate-950 border-slate-700',
  'Cyan (C)': 'bg-cyan-500 border-cyan-600',
  'Magenta (M)': 'bg-rose-500 border-rose-600',
  'Yellow (Y)': 'bg-amber-400 border-amber-500',
};

const STATUS_BADGE_STYLE: Record<SupplyStatus, string> = {
  'In Stock (Sealed)': 'border-sky-200 bg-sky-50 text-sky-800',
  'In Use (Opened)': 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'Low — Buy Soon': 'border-amber-300 bg-amber-50 text-amber-900',
  'Finished / Empty': 'border-slate-200 bg-slate-100 text-slate-600',
};

export const SuppliesView: React.FC<SuppliesViewProps> = ({
  supplies,
  onAddSupply,
  onUpdateSupply,
  onDeleteSupply,
  onLoadStarterKit,
  onSyncAllToFirestore,
}) => {
  const [draft, setDraft] = usePersistedSectionState<SupplyDraftState>(
    'supplies_v1',
    createDefaultDraft()
  );
  const showForm = Boolean(draft.showForm);
  const editState = (draft.editState ?? null) as SupplyEditState | null;
  const setShowForm = (updater: boolean | ((prev: boolean) => boolean)) => {
    setDraft((prev) => ({
      ...prev,
      showForm: typeof updater === 'function' ? updater(Boolean(prev.showForm)) : updater,
    }));
  };
  const setEditState = (
    updater:
      | SupplyEditState
      | null
      | ((prev: SupplyEditState | null) => SupplyEditState | null)
  ) => {
    setDraft((prev) => {
      const current = (prev.editState ?? null) as SupplyEditState | null;
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, editState: next };
    });
  };
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const today = getTodayLocalDateStr();

  const applyPreset = (presetId: string) => {
    if (presetId === 'custom') {
      setDraft((prev) => ({
        ...prev,
        presetId: 'custom',
        itemName: '',
        notes: '',
      }));
      return;
    }
    const preset = SUPPLY_QUICK_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      presetId: preset.id,
      itemName: preset.itemName,
      category: preset.category,
      variantColor: preset.variantColor,
      customColor: '',
      specSize: preset.specSize,
      customSize: '',
      packageType: preset.packageType,
      packCount: String(preset.packCount),
      unitsPerPack: String(preset.unitsPerPack),
      innerUnit: preset.innerUnit,
      costPerPack: String(preset.defaultCostPerPack),
      supplier: preset.defaultSupplier,
      status: preset.defaultStatus,
      openedDate: preset.defaultStatus === 'In Use (Opened)' ? prev.purchaseDate || today : '',
      notes: preset.defaultNotes,
    }));
  };

  const resolvedColor =
    draft.variantColor === '__custom__'
      ? draft.customColor.trim() || 'Standard'
      : draft.variantColor;
  const resolvedSize =
    draft.specSize === '__custom__'
      ? draft.customSize.trim() || 'Standard / One Size'
      : draft.specSize;
  const previewPacks = Math.max(1, Math.round(Number(draft.packCount) || 1));
  const previewUnitsPerPack = Math.max(1, Math.round(Number(draft.unitsPerPack) || 1));
  const previewTotalUnits = previewPacks * previewUnitsPerPack;

  const avgLifespanMap = useMemo(() => computeAvgLifespanMap(supplies), [supplies]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let sealedCount = 0;
    let lowCount = 0;
    let finishedCount = 0;
    let totalSpent = 0;

    for (const s of supplies) {
      totalSpent += (s.costPerPack || 0) * Math.max(1, s.packCount || 1);
      const total = getSupplyTotalUnits(s);
      const pct = total > 0 ? s.remainingUnits / total : 0;
      if (s.status === 'Finished / Empty') {
        finishedCount += 1;
      } else {
        activeCount += 1;
        if (s.status === 'In Stock (Sealed)') sealedCount += 1;
        if (s.status === 'Low — Buy Soon' || (s.status === 'In Use (Opened)' && pct <= 0.25)) {
          lowCount += 1;
        }
      }
    }

    return { activeCount, sealedCount, lowCount, finishedCount, totalSpent };
  }, [supplies]);

  // Latest active or recent bottle per CMYK color for quick Ink Monitor bar
  const cmykMonitor = useMemo(() => {
    const colors = ['Black (K)', 'Cyan (C)', 'Magenta (M)', 'Yellow (Y)'] as const;
    return colors.map((color) => {
      const matching = supplies
        .filter((s) => s.category === 'Printer Ink' && s.variantColor === color)
        .sort((a, b) => {
          const aFinished = a.status === 'Finished / Empty' ? 1 : 0;
          const bFinished = b.status === 'Finished / Empty' ? 1 : 0;
          if (aFinished !== bFinished) return aFinished - bFinished;
          return (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
        });
      return { color, item: matching[0] ?? null };
    });
  }, [supplies]);

  const filteredSupplies = useMemo(() => {
    const q = draft.searchQuery.trim().toLowerCase();
    return supplies
      .filter((item) => {
        if (draft.categoryFilter !== 'All' && item.category !== draft.categoryFilter) {
          return false;
        }
        const total = getSupplyTotalUnits(item);
        const pct = total > 0 ? item.remainingUnits / total : 0;
        const isLow =
          item.status === 'Low — Buy Soon' ||
          (item.status === 'In Use (Opened)' && pct <= 0.25);

        if (draft.statusFilter === 'Active') {
          if (item.status === 'Finished / Empty') return false;
        } else if (draft.statusFilter === 'Low — Buy Soon') {
          if (!isLow) return false;
        } else if (draft.statusFilter !== 'All' && item.status !== draft.statusFilter) {
          return false;
        }

        if (q) {
          const hay =
            `${item.itemName} ${item.category} ${item.variantColor} ${item.specSize} ${item.packageType} ${item.supplier} ${item.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aFin = a.status === 'Finished / Empty' ? 1 : 0;
        const bFin = b.status === 'Finished / Empty' ? 1 : 0;
        if (aFin !== bFin) return aFin - bFin;
        return (b.updatedAt || b.purchaseDate || '').localeCompare(
          a.updatedAt || a.purchaseDate || ''
        );
      });
  }, [supplies, draft.searchQuery, draft.categoryFilter, draft.statusFilter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.itemName.trim();
    if (!name) return;
    const nowIso = new Date().toISOString();
    const pDate = draft.purchaseDate || today;
    const oDate =
      draft.status === 'In Stock (Sealed)' ? draft.openedDate : draft.openedDate || pDate;
    const newItem: SupplyItem = {
      id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      itemName: name,
      category: draft.category,
      variantColor: resolvedColor,
      specSize: resolvedSize,
      packageType: draft.packageType,
      packCount: previewPacks,
      unitsPerPack: previewUnitsPerPack,
      innerUnit: draft.innerUnit,
      remainingUnits: draft.status === 'Finished / Empty' ? 0 : previewTotalUnits,
      costPerPack: Math.max(0, Number(draft.costPerPack) || 0),
      supplier: draft.supplier.trim(),
      purchaseDate: pDate,
      openedDate: oDate,
      finishedDate: draft.status === 'Finished / Empty' ? today : '',
      status: draft.status,
      notes: draft.notes.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onAddSupply(newItem);
    setShowForm(false);
  };

  const handleReplenishAndFinishOld = (oldItem: SupplyItem) => {
    const nowIso = new Date().toISOString();
    // 1. Mark old batch Finished / Empty with today's finished date so lifespan locks in
    if (oldItem.status !== 'Finished / Empty') {
      onUpdateSupply(oldItem.id, {
        status: 'Finished / Empty',
        remainingUnits: 0,
        openedDate: oldItem.openedDate || oldItem.purchaseDate || today,
        finishedDate: oldItem.finishedDate || today,
      });
    }

    // 2. Create fresh replenished batch with identical uniform format for today
    const total = getSupplyTotalUnits(oldItem);
    const freshItem: SupplyItem = {
      ...oldItem,
      id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      remainingUnits: total,
      purchaseDate: today,
      openedDate: today,
      finishedDate: '',
      status: 'In Use (Opened)',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onAddSupply(freshItem);
  };

  const handleAdjustRemaining = (item: SupplyItem, delta: number) => {
    const total = getSupplyTotalUnits(item);
    const nextRemaining = Math.min(total, Math.max(0, item.remainingUnits + delta));
    const ratio = total > 0 ? nextRemaining / total : 0;

    let nextStatus: SupplyStatus = item.status;
    let nextOpened = item.openedDate;
    let nextFinished = item.finishedDate;

    if (nextRemaining === 0) {
      nextStatus = 'Finished / Empty';
      nextOpened = item.openedDate || item.purchaseDate || today;
      nextFinished = item.finishedDate || today;
    } else if (nextRemaining < total && item.status === 'In Stock (Sealed)') {
      nextStatus = ratio <= 0.25 ? 'Low — Buy Soon' : 'In Use (Opened)';
      nextOpened = item.openedDate || today;
      nextFinished = '';
    } else if (ratio <= 0.25 && item.status === 'In Use (Opened)') {
      nextStatus = 'Low — Buy Soon';
    } else if (ratio > 0.25 && (item.status === 'Low — Buy Soon' || item.status === 'Finished / Empty')) {
      nextStatus = 'In Use (Opened)';
      nextFinished = '';
    }

    onUpdateSupply(item.id, {
      remainingUnits: nextRemaining,
      status: nextStatus,
      openedDate: nextOpened,
      finishedDate: nextFinished,
    });
  };

  const startEditing = (item: SupplyItem) => {
    const isStandardColor = SUPPLY_COLOR_OPTIONS.includes(item.variantColor);
    const isStandardSize = SUPPLY_SIZE_OPTIONS.includes(item.specSize);
    setEditState({
      id: item.id,
      itemName: item.itemName,
      category: item.category,
      variantColor: isStandardColor ? item.variantColor : '__custom__',
      customColor: isStandardColor ? '' : item.variantColor,
      specSize: isStandardSize ? item.specSize : '__custom__',
      customSize: isStandardSize ? '' : item.specSize,
      packageType: item.packageType,
      packCount: String(item.packCount),
      unitsPerPack: String(item.unitsPerPack),
      innerUnit: item.innerUnit,
      remainingUnits: String(item.remainingUnits),
      costPerPack: String(item.costPerPack),
      supplier: item.supplier,
      purchaseDate: item.purchaseDate,
      openedDate: item.openedDate,
      finishedDate: item.finishedDate,
      status: item.status,
      notes: item.notes,
    });
  };

  const saveEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editState) return;

    const name = editState.itemName.trim();
    if (!name) return;

    const resolvedEditColor =
      editState.variantColor === '__custom__'
        ? editState.customColor.trim() || 'Standard'
        : editState.variantColor;

    const resolvedEditSize =
      editState.specSize === '__custom__'
        ? editState.customSize.trim() || 'Standard / One Size'
        : editState.specSize;

    const packs = Math.max(1, Math.round(Number(editState.packCount) || 1));
    const unitsPerPack = Math.max(1, Math.round(Number(editState.unitsPerPack) || 1));
    const totalUnits = packs * unitsPerPack;
    const remainingUnits = Math.min(
      totalUnits,
      Math.max(0, Math.round(Number(editState.remainingUnits) || 0))
    );

    let finalStatus = editState.status;
    let finalFinished = editState.finishedDate;
    let finalRemaining = remainingUnits;
    if (finalStatus === 'Finished / Empty') {
      finalRemaining = 0;
      if (!finalFinished) finalFinished = today;
    } else if (finalRemaining === 0) {
      finalStatus = 'Finished / Empty';
      if (!finalFinished) finalFinished = today;
    } else {
      finalFinished = '';
    }

    onUpdateSupply(editState.id, {
      itemName: name,
      category: editState.category,
      variantColor: resolvedEditColor,
      specSize: resolvedEditSize,
      packageType: editState.packageType,
      packCount: packs,
      unitsPerPack,
      innerUnit: editState.innerUnit,
      remainingUnits: finalRemaining,
      costPerPack: Math.max(0, Number(editState.costPerPack) || 0),
      supplier: editState.supplier.trim(),
      purchaseDate: editState.purchaseDate || today,
      openedDate: editState.openedDate,
      finishedDate: finalFinished,
      status: finalStatus,
      notes: editState.notes.trim(),
    });

    setEditState(null);
  };

  const handleManualSync = async () => {
    if (!onSyncAllToFirestore || isSyncing) return;
    setIsSyncing(true);
    try {
      await onSyncAllToFirestore();
    } finally {
      setIsSyncing(false);
    }
  };

  const stepAmountFor = (item: SupplyItem): number => {
    const total = getSupplyTotalUnits(item);
    if (total >= 200) return 25;
    if (total >= 60) return 10;
    if (total >= 20) return 5;
    return 1;
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            Supplies, Inks &amp; Consumables Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track printer inks, sublimation paper packs, thermal tape, and blank cartons by purchase date, pack size, and how many days each batch lasts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSyncAllToFirestore && (
            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50 transition-colors shadow-2xs"
              title="Save all changes locally and sync with Firestore cloud"
            >
              <Cloud className={`h-3.5 w-3.5 ${isSyncing ? 'animate-pulse text-blue-600' : 'text-slate-500'}`} />
              <span>{isSyncing ? 'Saving & Syncing...' : 'Save All & Sync'}</span>
            </button>
          )}

          {supplies.length === 0 && (
            <button
              type="button"
              onClick={onLoadStarterKit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer shadow-2xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load Starter Kit
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditState(null);
              setShowForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer shadow-2xs"
          >
            {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showForm ? 'Close Form' : 'Add Purchase / Supply'}
          </button>
        </div>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <Package className="h-3.5 w-3.5 text-blue-600" />
            <span>Active Supplies</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
            {metrics.activeCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {metrics.sealedCount} sealed reserve · {metrics.finishedCount} finished logs
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            <span>Low / Buy Soon</span>
          </div>
          <div
            className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
              metrics.lowCount > 0 ? 'text-amber-600' : 'text-emerald-700'
            }`}
          >
            {metrics.lowCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {metrics.lowCount > 0 ? 'Items at <=25% or flagged low' : 'All supplies well-stocked'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <Clock className="h-3.5 w-3.5 text-violet-600" />
            <span>Completed Cycles</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
            {metrics.finishedCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Used to calculate avg batch lifespan
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
            <Droplets className="h-3.5 w-3.5 text-cyan-600" />
            <span>Logged Supply Value</span>
          </div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatPHP(metrics.totalSpent)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">Total recorded purchases</div>
        </div>
      </div>

      {/* 4-Color Ink Bottle Quick Monitor */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Droplets className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-bold text-slate-900">
              4-Color Sublimation Ink Bottle Monitor (C · M · Y · K)
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Shows current bottle size, purchase date &amp; active days per color
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cmykMonitor.map(({ color, item }) => {
            const dotClass = INK_COLOR_DOT[color] || 'bg-slate-400';
            if (!item) {
              return (
                <div
                  key={color}
                  className="flex items-center justify-between rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`h-4 w-4 rounded-sm border ${dotClass}`} />
                    <div>
                      <div className="text-xs font-bold text-slate-700">{color}</div>
                      <div className="text-[11px] text-slate-500">No bottle logged</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditState(null);
                      const preset = SUPPLY_QUICK_PRESETS.find((p) => p.variantColor === color);
                      if (preset) applyPreset(preset.id);
                      setShowForm(true);
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    + Log
                  </button>
                </div>
              );
            }

            const total = getSupplyTotalUnits(item);
            const pct = Math.min(100, Math.round((item.remainingUnits / total) * 100));
            const daysActive =
              diffDateDays(item.openedDate || item.purchaseDate, today) ?? 0;

            return (
              <div
                key={color}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-3.5 w-3.5 rounded-sm border ${dotClass}`} />
                    <span className="text-xs font-extrabold text-slate-900">{color}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                      {item.remainingUnits}/{total} {item.innerUnit}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditing(item)}
                      title={`Edit ${item.itemName} (${color})`}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-200">
                  <div
                    className={`h-full transition-all ${
                      pct <= 25
                        ? 'bg-amber-500'
                        : color === 'Cyan (C)'
                        ? 'bg-cyan-500'
                        : color === 'Magenta (M)'
                        ? 'bg-rose-500'
                        : color === 'Yellow (Y)'
                        ? 'bg-amber-400'
                        : 'bg-slate-900'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Bought {formatCompactDate(item.purchaseDate)}</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {item.status === 'Finished / Empty'
                      ? 'Empty'
                      : `${daysActive} ${daysActive === 1 ? 'day' : 'days'} used`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Add New Supply Form */}
      {showForm && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Log Purchased Supply or Batch
              </h2>
              <p className="text-xs text-slate-500">
                Pick a common preset below to auto-fill standardized packaging, size, and color dropdowns.
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <span>Quick Preset:</span>
              <select
                value={draft.presetId}
                onChange={(e) => applyPreset(e.target.value)}
                className="rounded-lg border border-blue-300 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-blue-900 focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                {SUPPLY_QUICK_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom Item (Manual Name)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Item Name *</span>
              <input
                type="text"
                required
                placeholder="e.g. Thermal / Heat-Resistant Tape"
                value={draft.itemName}
                onChange={(e) => setDraft((prev) => ({ ...prev, itemName: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Category</span>
              <select
                value={draft.category}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, category: e.target.value as SupplyCategory }))
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                {SUPPLY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Color / Variant</span>
              <select
                value={draft.variantColor}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, variantColor: e.target.value }))
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                {SUPPLY_COLOR_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__custom__">Other Color / Type...</option>
              </select>
              {draft.variantColor === '__custom__' && (
                <input
                  type="text"
                  placeholder="Enter custom color/variant"
                  value={draft.customColor}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customColor: e.target.value }))
                  }
                  className="mt-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Size / Bottle / Format</span>
              <select
                value={draft.specSize}
                onChange={(e) => setDraft((prev) => ({ ...prev, specSize: e.target.value }))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                {SUPPLY_SIZE_OPTIONS.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
                <option value="__custom__">Other Size / Spec...</option>
              </select>
              {draft.specSize === '__custom__' && (
                <input
                  type="text"
                  placeholder="e.g. 500 ml / 15x15cm"
                  value={draft.customSize}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customSize: e.target.value }))
                  }
                  className="mt-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>
          </div>

          {/* Uniform Packaging Row */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                Uniform Packaging Count (Cartons / Packs / Reams / Bottles)
              </span>
              <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-blue-900 tabular-nums">
                Total = {previewPacks} {draft.packageType} × {previewUnitsPerPack}{' '}
                {draft.innerUnit} = {previewTotalUnits} {draft.innerUnit}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Package Type</span>
                <select
                  value={draft.packageType}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      packageType: e.target.value as SupplyPackageType,
                    }))
                  }
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                >
                  {SUPPLY_PACKAGE_TYPES.map((pkg) => (
                    <option key={pkg} value={pkg}>
                      {pkg}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">
                  How Many {draft.packageType}s?
                </span>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={draft.packCount}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, packCount: e.target.value }))
                  }
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">
                  Inside Each {draft.packageType}
                </span>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  value={draft.unitsPerPack}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, unitsPerPack: e.target.value }))
                  }
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Inner Unit</span>
                <select
                  value={draft.innerUnit}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      innerUnit: e.target.value as SupplyInnerUnit,
                    }))
                  }
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                >
                  {SUPPLY_INNER_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Dates, Status & Cost Row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Purchase Date</span>
              <input
                type="date"
                value={draft.purchaseDate}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, purchaseDate: e.target.value }))
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Opened / Started Date</span>
              <input
                type="date"
                value={draft.openedDate}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, openedDate: e.target.value }))
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Usage Status</span>
              <select
                value={draft.status}
                onChange={(e) => {
                  const next = e.target.value as SupplyStatus;
                  setDraft((prev) => ({
                    ...prev,
                    status: next,
                    openedDate:
                      next === 'In Stock (Sealed)'
                        ? ''
                        : prev.openedDate || prev.purchaseDate || today,
                  }));
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
              >
                {SUPPLY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">
                Cost per {draft.packageType} (₱)
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={draft.costPerPack}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, costPerPack: e.target.value }))
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Supplier</span>
              <input
                type="text"
                list="ppc-supply-suppliers"
                placeholder="Select or type supplier"
                value={draft.supplier}
                onChange={(e) => setDraft((prev) => ({ ...prev, supplier: e.target.value }))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <datalist id="ppc-supply-suppliers">
                {SUPPLY_SUPPLIER_OPTIONS.map((sup) => (
                  <option key={sup} value={sup} />
                ))}
              </datalist>
            </label>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-xs font-semibold text-slate-700">Notes (Optional)</span>
              <input
                type="text"
                placeholder="e.g. Epson L121 refill, or Yasen Mug Carton Lot #..."
                value={draft.notes}
                onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Supply Entry
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            ['Active', 'Low — Buy Soon', 'In Stock (Sealed)', 'Finished / Empty', 'All'] as StatusTabFilter[]
          ).map((tab) => {
            const active = draft.statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, statusFilter: tab }))}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {tab === 'Active' ? 'Active & Reserve' : tab}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={draft.categoryFilter}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                categoryFilter: e.target.value as 'All' | SupplyCategory,
              }))
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer"
          >
            <option value="All">All Categories</option>
            {SUPPLY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search ink, paper, tape, carton..."
              value={draft.searchQuery}
              onChange={(e) => setDraft((prev) => ({ ...prev, searchQuery: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 py-1.5 pr-7 pl-8 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
            {draft.searchQuery && (
              <button
                type="button"
                aria-label="Clear supply search"
                onClick={() => setDraft((prev) => ({ ...prev, searchQuery: '' }))}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Supplies List */}
      {filteredSupplies.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
          <Package className="mx-auto h-8 w-8 text-slate-400" />
          <div className="text-sm font-bold text-slate-800">
            No supplies match this filter
          </div>
          <p className="text-xs text-slate-500">
            Add your first printer ink bottle, sublimation paper pack, thermal tape roll, or blank mug carton — or load the starter kit.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {supplies.length === 0 && (
              <button
                type="button"
                onClick={onLoadStarterKit}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Load Starter Kit (4 Inks + Paper + Thermal Tape + Mugs)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDraft((prev) => ({
                  ...prev,
                  searchQuery: '',
                  categoryFilter: 'All',
                  statusFilter: 'All',
                }));
              }}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Show All Entries
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredSupplies.map((item) => {
            const isEditing = editState?.id === item.id;
            const totalUnits = getSupplyTotalUnits(item);
            const pct = Math.min(100, Math.max(0, Math.round((item.remainingUnits / totalUnits) * 100)));
            const startDate = item.openedDate || item.purchaseDate;
            const daysUsed =
              item.status === 'Finished / Empty' && item.finishedDate
                ? diffDateDays(startDate, item.finishedDate)
                : item.status === 'In Stock (Sealed)'
                ? diffDateDays(item.purchaseDate, today)
                : diffDateDays(startDate, today);
            const avgInfo = avgLifespanMap[getSupplySignature(item)];
            const step = stepAmountFor(item);
            const inkDot = INK_COLOR_DOT[item.variantColor];

            if (isEditing && editState) {
              const editPacks = Math.max(1, Math.round(Number(editState.packCount) || 1));
              const editUnitsPerPack = Math.max(1, Math.round(Number(editState.unitsPerPack) || 1));
              const editTotalUnits = editPacks * editUnitsPerPack;

              return (
                <form
                  key={item.id}
                  onSubmit={saveEdit}
                  className="rounded-xl border-2 border-blue-500 bg-blue-50/20 p-4.5 shadow-sm space-y-4 transition-all"
                >
                  <div className="flex items-center justify-between border-b border-blue-200 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
                        <Edit3 className="h-3.5 w-3.5" />
                      </span>
                      <h3 className="text-sm font-extrabold text-blue-950">
                        Edit Supply: {item.itemName}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditState(null)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-700 uppercase">
                        Item Name *
                      </span>
                      <input
                        type="text"
                        required
                        value={editState.itemName}
                        onChange={(e) =>
                          setEditState((prev) => prev && { ...prev, itemName: e.target.value })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-700 uppercase">
                        Category
                      </span>
                      <select
                        value={editState.category}
                        onChange={(e) =>
                          setEditState(
                            (prev) =>
                              prev && { ...prev, category: e.target.value as SupplyCategory }
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                      >
                        {SUPPLY_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-700 uppercase">
                        Color / Variant
                      </span>
                      <select
                        value={editState.variantColor}
                        onChange={(e) =>
                          setEditState((prev) =>
                            prev ? { ...prev, variantColor: e.target.value } : null
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                      >
                        {SUPPLY_COLOR_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        <option value="__custom__">Other Color / Type...</option>
                      </select>
                      {editState.variantColor === '__custom__' && (
                        <input
                          type="text"
                          placeholder="Enter custom color"
                          value={editState.customColor}
                          onChange={(e) =>
                            setEditState((prev) =>
                              prev ? { ...prev, customColor: e.target.value } : null
                            )
                          }
                          className="mt-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                        />
                      )}
                    </div>

                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-700 uppercase">
                        Size / Bottle Spec
                      </span>
                      <select
                        value={editState.specSize}
                        onChange={(e) =>
                          setEditState((prev) =>
                            prev ? { ...prev, specSize: e.target.value } : null
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                      >
                        {SUPPLY_SIZE_OPTIONS.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                        <option value="__custom__">Other Size / Format...</option>
                      </select>
                      {editState.specSize === '__custom__' && (
                        <input
                          type="text"
                          placeholder="e.g. 500 ml / 15x15cm"
                          value={editState.customSize}
                          onChange={(e) =>
                            setEditState(
                              (prev) => prev && { ...prev, customSize: e.target.value }
                            )
                          }
                          className="mt-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                        />
                      )}
                    </div>
                  </div>

                  {/* Packaging Grid in Edit Form */}
                  <div className="rounded-lg border border-blue-200 bg-white p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">Packaging Format:</span>
                      <span className="font-mono font-bold text-blue-900 tabular-nums">
                        Total Units: {editTotalUnits} {editState.innerUnit}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                          Package
                        </span>
                        <select
                          value={editState.packageType}
                          onChange={(e) =>
                            setEditState(
                              (prev) =>
                                prev && { ...prev, packageType: e.target.value as SupplyPackageType }
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                        >
                          {SUPPLY_PACKAGE_TYPES.map((pkg) => (
                            <option key={pkg} value={pkg}>
                              {pkg}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                          Count
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={10000}
                          value={editState.packCount}
                          onChange={(e) =>
                            setEditState((prev) => prev && { ...prev, packCount: e.target.value })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-900 tabular-nums"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                          Per Pack
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={50000}
                          value={editState.unitsPerPack}
                          onChange={(e) =>
                            setEditState(
                              (prev) => prev && { ...prev, unitsPerPack: e.target.value }
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-900 tabular-nums"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                          Unit
                        </span>
                        <select
                          value={editState.innerUnit}
                          onChange={(e) =>
                            setEditState(
                              (prev) =>
                                prev && { ...prev, innerUnit: e.target.value as SupplyInnerUnit }
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                        >
                          {SUPPLY_INNER_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* Remaining & Status */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 uppercase">
                        <span>Remaining Units ({editState.innerUnit})</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setEditState(
                                (prev) => prev && { ...prev, remainingUnits: String(editTotalUnits) }
                              )
                            }
                            className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-300 cursor-pointer"
                          >
                            Full ({editTotalUnits})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditState(
                                (prev) =>
                                  prev && {
                                    ...prev,
                                    remainingUnits: String(Math.round(editTotalUnits / 2)),
                                  }
                              )
                            }
                            className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-300 cursor-pointer"
                          >
                            50%
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditState((prev) => prev && { ...prev, remainingUnits: '0' })
                            }
                            className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-300 cursor-pointer"
                          >
                            Empty
                          </button>
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={editState.remainingUnits}
                        onChange={(e) =>
                          setEditState((prev) => prev && { ...prev, remainingUnits: e.target.value })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-700 uppercase">
                        Usage Status
                      </span>
                      <select
                        value={editState.status}
                        onChange={(e) => {
                          const nextStatus = e.target.value as SupplyStatus;
                          setEditState((prev) => {
                            if (!prev) return null;
                            const prevTotal =
                              Math.max(1, Math.round(Number(prev.packCount) || 1)) *
                              Math.max(1, Math.round(Number(prev.unitsPerPack) || 1));
                            const currentRem = Number(prev.remainingUnits) || 0;
                            let nextRem = prev.remainingUnits;
                            if (nextStatus === 'Finished / Empty') {
                              nextRem = '0';
                            } else if (currentRem === 0) {
                              nextRem = String(prevTotal);
                            }
                            return {
                              ...prev,
                              status: nextStatus,
                              remainingUnits: nextRem,
                              openedDate:
                                nextStatus === 'In Stock (Sealed)'
                                  ? ''
                                  : prev.openedDate || prev.purchaseDate || today,
                              finishedDate:
                                nextStatus === 'Finished / Empty'
                                  ? prev.finishedDate || today
                                  : '',
                            };
                          });
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                      >
                        {SUPPLY_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Dates & Cost */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Purchase Date
                      </span>
                      <input
                        type="date"
                        value={editState.purchaseDate}
                        onChange={(e) =>
                          setEditState(
                            (prev) => prev && { ...prev, purchaseDate: e.target.value }
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Opened Date
                      </span>
                      <input
                        type="date"
                        value={editState.openedDate}
                        onChange={(e) =>
                          setEditState((prev) => prev && { ...prev, openedDate: e.target.value })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Empty Date
                      </span>
                      <input
                        type="date"
                        value={editState.finishedDate}
                        onChange={(e) =>
                          setEditState(
                            (prev) => prev && { ...prev, finishedDate: e.target.value }
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Cost (₱)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={editState.costPerPack}
                        onChange={(e) =>
                          setEditState(
                            (prev) => prev && { ...prev, costPerPack: e.target.value }
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Supplier
                      </span>
                      <input
                        type="text"
                        list="ppc-supply-suppliers-edit"
                        placeholder="Supplier name or store"
                        value={editState.supplier}
                        onChange={(e) =>
                          setEditState((prev) => prev && { ...prev, supplier: e.target.value })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                      <datalist id="ppc-supply-suppliers-edit">
                        {SUPPLY_SUPPLIER_OPTIONS.map((sup) => (
                          <option key={sup} value={sup} />
                        ))}
                      </datalist>
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        Notes
                      </span>
                      <input
                        type="text"
                        placeholder="Lot #, machine specs, or comments"
                        value={editState.notes}
                        onChange={(e) =>
                          setEditState((prev) => prev && { ...prev, notes: e.target.value })
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                    </label>
                  </div>

                  {/* Action buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-blue-200 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditState(null);
                        onDeleteSupply(item.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Entry
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditState(null)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer shadow-xs"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save Changes
                      </button>
                    </div>
                  </div>
                </form>
              );
            }

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3 hover:border-slate-300 transition-colors"
              >
                {/* Header row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {inkDot && (
                        <span
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 shrink-0 rounded-sm border ${inkDot}`}
                        />
                      )}
                      <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                        {item.itemName}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                        {item.category}
                      </span>
                      {item.variantColor && item.variantColor !== 'N/A (Standard)' && (
                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-800">
                          {item.variantColor}
                        </span>
                      )}
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-800">
                        {item.specSize}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-bold ${
                      STATUS_BADGE_STYLE[item.status]
                    }`}
                  >
                    {item.status}
                  </span>
                </div>

                {/* Packaging & Remaining Progress */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/75 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      {item.packCount} {item.packageType}
                      {item.packCount > 1 ? 's' : ''} × {item.unitsPerPack} {item.innerUnit}
                    </span>
                    <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                      {item.remainingUnits} / {totalUnits} {item.innerUnit} left ({pct}%)
                    </span>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-200">
                    <div
                      className={`h-full transition-all ${
                        item.status === 'Finished / Empty' || pct === 0
                          ? 'bg-slate-400'
                          : pct <= 25 || item.status === 'Low — Buy Soon'
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleAdjustRemaining(item, -step)}
                        disabled={item.remainingUnits <= 0}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        title={`Subtract ${step} ${item.innerUnit}`}
                      >
                        -{step}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustRemaining(item, -1)}
                        disabled={item.remainingUnits <= 0}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        title={`Subtract 1 ${item.innerUnit}`}
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustRemaining(item, 1)}
                        disabled={item.remainingUnits >= totalUnits}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        title={`Add 1 ${item.innerUnit}`}
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSupply(item.id, {
                            remainingUnits: Math.round(totalUnits / 2),
                            status: 'In Use (Opened)',
                            openedDate: item.openedDate || item.purchaseDate || today,
                            finishedDate: '',
                          })
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        50%
                      </button>
                    </div>

                    {item.costPerPack > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
                        {formatPHP(item.costPerPack)} / {item.packageType}
                      </span>
                    )}
                  </div>
                </div>

                {/* Dates & Lifespan Tracking */}
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-100 bg-slate-50/40 px-3 py-2 text-xs">
                  <div>
                    <div className="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase">
                      <Calendar className="h-3 w-3" />
                      <span>Purchased</span>
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                      {item.purchaseDate ? formatCompactDate(item.purchaseDate) : '—'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Opened / Used
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                      {item.openedDate ? formatCompactDate(item.openedDate) : 'Sealed'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      {item.status === 'Finished / Empty'
                        ? 'Total Lifespan'
                        : item.status === 'In Stock (Sealed)'
                        ? 'Shelf Age'
                        : 'Days Active'}
                    </div>
                    <div
                      className={`mt-0.5 font-extrabold tabular-nums ${
                        item.status === 'Finished / Empty'
                          ? 'text-violet-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {daysUsed !== null
                        ? `${Math.max(1, daysUsed)} ${Math.max(1, daysUsed) === 1 ? 'day' : 'days'}`
                        : '—'}
                    </div>
                  </div>
                </div>

                {avgInfo && (
                  <div className="flex items-center justify-between rounded-md border border-violet-200 bg-violet-50/70 px-3 py-1.5 text-[11px] font-semibold text-violet-900">
                    <span>
                      Past History ({avgInfo.cycles}{' '}
                      {avgInfo.cycles === 1 ? 'completed batch' : 'completed batches'})
                    </span>
                    <span className="font-extrabold tabular-nums">
                      Avg lasts ~{avgInfo.avgDays} days
                    </span>
                  </div>
                )}

                {item.notes && (
                  <p className="text-xs text-slate-600 break-words">{item.notes}</p>
                )}

                {/* Lifecycle & Edit Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.status === 'In Stock (Sealed)' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSupply(item.id, {
                            status: 'In Use (Opened)',
                            openedDate: today,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Start Using Today
                      </button>
                    )}

                    {item.status === 'In Use (Opened)' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSupply(item.id, {
                            status: 'Low — Buy Soon',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        Flag Low
                      </button>
                    )}

                    {item.status !== 'Finished / Empty' ? (
                      <button
                        type="button"
                        onClick={() => handleReplenishAndFinishOld(item)}
                        className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100 cursor-pointer"
                        title="Marks this batch empty today and logs a new fresh batch"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Mark Empty &amp; Replenish
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleReplenishAndFinishOld(item)}
                        className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Buy New Batch Today
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEditing(item)}
                      aria-label={`Edit all details of ${item.itemName}`}
                      title="Edit all fields, packaging, dates & notes"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSupply(item.id)}
                      aria-label={`Delete ${item.itemName}`}
                      title="Delete supply"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
