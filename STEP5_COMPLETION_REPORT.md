# Step 5 完成报告（P4 推荐，2026-12-02）

## 结论

Step 5 推荐页已完成，本地提交（未推送）。`tsc --noEmit` 通过；两次
干净构建（包装器）均通过；Step 1 的 74 项、Step 2 的 111 项、Step 3
的 112 项、Step 4 的 140 项检查重跑全部通过；Step 5 新检查
**120/120 通过**（含构建后 out/ 检查 14 项）。

**门禁结论：门禁 3 PASS（路由表新增 `/picks`）；门禁 5 PASS（无变化，
两次构建均为 5 个本地 woff2）；门禁 6 BLOCKED（无变化：仍需用户在
Search Console 建资产并提供验证文件——未擅自建任何资产）；门禁 7
再闭合一项（`picks.html` 的目标路由 `/picks/` 已存在并实测 200；
剩余 `/history/`、`/model/` 由 Step 7/8 接入）。**

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
  （SHA `051ee089…`）+ 勘误（含“归档补正”），Step 5 行见 r2 §5、§2.2
  （ParlayBuilder、B1）、§4.2（A5）；串关规则按模板 v2 改动 7 第 4–5 条。
- Step 4 已完成并经父代理独立复核通过（本地提交 2fbe06d，未推送；
  门禁 3/5 PASS，门禁 7 部分闭合，门禁 6 BLOCKED）。
- 冻结数据：仓库根目录 `data/` 的 6 份文件 SHA 与 Step 1/2/3/4 报告
  逐项一致，构建前后均未改动（见 §6）。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/lib/parlay-calculator.ts` | 串关计算内核（纯函数，见 §1） | `fa2893388187d7b2…` |
| `nextjs/scripts/parlay-reference.py` | Python 独立参考实现（见 §2） | `51ed42ef1806268e…` |
| `nextjs/scripts/parlay-test-vectors.json` | 两实现共享的测试向量（5 校准 + 17 档位 + 23 串关） | `48f05938d06444d7…` |
| `nextjs/scripts/generate-parlay-vectors.py` | 向量生成器（期望值由 Python 参考实现算出，见 §2） | `22b44a94b7a931f2…` |
| `nextjs/scripts/step5-checks.ts` | Step 5 单元检查（120 项，见 §4） | `0e1029aaa08a5814…` |
| `nextjs/app/picks/page.tsx` | P4 推荐页（见 §3） | `0adab20dccf88454…` |

### 修改的文件

| 文件 | 改动 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/components/ParlayBuilder.tsx` | 重写：中文、体彩口径、只作计算器（§3） | `2702e7c17d4d827a…` |
| `nextjs/lib/contracts.ts` | 冻结数据层新增 `picks` 字段：严格解析 picks 合同（§3） | `36aa000f8881fc1b…` |
| `nextjs/package.json` | 新增 `check:step5` 脚本（仅此一项） | `d04f80122e50b387…` |

## 1. 串关计算内核（`lib/parlay-calculator.ts`）

纯函数模块，无 node: 依赖、无 I/O、无时间格式化（B5 调用点总数不变），
服务端与客户端组件均可导入。

- **校准概率 `calibrateWdl`**（模板改动 7 第 1 条）：logit 池
  0.35·logit(p_模型) + 0.65·logit(p_市场)，逐项算、硬上限
  p_cal ≤ p_市场+12 点且 ≤68%（p_市场 >75% 且 |Δ|<5 点时豁免），再
  归一化到 100%。无市场价时 p_cal = 0.8·p_模型 + 0.2·联赛先验
  （主胜 44% / 平 25% / 客胜 31%），并标记 `marketMissing`（该腿自动
  禁入 A 档）。概率 0/1 进 logit 前钳制到 [1e-9, 1−1e-9]。
