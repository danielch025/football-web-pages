// Step 0 placeholder shell — ADAPTED copy of theopenmodel app/layout.tsx
// (base commit 37eb014e). Adaptations vs the base file (Step 2 finalises the shell):
//  1. SITE changed to our GitHub Pages project URL.
//  2. <html lang="en"> changed to "zh-CN"; title/description changed to our project.
//  3. Umami analytics script removed (r2 §7.2: delete the reverse proxy; statistics
//     are not a migration requirement — decide separately later, never with
//     private server credentials in frontend code).
//  4. Snapshot link removed: the base imported snapshotDates from @/lib/snapshots
//     and linked the latest daily snapshot. Our frozen snapshots are wired in
//     Step 7; Step 0 has no snapshot data, so no snapshot link is rendered.
//  5. Footer link lists replaced with our six pages (/, /matches/, /match/,
//     /picks/, /history/, /model/). The attribution line
//     "界面基于 theopenmodel（MIT）" was added (r2 §7.3) and removed
//     2026-12-03 per user decision (visible attribution off the pages;
//     repo LICENSE/ATTRIBUTION.md kept).
//  6. MainNav (Step 2, r2 §2.2): six pages in Chinese; the base's snapshot
//     props, marketing CTA and English links are gone (see MainNav.tsx).
//  7. Fonts are localised in Step 2 (r2 §7.1): next/font/local reads the five
//     latin-subset woff2 files in app/fonts/ (pinned SHAs in
//     app/fonts/fonts-manifest.json + OFL license texts). The build no longer
//     downloads fonts from Google Fonts at build time. Only the latin subset
//     is localised: site text is Chinese (system CJK fallback) + Latin; the
//     other Google Fonts subsets (cyrillic, greek, vietnamese, latin-ext) are
//     unused by our content, and next/font/local cannot express unicode-range.
//     CSS variables --font-plex / --font-barlow are unchanged, so globals.css
//     needs no change.
//  8. Step 1 data layer (r2 §3.2/§3.3): the footer shows the frozen batch
//     id, the data state, the data date and the page build time on every
//     page, so stale data can never pass as current. The build time is
//     labelled as such — it is never presented as the data's update time
//     (contracts: display only the official value for data freshness,
//     never build/system time). The batch-manifest SHA was shown here
//     until the 2026-12-03 phone UX fix (audit P11) removed it from the
//     UI; the batch id still identifies the batch.
import type { Metadata } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import { ScrollFx } from "./components/ScrollFx";
import { MainNav, TabBar } from "./components/MainNav";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import "./globals.css";

const plex = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400-latin.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600-latin.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex",
  display: "swap",
});
const barlow = localFont({
  src: [
    { path: "./fonts/barlow-condensed-500-latin.woff2", weight: "500", style: "normal" },
    { path: "./fonts/barlow-condensed-600-latin.woff2", weight: "600", style: "normal" },
    { path: "./fonts/barlow-condensed-700-latin.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-barlow",
  display: "swap",
});

const SITE = "https://danielch025.github.io/football-web-pages";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: {
    default: "足球预测 · Football Intelligence",
    template: "%s | 足球预测 · Football Intelligence",
  },
  description:
    "竞彩足球预测：冻结赛前数据、固定模板报告、可结算核账。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Frozen batch disclosure (r2 §3.2/§3.3), evaluated once at build time.
  const { status, batch, contracts } = getFrozenData();
  // Fastlane 2026-12-25 (content closure): print the frozen contract
  // versions in the footer, read from FrozenData.contracts (parsed from
  // data/batch_manifest.json) — never hard-coded, so a contract bump
  // shows up on every page automatically. Chinese labels for the five
  // known contracts; unknown ids fall back to the raw id.
  const CONTRACT_LABEL_ZH: Record<string, string> = {
    MATCH_DETAIL_CONTRACT: "单场详情",
    HOMEPAGE_CONTRACT: "首页",
    PICKS_CONTRACT: "推荐",
    HISTORY_CONTRACT: "历史结算",
    MODEL_QUALITY_CONTRACT: "模型质量",
  };
  const contractVersions = contracts
    .map((c) => `${CONTRACT_LABEL_ZH[c.contract_id] ?? c.contract_id} v${c.version}`)
    .join(" · ");
  // UI fix 2026-12-03 (round 7, issue 3): the footer build time used to
  // be computed per page at render (new Date()), so pages rendered a
  // second apart showed different times (17:24:54 vs 17:24:55). The build
  // wrapper stamps one time for the whole build in MUSE_BUILD_TIME; the
  // footer reads it, falling back to render time when the wrapper is
  // bypassed (e.g. direct `next build`). This is the page build time,
  // never the data freeze time.
  const buildTime =
    process.env.MUSE_BUILD_TIME ??
    new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date());
  return (
    <html lang="zh-CN" className={`${plex.variable} ${barlow.variable}`}>
      <body>
        <ScrollFx />
        <a className="skip-link" href="#main-content">跳到正文</a>
        <header className="site">
          <div className="wrap inner">
            <Link href="/" className="brand">
              <span className="mark" aria-hidden><i /><i /></span>
              <span className="word">足球预测 · Football Intelligence</span>
            </Link>
            <MainNav />
          </div>
        </header>
        <div id="main-content" tabIndex={-1}>{children}</div>
        <footer className="site">
          <div className="wrap cols">
            <div>
              <Link href="/" className="footer-brand">足球预测 · Football Intelligence</Link>
              <p style={{ margin: "0 0 10px", maxWidth: 560, textWrap: "balance" }}>
                赛前预测在开球前冻结，赛后结算核账；正确与错误的预测都保留可见。
              </p>
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
                仅作足球统计预测展示，不是投注或投资建议。
              </p>
              <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "var(--muted)" }}>
                冻结批次 {batch.batch_id} · 数据状态 {statusLabel(status.status)} · 数据日期 {status.date} ·
                <span style={{ whiteSpace: "nowrap" }}> 页面构建时间 {buildTime}（北京时间）</span>
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--muted)" }}>
                数据合同版本：{contractVersions}
              </p>
            </div>
          </div>
        </footer>
        <TabBar />
      </body>
    </html>
  );
}
