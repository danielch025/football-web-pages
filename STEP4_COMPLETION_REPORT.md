# Step 4 完成报告（P3 单场五玩法，2026-12-02）

## 结论

Step 4 单场五玩法已完成，本地提交（未推送）。`tsc --noEmit` 通过；两次
干净构建（包装器）均通过；Step 1 的 74 项、Step 2 的 111 项、Step 3 的
112 项检查重跑全部通过；Step 4 新检查 **140/140 通过**（含构建后 out/
检查 13 项）。

**门禁结论：门禁 3 PASS（路由表无变化；`/match/[slug]/` 的生成能力由
探针构建实证，见 §2）；门禁 5 PASS（无变化，两次构建均为 5 个本地
woff2）；门禁 6 BLOCKED（无变化：仍需用户在 Search Console 建资产并
提供验证文件——未擅自建任何资产）；门禁 7 部分闭合（无变化：`matches.html`
的目标路由已在 Step 3 闭合；剩余 `/picks/`、`/history/`、`/model/` 由
Step 5/7/8 接入）。**

**本步最大发现（§2）：探针构建证明 Step 1 的单场页存在一个潜伏缺陷——
Next.js 在预渲染时传给页面的 slug 是 URL 编码形式
（`ENG1%3A2026-27%3AT024%3AT027`），而冻结清单存的是解码形式，严格相等
查找失败会使每个真实单场页都渲染为未找到页。已在本步修复（解码一次后
再查清单），并由探针构建逐项核实；Step 1 报告 §2 的探针结论（“路由可
生成”）当时只核对了文件存在，未核对内容，特此订正。**

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
  （SHA `051ee089…`）+ 勘误（含“归档补正”），Step 4 行见 r2 §5、§2.2
  （MatchOddsChecker）、§4.1（A6）、§3.1（A7）；B2 见 r2 附录 A。
- Step 3 已完成并经父代理独立复核通过（本地提交 bf78a03，未推送；
  门禁 3/5 PASS，门禁 7 部分闭合，门禁 6 BLOCKED）。
- 冻结数据：仓库根目录 `data/` 的 6 份文件 SHA 与 Step 1/2/3 报告逐项
  一致，构建前后均未改动（见 §6）。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/lib/five-plays.ts` | 五玩法市场构建（纯函数，见 §1） | `94af20065e38ea33…` |
| `nextjs/scripts/step4-checks.ts` | Step 4 单元检查（140 项，见 §4） | `688d6a7392971fad…` |

### 修改的文件

| 文件 | 改动 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/components/MatchOddsChecker.tsx` | 重写：中文、十进制、五玩法各传各自概率、体彩赔率输入、公平赔率=1/p_模型；去掉美式/分数制、Kelly、串关注入链接（§3） | `595872e6533b1422…` |
| `nextjs/app/match/[slug]/page.tsx` | 五玩法分节呈现 + 核对器接线 + slug 解码一次（§2、§3） | `c69863680fde9c99…` |
| `nextjs/package.json` | 新增 `check:step4` 脚本（仅此一项，一行改动） | `762c0e14ff7d8ef5…` |

## 1. 五玩法市场构建（`lib/five-plays.ts`）

- **唯一数据源**：冻结 Fixture 自带的概率（`fixture.probabilities`），
  不重新计算、不重新采集。`buildFivePlayMarkets(fixture)` 返回合同顺序
  的五项：胜平负 / 让球 / 比分 / 总进球 / 半全场。
- **分轨规则（B2）**：每种玩法各用各自的冻结概率——胜平负核对只用
  纯模型 M0（选项 source 标“纯模型 M0”）；比分用冻结矩阵头名/前三
  （source“冻结矩阵”）；总进球用冻结矩阵最多一档；半全场用冻结矩阵
  最多一项（source“研究模型（仅供参考）”，`researchOnly: true`）。
  市场隐含 M1 与融合 M2/M3 不进核对器，只在页面胜平负节分开列示。
- **让球无概率**：冻结条目不带让球概率，`handicap` 玩法选项恒为空、
  `noData: true`，注释与页面均写明“不用胜平负概率代替，暂无法核对”。
  这正是 B2 要防的错用——胜平负概率不得代替让球概率。
- **半全场研究标注**：按 `match_detail_contract.json`
  `five_plays_layout.half_full`，注明半场拆分另有假设
  （alpha_home=0.4594、alpha_away=0.4397 为研究参数，非比赛预测），
  仅供参考，不是正式推荐，不进主结算表。
