"use client";

import { useCallback, useRef, useState } from "react";
import { AlertTriangle, Download, Info, Layers, PackageCheck, Upload } from "lucide-react";
import { formatCompactMoney, formatMoney, pluralize } from "@/lib/financeMath";
import {
  buildInventoryCsv,
  buildInventoryXlsxBytes,
  getSampleInventoryData,
  runInventoryValuationClient,
} from "@/lib/rulefolioEngines";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { runFifoValuationTask } from "@/lib/workerClient";
import type { FifoValuationResponse } from "@/types/tools";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface FifoInventoryToolProps {
  dark: boolean;
}

export function FifoInventoryTool({ dark }: FifoInventoryToolProps) {
  const [method, setMethod] = useState<"FIFO" | "FEFO">("FIFO");
  const [subTab, setSubTab] = useState<"sku" | "ledger">("sku");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [result, setResult] = useState<FifoValuationResponse | null>(() =>
    runInventoryValuationClient(getSampleInventoryData("trader_fifo"), "FIFO")
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const executeValuation = useCallback(
    async (opts: {
      file?: File | null;
      sample?: "trader_fifo" | "batch_fefo";
      nextMethod: "FIFO" | "FEFO";
    }) => {
      setBusy(true);
      setError(null);
      try {
        if (opts.file) {
          const bytes = new Uint8Array(await opts.file.arrayBuffer());
          const data = await runFifoValuationTask({
            bytes,
            filename: opts.file.name,
            method: opts.nextMethod,
          });
          setResult(data);
        } else {
          const sampleKind = opts.sample ?? (opts.nextMethod === "FEFO" ? "batch_fefo" : "trader_fifo");
          const data = runInventoryValuationClient(
            getSampleInventoryData(sampleKind),
            opts.nextMethod
          );
          setResult(data);
        }
      } catch (err: unknown) {
        setResult(null);
        setError(err instanceof Error ? err.message : "Could not calculate stock valuation.");
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const switchMethod = (nextMethod: "FIFO" | "FEFO") => {
    setMethod(nextMethod);
    if (uploadedFile) {
      void executeValuation({ file: uploadedFile, nextMethod });
    } else {
      void executeValuation({
        sample: nextMethod === "FEFO" ? "batch_fefo" : "trader_fifo",
        nextMethod,
      });
    }
  };

  const handleExportXlsx = () => {
    if (!result) return;
    triggerBlobDownload(
      buildInventoryXlsxBytes(result),
      `RuleFolio_${result.summary.method}_Inventory_Valuation.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  };

  const handleExportCsv = () => {
    if (!result) return;
    triggerBlobDownload(
      buildInventoryCsv(result),
      `RuleFolio_${result.summary.method}_Inventory_Summary.csv`,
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
      <div
        role="note"
        className={`flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <Info className={`h-4 w-4 shrink-0 ${brassText}`} />
        <span>
          <strong>Cost-Layer Arithmetic Draft Only:</strong> Computes perpetual FIFO / FEFO unit
          cost layers and 60-day batch expiry notices locally. Does not compute Ind AS 2 Net
          Realizable Value (NRV) write-downs and is not a CDSCO or clinical batch-release system.
        </span>
      </div>

      <div className={`rounded-lg border p-5 text-xs ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl">FIFO / FEFO Inventory Cost &amp; Batch Expiry</h2>
            <p className={`mt-1 max-w-[66ch] ${mutedCls}`}>
              Exact cost-layer valuation with intraday chronological replay for backdated receipts,
              negative-stock shortfall flags, and 60-day batch-expiry tracking — zero row/SKU cap.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className={`inline-flex rounded-lg border p-0.5 ${insetCls}`}>
              {(["FIFO", "FEFO"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchMethod(m)}
                  className={`rounded-md px-3 py-1 font-medium transition-colors ${
                    method === m ? mainCta : mutedCls
                  }`}
                >
                  {m === "FIFO" ? "FIFO (Traders)" : "FEFO (Batch Expiry)"}
                </button>
              ))}
            </div>

            {result && (
              <>
                <button
                  type="button"
                  onClick={handleExportXlsx}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-medium ${mainCta}`}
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

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            aria-label="Upload stock movement CSV or Excel file"
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.xlsx,.xlsm"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setUploadedFile(f);
                void executeValuation({ file: f, nextMethod: method });
              }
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
            <span>{busy ? "Computing..." : "Pick Stock Sheet (.csv / .xlsx)"}</span>
          </MagneticButton>
          <button
            type="button"
            onClick={() => {
              setUploadedFile(null);
              setMethod("FIFO");
              void executeValuation({ sample: "trader_fifo", nextMethod: "FIFO" });
            }}
            className={`h-8 rounded-md border px-3 font-medium ${insetCls}`}
          >
            Trader FIFO Sample
          </button>
          <button
            type="button"
            onClick={() => {
              setUploadedFile(null);
              setMethod("FEFO");
              void executeValuation({ sample: "batch_fefo", nextMethod: "FEFO" });
            }}
            className={`h-8 rounded-md border px-3 font-medium ${insetCls}`}
          >
            Batch Expiry FEFO Sample
          </button>
          <span className={`ml-auto text-[11px] ${mutedCls}`}>
            {uploadedFile ? `Loaded locally: ${uploadedFile.name}` : "100% browser-local"}
          </span>
        </div>

        {error && (
          <p role="alert" className={`mt-3 text-xs ${redText}`}>
            {error}
          </p>
        )}
      </div>

      {busy && <div className="skeleton-shimmer h-64 rounded-lg border border-current/10" />}

      {!busy && result && (
        <>
          {result.alerts.length > 0 && (
            <div
              role="status"
              className={`space-y-1.5 rounded-lg border px-4 py-3 text-xs ${
                dark
                  ? "border-[#f43f5e]/40 bg-[#2a1215]/90 text-[#ffd7dc]"
                  : "border-[#e11d48]/35 bg-[#fef2f2] text-[#991b1b]"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {result.alerts.length} Stock / Expiry Alert{result.alerts.length > 1 ? "s" : ""}
                </span>
              </div>
              {result.alerts.slice(0, 20).map((al, i) => (
                <div key={`${al.sku}-${i}`} className="pl-6 text-[11px]">
                  <span className="font-mono font-semibold">{al.sku}</span> ({al.warehouse}) —{" "}
                  {al.detail}
                  {typeof al.shortfall_qty === "number" && al.shortfall_qty > 0 && (
                    <span className="ml-1.5 font-mono font-semibold">
                      (Unmet shortfall: {al.shortfall_qty} units)
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>Closing Stock Value</span>
                <PackageCheck className={`h-4 w-4 ${brassText}`} />
              </div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${greenText}`}>
                {formatCompactMoney(result.summary.total_closing_value, "INR")}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {pluralize(result.summary.sku_count, "SKU")} · {result.summary.method}
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={mutedCls}>Total COGS Issued</span>
                <Layers className={`h-4 w-4 ${brassText}`} />
              </div>
              <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums">
                {formatCompactMoney(result.summary.total_cogs, "INR")}
              </div>
              <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {result.summary.movements_processed} movements
              </div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className={`text-xs ${mutedCls}`}>Backdated Replayed</div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${brassText}`}>
                {result.summary.backdated_replayed_count}
              </div>
              <div className={`mt-0.5 text-[11px] ${mutedCls}`}>Chronologically re-sorted</div>
            </NoirTiltCard>

            <NoirTiltCard maxTilt={1.4} dark={dark} className={`rounded-lg border p-4 ${cardCls}`}>
              <div className={`text-xs ${mutedCls}`}>Expiry / Stock Alerts</div>
              <div
                className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
                  result.alerts.length > 0 ? redText : greenText
                }`}
              >
                {result.alerts.length}
              </div>
              <div className={`mt-0.5 text-[11px] ${mutedCls}`}>
                {result.summary.near_expiry_batches} batch expiry ·{" "}
                {result.summary.negative_stock_alerts} blocked
              </div>
            </NoirTiltCard>
          </div>

          <div className={`${contrastPlateCls} overflow-hidden rounded-lg`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-current/15 px-5 py-3 text-xs">
              <div className="font-serif text-lg">
                {subTab === "sku" ? "SKU Closing Stock Valuation" : "Chronological Movement Trace"}
              </div>
              <div className="inline-flex gap-1">
                <button
                  type="button"
                  onClick={() => setSubTab("sku")}
                  className={`inline-flex min-h-[28px] items-center rounded px-2.5 py-1 text-[11px] font-medium ${
                    subTab === "sku"
                      ? dark
                        ? "bg-[#181512] text-[#faf7f2]"
                        : "bg-[#c8a464] text-[#121110]"
                      : plateMuted
                  }`}
                >
                  SKU Summary ({result.sku_summary.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab("ledger")}
                  className={`inline-flex min-h-[28px] items-center rounded px-2.5 py-1 text-[11px] font-medium ${
                    subTab === "ledger"
                      ? dark
                        ? "bg-[#181512] text-[#faf7f2]"
                        : "bg-[#c8a464] text-[#121110]"
                      : plateMuted
                  }`}
                >
                  Movement Trace ({result.ledger.length})
                </button>
              </div>
            </div>

            <div className="max-h-[420px] overflow-auto">
              {subTab === "sku" ? (
                <table className="w-full border-collapse text-left font-mono text-xs tabular-nums">
                  <thead>
                    <tr className={`border-b border-current/15 text-[10px] uppercase ${plateMuted}`}>
                      <th className="px-4 py-2.5">SKU</th>
                      <th className="px-3 py-2.5 font-sans">Warehouse</th>
                      <th className="px-3 py-2.5 text-right">Closing Qty</th>
                      <th className="px-3 py-2.5 text-right">Avg Cost</th>
                      <th className="px-3 py-2.5 text-right">Closing Value</th>
                      <th className="px-3 py-2.5 text-right">Total COGS</th>
                      <th className="px-4 py-2.5 text-right">Earliest Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-current/12">
                    {result.sku_summary.slice(0, 200).map((row) => (
                      <tr key={`${row.sku}-${row.warehouse}`}>
                        <td className="px-4 py-2.5 font-semibold">{row.sku}</td>
                        <td className="px-3 py-2.5 font-sans">{row.warehouse}</td>
                        <td className="px-3 py-2.5 text-right">
                          <div>{row.closing_qty}</div>
                          {(row.shortfall_qty ?? 0) > 0 && (
                            <div className={`text-[10px] font-medium ${redText}`}>
                              Shortfall: {row.shortfall_qty}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatMoney(row.weighted_avg_cost, "INR")}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold">
                          {formatMoney(row.closing_value, "INR")}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {formatMoney(row.total_cogs, "INR")}
                        </td>
                        <td className={`px-4 py-2.5 text-right ${plateMuted}`}>
                          {row.earliest_expiry || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr className={`border-b border-current/15 text-[10px] uppercase ${plateMuted}`}>
                      <th className="px-4 py-2.5">ID</th>
                      <th className="px-3 py-2.5">Timestamp</th>
                      <th className="px-3 py-2.5">SKU</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5 text-right">Rate</th>
                      <th className="px-3 py-2.5 text-right">COGS / Inward</th>
                      <th className="px-4 py-2.5">Batch / Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-current/12">
                    {result.ledger.slice(0, 250).map((m, idx) => (
                      <tr key={`${m.movement_id}-${idx}`}>
                        <td className="px-4 py-2">{m.movement_id}</td>
                        <td className={`whitespace-nowrap px-3 py-2 ${plateMuted}`}>
                          {m.posting_dt.replace("T", " ").slice(0, 16)}
                        </td>
                        <td className="px-3 py-2 font-semibold">{m.sku}</td>
                        <td className="px-3 py-2 text-right">
                          {m.qty_change > 0 ? `+${m.qty_change}` : m.qty_change}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatMoney(m.unit_rate, "INR")}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {m.direction === "OUTWARD"
                            ? `COGS ${formatMoney(m.cogs, "INR")}`
                            : `+${formatMoney(m.value_impact, "INR")}`}
                        </td>
                        <td className={`px-4 py-2 ${plateMuted}`}>
                          {[m.batch_no, m.expiry_date].filter(Boolean).join(" · ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
