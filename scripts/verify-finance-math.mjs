import assert from "node:assert/strict";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  amountToWords,
  buildDynamicUpiUri,
  compute13WeekCashflow,
  computeBreakEven,
  computeDiscountReality,
  computeFreelancerRate,
  computeInvoiceTotals,
  computeMarketplacePayout,
  computeStartupRunway,
  DEFAULT_FORECAST_START_MONDAY,
  export13WeekCsv,
  exportGstinBatchCsv,
  exportMarginLabCsv,
  getCashflowPreset,
  isValidUpiVpa,
  MARKETPLACE_PRESETS,
  parseCashflowCsv,
  roundHalfUp2,
  validateGstinBatchClient,
  validateGstinClient,
} from "../src/lib/financeMath.ts";
import {
  buildCleanedSheetCsv,
  buildCleanedSheetXlsxBytes,
  buildImsCsv,
  buildImsXlsxBytes,
  buildInventoryCsv,
  buildInventoryXlsxBytes,
  buildNicEinvoiceBatchClient,
  buildNicEinvoiceClient,
  buildTrialBalanceCsv,
  buildTrialBalanceXlsxBytes,
  cleanMessySheetClient,
  generateTallyXmlClient,
  getSampleImsData,
  getSampleInventoryData,
  getSampleTallyRows,
  getSampleTrialBalanceRows,
  reconcileImsRecordsClient,
  runInventoryValuationClient,
  SAMPLE_MESSY_BANK_CSV,
  validateTrialBalanceClient,
} from "../src/lib/rulefolioEngines.ts";
import {
  buildScannerFindingsCsv,
  buildScannerXlsxBytes,
  scanSpreadsheetHealthClient,
  SMB_SCANNER_SAMPLES,
} from "../src/lib/sheetScannerEngine.ts";
import {
  buildSafeCsv,
  escapeXml,
  formatCsvCell,
  RULEFOLIO_EXPORT_FOOTER,
  sanitizeTextForSpreadsheet,
} from "../src/lib/spreadsheetSecurity.ts";
import { readXlsxWorkbook, writeMacroFreeXlsx } from "../src/lib/xlsxCodec.ts";

// 1. Commercial rounding & fixed-point arithmetic
assert.equal(roundHalfUp2(0.1 + 0.2), 0.3);
assert.equal(roundHalfUp2(100.005), 100.01);

// 2. Tool #1: GST 2.0 Reverse-MRP extraction (0-paisa drift including ₹57,500)
const mrpInv = computeInvoiceTotals(
  [{ id: "1", desc: "Item", hsn: "9982", qty: 1, unitPrice: 118, discount: 0, taxRate: 18 }],
  "inclusive",
  "intra",
  "INR"
);
assert.equal(mrpInv.totalTaxable, 100);
assert.equal(mrpInv.totalCgst, 9);
assert.equal(mrpInv.totalSgst, 9);
assert.equal(mrpInv.grandTotal, 118);

const mrp57500 = computeInvoiceTotals(
  [{ id: "2", desc: "Retainer", hsn: "9982", qty: 1, unitPrice: 57500, discount: 0, taxRate: 18 }],
  "inclusive",
  "intra",
  "INR"
);
assert.equal(mrp57500.grandTotal, 57500);
assert.equal(mrp57500.totalCgst, mrp57500.totalSgst);

for (const [rate, expectedTax] of [
  [0, 0],
  [0.25, 250],
  [1.5, 1500],
  [3, 3000],
  [5, 5000],
  [18, 18000],
  [40, 40000],
]) {
  const res = computeInvoiceTotals(
    [{ id: "s", desc: "Spec", hsn: "7102", qty: 1, unitPrice: 100000, discount: 0, taxRate: rate }],
    "exclusive",
    "inter",
    "INR"
  );
  assert.equal(res.totalTax, expectedTax, `Expected tax ${expectedTax} for rate ${rate}%`);
}

