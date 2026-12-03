// Step 6 — P1 首页 / (r2 §5 Step 6, §2.2; HOMEPAGE_CONTRACT v1.1).
// Status overview assembled from the frozen contracts only: the three
// status questions (official list usable? / model state? / blockers?),
// today's on-sale matches (MatchCard/LiveTicker/CountUp assembly per
// r2 §2.2 — TodayPortal is NOT used), and the shortcuts card. All
// numbers and wording come from status.json + homepage_contract.json via
// the Step 1 data layer; nothing is invented. With the current frozen
// batch the status is DATA_NOT_READY and the list is empty, so the page
// shows the empty state and the real reason — no matches, no odds, no
// scores, no probabilities, no recommendations. When the status becomes
// DATA_READY with fixtures on sale, the same page shows the matchday
// groups instead (no code change needed).
//
// Two deliberate omissions, both recorded in STEP6_COMPLETION_REPORT.md:
// - The v9 page's "完整集成只在 B2/B10 的 P0 阻断解除……" sentence is
//   in no frozen contract, so it is not rendered. It belongs in a
//   contract revision, not hardcoded copy.
// - The v9 page's runtime fetch of data/status.json (banner on change)
//   is not reproduced: the static export serves no data/status.json at
//   runtime, and r2 §3.3 freshness disclosure (batch id, data date,
//   build time in the footer) is the mechanism instead.
// LiveClock is kept on this page (it rendered only on the Step 0
// placeholder before; r2 §2.2 maps it to the site-wide top clock).
import Link from "next/link";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import { groupFixturesByMatchday } from "@/lib/matchday";
import { CountUp } from "./components/CountUp";
import { LiveClock } from "./components/LiveClock";
import { LiveTicker } from "./components/LiveTicker";
import { PortalMatchday } from "./components/PortalMatchday";

/** Contract shortcut page number → new Next.js route (r2 §4.2).
 *  The contract still carries the v9-era hrefs (matches.html etc.);
 *  internal navigation uses the new routes, and the .html compat pages
 *  point at the same routes. A shortcut page with no mapping here fails
 *  the build instead of rendering a dead link. */
const SHORTCUT_ROUTES: Record<number, string> = {
  2: "/matches/",
  3: "/match/",
  4: "/picks/",
  5: "/history/",
  6: "/model/",
};

/** Status banner copy, keyed on the frozen status enum (v9 banner
 *  wording). These are fixed UI sentences for the four known states,
 *  not data — the data (status, reason, date, counts) comes from the
 *  frozen batch and is shown alongside. */
function bannerFor(status: string): { big: string; text: string } {
  switch (status) {
    case "DATA_NOT_READY":
      return {
        big: "官方清单暂未接通",
        text: "今日官方在售清单不可用，无法展示任何在售比赛与预测。",
      };
    case "SOURCE_UNAVAILABLE":
      return {
        big: "状态不可用",
        text: "官方数据源不可达，无法确认今日清单状态。",
      };
    case "STALE_LIST":
      return {
        big: "清单已过期",
        text: "官方在售清单已过期，预测已拒绝展示，等清单刷新后再看。",
      };
    case "DATA_READY":
      return {
        big: "官方清单已接通",
        /* UI fix 2026-12-03 (round 4, issue 5): was "今日在售比赛见下方" —
           the only fixture kicks off tomorrow (12-04 04:00), not today. */
        text: "官方在售清单已接通，在售比赛见下方。",
      };
    default:
      return {
        big: "状态不可用",
        text: "数据状态未知，无法确认今日清单状态。",
      };
  }
}

