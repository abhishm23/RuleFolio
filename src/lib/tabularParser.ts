/**
 * Universal Worker-safe tabular parser for CSV, TSV, pasted text, and .xlsx/.xlsm files.
 * - Auto-detects delimiters (comma, tab, semicolon, pipe) respecting RFC-4180 quotes.
 * - Strips bank/Tally preamble banner rows while keeping 1-based original Excel row numbers.
 * - Separates trailing summary "Total" rows so totals are never double-counted.
 * - Normalizes Indian formatted currency strings (₹1,48,000.00, (16,120.00), Cr/Dr) & dates.
 */

import { strFromU8 } from "fflate";
import { readXlsxWorkbook } from "./xlsxCodec.ts";

export interface ParsedTableRow {
  origRowNumber: number;
  cells: Record<string, string>;
}

export interface ParsedTable {
  headers: string[];
  rows: ParsedTableRow[];
  preambleRowsStripped: number;
  summaryRowsSkipped: number;
  sheetName: string;
  detectedCurrency: "INR" | "USD" | "EUR" | "GBP" | null;
  warnings: string[];
}

const HEADER_KEYWORDS = [
  "date",
  "invoice",
  "gstin",
  "vendor",
  "supplier",
  "party",
  "customer",
  "counterparty",
  "account",
  "ledger",
  "voucher",
  "debit",
  "credit",
  "withdrawal",
  "deposit",
  "balance",
  "taxable",
  "cgst",
  "sgst",
  "igst",
  "tax",
  "total",
  "amount",
  "gross",
  "net",
  "cogs",
  "cost",
  "sku",
  "item",
  "qty",
  "quantity",
  "rate",
  "price",
  "discount",
  "batch",
  "expiry",
  "hsn",
  "channel",
];

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function detectDelimiter(sampleText: string): string {
  const lines = sampleText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
  const candidates = [",", "\t", ";", "|"];
  let bestDelim = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts: number[] = [];
    for (const line of lines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count += 1;
      }
      counts.push(count);
    }
    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;
    const maxCount = Math.max(...nonZero);
    const consistency = nonZero.filter((c) => c === maxCount).length;
    const score = maxCount * 2 + consistency * 3;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