- **无数据**：`probabilities` 为 null 时五项全部 `noData`；单项缺失
  时只该项 `noData`（比分头名不在前三时去重后补入，见 §4）。
- **公平赔率**：`fairOdds(p) = 1/p`（p≤0、非有限数时为 null），
  `formatFairOdds` 两位小数、无概率时为“—”；`formatPct` 一位小数
  百分比。纯函数，无时间格式化（B5，见 §5）。

## 2. 探针构建与 slug 解码缺陷（本步关键发现）

当前冻结清单 0 场在售，`generateStaticParams` 返回空数组，包装器按
Step 1 机制暂存单场路由——因此正常构建从不渲染 `[slug]` 页。为验证
五玩法页真实渲染（r2 Step 4 验收点“五玩法数字与冻结合同一致”），沿
用 Step 1 的探针做法：临时给 `lib/contracts.ts` 加一段内存内探针
（环境变量 `STEP4_PROBE=1` 时才生效，经真实适配器构造一条合同示例
形状的合成条目追加进清单），直接跑 `next build`，核对产物后立即
`git checkout` 恢复。**冻结数据文件全程未动**（恢复后与探针前逐字节
一致；`contracts.ts` 恢复后与探针前逐字节一致，均已核对）。

探针第一次构建暴露了缺陷：路由表出现
`● /match/[slug] → /match/ENG1:2026-27:T024:T027`，文件已生成，但内容
是 Next.js 未找到页（`<html id="__next_error__">`，无球队名、无五玩
法），构建却 exit 0、无报错。临时在页内加一行日志重跑，定位原因：

- 预渲染时页面收到的 `params.slug` 是 **URL 编码形式**
  `ENG1%3A2026-27%3AT024%3AT027`，而冻结清单存的是解码形式
  `ENG1:2026-27:T024:T027`；严格相等查找失败 → `notFound()`。
- 即：不修复的话，首个真实在售条目出现后，每个单场页都会生成文件、
  返回 200，但内容全是未找到页。Step 1 报告 §2 的探针结论（“路由可
  生成”）当时只核对了文件存在，未核对内容，故未发现；特此订正。

**修复**（在 `[slug]/page.tsx` 内，Step 4 的文件）：查清单前对 slug
解码一次（`decodeURIComponent(rawSlug)`；已是解码形式时无操作；
非法转义抛错 → 404）。修复后探针重建，单场页内容逐项核实（27 项中
26 项通过，见下；另 1 项为检查写法问题，见注）：

- 非未找到页；球队头、联赛、体彩编号 001、五种玩法标题、五个分节；
- M0 45.0/28.0/27.0、M1 40.0/30.0、M2 42.0/29.0、M3 41.0/29.5，四轨
  分开标示；比分头名 2:1 12.0%、前三 1:1 10.0% 与 1:0 9.0%；总进球
  2-3球 42.0%；半全场 胜胜 30.0% + 研究标注；让球线 -0.5 +“不用胜平负
  概率代替”；核对器（赔率检查器、体彩赔率、公平赔率）与 M0 公平赔率
  2.22/3.57/3.70；页脚冻结批次披露；无 matchProb、无 api-sports.io、
  无 Google Fonts。
- 注：原“核对器显示让球无数据”一项未通过——原因是核对器默认选中
  胜平负玩法，让球玩法的“暂无冻结概率”文案只在点击让球页签后出现
  （客户端交互），静态 HTML 中只有让球按钮上的“无数据”标记；后者已
  另行核实（让球按钮显示“无数据”，五玩法按钮齐全）。比分玩法的公平
  赔率 8.33 同理（切到比分页签后渲染），构建器单元检查已覆盖各玩法
  的选项与概率。
- 探针本地服务器实测：字面冒号 URL 与 `%3A` 编码 URL 均 200 且含球队
  名；未知编号 404；`/match/`、`/matches/`、`/ `、`match.html`、GSC
  文件均 200。

修复已由 `step4-checks.ts` 锁定（§4 第 4 节两项断言：解码一次、非法
转义 404）。探针补丁已全部撤销：`contracts.ts` 与临时日志均不在提交
中；最终构建 #2 为干净构建（见 §6）。

## 3. 核对器与单场页

### MatchOddsChecker（重写）

- **props**：`{ plays: PlayMarket[], fixtureLabel: string }`——五种玩法
  各自带各自的概率，不再是底座的扁平 `markets` 列表。无 `fixtureId`
  （数字编号不存在）、无 `isUpcoming`。
