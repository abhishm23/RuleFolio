"use client";

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ComponentType,
} from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Code2, Lock, Mail, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import {
  categoryForRuleFolioTool,
  isValidRuleFolioToolId,
  RULEFOLIO_CATEGORIES,
  RULEFOLIO_TOOLS,
  SITE_CONFIG,
} from "@/lib/siteConfig";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import { warmSpreadsheetWorker } from "@/lib/workerClient";
import type { RuleFolioToolId } from "@/types/tools";
import { NoirAmbientField } from "./ArchivalMotion";
import { RuleFolioHeader } from "./RuleFolioHeader";
import { GstInvoiceTool } from "@/components/noir/tools/GstInvoiceTool";

function ToolLoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="skeleton-shimmer h-28 rounded-lg border border-current/10" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="skeleton-shimmer h-80 rounded-lg border border-current/10 lg:col-span-5" />
        <div className="skeleton-shimmer h-80 rounded-lg border border-current/10 lg:col-span-7" />
      </div>
    </div>
  );
}

function memoLazy<P>(
  loader: () => Promise<{ default: ComponentType<P> }>
) {
  let cached: Promise<{ default: ComponentType<P> }> | null = null;
  const preload = (): Promise<{ default: ComponentType<P> }> => {
    if (!cached) {
      cached = loader();
    }
    return cached;
  };
  return { Component: lazy(preload), preload };
}

// Heavy tools code-split into lazy chunks; shared memoized Promises guarantee zero
// network fetches when toggling Airplane Mode / Offline after initial post-paint warmup.
const einvoiceLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/EinvoiceJsonTool")).EinvoiceJsonTool,
}));
const gstinLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/GstinBatchTool")).GstinBatchTool,
}));
const imsLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/ImsReconcilerTool")).ImsReconcilerTool,
}));
const trialBalanceLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/TrialBalanceTool")).TrialBalanceTool,
}));
const sheetCleanerLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/SheetCleanerTool")).SheetCleanerTool,
}));
const cashflowLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/Cashflow13WeekTool")).Cashflow13WeekTool,
}));
const marginLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/MarginPayoutLabTool")).MarginPayoutLabTool,
}));
const fifoLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/FifoInventoryTool")).FifoInventoryTool,
}));
const tallyXmlLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/TallyXmlTool")).TallyXmlTool,
}));
const scannerLazy = memoLazy(async () => ({
  default: (await import("@/components/noir/tools/SpreadsheetHealthScannerTool"))
    .SpreadsheetHealthScannerTool,
}));

const EinvoiceJsonTool = einvoiceLazy.Component;
const GstinBatchTool = gstinLazy.Component;
const ImsReconcilerTool = imsLazy.Component;
const TrialBalanceTool = trialBalanceLazy.Component;
const SheetCleanerTool = sheetCleanerLazy.Component;
const Cashflow13WeekTool = cashflowLazy.Component;
const MarginPayoutLabTool = marginLazy.Component;
const FifoInventoryTool = fifoLazy.Component;
const TallyXmlTool = tallyXmlLazy.Component;
const SpreadsheetHealthScannerTool = scannerLazy.Component;

const LAZY_TOOL_PRELOADERS = [
  einvoiceLazy.preload,
  gstinLazy.preload,
  imsLazy.preload,
  trialBalanceLazy.preload,
  sheetCleanerLazy.preload,
  cashflowLazy.preload,
  marginLazy.preload,
  fifoLazy.preload,
  tallyXmlLazy.preload,
  scannerLazy.preload,
];

