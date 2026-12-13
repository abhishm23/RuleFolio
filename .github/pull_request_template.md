## Summary
<!-- Briefly explain what this change adds, fixes, or clarifies. -->

## Checklist
- [ ] Keeps execution 100% browser-local (zero external `fetch()`, zero backend/AI calls)
- [ ] Monetary/tax math uses deterministic fixed-point rounding (`ROUND_HALF_UP`)
- [ ] Tabular exports preserve CWE-1236 sanitization & macro-free `.xlsx` guarantees
- [ ] Verified `npx tsc --noEmit`, `npm run lint`, `node scripts/verify-finance-math.mjs`, `npm run build`, and `node scripts/verify-seo-and-build.mjs`
