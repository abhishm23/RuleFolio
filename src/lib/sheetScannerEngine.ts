/**
 * Tool #11: On-Device Spreadsheet Health Scanner (RuleFolio).
 * 100% deterministic pure-math checks running locally in the browser / Web Worker.
 * Zero AI/LLM calls, zero server uploads, pure everyday SMB checks with neutral non-defamatory copy.
 *
 * 7 Pure-Math Checks:
 *  1. duplicate_rows         — Duplicate / Near-Date Repeat Entries
 *  2. line_math_variance     — Line-Item Arithmetic Variance
 *  3. balance_discontinuity  — Running-Balance Discontinuity (never sums Closing Balance)
 *  4. offline_gstin_mismatch — Offline GSTIN Format / Checksum Mismatch
 *  5. negative_margin        — Negative Margin / Net Loss Rows
 *  6. discount_outlier       — Above-Baseline Discount Outlier (robust median/MAD)
 *  7. pareto_concentration   — 80/20 Concentration Summary
 */

import {
  formatMoney,
  fromMinorUnits,
  pluralize,
  roundHalfUp2,
  toMinorUnits,
  validateGstinClient,
} from "./financeMath.ts";
import { buildSafeCsv } from "./spreadsheetSecurity.ts";
import {
  normalizeIndianDateIso,
  parseCleanNumber,
  parseTabularInput,
} from "./tabularParser.ts";
import { writeMacroFreeXlsx } from "./xlsxCodec.ts";
import type {
  ScannerCheckCategory,
  ScannerColumnRole,
  ScannerFlagItem,
  ScannerParetoEntry,
  SheetScanResult,
} from "../types/tools.ts";

export interface SmbSampleDataset {
  id: "d2c_payouts" | "smb_bank" | "gst_purchases";
  label: string;
  subtitle: string;
  filename: string;
  csvText: string;
}

