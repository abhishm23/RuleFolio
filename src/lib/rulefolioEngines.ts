/**
 * RuleFolio 100% Browser-Local Deterministic Accounting & Tax Engines.
 * Pure fixed-point TypeScript (integer minor units / commercial ROUND_HALF_UP) — zero backend,
 * zero AI, zero dynamic code evaluation, Worker-safe and Node ESM test-compatible.
 *
 * Covers Tools 2, 4, 5, 6, 7, 8:
 *  - Tool 2: Draft NIC Form GST INV-01 v1.1 e-Invoice JSON Builder (fail-closed, zero dummy GSTINs)
 *  - Tool 4: Pre-14th GSTR-2B / IMS Purchase Matcher (zero hidden 250-row cap, CRN subtraction)
 *  - Tool 5: Double-Entry Trial Balance & Voucher Checker (natural voucher-order backdate check)
 *  - Tool 6: Messy Bank / Tally Sheet Cleaner (preamble strip, Indian dates & Cr/Dr normalization)
 *  - Tool 7: XML Voucher Exporter (TallyPrime-Compatible, zero-sum, strict XML escaping & draft comment)
 *  - Tool 8: FIFO / FEFO Perpetual Inventory Valuation & Batch-Expiry Calculator (intraday timestamps)
 */

import {
  formatMoney,
  fromMinorUnits,
  INDIAN_STATE_CODES,
  pluralize,
  roundHalfUp2,
  toMinorUnits,
  validateGstinClient,
} from "./financeMath.ts";
import {
  buildSafeCsv,
  escapeXml,
  RULEFOLIO_EXPORT_FOOTER,
} from "./spreadsheetSecurity.ts";
import {
  isoToDdmmyyyy,
  normalizeIndianDateIso,
  parseCleanNumber,
  parseTabularInput,
  pickColumn,
} from "./tabularParser.ts";
import { writeMacroFreeXlsx } from "./xlsxCodec.ts";
import type {
  EinvoiceBatchResponse,
  EinvoiceBuildRequest,
  EinvoiceBuildResponse,
  FifoAlert,
  FifoLedgerRow,
  FifoSkuSummary,
  FifoValuationResponse,
  ImsActionItem,
  ImsActionType,
  ImsReconcileResponse,
  SheetCleanResult,
  TallyVoucherPreview,
  TallyXmlResponse,
  TrialBalanceException,
  TrialBalanceResponse,
} from "../types/tools.ts";

const VALID_GST_2_0_RATES = new Set([0, 0.25, 1.5, 3, 5, 18, 40]);
const DEPRECATED_GST_1_0_RATES = new Set([12, 28]);
const VALID_NIC_DOC_TYPES = new Set(["INV", "CRN", "DBN"]);
const VALID_NIC_SUP_TYPES = new Set([
  "B2B",
  "SEZWP",
  "SEZWOP",
  "EXPWP",
  "EXPWOP",
  "DEXP",
]);

function parseBoolFlag(raw: unknown, defaultVal = true): boolean {
  if (raw === null || raw === undefined) return defaultVal;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  const s = String(raw).trim().toLowerCase();
  if (!s) return defaultVal;
  if (["false", "0", "no", "n", "pending", "unverified"].includes(s)) return false;
  if (["true", "1", "yes", "y", "verified"].includes(s)) return true;
  return defaultVal;
}

export function normalizeInvoiceToken(invNo: string): string {
  const tokens = (invNo || "").toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
  const cleaned = tokens.map((t) =>
    /^\d+$/.test(t) ? t.replace(/^0+/, "") || "0" : t
  );
  return cleaned.length > 0 ? cleaned.join("-") : (invNo || "").trim().toUpperCase();
}

