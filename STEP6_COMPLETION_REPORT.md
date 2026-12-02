# Step 6 完成报告（P1 首页，2026-12-02）

## 结论

Step 6 首页已完成，本地提交（未推送）。`tsc --noEmit` 通过；两次
干净构建（包装器）均通过；Step 1 的 74 项、Step 2 的 111 项、Step 3
的 112 项、Step 4 的 140 项、Step 5 的 120 项检查重跑全部通过；
Step 6 新检查 **92/92 通过**（含构建后 out/ 检查 27 项）。

**门禁结论：门禁 3 PASS（路由表无变化，`/` 早已存在；首页是内容
替换，不是新路由）；门禁 5 PASS（无变化，两次构建均为 5 个本地
woff2）；门禁 6 BLOCKED（无变化：仍需用户在 Search Console 建资产
并提供验证文件——未擅自建任何资产）；门禁 7 无变化（`/` 即
index.html，不需要兼容文件；剩余 `/history/`、`/model/` 由 Step 7/8
接入）。**

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
  （SHA `051ee089…`）+ 勘误（含“归档补正”），Step 6 行见 r2 §5、§2.2
  （MatchCard/LiveTicker/CountUp 拼装、TodayPortal 不用）、§3.3（新鲜
  度披露）、§4.2（A5 旧 URL）。
- Step 5 已完成并经父代理独立复核通过（本地提交 d347b2b，未推送；
  门禁 3/5 PASS，门禁 7 再闭合一项，门禁 6 BLOCKED）。
- 冻结数据：仓库根目录 `data/` 的 6 份文件 SHA 与 Step 1/2/3/4/5
  报告逐项一致，构建前后均未改动（见 §6）。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/scripts/step6-checks.ts` | Step 6 单元检查（92 项，见 §4） | `c6f2663cef977f72…` |

### 修改的文件

| 文件 | 改动 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/page.tsx` | Step 0 占位页替换为真实首页（§1） | `3143cb15a07e53ea…` |
| `nextjs/lib/contracts.ts` | 冻结数据层新增 `homepage` 字段：严格解析 homepage 合同（§2） | `0c659a5035ddf8af…` |
| `nextjs/package.json` | 新增 `check:step6` 脚本（仅此一项，单行格式不变） | `3cc9a836acfc1e2d…` |

## 1. 首页（`app/page.tsx`）

- **唯一数据源**：Step 1 数据层（`getFrozenData()`），读冻结
  `status.json` + `homepage_contract.json`（v1.1）+ 批次清单；不读
  底座数据、不重新采集、不虚构。
- **当前真实状态**：冻结清单 0 场在售（`DATA_NOT_READY`，原因
  “B2 sporttery list unreachable / B10 automation permission pending”）。
  首页如实呈现：状态横幅（“官方清单暂未接通”）、数据状态、原因、
  数据日期、冻结批次、在售 0 场；今日场次节只写“当前没有在售比赛。”
  ——无任何虚构比赛、赔率、比分、概率或推荐。
- **三问齐全**（r2 Step 6 验收点）：① 今天官方清单是否可用？
  （清单状态、已核验在售场次 0 场、原因、清单有效期 24 小时 + 业务
  规则说明）；② 模型状态如何？（当前模型 INTERNAL_ELO_V1、候选
  V1.1 未晋升、融合轨道与半全场、V1/M0 纯模型历史命中率 48.88%
  978/2001 场 + 样本与说明）；③ 还剩哪些阻断？（B2/B10/B8b/RFC_3161
  四项 + B7 已解除说明）。三问的标题、数字、文案全部取自合同字
  段，页面不写合同外的数字。
- **今日场次**（r2 §2.2 拼装）：`LiveTicker`（赛程滚动条）+
  `groupFixturesByMatchday` 分组 + `PortalMatchday`（每组卡片）+
  `CountUp`（已核验场次数字）。当前 0 场，滚动条与分组均不渲染
  （LiveTicker 空列表返回 null，分组 0 组）；清单就绪后同一页面
  自动列出比赛，无需改代码。
- **去其他页面**：5 条快捷方式，标签取自合同，链接按页码映射到
  新路由（2→/matches/、3→/match/、4→/picks/、5→/history/、
  6→/model/）；页码无映射时构建失败，不渲染死链。合同仍带 v9 时
  代的 href（matches.html 等），站内导航用新路由（r2 §4.2），
  兼容页指向同一路由。
