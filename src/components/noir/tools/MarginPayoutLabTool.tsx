"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Download, Info, Printer } from "lucide-react";
import {
  computeBreakEven,
  computeDiscountReality,
  computeFreelancerRate,
  computeMarketplacePayout,
  computeStartupRunway,
  CURRENCY_LIST,
  CURRENCY_META,
  exportMarginLabCsv,
  formatCompactMoney,
  formatMoney,
  MARKETPLACE_PRESETS,
} from "@/lib/financeMath";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";
import { useBrowserWorkspace } from "@/lib/browserWorkspace";
import { NoirTiltCard } from "@/components/rulefolio/ArchivalMotion";

interface MarginPayoutLabToolProps {
  dark: boolean;
}

type LabMode = "discount" | "breakeven" | "marketplace" | "freelancer" | "runway";

const LAB_MODES: Array<{ id: LabMode; label: string }> = [
  { id: "discount", label: "Discount Reality" },
  { id: "breakeven", label: "Break-Even" },
  { id: "marketplace", label: "Marketplace Payout" },
  { id: "freelancer", label: "Freelancer Rate" },
  { id: "runway", label: "Cash Burn & Runway" },
];

export function MarginPayoutLabTool({ dark }: MarginPayoutLabToolProps) {
  const { workspace, updateMarginDraft } = useBrowserWorkspace();
  const mg = workspace.marginDraft;
  const {
    mode,
    currency,
    mktPresetId,
    mktCommPct,
    mktGwPct,
    mktFixedFee,
    mktShipping,
    mktGstOnFees,
    mktRtoPct,
    mktRtoReverse,
  } = mg;

  // Mode 1: Discount Reality
  const [sellPrice, setSellPrice] = useState(2000);
  const [unitCost, setUnitCost] = useState(1100);
  const [platformFeePct, setPlatformFeePct] = useState(10);
  const [discountPct, setDiscountPct] = useState(15);

  // Mode 2: Break-Even
  const [fixedCosts, setFixedCosts] = useState(320000);
  const [beSellPrice, setBeSellPrice] = useState(1499);
  const [beVarCost, setBeVarCost] = useState(820);
  const [beTargetProfit, setBeTargetProfit] = useState(150000);

  // Mode 3: Marketplace Payout
  const [mktSellPrice, setMktSellPrice] = useState(1499);
  const [mktCost, setMktCost] = useState(620);

  // Mode 4: Freelancer Rate
  const [flAnnualNet, setFlAnnualNet] = useState(1800000);
  const [flOverhead, setFlOverhead] = useState(22000);
  const [flWeeks, setFlWeeks] = useState(44);
  const [flHours, setFlHours] = useState(25);
  const [flTaxPct, setFlTaxPct] = useState(25);

  // Mode 5: Burn & Runway
  const [rwCash, setRwCash] = useState(4800000);
  const [rwRevenue, setRwRevenue] = useState(550000);
  const [rwGrowthPct, setRwGrowthPct] = useState(6);
  const [rwBurn, setRwBurn] = useState(1150000);

  const discRes = useMemo(
    () =>
      computeDiscountReality({ sellPrice, unitCost, platformFeePct, discountPct }),
    [sellPrice, unitCost, platformFeePct, discountPct]
  );

  const beRes = useMemo(
    () =>
      computeBreakEven({
        fixedCosts,
        sellPrice: beSellPrice,
        variableCost: beVarCost,
        targetProfit: beTargetProfit,
      }),
    [fixedCosts, beSellPrice, beVarCost, beTargetProfit]
  );

  const mktRes = useMemo(
    () =>
      computeMarketplacePayout({
        sellPrice: mktSellPrice,
        unitCost: mktCost,
        commissionPct: mktCommPct,
        gatewayFeePct: mktGwPct,
        fixedFee: mktFixedFee,
        shippingCost: mktShipping,
        gstOnFeesPct: mktGstOnFees,
        rtoPct: mktRtoPct,
        rtoReverseShipping: mktRtoReverse,
      }),
    [
      mktSellPrice,
      mktCost,
      mktCommPct,
      mktGwPct,
      mktFixedFee,
      mktShipping,
      mktGstOnFees,
      mktRtoPct,
      mktRtoReverse,
    ]
  );

  const flRes = useMemo(
    () =>
      computeFreelancerRate({
        targetAnnualNet: flAnnualNet,
        monthlyOverhead: flOverhead,
        billableWeeksPerYear: flWeeks,
        billableHoursPerWeek: flHours,
        taxReservePct: flTaxPct,
      }),
    [flAnnualNet, flOverhead, flWeeks, flHours, flTaxPct]
  );

  const rwRes = useMemo(
    () =>
      computeStartupRunway({
        cashOnHand: rwCash,
        monthlyRevenue: rwRevenue,
        monthlyGrowthPct: rwGrowthPct,
        monthlyBurn: rwBurn,
      }),
    [rwCash, rwRevenue, rwGrowthPct, rwBurn]
  );

  const applyMarketplacePreset = (presetId: string) => {
    const p = MARKETPLACE_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    updateMarginDraft({
      mktPresetId: p.id,
      mktCommPct: p.commissionPct,
      mktGwPct: p.gatewayFeePct,
      mktFixedFee: p.fixedFee,
      mktShipping: p.shippingCost,
      mktGstOnFees: p.gstOnFeesPct,
      mktRtoPct: p.rtoPct,
      mktRtoReverse: p.rtoReverseShipping,
    });
  };

  const handleExportCsv = () => {
    const modeTitle = LAB_MODES.find((m) => m.id === mode)?.label ?? mode;
    let rows: Array<{ metric: string; value: string; note?: string }> = [];
    if (mode === "discount") {
      rows = [
        { metric: "Selling Price", value: formatMoney(sellPrice, currency) },
        { metric: "Unit Cost", value: formatMoney(unitCost, currency) },
        { metric: "Promo Discount %", value: `${discountPct}%` },
        { metric: "Base Profit / Unit", value: formatMoney(discRes.baseProfit, currency) },
        { metric: "Discounted Profit / Unit", value: formatMoney(discRes.discProfit, currency) },
        {
          metric: "Extra Volume Needed to Break Even",
          value: discRes.extraVolPct === null ? "Loss per sale" : `+${discRes.extraVolPct.toFixed(1)}%`,
        },
      ];
    } else if (mode === "breakeven") {
      rows = [
        { metric: "Monthly Fixed Costs", value: formatMoney(fixedCosts, currency) },
        { metric: "Contribution / Unit", value: formatMoney(beRes.contributionPerUnit, currency) },
        { metric: "Break-Even Units", value: String(beRes.breakEvenUnits ?? "Unviable") },
        {
          metric: "Break-Even Revenue",
          value: beRes.breakEvenRevenue !== null ? formatMoney(beRes.breakEvenRevenue, currency) : "N/A",
        },
        { metric: "Target Profit Units", value: String(beRes.targetProfitUnits ?? "N/A") },
      ];
    } else if (mode === "marketplace") {
      rows = [
        { metric: "Preset Profile", value: mktPresetId, note: "Illustrative editable rates" },
        { metric: "Selling Price", value: formatMoney(mktSellPrice, currency) },
        { metric: "Product COGS", value: formatMoney(mktCost, currency) },
        { metric: "Platform + Shipping Fees", value: formatMoney(mktRes.totalPlatformFees, currency) },
        { metric: `Tax on Fees (${mktGstOnFees}%)`, value: formatMoney(mktRes.gstOnFees, currency) },
        { metric: "Net Bank Settlement (Delivered)", value: formatMoney(mktRes.netBankPayout, currency) },
        { metric: "Expected RTO Loss / Order", value: formatMoney(mktRes.expectedRtoLossPerOrder, currency) },
        { metric: "True Net Profit / Shipped Order", value: formatMoney(mktRes.trueNetProfitPerOrder, currency) },
        { metric: "Effective Net Margin %", value: `${mktRes.trueNetMarginPct.toFixed(1)}%` },
      ];
    } else if (mode === "freelancer") {
      rows = [
        { metric: "Target Annual Take-Home", value: formatMoney(flAnnualNet, currency) },
        { metric: "Annual Billable Hours", value: String(flRes.annualBillableHours) },
        { metric: "Required Annual Gross", value: formatMoney(flRes.requiredAnnualGross, currency) },
        { metric: "Minimum Hourly Rate", value: formatMoney(flRes.minHourlyRate, currency) },
        { metric: "8-Hour Day Rate", value: formatMoney(flRes.minDayRate, currency) },
        { metric: "Tax Set-Aside %", value: `${flTaxPct}%`, note: "Illustrative estimate — not tax advice" },
      ];
    } else {
      rows = [
        { metric: "Cash on Hand", value: formatMoney(rwCash, currency) },
        { metric: "Monthly Gross Burn", value: formatMoney(rwBurn, currency) },
        { metric: "Month-1 Net Burn", value: formatMoney(rwRes.month1NetBurn, currency) },
        { metric: "Projected Runway", value: rwRes.zeroCashLabel, note: "Constant-burn illustration" },
        { metric: "Month-12 Ending Cash", value: formatMoney(rwRes.projected12MoCash, currency) },
      ];
    }
    const csv = exportMarginLabCsv(modeTitle, currency, rows);
    triggerBlobDownload(
      csv,
      `RuleFolio_Margin_Lab_${mode}.csv`,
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

  const sym = CURRENCY_META[currency].symbol;
  const maxRunwayBar = Math.max(
    ...rwRes.curve12Mo.map((p) => Math.abs(p.endingCash)),
    rwCash,
    1
  );

  return (
    <div className="space-y-5">
      {/* Mode Switcher + Currency + Export Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Profit calculator modes"
          className={`inline-flex max-w-full flex-wrap gap-1 rounded-lg border p-1 text-xs ${cardCls}`}
        >
          {LAB_MODES.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => updateMarginDraft({ mode: m.id })}
                className={`relative rounded-md px-3 py-1 font-medium transition-colors ${
                  active
                    ? dark
                      ? "text-[#121110]"
                      : "text-[#faf7f2]"
                    : mutedCls
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="rulefolio-margin-mode-pill"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className={`absolute inset-0 rounded-md ${
                      dark ? "bg-[#c8a464]" : "bg-[#181512]"
                    }`}
                  />
                )}
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1" role="group" aria-label="Currency">
            {CURRENCY_LIST.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => updateMarginDraft({ currency: code })}
                className={`h-7 rounded border px-2 font-mono text-[11px] font-medium ${
                  currency === code ? mainCta : insetCls
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2.5 text-[11px] font-medium ${insetCls}`}
          >
            <Download className="h-3 w-3" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2.5 text-[11px] font-medium ${insetCls}`}
          >
            <Printer className="h-3 w-3" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* MODE 1: DISCOUNT REALITY */}
      {mode === "discount" && (
        <div className={`grid grid-cols-1 gap-6 rounded-lg border p-6 lg:grid-cols-12 ${cardCls}`}>
          <div className="space-y-4 text-xs lg:col-span-6">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={mutedCls}>Selling Price ({sym})</span>
                <input
                  type="number"
                  aria-label="Selling price"
                  min={1}
                  value={sellPrice}
                  onChange={(e) => setSellPrice(Math.max(1, Number(e.target.value) || 1))}
                  className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                />
              </label>
              <label className="block">
                <span className={mutedCls}>Unit Cost ({sym})</span>
                <input
                  type="number"
                  aria-label="Unit cost"
                  min={0}
                  value={unitCost}
                  onChange={(e) => setUnitCost(Math.max(0, Number(e.target.value) || 0))}
                  className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                />
              </label>
            </div>

            <label className="block">
              <div className="flex justify-between">
                <span>Platform / Gateway Fee</span>
                <span className="font-mono tabular-nums">{platformFeePct}%</span>
              </div>
              <input
                type="range"
                aria-label="Platform or gateway fee percentage"
                min={0}
                max={30}
                value={platformFeePct}
                onChange={(e) => setPlatformFeePct(Number(e.target.value))}
                className="mt-2 w-full accent-[#c8a464]"
              />
            </label>

            <label className="block">
              <div className="flex justify-between">
                <span>Promo Discount</span>
                <span className={`font-mono tabular-nums ${redText}`}>{discountPct}%</span>
              </div>
              <input
                type="range"
                aria-label="Promo discount percentage"
                min={2}
                max={45}
                value={discountPct}
                onChange={(e) => setDiscountPct(Number(e.target.value))}
                className="mt-2 w-full accent-[#e11d48]"
              />
            </label>
          </div>

          <NoirTiltCard
            maxTilt={1.4}
            dark={!dark}
            className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-6`}
          >
            <div>
              <div className={`text-xs ${plateMuted}`}>
                Extra sales volume needed to break even
              </div>
              <div className={`mt-1 font-mono text-4xl font-semibold tabular-nums ${plateRed}`}>
                {discRes.extraVolPct === null
                  ? "Loss per sale"
                  : `+${discRes.extraVolPct.toFixed(0)}%`}
              </div>
              <p className={`mt-2 text-xs ${plateMuted}`}>
                Profit per order drops from {formatMoney(discRes.baseProfit, currency, 0)} (
                {discRes.baseMarginPct.toFixed(1)}%) to{" "}
                {formatMoney(discRes.discProfit, currency, 0)} ({discRes.newMarginPct.toFixed(1)}%).
              </p>
            </div>
            <div
              className={`mt-5 flex items-center justify-between rounded border px-4 py-2.5 font-mono text-xs tabular-nums ${plateInset}`}
            >
              <span className={plateMuted}>Profit erosion per order</span>
              <span className={`font-semibold ${plateRed}`}>
                -{Math.max(0, discRes.profitDropPct).toFixed(1)}%
              </span>
            </div>
          </NoirTiltCard>
        </div>
      )}

      {/* MODE 2: BREAK-EVEN POINT */}
      {mode === "breakeven" && (
        <div className={`grid grid-cols-1 gap-6 rounded-lg border p-6 lg:grid-cols-12 ${cardCls}`}>
          <div className="grid grid-cols-1 gap-3.5 text-xs sm:grid-cols-2 lg:col-span-6">
            <label className="block">
              <span className={mutedCls}>Monthly Fixed Costs ({sym})</span>
              <input
                type="number"
                aria-label="Monthly fixed costs"
                min={0}
                value={fixedCosts}
                onChange={(e) => setFixedCosts(Math.max(0, Number(e.target.value) || 0))}
                className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
              />
            </label>
            <label className="block">
              <span className={mutedCls}>Selling Price / Unit ({sym})</span>
              <input
                type="number"
                aria-label="Break-even selling price per unit"
                min={1}
                value={beSellPrice}
                onChange={(e) => setBeSellPrice(Math.max(1, Number(e.target.value) || 1))}
                className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
              />
            </label>
            <label className="block">
              <span className={mutedCls}>Variable Cost / Unit ({sym})</span>
              <input
                type="number"
                aria-label="Variable cost per unit"
                min={0}
                value={beVarCost}
                onChange={(e) => setBeVarCost(Math.max(0, Number(e.target.value) || 0))}
                className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
              />
            </label>
            <label className="block">
              <span className={mutedCls}>Target Monthly Profit ({sym})</span>
              <input
                type="number"
                aria-label="Target monthly profit"
                min={0}
                value={beTargetProfit}
                onChange={(e) => setBeTargetProfit(Math.max(0, Number(e.target.value) || 0))}
                className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
              />
            </label>
          </div>

          <NoirTiltCard
            maxTilt={1.4}
            dark={!dark}
            className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-6`}
          >
            <div>
              <div className={`text-xs ${plateMuted}`}>Monthly Break-Even Volume</div>
              <div
                className={`mt-1 font-mono text-4xl font-semibold tabular-nums ${
                  beRes.viable ? plateGreen : plateRed
                }`}
              >
                {beRes.breakEvenUnits !== null
                  ? `${beRes.breakEvenUnits.toLocaleString("en-IN")} units`
                  : "Negative margin"}
              </div>
              <p className={`mt-2 text-xs ${plateMuted}`}>
                Contribution margin: {formatMoney(beRes.contributionPerUnit, currency, 0)}/unit (
                {beRes.contributionMarginPct.toFixed(1)}%).
              </p>
            </div>
            <div className={`mt-5 space-y-2 rounded border p-3.5 font-mono text-xs tabular-nums ${plateInset}`}>
              <div className="flex justify-between">
                <span className={plateMuted}>Break-Even Revenue</span>
                <span className="font-semibold">
                  {beRes.breakEvenRevenue !== null
                    ? formatMoney(beRes.breakEvenRevenue, currency, 0)
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className={plateMuted}>Units for Target Profit</span>
                <span className={`font-semibold ${plateGreen}`}>
                  {beRes.targetProfitUnits !== null
                    ? `${beRes.targetProfitUnits.toLocaleString("en-IN")} units`
                    : "—"}
                </span>
              </div>
            </div>
          </NoirTiltCard>
        </div>
      )}

      {/* MODE 3: MARKETPLACE NET PAYOUT */}
      {mode === "marketplace" && (
        <div className="space-y-3">
          <div className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-[11px] ${insetCls} ${mutedCls}`}>
            <Info className={`h-3.5 w-3.5 shrink-0 ${brassText}`} />
            <span>
              <strong>Illustrative Editable Rate Presets:</strong> Actual referral, closing,
              shipping, and GST fee slabs vary by category, weight tier, and seller plan. RuleFolio
              is independent and not affiliated with Amazon, Flipkart, Shopify, Swiggy, or Zomato.
            </span>
          </div>

          <div className={`grid grid-cols-1 gap-6 rounded-lg border p-6 lg:grid-cols-12 ${cardCls}`}>
            <div className="space-y-4 text-xs lg:col-span-6">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Marketplace presets">
                {MARKETPLACE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyMarketplacePreset(p.id)}
                    className={`h-7 rounded border px-2.5 text-[11px] font-medium ${
                      mktPresetId === p.id ? mainCta : insetCls
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className={mutedCls}>Sell Price ({sym})</span>
                  <input
                    type="number"
                    aria-label="Marketplace selling price"
                    min={1}
                    value={mktSellPrice}
                    onChange={(e) => setMktSellPrice(Math.max(1, Number(e.target.value) || 1))}
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Product COGS ({sym})</span>
                  <input
                    type="number"
                    aria-label="Marketplace product COGS"
                    min={0}
                    value={mktCost}
                    onChange={(e) => setMktCost(Math.max(0, Number(e.target.value) || 0))}
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Commission (%)</span>
                  <input
                    type="number"
                    aria-label="Marketplace commission percentage"
                    min={0}
                    max={60}
                    step={0.5}
                    value={mktCommPct}
                    onChange={(e) =>
                      updateMarginDraft({ mktCommPct: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Gateway Fee (%)</span>
                  <input
                    type="number"
                    aria-label="Payment gateway fee percentage"
                    min={0}
                    max={20}
                    step={0.1}
                    value={mktGwPct}
                    onChange={(e) =>
                      updateMarginDraft({ mktGwPct: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Closing Fee ({sym})</span>
                  <input
                    type="number"
                    aria-label="Closing fee"
                    min={0}
                    value={mktFixedFee}
                    onChange={(e) =>
                      updateMarginDraft({ mktFixedFee: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Forward Shipping ({sym})</span>
                  <input
                    type="number"
                    aria-label="Forward shipping fee"
                    min={0}
                    value={mktShipping}
                    onChange={(e) =>
                      updateMarginDraft({ mktShipping: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Tax on Fees (%)</span>
                  <input
                    type="number"
                    aria-label="Tax on platform fees percentage"
                    min={0}
                    max={30}
                    value={mktGstOnFees}
                    onChange={(e) =>
                      updateMarginDraft({ mktGstOnFees: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className={`mt-1 h-8 w-full rounded border px-2 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
              </div>

              <label className="block">
                <div className="flex justify-between">
                  <span>Return / RTO Rate (incl. reverse freight)</span>
                  <span className={`font-mono tabular-nums ${redText}`}>{mktRtoPct}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Return or RTO percentage"
                  min={0}
                  max={45}
                  value={mktRtoPct}
                  onChange={(e) => updateMarginDraft({ mktRtoPct: Number(e.target.value) })}
                  className="mt-1.5 w-full accent-[#e11d48]"
                />
              </label>
            </div>

            <NoirTiltCard
              maxTilt={1.4}
              dark={!dark}
              className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-6`}
            >
              <div>
                <div className={`text-xs ${plateMuted}`}>
                  True Net Profit per Shipped Order (after RTO &amp; fee tax)
                </div>
                <div
                  className={`mt-1 font-mono text-4xl font-semibold tabular-nums ${
                    mktRes.trueNetProfitPerOrder >= 0 ? plateGreen : plateRed
                  }`}
                >
                  {formatMoney(mktRes.trueNetProfitPerOrder, currency)}
                </div>
                <p className={`mt-1.5 text-xs ${plateMuted}`}>
                  Effective net margin:{" "}
                  <strong className="font-mono tabular-nums">
                    {mktRes.trueNetMarginPct.toFixed(1)}%
                  </strong>
                </p>
              </div>

              <div className={`mt-4 space-y-1.5 rounded border p-3.5 font-mono text-xs tabular-nums ${plateInset}`}>
                <div className="flex justify-between">
                  <span className={plateMuted}>Platform + Shipping Fees</span>
                  <span>−{formatMoney(mktRes.totalPlatformFees, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={plateMuted}>Tax on Platform Fees ({mktGstOnFees}%)</span>
                  <span>−{formatMoney(mktRes.gstOnFees, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={plateMuted}>Bank Settlement (Delivered)</span>
                  <span className="font-semibold">
                    {formatMoney(mktRes.netBankPayout, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-current/15 pt-1.5">
                  <span className={plateMuted}>Expected RTO Loss / Order</span>
                  <span className={plateRed}>
                    −{formatMoney(mktRes.expectedRtoLossPerOrder, currency)}
                  </span>
                </div>
              </div>
            </NoirTiltCard>
          </div>
        </div>
      )}

      {/* MODE 4: FREELANCER RATE & TAX RESERVE */}
      {mode === "freelancer" && (
        <div className="space-y-3">
          <div className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-[11px] ${insetCls} ${mutedCls}`}>
            <Info className={`h-3.5 w-3.5 shrink-0 ${brassText}`} />
            <span>
              <strong>Illustrative Pre-Tax Set-Aside Estimate Only:</strong> Not Income Tax advice.
              Verify Sec 44ADA presumptive eligibility, applicable slabs, Sec 194J TDS credits, and
              Advance Tax installments independently with your CA.
            </span>
          </div>

          <div className={`grid grid-cols-1 gap-6 rounded-lg border p-6 lg:grid-cols-12 ${cardCls}`}>
            <div className="space-y-3.5 text-xs lg:col-span-6">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={mutedCls}>Target Annual Take-Home ({sym})</span>
                  <input
                    type="number"
                    aria-label="Target annual take-home income"
                    min={0}
                    value={flAnnualNet}
                    onChange={(e) => setFlAnnualNet(Math.max(0, Number(e.target.value) || 0))}
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Monthly Overhead ({sym})</span>
                  <input
                    type="number"
                    aria-label="Monthly business overhead"
                    min={0}
                    value={flOverhead}
                    onChange={(e) => setFlOverhead(Math.max(0, Number(e.target.value) || 0))}
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Billable Weeks / Year</span>
                  <input
                    type="number"
                    aria-label="Billable weeks per year"
                    min={1}
                    max={52}
                    value={flWeeks}
                    onChange={(e) =>
                      setFlWeeks(Math.max(1, Math.min(52, Number(e.target.value) || 44)))
                    }
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Billable Hours / Week</span>
                  <input
                    type="number"
                    aria-label="Billable hours per week"
                    min={1}
                    max={80}
                    value={flHours}
                    onChange={(e) =>
                      setFlHours(Math.max(1, Math.min(80, Number(e.target.value) || 25)))
                    }
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
              </div>

              <label className="block">
                <div className="flex justify-between">
                  <span>Income Tax Reserve</span>
                  <span className="font-mono tabular-nums">{flTaxPct}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Income tax reserve percentage"
                  min={5}
                  max={45}
                  value={flTaxPct}
                  onChange={(e) => setFlTaxPct(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#c8a464]"
                />
              </label>
            </div>

            <NoirTiltCard
              maxTilt={1.4}
              dark={!dark}
              className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-6`}
            >
              <div>
                <div className={`text-xs ${plateMuted}`}>Minimum Billable Hourly Rate</div>
                <div className={`mt-1 font-mono text-4xl font-semibold tabular-nums ${plateGreen}`}>
                  {formatMoney(flRes.minHourlyRate, currency, 0)}/hr
                </div>
                <p className={`mt-2 text-xs ${plateMuted}`}>
                  Based on {flRes.annualBillableHours.toLocaleString("en-IN")} billable hours/year
                  and {formatCompactMoney(flRes.requiredAnnualGross, currency)} gross billing target.
                </p>
              </div>

              <div className={`mt-4 space-y-1.5 rounded border p-3.5 font-mono text-xs tabular-nums ${plateInset}`}>
                <div className="flex justify-between">
                  <span className={plateMuted}>8-Hour Day Rate</span>
                  <span className="font-semibold">
                    {formatMoney(flRes.minDayRate, currency, 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={plateMuted}>Monthly Retainer Target</span>
                  <span className="font-semibold">
                    {formatMoney(flRes.monthlyRetainer, currency, 0)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-current/15 pt-1.5">
                  <span className={plateMuted}>
                    Set Aside per {formatCompactMoney(100000, currency)} Invoice
                  </span>
                  <span className={plateRed}>
                    {formatMoney(flRes.taxReservePerInvoice100k, currency, 0)} ({flTaxPct}%)
                  </span>
                </div>
              </div>
            </NoirTiltCard>
          </div>
        </div>
      )}

      {/* MODE 5: CASH BURN & RUNWAY */}
      {mode === "runway" && (
        <div className="space-y-3">
          <div className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-[11px] ${insetCls} ${mutedCls}`}>
            <Info className={`h-3.5 w-3.5 shrink-0 ${brassText}`} />
            <span>
              <strong>Constant-Burn Mathematical Illustration:</strong> Assumes fixed monthly
              operating expense baseline without variable-cost scaling — for personal budgeting
              only, not for external financial or investor disclosures.
            </span>
          </div>

          <div className={`grid grid-cols-1 gap-6 rounded-lg border p-6 lg:grid-cols-12 ${cardCls}`}>
            <div className="space-y-3.5 text-xs lg:col-span-6">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={mutedCls}>Cash in Bank ({sym})</span>
                  <input
                    type="number"
                    aria-label="Cash in bank"
                    min={0}
                    value={rwCash}
                    onChange={(e) => setRwCash(Math.max(0, Number(e.target.value) || 0))}
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block">
                  <span className={mutedCls}>Monthly Gross Burn ({sym})</span>
                  <input
                    type="number"
                    aria-label="Monthly gross burn"
                    min={0}
                    value={rwBurn}
                    onChange={(e) => setRwBurn(Math.max(0, Number(e.target.value) || 0))}
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className={mutedCls}>Current Monthly Revenue ({sym})</span>
                  <input
                    type="number"
                    aria-label="Current monthly revenue"
                    min={0}
                    value={rwRevenue}
                    onChange={(e) => setRwRevenue(Math.max(0, Number(e.target.value) || 0))}
                    className={`mt-1 h-9 w-full rounded-md border px-3 font-mono tabular-nums ${insetCls}`}
                  />
                </label>
              </div>

              <label className="block">
                <div className="flex justify-between">
                  <span>Monthly Revenue Growth</span>
                  <span className="font-mono tabular-nums">{rwGrowthPct}% / mo</span>
                </div>
                <input
                  type="range"
                  aria-label="Monthly revenue growth percentage"
                  min={-10}
                  max={30}
                  value={rwGrowthPct}
                  onChange={(e) => setRwGrowthPct(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#c8a464]"
                />
              </label>
            </div>

            <NoirTiltCard
              maxTilt={1.4}
              dark={!dark}
              className={`${contrastPlateCls} flex flex-col justify-between rounded-lg p-6 lg:col-span-6`}
            >
              <div>
                <div className={`text-xs ${plateMuted}`}>Projected Cash Runway</div>
                <div
                  className={`mt-1 font-mono text-3xl font-semibold tabular-nums sm:text-4xl ${
                    rwRes.isDefaultAlive || (rwRes.runwayMonths ?? 0) >= 12
                      ? plateGreen
                      : plateRed
                  }`}
                >
                  {rwRes.zeroCashLabel}
                </div>
                <p className={`mt-1.5 text-xs ${plateMuted}`}>
                  Month-1 net burn:{" "}
                  <strong className="font-mono tabular-nums">
                    {formatCompactMoney(rwRes.month1NetBurn, currency)}/mo
                  </strong>{" "}
                  · Month-12 balance:{" "}
                  <strong className="font-mono tabular-nums">
                    {formatCompactMoney(rwRes.projected12MoCash, currency)}
                  </strong>
                </p>
              </div>

              <div className={`mt-4 rounded border p-3 ${plateInset}`}>
                <div className={`mb-2 flex justify-between font-mono text-[10px] ${plateMuted}`}>
                  <span>12-Month Cash Curve</span>
                  <span>M1 → M12</span>
                </div>
                <div className="grid h-16 grid-cols-12 items-end gap-1">
                  {rwRes.curve12Mo.map((pt) => {
                    const isNeg = pt.endingCash <= 0;
                    const h = isNeg
                      ? 14
                      : Math.max(12, Math.round((pt.endingCash / maxRunwayBar) * 100));
                    return (
                      <div
                        key={pt.month}
                        title={`Month ${pt.month}: ${formatCompactMoney(pt.endingCash, currency)}`}
                        className="flex h-full flex-col items-center justify-end"
                      >
                        <div
                          style={{ height: `${h}%` }}
                          className={`w-full rounded-t ${
                            isNeg
                              ? "bg-[#e11d48]"
                              : dark
                                ? "bg-[#181512]/80"
                                : "bg-[#c8a464]"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </NoirTiltCard>
          </div>
        </div>
      )}
    </div>
  );
}
