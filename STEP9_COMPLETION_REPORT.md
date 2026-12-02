# Step 9 完成报告 — 构建/部署链（第一阶段：预览，不部署）

- 分支：`migration/nextjs-step0`（本地提交，未推送）
- 父提交：`5c66e62`（Step 8）
- 方案来源：`benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md` §5 Step 9 + §6（两阶段 + 门禁清单）+ §7.1/§7.2，及其勘误与“归档补正”
- 范围：**第一阶段只做预览验证，不部署、不执行 deploy-pages、不切流量。** 第二阶段（正式切换）另行批准，见 §6 切换检查清单。

## 结论

Step 9 第一阶段已完成，本地提交（未推送）。`tsc --noEmit` 通过；干净构建通过；Step 1–8 检查重跑全部通过；Step 9 新检查 **61/61 通过**（43 项主树 + 18 项模拟产物，0 跳过）；本地模拟完整复现 Actions 工作流的每一步（npm ci → 冻结 JSON 校验 → 静态构建 → 产物打包），模拟产物与 Step 0.5 的真实 Actions 产物逐项比对、差异全部可解释；模拟产物本地静态服务器验证六页可打开、无 404、字体正常加载。

**门禁结论：门禁 3 PASS（不变）、门禁 5 PASS（不变）、门禁 6 BLOCKED（不变：仍需用户在 Search Console 建资产并提供验证文件）、门禁 7 全部闭合（不变）。** 本步不推送、不部署，线上站零改动。

**简报与冻结数据/r2 的一致性：本步无冲突。**（Step 7 教训已固化：简报若与冻结数据/r2 不一致，以冻结数据与 r2 为准——本步核对后无此类冲突。）

## 1. 做了什么

### 1.1 工作流文件核查（只读，未改文件）

`.github/workflows/build.yml`（SHA-256 `5bc5c42e18a2b9ea…`）逐项核对，结论与 Step 0.5 一致、内容无变化：

- 名称 `nextjs-export-build`；触发：push 到 `migration/nextjs-step0` + `workflow_dispatch`；
- 权限 `contents: read`；`runs-on: ubuntu-latest`；
- 恰好 6 步：`actions/checkout@v4` → `actions/setup-node@v4`（Node 22，npm 缓存，`cache-dependency-path: nextjs/package-lock.json`）→ Install dependencies（`npm ci`，frozen lockfile）→ Verify frozen JSON contracts（断言 `data/*.json` 恰为 6 份并逐个解析）→ Static build（`npm run build`）→ Upload static export artifact（`actions/upload-artifact@v4`，`nextjs-export`，`nextjs/out/`，`retention-days: 7`）；
- **无 deploy 步骤**：无 `deploy-pages`、无 gh-pages 部署、无 `environment:`、无 CNAME 处理（检查脚本先去掉 `#` 注释行再断言——Step 0.5 同款教训：`deploy-pages` 一词只出现在文件头注释里）；
- 远程核对（今日只读 API）：分支 HEAD 仍为 `e303b8e`（工作流移动的两笔网页提交之二），main 仍为 `c2e6f4b`；远程工作流文件 Blob SHA `21bd0265…` 与本地 `git hash-object` 逐字节一致——推送后将要运行的正是这份已核对过的文件。

### 1.2 sitemap 在售 slug 列表（r2 Step 9 范围内唯一未完成项）

`nextjs/app/sitemap.ts` 的 Step 0 模板注释写着“completed in Step 9”，但代码实际只列六页、没有任何 slug 逻辑。本步按 r2 补齐：

- 新增纯函数 `buildSitemapEntries(fixtures, now)`：六页在前，每条冻结在售场次追加一条 `/match/{slug}/`（URL 编码、按 slug 排序、去重、daily/0.9）；
- 默认导出读 `getFrozenData()` 的冻结清单；当前清单为空，构建产物仍为 6 条（内容不变，只 `lastmod` 随构建时间变）；首个真实在售条目出现时自动列出，无需改代码；
- robots.txt 不动（Allow `/` + 我方 sitemap 地址已正确）；
- 单元验证（真实适配器 + 合同示例形状合成条目）：空清单 6 条、两场 8 条、重复去重 + 排序、无 `/best-bets/`、`/clearest-calls/`。

### 1.3 本地模拟 Actions 全流程（干净 worktree，复现 checkout）

