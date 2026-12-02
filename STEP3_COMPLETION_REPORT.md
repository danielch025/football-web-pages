# Step 3 完成报告（P2 在售列表，2026-12-02）

## 结论

Step 3 在售列表页已完成，本地提交（未推送）。`tsc --noEmit` 通过；两次
干净构建均通过；Step 1 的 74 项与 Step 2 的 111 项检查重跑全部通过；
Step 3 新检查 **112/112 通过**（含构建后 out/ 检查 17 项）。

**门禁结论：门禁 3 PASS（路由表新增 `/matches`；`/match/[slug]/` 仍按
空清单暂存，无未列 slug 页面）；门禁 5 PASS（无变化，两次构建均为
5 个本地 woff2）；门禁 6 BLOCKED（无变化：仍需用户在 Search Console
建资产并提供验证文件——未擅自建任何资产，步骤见 Step 1 报告 §5）；
门禁 7 部分闭合（`matches.html` 的目标路由 `/matches/` 已存在；剩余
`/picks/`、`/history/`、`/model/` 由 Step 5/7/8 接入）。**

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
  （SHA `051ee089…`）+ 勘误（含“归档补正”），Step 3 行见 r2 §5、§2.2、
  §4.2，B5 见勘误 E5。
- Step 2 已完成并经父代理独立复核通过（本地提交 5f1ec23，未推送；
  门禁 5 PASS，门禁 6 BLOCKED）。
- 冻结数据：仓库根目录 `data/` 的 6 份文件 SHA 与 Step 1/2 报告逐项
  一致，构建前后均未改动（见 §6）。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/matches/page.tsx` | P2 在售列表页（见 §1） | `055edae96b43c834…` |
| `nextjs/lib/matchday.ts` | 排序 + 按比赛日分组（纯函数，见 §2） | `eaa8ba85f4e0f040…` |
| `nextjs/scripts/step3-checks.ts` | Step 3 单元检查（112 项，见 §4） | `7a82b4432b99830c…` |

### 修改的文件

| 文件 | 改动 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/components/PortalMatchday.tsx` | 文案改中文；去掉底座残留链接；行内加在售状态与截止时间；`showAllLink`/`emptyState`（§3） | `e0c34b1bd4afb3b0…` |
| `nextjs/app/components/LiveTicker.tsx` | 改称“赛程滚动条”；按钮中文；空列表返回 null（§3） | `e18519192896f061…` |
| `nextjs/app/components/MatchCard.tsx` | 三项概率标签改中文（Step 1 遗留，r2 §2.2）（§3） | `40201b529e039995…` |
| `nextjs/scripts/step2-checks.ts` | B5 审计覆盖新增的 2 处 DateTimeFormat（§5） | `352aad1510699cc6…` |
| `nextjs/package.json` | 新增 `check:step3` 脚本（仅此一项） | `94a4415d63a00e00…` |

## 1. 在售列表页（`app/matches/page.tsx`）

- **唯一数据源**：Step 1 数据层（`getFrozenData()`），读冻结
  `status.json` + 批次清单；不读底座数据、不重新采集、不虚构。
- **当前真实状态**：冻结清单 0 场在售（`DATA_NOT_READY`，原因
  “B2 sporttery list unreachable / B10 automation permission pending”）。
  页面如实呈现：数据状态、原因、数据日期、冻结批次、在售 0 场，
  并写明“官方在售清单暂未接通，当前没有可展示的在售比赛，也无法
  展示任何预测。清单就绪后，这里按体彩编号、按比赛日列出在售比赛。”
  无任何虚构比赛、赔率、比分或概率。
- **非空路径（清单就绪后自动生效，无需改代码）**：顶部 LiveTicker
  赛程滚动条；按北京时间比赛日分组，每组一个 PortalMatchday
  （标题为“12月3日周四”式，描述为“N 场 · 按体彩编号排序”）；组内
  按体彩编号排序。分组与排序逻辑在 `lib/matchday.ts`（见 §2），
  用真实适配器 + 合同示例形状的合成条目做了单元测试（只测逻辑，
  不进构建、不进冻结数据）。
- 与 Step 1 的 `/match/` 入口保持一致：同一状态文案口径、同一
  DATA_NOT_READY 分支结构、同一页脚冻结批次披露；导航“在售”高亮
  已实测（见 §6）。

## 2. 排序与分组（`lib/matchday.ts`）

- `compareSportteryNumber`：体彩编号数字比较（“002” < “010”），
  非纯数字回退字典序；`sortFixtures` 按编号排序、编号相同按
  `match_id` 决胜，保证全序稳定。
- `beijingDateKey`：`en-CA` 格式取北京时间 `YYYY-MM-DD`；
  `formatMatchdayTitle`：`zh-CN` 格式取“12月3日周四”式标题。
  两处 `Intl.DateTimeFormat` 均显式 `timeZone: "Asia/Shanghai"`
  （B5），不依赖构建机或访客时区。
