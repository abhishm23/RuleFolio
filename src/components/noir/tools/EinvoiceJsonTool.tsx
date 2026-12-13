"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  formatMoney,
  GST_2_0_GENERAL_SLABS,
  GST_2_0_SPECIAL_SLABS,
  pluralize,
} from "@/lib/financeMath";
import {
  buildNicEinvoiceBatchClient,
  buildNicEinvoiceClient,
} from "@/lib/rulefolioEngines";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import type {
  EinvoiceBatchResponse,
  EinvoiceLineInput,
} from "@/types/tools";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface EinvoiceJsonToolProps {
  dark: boolean;
}

const DEFAULT_LINES: EinvoiceLineInput[] = [
  {
    desc: "Business Software & Ledger Services",
    hsn: "998314",
    qty: 1,
    unit_price: 85000,
    discount: 0,
    gst_rate_pct: 18,
    uom: "NOS",
    is_service: true,
    mrp_inclusive: false,
  },
];

const SUP_TYPE_OPTIONS: Array<{ value: "B2B" | "SEZWP" | "SEZWOP" | "EXPWP" | "EXPWOP" | "DEXP"; label: string }> = [
  { value: "B2B", label: "B2B — Business to Business" },
  { value: "SEZWP", label: "SEZWP — SEZ with Payment" },
  { value: "SEZWOP", label: "SEZWOP — SEZ without Payment" },
  { value: "EXPWP", label: "EXPWP — Export with Payment" },
  { value: "EXPWOP", label: "EXPWOP — Export without Payment" },
  { value: "DEXP", label: "DEXP — Deemed Export" },
];