export const SMB_SCANNER_SAMPLES: SmbSampleDataset[] = [
  {
    id: "d2c_payouts",
    label: "D2C Seller Payouts",
    subtitle: "Duplicate rows, negative return margin, discount spikes & 80/20 SKU share",
    filename: "KayaHome_D2C_Payouts.csv",
    csvText: [
      "KayaHome D2C - Marketplace Payout Export,,,,,,",
      "Generated: Nov 2026 | Currency: INR,,,,,,",
      "Order Date,SKU Name,Channel,Gross Sales (INR),COGS & Return Cost,Discount %,Net Settlement",
      '2026-06-04,Belgian Linen Duvet Set,Shopify,"₹1,48,000.00","₹64,200.00",5%,"₹76,400.00"',
      '2026-06-09,Handloom Waffle Throw,Shopify,"₹86,400.00","₹39,800.00",4%,"₹43,144.00"',
      '2026-06-14,Stoneware Dinnerware 16pc,Amazon IN,"₹1,12,500.00","₹58,500.00",6%,"₹47,250.00"',
      '2026-06-18,Organic Cotton Sheet Set,Shopify,"₹94,200.00","₹41,400.00",5%,"₹48,090.00"',
      '2026-06-22,Brass Table Lamp,Myntra,"₹64,000.00","₹31,200.00",7%,"₹28,320.00"',
      '2026-06-27,Bamboo Bath Towel 6pc,Amazon IN,"₹51,800.00","₹24,600.00",5%,"₹24,610.00"',
      '2026-07-03,Belgian Linen Duvet Set,Shopify,"₹1,62,000.00","₹70,100.00",5%,"₹83,800.00"',
      '2026-07-08,Ceramic Planter Trio,Amazon IN,"₹46,500.00","₹58,900.00",8%,"(16,120.00)"',
      '2026-07-12,Organic Cotton Sheet Set,Shopify,"₹1,05,400.00","₹46,800.00",4%,"₹54,384.00"',
      '2026-07-17,Handloom Waffle Throw,Myntra,"₹79,200.00","₹36,900.00",6%,"₹37,548.00"',
      '2026-07-21,Stoneware Dinnerware 16pc,Shopify,"₹1,24,000.00","₹60,800.00",5%,"₹57,000.00"',
      '2026-07-26,Jute Woven Rug 5x8,Amazon IN,"₹72,600.00","₹35,400.00",7%,"₹32,118.00"',
      '2026-07-30,Velvet Cushion 4pc,Shopify,"₹44,800.00","₹20,200.00",5%,"₹22,360.00"',
      '2026-08-04,Belgian Linen Duvet Set,Shopify,"₹1,74,500.00","₹74,800.00",4%,"₹92,720.00"',
      '2026-08-09,Organic Cotton Sheet Set,Amazon IN,"₹1,18,000.00","₹53,200.00",6%,"₹57,720.00"',
      '2026-08-14,Stoneware Dinnerware 16pc,Amazon IN,"₹1,32,000.00","₹63,500.00",5%,"₹61,900.00"',
      '2026-08-15,Stoneware Dinnerware 16pc,Amazon IN,"₹1,32,000.00","₹63,500.00",5%,"₹61,900.00"',
      '2026-08-19,Glass Carafe & Tumbler Set,Amazon IN,"₹38,400.00","₹56,800.00",9%,"(21,856.00)"',
      '2026-08-24,Brass Table Lamp,Shopify,"₹71,500.00","₹32,400.00",5%,"₹35,525.00"',
      '2026-08-29,Handloom Waffle Throw,Shopify,"₹92,800.00","₹41,900.00",5%,"₹46,260.00"',
      '2026-09-03,Belgian Linen Duvet Set,Shopify,"₹1,88,000.00","₹80,500.00",5%,"₹98,100.00"',
      '2026-09-07,Organic Cotton Sheet Set,Shopify,"₹1,14,600.00","₹49,800.00",5%,"₹59,070.00"',
      '2026-09-12,Velvet Cushion 4pc,Myntra,"₹88,000.00","₹39,400.00",36%,"₹16,920.00"',
      '2026-09-16,Ceramic Planter Trio,Amazon IN,"₹42,000.00","₹54,400.00",7%,"(15,340.00)"',
      '2026-09-21,Jute Woven Rug 5x8,Shopify,"₹84,000.00","₹39,200.00",6%,"₹39,760.00"',
      '2026-09-25,Bamboo Bath Towel 6pc,Shopify,"₹61,200.00","₹27,900.00",4%,"₹30,852.00"',
      '2026-09-29,Stoneware Dinnerware 16pc,Shopify,"₹1,38,400.00","₹66,200.00",5%,"₹65,280.00"',
      '2026-10-04,Belgian Linen Duvet Set,Shopify,"₹2,04,000.00","₹86,400.00",4%,"₹1,09,440.00"',
      '2026-10-08,Organic Cotton Sheet Set,Shopify,"₹1,26,000.00","₹54,100.00",5%,"₹65,600.00"',
      '2026-10-12,Brass Table Lamp,Myntra,"₹95,000.00","₹43,200.00",39%,"₹14,750.00"',
      '2026-10-16,Handloom Waffle Throw,Shopify,"₹98,400.00","₹44,000.00",5%,"₹49,480.00"',
      '2026-10-17,Handloom Waffle Throw,Shopify,"₹98,400.00","₹44,000.00",5%,"₹49,480.00"',
      '2026-10-22,Glass Carafe & Tumbler Set,Amazon IN,"₹34,200.00","₹49,600.00",8%,"(18,136.00)"',
      '2026-10-27,Marble Serving Platter,Shopify,"₹58,500.00","₹26,800.00",5%,"₹28,775.00"',
      '2026-11-02,Belgian Linen Duvet Set,Shopify,"₹2,24,000.00","₹93,800.00",5%,"₹1,19,000.00"',
      '2026-11-06,Stoneware Dinnerware 16pc,Shopify,"₹1,54,000.00","₹72,600.00",6%,"₹72,160.00"',
      '2026-11-11,Organic Cotton Sheet Set,Amazon IN,"₹1,34,000.00","₹58,900.00",5%,"₹68,400.00"',
      '2026-11-15,Jute Woven Rug 5x8,Myntra,"₹1,08,000.00","₹49,800.00",41%,"₹13,920.00"',
      '2026-11-19,Handloom Waffle Throw,Shopify,"₹1,04,500.00","₹46,200.00",4%,"₹54,120.00"',
      '2026-11-23,Bamboo Bath Towel 6pc,Shopify,"₹68,400.00","₹30,500.00",5%,"₹34,480.00"',
      '2026-11-27,Marble Serving Platter,Shopify,"₹64,200.00","₹28,900.00",5%,"₹32,090.00"',
      '2026-11-29,Belgian Linen Duvet Set,Amazon IN,"₹1,82,000.00","₹78,400.00",6%,"₹92,680.00"',
      'Total,,,"₹43,43,400.00","₹21,09,300.00",,"₹19,17,760.00"',
    ].join("\n"),
  },
  {
    id: "smb_bank",
    label: "SMB Bank Statement",
    subtitle: "Running-balance discontinuity, repeat debit entries & counterparty spend concentration",
    filename: "SMB_Current_Account_Statement.csv",
    csvText: [
      "Business Current A/C - Statement Export | Currency: INR,,,,,",
      "Txn Date,Counterparty,Category,Withdrawal (Dr),Deposit (Cr),Closing Balance",
      '2026-06-02,Razorpay Merchant Settlement,Operating Inflow,0,"₹4,85,000.00","₹19,35,000.00"',
      '2026-06-05,Office Workspace Lease,Facilities,"₹1,15,000.00",0,"₹18,20,000.00"',
      '2026-06-08,Payroll Disbursement,Payroll,"₹2,65,000.00",0,"₹15,55,000.00"',
      '2026-06-12,Cloud Infra Services India,Cloud Infra,"₹58,000.00",0,"₹14,97,000.00"',
      '2026-06-16,FinCore Retainer Credit,Operating Inflow,0,"₹3,10,000.00","₹18,07,000.00"',
      '2026-06-21,Workspace Software Suite,Software,"₹28,500.00",0,"₹17,78,500.00"',
      '2026-06-26,Delhivery Logistics Settlement,Logistics,"₹74,000.00",0,"₹17,04,500.00"',
      '2026-07-03,Razorpay Merchant Settlement,Operating Inflow,0,"₹5,12,000.00","₹22,16,500.00"',
      '2026-07-06,Office Workspace Lease,Facilities,"₹1,15,000.00",0,"₹21,01,500.00"',
      '2026-07-09,Payroll Disbursement,Payroll,"₹2,72,000.00",0,"₹18,29,500.00"',
      '2026-07-14,CloudOps Hosting LLP,Cloud Infra,"₹64,000.00",0,"₹17,65,500.00"',
      '2026-07-15,CloudOps Hosting LLP,Cloud Infra,"₹64,000.00",0,"₹17,01,500.00"',
      '2026-07-20,FinCore Retainer Credit,Operating Inflow,0,"₹3,25,000.00","₹20,26,500.00"',
      '2026-07-25,Verma & Co Advisory,Compliance,"₹35,000.00",0,"₹19,91,500.00"',
      '2026-08-02,Razorpay Merchant Settlement,Operating Inflow,0,"₹5,40,000.00","₹25,31,500.00"',
      '2026-08-06,Office Workspace Lease,Facilities,"₹1,15,000.00",0,"₹24,16,500.00"',
      '2026-08-09,Payroll Disbursement,Payroll,"₹2,78,000.00",0,"₹21,38,500.00"',
      '2026-08-14,Cloud Infra Services India,Cloud Infra,"₹62,500.00",0,"₹20,76,000.00"',
      '2026-08-19,Retainer Receipt - Nova,Operating Inflow,0,"₹2,90,000.00","₹23,66,000.00"',
      '2026-08-23,RapidAds Media Buying,Marketing,"₹48,500.00",0,"₹23,17,500.00"',
      '2026-08-24,RapidAds Media Buying,Marketing,"₹47,200.00",0,"₹22,70,300.00"',
      '2026-08-28,Delhivery Logistics Settlement,Logistics,"₹79,000.00",0,"₹21,91,300.00"',
      '2026-09-03,Razorpay Merchant Settlement,Operating Inflow,0,"₹5,65,000.00","₹27,56,300.00"',
      '2026-09-06,Office Workspace Lease,Facilities,"₹1,15,000.00",0,"₹26,41,300.00"',
      '2026-09-09,Payroll Disbursement,Payroll,"₹2,82,000.00",0,"₹23,59,300.00"',
      '2026-09-14,Unmatched Cash Debit Adj,Misc Debit,"₹22,000.00",0,"₹22,92,300.00"',
      '2026-09-19,FinCore Retainer Credit,Operating Inflow,0,"₹3,40,000.00","₹26,32,300.00"',
      '2026-09-25,Workspace Software Suite,Software,"₹31,000.00",0,"₹26,01,300.00"',
      '2026-10-03,Razorpay Merchant Settlement,Operating Inflow,0,"₹5,95,000.00","₹31,96,300.00"',
      '2026-10-06,Office Workspace Lease,Facilities,"₹1,18,000.00",0,"₹30,78,300.00"',
      '2026-10-09,Payroll Disbursement,Payroll,"₹2,88,000.00",0,"₹27,90,300.00"',
      '2026-10-14,Cloud Infra Services India,Cloud Infra,"₹68,000.00",0,"₹27,22,300.00"',
      '2026-10-20,Retainer Receipt - Nova,Operating Inflow,0,"₹3,15,000.00","₹30,37,300.00"',
      '2026-10-26,Delhivery Logistics Settlement,Logistics,"₹84,000.00",0,"₹29,53,300.00"',
      '2026-11-03,Razorpay Merchant Settlement,Operating Inflow,0,"₹6,28,000.00","₹35,81,300.00"',
      '2026-11-06,Office Workspace Lease,Facilities,"₹1,18,000.00",0,"₹34,63,300.00"',
      '2026-11-09,Payroll Disbursement,Payroll,"₹2,92,000.00",0,"₹31,71,300.00"',
      '2026-11-15,Cloud Infra Services India,Cloud Infra,"₹71,000.00",0,"₹31,00,300.00"',
      '2026-11-21,FinCore Retainer Credit,Operating Inflow,0,"₹3,55,000.00","₹34,55,300.00"',
      '2026-11-27,Workspace Software Suite,Software,"₹33,500.00",0,"₹34,21,800.00"',
    ].join("\n"),
  },
  {
    id: "gst_purchases",
    label: "GST Purchase Register",
    subtitle: "Tax math variance, offline GSTIN checksum mismatches, repeat bills & vendor concentration",
    filename: "GST_Purchase_Register_FY26_27.csv",
    csvText: [
      "GSTR-2B Purchase Register Export | FY 2026-27,,,,,,,,",
      "Invoice Date,Invoice No,Vendor Name,GSTIN,Taxable Value,GST Rate %,CGST,SGST,Invoice Total",
      '2026-06-04,GST-2601,Kinetix Media Pvt Ltd,27AAACK4120B1Z9,"₹2,10,000.00",18%,"₹18,900.00","₹18,900.00","₹2,47,800.00"',
      '2026-06-09,GST-2602,CloudOps Infra LLP,29ABKFC8821D1ZB,"₹1,45,000.00",18%,"₹13,050.00","₹13,050.00","₹1,71,100.00"',
      '2026-06-14,GST-2603,Metro Packaging India,24AACCM7741E1ZO,"₹1,28,000.00",5%,"₹3,200.00","₹3,200.00","₹1,34,400.00"',
      '2026-06-21,GST-2604,Studio Kora Design,29AADCS5190H1Z2,"₹96,000.00",18%,"₹8,640.00","₹8,640.00","₹1,13,280.00"',
      '2026-06-27,GST-2605,Verma Tax Advisory,07AAFFV2290K1ZV,"₹54,000.00",18%,"₹4,860.00","₹4,860.00","₹63,720.00"',
      '2026-07-03,GST-2606,Kinetix Media Pvt Ltd,27AAACK4120B1Z9,"₹2,24,000.00",18%,"₹20,160.00","₹20,160.00","₹2,64,320.00"',
      '2026-07-08,GST-2607,CloudOps Infra LLP,29ABKFC8821D1ZB,"₹1,52,000.00",18%,"₹13,680.00","₹13,680.00","₹1,79,360.00"',
      '2026-07-12,GST-2608,Nova Supply Traders,33AABCN6401M1ZL,"₹1,75,000.00",18%,"₹15,750.00","₹15,750.00","₹2,24,900.00"',
      '2026-07-19,GST-2609,Metro Packaging India,24AACCM7741E1ZX,"₹1,65,000.00",18%,"₹14,850.00","₹14,850.00","₹1,94,700.00"',
      '2026-07-26,GST-2610,Studio Kora Design,29AADCS5190H1Z2,"₹1,08,000.00",18%,"₹9,720.00","₹9,720.00","₹1,27,440.00"',
      '2026-08-04,GST-2611,Kinetix Media Pvt Ltd,27AAACK4120B1Z9,"₹2,38,000.00",18%,"₹21,420.00","₹21,420.00","₹2,80,840.00"',
      '2026-08-10,GST-2612,Apex Freight Logistics,07AAACA9182F1ZP,"₹40,800.00",18%,"₹3,672.00","₹3,672.00","₹48,144.00"',
      '2026-08-11,GST-2613,Apex Freight Logistics,07AAACA9182F1ZP,"₹40,300.00",18%,"₹3,627.00","₹3,627.00","₹47,554.00"',
      '2026-08-18,GST-2614,CloudOps Infra LLP,29ABKFC8821D1ZB,"₹1,58,000.00",18%,"₹14,220.00","₹14,220.00","₹1,86,440.00"',
      '2026-08-24,GST-2615,Metro Packaging India,24AACCM7741E1ZO,"₹1,34,000.00",5%,"₹3,350.00","₹3,350.00","₹1,40,700.00"',
      '2026-08-29,GST-2616,Verma Tax Advisory,07AAFFV2290K1ZV,"₹58,000.00",18%,"₹5,220.00","₹5,220.00","₹68,440.00"',
      '2026-09-05,GST-2617,Kinetix Media Pvt Ltd,27AAACK4120B1Z9,"₹2,46,000.00",18%,"₹22,140.00","₹22,140.00","₹2,90,280.00"',
      '2026-09-11,GST-2618,Nova Supply Traders,33AABCN6401M1ZL,"₹1,92,000.00",18%,"₹17,280.00","₹17,280.00","₹2,26,560.00"',
      '2026-09-12,GST-2618-A,Nova Supply Traders,33AABCN6401M1ZL,"₹1,92,000.00",18%,"₹17,280.00","₹17,280.00","₹2,26,560.00"',
      '2026-09-19,GST-2619,Studio Kora Design,29AADCS5190H1Z2,"₹1,14,000.00",18%,"₹10,260.00","₹10,260.00","₹1,34,520.00"',
      '2026-09-25,GST-2620,CloudOps Infra LLP,29ABKFC8821D1ZB,"₹1,62,000.00",18%,"₹14,580.00","₹14,580.00","₹1,91,160.00"',
      '2026-10-04,GST-2621,Kinetix Media Pvt Ltd,27AAACK4120B1Z9,"₹2,60,000.00",18%,"₹23,400.00","₹23,400.00","₹3,06,800.00"',
      '2026-10-09,GST-2622,Metro Packaging India,24AACCM7741E1ZO,"₹1,42,000.00",5%,"₹3,550.00","₹3,550.00","₹1,58,700.00"',
      '2026-10-15,GST-2623,QuickVendor Solutions,27ZZZBAD9999Q1Z9,"₹1,35,000.00",18%,"₹12,150.00","₹12,150.00","₹1,59,300.00"',
      '2026-10-21,GST-2624,CloudOps Infra LLP,29ABKFC8821D1ZB,"₹1,68,000.00",18%,"₹15,120.00","₹15,120.00","₹1,98,240.00"',
      '2026-10-27,GST-2625,Studio Kora Design,29AADCS5190H1Z2,"₹1,22,000.00",18%,"₹10,980.00","₹10,980.00","₹1,43,960.00"',
      '2026-11-03,GST-2626,Kinetix Media Pvt Ltd,27AAACK4120B1Z9,"₹2,75,000.00",18%,"₹24,750.00","₹24,750.00","₹3,24,500.00"',
      '2026-11-08,GST-2627,Nova Supply Traders,33AABCN6401M1ZL,"₹2,08,000.00",18%,"₹18,720.00","₹18,720.00","₹2,45,440.00"',
      '2026-11-14,GST-2628,CloudOps Infra LLP,29ABKFC8821D1ZB,"₹1,74,000.00",18%,"₹15,660.00","₹15,660.00","₹2,05,320.00"',
      '2026-11-19,GST-2629,Metro Packaging India,24AACCM7741E1ZO,"₹1,48,000.00",5%,"₹3,700.00","₹3,700.00","₹1,55,400.00"',
      '2026-11-24,GST-2630,Studio Kora Design,29AADCS5190H1Z2,"₹1,26,000.00",18%,"₹11,340.00","₹11,340.00","₹1,48,680.00"',
      '2026-11-28,GST-2631,Verma Tax Advisory,07AAFFV2290K1ZV,"₹62,000.00",18%,"₹5,580.00","₹5,580.00","₹73,160.00"',
    ].join("\n"),
  },
];

