import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  ExpenseCategory,
  ExpenseItem,
  ExpensePaymentMethod,
  SalaryCadence,
  SavedOrder,
} from '../types/printshop';
import { formatCompactDate, formatPHP, getLocalDateISO, resolveOrderPayments } from '../utils/formatters';
import { usePersistedSectionState } from '../utils/storage';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Blank Stock',
  'Supplies & Paper',
  'Printer Ink',
  'Packaging & Boxes',
  'Utilities & Rent',
  'Delivery & Shipping',
  'Equipment & Maintenance',
  'Owner Salary',
  'Marketing & Misc',
];

export const EXPENSE_PAYMENTS: ExpensePaymentMethod[] = [
  'GCash',
  'Maya',
  'Cash',
  'Bank Transfer',
];

// Exact items transcribed from the user's 6 uploaded delivery receipts & handwritten slips
export const UPLOADED_RECEIPT_ITEMS: Omit<ExpenseItem, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'rcpt-dr134129-mugs',
    date: '2026-12-28',
    receiptRef: 'DR #134129',
    description: 'White Mug (Black Tag) — 72 pcs @ ₱32.00',
    category: 'Blank Stock',
    paymentMethod: 'GCash',
    amount: 2304,
    supplier: 'Blank Stock Supplier',
    notes: 'Delivered to Sajor Nirdla · Unit cost ₱32 vs ₱35 Master List blank cost.',
  },
  {
    id: 'rcpt-dr134129-shirts',
    date: '2026-12-28',
    receiptRef: 'DR #134129',
    description: 'Kanvas DriFit T-Shirt White 2XL — 5 pcs @ ₱64.00',
    category: 'Blank Stock',
    paymentMethod: 'GCash',
    amount: 320,
    supplier: 'Blank Stock Supplier',
    notes: 'Delivered to Sajor Nirdla · Unit cost ₱64 vs ₱77 Master List blank cost.',
  },
  {
    id: 'rcpt-dr134074-paper',
    date: '2026-12-29',
    receiptRef: 'DR #134074',
    description: 'ID Subli A4 Paper — 1 pack',
    category: 'Supplies & Paper',
    paymentMethod: 'GCash',
    amount: 155,
    supplier: 'Sublimation Supplier',
    notes: 'Delivered to Sajor Nirdla · Sublimation transfer paper.',
  },
  {
    id: 'rcpt-folded-boxes',
    date: '2026-12-21',
    receiptRef: 'Note (50 Box)',
    description: 'Mug / Gift Boxes — 50 pcs @ ₱4.00',
    category: 'Packaging & Boxes',
    paymentMethod: 'GCash',
    amount: 200,
    supplier: 'Packaging Supplier',
    notes: 'Transcribed from folded receipt note ("50 Box - 4 = 200"). Confirm payment method/date if needed.',
  },
  {
    id: 'rcpt-note-121726-mugs',
    date: '2026-12-17',
    receiptRef: 'Note (12-17-26)',
    description: 'White Mug — 36 pcs',
    category: 'Blank Stock',
    paymentMethod: 'Cash',
    amount: 0,
    supplier: 'Blank Stock Supplier',
    notes: 'Handwritten slip ("Pd.") for Sajor Mindla · No price written — click Edit to enter amount paid (ref: ₱32/pc on DR #134129 = ₱1,152).',
  },
  {
    id: 'rcpt-note-121726-mousepads',
    date: '2026-12-17',
    receiptRef: 'Note (12-17-26)',
    description: 'Gaming Mouse Pad (White Edge) — 2 pcs',
    category: 'Blank Stock',
    paymentMethod: 'Cash',
    amount: 0,
    supplier: 'Blank Stock Supplier',
    notes: 'Handwritten slip ("Pd.") for Sajor Mindla · No price written — click Edit to enter amount paid (Master List blank cost: ₱125/pc).',
  },
  {
    id: 'rcpt-note-122126-mousepad',
    date: '2026-12-21',
    receiptRef: 'Note (12-21-26)',
    description: 'Gaming Mouse Pad (White Edge, 3mm) — 1 pc',
    category: 'Blank Stock',
    paymentMethod: 'Cash',
    amount: 0,
    supplier: 'Blank Stock Supplier',
    notes: 'Handwritten slip ("Pd.") for Sajor Nirdla (36 pcs white mug crossed out) · No price written — click Edit to enter amount paid.',
  },
  {
    id: 'rcpt-note-122226-mousepads',
    date: '2026-12-22',
    receiptRef: 'Note (12-22-26)',
    description: 'Gaming Mouse Pad (White Edge, 3mm) — 2 pcs',
    category: 'Blank Stock',
    paymentMethod: 'Cash',
    amount: 0,
    supplier: 'Blank Stock Supplier',
    notes: 'Handwritten slip ("Pd.") for Sajor Nirdla · No price written — click Edit to enter amount paid.',
  },
];