assert.equal(amountToWords(125000.5, "INR"), "Rupees One Lakh Twenty Five Thousand and Fifty Paise Only");
assert.equal(amountToWords(1420.25, "USD"), "One Thousand Four Hundred Twenty Dollars and Twenty Five Cents Only");
assert.equal(isValidUpiVpa("kalacraft@okhdfcbank"), true);
assert.equal(isValidUpiVpa("invalid-vpa"), false);
const uri = buildDynamicUpiUri("kalacraft@okhdfcbank", "Kala Craft", 118, "INV-2026-001");
assert.ok(uri.startsWith("upi://pay?pa=kalacraft%40okhdfcbank"));
assert.ok(uri.includes("am=118.00&cu=INR") && uri.includes("tr=INV-2026-001"));

// 3. Tool #3: Official Mod-36 GSTIN & State Code 96 + Batch Decoder
const validGstin = validateGstinClient("27AAACP3682N1ZY");
assert.equal(validGstin.is_valid, true);
assert.equal(validGstin.state_name, "Maharashtra");
assert.ok(/offline check only/i.test(validGstin.reason));

const badGstin = validateGstinClient("27AAACP3682N1ZZ");
assert.equal(badGstin.is_valid, false);
assert.equal(badGstin.expected_check_digit, "Y");

const state96Check = validateGstinClient("96AAACP3682N1Z0");
assert.equal(state96Check.state_code, "96");
assert.match(state96Check.state_name, /Foreign Country/i);

const batchGstin = validateGstinBatchClient(["27AAACP3682N1ZY", "27AABCU9603R1ZN", "27AABCU9603R1Z9"]);
assert.equal(batchGstin.total, 3);
assert.equal(batchGstin.valid_count, 2);
assert.equal(batchGstin.invalid_count, 1);
const batchGstinCsv = exportGstinBatchCsv(batchGstin.items);
assert.ok(batchGstinCsv.includes("RuleFolio"));