- **中文、十进制**：标题“赔率检查器”、玩法按钮、结果标签（隐含概率 /
  差值、期望值）、输入框（“输入体彩赔率（十进制）”）、页脚（“仅作数学
  核对。模型概率为估计值，存在不确定性；期望值为正不保证赢球。”）
  全部中文；只保留十进制格式，删除美式/分数制切换器（底座的
  `OddsFormat` 与 `odds-seg` 已删）。
- **核对逻辑**：公平赔率 = 1 ÷ 模型概率（零抽水）；输入体彩赔率后显示
  隐含概率（1 ÷ 输入赔率）、差值（模型概率 − 隐含概率）、期望值
  （p×赔率 − 1）。输入须为有限数且 > 1.01。
- **删掉的两项**：半 Kelly 仓位建议（属下注建议，不是核对）；“加入串
  关”链接（指向不存在的 `/tools/parlay/`；串关是 Step 5 的工作）。
- **无数据玩法**：按钮显示“无数据”，选中后显示玩法说明与“该玩法暂无
  冻结概率（无数据），无法核对。”；半全场被选中时页脚追加研究标注。

### 单场页（`app/match/[slug]/page.tsx`）

- 头部信息不变（球队、联赛、体彩编号、内部编号、开球时间 Kickoff、
  在售状态、官方赔率、让球线、截止时间）。
- 新增“五种玩法（冻结）”五节：胜平负（四轨 M0/M1/M2/M3 分开列示，
  沿用 Step 1 文案）、让球（官方线 + 参考线无数据 + 概率无数据）、
  比分（头名 + 前三，冻结矩阵）、总进球（最多一档）、半全场（最多
  一项 + 研究标注）。任一玩法无冻结概率时显示“暂无冻结概率（无数据）”。
- 其下接 `<MatchOddsChecker plays={markets} fixtureLabel="主 vs 客
  （体彩 编号）" />`；页脚仍为数据状态、数据日期、冻结批次。
- `/match/` 固定入口无功能改动（Step 1 已实现在售列表；当前仍为
  DATA_NOT_READY 空状态）。

## 4. 单元检查

- `node scripts/step1-checks.ts`：**74/74 PASS**（重跑，无改动）。
- `node scripts/step2-checks.ts`：**111/111 PASS**（重跑，无改动）。
- `node scripts/step3-checks.ts`：**112/112 PASS**（重跑，无改动）。
- `node scripts/step4-checks.ts`：**140/140 PASS**（新脚本）。覆盖：
  构建器（真实适配器 + 合同示例形状合成条目）：五项顺序与中文标题、
  胜平负只用 M0 且三项概率逐项等于 M0、不等于 M1、source 均为“纯模型
  M0”、让球零选项且注明不代替、比分头名去重与前三顺序、总进球最多一
  档、半全场研究标注与参数、公平赔率 6 例（0.5→2、0.25→4、1→1、0/负
  数/NaN→null）与格式化；空概率五项全无数据；部分概率（仅 M0）时其余
  四项无数据；头名不在前三时补入一次（4 项）；适配器仍拒绝概率和不为
  1 的条目；核对器源码（中文文案齐全、底座英文残留已清、props 为
  plays+fixtureLabel、公平赔率走 `fairOdds`、无 matchProb、无格式切
  换器、无串关注入链接）；单场页源码（五节标题、四轨分开、让球不代替、
  半全场研究标注、≥5 处“无数据”、`dynamicParams=false`、
  `generateStaticParams` 枚举清单、Kickoff 北京时间、无 matchProb、
  无虚构数据、slug 解码一次与非法转义 404）；安全桩（`matchProb` 调用
  即抛错、`logoFor` 恒返回 `undefined`）；冻结 6 份文件 SHA 对批次清
  单；B5（新代码 3 个文件均无 `DateTimeFormat` 与 `toLocale*`）；构建
  后 out/ 检查 13 项（`/match/` 空状态与原因、在售 0 场、无单场链接、
  字体 5 个 woff2、兼容页仍在、`/match/` 仅固定入口文件、无 slug 子
  目录）。
- 检查脚本本身的教训（已修）：初版 4 项误报——核对器头注释中为说明
  删了什么而提及底座英文词（fractional/Kelly/Add to parlay/
  /tools/parlay），断言已改为对去注释源码检查；另 `tsc` 曾报 3 处
  `!==` 字面量比较（`===` 后窄化所致），已拆为独立断言。

## 5. B5（勘误 E5：P1–P6 全部时间）

- 新增时间调用点 0 处：`lib/five-plays.ts`、`MatchOddsChecker.tsx`、
  `[slug]/page.tsx` 均不格式化时间（开球/截止时间渲染复用 Kickoff
  组件，已在 Step 1/2 锁定为北京时间）；`step2-checks.ts` 的 B5 审计
  调用点总数仍为 6，重跑通过，未改审计表。