在 `~/workspace/github-selection/football-web-pages-step0-sim/`（`git worktree`，detached HEAD `c6c30e1`，即本步提交的树）按工作流步骤逐一执行：

| 工作流步骤 | 本地模拟 | 结果 |
|---|---|---|
| checkout | `git worktree add … c6c30e1`（干净检出，无未提交改动） | 树与提交一致 |
| setup-node Node 22 | 本机 Node v24.22.1（与 Step 0.5 相同差异，已记录） | 见注 |
| npm ci | `npm ci` | 20.3 秒，通过 |
| 冻结 JSON 校验 | 工作流原文 Python 片段逐字执行 | 6/6 解析通过 |
| npm run build | `npm run build`（包装器） | 54.7 秒，通过；路由表与主树一致 |
| 上传 artifact | `sim-nextjs-export.zip`（zip 打包 `out/`）+ `sim-artifact-manifest.json`（51 文件 + SHA） | zip 468,531 字节，SHA `a36d48f8…` |

注：本地 Node 24 vs 工作流 Node 22、本地构建 54.7 秒 vs Actions 运行 #2 的 34 秒（含 npm ci 与构建全程）——差异来自运行环境（本机共享 CPU 1.5 核），不是构建内容差异；产物比对见 §2。

### 1.4 模拟产物与真实 Actions 产物逐项比对

基线：Step 0.5 的真实 Actions 产物 `nextjs-export`（运行 #2，34 秒，444 KB），今日重算 zip SHA `ef56c86b630e3324…` 与当时记录一致，基线文件未变；解压后 46 文件。

| 对比项 | 数量 | 说明 |
|---|---|---|
| 模拟产物文件 | 51 | 1,653,833 字节（未压缩） |
| 真实产物文件 | 46 | zip 454,150 字节 |
| 共同文件 | 21 | 其中 16 字节一致 |
| 字节一致的共同文件 | 16 | **全部 5 个 woff2**、GSC 文件、robots.txt、框架 chunk（framework/main/polyfills/pages/_app/_error、robots/sitemap 路由 chunk）——本地字体与 Step 0.5 真实构建产物字节一致 |
| 内容不同的共同文件 | 5 | `404.html`、`404/index.html`、`index.html`、`index.txt`（真实首页取代占位页）、`sitemap.xml`（与旧版比对：仅 `lastmod` 不同，6 条 URL 一致） |
| 仅旧产物有 | 25 | 占位页时代的 content-hash chunk、21 个 Google Fonts woff2（字体本地化前）、旧 buildId 清单 |
| 仅模拟产物有 | 30 | 5 个新路由页 + 5 个兼容 HTML + 新 content-hash chunk + 5 个本地 woff2 + 新 buildId 清单 |

**差异全部可解释**：旧产物有、模拟产物无的，是 Step 1–8 已删除/替换的东西（占位页、Google Fonts 全子集）；模拟产物有、旧产物无的，是 Step 1–8 新增的六页路由与兼容页；共同文件的差异只来自页面内容生长与构建时间戳。无意外文件、无缺失文件。

### 1.5 模拟产物本地静态服务器验证

`python3 -m http.server` 服务模拟 `out/`：`/`、`/matches/`、`/match/`、`/picks/`、`/history/`、`/model/`、5 个兼容 HTML、robots.txt、sitemap.xml、GSC 文件、字体文件全部 **200**；未知 slug（明文与 `%3A` 编码）与未知路径全部 **404**。内容抽查：首页 `DATA_NOT_READY` 6 处、历史页 100 行锚点（`<td>` 包裹计数见 Step 7 检查；原始 HTML 中出现 298 次含 RSC flight 载荷复制）。

主树 `out/` 与模拟 `out/` 再比对：51 对 51 文件，25 字节一致；路径差异只在 buildId 目录名与 content-hash chunk 文件名；内容差异经抽查（index.html 单行差异、首页 chunk 同字节长度）只限 buildId 令牌、chunk 文件名、webpack 模块 ID、sitemap `lastmod`——与 Step 0.5 的产物比对结论同一类，页面内容、样式、字体、冻结数据零差异。

### 1.6 v9 独立可发布备份与无 Cloudflare/Umami 残留