- **档位 `rateTier`**（模板改动 7 第 4 条）：先判 C（≥4 条、|Δ|>15、
  p_cal<50%、翻转 ≥2 次、未开售/已开球），再判 B（3 条、8<|Δ|≤15、
  50%≤p_cal<55%），再判 A（≤2 条、|Δ|≤8、p_cal≥55%、已开售未开球、
  当日未翻转）；放大器条数、翻转次数、Δ 任一未知且无 B/C 条件触发时
  为 UNRATED，绝不放进 A 档（fail-closed）。单次翻转（恰 1 次）模板
  未定，归为 UNRATED（已记录）。
- **`evaluateParlay`**（模板改动 7 第 5 条）：腿期望 =
  p_cal×体彩赔率−1；联合命中概率 = ∏p_cal（同类错误折扣见下）；
  联合体彩赔率 = ∏腿赔率；串关期望 = 联合命中率×联合赔率−1。
  主推（MAIN）须同时满足：每腿期望 >0、二串期望 >+10%（3 腿及以上
  合计期望 >0）、联合校准命中率 ≥30%、全部腿为 A 档；否则 NOT_MAIN
  并逐条列出原因。
- **相关事件**：同一场比赛选两腿时直接拒绝计算（NOT_CALCULABLE，
  “同一场比赛的不同玩法不得当成相互独立事件相乘”）。
- **同类错误折扣**：两腿 Δ 同向且均 |Δ|>8 点时，联合概率 ×0.95；
  N 腿时按违规对数计（0.95^对数），模板只写了两腿情形，按对扩展已
  在模块头注释中写明，不是暗改。
- **无法计算即拒绝**：腿无冻结校准概率、无冻结体彩赔率、概率不在
  (0,1)、赔率 ≤1.01 或非有限数时，一律 NOT_CALCULABLE 并说明原因；
  胜平负概率绝不代替让球概率/赔率（B2）。
- **适配器 `fixtureToParlayLegs`**：每场出 5 条候选腿（胜平负 3 条
  + 让球 2 条）。胜平负腿用冻结 M0/M1 校准、赔率取 official_odds；
  让球腿无概率、无赔率（冻结条目本来就没有），档位 UNRATED。档位
  由 rateTier 算，放大器/翻转未知（null）——因此当前冻结数据下，
  腿可为 B 或 C，但**永远到不了 A**（见 §5 探针验证）；A 档须等
  picks 流水线把放大器条数与翻转情况随推荐一并冻结（见 §7 未闭合
  项 2）。界面把联合数字称作“模型估计命中概率”，不称真实命中率。

## 2. Python 独立参考实现与共享向量（B1 交叉核对）

- `parlay-reference.py` 按同一规范独立写成（不是把 TS 翻译成
  Python），实现 calibrateWdl / rateTier / evaluateParlay 三项。
- `parlay-test-vectors.json` 为两实现共享的向量：5 个校准用例
  （含无市场回退、硬上限、>75% 豁免、模型概率为 0 的钳制）、17 个
  档位用例（A/B/C/UNRATED 全覆盖）、23 个串关用例（主推、二串期望
  不足、联合命中率不足、单腿期望为负、同场两腿、无概率腿、赔率
  1.00/1.01 边界、概率 0/1 边界、同向折扣/反向不折扣/单腿不足 8 点
  不折扣、三腿 0–10% 区间、三对折扣、赔率为 null、联合命中率恰
  30% 边界、8 腿、单腿、空串）。
- 期望值由 Python 参考实现算出（`generate-parlay-vectors.py`），
  其中两处可手算的已手工核对：无市场回退 {0.568, 0.25, 0.182}
  （0.8·模型 + 0.2·先验），联合命中率 30% 边界（0.6×0.5 在 IEEE
  双精度下恰为 0.3）。
- **核对结果：TS 内核 45/45、Python 参考 194/194（5 校准×4 断言 +
  17 档位 + 23 串关×7 断言），两实现在全部向量上逐项一致。**

## 3. 推荐页与 ParlayBuilder

### ParlayBuilder（重写）

