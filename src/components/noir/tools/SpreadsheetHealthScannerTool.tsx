"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Printer,
  Search,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { formatCompactMoney, formatMoney, pluralize } from "@/lib/financeMath";
import { parseCleanNumber } from "@/lib/tabularParser";
import {
  buildScannerFindingsCsv,
  buildScannerXlsxBytes,
  SCANNER_CATEGORY_LABELS,
  scanSpreadsheetHealthClient,
  SMB_SCANNER_SAMPLES,
} from "@/lib/sheetScannerEngine";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { runScanSheetTask } from "@/lib/workerClient";
import type {
  ScannerCheckCategory,
  ScannerColumnRole,
  ScannerFlagItem,
  SheetScanResult,
} from "@/types/tools";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface SpreadsheetHealthScannerToolProps {
  dark: boolean;
  initialSampleId?: "d2c_payouts" | "smb_bank" | "gst_purchases";
  incomingFile?: File | null;
}

const ROLE_OPTIONS: Array<{ value: ScannerColumnRole; label: string }> = [
  { value: "ignore", label: "Ignore" },
  { value: "date", label: "Date" },
  { value: "entity", label: "Party / SKU" },
  { value: "doc_id", label: "Invoice / Ref #" },
  { value: "gross", label: "Gross / Taxable" },
  { value: "cost", label: "Cost / COGS" },
  { value: "discount_pct", label: "Discount %" },
  { value: "tax", label: "Total Tax" },
  { value: "cgst", label: "CGST" },
  { value: "sgst", label: "SGST" },
  { value: "igst", label: "IGST" },
  { value: "net_total", label: "Net / Invoice Total" },
  { value: "debit", label: "Withdrawal (Dr)" },
  { value: "credit", label: "Deposit (Cr)" },
  { value: "closing_balance", label: "Closing Balance" },
  { value: "gstin", label: "GSTIN" },
];

