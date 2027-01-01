import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { MASTER_SECTIONS } from '../data/masterPricingData';
import { CatalogItem, MasterSectionId } from '../types/printshop';
import { formatPHP } from '../utils/formatters';
import {
  buildMasterImportPlan,
  downloadMasterTemplateCsv,
  MasterImportOptions,
  ParsedMasterWorkbook,
  parseMasterPricingFile,
  parseWorkbookSheet,
} from '../utils/masterImport';

interface MasterImportModalProps {
  open: boolean;
  catalog: CatalogItem[];
  onClose: () => void;
  onConfirmImport: (
    itemsToSave: CatalogItem[],
    summary: { updatedCount: number; addedCount: number; fileName: string }
  ) => void;
}

export const MasterImportModal: React.FC<MasterImportModalProps> = ({
  open,
  catalog,
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<ParsedMasterWorkbook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [options, setOptions] = useState<MasterImportOptions>({
    addNew: true,
    updateExisting: true,
    preserveBlankFields: true,
    autoCategorize: true,
    defaultSection: 'accessories_textiles',
  });

  const plan = useMemo(() => {
    if (!workbook) return [];
    return buildMasterImportPlan(workbook.rows, catalog, options);
  }, [workbook, catalog, options]);

  const counts = useMemo(() => {
    let updated = 0;
    let added = 0;
    let unchanged = 0;
    let skipped = 0;
    let supplyWarningCount = 0;
    for (const row of plan) {
      if (row.action === 'update') {
        updated += 1;
        if (row.isLikelySupply) supplyWarningCount += 1;
      } else if (row.action === 'add') {
        added += 1;
        if (row.isLikelySupply) supplyWarningCount += 1;
      } else if (row.action === 'unchanged') unchanged += 1;
      else skipped += 1;
    }
    return { updated, added, unchanged, skipped, supplyWarningCount, totalChanges: updated + added };
  }, [plan]);

  if (!open) return null;

  const sectionLabelMap = new Map(MASTER_SECTIONS.map((s) => [s.id, s.shortTitle]));

  const resetAndClose = () => {
    setWorkbook(null);
    setError(null);
    setDragActive(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  };

  const handleFile = async (file: File) => {
    setError(null);
    setParsing(true);
    try {
      const parsed = await parseMasterPricingFile(file);
      if (parsed.rows.length === 0) {
        setWorkbook(parsed);
        setError(
          parsed.detectedColumns.length === 0
            ? 'Could not detect product/price columns. Make sure your file has at least an Item Description (or Name) column and a price or stock column.'
            : 'No item rows were found below the header row.'
        );
      } else {
        setWorkbook(parsed);
      }
    } catch (err) {
      setWorkbook(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to read this file. Please upload a valid .xlsx, .xls, .csv, .tsv, or .json file.'
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (!workbook?.rawBuffer) return;
    setError(null);
    try {
      const reparsed = parseWorkbookSheet(workbook.rawBuffer, workbook.fileName, sheetName);
      setWorkbook(reparsed);
      if (reparsed.rows.length === 0) {
        setError(
          reparsed.detectedColumns.length === 0
            ? `No recognizable product/price columns found in sheet "${sheetName}".`
            : `No item rows found in sheet "${sheetName}".`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch sheet.');
    }
  };

  const handleApply = () => {
    if (!workbook || counts.totalChanges === 0) return;
    const itemsToSave = plan
      .filter((r) => r.action === 'update' || r.action === 'add')
      .map((r) => r.mergedItem);
    onConfirmImport(itemsToSave, {
      updatedCount: counts.updated,
      addedCount: counts.added,
      fileName: workbook.fileName,
    });
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-import-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="master-import-title" className="text-base font-bold text-slate-900">
              Upload Price List &amp; Items
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Import Excel (.xlsx, .xls), CSV, TSV, or JSON files to update prices and add new items. Everything saves automatically offline and syncs to the cloud when online.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* File Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/70'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
            }`}
          >
            <FileSpreadsheet className="h-7 w-7 text-blue-700" />
            <div className="text-sm font-semibold text-slate-900">
              {parsing
                ? 'Reading file...'
                : workbook
                  ? workbook.fileName
                  : 'Drop your Excel, CSV, TSV, or JSON file here'}
            </div>
            <div className="text-xs text-slate-500">
              Works 100% offline. Supports exported Press &amp; Pixel CSVs, Master Costing spreadsheets, and custom price sheets.
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={parsing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{workbook ? 'Choose Another File' : 'Choose File to Upload'}</span>
              </button>
              <button
                type="button"
                onClick={downloadMasterTemplateCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Template (.csv)</span>
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
              className="hidden"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{error}</span>
            </div>
          )}

          {workbook && workbook.rows.length > 0 && (
            <>
              {/* Options & Sheet Picker */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 md:grid-cols-2">
                <div className="space-y-2 text-xs text-slate-700">
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={options.updateExisting}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, updateExisting: e.target.checked }))
                      }
                      className="h-4 w-4 accent-blue-700 cursor-pointer"
                    />
                    <span>Update prices/details for matching existing items</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={options.addNew}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, addNew: e.target.checked }))
                      }
                      className="h-4 w-4 accent-blue-700 cursor-pointer"
                    />
                    <span>Add new items not yet in Master List</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={options.preserveBlankFields}
                      onChange={(e) =>
                        setOptions((prev) => ({
                          ...prev,
                          preserveBlankFields: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-blue-700 cursor-pointer"
                    />
                    <span>Keep existing values when a cell in the file is blank</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={options.autoCategorize}
                      onChange={(e) =>
                        setOptions((prev) => ({
                          ...prev,
                          autoCategorize: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-blue-700 cursor-pointer"
                    />
                    <span>Auto-categorize section &amp; tab from item name</span>
                  </label>
                </div>

                <div className="flex flex-col gap-2 text-xs">
                  {workbook.sheetNames.length > 1 && (
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600">Excel Sheet Tab</span>
                      <select
                        value={workbook.selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                      >
                        {workbook.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-600">
                      Default Section (for new rows without a Section column)
                    </span>
                    <select
                      value={options.defaultSection}
                      onChange={(e) =>
                        setOptions((prev) => ({
                          ...prev,
                          defaultSection: e.target.value as MasterSectionId,
                        }))
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {MASTER_SECTIONS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shortTitle}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {/* Summary Strip */}
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-blue-800">
                  {counts.updated} to update
                </span>
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800">
                  {counts.added} new to add
                </span>
                <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-slate-700">
                  {counts.unchanged} unchanged
                </span>
                {counts.skipped > 0 && (
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-800">
                    {counts.skipped} skipped
                  </span>
                )}
                <span className="text-[11px] font-normal text-slate-500">
                  Detected: {workbook.detectedColumns.join(', ')}
                </span>
              </div>

              {counts.supplyWarningCount > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    {counts.supplyWarningCount} row(s) look like consumables or packaging (ink, sublimation paper, thermal tape, boxes). Those usually belong in the <strong>Supplies &amp; Inks</strong> tab rather than blank product pricing.
                  </span>
                </div>
              )}

              {/* Preview Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-[10px] font-bold tracking-wider text-slate-700 uppercase">
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Item Description</th>
                      <th className="px-2 py-2">Section</th>
                      <th className="px-2 py-2 text-right">Blank</th>
                      <th className="px-2 py-2 text-right">Total Cost</th>
                      <th className="px-2 py-2 text-right">Direct</th>
                      <th className="px-2 py-2 text-right">Reseller 51+</th>
                      <th className="px-2 py-2 text-right">MSRP</th>
                      <th className="px-2 py-2 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {plan.slice(0, 200).map((entry, idx) => {
                      const badge =
                        entry.action === 'add'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : entry.action === 'update'
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : entry.action === 'skip'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200';
                      const label =
                        entry.action === 'add'
                          ? 'New'
                          : entry.action === 'update'
                            ? 'Update'
                            : entry.action === 'skip'
                              ? 'Skip'
                              : 'Same';
                      const item = entry.mergedItem;
                      return (
                        <tr
                          key={`${item.id}-${idx}`}
                          className={entry.action === 'unchanged' ? 'bg-slate-50/40 text-slate-500' : 'hover:bg-slate-50'}
                        >
                          <td className="px-3 py-2 align-top">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${badge}`}
                            >
                              {label}
                            </span>
                            {entry.action === 'update' && entry.changedFields.length > 0 && (
                              <div className="mt-0.5 text-[10px] text-blue-700">
                                {entry.changedFields.slice(0, 3).join(', ')}
                                {entry.changedFields.length > 3 ? ` +${entry.changedFields.length - 3}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            <div>{item.name}</div>
                            {entry.isLikelySupply && (
                              <span className="mt-0.5 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Supply?
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-slate-600">
                            <div className="font-medium text-slate-800">
                              {item.masterSection
                                ? sectionLabelMap.get(item.masterSection) ?? item.category
                                : item.category}
                            </div>
                            <div className="text-[10px] text-slate-500">{item.category}</div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums">
                            {formatPHP(item.blankCost ?? item.cost)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums">
                            {formatPHP(item.cost)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums">
                            {formatPHP(item.directRetail ?? 0)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums">
                            {formatPHP(item.resellerBuy51Plus ?? 0)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums">
                            {formatPHP(item.mandatoryMsrp ?? 0)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums">
                            {item.stockQty}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {plan.length > 200 && (
                  <div className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-center text-[11px] text-slate-500">
                    Showing first 200 of {plan.length} rows. All {counts.totalChanges} change(s) will be applied and auto-saved.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>Auto-saves offline immediately &amp; syncs to cloud when online</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={counts.totalChanges === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {counts.totalChanges > 0
                  ? `Apply & Auto-Save (${counts.totalChanges})`
                  : 'Apply & Auto-Save'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
