# Step 1 完成报告（数据层，2026-12-02）

## 结论

Step 1 数据层已完成，本地提交（未推送）。`tsc --noEmit` 通过；`npm run build`
通过（两次干净构建）；Step 1 单元检查 74/74 通过；冻结校验（prebuild）在每次
构建中运行并通过。

**门禁重验结论：门禁 3 PASS（附一项已记录的 Next.js 约束与绕行机制），门禁 5 PASS，
门禁 6 BLOCKED（需用户在 Search Console 建属性，步骤见 §5），门禁 7 PASS（附一项
已知未闭合：5 个兼容页的目标路由在 Step 3/5/7/8 接入前不存在）。**

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
 （SHA `051ee089…`）+ 勘误（含“归档补正”）。
- Step 0.5 已完成：门禁 1、2、4 通过；门禁 3/5/6/7 转为 Step 1 出口条件。
- 冻结数据：仓库根目录 `data/` 的 6 份文件（5 份合同 + `status.json`），SHA-256
  与 v9 备份清单（`v9-backup-manifest.md`）逐项一致，构建前后均未改动。

## 冻结数据当前状态（构建输入）

| 文件 | 合同 / 版本 | SHA-256（前 16 位） |
|---|---|---|
| `data/status.json` | 状态 DATA_NOT_READY，`matches: []`（0 场在售） | `4931aedd9547e138…` |
| `data/history_contract.json` | HISTORY_CONTRACT v1.3 | `bf5e72448e3eba61…` |
| `data/homepage_contract.json` | HOMEPAGE_CONTRACT v1.1 | `7a9a209f4dcf12d8…` |
| `data/match_detail_contract.json` | MATCH_DETAIL_CONTRACT v1.2 | `27c224581a63c684…` |
| `data/model_quality_contract.json` | MODEL_QUALITY_CONTRACT v1.0 | `65eb6f9843b00cab…` |
| `data/picks_contract.json` | PICKS_CONTRACT v1.1 | `87f7622669cb713b…` |

状态：`REPLAY_ONLY_NON_PRODUCTION` / `DATA_NOT_READY`，原因
“B2 sporttery list unreachable / B10 automation permission pending”。
**在售比赛 0 场**——这是 Step 1 全部设计决策的出发点：不虚构任何比赛、赔率、
比分或概率；所有页面只呈现冻结状态本身。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256 |
|---|---|---|
| `nextjs/lib/contracts.ts` | 冻结数据加载 + 校验 + `validateMatchId`（TS 版） | `faeeca8bfa0585bd…` |
| `nextjs/lib/teams.ts` | 121 队队徽映射表（生成，见下） | `6b433c6c075126f9…` |
| `nextjs/data/batch_manifest.json` | 冻结批次清单（批次 `v9-2026-12-02`） | `7038b1755e880765…` |
| `nextjs/scripts/generate-batch-manifest.mjs` | 批次清单生成器（一次性，已运行） | `f6b3c563a1f5ec43…` |
| `nextjs/scripts/generate-teams.mjs` | 队徽映射表生成器（一次性，已运行） | `cfff1225a8294495…` |
| `nextjs/scripts/validate-frozen.mjs` | 构建时冻结校验（每次构建运行） | `31b2208b8774e312…` |
| `nextjs/scripts/step1-checks.ts` | Step 1 单元检查（74 项，见下） | `4d565a8e92e957b60…` |
| `nextjs/scripts/build-with-gating.mjs` | 构建包装器（§2 的绕行机制） | `6180297af4171644…` |
| `nextjs/app/match/page.tsx` | `/match/` 固定入口（DATA_NOT_READY 空状态） | `20fb0f617dc46e1e…` |
| `nextjs/app/match/[slug]/page.tsx` | `/match/[slug]/`，`dynamicParams=false` | `5bd464918f342505…` |
| `nextjs/public/matches.html` | 旧 URL 兼容页 → `/matches/` | `99a917086d3a568d…` |
| `nextjs/public/match.html` | 旧 URL 兼容页（`match_id` 映射，见 §6） | `2d1ddb8252bd5a88…` |
| `nextjs/public/picks.html` | 旧 URL 兼容页 → `/picks/` | `3e7535bed554cbe9…` |
| `nextjs/public/history.html` | 旧 URL 兼容页 → `/history/` | `1875e48f7e2060b…` |
| `nextjs/public/model.html` | 旧 URL 兼容页 → `/model/` | `d8a5e97f0596a466…` |