function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function diffDaysIso(earlierIso: string, laterIso: string): number {
  const d1 = new Date(`${earlierIso.slice(0, 10)}T00:00:00Z`).getTime();
  const d2 = new Date(`${laterIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return 0;
  return Math.floor((d2 - d1) / 86400000);
}

function addDaysUtcIso(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso.slice(0, 10)}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

// ============================================================================
// TOOL 2: Draft NIC Form GST INV-01 (v1.1) e-Invoice JSON Builder (Fail-Closed)
// ============================================================================

export function buildNicEinvoiceClient(
  req: EinvoiceBuildRequest
): EinvoiceBuildResponse {
  const errors: string[] = [];
  const warnings: string[] = [];

  const docType = (req.doc_type || "INV").trim().toUpperCase();
  const supType = (req.sup_type || "B2B").trim().toUpperCase();
  if (!VALID_NIC_DOC_TYPES.has(docType)) {
    errors.push(`Invalid NIC document type '${docType}'. Allowed: INV, CRN, DBN.`);
  }
  if (!VALID_NIC_SUP_TYPES.has(supType)) {
    errors.push(
      `Invalid NIC supply type '${supType}'. Allowed: B2B, SEZWP, SEZWOP, EXPWP, EXPWOP, DEXP.`
    );
  }

  const isExport = supType === "EXPWP" || supType === "EXPWOP";
  const isZeroRated =
    supType === "EXPWP" ||
    supType === "EXPWOP" ||
    supType === "SEZWP" ||
    supType === "SEZWOP";
  const isWithoutTax = supType === "EXPWOP" || supType === "SEZWOP";

  const cleanDocNo = (req.doc_no || "").trim();
  if (!cleanDocNo) {
    errors.push("Document number is required.");
  } else if (cleanDocNo.length > 16) {
    errors.push(
      `NIC INV-01 Document No max length is 16 characters (got ${cleanDocNo.length}).`
    );
  }

  const docDateIso = normalizeIndianDateIso(req.doc_date, false);
  if (!docDateIso) {
    errors.push(
      "Invalid document date; provide a valid date in YYYY-MM-DD or DD/MM/YYYY format."
    );
  } else {
    const refIso = req.reference_date_iso || todayIsoUtc();
    const ageDays = diffDaysIso(docDateIso, refIso);
    if (ageDays < 0) {
      errors.push(
        `Document date (${isoToDdmmyyyy(docDateIso)}) cannot be in the future (after ${isoToDdmmyyyy(refIso)}).`
      );
    } else if (ageDays > 30) {
      warnings.push(
        `Document date (${isoToDdmmyyyy(docDateIso)}) is ${ageDays} days old — taxpayers with AATO of ₹10 Cr or more face the 30-day IRP reporting window (eff. Apr 1, 2025).`
      );
    }
  }
  const dtFormatted = docDateIso ? isoToDdmmyyyy(docDateIso) : (req.doc_date || "").trim();

  // Fail-closed Seller validation (ZERO dummy fallbacks!)
  const sellerGstin = (req.seller?.Gstin || "").trim().toUpperCase();
  const sellerName = (req.seller?.LglNm || "").trim();
  const sellerAddr = (req.seller?.Addr1 || "").trim();
  const sellerLoc = (req.seller?.Loc || "").trim();
  const sellerPinStr = String(req.seller?.Pin ?? "").trim();

  if (!sellerGstin) {
    errors.push("Seller GSTIN is required (no placeholder GSTIN substituted).");
  } else {
    const sChk = validateGstinClient(sellerGstin);
    if (!sChk.is_valid) {
      errors.push(`Seller GSTIN invalid: ${sChk.reason}`);
    }
  }
  if (!sellerName) errors.push("Seller Legal Name is required.");
  if (!sellerAddr) errors.push("Seller Address (Addr1) is required.");
  if (!sellerLoc) errors.push("Seller City / Location (Loc) is required.");

  let sellerPin = 0;
  if (!/^\d{6}$/.test(sellerPinStr)) {
    errors.push("Seller PIN is required and must be a 6-digit Indian PIN (100000–999999).");
  } else {
    sellerPin = Number(sellerPinStr);
    if (sellerPin < 100000 || sellerPin > 999999) {
      errors.push(`Seller PIN '${sellerPinStr}' must be between 100000 and 999999.`);
    }
  }

  // Fail-closed Buyer validation (ZERO dummy fallbacks!)
  const buyerGstin = (req.buyer?.Gstin || "").trim().toUpperCase();
  const buyerName = (req.buyer?.LglNm || "").trim();
  const buyerAddr = (req.buyer?.Addr1 || "").trim();
  const buyerLoc = (req.buyer?.Loc || "").trim();
  const buyerPinStr = String(req.buyer?.Pin ?? "").trim();

  if (!isExport) {
    if (!buyerGstin) {
      errors.push("Buyer GSTIN is required for non-export supplies (no dummy GSTIN substituted).");
    } else {
      const bChk = validateGstinClient(buyerGstin);
      if (!bChk.is_valid) {
        errors.push(`Buyer GSTIN invalid: ${bChk.reason}`);
      }
    }
  } else if (buyerGstin && buyerGstin !== "URP") {
    const bChk = validateGstinClient(buyerGstin);
    if (!bChk.is_valid) {
      errors.push(`Buyer GSTIN invalid: ${bChk.reason}`);
    }
  }
  if (!buyerName) errors.push("Buyer Legal Name is required.");
  if (!buyerAddr) errors.push("Buyer Address (Addr1) is required.");
  if (!buyerLoc) errors.push("Buyer City / Location (Loc) is required.");

  let buyerPin = isExport ? 999999 : 0;
  if (!isExport) {
    if (!/^\d{6}$/.test(buyerPinStr)) {
      errors.push("Buyer PIN is required and must be a 6-digit Indian PIN (100000–999999).");
    } else {
      buyerPin = Number(buyerPinStr);
      if (buyerPin < 100000 || buyerPin > 999999) {
        errors.push(`Buyer PIN '${buyerPinStr}' must be between 100000 and 999999.`);
      }
    }
  } else if (buyerPinStr && /^\d{6}$/.test(buyerPinStr)) {
    buyerPin = Number(buyerPinStr);
  }

  const hasExplicitSellerStcd = Boolean(req.seller?.Stcd?.trim());
  const sellerStcd = (
    req.seller?.Stcd ||
    (sellerGstin.length >= 2 ? sellerGstin.slice(0, 2) : "")
  )
    .trim()
    .padStart(2, "0");
  const defaultBuyerPos = isExport
    ? "96"
    : buyerGstin.length >= 2 && buyerGstin !== "URP"
      ? buyerGstin.slice(0, 2)
      : "";
  const hasExplicitBuyerPos = Boolean((req.buyer?.Pos || req.buyer?.Stcd || "").trim());
  const buyerPos = (req.buyer?.Pos || req.buyer?.Stcd || defaultBuyerPos)
    .trim()
    .padStart(2, "0");

  if ((sellerGstin || hasExplicitSellerStcd) && (!sellerStcd || !INDIAN_STATE_CODES[sellerStcd])) {
    errors.push(`Unknown or missing Seller State Code '${sellerStcd || "blank"}'.`);
  }
  if ((isExport || buyerGstin || hasExplicitBuyerPos) && (!buyerPos || !INDIAN_STATE_CODES[buyerPos])) {
    errors.push(`Unknown or missing Place of Supply State Code '${buyerPos || "blank"}'.`);
  }

  const intraState = sellerStcd === buyerPos && !isZeroRated;
  const items = Array.isArray(req.items) ? req.items : [];
  if (items.length === 0) {
    errors.push("At least one line item is required.");
  }

  let totAssMinor = 0;
  let totCgstMinor = 0;
  let totSgstMinor = 0;
  let totIgstMinor = 0;
  let mrpTargetMinor = 0;
  let anyMrpInclusive = false;
  const itemList: Array<Record<string, unknown>> = [];

  items.forEach((it, index) => {
    const lineNo = index + 1;
    const qty = Number(it.qty);
    const price = Number(it.unit_price);
    const disc = roundHalfUp2(Number(it.discount || 0));
    const ratePct = Number(it.gst_rate_pct);

    if (
      !Number.isFinite(qty) ||
      !Number.isFinite(price) ||
      !Number.isFinite(disc) ||
      !Number.isFinite(ratePct)
    ) {
      errors.push(`Line ${lineNo}: Quantity, unit price, discount, and GST rate must be finite numbers.`);
      return;
    }

    const allowLegacyNote =
      Boolean(req.allow_legacy_slab_for_notes) &&
      (docType === "CRN" || docType === "DBN");

    if (DEPRECATED_GST_1_0_RATES.has(ratePct)) {
      if (allowLegacyNote) {
        warnings.push(
          `Line ${lineNo}: Legacy ${ratePct}% slab allowed only under pre-22-Sept-2025 Credit/Debit Note override — verify original invoice date.`
        );
      } else {
        errors.push(
          `Line ${lineNo}: Discontinued GST 1.0 rate ${ratePct}% blocked (12% & 28% abolished Sept 2025; for pre-22-Sept-2025 CRN/DBN enable the legacy adjustment override).`
        );
      }
    } else if (!VALID_GST_2_0_RATES.has(ratePct)) {
      errors.push(
        `Line ${lineNo}: Invalid GST 2.0 rate ${ratePct}%. Allowed: 0%, 0.25%, 1.5%, 3%, 5%, 18%, 40%.`
      );
    }

    if (isWithoutTax && ratePct !== 0) {
      errors.push(
        `Line ${lineNo}: Supply type '${supType}' (without payment of tax) requires 0% GST (got ${ratePct}%).`
      );
    }
    if (qty <= 0) errors.push(`Line ${lineNo}: Quantity must be greater than zero.`);
    if (price <= 0) errors.push(`Line ${lineNo}: Unit price must be greater than zero.`);
    if (disc < 0) errors.push(`Line ${lineNo}: Discount cannot be negative.`);

    let gross = 0;
    let assVal = 0;
    let unitPriceOut = roundHalfUp2(price);

    if (it.mrp_inclusive) {
      anyMrpInclusive = true;
      const grossInclRaw = roundHalfUp2(qty * price);
      if (disc > grossInclRaw) {
        errors.push(
          `Line ${lineNo}: Discount (₹${disc.toFixed(2)}) cannot exceed gross total (₹${grossInclRaw.toFixed(2)}).`
        );
      }
      const grossIncl = roundHalfUp2(Math.max(0, grossInclRaw - disc));
      mrpTargetMinor += toMinorUnits(grossIncl);
      assVal =
        ratePct > 0
          ? roundHalfUp2((grossIncl * 100) / (100 + ratePct))
          : grossIncl;
      gross = roundHalfUp2(assVal + disc);
      if (qty > 0) {
        const up2 = roundHalfUp2(gross / qty);
        if (Math.abs(up2 * qty - gross) <= 0.02) {
          unitPriceOut = up2;
        } else {
          unitPriceOut = Number((gross / qty).toFixed(4));
        }
      }
    } else {
      gross = roundHalfUp2(qty * price);
      if (disc > gross) {
        errors.push(
          `Line ${lineNo}: Discount (₹${disc.toFixed(2)}) cannot exceed gross total (₹${gross.toFixed(2)}).`
        );
      }
      assVal = roundHalfUp2(Math.max(0, gross - disc));
    }

    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (intraState) {
      cgst = roundHalfUp2(assVal * (ratePct / 200));
      sgst = roundHalfUp2(assVal * (ratePct / 200));
    } else {
      igst = roundHalfUp2(assVal * (ratePct / 100));
    }

    const lineTot = fromMinorUnits(
      toMinorUnits(assVal) +
        toMinorUnits(cgst) +
        toMinorUnits(sgst) +
        toMinorUnits(igst)
    );
    totAssMinor += toMinorUnits(assVal);
    totCgstMinor += toMinorUnits(cgst);
    totSgstMinor += toMinorUnits(sgst);
    totIgstMinor += toMinorUnits(igst);

    const hsnCd = (it.hsn || "").trim();
    if (!/^\d{4,8}$/.test(hsnCd)) {
      errors.push(`Line ${lineNo}: HSN/SAC '${hsnCd || "blank"}' must be 4 to 8 numeric digits.`);
    }

    itemList.push({
      SlNo: String(lineNo),
      PrdDesc: (it.desc || `Item ${lineNo}`).trim().slice(0, 300),
      IsServc: it.is_service ? "Y" : "N",
      HsnCd: hsnCd,
      Qty: qty,
      Unit: (it.uom || "NOS").trim().toUpperCase().slice(0, 8),
      UnitPrice: unitPriceOut,
      TotAmt: gross,
      Discount: disc,
      AssAmt: assVal,
      GstRt: ratePct,
      IgstAmt: igst,
      CgstAmt: cgst,
      SgstAmt: sgst,
      TotItemVal: lineTot,
    });
  });

  let grandTotalMinor = totAssMinor + totCgstMinor + totSgstMinor + totIgstMinor;
  if (errors.length === 0 && grandTotalMinor <= 0) {
    errors.push("Total invoice value must be greater than zero.");
  }
  let rndOffMinor = 0;
  if (anyMrpInclusive && errors.length === 0) {
    const diffMinor = mrpTargetMinor - grandTotalMinor;
    if (diffMinor !== 0 && Math.abs(diffMinor) <= 5) {
      rndOffMinor = diffMinor;
      grandTotalMinor += rndOffMinor;
    }
  }

  const valDtls: Record<string, unknown> = {
    AssVal: fromMinorUnits(totAssMinor),
    CgstVal: fromMinorUnits(totCgstMinor),
    SgstVal: fromMinorUnits(totSgstMinor),
    IgstVal: fromMinorUnits(totIgstMinor),
    TotInvVal: fromMinorUnits(grandTotalMinor),
  };
  if (rndOffMinor !== 0) {
    valDtls.RndOffAmt = fromMinorUnits(rndOffMinor);
  }

  const nicPayload: Record<string, unknown> = {
    Version: "1.1",
    TranDtls: {
      TaxSch: "GST",
      SupTyp: supType,
      RegRev: "N",
      IgstOnIntra: "N",
    },
    DocDtls: {
      Typ: docType,
      No: cleanDocNo,
      Dt: dtFormatted,
    },
    SellerDtls: {
      Gstin: sellerGstin,
      LglNm: sellerName.slice(0, 100),
      Addr1: sellerAddr.slice(0, 100),
      Loc: sellerLoc.slice(0, 50),
      Pin: sellerPin,
      Stcd: sellerStcd,
    },
    BuyerDtls: {
      Gstin: buyerGstin || (isExport ? "URP" : ""),
      LglNm: buyerName.slice(0, 100),
      Pos: buyerPos,
      Addr1: buyerAddr.slice(0, 100),
      Loc: buyerLoc.slice(0, 50),
      Pin: buyerPin,
      Stcd: (req.buyer?.Stcd || buyerPos).trim().padStart(2, "0"),
    },
    ItemList: itemList,
    ValDtls: valDtls,
  };

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    summary: {
      supply_type: intraState
        ? "Intra-State (CGST + SGST)"
        : "Inter-State (IGST)",
      item_count: itemList.length,
      taxable_value: fromMinorUnits(totAssMinor),
      cgst: fromMinorUnits(totCgstMinor),
      sgst: fromMinorUnits(totSgstMinor),
      igst: fromMinorUnits(totIgstMinor),
      grand_total: fromMinorUnits(grandTotalMinor),
    },
    nic_payload: nicPayload,
  };
}

export function buildNicEinvoiceBatchClient(
  input: { bytes?: Uint8Array; text?: string; filename: string },
  options?: {
    fallbackSeller?: EinvoiceBuildRequest["seller"] | null;
    allowLegacySlabForNotes?: boolean;
  }
): EinvoiceBatchResponse {
  const table = parseTabularInput(input);
  const cols = table.headers;
  const docCol = pickColumn(cols, [/inv.*no/, /doc.*no/, /bill.*no/, /voucher/]);
  const dtCol = pickColumn(cols, [/date/, /\bdt\b/]);
  const docTypeCol = pickColumn(cols, [/doc.*type/, /\btyp\b/]);
  const supTypeCol = pickColumn(cols, [/sup.*type/]);
  const sgCol = pickColumn(cols, [/seller.*gstin/, /from.*gstin/]);
  const snCol = pickColumn(cols, [/seller.*name/, /seller.*legal/]);
  const saCol = pickColumn(cols, [/seller.*addr/]);
  const slCol = pickColumn(cols, [/seller.*loc/, /seller.*city/]);
  const spCol = pickColumn(cols, [/seller.*pin/]);
  const bgCol = pickColumn(cols, [/buyer.*gstin/, /customer.*gstin/, /\bgstin\b/]);
  const bnCol = pickColumn(cols, [/buyer.*name/, /customer/, /party/, /vendor/]);
  const baCol = pickColumn(cols, [/buyer.*addr/, /address/]);
  const blCol = pickColumn(cols, [/buyer.*loc/, /buyer.*city/, /city/, /location/]);
  const bpCol = pickColumn(cols, [/buyer.*pin/, /\bpin\b/]);
  const descCol = pickColumn(cols, [/desc/, /item/, /product/, /service/]);
  const hsnCol = pickColumn(cols, [/hsn/, /sac/]);
  const qtyCol = pickColumn(cols, [/qty/, /quantity/]);
  const priceCol = pickColumn(cols, [
    /unit.*price/,
    /taxable/,
    /ass.*val/,
    /amount/,
    /^(?!.*(?:gst|tax).*rate)(?!.*%).*\brate\b/,
  ]);
  const rateCol = pickColumn(cols, [/gst.*rate/, /tax.*rate/, /rate.*%/, /slab/]);

  if (!docCol || !priceCol) {
    throw new Error(
      "Could not detect Invoice No and Taxable/Rate columns in uploaded file."
    );
  }

  const payloads: Array<Record<string, unknown>> = [];
  const errors: Array<{ row: number; doc_no: string; errors: string[] }> = [];
  const warnings: string[] = [...table.warnings];
  let validCount = 0;

  for (const row of table.rows) {
    const c = row.cells;
    const docNo = (c[docCol] || "").trim();
    const sFallback = options?.fallbackSeller ?? null;

    const sellerGstin = (sgCol ? c[sgCol] : "") || (sFallback?.Gstin ?? "");
    const sellerName = (snCol ? c[snCol] : "") || (sFallback?.LglNm ?? "");
    const sellerAddr = (saCol ? c[saCol] : "") || (sFallback?.Addr1 ?? "");
    const sellerLoc = (slCol ? c[slCol] : "") || (sFallback?.Loc ?? "");
    const sellerPin = (spCol ? c[spCol] : "") || (sFallback ? String(sFallback.Pin ?? "") : "");

    // NEVER substitute dummy buyer GSTIN / PIN / address!
    const buyerGstin = bgCol ? c[bgCol] : "";
    const buyerName = bnCol ? c[bnCol] : "";
    const buyerAddr = baCol ? c[baCol] : "";
    const buyerLoc = blCol ? c[blCol] : "";
    const buyerPin = bpCol ? c[bpCol] : "";

    const rawPrice = parseCleanNumber(c[priceCol]).value;
    const rawQty = qtyCol ? parseCleanNumber(c[qtyCol]).value : 1;
    const rawRate = rateCol ? parseCleanNumber(c[rateCol]).value : 18;

    const res = buildNicEinvoiceClient({
      doc_no: docNo,
      doc_date: dtCol ? c[dtCol] : "",
      doc_type: docTypeCol && c[docTypeCol] ? c[docTypeCol] : "INV",
      sup_type: supTypeCol && c[supTypeCol] ? c[supTypeCol] : "B2B",
      allow_legacy_slab_for_notes: options?.allowLegacySlabForNotes,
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
        Stcd: buyerGstin.trim().slice(0, 2),
        Pos: buyerGstin.trim().slice(0, 2),
      },
      items: [
        {
          desc: (descCol && c[descCol]) || "B2B Goods / Services",
          hsn: (hsnCol && c[hsnCol]) || "",
          qty: rawQty,
          unit_price: rawPrice,
          discount: 0,
          gst_rate_pct: rawRate,
          uom: "NOS",
          is_service: false,
          mrp_inclusive: false,
        },
      ],
    });

    if (res.valid) {
      validCount += 1;
      payloads.push(res.nic_payload);
      for (const w of res.warnings) {
        if (warnings.length < 15) warnings.push(`Row #${row.origRowNumber}: ${w}`);
      }
    } else {
      errors.push({
        row: row.origRowNumber,
        doc_no: docNo || "(blank)",
        errors: res.errors,
      });
    }
  }

  return {
    total_source_rows: table.rows.length,
    processed_count: table.rows.length,
    valid_count: validCount,
    invalid_count: errors.length,
    errors,
    warnings,
    payloads,
  };
}