- 单场页时间实例仍为 0（在售 0 场；探针为临时验证，不进提交）；首个
  真实在售条目出现时，单场行时间在验收中复核——格式层已全部锁定，
  不会漂移。

## 6. 构建记录与冻结数据

- `tsc --noEmit`：PASS（严格模式；含一次真实报错后修复，见 §4）。
- 干净构建 #1：`npm run build`（包装器）通过，约 54 秒；路由表
  `/`、`/match/`、`/matches/`、`/robots.txt`、`/sitemap.xml`；
  `/match/[slug]/` 因清单为空仍暂存（包装器正常恢复路由）。
- 探针构建（临时补丁，§2）：直接 `next build` 两次，路由表出现
  `● /match/[slug] → /match/ENG1:2026-27:T024:T027`；补丁已撤销，
  不在提交中。
- 干净构建 #2（最终）：`npm run build`（包装器）通过；路由表与 #1
  一致。
- 本地静态服务器实测（构建 #2 的 `out/`，端口 8134）：`/` 200、
  `/match/` 200、`/matches/` 200、未知编号 `/match/does-not-exist/`
  404、编码编号 `/match/ENG1%3A2026-27%3AT024%3AT027/` 404（不在清
  单内，正确）、`match.html` 200、`matches.html` 200、GSC 文件 200；
  `/match/` 内容含 DATA_NOT_READY、真实原因、在售 0 场，无单场链接
  （仅固定入口 `/match/`），`out/match/` 仅 `index.html`、`index.txt`。
- 冻结 6 份文件 SHA（构建后重算，与 Step 1/2/3 报告一致，未改动）：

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
  `dynamicParams=false`。路由表无变化（见 §6）。
- 单场路由生成能力由探针构建实证（§2）：非空清单时路由正常生成且
  内容正确；空清单时包装器暂存路由，`out/match/` 仅固定入口文件。
- 本地服务器实测见 §6：`/match/` 200、未知 slug 404。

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

### 门禁 7 — 旧 URL 兼容：PASS（部分闭合，无变化）

- `matches.html` 的目标路由 `/matches/` 已在 Step 3 闭合；本步未动
  兼容页，`match.html` 仍在 `out/` 中且指向 `/match/`，本地服务器
  200。
- **剩余未闭合**：`picks.html` → `/picks/`、 `history.html` →
  `/history/`、`model.html` → `/model/`，由 Step 5/7/8 接入。

### 未闭合项清单（下一步）

1. **门禁 6**：同上，等用户提供验证文件。
2. **首个真实在售条目**：B2/B10 解决、状态变为 DATA_READY 后，
   以真实条目核对适配器形状与五玩法实际渲染（Step 1 报告 §1 未验证
   点）；届时包装器自动停止暂存路由；slug 解码修复已就位，无需返工。
3. **Step 5**：P4 推荐（ParlayBuilder 计算内核独立验证，r2 §2.2 B1；
   `/picks/` 路由接入，门禁 7 再闭合一项）。
4. **360/390 真实渲染**：本步只做了 DOM/构建产物级核对；真实
   360/390/768/1024 渲染须 Step 10 用浏览器核对（重点检查 P3 比分
   矩阵与五种玩法的横向滚动）。
5. **faint 对比度 4.05:1**：Step 2 已记录，建议 Step 10 复议（未改
   冻结主题）。
6. **MatchExplorer 背景图**：Step 0.5 闭环删掉的两处
   `match-tunnel-v2.webp` 引用仍缺真实素材；该组件暂缓（Step 0
   未复制），接入时再配真实图片。

## 附录：关键文件 SHA（构建后）

- 五玩法构建 `nextjs/lib/five-plays.ts`：`94af20065e38ea33…`
- 核对器 `nextjs/app/components/MatchOddsChecker.tsx`：`595872e6533b1422…`
- 单场页 `nextjs/app/match/[slug]/page.tsx`：`c69863680fde9c99…`
- 检查脚本 `nextjs/scripts/step4-checks.ts`：`688d6a7392971fad…`
- `nextjs/package.json`：`762c0e14ff7d8ef5…`（仅新增 `check:step4`）

## 未改动

`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与
Step 1/2/3 一致）、工作流文件（`.github/workflows/build.yml`）、底座原仓
库、JCZQ/CODEX1。未推送、未部署。探针临时补丁（`contracts.ts` 与页内
日志）已全部撤销，不在提交中。