export function RuleFolioWorkbench() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const { setLastActiveTool } = useBrowserWorkspace();

  const [activeTool, setActiveTool] = useState<RuleFolioToolId>("gst");
  const [offlineReady, setOfflineReady] = useState(false);
  const [scannerSampleId, setScannerSampleId] = useState<
    "d2c_payouts" | "smb_bank" | "gst_purchases"
  >("d2c_payouts");
  const [scannerIncomingFile, setScannerIncomingFile] = useState<File | null>(null);

  // Sync deep-link `/?tool=<id>` on mount & browser back/forward
  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const qTool = params.get("tool");
      if (isValidRuleFolioToolId(qTool)) {
        setActiveTool(qTool);
      } else if (qTool !== null) {
        setActiveTool("gst");
        window.history.replaceState(null, "", "/?tool=gst");
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  // Post-paint idle warmup: preloads lazy tool chunks & singleton Web Worker while online
  // so switching to Airplane Mode immediately after load executes all 11 tools with 0 network calls.
  useEffect(() => {
    if (typeof window === "undefined" || navigator.onLine === false) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void Promise.all([
        warmSpreadsheetWorker(),
        ...LAZY_TOOL_PRELOADERS.map((preload) => preload()),
      ])
        .then(() => {
          if (!cancelled) setOfflineReady(true);
        })
        .catch(() => {
          // Ignore warmup failures if user went offline mid-preload
        });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const selectTool = useCallback(
    (next: RuleFolioToolId) => {
      setActiveTool(next);
      setLastActiveTool(next);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/?tool=${encodeURIComponent(next)}`);
      }
    },
    [setLastActiveTool]
  );

  const openScannerWithSample = useCallback(
    (sample: "d2c_payouts" | "smb_bank" | "gst_purchases") => {
      setScannerIncomingFile(null);
      setScannerSampleId(sample);
      selectTool("scanner");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [selectTool]
  );

  const openScannerWithFile = useCallback(
    (file: File) => {
      setScannerIncomingFile(file);
      selectTool("scanner");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [selectTool]
  );

  const activeCategoryId = categoryForRuleFolioTool(activeTool);
  const activeCategory =
    RULEFOLIO_CATEGORIES.find((c) => c.id === activeCategoryId) ?? RULEFOLIO_CATEGORIES[0];
  const activeToolMeta =
    RULEFOLIO_TOOLS.find((t) => t.id === activeTool) ?? RULEFOLIO_TOOLS[0];

  const cardCls = isDark
    ? "border-[#c8a464]/22 bg-[#1a1816]/90 text-[#f4efe6] backdrop-blur-[2px]"
    : "border-[#8f6a2a]/20 bg-[#ffffff]/92 text-[#181512] backdrop-blur-[2px]";
  const insetCls = isDark
    ? "border-[#c8a464]/18 bg-[#121110]/90 text-[#f4efe6]"
    : "border-[#8f6a2a]/18 bg-[#f5f1e8]/90 text-[#181512]";
  const mutedCls = isDark ? "text-[#b7afa2]" : "text-[#4a453e]";
  const brassText = isDark ? "text-[#c8a464]" : "text-[#8f6a2a]";

  return (
    <div
      className={`relative min-h-screen overflow-x-clip transition-colors duration-200 ${
        isDark ? "noir-bg-dark text-[#f4efe6]" : "noir-bg-light text-[#181512]"
      }`}
    >
      <NoirAmbientField dark={isDark} />
      <div
        aria-hidden="true"
        className="paper-grain-overlay no-print pointer-events-none fixed inset-0 z-0"
      />

      <RuleFolioHeader
        activeRoute="/"
        onLogoClick={() => selectTool("gst")}
      />

      <main
        id="main-content"
        data-offline-ready={offlineReady ? "true" : "warming"}
        className="relative z-10 mx-auto max-w-[1320px] px-3 pb-16 pt-6 sm:px-6 lg:px-8"
      >
        {/* Compact Masthead Strip */}
        <section className="no-print mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-current/12 pb-5">
          <div className="max-w-[780px]">
            <div className={`inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] ${brassText}`}>
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Open-Source Educational &amp; Research Project (MIT) · 11 Browser-Local Tools</span>
            </div>
            <h1 className="mt-1.5 font-serif text-3xl leading-[1.08] tracking-[-0.02em] sm:text-[42px]">
              Deterministic GST, Ledger &amp; Spreadsheet Workbench
            </h1>
            <p className={`mt-2 text-xs leading-relaxed sm:text-sm ${mutedCls}`}>
              Built for transparent accounting math, local-first research, and everyday learning.
              Turn off your Wi-Fi and every calculator still works — fixed-point arithmetic,
              macro-free exports, and local browser auto-save with zero uploads and zero monetization.
            </p>
            <div className={`mt-3 flex flex-wrap items-center gap-2 text-[11px] ${mutedCls}`}>
              <span>Actively maintained · Suggest a feature or improvement:</span>
              <a
                href={`mailto:${SITE_CONFIG.contactEmail}?subject=${encodeURIComponent("RuleFolio Suggestion / Improvement")}`}
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors hover:opacity-90 ${insetCls} ${brassText}`}
              >
                <Mail className="h-3 w-3 shrink-0" />
                <span>{SITE_CONFIG.contactEmail}</span>
              </a>
              <a
                href={SITE_CONFIG.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors hover:opacity-90 ${insetCls} ${mutedCls}`}
              >
                <Code2 className="h-3 w-3 shrink-0" />
                <span>Source &amp; Fork (MIT)</span>
              </a>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-[11px] sm:hidden ${insetCls} ${mutedCls}`}
          >
            <Lock className={`h-3 w-3 shrink-0 ${brassText}`} />
            <span>{SITE_CONFIG.onDeviceBadge}</span>
          </div>
        </section>

        {/* 2-Level 5-Category / 11-Tool Navigation Strip */}
        <nav aria-label="RuleFolio workbench tools" className="no-print mb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Tool categories"
              className={`inline-flex max-w-full flex-wrap gap-1 rounded-lg border p-1 text-xs ${cardCls}`}
            >
              {RULEFOLIO_CATEGORIES.map((cat) => {
                const active = cat.id === activeCategoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTool(cat.tools[0].id)}
                    className={`relative whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors ${
                      active
                        ? isDark
                          ? "text-[#121110]"
                          : "text-[#faf7f2]"
                        : mutedCls
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="rulefolio-cat-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className={`absolute inset-0 rounded-md ${
                          isDark ? "bg-[#c8a464]" : "bg-[#181512]"
                        }`}
                      />
                    )}
                    <span className="relative z-10">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            <span className={`font-mono text-[11px] tabular-nums ${mutedCls}`}>
              {activeCategory.label} · {activeCategory.tools.length}{" "}
              {activeCategory.tools.length === 1 ? "tool" : "tools"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label={`${activeCategory.label} tools`}
              className={`inline-flex max-w-full flex-wrap gap-1 rounded-lg border p-1 text-xs ${insetCls}`}
            >
              {activeCategory.tools.map((tool) => {
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTool(tool.id)}
                    className={`relative whitespace-nowrap rounded-md px-3 py-1 font-medium transition-colors ${
                      active
                        ? isDark
                          ? "text-[#f4efe6]"
                          : "text-[#181512]"
                        : mutedCls
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="rulefolio-tool-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className={`absolute inset-0 rounded-md border ${
                          isDark
                            ? "border-[#c8a464]/55 bg-[#c8a464]/16"
                            : "border-[#8f6a2a]/45 bg-[#8f6a2a]/12"
                        }`}
                      />
                    )}
                    <span className="relative z-10">{tool.label}</span>
                  </button>
                );
              })}
            </div>

            <span className={`hidden text-xs lg:inline ${mutedCls}`}>
              {activeToolMeta.summary}
            </span>
          </div>
        </nav>

        {/* Active Tool Stage */}
        <section aria-label={activeToolMeta.label}>
          <Suspense fallback={<ToolLoadingSkeleton />}>
            {activeTool === "gst" && <GstInvoiceTool dark={isDark} />}
            {activeTool === "einvoice" && <EinvoiceJsonTool dark={isDark} />}
            {activeTool === "gstin" && <GstinBatchTool dark={isDark} />}
            {activeTool === "ims" && <ImsReconcilerTool dark={isDark} />}
            {activeTool === "trial_balance" && (
              <TrialBalanceTool
                dark={isDark}
                onSendFileToScanner={openScannerWithFile}
              />
            )}
            {activeTool === "cleaner" && (
              <SheetCleanerTool
                dark={isDark}
                onOpenScannerSample={() => openScannerWithSample("smb_bank")}
                onSendFileToScanner={openScannerWithFile}
              />
            )}
            {activeTool === "cashflow" && (
              <Cashflow13WeekTool
                dark={isDark}
                onOpenBankScannerSample={() => openScannerWithSample("smb_bank")}
              />
            )}
            {activeTool === "margin" && <MarginPayoutLabTool dark={isDark} />}
            {activeTool === "fifo" && <FifoInventoryTool dark={isDark} />}
            {activeTool === "tally_xml" && <TallyXmlTool dark={isDark} />}
            {activeTool === "scanner" && (
              <SpreadsheetHealthScannerTool
                dark={isDark}
                initialSampleId={scannerSampleId}
                incomingFile={scannerIncomingFile}
              />
            )}
          </Suspense>
        </section>

        {/* Quiet 11-Tool Quick Index + Open-Source Maintainer Contact + Compact Zero-Liability Footer */}
        <footer className="no-print mt-14 space-y-5 border-t border-current/12 pt-6 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`mr-1 font-mono text-[10px] uppercase tracking-wider ${mutedCls}`}>
              All 11 Local Tools:
            </span>
            {RULEFOLIO_TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  selectTool(t.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`inline-flex min-h-[28px] items-center rounded border px-2.5 py-1 text-[11px] transition-colors ${
                  activeTool === t.id ? `${brassText} border-current` : `${insetCls} ${mutedCls}`
                }`}
              >
                {t.shortLabel}
              </button>
            ))}
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-4 rounded-lg border px-4 py-3 ${insetCls}`}>
            <div className="max-w-[74ch] space-y-1">
              <div className={`font-mono text-[10px] uppercase tracking-wider ${brassText}`}>
                Open Source · Actively Maintained · Direct Suggestions Welcome
              </div>
              <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                RuleFolio is an educational and research project released publicly under the MIT
                License so anyone can inspect, copy, or self-host it. Need a new utility, formula
                fix, or workflow improvement? Email directly or open an issue — useful community
                requests are actively built and added.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <a
                href={`mailto:${SITE_CONFIG.contactEmail}?subject=${encodeURIComponent("RuleFolio Feature Request / Feedback")}`}
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-2.5 py-1 font-mono font-medium transition-colors hover:opacity-90 ${cardCls} ${brassText}`}
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span>{SITE_CONFIG.contactEmail}</span>
              </a>
              <a
                href={SITE_CONFIG.issuesUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-2.5 py-1 font-medium transition-colors hover:opacity-90 ${cardCls} ${mutedCls}`}
              >
                <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
                <span>Suggest Improvement</span>
              </a>
              <a
                href={SITE_CONFIG.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-2.5 py-1 font-medium transition-colors hover:opacity-90 ${cardCls} ${mutedCls}`}
              >
                <Code2 className="h-3.5 w-3.5 shrink-0" />
                <span>GitHub (MIT)</span>
              </a>
            </div>
          </div>

          <div className={`flex flex-wrap items-start justify-between gap-4 leading-relaxed ${mutedCls}`}>
            <p className="max-w-[82ch] text-[11px]">
              <strong>{SITE_CONFIG.onDeviceBadge}.</strong> {SITE_CONFIG.zeroLiabilityNotice}
            </p>
            <div className="flex shrink-0 items-center gap-4 text-[11px]">
              <Link
                href="/terms"
                prefetch={false}
                className={`inline-flex min-h-[28px] items-center font-medium underline ${brassText}`}
              >
                Terms, MIT License &amp; Privacy
              </Link>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