- v9 备份（`football-web/v9-backup-step0/`）：14 文件齐全、合计 270,822 字节、清单文件在（检查脚本断言；Step 0 的 14/14 Blob SHA 与字节比对结论仍有效）；
- 源码中无 wrangler/Cloudflare/Umami live 代码：`app/` + `lib/` 的 `.ts/.tsx` 去注释后零命中；仓库根目录与 `nextjs/` 下无 `wrangler.jsonc`、`worker.js`；仅剩文档性提及（layout.tsx 注释说明已删除、ATTRIBUTION.md 记录删除），不是可执行代码。

## 2. 检查脚本与验证数字

- 新增 `nextjs/scripts/step9-checks.ts`（**61/61 通过，0 跳过**：工作流 18 项、sitemap/robots 13 项、无残留 3 项、冻结 SHA 2 项、安全桩 3 项、B5 1 项、模拟产物 18 项、v9 备份 3 项）+ `package.json` 增加 `check:step9`（单行格式保持）。
- `npx tsc --noEmit`：通过。
- `npm run build`（主树干净构建）：通过；路由表 `/` 1.65 kB、`/history` 164 B、`/match` 472 B、`/matches` 1.25 kB、`/model` 164 B、`/picks` 4.12 kB、`/robots.txt`、`/sitemap.xml`；`[slug]` 路由按 Step 1 机制在构建后恢复。
- Step 1–8 回归重跑：**74 / 111 / 112 / 140 / 120 / 92 / 91 / 140，全部通过**（与各步基线逐项一致）。
- 冻结数据：6 份文件 SHA 与批次清单逐一比对，构建前后**全部未变**。
- 安全桩：`matchProb` 调用即抛错、`logoFor` 对已知/未知队均返回 undefined（重跑通过）。
- 检查脚本本身的教训（已修）：初版“无 deploy 步骤”断言误报——`deploy-pages` 一词出现在工作流文件头注释里（Step 0.5 同款教训），已改为去注释行后再断言；另两次合成条目构造错误被适配器严格拒绝（联赛代码与队伍 ID 须与 match_id 一致），是适配器按设计工作，不是缺陷。

## 3. 门禁变化

- **门禁 3：PASS（不变）**——静态导出机制经模拟构建再验证。
- **门禁 5：PASS（不变）**——模拟产物 5 个本地 woff2 与 Step 0.5 真实产物字节一致；部署后渲染效果仍待首次部署时核对。
- **门禁 6：BLOCKED（不变）**——仍需用户在 Search Console 建 `https://danielch025.github.io/football-web-pages/` 资产并提供验证文件；底座的验证文件仍在产物中，但验证的是底座资产，不是本站。
- **门禁 7：全部闭合（不变）**——六页路由齐全，旧地址全部 200。

## 4. 记录在案的两处差距（工作流文件未改，由父代理决定）

1. **无并发 guard（r2 §6.2 列出）**。工作流无 `concurrency:` 块。第一阶段实际风险为零：本工作流只构建、不部署，产物按运行寻址，旧构建不会覆盖线上站；guard 真正起作用的是第二阶段（部署排序）。建议：写第二阶段部署工作流时一并加 `concurrency`（group 按分支、不取消进行中的部署），不建议现在为第一阶段单独改文件。
2. **Node 只 pin 了大版本（`node-version: 22`）**。r2 §6.2 写“Node 固定 Node 22 具体运行环境”，表述有歧义：当前写法固定大版本、setup-node 解析最新 22.x；若要求精确到小版本（如 22.12.0），须改工作流文件——同样由父代理决定。Step 0.5 的安全版本复核以实施当日公告为准，当前 22.x 在 CI 上两次运行成功，未发现版本相关问题。

另注：工作流的冻结 JSON 步骤只做解析（6/6），SHA-与清单比对由 `npm run build` 内的 contracts.ts 完成（不匹配即构建失败）——第一阶段已覆盖，但独立步骤本身不验 SHA，已记录。

## 5. 切换检查清单（Step 10 前置，第二阶段另行批准）

切换到生产 Pages 之前，必须逐项打勾（本步只列清单，不执行其中任何一项）：