// 4. CWE-1236 Formula-Injection Defense & XML Escaping
assert.equal(sanitizeTextForSpreadsheet("=SUM(A1:A10)"), "'=SUM(A1:A10)");
assert.equal(sanitizeTextForSpreadsheet("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
assert.equal(sanitizeTextForSpreadsheet("-1+2"), "'-1+2");
assert.equal(sanitizeTextForSpreadsheet("@A1"), "'@A1");
assert.equal(sanitizeTextForSpreadsheet("\t=HYPERLINK()"), "'\t=HYPERLINK()");
assert.equal(sanitizeTextForSpreadsheet("  =1+1"), "'  =1+1");
assert.equal(sanitizeTextForSpreadsheet("-123.45"), "-123.45");
assert.equal(formatCsvCell(-450.25), "-450.25");
assert.equal(escapeXml(`A & B <C> "D" 'E'`), "A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
const safeCsv = buildSafeCsv(["Name", "Val"], [["=CMD", -99.5]], RULEFOLIO_EXPORT_FOOTER);
assert.ok(safeCsv.includes("'=CMD") && safeCsv.includes("-99.5") && safeCsv.includes("RuleFolio"));

// 5. MIT fflate Macro-Free XLSX Codec Round-Trip + Security Guards
const xlsxBytes = writeMacroFreeXlsx([
  {
    name: "Register",
    headers: ["Party", "FormulaText", "Amount"],
    rows: [
      ["Acme & Sons", "=SUM(A1:A2)", -1250.75],
      ["Beta Co", "Normal", 4500],
    ],
  },
]);
const unzippedEntries = unzipSync(xlsxBytes);
const sheetXml = strFromU8(unzippedEntries["xl/worksheets/sheet1.xml"]);
assert.ok(!sheetXml.includes("<f>") && !sheetXml.includes("<f "), "Exported XLSX must contain zero <f> formula tags");
assert.ok(sheetXml.includes("&apos;=SUM(A1:A2)"), "Exported XLSX must neutralize leading formula characters");
assert.ok(!("xl/vbaProject.bin" in unzippedEntries), "Exported XLSX must never contain vbaProject.bin");

const roundTripWb = readXlsxWorkbook(xlsxBytes);
assert.equal(roundTripWb.ignoredMacros, false);
assert.equal(roundTripWb.sheets[0].rows[1][0], "Acme & Sons");
assert.equal(roundTripWb.sheets[0].rows[1][1], "'=SUM(A1:A2)");
assert.equal(roundTripWb.sheets[0].rows[1][2], "-1250.75");

// Inject fake vbaProject.bin (.xlsm) -> must parse cleanly and flag ignoredMacros=true
const xlsmEntries = { ...unzippedEntries, "xl/vbaProject.bin": strToU8("FAKE_VBA_MACRO") };
const xlsmBytes = zipSync(xlsmEntries);
const parsedXlsm = readXlsxWorkbook(xlsmBytes);
assert.equal(parsedXlsm.ignoredMacros, true);
assert.ok(parsedXlsm.sheets[0].rows.length >= 3);
assert.ok(parsedXlsm.sheets[0].rows.at(-1)?.[0]?.includes("RuleFolio"), "Exported XLSX must include RuleFolio footer");

// Legacy BIFF8 .xls magic header rejected cleanly
const fakeBiff8 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
assert.throws(() => readXlsxWorkbook(fakeBiff8), /Legacy Excel 97-2003 \(\.xls\)/i);

// Non-XLSX ZIP rejected cleanly
const nonXlsxZip = zipSync({ "hello.txt": strToU8("just a zip") });
assert.throws(() => readXlsxWorkbook(nonXlsxZip), /worksheet|xlsx/i);

// Oversized decompressed payload rejected (ZIP-bomb guard)
const zipBomb = zipSync({
  "xl/worksheets/sheet1.xml": strToU8("x".repeat(8192)),
  "xl/workbook.xml": strToU8("<workbook/>"),
}, { level: 9 });
assert.throws(() => readXlsxWorkbook(zipBomb, 1024), /limit|size|exceed/i);

// 6. Tool #2: Draft NIC e-Invoice (INV-01 v1.1) Fail-Closed Builder
const failEinvoice = buildNicEinvoiceClient({
  doc_no: "INV/26/001",
  doc_date: "2026-10-01",
  doc_type: "INV",
  sup_type: "B2B",
  seller: { Gstin: "", LglNm: "", Addr1: "", Loc: "", Pin: "", Stcd: "" },
  buyer: { Gstin: "", LglNm: "", Addr1: "", Loc: "", Pin: "", Stcd: "" },
  items: [{ desc: "Widget", hsn: "8471", qty: 1, unit_price: 1000, discount: 0, gst_rate_pct: 18, uom: "NOS", is_service: false, mrp_inclusive: false }],
  reference_date_iso: "2026-12-12",
});
assert.equal(failEinvoice.valid, false);
assert.ok(failEinvoice.errors.length >= 6, "Must fail closed on missing legal fields");
assert.ok(failEinvoice.warnings.some((w) => /30-day IRP/i.test(w)), "Must emit 30-day IRP warning");
assert.equal(failEinvoice.nic_payload.SellerDtls.Gstin, "", "Must never substitute dummy Seller GSTIN");
assert.equal(failEinvoice.nic_payload.BuyerDtls.Gstin, "", "Must never substitute dummy Buyer GSTIN");
assert.equal(failEinvoice.nic_payload.SellerDtls.Pin, 0, "Must never substitute dummy Seller PIN");

const validCrnLegacy = buildNicEinvoiceClient({
  doc_no: "CRN/26/01",
  doc_date: "2026-12-10",
  doc_type: "CRN",
  sup_type: "B2B",
  seller: { Gstin: "27AAACP3682N1ZY", LglNm: "Seller Co", Addr1: "Plot 1", Loc: "Mumbai", Pin: "400001", Stcd: "27" },
  buyer: { Gstin: "27AABCU9603R1ZN", LglNm: "Buyer Co", Addr1: "Plot 2", Loc: "Pune", Pin: "411001", Stcd: "27" },
  items: [{ desc: "Old Slab Credit Note", hsn: "8471", qty: 1, unit_price: 1000, discount: 0, gst_rate_pct: 12, uom: "NOS", is_service: false, mrp_inclusive: false }],
  allow_legacy_slab_for_notes: true,
  reference_date_iso: "2026-12-12",
});
assert.equal(validCrnLegacy.valid, true);
assert.equal(validCrnLegacy.summary.grand_total, 1120);

const batchEinvoice = buildNicEinvoiceBatchClient(
  {
    filename: "batch.csv",
    text: "InvoiceNo,Date,BuyerGSTIN,BuyerName,BuyerAddr,BuyerLoc,BuyerPin,Item,HSN,Qty,Rate,GSTRate\nINV-1,2026-12-10,,Missing GSTIN Buyer,Addr,Mumbai,400001,Goods,8471,1,1000,18",
  },
  {
    fallbackSeller: { Gstin: "27AAACP3682N1ZY", LglNm: "Seller Co", Addr1: "Plot 1", Loc: "Mumbai", Pin: "400001", Stcd: "27" },
  }
);
assert.equal(batchEinvoice.valid_count, 0);
assert.equal(batchEinvoice.invalid_count, 1);

// 7. Tool #4: Pre-14th GSTR-2B / IMS Purchase Matcher (400-row no-cap + CRN reversal + neutral copy)
const { pr: samplePr, ims: sampleIms } = getSampleImsData();
const sampleImsRes = reconcileImsRecordsClient(samplePr, sampleIms, 1.0);
assert.equal(sampleImsRes.summary.truncated, false);
assert.ok(sampleImsRes.actions.every((a) => !/bogus/i.test(a.reason)), "IMS reasons must use neutral non-defamatory copy");
assert.ok(buildImsXlsxBytes(sampleImsRes).length > 500);
assert.ok(buildImsCsv(sampleImsRes).includes("RuleFolio"));

const bigPr = [];
const bigIms = [];
for (let i = 1; i <= 400; i += 1) {
  const rec = {
    inv_no: `INV-26-${String(i).padStart(4, "0")}`,
    gstin: "27AAACP3682N1ZY",
    vendor_name: "Supplier",
    doc_type: i === 400 ? "CRN" : "INV",
    taxable: i === 400 ? 500 : 1000,
    tax: i === 400 ? 90 : 180,
  };
  bigPr.push(rec);
  bigIms.push(rec);
}
const bigImsRes = reconcileImsRecordsClient(bigPr, bigIms, 1.0);
assert.equal(bigImsRes.summary.total_checked, 400);
assert.equal(bigImsRes.summary.truncated, false);
assert.equal(bigImsRes.summary.accept_count, 400);
// 399 invoices * 180 - 1 CRN * 90 = 71820 - 90 = 71730
assert.equal(bigImsRes.summary.safe_itc_inr, 71730);

// 8. Tool #5: Double-Entry Trial Balance & Natural Voucher-Order Backdate
const tbRes = validateTrialBalanceClient(getSampleTrialBalanceRows(), "INR");
assert.equal(tbRes.summary.mode, "journal_register");
assert.ok(tbRes.summary.unbalanced_vouchers >= 1);
assert.ok(buildTrialBalanceXlsxBytes(tbRes).length > 500);
assert.ok(buildTrialBalanceCsv(tbRes).includes("RuleFolio"));

const naturalOrderTb = validateTrialBalanceClient(
  [
    { voucher_no: "JV-2", date: "2026-10-10", account: "Cash", debit: 100, credit: 0 },
    { voucher_no: "JV-2", date: "2026-10-10", account: "Sales", debit: 0, credit: 100 },
    { voucher_no: "JV-10", date: "2026-10-08", account: "Cash", debit: 200, credit: 0 },
    { voucher_no: "JV-10", date: "2026-10-08", account: "Sales", debit: 0, credit: 200 },
  ],
  "INR"
);
assert.ok(
  naturalOrderTb.exceptions.some((e) => e.category === "sequence_backdate"),
  "JV-10 dated earlier than JV-2 must be flagged under natural numeric voucher ordering"
);

// 9. Tool #6: Messy Bank / Tally Sheet Cleaner
const cleaned = cleanMessySheetClient({ text: SAMPLE_MESSY_BANK_CSV, filename: "bank.csv" });
assert.ok(cleaned.preambleRowsStripped >= 2);
assert.ok(cleaned.summaryRowsSkipped >= 1);
assert.ok(cleaned.datesNormalized >= 1);
assert.ok(cleaned.amountsNormalized >= 1);
assert.ok(buildCleanedSheetXlsxBytes(cleaned).length > 500);
assert.ok(buildCleanedSheetCsv(cleaned).includes("RuleFolio"));

// 10. Tool #7: TallyPrime-Compatible XML Exporter
const xmlRes = generateTallyXmlClient(
  [
    { voucher_no: "INV/1", date: "2026-11-01", party: `A & B <Traders> "Prime"`, taxable: 1000, tax: 180 },
    { voucher_no: "INV/2", date: "2026-11-02", party: "Negative Return", taxable: -500, tax: -90 },
  ],
  { companyName: "My & Co", voucherType: "Sales", baseLedgerName: "" }
);
assert.equal(xmlRes.exported_count, 1);
assert.equal(xmlRes.skipped_negative_count, 1);
assert.equal(xmlRes.balanced_vouchers, 1);
assert.ok(xmlRes.xml_content.includes("A &amp; B &lt;Traders&gt; &quot;Prime&quot;"));
assert.ok(xmlRes.xml_content.includes("not affiliated with or endorsed by Tally Solutions Pvt. Ltd."));
assert.ok(generateTallyXmlClient(getSampleTallyRows(), { companyName: "Demo", voucherType: "Purchase", baseLedgerName: "" }).exported_count > 0);

// 11. Tool #8: FIFO / FEFO Inventory Cost & Batch-Expiry
const fifoRes = runInventoryValuationClient(getSampleInventoryData("trader_fifo"), "FIFO", "2026-11-30");
assert.equal(fifoRes.summary.method, "FIFO");
assert.ok(fifoRes.summary.backdated_replayed_count >= 1);
assert.ok(buildInventoryXlsxBytes(fifoRes).length > 500);
assert.ok(buildInventoryCsv(fifoRes).includes("RuleFolio"));

const fefoRes = runInventoryValuationClient(getSampleInventoryData("batch_fefo"), "FEFO", "2026-11-15");
assert.equal(fefoRes.summary.method, "FEFO");
assert.ok(fefoRes.summary.near_expiry_batches >= 1);

const intradayFifo = runInventoryValuationClient(
  [
    { movement_id: "OUT-PM", posting_dt: "2026-11-10T16:00:00", sku: "SKU-1", qty_change: -5 },
    { movement_id: "IN-AM", posting_dt: "2026-11-10T09:00:00", sku: "SKU-1", qty_change: 10, incoming_rate: 100 },
  ],
  "FIFO",
  "2026-11-12"
);
assert.equal(intradayFifo.summary.negative_stock_alerts, 0, "Intraday timestamps must sort morning receipt before afternoon issue");
assert.equal(intradayFifo.summary.total_cogs, 500);

// 12. Tool #9 & Tool #10: Margin Lab & 13-Week Cash Calendar
const disc = computeDiscountReality({ sellPrice: 2000, unitCost: 1100, platformFeePct: 10, discountPct: 15 });
assert.equal(disc.baseProfit, 700);
assert.equal(disc.discProfit, 430);
const be = computeBreakEven({ fixedCosts: 200000, sellPrice: 1000, variableCost: 600, targetProfit: 100000 });
assert.equal(be.breakEvenUnits, 500);
assert.equal(be.targetProfitUnits, 750);
const amazon = MARKETPLACE_PRESETS[0];
const mkt = computeMarketplacePayout({ sellPrice: 1500, unitCost: 650, ...amazon });
assert.equal(mkt.commissionAmt, 210);
assert.ok(exportMarginLabCsv("Marketplace Payout", "INR", [{ metric: "Net Profit", value: String(mkt.trueNetProfitPerOrder) }]).includes("RuleFolio"));
const fl = computeFreelancerRate({ targetAnnualNet: 1800000, monthlyOverhead: 20000, billableWeeksPerYear: 44, billableHoursPerWeek: 25, taxReservePct: 25 });
assert.equal(fl.annualBillableHours, 1100);
const finiteRunway = computeStartupRunway({ cashOnHand: 2000000, monthlyRevenue: 300000, monthlyGrowthPct: 0, monthlyBurn: 700000 });
assert.equal(finiteRunway.runwayMonths, 5);

const crunch = getCashflowPreset("crunch", DEFAULT_FORECAST_START_MONDAY);
const crunchRes = compute13WeekCashflow(crunch.openingCash, DEFAULT_FORECAST_START_MONDAY, crunch.receivables, crunch.payables, crunch.weeklyOverhead);
assert.equal(crunchRes.weeks.length, 13);
assert.ok(crunchRes.firstDeficitWeek !== null);
const parsedCf = parseCashflowCsv("type,party,amount,date,probability\nAR,Acme,200000,15/12/2026,80\nAP,Rent,50000,18-12-2026,100", DEFAULT_FORECAST_START_MONDAY);
assert.equal(parsedCf.receivables[0].dateIso, "2026-12-15");
assert.equal(parsedCf.payables[0].dateIso, "2026-12-18");
assert.ok(export13WeekCsv(crunchRes.weeks, "INR").includes("RuleFolio"));

// 13. Tool #11: On-Device Spreadsheet Health Scanner (3 SMB datasets, 7 pure-math checks)
const d2cSample = SMB_SCANNER_SAMPLES.find((s) => s.id === "d2c_payouts");
const bankSample = SMB_SCANNER_SAMPLES.find((s) => s.id === "smb_bank");
const gstSample = SMB_SCANNER_SAMPLES.find((s) => s.id === "gst_purchases");
assert.ok(d2cSample && bankSample && gstSample);

const d2cScan = scanSpreadsheetHealthClient({ text: d2cSample.csvText, filename: d2cSample.filename, sampleId: d2cSample.id });
assert.ok(d2cScan.flags.some((f) => f.category === "duplicate_rows"), "D2C sample must catch duplicate payouts");
assert.ok(d2cScan.flags.some((f) => f.category === "negative_margin"), "D2C sample must catch negative margin SKUs");
assert.ok(d2cScan.flags.some((f) => f.category === "discount_outlier"), "D2C sample must catch discount outliers");
assert.ok(d2cScan.pareto.items.length > 0);
assert.ok(buildScannerXlsxBytes(d2cScan).length > 500);
assert.ok(buildScannerFindingsCsv(d2cScan).includes("RuleFolio"));

const bankScan = scanSpreadsheetHealthClient({ text: bankSample.csvText, filename: bankSample.filename, sampleId: bankSample.id });
assert.ok(bankScan.flags.some((f) => f.category === "balance_discontinuity"), "SMB bank sample must catch running-balance discontinuity");
assert.ok(bankScan.flags.every((f) => !/tamper|fraud|evasion/i.test(`${f.title} ${f.detail}`)), "Scanner copy must stay BNS-safe and neutral");

const gstScan = scanSpreadsheetHealthClient({ text: gstSample.csvText, filename: gstSample.filename, sampleId: gstSample.id });
assert.ok(gstScan.flags.some((f) => f.category === "offline_gstin_mismatch"), "GST sample must catch invalid Mod-36 GSTIN");
assert.ok(gstScan.flags.some((f) => f.category === "line_math_variance"), "GST sample must catch line-item tax arithmetic variance");

console.log("ALL RULEFOLIO DETERMINISTIC MATH, XLSX CODEC & 11-ENGINE ASSERTIONS PASSED.");
