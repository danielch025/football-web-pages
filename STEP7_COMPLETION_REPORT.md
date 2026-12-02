# Step 7 完成报告（P5 历史，2026-12-02）

## 结论

Step 7 历史页已完成，本地提交（未推送）。`tsc --noEmit` 通过；三次干净
构建（包装器）均通过；Step 1 的 74 项、Step 2 的 111 项、Step 3 的 112
项、Step 4 的 140 项、Step 5 的 120 项、Step 6 的 92 项检查重跑全部通过；
Step 7 新检查 **91/91 通过**（含构建后 out/ 检查 27 项）。

**门禁结论：门禁 3 PASS（路由表新增 `/history`）；门禁 5 PASS（无变化，
两次构建 5 个本地 woff2 文件名与 SHA 逐项一致）；门禁 6 BLOCKED（无变化：
仍需用户在 Search Console 建资产并提供验证文件——未擅自建任何资产）；
门禁 7 再闭合一项（`history.html` 的目标路由 `/history/` 已存在并实测
200；剩余 `/model/` 由 Step 8 接入）。**

## 0. 与任务简报的一处冲突（已按 r2 执行，请父代理复核）

任务简报写“当前冻结数据为 REPLAY_ONLY、历史结算样本为空，历史页须如实
呈现空状态”。核对冻结数据后，该前提不成立：

- 冻结 `history_contract.json`（HISTORY_CONTRACT v1.3）载有 6 份快照的完整
  结算指标、100 场逐场清单的元数据（行数、计分和、9 列映射）与半全场研究
  附录；样本 n=100（2026-09-12 至 2026-09-20），状态 REPLAY_ONLY。
- r2 Step 7 明确要求渲染四节（快照清单 + 汇总结算表 + 逐场清单 100 场 +
  半全场附录），验收为“六份快照数字与结算文件一致；逐场表 100 场齐全”。
- 冻结的 v9 历史页（绑定 v9）早已按此渲染，通页标注 REPLAY_ONLY。

因此本步按 r2 执行：渲染四节，全部标注 REPLAY_ONLY，并在页首如实写明
“正式结算：无——当前没有正式竞彩冻结（OFFICIAL_FINAL）的结算记录”，
即生产结算的空状态如实呈现，重放演练数据则按 r2 要求展示、绝不冒充正式
结算。**该决定已记录、可推翻**：如父代理坚持整页空状态，逐场清单与结算
表两节可一笔提交 revert（数据层 `history` 字段与检查脚本保留）。

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
  （SHA `051ee089…`）+ 勘误（含“归档补正”），Step 7 行见 r2 §5、§8.3
  （B8 表头一行与容器内横滑）。
- Step 6 已完成并经父代理独立复核通过（本地提交 9195c02，未推送；
  门禁 3/5 PASS，门禁 7 剩余 history/model，门禁 6 BLOCKED）。
- 冻结数据：仓库根目录 `data/` 的 6 份文件 SHA 与 Step 1/2/3/4/5/6 报告
  逐项一致，构建前后均未改动（见 §6）。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/history/page.tsx` | P5 历史页（见 §1） | `3b8fa9e4853a8cfd…` |
| `nextjs/lib/../data/history_per_match_rows.json` | 逐场 100 行派生文件（见 §2） | `5f82aba6197fadb0…` |
| `nextjs/scripts/extract-history-rows.py` | 行提取脚本（可复现，见 §2） | `5c560288b09f32ed…` |
| `nextjs/scripts/step7-checks.ts` | Step 7 单元检查（91 项，见 §4） | `a99ebfa404da8f53…` |

### 修改的文件

| 文件 | 改动 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/lib/contracts.ts` | 冻结数据层新增 `history` 字段：严格解析 history 合同 + 派生行校验（§3） | `35b7db512f9369be…` |
| `nextjs/app/globals.css` | 新增 `.table-scroll` 规则（B8，见 §5） | `e264f626a9a8b31a…` |
| `nextjs/package.json` | 新增 `check:step7` 脚本（仅此一项，单行格式不变） | `b53b2e75bc7dc1f7…` |

## 1. 历史页（`app/history/page.tsx`）