- **页面规则**：合同 `rules` 3 条原文列出。
- **LiveClock 保留在首页**：占位页是它唯一的渲染位置，Step 2 的
  B5 清点也把它记在 P1；r2 §2.2 定位为全站顶部时钟，随占位页删掉
  会使全站失去时钟，故保留在状态区（北京时间，Step 2 已锁定）。

### 两项有意的省略（均已记录在案）

1. v9 首页的“完整集成只在 B2/B10 的 P0 阻断解除、官方编号与赔率
   及让球线核验通过、真实销售截止时间建立、生产冻结与 RFC 3161
   可信时间戳链路通过后才能进行。”——**没有任何一份冻结合同包含
   这句话**，故不渲染。如需这句话，应进合同修订，不应硬编码进页面。
2. v9 首页运行时 `fetch("data/status.json")` 的状态变化横幅——静
   态导出产物中没有 `data/status.json` 可供运行时读取；r2 §3.3 的
   新鲜度披露（页脚冻结批次、数据日期、页面构建时间）是替代机制，
   首页不再做运行时拉取。

## 2. 数据层扩展（`lib/contracts.ts`，`homepage` 字段）

- 严格解析已 SHA 校验过的 `homepage_contract.json`：版本、状态、
  三问（`four_questions`）、快捷方式、规则、新鲜度阈值、状态枚举；
  字段缺失或类型不符即构建失败；不做第二份未校验的读取。
- **合同键名与实际内容不符（已记录）**：键叫 `four_questions`，
  实际只定义三问（official_list_usable / model_state / blockers）；
  v9 第四张卡是快捷方式卡。r2 Step 6 验收写的是“三问齐全”，与
  实际三问一致。解析要求三问齐全；合同将来补第四问时解析须同步改。
- **`wording_rule` 是写作规则，不是页面文案**：解析只取其中引号
  内的句子（“已核验在售场次为 0 场，当前无法确认官方实际在售比赛
  总数。”）渲染；规则本身的指令文字（“Write … Never write …”）
  永不上页。规则不以 `Write '<句子>'` 开头时构建失败。
- **状态枚举核对**：合同 `status_enum` 须包含全部 4 个 API 状态
  （DATA_NOT_READY / SOURCE_UNAVAILABLE / STALE_LIST / DATA_READY），
  否则构建失败。
- **新鲜度**：清单有效期 24 小时取自合同
  `freshness_thresholds.list_validity_hours`；业务规则说明
  （“24 hours is a business rule, not a historically validated optimal
  threshold…”）原文渲染，不把 24 小时说成经测量的最优值。

## 3. 探针构建：非空分支端到端验证

当前冻结清单 0 场，正常构建从不渲染今日场次分组。为验证非空分支
（r2 Step 6 验收点“数字与冻结合同一致”在有比赛时也成立），沿用
Step 4/5 的探针做法：先把 `contracts.ts` 备份到
`/tmp/contracts-step6-preprobe.ts`（SHA `0c659a50…`），再临时加一段
内存内探针（环境变量 `STEP6_PROBE=1` 时才生效：状态改为
DATA_READY、追加一条合同示例形状的合成条目——伯恩茅斯 vs 布伦特
福德、体彩编号 001，经真实适配器），直接跑 `next build`，核对产物
后从备份恢复。

探针构建通过，首页内容逐项核实（11/12；第 12 项见注）：

- 伯恩茅斯 / 布伦特福德、体彩编号 001、比赛日分组（12月4日周四，
  2026-12-03T20:00Z = 北京时间 12月4日 04:00，跨零点分组正确）、
  portal-matchday 分组与比赛行、在售 1 场、“官方清单已接通”横幅、
  “前往竞彩比赛列表”链接、LiveClock；
- `/matches/` 同样列出该场且无 DATA_NOT_READY。

注：原第 12 项“首页无 DATA_NOT_READY”未通过——原因是首页三问卡
的 Q1 状态行（“清单状态 DATA_NOT_READY（不可用）”）取自 homepage
合同，探针只改了 `status.json`、没改 homepage 合同，该行仍为
DATA_NOT_READY 是**正确的**（两处状态来自两份合同，探针只伪造了
其中一份）。生产上两份合同由同一冻结批次一起生成，不会出现这种
分裂。探针不改 homepage 合同是刻意的：不伪造合同。