### 修改的文件

| 文件 | 改动 |
|---|---|
| `nextjs/lib/fixtures.ts` | 重写：竞彩 Fixture（体彩编号、联赛、球队、开球时间、开售状态、体彩赔率、让球线、截止时间）+ 严格适配器 `statusEntryToFixture` |
| `nextjs/lib/data.ts` | `logoFor` 改为查 121 队映射表（仍全部返回 `undefined`）；不返回任何外链 |
| `nextjs/lib/model.ts` | 仅注释更新：`matchProb` 抛错桩**保留**为安全触发器（不删除）；全部调用已从组件中移除 |
| `nextjs/app/components/MatchCard.tsx` | 删除 `matchProb` 调用；概率改接冻结合同 M0；球队/开球/体彩编号改接新 Fixture |
| `nextjs/app/components/PortalMatchday.tsx` | 同上；`Crest` 改传 `team_id` |
| `nextjs/app/components/LiveTicker.tsx` | 同上（客户端组件，只接 props） |
| `nextjs/app/components/Kickoff.tsx` | 开球时间固定北京时间（`timeZone: "Asia/Shanghai"` + `zh-CN`，服务端与客户端同一字符串，无水合错位）；B5 的 Kickoff 修复自 Step 2 提前（与 Step 0.5 闭环提前 LiveClock 修复同理） |
| `nextjs/app/components/Crest.tsx` | 仅注释更新（说明队徽分支当前不可达的原因） |
| `nextjs/app/layout.tsx` | 页脚增加冻结批次披露行（批次 ID、清单 SHA 前 12 位、数据状态、数据日期、页面构建时间，标注“北京时间”）；构建时间明确标注为页面构建时间，不冒充数据更新时间 |
| `nextjs/package.json` | `build` 改为 `node scripts/build-with-gating.mjs`（§2）；新增 `check:step1`、`validate:frozen`；删除 `prebuild`（包装器内含校验） |
| `nextjs/tsconfig.json` | 增加 `allowImportingTsExtensions: true`（见 §7） |
| `nextjs/.gitignore` | 增加 `/.route-stash/`（§2 的临时目录，永不提交） |

## 1. 数据层设计（r2 §3.1/§3.2，A7）

- **唯一权威**：`lib/contracts.ts` 在构建时读仓库根目录 `data/`（`process.cwd()` 的
  上一级），不读底座 `data/`、不读 ClubElo/API-Football/RSS、不重新采集。
- **校验链（两层，任一失败即构建失败）**：
  1. `scripts/validate-frozen.mjs`（每次构建先跑）：6 份文件存在、可解析、SHA-256
     与批次清单一致、合同 `contract_id`/`version`/`state` 与清单一致、`status.json`
     的 `status` 在 API 枚举内、`matches` 为数组。
  2. `lib/contracts.ts`（构建内）：同一 SHA 比对 + 逐条目严格适配（见下）。
- **适配器**（`lib/fixtures.ts` 的 `statusEntryToFixture`）：期望的条目形状以
  `src/match_detail.py decide_state()` + `status.json` 的 `fields_checked` 为准
  （`match_id`、`league`、`teams.{home,away}.{team_id,name}`、`kickoff_time`、
  `on_sale` 必须为真、`official.sporttery_number` 必须非空、`official_odds`/
  `official_handicap_line`/`sale_cutoff`、`probabilities` 可空）。任一必填项缺失
  或不一致即抛错、构建失败，不静默丢弃比赛。
  **未验证点（已记录）**：该形状尚未对照真实在售条目验证（当前清单为空）；首个
  真实 DATA_READY 条目出现时须以其核对适配器，形状不符则改适配器、不改数据。