export default function HomePage() {
  const { status, fixtures, batch, homepage, dataReady } = getFrozenData();
  const banner = bannerFor(status.status);
  const groups = groupFixturesByMatchday(fixtures);
  const shortcuts = homepage.shortcuts.map((s) => {
    const href = SHORTCUT_ROUTES[s.page];
    if (!href) {
      throw new Error(`homepage shortcut page ${s.page} (${s.label}) has no route mapping`);
    }
    return { ...s, href };
  });
  // Phone UX 2026-12-03 (audit P3): the per-match "截止时间未冻结"
  // label is gone; the cutoff state is said once here instead.
  const allCutoffNull = fixtures.length > 0 && fixtures.every((f) => !f.sale_cutoff);
  // UI fix 2026-12-03 (round 7, issue 4): the frozen reason carries the
  // internal capture id (v26-…); the open "数据状态" section shows the
  // reason without it, and the id is shown inside the closed "技术细节"
  // fold instead. The contract text is never rewritten — only the
  // capture-id token (with its "，批次" label) is moved. If a future
  // batch's reason carries no capture id, the reason renders as-is and
  // nothing extra appears in the fold.
  const CAPTURE_ID_RE = /v26-\d{8}-\d{6}-[0-9a-f]{6}/;
  const captureId = homepage.listUsable.reason.match(CAPTURE_ID_RE)?.[0] ?? null;
  const reasonPublic = captureId
    ? homepage.listUsable.reason
        .replace(/，批次\s*v26-\d{8}-\d{6}-[0-9a-f]{6}/, "")
        .replace(CAPTURE_ID_RE, "")
    : homepage.listUsable.reason;
  // UI fix 2026-12-03 (round 7, issue 5): the on-sale matches this batch
  // did not predict — same structured field /matches/ lists
  // (status.uncoveredOnSale, emitted by daily_build.py).
  const uncovered = status.uncoveredOnSale;
  const missingCount = homepage.listUsable.verifiedOnSaleMatches - fixtures.length;

  return (
    <main>
      {/* Phone UX follow-up 2026-12-03: on phones the h1 + tagline are
          hidden (CSS .home-title/.home-tagline) — the header brand and
          the tab bar already identify the page, and the two lines cost
          ~125px of the first screen before any match appears. The text
          stays in the DOM. */}
      <h1 className="home-title">首页</h1>
      <p className="home-tagline">正式预测 · 数据以冻结合同为准，赛前冻结、可结算核账。</p>

      {/* Phone UX 2026-12-03 (audit P1/P2): matches first — the compact
          status strip sits above them and the three status sections are
          folded into the "数据状态" collapsible below, so the first
          screen shows matches instead of status text. */}
      <section className="status-strip" aria-label="数据状态">
        <p className="status-strip-clock">
          <LiveClock />
        </p>
        <p className="status-strip-banner">
          <b>{banner.big}</b> — {banner.text}
        </p>
        <p className="status-strip-facts">
          {/* UI fix 2026-12-03 (round 5, issue 1): the strip used to say
              "在售 1 场" while the coverage line below said "官方清单在售
              4 场" — the two numbers count different things (predicted vs
              on sale) but read as a contradiction. The strip now states
              both, from the same frozen contracts. Issue 3: the raw enum
              is replaced by the Chinese label (statusLabel). */}
          数据状态：<b>{statusLabel(status.status)}</b> · 数据日期：{status.date} ·
          冻结批次：{batch.batch_id} · 在售 {homepage.listUsable.verifiedOnSaleMatches} 场 · 本批已出预测 {fixtures.length} 场
        </p>
        {allCutoffNull && (
          <p className="status-strip-note">销售截止：官方未提供。</p>
        )}
        {dataReady && (
          <p className="status-strip-link">
            <Link href="/matches/">查看全部在售 →</Link>
          </p>
        )}
      </section>

      <section>
        {/* UI fix 2026-12-03 (round 4, issue 5): the heading was "今日场次"
            but the only fixture kicks off tomorrow (12-04 04:00) — it must
            not count as today. Renamed to "在售场次"; the group below is
            already titled by kickoff date ("12月4日周五"). The coverage is
            stated honestly: verified on-sale count vs predicted count,
            both from the frozen contracts — a single match is never
            packaged as a complete day. */}
        <h2>在售场次</h2>
        {fixtures.length > 0 && (
          <p className="coverage-note">
            官方清单在售 {homepage.listUsable.verifiedOnSaleMatches} 场，本批已出预测{" "}
            {fixtures.length} 场。比赛按开球日期归属，见下方各比赛日分组。
          </p>
        )}
        {fixtures.length > 0 && <LiveTicker fixtures={fixtures} />}
        {fixtures.length === 0 && <p>当前没有在售比赛。</p>}
        {groups.map((g, i) => (
          <PortalMatchday
            key={g.key}
            fixtures={g.fixtures}
            title={g.title}
            description={`${g.fixtures.length} 场 · 按体彩编号排序`}
            showGuide={i === 0}
          />
        ))}
        {/* UI fix 2026-12-03 (round 7, issue 5): the homepage used to say
            only "6 场暂未覆盖" while the six names lived only on /matches/.
            Same section as /matches/ (same frozen field, same reasons),
            so the coverage is named on the first page too. */}
        {status.status === "DATA_READY" && missingCount > 0 && (
          <section aria-label="在售未出预测">
            <h2>在售未出预测（{missingCount} 场）</h2>
            {uncovered.length > 0 ? (
              <table className="data">
                <thead>
                  <tr>
                    <th>体彩编号</th>
                    <th>比赛</th>
                    <th>联赛</th>
                    <th>未覆盖原因</th>
                  </tr>
                </thead>
                <tbody>
                  {uncovered.map((u) => (
                    <tr key={u.sportteryNumber}>
                      <td className="num">{u.sportteryNumber}</td>
                      <td>{u.match}</td>
                      <td>{u.league}</td>
                      <td>
                        {u.reason}
                        {u.alreadyPredicted ? "（上一批已出预测，本批不再重复预测）" : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>
                官方清单在售 {homepage.listUsable.verifiedOnSaleMatches} 场，本批已出预测 {fixtures.length} 场；另{" "}
                {missingCount} 场未在本批预测。其编号、球队与未覆盖原因自下一批次起随冻结数据一并展示——本批冻结数据未包含该结构化字段，不编造名单。
              </p>
            )}
          </section>
        )}
      </section>

      {/* UI fix 2026-12-03 (round 5, issue 6): the "数据状态" section is
          the most important of the three folded sections (it carries the
          on-sale verification), so it now opens by default instead of
          leaving the first screen below the matches empty. */}
      <details className="tech-details" open>
        <summary>数据状态</summary>
        <section>
          <h2>{homepage.listUsable.question}</h2>
          <table className="data kv">
            <tbody>
              <tr>
                <th>清单状态</th>
                <td>
                  {statusLabel(homepage.listUsable.status)}（{homepage.listUsable.answer}）
                </td>
              </tr>
              <tr>
                <th>已核验在售场次</th>
                <td>
                  <CountUp end={homepage.listUsable.verifiedOnSaleMatches} /> 场
                </td>
              </tr>
              <tr>
                <th>原因</th>
                {/* UI fix 2026-12-03 (round 7, issue 4): the frozen reason
                    carries the internal capture id; the open section shows
                    the reason without it (see reasonPublic above), and the
                    id itself lives in the closed "技术细节" fold. */}
                <td>{reasonPublic}</td>
              </tr>
              <tr>
                <th>清单有效期</th>
                <td>{homepage.freshness.listValidityHours} 小时</td>
              </tr>
            </tbody>
          </table>
          <p>{homepage.listUsable.wordingSentence}</p>
          <p>{homepage.freshness.businessRuleNote}</p>
        </section>

        <section>
          <h2>{homepage.modelState.question}</h2>
          <table className="data kv">
            <tbody>
              <tr>
                <th>当前模型</th>
                <td>{homepage.modelState.currentModel}</td>
              </tr>
              <tr>
                <th>候选模型</th>
                <td>{homepage.modelState.candidate}</td>
              </tr>
              <tr>
                <th>融合轨道与半全场</th>
                <td>{homepage.modelState.tracks}</td>
              </tr>
              <tr>
                <th>历史回测</th>
                <td>
                  {homepage.modelState.verifiedHistory.label}{" "}
                  {homepage.modelState.verifiedHistory.rate}
                  （样本：{homepage.modelState.verifiedHistory.sample}；
                  {homepage.modelState.verifiedHistory.note}）
                </td>
              </tr>
            </tbody>
          </table>
          <p>{homepage.modelState.verifiedHistory.source}</p>
        </section>
      </details>

      <section>
        <h2>快速导航</h2>
        {/* UI fix 2026-12-03 (round 5, issue 6): the "去其他页面" row was
            a dot-separated link list that read like a sitemap. Same five
            links, same labels (step6:241 asserts them), now a row of pill
            buttons. The "技术细节" collapsible stays in this section. */}
        <nav className="shortcuts" aria-label="快速导航">
          {shortcuts.map((s) => (
            <Link key={s.page} href={s.href}>{s.label}</Link>
          ))}
        </nav>
        <details className="tech-details">
          <summary>技术细节</summary>
          {/* UI fix 2026-12-03 (round 6, issue 1a): the blockers section
              used to sit inside the open "数据状态" details, so the blocker
              ids (B2/B10/B8b/RFC_3161) showed on load. Moved here, inside
              the closed "技术细节" fold; the ids stay in the DOM (step6:237
              and G107 assert them), the body keeps Chinese wording only. */}
          <section>
            <h2>{homepage.blockers.question}</h2>
            <table className="data kv">
              <tbody>
                {homepage.blockers.remaining.map((b) => (
                  <tr key={b.id}>
                    <th>{b.id}</th>
                    <td>
                      {b.status}（{b.note}）
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>{homepage.blockers.liftedNote}</p>
          </section>
          {/* UI fix 2026-12-03 (round 7, issue 4): the capture id moved
              out of the open "数据状态" section lives here, inside the
              closed fold, next to the other internal ids. */}
          {captureId && (
            <p>捕获批次：{captureId}</p>
          )}
          <h3>页面规则</h3>
          <ul>
            {homepage.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      </section>
    </main>
  );
}
