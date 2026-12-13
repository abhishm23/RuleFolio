"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Info,
  Plus,
  Printer,
  Trash2,
  Upload,
} from "lucide-react";
import {
  addDaysIso,
  compute13WeekCashflow,
  CURRENCY_LIST,
  CURRENCY_META,
  DEFAULT_FORECAST_START_MONDAY,
  export13WeekCsv,
  formatCompactMoney,
  formatMoney,
  formatShortDate,
  getCashflowPreset,
  parseCashflowCsv,
  pluralize,
  type CashflowItem,
} from "@/lib/financeMath";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface Cashflow13WeekToolProps {
  dark: boolean;
  onOpenBankScannerSample?: () => void;
}

export function Cashflow13WeekTool({
  dark,
  onOpenBankScannerSample,
}: Cashflow13WeekToolProps) {
  const { workspace, updateCashflowDraft } = useBrowserWorkspace();
  const cf = workspace.cashflowDraft;
  const { currency, startMonday, openingCash, weeklyOverhead, receivables, payables } = cf;

  const [listTab, setListTab] = useState<"ar" | "ap">("ar");
  const [activeWeekIdx, setActiveWeekIdx] = useState<number | null>(null);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const forecast = useMemo(
    () =>
      compute13WeekCashflow(
        openingCash,
        startMonday,
        receivables,
        payables,
        weeklyOverhead
      ),
    [openingCash, startMonday, receivables, payables, weeklyOverhead]
  );

  const maxAbsClosing = useMemo(
    () =>
      Math.max(
        ...forecast.weeks.map((w) => Math.abs(w.closingCash)),
        Math.abs(openingCash),
        1
      ),
    [forecast.weeks, openingCash]
  );

  const inspectedWeek =
    activeWeekIdx !== null
      ? forecast.weeks[activeWeekIdx]
      : forecast.firstDeficitWeek ?? forecast.weeks[forecast.lowestWeek - 1] ?? forecast.weeks[0];

  const loadPreset = (kind: "crunch" | "healthy") => {
    const p = getCashflowPreset(kind, startMonday);
    updateCashflowDraft({
      openingCash: p.openingCash,
      weeklyOverhead: p.weeklyOverhead,
      receivables: p.receivables,
      payables: p.payables,
    });
    setActiveWeekIdx(null);
    setCsvNotice(null);
  };

  const handleImportCsv = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCashflowCsv(text, startMonday);
      if (parsed.receivables.length === 0 && parsed.payables.length === 0) {
        const extra =
          parsed.skippedDateCount > 0
            ? ` (${pluralize(parsed.skippedDateCount, "row")} had unparseable dates; use YYYY-MM-DD, DD/MM/YYYY, or DD-MM-YYYY).`
            : "";
        setCsvNotice(
          `No valid AR/AP rows found. Include columns: type (AR/AP), party, amount, date (YYYY-MM-DD or DD/MM/YYYY).${extra}`
        );
        return;
      }
      updateCashflowDraft({
        receivables: parsed.receivables,
        payables: parsed.payables,
      });
      setActiveWeekIdx(null);
      const skipNote =
        parsed.skipped > 0
          ? ` Skipped ${pluralize(parsed.skipped, "row")}${
              parsed.skippedDateCount > 0
                ? ` (${pluralize(parsed.skippedDateCount, "unparseable date")})`
                : ""
            }${parsed.invalidRows.length > 0 ? `: ${parsed.invalidRows.slice(0, 2).join("; ")}` : "."}`
          : "";
      setCsvNotice(
        `Loaded ${parsed.receivables.length} receivables and ${parsed.payables.length} payables from ${file.name}.${skipNote}`
      );
    } catch {
      setCsvNotice("Could not read CSV file.");
    }
  };

  const handleDownloadCsv = () => {
    const csv = export13WeekCsv(forecast.weeks, currency);
    triggerBlobDownload(
      csv,
      `RuleFolio_13Week_Cash_Calendar_${startMonday}.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  const addEntry = (kind: "ar" | "ap") => {
    const newItem: CashflowItem = {
      id: `${kind}-${Date.now()}`,
      party: kind === "ar" ? "New Customer Invoice" : "New Vendor Bill",
      amount: 100000,
      dateIso: addDaysIso(startMonday, 14),
      ...(kind === "ar" ? { probabilityPct: 90 } : {}),
    };
    if (kind === "ar") {
      updateCashflowDraft({ receivables: [...receivables, newItem] });
    } else {
      updateCashflowDraft({ payables: [...payables, newItem] });
    }
  };

  const updateEntry = (
    kind: "ar" | "ap",
    id: string,
    patch: Partial<CashflowItem>
  ) => {
    if (kind === "ar") {
      updateCashflowDraft({
        receivables: receivables.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      });
    } else {
      updateCashflowDraft({
        payables: payables.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      });
    }
  };

  const removeEntry = (kind: "ar" | "ap", id: string) => {
    if (kind === "ar") {
      updateCashflowDraft({ receivables: receivables.filter((item) => item.id !== id) });
    } else {
      updateCashflowDraft({ payables: payables.filter((item) => item.id !== id) });
    }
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

  const activeItems = listTab === "ar" ? receivables : payables;

  return (
    <div className="space-y-4">
      <div className={`no-print flex items-center gap-2 rounded-lg border px-4 py-2 text-[11px] ${insetCls} ${mutedCls}`}>
        <Info className={`h-3.5 w-3.5 shrink-0 ${brassText}`} />
        <span>
          Auto-saved locally in your browser. Includes only entries added below — remember to add
          upcoming GST, TDS, PF/ESI, rent, and EMI dues manually.
        </span>
      </div>

      {/* Top Scenario & CSV Action Strip */}
      <div className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${cardCls}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {CURRENCY_LIST.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => updateCashflowDraft({ currency: code })}
              className={`h-7 rounded border px-2 font-mono text-[11px] font-medium ${
                currency === code ? mainCta : insetCls
              }`}
            >
              {code}
            </button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-current/15 sm:inline-block" />
          <button
            type="button"
            onClick={() => loadPreset("crunch")}
            className={`h-7 rounded border px-2.5 text-[11px] font-medium ${insetCls}`}
          >
            Cash Crunch Demo
          </button>
          <button
            type="button"
            onClick={() => loadPreset("healthy")}
            className={`h-7 rounded border px-2.5 text-[11px] font-medium ${insetCls}`}
          >
            Healthy Growth
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv"
            aria-label="Import AR/AP CSV"
            className="hidden"
            onChange={(e) => {
              void handleImportCsv(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium ${insetCls}`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium ${insetCls}`}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
          <MagneticButton
            strength={6}
            onClick={handleDownloadCsv}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium ${mainCta}`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </MagneticButton>
        </div>
      </div>

      {csvNotice && (
        <div className={`rounded-lg border px-4 py-2 text-xs ${insetCls}`}>{csvNotice}</div>
      )}

      {(forecast.overdueCount > 0 || forecast.outsideWindowCount > 0) && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${
            dark
              ? "border-[#c8a464]/40 bg-[#241c12]/90 text-[#f5dec0]"
              : "border-[#8f6a2a]/35 bg-[#fffbeb] text-[#78350f]"
          }`}
        >
          <span>
            {forecast.overdueCount > 0 && (
              <>
                <strong>Overdue items before Week 1 ({startMonday}):</strong>{" "}
                <span className="font-mono tabular-nums">
                  AR {formatMoney(forecast.overdueArTotal, currency, 0)}
                </span>
                {" · "}
                <span className="font-mono tabular-nums">
                  AP {formatMoney(forecast.overdueApTotal, currency, 0)}
                </span>{" "}
                ({forecast.overdueCount} item{forecast.overdueCount > 1 ? "s" : ""} dated prior to
                Week 1, excluded from W1–W13 bars).
              </>
            )}
            {forecast.overdueCount > 0 && forecast.outsideWindowCount > 0 ? " " : ""}
            {forecast.outsideWindowCount > 0 && (
              <>
                <strong>Post-Week 13:</strong> {forecast.outsideWindowCount} item
                {forecast.outsideWindowCount > 1 ? "s" : ""} fall after the 13-week forecast window.
              </>
            )}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Inputs */}
        <div className={`no-print space-y-4 rounded-lg border p-5 text-xs lg:col-span-5 ${cardCls}`}>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className={mutedCls}>
                Opening Cash ({CURRENCY_META[currency].symbol})
              </span>
              <input
                type="number"
                aria-label="Opening cash balance"
                value={openingCash}
                onChange={(e) => updateCashflowDraft({ openingCash: Number(e.target.value) || 0 })}
                className={`mt-1 h-9 w-full rounded-md border px-2.5 font-mono tabular-nums ${insetCls}`}
              />
            </label>
            <label className="block">
              <span className={mutedCls}>
                Weekly Overhead ({CURRENCY_META[currency].symbol})
              </span>
              <input
                type="number"
                aria-label="Weekly payroll and overhead"
                min={0}
                value={weeklyOverhead}
                onChange={(e) =>
                  updateCashflowDraft({ weeklyOverhead: Math.max(0, Number(e.target.value) || 0) })
                }
                className={`mt-1 h-9 w-full rounded-md border px-2.5 font-mono tabular-nums ${insetCls}`}
              />
            </label>
          </div>

          <label className="block">
            <span className={mutedCls}>Week 1 Start Date (Monday)</span>
            <input
              type="date"
              aria-label="Week 1 start date"
              value={startMonday}
              onChange={(e) =>
                updateCashflowDraft({ startMonday: e.target.value || DEFAULT_FORECAST_START_MONDAY })
              }
              className={`mt-1 h-8 w-full rounded-md border px-2.5 font-mono text-xs ${insetCls}`}
            />
          </label>

          <div className="border-t border-current/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className={`inline-flex rounded-md border p-0.5 ${insetCls}`}>
                <button
                  type="button"
                  onClick={() => setListTab("ar")}
                  className={`inline-flex min-h-[28px] items-center rounded px-2.5 py-1 text-[11px] font-medium ${
                    listTab === "ar" ? mainCta : mutedCls
                  }`}
                >
                  Receivables ({receivables.length})
                </button>
                <button
                  type="button"
                  onClick={() => setListTab("ap")}
                  className={`inline-flex min-h-[28px] items-center rounded px-2.5 py-1 text-[11px] font-medium ${
                    listTab === "ap" ? mainCta : mutedCls
                  }`}
                >
                  Payables ({payables.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => addEntry(listTab)}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${insetCls}`}
              >
                <Plus className="h-3 w-3" /> Add {listTab === "ar" ? "Inflow" : "Bill"}
              </button>
            </div>

            <div className="mt-3 max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
              {activeItems.map((item, idx) => (
                <div key={item.id} className={`space-y-2 rounded-lg border p-2.5 ${insetCls}`}>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label={`${listTab.toUpperCase()} item ${idx + 1} party`}
                      value={item.party}
                      onChange={(e) => updateEntry(listTab, item.id, { party: e.target.value })}
                      className={`h-7 min-w-0 flex-1 rounded border px-2 text-xs ${cardCls}`}
                    />
                    <button
                      type="button"
                      aria-label={`Delete ${item.party}`}
                      onClick={() => removeEntry(listTab, item.id)}
                      className={`inline-flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded opacity-70 hover:opacity-100 ${redText}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>Amount</span>
                      <input
                        type="number"
                        aria-label={`${item.party} amount`}
                        min={0}
                        value={item.amount}
                        onChange={(e) =>
                          updateEntry(listTab, item.id, {
                            amount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-2 font-mono text-[11px] tabular-nums ${cardCls}`}
                      />
                    </label>
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>
                        {listTab === "ar" ? "Expected Date" : "Due Date"}
                      </span>
                      <input
                        type="date"
                        aria-label={`${item.party} date`}
                        value={item.dateIso}
                        onChange={(e) =>
                          updateEntry(listTab, item.id, { dateIso: e.target.value })
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-2 font-mono text-[11px] ${cardCls}`}
                      />
                    </label>
                  </div>

                  {listTab === "ar" && (
                    <label className="block pt-0.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={mutedCls}>Collection Probability</span>
                        <span className={`font-mono tabular-nums ${brassText}`}>
                          {item.probabilityPct ?? 100}% (
                          {formatCompactMoney(
                            item.amount * ((item.probabilityPct ?? 100) / 100),
                            currency
                          )}
                          )
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={`Collection probability for ${item.party}`}
                        min={0}
                        max={100}
                        step={5}
                        value={item.probabilityPct ?? 100}
                        onChange={(e) =>
                          updateEntry("ar", item.id, {
                            probabilityPct: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full accent-[#c8a464]"
                      />
                    </label>
                  )}
                </div>
              ))}
              {activeItems.length === 0 && (
                <div className={`rounded-lg border p-4 text-center ${mutedCls} ${insetCls}`}>
                  No {listTab === "ar" ? "receivables" : "payables"} scheduled yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Forecast Output */}
        <div className="space-y-4 lg:col-span-7">
          {forecast.firstDeficitWeek ? (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
                dark
                  ? "border-[#f43f5e]/45 bg-[#2a1215]/90 text-[#ffd7dc]"
                  : "border-[#e11d48]/35 bg-[#fef2f2] text-[#991b1b]"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <div>
                  <span className="font-semibold">
                    Cash Deficit Alert · Week {forecast.firstDeficitWeek.week} (
                    {formatShortDate(forecast.firstDeficitWeek.weekStartIso)})
                  </span>{" "}
                  — balance drops to{" "}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(forecast.firstDeficitWeek.closingCash, currency, 0)}
                  </span>{" "}
                  ({forecast.deficitWeeksCount} deficit week
                  {forecast.deficitWeeksCount > 1 ? "s" : ""}).
                </div>
              </div>
            </div>
          ) : (
            <div
              role="status"
              className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-xs ${
                dark
                  ? "border-[#10b981]/35 bg-[#0f241b]/90 text-[#c6f6df]"
                  : "border-[#059669]/30 bg-[#ecfdf5] text-[#14532d]"
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                <strong>Liquidity Positive Across All 13 Weeks</strong> — lowest projected balance
                is{" "}
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(forecast.lowestCash, currency, 0)}
                </span>{" "}
                in Week {forecast.lowestWeek}.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Opening Cash", val: formatCompactMoney(openingCash, currency), tone: "" },
              {
                label: `Lowest (Wk ${forecast.lowestWeek})`,
                val: formatCompactMoney(forecast.lowestCash, currency),
                tone: forecast.lowestCash < 0 ? redText : greenText,
              },
              {
                label: "13-Wk Inflows",
                val: formatCompactMoney(forecast.totalInflows, currency),
                tone: greenText,
              },
              {
                label: "Ending (Wk 13)",
                val: formatCompactMoney(forecast.endingCash, currency),
                tone: forecast.endingCash < 0 ? redText : brassText,
              },
            ].map((k) => (
              <div key={k.label} className={`rounded-lg border p-3.5 ${cardCls}`}>
                <div className={`text-[11px] ${mutedCls}`}>{k.label}</div>
                <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${k.tone}`}>
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          <NoirTiltCard
            maxTilt={1.3}
            dark={!dark}
            className={`${contrastPlateCls} rounded-lg p-5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-current/15 pb-3">
              <div>
                <div className="font-serif text-xl">13-Week Closing Cash Trajectory</div>
                <div className={`font-mono text-[11px] ${plateMuted}`}>
                  Week {inspectedWeek.week} ({formatShortDate(inspectedWeek.weekStartIso)} –{" "}
                  {formatShortDate(inspectedWeek.weekEndIso)})
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                <span className={plateGreen}>
                  In +{formatCompactMoney(inspectedWeek.inflows, currency)}
                </span>
                <span className={plateRed}>
                  Out −{formatCompactMoney(inspectedWeek.outflows, currency)}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${plateInset} ${
                    inspectedWeek.isDeficit ? plateRed : ""
                  }`}
                >
                  Close {formatCompactMoney(inspectedWeek.closingCash, currency)}
                </span>
              </div>
            </div>

            <div className="mt-5 grid h-[176px] grid-cols-13 items-stretch gap-1 sm:gap-1.5">
              {forecast.weeks.map((w, idx) => {
                const pct = Math.max(8, Math.round((Math.abs(w.closingCash) / maxAbsClosing) * 100));
                const isSelected = inspectedWeek.week === w.week;
                return (
                  <button
                    key={w.week}
                    type="button"
                    aria-label={`Week ${w.week} closing cash ${formatMoney(w.closingCash, currency, 0)}`}
                    onMouseEnter={() => setActiveWeekIdx(idx)}
                    onFocus={() => setActiveWeekIdx(idx)}
                    onClick={() => setActiveWeekIdx(idx)}
                    className={`group flex flex-col items-center justify-between rounded px-0.5 py-1 transition-colors ${
                      isSelected ? "bg-current/[0.08]" : "hover:bg-current/[0.04]"
                    }`}
                  >
                    <div className="flex h-[68px] w-full items-end justify-center">
                      {!w.isDeficit && (
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full max-w-[24px] rounded-t transition-all duration-200 ${
                            isSelected
                              ? "bg-[#c8a464]"
                              : dark
                                ? "bg-[#181512]/75 group-hover:bg-[#8f6a2a]"
                                : "bg-[#c8a464]/75 group-hover:bg-[#c8a464]"
                          }`}
                        />
                      )}
                    </div>
                    <div className="h-[1px] w-full bg-current/25" />
                    <div className="flex h-[68px] w-full items-start justify-center">
                      {w.isDeficit && (
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-full max-w-[24px] rounded-b bg-[#e11d48] transition-all duration-200"
                        />
                      )}
                    </div>
                    <span
                      className={`mt-1 font-mono text-[10px] tabular-nums ${
                        w.isDeficit ? plateRed : plateMuted
                      }`}
                    >
                      {w.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </NoirTiltCard>

          <div className={`overflow-hidden rounded-lg border ${cardCls}`}>
            <div className="max-h-[220px] overflow-x-auto overflow-y-auto">
              <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                <thead className={`sticky top-0 border-b border-current/15 text-[10px] uppercase ${insetCls} ${mutedCls}`}>
                  <tr>
                    <th className="px-3.5 py-2">Week</th>
                    <th className="px-3 py-2">Start</th>
                    <th className="px-3 py-2 text-right">Inflows</th>
                    <th className="px-3 py-2 text-right">Outflows</th>
                    <th className="px-3.5 py-2 text-right">Closing Cash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-current/10">
                  {forecast.weeks.map((w) => (
                    <tr
                      key={w.week}
                      className={w.isDeficit ? "bg-[#e11d48]/10 font-medium" : ""}
                    >
                      <td className="px-3.5 py-1.5">Week {w.week}</td>
                      <td className={`px-3 py-1.5 ${mutedCls}`}>
                        {formatShortDate(w.weekStartIso)}
                      </td>
                      <td className={`px-3 py-1.5 text-right ${w.inflows > 0 ? greenText : mutedCls}`}>
                        {formatMoney(w.inflows, currency, 0)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {formatMoney(w.outflows, currency, 0)}
                      </td>
                      <td
                        className={`px-3.5 py-1.5 text-right font-semibold ${
                          w.isDeficit ? redText : ""
                        }`}
                      >
                        {formatMoney(w.closingCash, currency, 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {onOpenBankScannerSample && (
              <div className={`no-print flex flex-wrap items-center justify-between gap-2 border-t border-current/12 px-4 py-2.5 text-xs ${insetCls}`}>
                <span className={mutedCls}>
                  Have a bank statement export? Scan for running-balance discontinuities &amp;
                  repeat debits locally.
                </span>
                <button
                  type="button"
                  onClick={onOpenBankScannerSample}
                  className={`inline-flex min-h-[28px] items-center gap-1 py-1 font-medium transition-colors ${brassText} hover:underline`}
                >
                  <span>Open Bank Sample in Sheet Scanner</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
