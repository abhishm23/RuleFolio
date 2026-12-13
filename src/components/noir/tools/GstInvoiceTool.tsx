"use client";

import { useMemo } from "react";
import {
  Check,
  Plus,
  Printer,
  QrCode,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  amountToWords,
  buildDynamicUpiUri,
  computeInvoiceTotals,
  CURRENCY_LIST,
  CURRENCY_META,
  formatMoney,
  GST_2_0_GENERAL_SLABS,
  GST_2_0_SPECIAL_SLABS,
  isValidUpiVpa,
  validateGstinClient,
  type InvoiceLineItem,
} from "@/lib/financeMath";
import { isoToDdmmyyyy } from "@/lib/tabularParser";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import { SITE_CONFIG } from "@/lib/siteConfig";
import { MagneticButton, NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";
import { UpiQrSvg } from "@/components/noir/UpiQrSvg";

interface GstInvoiceToolProps {
  dark: boolean;
}

const GLOBAL_TAX_QUICK = [0, 5, 10, 20] as const;

export function GstInvoiceTool({ dark }: GstInvoiceToolProps) {
  const { workspace, updateSellerProfile, updateInvoiceDraft } = useBrowserWorkspace();
  const seller = workspace.sellerProfile;
  const inv = workspace.invoiceDraft;

  const {
    docType,
    currency,
    invoiceNo,
    invoiceDate,
    taxMode,
    supplyMode,
    activeSlab,
    previewLayout,
    buyerName,
    buyerGstin,
    buyerAddress,
    enableUpiQr,
    items,
  } = inv;

  const sellerName = seller.businessName;
  const sellerGstin = seller.gstin;
  const sellerAddress = seller.address;
  const upiVpa = seller.upiVpa;

  const summary = useMemo(
    () => computeInvoiceTotals(items, taxMode, supplyMode, currency),
    [items, taxMode, supplyMode, currency]
  );

  const sellerGstinCheck = useMemo(
    () => (currency === "INR" && sellerGstin.trim() ? validateGstinClient(sellerGstin) : null),
    [currency, sellerGstin]
  );
  const buyerGstinCheck = useMemo(
    () => (currency === "INR" && buyerGstin.trim() ? validateGstinClient(buyerGstin) : null),
    [currency, buyerGstin]
  );

  const supplyMismatch = useMemo(() => {
    if (
      currency !== "INR" ||
      !sellerGstinCheck?.is_valid ||
      !buyerGstinCheck?.is_valid ||
      !sellerGstinCheck.state_code ||
      !buyerGstinCheck.state_code
    ) {
      return null;
    }
    const sameState = sellerGstinCheck.state_code === buyerGstinCheck.state_code;
    if (!sameState && supplyMode === "intra") {
      return {
        suggested: "inter" as const,
        label: `Seller (${sellerGstinCheck.state_code}) & Buyer (${buyerGstinCheck.state_code}) are in different states — switch to Inter · IGST`,
        cta: "Switch to Inter · IGST",
      };
    }
    if (sameState && supplyMode === "inter") {
      return {
        suggested: "intra" as const,
        label: `Seller & Buyer are both in state ${sellerGstinCheck.state_code} — switch to Intra · CGST + SGST`,
        cta: "Switch to Intra · CGST + SGST",
      };
    }
    return null;
  }, [currency, sellerGstinCheck, buyerGstinCheck, supplyMode]);

  const upiReady =
    docType !== "quotation" &&
    currency === "INR" &&
    enableUpiQr &&
    isValidUpiVpa(upiVpa) &&
    summary.grandTotal > 0;

  const upiUri = useMemo(
    () =>
      upiReady
        ? buildDynamicUpiUri(upiVpa, sellerName, summary.grandTotal, invoiceNo)
        : "",
    [upiReady, upiVpa, sellerName, summary.grandTotal, invoiceNo]
  );

  const applyGlobalSlab = (rate: number) => {
    updateInvoiceDraft({
      activeSlab: rate,
      items: items.map((it) => ({ ...it, taxRate: rate })),
    });
  };

  const updateItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    updateInvoiceDraft({
      items: items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    });
  };

  const addItem = () => {
    if (items.length >= 12) return;
    updateInvoiceDraft({
      items: [
        ...items,
        {
          id: `line-${Date.now()}-${items.length + 1}`,
          desc: "Additional Item / Service",
          hsn: currency === "INR" ? "9983" : "",
          qty: 1,
          unitPrice: 2500,
          discount: 0,
          taxRate: activeSlab,
        },
      ],
    });
  };

  const removeItem = (id: string) => {
    if (items.length <= 1) return;
    updateInvoiceDraft({ items: items.filter((it) => it.id !== id) });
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
  const contrastPlateCls = "border border-[#181512]/18 bg-[#ffffff] text-[#181512] shadow-sm";
  const plateMuted = "text-[#5c5347]";
  const plateInset = "border-[#181512]/14 bg-[#f7f4ed] text-[#181512]";
  const mainCta = dark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  const formatGstinShortError = (chk: ReturnType<typeof validateGstinClient>): string => {
    if (chk.expected_check_digit) {
      return `Invalid GSTIN — check digit should be ${chk.expected_check_digit}`;
    }
    return chk.gstin.length !== 15
      ? "Invalid GSTIN — must be 15 characters"
      : "Invalid GSTIN format";
  };

  const formattedInvoiceDate = isoToDdmmyyyy(invoiceDate);
  const invalidSellerGstinMsg =
    sellerGstinCheck && !sellerGstinCheck.is_valid ? formatGstinShortError(sellerGstinCheck) : null;
  const invalidBuyerGstinMsg =
    buyerGstinCheck && !buyerGstinCheck.is_valid ? formatGstinShortError(buyerGstinCheck) : null;

  const taxLabel = CURRENCY_META[currency].defaultTaxLabel;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Editor Column */}
      <div className={`no-print space-y-4 rounded-lg border p-5 text-xs lg:col-span-5 ${cardCls}`}>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "invoice", label: "Draft Tax Invoice" },
              { id: "quotation", label: "Quotation" },
            ] as const
          ).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => updateInvoiceDraft({ docType: d.id })}
              className={`h-8 rounded-md border font-medium transition-colors ${
                docType === d.id ? mainCta : insetCls
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Invoice currency">
          {CURRENCY_LIST.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => updateInvoiceDraft({ currency: code })}
              className={`h-8 rounded-md border font-mono text-[11px] font-medium transition-colors ${
                currency === code ? mainCta : insetCls
              }`}
            >
              {CURRENCY_META[code].label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className={mutedCls}>
              {docType === "invoice" ? "Invoice No." : "Quote No."}
            </span>
            <input
              type="text"
              aria-label="Document number"
              maxLength={16}
              value={invoiceNo}
              onChange={(e) => updateInvoiceDraft({ invoiceNo: e.target.value })}
              className={`mt-1 h-8 w-full rounded-md border px-2.5 font-mono text-xs ${insetCls}`}
            />
          </label>
          <label className="block">
            <span className={mutedCls}>Document Date</span>
            <input
              type="date"
              aria-label="Document date"
              value={invoiceDate}
              onChange={(e) => updateInvoiceDraft({ invoiceDate: e.target.value })}
              className={`mt-1 h-8 w-full rounded-md border px-2.5 font-mono text-xs ${insetCls}`}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "exclusive", label: `${taxLabel} Exclusive` },
              { id: "inclusive", label: currency === "INR" ? "MRP Inclusive" : "Tax Inclusive" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => updateInvoiceDraft({ taxMode: m.id })}
              className={`h-8 rounded-md border font-medium transition-colors ${
                taxMode === m.id ? mainCta : insetCls
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {currency === "INR" && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              {(["intra", "inter"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateInvoiceDraft({ supplyMode: m })}
                  className={`h-8 rounded-md border font-medium transition-colors ${
                    supplyMode === m ? mainCta : insetCls
                  }`}
                >
                  {m === "intra" ? "Intra · CGST + SGST" : "Inter · IGST"}
                </button>
              ))}
            </div>
            {supplyMismatch && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[11px] ${
                  dark
                    ? "border-[#c8a464]/35 bg-[#c8a464]/10 text-[#f4efe6]"
                    : "border-[#8f6a2a]/30 bg-[#8f6a2a]/8 text-[#181512]"
                }`}
              >
                <span className="min-w-0 flex-1">{supplyMismatch.label}</span>
                <button
                  type="button"
                  onClick={() => updateInvoiceDraft({ supplyMode: supplyMismatch.suggested })}
                  className={`shrink-0 rounded px-2 py-0.5 font-medium ${mainCta}`}
                >
                  {supplyMismatch.cta}
                </button>
              </div>
            )}
          </div>
        )}

        {/* GST 2.0 Slab Selector */}
        <div className={`space-y-2 rounded-lg border p-3 ${insetCls}`}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-medium">
              {currency === "INR" ? "Apply GST 2.0 Slab to All Lines" : `Apply ${taxLabel} Rate`}
            </span>
            {currency === "INR" && (
              <span className={`text-[10px] ${mutedCls}`}>
                0 / 5 / 18 / 40% post-Sept 2025 slabs
              </span>
            )}
          </div>

          {currency === "INR" ? (
            <>
              <div className="grid grid-cols-4 gap-1.5">
                {GST_2_0_GENERAL_SLABS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => applyGlobalSlab(r)}
                    className={`h-8 rounded border font-mono text-xs tabular-nums transition-colors ${
                      activeSlab === r ? mainCta : cardCls
                    }`}
                  >
                    {r}%
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className={`text-[10px] ${mutedCls}`}>Bullion / Gems:</span>
                {GST_2_0_SPECIAL_SLABS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => applyGlobalSlab(r)}
                    className={`h-7 rounded border px-2.5 font-mono text-[11px] tabular-nums transition-colors ${
                      activeSlab === r ? mainCta : cardCls
                    }`}
                  >
                    {r}%
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {GLOBAL_TAX_QUICK.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => applyGlobalSlab(r)}
                  className={`h-8 flex-1 rounded border font-mono text-xs tabular-nums transition-colors ${
                    activeSlab === r ? mainCta : cardCls
                  }`}
                >
                  {r}%
                </button>
              ))}
              <input
                type="number"
                aria-label="Custom tax percentage"
                min={0}
                max={60}
                step={0.25}
                value={activeSlab}
                onChange={(e) => applyGlobalSlab(Math.max(0, Number(e.target.value) || 0))}
                className={`h-8 w-20 rounded border px-2 font-mono text-xs tabular-nums ${cardCls}`}
              />
            </div>
          )}
        </div>

        {/* Multi-Line Item Editor */}
        <div className="space-y-2 border-t border-current/10 pt-3">
          <div className="flex items-center justify-between">
            <span className="font-medium">Line Items ({items.length}/12)</span>
            <button
              type="button"
              onClick={addItem}
              disabled={items.length >= 12}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium disabled:opacity-40 ${insetCls}`}
            >
              <Plus className="h-3 w-3" /> Add Line
            </button>
          </div>

          <div className="max-h-[240px] space-y-2.5 overflow-y-auto pr-1">
            {items.map((it, idx) => (
              <div key={it.id} className={`space-y-2 rounded-lg border p-2.5 ${insetCls}`}>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label={`Line ${idx + 1} description`}
                    placeholder="Item or service description"
                    value={it.desc}
                    onChange={(e) => updateItem(it.id, { desc: e.target.value })}
                    className={`h-7 min-w-0 flex-1 rounded border px-2 text-xs ${cardCls}`}
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove line ${idx + 1}`}
                      onClick={() => removeItem(it.id)}
                      className={`inline-flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded opacity-70 transition-opacity hover:opacity-100 ${redText}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div
                  className={`grid gap-1.5 ${
                    currency === "INR" ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4"
                  }`}
                >
                  {currency === "INR" && (
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>HSN/SAC</span>
                      <input
                        type="text"
                        aria-label={`Line ${idx + 1} HSN or SAC code`}
                        value={it.hsn}
                        onChange={(e) => updateItem(it.id, { hsn: e.target.value })}
                        className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] ${cardCls}`}
                      />
                    </label>
                  )}
                  <label className="block">
                    <span className={`text-[10px] ${mutedCls}`}>Qty</span>
                    <input
                      type="number"
                      aria-label={`Line ${idx + 1} quantity`}
                      min={0}
                      step={1}
                      value={it.qty}
                      onChange={(e) =>
                        updateItem(it.id, { qty: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                    />
                  </label>
                  <label className="block">
                    <span className={`text-[10px] ${mutedCls}`}>
                      Rate ({CURRENCY_META[currency].symbol})
                    </span>
                    <input
                      type="number"
                      aria-label={`Line ${idx + 1} unit rate`}
                      min={0}
                      value={it.unitPrice}
                      onChange={(e) =>
                        updateItem(it.id, {
                          unitPrice: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                    />
                  </label>
                  <label className="block">
                    <span className={`text-[10px] ${mutedCls}`}>
                      Discount ({CURRENCY_META[currency].symbol})
                    </span>
                    <input
                      type="number"
                      aria-label={`Line ${idx + 1} discount`}
                      min={0}
                      value={it.discount}
                      onChange={(e) =>
                        updateItem(it.id, {
                          discount: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                    />
                  </label>
                  <label className="block">
                    <span className={`text-[10px] ${mutedCls}`}>{taxLabel} %</span>
                    <input
                      type="number"
                      aria-label={`Line ${idx + 1} tax percentage`}
                      min={0}
                      max={60}
                      step={0.25}
                      value={it.taxRate}
                      onChange={(e) =>
                        updateItem(it.id, {
                          taxRate: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className={`mt-0.5 h-7 w-full rounded border px-1.5 font-mono text-[11px] tabular-nums ${cardCls}`}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Party Details (Auto-saved to Browser Profile) */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-current/10 pt-3 sm:grid-cols-2">
          <label className="block">
            <span className={mutedCls}>From (Seller — Auto-Saved)</span>
            <input
              type="text"
              aria-label="Seller name"
              value={sellerName}
              onChange={(e) => updateSellerProfile({ businessName: e.target.value })}
              className={`mt-1 h-8 w-full rounded-md border px-2.5 text-xs ${insetCls}`}
            />
          </label>
          <label className="block">
            <span className="flex items-center justify-between gap-1">
              <span className={mutedCls}>
                {currency === "INR" ? "Seller GSTIN" : "Seller Tax ID"}
              </span>
              {sellerGstinCheck && (
                <span
                  className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${
                    sellerGstinCheck.is_valid ? greenText : redText
                  }`}
                >
                  {sellerGstinCheck.is_valid ? (
                    <>
                      <ShieldCheck className="h-3 w-3" /> {sellerGstinCheck.state_name}
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3 w-3 shrink-0" /> {formatGstinShortError(sellerGstinCheck)}
                    </>
                  )}
                </span>
              )}
            </span>
            <input
              type="text"
              aria-label="Seller tax ID or GSTIN"
              value={sellerGstin}
              onChange={(e) =>
                updateSellerProfile({ gstin: e.target.value.toUpperCase() })
              }
              className={`mt-1 h-8 w-full rounded-md border px-2.5 font-mono text-xs ${insetCls}`}
            />
          </label>

          <label className="block sm:col-span-2">
            <span className={mutedCls}>Seller Address</span>
            <input
              type="text"
              aria-label="Seller address"
              value={sellerAddress}
              onChange={(e) => updateSellerProfile({ address: e.target.value })}
              className={`mt-1 h-8 w-full rounded-md border px-2.5 text-xs ${insetCls}`}
            />
          </label>

          <label className="block">
            <span className={mutedCls}>Bill To (Buyer)</span>
            <input
              type="text"
              aria-label="Buyer name"
              value={buyerName}
              onChange={(e) => updateInvoiceDraft({ buyerName: e.target.value })}
              className={`mt-1 h-8 w-full rounded-md border px-2.5 text-xs ${insetCls}`}
            />
          </label>
          <label className="block">
            <span className="flex items-center justify-between gap-1">
              <span className={mutedCls}>
                {currency === "INR" ? "Buyer GSTIN" : "Buyer Tax ID"}
              </span>
              {buyerGstinCheck && (
                <span
                  className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${
                    buyerGstinCheck.is_valid ? greenText : redText
                  }`}
                >
                  {buyerGstinCheck.is_valid ? (
                    <>
                      <ShieldCheck className="h-3 w-3" /> {buyerGstinCheck.state_name}
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3 w-3 shrink-0" /> {formatGstinShortError(buyerGstinCheck)}
                    </>
                  )}
                </span>
              )}
            </span>
            <input
              type="text"
              aria-label="Buyer tax ID or GSTIN"
              value={buyerGstin}
              onChange={(e) =>
                updateInvoiceDraft({ buyerGstin: e.target.value.toUpperCase() })
              }
              className={`mt-1 h-8 w-full rounded-md border px-2.5 font-mono text-xs ${insetCls}`}
            />
          </label>

          <label className="block sm:col-span-2">
            <span className={mutedCls}>Buyer Address / Place of Supply</span>
            <input
              type="text"
              aria-label="Buyer address"
              value={buyerAddress}
              onChange={(e) => updateInvoiceDraft({ buyerAddress: e.target.value })}
              className={`mt-1 h-8 w-full rounded-md border px-2.5 text-xs ${insetCls}`}
            />
          </label>
        </div>

        {/* Dynamic UPI QR Controls */}
        {currency === "INR" && (
          <div className={`space-y-2 rounded-lg border p-3 ${insetCls}`}>
            {docType === "quotation" ? (
              <div className={`text-[11px] leading-relaxed ${mutedCls}`}>
                <span className="font-medium">Quotation mode:</span> Payment QR is hidden on
                estimates. Switch to <span className="font-medium">Draft Tax Invoice</span> to
                embed a local UPI QR.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <QrCode className={`h-3.5 w-3.5 ${brassText}`} />
                    Embed Local UPI Payment QR
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enableUpiQr}
                    aria-label="Toggle Dynamic UPI QR"
                    onClick={() => updateInvoiceDraft({ enableUpiQr: !enableUpiQr })}
                    className={`inline-flex h-7 items-center gap-1 rounded px-2.5 text-[11px] font-medium ${
                      enableUpiQr ? mainCta : cardCls
                    }`}
                  >
                    {enableUpiQr ? (
                      <>
                        <Check className="h-3 w-3" /> On
                      </>
                    ) : (
                      "Off"
                    )}
                  </button>
                </div>
                {enableUpiQr && (
                  <label className="block">
                    <span className={`text-[10px] ${mutedCls}`}>
                      Your UPI ID (VPA) — encoded locally in your browser
                    </span>
                    <input
                      type="text"
                      aria-label="Merchant UPI ID"
                      placeholder="yourshop@okhdfcbank"
                      value={upiVpa}
                      onChange={(e) => updateSellerProfile({ upiVpa: e.target.value })}
                      className={`mt-1 h-8 w-full rounded border px-2.5 font-mono text-xs ${cardCls}`}
                    />
                    {upiVpa.trim() && !isValidUpiVpa(upiVpa) && (
                      <span className={`mt-1 block text-[10px] ${redText}`}>
                        Enter a valid UPI ID such as merchant@okaxis or shop@ybl.
                      </span>
                    )}
                    <span className={`mt-1 block text-[10px] leading-snug ${mutedCls}`}>
                      Local QR encodes your typed UPI ID &amp; total directly in this tab. RuleFolio
                      is not a bank or payment aggregator and never processes or verifies payments —
                      confirm VPA before sharing.
                    </span>
                  </label>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Right Live Printable Plate */}
      <div className="lg:col-span-7">
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className={`inline-flex rounded-lg border p-0.5 text-xs ${cardCls}`}>
            <button
              type="button"
              onClick={() => updateInvoiceDraft({ previewLayout: "a4" })}
              className={`rounded-md px-3 py-1 font-medium transition-colors ${
                previewLayout === "a4" ? mainCta : mutedCls
              }`}
            >
              A4 Invoice
            </button>
            <button
              type="button"
              onClick={() => updateInvoiceDraft({ previewLayout: "thermal" })}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-medium transition-colors ${
                previewLayout === "thermal" ? mainCta : mutedCls
              }`}
            >
              <Receipt className="h-3 w-3" />
              80mm Receipt
            </button>
          </div>

          <MagneticButton
            strength={6}
            onClick={() => window.print()}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium ${mainCta}`}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </MagneticButton>
        </div>

        <NoirTiltCard
          maxTilt={1.4}
          dark={false}
          className={`noir-print-invoice ${contrastPlateCls} rounded-lg p-5 sm:p-7`}
        >
          {(supplyMismatch || invalidSellerGstinMsg || invalidBuyerGstinMsg) && (
            <div
              role="alert"
              className="mb-4 space-y-1 rounded-md border border-[#be123c]/35 bg-[#fef2f2] px-3.5 py-2.5 text-[11px] text-[#9f1239]"
            >
              {supplyMismatch && (
                <div>
                  <strong>Tax Supply Warning:</strong> {supplyMismatch.label}.
                </div>
              )}
              {invalidSellerGstinMsg && (
                <div>
                  <strong>Draft Warning (Seller):</strong> {invalidSellerGstinMsg} ({sellerGstin}).
                </div>
              )}
              {invalidBuyerGstinMsg && (
                <div>
                  <strong>Draft Warning (Buyer):</strong> {invalidBuyerGstinMsg} ({buyerGstin}).
                </div>
              )}
            </div>
          )}

          {previewLayout === "a4" ? (
            <div className="space-y-5">
              {/* Formal A4 Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-current/15 pb-4">
                <div className="min-w-0">
                  <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${plateMuted}`}>
                    {docType === "invoice"
                      ? "Draft Commercial / Pro-Forma GST Invoice — Verify Rule 46 & Rule 48(4) IRN"
                      : "Commercial Quotation / Estimate"}
                  </div>
                  <div className="mt-1 font-serif text-2xl sm:text-3xl">
                    {sellerName || "Your Business Name"}
                  </div>
                  {sellerAddress.trim() && (
                    <div className={`mt-0.5 text-xs ${plateMuted}`}>{sellerAddress}</div>
                  )}
                  {sellerGstin.trim() && (
                    <div className={`mt-1 font-mono text-[11px] ${plateMuted}`}>
                      {currency === "INR" ? "GSTIN" : "Tax ID"}: {sellerGstin}
                      {sellerGstinCheck?.state_name ? ` · ${sellerGstinCheck.state_name}` : ""}
                    </div>
                  )}
                </div>

                <div className="text-left font-mono text-xs tabular-nums sm:text-right">
                  <div className="font-semibold">{invoiceNo || "INV-001"}</div>
                  <div className={`mt-0.5 ${plateMuted}`}>Date: {formattedInvoiceDate}</div>
                  <div className={`mt-0.5 text-[11px] ${plateMuted}`}>
                    {taxMode === "inclusive" ? "MRP Tax-Inclusive" : "Tax-Exclusive"}
                  </div>
                </div>
              </div>

              {/* Buyer Strip */}
              <div className={`rounded-lg border px-4 py-2.5 text-xs ${plateInset}`}>
                <div className={`text-[10px] uppercase tracking-wider ${plateMuted}`}>
                  Billed To
                </div>
                <div className="mt-0.5 font-medium">{buyerName || "Customer"}</div>
                {buyerAddress.trim() && (
                  <div className={`text-[11px] ${plateMuted}`}>{buyerAddress}</div>
                )}
                {buyerGstin.trim() && (
                  <div className={`font-mono text-[11px] ${plateMuted}`}>
                    {currency === "INR" ? "GSTIN" : "Tax ID"}: {buyerGstin}
                    {buyerGstinCheck?.state_name ? ` · PoS: ${buyerGstinCheck.state_name}` : ""}
                  </div>
                )}
              </div>

              {/* Mobile Condensed Line-Item Cards (no hidden TOTAL column on 390px) */}
              <div className="space-y-2.5 sm:hidden">
                {summary.lines.map((ln) => (
                  <div
                    key={`m-${ln.id}`}
                    className={`rounded-lg border p-3 text-xs ${plateInset}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 font-medium">{ln.desc || "Line Item"}</div>
                      <div className="shrink-0 font-mono font-semibold tabular-nums">
                        {formatMoney(ln.lineTotal, currency)}
                      </div>
                    </div>
                    <div className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10px] tabular-nums ${plateMuted}`}>
                      {currency === "INR" && <span>HSN {ln.hsn || "—"}</span>}
                      <span>
                        Qty {ln.qty} × {formatMoney(ln.unitPrice, currency)}
                        {ln.discount > 0 ? ` (−${formatMoney(ln.discount, currency)})` : ""}
                      </span>
                    </div>
                    <div className={`mt-1.5 flex items-center justify-between border-t border-current/10 pt-1.5 font-mono text-[10px] tabular-nums ${plateMuted}`}>
                      <span>Taxable {formatMoney(ln.taxable, currency)}</span>
                      <span>
                        {taxLabel} {formatMoney(ln.lineTax, currency)} ({ln.taxRate}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Itemized Table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr className={`border-b border-current/20 text-[10px] uppercase ${plateMuted}`}>
                      <th className="py-2 pr-2 font-sans">Item</th>
                      {currency === "INR" && <th className="px-2 py-2">HSN</th>}
                      <th className="px-2 py-2 text-right">Qty</th>
                      <th className="px-2 py-2 text-right">Taxable</th>
                      <th className="px-2 py-2 text-right">{taxLabel}</th>
                      <th className="py-2 pl-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-current/10">
                    {summary.lines.map((ln) => (
                      <tr key={ln.id}>
                        <td className="py-2 pr-2 font-sans text-xs">
                          <div className="font-medium">{ln.desc || "Line Item"}</div>
                          <div className={`font-mono text-[10px] ${plateMuted}`}>
                            {formatMoney(ln.unitPrice, currency)} × {ln.qty}
                            {ln.discount > 0 ? ` (−${formatMoney(ln.discount, currency)})` : ""}
                          </div>
                        </td>
                        {currency === "INR" && (
                          <td className={`px-2 py-2 ${plateMuted}`}>{ln.hsn || "—"}</td>
                        )}
                        <td className="px-2 py-2 text-right">{ln.qty}</td>
                        <td className="px-2 py-2 text-right">
                          {formatMoney(ln.taxable, currency)}
                        </td>
                        <td className="px-2 py-2 text-right">
                          {formatMoney(ln.lineTax, currency)}{" "}
                          <span className={`text-[10px] ${plateMuted}`}>({ln.taxRate}%)</span>
                        </td>
                        <td className="py-2 pl-2 text-right font-semibold">
                          {formatMoney(ln.lineTotal, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals & Dynamic UPI QR */}
              <div className="grid grid-cols-1 items-end gap-4 border-t border-current/15 pt-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  {upiReady ? (
                    <div className={`flex items-center gap-3.5 rounded-lg border p-3 ${plateInset}`}>
                      <UpiQrSvg
                        value={upiUri}
                        size={96}
                        label={`UPI payment QR for ${formatMoney(summary.grandTotal, currency)}`}
                        className="shrink-0"
                      />
                      <div className="min-w-0 text-[11px]">
                        <div className="font-semibold">Instant UPI Pay</div>
                        <div className={`mt-0.5 truncate font-mono text-[10px] ${plateMuted}`}>
                          {upiVpa}
                        </div>
                        <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                          {formatMoney(summary.grandTotal, currency)}
                        </div>
                        <div className={`mt-0.5 text-[10px] ${plateMuted}`}>
                          Scan with any UPI app
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`rounded-lg border px-3.5 py-3 text-xs ${plateInset}`}>
                      <div className={`text-[10px] uppercase tracking-wider ${plateMuted}`}>
                        {docType === "quotation"
                          ? "Quotation Estimate · Non-Tax-Demand"
                          : "Amount in Words"}
                      </div>
                      <div className="mt-1 font-medium leading-snug">
                        {amountToWords(summary.grandTotal, currency)}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 font-mono text-xs tabular-nums sm:col-span-6">
                  <div className="flex justify-between">
                    <span className={plateMuted}>Taxable Subtotal</span>
                    <span>{formatMoney(summary.totalTaxable, currency)}</span>
                  </div>
                  {currency === "INR" && supplyMode === "intra" ? (
                    <>
                      <div className="flex justify-between">
                        <span className={plateMuted}>CGST</span>
                        <span>{formatMoney(summary.totalCgst, currency)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className={plateMuted}>SGST</span>
                        <span>{formatMoney(summary.totalSgst, currency)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span className={plateMuted}>
                        {currency === "INR" ? "IGST" : taxLabel}
                      </span>
                      <span>{formatMoney(summary.totalIgst, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-current/20 pt-2 text-base font-semibold">
                    <span>Grand Total</span>
                    <span>{formatMoney(summary.grandTotal, currency)}</span>
                  </div>
                </div>
              </div>

              {upiReady && (
                <div className={`rounded border px-3.5 py-2 text-xs ${plateInset}`}>
                  {amountToWords(summary.grandTotal, currency)}
                </div>
              )}

              <div className={`border-t border-current/10 pt-3 text-[10px] leading-snug ${plateMuted}`}>
                {SITE_CONFIG.exportFooter}
              </div>
            </div>
          ) : (
            /* 80mm Counter Thermal Receipt Layout */
            <div className="mx-auto max-w-[320px] font-mono text-[11px] tabular-nums leading-relaxed">
              <div className="text-center">
                <div className="text-sm font-bold uppercase">
                  {sellerName || "YOUR BUSINESS"}
                </div>
                {sellerGstin.trim() && (
                  <div className={plateMuted}>GSTIN: {sellerGstin}</div>
                )}
                <div className="mt-1 font-semibold">
                  {docType === "invoice" ? "DRAFT TAX INVOICE" : "ESTIMATE"}: {invoiceNo}
                </div>
                <div className={plateMuted}>DATE: {formattedInvoiceDate}</div>
                <div className={plateMuted}>BUYER: {buyerName || "Walk-in"}</div>
              </div>

              <div className="my-2.5 space-y-1.5 border-y border-dashed border-current/35 py-2">
                {summary.lines.map((ln) => (
                  <div key={ln.id}>
                    <div className="truncate font-semibold">{ln.desc || "Item"}</div>
                    <div className="flex justify-between gap-2">
                      <span className={plateMuted}>
                        {ln.qty} × {formatMoney(ln.unitPrice, currency)}
                        {ln.discount > 0 ? ` (−${formatMoney(ln.discount, currency)})` : ""} (
                        {ln.taxRate}%)
                      </span>
                      <span className="shrink-0">{formatMoney(ln.lineTotal, currency)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className={plateMuted}>TAXABLE</span>
                  <span>{formatMoney(summary.totalTaxable, currency)}</span>
                </div>
                {currency === "INR" && supplyMode === "intra" ? (
                  <>
                    <div className="flex justify-between">
                      <span className={plateMuted}>CGST</span>
                      <span>{formatMoney(summary.totalCgst, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className={plateMuted}>SGST</span>
                      <span>{formatMoney(summary.totalSgst, currency)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className={plateMuted}>{currency === "INR" ? "IGST" : taxLabel}</span>
                    <span>{formatMoney(summary.totalIgst, currency)}</span>
                  </div>
                )}
                <div className="mt-1.5 flex justify-between border-t border-dashed border-current/35 pt-1.5 text-sm font-bold">
                  <span>GRAND TOTAL</span>
                  <span>{formatMoney(summary.grandTotal, currency)}</span>
                </div>
              </div>

              {upiReady && (
                <div className="mt-4 flex flex-col items-center border-t border-dashed border-current/35 pt-3 text-center">
                  <div className={`mb-2 text-[10px] ${plateMuted}`}>
                    SCAN WITH ANY UPI APP
                  </div>
                  <UpiQrSvg
                    value={upiUri}
                    size={112}
                    label="Thermal receipt UPI QR"
                  />
                  <div className={`mt-1.5 text-[10px] ${plateMuted}`}>{upiVpa}</div>
                </div>
              )}

              <div className={`mt-4 text-center text-[10px] leading-snug ${plateMuted}`}>
                Generated Locally in RuleFolio · Draft Receipt — Verify Independently
              </div>
            </div>
          )}
        </NoirTiltCard>
      </div>
    </div>
  );
}
