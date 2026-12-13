"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Code2, Download, Info, RefreshCw, Upload } from "lucide-react";
import { formatMoney } from "@/lib/financeMath";
import {
  generateTallyXmlClient,
  generateTallyXmlFromFileClient,
  getSampleTallyRows,
} from "@/lib/rulefolioEngines";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import type { TallyXmlResponse } from "@/types/tools";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface TallyXmlToolProps {
  dark: boolean;
}

export function TallyXmlTool({ dark }: TallyXmlToolProps) {
  const { workspace } = useBrowserWorkspace();
  const [companyName, setCompanyName] = useState(workspace.sellerProfile.businessName);
  const [voucherType, setVoucherType] = useState<"Sales" | "Purchase">("Sales");
  const [ledgerName, setLedgerName] = useState("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [result, setResult] = useState<TallyXmlResponse | null>(() =>
    generateTallyXmlClient(getSampleTallyRows(), {
      companyName: workspace.sellerProfile.businessName,
      voucherType: "Sales",
      baseLedgerName: "",
    })
  );
  const [showXml, setShowXml] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const companyMissing = companyName.trim().length === 0;

  const runConvert = useCallback(
    async (opts: {
      file?: File | null;
      vType: "Sales" | "Purchase";
      company: string;
      ledger: string;
    }) => {
      if (!opts.company.trim()) {
        setError("Target Company Name is required before generating Tally XML.");
        return;
      }
      setBusy(true);
      setError(null);
      try {
        if (opts.file) {
          const bytes = new Uint8Array(await opts.file.arrayBuffer());
          const data = generateTallyXmlFromFileClient(
            { bytes, filename: opts.file.name },
            {
              companyName: opts.company,
              voucherType: opts.vType,
              baseLedgerName: opts.ledger,
            }
          );
          setResult(data);
        } else {
          const data = generateTallyXmlClient(getSampleTallyRows(), {
            companyName: opts.company,
            voucherType: opts.vType,
            baseLedgerName: opts.ledger,
          });
          setResult(data);
        }
      } catch (err: unknown) {
        setResult(null);
        setError(err instanceof Error ? err.message : "Could not build Tally-compatible XML.");
      } finally {
        setBusy(false);
      }
    },
    []
  );

  // Live-sync company / base ledger edits into generated XML so Download is never stale
  useEffect(() => {
    if (!companyName.trim()) return;
    const timer = window.setTimeout(() => {
      void runConvert({
        file: uploadedFile,
        vType: voucherType,
        company: companyName,
        ledger: ledgerName,
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [companyName, ledgerName, voucherType, uploadedFile, runConvert]);

  const handleDownloadXml = () => {
    if (!result || companyMissing) return;
    triggerBlobDownload(
      result.xml_content,
      "RuleFolio_Vouchers_TallyCompatible.xml",
      "application/xml;charset=utf-8;"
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
  const contrastPlateCls = dark ? "noir-parchment-plate" : "noir-espresso-plate";
  const plateMuted = dark ? "text-[#5c5347]" : "text-[#b7afa2]";
  const plateInset = dark
    ? "border-[#181512]/16 bg-[#eae3d6]"
    : "border-[#c8a464]/25 bg-[#121110]";
  const plateGreen = dark ? "text-[#047857]" : "text-[#34d399]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  const expectedLedger =
    ledgerName.trim() || (voucherType === "Sales" ? "Sales Accounts" : "Purchase Accounts");
  const expectedCompany = companyName.trim() || "My Company";
  const hasPendingChanges =
    Boolean(result) &&
    (result!.company_name !== expectedCompany ||
      result!.base_ledger_name !== expectedLedger);

  return (
    <div className="space-y-4">
      <div
        role="note"
        className={`flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <Info className={`h-4 w-4 shrink-0 ${brassText}`} />
        <span>
          <strong>Nominative Fair-Use &amp; Testing Notice:</strong> RuleFolio is an independent
          open project not affiliated with or endorsed by Tally Solutions Pvt. Ltd. Always test
          imported XML vouchers inside a backup/dummy company first and verify CGST/SGST vs IGST
          ledger names before posting to live books.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Config & Upload */}
        <div className={`space-y-4 rounded-lg border p-5 text-xs lg:col-span-5 ${cardCls}`}>
          <div>
            <h2 className="font-serif text-2xl">XML Voucher Exporter (TallyPrime-Compatible)</h2>
            <p className={`mt-1 ${mutedCls}`}>
              Convert local CSV or Excel sales/purchase registers into zero-sum XML vouchers (
              <span className="font-mono">Sum Dr = Sum Cr</span>) with strict XML escaping — no
              voucher count cap.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["Sales", "Purchase"] as const).map((vt) => (
              <button
                key={vt}
                type="button"
                onClick={() => {
                  setVoucherType(vt);
                  void runConvert({
                    file: uploadedFile,
                    vType: vt,
                    company: companyName,
                    ledger: ledgerName,
                  });
                }}
                className={`h-8 rounded-md border font-medium transition-colors ${
                  voucherType === vt ? mainCta : insetCls
                }`}
              >
                {vt} Vouchers
              </button>
            ))}
          </div>

          <label className="block">
            <span className={mutedCls}>Target Company Name</span>
            <input
              aria-label="Target company name"
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
            />
          </label>

          <label className="block">
            <span className={mutedCls}>
              Base Ledger Name (optional — defaults to {voucherType} Accounts)
            </span>
            <input
              aria-label="Base ledger name"
              type="text"
              placeholder={voucherType === "Sales" ? "Sales Accounts" : "Purchase Accounts"}
              value={ledgerName}
              onChange={(e) => setLedgerName(e.target.value)}
              className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={busy || companyMissing}
              onClick={() =>
                void runConvert({
                  file: uploadedFile,
                  vType: voucherType,
                  company: companyName,
                  ledger: ledgerName,
                })
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 font-medium transition-colors disabled:opacity-45 ${
                hasPendingChanges ? mainCta : insetCls
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
              <span>Refresh XML</span>
            </button>
            {hasPendingChanges && (
              <span className={`text-[11px] font-medium ${redText}`}>
                Click Refresh XML to apply company/ledger edits
              </span>
            )}
          </div>

          <div className="space-y-2 border-t border-current/10 pt-3">
            <input
              aria-label="Upload sales or purchase register for Tally-compatible XML"
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xlsm"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setUploadedFile(f);
                  void runConvert({
                    file: f,
                    vType: voucherType,
                    company: companyName,
                    ledger: ledgerName,
                  });
                }
                e.target.value = "";
              }}
            />
            <div className="flex flex-wrap gap-2">
              <MagneticButton
                strength={6}
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-3 font-medium ${mainCta}`}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{busy ? "Converting..." : "Pick Register (.csv / .xlsx)"}</span>
              </MagneticButton>
              <button
                type="button"
                onClick={() => {
                  setUploadedFile(null);
                  void runConvert({
                    file: null,
                    vType: voucherType,
                    company: companyName,
                    ledger: ledgerName,
                  });
                }}
                className={`h-9 rounded-md border px-3 font-medium ${insetCls}`}
              >
                Sample Register
              </button>
            </div>
            <div className={`text-[11px] ${mutedCls}`}>
              {uploadedFile ? `Loaded locally: ${uploadedFile.name}` : "Using 6-voucher GST sample"}{" "}
              · 100% browser-local
            </div>
          </div>

          {(companyMissing || error) && (
            <p role="alert" className={redText}>
              {companyMissing
                ? "Target Company Name is required before generating Tally XML."
                : error}
            </p>
          )}
        </div>

        {/* Right Contrasting Output Plate */}
        <NoirTiltCard
          maxTilt={1.3}
          dark={!dark}
          className={`${contrastPlateCls} rounded-lg p-6 lg:col-span-7`}
        >
          {result ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/15 pb-3">
                <div>
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    <CheckCircle2 className={`h-4 w-4 ${plateGreen}`} />
                    <span className={plateGreen}>
                      {result.balanced_vouchers} Balanced {result.voucher_type} Vouchers (Sum Dr =
                      Sum Cr)
                    </span>
                  </div>
                  <div className={`mt-0.5 text-xs ${plateMuted}`}>
                    Target company: {result.company_name} · Ledger: {result.base_ledger_name}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowXml((v) => !v)}
                    className="inline-flex h-8 items-center gap-1 rounded border border-current/25 px-2.5 text-xs font-medium"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>{showXml ? "Table" : "View XML"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={companyMissing}
                    onClick={handleDownloadXml}
                    className={`inline-flex h-8 items-center gap-1.5 rounded px-3.5 text-xs font-medium disabled:opacity-45 ${
                      dark ? "bg-[#181512] text-[#faf7f2]" : "bg-[#c8a464] text-[#121110]"
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .xml</span>
                  </button>
                </div>
              </div>

              <div className={`grid grid-cols-3 gap-2 rounded border p-3 font-mono text-xs tabular-nums ${plateInset}`}>
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>Taxable Total</div>
                  <div className="font-semibold">{formatMoney(result.total_taxable, "INR", 0)}</div>
                </div>
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>GST Total</div>
                  <div className="font-semibold">{formatMoney(result.total_tax, "INR", 0)}</div>
                </div>
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>Grand Total</div>
                  <div className="font-semibold">{formatMoney(result.grand_total, "INR", 0)}</div>
                </div>
              </div>

              {result.warnings.length > 0 && (
                <div role="status" className={`space-y-1 rounded border p-3 text-[11px] ${plateInset}`}>
                  {result.warnings.map((w, wi) => (
                    <div key={wi} className={plateMuted}>
                      • {w}
                    </div>
                  ))}
                </div>
              )}

              {showXml ? (
                <pre
                  className={`max-h-[320px] overflow-auto rounded border p-3.5 font-mono text-[11px] leading-relaxed ${plateInset}`}
                >
                  {result.xml_content}
                </pre>
              ) : (
                <div className="max-h-[320px] overflow-auto">
                  <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                    <thead>
                      <tr className={`border-b border-current/15 text-[10px] uppercase ${plateMuted}`}>
                        <th className="py-2 pr-2">Voucher #</th>
                        <th className="px-2 py-2">Date</th>
                        <th className="px-2 py-2 font-sans">Party Ledger</th>
                        <th className="px-2 py-2 text-right">Taxable</th>
                        <th className="px-2 py-2 text-right">GST</th>
                        <th className="py-2 pl-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-current/12">
                      {result.preview_vouchers.slice(0, 200).map((v, idx) => (
                        <tr key={`${v.voucher_no}-${idx}`}>
                          <td className="py-2 pr-2 font-semibold">{v.voucher_no}</td>
                          <td className={`px-2 py-2 ${plateMuted}`}>{v.date}</td>
                          <td className="max-w-[180px] truncate px-2 py-2 font-sans" title={v.party}>
                            {v.party}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {formatMoney(v.taxable, "INR", 0)}
                          </td>
                          <td className="px-2 py-2 text-right">{formatMoney(v.tax, "INR", 0)}</td>
                          <td className="py-2 pl-2 text-right font-semibold">
                            {formatMoney(v.total, "INR", 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className={`py-12 text-center text-xs ${plateMuted}`}>
              Building TallyPrime-compatible XML preview...
            </div>
          )}
        </NoirTiltCard>
      </div>
    </div>
  );
}
