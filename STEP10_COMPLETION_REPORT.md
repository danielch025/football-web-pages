# Step 10 完成报告 — 全回归 + 切换准备（不推送、不切换）

- 日期：2026-12-02（北京时间，晚间）
- 基线：本地分支 `migration/nextjs-step0`，父提交 `e35ec49`（Step 9），树干净后开工
- 本步提交：见文末（本地提交，未推送）
- 结论：**回归全部通过，切换准备就绪度见 §4**。黄金测试 143/143、Step 1–9 检查全部重跑通过、Step 10 新增检查 91 项通过（0 失败，11 项诚实跳过）。门禁无变化：3/5 PASS，6 BLOCKED（等用户给 GSC 验证文件），7 全部闭合。

## 1. 改动清单

| 文件 | 改动 |
|---|---|
| `nextjs/app/globals.css` | 唯一产品代码改动：`--faint` 由 `#6e7a67`（对比度 4.05:1，低于 4.5:1）改为 `#7a8774`（4.84:1），见 §2.5 |
| `nextjs/scripts/golden_v10.py`（新增） | v10 黄金测试运行器：G001–G076 从冻结的 `test_golden.py` 逐段重跑（只读，元数据写操作已屏蔽）；G077–G114、G124–G143 按 v9 实现改写为 `nextjs/out/` 断言；G115–G123 首次实现（v9 只定义、从未执行，见 §3.1） |
| `nextjs/scripts/step10-checks.ts`（新增） | Step 10 检查脚本：页脚新鲜度（§3.3）、响应式与补充检查（DOM/CSS）、对比度与动效（B9）、v10 绑定核对、回滚演练、fail-closed 负向构建测试、旧 URL/GSC/DNS/HTTPS、切换清单可执行性 |
| `nextjs/data/golden_tests_v10.json`（新增） | 黄金测试收据：143/143 PASS |
| `nextjs/data/binding_v10.json`（新增） | v10 绑定：116 文件，2,708,622 字节，buildId `f8X5BmE6Jy8YLBxvpovM3` |
| `nextjs/scripts/build_reproducibility_v10.py` + `nextjs/data/build_reproducibility_v10.json`（新增） | 两次干净构建一致性核对：PASS |
| `nextjs/scripts/generate_binding_v10.py`（新增） | v10 绑定生成器 |

未改动：工作流文件、Pages 发布源、main、线上站、`web/`（v9 源码）、6 份冻结数据（SHA 不变）、v9 绑定（90 文件）、v9 独立可发布备份（14 文件，270,822 字节）。

## 2. 验证数字

- `npx tsc --noEmit`：通过；`npm run build`（干净重建）：通过。
- Step 1–9 检查重跑（重建后）：74 / 111 / 112 / 140 / 120 / 92 / 91 / 140 / 61，全部通过，0 失败。
- 黄金测试：**143/143 PASS**（收据 `nextjs/data/golden_tests_v10.json`，harness 检查 G000/G000b 通过）。
- Step 10 检查：**91 通过，0 失败，11 跳过**（`node scripts/step10-checks.ts`，exit 0）。
- 构建可复现性：两次干净构建 51/51 文件一致（差异仅构建派生标识：buildId、chunk 哈希、页脚构建时间），PASS。
- 回滚演练（§6.3/A9/C10）：本地静态服务 v9 备份，六页 200 + 各页标识齐全、样式与 `data/status.json` 200、未知路径 404。**通过**。
- Fail-closed 负向构建（§6.2/§3.3）：在隔离的 scratch worktree 里把冻结的 `status.json` 写坏，构建在 `validate-frozen` 一步失败（`status.json is not valid JSON`），未产出可部署的 `out/`；主树 `out/` 51 文件字节不变。**通过**。一阶段工作流是纯构建（无 `deploy-pages` 步骤），构建失败不可能触及线上站。
- 页脚新鲜度（§3.3）：六页页脚均含冻结批次 `v9-2026-12-02`、批次清单 SHA 前 12 位、DATA_NOT_READY、数据日期 2026-12-02、构建时间（北京时间）。批次清单的 `status_sha256` 与现场 `status.json` 的 SHA 一致（两级链条都已核对）。
- 旧 URL / DNS / HTTPS（本地部分）：固定 `/match/` 入口存在、未知 slug 404（`dynamicParams=false`）、`danielch025.github.io` 可解析、线上站 HTTPS 200（v9 现场站）。旧地址跳转与 GSC 文件 200 须切换当天在线上重验（见 §4）。
- GSC 门禁 6：**仍 BLOCKED**。`nextjs/public/` 里只有一个 `google*.html`，是底座的 `googlee6ec037890b1d70e.html`（SHA `9d2f24c5…`），验证的是底座资产、不是我方资产；我方专属文件仍须用户提供（见 §4）。