// ============================================================================
// TOOL 4: Pre-14th GSTR-2B / IMS Purchase Matcher (Zero Hidden 250-Row Cap)
// ============================================================================

export interface ImsRawRecord {
  gstin: string;
  vendor_name: string;
  inv_no: string;
  doc_type: string;
  taxable: number;
  tax: number;
  grn_verified?: boolean;
  periods_already_pending?: number;
}

export function getSampleImsData(): { pr: ImsRawRecord[]; ims: ImsRawRecord[] } {
  return {
    pr: [
      { gstin: "27AAACP3682N1ZY", vendor_name: "Kinetix Media Pvt Ltd", inv_no: "MH/2026/0045", doc_type: "INV", taxable: 210000, tax: 37800, grn_verified: true },
      { gstin: "29AAACR5055K1Z3", vendor_name: "CloudOps Infra LLP", inv_no: "KA-26-0112", doc_type: "INV", taxable: 145000, tax: 26100, grn_verified: true },
      { gstin: "07AAACM3025E1Z1", vendor_name: "Verma Industrial Pack", inv_no: "DL/26/0089", doc_type: "INV", taxable: 98000, tax: 17640, grn_verified: true },
      { gstin: "27AAACP3682N1ZY", vendor_name: "Kinetix Media Pvt Ltd", inv_no: "MH/2026/0052", doc_type: "INV", taxable: 160000, tax: 28800, grn_verified: false },
      { gstin: "29AAACR5055K1Z3", vendor_name: "CloudOps Infra LLP", inv_no: "KA-26-0124", doc_type: "INV", taxable: 84000, tax: 15120, grn_verified: true },
      { gstin: "07AAACM3025E1Z1", vendor_name: "Verma Industrial Pack", inv_no: "CRN/26/014", doc_type: "CRN", taxable: 22000, tax: 3960, grn_verified: true },
      { gstin: "24AACCM7741E1ZO", vendor_name: "Metro Packaging Gujarat", inv_no: "GJ-2026-0301", doc_type: "INV", taxable: 125000, tax: 22500, grn_verified: true },
      { gstin: "27AAACP3682N1ZY", vendor_name: "Kinetix Media Pvt Ltd", inv_no: "MH/2026/0061", doc_type: "INV", taxable: 72500, tax: 13050, grn_verified: true },
    ],
    ims: [
      { gstin: "27AAACP3682N1ZY", vendor_name: "Kinetix Media Pvt Ltd", inv_no: "mh-2026-45", doc_type: "INV", taxable: 210000, tax: 37800.4, periods_already_pending: 0 },
      { gstin: "29AAACR5055K1Z3", vendor_name: "CloudOps Infra LLP", inv_no: "KA/26/112", doc_type: "INV", taxable: 145000, tax: 26100, periods_already_pending: 0 },
      { gstin: "07AAACM3025E1Z1", vendor_name: "Verma Industrial Pack", inv_no: "DL-26-89", doc_type: "INV", taxable: 104500, tax: 18810, periods_already_pending: 0 },
      { gstin: "27AAACP3682N1ZY", vendor_name: "Kinetix Media Pvt Ltd", inv_no: "MH-2026-52", doc_type: "INV", taxable: 160000, tax: 28800, periods_already_pending: 0 },
      { gstin: "29AAACR5055K1Z3", vendor_name: "CloudOps Infra LLP", inv_no: "KA-26-124", doc_type: "INV", taxable: 84000, tax: 15120, periods_already_pending: 0 },
      { gstin: "07AAACM3025E1Z1", vendor_name: "Verma Industrial Pack", inv_no: "CRN-26-14", doc_type: "CRN", taxable: 28500, tax: 5130, periods_already_pending: 1 },
      { gstin: "27AABCU9603R1ZN", vendor_name: "Unrecorded Portal Supplier A", inv_no: "UN/26/9901", doc_type: "INV", taxable: 195000, tax: 35100, periods_already_pending: 0 },
      { gstin: "24AACCM7741E1ZX", vendor_name: "Unmatched Hardware Supplies", inv_no: "UM-2026-77", doc_type: "INV", taxable: 62000, tax: 11160, periods_already_pending: 0 },
    ],
  };
}

export function reconcileImsRecordsClient(
  purchaseRegister: ImsRawRecord[],
  imsFeed: ImsRawRecord[],
  toleranceInr = 1.0,
  extraWarnings: string[] = []
): ImsReconcileResponse {
  if (!Number.isFinite(toleranceInr) || toleranceInr < 0) {
    throw new Error("Rounding tolerance must be a finite non-negative number (e.g., 1.00).");
  }
  const tolMinor = toMinorUnits(toleranceInr);

  type Bucket = {
    gstin: string;
    vendor_name: string;
    inv_no: string;
    doc_type: string;
    taxableMinor: number;
    taxMinor: number;
    grn_verified: boolean;
    periods_already_pending: number;
    dupCount: number;
  };

  const prMap = new Map<string, Bucket>();
  for (const row of purchaseRegister) {
    const gstin = (row.gstin || "").trim().toUpperCase();
    const invNo = (row.inv_no || "").trim();
    if (!invNo) continue;
    const docType = (row.doc_type || "INV").trim().toUpperCase() || "INV";
    const normTok = normalizeInvoiceToken(invNo);
    const key = `${gstin}||${normTok}||${docType}`;
    const taxableMinor = toMinorUnits(row.taxable);
    const taxMinor = toMinorUnits(row.tax);
    const grn = parseBoolFlag(row.grn_verified, true);
    const existing = prMap.get(key);
    if (existing) {
      existing.taxableMinor += taxableMinor;
      existing.taxMinor += taxMinor;
      existing.grn_verified = existing.grn_verified && grn;
      existing.dupCount += 1;
    } else {
      prMap.set(key, {
        gstin,
        vendor_name: (row.vendor_name || "").trim(),
        inv_no: invNo,
        doc_type: docType,
        taxableMinor,
        taxMinor,
        grn_verified: grn,
        periods_already_pending: 0,
        dupCount: 1,
      });
    }
  }

  const imsMap = new Map<string, Bucket>();
  for (const row of imsFeed) {
    const gstin = (row.gstin || "").trim().toUpperCase();
    const invNo = (row.inv_no || "").trim();
    if (!invNo) continue;
    const docType = (row.doc_type || "INV").trim().toUpperCase() || "INV";
    const normTok = normalizeInvoiceToken(invNo);
    const key = `${gstin}||${normTok}||${docType}`;
    const taxableMinor = toMinorUnits(row.taxable);
    const taxMinor = toMinorUnits(row.tax);
    const periods = Math.max(0, Math.round(Number(row.periods_already_pending || 0)));
    const existing = imsMap.get(key);
    if (existing) {
      existing.taxableMinor += taxableMinor;
      existing.taxMinor += taxMinor;
      existing.periods_already_pending = Math.max(
        existing.periods_already_pending,
        periods
      );
      existing.dupCount += 1;
    } else {
      imsMap.set(key, {
        gstin,
        vendor_name: (row.vendor_name || "").trim(),
        inv_no: invNo,
        doc_type: docType,
        taxableMinor,
        taxMinor,
        grn_verified: true,
        periods_already_pending: periods,
        dupCount: 1,
      });
    }
  }

  const seenKeys = new Set<string>();
  const actions: ImsActionItem[] = [];
  let safeItcMinor = 0;
  let pendingItcMinor = 0;
  let rejectedRiskMinor = 0;
  let heldItcMinor = 0;
  const counts: Record<ImsActionType, number> = {
    ACCEPT: 0,
    KEEP_PENDING: 0,
    REJECT: 0,
    MISSING_IN_IMS_HOLD_ITC: 0,
  };

  for (const [key, imsDoc] of imsMap.entries()) {
    const [gstin, normTok, docType] = key.split("||");
    const imsTotalMinor = imsDoc.taxableMinor + imsDoc.taxMinor;
    const vendorName = imsDoc.vendor_name || gstin || "Unlisted Supplier";
    const gstinCheck = gstin ? validateGstinClient(gstin) : null;
    const gstinValid = Boolean(gstin && gstinCheck?.is_valid);
    const gstinNote = !gstin
      ? " [Missing supplier GSTIN]"
      : !gstinValid
        ? " [Offline GSTIN checksum mismatch]"
        : "";
    const dupNote = imsDoc.dupCount > 1 ? " [Aggregated repeat rows]" : "";

    const prDoc = prMap.get(key);
    if (!prDoc) {
      const action: ImsActionType = "REJECT";
      counts[action] += 1;
      rejectedRiskMinor += imsDoc.taxMinor;
      actions.push({
        invoice_no: imsDoc.inv_no,
        normalized_token: normTok,
        supplier_gstin: gstin,
        vendor_name: vendorName,
        doc_type: docType,
        action,
        pr_taxable: "0.00",
        pr_tax: "0.00",
        ims_taxable: fromMinorUnits(imsDoc.taxableMinor).toFixed(2),
        ims_tax: fromMinorUnits(imsDoc.taxMinor).toFixed(2),
        diff_inr: fromMinorUnits(imsTotalMinor).toFixed(2),
        reason: `Present in portal feed but absent from uploaded Purchase Register — verify receipt before the 14th IMS cutoff.${gstinNote}${dupNote}`,
      });
      continue;
    }

    seenKeys.add(key);
    const prTotalMinor = prDoc.taxableMinor + prDoc.taxMinor;
    const diffMinor = Math.abs(prTotalMinor - imsTotalMinor);
    const diffAmt = fromMinorUnits(diffMinor);
    const vendorFinal = prDoc.vendor_name || vendorName;
    const combinedDup =
      prDoc.dupCount > 1 || imsDoc.dupCount > 1
        ? " [Aggregated repeat rows]"
        : "";

    let action: ImsActionType;
    let reason: string;

    if (diffMinor <= tolMinor && prDoc.grn_verified && gstinValid) {
      action = "ACCEPT";
      if (docType === "CRN") {
        safeItcMinor -= Math.abs(imsDoc.taxMinor);
        reason = `Matched Credit Note within tolerance (difference ${formatMoney(diffAmt, "INR")}); ITC reversal subtracted from net matched total. Verify eligibility independently.${combinedDup}`;
      } else {
        safeItcMinor += imsDoc.taxMinor;
        reason = `Matched within ±${formatMoney(fromMinorUnits(tolMinor), "INR")} tolerance (difference ${formatMoney(diffAmt, "INR")}); confirm CGST Sec 16/17(5) eligibility before portal action.${combinedDup}`;
      }
    } else if (docType === "CRN" && imsDoc.periods_already_pending >= 1) {
      action = "REJECT";
      rejectedRiskMinor += imsDoc.taxMinor;
      const pCount = imsDoc.periods_already_pending;
      reason = `Credit Note shows a ${formatMoney(diffAmt, "INR")} difference and has been pending for ${pluralize(pCount, "return period")} (GST rules allow keeping a Credit Note pending for at most 1 period) — review with supplier or CA before portal action (rejecting a Credit Note increases supplier tax liability).${gstinNote}${combinedDup}`;
    } else {
      action = "KEEP_PENDING";
      pendingItcMinor += imsDoc.taxMinor;
      if (!gstinValid) {
        reason = `Supplier GSTIN missing or fails offline Mod-36 checksum — verify GSTIN details before portal action.${gstinNote}${combinedDup}`;
      } else if (!prDoc.grn_verified) {
        reason = `Goods Receipt Note (GRN) marked pending — verify physical receipt before claiming ITC.${gstinNote}${combinedDup}`;
      } else {
        const taxableDiff = fromMinorUnits(
          Math.abs(prDoc.taxableMinor - imsDoc.taxableMinor)
        );
        const taxDiff = fromMinorUnits(Math.abs(prDoc.taxMinor - imsDoc.taxMinor));
        reason = `Invoice value difference of ${formatMoney(diffAmt, "INR")} (Taxable difference ${formatMoney(taxableDiff, "INR")} + Tax difference ${formatMoney(taxDiff, "INR")}) exceeds ±${formatMoney(fromMinorUnits(tolMinor), "INR")} tolerance — reconcile with supplier.${gstinNote}${combinedDup}`;
      }
    }

    counts[action] += 1;
    actions.push({
      invoice_no: imsDoc.inv_no,
      normalized_token: normTok,
      supplier_gstin: gstin,
      vendor_name: vendorFinal,
      doc_type: docType,
      action,
      pr_taxable: fromMinorUnits(prDoc.taxableMinor).toFixed(2),
      pr_tax: fromMinorUnits(prDoc.taxMinor).toFixed(2),
      ims_taxable: fromMinorUnits(imsDoc.taxableMinor).toFixed(2),
      ims_tax: fromMinorUnits(imsDoc.taxMinor).toFixed(2),
      diff_inr: diffAmt.toFixed(2),
      reason,
    });
  }

  for (const [key, prDoc] of prMap.entries()) {
    if (seenKeys.has(key)) continue;
    const [gstin, normTok, docType] = key.split("||");
    const action: ImsActionType = "MISSING_IN_IMS_HOLD_ITC";
    counts[action] += 1;
    heldItcMinor += prDoc.taxMinor;
    const dupNote = prDoc.dupCount > 1 ? " [Aggregated repeat rows]" : "";
    actions.push({
      invoice_no: prDoc.inv_no,
      normalized_token: normTok,
      supplier_gstin: gstin,
      vendor_name: prDoc.vendor_name || gstin || "Supplier",
      doc_type: docType,
      action,
      pr_taxable: fromMinorUnits(prDoc.taxableMinor).toFixed(2),
      pr_tax: fromMinorUnits(prDoc.taxMinor).toFixed(2),
      ims_taxable: "0.00",
      ims_tax: "0.00",
      diff_inr: fromMinorUnits(prDoc.taxableMinor + prDoc.taxMinor).toFixed(2),
      reason: `Present in Purchase Register but missing in GSTR-2B / IMS feed — follow up on supplier GSTR-1/IFF filing.${dupNote}`,
    });
  }

  return {
    summary: {
      total_checked: actions.length,
      accept_count: counts.ACCEPT,
      pending_count: counts.KEEP_PENDING,
      reject_count: counts.REJECT,
      missing_count: counts.MISSING_IN_IMS_HOLD_ITC,
      safe_itc_inr: fromMinorUnits(safeItcMinor),
      pending_itc_inr: fromMinorUnits(pendingItcMinor),
      rejected_risk_itc_inr: fromMinorUnits(rejectedRiskMinor),
      held_itc_inr: fromMinorUnits(heldItcMinor),
      tolerance_inr: fromMinorUnits(tolMinor),
      total_pr_rows: purchaseRegister.length,
      total_ims_rows: imsFeed.length,
      truncated: false, // Zero hidden 250-row truncation!
    },
    actions,
    warnings: extraWarnings,
  };
}

