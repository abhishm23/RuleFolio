"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_FORECAST_START_MONDAY,
  getCashflowPreset,
  type CashflowItem,
  type InvoiceLineItem,
  type ToolCurrency,
} from "./financeMath.ts";
import { isValidRuleFolioToolId } from "./siteConfig.ts";
import type { RuleFolioToolId } from "../types/tools.ts";

export const WORKSPACE_STORAGE_KEY = "rulefolio_workspace_v1";

export interface SellerProfileDefaults {
  businessName: string;
  gstin: string;
  address: string;
  location: string;
  pin: string;
  upiVpa: string;
  defaultCurrency: ToolCurrency;
}

export interface SavedInvoiceDraft {
  docType: "invoice" | "quotation";
  currency: ToolCurrency;
  invoiceNo: string;
  invoiceDate: string;
  taxMode: "exclusive" | "inclusive";
  supplyMode: "intra" | "inter";
  activeSlab: number;
  previewLayout: "a4" | "thermal";
  buyerName: string;
  buyerGstin: string;
  buyerAddress: string;
  enableUpiQr: boolean;
  items: InvoiceLineItem[];
}

export interface SavedCashflowDraft {
  currency: ToolCurrency;
  startMonday: string;
  openingCash: number;
  weeklyOverhead: number;
  receivables: CashflowItem[];
  payables: CashflowItem[];
}

export interface SavedMarginDraft {
  mode: "discount" | "breakeven" | "marketplace" | "freelancer" | "runway";
  currency: ToolCurrency;
  mktPresetId: string;
  mktCommPct: number;
  mktGwPct: number;
  mktFixedFee: number;
  mktShipping: number;
  mktGstOnFees: number;
  mktRtoPct: number;
  mktRtoReverse: number;
}

export interface RuleFolioWorkspaceState {
  version: 1;
  updatedAtIso: string;
  lastActiveTool: RuleFolioToolId;
  sellerProfile: SellerProfileDefaults;
  invoiceDraft: SavedInvoiceDraft;
  cashflowDraft: SavedCashflowDraft;
  marginDraft: SavedMarginDraft;
  gstinDraft: string;
}

const DEFAULT_INVOICE_ITEMS: InvoiceLineItem[] = [
  {
    id: "line-1",
    desc: "Monthly Accounting & Compliance Support",
    hsn: "998222",
    qty: 1,
    unitPrice: 45000,
    discount: 0,
    taxRate: 18,
  },
  {
    id: "line-2",
    desc: "Packaging & Fulfillment Supplies",
    hsn: "4819",
    qty: 20,
    unitPrice: 650,
    discount: 500,
    taxRate: 5,
  },
];

export const DEFAULT_GSTIN_SAMPLE = [
  "27AAACP3682N1ZY",
  "27AABCU9603R1ZN",
  "29AAACR5055K1Z3",
  "07AAACM3025E1Z1",
  "24AACCM7741E1ZX",
].join("\n");

export function createDefaultWorkspaceState(): RuleFolioWorkspaceState {
  const cfPreset = getCashflowPreset("crunch", DEFAULT_FORECAST_START_MONDAY);
  return {
    version: 1,
    updatedAtIso: "2026-12-12T00:00:00.000Z",
    lastActiveTool: "gst",
    sellerProfile: {
      businessName: "Kala Craft Goods Pvt. Ltd.",
      gstin: "27AAACP3682N1ZY",
      address: "Plot 14, Industrial Estate, Andheri East",
      location: "Mumbai",
      pin: "400069",
      upiVpa: "kalacraft@okhdfcbank",
      defaultCurrency: "INR",
    },
    invoiceDraft: {
      docType: "invoice",
      currency: "INR",
      invoiceNo: "INV-2026-042",
      invoiceDate: "2026-12-12",
      taxMode: "exclusive",
      supplyMode: "intra",
      activeSlab: 18,
      previewLayout: "a4",
      buyerName: "Horizon Enterprise LLP",
      buyerGstin: "27AABCU9603R1ZN",
      buyerAddress: "Bandra Kurla Complex, Mumbai",
      enableUpiQr: true,
      items: DEFAULT_INVOICE_ITEMS,
    },
    cashflowDraft: {
      currency: "INR",
      startMonday: DEFAULT_FORECAST_START_MONDAY,
      openingCash: cfPreset.openingCash,
      weeklyOverhead: cfPreset.weeklyOverhead,
      receivables: cfPreset.receivables,
      payables: cfPreset.payables,
    },
    marginDraft: {
      mode: "discount",
      currency: "INR",
      mktPresetId: "amazon",
      mktCommPct: 14,
      mktGwPct: 0,
      mktFixedFee: 35,
      mktShipping: 75,
      mktGstOnFees: 18,
      mktRtoPct: 14,
      mktRtoReverse: 85,
    },
    gstinDraft: DEFAULT_GSTIN_SAMPLE,
  };
}

