"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Download,
  FileSpreadsheet,
  Info,
  Upload,
} from "lucide-react";
import { formatCompactMoney, formatMoney, pluralize } from "@/lib/financeMath";
import {
  buildImsCsv,
  buildImsXlsxBytes,
  getSampleImsData,
  reconcileImsRecordsClient,
} from "@/lib/rulefolioEngines";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { runImsReconcileTask } from "@/lib/workerClient";
import type { ImsActionType, ImsReconcileResponse } from "@/types/tools";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface ImsReconcilerToolProps {
  dark: boolean;
}

const ACTION_FILTERS: Array<{ id: "ALL" | ImsActionType; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "ACCEPT", label: "Matched" },
  { id: "KEEP_PENDING", label: "Value / GRN Diff" },
  { id: "REJECT", label: "Portal Only / CN" },
  { id: "MISSING_IN_IMS_HOLD_ITC", label: "Books Only" },
];

export function ImsReconcilerTool({ dark }: ImsReconcilerToolProps) {
  const [inputMode, setInputMode] = useState<"files" | "paste">("files");
  const [purchaseFile, setPurchaseFile] = useState<File | null>(null);
  const [imsFile, setImsFile] = useState<File | null>(null);
  const [prPaste, setPrPaste] = useState("");
  const [imsPaste, setImsPaste] = useState("");
  const [tolerance, setTolerance] = useState("1.00");
  const [filter, setFilter] = useState<"ALL" | ImsActionType>("ALL");
  const [result, setResult] = useState<ImsReconcileResponse | null>(() => {
    const { pr, ims } = getSampleImsData();
    return reconcileImsRecordsClient(pr, ims, 1.0);
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(true);

  const prInputRef = useRef<HTMLInputElement | null>(null);
  const imsInputRef = useRef<HTMLInputElement | null>(null);

  const runSample = useCallback((tolStr: string) => {
    setError(null);
    setIsSample(true);
    try {
      const tol = Number(tolStr);
      if (!Number.isFinite(tol) || tol < 0) {
        setError("Rounding tolerance must be a non-negative number (e.g., 1.00).");
        return;
      }
      const { pr, ims } = getSampleImsData();
      setResult(reconcileImsRecordsClient(pr, ims, tol));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not run sample match.");
    }
  }, []);

  const runCustomFiles = async () => {
    const tol = Number(tolerance);
    if (!Number.isFinite(tol) || tol < 0) {
      setError("Rounding tolerance must be a non-negative number.");
      return;
    }

    setBusy(true);
    setError(null);
    setIsSample(false);
    try {
      if (inputMode === "paste") {
        if (!prPaste.trim() || !imsPaste.trim()) {
          setError("Paste both your Purchase Register and GSTR-2B / IMS CSV/TSV text.");
          return;
        }
        const data = await runImsReconcileTask({
          pr: { text: prPaste, filename: "pasted_purchase_register.csv" },
          ims: { text: imsPaste, filename: "pasted_ims_feed.csv" },
          toleranceInr: tol,
        });
        setResult(data);
      } else {
        if (!purchaseFile || !imsFile) {
          setError("Select both your Purchase Register and your GSTR-2B / IMS portal export.");
          return;
        }
        const [prBytes, imsBytes] = await Promise.all([
          purchaseFile.arrayBuffer().then((b) => new Uint8Array(b)),
          imsFile.arrayBuffer().then((b) => new Uint8Array(b)),
        ]);
        const data = await runImsReconcileTask({
          pr: { bytes: prBytes, filename: purchaseFile.name },
          ims: { bytes: imsBytes, filename: imsFile.name },
          toleranceInr: tol,
        });
        setResult(data);
      }
    } catch (err: unknown) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Matching failed locally.");
    } finally {
      setBusy(false);
    }
  };

  const filteredActions = useMemo(() => {
    if (!result) return [];
    if (filter === "ALL") return result.actions;
    return result.actions.filter((a) => a.action === filter);
  }, [result, filter]);

  const handleDownloadXlsx = () => {
    if (!result) return;
    const bytes = buildImsXlsxBytes(result);
    triggerBlobDownload(
      bytes,
      "RuleFolio_IMS_Purchase_Match.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  };

  const handleDownloadCsv = () => {
    if (!result) return;
    const csv = buildImsCsv(result);
    triggerBlobDownload(
      csv,
      "RuleFolio_IMS_Purchase_Match.csv",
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
  const amberText = dark ? "text-[#f59e0b]" : "text-[#b45309]";
  const contrastPlateCls = dark ? "noir-parchment-plate" : "noir-espresso-plate";
  const plateMuted = dark ? "text-[#5c5347]" : "text-[#b7afa2]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  const badgeCls = (action: ImsActionType) => {
    if (action === "ACCEPT") {
      return dark
        ? "border-[#10b981]/35 bg-[#10b981]/12 text-[#34d399]"
        : "border-[#059669]/30 bg-[#ecfdf5] text-[#047857]";
    }
    if (action === "KEEP_PENDING") {
      return dark
        ? "border-[#f59e0b]/35 bg-[#f59e0b]/12 text-[#fbbf24]"
        : "border-[#d97706]/30 bg-[#fffbeb] text-[#92400e]";
    }
    return dark
      ? "border-[#f43f5e]/40 bg-[#f43f5e]/15 text-[#fb7185]"
      : "border-[#e11d48]/35 bg-[#fef2f2] text-[#be123c]";
  };

  const actionLabel = (item: ImsReconcileResponse["actions"][number]) => {
    switch (item.action) {
      case "ACCEPT":
        return "Matched";
      case "KEEP_PENDING":
        return "Value / GRN Diff";
      case "REJECT": {
        const inBooks = Number(item.pr_taxable) !== 0 || Number(item.pr_tax) !== 0;
        if (item.doc_type === "CRN" && inBooks) {
          return "Credit Note Review";
        }
        return "In Portal Only";
      }
      case "MISSING_IN_IMS_HOLD_ITC":
        return "Books Only";
    }
  };

  return (
    <div className="space-y-5">
      <div
        role="note"
        className={`flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <Info className={`h-4 w-4 shrink-0 ${brassText}`} />
        <span>
          <strong>Diagnostic Draft Only:</strong> Runs 100% locally with zero row truncation. Note
          that rejecting a supplier Credit Note on gst.gov.in increases the supplier&apos;s tax
          liability — verify every entry independently with your CA before portal submission.
        </span>
      </div>

      {/* Controls & Dual File / Paste Input */}
      <div className={`rounded-lg border p-5 text-xs ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl">Pre-14th GSTR-2B / IMS Purchase Matcher</h2>
            <p className={`mt-1 max-w-[66ch] ${mutedCls}`}>
              Compare your entire Purchase Register against GSTR-2B / IMS exports locally before the
              14th cutoff. Normalizes invoice tokens (<span className="font-mono">MH/2026/0045</span>{" "}
              ↔ <span className="font-mono">mh-2026-45</span>) and subtracts matched Credit Notes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className={`inline-flex rounded-md border p-0.5 ${insetCls}`}>
              <button
                type="button"
                onClick={() => setInputMode("files")}
                className={`inline-flex min-h-[28px] items-center rounded px-2.5 py-1 text-[11px] font-medium ${
                  inputMode === "files" ? mainCta : mutedCls
                }`}
              >
                Files
              </button>
              <button
                type="button"
                onClick={() => setInputMode("paste")}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium ${
                  inputMode === "paste" ? mainCta : mutedCls
                }`}
              >
                <ClipboardPaste className="h-3 w-3" /> Paste
              </button>
            </div>
            <button
              type="button"
              onClick={() => runSample(tolerance)}
              disabled={busy}
              className={`h-8 rounded-md border px-3 font-medium ${insetCls}`}
            >
              Load Sample
            </button>
            {result && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadXlsx}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-medium ${mainCta}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 font-medium ${insetCls}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>.csv</span>
                </button>
              </>
            )}
          </div>
        </div>

        {inputMode === "files" ? (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4">
              <input
                aria-label="Upload purchase register spreadsheet"
                ref={prInputRef}
                type="file"
                accept=".csv,.tsv,.xlsx,.xlsm"
                className="hidden"
                onChange={(e) => {
                  setPurchaseFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => prInputRef.current?.click()}
                className={`flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-dashed px-3.5 text-left transition-colors hover:border-current/45 ${insetCls}`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileSpreadsheet className={`h-4 w-4 shrink-0 ${brassText}`} />
                  <span className="truncate">
                    {purchaseFile ? purchaseFile.name : "1. Purchase Register (.csv / .xlsx)"}
                  </span>
                </span>
                <Upload className="h-3.5 w-3.5 shrink-0 opacity-70" />
              </button>
            </div>

            <div className="md:col-span-4">
              <input
                aria-label="Upload GSTR-2B or IMS portal spreadsheet"
                ref={imsInputRef}
                type="file"
                accept=".csv,.tsv,.xlsx,.xlsm"
                className="hidden"
                onChange={(e) => {
                  setImsFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => imsInputRef.current?.click()}
                className={`flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-dashed px-3.5 text-left transition-colors hover:border-current/45 ${insetCls}`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileSpreadsheet className={`h-4 w-4 shrink-0 ${brassText}`} />
                  <span className="truncate">
                    {imsFile ? imsFile.name : "2. GSTR-2B / IMS Portal Feed"}
                  </span>
                </span>
                <Upload className="h-3.5 w-3.5 shrink-0 opacity-70" />
              </button>
            </div>

            <div className="flex items-center gap-2 md:col-span-4">
              <label className="block w-24 shrink-0">
                <span className={`block text-[10px] ${mutedCls}`}>Tolerance (₹)</span>
                <input
                  aria-label="Rounding tolerance in rupees"
                  type="number"
                  min={0}
                  step={0.5}
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                  className={`mt-0.5 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                />
              </label>
              <MagneticButton
                strength={6}
                disabled={busy || (!purchaseFile && !imsFile)}
                onClick={() => void runCustomFiles()}
                className={`mt-3.5 inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 font-medium disabled:opacity-45 ${mainCta}`}
              >
                <span>{busy ? "Matching..." : "Match Locally"}</span>
              </MagneticButton>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="block">
                <span className={`text-[11px] ${mutedCls}`}>
                  1. Paste Purchase Register CSV / TSV
                </span>
                <textarea
                  rows={5}
                  aria-label="Paste purchase register CSV"
                  placeholder="Supplier GSTIN,Invoice No,Taxable Value,Tax Amount"
                  value={prPaste}
                  onChange={(e) => setPrPaste(e.target.value)}
                  className={`mt-1 w-full rounded border p-2.5 font-mono text-[11px] ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={`text-[11px] ${mutedCls}`}>
                  2. Paste GSTR-2B / IMS Portal CSV / TSV
                </span>
                <textarea
                  rows={5}
                  aria-label="Paste GSTR-2B or IMS CSV"
                  placeholder="Supplier GSTIN,Invoice No,Taxable Value,Tax Amount"
                  value={imsPaste}
                  onChange={(e) => setImsPaste(e.target.value)}
                  className={`mt-1 w-full rounded border p-2.5 font-mono text-[11px] ${insetCls}`}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label className="block w-28">
                <span className={`block text-[10px] ${mutedCls}`}>Tolerance (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                  className={`mt-0.5 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                />
              </label>
              <MagneticButton
                strength={6}
                disabled={busy}
                onClick={() => void runCustomFiles()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-4 font-medium ${mainCta}`}
              >
                <span>{busy ? "Matching..." : "Match Pasted Tables"}</span>
              </MagneticButton>
            </div>
          </div>
        )}

        <div className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedCls}`}>
          <span>
            {isSample
              ? "Showing 10-invoice Pre-14th sample comparison."
              : `Matched ${result?.summary.total_pr_rows ?? 0} book rows vs ${result?.summary.total_ims_rows ?? 0} portal rows locally (no row cap).`}
          </span>
          <span>
            Columns: <span className="font-mono">Supplier GSTIN, Invoice No, Taxable Value, Tax Amount</span>
          </span>
        </div>

        {error && (
          <p role="alert" className={`mt-3 text-xs ${redText}`}>
            {error}
          </p>
        )}
      </div>

      {/* Results KPIs + Comparison Table */}
      {busy && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-shimmer h-24 rounded-lg border border-current/10" />
          ))}
        </div>
      )}

      {!busy && result && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>Matched Within Tolerance</span>
                <CheckCircle2 className={`h-4 w-4 ${greenText}`} />
              </div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${greenText}`}>
                {formatCompactMoney(result.summary.safe_itc_inr, "INR")}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {pluralize(result.summary.accept_count, "matched record")}
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>Value / GRN Variance</span>
                <Clock className={`h-4 w-4 ${amberText}`} />
              </div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${amberText}`}>
                {formatCompactMoney(result.summary.pending_itc_inr, "INR")}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {pluralize(result.summary.pending_count, "item")} to review
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>Portal Only / CN Review</span>
                <AlertTriangle className={`h-4 w-4 ${redText}`} />
              </div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${redText}`}>
                {formatCompactMoney(result.summary.rejected_risk_itc_inr, "INR")}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {pluralize(result.summary.reject_count, "portal-only / CN item")}
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>In Books Only</span>
                <AlertTriangle className={`h-4 w-4 ${redText}`} />
              </div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${redText}`}>
                {formatCompactMoney(result.summary.held_itc_inr, "INR")}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {result.summary.missing_count} absent in portal feed
              </div>
            </NoirTiltCard>
          </div>

          <div className={`${contrastPlateCls} overflow-hidden rounded-lg`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-current/15 px-5 py-3 text-xs">
              <div className="font-serif text-lg">
                Comparison Register ({filteredActions.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {ACTION_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`inline-flex min-h-[28px] items-center rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      filter === f.id
                        ? dark
                          ? "bg-[#181512] text-[#faf7f2]"
                          : "bg-[#c8a464] text-[#121110]"
                        : plateMuted
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[420px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className={`border-b border-current/15 font-mono text-[10px] uppercase ${plateMuted}`}>
                    <th className="px-4 py-2.5">Invoice</th>
                    <th className="px-3 py-2.5">Supplier</th>
                    <th className="px-3 py-2.5 text-right">Books Tax</th>
                    <th className="px-3 py-2.5 text-right">Portal Tax</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Diagnostic Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-current/12">
                  {filteredActions.slice(0, 250).map((a, idx) => (
                    <tr key={`${a.normalized_token}-${idx}`}>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono tabular-nums">
                        <div className="font-medium">{a.invoice_no}</div>
                        <div className={`text-[10px] ${plateMuted}`}>{a.doc_type}</div>
                      </td>
                      <td className="max-w-[200px] px-3 py-2.5">
                        <div className="truncate font-medium" title={a.vendor_name}>
                          {a.vendor_name}
                        </div>
                        <div className={`font-mono text-[10px] ${plateMuted}`}>
                          {a.supplier_gstin || "—"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums">
                        <div>
                          {a.doc_type === "CRN" && Number(a.pr_tax) > 0
                            ? `−${formatMoney(Number(a.pr_tax), "INR", 0)} (CRN)`
                            : formatMoney(Number(a.pr_tax), "INR", 0)}
                        </div>
                        <div className={`text-[10px] ${plateMuted}`}>
                          Taxable {formatMoney(Number(a.pr_taxable), "INR", 0)}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums">
                        <div>
                          {a.doc_type === "CRN" && Number(a.ims_tax) > 0
                            ? `−${formatMoney(Number(a.ims_tax), "INR", 0)} (CRN)`
                            : formatMoney(Number(a.ims_tax), "INR", 0)}
                        </div>
                        <div className={`text-[10px] ${plateMuted}`}>
                          Taxable {formatMoney(Number(a.ims_taxable), "INR", 0)}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${badgeCls(a.action)}`}
                        >
                          {actionLabel(a)}
                        </span>
                      </td>
                      <td className={`max-w-[340px] px-4 py-2.5 text-[11px] leading-snug ${plateMuted}`}>
                        {a.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredActions.length > 250 && (
                <div className={`border-t border-current/10 px-5 py-2.5 font-mono text-[11px] ${plateMuted}`}>
                  Showing first 250 of {filteredActions.length.toLocaleString("en-IN")} matched
                  entries in browser preview — click Export .xlsx or .csv for all rows.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
