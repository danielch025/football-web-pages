// STEP 0 PLACEHOLDER PAGE — not a real homepage.
// This file exists only so the Step 0 skeleton builds and renders. It shows no
// predictions, no fixtures and no fabricated data: the numbers below count the
// migration itself (12 reused components, 143 golden tests), not matches.
// Replaced by the real homepage in Step 6 (r2 §5). Data-driven components
// (MatchCard, PortalMatchday, LiveTicker, MatchOddsChecker, ParlayBuilder,
// CalibrationChart, Crest) are present in app/components and type-checked, but
// are NOT rendered with data here — they get their frozen-contract data in
// Steps 1–8. Nothing on this page may be read as a prediction.
import { CountUp } from "./components/CountUp";
import { LiveClock } from "./components/LiveClock";

export default function Step0PlaceholderPage() {
  return (
    <main>
      <h1>足球预测 · Football Intelligence</h1>
      <p>
        Step 0 占位页面：迁移工程骨架已建立，六页内容尚未接入。
        本页不展示任何预测，不虚构任何比赛。
      </p>
      <p>
        <LiveClock />
      </p>
      <ul>
        <li>复用组件：<CountUp end={12} /> 个（直接复用 2 个，改后复用 10 个）</li>
        <li>黄金测试：<CountUp end={143} /> 项（Step 10 在新输出上重跑）</li>
      </ul>
      <p>下一步：Step 0.5 七项技术可行性验证全部通过后，进入 Step 1 数据层。</p>
    </main>
  );
}