function extractImsRecordsFromTable(input: {
  bytes?: Uint8Array;
  text?: string;
  filename: string;
}): { records: ImsRawRecord[]; warnings: string[] } {
  const table = parseTabularInput(input);
  const cols = table.headers;
  const gstinCol = pickColumn(cols, [/gstin/, /gst_no/, /supplier.*id/, /tax.*id/]);
  const invCol = pickColumn(cols, [
    /inv.*no/,
    /invoice.*num/,
    /bill.*no/,
    /doc.*no/,
    /voucher.*no/,
    /invoice/,
  ]);
  const vendorCol = pickColumn(cols, [
    /vendor.*name/,
    /supplier.*name/,
    /party.*name/,
    /^(?!.*gstin)(?!.*id$)(?!.*code).*(?:vendor|supplier|party)/,
    /\bname\b/,
  ]);
  const taxableCol = pickColumn(cols, [
    /taxable/,
    /base.*val/,
    /ass.*val/,
    /sub.*total/,
    /net.*amt/,
  ]);
  const taxCol = pickColumn(cols, [
    /total.*tax/,
    /tax\s*amount/,
    /tax\s*amt/,
    /gst\s*amount/,
    /gst.*amt/,
    /^tax$/,
    /itc/,
  ]);
  const cgstCol = pickColumn(cols, [/cgst/]);
  const sgstCol = pickColumn(cols, [/sgst/]);
  const igstCol = pickColumn(cols, [/igst/]);
  const docTypeCol = pickColumn(cols, [/doc.*type/, /type/]);
  const grnCol = pickColumn(cols, [/grn/, /verified/, /received/]);
  const pendingCol = pickColumn(cols, [/pending.*period/, /periods.*pending/]);

  if (!invCol) {
    throw new Error(`Could not detect an Invoice Number column in '${input.filename}'.`);
  }

  const records: ImsRawRecord[] = [];
  for (const r of table.rows) {
    const c = r.cells;
    const invNo = (c[invCol] || "").trim();
    if (!invNo) continue;
    const taxable = taxableCol ? parseCleanNumber(c[taxableCol]).value : 0;
    const tax = taxCol
      ? parseCleanNumber(c[taxCol]).value
      : (cgstCol ? parseCleanNumber(c[cgstCol]).value : 0) +
        (sgstCol ? parseCleanNumber(c[sgstCol]).value : 0) +
        (igstCol ? parseCleanNumber(c[igstCol]).value : 0);
    records.push({
      gstin: gstinCol ? (c[gstinCol] || "").trim().toUpperCase() : "",
      vendor_name: vendorCol ? (c[vendorCol] || "").trim() : "",
      inv_no: invNo,
      doc_type: docTypeCol && c[docTypeCol] ? c[docTypeCol].trim().toUpperCase() : "INV",
      taxable,
      tax,
      grn_verified: grnCol ? parseBoolFlag(c[grnCol], true) : true,
      periods_already_pending: pendingCol
        ? Math.max(0, Math.round(parseCleanNumber(c[pendingCol]).value))
        : 0,
    });
  }
  return { records, warnings: table.warnings };
}

export function reconcileImsFilesClient(
  prInput: { bytes?: Uint8Array; text?: string; filename: string },
  imsInput: { bytes?: Uint8Array; text?: string; filename: string },
  toleranceInr = 1.0
): ImsReconcileResponse {
  const prParsed = extractImsRecordsFromTable(prInput);
  const imsParsed = extractImsRecordsFromTable(imsInput);
  return reconcileImsRecordsClient(prParsed.records, imsParsed.records, toleranceInr, [
    ...prParsed.warnings,
    ...imsParsed.warnings,
  ]);
}

function imsDisplayCategory(item: ImsActionItem): string {
  switch (item.action) {
    case "ACCEPT":
      return "Matched Within Tolerance";
    case "KEEP_PENDING":
      return "Value / GRN Variance (Review)";
    case "REJECT": {
      const inBooks = Number(item.pr_taxable) !== 0 || Number(item.pr_tax) !== 0;
      if (item.doc_type === "CRN" && inBooks) {
        return "Credit Note Pending Limit";
      }
      return "In Portal Only (Not in Books)";
    }
    case "MISSING_IN_IMS_HOLD_ITC":
      return "In Books Only (Not in Portal)";
  }
}

export function buildImsXlsxBytes(result: ImsReconcileResponse): Uint8Array {
  const s = result.summary;
  return writeMacroFreeXlsx([
    {
      name: "Match Summary",
      title: "RuleFolio — GSTR-2B / IMS Purchase Match Summary",
      subtitle: `Tolerance: ±${formatMoney(s.tolerance_inr, "INR")} | Checked ${pluralize(s.total_checked, "record")} | ${RULEFOLIO_EXPORT_FOOTER}`,
      headers: ["Category", "Invoices", "Tax Amount (INR)", "Status"],
      rows: [
        ["Matched Within Tolerance", s.accept_count, s.safe_itc_inr, "MATCHED"],
        ["Value / GRN Variance (Review)", s.pending_count, s.pending_itc_inr, "REVIEW"],
        ["In Portal Only / CN Review", s.reject_count, s.rejected_risk_itc_inr, "MISSING_IN_BOOKS"],
        ["In Books Only (Not in Portal)", s.missing_count, s.held_itc_inr, "MISSING_IN_PORTAL"],
      ],
      statusCol: 3,
    },
    {
      name: "Invoice Match Sheet",
      title: "Invoice-Level GSTR-2B / IMS Comparison Register",
      subtitle: "Diagnostic draft only — verify every decision independently with your CA before acting on gst.gov.in.",
      headers: [
        "Invoice No",
        "Supplier GSTIN",
        "Supplier Name",
        "Doc Type",
        "Match Category",
        "Books Taxable",
        "Books Tax",
        "Portal Taxable",
        "Portal Tax",
        "Diff (INR)",
        "Notes",
      ],
      rows: result.actions.map((a) => [
        a.invoice_no,
        a.supplier_gstin,
        a.vendor_name,
        a.doc_type,
        imsDisplayCategory(a),
        Number(a.pr_taxable),
        Number(a.pr_tax),
        Number(a.ims_taxable),
        Number(a.ims_tax),
        Number(a.diff_inr),
        a.reason,
      ]),
      statusCol: 4,
    },
  ]);
}

export function buildImsCsv(result: ImsReconcileResponse): string {
  return buildSafeCsv(
    [
      "Invoice No",
      "Supplier GSTIN",
      "Supplier Name",
      "Doc Type",
      "Match Category",
      "Books Taxable",
      "Books Tax",
      "Portal Taxable",
      "Portal Tax",
      "Diff (INR)",
      "Notes",
    ],
    result.actions.map((a) => [
      a.invoice_no,
      a.supplier_gstin,
      a.vendor_name,
      a.doc_type,
      imsDisplayCategory(a),
      a.pr_taxable,
      a.pr_tax,
      a.ims_taxable,
      a.ims_tax,
      a.diff_inr,
      a.reason,
    ])
  );
}

// ============================================================================
// TOOL 5: Double-Entry Trial Balance & Voucher Checker
// ============================================================================

export interface TrialBalanceRowInput {
  row_number?: number;
  voucher_no?: string;
  date?: string;
  account?: string;
  party_id?: string;
  debit: number;
  credit: number;
}

const NON_PARTY_TAX_OR_STATUTORY_RE =
  /\b(?:gst|cgst|sgst|igst|ugst|cess|tds|tcs|vat|tax|taxes|duty|duties|pf|epf|esi|pt|profession\s*tax|salary|wages|payroll|rent|electricity|audit\s*fee|provision|interest)\b/i;

const CONTROL_AR_AP_RE =
  /(?:sundry\s+debtor|sundry\s+creditor|accounts?\s+receivable|accounts?\s+payable|trade\s+receivable|trade\s+payable|\bdebtors?\b|\bcreditors?\b|\bar\s+control\b|\bap\s+control\b)/i;