- 中文、体彩串关口径（胜平负 + 让球混合）、赔付用冻结体彩赔率；
  每场比赛最多选 1 腿、最多 8 腿；按联赛筛选；腿按钮显示校准概率
  （或“无数据”）与档位（A 档/B 档/C 档/未定档）。
- 串关单只显示 `evaluateParlay` 的结果：模型估计命中概率、体彩串关
  赔率、串关期望值、主推/不作主推及逐条原因；无法计算时列出原因。
- 删掉底座的三项：手动输入庄家串关赔率（赔付改由冻结腿赔率连乘）、
  `?add=` 深链（Step 4 已删喂给它的链接）、`tom_parlay_legs_v1`
  存储键（改为 `football-web-parlay-legs-v1`，只存用户自己的串关）。
  删掉“真实命中概率”说法，页脚写明“只作计算器，不直接给推荐……
  期望值为正不保证赢球”。
- 开球时间复用 Kickoff 组件（北京时间，已在 Step 1/2 锁定）；本步
  不新增任何时间格式化调用点。

### 推荐页（`app/picks/page.tsx`）

- 数据层扩展：`contracts.ts` 的 `getFrozenData()` 新增 `picks`
  字段，严格解析已 SHA 校验过的 picks_contract.json（五硬门槛、
  阻断清单、准入轨道、规则、未满足时的页面口径），字段缺失或类型
  不符即构建失败；不做第二份未校验的读取。
- 当前状态（五门全 UNMET、在售 0 场）：只显示空状态 + 阻断清单
  （B2/B10/B8b/RFC_3161）+ 五硬门槛（全 UNMET）+ 概率轨道说明
  （全部通过后唯一可用轨道为纯模型 M0，当前已准入轨道：无）+
  合同规则；**不渲染 ParlayBuilder，不展示任何推荐、排名、串关与
  稳胆，不发模拟票**（合同 when_gates_unmet）。
- 非空分支（DATA_READY + 在售场次 + 五门全 MET 时才进入）：用
  `fixtureToParlayFixture` 把冻结场次转成候选腿，渲染 ParlayBuilder。

## 4. 单元检查

- `node scripts/step1-checks.ts`：**74/74 PASS**（重跑，无改动）。
- `node scripts/step2-checks.ts`：**111/111 PASS**（重跑，无改动）。
- `node scripts/step3-checks.ts`：**112/112 PASS**（重跑，无改动）。
- `node scripts/step4-checks.ts`：**140/140 PASS**（重跑，无改动）。
- `node scripts/step5-checks.ts`：**120/120 PASS**（新脚本；106 项
  源码/单元检查 + 14 项构建后 out/ 检查）。覆盖：内核对共享向量
  （校准 5、档位 17、串关 23，含 NOT_CALCULABLE 原因子串核对）；
  Python 参考实现运行并通过 194/194；适配器（真实适配器 + 合同示
  例形状合成条目：5 腿、胜平负校准值与 `calibrateWdl` 一致、让球腿
  无概率无赔率、主胜腿 UNRATED 而非 A、无概率条目、无市场回退
  0.608/0.21/0.182、已开球场次为 C 档）；ParlayBuilder 源码（中文
  文案、底座英文残留已清、无 `?add=`、无手动赔率输入、存储键已改、
  每场 1 腿、最多 8 腿、“模型估计命中概率”）；推荐页源码（空状态、
  五门全 MET 才渲染计算器、无虚构数据、无时间格式化）；contracts
  picks 字段与合同一致（5 门 UNMET、已准入为空、可发布 0 条）；
  安全桩（`matchProb` 调用即抛错、`logoFor` 恒返回 `undefined`）；
  冻结 6 份文件 SHA 对批次清单；B5（新代码 3 个文件均无
  `DateTimeFormat` 与 `toLocale*`）；构建后 out/ 检查 14 项
  （`/picks/` 空状态与原因、阻断清单、五硬门槛、可发布 0 条、无
  计算器标记、无比赛行、兼容页仍在、`/match/` 与 `/matches/` 仍为空
  状态、无 slug 子目录、字体 5 个 woff2、GSC 文件、无 Google Fonts）。