1. **推送批准（用户给）**：本地分支推送到 `migration/nextjs-step0`——须用户新批一次批准卡；本次推送不含工作流文件改动（工作流文件自 Step 0.5 起未变），可用快照推送；推送后远程 HEAD 应为新提交，main 仍为 `c2e6f4b`。
2. **观察一次真实 Actions 运行**：运行须成功；下载 `nextjs-export` 产物；按 §1.4 方法与模拟产物比对（文件清单 + 共有文件 SHA，差异只应是构建派生标识）；本地静态服务器验证六页 200、字体 200、未知 slug 404。
3. **冻结 v10 绑定（Step 10）**：新输出生成独立 SHA 清单；v9 绑定（90 文件）与 v9 独立可发布备份（14 文件）保留原样。
4. **黄金测试 143/143（Step 10）**：在新输出上重跑，业务断言不降低（r2 §8.4）。
5. **响应式与补充检查（Step 10）**：360/390/768/1024 + 1280/1440、浏览器缩放 200%、横竖屏、键盘 Tab、长中文、长队名、大量比赛行、比分矩阵与五玩法横滑；表头 1 行与容器内横滑复核（B8）；动效、键盘、对比度（B9）；faint 4.05:1 复议。
6. **旧 URL / GSC / DNS / HTTPS 逐项验证（Step 10）**：GSC 门禁 6 仍 BLOCKED——切换前须拿到我方专属验证文件并接入，否则切换后搜索收录验证仍是底座资产；DNS 无自定义域名；HTTPS 由 Pages 提供。
7. **构建失败告警有效 + 数据过期 fail-closed（Step 10）**：构建失败时旧站继续服务并有可见新鲜度提示（r2 §6.2）。
8. **实际回滚演练通过（Step 10，r2 §6.3/A9/C10）**：按 §6.3 演练切回 v9 并重新访问六页。
9. **GPT 复核通过**（Step 10）。
10. **切换执行（第二阶段，单独批准）**：冻结 v10、核对旧站备份、Pages 发布源切换为 GitHub Actions、执行生产部署、实际访问六页、验证旧 URL/GSC/DNS/HTTPS。
11. **回滚路径（任何时候可用）**：Pages 源改回 main/root 静态文件（v9 的 14 文件原样，270,822 字节），新构建保留在分支；回滚时间以分钟计；回滚后重新访问六页并检查状态数据与静态资源。
12. **并发 guard 与 Node 精确版本**：第二阶段工作流定稿时按 §4 决定。
13. **切换当天必须重验**：线上六页 200、无 404、字体加载、GSC 文件 200、旧地址 200、数据日期与批次披露正确、DATA_NOT_READY 状态正确、未知 slug 404。

## 6. 未闭合项

1. 门禁 6（见上）：等用户发 Search Console 验证文件。
2. §4 的两处差距：并发 guard 与 Node 精确版本——父代理决定。
3. 新的真实 Actions 运行：待推送批准后观察（§5 第 2 项）。
4. Step 10：全回归 + 切换（须 GPT 复核通过 + 用户切换批准）。
5. 首次部署后的渲染核对（字体 + 两张校准图在真机上的显示效果）仍欠；本地只有静态服务 200 与 SVG 存在性检查。
6. 360/390 真实渲染与 faint 对比度 4.05:1：Step 10。
7. MatchExplorer 背景图：仍暂缓（Step 0 未复制），接入时再配真实图片。

## 附录：关键文件 SHA（构建后）

- 工作流 `.github/workflows/build.yml`：SHA-256 `5bc5c42e18a2b9ea…`；git Blob SHA `21bd0265de263ff211c2168973edc75e0b05475f`（与远程一致）
- sitemap `nextjs/app/sitemap.ts`：`buildSitemapEntries` 纯函数 + 默认导出（读冻结清单）
- 检查脚本 `nextjs/scripts/step9-checks.ts`：61 项
- 模拟产物 `sim-nextjs-export.zip`：468,531 字节，SHA-256 `a36d48f8bdf9b82d…`；清单 `sim-artifact-manifest.json`（51 文件 + SHA）；均保存在模拟 worktree `football-web-pages-step0-sim/nextjs/` 内（worktree 保留，供复核）
- 真实产物基线 zip：454,150 字节，SHA-256 `ef56c86b630e3324…`（今日重算一致）

## 改动清单（本地提交，待父代理复核后由用户批准推送）

- 新增：`nextjs/scripts/step9-checks.ts`、`STEP9_COMPLETION_REPORT.md`
- 修改：`nextjs/app/sitemap.ts`（在售 slug 列表）、`nextjs/package.json`（增加 `check:step9`）
- 未动：工作流文件、main、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与 Step 1–8 一致）、底座原仓库、JCZQ/CODEX1。未推送、未部署。
