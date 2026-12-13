export type RuleFolioToolId =
  | "gst"
  | "einvoice"
  | "gstin"
  | "ims"
  | "trial_balance"
  | "cleaner"
  | "cashflow"
  | "margin"
  | "fifo"
  | "tally_xml"
  | "scanner";

export type ImsActionType =
  | "ACCEPT"
  | "KEEP_PENDING"
  | "REJECT"
  | "MISSING_IN_IMS_HOLD_ITC";

export interface ImsActionItem {
  invoice_no: string;
  normalized_token: string;
  supplier_gstin: string;
  vendor_name: string;
  doc_type: string;
  action: ImsActionType;
  pr_taxable: string;
  pr_tax: string;
  ims_taxable: string;
  ims_tax: string;
  diff_inr: string;
  reason: string;
}

export interface ImsReconcileResponse {
  summary: {
    total_checked: number;
    accept_count: number;
    pending_count: number;
    reject_count: number;
    missing_count: number;
    safe_itc_inr: number;
    pending_itc_inr: number;
    rejected_risk_itc_inr: number;
    held_itc_inr: number;
    tolerance_inr: number;
    total_pr_rows: number;
    total_ims_rows: number;
    truncated: boolean;
  };
  actions: ImsActionItem[];
  warnings?: string[];
}

export interface FifoSkuSummary {
  sku: string;
  warehouse: string;
  closing_qty: number;
  closing_value: number;
  weighted_avg_cost: number;
  total_cogs: number;
  layers_count: number;
  earliest_expiry: string | null;
  shortfall_qty?: number;
}

export interface FifoLedgerRow {
  movement_id: string;
  posting_dt: string;
  sku: string;
  warehouse: string;
  direction: "INWARD" | "OUTWARD";
  qty_change: number;
  unit_rate: number;
  value_impact: number;
  cogs: number;
  batch_no: string | null;
  expiry_date: string | null;
  status: string;
}

export interface FifoAlert {
  kind: "negative_stock" | "expired" | "near_expiry" | "zero_rate";
  sku: string;
  warehouse: string;
  detail: string;
  value_at_risk: number;
  shortfall_qty?: number;
}

export interface FifoValuationResponse {
  summary: {
    method: "FIFO" | "FEFO";
    movements_processed: number;
    sku_count: number;
    total_inward_value: number;
    total_cogs: number;
    total_closing_value: number;
    negative_stock_alerts: number;
    near_expiry_batches: number;
    backdated_replayed_count: number;
    total_source_rows: number;
    truncated: boolean;
  };
  sku_summary: FifoSkuSummary[];
  ledger: FifoLedgerRow[];
  alerts: FifoAlert[];
  warnings?: string[];
}

export interface EinvoiceLineInput {
  desc: string;
  hsn: string;
  qty: number;
  unit_price: number;
  discount: number;
  gst_rate_pct: number;
  uom: string;
  is_service: boolean;
  mrp_inclusive: boolean;
}

export interface EinvoicePartyInput {
  Gstin: string;
  LglNm: string;
  Addr1: string;
  Loc: string;
  Pin: string | number;
  Stcd: string;
  Pos?: string;
}

export interface EinvoiceBuildRequest {
  doc_no: string;
  doc_date: string;
  doc_type: string;
  sup_type: string;
  seller: EinvoicePartyInput;
  buyer: EinvoicePartyInput;
  items: EinvoiceLineInput[];
  allow_legacy_slab_for_notes?: boolean;
  reference_date_iso?: string;
}

export interface EinvoiceBuildResponse {
  valid: boolean;
  errors: string[];
  warnings: string[];
  summary: {
    supply_type: string;
    item_count: number;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    grand_total: number;
  };
  nic_payload: Record<string, unknown>;
}

export interface EinvoiceBatchResponse {
  total_source_rows: number;
  processed_count: number;
  valid_count: number;
  invalid_count: number;
  errors: Array<{ row: number; doc_no: string; errors: string[] }>;
  warnings: string[];
  payloads: Array<Record<string, unknown>>;
}