- **概率**：Fixture 只携带冻结条目自带的概率（胜平负四轨 M0/M1/M2/M3 分开记录、
  比分头名/前三、总进球头名、半全场头名）；无则为 `null`，页面显示“无数据”。
  `lib/model.ts` 不重新生成预测。
- **`validateMatchId`**（`lib/contracts.ts`）：TS 版，与 `src/match_detail.py`
  `validate_match_id()` 及 `web/match.html` 的 JS 版逐项一致，**除**球队-联赛归属
  检查——静态页不内嵌 121 队注册表（合同路由节明确规定），归属由“在冻结在售清单
  内”本身保证（`generateStaticParams` 只枚举清单）。
- **批次清单**（`nextjs/data/batch_manifest.json`，批次 `v9-2026-12-02`）：
  含 `status_sha256` 与每份合同的 `contract_id`/`version`/`sha256`，及来源绑定
  `AUDIT_WEB_BINDING_FULL_V9`（`run_utc 2026-12-02T06:03:48Z`）。
  两处如实记录的缺口：① 原始冻结时刻未记录在 6 份合同内，`freeze_timestamp_*`
  为 `null` 并附说明（不编造时刻；首个真实 DATA_READY 批次须记录真实冻结时刻）；
  ② 清单放在 `nextjs/data/` 而非 `data/`——因冻结的 Actions 工作流断言
  `data/*.json` 恰为 6 份，本步不得改工作流文件；工作流下次修订获批时再移入 `data/`。
  清单 SHA（`7038b1755e880765…`）写入每页页脚可见位置（r2 §3.2）。

## 2. 关键决策：空清单与 Next.js 动态路由约束（必读）

**事实**：Next.js 15.5.29 + `output: "export"` 时，动态路由的
`generateStaticParams` 返回空数组即构建失败，报错
`Page "/match/[slug]" is missing "generateStaticParams()"`。已在源码中核实
（`node_modules/next/dist/build/index.js` 约 1248 行）：判定条件是
`prerenderedRoutes.length > 0`，与函数是否存在无关。实测三次：
空数组（调 `getFrozenData`）失败、空数组（不调）失败、返回 1 个 slug 成功。

**绕行机制**（`nextjs/scripts/build-with-gating.mjs`，`npm run build` 的包装器）：
构建流程为“校验冻结数据 → `tsc --noEmit`（全树，含单场路由）→ 若冻结清单
为空则把 `app/match/[slug]/` 暂存到 `.route-stash/` → `next build` → `finally`
恢复路由”。清单非空时路由正常参与构建，不做任何移动。路由文件始终在提交树
中；只有构建产物在清单为空时不含单场页。暂存目录已加入 `.gitignore`，永不提交；
中断残留的暂存由下次运行自愈恢复。

**探针证据**（机制已证实可用）：临时将 `generateStaticParams` 改为返回合同
示例编号 `ENG1:2026-27:T024:T027` 后构建成功，路由表出现
`● /match/[slug]` → `/match/ENG1:2026-27:T024:T027`，
`out/match/ENG1:2026-27:T024:T027/index.html` 已生成；随后恢复原文件。
另用临时静态目录验证：含冒号的路径文件可通过字面冒号 URL 与 `%3A` 编码 URL
两种形式访问（均 200），故兼容页用 `encodeURIComponent` 生成的链接与
`generateStaticParams` 生成的字面冒号文件路径一致。

**影响**：`npm run build` 的语义由“直接 `next build`”变为上述包装流程；Actions
工作流调用的仍是 `npm run build`（工作流文件本身未改），下次运行即走包装流程。
包装器的非空分支（清单 ≥1 条时不暂存）尚未端到端执行过——因不存在真实非空
清单；探针构建已证明非空时路由可生成。本机制在首个真实在售条目出现时自动
失效（路由正常构建），届时可考虑移除包装器。