const SERVER_SNAPSHOT: RuleFolioWorkspaceState = createDefaultWorkspaceState();
let cachedClientSnapshot: RuleFolioWorkspaceState = SERVER_SNAPSHOT;
let cachedRawString: string | null = null;
const workspaceListeners = new Set<() => void>();

function clampStr(raw: unknown, fallback: string, maxLen = 240): string {
  if (typeof raw !== "string") return fallback;
  return raw.slice(0, maxLen);
}

function safeCurrency(raw: unknown, fallback: ToolCurrency = "INR"): ToolCurrency {
  return raw === "INR" || raw === "USD" || raw === "EUR" || raw === "GBP"
    ? raw
    : fallback;
}

function safeFiniteNum(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeWorkspacePayload(raw: unknown): RuleFolioWorkspaceState {
  const def = createDefaultWorkspaceState();
  if (!raw || typeof raw !== "object") return def;
  const obj = raw as Record<string, unknown>;

  const sp = (obj.sellerProfile && typeof obj.sellerProfile === "object"
    ? obj.sellerProfile
    : {}) as Record<string, unknown>;
  const inv = (obj.invoiceDraft && typeof obj.invoiceDraft === "object"
    ? obj.invoiceDraft
    : {}) as Record<string, unknown>;
  const cf = (obj.cashflowDraft && typeof obj.cashflowDraft === "object"
    ? obj.cashflowDraft
    : {}) as Record<string, unknown>;
  const mg = (obj.marginDraft && typeof obj.marginDraft === "object"
    ? obj.marginDraft
    : {}) as Record<string, unknown>;

  const parsedItems: InvoiceLineItem[] = Array.isArray(inv.items)
    ? inv.items.slice(0, 20).map((it, idx) => {
        const rec = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
        return {
          id: clampStr(rec.id, `line-${idx + 1}`, 40),
          desc: clampStr(rec.desc, `Item ${idx + 1}`, 200),
          hsn: clampStr(rec.hsn, "", 16),
          qty: Math.max(0, safeFiniteNum(rec.qty, 1)),
          unitPrice: Math.max(0, safeFiniteNum(rec.unitPrice, 0)),
          discount: Math.max(0, safeFiniteNum(rec.discount, 0)),
          taxRate: Math.max(0, safeFiniteNum(rec.taxRate, 18)),
        };
      })
    : def.invoiceDraft.items;

  const parseCfItems = (arr: unknown, fallback: CashflowItem[], withProb: boolean): CashflowItem[] => {
    if (!Array.isArray(arr)) return fallback;
    return arr.slice(0, 200).map((it, idx) => {
      const rec = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
      return {
        id: clampStr(rec.id, `cf-${idx + 1}`, 40),
        party: clampStr(rec.party, `Entry ${idx + 1}`, 80),
        amount: Math.max(0, safeFiniteNum(rec.amount, 0)),
        dateIso: clampStr(rec.dateIso, DEFAULT_FORECAST_START_MONDAY, 20),
        ...(withProb
          ? { probabilityPct: Math.min(100, Math.max(0, safeFiniteNum(rec.probabilityPct, 100))) }
          : {}),
      };
    });
  };

  return {
    version: 1,
    updatedAtIso: clampStr(obj.updatedAtIso, def.updatedAtIso, 40),
    lastActiveTool: isValidRuleFolioToolId(String(obj.lastActiveTool ?? ""))
      ? (obj.lastActiveTool as RuleFolioToolId)
      : def.lastActiveTool,
    sellerProfile: {
      businessName: clampStr(sp.businessName, def.sellerProfile.businessName, 120),
      gstin: clampStr(sp.gstin, def.sellerProfile.gstin, 20),
      address: clampStr(sp.address, def.sellerProfile.address, 160),
      location: clampStr(sp.location, def.sellerProfile.location, 60),
      pin: clampStr(sp.pin, def.sellerProfile.pin, 10),
      upiVpa: clampStr(sp.upiVpa, def.sellerProfile.upiVpa, 120),
      defaultCurrency: safeCurrency(sp.defaultCurrency, "INR"),
    },
    invoiceDraft: {
      docType: inv.docType === "quotation" ? "quotation" : "invoice",
      currency: safeCurrency(inv.currency, "INR"),
      invoiceNo: clampStr(inv.invoiceNo, def.invoiceDraft.invoiceNo, 32),
      invoiceDate: clampStr(inv.invoiceDate, def.invoiceDraft.invoiceDate, 16),
      taxMode: inv.taxMode === "inclusive" ? "inclusive" : "exclusive",
      supplyMode: inv.supplyMode === "inter" ? "inter" : "intra",
      activeSlab: safeFiniteNum(inv.activeSlab, 18),
      previewLayout: inv.previewLayout === "thermal" ? "thermal" : "a4",
      buyerName: clampStr(inv.buyerName, def.invoiceDraft.buyerName, 120),
      buyerGstin: clampStr(inv.buyerGstin, def.invoiceDraft.buyerGstin, 20),
      buyerAddress: clampStr(inv.buyerAddress, def.invoiceDraft.buyerAddress, 160),
      enableUpiQr: typeof inv.enableUpiQr === "boolean" ? inv.enableUpiQr : true,
      items: parsedItems.length > 0 ? parsedItems : def.invoiceDraft.items,
    },
    cashflowDraft: {
      currency: safeCurrency(cf.currency, "INR"),
      startMonday: clampStr(cf.startMonday, def.cashflowDraft.startMonday, 16),
      openingCash: safeFiniteNum(cf.openingCash, def.cashflowDraft.openingCash),
      weeklyOverhead: Math.max(0, safeFiniteNum(cf.weeklyOverhead, def.cashflowDraft.weeklyOverhead)),
      receivables: parseCfItems(cf.receivables, def.cashflowDraft.receivables, true),
      payables: parseCfItems(cf.payables, def.cashflowDraft.payables, false),
    },
    marginDraft: {
      mode:
        mg.mode === "discount" ||
        mg.mode === "breakeven" ||
        mg.mode === "marketplace" ||
        mg.mode === "freelancer" ||
        mg.mode === "runway"
          ? mg.mode
          : def.marginDraft.mode,
      currency: safeCurrency(mg.currency, "INR"),
      mktPresetId: clampStr(mg.mktPresetId, def.marginDraft.mktPresetId, 32),
      mktCommPct: Math.max(0, safeFiniteNum(mg.mktCommPct, def.marginDraft.mktCommPct)),
      mktGwPct: Math.max(0, safeFiniteNum(mg.mktGwPct, def.marginDraft.mktGwPct)),
      mktFixedFee: Math.max(0, safeFiniteNum(mg.mktFixedFee, def.marginDraft.mktFixedFee)),
      mktShipping: Math.max(0, safeFiniteNum(mg.mktShipping, def.marginDraft.mktShipping)),
      mktGstOnFees: Math.max(0, safeFiniteNum(mg.mktGstOnFees, def.marginDraft.mktGstOnFees)),
      mktRtoPct: Math.max(0, safeFiniteNum(mg.mktRtoPct, def.marginDraft.mktRtoPct)),
      mktRtoReverse: Math.max(0, safeFiniteNum(mg.mktRtoReverse, def.marginDraft.mktRtoReverse)),
    },
    gstinDraft: clampStr(obj.gstinDraft, def.gstinDraft, 25000),
  };
}

function getWorkspaceSnapshot(): RuleFolioWorkspaceState {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw === cachedRawString) return cachedClientSnapshot;
    cachedRawString = raw;
    if (!raw) {
      cachedClientSnapshot = SERVER_SNAPSHOT;
      return cachedClientSnapshot;
    }
    const parsed: unknown = JSON.parse(raw);
    cachedClientSnapshot = sanitizeWorkspacePayload(parsed);
    return cachedClientSnapshot;
  } catch {
    cachedClientSnapshot = SERVER_SNAPSHOT;
    return cachedClientSnapshot;
  }
}

