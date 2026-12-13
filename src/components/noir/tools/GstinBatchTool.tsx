"use client";

import { useMemo } from "react";
import { Download, Info, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  exportGstinBatchCsv,
  validateGstinBatchClient,
} from "@/lib/financeMath";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import { MagneticButton } from "@/components/rulefolio/ArchivalMotion";

interface GstinBatchToolProps {
  dark: boolean;
}

export function GstinBatchTool({ dark }: GstinBatchToolProps) {
  const { workspace, updateGstinDraft } = useBrowserWorkspace();
  const gstinInput = workspace.gstinDraft;

  const result = useMemo(() => {
    const list = gstinInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return validateGstinBatchClient(list, 1000);
  }, [gstinInput]);

  const handleExportCsv = () => {
    if (result.items.length === 0) return;
    const csv = exportGstinBatchCsv(result.items);
    triggerBlobDownload(
      csv,
      "RuleFolio_Offline_GSTIN_Check.csv",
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
  const contrastPlateCls = dark ? "noir-parchment-plate" : "noir-espresso-plate";
  const plateMuted = dark ? "text-[#5c5347]" : "text-[#b7afa2]";
  const plateRed = dark ? "text-[#be123c]" : "text-[#fb7185]";
  const plateGreen = dark ? "text-[#047857]" : "text-[#34d399]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  return (
    <div className="space-y-4">
      <div
        role="note"
        className={`flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <Info className={`h-4 w-4 shrink-0 ${brassText}`} />
        <span>
          <strong>Offline Mathematical Checksum Only:</strong> Validates 15-character structure,
          official Mod-36 check digit, 38 Indian states/UTs + export code{" "}
          <span className="font-mono">96</span>, and PAN entity type locally. Does NOT query the
          live GSTN portal for Active, Suspended, or Cancelled registration status.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div
          className={`flex flex-col justify-between rounded-lg border p-5 lg:col-span-5 ${cardCls}`}
        >
          <div>
            <label
              htmlFor="rulefolio-gstin-batch"
              className={`block text-xs font-medium ${mutedCls}`}
            >
              Paste up to 1,000 GSTINs (one per line, comma, or semicolon separated)
            </label>
            <textarea
              aria-label="Vendor GSTIN batch list"
              id="rulefolio-gstin-batch"
              rows={9}
              spellCheck={false}
              value={gstinInput}
              onChange={(e) => updateGstinDraft(e.target.value)}
              placeholder="27AAACP3682N1ZY"
              className={`mt-3 w-full rounded-lg border p-3 font-mono text-xs ${insetCls}`}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className={`font-mono text-[11px] tabular-nums ${mutedCls}`}>
              {result.total} checked locally · 0 server calls
            </span>
            <MagneticButton
              strength={6}
              disabled={result.items.length === 0}
              onClick={handleExportCsv}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium disabled:opacity-40 ${mainCta}`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </MagneticButton>
          </div>
        </div>

        <div className={`${contrastPlateCls} overflow-hidden rounded-lg lg:col-span-7`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-current/15 px-5 py-3 text-xs">
            <span className={plateMuted}>Offline Mod-36 Decode Results</span>
            <span className={`font-mono font-semibold tabular-nums ${plateGreen}`}>
              {result.valid_count}/{result.total} format &amp; checksum valid
            </span>
          </div>
          {result.truncated && (
            <div className={`border-b border-current/15 px-5 py-2 font-mono text-[11px] ${plateRed}`}>
              Showing first 1,000 of {result.total_submitted} submitted entries.
            </div>
          )}
          {result.items.length > 250 && (
            <div className={`border-b border-current/15 px-5 py-2 font-mono text-[11px] ${plateMuted}`}>
              Previewing first 250 of {result.items.length.toLocaleString("en-IN")} decoded entries — Export CSV downloads all {result.items.length.toLocaleString("en-IN")}.
            </div>
          )}

          <div className="max-h-[420px] divide-y divide-current/10 overflow-y-auto font-mono text-xs">
            {result.items.length > 0 ? (
              result.items.slice(0, 250).map((res, i) => (
                <div
                  key={`${res.gstin}-${i}`}
                  className="flex flex-wrap items-start justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{res.gstin}</div>
                    <div className={`mt-0.5 font-sans text-xs ${plateMuted}`}>
                      {[
                        res.state_code ? `Code ${res.state_code}` : null,
                        res.state_name,
                        res.entity_type,
                        res.reason,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  {res.is_valid ? (
                    <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] ${plateGreen}`}>
                      <ShieldCheck className="h-3.5 w-3.5" /> Format &amp; Checksum Valid (Offline
                      Only)
                    </span>
                  ) : (
                    <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] ${plateRed}`}>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {res.expected_check_digit
                        ? `Checksum Mismatch (expected ${res.expected_check_digit})`
                        : "Invalid Format"}
                    </span>
                  )}
                </div>
              ))
            ) : (
              <div className={`px-5 py-10 text-center font-sans text-xs ${plateMuted}`}>
                Paste one or more 15-character GSTINs on the left to decode instantly offline.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