## 3. 121 队队徽映射表（r2 §2.2，B4）

- 来源：`football-web/data/processed/team_registry.csv`
  （SHA-256 `d4740f73964b1946…`，只读引用，未修改）。
- 生成：`nextjs/scripts/generate-teams.mjs` → `nextjs/lib/teams.ts`。
- 结果：**121/121 队，无 logo 121 队、有 logo 0 队**，全部走中文队名文字 fallback；
  `logoFor` 对已知队与未知队均返回 `undefined`；表中无任何外链 URL。
- 映射表只含 `team_id` + 展示名（供 Crest fallback 用），**不含**联赛归属与
  赛季有效性——比赛编号校验用的注册表仍只在服务端（合同规定）。

## 4. 单元检查（r2 Step 1 验收）

`node scripts/step1-checks.ts`：**74/74 PASS**（Node 24 类型剥离直接运行真实模块）。
覆盖：清单 SHA 重算（6 份文件对清单 + 对 v9 备份清单双重比对）、冻结数据加载
（状态 DATA_NOT_READY、0 场、5 份合同、`dataReady=false`）、`validateMatchId`
正例 3 条（均与 Python 参考实现一致）与反例 13 条（空串、双重编码、路径穿越、
赛季不连续、编号越界、主客队相同等）、适配器逐字段映射（合同示例条目：体彩
编号、联赛名、主客队、开球时间、赔率、让球线、截止时间、四轨概率分开、无概率
条目 → `null`）、适配器 7 类拒绝（缺体彩编号、`on_sale=false`、球队编号与
`match_id` 不符、联赛不符、概率和 ≠1、非法开球时间等）、队徽表 121 项全量核对、
`matchProb` 调用即抛错、三组件不再引用 `matchProb`/`lib/model`。

另与 Python 参考实现交叉核对：`validateMatchId` 的 3 条正例与 12 条反例与
`src/match_detail.py validate_match_id()` 结论一致（正例均通过其球队-联赛
归属检查；反例均被拒）。

篡改测试（临时副本，真实冻结数据未动）：状态文件改 1 字节 → 校验器退出 1
（SHA 不符）；清单 SHA 改 1 位 → 校验器退出 1；恢复后通过；TS 层在临时副本
中对篡改的状态文件同样失败（检查脚本退出 1）。真实 6 份文件 SHA 事后重算，
与备份清单一致。

## 5. 门禁重验

### 门禁 3 — 静态导出：PASS

- `output: "export"`，无 API 路由、无 ISR、无 `useSearchParams`；唯一动态路由
  `/match/[slug]/` 有 `generateStaticParams` 且 `dynamicParams=false`。
- 两次干净构建均通过（见下）。路由表（构建 #2）：`/`、`/match/`、`/robots.txt`、
  `/sitemap.xml`（均为 ○ 静态页）；`/match/[slug]/` 因清单为空未生成任何页
  ——与冻结列表一致（0 条），不是遗漏。
- 本地静态服务器实测（构建 #1 的 `out/`）：`/` 200、`/match/` 200、
  `/match/does-not-exist/` 404、`/match/ENG1:2026-27:T024:T027/` 404（不在
  清单内，正确）、`/match/ENG1%3A2026-27%3AT024%3AT027/` 404。
- `/match/` 页实测内容：数据状态 DATA_NOT_READY、原因
  “B2 sporttery list unreachable / B10 automation permission pending”、
  “官方在售清单暂未接通，当前没有可展示的在售比赛，也无法展示任何预测。”；
  无虚构比赛（适配器测试用的伯恩茅斯/布伦特福德示例条目不在产物中）。
- 限制（已记录）：单场路由的生成能力由 §2 的探针构建证明，当前提交树构建
  时路由被暂存（清单为空）；首个真实条目出现时路由正常生成。

### 门禁 5 — 字体：PASS（按 Step 0.5 的验收口径）

