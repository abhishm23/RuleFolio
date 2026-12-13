"use client";

import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { RuleFolioHeader } from "@/components/rulefolio/RuleFolioHeader";

export default function NotFound() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const cardCls = isDark
    ? "border-[#c8a464]/24 bg-[#1a1816]/94 text-[#f4efe6]"
    : "border-[#8f6a2a]/22 bg-[#ffffff]/96 text-[#181512]";
  const mutedCls = isDark ? "text-[#b7afa2]" : "text-[#4a453e]";
  const brassText = isDark ? "text-[#c8a464]" : "text-[#8f6a2a]";
  const mainCta = isDark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isDark ? "noir-bg-dark text-[#f4efe6]" : "noir-bg-light text-[#181512]"
      }`}
    >
      <RuleFolioHeader activeRoute="/" />
      <main className="mx-auto flex max-w-[680px] flex-col items-center px-4 py-20 text-center sm:px-6">
        <div className={`w-full rounded-lg border p-8 ${cardCls}`}>
          <div className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-current/20 ${brassText}`}>
            <Compass className="h-5 w-5" />
          </div>
          <div className={`mt-4 font-mono text-xs uppercase tracking-[0.12em] ${brassText}`}>
            404 · Page Not Found
          </div>
          <h1 className="mt-2 font-serif text-3xl">
            This RuleFolio route does not exist
          </h1>
          <p className={`mx-auto mt-2 max-w-[46ch] text-xs leading-relaxed sm:text-sm ${mutedCls}`}>
            All 11 open-source, browser-local GST, ledger, and spreadsheet utilities live on the
            main workbench, and MIT license / privacy terms live on the Terms page.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              prefetch={false}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-4 text-xs font-medium ${mainCta}`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Workbench</span>
            </Link>
            <Link
              href="/terms"
              prefetch={false}
              className={`inline-flex min-h-[36px] items-center rounded-md border border-current/20 px-4 text-xs font-medium ${mutedCls}`}
            >
              View Terms &amp; Privacy
            </Link>
            <a
              href="https://github.com/abhishm23/RuleFolio"
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-[36px] items-center rounded-md border border-current/20 px-4 text-xs font-medium ${mutedCls}`}
            >
              GitHub Source
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