export function parseDelimitedTextToMatrix(rawText: string): string[][] {
  const cleaned = (rawText || "").replace(/^\uFEFF/, "");
  if (!cleaned.trim()) return [];
  const delim = detectDelimiter(cleaned);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

function isNumericLike(val: string): boolean {
  const s = val.trim();
  if (!s) return false;
  return /^[₹$€£¥+\-(),.\s\d%]+(?:dr|cr|inr|usd|eur|gbp)?$/i.test(s);
}

function findHeaderRowIndex(matrix: string[][]): number {
  const maxScan = Math.min(matrix.length, 25);
  let bestIdx = 0;
  let bestScore = -1;

  for (let r = 0; r < maxScan; r += 1) {
    const cells = matrix[r] ?? [];
    const nonEmpty = cells.map((c) => (c ?? "").trim()).filter(Boolean);
    if (nonEmpty.length < 2) continue;

    let textTokens = 0;
    let keywordHits = 0;
    for (const token of nonEmpty) {
      const low = token.toLowerCase();
      if (!isNumericLike(token)) textTokens += 1;
      if (HEADER_KEYWORDS.some((kw) => low.includes(kw))) {
        keywordHits += 1;
      }
    }

    // Check next non-empty row has similar column density
    let nextDensityBonus = 0;
    for (let nr = r + 1; nr < Math.min(matrix.length, r + 4); nr += 1) {
      const nextNonEmpty = (matrix[nr] ?? []).filter((c) => (c ?? "").trim() !== "").length;
      if (nextNonEmpty >= Math.max(2, Math.floor(nonEmpty.length * 0.6))) {
        nextDensityBonus = 3;
        break;
      }
    }

    const score = keywordHits * 5 + textTokens * 2 + nonEmpty.length + nextDensityBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return bestIdx;
}

function deduplicateHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const base = (raw || "").trim() || `Column_${idx + 1}`;
    const key = base.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function detectCurrencyFromMatrix(matrix: string[][]): "INR" | "USD" | "EUR" | "GBP" | null {
  const sample = matrix
    .slice(0, 40)
    .map((r) => r.join(" "))
    .join("\n");
  if (/₹|\bINR\b|\bRs\.?\b|\bGSTIN\b|\bCGST\b|\bSGST\b/i.test(sample)) return "INR";
  if (/\$|\bUSD\b/i.test(sample)) return "USD";
  if (/€|\bEUR\b/i.test(sample)) return "EUR";
  if (/£|\bGBP\b/i.test(sample)) return "GBP";
  return null;
}

function isSummaryTotalRow(rowValues: string[]): boolean {
  const nonEmpty = rowValues.map((v) => v.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  const first = (rowValues[0] || nonEmpty[0] || "").trim();
  return /^(?:grand\s+)?(?:sub\s*)?total\b|^closing\s+summary\b/i.test(first);
}

/**
 * Parses CSV/TSV text, pasted tabular text, or .xlsx/.xlsm binary bytes into a normalized table.
 */
export function parseTabularInput(input: {
  bytes?: Uint8Array;
  text?: string;
  filename?: string;
}): ParsedTable {
  const filename = (input.filename || "pasted_data.csv").trim();
  const ext = filename.includes(".")
    ? filename.toLowerCase().split(".").pop() || ""
    : "";
  const warnings: string[] = [];

  let matrix: string[][] = [];
  let sheetName = "Sheet1";

  const looksLikeZip =
    input.bytes &&
    input.bytes.length >= 4 &&
    input.bytes[0] === 0x50 &&
    input.bytes[1] === 0x4b;
  const looksLikeLegacyXls =
    input.bytes &&
    input.bytes.length >= 4 &&
    input.bytes[0] === 0xd0 &&
    input.bytes[1] === 0xcf;

  if (
    ext === "xlsx" ||
    ext === "xlsm" ||
    ext === "xls" ||
    looksLikeZip ||
    looksLikeLegacyXls
  ) {
    if (!input.bytes) {
      throw new Error("Binary bytes are required to read an Excel workbook.");
    }
    const wb = readXlsxWorkbook(input.bytes);
    warnings.push(...wb.warnings);
    const chosen =
      wb.sheets.find((s) =>
        s.rows.some((r) => r.filter((c) => (c ?? "").trim() !== "").length >= 2)
      ) || wb.sheets[0];
    sheetName = chosen.name;
    matrix = chosen.rows;
  } else {
    const text =
      input.text !== undefined
        ? input.text
        : input.bytes
          ? strFromU8(input.bytes)
          : "";
    matrix = parseDelimitedTextToMatrix(text);
  }

  if (matrix.length === 0) {
    throw new Error(`No rows found in '${filename}'.`);
  }

  const headerIdx = findHeaderRowIndex(matrix);
  const rawHeaderRow = matrix[headerIdx] ?? [];
  // Trim trailing completely blank header columns
  let maxCol = rawHeaderRow.length;
  for (let r = headerIdx + 1; r < Math.min(matrix.length, headerIdx + 30); r += 1) {
    maxCol = Math.max(maxCol, (matrix[r] ?? []).length);
  }
  while (
    maxCol > 1 &&
    !(rawHeaderRow[maxCol - 1] ?? "").trim() &&
    matrix
      .slice(headerIdx + 1, headerIdx + 25)
      .every((r) => !(r[maxCol - 1] ?? "").trim())
  ) {
    maxCol -= 1;
  }

  const headers = deduplicateHeaders(
    Array.from({ length: maxCol }, (_, i) => rawHeaderRow[i] ?? "")
  );

  const rows: ParsedTableRow[] = [];
  let summaryRowsSkipped = 0;

  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const raw = matrix[r] ?? [];
    const slice = Array.from({ length: headers.length }, (_, i) =>
      (raw[i] ?? "").trim()
    );
    if (slice.every((v) => v === "")) continue;
    if (isSummaryTotalRow(slice)) {
      summaryRowsSkipped += 1;
      continue;
    }
    const cells: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      cells[headers[c]] = slice[c];
    }
    rows.push({
      origRowNumber: r + 1, // 1-based Excel row number
      cells,
    });
  }

  return {
    headers,
    rows,
    preambleRowsStripped: headerIdx,
    summaryRowsSkipped,
    sheetName,
    detectedCurrency: detectCurrencyFromMatrix(matrix),
    warnings,
  };
}

/**
 * Picks the first matching column header using ordered regex patterns.
 */
export function pickColumn(
  headers: string[],
  patterns: RegExp[]
): string | null {
  for (const rx of patterns) {
    for (const h of headers) {
      if (rx.test(h.trim().toLowerCase())) {
        return h;
      }
    }
  }
  return null;
}

/**
 * Parses Indian/Global currency & percentage strings into a finite number.
 * Handles: "₹1,48,000.00", "(16,120.00)", "24,500.00 Dr", "24,500.00 Cr", "18%", "1200-".
 */
export function parseCleanNumber(
  raw: unknown,
  opts?: { interpretDrNegative?: boolean }
): { value: number; valid: boolean; tag: "DR" | "CR" | null } {
  if (raw === null || raw === undefined || typeof raw === "boolean") {
    return { value: 0, valid: false, tag: null };
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw)
      ? { value: raw, valid: true, tag: null }
      : { value: 0, valid: false, tag: null };
  }
  let s = String(raw).trim();
  if (!s || /^(?:nan|none|null|na|n\/a|-|--|—)$/i.test(s)) {
    return { value: 0, valid: false, tag: null };
  }

  let tag: "DR" | "CR" | null = null;
  if (/(?:\b|(?<=\d))dr\.?$/i.test(s) || /^dr\.?\s+/i.test(s)) {
    tag = "DR";
  } else if (/(?:\b|(?<=\d))cr\.?$/i.test(s) || /^cr\.?\s+/i.test(s)) {
    tag = "CR";
  }

  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (s.endsWith("-")) {
    negative = true;
    s = s.slice(0, -1).trim();
  }

  const cleaned = s
    .replace(/\b(?:INR|USD|EUR|GBP|Rs|Dr|Cr)\b\.?/gi, " ")
    .replace(/(?<=\d)(?:Dr|Cr)\.?$/i, "")
    .replace(/[₹$€£¥,\s%\u00a0]/g, "");
  if (!cleaned || !/^[+-]?\d*(?:\.\d+)?$/.test(cleaned)) {
    return { value: 0, valid: false, tag };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { value: 0, valid: false, tag };
  }
  let finalVal = negative ? -Math.abs(num) : num;
  if (opts?.interpretDrNegative && tag === "DR" && finalVal > 0) {
    finalVal = -finalVal;
  }
  return { value: finalVal, valid: true, tag };
}