- 两次连续干净构建（`rm -rf .next out` 后 `npm run build`）：
  构建 #1 与 #2 的 `out/_next/static/media/` 均为 **21 个 .woff2 文件，文件名
  与 SHA-256 逐项一致**（diff 无差异）。
- 本地静态服务器抽查字体文件 200。部署后实际渲染效果仍须首次部署时核对
  （Step 0.5 已记录的限制；字体本地化 `next/font/local` 是 Step 2 的工作）。

### 门禁 6 — GSC：BLOCKED（需用户操作）

- 底座的验证文件 `googlee6ec037890b1d70e.html` 仍在 `out/` 根目录，逐字节一致
  （SHA-256 `9d2f24c537449ddcefa71893e132b5a817d971727e4e399f30e0c3c3c205cfe8`，
  与底座原件一致；本地服务器 200）。**但它验证的是底座的 GSC 资产，不是
  我方站点**（r2 §7.2、勘误 E3）。
- 我方站点尚无 Search Console 资产、无专属验证文件，故 VERIFIED 无法成立。
  **需要用户操作（未擅自创建任何资产）**：
  1. 打开 Google Search Console（https://search.google.com/search-console），
     用与 GitHub 账号对应的 Google 账号登录；
  2. 添加资产，选“网址前缀（URL prefix）”，填
     `https://danielch025.github.io/football-web-pages/`；
  3. 验证方式选“HTML 文件”，下载 Google 给的验证文件（文件名形如
     `google<一串字符>.html`），把文件发给我；
  4. 我把它放进 `nextjs/public/`（原样、不改名、不改内容），重新构建并核对
     `https://danielch025.github.io/football-web-pages/google<…>.html` 可访问；
  5. 用户在 Search Console 点“验证”，通过后把 VERIFIED 状态记入 Step 10 验收。
  补充：DNS TXT 不能用于我方站点（`github.io` 的 DNS 不由我方控制，勘误 E3）；
  不要用底座的 token 文件冒充我方验证。

### 门禁 7 — 旧 URL 兼容：PASS（附一项已知未闭合）

- 5 个兼容 HTML 已在导出产物 `out/` 中：`matches.html`、`match.html`、
  `picks.html`、`history.html`、`model.html`（`public/` 原样复制；本地服务器
  均 200）。`index.html` 不需要兼容文件：新站 `out/index.html` 即在该路径
  （目录索引行为）。
- `match.html` 的 JS 已用 Node 直接测试（抽取已发布文件的 `<script>`，桩
  `document`/`location` 运行）：无参数 → `/football-web-pages/match/`；
  有效编号 → `/football-web-pages/match/ENG1%3A2026-27%3AT024%3AT027/`；
  无效编号（`001`、双重编码、主客队相同、注入尝试）→ 显示安全错误、不跳转，
  编号只以 `textContent` 回显。6/6 通过。
- 映射表（勘误 E2）均已实现：`index.html` → `/`；`matches.html` → `/matches/`；
  `match.html`（无参数）→ `/match/`；`match.html?match_id=有效编号` →
  `/match/{编号}/`；无效编号 → 固定入口/安全错误；`picks.html` → `/picks/`；
  `history.html` → `/history/`；`model.html` → `/model/`。
  兼容页不是 HTTP 301（r2 §4.2 已接受该局限）。
- **已知未闭合**：5 个兼容页的目标路由中，仅 `/match/` 已存在；`/matches/`、
  `/picks/`、`/history/`、`/model/` 由 Step 3/5/7/8 接入，在此之前兼容页指向
  404。兼容页本身已就位，无需返工。

## 6. 构建记录

- `tsc --noEmit`：PASS（严格模式）。
- 干净构建 #1：`npm run build`（包装器）通过，67 秒；路由表见 §5 门禁 3。
- 干净构建 #2：`npm run build`（包装器）通过，60 秒；与 #1 的字体文件逐项一致。
- 探针构建（临时单 slug）：通过，`out/match/ENG1:2026-27:T024:T027/index.html`
  已生成（随后恢复原文件，不在提交中）。