另：探针构建的路由表仍无 `/match/[slug]/` 单场页——包装器按冻结
**文件**的 0 场清单暂存单场路由，与内存内探针注入无关；单场路由
生成能力已由 Step 4 探针实证，本步不重复（Step 5 探针报告同款说明）。

**探针已全部撤销**：`contracts.ts` 从备份恢复后 SHA-256
`0c659a5035ddf8af…` 与探针前逐字节一致；提交内无探针残留
（`STEP6_PROBE` 在 TS/TSX 中出现 0 次，检查脚本自身的断言名除外）；
最终构建 #2 为干净构建（见 §6）。撤销用备份复制，**未用
`git checkout --`**（Step 5 教训）。

## 4. 单元检查

- `node scripts/step1-checks.ts`：**74/74 PASS**（重跑，无改动）。
- `node scripts/step2-checks.ts`：**111/111 PASS**（重跑，无改动）。
- `node scripts/step3-checks.ts`：**112/112 PASS**（重跑，无改动）。
- `node scripts/step4-checks.ts`：**140/140 PASS**（重跑，无改动）。
- `node scripts/step5-checks.ts`：**120/120 PASS**（重跑，无改动）。
- `node scripts/step6-checks.ts`：**92/92 PASS**（新脚本；67 项源码/
  合同检查 + 25 项构建后 out/ 检查）。覆盖：contracts homepage 字段
  与原始合同逐项一致（版本 1.1、状态、三问标题与内容、已核验 0 场
  = 在售 0 场、引用句精确提取且不含指令文字、历史回测标签与命中
  率、样本与说明、四阻断顺序与状态、B7 已解除、5 条快捷方式标签与
  页码、3 条规则、新鲜度 24 小时、状态枚举 4 值）；首页源码（三问
  取自合同、CountUp 计已核验场次、LiveTicker + PortalMatchday 接线、
  DATA_READY 分支、四状态横幅、快捷方式页码映射与未映射抛错、
  LiveClock 保留、无虚构数据、无“今天 0 场”/“0 场比赛”/v9 独有句、
  无运行时 status.json 拉取、无时间格式化、无 matchProb）；安全桩
  （`matchProb` 调用即抛错、`logoFor` 恒返回 `undefined`）；冻结 6
  份文件 SHA 对批次清单；B5（新改两文件均无 `DateTimeFormat` 与
  `toLocale*`）；构建后 out/ 检查 27 项（`/` 空状态与原因、引用句、
  三问、四阻断、B7、5 条快捷方式标签与新路由链接、今日场次空文本、
  无比赛行、无滚动条标记、LiveClock、无 v9 独有句、`/match/`、
  `/matches/`、`/picks/` 仍为空状态、无 slug 子目录、字体 5 个
  woff2、GSC 文件、无 Google Fonts、5 个兼容页仍在）。
- 检查脚本本身的教训（已修）：初版 2 项误报——① “0 matches today”
  断言：合同规则本身引用了该禁用短语（“…must never be written as
  '0 matches today'”），页面渲染规则原文时该短语必然出现（可见 HTML
  与 Flight 载荷各一份）；断言改为“去掉规则引用后零出现”，并覆盖
  HTML 实体与 Flight 纯引号两种形式；② 快捷方式链接断言：Next.js
  Link 会加 basePath 前缀，断言改为核对
  `/football-web-pages/matches/` 等 5 条完整 href。另：`package.json`
  初版用 Python 重写整文件导致 31 行重排，已恢复单行原格式、只加
  `check:step6` 一行。

## 5. B5（勘误 E5：P1–P6 全部时间）

- 新增时间调用点 0 处：`app/page.tsx`、`lib/contracts.ts` 均不格式
  化时间（数据日期取合同字符串原文；开球时间渲染复用 Kickoff 组
  件，已在 Step 1/2 锁定为北京时间）；`step2-checks.ts` 的 B5 审计
  调用点总数仍为 6，重跑通过，未改审计表。
- 首页时间实例：LiveClock（北京时间，已在 Step 2 锁定）+ 页脚构建
  时间（北京时间，Step 1 已锁定）；首个真实在售条目出现时，今日场
  次行的开球时间在验收中复核——格式层已全部锁定，不会漂移。