- `groupFixturesByMatchday`：按北京时间比赛日分组，组按日期升序，
  组内按编号排序；空列表返回 0 组（页面走 DATA_NOT_READY 空状态）。
- **北京时间零点翻日已验证**：`2026-12-02T15:59:59Z` → 12月2日；
  `2026-12-02T16:00:00Z` → 12月3日（单元测试，见 §4）。

## 3. 组件收尾（r2 §2.2，Step 1 报告 §7 点名的 Step 3 工作）

- **PortalMatchday**：概率指南与空状态改中文（“三个结果”“最可能
  ≠ 一定”“当前没有在售比赛”）；删除底座残留的 `/leagues/` 与
  `/guide/` 链接（两处均不存在于我方六页）；行内新增在售状态
  （`on_sale`，适配器保证恒为真）与截止时间（`sale_cutoff` 存在时
  显示“截止 HH:MM 北京时间”，不存在时显示“截止时间未冻结”，
  均取冻结数据）；概率 dt 标签“Draw”改为“平局”，aria-label 中文；
  新增 `showAllLink`（默认 true；在售列表页传 false，不再显示指向
  自身的链接）与 `emptyState`（调用方可注入状态相关的空状态；默认
  为中性中文空状态，不链向不存在的页面）。
- **LiveTicker**：标签由 “Forecast stream” 改为“赛程滚动条”，不
  暗示实时比分；按钮“Pause/Resume”改为“暂停/继续”；aria-label
  改中文；空列表时返回 null（不在页面上留空条）。
- **MatchCard**：概率三项标签 “Home win/Draw/Away win” 改为
  “主胜/平局/客胜”，aria-label 改中文。这是 Step 1 未改完的
  r2 §2.2 文案工作，本步顺带闭合（只改文案，不改数据接线）。

## 4. 单元检查

- `node scripts/step1-checks.ts`：**74/74 PASS**（重跑，无改动）。
- `node scripts/step2-checks.ts`：**111/111 PASS**（重跑；由 107 增
  至 111：B5 审计新增 matchday.ts 的 2 处调用点 × 2 组断言，见 §5）。
- `node scripts/step3-checks.ts`：**112/112 PASS**（新脚本）。覆盖：
  列表页源码（冻结数据唯一来源、无虚构数据、无 matchProb/模型
  导入）；排序/分组单元测试（合成条目走真实适配器：编号排序、
  编号相同按 match_id 决胜、零点翻日、3 组分组与组内顺序、空列表
  0 组、非法 ISO 抛错）；PortalMatchday/LiveTicker/MatchCard 中文
  文案与底座残留排除；安全桩（`matchProb` 调用即抛错、`logoFor`
  恒返回 `undefined`）；冻结 6 份文件 SHA 对批次清单；B5（新代码
  的 2 处 DateTimeFormat 均显式北京时间，页面本身无时间格式化）；
  构建后 out/ 检查 17 项（空状态文案与原因、0 场、无单场链接、
  无 LiveTicker 标记、无比赛行、导航高亮、兼容页仍在、`/match/`
  目录仅固定入口文件、无未列 slug 页面）。
- 检查脚本本身的教训（已修）：初版 §8 在 `out/matches/` 不存在
  时先读文件后判存在，导致构建前运行崩溃——已改为先判存在、缺失
  时整段跳过；另两处初版断言误报已按构建产物事实修正：React 静态
  HTML 在 JSX 文本与表达式之间插入 `<!-- -->`，文本断言须先去掉
  该分隔符；`out/match/` 含 `index.txt`（Next.js 导出的 RSC 载荷，
  正常产物），断言改为“仅固定入口文件、无 slug 子目录”。

## 5. B5（勘误 E5：P1–P6 全部时间）

- 新增时间调用点 2 处（`lib/matchday.ts` 的北京时间日期键与比赛日
  标题），均显式 `timeZone: "Asia/Shanghai"`；`step2-checks.ts` 的
  B5 审计已同步更新：调用点总数 4 → 6，审计文件表加入 matchday.ts
  （含无 `DateTimeFormat(undefined …)` 与无日期类 `toLocale*`
  断言）。
- 列表页本身不格式化时间（开球/截止时间渲染复用 Kickoff 组件，
  已在 Step 1/2 锁定为北京时间）；页面级时间实例仍为 0（在售 0 场），
  首个真实在售条目出现时，列表行时间在 Step 3 验收中复核——格式层
  已全部锁定，不会漂移。

## 6. 构建记录与冻结数据

- `tsc --noEmit`：PASS（严格模式）。
- 干净构建 #1：`npm run build`（包装器）通过，49 秒；路由表新增
  `○ /matches`（1.25 kB）；`/match/[slug]/` 因清单为空仍暂存（包装
  器正常恢复路由）。
