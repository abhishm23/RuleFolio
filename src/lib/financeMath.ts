/**
 * Client-side deterministic financial math helpers for Wave 1 zero-compute tools.
 * Uses commercial ROUND_HALF_UP fixed-point arithmetic (integer minor units for sums)
 * to eliminate IEEE 754 floating-point drift.
 */

import { formatCsvCell } from "./spreadsheetSecurity.ts";

export type ToolCurrency = "INR" | "USD" | "EUR" | "GBP";

export interface CurrencyMeta {
  code: ToolCurrency;
  symbol: string;
  locale: string;
  label: string;
  defaultTaxLabel: string;
  majorUnit: string;
  minorUnit: string;
}

export const CURRENCY_META: Record<ToolCurrency, CurrencyMeta> = {
  INR: {
    code: "INR",
    symbol: "₹",
    locale: "en-IN",
    label: "INR (₹)",
    defaultTaxLabel: "GST",
    majorUnit: "Rupees",
    minorUnit: "Paise",
  },
  USD: {
    code: "USD",
    symbol: "$",
    locale: "en-US",
    label: "USD ($)",
    defaultTaxLabel: "Sales Tax",
    majorUnit: "Dollars",
    minorUnit: "Cents",
  },
  EUR: {
    code: "EUR",
    symbol: "€",
    locale: "de-DE",
    label: "EUR (€)",
    defaultTaxLabel: "VAT",
    majorUnit: "Euros",
    minorUnit: "Cents",
  },
  GBP: {
    code: "GBP",
    symbol: "£",
    locale: "en-GB",
    label: "GBP (£)",
    defaultTaxLabel: "VAT",
    majorUnit: "Pounds",
    minorUnit: "Pence",
  },
};

export const CURRENCY_LIST: ToolCurrency[] = ["INR", "USD", "EUR", "GBP"];

export const GST_2_0_GENERAL_SLABS = [0, 5, 18, 40] as const;
export const GST_2_0_SPECIAL_SLABS = [0.25, 1.5, 3] as const;
export const DEPRECATED_GST_SLABS = [12, 28] as const;

export function roundHalfUp2(val: number): number {
  const safe = Number.isFinite(val) ? val : 0;
  const sign = safe < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(safe) + 1e-12) * 100)) / 100;
}

export function toMinorUnits(val: number): number {
  return Math.round(roundHalfUp2(val) * 100);
}

export function fromMinorUnits(minor: number): number {
  return Math.round(minor) / 100;
}

export function formatMoney(
  amount: number,
  currency: ToolCurrency = "INR",
  decimals = 2
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCY_META[currency];
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString(meta.locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${neg ? "-" : ""}${meta.symbol}${formatted}`;
}

export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count.toLocaleString("en-IN")} ${Math.abs(count) === 1 ? singular : plural}`;
}

export function formatCompactMoney(
  amount: number,
  currency: ToolCurrency = "INR"
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCY_META[currency];
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const sign = neg ? "-" : "";
  if (currency === "INR") {
    if (abs >= 1e7) return `${sign}${meta.symbol}${(abs / 1e7).toFixed(2)}Cr`;
    if (abs >= 1e5) return `${sign}${meta.symbol}${(abs / 1e5).toFixed(2)}L`;
    return formatMoney(safe, "INR", 0);
  }
  if (abs >= 1e6) return `${sign}${meta.symbol}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${meta.symbol}${(abs / 1e3).toFixed(1)}k`;
  return `${sign}${meta.symbol}${Math.round(abs)}`;
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  const rem = n % 10;
  return `${TENS[Math.floor(n / 10)]}${rem ? " " + ONES[rem] : ""}`;
}

function threeDigitWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rem) parts.push(twoDigitWords(rem));
  return parts.join(" ");
}

function intToIndianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1_000);
  n %= 1_000;
  const hundred = Math.floor(n / 100);
  const rem = n % 100;
  if (crore) parts.push(`${intToIndianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rem) parts.push(twoDigitWords(rem));
  return parts.join(" ");
}

function intToWesternWords(n: number): string {
  if (n === 0) return "Zero";
  const scales = ["", "Thousand", "Million", "Billion"];
  const parts: string[] = [];
  let scaleIdx = 0;
  let remaining = n;
  while (remaining > 0 && scaleIdx < scales.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const words = threeDigitWords(chunk);
      parts.unshift(scales[scaleIdx] ? `${words} ${scales[scaleIdx]}` : words);
    }
    remaining = Math.floor(remaining / 1000);
    scaleIdx += 1;
  }
  return parts.join(" ");
}

export function amountToWords(
  amount: number,
  currency: ToolCurrency = "INR"
): string {
  const meta = CURRENCY_META[currency];
  const rounded = roundHalfUp2(Math.max(0, Number.isFinite(amount) ? amount : 0));
  const totalMinor = Math.round(rounded * 100);
  const major = Math.floor(totalMinor / 100);
  const minor = totalMinor % 100;
  const majorWords =
    currency === "INR" ? intToIndianWords(major) : intToWesternWords(major);
  if (currency === "INR") {
    if (minor > 0) {
      return `${meta.majorUnit} ${majorWords} and ${twoDigitWords(minor)} ${meta.minorUnit} Only`;
    }
    return `${meta.majorUnit} ${majorWords} Only`;
  }
  if (minor > 0) {
    return `${majorWords} ${meta.majorUnit} and ${twoDigitWords(minor)} ${meta.minorUnit} Only`;
  }
  return `${majorWords} ${meta.majorUnit} Only`;
}

// ============================================================================
// 1. GST 2.0 & Global Multi-Line Invoice Engine
// ============================================================================

export interface InvoiceLineItem {
  id: string;
  desc: string;
  hsn: string;
  qty: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
}

export interface ComputedInvoiceLine extends InvoiceLineItem {
  gross: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  lineTax: number;
  lineTotal: number;
}

export interface InvoiceSummary {
  lines: ComputedInvoiceLine[];
  totalGross: number;
  totalDiscount: number;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  grandTotal: number;
}

export function computeInvoiceTotals(
  items: InvoiceLineItem[],
  mode: "exclusive" | "inclusive",
  supplyMode: "intra" | "inter",
  currency: ToolCurrency
): InvoiceSummary {
  const isIntraGst = currency === "INR" && supplyMode === "intra";
  let sumGross = 0;
  let sumDiscount = 0;
  let sumTaxable = 0;
  let sumCgst = 0;
  let sumSgst = 0;
  let sumIgst = 0;

  const lines: ComputedInvoiceLine[] = items.map((it) => {
    const qty = Math.max(0, Number.isFinite(it.qty) ? it.qty : 0);
    const unitPrice = Math.max(0, Number.isFinite(it.unitPrice) ? it.unitPrice : 0);
    const discount = Math.max(0, Number.isFinite(it.discount) ? it.discount : 0);
    const taxRate = Math.max(0, Number.isFinite(it.taxRate) ? it.taxRate : 0);

    let gross: number;
    let taxable: number;
    let grossIncl: number | null = null;
    if (mode === "inclusive") {
      grossIncl = roundHalfUp2(
        Math.max(0, roundHalfUp2(qty * unitPrice) - roundHalfUp2(discount))
      );
      taxable =
        taxRate > 0
          ? roundHalfUp2((grossIncl * 100) / (100 + taxRate))
          : grossIncl;
      gross = roundHalfUp2(taxable + roundHalfUp2(discount));
    } else {
      gross = roundHalfUp2(qty * unitPrice);
      taxable = roundHalfUp2(Math.max(0, gross - roundHalfUp2(discount)));
    }

    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (isIntraGst) {
      cgst = roundHalfUp2(taxable * (taxRate / 200));
      sgst = roundHalfUp2(taxable * (taxRate / 200));
    } else {
      igst = roundHalfUp2(taxable * (taxRate / 100));
    }

    // Preserve exact MRP-inclusive line total without 1-paisa rounding drift
    if (mode === "inclusive" && grossIncl !== null) {
      const targetMinor = toMinorUnits(grossIncl);
      const taxMinor = toMinorUnits(cgst) + toMinorUnits(sgst) + toMinorUnits(igst);
      const adjustedTaxableMinor = targetMinor - taxMinor;
      if (adjustedTaxableMinor >= 0 && Math.abs(adjustedTaxableMinor - toMinorUnits(taxable)) <= 2) {
        taxable = fromMinorUnits(adjustedTaxableMinor);
        gross = roundHalfUp2(taxable + roundHalfUp2(discount));
      }
    }

    const lineTax = fromMinorUnits(
      toMinorUnits(cgst) + toMinorUnits(sgst) + toMinorUnits(igst)
    );
    const lineTotal = fromMinorUnits(toMinorUnits(taxable) + toMinorUnits(lineTax));

    sumGross += toMinorUnits(gross);
    sumDiscount += toMinorUnits(discount);
    sumTaxable += toMinorUnits(taxable);
    sumCgst += toMinorUnits(cgst);
    sumSgst += toMinorUnits(sgst);
    sumIgst += toMinorUnits(igst);

    return {
      ...it,
      qty,
      unitPrice,
      discount: roundHalfUp2(discount),
      taxRate,
      gross,
      taxable,
      cgst,
      sgst,
      igst,
      lineTax,
      lineTotal,
    };
  });

  const totalTaxMinor = sumCgst + sumSgst + sumIgst;
  const grandTotalMinor = sumTaxable + totalTaxMinor;

  return {
    lines,
    totalGross: fromMinorUnits(sumGross),
    totalDiscount: fromMinorUnits(sumDiscount),
    totalTaxable: fromMinorUnits(sumTaxable),
    totalCgst: fromMinorUnits(sumCgst),
    totalSgst: fromMinorUnits(sumSgst),
    totalIgst: fromMinorUnits(sumIgst),
    totalTax: fromMinorUnits(totalTaxMinor),
    grandTotal: fromMinorUnits(grandTotalMinor),
  };
}

const UPI_VPA_REGEX = /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiVpa(vpa: string): boolean {
  return UPI_VPA_REGEX.test((vpa || "").trim());
}

export function buildDynamicUpiUri(
  vpa: string,
  merchantName: string,
  amount: number,
  billNo: string
): string {
  const cleanVpa = (vpa || "").trim();
  const cleanName = (merchantName || "").trim() || "Merchant";
  const cleanBill = (billNo || "").trim() || "INV";
  const amtStr = roundHalfUp2(Math.max(0, amount)).toFixed(2);
  return (
    `upi://pay?pa=${encodeURIComponent(cleanVpa)}` +
    `&pn=${encodeURIComponent(cleanName)}` +
    `&am=${amtStr}&cu=INR` +
    `&tn=${encodeURIComponent("Bill " + cleanBill)}` +
    `&tr=${encodeURIComponent(cleanBill)}`
  );
}