### 2.1 响应式与补充检查（DOM/CSS；真机渲染仍欠）

- 视口 meta 六页齐全且允许缩放（无 `maximum-scale=1` / `user-scalable=no`）。
- CSS 无大于 360px 的固定宽度（唯一 420px 是 `.record-stage::before` 的装饰性 SVG 背景，绝对定位、父级 `overflow:hidden` 已裁剪）。
- 断点齐全（≤720px 与 900–1180px 均有）；`.table-scroll` / `.matrix-table-scroll` 均为 `overflow-x: auto`。
- 表头（B8）：12 张数据表均为 1 行表头；其余为键值表（行首皆 `<th>`）。宽表（≥5 列）全部在横滑容器内；**例外 2 张**：模型页两张 4 列校准分位表未包在横滑容器内（窄表，360px 未实测，见 §3.6）。
- 长内容：最长队名（Brighton & Hove Albion FC）正常渲染；历史页 100 行完整渲染；队名过长时以省略号截断（`.mc-team`）；中文按原生规则断行（CSS 无 `overflow-wrap` 规则，见 §3.6）。
- 键盘：六页均有跳到正文链接，`:focus-visible` 样式齐全，导航开关含 `aria-expanded` / `aria-controls`。
- 动效与对比度（B9）：`prefers-reduced-motion` 两处，均禁用动画/过渡；正文 15.68:1、次要文字 6.77:1、强调色 10.34:1，均 ≥4.5:1。
- **未做（诚实记录，不冒充）**：360/390/768/1024/1280/1440 的像素级渲染、200% 缩放渲染、横竖屏渲染——本机 Chromium 无法启动（Hatch WebGL 策略拦截，与 v9 时相同），无 Playwright；须在真机或可用浏览器上补验（切换当天重验清单第 13 项已列明）。

### 2.5 faint 对比度复议（Step 2 遗留，Step 10 复议通过）

Step 2 留下 `--faint: #6e7a67`，对 `--paper #0c1710` 仅 4.05:1，低于 4.5:1 的正文线。本步改为 `#7a8774`，**4.84:1**，通过；层级保持 faint（4.84）< muted（6.77）。faint 只用于小字元数据（`.foot-src`、`.hero3d-hint`、`.mc-vs`，10–10.5px）。单 token 改动，可逆。

## 3. 诚实记录：与预注册 / v9 数字的出入

以下出入均已查清，按实际状态断言，不粉饰。

### 3.1 v9 的 "143/143" 实际只执行了 134 项

v9 以 G001–G143 编号计数，但 `test_golden.py` 里只有 134 项被执行：G001–G076（76 项）+ G077–G114 与 G124–G143（58 项）。**G115–G123（9 项）在 `preregistration-web-page6-quality.md` 里定义了、但从未在 `test_golden.py` 中实现**（文件从 G114 直接跳到 G124）。v10 首次把这 9 项写出来并执行，**143 项全部真实执行、全部通过**。此编号出入记在这里，不改写 v9 的历史计数。

### 3.2 G115：预注册说半全场九类写 NOT_COMPUTED，实际交付已计算

预注册写“不算半全场九类 Brier/对数损失（只写 NOT_COMPUTED）”，但交付的模型质量合同已包含计算值（V1 九类 Brier 自助均值 0.8157、V1.1 为 0.8083），且 G127 断言的正是这些计算值。G115-v10 按交付状态断言（状态 RESEARCH_ONLY + 计算值在场），预注册与交付的出入记在这里。

### 3.3 G121：预注册说草稿 9 文件 / 最终 v5 60 文件，实际为 16 / 64

预注册写“草稿覆盖本阶段 9 个文件……最终 v5 为 60 个文件”；实际交付的草稿绑定 16 文件、最终 v5 绑定 64 文件。G121-v10 按实际值（16/64）断言并通过，出入记在这里。

### 3.4 G143：v9 历史页的 "版本 1.0" 遗留文本已被本次迁移修掉

v9 的 `history.html` 第 35/260 行仍写契约“版本 1.0”（实际 1.3），登记为遗留项、约定“下次重生成时修、不悄悄改”。Next.js 迁移就是那次重生成：v10 历史页显示“版本 1.3”，无 “版本 1.0”。遗留记录本身保留作审计线索。