- **唯一数据源**：Step 1 数据层（`getFrozenData().history`），读冻结
  `history_contract.json`（v1.3）+ 派生行文件；不读底座数据、不重新采
  集、不虚构、不重算。
- **页首诚实状态**：REPLAY_ONLY 徽标 + “正式结算：无” + 样本说明
  （步骤 6 / 6.1 重放演练，100 场，2026-09-12 至 2026-09-20；不是正式
  竞彩冻结，不是今日在售场次；命中率是冻结工程的结算关联演示，不是
  模型表现或推广证据）+ 官方清单 DATA_NOT_READY（B2/B10）但历史仍可
  查看 + 更新时间“无数据”（三项官方值均缺失，不用构建/系统时间冒充）。
- **§1 快照清单（6 份）**：快照 | 模型版本 | 冻结文件（SHA 前 8 位） |
  结算文件（SHA 前 8 位） | 冻结覆盖 | 结算覆盖；V1.1 标“候选”。
- **§2 汇总结算表（6 份快照）**：每快照一表，5 列（玩法 | 命中率（95%
  区间） | RPS（均值 [区间]） | 对数损失（均值 [区间]） | Brier（均值
  [区间]）），8 行（M0/M1/M2/M3/比分头名/比分前三/总进球头名/让球）；
  M1 是市场隐含概率、M2/M3 是实验参数的说明在表前；每表附结算/冻结文
  件与 SHA 前 8 位 + “本批 100 场精确平局 0 次，1/k 拆分计分规则已实现
  但未触发”（合同 per_match_listing 注）。
- **§3 补充指标与 95% 区间方法**：总进球 8 档 RPS 与让球 RPS 表（6
  行）+ 方法说明（比分 Brier/对数损失重算核对最大偏差、配对自助法
  10000 次/种子 20261202、Wilson 区间、均值 ± 1.96×标准差/√n、
  FINAL_REPLAY = FINAL 不是两次独立验证）。
- **§4 逐场清单 FINAL_REPLAY_V1（100 场）**：9 列（合同 display_columns
  原序），每行带 `id="row-FINAL_REPLAY_V1-{match_id}"` 锚点；体彩编号每
  行均为“无数据（未接通官方清单）”；计分和（51.0/12.0/28.0/20.0）与
  汇总结算表一致的说明；比分前三无逐场列的说明（前三和为汇总值）。
- **§5 半全场研究附录**：V1/V1.1 头名命中率 35.0%（35.0/100）+ 研究
  标注（α 主 0.4594、α 客 0.4397 是研究参数，不进正式推荐，不进主结
  算表）。
- **§6 交叉核对与可信时间戳**：1A 演练文件 + SHA + 局限说明；完整复现
  审计（6 份快照、600 条记录、9×9 矩阵逐格核对，最大偏差 0.0，PASS）；
  RFC 3161 缺失（演练接受、生产不接受；生产冻结失败则
  OFFICIAL_FINAL_NOT_ISSUED）。
- **§7 数据契约与状态规则**：契约版本 1.3、接口状态四值、STALE_LIST
  时历史可查看/发布禁止/预测拒绝、本页是六页中唯一展示重放比赛数据的
  页面、结算关联为文件级（逐条记录级关联字段不存在，冻结文件不为补字
  段而重写）。

### 两项有意的省略（均已记录在案）

1. v9 页 EARLY 快照 M1/M2/M3 行的中文原因（“无截止日时点的存档市场赔
   率，收盘赔率不得冒充早期赔率”）——**不出现在任何一份冻结合同内**，
   按 Step 6 同款先例不渲染；本页缺失的指标格写“无数据（合同无此项）”。
   让球 RPS 的 EARLY 行同理：格内写“无数据”，表下附合同原文理由
   （英文原句照录）。
2. v9 页运行时的 `fetch("data/status.json")` 状态横幅——静态导出产物中
   没有该文件可供运行时读取（Step 6 已定不复现）；页首冻结状态 + 页脚
   批次披露是替代机制。

## 2. 逐场 100 行的数据来源（合同内无行数据）

冻结合同只含逐场清单的元数据（行数、计分和、列映射），不含 100 行本身；
合同明言 v9 历史页的渲染表是权威来源（“The page's rendered table
(web/history.html, 9 columns, 100 row anchors) is authoritative”）。做法：