// ============================================================================
// 2. Client-Side 38-State Indian GSTIN Validator (Mod-36 Checksum)
// ============================================================================

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_REGEX = /^([0-9]{2})([A-Z]{5}[0-9]{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/;

export const INDIAN_STATE_CODES: Record<string, string> = {
  "01": "Jammu & Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman & Diu",
  "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (Old)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman & Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "96": "Foreign Country / Export (96)",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

export const ENTITY_TYPE_MAP: Record<string, string> = {
  C: "Company (Pvt Ltd / Public)",
  P: "Individual / Proprietorship",
  F: "Partnership / LLP",
  H: "Hindu Undivided Family (HUF)",
  A: "Association of Persons (AOP)",
  B: "Body of Individuals (BOI)",
  T: "Trust",
  G: "Government",
  L: "Local Authority",
  J: "Artificial Juridical Person",
};

export interface ClientGstinValidationItem {
  gstin: string;
  is_valid: boolean;
  format_ok: boolean;
  checksum_ok: boolean;
  state_code: string | null;
  state_name: string | null;
  pan: string | null;
  entity_type: string | null;
  expected_check_digit: string | null;
  reason: string;
}

export function computeGstinCheckDigit(first14: string): string {
  const s = first14.trim().toUpperCase();
  let total = 0;
  for (let idx = 0; idx < 14; idx += 1) {
    const codePoint = GSTIN_CHARS.indexOf(s[idx]);
    const factor = idx % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    total += Math.floor(product / 36) + (product % 36);
  }
  const checkCode = (36 - (total % 36)) % 36;
  return GSTIN_CHARS[checkCode];
}

export function validateGstinClient(rawGstin: string): ClientGstinValidationItem {
  const cleaned = (rawGstin || "").replace(/\s+/g, "").toUpperCase();
  if (!cleaned) {
    return {
      gstin: "",
      is_valid: false,
      format_ok: false,
      checksum_ok: false,
      state_code: null,
      state_name: null,
      pan: null,
      entity_type: null,
      expected_check_digit: null,
      reason: "Empty GSTIN value.",
    };
  }
  const match = GSTIN_REGEX.exec(cleaned);
  if (!match) {
    return {
      gstin: cleaned,
      is_valid: false,
      format_ok: false,
      checksum_ok: false,
      state_code: null,
      state_name: null,
      pan: null,
      entity_type: null,
      expected_check_digit: null,
      reason: "Must be 15 characters: 2-digit state + 10-char PAN + entity + Z + check digit.",
    };
  }
  const [, stateCode, pan, , providedCheck] = match;
  const stateName = INDIAN_STATE_CODES[stateCode] ?? null;
  const entityChar = pan[3];
  const entityType = ENTITY_TYPE_MAP[entityChar] ?? `Other (${entityChar})`;

  if (!stateName) {
    return {
      gstin: cleaned,
      is_valid: false,
      format_ok: false,
      checksum_ok: false,
      state_code: stateCode,
      state_name: null,
      pan,
      entity_type: entityType,
      expected_check_digit: null,
      reason: `Unknown Indian state code '${stateCode}'.`,
    };
  }

  const expected = computeGstinCheckDigit(cleaned.slice(0, 14));
  const checksumOk = providedCheck === expected;
  if (!checksumOk) {
    return {
      gstin: cleaned,
      is_valid: false,
      format_ok: true,
      checksum_ok: false,
      state_code: stateCode,
      state_name: stateName,
      pan,
      entity_type: entityType,
      expected_check_digit: expected,
      reason: `Invalid check digit: ends in '${providedCheck}', expected '${expected}'.`,
    };
  }

  return {
    gstin: cleaned,
    is_valid: true,
    format_ok: true,
    checksum_ok: true,
    state_code: stateCode,
    state_name: stateName,
    pan,
    entity_type: entityType,
    expected_check_digit: expected,
    reason: "Format & Mod-36 checksum valid (offline check only — verify active status on gst.gov.in).",
  };
}

export interface ClientGstinBatchResult {
  total: number;
  total_submitted: number;
  truncated: boolean;
  valid_count: number;
  invalid_count: number;
  items: ClientGstinValidationItem[];
}

export function validateGstinBatchClient(
  rawList: string[],
  cap = 1000
): ClientGstinBatchResult {
  const cleaned = rawList.map((s) => (s || "").trim()).filter(Boolean);
  const capped = cleaned.slice(0, cap);
  const items = capped.map(validateGstinClient);
  const validCount = items.filter((r) => r.is_valid).length;
  return {
    total: items.length,
    total_submitted: cleaned.length,
    truncated: cleaned.length > cap,
    valid_count: validCount,
    invalid_count: items.length - validCount,
    items,
  };
}

export function exportGstinBatchCsv(items: ClientGstinValidationItem[]): string {
  const header = [
    "GSTIN",
    "Offline Status",
    "State Code",
    "State / Territory",
    "PAN",
    "Entity Type",
    "Expected Check Digit",
    "Notes",
  ]
    .map(sanitizeCsvCell)
    .join(",");
  const rows = items.map((r) =>
    [
      r.gstin,
      r.is_valid ? "Format & Checksum Valid (Offline Only)" : "Invalid Format / Checksum",
      r.state_code ?? "",
      r.state_name ?? "",
      r.pan ?? "",
      r.entity_type ?? "",
      r.expected_check_digit ?? "",
      r.reason,
    ]
      .map(sanitizeCsvCell)
      .join(",")
  );
  return `\uFEFF${[
    header,
    ...rows,
    "",
    sanitizeCsvCell(
      "Generated Locally in RuleFolio (Diagnostic Draft — Not a Statutory Audit). Offline Mod-36 check only; verify live active/cancelled status on gst.gov.in."
    ),
  ].join("\r\n")}`;
}

export function exportMarginLabCsv(
  modeLabel: string,
  currency: ToolCurrency,
  rows: Array<{ metric: string; value: string; note?: string }>
): string {
  const header = ["Mode", "Currency", "Metric", "Value", "Note"]
    .map(sanitizeCsvCell)
    .join(",");
  const body = rows.map((r) =>
    [modeLabel, currency, r.metric, r.value, r.note ?? ""]
      .map(sanitizeCsvCell)
      .join(",")
  );
  return `\uFEFF${[
    header,
    ...body,
    "",
    sanitizeCsvCell(
      "Generated Locally in RuleFolio (Diagnostic Draft — Not a Statutory Audit). Verify figures independently before business or portal use."
    ),
  ].join("\r\n")}`;
}

// ============================================================================
// 3. 13-Week Rolling Cash-Flow & Deficit Forecaster
// ============================================================================

export interface CashflowItem {
  id: string;
  party: string;
  amount: number;
  dateIso: string;
  probabilityPct?: number;
}

export interface CashflowWeekPoint {
  week: number;
  weekStartIso: string;
  weekEndIso: string;
  label: string;
  inflows: number;
  scheduledAp: number;
  fixedOverhead: number;
  outflows: number;
  netChange: number;
  closingCash: number;
  isDeficit: boolean;
  arCount: number;
  apCount: number;
}

export interface CashflowForecastSummary {
  weeks: CashflowWeekPoint[];
  totalInflows: number;
  totalOutflows: number;
  netFlow: number;
  lowestCash: number;
  lowestWeek: number;
  endingCash: number;
  firstDeficitWeek: CashflowWeekPoint | null;
  deficitWeeksCount: number;
  overdueArTotal: number;
  overdueApTotal: number;
  overdueCount: number;
  outsideWindowCount: number;
}

export const DEFAULT_FORECAST_START_MONDAY = "2026-12-14";

function parseIsoUtc(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || "").trim());
  if (!m) return new Date(Date.UTC(2026, 11, 14));
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseIsoUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatShortDate(iso: string): string {
  const d = parseIsoUtc(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}

export function getNextMondayIso(baseDate?: Date): string {
  const d = baseDate
    ? new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()))
    : parseIsoUtc(DEFAULT_FORECAST_START_MONDAY);
  const day = d.getUTCDay(); // 0=Sun, 1=Mon
  const diff = day === 1 ? 0 : (8 - day) % 7;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function compute13WeekCashflow(
  openingCash: number,
  startMondayIso: string,
  receivables: CashflowItem[],
  payables: CashflowItem[],
  weeklyOverhead: number
): CashflowForecastSummary {
  const baseStart = parseIsoUtc(startMondayIso).toISOString().slice(0, 10);
  const overheadMinor = toMinorUnits(Math.max(0, weeklyOverhead));
  let runningMinor = toMinorUnits(openingCash);
  let totalInMinor = 0;
  let totalOutMinor = 0;

  let lowestMinor = runningMinor;
  let lowestWeek = 1;
  let firstDeficitWeek: CashflowWeekPoint | null = null;
  let deficitWeeksCount = 0;
  const weeks: CashflowWeekPoint[] = [];

  const windowEnd = addDaysIso(baseStart, 13 * 7 - 1);
  let overdueArMinor = 0;
  let overdueApMinor = 0;
  let overdueCount = 0;
  let outsideWindowCount = 0;

  for (const ar of receivables) {
    if (ar.dateIso < baseStart) {
      const prob = Math.min(100, Math.max(0, ar.probabilityPct ?? 100));
      overdueArMinor += toMinorUnits(Math.max(0, ar.amount) * (prob / 100));
      overdueCount += 1;
    } else if (ar.dateIso > windowEnd) {
      outsideWindowCount += 1;
    }
  }
  for (const ap of payables) {
    if (ap.dateIso < baseStart) {
      overdueApMinor += toMinorUnits(Math.max(0, ap.amount));
      overdueCount += 1;
    } else if (ap.dateIso > windowEnd) {
      outsideWindowCount += 1;
    }
  }

  for (let weekNum = 1; weekNum <= 13; weekNum += 1) {
    const wkStart = addDaysIso(baseStart, (weekNum - 1) * 7);
    const wkEnd = addDaysIso(wkStart, 6);

    let inMinor = 0;
    let arCount = 0;
    for (const ar of receivables) {
      if (ar.dateIso >= wkStart && ar.dateIso <= wkEnd) {
        const prob = Math.min(100, Math.max(0, ar.probabilityPct ?? 100));
        inMinor += toMinorUnits(Math.max(0, ar.amount) * (prob / 100));
        arCount += 1;
      }
    }

    let apMinor = 0;
    let apCount = 0;
    for (const ap of payables) {
      if (ap.dateIso >= wkStart && ap.dateIso <= wkEnd) {
        apMinor += toMinorUnits(Math.max(0, ap.amount));
        apCount += 1;
      }
    }

    const outMinor = apMinor + overheadMinor;
    const netMinor = inMinor - outMinor;
    runningMinor += netMinor;
    totalInMinor += inMinor;
    totalOutMinor += outMinor;

    const point: CashflowWeekPoint = {
      week: weekNum,
      weekStartIso: wkStart,
      weekEndIso: wkEnd,
      label: `W${weekNum}`,
      inflows: fromMinorUnits(inMinor),
      scheduledAp: fromMinorUnits(apMinor),
      fixedOverhead: fromMinorUnits(overheadMinor),
      outflows: fromMinorUnits(outMinor),
      netChange: fromMinorUnits(netMinor),
      closingCash: fromMinorUnits(runningMinor),
      isDeficit: runningMinor < 0,
      arCount,
      apCount,
    };

    if (weekNum === 1 || runningMinor < lowestMinor) {
      lowestMinor = runningMinor;
      lowestWeek = weekNum;
    }
    if (point.isDeficit) {
      deficitWeeksCount += 1;
      if (!firstDeficitWeek) {
        firstDeficitWeek = point;
      }
    }
    weeks.push(point);
  }

  return {
    weeks,
    totalInflows: fromMinorUnits(totalInMinor),
    totalOutflows: fromMinorUnits(totalOutMinor),
    netFlow: fromMinorUnits(totalInMinor - totalOutMinor),
    lowestCash: fromMinorUnits(lowestMinor),
    lowestWeek,
    endingCash: fromMinorUnits(runningMinor),
    firstDeficitWeek,
    deficitWeeksCount,
    overdueArTotal: fromMinorUnits(overdueArMinor),
    overdueApTotal: fromMinorUnits(overdueApMinor),
    overdueCount,
    outsideWindowCount,
  };
}

export interface CashflowPresetData {
  openingCash: number;
  weeklyOverhead: number;
  receivables: CashflowItem[];
  payables: CashflowItem[];
}

export function getCashflowPreset(
  kind: "crunch" | "healthy",
  startMondayIso: string = DEFAULT_FORECAST_START_MONDAY
): CashflowPresetData {
  if (kind === "healthy") {
    return {
      openingCash: 1250000,
      weeklyOverhead: 145000,
      receivables: [
        { id: "ar-h1", party: "Horizon Retail Retainer", amount: 340000, dateIso: addDaysIso(startMondayIso, 4), probabilityPct: 100 },
        { id: "ar-h2", party: "Verma Industrial Supply", amount: 280000, dateIso: addDaysIso(startMondayIso, 18), probabilityPct: 95 },
        { id: "ar-h3", party: "D2C Marketplace Settlement", amount: 420000, dateIso: addDaysIso(startMondayIso, 32), probabilityPct: 100 },
        { id: "ar-h4", party: "Kinetix Quarterly Milestone", amount: 510000, dateIso: addDaysIso(startMondayIso, 48), probabilityPct: 90 },
        { id: "ar-h5", party: "Apex Export Dispatch", amount: 460000, dateIso: addDaysIso(startMondayIso, 68), probabilityPct: 95 },
      ],
      payables: [
        { id: "ap-h1", party: "Monthly GST & TDS Filing", amount: 185000, dateIso: addDaysIso(startMondayIso, 10) },
        { id: "ap-h2", party: "Packaging & Raw Material Batch", amount: 240000, dateIso: addDaysIso(startMondayIso, 25) },
        { id: "ap-h3", party: "Warehouse Lease & Utilities", amount: 120000, dateIso: addDaysIso(startMondayIso, 42) },
        { id: "ap-h4", party: "Performance Media Invoice", amount: 190000, dateIso: addDaysIso(startMondayIso, 58) },
      ],
    };
  }

  // Crunch preset: hits a clear crimson deficit in Week 6-7
  return {
    openingCash: 850000,
    weeklyOverhead: 185000,
    receivables: [
      { id: "ar-c1", party: "Nova Mart Settlement", amount: 260000, dateIso: addDaysIso(startMondayIso, 5), probabilityPct: 100 },
      { id: "ar-c2", party: "Zenith Distributors (Slow Payer)", amount: 420000, dateIso: addDaysIso(startMondayIso, 23), probabilityPct: 65 },
      { id: "ar-c3", party: "Kora Enterprise Invoice #418", amount: 310000, dateIso: addDaysIso(startMondayIso, 37), probabilityPct: 70 },
      { id: "ar-c4", party: "Shopify Payout Batch", amount: 540000, dateIso: addDaysIso(startMondayIso, 53), probabilityPct: 95 },
      { id: "ar-c5", party: "Annual AMC Renewal Client", amount: 680000, dateIso: addDaysIso(startMondayIso, 72), probabilityPct: 90 },
    ],
    payables: [
      { id: "ap-c1", party: "Advance Tax & GST Challan", amount: 245000, dateIso: addDaysIso(startMondayIso, 12) },
      { id: "ap-c2", party: "Supplier Inventory Restock", amount: 390000, dateIso: addDaysIso(startMondayIso, 30) },
      { id: "ap-c3", party: "Quarterly Logistics & Freight", amount: 265000, dateIso: addDaysIso(startMondayIso, 39) },
      { id: "ap-c4", party: "Cloud & SaaS Annual Renewal", amount: 165000, dateIso: addDaysIso(startMondayIso, 60) },
    ],
  };
}

function parseCashflowDateIso(raw: string): string | null {
  const s = (raw || "").trim();
  if (!s) return null;

  let year: number;
  let month: number;
  let day: number;

  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (ymd) {
    year = Number(ymd[1]);
    month = Number(ymd[2]);
    day = Number(ymd[3]);
  } else {
    const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
    if (!dmy) return null;
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function sanitizeCsvCell(val: string | number): string {
  return formatCsvCell(val);
}

export function parseCashflowCsv(
  csvText: string,
  _defaultStartMondayIso: string = DEFAULT_FORECAST_START_MONDAY
): {
  receivables: CashflowItem[];
  payables: CashflowItem[];
  skipped: number;
  skippedDateCount: number;
  invalidRows: string[];
} {
  void _defaultStartMondayIso;
  const lines = (csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return {
      receivables: [],
      payables: [],
      skipped: 0,
      skippedDateCount: 0,
      invalidRows: [],
    };
  }

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const typeIdx = findCol(["type", "direction", "kind", "flow"]);
  const partyIdx = findCol(["party", "name", "vendor", "customer", "description"]);
  const amtIdx = findCol(["amount", "value", "total", "inr", "usd"]);
  const dateIdx = findCol(["date", "due", "expected"]);
  const probIdx = findCol(["prob", "confidence", "chance"]);

  const receivables: CashflowItem[] = [];
  const payables: CashflowItem[] = [];
  let skipped = 0;
  let skippedDateCount = 0;
  const invalidRows: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitRow(lines[i]);
    const rawAmt = (amtIdx >= 0 ? cols[amtIdx] : cols[2] || "").replace(/[^0-9.\-]/g, "");
    const amount = Number(rawAmt);
    if (!Number.isFinite(amount) || amount <= 0) {
      skipped += 1;
      if (invalidRows.length < 20) {
        invalidRows.push(`Row ${i + 1}: invalid amount "${(amtIdx >= 0 ? cols[amtIdx] : cols[2]) || ""}"`);
      }
      continue;
    }

    const rawType = (typeIdx >= 0 ? cols[typeIdx] : cols[0] || "AR").toLowerCase();
    const isAp =
      rawType.includes("ap") ||
      rawType.includes("pay") ||
      rawType.includes("out") ||
      rawType.includes("bill") ||
      rawType.includes("exp");

    const party = (partyIdx >= 0 ? cols[partyIdx] : cols[1] || `Row ${i}`).slice(0, 60);
    const rawDate = (dateIdx >= 0 ? cols[dateIdx] : cols[3] || "").trim();
    const dateIso = parseCashflowDateIso(rawDate);
    if (!dateIso) {
      skipped += 1;
      skippedDateCount += 1;
      if (invalidRows.length < 20) {
        invalidRows.push(`Row ${i + 1} (${party}): unparseable date "${rawDate || "empty"}"`);
      }
      continue;
    }

    if (isAp) {
      payables.push({ id: `csv-ap-${i}`, party, amount: roundHalfUp2(amount), dateIso });
    } else {
      const rawProb = probIdx >= 0 ? Number((cols[probIdx] || "100").replace(/[^0-9.]/g, "")) : 100;
      const probabilityPct = Number.isFinite(rawProb)
        ? Math.min(100, Math.max(0, rawProb))
        : 100;
      receivables.push({
        id: `csv-ar-${i}`,
        party,
        amount: roundHalfUp2(amount),
        dateIso,
        probabilityPct,
      });
    }
  }

  return { receivables, payables, skipped, skippedDateCount, invalidRows };
}

export function export13WeekCsv(
  weeks: CashflowWeekPoint[],
  currency: ToolCurrency
): string {
  const header = [
    "Week",
    "Start Date",
    "End Date",
    `Expected Inflows (${currency})`,
    `Scheduled Payables (${currency})`,
    `Fixed Overhead (${currency})`,
    `Total Outflows (${currency})`,
    `Net Change (${currency})`,
    `Closing Cash (${currency})`,
    "Status",
  ]
    .map(sanitizeCsvCell)
    .join(",");

  const rows = weeks.map((w) =>
    [
      w.label || `Week ${w.week}`,
      w.weekStartIso,
      w.weekEndIso,
      w.inflows.toFixed(2),
      w.scheduledAp.toFixed(2),
      w.fixedOverhead.toFixed(2),
      w.outflows.toFixed(2),
      w.netChange.toFixed(2),
      w.closingCash.toFixed(2),
      w.isDeficit ? "DEFICIT_ALERT" : "OK",
    ]
      .map(sanitizeCsvCell)
      .join(",")
  );
  return `\uFEFF${[
    header,
    ...rows,
    "",
    sanitizeCsvCell(
      "Generated Locally in RuleFolio (Diagnostic Draft — Not a Statutory Audit). Verify figures independently before business or portal use."
    ),
  ].join("\r\n")}`;
}

// ============================================================================
// 4. 5-Mode Profit, Break-Even & Marketplace Payout Engine
// ============================================================================

export function computeDiscountReality(input: {
  sellPrice: number;
  unitCost: number;
  platformFeePct: number;
  discountPct: number;
}) {
  const sellPrice = Number.isFinite(input.sellPrice) ? Math.max(0, input.sellPrice) : 0;
  const unitCost = Number.isFinite(input.unitCost) ? Math.max(0, input.unitCost) : 0;
  const feePct = Math.max(0, input.platformFeePct);
  const discPct = Math.max(0, Math.min(95, input.discountPct));

  const baseFee = roundHalfUp2(sellPrice * (feePct / 100));
  const baseProfit = roundHalfUp2(sellPrice - unitCost - baseFee);
  const baseMarginPct = sellPrice > 0 ? roundHalfUp2((baseProfit / sellPrice) * 100) : 0;

  const discPrice = roundHalfUp2(sellPrice * (1 - discPct / 100));
  const discFee = roundHalfUp2(discPrice * (feePct / 100));
  const discProfit = roundHalfUp2(discPrice - unitCost - discFee);
  const newMarginPct = discPrice > 0 ? roundHalfUp2((discProfit / discPrice) * 100) : 0;

  const profitDropPct =
    baseProfit > 0 ? roundHalfUp2(((baseProfit - discProfit) / baseProfit) * 100) : 0;
  const extraVolPct =
    discProfit > 0 && baseProfit > 0
      ? roundHalfUp2((baseProfit / discProfit - 1) * 100)
      : null;

  return {
    baseFee,
    baseProfit,
    baseMarginPct,
    discPrice,
    discFee,
    discProfit,
    newMarginPct,
    profitDropPct,
    extraVolPct,
  };
}

export function computeBreakEven(input: {
  fixedCosts: number;
  sellPrice: number;
  variableCost: number;
  targetProfit: number;
}) {
  const fixedCosts = Math.max(0, input.fixedCosts);
  const sellPrice = Math.max(0.01, input.sellPrice);
  const variableCost = Math.max(0, input.variableCost);
  const targetProfit = Math.max(0, input.targetProfit);

  const contributionPerUnit = roundHalfUp2(sellPrice - variableCost);
  const contributionMarginPct = roundHalfUp2((contributionPerUnit / sellPrice) * 100);
  const viable = contributionPerUnit > 0;

  const breakEvenUnits = viable ? Math.ceil(fixedCosts / contributionPerUnit) : null;
  const breakEvenRevenue =
    viable && breakEvenUnits !== null ? roundHalfUp2(breakEvenUnits * sellPrice) : null;
  const targetProfitUnits = viable
    ? Math.ceil((fixedCosts + targetProfit) / contributionPerUnit)
    : null;
  const targetRevenue =
    viable && targetProfitUnits !== null
      ? roundHalfUp2(targetProfitUnits * sellPrice)
      : null;

  return {
    contributionPerUnit,
    contributionMarginPct,
    viable,
    breakEvenUnits,
    breakEvenRevenue,
    targetProfitUnits,
    targetRevenue,
  };
}

export interface MarketplacePreset {
  id: string;
  label: string;
  commissionPct: number;
  gatewayFeePct: number;
  fixedFee: number;
  shippingCost: number;
  gstOnFeesPct: number;
  rtoPct: number;
  rtoReverseShipping: number;
}

export const MARKETPLACE_PRESETS: MarketplacePreset[] = [
  {
    id: "amazon",
    label: "Amazon IN",
    commissionPct: 14,
    gatewayFeePct: 0,
    fixedFee: 35,
    shippingCost: 75,
    gstOnFeesPct: 18,
    rtoPct: 14,
    rtoReverseShipping: 85,
  },
  {
    id: "flipkart",
    label: "Flipkart",
    commissionPct: 16,
    gatewayFeePct: 2,
    fixedFee: 28,
    shippingCost: 68,
    gstOnFeesPct: 18,
    rtoPct: 18,
    rtoReverseShipping: 90,
  },
  {
    id: "shopify",
    label: "Shopify D2C",
    commissionPct: 0,
    gatewayFeePct: 2.2,
    fixedFee: 10,
    shippingCost: 80,
    gstOnFeesPct: 18,
    rtoPct: 12,
    rtoReverseShipping: 75,
  },
  {
    id: "swiggy",
    label: "Swiggy / Zomato",
    commissionPct: 24,
    gatewayFeePct: 2,
    fixedFee: 15,
    shippingCost: 25,
    gstOnFeesPct: 18,
    rtoPct: 2,
    rtoReverseShipping: 25,
  },
];

export function computeMarketplacePayout(input: {
  sellPrice: number;
  unitCost: number;
  commissionPct: number;
  gatewayFeePct: number;
  fixedFee: number;
  shippingCost: number;
  gstOnFeesPct: number;
  rtoPct: number;
  rtoReverseShipping: number;
}) {
  const sellPrice = Number.isFinite(input.sellPrice) ? Math.max(0, input.sellPrice) : 0;
  const unitCost = Number.isFinite(input.unitCost) ? Math.max(0, input.unitCost) : 0;
  const commissionAmt = roundHalfUp2(sellPrice * (Math.max(0, input.commissionPct) / 100));
  const gatewayFeeAmt = roundHalfUp2(sellPrice * (Math.max(0, input.gatewayFeePct) / 100));
  const fixedFee = roundHalfUp2(Math.max(0, input.fixedFee));
  const shippingCost = roundHalfUp2(Math.max(0, input.shippingCost));

  const totalPlatformFees = roundHalfUp2(commissionAmt + gatewayFeeAmt + fixedFee + shippingCost);
  const gstOnFees = roundHalfUp2(totalPlatformFees * (Math.max(0, input.gstOnFeesPct) / 100));
  const netBankPayout = roundHalfUp2(sellPrice - totalPlatformFees - gstOnFees);
  const profitOnDelivered = roundHalfUp2(netBankPayout - unitCost);

  const rtoRate = Math.min(80, Math.max(0, input.rtoPct)) / 100;
  const deliveredRate = 1 - rtoRate;
  const rtoLossPerReturnedOrder = roundHalfUp2(
    shippingCost + Math.max(0, input.rtoReverseShipping) + gstOnFees * 0.5
  );
  const expectedRtoLossPerOrder = roundHalfUp2(rtoRate * rtoLossPerReturnedOrder);
  const trueNetProfitPerOrder = roundHalfUp2(
    deliveredRate * profitOnDelivered - expectedRtoLossPerOrder
  );
  const trueNetMarginPct = sellPrice > 0 ? roundHalfUp2((trueNetProfitPerOrder / sellPrice) * 100) : 0;

  return {
    commissionAmt,
    gatewayFeeAmt,
    totalPlatformFees,
    gstOnFees,
    netBankPayout,
    profitOnDelivered,
    expectedRtoLossPerOrder,
    trueNetProfitPerOrder,
    trueNetMarginPct,
  };
}

export function computeFreelancerRate(input: {
  targetAnnualNet: number;
  monthlyOverhead: number;
  billableWeeksPerYear: number;
  billableHoursPerWeek: number;
  taxReservePct: number;
}) {
  const targetAnnualNet = Math.max(0, input.targetAnnualNet);
  const annualOverhead = roundHalfUp2(Math.max(0, input.monthlyOverhead) * 12);
  const billableWeeks = Math.max(1, Math.min(52, input.billableWeeksPerYear));
  const billableHoursPerWeek = Math.max(1, Math.min(80, input.billableHoursPerWeek));
  const taxPct = Math.max(0, Math.min(60, input.taxReservePct));

  const annualBillableHours = Math.round(billableWeeks * billableHoursPerWeek);
  const preTaxNeed = targetAnnualNet / Math.max(0.1, 1 - taxPct / 100);
  const requiredAnnualGross = roundHalfUp2(preTaxNeed + annualOverhead);
  const minHourlyRate = roundHalfUp2(requiredAnnualGross / annualBillableHours);
  const minDayRate = roundHalfUp2(minHourlyRate * 8);
  const monthlyRetainer = roundHalfUp2(requiredAnnualGross / 12);
  const taxReservePerInvoice100k = roundHalfUp2(100000 * (taxPct / 100));

  return {
    annualBillableHours,
    annualOverhead,
    requiredAnnualGross,
    minHourlyRate,
    minDayRate,
    monthlyRetainer,
    taxSetAsidePct: taxPct,
    taxReservePerInvoice100k,
  };
}

export interface RunwayMonthPoint {
  month: number;
  revenue: number;
  burn: number;
  endingCash: number;
}

export function computeStartupRunway(input: {
  cashOnHand: number;
  monthlyRevenue: number;
  monthlyGrowthPct: number;
  monthlyBurn: number;
}) {
  const cashOnHand = Math.max(0, input.cashOnHand);
  const startRev = Math.max(0, input.monthlyRevenue);
  const growth = Math.max(-50, Math.min(100, input.monthlyGrowthPct)) / 100;
  const burn = Math.max(0, input.monthlyBurn);

  const month1NetBurn = roundHalfUp2(burn - startRev);
  let cash = cashOnHand;
  let rev = startRev;
  let zeroMonth: number | null = null;
  const curve12Mo: RunwayMonthPoint[] = [];

  for (let m = 1; m <= 36; m += 1) {
    if (m > 1) {
      rev = roundHalfUp2(rev * (1 + growth));
    }
    const netBurn = roundHalfUp2(burn - rev);
    const prevCash = cash;
    cash = roundHalfUp2(cash - netBurn);

    if (m <= 12) {
      curve12Mo.push({
        month: m,
        revenue: rev,
        burn,
        endingCash: cash,
      });
    }

    if (zeroMonth === null && cash <= 0) {
      const frac = netBurn > 0 ? Math.max(0, prevCash / netBurn) : 0;
      zeroMonth = roundHalfUp2(m - 1 + frac);
    }
  }

  const isDefaultAlive = zeroMonth === null;
  const runwayMonths = isDefaultAlive ? null : zeroMonth;
  const projected12MoCash = curve12Mo[11]?.endingCash ?? cashOnHand;

  return {
    month1NetBurn,
    runwayMonths,
    isDefaultAlive,
    zeroCashLabel: isDefaultAlive
      ? "Cash lasts 36+ months at current trend"
      : `${zeroMonth!.toFixed(1)} months`,
    projected12MoCash,
    curve12Mo,
  };
}