- 检查脚本本身的教训（已修）：初版 4 项误报——`legEV` 浮点严格相等
  （0.6×2.0−1 在双精度下为 0.19999999999999996，改为容差比较）；
  适配器档位期望写错（示例条目主胜腿 pCal 0.417 <50% 应为 C 档，
  不是 UNRATED；已换一组主胜腿 pCal ≈0.62 的示例数，使 UNRATED /
  C 两档都被覆盖）；无市场回退期望值按旧模型数错写（应为
  0.608/0.21/0.182）；`STEP5_PROBE` 断言把检查脚本自身也扫进去
  （已排除自身文件）。另：React 静态 HTML 在 JSX 文本与表达式之间
  插入 `<!-- -->`，`可发布推荐 0 条`的文本断言须先去掉该分隔符
  （Step 3 的同类教训）。

## 5. 探针构建：非空分支端到端验证

当前冻结清单 0 场，正常构建从不渲染计算器。为验证非空分支（r2
Step 5 验收点“串关计算与体彩实价一致”），沿用 Step 4 的探针做法：
临时给 `lib/contracts.ts` 加一段内存内探针（环境变量
`STEP5_PROBE=1` 时才生效：状态改为 DATA_READY、五门改为 MET、追加
一条合同示例形状的合成条目，经真实适配器），直接跑 `next build`，
核对产物后立即撤销。

探针构建通过，`/picks/` 内容逐项核实（17/17）：计算器外壳（串关核算）、
合成场次（伯恩茅斯 vs 布伦特福德、体彩编号 001）、胜平负/让球五枚
腿按钮、主胜腿校准概率 62%、让球腿“无数据”、档位徽章（主胜腿未定
档、平/客 C 档）、空串关提示（选 2 腿或更多）、“只作计算器”声明、
无阻断清单、无 DATA_NOT_READY、单场页链接正确、五门已通过的说明。
本地服务器实测 `/picks/` 200、`/matches/` 200。

探针同时证实了 fail-closed 的档位行为：主胜腿 pCal 62%、Δ +5 点，
仍为**未定档而非 A 档**——因为放大器条数与翻转情况未冻结，rateTier
不放 A 档。

**探针已全部撤销**：`contracts.ts` 恢复后 SHA-256
`36aa000f8881fc1b2781a518afea18942a3c381f817069039e17c33289601836`
与探针前逐字节一致；提交内无探针残留（`STEP5_PROBE` 在 TS/TSX
中出现 0 次，检查脚本自身的断言名除外）；最终构建 #2 为干净构建
（见 §6）。

教训（已记入本报告，避免重犯）：撤销探针时第一次用了
`git checkout -- nextjs/lib/contracts.ts`，该命令会丢弃该文件上
**全部未提交改动**，连同 Step 5 的 picks 字段扩展一起删掉了（文件
回到 Step 1 提交版）。已按原样重写三处扩展，并用 SHA-256 核对恢复
到探针前的值（`36aa000f…`）；此后撤销临时补丁一律先备份工作区文件，
不用 `git checkout -- <file>`。

## 6. 构建记录与冻结数据

- `tsc --noEmit`：PASS（严格模式）。
- 干净构建 #1：`npm run build`（包装器）通过；路由表新增
  `○ /picks`（4.12 kB）；`/match/[slug]/` 因清单为空仍暂存（包装
  器正常恢复路由）。
- 探针构建（临时补丁，§5）：通过；路由表与 #1 一致（包装器按冻结
  文件的 0 场清单暂存单场路由，与探针注入无关——单场路由生成能力
  已由 Step 4 探针实证，本步不重复）。
- 干净构建 #2（最终）：`npm run build`（包装器）通过；路由表与 #1
  一致。