export function SpreadsheetHealthScannerTool({
  dark,
  initialSampleId = "d2c_payouts",
  incomingFile = null,
}: SpreadsheetHealthScannerToolProps) {
  const initialSample =
    SMB_SCANNER_SAMPLES.find((s) => s.id === initialSampleId) ?? SMB_SCANNER_SAMPLES[0];
  const [activeSampleId, setActiveSampleId] = useState<
    "d2c_payouts" | "smb_bank" | "gst_purchases" | null
  >(incomingFile ? null : initialSample.id);
  const [rawPayload, setRawPayload] = useState<{
    bytes?: Uint8Array;
    text?: string;
    filename: string;
    sampleId?: "d2c_payouts" | "smb_bank" | "gst_purchases" | null;
  } | null>(() =>
    incomingFile
      ? null
      : {
          text: initialSample.csvText,
          filename: initialSample.filename,
          sampleId: initialSample.id,
        }
  );
  const [overrides, setOverrides] = useState<Record<string, ScannerColumnRole>>({});
  const [showRoleEditor, setShowRoleEditor] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | ScannerCheckCategory>("ALL");
  const [selectedFlag, setSelectedFlag] = useState<ScannerFlagItem | null>(null);
  const [rowSearch, setRowSearch] = useState("");
  const [result, setResult] = useState<SheetScanResult | null>(() =>
    incomingFile
      ? null
      : scanSpreadsheetHealthClient({
          text: initialSample.csvText,
          filename: initialSample.filename,
          sampleId: initialSample.id,
        })
  );
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const executeScan = useCallback(
    async (
      payload: {
        bytes?: Uint8Array;
        text?: string;
        filename: string;
        sampleId?: "d2c_payouts" | "smb_bank" | "gst_purchases" | null;
      },
      colOverrides?: Record<string, ScannerColumnRole>
    ) => {
      setBusy(true);
      setError(null);
      setSelectedFlag(null);
      try {
        const res = await runScanSheetTask({
          ...payload,
          columnOverrides: colOverrides,
        });
        setResult(res);
      } catch (err: unknown) {
        setResult(null);
        setError(
          err instanceof Error ? err.message : "Could not scan this spreadsheet locally."
        );
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const loadSample = useCallback(
    (id: "d2c_payouts" | "smb_bank" | "gst_purchases") => {
      const sample = SMB_SCANNER_SAMPLES.find((s) => s.id === id) ?? SMB_SCANNER_SAMPLES[0];
      const payload = {
        text: sample.csvText,
        filename: sample.filename,
        sampleId: sample.id,
      };
      setActiveSampleId(sample.id);
      setRawPayload(payload);
      setOverrides({});
      setCategoryFilter("ALL");
      void executeScan(payload);
    },
    [executeScan]
  );

  const handleFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setActiveSampleId(null);
      setOverrides({});
      setCategoryFilter("ALL");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const payload = { bytes, filename: file.name, sampleId: null as null };
      setRawPayload(payload);
      void executeScan(payload);
    },
    [executeScan]
  );

  useEffect(() => {
    if (!incomingFile) return;
    let cancelled = false;
    void incomingFile.arrayBuffer().then(async (buf) => {
      if (cancelled) return;
      const bytes = new Uint8Array(buf);
      const payload = { bytes, filename: incomingFile.name, sampleId: null as null };
      setActiveSampleId(null);
      setOverrides({});
      setCategoryFilter("ALL");
      setRawPayload(payload);
      await executeScan(payload);
    });
    return () => {
      cancelled = true;
    };
  }, [incomingFile, executeScan]);

  const handleRoleChange = (col: string, role: ScannerColumnRole) => {
    const next = { ...overrides, [col]: role };
    setOverrides(next);
    if (rawPayload) {
      void executeScan(rawPayload, next);
    }
  };

  const diagnosticFlags = useMemo(
    () =>
      result
        ? result.flags.filter((f) => f.category !== "pareto_concentration")
        : [],
    [result]
  );

  const filteredFlags = useMemo(() => {
    if (!result) return [];
    if (categoryFilter === "ALL") return diagnosticFlags;
    return result.flags.filter((f) => f.category === categoryFilter);
  }, [result, diagnosticFlags, categoryFilter]);

  const filteredPreviewRows = useMemo(() => {
    if (!result) return [];
    const q = rowSearch.trim().toLowerCase();
    if (!q) return result.sampleRows;
    return result.sampleRows.filter((r) =>
      Object.values(r.cells).some((v) => v.toLowerCase().includes(q))
    );
  }, [result, rowSearch]);

  const diagnosticCount = diagnosticFlags.length;

  const handleExportXlsx = () => {
    if (!result) return;
    const safeName = result.filename
      .replace(/\.[^.]+$/, "")
      .replace(/[^A-Za-z0-9_-]+/g, "_");
    triggerBlobDownload(
      buildScannerXlsxBytes(result),
      `RuleFolio_Diagnostic_${safeName}.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  };

  const handleExportCsv = () => {
    if (!result) return;
    const safeName = result.filename
      .replace(/\.[^.]+$/, "")
      .replace(/[^A-Za-z0-9_-]+/g, "_");
    triggerBlobDownload(
      buildScannerFindingsCsv(result),
      `RuleFolio_Diagnostic_${safeName}.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  const cardCls = dark
    ? "border-[#c8a464]/24 bg-[#1a1816]/92 text-[#f4efe6] backdrop-blur-[2px]"
    : "border-[#8f6a2a]/22 bg-[#ffffff]/94 text-[#181512] backdrop-blur-[2px]";
  const insetCls = dark
    ? "border-[#c8a464]/20 bg-[#121110]/90 text-[#f4efe6]"
    : "border-[#8f6a2a]/18 bg-[#f5f1e8]/90 text-[#181512]";
  const mutedCls = dark ? "text-[#b7afa2]" : "text-[#4a453e]";
  const brassText = dark ? "text-[#c8a464]" : "text-[#8f6a2a]";
  const redText = dark ? "text-[#f43f5e]" : "text-[#e11d48]";
  const greenText = dark ? "text-[#10b981]" : "text-[#059669]";
  const contrastPlateCls = dark ? "noir-parchment-plate" : "noir-espresso-plate";
  const plateMuted = dark ? "text-[#5c5347]" : "text-[#b7afa2]";
  const plateInset = dark
    ? "border-[#181512]/16 bg-[#eae3d6]"
    : "border-[#c8a464]/25 bg-[#121110]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  return (
    <div className="space-y-5">
      <div
        role="note"
        className={`no-print flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <Info className={`h-4 w-4 shrink-0 ${brassText}`} />
        <span>
          <strong>On-Device Pure-Math Diagnostic Scanner (Zero AI):</strong> Runs 7 deterministic
          arithmetic checks inside your browser Web Worker (duplicates, line-item math variance,
          running-balance discontinuity, offline GSTIN checksum, negative margin, above-baseline
          discount outlier, and 80/20 concentration). Diagnostic draft only — not a statutory audit.
        </span>
      </div>

      {/* Dropzone & 3 SMB Samples */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer?.files?.[0];
          if (dropped) void handleFile(dropped);
        }}
        className={`no-print rounded-lg border p-5 text-xs transition-colors ${cardCls} ${
          dragActive ? "ring-2 ring-[#c8a464]/60" : ""
        }`}
      >
        <input
          aria-label="Upload local spreadsheet to scan"
          ref={fileInputRef}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xlsm"
          className="hidden"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl">On-Device Spreadsheet Health Scanner</h2>
            <p className={`mt-1 max-w-[66ch] ${mutedCls}`}>
              Drop any local <span className="font-mono">.csv</span>,{" "}
              <span className="font-mono">.tsv</span>, or macro-free{" "}
              <span className="font-mono">.xlsx</span> business sheet — or load one of the 3 SMB
              sample ledgers below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MagneticButton
              strength={6}
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 font-medium ${mainCta}`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{busy ? "Scanning in Worker..." : "Pick Local Spreadsheet"}</span>
            </MagneticButton>
            {result && (
              <>
                <button
                  type="button"
                  onClick={handleExportXlsx}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 font-medium ${insetCls}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 font-medium ${insetCls}`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>.csv</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 font-medium ${insetCls}`}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 3 SMB 1-Click Sample Pills */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {SMB_SCANNER_SAMPLES.map((s) => {
            const active = activeSampleId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => loadSample(s.id)}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  active
                    ? dark
                      ? "border-[#c8a464] bg-[#c8a464]/14"
                      : "border-[#8f6a2a] bg-[#8f6a2a]/10"
                    : insetCls
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{s.label}</span>
                  <span className={`font-mono text-[10px] ${brassText}`}>1-Click Sample</span>
                </div>
                <p className={`mt-1 text-[11px] leading-snug ${mutedCls}`}>{s.subtitle}</p>
              </button>
            );
          })}
        </div>

        {error && (
          <p role="alert" className={`mt-3 ${redText}`}>
            {error}
          </p>
        )}
      </div>

      {/* Loading Worker Shimmer */}
      {busy && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton-shimmer h-24 rounded-lg border border-current/10" />
            ))}
          </div>
          <div className="skeleton-shimmer h-64 rounded-lg border border-current/10" />
        </div>
      )}

      {/* Results View */}
      {!busy && result && (
        <div className="space-y-5">
          {/* Status + Column Role Inspector Toggle */}
          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${cardCls}`}>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="font-semibold">{result.filename}</span>
              <span className={mutedCls}>·</span>
              <span>{pluralize(result.rowsScanned, "row")}</span>
              <span className={mutedCls}>·</span>
              <span>{result.durationMs} ms local</span>
              {result.preambleRowsStripped > 0 && (
                <>
                  <span className={mutedCls}>·</span>
                  <span className={mutedCls}>
                    {pluralize(result.preambleRowsStripped, "banner row")} skipped
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowRoleEditor((v) => !v)}
              className={`no-print inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium ${insetCls}`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>{showRoleEditor ? "Hide Column Roles" : "Column Roles"}</span>
            </button>
          </div>

          {showRoleEditor && (
            <div className={`no-print rounded-lg border p-4 text-xs ${cardCls}`}>
              <div className="mb-2.5 font-medium">
                Detected Column Roles (override to re-run local math instantly)
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                {result.headers.map((h) => (
                  <label key={h} className="block">
                    <span className={`block truncate text-[10px] ${mutedCls}`} title={h}>
                      {h}
                    </span>
                    <select
                      aria-label={`Column role for ${h}`}
                      value={result.columnRoles[h] || "ignore"}
                      onChange={(e) => handleRoleChange(h, e.target.value as ScannerColumnRole)}
                      className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] ${insetCls}`}
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          {result.unrecognizedColumns && (
            <div
              role="alert"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-xs ${
                dark
                  ? "border-[#f59e0b]/45 bg-[#241c12]/90 text-[#fde68a]"
                  : "border-[#d97706]/40 bg-[#fffbeb] text-[#92400e]"
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>No amount, date, tax, or party columns were detected</strong> in{" "}
                  <span className="font-mono">{result.filename}</span>. Open{" "}
                  <strong>Column Roles</strong> to map your columns before relying on zero-flag
                  counts.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowRoleEditor(true)}
                className={`rounded border border-current/30 px-2.5 py-1 text-[11px] font-medium`}
              >
                Open Column Roles
              </button>
            </div>
          )}

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <NoirTiltCard maxTilt={1.3} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className={`truncate text-xs ${mutedCls}`}>{result.primaryMetricLabel}</div>
              <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
                {formatCompactMoney(result.primaryMetricTotal, result.currency)}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {pluralize(result.rowsScanned, "scanned row")}
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.3} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className={`truncate text-xs ${mutedCls}`}>{result.secondaryMetricLabel}</div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${greenText}`}>
                {formatCompactMoney(result.secondaryMetricTotal, result.currency)}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] ${mutedCls}`}>
                Sum across {pluralize(result.rowsScanned, "row")}
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.3} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>Diagnostic Flags</span>
                {result.unrecognizedColumns || diagnosticCount > 0 ? (
                  <AlertTriangle className={`h-4 w-4 ${result.unrecognizedColumns ? brassText : redText}`} />
                ) : (
                  <CheckCircle2 className={`h-4 w-4 ${greenText}`} />
                )}
              </div>
              <div
                className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                  result.unrecognizedColumns
                    ? brassText
                    : diagnosticCount > 0
                      ? redText
                      : greenText
                }`}
              >
                {result.unrecognizedColumns ? "—" : diagnosticCount}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {result.unrecognizedColumns
                  ? "Map Column Roles to scan"
                  : `Impact: ${formatCompactMoney(result.totalFlaggedImpact, result.currency)}`}
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.3} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className={`text-xs ${mutedCls}`}>80/20 Concentration</div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${brassText}`}>
                {result.pareto.top3SharePct.toFixed(1)}%
              </div>
              <div className={`mt-0.5 text-[11px] ${mutedCls}`}>
                Top 3 of {result.pareto.totalEntities}{" "}
                {/sku/i.test(result.pareto.entityColumn || "")
                  ? "SKUs"
                  : /vendor|supplier/i.test(result.pareto.entityColumn || "")
                    ? "vendors"
                    : /counterparty|party|customer/i.test(result.pareto.entityColumn || "")
                      ? "counterparties"
                      : "items"}
              </div>
            </NoirTiltCard>
          </div>

          {/* 65 / 35 Diagnostic Findings + Pareto Breakdown */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Diagnostic Flags Rail */}
            <div className={`overflow-hidden rounded-lg border lg:col-span-7 ${cardCls}`}>
              <div className={`flex flex-wrap items-center justify-between gap-2 border-b border-current/15 px-5 py-3 text-xs ${insetCls}`}>
                <span className="font-serif text-lg">
                  Diagnostic Findings ({filteredFlags.length})
                </span>
                <select
                  aria-label="Filter findings by category"
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as "ALL" | ScannerCheckCategory)
                  }
                  className={`h-7 rounded border px-2 font-mono text-[11px] ${cardCls}`}
                >
                  <option value="ALL">All Rule Checks ({diagnosticCount})</option>
                  {(Object.keys(SCANNER_CATEGORY_LABELS) as ScannerCheckCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {SCANNER_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-[420px] divide-y divide-current/10 overflow-y-auto">
                {filteredFlags.length === 0 ? (
                  <div className={`px-6 py-10 text-center text-xs ${result.unrecognizedColumns ? brassText : greenText}`}>
                    {result.unrecognizedColumns
                      ? "No columns recognized yet — open Column Roles above to map your spreadsheet."
                      : "No flags in this category across the scanned rows."}
                  </div>
                ) : (
                  filteredFlags.map((flag) => {
                    const isSelected = selectedFlag?.id === flag.id;
                    return (
                      <button
                        key={flag.id}
                        type="button"
                        onClick={() => setSelectedFlag(isSelected ? null : flag)}
                        className={`block w-full px-5 py-3.5 text-left text-xs transition-colors ${
                          isSelected ? "bg-current/[0.06]" : "hover:bg-current/[0.03]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider opacity-80">
                            {flag.categoryLabel}
                          </span>
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              flag.severity === "high"
                                ? redText
                                : flag.severity === "medium"
                                  ? brassText
                                  : greenText
                            }`}
                          >
                            {formatMoney(flag.amountImpact, result.currency, 0)}
                          </span>
                        </div>
                        <div className="mt-1 font-medium">{flag.title}</div>
                        <p className={`mt-1 text-[11px] leading-relaxed ${mutedCls}`}>
                          {flag.detail}
                        </p>

                        {isSelected && flag.evidenceRows.length > 0 && (
                          <div className={`mt-3 overflow-x-auto rounded border p-2.5 ${insetCls}`}>
                            <div className={`mb-1.5 font-mono text-[10px] uppercase ${brassText}`}>
                              Exact Spreadsheet Row Proof
                            </div>
                            <table className="w-full border-collapse text-left font-mono text-[10px] tabular-nums">
                              <tbody>
                                {flag.evidenceRows.map((ev) => (
                                  <tr key={ev.rowNumber} className="border-t border-current/10">
                                    <td className="whitespace-nowrap py-1 pr-2 font-semibold">
                                      Row #{ev.rowNumber}
                                    </td>
                                    <td className="py-1">
                                      {Object.entries(ev.values)
                                        .slice(0, 6)
                                        .map(([k, v]) => `${k}: ${v}`)
                                        .join(" · ")}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: 80/20 Concentration Plate */}
            <NoirTiltCard
              maxTilt={1.3}
              dark={!dark}
              className={`${contrastPlateCls} rounded-lg p-5 lg:col-span-5`}
            >
              <div className="border-b border-current/15 pb-3">
                <div className="font-serif text-lg">80/20 Concentration Breakdown</div>
                <div className={`mt-0.5 font-mono text-[11px] ${plateMuted}`}>
                  {result.pareto.entityColumn || "Entity"} ranked by{" "}
                  {result.pareto.metricColumn || result.primaryMetricLabel}
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {result.pareto.items.length === 0 ? (
                  <div className={`py-8 text-center text-xs ${plateMuted}`}>
                    Assign a Party / SKU column above to see 80/20 concentration.
                  </div>
                ) : (
                  result.pareto.items.slice(0, 7).map((item) => (
                    <div key={item.entity} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium" title={item.entity}>
                          {item.entity}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums">
                          {formatCompactMoney(item.amount, result.currency)} (
                          {item.sharePct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className={`h-1.5 w-full overflow-hidden rounded-full ${plateInset}`}>
                        <div
                          style={{ width: `${Math.min(100, Math.max(4, item.sharePct))}%` }}
                          className="h-full rounded-full bg-[#c8a464]"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </NoirTiltCard>
          </div>

          {/* Searchable Scanned Rows Preview */}
          <div className={`overflow-hidden rounded-lg border ${cardCls}`}>
            <div className={`flex flex-wrap items-center justify-between gap-2 border-b border-current/15 px-5 py-3 text-xs ${insetCls}`}>
              <span className="font-serif text-lg">
                Scanned Rows Preview ({filteredPreviewRows.length} of{" "}
                {result.rowsScanned.toLocaleString("en-IN")})
              </span>
              <label className="relative flex items-center">
                <Search className={`pointer-events-none absolute left-2.5 h-3.5 w-3.5 ${mutedCls}`} />
                <input
                  type="text"
                  aria-label="Filter scanned rows"
                  placeholder="Filter rows..."
                  value={rowSearch}
                  onChange={(e) => setRowSearch(e.target.value)}
                  className={`h-7 rounded border pl-8 pr-2.5 text-xs ${cardCls}`}
                />
              </label>
            </div>
            <div className="max-h-[300px] overflow-auto">
              <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                <thead>
                  <tr className={`border-b border-current/15 text-[10px] uppercase ${mutedCls}`}>
                    <th className="whitespace-nowrap px-3.5 py-2">Row #</th>
                    <th className="whitespace-nowrap px-3 py-2">Flags</th>
                    {result.headers.map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-current/10">
                  {filteredPreviewRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={result.headers.length + 2}
                        className={`px-4 py-8 text-center font-sans text-xs ${mutedCls}`}
                      >
                        No rows match &ldquo;{rowSearch}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    filteredPreviewRows.slice(0, 100).map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={row.flaggedCategories.length > 0 ? "bg-[#e11d48]/8" : ""}
                      >
                        <td className="whitespace-nowrap px-3.5 py-1.5 font-semibold">
                          #{row.rowNumber}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5">
                          {row.flaggedCategories.length > 0 ? (
                            <span className={`font-medium ${redText}`}>
                              {row.flaggedCategories
                                .map((c) => SCANNER_CATEGORY_LABELS[c])
                                .join(" · ")}
                            </span>
                          ) : (
                            <span className={mutedCls}>OK</span>
                          )}
                        </td>
                        {result.headers.map((h) => {
                          const raw = row.cells[h] ?? "";
                          const role = result.columnRoles[h] ?? "ignore";
                          const isMoneyRole = [
                            "gross",
                            "cost",
                            "tax",
                            "cgst",
                            "sgst",
                            "igst",
                            "net_total",
                            "debit",
                            "credit",
                            "closing_balance",
                          ].includes(role);
                          let display = raw;
                          if (isMoneyRole && raw !== "") {
                            const parsed = parseCleanNumber(raw);
                            if (parsed.valid) {
                              display = formatMoney(parsed.value, result.currency);
                            }
                          }
                          return (
                            <td
                              key={h}
                              className={`max-w-[200px] truncate px-3 py-1.5 ${
                                isMoneyRole ? "text-right" : ""
                              }`}
                              title={display}
                            >
                              {display}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