export const SCANNER_CATEGORY_LABELS: Record<ScannerCheckCategory, string> = {
  duplicate_rows: "Duplicate / Repeat Entry",
  line_math_variance: "Line-Item Arithmetic Variance",
  balance_discontinuity: "Running-Balance Discontinuity",
  offline_gstin_mismatch: "Offline GSTIN Checksum Mismatch",
  negative_margin: "Negative Margin / Net Loss Row",
  discount_outlier: "Above-Baseline Discount Outlier",
  pareto_concentration: "80/20 Concentration Summary",
};

function inferColumnRoles(
  headers: string[],
  sampleCells: Array<Record<string, string>>
): Record<string, ScannerColumnRole> {
  const roles: Record<string, ScannerColumnRole> = {};
  const assignedUnique = new Set<ScannerColumnRole>();

  const claim = (h: string, role: ScannerColumnRole, unique = true) => {
    if (unique && assignedUnique.has(role)) return false;
    roles[h] = role;
    if (unique) assignedUnique.add(role);
    return true;
  };

  for (const h of headers) {
    const low = h.trim().toLowerCase();
    if (/gstin|gst_no|tax_id/.test(low)) {
      claim(h, "gstin");
    } else if (/closing.*bal|running.*bal|\bbalance\b/.test(low)) {
      claim(h, "closing_balance");
    } else if (/withdrawal|\bdebit\b|\bdr\b/.test(low)) {
      claim(h, "debit");
    } else if (/deposit|\bcredit\b|\bcr\b/.test(low)) {
      claim(h, "credit");
    } else if (/cgst/.test(low)) {
      claim(h, "cgst");
    } else if (/sgst/.test(low)) {
      claim(h, "sgst");
    } else if (/igst/.test(low)) {
      claim(h, "igst");
    } else if (/discount.*%|disc.*%|discount\s*pct/.test(low)) {
      claim(h, "discount_pct");
    } else if (/cogs|return\s*cost|unit\s*cost|\bcost\b/.test(low)) {
      claim(h, "cost");
    } else if (/net\s*settle|invoice\s*total|grand\s*total|net\s*amount|\btotal\b/.test(low)) {
      claim(h, "net_total");
    } else if (/taxable|gross\s*sales|gross\s*amount|revenue|sales/.test(low)) {
      claim(h, "gross");
    } else if (/total.*tax|tax\s*amt|tax\s*amount|gst\s*amt|^tax$/.test(low)) {
      claim(h, "tax");
    } else if (/date|\bdt\b/.test(low)) {
      claim(h, "date");
    } else if (/invoice.*no|bill.*no|voucher.*no|order.*id|ref.*no/.test(low)) {
      claim(h, "doc_id");
    } else if (/vendor|supplier|counterparty|party|customer|sku|item|product|merchant|account/.test(low)) {
      claim(h, "entity");
    } else {
      roles[h] = "ignore";
    }
  }

  // Fallback entity column if none matched by header name
  if (!assignedUnique.has("entity")) {
    const firstTextCol = headers.find((h) => {
      if (roles[h] !== "ignore") return false;
      const vals = sampleCells.slice(0, 20).map((r) => r[h]).filter(Boolean);
      if (vals.length === 0) return false;
      const nonNumeric = vals.filter((v) => !parseCleanNumber(v).valid).length;
      return nonNumeric / vals.length >= 0.7;
    });
    if (firstTextCol) roles[firstTextCol] = "entity";
  }

  return roles;
}