function formatEngineAmount(
  amount: number,
  currency: "INR" | "USD" | "EUR" | "GBP" | null = "INR"
): string {
  if (currency) return formatMoney(amount, currency);
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getSampleTrialBalanceRows(): TrialBalanceRowInput[] {
  return [
    { row_number: 2, voucher_no: "JV-1001", date: "2026-11-01", account: "HDFC Bank Current A/c", party_id: "", debit: 450000, credit: 0 },
    { row_number: 3, voucher_no: "JV-1001", date: "2026-11-01", account: "Sales Revenue - Domestic", party_id: "", debit: 0, credit: 450000 },
    { row_number: 4, voucher_no: "JV-1002", date: "2026-11-04", account: "Sundry Debtors (AR Control)", party_id: "CUST-HORIZON", debit: 236000, credit: 0 },
    { row_number: 5, voucher_no: "JV-1002", date: "2026-11-04", account: "Sales Revenue - Domestic", party_id: "", debit: 0, credit: 200000 },
    { row_number: 6, voucher_no: "JV-1002", date: "2026-11-04", account: "Output GST Payable", party_id: "", debit: 0, credit: 36000 },
    { row_number: 7, voucher_no: "JV-1003", date: "2026-11-08", account: "Office Rent Expense", party_id: "", debit: 85000, credit: 0 },
    { row_number: 8, voucher_no: "JV-1003", date: "2026-11-08", account: "HDFC Bank Current A/c", party_id: "", debit: 0, credit: 83549.5 },
    { row_number: 9, voucher_no: "JV-1004", date: "2026-11-12", account: "Accounts Receivable Control", party_id: "", debit: 118000, credit: 0 },
    { row_number: 10, voucher_no: "JV-1004", date: "2026-11-12", account: "Sales Revenue - Export", party_id: "", debit: 0, credit: 118000 },
    { row_number: 11, voucher_no: "JV-1005", date: "2026-11-16", account: "Vendor Freight Clearing", party_id: "VEND-APEX", debit: 42000, credit: 12000 },
    { row_number: 12, voucher_no: "JV-1005", date: "2026-11-16", account: "HDFC Bank Current A/c", party_id: "", debit: 0, credit: 30000 },
    { row_number: 13, voucher_no: "JV-1006", date: "2026-11-06", account: "Sundry Creditors (AP Control)", party_id: "VEND-METRO", debit: 64000, credit: 0 },
    { row_number: 14, voucher_no: "JV-1006", date: "2026-11-06", account: "HDFC Bank Current A/c", party_id: "", debit: 0, credit: 64000 },
  ];
}

function compareNaturalVoucherNo(a: string, b: string): number {
  const pa = a.toUpperCase().split(/(\d+)/).filter(Boolean);
  const pb = b.toUpperCase().split(/(\d+)/).filter(Boolean);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const sa = pa[i] ?? "";
    const sb = pb[i] ?? "";
    const na = /^\d+$/.test(sa);
    const nb = /^\d+$/.test(sb);
    if (na && nb) {
      const diff = Number(sa) - Number(sb);
      if (diff !== 0) return diff;
    } else if (na !== nb) {
      return na ? -1 : 1;
    } else {
      const cmp = sa.localeCompare(sb);
      if (cmp !== 0) return cmp;
    }
  }
  return 0;
}

export function validateTrialBalanceClient(
  rows: TrialBalanceRowInput[],
  detectedCurrency: "INR" | "USD" | "EUR" | "GBP" | null = "INR",
  extraWarnings: string[] = []
): TrialBalanceResponse {
  let totalDrMinor = 0;
  let totalCrMinor = 0;
  const voucherMap = new Map<
    string,
    { drMinor: number; crMinor: number; rows: number[]; date: string }
  >();
  const voucherOrder: Array<{ vno: string; dt: string; rowNum: number }> = [];
  const seenVouchers = new Set<string>();
  const exceptions: TrialBalanceException[] = [];

  const hasAnyVouchers = rows.some((r) => Boolean((r.voucher_no || "").trim()));

  rows.forEach((row, idx) => {
    const rowNum = row.row_number ?? idx + 2;
    const drMinor = toMinorUnits(row.debit);
    const crMinor = toMinorUnits(row.credit);
    const dr = fromMinorUnits(drMinor);
    const cr = fromMinorUnits(crMinor);
    const acct = (row.account || "").trim();
    const vno = (row.voucher_no || "").trim();
    const party = (row.party_id || "").trim();
    const dt = row.date ? normalizeIndianDateIso(row.date, false) ?? "" : "";

    totalDrMinor += drMinor;
    totalCrMinor += crMinor;

    if (drMinor < 0 || crMinor < 0) {
      exceptions.push({
        row_number: rowNum,
        severity: "high",
        category: "negative_debit_credit",
        title: `Negative Debit/Credit on Row #${rowNum}`,
        detail: `Account '${acct || "Unknown"}' carries negative Debit (${formatEngineAmount(dr, detectedCurrency)}) or Credit (${formatEngineAmount(cr, detectedCurrency)}); post a reversing entry instead of negative figures.`,
        amount_impact: Math.max(Math.abs(dr), Math.abs(cr)),
      });
    }

    if (hasAnyVouchers && drMinor > 0 && crMinor > 0) {
      exceptions.push({
        row_number: rowNum,
        severity: "high",
        category: "single_leg_violation",
        title: `Both Debit & Credit on Row #${rowNum}`,
        detail: `Account '${acct || "Unknown"}' carries Debit ${formatEngineAmount(dr, detectedCurrency)} and Credit ${formatEngineAmount(cr, detectedCurrency)} on one line; double-entry journals expect separate debit and credit legs.`,
        amount_impact: Math.min(dr, cr),
      });
    }

    if (
      hasAnyVouchers &&
      acct &&
      CONTROL_AR_AP_RE.test(acct) &&
      !NON_PARTY_TAX_OR_STATUTORY_RE.test(acct) &&
      !party
    ) {
      exceptions.push({
        row_number: rowNum,
        severity: "medium",
        category: "missing_party_id",
        title: `Missing Party Reference on Control Account (${acct})`,
        detail: `Row #${rowNum} posts ${formatEngineAmount(Math.max(dr, cr), detectedCurrency)} to AR/AP control ledger '${acct}' without a customer or vendor party ID.`,
        amount_impact: Math.max(dr, cr),
      });
    }

    if (vno) {
      let bucket = voucherMap.get(vno);
      if (!bucket) {
        bucket = { drMinor: 0, crMinor: 0, rows: [], date: dt };
        voucherMap.set(vno, bucket);
      }
      bucket.drMinor += drMinor;
      bucket.crMinor += crMinor;
      bucket.rows.push(rowNum);
      if (!seenVouchers.has(vno) && dt) {
        seenVouchers.add(vno);
        voucherOrder.push({ vno, dt, rowNum });
      }
    }
  });

  let unbalancedVouchers = 0;
  for (const [vno, info] of voucherMap.entries()) {
    const diffMinor = Math.abs(info.drMinor - info.crMinor);
    if (diffMinor > 0) {
      unbalancedVouchers += 1;
      const diff = fromMinorUnits(diffMinor);
      exceptions.push({
        row_number: info.rows[0],
        severity: "high",
        category: "unbalanced_voucher",
        title: `Unbalanced Voucher ${vno}`,
        detail: `Debits (${formatEngineAmount(fromMinorUnits(info.drMinor), detectedCurrency)}) do not equal Credits (${formatEngineAmount(fromMinorUnits(info.crMinor), detectedCurrency)}) across ${info.rows.length === 1 ? "row" : "rows"} ${info.rows.join(", ")}; variance ${formatEngineAmount(diff, detectedCurrency)}.`,
        amount_impact: diff,
      });
    }
  }

  // Chronological voucher-number sequence check (natural numeric order!)
  voucherOrder.sort((a, b) => compareNaturalVoucherNo(a.vno, b.vno));
  let maxDtSeen = "";
  let prevVno = "";
  for (const item of voucherOrder) {
    if (maxDtSeen && item.dt < maxDtSeen) {
      exceptions.push({
        row_number: item.rowNum,
        severity: "medium",
        category: "sequence_backdate",
        title: `Earlier Date on Higher Voucher ${item.vno}`,
        detail: `Voucher ${item.vno} is dated ${item.dt}, earlier than preceding voucher ${prevVno} (${maxDtSeen}) — verify posting sequence and approvals.`,
        amount_impact: 0,
      });
    } else {
      maxDtSeen = item.dt;
      prevVno = item.vno;
    }
  }

  exceptions.sort((a, b) => {
    if (a.row_number !== b.row_number) return a.row_number - b.row_number;
    if (a.severity !== b.severity) return a.severity === "high" ? -1 : 1;
    return a.category.localeCompare(b.category);
  });

  const imbalanceMinor = Math.abs(totalDrMinor - totalCrMinor);
  const isBalanced = imbalanceMinor === 0;
  let penalty = isBalanced ? 0 : 30;
  for (const ex of exceptions) {
    penalty += ex.severity === "high" ? 14 : 8;
  }
  const integrityScore = Math.max(10, 100 - Math.min(90, penalty));

  return {
    summary: {
      mode: voucherMap.size > 0 ? "journal_register" : "summary_only",
      rows_checked: rows.length,
      vouchers_checked: voucherMap.size,
      total_debit: fromMinorUnits(totalDrMinor),
      total_credit: fromMinorUnits(totalCrMinor),
      net_imbalance: fromMinorUnits(imbalanceMinor),
      is_balanced: isBalanced,
      unbalanced_vouchers: unbalancedVouchers,
      exception_count: exceptions.length,
      integrity_score: integrityScore,
      total_source_rows: rows.length,
      detected_currency: detectedCurrency,
    },
    exceptions,
    warnings: extraWarnings,
  };
}

export function validateTrialBalanceFileClient(input: {
  bytes?: Uint8Array;
  text?: string;
  filename: string;
}): TrialBalanceResponse {
  const table = parseTabularInput(input);
  const cols = table.headers;
  const drCol = pickColumn(cols, [/^debit/, /\bdr\b/, /debit.*amt/]);
  const crCol = pickColumn(cols, [/^credit/, /\bcr\b/, /credit.*amt/]);
  const balCol =
    !drCol || !crCol
      ? pickColumn(cols, [/closing.*bal/, /net.*bal/, /\bbalance\b/, /\bclosing\b/, /\bamount\b/])
      : null;
  const acctCol = pickColumn(cols, [/account/, /ledger/, /particular/, /head/]);
  const vnoCol = pickColumn(cols, [/voucher/, /je.*id/, /journal/, /entry.*no/, /\bref\b/]);
  const dtCol = pickColumn(cols, [/date/, /\bdt\b/]);
  const partyCol = pickColumn(cols, [/party/, /customer/, /vendor/, /client/, /supplier/]);

  if ((!drCol || !crCol) && !balCol) {
    throw new Error("Could not detect Debit and Credit columns in this spreadsheet.");
  }

  const rows: TrialBalanceRowInput[] = table.rows.map((r, i) => {
    let debit = 0;
    let credit = 0;
    if (drCol && crCol) {
      debit = parseCleanNumber(r.cells[drCol]).value;
      credit = parseCleanNumber(r.cells[crCol]).value;
    } else if (balCol) {
      const parsed = parseCleanNumber(r.cells[balCol]);
      if (parsed.tag === "CR") {
        credit = Math.abs(parsed.value);
      } else if (parsed.tag === "DR") {
        debit = Math.abs(parsed.value);
      } else if (parsed.value < 0) {
        credit = Math.abs(parsed.value);
      } else {
        debit = parsed.value;
      }
    }
    return {
      row_number: r.origRowNumber,
      voucher_no: vnoCol ? r.cells[vnoCol] : "",
      date: dtCol ? r.cells[dtCol] : "",
      account: acctCol ? r.cells[acctCol] : `Row ${i + 1}`,
      party_id: partyCol ? r.cells[partyCol] : "",
      debit,
      credit,
    };
  });

  return validateTrialBalanceClient(rows, table.detectedCurrency, table.warnings);
}

export function buildTrialBalanceXlsxBytes(result: TrialBalanceResponse): Uint8Array {
  const s = result.summary;
  return writeMacroFreeXlsx([
    {
      name: "Check Summary",
      title: "RuleFolio — Double-Entry Trial Balance Check Summary",
      subtitle: `Rows checked: ${s.rows_checked} | Vouchers: ${s.vouchers_checked} | Exceptions: ${s.exception_count}`,
      headers: ["Metric", "Value", "Status"],
      rows: [
        ["Total Debits", s.total_debit, s.is_balanced ? "BALANCED" : "IMBALANCE"],
        ["Total Credits", s.total_credit, s.is_balanced ? "BALANCED" : "IMBALANCE"],
        ["Exact Net Imbalance", s.net_imbalance, s.is_balanced ? "PASS" : "FAIL"],
        ["Check Score (0-100)", s.integrity_score, s.integrity_score >= 85 ? "HEALTHY" : "REVIEW"],
      ],
      statusCol: 2,
    },
    {
      name: "Ledger Exceptions",
      title: "Double-Entry & Sequence Exceptions",
      subtitle: "Mathematical diagnostic check only — not a statutory audit or MCA edit-log certification.",
      headers: ["Row #", "Severity", "Category", "Finding", "Amount Impact", "Details"],
      rows:
        result.exceptions.length > 0
          ? result.exceptions.map((e) => [
              e.row_number,
              e.severity.toUpperCase(),
              e.category,
              e.title,
              e.amount_impact,
              e.detail,
            ])
          : [[0, "OK", "none", "Zero double-entry discrepancies detected", 0, "All arithmetic checks balanced."]],
      statusCol: 1,
    },
  ]);
}