export interface TallyVoucherPreview {
  voucher_no: string;
  date: string;
  party: string;
  taxable: number;
  tax: number;
  total: number;
  balanced: boolean;
}

export interface TallyXmlResponse {
  company_name: string;
  voucher_type: "Sales" | "Purchase";
  base_ledger_name: string;
  total_source_rows: number;
  exported_count: number;
  total_taxable: number;
  total_tax: number;
  grand_total: number;
  balanced_vouchers: number;
  preview_vouchers: TallyVoucherPreview[];
  xml_content: string;
  warnings: string[];
  skipped_negative_count: number;
}

export interface TrialBalanceException {
  row_number: number;
  severity: "high" | "medium";
  category: string;
  title: string;
  detail: string;
  amount_impact: number;
}

export interface TrialBalanceResponse {
  summary: {
    rows_checked: number;
    vouchers_checked: number;
    total_debit: number;
    total_credit: number;
    net_imbalance: number;
    is_balanced: boolean;
    unbalanced_vouchers: number;
    exception_count: number;
    integrity_score: number;
    total_source_rows: number;
    mode: "journal_register" | "summary_only";
    detected_currency: "INR" | "USD" | "EUR" | "GBP" | null;
  };
  exceptions: TrialBalanceException[];
  warnings?: string[];
}

export interface SheetCleanResult {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  previewRows: Array<Array<string | number>>;
  rowsCleaned: number;
  columns: number;
  preambleRowsStripped: number;
  summaryRowsSkipped: number;
  datesNormalized: number;
  amountsNormalized: number;
  detectedCurrency: "INR" | "USD" | "EUR" | "GBP" | null;
  warnings: string[];
}

export type ScannerColumnRole =
  | "ignore"
  | "date"
  | "entity"
  | "doc_id"
  | "gross"
  | "cost"
  | "discount_pct"
  | "tax"
  | "cgst"
  | "sgst"
  | "igst"
  | "net_total"
  | "debit"
  | "credit"
  | "closing_balance"
  | "gstin";

export type ScannerCheckCategory =
  | "duplicate_rows"
  | "line_math_variance"
  | "balance_discontinuity"
  | "offline_gstin_mismatch"
  | "negative_margin"
  | "discount_outlier"
  | "pareto_concentration";

export interface ScannerFlagItem {
  id: string;
  category: ScannerCheckCategory;
  categoryLabel: string;
  severity: "high" | "medium" | "info";
  rowNumbers: number[];
  title: string;
  detail: string;
  amountImpact: number;
  evidenceRows: Array<{
    rowNumber: number;
    values: Record<string, string>;
  }>;
}

export interface ScannerParetoEntry {
  entity: string;
  amount: number;
  sharePct: number;
  cumulativePct: number;
  rowCount: number;
}

export interface SheetScanResult {
  filename: string;
  sampleId: "d2c_payouts" | "smb_bank" | "gst_purchases" | null;
  currency: "INR" | "USD" | "EUR" | "GBP";
  headers: string[];
  columnRoles: Record<string, ScannerColumnRole>;
  rowsScanned: number;
  preambleRowsStripped: number;
  summaryRowsSkipped: number;
  durationMs: number;
  primaryMetricLabel: string;
  primaryMetricTotal: number;
  secondaryMetricLabel: string;
  secondaryMetricTotal: number;
  totalFlaggedImpact: number;
  checksRun: number;
  unrecognizedColumns?: boolean;
  flags: ScannerFlagItem[];
  pareto: {
    entityColumn: string | null;
    metricColumn: string | null;
    topShareCountFor80Pct: number;
    totalEntities: number;
    top3SharePct: number;
    items: ScannerParetoEntry[];
  };
  sampleRows: Array<{
    rowNumber: number;
    cells: Record<string, string>;
    flaggedCategories: ScannerCheckCategory[];
  }>;
  warnings: string[];
}