type BudgetPeriod = 'this_month' | 'last_30' | 'all_time';

interface BudgetDraft extends Record<string, unknown> {
  period: BudgetPeriod;
  searchQuery: string;
  categoryFilter: 'All' | ExpenseCategory;
  paymentFilter: 'All' | ExpensePaymentMethod;
  restockPct: number;
  salaryPct: number;
  billsPct: number;
  reservePct: number;
  salaryCadence: SalaryCadence;
  formDate: string;
  formReceiptRef: string;
  formDescription: string;
  formCategory: ExpenseCategory;
  formPayment: ExpensePaymentMethod;
  formAmount: string;
  formSupplier: string;
  formNotes: string;
  editingId: string | null;
  editDate: string;
  editPayment: ExpensePaymentMethod;
  editAmount: string;
}

const DEFAULT_BUDGET_DRAFT: BudgetDraft = {
  period: 'last_30',
  searchQuery: '',
  categoryFilter: 'All',
  paymentFilter: 'All',
  restockPct: 45,
  salaryPct: 30,
  billsPct: 15,
  reservePct: 10,
  salaryCadence: 'semi_monthly',
  formDate: getLocalDateISO(),
  formReceiptRef: '',
  formDescription: '',
  formCategory: 'Blank Stock',
  formPayment: 'GCash',
  formAmount: '',
  formSupplier: '',
  formNotes: '',
  editingId: null,
  editDate: '',
  editPayment: 'Cash',
  editAmount: '',
};

interface BudgetViewProps {
  orders: SavedOrder[];
  expenses: ExpenseItem[];
  onAddExpense: (item: ExpenseItem) => void;
  onUpdateExpense?: (expenseId: string, patch: Partial<ExpenseItem>) => void;
  onImportReceiptsBatch: (items: ExpenseItem[]) => void;
  onDeleteExpense: (expenseId: string) => void;
}

function getNextPaydayInfo(cadence: SalaryCadence): { label: string; scheduleNote: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  const fmt = (d: Date) =>
    d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

  if (cadence === 'weekly') {
    const daysUntilSaturday = (6 - now.getDay() + 7) % 7 || 7;
    const nextSat = new Date(year, month, day + daysUntilSaturday);
    return {
      label: fmt(nextSat),
      scheduleNote: 'Pay yourself every Saturday from cleared orders of that week.',
    };
  }

  if (cadence === 'monthly') {
    const lastDayThisMonth = new Date(year, month + 1, 0);
    const target = day < lastDayThisMonth.getDate() ? lastDayThisMonth : new Date(year, month + 2, 0);
    return {
      label: fmt(target),
      scheduleNote: 'Pay yourself once a month after checking remaining stock and studio bills.',
    };
  }

  // Semi-monthly: 15th & last day of month (standard PH rhythm)
  const lastDay = new Date(year, month + 1, 0).getDate();
  if (day < 15) {
    return {
      label: fmt(new Date(year, month, 15)),
      scheduleNote: '15th & end of month — matches typical Cebu supplier restock & utility cycles.',
    };
  }
  if (day < lastDay) {
    return {
      label: fmt(new Date(year, month, lastDay)),
      scheduleNote: '15th & end of month — matches typical Cebu supplier restock & utility cycles.',
    };
  }
  return {
    label: fmt(new Date(year, month + 1, 15)),
    scheduleNote: '15th & end of month — matches typical Cebu supplier restock & utility cycles.',
  };
}

function isDateInPeriod(isoDate: string, period: BudgetPeriod): boolean {
  if (period === 'all_time') return true;
  if (!isoDate) return false;
  const now = new Date();
  if (period === 'this_month') {
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return isoDate.startsWith(ym);
  }
  // last_30
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  const parsed = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
  return parsed >= cutoff;
}

