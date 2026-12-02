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
//     /picks/, /history/, /model/) and the attribution line
//     "界面基于 theopenmodel（MIT）" added (r2 §7.3).
//  6. MainNav is rendered WITHOUT snapshot props (they are optional in the
//     verbatim-copied component); its link items are still the base ones and
//     are replaced with our six pages in Step 2 (r2 §2.2).
//  7. Fonts stay on next/font/google for Step 0 (build-time download). Font
//     localisation via next/font/local with pinned font-file SHAs is a Step 2
//     item (r2 §7.1); Step 0.5 verifies the font chain.
import type { Metadata } from "next";
import Link from "next/link";
import { Barlow_Condensed, IBM_Plex_Mono } from "next/font/google";
import { ScrollFx } from "./components/ScrollFx";
import { MainNav } from "./components/MainNav";
import "./globals.css";

const plex = IBM_Plex_Mono({ weight: ["400", "600"], subsets: ["latin"], variable: "--font-plex", display: "swap" });
const barlow = Barlow_Condensed({ weight: ["500", "600", "700"], subsets: ["latin"], variable: "--font-barlow", display: "swap" });

const SITE = "https://danielch025.github.io/football-web-pages";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: {
    default: "足球预测 · Football Intelligence",
    template: "%s | 足球预测 · Football Intelligence",
  },
  description:
    "竞彩足球预测：冻结赛前数据、固定模板报告、可结算核账。演练版（非生产）。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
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
              <p style={{ margin: "0 0 10px", maxWidth: 430 }}>
                赛前预测在开球前冻结，赛后结算核账；正确与错误的预测都保留可见。
              </p>
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
                界面基于 theopenmodel（MIT）。仅作足球统计预测展示，不是投注或投资建议。
              </p>
            </div>
            <div>
              <h4>六页</h4>
              <ul>
                <li><Link href="/">首页</Link></li>
                <li><Link href="/matches/">竞彩比赛列表</Link></li>
                <li><Link href="/match/">单场详情</Link></li>
                <li><Link href="/picks/">推荐</Link></li>
                <li><Link href="/history/">历史</Link></li>
                <li><Link href="/model/">模型</Link></li>
              </ul>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