export function buildTrialBalanceCsv(result: TrialBalanceResponse): string {
  return buildSafeCsv(
    ["Row #", "Severity", "Category", "Finding", "Amount Impact", "Details"],
    result.exceptions.map((e) => [
      e.row_number,
      e.severity.toUpperCase(),
      e.category,
      e.title,
      e.amount_impact.toFixed(2),
      e.detail,
    ])
  );
}

// ============================================================================
// TOOL 6: Messy Bank / Tally Sheet Cleaner
// ============================================================================

export const SAMPLE_MESSY_BANK_CSV = [
  "ABC Traders Pvt. Ltd. — Current A/C Statement Export,,,,,,",
  "Account No: XXXX8421 | Period: Nov 2026 | Generated from Bank Portal,,,,,,",
  ",,,,,,",
  "Txn Date,Narration / Party,Ref No,Amount (Dr/Cr),Closing Balance",
  '01/11/2026,"Opening Receipt — Horizon Retail",NEFT-101,"₹3,45,000.00 Cr","₹14,20,000.00 Cr"',
  '04-Nov-2026,"Office Rent — Prestige Towers",IMPS-204,"₹95,000.00 Dr","₹13,25,000.00 Cr"',
  '08/11/2026,"GST Challan PMT-06",CIN-882,"(1,18,500.00)","₹12,06,500.00 Cr"',
  '12/11/2026,"Amazon IN Marketplace Settlement",UTR-441,"₹2,84,650.50 Cr","₹14,91,150.50 Cr"',
  '15-11-2026,"Delhivery Freight Settlement",ACH-902,"₹46,200.00 Dr","₹14,44,950.50 Cr"',
  '19/11/2026,"Packaging Vendor — Metro Pack",NEFT-519,"₹72,800.00 Dr","₹13,72,150.50 Cr"',
  '24/11/2026,"Shopify Razorpay Payout",UTR-773,"₹1,96,400.00 Cr","₹15,68,550.50 Cr"',
  '28/11/2026,"Monthly Staff Payroll",SAL-1126,"₹2,40,000.00 Dr","₹13,28,550.50 Cr"',
  'Total,,,"₹2,53,550.50","₹13,28,550.50"',
].join("\n");

export function cleanMessySheetClient(input: {
  bytes?: Uint8Array;
  text?: string;
  filename: string;
}): SheetCleanResult {
  const table = parseTabularInput(input);
  const dateCols = new Set<string>();
  const numCols = new Set<string>();
  const drCrSignedCols = new Set<string>();

  // Classify columns cleanly across sample rows
  const sampleSlice = table.rows.slice(0, 80);
  for (const h of table.headers) {
    const low = h.toLowerCase();
    const vals = sampleSlice.map((r) => r.cells[h]).filter((v) => v !== "");
    if (vals.length === 0) continue;

    const dateHits = vals.filter((v) => normalizeIndianDateIso(v, false) !== null).length;
    if (dateHits / vals.length >= 0.7 || (/date|\bdt\b/.test(low) && dateHits > 0)) {
      dateCols.add(h);
      continue;
    }

    // Never treat IDs, GSTINs, HSNs, or phone numbers as currency numbers
    if (/gstin|pan|hsn|sac|pin|phone|mobile|ref|invoice|voucher|id$|no$/i.test(low)) {
      continue;
    }

    const parsedVals = vals.map((v) => parseCleanNumber(v));
    const numHits = parsedVals.filter((p) => p.valid).length;
    if (numHits / vals.length >= 0.7) {
      numCols.add(h);
      const hasDr = parsedVals.some((p) => p.tag === "DR");
      const hasCr = parsedVals.some((p) => p.tag === "CR");
      if (hasDr && hasCr && !/balance/.test(low)) {
        drCrSignedCols.add(h);
      }
    }
  }

  let datesNormalized = 0;
  let amountsNormalized = 0;

  const outHeaders = ["Original Row #", ...table.headers];
  const cleanedRows: Array<Array<string | number>> = [];

  for (const row of table.rows) {
    const outRow: Array<string | number> = [row.origRowNumber];
    for (const h of table.headers) {
      const raw = row.cells[h] ?? "";
      if (dateCols.has(h)) {
        const iso = normalizeIndianDateIso(raw, false);
        if (iso) {
          if (iso !== raw) datesNormalized += 1;
          outRow.push(iso);
        } else {
          outRow.push(raw);
        }
      } else if (numCols.has(h)) {
        const parsed = parseCleanNumber(raw, {
          interpretDrNegative: drCrSignedCols.has(h),
        });
        if (parsed.valid) {
          const rounded = roundHalfUp2(parsed.value);
          if (String(rounded) !== raw) amountsNormalized += 1;
          outRow.push(rounded);
        } else {
          outRow.push(raw);
        }
      } else {
        outRow.push(raw);
      }
    }
    cleanedRows.push(outRow);
  }

  return {
    filename: input.filename,
    headers: outHeaders,
    rows: cleanedRows,
    previewRows: cleanedRows.slice(0, 60),
    rowsCleaned: cleanedRows.length,
    columns: table.headers.length,
    preambleRowsStripped: table.preambleRowsStripped,
    summaryRowsSkipped: table.summaryRowsSkipped,
    datesNormalized,
    amountsNormalized,
    detectedCurrency: table.detectedCurrency,
    warnings: table.warnings,
  };
}

export function buildCleanedSheetXlsxBytes(result: SheetCleanResult): Uint8Array {
  return writeMacroFreeXlsx([
    {
      name: "Cleaned Data",
      title: `RuleFolio — Cleaned Sheet (${result.filename})`,
      subtitle: `Cleaned ${pluralize(result.rowsCleaned, "row")} · Stripped ${pluralize(result.preambleRowsStripped, "preamble row")} · Normalized ${pluralize(result.datesNormalized, "date")} & ${pluralize(result.amountsNormalized, "amount")}`,
      headers: result.headers,
      rows: result.rows,
    },
  ]);
}

export function buildCleanedSheetCsv(result: SheetCleanResult): string {
  return buildSafeCsv(result.headers, result.rows, true);
}

// ============================================================================
// TOOL 7: XML Voucher Exporter (TallyPrime-Compatible)
// ============================================================================

export interface TallyVoucherInputRow {
  date: string;
  voucher_no: string;
  party: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
}

export function getSampleTallyRows(): TallyVoucherInputRow[] {
  return [
    { date: "2026-12-01", voucher_no: "SAL-26-101", party: "Horizon Retail LLP", taxable: 125000, cgst: 11250, sgst: 11250, igst: 0 },
    { date: "2026-12-03", voucher_no: "SAL-26-102", party: "Kinetix Media Pvt Ltd", taxable: 84000, cgst: 7560, sgst: 7560, igst: 0 },
    { date: "2026-12-05", voucher_no: "SAL-26-103", party: "CloudOps Bengaluru", taxable: 190000, cgst: 0, sgst: 0, igst: 34200 },
    { date: "2026-12-07", voucher_no: "SAL-26-104", party: "Apex Freight India", taxable: 62500, cgst: 1562.5, sgst: 1562.5, igst: 0 },
    { date: "2026-12-09", voucher_no: "SAL-26-105", party: "Metro Distributors GJ", taxable: 148000, cgst: 0, sgst: 0, igst: 26640 },
    { date: "2026-12-10", voucher_no: "SAL-26-106", party: "Studio Kora Design", taxable: 96000, cgst: 8640, sgst: 8640, igst: 0 },
  ];
}

export function generateTallyXmlClient(
  rows: TallyVoucherInputRow[],
  options?: {
    companyName?: string;
    voucherType?: "Sales" | "Purchase";
    baseLedgerName?: string;
    extraWarnings?: string[];
  }
): TallyXmlResponse {
  const vtype: "Sales" | "Purchase" =
    options?.voucherType === "Purchase" ? "Purchase" : "Sales";
  const cleanCompany = (options?.companyName || "Kala Craft Goods Pvt. Ltd.").trim();
  const baseLedger = (
    options?.baseLedgerName?.trim() ||
    (vtype === "Purchase" ? "Purchase Accounts" : "Sales Accounts")
  ).trim();
  const taxPrefix = vtype === "Purchase" ? "Input" : "Output";

  let totalTaxableMinor = 0;
  let totalTaxMinor = 0;
  let grandTotalMinor = 0;
  let balancedCount = 0;
  let skippedNegativeCount = 0;
  const warnings: string[] = [...(options?.extraWarnings ?? [])];
  const previewVouchers: TallyVoucherPreview[] = [];
  const voucherXmlBlocks: string[] = [];

  rows.forEach((row, idx) => {
    const vno = (row.voucher_no || `${vtype.slice(0, 3).toUpperCase()}-${String(idx + 1).padStart(3, "0")}`).trim();
    const party = (row.party || `Party ${idx + 1}`).trim();
    const dateIso = normalizeIndianDateIso(row.date, false) ?? "2026-12-01";
    const tallyDate = dateIso.replace(/-/g, "");

    const taxableMinor = toMinorUnits(row.taxable);
    const cgstMinor = toMinorUnits(row.cgst);
    const sgstMinor = toMinorUnits(row.sgst);
    const igstMinor = toMinorUnits(row.igst);

    if (taxableMinor < 0 || cgstMinor < 0 || sgstMinor < 0 || igstMinor < 0) {
      skippedNegativeCount += 1;
      return;
    }

    const taxSumMinor = cgstMinor + sgstMinor + igstMinor;
    const voucherTotalMinor = taxableMinor + taxSumMinor;
    if (voucherTotalMinor <= 0) return;

    const legs: Array<{ ledger: string; isDeemedPositive: "Yes" | "No"; amtMinor: number }> =
      vtype === "Sales"
        ? [
            { ledger: party, isDeemedPositive: "Yes", amtMinor: -voucherTotalMinor },
            { ledger: baseLedger, isDeemedPositive: "No", amtMinor: taxableMinor },
            { ledger: `${taxPrefix} CGST`, isDeemedPositive: "No", amtMinor: cgstMinor },
            { ledger: `${taxPrefix} SGST`, isDeemedPositive: "No", amtMinor: sgstMinor },
            { ledger: `${taxPrefix} IGST`, isDeemedPositive: "No", amtMinor: igstMinor },
          ]
        : [
            { ledger: baseLedger, isDeemedPositive: "Yes", amtMinor: -taxableMinor },
            { ledger: `${taxPrefix} CGST`, isDeemedPositive: "Yes", amtMinor: -cgstMinor },
            { ledger: `${taxPrefix} SGST`, isDeemedPositive: "Yes", amtMinor: -sgstMinor },
            { ledger: `${taxPrefix} IGST`, isDeemedPositive: "Yes", amtMinor: -igstMinor },
            { ledger: party, isDeemedPositive: "No", amtMinor: voucherTotalMinor },
          ];

    const zeroSum = legs.reduce((acc, l) => acc + l.amtMinor, 0);
    if (zeroSum !== 0) return;
    balancedCount += 1;

    const entriesXml = legs
      .filter((l) => l.amtMinor !== 0)
      .map(
        (l) =>
          [
            "            <ALLLEDGERENTRIES.LIST>",
            `              <LEDGERNAME>${escapeXml(l.ledger)}</LEDGERNAME>`,
            `              <ISDEEMEDPOSITIVE>${l.isDeemedPositive}</ISDEEMEDPOSITIVE>`,
            `              <AMOUNT>${fromMinorUnits(l.amtMinor).toFixed(2)}</AMOUNT>`,
            "            </ALLLEDGERENTRIES.LIST>",
          ].join("\n")
      )
      .join("\n");

    voucherXmlBlocks.push(
      [
        '        <TALLYMESSAGE xmlns:UDF="TallyUDF">',
        `          <VOUCHER VCHTYPE="${escapeXml(vtype)}" ACTION="Create" OBJVIEW="Accounting Voucher View">`,
        `            <DATE>${tallyDate}</DATE>`,
        `            <VOUCHERTYPENAME>${escapeXml(vtype)}</VOUCHERTYPENAME>`,
        `            <VOUCHERNUMBER>${escapeXml(vno)}</VOUCHERNUMBER>`,
        `            <PARTYLEDGERNAME>${escapeXml(party)}</PARTYLEDGERNAME>`,
        entriesXml,
        "          </VOUCHER>",
        "        </TALLYMESSAGE>",
      ].join("\n")
    );

    totalTaxableMinor += taxableMinor;
    totalTaxMinor += taxSumMinor;
    grandTotalMinor += voucherTotalMinor;
    previewVouchers.push({
      voucher_no: vno,
      date: dateIso,
      party,
      taxable: fromMinorUnits(taxableMinor),
      tax: fromMinorUnits(taxSumMinor),
      total: fromMinorUnits(voucherTotalMinor),
      balanced: true,
    });
  });

  if (skippedNegativeCount > 0) {
    warnings.push(
      `Skipped ${pluralize(skippedNegativeCount, "negative or credit-note row")}; export Credit or Debit Notes separately instead of positive ${vtype} vouchers.`
    );
  }

  const xmlContent = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<!-- Generated Locally in RuleFolio (Diagnostic Draft — Not a Statutory Audit). Test import in a backup/dummy company first and verify CGST/SGST vs IGST ledgers independently. RuleFolio is an independent project and is not affiliated with or endorsed by Tally Solutions Pvt. Ltd. -->",
    "<ENVELOPE>",
    "  <HEADER>",
    "    <TALLYREQUEST>Import Data</TALLYREQUEST>",
    "  </HEADER>",
    "  <BODY>",
    "    <IMPORTDATA>",
    "      <REQUESTDESC>",
    "        <REPORTNAME>Vouchers</REPORTNAME>",
    "        <STATICVARIABLES>",
    `          <SVCURRENTCOMPANY>${escapeXml(cleanCompany)}</SVCURRENTCOMPANY>`,
    "        </STATICVARIABLES>",
    "      </REQUESTDESC>",
    "      <REQUESTDATA>",
    voucherXmlBlocks.join("\n"),
    "      </REQUESTDATA>",
    "    </IMPORTDATA>",
    "  </BODY>",
    "</ENVELOPE>",
  ].join("\n");

  return {
    company_name: cleanCompany,
    voucher_type: vtype,
    base_ledger_name: baseLedger,
    total_source_rows: rows.length,
    exported_count: balancedCount,
    total_taxable: fromMinorUnits(totalTaxableMinor),
    total_tax: fromMinorUnits(totalTaxMinor),
    grand_total: fromMinorUnits(grandTotalMinor),
    balanced_vouchers: balancedCount,
    preview_vouchers: previewVouchers,
    xml_content: xmlContent,
    warnings,
    skipped_negative_count: skippedNegativeCount,
  };
}