- 三次失败构建（均已复现并解释，见 §2）：空 `generateStaticParams` 三次
  均报同一错误；非空即通过。另有一次构建耗时约 10 分钟无输出后被手动终止，
  重跑 43 秒通过——疑似构建时字体下载网络抖动，非代码问题（两次干净构建均
  正常；字体本地化在 Step 2 后不再依赖构建时联网）。

## 7. 其他记录与偏离

- `tsconfig.json` 增加 `allowImportingTsExtensions: true`：因检查脚本需用 Node
  类型剥离直接运行 TS 模块（显式 `.ts` 扩展名导入），而 `tsc` 默认禁止该写法。
  两次构建（含其自带类型检查）均通过，无不良影响；若后续认为不妥可改回并
  把检查脚本改为编译后运行。
- `lib/model.ts` 的抛错桩保留（未按 Step 0 注释所写的“删除桩”执行），因本次
  任务明确要求保留安全桩；注释已更新说明。
- Kickoff 北京时间修复自 Step 2 提前（见修改表）；B5 剩余工作（P1–P6 全部时间
  的多时区验证、北京时间零点翻日）仍在 Step 2/10。
- 未改动：`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 事后
  重算与备份清单一致）、工作流文件（`.github/workflows/build.yml`）、底座原仓库、
  JCZQ/CODEX1。未推送、未部署。
- 仍为占位状态：首页仍是 Step 0 占位页（Step 6 替换）；MainNav 仍是底座原文
  导航（Step 2 改）；PortalMatchday 的空状态文案与 `/leagues/`、`/guide/` 链接
  是底座遗留（Step 3 改）；`robots.ts`/`sitemap.ts` 仍是 Step 0 模板（Step 9 补全，
  届时只列在售 slug）。

## 8. 未闭合项清单（下一步）

1. **门禁 6**：用户按 §5 在 Search Console 创建 URL 前缀资产并提供验证文件；
   收到文件后接入 `public/`、重建、核对、记录 VERIFIED。
2. **首个真实在售条目**：B2/B10 解决、状态变为 DATA_READY 后，以真实条目核对
   适配器形状（§1 未验证点）；届时包装器自动停止暂存路由，`/match/[slug]/`
   正常生成；建议届时评估移除包装器。
3. **Step 2**：全局壳（导航改六页、中文、字体本地化 `next/font/local`、Kickoff
   之外的 B5 全量验证、MainNav 替换）；`allowImportingTsExtensions` 是否保留
   可在 Step 2 复核。
4. **Step 3/4**：P2 在售列表、P3 单场五玩法（MatchOddsChecker 按五种玩法分别
   传概率）；届时兼容页的目标路由逐一就绪（门禁 7 剩余项闭合）。
5. **Step 9/10**：部署后核对 GSC 文件、旧 URL、字体渲染、黄金测试 143 项重跑、
   绑定 v10、回滚演练。

## 附录：关键文件 SHA（构建后）

- 批次清单 `nextjs/data/batch_manifest.json`：`7038b1755e880765…`
- 队徽映射表 `nextjs/lib/teams.ts`：`6b433c6c075126f9…`
- 数据层 `nextjs/lib/contracts.ts`：`faeeca8bfa0585bd…`
- 适配器 `nextjs/lib/fixtures.ts`：`8b556c7a5ae2b1d0…`
- 构建包装器 `nextjs/scripts/build-with-gating.mjs`：`6180297af4171644…`
- 校验脚本 `nextjs/scripts/validate-frozen.mjs`：`31b2208b8774e312…`
- 检查脚本 `nextjs/scripts/step1-checks.ts`：`4d565a8e92e957b60…`
- 单场路由 `nextjs/app/match/[slug]/page.tsx`：`5bd464918f342505…`
- 单场入口 `nextjs/app/match/page.tsx`：`20fb0f617dc46e1e…`
- 兼容页 `nextjs/public/match.html`：`2d1ddb8252bd5a88…`