- 提取脚本 `nextjs/scripts/extract-history-rows.py` 从仓库根目录的冻结
  v9 `history.html`（跟踪文件，与 `football-web/web/history.html` 逐字节
  一致，SHA-256 `320e557e74711040…`）机械提取 100 行，写入
  `nextjs/data/history_per_match_rows.json`（派生文件，附来源 SHA、提取
  命令与校验结果）。
- 提取时校验：100 行、锚点 `row-FINAL_REPLAY_V1-{match_id}`、按
  （日期，比赛编号）排序、日期在样本区间内、比分 `\d+-\d+`、命中值仅
  命中/未命中、体彩编号格全为无数据文本；从行重算的计分和与合同
  credit_sums 逐项一致（51.0/12.0/20.0）。
- 重跑提取脚本两次，输出逐字节一致（SHA `5f82aba6…`）；构建时数据层
  再校验一次（见 §3），派生文件永远不被单独信任。
- 派生文件放在 `nextjs/data/`（与 Step 1 批次清单同款位置），不在
  `data/` 内——工作流断言 `data/*.json` 恰为 6 份冻结文件，不可改。

## 3. 数据层扩展（`lib/contracts.ts`，`history` 字段）

- 严格解析已 SHA 校验过的 `history_contract.json`：版本 1.3、状态
  REPLAY_ONLY_NON_PRODUCTION、样本、6 份快照（编号按序、EARLY 无
  M1/M2/M3/让球、FINAL/FINAL_REPLAY 四项齐全、覆盖率 100/100、全部
  n=100、三元组 [均值, 下限, 上限] 有序）、结算关联（6 条，结算文件与
  源快照 SHA 与快照登记逐项一致）、逐场清单元数据（100 行、计分和
  51.0/12.0/28.0/20.0、9 列中文标题原序、精确平局 0 次）、补充指标
  （6 条、比分重算偏差 ≤0.001、让球 RPS 缺失时须有合同理由）、半全场
  研究（RESEARCH_ONLY、命中率 0.35、α 值从注文正则提取，缺失即构建失
  败）、交叉核对（演练 SHA、审计 PASS 且最大偏差 0.0、两份清单 SHA）、
  RFC 3161 MISSING、更新时间规则、重放规则。任一字段缺失或类型不符即
  构建失败；不做第二份未校验的读取。
- 派生行文件校验：来源 SHA 须等于仓库根目录 `history.html` 的实时
  SHA；合同版本须与提取时一致；100 行、锚点、日期区间、排序、去重、
  比赛编号格式（复用 `validateMatchId`）、比分格式；从行重算的计分和
  须等于合同值。

## 4. 单元检查

- `node scripts/step1-checks.ts`：**74/74 PASS**（重跑，无改动）。
- `node scripts/step2-checks.ts`：**111/111 PASS**（重跑，无改动）。
- `node scripts/step3-checks.ts`：**112/112 PASS**（重跑，无改动）。
- `node scripts/step4-checks.ts`：**140/140 PASS**（重跑，无改动）。
- `node scripts/step5-checks.ts`：**120/120 PASS**（重跑，无改动）。
- `node scripts/step6-checks.ts`：**92/92 PASS**（重跑，无改动）。
- `node scripts/step7-checks.ts`：**91/91 PASS**（新脚本；64 项源码/
  合同检查 + 27 项构建后 out/ 检查）。覆盖：合同字段与原始合同逐项
  一致（版本、状态、样本、6 快照编号与 SHA、关键指标值、补充 RPS、
  半全场 α 值、RFC 3161、审计）；派生行独立复核（来源 SHA、100 行、
  首末行、计分和重算、锚点、排序、提取可复现）；页面源码（四节齐全、
  REPLAY_ONLY、正式结算无、缺失指标文案、无 v9 专有原因、无运行时
  fetch、无 matchProb、10 个表容器）；安全桩（`matchProb` 调用即抛错、
  `logoFor` 恒返回 `undefined`）；冻结 6 份文件 SHA 对批次清单；B5
  （新改三文件均无 `DateTimeFormat` 与 `toLocale*`）；构建后 out/ 检查
  27 项（100 行锚点、6 快照编号、51.0% 与区间、0.1375/0.2297/35.0%、
  RFC 3161 缺失、无 v9 专有原因、体彩编号格恰 100 个、10 个单行 thead、
  10 个 `.table-scroll` 容器、逐场 thead 恰 9 列、字体 5 个 woff2、GSC
  文件、无 Google Fonts、其余三页仍为空状态、`/match/` 仅固定入口文件、
  5 个兼容页仍在）。