## 6. 构建记录与冻结数据

- `tsc --noEmit`：PASS（严格模式；含一次真实报错后修复，见 §4）。
- 干净构建 #1：`npm run build`（包装器）通过；路由表不变（`/` 早
  已存在，1.65 kB）；`/match/[slug]/` 因清单为空仍暂存（包装器正
  常恢复路由）。
- 探针构建（临时补丁，§3）：通过；首页非空分支 11/12 核实（第 12
  项为探针伪造范围所致，见 §3 注）；补丁已撤销，不在提交中。
- 干净构建 #2（最终）：`npm run build`（包装器）通过；路由表与 #1
  一致。
- 本地静态服务器实测（构建 #2 的 `out/`，python http.server）：
  `/` 200、`/match/` 200、`/matches/` 200、`/picks/` 200、
  `matches.html`/`match.html`/`picks.html`/`history.html`/`model.html`
  200、GSC 文件 200、`robots.txt`/`sitemap.xml` 200；未知编号
  `/match/does-not-exist/` 404。
- 冻结 6 份文件 SHA（构建后重算，与 Step 1/2/3/4/5 报告一致，未改动）：

| 文件 | SHA-256（前 16 位） |
|---|---|
| `data/status.json` | `4931aedd9547e138…` |
| `data/history_contract.json` | `bf5e72448e3eba61…` |
| `data/homepage_contract.json` | `7a9a209f4dcf12d8…` |
| `data/match_detail_contract.json` | `27c224581a63c684…` |
| `data/model_quality_contract.json` | `65eb6f9843b00cab…` |
| `data/picks_contract.json` | `87f7622669cb713b…` |

## 7. 门禁重验与未闭合项

### 门禁 3 — 静态导出：PASS（无变化）

- `output: "export"`，无 API 路由、无 ISR、无 `useSearchParams`；
  唯一动态路由 `/match/[slug]/` 仍有 `generateStaticParams` 且
  `dynamicParams=false`。路由表无变化（`/` 1.65 kB）。
- 本地服务器实测见 §6：`/` 200、未知 slug 404。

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

### 门禁 7 — 旧 URL 兼容：PASS（无变化）

- `/` 即 index.html，不需要兼容文件；5 个兼容页仍在 `out/` 中且
  本地服务器 200。
- **剩余未闭合**：`history.html` → `/history/`、`model.html` →
  `/model/`，由 Step 7/8 接入。

### 未闭合项清单（下一步）

1. **门禁 6**：同上，等用户提供验证文件。
2. **首个真实在售条目**：B2/B10 解决、状态变为 DATA_READY 后，
   以真实条目核对适配器形状与首页今日场次实际渲染（Step 1 报告
   §1 未验证点）；届时包装器自动停止暂存路由；slug 解码修复已就
   位，无需返工。
3. **Step 7**：P5 历史（快照清单 + 汇总结算表 + 逐场清单 100 场 +
   半全场附录；`/history/` 路由接入，门禁 7 再闭合一项；表头 1 行、
   容器内横滑不退化，B8）。
4. **360/390 真实渲染**：本步只做了 DOM/构建产物级核对；真实
   360/390/768/1024 渲染须 Step 10 用浏览器核对（重点检查 P1 首页
   三问表格与今日场次的横向滚动）。
5. **faint 对比度 4.05:1**：Step 2 已记录，建议 Step 10 复议（未改
   冻结主题）。
6. **MatchExplorer 背景图**：Step 0.5 闭环删掉的两处
   `match-tunnel-v2.webp` 引用仍缺真实素材；该组件暂缓（Step 0
   未复制），接入时再配真实图片。

## 附录：关键文件 SHA（构建后）

- 首页 `nextjs/app/page.tsx`：`3143cb15a07e53ea…`
- 数据层 `nextjs/lib/contracts.ts`：`0c659a5035ddf8af…`
- 检查脚本 `nextjs/scripts/step6-checks.ts`：`c6f2663cef977f72…`
- `nextjs/package.json`：`3cc9a836acfc1e2d…`（仅新增 `check:step6`）

## 未改动

`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与
Step 1/2/3/4/5 一致）、工作流文件（`.github/workflows/build.yml`）、
底座原仓库、JCZQ/CODEX1。未推送、未部署。探针临时补丁已全部撤销，
不在提交中。