function findColumnByRole(
  roles: Record<string, ScannerColumnRole>,
  target: ScannerColumnRole
): string | null {
  for (const [col, role] of Object.entries(roles)) {
    if (role === target) return col;
  }
  return null;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function dayDiffAbs(isoA: string | null, isoB: string | null): number {
  if (!isoA || !isoB) return 999;
  const t1 = new Date(`${isoA.slice(0, 10)}T00:00:00Z`).getTime();
  const t2 = new Date(`${isoB.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 999;
  return Math.abs(Math.round((t2 - t1) / 86400000));
}

export function scanSpreadsheetHealthClient(
  input: {
    bytes?: Uint8Array;
    text?: string;
    filename: string;
    sampleId?: "d2c_payouts" | "smb_bank" | "gst_purchases" | null;
  },
  columnOverrides?: Record<string, ScannerColumnRole>
): SheetScanResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const table = parseTabularInput(input);
  const inferred = inferColumnRoles(
    table.headers,
    table.rows.slice(0, 30).map((r) => r.cells)
  );
  const columnRoles: Record<string, ScannerColumnRole> = {
    ...inferred,
    ...(columnOverrides || {}),
  };

  const dateCol = findColumnByRole(columnRoles, "date");
  const entityCol = findColumnByRole(columnRoles, "entity");
  const docIdCol = findColumnByRole(columnRoles, "doc_id");
  const grossCol = findColumnByRole(columnRoles, "gross");
  const costCol = findColumnByRole(columnRoles, "cost");
  const discCol = findColumnByRole(columnRoles, "discount_pct");
  const taxCol = findColumnByRole(columnRoles, "tax");
  const cgstCol = findColumnByRole(columnRoles, "cgst");
  const sgstCol = findColumnByRole(columnRoles, "sgst");
  const igstCol = findColumnByRole(columnRoles, "igst");
  const netCol = findColumnByRole(columnRoles, "net_total");
  const debitCol = findColumnByRole(columnRoles, "debit");
  const creditCol = findColumnByRole(columnRoles, "credit");
  const balanceCol = findColumnByRole(columnRoles, "closing_balance");
  const gstinCol = findColumnByRole(columnRoles, "gstin");

  const recognizedFinancialCols = Boolean(
    grossCol ||
      netCol ||
      costCol ||
      debitCol ||
      creditCol ||
      balanceCol ||
      taxCol ||
      cgstCol ||
      sgstCol ||
      igstCol ||
      gstinCol
  );
  const detectedCurrency = table.detectedCurrency ?? "INR";

  const flags: ScannerFlagItem[] = [];
  const rowFlagMap = new Map<number, Set<ScannerCheckCategory>>();
  const markRow = (rowNum: number, cat: ScannerCheckCategory) => {
    let set = rowFlagMap.get(rowNum);
    if (!set) {
      set = new Set();
      rowFlagMap.set(rowNum, set);
    }
    set.add(cat);
  };

  let checksRun = 0;

  // Pre-extract numeric arrays once for O(N) performance on 10,000+ rows
  const parsedRows = table.rows.map((r) => {
    const c = r.cells;
    const dateIso = dateCol ? normalizeIndianDateIso(c[dateCol], false) : null;
    const entity = entityCol ? (c[entityCol] || "").trim() : "";
    const docId = docIdCol ? (c[docIdCol] || "").trim() : "";
    const gross = grossCol ? parseCleanNumber(c[grossCol]).value : 0;
    const cost = costCol ? parseCleanNumber(c[costCol]).value : 0;
    const discPct = discCol ? parseCleanNumber(c[discCol]).value : 0;
    const cgst = cgstCol ? parseCleanNumber(c[cgstCol]).value : 0;
    const sgst = sgstCol ? parseCleanNumber(c[sgstCol]).value : 0;
    const igst = igstCol ? parseCleanNumber(c[igstCol]).value : 0;
    const tax = taxCol ? parseCleanNumber(c[taxCol]).value : cgst + sgst + igst;
    const net = netCol ? parseCleanNumber(c[netCol]).value : 0;
    const debit = debitCol ? parseCleanNumber(c[debitCol]).value : 0;
    const credit = creditCol ? parseCleanNumber(c[creditCol]).value : 0;
    const balanceParsed = balanceCol ? parseCleanNumber(c[balanceCol]) : { value: 0, valid: false };
    const gstin = gstinCol ? (c[gstinCol] || "").trim().toUpperCase() : "";
    return {
      origRowNumber: r.origRowNumber,
      cells: c,
      dateIso,
      entity,
      docId,
      gross,
      cost,
      discPct,
      cgst,
      sgst,
      igst,
      tax,
      net,
      debit,
      credit,
      balance: balanceParsed.value,
      balanceValid: balanceParsed.valid,
      gstin,
    };
  });

  // --------------------------------------------------------------------------
  // CHECK 1: Duplicate / Near-Date Repeat Entries
  // --------------------------------------------------------------------------
  if (recognizedFinancialCols) {
    checksRun += 1;
    const seenByEntityAmt = new Map<
      string,
      Array<{ idx: number; rowNum: number; dateIso: string | null; amount: number }>
    >();
    const dupRowPairs: Array<{ aIdx: number; bIdx: number; amount: number }> = [];

    for (let i = 0; i < parsedRows.length; i += 1) {
      const r = parsedRows[i];
      const keyAmt =
        grossCol
          ? toMinorUnits(r.gross)
          : netCol
            ? toMinorUnits(r.net)
            : debitCol && r.debit > 0
              ? toMinorUnits(r.debit)
              : creditCol && r.credit > 0
                ? toMinorUnits(r.credit)
                : 0;
      if (!r.entity || keyAmt <= 0) continue;
      const sig = `${r.entity.toLowerCase()}||${keyAmt}`;
      const prevList = seenByEntityAmt.get(sig);
      if (prevList) {
        const recent = prevList[prevList.length - 1];
        if (dayDiffAbs(recent.dateIso, r.dateIso) <= 1) {
          dupRowPairs.push({
            aIdx: recent.idx,
            bIdx: i,
            amount: fromMinorUnits(keyAmt),
          });
        }
        prevList.push({ idx: i, rowNum: r.origRowNumber, dateIso: r.dateIso, amount: fromMinorUnits(keyAmt) });
      } else {
        seenByEntityAmt.set(sig, [
          { idx: i, rowNum: r.origRowNumber, dateIso: r.dateIso, amount: fromMinorUnits(keyAmt) },
        ]);
      }
    }

    dupRowPairs.slice(0, 40).forEach((pair, pIdx) => {
      const a = parsedRows[pair.aIdx];
      const b = parsedRows[pair.bIdx];
      markRow(a.origRowNumber, "duplicate_rows");
      markRow(b.origRowNumber, "duplicate_rows");
      flags.push({
        id: `dup-${pIdx + 1}`,
        category: "duplicate_rows",
        categoryLabel: SCANNER_CATEGORY_LABELS.duplicate_rows,
        severity: "high",
        rowNumbers: [a.origRowNumber, b.origRowNumber],
        title: `Possible repeat entry for ${a.entity} (Rows #${a.origRowNumber} & #${b.origRowNumber})`,
        detail: `Identical amount (${formatMoney(pair.amount, detectedCurrency)}) for '${a.entity}' posted within 1 day (${a.dateIso || "—"} vs ${b.dateIso || "—"}). Verify whether one entry is a duplicate posting.`,
        amountImpact: pair.amount,
        evidenceRows: [
          { rowNumber: a.origRowNumber, values: a.cells },
          { rowNumber: b.origRowNumber, values: b.cells },
        ],
      });
    });
  }

  // --------------------------------------------------------------------------
  // CHECK 2: Line-Item Arithmetic Variance
  // --------------------------------------------------------------------------
  if (grossCol && netCol && (cgstCol || sgstCol || igstCol || taxCol || costCol)) {
    checksRun += 1;
    const isTaxSheet = Boolean(cgstCol || sgstCol || igstCol || taxCol);
    let varianceCount = 0;

    for (const r of parsedRows) {
      let expected = 0;
      let formulaDesc = "";
      if (isTaxSheet) {
        expected = fromMinorUnits(
          toMinorUnits(r.gross) + toMinorUnits(r.tax)
        );
        formulaDesc = "Taxable + Tax";
      } else if (costCol) {
        const afterDisc = roundHalfUp2(r.gross * (1 - r.discPct / 100));
        expected = fromMinorUnits(toMinorUnits(afterDisc) - toMinorUnits(r.cost));
        formulaDesc = "Gross × (1 − Discount%) − Cost";
      } else {
        continue;
      }

      const diff = fromMinorUnits(
        Math.abs(toMinorUnits(r.net) - toMinorUnits(expected))
      );
      if (diff > 1.0) {
        varianceCount += 1;
        markRow(r.origRowNumber, "line_math_variance");
        if (varianceCount <= 40) {
          flags.push({
            id: `math-${r.origRowNumber}`,
            category: "line_math_variance",
            categoryLabel: SCANNER_CATEGORY_LABELS.line_math_variance,
            severity: "high",
            rowNumbers: [r.origRowNumber],
            title: `Line-item math variance on Row #${r.origRowNumber} (${r.entity || r.docId || "Entry"})`,
            detail: `Expected ${formulaDesc} = ${formatMoney(expected, detectedCurrency)}, but sheet shows ${formatMoney(r.net, detectedCurrency)} (variance of ${formatMoney(diff, detectedCurrency)}).`,
            amountImpact: diff,
            evidenceRows: [{ rowNumber: r.origRowNumber, values: r.cells }],
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 3: Running-Balance Discontinuity (Bank / Ledger Statements)
  // --------------------------------------------------------------------------
  if (balanceCol && (debitCol || creditCol)) {
    checksRun += 1;
    let breakCount = 0;
    for (let i = 1; i < parsedRows.length; i += 1) {
      const prev = parsedRows[i - 1];
      const curr = parsedRows[i];
      if (!prev.balanceValid || !curr.balanceValid) continue;
      const expectedBalMinor =
        toMinorUnits(prev.balance) +
        toMinorUnits(curr.credit) -
        toMinorUnits(curr.debit);
      const actualBalMinor = toMinorUnits(curr.balance);
      const gapMinor = Math.abs(actualBalMinor - expectedBalMinor);
      if (gapMinor > 100) {
        const gap = fromMinorUnits(gapMinor);
        breakCount += 1;
        markRow(curr.origRowNumber, "balance_discontinuity");
        if (breakCount <= 40) {
          flags.push({
            id: `bal-${curr.origRowNumber}`,
            category: "balance_discontinuity",
            categoryLabel: SCANNER_CATEGORY_LABELS.balance_discontinuity,
            severity: "high",
            rowNumbers: [prev.origRowNumber, curr.origRowNumber],
            title: `Running-balance discontinuity on Row #${curr.origRowNumber} (${curr.entity || "Statement Line"})`,
            detail: `Prior balance (${formatMoney(prev.balance, detectedCurrency)}) + Deposit (${formatMoney(curr.credit, detectedCurrency)}) − Withdrawal (${formatMoney(curr.debit, detectedCurrency)}) = ${formatMoney(fromMinorUnits(expectedBalMinor), detectedCurrency)}, but closing balance states ${formatMoney(curr.balance, detectedCurrency)} (unexplained difference of ${formatMoney(gap, detectedCurrency)}). Check for missing rows or export edits.`,
            amountImpact: gap,
            evidenceRows: [
              { rowNumber: prev.origRowNumber, values: prev.cells },
              { rowNumber: curr.origRowNumber, values: curr.cells },
            ],
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 4: Offline GSTIN Format / Checksum Mismatch
  // --------------------------------------------------------------------------
  if (gstinCol) {
    checksRun += 1;
    let badGstinCount = 0;
    for (const r of parsedRows) {
      if (!r.gstin) continue;
      const chk = validateGstinClient(r.gstin);
      if (!chk.is_valid) {
        badGstinCount += 1;
        markRow(r.origRowNumber, "offline_gstin_mismatch");
        if (badGstinCount <= 40) {
          const amt = r.net || r.gross || r.tax || 0;
          flags.push({
            id: `gstin-${r.origRowNumber}`,
            category: "offline_gstin_mismatch",
            categoryLabel: SCANNER_CATEGORY_LABELS.offline_gstin_mismatch,
            severity: "high",
            rowNumbers: [r.origRowNumber],
            title: `Offline GSTIN checksum mismatch on Row #${r.origRowNumber} (${r.gstin})`,
            detail: `${r.entity || "Supplier"}: ${chk.reason} Verify actual GSTIN registration directly on gst.gov.in.`,
            amountImpact: Math.abs(amt),
            evidenceRows: [{ rowNumber: r.origRowNumber, values: r.cells }],
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 5: Negative Margin / Net Loss Rows
  // --------------------------------------------------------------------------
  if ((netCol && grossCol) || (costCol && grossCol)) {
    checksRun += 1;
    let lossCount = 0;
    for (const r of parsedRows) {
      const isNegativeNet = Boolean(netCol) && r.net < -0.01;
      const isCostExceedsGross = Boolean(costCol) && r.gross > 0 && r.cost > r.gross;
      if (isNegativeNet || isCostExceedsGross) {
        lossCount += 1;
        markRow(r.origRowNumber, "negative_margin");
        const lossAmt = isNegativeNet ? Math.abs(r.net) : roundHalfUp2(r.cost - r.gross);
        if (lossCount <= 40) {
          const discAmt = roundHalfUp2(r.gross * (r.discPct / 100));
          const detail =
            r.discPct > 0
              ? `Gross sales ${formatMoney(r.gross, detectedCurrency)} minus ${r.discPct.toFixed(0)}% discount (${formatMoney(discAmt, detectedCurrency)}) minus cost/returns ${formatMoney(r.cost, detectedCurrency)} leaves net settlement of ${formatMoney(r.net, detectedCurrency)} (loss of ${formatMoney(lossAmt, detectedCurrency)}).`
              : `Gross sales ${formatMoney(r.gross, detectedCurrency)} minus cost/returns ${formatMoney(r.cost, detectedCurrency)} leaves net settlement of ${formatMoney(r.net, detectedCurrency)} (loss of ${formatMoney(lossAmt, detectedCurrency)}).`;
          flags.push({
            id: `neg-${r.origRowNumber}`,
            category: "negative_margin",
            categoryLabel: SCANNER_CATEGORY_LABELS.negative_margin,
            severity: "high",
            rowNumbers: [r.origRowNumber],
            title: `Negative net margin on Row #${r.origRowNumber} (${r.entity || "SKU"})`,
            detail,
            amountImpact: lossAmt,
            evidenceRows: [{ rowNumber: r.origRowNumber, values: r.cells }],
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 6: Above-Baseline Discount Outlier (Robust Median + MAD)
  // --------------------------------------------------------------------------
  if (discCol && parsedRows.length >= 8) {
    checksRun += 1;
    const discValues = parsedRows
      .map((r) => r.discPct)
      .filter((v) => Number.isFinite(v) && v >= 0);
    const med = median(discValues);
    const absDevs = discValues.map((v) => Math.abs(v - med));
    const mad = median(absDevs);
    const scaledMad = mad * 1.4826;
    const threshold = Math.max(med + 3 * scaledMad, med + 15);

    let outlierCount = 0;
    for (const r of parsedRows) {
      if (r.discPct > threshold) {
        outlierCount += 1;
        markRow(r.origRowNumber, "discount_outlier");
        const excessPct = Math.max(0, r.discPct - med);
        const impact = grossCol
          ? roundHalfUp2(r.gross * (excessPct / 100))
          : 0;
        if (outlierCount <= 40) {
          flags.push({
            id: `disc-${r.origRowNumber}`,
            category: "discount_outlier",
            categoryLabel: SCANNER_CATEGORY_LABELS.discount_outlier,
            severity: "medium",
            rowNumbers: [r.origRowNumber],
            title: `Above-baseline discount (${r.discPct.toFixed(1)}%) on Row #${r.origRowNumber} (${r.entity || "Line"})`,
            detail: `Discount of ${r.discPct.toFixed(1)}% exceeds sheet median baseline (${med.toFixed(1)}%) by ${excessPct.toFixed(1)} percentage points (statistical threshold ${threshold.toFixed(1)}%).`,
            amountImpact: impact,
            evidenceRows: [{ rowNumber: r.origRowNumber, values: r.cells }],
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 7: 80/20 Pareto Concentration Summary (Additive metrics ONLY — never Closing Balance!)
  // --------------------------------------------------------------------------
  if (recognizedFinancialCols) {
    checksRun += 1;
  }
  let primaryMetricLabel = "Total Value";
  let primaryMetricMinor = 0;
  let secondaryMetricLabel = "Net / Secondary Total";
  let secondaryMetricMinor = 0;
  let metricColumnName: string | null = null;

  const entityTotals = new Map<string, { minor: number; rows: number }>();

  if (grossCol) {
    primaryMetricLabel = grossCol;
    metricColumnName = grossCol;
    secondaryMetricLabel = netCol || costCol || "Tax Total";
    for (const r of parsedRows) {
      const m = toMinorUnits(r.gross);
      primaryMetricMinor += m;
      secondaryMetricMinor += toMinorUnits(
        netCol ? r.net : costCol ? r.cost : r.tax
      );
      if (r.entity && m > 0) {
        const cur = entityTotals.get(r.entity) ?? { minor: 0, rows: 0 };
        cur.minor += m;
        cur.rows += 1;
        entityTotals.set(r.entity, cur);
      }
    }
  } else if (debitCol || creditCol) {
    primaryMetricLabel = debitCol || "Total Outflows (Dr)";
    metricColumnName = debitCol || creditCol;
    secondaryMetricLabel = creditCol || "Total Inflows (Cr)";
    for (const r of parsedRows) {
      const drM = toMinorUnits(r.debit);
      const crM = toMinorUnits(r.credit);
      primaryMetricMinor += drM;
      secondaryMetricMinor += crM;
      const contrib = drM > 0 ? drM : 0;
      if (r.entity && contrib > 0) {
        const cur = entityTotals.get(r.entity) ?? { minor: 0, rows: 0 };
        cur.minor += contrib;
        cur.rows += 1;
        entityTotals.set(r.entity, cur);
      }
    }
  } else if (netCol) {
    primaryMetricLabel = netCol;
    metricColumnName = netCol;
    for (const r of parsedRows) {
      const m = toMinorUnits(Math.abs(r.net));
      primaryMetricMinor += toMinorUnits(r.net);
      if (r.entity && m > 0) {
        const cur = entityTotals.get(r.entity) ?? { minor: 0, rows: 0 };
        cur.minor += m;
        cur.rows += 1;
        entityTotals.set(r.entity, cur);
      }
    }
  }

  const paretoEntriesRaw = Array.from(entityTotals.entries())
    .map(([entity, info]) => ({
      entity,
      amount: fromMinorUnits(info.minor),
      rowCount: info.rows,
    }))
    .sort((a, b) => b.amount - a.amount);

  const totalParetoAmount = paretoEntriesRaw.reduce((s, e) => s + e.amount, 0);
  let cumPct = 0;
  let countFor80 = 0;
  const paretoItems: ScannerParetoEntry[] = paretoEntriesRaw.slice(0, 10).map((e, idx) => {
    const sharePct =
      totalParetoAmount > 0 ? roundHalfUp2((e.amount / totalParetoAmount) * 100) : 0;
    cumPct = roundHalfUp2(Math.min(100, cumPct + sharePct));
    if (countFor80 === 0 && cumPct >= 80) {
      countFor80 = idx + 1;
    }
    return {
      entity: e.entity,
      amount: e.amount,
      sharePct,
      cumulativePct: cumPct,
      rowCount: e.rowCount,
    };
  });
  if (countFor80 === 0 && paretoItems.length > 0) {
    countFor80 = paretoItems.length;
  }
  const top3SharePct = roundHalfUp2(
    paretoItems.slice(0, 3).reduce((acc, e) => acc + e.sharePct, 0)
  );

  if (recognizedFinancialCols && paretoItems.length >= 2) {
    const entityPhrase = /sku/i.test(entityCol || "")
      ? "SKUs"
      : /vendor|supplier/i.test(entityCol || "")
        ? "vendors"
        : /counterparty|party|customer/i.test(entityCol || "")
          ? "counterparties"
          : "items";
    const metricPhrase = /gross|sales|revenue/i.test(primaryMetricLabel)
      ? "gross sales"
      : /taxable/i.test(primaryMetricLabel)
        ? "taxable value"
        : /withdrawal|debit|outflow/i.test(primaryMetricLabel)
          ? "total outflows"
          : "total value";
    flags.push({
      id: "pareto-summary",
      category: "pareto_concentration",
      categoryLabel: SCANNER_CATEGORY_LABELS.pareto_concentration,
      severity: "info",
      rowNumbers: [],
      title: `Top 3 ${entityPhrase} represent ${top3SharePct.toFixed(1)}% of ${metricPhrase}`,
      detail: `${paretoItems
        .slice(0, 3)
        .map((p) => `${p.entity} (${p.sharePct.toFixed(1)}%)`)
        .join(", ")} account for ${top3SharePct.toFixed(1)}% across ${paretoEntriesRaw.length} distinct entries.`,
      amountImpact: roundHalfUp2(
        paretoItems.slice(0, 3).reduce((acc, p) => acc + p.amount, 0)
      ),
      evidenceRows: [],
    });
  }

  const totalFlaggedImpact = roundHalfUp2(
    flags
      .filter((f) => f.category !== "pareto_concentration")
      .reduce((acc, f) => acc + f.amountImpact, 0)
  );

  // Return up to 150 preview rows to keep DOM lean even when scanning 10,000+ rows in Web Worker
  const sampleRows = parsedRows.slice(0, 150).map((r) => ({
    rowNumber: r.origRowNumber,
    cells: r.cells,
    flaggedCategories: Array.from(rowFlagMap.get(r.origRowNumber) ?? []),
  }));

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    filename: input.filename,
    sampleId: input.sampleId ?? null,
    currency: table.detectedCurrency ?? "INR",
    headers: table.headers,
    columnRoles,
    rowsScanned: parsedRows.length,
    preambleRowsStripped: table.preambleRowsStripped,
    summaryRowsSkipped: table.summaryRowsSkipped,
    durationMs: Math.max(1, Math.round(t1 - t0)),
    primaryMetricLabel,
    primaryMetricTotal: fromMinorUnits(primaryMetricMinor),
    secondaryMetricLabel,
    secondaryMetricTotal: fromMinorUnits(secondaryMetricMinor),
    totalFlaggedImpact,
    checksRun,
    unrecognizedColumns: !recognizedFinancialCols,
    flags,
    pareto: {
      entityColumn: entityCol,
      metricColumn: metricColumnName,
      topShareCountFor80Pct: countFor80,
      totalEntities: paretoEntriesRaw.length,
      top3SharePct,
      items: paretoItems,
    },
    sampleRows,
    warnings: table.warnings,
  };
}

export function buildScannerXlsxBytes(result: SheetScanResult): Uint8Array {
  const diagnosticFlags = result.flags.filter(
    (f) => f.category !== "pareto_concentration"
  );
  const numericRoles = new Set<ScannerColumnRole>([
    "gross",
    "cost",
    "discount_pct",
    "tax",
    "cgst",
    "sgst",
    "igst",
    "net_total",
    "debit",
    "credit",
    "closing_balance",
  ]);
  const textRoles = new Set<ScannerColumnRole>(["date", "entity", "doc_id", "gstin"]);
  return writeMacroFreeXlsx([
    {
      name: "Overview & 80-20 Share",
      title: `RuleFolio — On-Device Spreadsheet Health Summary (${result.filename})`,
      subtitle: `Scanned ${pluralize(result.rowsScanned, "row")} in ${result.durationMs}ms · ${pluralize(diagnosticFlags.length, "diagnostic flag")} · 100% browser-local`,
      headers: ["Rank", "Entity / SKU / Counterparty", "Total Amount", "Share (%)", "Cumulative (%)", "Rows"],
      rows:
        result.pareto.items.length > 0
          ? result.pareto.items.map((p, idx) => [
              idx + 1,
              p.entity,
              p.amount,
              p.sharePct,
              p.cumulativePct,
              p.rowCount,
            ])
          : [[1, "No entity column detected", result.primaryMetricTotal, 100, 100, result.rowsScanned]],
    },
    {
      name: "Diagnostic Flags",
      title: "Pure-Math Diagnostic Findings (Row-Referenced)",
      subtitle: "Neutral mathematical checks only — verify every flagged row independently.",
      headers: ["Category", "Severity", "Excel Row(s)", "Finding", "Amount Impact", "Detail"],
      rows:
        result.flags.length > 0
          ? result.flags.map((f) => [
              f.categoryLabel,
              f.severity.toUpperCase(),
              f.rowNumbers.length > 0 ? f.rowNumbers.map((n) => `#${n}`).join(", ") : "Summary",
              f.title,
              f.amountImpact,
              f.detail,
            ])
          : [["All Checks", "OK", "—", "No mathematical discrepancies flagged", 0, "All executed rules passed within tolerance."]],
      statusCol: 1,
    },
    {
      name: "Scanned Rows",
      title: "Normalized Scanned Sheet Preview",
      subtitle: `Showing first ${result.sampleRows.length} of ${pluralize(result.rowsScanned, "scanned row")}.`,
      headers: ["Excel Row #", "Diagnostic Flag", ...result.headers],
      rows: result.sampleRows.map((r) => [
        r.rowNumber,
        r.flaggedCategories.length > 0
          ? r.flaggedCategories.map((c) => SCANNER_CATEGORY_LABELS[c]).join(" | ")
          : "OK",
        ...result.headers.map((h) => {
          const raw = r.cells[h] ?? "";
          const role = result.columnRoles[h] ?? "ignore";
          if (numericRoles.has(role)) {
            const parsed = parseCleanNumber(raw);
            if (parsed.valid) return roundHalfUp2(parsed.value);
          } else if (!textRoles.has(role) && raw !== "") {
            const parsed = parseCleanNumber(raw);
            if (parsed.valid && /[₹$€£¥,()]|\.\d{2}$/.test(raw)) {
              return roundHalfUp2(parsed.value);
            }
          }
          return raw;
        }),
      ]),
      statusCol: 1,
    },
  ]);
}

export function buildScannerFindingsCsv(result: SheetScanResult): string {
  return buildSafeCsv(
    ["Category", "Severity", "Excel Row(s)", "Finding", "Amount Impact", "Detail"],
    result.flags.map((f) => [
      f.categoryLabel,
      f.severity.toUpperCase(),
      f.rowNumbers.join("; "),
      f.title,
      f.amountImpact.toFixed(2),
      f.detail,
    ])
  );
}