### 3.5 v5 绑定哈希：19 个文件与 v5 记录不符，全部有据可查

除 9 个 close-out 修改文件外，另有 10 个文件的当前 SHA 与 v5 绑定不符：9 个是 v8 改名（临界 → 足球预测，仅改标题文字）改过的文件，1 个是 `golden_tests_web.json`（最终黄金测试跑完后重写）。这 19 个文件的当前 SHA 均与 **v9 绑定**一致，证明改动恰为已记录的两次变更、无其他漂移。G121-v10 据此断言并通过。

### 3.6 两处小的已知偏差（不拦切换，列为后续项）

- 模型页两张 4 列校准分位表未包在 `.table-scroll` 内（其余 10 张数据表都在容器内）。窄表，Step 8 按 10/12 验收通过；建议后续包一层容器并在真机 360px 核对。
- CSS 无 `overflow-wrap` / `word-break` 规则；长内容目前靠表格横滑、队名省略号截断、中文原生断行处理。未发现溢出证据，但未在真机窄屏实测。

### 3.7 本步一次走弯路又纠回的操作（教训）

我一度把 `nextjs/public/googlee6ec037890b1d70e.html`（底座的 GSC 文件）移出并重建，Step 5–8 的检查随即各报 1 项失败（“out: GSC file present”——它们断言该文件在输出中）。查清后纠回：该文件是迁移时从底座 `public/` 原样沿用的人工产物，冻结的 Step 检查以它在场为准；它本身是惰性的（验证底座资产，不验证我方），留着无害、去留不影响门禁 6。**教训：不要动冻结检查所期望的人工产物；等用户给了我方文件时，再把底座文件换掉（见 §4 第 6 项）。**文件已恢复（SHA `9d2f24c5…` 不变），重建后全部检查重新通过。

## 4. 切换就绪状态（Step 9 §5 清单 13 项逐项）

| # | 项 | 状态 |
|---|---|---|
| 1 | 推送批准（用户给） | ⏳ 待用户：须新批一次批准卡；本次推送不含工作流文件改动，可用快照推送；推送后远程 HEAD 为新提交，main 仍为 `c2e6f4b` |
| 2 | 观察一次真实 Actions 运行 | ⏳ 待推送后：运行须成功；下载 `nextjs-export` 产物；按 Step 9 §1.4 方法与模拟产物比对（文件清单 + 共有文件 SHA，差异只应是构建派生标识）；本地静态服务器验证六页 200、字体 200、未知 slug 404 |
| 3 | 冻结 v10 绑定 | ✅ 已打勾：`nextjs/data/binding_v10.json`，116 文件，buildId 与现场 `out/` 一致 |
| 4 | 黄金测试 143/143 | ✅ 已打勾 |
| 5 | 响应式与补充检查 | ✅ 已打勾（DOM/CSS 部分；真机渲染仍欠，见 §2.1） |
| 6 | 旧 URL / GSC / DNS / HTTPS | ⏳ GSC 门禁 6 BLOCKED：切换前须拿到我方专属验证文件并接入，否则搜索收录验证仍是底座资产；DNS 无自定义域名；HTTPS 由 Pages 提供；旧地址跳转须切换当天在线上重验 |
| 7 | 构建失败告警 + 数据过期 fail-closed | ✅ 已打勾（负向构建测试 + 页脚新鲜度提示；一阶段工作流不部署，构建失败不可能触及线上站） |
| 8 | 实际回滚演练 | ✅ 已打勾（本地服务 v9 备份六页 200） |
| 9 | GPT 复核 | ⏳ 由父代理另行安排，不由本步发 |
| 10 | 切换执行（第二阶段） | ⏳ 须单独批准；本步未执行 |
| 11 | 回滚路径 | ✅ 已打勾：v9 备份 14 文件原样 + Pages 源改回 main/root，分钟级 |
| 12 | 并发 guard 与 Node 精确版本 | ⏳ 第二阶段工作流定稿时决定；建议见 §5 |
| 13 | 切换当天必须重验 | ⏳ 可执行性已确认（见 §6）；须切换当天在线上执行 |

## 5. 第二阶段部署工作流定稿建议（只写进报告，不改文件）

Step 9 §4 留下的两处差距，定稿时按以下建议处理（须父代理/GPT 在第二阶段确认后写入工作流文件）：

