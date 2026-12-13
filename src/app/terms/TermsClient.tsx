"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Code2, Lock, Mail, ShieldCheck } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { RuleFolioHeader } from "@/components/rulefolio/RuleFolioHeader";
import { SITE_CONFIG } from "@/lib/siteConfig";

export function TermsClient() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  useEffect(() => {
    document.title = "Open-Source Terms, MIT License & Browser-Local Privacy | RuleFolio";
  }, []);

  const cardCls = isDark
    ? "border-[#c8a464]/22 bg-[#1a1816]/94 text-[#f4efe6]"
    : "border-[#8f6a2a]/20 bg-[#ffffff]/96 text-[#181512]";
  const insetCls = isDark
    ? "border-[#c8a464]/18 bg-[#121110]/90 text-[#f4efe6]"
    : "border-[#8f6a2a]/18 bg-[#f5f1e8]/90 text-[#181512]";
  const mutedCls = isDark ? "text-[#b7afa2]" : "text-[#4a453e]";
  const brassText = isDark ? "text-[#c8a464]" : "text-[#8f6a2a]";

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isDark ? "noir-bg-dark text-[#f4efe6]" : "noir-bg-light text-[#181512]"
      }`}
    >
      <RuleFolioHeader activeRoute="/terms" />

      <main className="mx-auto max-w-[860px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        <div>
          <Link
            href="/"
            prefetch={false}
            className={`inline-flex min-h-[28px] items-center gap-1.5 text-xs font-medium hover:underline ${brassText}`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to RuleFolio Workbench</span>
          </Link>
          <h1 className="mt-3 font-serif text-3xl sm:text-4xl">
            Terms of Use, Browser-Local Privacy &amp; Zero-Liability Notice
          </h1>
          <p className={`mt-2 text-xs ${mutedCls}`}>
            Effective Date: December 2026 · Open-Source Educational &amp; Research Project (MIT License · ₹0 / $0 Non-Commercial)
          </p>
        </div>

        <div className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-xs ${insetCls}`}>
          <Lock className={`h-4 w-4 shrink-0 ${brassText}`} />
          <span>
            <strong>{SITE_CONFIG.onDeviceBadge}.</strong> Every calculation, file parse, and export
            executes strictly inside your own browser tab. You can turn off Wi-Fi / enable Airplane
            Mode after loading the page and inspect <span className="font-mono">F12 → Network</span>{" "}
            to confirm zero outbound data transfers.
          </span>
        </div>

        <section className={`space-y-5 rounded-lg border p-6 text-xs leading-relaxed sm:text-sm ${cardCls}`}>
          <div className="space-y-1.5">
            <h2 className="font-serif text-xl">1. 100% On-Device Privacy &amp; Local Browser Cache</h2>
            <p className={mutedCls}>
              RuleFolio has no backend server, no database, no user accounts, no login forms, no AI
              or LLM API calls, and no third-party tracking scripts or cookies. Files you pick or
              values you type are processed strictly in your browser&apos;s temporary memory and
              never leave your device. To save retyping across visits, RuleFolio optionally caches
              your business defaults and drafts inside your own browser&apos;s{" "}
              <span className="font-mono">localStorage</span>; you can export a local JSON backup or
              wipe everything after confirmation using the{" "}
              <strong>Saved in Browser → Clear Browser Cache</strong> control in the top bar.
            </p>
          </div>

          <div className="space-y-1.5 border-t border-current/10 pt-4">
            <h2 className="font-serif text-xl">
              2. Open-Source Educational &amp; Research Project (MIT License, &ldquo;As-Is&rdquo;, ₹0 Liability)
            </h2>
            <p className={mutedCls}>
              RuleFolio is a non-commercial educational and research project released publicly
              under the <strong>MIT License</strong> (zero monetization, zero ads, zero paid
              plans — anyone is welcome to inspect, copy, learn from, fork, or self-host the
              codebase). The hosted static workbench is provided strictly free of charge (₹0 / $0)
              on an &ldquo;AS-IS&rdquo; and &ldquo;AS-AVAILABLE&rdquo; basis without warranties of
              any kind (express, implied, or statutory, including accuracy, completeness, or fitness
              for a particular regulatory purpose). To the maximum extent permitted by applicable
              law, the maximum aggregate liability for any claim arising out of or relating to use
              of RuleFolio or any exported draft file is strictly{" "}
              <strong>₹0.00 (Zero Rupees)</strong>. You are solely responsible for independently
              verifying all calculations, tax slabs, GSTIN statuses, JSON/XML structures, and
              accounting entries before relying on them in business operations or statutory filings.
            </p>
          </div>

          <div className="space-y-1.5 border-t border-current/10 pt-4">
            <h2 className="font-serif text-xl">
              3. Not a Statutory Audit, Tax, Legal, IRP, or Payment Service
            </h2>
            <p className={mutedCls}>
              RuleFolio is <strong>not</strong> a Chartered Accountancy firm and does not perform
              statutory audits, tax certifications, MCA Rule 3(1) edit-log attestations, or
              financial/legal advice (Chartered Accountants Act, 1949). All outputs are neutral
              mathematical diagnostic drafts generated locally from your own inputs. Specifically:
            </p>
            <ul className={`list-disc space-y-1 pl-5 ${mutedCls}`}>
              <li>
                <strong>Draft e-Invoice JSON:</strong> Offline schema formatter only — RuleFolio is
                not an NIC Invoice Registration Portal (IRP) or GSP and does not issue legal IRNs or
                signed QR codes under CGST Rule 48(4).
              </li>
              <li>
                <strong>Offline GSTIN Check:</strong> Checks mathematical Mod-36 checksum and state
                structure locally only — does not query live active/cancelled status on{" "}
                <span className="font-mono">gst.gov.in</span>.
              </li>
              <li>
                <strong>Local UPI QR:</strong> Encodes your typed UPI ID and invoice total directly
                in your browser — RuleFolio is not a bank, NPCI participant, or RBI Payment
                Aggregator and never initiates, settles, or verifies payments.
              </li>
              <li>
                <strong>Inventory &amp; Payout Tools:</strong> FIFO/FEFO arithmetic drafts do not
                compute Ind AS 2 NRV write-downs and are not CDSCO/clinical batch-release systems.
                Marketplace presets and tax-reserve sliders are editable illustrations only.
              </li>
            </ul>
          </div>

          <div className="space-y-1.5 border-t border-current/10 pt-4">
            <h2 className="font-serif text-xl">4. Security &amp; Macro-Free File Handling</h2>
            <p className={mutedCls}>
              Spreadsheet parsing uses MIT-licensed client code that reads raw cell values only
              (ignoring VBA macros in <span className="font-mono">.xlsm</span> files) and emits
              macro-free <span className="font-mono">.xlsx</span>,{" "}
              <span className="font-mono">.csv</span>, <span className="font-mono">.xml</span>,
              and <span className="font-mono">.json</span> downloads with CWE-1236 formula-injection
              neutralization.
            </p>
          </div>

          <div className="space-y-1.5 border-t border-current/10 pt-4">
            <h2 className="font-serif text-xl">5. Independent Non-Affiliation Notice</h2>
            <p className={mutedCls}>
              RuleFolio is an independent open-source project and is not affiliated with, sponsored
              by, or endorsed by the Goods and Services Tax Network (GSTN), National Informatics
              Centre (NIC), National Payments Corporation of India (NPCI), Tally Solutions Pvt.
              Ltd. (TallyPrime), Amazon, Flipkart, Shopify, Swiggy, or Zomato. All third-party
              names are used strictly in a nominative, descriptive sense to indicate format
              compatibility or editable fee presets.
            </p>
          </div>

          <div className="space-y-2 border-t border-current/10 pt-4">
            <h2 className="font-serif text-xl">
              6. Active Maintenance, Suggestions &amp; Direct Contact
            </h2>
            <p className={mutedCls}>
              Although RuleFolio is non-commercial and community-oriented, it is actively
              maintained for long-term usefulness. If you have an idea for a new calculator, spot
              an edge case, or want a rule update that adds practical value, email the maintainer
              directly or open an issue on GitHub:
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <a
                href={`mailto:${SITE_CONFIG.contactEmail}?subject=${encodeURIComponent("RuleFolio Feedback / Feature Idea")}`}
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-3 py-1 font-mono font-medium transition-colors hover:opacity-90 ${insetCls} ${brassText}`}
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span>{SITE_CONFIG.contactEmail}</span>
              </a>
              <a
                href={SITE_CONFIG.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[28px] items-center gap-1.5 rounded border px-3 py-1 font-medium transition-colors hover:opacity-90 ${insetCls} ${mutedCls}`}
              >
                <Code2 className="h-3.5 w-3.5 shrink-0" />
                <span>github.com/abhishm23/RuleFolio</span>
              </a>
            </div>
          </div>
        </section>

        <div className={`flex flex-wrap items-center gap-2 text-xs ${mutedCls}`}>
          <ShieldCheck className={`h-4 w-4 shrink-0 ${brassText}`} />
          <span>
            RuleFolio · Open-Source MIT Educational &amp; Research Utility ·{" "}
            {SITE_CONFIG.contactEmail}
          </span>
        </div>
      </main>
    </div>
  );
}
