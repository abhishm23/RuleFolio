"use client";

import { useCallback, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  Info,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { formatMoney, pluralize, type ToolCurrency } from "@/lib/financeMath";
import {
  buildTrialBalanceCsv,
  buildTrialBalanceXlsxBytes,
  getSampleTrialBalanceRows,
  validateTrialBalanceClient,
} from "@/lib/rulefolioEngines";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { runTrialBalanceTask } from "@/lib/workerClient";
import type { TrialBalanceResponse } from "@/types/tools";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface TrialBalanceToolProps {
  dark: boolean;
  onSendFileToScanner?: (file: File) => void;
}

function formatTbAmount(
  amount: number,
  detectedCurrency: string | null | undefined,
  isSample: boolean
): string {
  const code = detectedCurrency || (isSample ? "INR" : null);
  if (code === "INR" || code === "USD" || code === "EUR" || code === "GBP") {
    return formatMoney(amount, code as ToolCurrency);
  }
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function TrialBalanceTool({
  dark,
  onSendFileToScanner,
}: TrialBalanceToolProps) {
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [result, setResult] = useState<TrialBalanceResponse | null>(() =>
    validateTrialBalanceClient(getSampleTrialBalanceRows(), "INR")
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const runSample = useCallback(() => {
    setError(null);
    setUploadedFile(null);
    setResult(validateTrialBalanceClient(getSampleTrialBalanceRows(), "INR"));
  }, []);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadedFile(file);
    setBusy(true);
    setError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const data = await runTrialBalanceTask({ bytes, filename: file.name });
      setResult(data);
    } catch (err: unknown) {
      setResult(null);
      setUploadedFile(null);
      setError(
        err instanceof Error ? err.message : "Could not check trial balance file."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportXlsx = () => {
    if (!result) return;
    triggerBlobDownload(
      buildTrialBalanceXlsxBytes(result),
      "RuleFolio_Trial_Balance_Check.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  };

  const handleExportCsv = () => {
    if (!result) return;
    triggerBlobDownload(
      buildTrialBalanceCsv(result),
      "RuleFolio_Trial_Balance_Exceptions.csv",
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
  const plateRed = dark ? "text-[#be123c]" : "text-[#fb7185]";
  const plateGreen = dark ? "text-[#047857]" : "text-[#34d399]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  return (
    <div className="space-y-5">
      <div
        role="note"
        className={`flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <Info className={`h-4 w-4 shrink-0 ${brassText}`} />
        <span>
          <strong>Mathematical Double-Entry Check Only:</strong> Runs 100% locally in your browser
          with no row cap. Does not replace an MCA Rule 3(1) edit-log review or statutory CA audit.
        </span>
      </div>

      <div className={`rounded-lg border p-5 text-xs ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl">Double-Entry Trial Balance &amp; Voucher Checker</h2>
            <p className={`mt-1 max-w-[66ch] ${mutedCls}`}>
              Checks exact fixed-point Debits = Credits globally and per voucher, flags single-leg
              entries, missing AR/AP party tags, and voucher-number date reversals locally.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Upload trial balance or journal spreadsheet"
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xlsm"
              className="hidden"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <MagneticButton
              strength={6}
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 font-medium ${mainCta}`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{busy ? "Checking..." : "Pick Ledger (.csv / .xlsx)"}</span>
            </MagneticButton>
            <button
              type="button"
              onClick={runSample}
              className={`h-8 rounded-md border px-3 font-medium ${insetCls}`}
            >
              Load Sample Ledger
            </button>
            {result && (
              <>
                <button
                  type="button"
                  onClick={handleExportXlsx}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 font-medium ${insetCls}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 font-medium ${insetCls}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>.csv</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedCls}`}>
          <span>
            {uploadedFile
              ? `Checked local file: ${uploadedFile.name}`
              : result
                ? `Showing ${result.summary.rows_checked}-row sample journal with ${pluralize(result.summary.exception_count, "flagged exception")}.`
                : error
                  ? "Upload failed — previous results cleared. Pick a valid ledger file or Load Sample Ledger."
                  : "Showing sample journal register."}
          </span>
          <span>Zero server upload · No row cap</span>
        </div>

        {error && (
          <p role="alert" className={`mt-3 ${redText}`}>
            {error}
          </p>
        )}
      </div>

      {busy && (
        <div className="skeleton-shimmer h-64 rounded-lg border border-current/10" />
      )}

      {!busy && result && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <NoirTiltCard
            maxTilt={1.4}
            dark={!dark}
            className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-5`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className={`font-mono text-xs uppercase ${plateMuted}`}>
                  Ledger Check Score
                </span>
                {result.summary.is_balanced ? (
                  <ShieldCheck className={`h-5 w-5 ${plateGreen}`} />
                ) : (
                  <ShieldAlert className={`h-5 w-5 ${plateRed}`} />
                )}
              </div>
              <div
                className={`mt-1 font-mono text-5xl font-semibold tabular-nums ${
                  result.summary.integrity_score >= 85 ? plateGreen : plateRed
                }`}
              >
                {result.summary.integrity_score}
                <span className={`text-xl ${plateMuted}`}>/100</span>
              </div>
              <div className={`mt-2 text-xs ${plateMuted}`}>
                Checked {pluralize(result.summary.rows_checked, "ledger row")} across{" "}
                {pluralize(result.summary.vouchers_checked, "voucher")}.
              </div>

              {(result.summary.mode === "summary_only" ||
                result.summary.vouchers_checked === 0) && (
                <div className={`mt-3 rounded border px-3 py-2 text-[11px] leading-snug ${plateInset} ${plateMuted}`}>
                  Summary-only Trial Balance (no Voucher No column): Debits = Credits and negative
                  checks ran; voucher sequence checks were skipped.
                </div>
              )}

              <div className={`mt-5 space-y-2 rounded border p-3.5 font-mono text-xs tabular-nums ${plateInset}`}>
                <div className="flex justify-between">
                  <span className={plateMuted}>Total Debits</span>
                  <span>
                    {formatTbAmount(
                      result.summary.total_debit,
                      result.summary.detected_currency,
                      !uploadedFile
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={plateMuted}>Total Credits</span>
                  <span>
                    {formatTbAmount(
                      result.summary.total_credit,
                      result.summary.detected_currency,
                      !uploadedFile
                    )}
                  </span>
                </div>
                <div className="flex justify-between border-t border-current/15 pt-2 font-semibold">
                  <span>Net Imbalance</span>
                  <span className={result.summary.is_balanced ? plateGreen : plateRed}>
                    {result.summary.is_balanced
                      ? `${formatTbAmount(0, result.summary.detected_currency, !uploadedFile)} (Balanced)`
                      : formatTbAmount(
                          result.summary.net_imbalance,
                          result.summary.detected_currency,
                          !uploadedFile
                        )}
                  </span>
                </div>
              </div>
            </div>

            {uploadedFile && onSendFileToScanner && (
              <button
                type="button"
                onClick={() => onSendFileToScanner(uploadedFile)}
                className={`mt-5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded text-xs font-medium ${
                  dark ? "bg-[#181512] text-[#faf7f2]" : "bg-[#c8a464] text-[#121110]"
                }`}
              >
                <span>Open File in Spreadsheet Health Scanner</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </NoirTiltCard>

          <div className={`overflow-hidden rounded-lg border lg:col-span-7 ${cardCls}`}>
            <div className={`flex items-center justify-between border-b border-current/15 px-5 py-3 text-xs ${insetCls}`}>
              <span className="font-serif text-lg">
                Ledger Exceptions ({result.exceptions.length})
              </span>
              <span className={`font-mono tabular-nums ${result.exceptions.length === 0 ? greenText : redText}`}>
                {pluralize(result.summary.unbalanced_vouchers, "unbalanced voucher")}
              </span>
            </div>

            {result.exceptions.length === 0 ? (
              <div className={`px-6 py-12 text-center text-xs ${greenText}`}>
                Zero double-entry or voucher-sequence discrepancies detected in these rows. Verify
                independently with your accountant before closing books.
              </div>
            ) : (
              <div className="max-h-[420px] divide-y divide-current/12 overflow-y-auto">
                {result.exceptions.slice(0, 200).map((ex, idx) => (
                  <div
                    key={`${ex.row_number}-${idx}`}
                    className="flex items-start justify-between gap-3 px-5 py-3.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-mono text-[11px] font-semibold tabular-nums ${redText}`}>
                          Row #{ex.row_number}
                        </span>
                        <span className="font-medium">{ex.title}</span>
                      </div>
                      <p className={`mt-1 text-[11px] leading-relaxed ${mutedCls}`}>{ex.detail}</p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                        ex.severity === "high"
                          ? dark
                            ? "border-[#f43f5e]/40 bg-[#f43f5e]/15 text-[#fb7185]"
                            : "border-[#e11d48]/35 bg-[#fef2f2] text-[#be123c]"
                          : dark
                            ? "border-[#c8a464]/35 bg-[#c8a464]/15 text-[#c8a464]"
                            : "border-[#8f6a2a]/30 bg-[#fffbeb] text-[#92400e]"
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {ex.severity}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
