"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Database,
  Download,
  Lock,
  Moon,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import {
  clearBrowserWorkspaceCache,
  exportWorkspaceBackupJsonString,
  importWorkspaceBackupJsonString,
  useBrowserWorkspace,
} from "@/lib/browserWorkspace";
import { SITE_CONFIG } from "@/lib/siteConfig";
import { triggerBlobDownload } from "@/lib/spreadsheetSecurity";

interface RuleFolioHeaderProps {
  activeRoute: "/" | "/terms";
  onLogoClick?: () => void;
}

export function RuleFolioHeader({
  activeRoute,
  onLogoClick,
}: RuleFolioHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const { workspace, updateSellerProfile } = useBrowserWorkspace();

  const [cacheOpen, setCacheOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );
  const importRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!cacheOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCacheOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setCacheOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [cacheOpen]);

  const handleThemeRipple = (e: React.MouseEvent<HTMLButtonElement>) => {
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    if (
      typeof window === "undefined" ||
      !doc.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      toggleTheme();
      return;
    }
    const x = e.clientX;
    const y = e.clientY;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );
    const transition = doc.startViewTransition(() => {
      toggleTheme();
    });
    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 380,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          pseudoElement: "::view-transition-new(root)",
        }
      );
    });
  };

  const handleExportBackup = () => {
    const json = exportWorkspaceBackupJsonString();
    const today = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(
      json,
      `RuleFolio_Workspace_Backup_${today}.json`,
      "application/json;charset=utf-8"
    );
    setNotice({ kind: "ok", text: "Exported local backup JSON." });
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      importWorkspaceBackupJsonString(text);
      setNotice({ kind: "ok", text: "Restored browser workspace from backup." });
    } catch (err: unknown) {
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not restore backup JSON.",
      });
    }
  };

  const handleClearCache = () => {
    clearBrowserWorkspaceCache();
    setConfirmClear(false);
    setNotice({ kind: "ok", text: "Cleared all local browser drafts and reset defaults." });
  };

  const headerCls = isDark
    ? "border-[#c8a464]/18 bg-[#121110]/92 text-[#f4efe6]"
    : "border-[#8f6a2a]/18 bg-[#f5f1e8]/92 text-[#181512]";
  const popoverCls = isDark
    ? "border-[#c8a464]/30 bg-[#1a1816] text-[#f4efe6]"
    : "border-[#8f6a2a]/28 bg-[#ffffff] text-[#181512]";
  const insetCls = isDark
    ? "border-[#c8a464]/20 bg-[#121110] text-[#f4efe6]"
    : "border-[#8f6a2a]/18 bg-[#f5f1e8] text-[#181512]";
  const mutedCls = isDark ? "text-[#b7afa2]" : "text-[#4a453e]";
  const brassText = isDark ? "text-[#c8a464]" : "text-[#8f6a2a]";
  const greenText = isDark ? "text-[#10b981]" : "text-[#059669]";
  const redText = isDark ? "text-[#f43f5e]" : "text-[#e11d48]";
  const mainCta = isDark
    ? "bg-[#c8a464] text-[#121110] hover:bg-[#d8b476]"
    : "bg-[#181512] text-[#faf7f2] hover:bg-[#302a23]";

  return (
    <header
      className={`no-print sticky top-0 z-30 h-[52px] border-b backdrop-blur-md transition-colors ${headerCls}`}
    >
      <div className="mx-auto flex h-full max-w-[1320px] items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
        {/* Left: Wordmark + On-Device Privacy Pill */}
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            prefetch={false}
            onClick={onLogoClick}
            className="flex shrink-0 items-center gap-2 focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 items-center justify-center rounded border font-mono text-[11px] font-semibold ${
                isDark
                  ? "border-[#c8a464]/50 bg-[#1a1816] text-[#c8a464]"
                  : "border-[#8f6a2a]/45 bg-[#ffffff] text-[#8f6a2a]"
              }`}
            >
              RF
            </span>
            <span className="font-sans text-[15px] font-semibold tracking-[-0.02em]">
              {SITE_CONFIG.brandName}
            </span>
          </Link>

          <span
            className={`hidden items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] sm:inline-flex ${insetCls} ${mutedCls}`}
          >
            <Lock className={`h-3 w-3 shrink-0 ${brassText}`} />
            <span className="hidden md:inline">{SITE_CONFIG.onDeviceBadge}</span>
            <span className="md:hidden">{SITE_CONFIG.onDeviceShortBadge}</span>
          </span>
        </div>

        {/* Right: Saved in Browser Popover + Theme Toggle + Terms */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              aria-expanded={cacheOpen}
              aria-label="Browser cache workspace settings"
              onClick={() => {
                setCacheOpen((v) => !v);
                setConfirmClear(false);
                setNotice(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${insetCls}`}
            >
              <Database className={`h-3.5 w-3.5 ${greenText}`} />
              <span className="hidden xs:inline sm:inline">Saved in Browser</span>
              <span className="sm:hidden">Cache</span>
            </button>

            {cacheOpen && (
              <div
                role="dialog"
                aria-label="Browser-local workspace defaults and backup"
                className={`absolute right-0 top-10 z-50 w-[300px] max-w-[calc(100vw-24px)] space-y-3 rounded-lg border p-4 text-xs shadow-lg sm:w-[340px] ${popoverCls}`}
              >
                <div className="flex items-center justify-between border-b border-current/12 pb-2">
                  <div>
                    <div className="font-semibold">No-Login Browser Workspace</div>
                    <div className={`text-[10px] ${mutedCls}`}>
                      Stored strictly in this browser&apos;s localStorage
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close workspace menu"
                    onClick={() => setCacheOpen(false)}
                    className="rounded p-1 opacity-75 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Quick Seller Profile Defaults */}
                <div className="space-y-2">
                  <div className={`font-mono text-[10px] uppercase tracking-wider ${brassText}`}>
                    My Business Defaults (Auto-Saved)
                  </div>
                  <label className="block">
                    <span className={`text-[10px] ${mutedCls}`}>Business Name</span>
                    <input
                      type="text"
                      aria-label="Workspace default business name"
                      value={workspace.sellerProfile.businessName}
                      onChange={(e) =>
                        updateSellerProfile({ businessName: e.target.value })
                      }
                      className={`mt-0.5 h-7 w-full rounded border px-2 text-xs ${insetCls}`}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>Seller GSTIN</span>
                      <input
                        type="text"
                        aria-label="Workspace default seller GSTIN"
                        value={workspace.sellerProfile.gstin}
                        onChange={(e) =>
                          updateSellerProfile({ gstin: e.target.value.toUpperCase() })
                        }
                        className={`mt-0.5 h-7 w-full rounded border px-2 font-mono text-[11px] ${insetCls}`}
                      />
                    </label>
                    <label className="block">
                      <span className={`text-[10px] ${mutedCls}`}>UPI ID (VPA)</span>
                      <input
                        type="text"
                        aria-label="Workspace default UPI ID"
                        value={workspace.sellerProfile.upiVpa}
                        onChange={(e) => updateSellerProfile({ upiVpa: e.target.value })}
                        className={`mt-0.5 h-7 w-full rounded border px-2 font-mono text-[11px] ${insetCls}`}
                      />
                    </label>
                  </div>
                </div>

                {/* Export / Restore / Clear Actions */}
                <div className="space-y-2 border-t border-current/12 pt-3">
                  <input
                    ref={importRef}
                    type="file"
                    accept=".json"
                    aria-label="Import RuleFolio workspace backup JSON"
                    className="hidden"
                    onChange={(e) => {
                      void handleImportBackup(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className={`inline-flex h-8 items-center justify-center gap-1 rounded-md px-2.5 text-[11px] font-medium ${mainCta}`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Backup (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => importRef.current?.click()}
                      className={`inline-flex h-8 items-center justify-center gap-1 rounded-md border px-2.5 text-[11px] font-medium ${insetCls}`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Restore (.json)</span>
                    </button>
                  </div>
                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        setConfirmClear(true);
                      }}
                      className={`inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-current/18 px-3 text-[11px] font-medium ${redText}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear Browser Cache</span>
                    </button>
                  ) : (
                    <div
                      role="alertdialog"
                      aria-label="Confirm clearing local browser cache"
                      className={`space-y-2 rounded-md border border-current/25 p-2.5 text-[11px] ${insetCls}`}
                    >
                      <div className="font-medium leading-snug">
                        This erases your saved profile, drafts &amp; cash rows. Download a backup
                        first?
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleClearCache}
                          className={`inline-flex h-8 items-center justify-center rounded border border-current/20 px-2 font-semibold ${redText}`}
                        >
                          Yes, Clear All
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className={`inline-flex h-8 items-center justify-center rounded border border-current/20 px-2 font-medium ${mutedCls}`}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {notice && (
                  <div
                    role="status"
                    className={`flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] ${insetCls} ${
                      notice.kind === "ok" ? greenText : redText
                    }`}
                  >
                    {notice.kind === "ok" && <Check className="h-3.5 w-3.5 shrink-0" />}
                    <span>{notice.text}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <a
            href={SITE_CONFIG.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open RuleFolio source code on GitHub"
            className={`inline-flex h-8 min-w-[32px] items-center justify-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors sm:px-2.5 ${insetCls}`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 shrink-0 fill-current"
            >
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
            </svg>
            <span className="hidden sm:inline">GitHub</span>
          </a>

          <button
            type="button"
            aria-label={isDark ? "Switch to light parchment theme" : "Switch to dark noir theme"}
            onClick={handleThemeRipple}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${insetCls}`}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <Link
            href={activeRoute === "/terms" ? "/" : "/terms"}
            prefetch={false}
            className={`inline-flex h-8 items-center rounded-md border px-2.5 text-[11px] font-medium transition-colors ${insetCls}`}
          >
            {activeRoute === "/terms" ? "Workbench" : "Terms"}
          </Link>
        </div>
      </div>
    </header>
  );
}