- 检查脚本本身的教训（已修）：① `matchProb` 签名是两个 Elo 数字，
  初版误传比赛编号字符串，`tsc` 报错后按 Step 6 写法改为
  `matchProb(1500, 1500)`；② 源码中断言表容器数为 10 是错的——页面源
  码中只有 5 处 `className="table-scroll"`（汇总结算表是同一组件渲染
  6 次），改为断言源码 5 处、构建后 HTML 10 处；③ 构建后 HTML 中裸文
  本“无数据（未接通官方清单）”出现 199 次——内嵌的 RSC flight 载荷
  复制了大部分可见字符串，断言改为数 `<td>` 包裹的出现次数（恰
  100）；④ 初版误删了 woff2 断言的 `check(` 开头（编辑失误），已恢复。

## 5. B5 与 B8

- **B5**：新增时间调用点 0 处：页面与数据层均不格式化时间（日期取合同
  字符串原文；开球时间不渲染）；`step2-checks.ts` 的 B5 审计调用点总数
  仍为 6，重跑通过，未改审计表。
- **B8（表头一行与容器内横滑）**：`globals.css` 新增 `.table-scroll {
  overflow-x: auto; }`（加在 `.matrix-table-scroll` 旁；只加规则，不改
  主题、不改现有选择器）。表头一行已有保障：`table.data th` 的
  `white-space: nowrap`（构建后 CSS 已核实）。DOM 级核实：构建后
  `/history/` 的 10 张表全部在 `.table-scroll` 容器内、每表恰一个
  `<thead>`、逐场 thead 恰 9 列；构建后 CSS 含 `.table-scroll` 规则与
  `white-space: nowrap`。真实窄屏渲染（360/390）仍须 Step 10 用浏览器
  核对（本步无浏览器，见 §7）。

## 6. 构建记录与冻结数据

- `tsc --noEmit`：PASS（严格模式；含一次真实报错后修复，见 §4）。
- 干净构建 #1：`npm run build`（包装器）通过；路由表新增 `○ /history`
  （161 B）；`/match/[slug]/` 因清单为空仍暂存（包装器正常恢复路由）。
- 干净构建 #2：通过；路由表一致；5 个 woff2 文件名与 SHA 已记录
  （`/tmp/w7-b2.txt`，与本地源文件逐字节一致）。
- 干净构建 #3（最终）：通过；5 个 woff2 与 #2 逐项一致（diff 无差异）。
- 本地静态服务器实测（构建 #3 的 `out/`，python http.server）：
  `/history/` 200、`/ `200、`/match/` 200、`/matches/` 200、`/picks/`
  200、`history.html`/`model.html` 200、GSC 文件 200、`robots.txt`/
  `sitemap.xml` 200；未知编号 `/match/does-not-exist/` 404、编码编号
  `/match/ENG1%3A2026-27%3AT024%3AT027/` 404（不在清单内，正确）。
  注：第一次服务器实测中三个兼容页返回 301——系陈旧服务器进程仍在占
  用端口、服务了另一目录；用干净端口重跑后全部为 200，与 Step 5 同款
  说明一致（不是本站问题）。
- 冻结 6 份文件 SHA（构建后重算，与 Step 1/2/3/4/5/6 报告一致，未改动）：

| 文件 | SHA-256（前 16 位） |
|---|---|
| `data/status.json` | `4931aedd9547e138…` |
| `data/history_contract.json` | `bf5e72448e3eba61…` |
| `data/homepage_contract.json` | `7a9a209f4dcf12d8…` |
| `data/match_detail_contract.json` | `27c224581a63c684…` |
| `data/model_quality_contract.json` | `65eb6f9843b00cab…` |
| `data/picks_contract.json` | `87f7622669cb713b…` |

### 显示取整说明（不是数据错误）

