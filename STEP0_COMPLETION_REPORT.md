# Step 0 完成报告（UI 沿用迁移，路线 B，2026-12-02）

## 结论

Step 0 全部 9 项允许工作已完成，本地构建成功，`out/` 产物齐全。
**未推送任何内容**（本地分支 `migration/nextjs-step0`，无远程分支、无 PR）。
下一步：父代理复核本报告后，决定推送（需用户另行批准）；推送后进入 Step 0.5。

## 批准依据

- GPT 最终定点复核 APPROVED（2026-12-02 18:07，全文存档
  `~/workspace/github-selection/两AI验证-ChatGPT-UI沿用落地方案r2勘误最终定点复核-2026-12-02.md`）。
- 实施依据：r2 方案（SHA `051ee089…`）+ 勘误（含“归档补正”）。
- 底座固定提交 `37eb014e33d0889ee7cc5fe0df6d6402ec331e41`：开始前 clean，
  结束后仍 clean（`git status --porcelain` 为空）。
- 公开仓库 main HEAD：开始时以 GitHub 只读接口重新核实仍为
  `c2e6f4b827718edc4789840004354a7217aa6c99`（v9，2026-12-02T06:05:38Z），
  其后无新提交；本地 clone 的 HEAD 与之一致。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

| 交付物 | 位置 | 说明 |
|---|---|---|
| Next.js 工程骨架 | `nextjs/` | 见下 |
| 12 个复用组件（逐字复制） | `nextjs/app/components/` | 17/17 文件 SHA 与底座原件一致 |
| 改编布局 + 配置 | `nextjs/app/layout.tsx`、`nextjs/next.config.mjs` | 改动逐项记录在文件头 |
| 占位首页 | `nextjs/app/page.tsx` | 无预测、无比赛、无虚构数据 |
| lib 占位层 | `nextjs/lib/`（fixtures/record/data/model） | 仅类型 + 抛错桩，Step 1 替换 |
| robots/sitemap 模板 | `nextjs/app/robots.ts`、`nextjs/app/sitemap.ts` | 仅六页，Step 9 补全 |
| 许可证记录 | `nextjs/LICENSE`、`ATTRIBUTION.md`、`THIRD_PARTY_NOTICES.md` | MIT 全文保留 |
| 版本与升级安排 | `nextjs/STEP0_VERSIONS.md` | next 15.5.29 / React 19.0.9 / sharp 0.35.6 |
| 复用/排除/删除清单 | `nextjs/STEP0_REUSE.md` | 35 = 12 + 2 + 21，含全部 SHA |
| Step 0.5 预备清单 | `nextjs/STEP0_05_PREP.md` | 7 项门禁 + GPT 实施细节 |
| v9 备份清单 | `v9-backup-manifest.md`（分支内）+ 备份目录内同名副本 | 14/14 MATCH（见下） |
| v9 独立备份（14 文件） | `~/workspace/github-selection/football-web/v9-backup-step0/`（仓库外） | 270,822 字节 |

## 版本核实（npm install 实测）

- `npm install`：28 个包，44 秒；`npm ls`：next@15.5.29、react@19.0.9、
  react-dom@19.0.9、sharp@0.35.6 overridden。✓
- 未安装：three.js 系（@react-three/*、three）、wrangler、tsx（仅底座
  数据脚本需要，已删除）。✓
- `npx tsc --noEmit`：PASS（严格模式，零错误）。✓
- `npm run build`（Next.js 15.5.29，纯 `next build`，无 prebuild、无外部
  拉取）：编译成功 26.7 秒，6/6 静态页生成，导出 2/2。✓

## out/ 产物核实

- `out/index.html`：标题“足球预测 · Football Intelligence”；含 Step 0
  占位声明与页脚“界面基于 theopenmodel（MIT）”；资源路径带
  `/football-web-pages` 前缀（basePath 生效）。✓
- `out/googlee6ec037890b1d70e.html`：SHA-256 `9d2f24c5…`，与底座原件
  逐字节一致。✓
- `out/robots.txt`、`out/sitemap.xml`：六页 + 我方 Pages 地址。✓
- 字体文件已进入 `out/_next/static/media/*.woff2`（next/font/google
  构建时下载成功）。✓
- 本地静态服务器冒烟：`/`、GSC 文件、robots.txt、sitemap.xml 均为
  HTTP 200。✓
- `out/index.txt` 为 Next.js App Router 的 RSC flight 载荷，属正常产物。

## v9 备份核实

- 14 文件：6 HTML + `assets/style.css` + 6 JSON 合同 + 空 `.nojekyll`。
- 每文件 `git hash-object` 重算 Blob SHA，与固定 commit 的 `git ls-tree`
  对比：**14/14 MATCH**；SHA-256 与发布源工作树字节对比：**14/14 MATCH**。
- 恢复验证：备份整份复制到 /tmp 并与发布源 14 文件逐字节 diff，
  **14/14 一致**（含 0 字节 `.nojekyll`）。
- 清单见 `v9-backup-manifest.md`（逐文件 Blob SHA + SHA-256 + 大小）。

## 未改动（禁令遵守）

- 线上六页、绑定 v9、冻结合同、生产数据、main/root 发布内容、Pages
  发布源：**零改动**（本地分支与 main 分支除 nextjs/ 新增文件与清单
  外无差异；`~/workspace/github-selection/football-web-pages/` 暂存快照与
  `~/workspace/github-selection/football-web/web/` 均未触碰）。
- 底座原仓库：只读，结束后 clean。
- JCZQ / CODEX1：未触碰。
- 未创建远程分支、未推送、未发 PR。

## 已知 Step 0 遗留（均已记录，非缺陷）

1. MainNav 的导航项仍是底座原文（Today / Season outlook / …），Step 2
   改为我方六页（r2 §2.2）；占位页点击这些链接会 404，属 Step 0 骨架
   状态，已在 STEP0_REUSE.md 与 layout.tsx 文件头注明。
2. 字体仍走 next/font/google（构建时下载）；本地化（next/font/local +
   固定字体 SHA + OFL 许可文件）是 Step 2 的工作，Step 0.5 验证字体链。
3. `lib/model.ts` 的 `matchProb` 为抛错桩；Step 1 删除该调用，概率改
   接冻结合同。占位页不渲染任何数据组件，故桩从未被调用。
4. 15.5.29 的 16.x 升级安排已记录在 STEP0_VERSIONS.md（负责人、日期、
   测试、回退）；Step 0.5 比较 15.5.29 与 16.4.6 后确认。

## 文件 SHA（关键）

- r2 方案：`051ee0891284d55684df4ff747e152d09a26a35ff62381060c6cf8be8953de1e`
- 勘误（含归档补正）：见 `ui_reuse_plan_2026-12-02_r2_errata.md`
- GPT 最终复核存档：`两AI验证-ChatGPT-UI沿用落地方案r2勘误最终定点复核-2026-12-02.md`
- 17 个逐字复制文件 SHA：见 `nextjs/STEP0_REUSE.md`（与底座原件 17/17 一致）
- v9 备份 14 文件 SHA：见 `v9-backup-manifest.md`
- 本地提交（未推送）：见分支 `migration/nextjs-step0` 的提交记录