function getServerWorkspaceSnapshot(): RuleFolioWorkspaceState {
  return SERVER_SNAPSHOT;
}

function notifyWorkspaceListeners() {
  workspaceListeners.forEach((l) => l());
}

function subscribeWorkspace(listener: () => void) {
  workspaceListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === WORKSPACE_STORAGE_KEY) {
      cachedRawString = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    workspaceListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function writeWorkspaceState(next: RuleFolioWorkspaceState): void {
  const stamped: RuleFolioWorkspaceState = {
    ...next,
    version: 1,
    updatedAtIso: new Date().toISOString(),
  };
  const serialized = JSON.stringify(stamped);
  cachedRawString = serialized;
  cachedClientSnapshot = stamped;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, serialized);
    } catch {
      // ignore storage quota errors
    }
  }
  notifyWorkspaceListeners();
}

export function patchWorkspaceState(
  updater: (prev: RuleFolioWorkspaceState) => RuleFolioWorkspaceState
): void {
  const current = getWorkspaceSnapshot();
  writeWorkspaceState(updater(current));
}

export function exportWorkspaceBackupJsonString(): string {
  const current = getWorkspaceSnapshot();
  return JSON.stringify(current, null, 2);
}

export function importWorkspaceBackupJsonString(jsonText: string): RuleFolioWorkspaceState {
  if (!jsonText || jsonText.length > 2 * 1024 * 1024) {
    throw new Error("Backup JSON file is empty or exceeds the 2 MB browser limit.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON syntax in backup file.");
  }
  if (!parsed || typeof parsed !== "object" || !("sellerProfile" in parsed)) {
    throw new Error("File is not a valid RuleFolio workspace backup.");
  }
  const clean = sanitizeWorkspacePayload(parsed);
  writeWorkspaceState(clean);
  return clean;
}