export function generateTallyXmlFromFileClient(
  input: { bytes?: Uint8Array; text?: string; filename: string },
  options?: {
    companyName?: string;
    voucherType?: "Sales" | "Purchase";
    baseLedgerName?: string;
  }
): TallyXmlResponse {
  const table = parseTabularInput(input);
  const cols = table.headers;
  const dtCol = pickColumn(cols, [/date/, /\bdt\b/]);
  const vnoCol = pickColumn(cols, [/inv.*no/, /voucher.*no/, /bill.*no/, /doc.*no/, /invoice/]);
  const partyCol = pickColumn(cols, [/party/, /customer/, /vendor/, /supplier/, /client/, /name/]);
  const taxableCol = pickColumn(cols, [/taxable/, /base/, /sub.*total/, /revenue/, /amount/, /total/]);
  const cgstCol = pickColumn(cols, [/cgst/]);
  const sgstCol = pickColumn(cols, [/sgst/]);
  const igstCol = pickColumn(cols, [/igst/]);
  const taxCol = pickColumn(cols, [/total.*tax/, /^tax$/, /gst.*amt/]);

  if (!taxableCol) {
    throw new Error("Could not detect a Taxable Value or Amount column in this file.");
  }

  const vtype = options?.voucherType === "Purchase" ? "Purchase" : "Sales";
  let usedSingleTaxAsIgst = false;

  const rows: TallyVoucherInputRow[] = table.rows.map((r, i) => {
    const c = r.cells;
    const taxable = parseCleanNumber(c[taxableCol]).value;
    const cgst = cgstCol ? parseCleanNumber(c[cgstCol]).value : 0;
    const sgst = sgstCol ? parseCleanNumber(c[sgstCol]).value : 0;
    let igst = igstCol ? parseCleanNumber(c[igstCol]).value : 0;
    if (cgst === 0 && sgst === 0 && igst === 0 && taxCol) {
      const tVal = parseCleanNumber(c[taxCol]).value;
      if (tVal !== 0) {
        igst = tVal;
        usedSingleTaxAsIgst = true;
      }
    }
    return {
      date: dtCol ? c[dtCol] : "2026-12-01",
      voucher_no:
        (vnoCol && c[vnoCol]) ||
        `${vtype.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(3, "0")}`,
      party: (partyCol && c[partyCol]) || `Party ${i + 1}`,
      taxable,
      cgst,
      sgst,
      igst,
    };
  });

  const extraWarnings = [...table.warnings];
  if (usedSingleTaxAsIgst) {
    const prefix = vtype === "Purchase" ? "Input" : "Output";
    extraWarnings.push(
      `Single '${taxCol}' column was mapped 100% to ${prefix} IGST; provide separate CGST/SGST/IGST columns for intra-state splits.`
    );
  }

  return generateTallyXmlClient(rows, {
    ...options,
    extraWarnings,
  });
}

// ============================================================================
// TOOL 8: FIFO / FEFO Perpetual Inventory Cost & Batch-Expiry Calculator
// ============================================================================

export interface StockMovementInput {
  movement_id: string;
  posting_dt: string;
  sku: string;
  warehouse?: string;
  qty_change: number;
  incoming_rate?: number | null;
  batch_no?: string | null;
  expiry_date?: string | null;
}

export function getSampleInventoryData(
  kind: "trader_fifo" | "batch_fefo"
): StockMovementInput[] {
  if (kind === "batch_fefo") {
    return [
      { movement_id: "REC-P01", posting_dt: "2026-10-01T09:00:00", sku: "AMOX-500MG", warehouse: "Central Depot", qty_change: 200, incoming_rate: 42, batch_no: "B-DEC26", expiry_date: "2026-12-28" },
      { movement_id: "REC-P02", posting_dt: "2026-10-05T11:30:00", sku: "AMOX-500MG", warehouse: "Central Depot", qty_change: 300, incoming_rate: 45.5, batch_no: "B-AUG27", expiry_date: "2027-08-15" },
      { movement_id: "REC-P03", posting_dt: "2026-10-08T10:00:00", sku: "AMOX-500MG", warehouse: "Central Depot", qty_change: 150, incoming_rate: 40, batch_no: "B-NOV26", expiry_date: "2026-11-30" },
      { movement_id: "SAL-P04", posting_dt: "2026-10-15T14:20:00", sku: "AMOX-500MG", warehouse: "Central Depot", qty_change: -260, incoming_rate: null, batch_no: null, expiry_date: null },
      { movement_id: "REC-P05", posting_dt: "2026-10-02T09:30:00", sku: "AZITH-250MG", warehouse: "Central Depot", qty_change: 120, incoming_rate: 68, batch_no: "AZ-JAN27", expiry_date: "2027-01-18" },
      { movement_id: "REC-P06", posting_dt: "2026-10-10T10:15:00", sku: "AZITH-250MG", warehouse: "Central Depot", qty_change: 180, incoming_rate: 72, batch_no: "AZ-DEC27", expiry_date: "2027-12-20" },
      { movement_id: "SAL-P07", posting_dt: "2026-10-22T16:45:00", sku: "AZITH-250MG", warehouse: "Central Depot", qty_change: -90, incoming_rate: null, batch_no: null, expiry_date: null },
    ];
  }
  return [
    { movement_id: "REC-102", posting_dt: "2026-11-10T10:00:00", sku: "SPLIT-AC-1.5T", warehouse: "Mumbai Central", qty_change: 5, incoming_rate: 30000, batch_no: "LOT-B2", expiry_date: null },
    { movement_id: "SAL-103", posting_dt: "2026-11-18T15:30:00", sku: "SPLIT-AC-1.5T", warehouse: "Mumbai Central", qty_change: -12, incoming_rate: null, batch_no: null, expiry_date: null },
    { movement_id: "REC-101-BACKDATED", posting_dt: "2026-11-02T09:15:00", sku: "SPLIT-AC-1.5T", warehouse: "Mumbai Central", qty_change: 10, incoming_rate: 28000, batch_no: "LOT-A1", expiry_date: null },
    { movement_id: "REC-201", posting_dt: "2026-11-04T11:00:00", sku: "INVERTER-2KVA", warehouse: "Mumbai Central", qty_change: 20, incoming_rate: 14500, batch_no: "INV-01", expiry_date: null },
    { movement_id: "REC-202", posting_dt: "2026-11-14T12:00:00", sku: "INVERTER-2KVA", warehouse: "Mumbai Central", qty_change: 15, incoming_rate: 15200, batch_no: "INV-02", expiry_date: null },
    { movement_id: "SAL-203", posting_dt: "2026-11-25T17:10:00", sku: "INVERTER-2KVA", warehouse: "Mumbai Central", qty_change: -24, incoming_rate: null, batch_no: null, expiry_date: null },
  ];
}

