"use client";

import { useCallback, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { pluralize } from "@/lib/financeMath";
import {
  buildCleanedSheetCsv,
  buildCleanedSheetXlsxBytes,
  cleanMessySheetClient,
  SAMPLE_MESSY_BANK_CSV,
} from "@/lib/rulefolioEngines";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { runCleanSheetTask } from "@/lib/workerClient";
import type { SheetCleanResult } from "@/types/tools";
import { MagneticButton } from "@/components/rulefolio/ArchivalMotion";

interface SheetCleanerToolProps {
  dark: boolean;
  onOpenScannerSample?: () => void;
  onSendFileToScanner?: (file: File) => void;
}

export function SheetCleanerTool({
  dark,
  onOpenScannerSample,
  onSendFileToScanner,
}: SheetCleanerToolProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [result, setResult] = useState<SheetCleanResult | null>(() =>
    cleanMessySheetClient({
      text: SAMPLE_MESSY_BANK_CSV,
      filename: "Sample_Messy_Bank_Statement.csv",
    })
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSample = useCallback(() => {
    setSourceFile(null);
    setError(null);
    setResult(
      cleanMessySheetClient({
        text: SAMPLE_MESSY_BANK_CSV,
        filename: "Sample_Messy_Bank_Statement.csv",
      })
    );
  }, []);

  const handleCleanFile = async (file: File | undefined) => {
    if (!file) return;
    setSourceFile(file);
    setBusy(true);
    setError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const cleaned = await runCleanSheetTask({ bytes, filename: file.name });
      setResult(cleaned);
    } catch (err: unknown) {
      setResult(null);
      setSourceFile(null);
      setError(
        err instanceof Error ? err.message : "Could not clean this spreadsheet locally."
      );
    } finally {
      setBusy(false);
    }
  };

  const baseName = (result?.filename || "Cleaned_Sheet")
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_");

  const handleDownloadXlsx = () => {
    if (!result) return;
    triggerBlobDownload(
      buildCleanedSheetXlsxBytes(result),
      `RuleFolio_Cleaned_${baseName}.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  };

  const handleDownloadCsv = () => {
    if (!result) return;
    triggerBlobDownload(
      buildCleanedSheetCsv(result),
      `RuleFolio_Cleaned_${baseName}.csv`,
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
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  return (
    <div className="space-y-5">
      <div className={`rounded-lg border p-6 text-xs ${cardCls}`}>
        <input
          aria-label="Upload spreadsheet to clean locally"
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xlsm"
          className="hidden"
          onChange={(e) => {
            void handleCleanFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl">Messy Bank / Tally Sheet Cleaner</h2>
            <p className={`mt-1 max-w-[66ch] ${mutedCls}`}>
              Strips bank statement banner preambles, normalizes Indian dates (
              <span className="font-mono">DD/MM/YYYY</span> →{" "}
              <span className="font-mono">YYYY-MM-DD</span>) and{" "}
              <span className="font-mono">₹ Cr/Dr</span> amounts into macro-free, formula-safe{" "}
              <span className="font-mono">.xlsx</span> and <span className="font-mono">.csv</span>{" "}
              files right inside your browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MagneticButton
              strength={6}
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 font-medium ${mainCta}`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{busy ? "Cleaning..." : "Pick Messy Sheet"}</span>
            </MagneticButton>
            <button
              type="button"
              onClick={loadSample}
              className={`h-9 rounded-md border px-3 font-medium ${insetCls}`}
            >
              Load Messy Sample
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className={`mt-4 ${redText}`}>
            {error}
          </p>
        )}

        {!busy && result && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className={`rounded-lg border p-3 ${insetCls}`}>
                <div className={`text-[10px] uppercase ${mutedCls}`}>Rows Cleaned</div>
                <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${greenText}`}>
                  {result.rowsCleaned.toLocaleString("en-IN")}
                </div>
              </div>
              <div className={`rounded-lg border p-3 ${insetCls}`}>
                <div className={`text-[10px] uppercase ${mutedCls}`}>Preamble Stripped</div>
                <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${brassText}`}>
                  {result.preambleRowsStripped}
                </div>
              </div>
              <div className={`rounded-lg border p-3 ${insetCls}`}>
                <div className={`text-[10px] uppercase ${mutedCls}`}>Dates Normalized</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                  {result.datesNormalized.toLocaleString("en-IN")}
                </div>
              </div>
              <div className={`rounded-lg border p-3 ${insetCls}`}>
                <div className={`text-[10px] uppercase ${mutedCls}`}>Amounts Cleaned</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                  {result.amountsNormalized.toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${insetCls}`}>
              <div className="flex items-center gap-2">
                <Check className={`h-4 w-4 shrink-0 ${greenText}`} />
                <span className="truncate">
                  Ready: <strong>{result.filename}</strong> ({pluralize(result.rowsCleaned, "row")} ×{" "}
                  {pluralize(result.columns, "column")} · CWE-1236 formula-safe &amp; macro-free)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadXlsx}
                  className={`inline-flex h-8 items-center gap-1.5 rounded px-3 font-medium ${mainCta}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className={`inline-flex h-8 items-center gap-1.5 rounded border px-3 font-medium ${cardCls}`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Download .csv</span>
                </button>
                {sourceFile && onSendFileToScanner ? (
                  <button
                    type="button"
                    onClick={() => onSendFileToScanner(sourceFile)}
                    className={`inline-flex h-8 items-center gap-1 rounded border px-3 font-medium ${cardCls}`}
                  >
                    <span>Scan in Health Scanner</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  onOpenScannerSample && (
                    <button
                      type="button"
                      onClick={onOpenScannerSample}
                      className={`inline-flex h-8 items-center gap-1 rounded border px-3 font-medium ${cardCls}`}
                    >
                      <span>Open Sample in Health Scanner</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
              </div>
            </div>

            {result.warnings.length > 0 && (
              <div className={`rounded-lg border px-4 py-2 text-[11px] ${insetCls} ${mutedCls}`}>
                Notes: {result.warnings.join(" · ")}
              </div>
            )}
          </div>
        )}
      </div>

      {busy && <div className="skeleton-shimmer h-56 rounded-lg border border-current/10" />}

      {!busy && result && (
        <div className={`${contrastPlateCls} overflow-hidden rounded-lg`}>
          <div className="flex items-center justify-between border-b border-current/15 px-5 py-3 text-xs">
            <span className="font-serif text-lg">Cleaned Table Preview</span>
            <span className={`font-mono text-[11px] tabular-nums ${plateMuted}`}>
              Showing {result.previewRows.length} of {pluralize(result.rowsCleaned, "row")}
            </span>
          </div>
          <div className="max-h-[340px] overflow-auto">
            <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
              <thead>
                <tr className={`border-b border-current/15 text-[10px] uppercase ${plateMuted}`}>
                  {result.headers.map((h) => (
                    <th key={h} className="whitespace-nowrap px-3.5 py-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-current/10">
                {result.previewRows.map((r, rIdx) => (
                  <tr key={rIdx}>
                    {r.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`max-w-[240px] truncate px-3.5 py-2 ${
                          typeof cell === "number" ? "text-right" : ""
                        }`}
                        title={String(cell)}
                      >
                        {typeof cell === "number"
                          ? cIdx === 0
                            ? cell
                            : cell.toLocaleString("en-IN", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })
                          : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