- 本地静态服务器实测（构建 #2 的 `out/`，python http.server）：
  `/` 200、`/match/` 200、`/matches/` 200、`/picks/` 200、
  `picks.html`/`match.html`/`history.html`/`model.html` 200、GSC
  文件 200、`robots.txt`/`sitemap.xml` 200；未知编号
  `/match/does-not-exist/` 404、编码编号
  `/match/ENG1%3A2026-27%3AT024%3AT027/` 404（不在清单内，正确）。
  注：`npx serve` 会把 `/picks.html` 301 到 `/picks`（clean-URL 行
  为，因存在同名目录），不是本站问题；python http.server 下均为
  200，与 GitHub Pages 的纯文件服务一致。
- 冻结 6 份文件 SHA（构建后重算，与 Step 1/2/3/4 报告一致，未改动）：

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
  `dynamicParams=false`。路由表新增 `○ /picks`。
- 本地服务器实测见 §6：`/picks/` 200、未知 slug 404。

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

### 门禁 7 — 旧 URL 兼容：PASS（再闭合一项）

- `picks.html` 的目标路由 `/picks/` 已存在并实测 200；兼容页本身
  仍在 `out/` 中且指向正确。
- **剩余未闭合**：`history.html` → `/history/`、`model.html` →
  `/model/`，由 Step 7/8 接入。

### 未闭合项清单（下一步）

1. **门禁 6**：同上，等用户提供验证文件。
2. **A 档定档输入**：当前冻结数据下腿到不了 A 档（放大器条数与
   翻转情况未冻结，rateTier 不放 A）。主推串须等 picks 流水线把
   这两项随推荐一并冻结，或合同新增相应字段；在此之前推荐页是
   计算器，不是推荐器——与 r2“只作计算器，不直接给推荐”一致。
3. **首个真实在售条目**：B2/B10 解决、状态变为 DATA_READY 后，
   以真实条目核对适配器形状与五玩法/串关实际渲染（Step 1 报告 §1
   未验证点）；届时包装器自动停止暂存路由；slug 解码修复已就位，
   无需返工。
4. **Step 6**：P1 首页（状态总览卡片 + 模型状态 + 阻断清单）。
5. **360/390 真实渲染**：本步只做了 DOM/构建产物级核对；真实
   360/390/768/1024 渲染须 Step 10 用浏览器核对（重点检查 P4 串关
   计算器的横向滚动）。
6. **faint 对比度 4.05:1**：Step 2 已记录，建议 Step 10 复议（未改
   冻结主题）。
7. **MatchExplorer 背景图**：Step 0.5 闭环删掉的两处
   `match-tunnel-v2.webp` 引用仍缺真实素材；该组件暂缓（Step 0
   未复制），接入时再配真实图片。

## 附录：关键文件 SHA（构建后）

- 串关内核 `nextjs/lib/parlay-calculator.ts`：`fa2893388187d7b2…`
- 数据层 `nextjs/lib/contracts.ts`：`36aa000f8881fc1b…`
- 计算器 `nextjs/app/components/ParlayBuilder.tsx`：`2702e7c17d4d827a…`
- 推荐页 `nextjs/app/picks/page.tsx`：`0adab20dccf88454…`
- Python 参考 `nextjs/scripts/parlay-reference.py`：`51ed42ef1806268e…`
- 测试向量 `nextjs/scripts/parlay-test-vectors.json`：`48f05938d06444d7…`
- 向量生成器 `nextjs/scripts/generate-parlay-vectors.py`：`22b44a94b7a931f2…`
- 检查脚本 `nextjs/scripts/step5-checks.ts`：`0e1029aaa08a5814…`
- `nextjs/package.json`：`d04f80122e50b387…`（仅新增 `check:step5`）

## 未改动

`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与
Step 1/2/3/4 一致）、工作流文件（`.github/workflows/build.yml`）、
底座原仓库、JCZQ/CODEX1。未推送、未部署。探针临时补丁已全部撤销，
不在提交中。