export function clearBrowserWorkspaceCache(): void {
  if (typeof window !== "undefined") {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith("rulefolio_") && k !== "rulefolio_theme") {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
    } catch {
      // ignore storage errors
    }
  }
  cachedRawString = null;
  cachedClientSnapshot = createDefaultWorkspaceState();
  notifyWorkspaceListeners();
}

export function useBrowserWorkspace() {
  const workspace = useSyncExternalStore(
    subscribeWorkspace,
    getWorkspaceSnapshot,
    getServerWorkspaceSnapshot
  );

  const updateSellerProfile = useCallback(
    (patch: Partial<SellerProfileDefaults>) => {
      patchWorkspaceState((prev) => ({
        ...prev,
        sellerProfile: { ...prev.sellerProfile, ...patch },
      }));
    },
    []
  );

  const updateInvoiceDraft = useCallback((patch: Partial<SavedInvoiceDraft>) => {
    patchWorkspaceState((prev) => ({
      ...prev,
      invoiceDraft: { ...prev.invoiceDraft, ...patch },
    }));
  }, []);

  const updateCashflowDraft = useCallback((patch: Partial<SavedCashflowDraft>) => {
    patchWorkspaceState((prev) => ({
      ...prev,
      cashflowDraft: { ...prev.cashflowDraft, ...patch },
    }));
  }, []);

  const updateMarginDraft = useCallback((patch: Partial<SavedMarginDraft>) => {
    patchWorkspaceState((prev) => ({
      ...prev,
      marginDraft: { ...prev.marginDraft, ...patch },
    }));
  }, []);

  const updateGstinDraft = useCallback((text: string) => {
    patchWorkspaceState((prev) => ({
      ...prev,
      gstinDraft: text,
    }));
  }, []);

  const setLastActiveTool = useCallback((tool: RuleFolioToolId) => {
    patchWorkspaceState((prev) =>
      prev.lastActiveTool === tool ? prev : { ...prev, lastActiveTool: tool }
    );
  }, []);

  return {
    workspace,
    updateSellerProfile,
    updateInvoiceDraft,
    updateCashflowDraft,
    updateMarginDraft,
    updateGstinDraft,
    setLastActiveTool,
  };
}