export function runInventoryValuationClient(
  movements: StockMovementInput[],
  method: "FIFO" | "FEFO" = "FIFO",
  referenceDateIso?: string,
  extraWarnings: string[] = []
): FifoValuationResponse {
  const useFefo = method === "FEFO";
  const parsed = movements
    .map((m, idx) => {
      const sku = (m.sku || "").trim();
      const qty = Number(m.qty_change);
      if (!sku || !Number.isFinite(qty) || qty === 0) return null;
      const wh = (m.warehouse || "Main Warehouse").trim() || "Main Warehouse";
      const fallbackDt = `2026-11-${String(Math.min(28, idx + 1)).padStart(2, "0")}T00:00:00`;
      const postingDt = normalizeIndianDateIso(m.posting_dt, true) ?? fallbackDt;
      const exp = m.expiry_date
        ? normalizeIndianDateIso(m.expiry_date, false) ?? m.expiry_date.trim()
        : null;
      const rate =
        m.incoming_rate !== null &&
        m.incoming_rate !== undefined &&
        Number.isFinite(Number(m.incoming_rate))
          ? roundHalfUp2(Number(m.incoming_rate))
          : null;
      return {
        movement_id: (m.movement_id || `MOV-${String(idx + 1).padStart(4, "0")}`).trim(),
        posting_dt: postingDt,
        sku,
        warehouse: wh,
        qty_change: qty,
        incoming_rate: rate,
        batch_no: (m.batch_no || "").trim() || null,
        expiry_date: exp,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  let backdatedCount = 0;
  let seenMaxDt = "";
  for (const m of parsed) {
    if (seenMaxDt && m.posting_dt < seenMaxDt) backdatedCount += 1;
    if (m.posting_dt > seenMaxDt) seenMaxDt = m.posting_dt;
  }

  // Strict chronological replay with intraday timestamp + receipt-before-issue ordering
  const ordered = [...parsed].sort((a, b) => {
    const dtCmp = a.posting_dt.localeCompare(b.posting_dt);
    if (dtCmp !== 0) return dtCmp;
    const dirA = a.qty_change > 0 ? 0 : 1;
    const dirB = b.qty_change > 0 ? 0 : 1;
    if (dirA !== dirB) return dirA - dirB;
    return a.movement_id.localeCompare(b.movement_id);
  });

  type Layer = {
    qty: number;
    rate: number;
    batch: string | null;
    expiry: string | null;
  };
  const queues = new Map<string, Layer[]>();
  const cogsByKey = new Map<string, number>();
  const shortfallByKey = new Map<string, number>();
  const ledger: FifoLedgerRow[] = [];
  const alerts: FifoAlert[] = [];
  let totalInwardMinor = 0;
  let totalCogsMinor = 0;

  for (const mov of ordered) {
    const key = `${mov.sku}||${mov.warehouse}`;
    let q = queues.get(key);
    if (!q) {
      q = [];
      queues.set(key, q);
    }
    if (!cogsByKey.has(key)) cogsByKey.set(key, 0);

    if (mov.qty_change > 0) {
      const rate =
        mov.incoming_rate !== null && mov.incoming_rate >= 0
          ? mov.incoming_rate
          : 0;
      if (rate === 0) {
        alerts.push({
          kind: "zero_rate",
          sku: mov.sku,
          warehouse: mov.warehouse,
          detail: `Inward receipt ${mov.movement_id} (${mov.posting_dt.slice(0, 10)}) has zero or missing unit cost for ${mov.qty_change} units.`,
          value_at_risk: 0,
        });
      }
      const valMinor = toMinorUnits(mov.qty_change * rate);
      q.push({
        qty: mov.qty_change,
        rate,
        batch: mov.batch_no,
        expiry: mov.expiry_date,
      });
      if (useFefo) {
        q.sort((a, b) =>
          (a.expiry || "9999-12-31").localeCompare(b.expiry || "9999-12-31")
        );
      }
      totalInwardMinor += valMinor;
      ledger.push({
        movement_id: mov.movement_id,
        posting_dt: mov.posting_dt,
        sku: mov.sku,
        warehouse: mov.warehouse,
        direction: "INWARD",
        qty_change: mov.qty_change,
        unit_rate: rate,
        value_impact: fromMinorUnits(valMinor),
        cogs: 0,
        batch_no: mov.batch_no,
        expiry_date: mov.expiry_date,
        status: "POSTED",
      });
    } else {
      const issueQty = Math.abs(mov.qty_change);
      const available = q.reduce((sum, l) => sum + l.qty, 0);
      if (available + 1e-9 < issueQty) {
        const shortfall = roundHalfUp2(issueQty - available);
        shortfallByKey.set(key, roundHalfUp2((shortfallByKey.get(key) ?? 0) + shortfall));
        alerts.push({
          kind: "negative_stock",
          sku: mov.sku,
          warehouse: mov.warehouse,
          detail: `${mov.movement_id} (${mov.posting_dt.slice(0, 10)}): requested ${issueQty}, only ${available} available (shortfall ${shortfall}). Blocked.`,
          value_at_risk: 0,
          shortfall_qty: shortfall,
        });
        ledger.push({
          movement_id: mov.movement_id,
          posting_dt: mov.posting_dt,
          sku: mov.sku,
          warehouse: mov.warehouse,
          direction: "OUTWARD",
          qty_change: mov.qty_change,
          unit_rate: 0,
          value_impact: 0,
          cogs: 0,
          batch_no: mov.batch_no,
          expiry_date: mov.expiry_date,
          status: "NEGATIVE_STOCK_BLOCKED",
        });
        continue;
      }

      let remaining = issueQty;
      let cogsMinor = 0;
      const issueDate = mov.posting_dt.slice(0, 10);
      while (remaining > 1e-9 && q.length > 0) {
        const layer = q[0];
        const consume = Math.min(remaining, layer.qty);
        if (layer.expiry && layer.expiry < issueDate) {
          alerts.push({
            kind: "expired",
            sku: mov.sku,
            warehouse: mov.warehouse,
            detail: `Issued ${consume} units from expired batch ${layer.batch || "N/A"} (expired ${layer.expiry}) on ${issueDate} (${mov.movement_id}).`,
            value_at_risk: roundHalfUp2(consume * layer.rate),
          });
        }
        cogsMinor += toMinorUnits(consume * layer.rate);
        layer.qty = roundHalfUp2(layer.qty - consume);
        remaining = roundHalfUp2(remaining - consume);
        if (layer.qty <= 1e-9) q.shift();
      }

      totalCogsMinor += cogsMinor;
      cogsByKey.set(key, (cogsByKey.get(key) ?? 0) + cogsMinor);
      const cogsVal = fromMinorUnits(cogsMinor);
      const avgIssueRate = issueQty > 0 ? roundHalfUp2(cogsVal / issueQty) : 0;

      ledger.push({
        movement_id: mov.movement_id,
        posting_dt: mov.posting_dt,
        sku: mov.sku,
        warehouse: mov.warehouse,
        direction: "OUTWARD",
        qty_change: mov.qty_change,
        unit_rate: avgIssueRate,
        value_impact: -cogsVal,
        cogs: cogsVal,
        batch_no: mov.batch_no,
        expiry_date: mov.expiry_date,
        status: "POSTED",
      });
    }
  }

  const refIso = referenceDateIso
    ? normalizeIndianDateIso(referenceDateIso, false) ?? todayIsoUtc()
    : todayIsoUtc();
  const nearCutoff = addDaysUtcIso(refIso, 60);

  const skuSummary: FifoSkuSummary[] = [];
  let totalClosingMinor = 0;
  let nearExpiryCount = 0;

  const sortedKeys = Array.from(queues.keys()).sort();
  for (const key of sortedKeys) {
    const [sku, warehouse] = key.split("||");
    const q = queues.get(key) ?? [];
    const closingQty = roundHalfUp2(q.reduce((sum, l) => sum + l.qty, 0));
    const closingMinor = q.reduce((sum, l) => sum + toMinorUnits(l.qty * l.rate), 0);
    totalClosingMinor += closingMinor;
    const closingVal = fromMinorUnits(closingMinor);
    const wac = closingQty > 0 ? roundHalfUp2(closingVal / closingQty) : 0;
    const expiries = q
      .map((l) => l.expiry)
      .filter((e): e is string => Boolean(e))
      .sort();

    for (const layer of q) {
      if (layer.expiry && layer.qty > 0) {
        const layerVal = roundHalfUp2(layer.qty * layer.rate);
        if (layer.expiry < refIso) {
          nearExpiryCount += 1;
          alerts.push({
            kind: "expired",
            sku,
            warehouse,
            detail: `Batch ${layer.batch || "N/A"} (${layer.qty} units) expired on ${layer.expiry}.`,
            value_at_risk: layerVal,
          });
        } else if (layer.expiry <= nearCutoff) {
          nearExpiryCount += 1;
          alerts.push({
            kind: "near_expiry",
            sku,
            warehouse,
            detail: `Batch ${layer.batch || "N/A"} (${layer.qty} units) expires on ${layer.expiry} (within 60 days).`,
            value_at_risk: layerVal,
          });
        }
      }
    }

    skuSummary.push({
      sku,
      warehouse,
      closing_qty: closingQty,
      closing_value: closingVal,
      weighted_avg_cost: wac,
      total_cogs: fromMinorUnits(cogsByKey.get(key) ?? 0),
      layers_count: q.length,
      earliest_expiry: expiries[0] ?? null,
      shortfall_qty: shortfallByKey.get(key) ?? 0,
    });
  }

  return {
    summary: {
      method: useFefo ? "FEFO" : "FIFO",
      movements_processed: ordered.length,
      sku_count: skuSummary.length,
      total_inward_value: fromMinorUnits(totalInwardMinor),
      total_cogs: fromMinorUnits(totalCogsMinor),
      total_closing_value: fromMinorUnits(totalClosingMinor),
      negative_stock_alerts: alerts.filter((a) => a.kind === "negative_stock").length,
      near_expiry_batches: nearExpiryCount,
      backdated_replayed_count: backdatedCount,
      total_source_rows: movements.length,
      truncated: false,
    },
    sku_summary: skuSummary,
    ledger,
    alerts,
    warnings: extraWarnings,
  };
}

export function runInventoryFromFileClient(
  input: { bytes?: Uint8Array; text?: string; filename: string },
  method: "FIFO" | "FEFO" = "FIFO",
  referenceDateIso?: string
): FifoValuationResponse {
  const table = parseTabularInput(input);
  const cols = table.headers;
  const skuCol = pickColumn(cols, [/sku/, /item/, /product/, /material/]);
  const whCol = pickColumn(cols, [/warehouse/, /godown/, /location/, /store/]);
  const dtCol = pickColumn(cols, [/posting.*dt/, /date/, /time/]);
  const qtyCol = pickColumn(cols, [/qty/, /quantity/, /units/]);
  const dirCol = pickColumn(cols, [/type/, /direction/, /move/]);
  const rateCol = pickColumn(cols, [/rate/, /cost/, /price/]);
  const batchCol = pickColumn(cols, [/batch/, /lot/]);
  const expCol = pickColumn(cols, [/expir/, /exp.*dt/]);
  const idCol = pickColumn(cols, [/movement.*id/, /voucher/, /\bref\b/, /doc/]);

  if (!skuCol || !qtyCol) {
    throw new Error(
      "Could not detect required SKU/Item and Quantity columns in this stock file."
    );
  }

  const movements: StockMovementInput[] = table.rows.map((r, i) => {
    const c = r.cells;
    let qty = parseCleanNumber(c[qtyCol]).value;
    if (dirCol && qty > 0) {
      const dirTxt = (c[dirCol] || "").toLowerCase();
      if (/(sale|out|issue|dispatch|sold)/.test(dirTxt)) {
        qty = -qty;
      }
    }
    return {
      movement_id: (idCol && c[idCol]) || `MOV-${String(i + 1).padStart(4, "0")}`,
      posting_dt:
        (dtCol && c[dtCol]) ||
        `2026-11-${String(Math.min(28, i + 1)).padStart(2, "0")}T00:00:00`,
      sku: (c[skuCol] || "").trim(),
      warehouse: (whCol && c[whCol]) || "Main Warehouse",
      qty_change: qty,
      incoming_rate: rateCol && qty > 0 ? parseCleanNumber(c[rateCol]).value : null,
      batch_no: batchCol ? c[batchCol] || null : null,
      expiry_date: expCol ? c[expCol] || null : null,
    };
  });

  return runInventoryValuationClient(movements, method, referenceDateIso, table.warnings);
}

export function buildInventoryXlsxBytes(result: FifoValuationResponse): Uint8Array {
  const s = result.summary;
  return writeMacroFreeXlsx([
    {
      name: "SKU Closing Stock",
      title: `RuleFolio — ${s.method} Perpetual Inventory Valuation`,
      subtitle: `Closing Value: ₹${s.total_closing_value.toFixed(2)} | Total COGS: ₹${s.total_cogs.toFixed(2)} | Backdated Replayed: ${s.backdated_replayed_count}`,
      headers: [
        "SKU",
        "Warehouse",
        "Closing Qty",
        "Weighted Avg Cost",
        "Closing Value",
        "Total COGS",
        "Open Layers",
        "Earliest Expiry",
      ],
      rows: result.sku_summary.map((r) => [
        r.sku,
        r.warehouse,
        r.closing_qty,
        r.weighted_avg_cost,
        r.closing_value,
        r.total_cogs,
        r.layers_count,
        r.earliest_expiry || "—",
      ]),
    },
    {
      name: "Movement Trace",
      title: "Chronological Stock Movement & COGS Ledger",
      subtitle: `Method: ${s.method} | Processed ${pluralize(s.movements_processed, "movement")}`,
      headers: [
        "Movement ID",
        "Posting Time",
        "SKU",
        "Warehouse",
        "Direction",
        "Qty Change",
        "Unit Rate",
        "Value Impact",
        "COGS",
        "Batch",
        "Expiry",
        "Status",
      ],
      rows: result.ledger.map((m) => [
        m.movement_id,
        m.posting_dt,
        m.sku,
        m.warehouse,
        m.direction,
        m.qty_change,
        m.unit_rate,
        m.value_impact,
        m.cogs,
        m.batch_no || "—",
        m.expiry_date || "—",
        m.status,
      ]),
      statusCol: 11,
    },
  ]);
}

export function buildInventoryCsv(result: FifoValuationResponse): string {
  return buildSafeCsv(
    [
      "SKU",
      "Warehouse",
      "Closing Qty",
      "Weighted Avg Cost",
      "Closing Value",
      "Total COGS",
      "Open Layers",
      "Earliest Expiry",
    ],
    result.sku_summary.map((r) => [
      r.sku,
      r.warehouse,
      r.closing_qty,
      r.weighted_avg_cost.toFixed(2),
      r.closing_value.toFixed(2),
      r.total_cogs.toFixed(2),
      r.layers_count,
      r.earliest_expiry || "",
    ])
  );
}
