# Contributing to RuleFolio

Thanks for helping improve RuleFolio! Whether you use the calculators every week or read the TypeScript code for research, suggestions and pull requests are always welcome.

## Two Ways to Suggest Improvements

1. **Email directly (no GitHub account needed):** Send your suggestion, bug report, or edge-case example to **[rulefolio@proton.me](mailto:rulefolio@proton.me)**.
2. **Open a GitHub Issue or Pull Request:** Use the issue templates under `.github/ISSUE_TEMPLATE/`.

## Core Project Principles

Before modifying code or proposing an addition, please keep these rules intact:

1. **100% Browser-Local (Zero Backend / Zero AI / Zero Uploads):** Never add external API `fetch()` calls, LLM integrations, telemetry/analytics trackers, logins, or remote storage. Strict `connect-src 'self'` CSP must remain intact.
2. **Deterministic Fixed-Point Math:** Monetary and tax calculations must use integer minor units (`ROUND_HALF_UP`) in [`src/lib/financeMath.ts`](./src/lib/financeMath.ts) or [`src/lib/rulefolioEngines.ts`](./src/lib/rulefolioEngines.ts) — avoid binary floating-point rounding drift.
3. **Security & Macro-Free Exports:** Never use `eval()` or `new Function()`. Read raw cell values only (ignore macros in `.xlsm`) and pass all tabular cell exports through [`src/lib/spreadsheetSecurity.ts`](./src/lib/spreadsheetSecurity.ts) (CWE-1236 neutralization).
4. **Neutral Diagnostic Copy:** Outputs are local diagnostic drafts, never statutory audits or legal accusations. Keep non-affiliation and independent-verification notices clear.
5. **Dual-Theme & Mobile Support:** Ensure UI changes render cleanly in both Dark and Light themes at desktop (`1440px`), mobile (`390px`, zero horizontal overflow, `>= 24px` touch targets), and `@media print` where applicable.

## Local Development Checks

Run all checks before submitting a pull request:

```bash
npx tsc --noEmit
npm run lint
node scripts/verify-finance-math.mjs
npm run build
node scripts/verify-seo-and-build.mjs
```