export function EinvoiceJsonTool({ dark }: EinvoiceJsonToolProps) {
  const { workspace } = useBrowserWorkspace();
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [docType, setDocType] = useState<"INV" | "CRN" | "DBN">("INV");
  const [supType, setSupType] = useState<(typeof SUP_TYPE_OPTIONS)[number]["value"]>("B2B");
  const [docNo, setDocNo] = useState("INV-2026-088");
  const [docDate, setDocDate] = useState("2026-12-12");

  const [sellerGstin, setSellerGstin] = useState(workspace.sellerProfile.gstin);
  const [sellerName, setSellerName] = useState(workspace.sellerProfile.businessName);
  const [sellerAddr, setSellerAddr] = useState(workspace.sellerProfile.address);
  const [sellerLoc, setSellerLoc] = useState(workspace.sellerProfile.location);
  const [sellerPin, setSellerPin] = useState(workspace.sellerProfile.pin);

  const [buyerGstin, setBuyerGstin] = useState("29AAACR5055K1Z3");
  const [buyerName, setBuyerName] = useState("CloudOps Infra LLP");
  const [buyerAddr, setBuyerAddr] = useState("Indiranagar 100ft Road");
  const [buyerLoc, setBuyerLoc] = useState("Bengaluru");
  const [buyerPin, setBuyerPin] = useState("560038");

  const [mrpInclusive, setMrpInclusive] = useState(false);
  const [allowLegacySlabForNotes, setAllowLegacySlabForNotes] = useState(false);
  const [useSellerFallbackInBatch, setUseSellerFallbackInBatch] = useState(true);
  const [items, setItems] = useState<EinvoiceLineInput[]>(DEFAULT_LINES);

  const [batchResult, setBatchResult] = useState<EinvoiceBatchResponse | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const batchRef = useRef<HTMLInputElement | null>(null);

  // Instant 100% browser-local schema calculation (zero network calls, fail-closed!)
  const result = useMemo(
    () =>
      buildNicEinvoiceClient({
        doc_no: docNo,
        doc_date: docDate,
        doc_type: docType,
        sup_type: supType,
        allow_legacy_slab_for_notes: allowLegacySlabForNotes,
        seller: {
          Gstin: sellerGstin,
          LglNm: sellerName,
          Addr1: sellerAddr,
          Loc: sellerLoc,
          Pin: sellerPin,
          Stcd: sellerGstin.trim().slice(0, 2),
        },
        buyer: {
          Gstin: buyerGstin,
          LglNm: buyerName,
          Addr1: buyerAddr,
          Loc: buyerLoc,
          Pin: buyerPin,
          Stcd: supType.startsWith("EXP") ? "96" : buyerGstin.trim().slice(0, 2),
          Pos: supType.startsWith("EXP") ? "96" : buyerGstin.trim().slice(0, 2),
        },
        items: items.map((it) => ({ ...it, mrp_inclusive: mrpInclusive })),
      }),
    [
      docNo,
      docDate,
      docType,
      supType,
      allowLegacySlabForNotes,
      sellerGstin,
      sellerName,
      sellerAddr,
      sellerLoc,
      sellerPin,
      buyerGstin,
      buyerName,
      buyerAddr,
      buyerLoc,
      buyerPin,
      items,
      mrpInclusive,
    ]
  );

  const handleBatchFile = async (file: File | undefined) => {
    if (!file) return;
    setBatchError(null);
    setBatchResult(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = buildNicEinvoiceBatchClient(
        { bytes: buf, filename: file.name },
        {
          fallbackSeller: useSellerFallbackInBatch
            ? {
                Gstin: sellerGstin,
                LglNm: sellerName,
                Addr1: sellerAddr,
                Loc: sellerLoc,
                Pin: sellerPin,
                Stcd: sellerGstin.trim().slice(0, 2),
              }
            : null,
          allowLegacySlabForNotes,
        }
      );
      setBatchResult(res);
    } catch (err: unknown) {
      setBatchError(
        err instanceof Error ? err.message : "Could not process batch file locally."
      );
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(result.nic_payload, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadSingle = () => {
    if (!result.valid) return;
    const safeDoc = (docNo.trim() || "DRAFT").replace(/[^A-Za-z0-9_-]+/g, "_");
    triggerBlobDownload(
      JSON.stringify(result.nic_payload, null, 2),
      `RuleFolio_Draft_INV01_${safeDoc}.json`,
      "application/json;charset=utf-8"
    );
  };

  const handleDownloadBatch = () => {
    if (!batchResult || batchResult.payloads.length === 0) return;
    triggerBlobDownload(
      JSON.stringify(batchResult.payloads, null, 2),
      "RuleFolio_Draft_INV01_Batch.json",
      "application/json;charset=utf-8"
    );
  };

  const cardCls = dark
    ? "border-[#c8a464]/24 bg-[#1a1816]/92 text-[#f4efe6] backdrop-blur-[2px]"
    : "border-[#8f6a2a]/22 bg-[#ffffff]/94 text-[#181512] backdrop-blur-[2px]";
  const insetCls = dark
    ? "border-[#c8a464]/20 bg-[#121110]/90 text-[#f4efe6]"
    : "border-[#8f6a2a]/18 bg-[#f5f1e8]/90 text-[#181512]";
  const mutedCls = dark ? "text-[#b7afa2]" : "text-[#4a453e]";
  const redText = dark ? "text-[#f43f5e]" : "text-[#e11d48]";
  const amberText = dark ? "text-[#f59e0b]" : "text-[#b45309]";
  const contrastPlateCls = dark ? "noir-parchment-plate" : "noir-espresso-plate";
  const plateMuted = dark ? "text-[#5c5347]" : "text-[#b7afa2]";
  const plateInset = dark
    ? "border-[#181512]/16 bg-[#eae3d6]"
    : "border-[#c8a464]/25 bg-[#121110]";
  const plateGreen = dark ? "text-[#047857]" : "text-[#34d399]";
  const plateRed = dark ? "text-[#be123c]" : "text-[#fb7185]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  const slabChoices =
    allowLegacySlabForNotes && (docType === "CRN" || docType === "DBN")
      ? [...GST_2_0_GENERAL_SLABS, 12, 28, ...GST_2_0_SPECIAL_SLABS]
      : [...GST_2_0_GENERAL_SLABS, ...GST_2_0_SPECIAL_SLABS];

  return (
    <div className="space-y-5">
      {/* Mandatory Offline Draft Banner */}
      <div
        role="note"
        className={`flex flex-wrap items-center gap-2 rounded-lg border px-4 py-2.5 text-xs ${insetCls}`}
      >
        <AlertTriangle className={`h-4 w-4 shrink-0 ${amberText}`} />
        <span>
          <strong>Offline Draft JSON Formatter Only:</strong> RuleFolio is NOT an NIC IRP or GSP and
          does NOT generate a legal IRN or signed QR code (CGST Rule 48(4)). Missing legal fields
          fail closed — zero placeholder GSTINs are ever substituted.
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl">Draft NIC Form GST INV-01 (v1.1) JSON</h2>
          <p className={`mt-0.5 text-xs ${mutedCls}`}>
            Validates GSTINs, 16-char document numbers, 6-digit PINs, 30-day IRP age, and GST 2.0
            slabs locally in your browser.
          </p>
        </div>

        <div className={`inline-flex rounded-lg border p-0.5 text-xs ${cardCls}`}>
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`rounded-md px-3 py-1 font-medium ${mode === "single" ? mainCta : mutedCls}`}
          >
            Single Invoice
          </button>
          <button
            type="button"
            onClick={() => setMode("batch")}
            className={`rounded-md px-3 py-1 font-medium ${mode === "batch" ? mainCta : mutedCls}`}
          >
            Local CSV / XLSX Batch
          </button>
        </div>
      </div>

      {mode === "single" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Form */}
          <div className={`space-y-3.5 rounded-lg border p-5 text-xs lg:col-span-5 ${cardCls}`}>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <label className="block">
                <span className={mutedCls}>Doc Type</span>
                <select
                  aria-label="e-Invoice document type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as "INV" | "CRN" | "DBN")}
                  className={`mt-1 h-8 w-full rounded border px-2 font-mono text-[11px] ${insetCls}`}
                >
                  <option value="INV">INV — Tax Invoice</option>
                  <option value="CRN">CRN — Credit Note</option>
                  <option value="DBN">DBN — Debit Note</option>
                </select>
              </label>
              <label className="block">
                <span className={mutedCls}>Supply Type</span>
                <select
                  aria-label="e-Invoice supply type"
                  value={supType}
                  onChange={(e) =>
                    setSupType(e.target.value as (typeof SUP_TYPE_OPTIONS)[number]["value"])
                  }
                  className={`mt-1 h-8 w-full rounded border px-2 font-mono text-[11px] ${insetCls}`}
                >
                  {SUP_TYPE_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={mutedCls}>Doc No. (≤16)</span>
                <input
                  aria-label="e-Invoice document number"
                  type="text"
                  maxLength={16}
                  value={docNo}
                  onChange={(e) => setDocNo(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2 font-mono ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Doc Date</span>
                <input
                  aria-label="e-Invoice document date"
                  type="date"
                  value={docDate}
                  onChange={(e) => setDocDate(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2 font-mono ${insetCls}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 border-t border-current/10 pt-3 sm:grid-cols-2">
              <label className="block">
                <span className={mutedCls}>Seller GSTIN *</span>
                <input
                  aria-label="Seller GSTIN"
                  type="text"
                  value={sellerGstin}
                  onChange={(e) => setSellerGstin(e.target.value.toUpperCase())}
                  className={`mt-1 h-8 w-full rounded border px-2.5 font-mono ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Seller Legal Name *</span>
                <input
                  aria-label="Seller legal name"
                  type="text"
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={mutedCls}>Seller Address (Addr1) *</span>
                <input
                  aria-label="Seller address"
                  type="text"
                  value={sellerAddr}
                  onChange={(e) => setSellerAddr(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Seller City / Loc *</span>
                <input
                  aria-label="Seller location"
                  type="text"
                  value={sellerLoc}
                  onChange={(e) => setSellerLoc(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Seller 6-Digit PIN *</span>
                <input
                  aria-label="Seller PIN code"
                  type="text"
                  maxLength={6}
                  value={sellerPin}
                  onChange={(e) => setSellerPin(e.target.value.replace(/[^0-9]/g, ""))}
                  className={`mt-1 h-8 w-full rounded border px-2.5 font-mono tabular-nums ${insetCls}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 border-t border-current/10 pt-3 sm:grid-cols-2">
              <label className="block">
                <span className={mutedCls}>
                  Buyer GSTIN {supType.startsWith("EXP") ? "(URP for Export)" : "*"}
                </span>
                <input
                  aria-label="Buyer GSTIN"
                  type="text"
                  value={buyerGstin}
                  onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                  className={`mt-1 h-8 w-full rounded border px-2.5 font-mono ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Buyer Legal Name *</span>
                <input
                  aria-label="Buyer legal name"
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={mutedCls}>Buyer Address (Addr1) *</span>
                <input
                  aria-label="Buyer address"
                  type="text"
                  value={buyerAddr}
                  onChange={(e) => setBuyerAddr(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Buyer City / Loc *</span>
                <input
                  aria-label="Buyer location"
                  type="text"
                  value={buyerLoc}
                  onChange={(e) => setBuyerLoc(e.target.value)}
                  className={`mt-1 h-8 w-full rounded border px-2.5 ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Buyer 6-Digit PIN *</span>
                <input
                  aria-label="Buyer PIN code"
                  type="text"
                  maxLength={6}
                  value={buyerPin}
                  onChange={(e) => setBuyerPin(e.target.value.replace(/[^0-9]/g, ""))}
                  className={`mt-1 h-8 w-full rounded border px-2.5 font-mono tabular-nums ${insetCls}`}
                />
              </label>
            </div>

            {(docType === "CRN" || docType === "DBN") && (
              <label className="flex items-center gap-2 border-t border-current/10 pt-2.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={allowLegacySlabForNotes}
                  onChange={(e) => setAllowLegacySlabForNotes(e.target.checked)}
                />
                <span className={mutedCls}>
                  Allow legacy 12% / 28% slab for pre-22-Sept-2025 CRN/DBN adjustment
                </span>
              </label>
            )}

            <div className="flex items-center justify-between border-t border-current/10 pt-3">
              <span className="font-medium">Line Items ({items.length})</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMrpInclusive((v) => !v)}
                  className={`h-7 rounded border px-2 text-[11px] font-medium ${
                    mrpInclusive ? mainCta : insetCls
                  }`}
                >
                  {mrpInclusive ? "MRP Inclusive: On" : "MRP Inclusive: Off"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        desc: "Additional Item",
                        hsn: "8415",
                        qty: 1,
                        unit_price: 12000,
                        discount: 0,
                        gst_rate_pct: 18,
                        uom: "NOS",
                        is_service: false,
                        mrp_inclusive: mrpInclusive,
                      },
                    ])
                  }
                  className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium ${insetCls}`}
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </div>
            </div>

            <div className="max-h-[210px] space-y-2 overflow-y-auto pr-1">
              {items.map((it, idx) => (
                <div key={idx} className={`space-y-2 rounded-lg border p-2.5 ${insetCls}`}>
                  <div className="flex items-center gap-1.5">
                    <input
                      aria-label={`e-Invoice line ${idx + 1} description`}
                      type="text"
                      value={it.desc}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x))
                        )
                      }
                      className={`h-7 flex-1 rounded border px-2 text-xs ${cardCls}`}
                    />
                    {items.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove line ${idx + 1}`}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className={`inline-flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded ${redText}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-6">
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>HSN/SAC</span>
                      <input
                        aria-label={`e-Invoice line ${idx + 1} HSN`}
                        type="text"
                        value={it.hsn}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, hsn: e.target.value } : x))
                          )
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] ${cardCls}`}
                      />
                    </label>
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>Qty</span>
                      <input
                        aria-label={`e-Invoice line ${idx + 1} quantity`}
                        type="number"
                        value={it.qty}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, qty: Number.isFinite(n) ? n : 0 } : x
                            )
                          );
                        }}
                        className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                      />
                    </label>
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>Rate (₹)</span>
                      <input
                        aria-label={`e-Invoice line ${idx + 1} rate`}
                        type="number"
                        value={it.unit_price}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, unit_price: Number.isFinite(n) ? n : 0 }
                                : x
                            )
                          );
                        }}
                        className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                      />
                    </label>
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>Disc (₹)</span>
                      <input
                        aria-label={`e-Invoice line ${idx + 1} discount`}
                        type="number"
                        min={0}
                        value={it.discount}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, discount: Math.max(0, Number(e.target.value) || 0) }
                                : x
                            )
                          )
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                      />
                    </label>
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>GST %</span>
                      <select
                        aria-label={`e-Invoice line ${idx + 1} GST rate`}
                        value={it.gst_rate_pct}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, gst_rate_pct: Number(e.target.value) } : x
                            )
                          )
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-1 font-mono text-[11px] ${cardCls}`}
                      >
                        {slabChoices.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="block">
                      <span className={`block text-[10px] ${mutedCls}`}>Type</span>
                      <button
                        type="button"
                        aria-label={`e-Invoice line ${idx + 1} is service`}
                        aria-pressed={it.is_service}
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, is_service: !x.is_service } : x
                            )
                          )
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[10px] font-medium ${
                          it.is_service ? mainCta : cardCls
                        }`}
                      >
                        {it.is_service ? "Service" : "Goods"}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Contrasting Output Plate */}
          <NoirTiltCard
            maxTilt={1.3}
            dark={!dark}
            className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-7`}
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/15 pb-3">
                <div className="flex items-center gap-2">
                  {result.valid ? (
                    <ShieldCheck className={`h-5 w-5 ${plateGreen}`} />
                  ) : (
                    <ShieldAlert className={`h-5 w-5 ${plateRed}`} />
                  )}
                  <div>
                    <div className="font-serif text-xl">
                      {result.valid
                        ? "Draft Schema Ready (INV-01 v1.1)"
                        : "Blocked — Missing or Invalid Fields"}
                    </div>
                    <div className={`font-mono text-[11px] ${plateMuted}`}>
                      {result.summary.supply_type} · {pluralize(result.summary.item_count, "item")} ·
                      Offline Draft
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!result.valid}
                    onClick={() => void handleCopyJson()}
                    className="inline-flex h-8 items-center gap-1 rounded border border-current/25 px-3 text-xs font-medium disabled:opacity-40"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? "Copied" : "Copy JSON"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!result.valid}
                    onClick={handleDownloadSingle}
                    className={`inline-flex h-8 items-center gap-1 rounded px-3 text-xs font-medium disabled:opacity-40 ${
                      dark
                        ? "bg-[#181512] text-[#faf7f2]"
                        : "bg-[#c8a464] text-[#121110]"
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download .json</span>
                  </button>
                </div>
              </div>

              {result.errors.length > 0 && (
                <div
                  role="alert"
                  className={`space-y-1 rounded border border-current/25 p-3 text-xs ${plateRed}`}
                >
                  {result.errors.map((e, i) => (
                    <div key={i}>• {e}</div>
                  ))}
                </div>
              )}

              {result.warnings.length > 0 && (
                <div
                  role="status"
                  className={`space-y-1 rounded border border-current/20 p-3 text-xs ${plateInset}`}
                >
                  {result.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              <div
                className={`grid grid-cols-2 gap-2 rounded border p-3 font-mono text-xs tabular-nums sm:grid-cols-4 ${plateInset}`}
              >
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>Taxable</div>
                  <div className="font-semibold">
                    {formatMoney(result.summary.taxable_value, "INR")}
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>CGST + SGST</div>
                  <div className="font-semibold">
                    {formatMoney(result.summary.cgst + result.summary.sgst, "INR")}
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>IGST</div>
                  <div className="font-semibold">{formatMoney(result.summary.igst, "INR")}</div>
                </div>
                <div>
                  <div className={`text-[10px] ${plateMuted}`}>Total Value</div>
                  <div className="font-semibold">
                    {formatMoney(result.summary.grand_total, "INR")}
                  </div>
                </div>
              </div>

              <pre
                className={`max-h-[340px] overflow-auto rounded border p-3.5 font-mono text-[11px] leading-relaxed ${plateInset}`}
              >
                {JSON.stringify(result.nic_payload, null, 2)}
              </pre>
            </div>
          </NoirTiltCard>
        </div>
      ) : (
        <div className={`rounded-lg border p-6 text-xs ${cardCls}`}>
          <input
            aria-label="Upload invoice CSV or XLSX for local NIC batch JSON"
            ref={batchRef}
            type="file"
            accept=".csv,.tsv,.xlsx,.xlsm"
            className="hidden"
            onChange={(e) => {
              void handleBatchFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-serif text-xl">
                Local Batch Convert CSV / XLSX to Draft NIC INV-01 JSON
              </div>
              <p className={`mt-1 max-w-[66ch] ${mutedCls}`}>
                Required columns: <span className="font-mono">Invoice No, Date, Buyer GSTIN, Buyer Name, Buyer Address, Buyer City, Buyer PIN, HSN, Taxable, GST Rate %</span>.
                Missing legal fields fail closed on that row (zero placeholder GSTINs).
              </p>
              <label className="mt-2.5 flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={useSellerFallbackInBatch}
                  onChange={(e) => setUseSellerFallbackInBatch(e.target.checked)}
                />
                <span className={mutedCls}>
                  Use my Seller details above ({sellerGstin || "blank"}) when Seller columns are
                  absent in the uploaded file
                </span>
              </label>
            </div>
            <MagneticButton
              strength={6}
              onClick={() => batchRef.current?.click()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 font-medium ${mainCta}`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Pick CSV / XLSX File</span>
            </MagneticButton>
          </div>

          {batchError && (
            <p role="alert" className={`mt-3 ${redText}`}>
              {batchError}
            </p>
          )}

          {batchResult && (
            <div className="mt-4 space-y-3">
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${insetCls}`}
              >
                <div className="font-mono">
                  {batchResult.valid_count}/{batchResult.processed_count} schema-valid{" "}
                  {batchResult.processed_count === 1 ? "draft payload" : "draft payloads"} built
                  locally.
                </div>
                {batchResult.payloads.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDownloadBatch}
                    className={`inline-flex h-8 items-center gap-1.5 rounded px-3.5 font-medium ${mainCta}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Batch .json</span>
                  </button>
                )}
              </div>

              {batchResult.errors.length > 0 && (
                <div
                  role="alert"
                  className={`space-y-1.5 rounded-lg border p-4 ${
                    dark
                      ? "border-[#f43f5e]/40 bg-[#2a1215]/90 text-[#ffd7dc]"
                      : "border-[#e11d48]/35 bg-[#fef2f2] text-[#991b1b]"
                  }`}
                >
                  <div className="font-mono text-[11px] font-semibold uppercase">
                    Rejected Rows ({batchResult.errors.length})
                  </div>
                  <div className="max-h-[220px] space-y-1 overflow-y-auto text-xs">
                    {batchResult.errors.map((errItem, idx) => (
                      <div key={`${errItem.row}-${idx}`} className="font-mono text-[11px]">
                        Row #{errItem.row} · <strong>{errItem.doc_no}</strong> —{" "}
                        {errItem.errors.join("; ")}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