function buildValidIso(
  year: number,
  month: number,
  day: number,
  timeSuffix = ""
): string | null {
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
  const isoDate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return timeSuffix ? `${isoDate}T${timeSuffix}` : isoDate;
}

/**
 * Parses ISO, Indian DD/MM/YYYY, DD-MM-YYYY, DD-MMM-YYYY, or datetime strings into
 * YYYY-MM-DD (or YYYY-MM-DDTHH:MM:SS when keepTime=true).
 */
export function normalizeIndianDateIso(
  raw: unknown,
  keepTime = false
): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // Strip ISO fractional seconds / timezone only when attached to a time component
  const cleaned = s
    .replace(
      /([T\s]\d{1,2}:\d{2}(?::\d{2})?)(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/,
      "$1"
    )
    .trim();
  let datePart = cleaned;
  let timePart = "00:00:00";

  const splitDt = /^([^\sT]+)[T\s]+(\d{1,2}:\d{2}(?::\d{2})?)$/.exec(cleaned);
  if (splitDt) {
    datePart = splitDt[1];
    const tPieces = splitDt[2].split(":");
    timePart = `${tPieces[0].padStart(2, "0")}:${tPieces[1].padStart(2, "0")}:${(tPieces[2] || "00").padStart(2, "0")}`;
  }

  const suffix = keepTime ? timePart : "";

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(datePart);
  if (m) {
    return buildValidIso(Number(m[1]), Number(m[2]), Number(m[3]), suffix);
  }

  // DD/MM/YYYY, DD-MM-YYYY, or DD.MM.YYYY (Indian primary)
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(datePart);
  if (m) {
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    const y = Number(m[3]);
    // Standard Indian DD/MM/YYYY; fallback to MM/DD/YYYY only if p2 > 12 and p1 <= 12
    if (p2 > 12 && p1 <= 12) {
      return buildValidIso(y, p1, p2, suffix);
    }
    return buildValidIso(y, p2, p1, suffix);
  }

  // DD-MMM-YYYY, DD MMM YYYY, or DD.MMM.YYYY (e.g., 14-Nov-2026 or 14 Nov 2026)
  m = /^(\d{1,2})[-\s.]([A-Za-z]{3,4})[-\s.](\d{2,4})$/.exec(datePart);
  if (m) {
    const mon = MONTH_MAP[m[2].toLowerCase()];
    if (mon) {
      const yNum = Number(m[3]);
      const fullYear = yNum < 100 ? 2000 + yNum : yNum;
      return buildValidIso(fullYear, mon, Number(m[1]), suffix);
    }
  }

  return null;
}

export function isoToDdmmyyyy(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}
