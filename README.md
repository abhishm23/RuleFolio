# RuleFolio

**Open-source educational and research workbench for 100% browser-local business accounting math, GST utilities, and spreadsheet diagnostics.**

[![CI](https://github.com/abhishm23/RuleFolio/actions/workflows/ci.yml/badge.svg)](https://github.com/abhishm23/RuleFolio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C8A464.svg)](./LICENSE)

**Live Workbench:** [https://rulefolio.pages.dev](https://rulefolio.pages.dev)  
**Source & Issues:** [https://github.com/abhishm23/RuleFolio](https://github.com/abhishm23/RuleFolio)  
**Direct Suggestions & Feedback:** [rulefolio@proton.me](mailto:rulefolio@proton.me)

---

## Why RuleFolio Exists

RuleFolio is an open educational and engineering research project built around a simple question: **how far can everyday GST, bookkeeping, and spreadsheet utilities go using strictly deterministic client-side math — with zero servers, zero logins, zero AI hallucinations, and zero monetization?**

Everything runs completely inside your browser tab:

- **100% Client-Side & Airplane-Mode Ready:** Once loaded, turn off Wi-Fi and every calculator, parser, and exporter continues working with **0 outbound network requests** (`connect-src 'self'`).
- **Open Source (MIT) & Zero Monetization:** Free forever with no ads, no paid tiers, no analytics trackers, and no accounts. Anyone is free to use, study, copy, fork, or self-host it.
- **Actively Maintained for the Community:** Have a formula edge case, a new calculator idea, or a workflow improvement that would save you time? Email **[rulefolio@proton.me](mailto:rulefolio@proton.me)** or open a [GitHub Issue](https://github.com/abhishm23/RuleFolio/issues/new/choose) — helpful additions are actively built and shipped.

---

## Included Utilities (11 Browser-Local Tools)

| # | Category | Tool | What It Does Locally |
|---|---|---|---|
| 1 | Billing & Tax | **GST 2.0 Invoice & UPI QR** | `0% / 5% / 18% / 40%` (+ `0.25% / 1.5% / 3%`) slabs, MRP reverse-tax extraction, scannable inline SVG UPI QR, A4 & 80mm thermal `@media print`. |
| 2 | Billing & Tax | **Draft NIC e-Invoice JSON** | Generates draft `INV-01 v1.1` JSON single/batch files with fail-closed validation (GSTIN checksum, 6-digit PIN, HSN, 30-day IRP check). |
| 3 | Billing & Tax | **Offline Bulk GSTIN Check** | Validates up to 1,000 GSTINs locally using the Mod-36 checksum, decodes PAN, entity type, and state code (including `96`). |
| 4 | Recon & Checks | **GSTR-2B / IMS Matcher** | Reconciles local Purchase Registers against GSTR-2B/IMS feeds via normalized invoice tokens, `±₹1` tolerance, and Credit Note handling. |
| 5 | Recon & Checks | **Trial Balance Checker** | Verifies double-entry zero-sum balances (`Sum Dr = Sum Cr`), flags single-leg vouchers, missing parties on AR/AP, and sequence breaks. |
| 6 | Recon & Checks | **Bank / Tally Sheet Cleaner** | Strips statement preamble banners, normalizes Indian dates and `Cr/Dr` amounts, and exports CWE-1236-safe macro-free `.xlsx` / `.csv`. |
| 7 | Cash & Margin | **13-Week Cash Calendar** | Weekly inflow/outflow liquidity timeline with receivable probability sliders, presets, and local CSV import/export. |
| 8 | Cash & Margin | **Payout & Margin Lab** | Interactive models for Discount Reality, Break-Even, Marketplace Net Payout (with 18% fee GST & RTO), Freelancer Rate, and Cash Runway. |
| 9 | Inventory & Tally | **FIFO / FEFO Stock Cost** | Chronological cost-layer COGS & closing stock valuation with negative-stock blocking and 60-day batch-expiry alerts. |
| 10 | Inventory & Tally | **Tally-Compatible XML** | Converts Sales and Purchase registers into zero-sum TallyPrime-compatible XML vouchers locally in the browser. |
| 11 | Sheet Scanner | **Spreadsheet Health Scanner** | Runs 7 deterministic pure-math checks in a Web Worker (duplicates, line-item math, running-balance breaks, GSTINs, negative margins, discount outliers, 80/20 concentration). |

---

## Architecture & Safety Design

- **Fixed-Point Commercial Arithmetic:** All monetary calculations live in deterministic TypeScript modules ([`src/lib/financeMath.ts`](./src/lib/financeMath.ts), [`src/lib/rulefolioEngines.ts`](./src/lib/rulefolioEngines.ts), [`src/lib/sheetScannerEngine.ts`](./src/lib/sheetScannerEngine.ts)) using integer minor units (`ROUND_HALF_UP`) to avoid binary floating-point drift.
- **Web Worker + Lazy Code Splitting:** Heavy tools and `10,000+`-row spreadsheet scans run asynchronously via a singleton Web Worker ([`src/workers/spreadsheet.worker.ts`](./src/workers/spreadsheet.worker.ts)) and cached dynamic imports (`memoLazy`) so initial page load stays fast and offline transitions stay seamless.
- **Macro-Free `.xlsx` & CWE-1236 Sanitization:** Local `.xlsx` parsing and generation use MIT-licensed `fflate` ([`src/lib/xlsxCodec.ts`](./src/lib/xlsxCodec.ts)) reading raw cell values only (ignoring VBA macros in `.xlsm` files) and escaping formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) while preserving plain signed numbers ([`src/lib/spreadsheetSecurity.ts`](./src/lib/spreadsheetSecurity.ts)).
- **No-Login Browser Workspace:** User defaults and drafts persist strictly inside `window.localStorage` (`rulefolio_workspace_v1`) with 1-click JSON Backup, Restore, and Clear Browser Cache controls.

---

## Run Locally or Self-Host

Requires **Node.js 20+** and **npm**.

```bash
git clone https://github.com/abhishm23/RuleFolio.git
cd RuleFolio
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Verification & Static Export (`out/`)

On Linux / macOS:

```bash
npx tsc --noEmit
npm run lint
node scripts/verify-finance-math.mjs
npm run build
node scripts/verify-seo-and-build.mjs
```

On Windows PowerShell 5.1:

```powershell
npx tsc --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/verify-finance-math.mjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$env:NEXT_PUBLIC_SITE_URL="https://rulefolio.pages.dev"
npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/verify-seo-and-build.mjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

`npm run build` outputs a pure static HTML/CSS/JS site into `out/` (including Cloudflare Pages `_headers` from [`public/_headers`](./public/_headers)), which can be hosted for free on Cloudflare Pages, GitHub Pages, Vercel, Netlify, or any static file server.

---

## Suggesting Improvements & Contributing

Feedback from real users, students, accountants, and developers drives what gets built next:

- **Email directly:** Send ideas, bug reports, or new tool requests to **[rulefolio@proton.me](mailto:rulefolio@proton.me)** (no GitHub account required).
- **GitHub Issues & PRs:** Read [CONTRIBUTING.md](./CONTRIBUTING.md) and open an issue or pull request.

---

## Educational Disclaimer & Non-Affiliation

RuleFolio is provided strictly free of charge under the [MIT License](./LICENSE) on an **"AS-IS"** basis for educational, research, and local diagnostic drafting purposes (`₹0` liability). It is **not** a Chartered Accountancy firm, statutory audit service, NIC IRP/GSP, or payment aggregator — verify all numbers, tax rates, and schemas independently before business or portal filing.

RuleFolio is an independent open-source project and is not affiliated with or endorsed by GSTN, NIC, NPCI, Tally Solutions Pvt. Ltd. (TallyPrime), Amazon, Flipkart, Shopify, Swiggy, or Zomato. All third-party names are referenced strictly in a descriptive sense for format compatibility or editable presets.
