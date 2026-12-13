import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(FRONTEND_DIR, "..");
const SRC_DIR = path.join(FRONTEND_DIR, "src");
const OUT_DIR = path.join(FRONTEND_DIR, "out");

function assertFileExists(filePath, label) {
  assert.ok(fs.existsSync(filePath), `Missing ${label}: ${filePath}`);
}

function collectFilesRecursive(dirPath, exts) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, exts));
    } else if (!exts || exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

assertFileExists(OUT_DIR, "static export directory (run next build with output: 'export')");

// 1. Verify out/index.html metadata, JSON-LD, open-source links & strict CSP meta
const indexPath = path.join(OUT_DIR, "index.html");
assertFileExists(indexPath, "index.html");
const indexHtml = fs.readFileSync(indexPath, "utf8");

assert.match(indexHtml, /RuleFolio/, "index.html must contain RuleFolio branding");
assert.match(indexHtml, /rulefolio@proton\.me/, "index.html must contain direct contact email");
assert.match(indexHtml, /github\.com\/abhishm23\/RuleFolio/, "index.html must contain GitHub repository link");
assert.match(indexHtml, /connect-src\s+'self'/i, "index.html missing strict connect-src 'self' CSP meta");
assert.match(indexHtml, /<link[^>]+rel=["']canonical["'][^>]+href=["']https?:\/\/[^"']+["']/i, "index.html missing canonical URL");
assert.match(indexHtml, /property=["']og:title["']/i, "index.html missing og:title");
assert.match(indexHtml, /property=["']og:description["']/i, "index.html missing og:description");
assert.match(indexHtml, /property=["']og:image["']/i, "index.html missing og:image");
assert.match(indexHtml, /name=["']twitter:card["']/i, "index.html missing twitter:card");
assert.match(indexHtml, /application\/ld\+json/i, "index.html missing JSON-LD script");
assert.match(indexHtml, /SoftwareApplication/, "index.html JSON-LD missing SoftwareApplication schema");

// 2. Verify /terms exists and unintended routes are not emitted in out/
const termsCandidates = [
  path.join(OUT_DIR, "terms.html"),
  path.join(OUT_DIR, "terms", "index.html"),
].filter((p) => fs.existsSync(p));
assert.ok(termsCandidates.length > 0, "Missing exported /terms HTML page");
const termsHtml = fs.readFileSync(termsCandidates[0], "utf8");
assert.match(termsHtml, /RuleFolio/, "/terms must reference RuleFolio");
assert.match(termsHtml, /MIT License/i, "/terms must reference MIT License");
assert.match(termsHtml, /rulefolio@proton\.me/i, "/terms must reference contact email");
assert.match(termsHtml, /Zero Liability|₹0/i, "/terms must contain zero-liability notice");

for (const unexpectedRoute of ["about", "contact", "products", "trust", "studio", "tools", "proto"]) {
  assert.ok(!fs.existsSync(path.join(OUT_DIR, `${unexpectedRoute}.html`)), `Unexpected route emitted: ${unexpectedRoute}.html`);
  assert.ok(!fs.existsSync(path.join(OUT_DIR, unexpectedRoute, "index.html")), `Unexpected route emitted: ${unexpectedRoute}/index.html`);
}

// 3. Verify out/robots.txt & out/sitemap.xml (only / and /terms)
const robotsPath = path.join(OUT_DIR, "robots.txt");
assertFileExists(robotsPath, "robots.txt");
const robotsTxt = fs.readFileSync(robotsPath, "utf8");
assert.match(robotsTxt, /Allow:\s*\//i, "robots.txt must allow /");
assert.match(robotsTxt, /Sitemap:\s*https?:\/\/.+\/sitemap\.xml/i, "robots.txt must reference sitemap.xml");

const sitemapPath = path.join(OUT_DIR, "sitemap.xml");
assertFileExists(sitemapPath, "sitemap.xml");
const sitemapXml = fs.readFileSync(sitemapPath, "utf8");
const locMatches = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) => m[1]);
assert.equal(locMatches.length, 2, `Expected strictly 2 routes (/ and /terms) in sitemap.xml, got ${locMatches.length}: ${locMatches.join(", ")}`);
assert.ok(locMatches.some((u) => /\/terms$/i.test(u)), "sitemap.xml missing /terms");

// 4. Verify hosting CSP headers in out/_headers (and firebase.json when present)
const headersPath = path.join(OUT_DIR, "_headers");
assertFileExists(headersPath, "out/_headers");
assert.match(fs.readFileSync(headersPath, "utf8"), /connect-src\s+'self'/, "out/_headers missing connect-src 'self'");

const firebaseJsonPath = path.join(REPO_ROOT, "firebase.json");
if (fs.existsSync(firebaseJsonPath)) {
  assert.match(fs.readFileSync(firebaseJsonPath, "utf8"), /connect-src\s+'self'/, "firebase.json missing connect-src 'self'");
}

// 5. Verify out/og-image.png is a valid PNG (\x89PNG)
const ogImagePath = path.join(OUT_DIR, "og-image.png");
assertFileExists(ogImagePath, "og-image.png");
const ogBuf = fs.readFileSync(ogImagePath);
assert.ok(ogBuf.length > 1000, "og-image.png is unexpectedly small");
assert.equal(ogBuf.subarray(0, 4).toString("binary"), "\x89PNG", "og-image.png missing PNG magic signature");

// 6. Strict zero-backend / zero-eval / neutral-copy scan across src/ and out/
const BANNED_CONTENT_PATTERNS = [
  { label: "127.0.0.1:8000", regex: /127\.0\.0\.1:8000/i },
  { label: "localhost:8000", regex: /localhost:8000/i },
  { label: "Audited by", regex: /Audited by/i },
  { label: "Audit Studio", regex: /Audit Studio/i },
  { label: "Verified Clean", regex: /Verified Clean/i },
  { label: "Tax Evasion", regex: /Tax Evasion/i },
  { label: "split_invoice_evasion", regex: /split_invoice_evasion/i },
  { label: "Balance Tamper", regex: /Balance Tamper/i },
  { label: "balance_tamper", regex: /balance_tamper/i },
  { label: "Bogus", regex: /\bBogus\b/i },
  { label: "FP&A", regex: /FP&A/ },
  { label: "CFO", regex: /\bCFO\b/ },
  { label: "Boardroom Sign-Off", regex: /Boardroom Sign-Off/i },
  { label: "Institutional Desk", regex: /Institutional Desk/i },
  { label: "Free Experimental Project", regex: /Free Experimental Project/i },
];

const SRC_SECURITY_PATTERNS = [
  ...BANNED_CONTENT_PATTERNS,
  { label: "eval(", regex: /\beval\s*\(/ },
  { label: "new Function(", regex: /new\s+Function\s*\(/ },
  { label: "fetch(", regex: /\bfetch\s*\(/ },
];

const srcFiles = collectFilesRecursive(SRC_DIR, [".ts", ".tsx", ".js", ".mjs", ".css"]);
assert.ok(srcFiles.length > 0, "Expected source files under src/");
for (const file of srcFiles) {
  const content = fs.readFileSync(file, "utf8");
  for (const rule of SRC_SECURITY_PATTERNS) {
    assert.ok(
      !rule.regex.test(content),
      `Static check violation in ${path.relative(FRONTEND_DIR, file)}: matched banned pattern '${rule.label}'`
    );
  }
}

const outFiles = collectFilesRecursive(OUT_DIR, [".html", ".js", ".mjs", ".css", ".json", ".txt", ".xml"]);
assert.ok(outFiles.length > 0, "Expected emitted static files under out/");
for (const file of outFiles) {
  const content = fs.readFileSync(file, "utf8");
  for (const rule of BANNED_CONTENT_PATTERNS) {
    assert.ok(
      !rule.regex.test(content),
      `Static check violation in bundle ${path.relative(OUT_DIR, file)}: matched banned pattern '${rule.label}'`
    );
  }
}

// 7. Verify code-splitting chunks were produced (not a single monolith)
const chunkDir = path.join(OUT_DIR, "_next", "static", "chunks");
assertFileExists(chunkDir, "out/_next/static/chunks");
const jsChunks = collectFilesRecursive(chunkDir, [".js"]);
assert.ok(jsChunks.length >= 10, `Expected lazy-split JS chunks (>=10), found ${jsChunks.length}`);

console.log(
  `ALL RULEFOLIO SEO, CSP, STATIC EXPORT & OPEN-SOURCE CHECKS PASSED (${srcFiles.length} src files, ${outFiles.length} out files, ${jsChunks.length} JS chunks scanned).`
);