function exportExpensesCsv(items: ExpenseItem[]) {
  const headers = [
    'Date',
    'Receipt / DR #',
    'Description',
    'Category',
    'Payment Method',
    'Amount (PHP)',
    'Supplier',
    'Notes',
  ];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(','),
    ...items.map((e) =>
      [
        e.date,
        e.receiptRef || '—',
        e.description,
        e.category,
        e.paymentMethod,
        e.amount.toFixed(2),
        e.supplier || '—',
        e.notes || '',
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
  a.download = `Press_and_Pixel_Receipts_Budget_${getLocalDateISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const BudgetView: React.FC<BudgetViewProps> = ({
  orders,
  expenses,
  onAddExpense,
  onUpdateExpense,
  onImportReceiptsBatch,
  onDeleteExpense,
}) => {
  const [draft, setDraft] = usePersistedSectionState<BudgetDraft>('budget', DEFAULT_BUDGET_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const editingId = draft.editingId;
  const editDate = draft.editDate;
  const editPayment = draft.editPayment;
  const editAmount = draft.editAmount;
  const setEditingId = (val: string | null) =>
    setDraft((prev) => ({ ...prev, editingId: val }));
  const setEditDate = (val: string) => setDraft((prev) => ({ ...prev, editDate: val }));
  const setEditPayment = (val: ExpensePaymentMethod) =>
    setDraft((prev) => ({ ...prev, editPayment: val }));
  const setEditAmount = (val: string) => setDraft((prev) => ({ ...prev, editAmount: val }));

  const missingUploadedReceipts = useMemo(() => {
    const existingIds = new Set(expenses.map((e) => e.id));
    return UPLOADED_RECEIPT_ITEMS.filter((item) => !existingIds.has(item.id));
  }, [expenses]);

  const missingReceiptsTotal = useMemo(
    () => missingUploadedReceipts.reduce((sum, item) => sum + item.amount, 0),
    [missingUploadedReceipts]
  );

  const missingUnpricedCount = useMemo(
    () => missingUploadedReceipts.filter((item) => item.amount <= 0).length,
    [missingUploadedReceipts]
  );

  const loggedUnpricedCount = useMemo(
    () => expenses.filter((e) => e.amount <= 0).length,
    [expenses]
  );

  // Real cash collected from saved non-cancelled orders in selected period
  const cashCollected = useMemo(() => {
    let total = 0;
    for (const order of orders) {
      if (order.status === 'Cancelled') continue;
      if (!isDateInPeriod(order.customer.orderDate, draft.period)) continue;
      const resolved = resolveOrderPayments({
        grandTotal: order.totals.grandTotal,
        requiredDownpayment: order.totals.requiredDownpayment,
        dpPaidAmount: order.dpPaidAmount,
        downpaymentPaid: order.downpaymentPaid,
        deliveryPaidAmount: order.deliveryPaidAmount,
        status: order.status,
      });
      total += resolved.totalReceived;
    }
    return Number(total.toFixed(2));
  }, [orders, draft.period]);

  const periodExpenses = useMemo(
    () => expenses.filter((e) => isDateInPeriod(e.date, draft.period)),
    [expenses, draft.period]
  );

  const summary = useMemo(() => {
    let operatingTotal = 0;
    let salaryPaidTotal = 0;
    const byCategory = new Map<ExpenseCategory, number>();
    const byPayment = new Map<ExpensePaymentMethod, number>();

    for (const e of periodExpenses) {
      byCategory.set(e.category, (byCategory.get(e.category) || 0) + e.amount);
      byPayment.set(e.paymentMethod, (byPayment.get(e.paymentMethod) || 0) + e.amount);
      if (e.category === 'Owner Salary') {
        salaryPaidTotal += e.amount;
      } else {
        operatingTotal += e.amount;
      }
    }

    operatingTotal = Number(operatingTotal.toFixed(2));
    salaryPaidTotal = Number(salaryPaidTotal.toFixed(2));
    const netCashProfit = Number((cashCollected - operatingTotal).toFixed(2));
    const cashOnHandAfterAll = Number((cashCollected - operatingTotal - salaryPaidTotal).toFixed(2));

    return {
      operatingTotal,
      salaryPaidTotal,
      netCashProfit,
      cashOnHandAfterAll,
      byCategory,
      byPayment,
    };
  }, [periodExpenses, cashCollected]);

  const splitSum =
    Math.max(0, Number(draft.restockPct) || 0) +
    Math.max(0, Number(draft.salaryPct) || 0) +
    Math.max(0, Number(draft.billsPct) || 0) +
    Math.max(0, Number(draft.reservePct) || 0);

  const positiveProfit = Math.max(0, summary.netCashProfit);
  const restockTarget = Number((positiveProfit * ((Number(draft.restockPct) || 0) / 100)).toFixed(2));
  const salaryTarget = Number((positiveProfit * ((Number(draft.salaryPct) || 0) / 100)).toFixed(2));
  const billsTarget = Number((positiveProfit * ((Number(draft.billsPct) || 0) / 100)).toFixed(2));
  const reserveTarget = Number((positiveProfit * ((Number(draft.reservePct) || 0) / 100)).toFixed(2));
  const salaryRemaining = Math.max(0, Number((salaryTarget - summary.salaryPaidTotal).toFixed(2)));
  const safeToPaySalary = Math.max(
    0,
    Math.min(salaryRemaining, Math.max(0, summary.cashOnHandAfterAll))
  );

  const payday = useMemo(() => getNextPaydayInfo(draft.salaryCadence), [draft.salaryCadence]);

  const filteredExpenses = useMemo(() => {
    const q = draft.searchQuery.trim().toLowerCase();
    return [...periodExpenses]
      .filter((e) => {
        if (draft.categoryFilter !== 'All' && e.category !== draft.categoryFilter) return false;
        if (draft.paymentFilter !== 'All' && e.paymentMethod !== draft.paymentFilter) return false;
        if (q) {
          const hay = `${e.description} ${e.receiptRef} ${e.supplier} ${e.notes} ${e.category} ${e.paymentMethod}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }, [periodExpenses, draft.categoryFilter, draft.paymentFilter, draft.searchQuery]);

  const categoryRows = useMemo(() => {
    const totalAll = summary.operatingTotal + summary.salaryPaidTotal;
    return EXPENSE_CATEGORIES.map((cat) => {
      const amount = Number((summary.byCategory.get(cat) || 0).toFixed(2));
      return {
        category: cat,
        amount,
        sharePct: totalAll > 0 ? (amount / totalAll) * 100 : 0,
      };
    })
      .filter((r) => r.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [summary]);

  const handleSubmitReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    const desc = draft.formDescription.trim();
    const amount = Math.max(0, Number(draft.formAmount) || 0);
    if (!desc) {
      setFormError('Enter a short description for this receipt or expense.');
      return;
    }
    if (amount <= 0) {
      setFormError('Enter an amount greater than ₱0.00.');
      return;
    }
    setFormError(null);
    const nowIso = new Date().toISOString();
    const item: ExpenseItem = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: draft.formDate || getLocalDateISO(),
      receiptRef: draft.formReceiptRef.trim(),
      description: desc.slice(0, 200),
      category: draft.formCategory,
      paymentMethod: draft.formPayment,
      amount: Number(amount.toFixed(2)),
      supplier: draft.formSupplier.trim().slice(0, 160),
      notes: draft.formNotes.trim().slice(0, 500),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onAddExpense(item);
    setDraft((prev) => ({
      ...prev,
      formReceiptRef: '',
      formDescription: '',
      formAmount: '',
      formNotes: '',
    }));
  };

  const handleImportUploadedReceipts = () => {
    if (missingUploadedReceipts.length === 0) return;
    const nowIso = new Date().toISOString();
    const toAdd: ExpenseItem[] = missingUploadedReceipts.map((r) => ({
      ...r,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));
    onImportReceiptsBatch(toAdd);
  };

  const startEditRow = (entry: ExpenseItem) => {
    setConfirmDeleteId(null);
    setDraft((prev) => ({
      ...prev,
      editingId: entry.id,
      editDate: entry.date,
      editPayment: entry.paymentMethod,
      editAmount: entry.amount > 0 ? String(entry.amount) : '',
    }));
  };

  const saveEditRow = (entry: ExpenseItem) => {
    if (!onUpdateExpense) {
      setDraft((prev) => ({ ...prev, editingId: null, editAmount: '' }));
      return;
    }
    const parsed = Number(editAmount);
    const safeAmount = Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : 0;
    onUpdateExpense(entry.id, {
      date: editDate || entry.date,
      paymentMethod: editPayment,
      amount: safeAmount,
    });
    setDraft((prev) => ({ ...prev, editingId: null, editAmount: '' }));
  };

  const handleRecordSalaryPayout = () => {
    if (safeToPaySalary <= 0) return;
    const nowIso = new Date().toISOString();
    const payout: ExpenseItem = {
      id: `sal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: getLocalDateISO(),
      receiptRef: `PAY-${getLocalDateISO().replace(/-/g, '')}`,
      description: `Owner Salary Draw (${draft.salaryCadence === 'weekly' ? 'Weekly' : draft.salaryCadence === 'monthly' ? 'Monthly' : 'Semi-Monthly'})`,
      category: 'Owner Salary',
      paymentMethod: 'GCash',
      amount: Number(safeToPaySalary.toFixed(2)),
      supplier: 'Press & Pixel Cebu',
      notes: `Auto-logged from ${draft.salaryPct}% Owner Salary budget bucket.`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onAddExpense(payout);
  };

  const periodLabel =
    draft.period === 'this_month'
      ? 'This Month'
      : draft.period === 'last_30'
        ? 'Last 30 Days'
        : 'All Time';

  return (
    <div className="space-y-5">
      {/* Header & Period Filter */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              Receipts, Expenses &amp; Salary Budget
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Track every supplier receipt, compare real cash collected against spending, and pay yourself a safe, scheduled owner salary.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['this_month', 'last_30', 'all_time'] as BudgetPeriod[]).map((p) => {
              const active = draft.period === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, period: p }))}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p === 'this_month' ? 'This Month' : p === 'last_30' ? 'Last 30 Days' : 'All Time'}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => exportExpensesCsv(filteredExpenses)}
              disabled={filteredExpenses.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* KPI Summary */}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Cash Collected ({periodLabel})
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-emerald-700 tabular-nums">
              {formatPHP(cashCollected)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Paid orders &amp; downpayments</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Operating Expenses
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-rose-700 tabular-nums">
              {formatPHP(summary.operatingTotal)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Stock, ink, paper, boxes &amp; bills</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              Net Cash Profit
            </div>
            <div
              className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
                summary.netCashProfit >= 0 ? 'text-slate-900' : 'text-rose-700'
              }`}
            >
              {formatPHP(summary.netCashProfit)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Collected minus operating costs</div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5">
            <div className="text-[11px] font-semibold text-blue-800 uppercase tracking-wide">
              Owner Salary Paid
            </div>
            <div className="mt-1 font-mono text-xl font-extrabold text-blue-900 tabular-nums">
              {formatPHP(summary.salaryPaidTotal)}
            </div>
            <div className="mt-0.5 text-[11px] text-blue-700 tabular-nums">
              Target ({draft.salaryPct}%): {formatPHP(salaryTarget)}
            </div>
          </div>
        </div>
      </section>

      {/* One-Click Import for Uploaded Receipts */}
      {missingUploadedReceipts.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Receipt className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
              <div className="text-xs text-amber-950">
                <div className="font-bold">
                  Ready to log your uploaded receipts ({missingUploadedReceipts.length} item{missingUploadedReceipts.length === 1 ? '' : 's'}
                  {missingReceiptsTotal > 0 ? ` · ${formatPHP(missingReceiptsTotal)}` : ''}
                  {missingUnpricedCount > 0 ? ` + ${missingUnpricedCount} awaiting amount` : ''})
                </div>
                <p className="mt-0.5 text-amber-900">
                  Includes DR #134129, DR #134074, 50 Boxes note, plus handwritten paid slips from Dec 17 (36 White Mugs + 2 Gaming Mouse Pads), Dec 21 (1 Gaming Mouse Pad 3mm), and Dec 22 (2 Gaming Mouse Pads 3mm). Handwritten slips have no printed price — tap <strong>Edit</strong> in the table below to enter the exact amounts paid.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleImportUploadedReceipts}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Receipts to Log</span>
            </button>
          </div>
        </section>
      )}

      {/* Profit-Split Budget & Owner Salary Planner */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Wallet className="h-4 w-4 text-blue-700" />
                <span>Profit-Split Budget ({periodLabel})</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Every peso of Net Cash Profit is split into 4 buckets so you never run out of restock money.
              </p>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                Math.abs(splitSum - 100) < 0.01
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              Total: {splitSum}%
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                key: 'restockPct' as const,
                label: 'Restock & Supplies Fund',
                hint: 'Blank mugs, shirts, ink, paper, boxes',
                value: draft.restockPct,
                target: restockTarget,
                tone: 'border-slate-200 bg-slate-50/60',
                amountTone: 'text-slate-900',
              },
              {
                key: 'salaryPct' as const,
                label: 'Owner Salary (Pay Yourself)',
                hint: 'Your personal take-home pay',
                value: draft.salaryPct,
                target: salaryTarget,
                tone: 'border-blue-200 bg-blue-50/50',
                amountTone: 'text-blue-900',
              },
              {
                key: 'billsPct' as const,
                label: 'Studio Bills & Buffer',
                hint: 'Electricity, internet, tape, misprints',
                value: draft.billsPct,
                target: billsTarget,
                tone: 'border-slate-200 bg-slate-50/60',
                amountTone: 'text-slate-900',
              },
              {
                key: 'reservePct' as const,
                label: 'Growth / Emergency Reserve',
                hint: 'Heat press parts, upgrades, slow months',
                value: draft.reservePct,
                target: reserveTarget,
                tone: 'border-slate-200 bg-slate-50/60',
                amountTone: 'text-slate-900',
              },
            ].map((bucket) => (
              <div key={bucket.key} className={`rounded-lg border p-3.5 ${bucket.tone}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">{bucket.label}</span>
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={`${bucket.label} percent`}
                      value={bucket.value}
                      onChange={(e) => {
                        const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                        setDraft((prev) => ({ ...prev, [bucket.key]: val }));
                      }}
                      className="w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-right font-mono text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none tabular-nums"
                    />
                    <span className="text-xs font-semibold text-slate-500">%</span>
                  </div>
                </div>
                <div className={`mt-1.5 font-mono text-lg font-extrabold tabular-nums ${bucket.amountTone}`}>
                  {formatPHP(bucket.target)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">{bucket.hint}</div>
              </div>
            ))}
          </div>

          {Math.abs(splitSum - 100) >= 0.01 && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Your budget percentages add up to {splitSum}%. Adjust them so they equal 100%.</span>
            </div>
          )}
        </div>

        {/* Owner Payday Schedule Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CalendarClock className="h-4 w-4 text-blue-700" />
              <span>When &amp; How Much to Pay Yourself</span>
            </h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'weekly', label: 'Weekly (Sat)' },
                  { id: 'semi_monthly', label: '15th & 30th' },
                  { id: 'monthly', label: 'Monthly' },
                ] as { id: SalaryCadence; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, salaryCadence: opt.id }))}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    draft.salaryCadence === opt.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Next Payday</span>
                <span className="font-bold text-slate-900">{payday.label}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Salary Bucket ({draft.salaryPct}%)</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatPHP(salaryTarget)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Already Paid ({periodLabel})</span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  − {formatPHP(summary.salaryPaidTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
                <span className="font-bold text-slate-900">Safe to Pay Now</span>
                <span className="font-mono text-base font-extrabold text-emerald-700 tabular-nums">
                  {formatPHP(safeToPaySalary)}
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
              {payday.scheduleNote}
            </p>
          </div>

          <div className="mt-4 space-y-2">
            {summary.netCashProfit <= 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Hold off on paying salary for this period until collected customer payments exceed your operating expenses ({formatPHP(summary.operatingTotal)}).
                </span>
              </div>
            ) : safeToPaySalary > 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Safe payout ready! Recording {formatPHP(safeToPaySalary)} leaves {formatPHP(Math.max(0, summary.cashOnHandAfterAll - safeToPaySalary))} inside your studio funds.
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleRecordSalaryPayout}
              disabled={safeToPaySalary <= 0}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>
                {safeToPaySalary > 0
                  ? `Record Salary Payout (${formatPHP(safeToPaySalary)})`
                  : 'No Salary Payout Available Yet'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Log New Receipt Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-bold text-slate-900">Log a Receipt or Expense</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Add supplier delivery receipts, ink refills, electric bills, shipping fees, or owner salary draws. Auto-saves offline and syncs to your studio cloud.
        </p>

        <form onSubmit={handleSubmitReceipt} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-600">Date</span>
            <input
              type="date"
              value={draft.formDate}
              onChange={(e) => setDraft((prev) => ({ ...prev, formDate: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-600">Receipt / DR #</span>
            <input
              type="text"
              placeholder="e.g. DR #134129"
              value={draft.formReceiptRef}
              onChange={(e) => setDraft((prev) => ({ ...prev, formReceiptRef: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs sm:col-span-2">
            <span className="font-semibold text-slate-600">Item / Description *</span>
            <input
              type="text"
              placeholder="e.g. 72 pcs White Mug @ ₱32 or VECO Electric Bill"
              value={draft.formDescription}
              onChange={(e) => setDraft((prev) => ({ ...prev, formDescription: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-600">Category</span>
            <select
              value={draft.formCategory}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, formCategory: e.target.value as ExpenseCategory }))
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-600">Paid Via</span>
            <select
              value={draft.formPayment}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, formPayment: e.target.value as ExpensePaymentMethod }))
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {EXPENSE_PAYMENTS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-600">Amount (₱) *</span>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={draft.formAmount}
              onChange={(e) => setDraft((prev) => ({ ...prev, formAmount: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-slate-600">Supplier / Note</span>
            <input
              type="text"
              placeholder="Optional supplier or note"
              value={draft.formSupplier}
              onChange={(e) => setDraft((prev) => ({ ...prev, formSupplier: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-4">
            <div className="text-xs text-rose-700">{formError || ''}</div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Receipt / Expense</span>
            </button>
          </div>
        </form>
      </section>

      {/* Breakdown & Ledger */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        {categoryRows.length > 0 && (
          <div className="space-y-2 border-b border-slate-100 pb-4">
            <h2 className="text-sm font-bold text-slate-900">Where Your Money Went ({periodLabel})</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {categoryRows.map((row) => (
                <div key={row.category} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">{row.category}</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatPHP(row.amount)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${
                        row.category === 'Owner Salary' ? 'bg-blue-600' : 'bg-slate-700'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, row.sharePct))}%` }}
                    />
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                    {row.sharePct.toFixed(0)}% of total outflow
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Receipt &amp; Expense Ledger ({filteredExpenses.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search receipt or item..."
                value={draft.searchQuery}
                onChange={(e) => setDraft((prev) => ({ ...prev, searchQuery: e.target.value }))}
                className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by expense category"
              value={draft.categoryFilter}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  categoryFilter: e.target.value as 'All' | ExpenseCategory,
                }))
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="All">All Categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by payment method"
              value={draft.paymentFilter}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  paymentFilter: e.target.value as 'All' | ExpensePaymentMethod,
                }))
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="All">All Payments</option>
              {EXPENSE_PAYMENTS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loggedUnpricedCount > 0 && (
          <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
            {loggedUnpricedCount} handwritten slip item{loggedUnpricedCount === 1 ? '' : 's'} still {loggedUnpricedCount === 1 ? 'needs an' : 'need'} exact peso amount. Click the pencil icon on each row to fill it in so your profit and salary math stay accurate.
          </div>
        )}

        {filteredExpenses.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
            No receipts or expenses logged for this filter yet. Add one above or click <strong>Add Receipts to Log</strong> to import your uploaded receipts.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[700px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Receipt #</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Paid Via</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredExpenses.map((entry) => {
                  const isEditing = editingId === entry.id;
                  return (
                  <tr key={entry.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">
                      {isEditing ? (
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
                        />
                      ) : (
                        formatCompactDate(entry.date)
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] font-semibold text-slate-700">
                      {entry.receiptRef || '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{entry.description}</div>
                      {(entry.supplier || entry.notes) && (
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {[entry.supplier, entry.notes].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${
                          entry.category === 'Owner Salary'
                            ? 'border-blue-200 bg-blue-50 text-blue-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {entry.category}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">
                      {isEditing ? (
                        <select
                          aria-label="Edit payment method"
                          value={editPayment}
                          onChange={(e) => setEditPayment(e.target.value as ExpensePaymentMethod)}
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
                        >
                          {EXPENSE_PAYMENTS.map((pm) => (
                            <option key={pm} value={pm}>
                              {pm}
                            </option>
                          ))}
                        </select>
                      ) : (
                        entry.paymentMethod
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right font-mono font-bold text-slate-900 tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditRow(entry);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          className="w-24 rounded border border-blue-500 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 focus:outline-none"
                        />
                      ) : entry.amount > 0 ? (
                        formatPHP(entry.amount)
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditRow(entry)}
                          className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                        >
                          Enter amount
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => saveEditRow(entry)}
                            aria-label={`Save ${entry.description}`}
                            className="rounded bg-blue-700 p-1 text-white hover:bg-blue-800 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel edit"
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : confirmDeleteId === entry.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteExpense(entry.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-800 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {onUpdateExpense && (
                            <button
                              type="button"
                              onClick={() => startEditRow(entry)}
                              aria-label={`Edit ${entry.description}`}
                              className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            aria-label={`Delete ${entry.description}`}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