1. **并发 guard**：加 `concurrency: { group: "pages", cancel-in-progress: false }`。理由：部署任务绝不能取消进行中的部署（取消会留下半部署状态）；后到的构建排队等前一个完成，保证线上站永远是某一次完整构建的产物，不会被旧批次覆盖新批次。`cancel-in-progress: true` 是错误选项。
2. **Node 精确版本**：把 `node-version: 22`（只锁大版本）改为精确补丁版，例如定稿时查 `setup-node` / nodejs.org 取当时最新的 22.x LTS 补丁版并写死（如 `22.x.y` 的具体数字，定稿时再取数、不在此处编一个版本号）；或改用 `node-version-file: ".nvmrc"` 并把 `.nvmrc` 写为同一精确版本。理由：大版本会在 Actions 镜像更新时悄悄变，构建不再可复现；精确版本 + `npm ci` 才能保证每次构建的工具链一致。版本升级改为有意的、带记录的变更。
3. **部署作业（定稿时一并确认）**：新增 `deploy` 作业，`needs: build`；`permissions: { pages: write, id-token: write }`；`environment: github-pages`（环境保护）；`uses: actions/deploy-pages@v4`。失败处理：部署失败时保留上一次成功部署（`deploy-pages` 的默认行为）并触发告警（告警通道——issue 或其他——第二阶段定）。
4. **不改动**：`npm ci`（冻结 lockfile）、冻结 JSON 校验步骤、产物上传（保留 7 天）均保持。

## 6. 切换当天重验清单（第 13 项）可执行性

逐项确认均可在切换当天执行，无前置缺口（除第 6 项的 GSC 文件仍待用户提供）：

- 线上六页 200、无 404：`curl -sI https://danielch025.github.io/football-web-pages/` 及各页；未知 slug（如 `/match/NOPE/`）须 404。
- 字体加载：检查 `/_next/static/media/*.woff2` 200（构建产物内含 5 个 woff2 字体文件）。
- GSC 文件 200：`https://danielch025.github.io/football-web-pages/google<我方>.html`——**前置条件是用户先给了我方文件**，否则此项无法打勾。
- 旧地址 200：`match.html?match_id=<有效在售编号>` 应到达新单场页（映射关系：旧 `match.html?match_id=X` → 新 `/match/X/`；无效编号 → 固定入口或 404，按 §4.1）。
- 数据日期与批次披露正确：页脚批次 `v9-2026-12-02`、清单 SHA、数据日期 2026-12-02 与切换当天的冻结批次一致（若切换当天冻结批次已变，以当天批次为准重建）。
- DATA_NOT_READY 状态正确：六页均显示 DATA_NOT_READY（在 B2/B10 解除前）。
- 未知 slug 404：`/match/<不在清单中的 slug>/` 须 404。

## 7. 门禁变化

**无变化。** 门禁 3/5 PASS、门禁 6 BLOCKED（等用户给 GSC 验证文件）、门禁 7 全部闭合——与 Step 9 结束时相同。本步未晋升任何模型、未改任何冻结数据、未动生产。

## 8. 下一步需要什么

1. **用户批准推送**（新批准卡一次）：本地分支 `migration/nextjs-step0` 现有 10 笔本地提交待推送（含本步 1 笔），远程 HEAD 仍为 `e303b8e`。
2. **用户提供 GSC 验证文件**：在 Search Console 为 `https://danielch025.github.io/football-web-pages/` 建 URL 前缀资产、选 HTML 文件验证、把 `google<…>.html` 发来；到手后放入 `nextjs/public/`（同时移出底座的 `googlee6ec037890b1d70e.html`）、重建、用户点验证。
3. **父代理安排 GPT 复核**（Step 10 报告 + 黄金收据 + 绑定清单）。
4. 推送后观察一次真实 Actions 运行（§4 第 2 项），再由用户批准第二阶段切换。
5. 真机渲染补验（360/390/768/1024、200% 缩放、横竖屏）——切换当天或之前用可用浏览器/真机做一次。

## 附：本步提交内容

- `nextjs/app/globals.css`（M）：faint `#6e7a67` → `#7a8774`
- `nextjs/scripts/golden_v10.py`、`nextjs/scripts/step10-checks.ts`、`nextjs/scripts/build_reproducibility_v10.py`、`nextjs/scripts/generate_binding_v10.py`（新增）
- `nextjs/data/golden_tests_v10.json`、`nextjs/data/build_reproducibility_v10.json`、`nextjs/data/binding_v10.json`（新增）
- `STEP10_COMPLETION_REPORT.md`（本文件）
