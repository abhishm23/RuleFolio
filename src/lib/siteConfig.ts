import type { RuleFolioToolId } from "../types/tools.ts";

export type RuleFolioCategoryId =
  | "billing"
  | "recon"
  | "cash"
  | "inventory"
  | "scanner";

export interface RuleFolioToolMeta {
  id: RuleFolioToolId;
  label: string;
  shortLabel: string;
  category: RuleFolioCategoryId;
  href: string;
  summary: string;
}

export interface RuleFolioCategoryDef {
  id: RuleFolioCategoryId;
  label: string;
  tools: RuleFolioToolMeta[];
}

export const RULEFOLIO_TOOLS: RuleFolioToolMeta[] = [
  {
    id: "gst",
    label: "GST 2.0 Invoice & UPI QR",
    shortLabel: "GST 2.0 Invoice",
    category: "billing",
    href: "/?tool=gst",
    summary: "0/5/18/40% slabs, MRP reverse-tax, A4 & 80mm thermal print, scannable UPI QR.",
  },
  {
    id: "einvoice",
    label: "Draft NIC e-Invoice JSON",
    shortLabel: "e-Invoice JSON",
    category: "billing",
    href: "/?tool=einvoice",
    summary: "INV-01 v1.1 draft JSON formatter with fail-closed GSTIN, PIN, HSN & 30-day IRP checks.",
  },
  {
    id: "gstin",
    label: "Offline Bulk GSTIN Check",
    shortLabel: "Bulk GSTIN",
    category: "billing",
    href: "/?tool=gstin",
    summary: "Paste up to 1,000 GSTINs for instant offline Mod-36 checksum, state (incl. 96) & PAN decode.",
  },
  {
    id: "ims",
    label: "GSTR-2B / IMS Matcher",
    shortLabel: "GSTR-2B / IMS",
    category: "recon",
    href: "/?tool=ims",
    summary: "Match local Purchase Register vs GSTR-2B/IMS feed with zero row cap & macro-free .xlsx export.",
  },
  {
    id: "trial_balance",
    label: "Trial Balance Checker",
    shortLabel: "Trial Balance",
    category: "recon",
    href: "/?tool=trial_balance",
    summary: "Exact Debit = Credit verification, single-leg checks & voucher-order date sequence scan.",
  },
  {
    id: "cleaner",
    label: "Bank / Tally Sheet Cleaner",
    shortLabel: "Sheet Cleaner",
    category: "recon",
    href: "/?tool=cleaner",
    summary: "Strip bank banner rows, normalize Indian dates & ₹ Cr/Dr values into macro-free .xlsx/.csv.",
  },
  {
    id: "cashflow",
    label: "13-Week Cash Calendar",
    shortLabel: "13-Week Cash",
    category: "cash",
    href: "/?tool=cashflow",
    summary: "Weekly inflows vs rent, supplier & tax bills with browser auto-save & CSV import/export.",
  },
  {
    id: "margin",
    label: "Payout & Margin Lab",
    shortLabel: "Payout & Margin",
    category: "cash",
    href: "/?tool=margin",
    summary: "Editable marketplace net payout (18% fee-GST & RTO), discount break-even & freelancer rate.",
  },
  {
    id: "fifo",
    label: "FIFO / FEFO Stock Cost",
    shortLabel: "FIFO / FEFO",
    category: "inventory",
    href: "/?tool=fifo",
    summary: "Chronological cost-layer COGS, closing stock value, negative-stock & 60-day batch expiry alerts.",
  },
  {
    id: "tally_xml",
    label: "Tally-Compatible XML",
    shortLabel: "Tally XML",
    category: "inventory",
    href: "/?tool=tally_xml",
    summary: "Convert Sales/Purchase tables into zero-sum TallyPrime-compatible XML vouchers locally.",
  },
  {
    id: "scanner",
    label: "Spreadsheet Health Scanner",
    shortLabel: "Sheet Scanner",
    category: "scanner",
    href: "/?tool=scanner",
    summary: "Run 7 pure-math diagnostic checks on SMB e-commerce, bank & GST sheets inside your browser.",
  },
];

export const RULEFOLIO_CATEGORIES: RuleFolioCategoryDef[] = [
  {
    id: "billing",
    label: "Billing & Tax",
    tools: RULEFOLIO_TOOLS.filter((t) => t.category === "billing"),
  },
  {
    id: "recon",
    label: "Recon & Checks",
    tools: RULEFOLIO_TOOLS.filter((t) => t.category === "recon"),
  },
  {
    id: "cash",
    label: "Cash & Margin",
    tools: RULEFOLIO_TOOLS.filter((t) => t.category === "cash"),
  },
  {
    id: "inventory",
    label: "Inventory & Tally",
    tools: RULEFOLIO_TOOLS.filter((t) => t.category === "inventory"),
  },
  {
    id: "scanner",
    label: "Sheet Scanner",
    tools: RULEFOLIO_TOOLS.filter((t) => t.category === "scanner"),
  },
];

export function isValidRuleFolioToolId(raw: string | null | undefined): raw is RuleFolioToolId {
  if (!raw) return false;
  return RULEFOLIO_TOOLS.some((t) => t.id === raw);
}

export function categoryForRuleFolioTool(id: RuleFolioToolId): RuleFolioCategoryId {
  return RULEFOLIO_TOOLS.find((t) => t.id === id)?.category ?? "billing";
}

export const SITE_CONFIG = {
  brandName: "RuleFolio",
  siteUrl: "https://rulefolio.pages.dev",
  githubUrl: "https://github.com/abhishm23/RuleFolio",
  issuesUrl: "https://github.com/abhishm23/RuleFolio/issues/new/choose",
  contactEmail: "rulefolio@proton.me",
  licenseName: "MIT License",
  tagline:
    "Open-Source Educational & Research Workbench for Browser-Local Business, GST & Spreadsheet Math",
  onDeviceBadge: "100% Runs in Your Browser · Zero Data Leaves Your Device",
  onDeviceShortBadge: "100% On-Device · Offline Ready",
  exportFooter:
    "Generated Locally in RuleFolio (Diagnostic Draft — Not a Statutory Audit). Verify figures independently before business or portal use.",
  zeroLiabilityNotice:
    "Open-source educational & research project (MIT License, free forever, zero ads or monetization). Calculations run locally on your device from your own inputs ('as-is', ₹0 liability). Not a CA audit, tax, or financial advice — verify figures independently before business or portal use.",
  navLinks: [
    { label: "Workbench", href: "/" },
    { label: "Terms & Local Privacy", href: "/terms" },
  ],
  toolQuickLinks: RULEFOLIO_TOOLS,
} as const;