补充指标总进球 RPS：EARLY_V1 合同原值 0.137529，FINAL_V1 合同原值
0.137492；页面按 v9 口径保留 4 位小数，两者都显示为 0.1375。检查脚本
断言合同原值确为不同（0.137529 ≠ 0.137492），取整只是显示口径。

## 7. 门禁重验与未闭合项

### 门禁 3 — 静态导出：PASS

- `output: "export"`，无 API 路由、无 ISR、无 `useSearchParams`；
  唯一动态路由 `/match/[slug]/` 仍有 `generateStaticParams` 且
  `dynamicParams=false`。路由表新增 `○ /history`。
- 本地服务器实测见 §6：`/history/` 200、未知 slug 404。

### 门禁 5 — 字体：PASS（无变化）

- 构建 #2 与 #3 的 `out/_next/static/media/` 均为 5 个本地 woff2，
  文件名与 SHA 逐项一致；构建产物无 Google Fonts URL；部署后实际渲
  染效果仍须首次部署时核对（Step 0.5 已记录的限制）。

### 门禁 6 — GSC：BLOCKED（无变化）

- 底座验证文件 `googlee6ec037890b1d70e.html` 仍在 `out/` 根目录，
  逐字节一致；但它验证的是底座资产，不是我方站点。
- 仍需用户操作（Step 1 报告 §5 的五步，未擅自创建任何资产）：在
  Search Console 建 URL 前缀资产
  `https://danielch025.github.io/football-web-pages/`，提供我方专属
  HTML 验证文件，收到后接入 `public/`、重建、核对、记录 VERIFIED。

### 门禁 7 — 旧 URL 兼容：PASS（再闭合一项）

- `history.html` 的目标路由 `/history/` 已存在并实测 200；兼容页本身
  仍在 `out/` 中且指向正确。
- **剩余未闭合**：`model.html` → `/model/`，由 Step 8 接入。

### 未闭合项清单（下一步）

1. **门禁 6**：同上，等用户提供验证文件。
2. **§0 的冲突**：本步按 r2 渲染而非整页空状态；父代理复核后如坚持
   空状态，逐场清单与结算表两节可一笔提交 revert。
3. **首个真实在售条目**：B2/B10 解决、状态变为 DATA_READY 后，以真实
   条目核对适配器形状（Step 1 报告 §1 未验证点）；届时包装器自动停止
   暂存路由；slug 解码修复已就位，无需返工。
4. **Step 8**：P6 模型（CalibrationChart 限定主胜概率校准图 + 回测表
   2001 场 + V1.1 对比 + 配对自助法区间 + 100 场重放 + 半全场研究；
   `/model/` 路由接入，门禁 7 闭合最后一项；表头 1 行、容器内横滑不退
   化，B8）。
5. **360/390 真实渲染**：本步只做了 DOM/CSS 级核对；真实
   360/390/768/1024 渲染须 Step 10 用浏览器核对（重点检查 P5 历史逐场
   表的横向滚动）。
6. **faint 对比度 4.05:1**：Step 2 已记录，建议 Step 10 复议（未改冻结
   主题）。
7. **MatchExplorer 背景图**：Step 0.5 闭环删掉的两处
   `match-tunnel-v2.webp` 引用仍缺真实素材；该组件暂缓（Step 0
   未复制），接入时再配真实图片。

## 附录：关键文件 SHA（构建后）

- 历史页 `nextjs/app/history/page.tsx`：`3b8fa9e4853a8cfd…`
- 数据层 `nextjs/lib/contracts.ts`：`35b7db512f9369be…`
- 检查脚本 `nextjs/scripts/step7-checks.ts`：`a99ebfa404da8f53…`
- 提取脚本 `nextjs/scripts/extract-history-rows.py`：`5c560288b09f32ed…`
- 派生行文件 `nextjs/data/history_per_match_rows.json`：`5f82aba6197fadb0…`
- 样式 `nextjs/app/globals.css`：`e264f626a9a8b31a…`
- `nextjs/package.json`：`b53b2e75bc7dc1f7…`（仅新增 `check:step7`）

## 未改动

`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与
Step 1/2/3/4/5/6 一致）、工作流文件（`.github/workflows/build.yml`）、
底座原仓库、JCZQ/CODEX1。未推送、未部署。无临时探针补丁（本步非空分支
即正常分支，无需探针构建）。