- 干净构建 #2：通过，44 秒；路由表一致。
- 本地静态服务器实测（构建 #2 的 `out/`，端口 8131）：`/matches/`
  200、`/ `200、`/match/` 200、`matches.html` 200；未知编号
  `/match/does-not-exist/` 404、`/match/ENG1%3A2026-27%3AT024%3AT027/`
  404（不在清单内，正确）；`/matches/` 内容含 DATA_NOT_READY、
  真实原因、在售 0 场、数据日期与空状态文案，无比赛行（0 处
  `portal-match-list`），导航“在售”带 `is-active` 与
  `aria-current="page"`，全页仅固定入口 `/match/` 链接、无任何单场
  slug 链接。
- 冻结 6 份文件 SHA（构建后重算，与 Step 1/2 报告一致，未改动）：

| 文件 | SHA-256（前 16 位） |
|---|---|
| `data/status.json` | `4931aedd9547e138…` |
| `data/history_contract.json` | `bf5e72448e3eba61…` |
| `data/homepage_contract.json` | `7a9a209f4dcf12d8…` |
| `data/match_detail_contract.json` | `27c224581a63c684…` |
| `data/model_quality_contract.json` | `65eb6f9843b00cab…` |
| `data/picks_contract.json` | `87f7622669cb713b…` |

## 7. 门禁重验与未闭合项

### 门禁 3 — 静态导出：PASS

- `output: "export"`，无 API 路由、无 ISR、无 `useSearchParams`；
  唯一动态路由 `/match/[slug]/` 仍有 `generateStaticParams` 且
  `dynamicParams=false`。路由表新增 `○ /matches`。
- 本地服务器实测见 §6：`/matches/` 200、未知 slug 404。

### 门禁 5 — 字体：PASS（无变化）

- 两次干净构建的 `out/_next/static/media/` 均为 5 个本地 woff2；
  构建产物无 Google Fonts URL；部署后实际渲染效果仍须首次部署时
  核对（Step 0.5 已记录的限制）。

### 门禁 6 — GSC：BLOCKED（无变化）

- 底座验证文件 `googlee6ec037890b1d70e.html` 仍在 `out/` 根目录，
  逐字节一致；但它验证的是底座资产，不是我方站点。
- 仍需用户操作（Step 1 报告 §5 的五步，未擅自创建任何资产）：在
  Search Console 建 URL 前缀资产
  `https://danielch025.github.io/football-web-pages/`，提供我方专属
  HTML 验证文件，收到后接入 `public/`、重建、核对、记录 VERIFIED。

### 门禁 7 — 旧 URL 兼容：PASS（部分闭合）

- `matches.html` 的目标路由 `/matches/` 已存在并实测 200；兼容页
  本身仍在 `out/` 中且指向正确。
- **剩余未闭合**：`picks.html` → `/picks/`、 `history.html` →
  `/history/`、`model.html` → `/model/`，由 Step 5/7/8 接入。

### 未闭合项清单（下一步）

1. **门禁 6**：同上，等用户提供验证文件。
2. **首个真实在售条目**：B2/B10 解决、状态变为 DATA_READY 后，
   以真实条目核对适配器形状与列表分组/排序的实际渲染（Step 1
   报告 §1 未验证点）；届时包装器自动停止暂存路由。
3. **Step 4**：P3 单场五玩法（MatchOddsChecker 按五种玩法分别传
   概率）；`/match/` 入口届时列出可选择的在售比赛（与本页共用
   MatchCard/PortalMatchday）。
4. **360/390 真实渲染**：本步只做了 DOM/构建产物级核对；真实
   360/390/768/1024 渲染须 Step 10 用浏览器核对。
5. **faint 对比度 4.05:1**：Step 2 已记录，建议 Step 10 复议（未改
   冻结主题）。
6. **MatchExplorer 背景图**：Step 0.5 闭环删掉的两处
   `match-tunnel-v2.webp` 引用仍缺真实素材；该组件暂缓（Step 0
   未复制），接入时再配真实图片。

## 附录：关键文件 SHA（构建后）

- 列表页 `nextjs/app/matches/page.tsx`：`055edae96b43c834…`
- 分组 `nextjs/lib/matchday.ts`：`eaa8ba85f4e0f040…`
- 检查脚本 `nextjs/scripts/step3-checks.ts`：`7a82b4432b99830c…`
- 列表组件 `nextjs/app/components/PortalMatchday.tsx`：`e0c34b1bd4afb3b0…`
- 滚动条 `nextjs/app/components/LiveTicker.tsx`：`e18519192896f061…`
- 卡片 `nextjs/app/components/MatchCard.tsx`：`40201b529e039995…`

## 未改动

`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与
Step 1/2 一致）、工作流文件（`.github/workflows/build.yml`）、底座原仓
库、JCZQ/CODEX1。未推送、未部署。
