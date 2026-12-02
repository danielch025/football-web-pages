# Step 0.5 技术可行性验证完成报告（2026-12-02）

## 总结论：未达到 7/7 PASS — 不进入 Step 1

| 门禁 | 结论 | 一句话 |
|---|---|---|
| 1 安全版本 | **PASS** | 四包全部在安全底线之上，OSV 零匹配；16.5.0 传言已证伪 |
| 2 域名及 basePath | **FAIL** | CSS 两处 `url("/images/match-tunnel-v2.webp")` 无 basePath 前缀且目标文件缺失（潜伏，未触发） |
| 3 静态导出 | **BLOCKED** | 导出机制探针验证通过；六页与真实动态路由尚未接入（Step 1+） |
| 4 Actions artifact | **BLOCKED** | 工作流已备好（未推送）；流水线本地模拟全部通过（曾抓出计数错误，已修正） |
| 5 字体 | **BLOCKED** | 两次干净构建均落下 21 个相同字体文件、本地服务 200；部署后渲染效果须首部署时再验 |
| 6 GSC | **BLOCKED** | 文件落盘与路径机制已验；我方属性专属文件尚未建立，VERIFIED 状态无法确立 |
| 7 旧 URL | **BLOCKED** | 现生产旧 URL 全 200；Next.js 导出中尚无兼容 HTML（Step 1+），public/ 机制探针已验 |
| B5 北京时间（GPT 补充细节，附于门禁 3） | **FAIL** | LiveClock 用浏览器本地时区，UTC 下显示 10:41 而非北京时间 18:41；修复为 Step 2 改动 |

执行基准：远程 HEAD 事先核对为 `dd184bee964deae0ee7cba52edf96e1545243057`，本地树与远程树零差异；main 未动（`c2e6f4b`）；未向分支推送任何内容；未接触生产 Pages 发布源、冻结合同、生产数据、模型/结算逻辑、JCZQ/CODEX1。

---

## 门禁 1 — 安全版本：PASS

实施当日（2026-12-02）重查，底线只升不降：

- **npm 注册表（权威）**：`next` 最新稳定版 16.4.6，`latest` 标签 16.4.6，`backport` 标签 15.5.29；16.5.0 仅存在于 preview/rc/canary（16.5.0-preview.0、16.5.0-rc.5、16.5.0-canary.77），**无稳定版**。`react`/`react-dom` 最新 19.3.1，`sharp` 最新 0.35.6。
- **OSV API 查询（四包当前锁定版本，零匹配）**：next@15.5.29 0 个、react@19.0.9 0 个、react-dom@19.0.9 0 个、sharp@0.35.6 0 个。
- **锁文件与实际安装一致**：package.json、package-lock.json（lockfileVersion 3）、`npm ls` 三方一致——next@15.5.29、react@19.0.9、react-dom@19.0.9、sharp@0.35.6（`npm ls sharp` 显示 `sharp@0.35.6 overridden`，绝无 0.34.x）。lockfile 第 14 行 `overrides: {"sharp": "0.35.6"}`；next 15.5.29 的 manifest 要求 sharp `^0.34.3 || ^0.35.5`，overrides 已锁死 0.35.6。react-server-dom-webpack 为 next 15.5.29 内置编译副本（无独立版本号，随 next 走）。
- **公告复核**：2026-11-03 批次（CVE-2026-119346/47/48/49/50、119790）均在 15.5.29/16.4.5 修复；React CVE-2026-126187（RCE，CVSS 9.5）与 CVE-2026-130165（DoS）均在 19.0.9/19.1.10/19.2.9/19.3.1 修复，我方 19.0.9 在列。15.x 未到 EOL（支持至 2027-01-31），STEP0_VERSIONS.md 的 15.5.29 vs 16.4.6 比较与升级计划（目标日期 2026-12-31）继续有效。
- **两处说明**：(1) “Next.js 16.5.0 已于 12 月 2 日发布、12 月 15 日将有安全发布”的说法来自一条 1 粉丝 Facebook 帖子，**经 npm 注册表证伪**（无稳定版 16.5.0）；12 月 15 日安全发布的说法无任何佐证，仅记为待观察传言，不改变底线。(2) `npm audit` 本机被注册表策略拦截（403 policy_denied），故改用 OSV API 做公告匹配，结论等价。
- **16.x 比较**：16.4.6 仍为最新稳定版，OSV 零匹配；骨架保留 15.5.29 的理由（改动面最小）与升级计划不变。

## 门禁 2 — 域名及 basePath：FAIL（潜伏缺陷，未触发）

四项一致性中三项通过，一项失败：

- **通过**：生产地址 `https://danielch025.github.io/football-web-pages/`（无自定义域名——main 树无 CNAME 文件；curl 该地址 200、无跳转；线上 index.html SHA-256 `5147187f…` 与 v9 备份完全一致）；`basePath: "/football-web-pages"`；构建产物 `out/index.html` 中全部链接与资源路径均带 `/football-web-pages` 前缀（chunks、CSS、字体、导航）；源码中无裸 `<a href="/...">`、`<img src="/...">`、`fetch("/...")`，导航全部走 Next `<Link>`（自动加前缀）。
- **失败**：`app/globals.css` 两处 `url("/images/match-tunnel-v2.webp")`（第 874、2601 行，选择器 `.match-explorer-stage::before`）：路径为宿主根绝对路径、**无 basePath 前缀**，且目标文件 `public/images/` 在 Step 0 已排除、**不存在**。按 r2 §1.1 标准（“`<Link>` 之外的 href/src/fetch/url 逐项核查已加前缀”），此项不通过。
- **影响范围**：潜伏。`.match-explorer-stage` 属于暂缓组件 MatchExplorer，当前占位页不渲染，`out/index.html` 中出现 0 次，故当前渲染无 404；一旦该组件在后续步骤接入，背景图即 404。修复属 Step 2 CSS 改编工作（加前缀或删规则；补图或去引用），不在 Step 0.5 现场改。

## 门禁 3 — 静态导出：BLOCKED（机制已验，内容未建）

- **配置与静态性通过**：`output: "export"`、`trailingSlash: true`、`images.unoptimized` 均在 next.config.mjs；无 API 路由、无 `useSearchParams`、无 ISR（仅 robots/sitemap 用 `dynamic = "force-static"`）；`npm run build` 两次干净构建均成功，`out/` 含 `404.html`。
- **探针验证（/tmp/step05-probe，本地搭建，已删除，不冒充正式路由）**：临时 `app/match/[slug]/page.tsx`（`dynamicParams = false` + `generateStaticParams` 返回 probe-001、probe-002）构建后，`out/match/probe-001/index.html` 与 `out/match/probe-002/index.html` 生成、`out/match/probe-999` 不存在、`out/404.html` 存在、探针页内容含 slug、资源路径带 basePath 前缀。机制三条件成立：导出生成已冻结路由、dynamicParams=false、未知 slug 无文件（Pages 届时返回 404.html）。
- **阻塞原因**：骨架目前只有 `/` 路由；六页中仅 index.html 在 `out/`，matches.html、match.html、picks.html、history.html、model.html 均缺失；真实 `/match/[slug]/` 路由与冻结比赛列表尚未接入（Step 1+ 数据工作）。前置条件：Step 1 接入六页与冻结单场路由后重验。

### B5 北京时间测试：FAIL（附于门禁 3，GPT 补充细节）

- **实测**：LiveClock 用 `Intl.DateTimeFormat(undefined, …)`（未指定时区，即浏览器本地时区）。同一时刻：Asia/Shanghai 18:41:41、UTC 10:41:42、America/Denver 03:41:42——**UTC/Denver 下不显示北京时间，测试失败**。跨零点：2026-12-02T16:30Z 为 UTC 12 月 2 日、北京 12 月 3 日，UTC 日期渲染会错一日。
- **修复验证**：显式 `timeZone: "Asia/Shanghai"` 后，UTC 与 Denver 下均返回 18:41:42。修复即 r2 已排期的 Step 2 LiveClock 改动（显式指定 Asia/Shanghai），不在 Step 0.5 现场改。无本地浏览器可用，测试用 Node 的同一 Intl 调用完成（与组件逻辑同一 API）。

## 门禁 4 — GitHub Actions artifact：BLOCKED（工作流已备好，未推送；流水线本地模拟通过）

- **分支现状**：远程分支上无 `.github/workflows`（`git ls-tree` 核实）。工作流文件已在本地备好，未提交、未推送：`nextjs/.github/workflows/build.yml`（SHA-256 `e10f09a6bb771f9e2b1ca2b1171c5d999ac9b4092b94ab2cae8422193ae3f7e5`，未跟踪文件，待批准后推送）。
- **工作流内容**：YAML 可解析；job 一个（build，ubuntu-latest）；6 步：checkout@v4 → setup-node@v4（Node 22，npm 缓存）→ `npm ci`（nextjs/）→ 校验冻结 JSON → `npm run build` → upload-artifact@v4（`nextjs/out/`，保留 7 天）；权限 `contents: read`；**无部署步骤**（字符串 "deploy-pages" 仅出现在注释中说明“没有该步骤”，解析出的步骤列表无部署项）。
- **本地模拟（/tmp/step05-sim，步骤与工作流一致；模拟目录已清理）**：`npm ci` 完成（本机注册表下载慢，约 10 分钟）；冻结 JSON 校验 6/6 解析通过；`npm run build` 通过；artifact 打包 `/tmp/step05-artifact/nextjs-export.tar.gz`（SHA-256 `d12423fc13bbc1eb1f43d6ce633a1ff1d33cce12badf183696507ddc6b485d9b`，60 个文件，含 index.html、404.html、GSC 文件、robots.txt、sitemap.xml）。
- **模拟抓出的错误（已修正，未推送）**：工作流初版断言冻结 JSON 为 7 个，模拟跑出 `expected 7, got 6`——实际为 5 个合同 + status.json = **6 个**。已修正为 6（含注释），重跑模拟通过。
- **阻塞原因**：Actions 只能在推送后于 GitHub 运行，真实 Runner 执行未经验证。前置条件：批准并推送工作流文件，观察一次 Actions 运行（构建 + artifact 上传 + 下载核验）。差异说明：本地模拟用 Node v24.22.1，工作流锁定 Node 22；本机无 Node 22。
- **环境说明**：`/tmp` 为 512MB tmpfs，模拟复制品一度占满导致构建报 ENOSPC（无空间）；已清理探针与模拟目录（现 /tmp 占用 1%），结论不受影响——后续模拟应在 workspace 做，不用 /tmp。

## 门禁 5 — 字体：BLOCKED（本地项全过，部署后渲染须首部署时再验）

- **两次连续干净构建**：构建 1 与构建 2（均 `rm -rf .next out` 后重建）各落下 **21 个** `.woff2` 文件，文件清单 SHA-256 相同（`363574f6…`）；抽查文件字节 SHA 一致（如 `3667c091265cf81b-s.p.woff2` = `31ff5e6e…`）。
- **加载路径**：`out/index.html` 引用字体均带 `/football-web-pages/_next/static/media/…` 前缀；本地静态服务器（按项目路径布局）实测：首页 200、字体文件 200（`font/woff2`， served 字节 SHA 与文件一致）、CSS 200、GSC 文件 200、robots.txt 200、sitemap.xml 200；未知路径 404。
- **阻塞原因**：门禁要求含“部署后显示效果”，首部署前无法验证；本机无浏览器，无法做渲染核对。前置条件：首次部署后在真实页面核对字体渲染；Step 2 仍按计划做 `next/font/local` 本地化。

## 门禁 6 — GSC：BLOCKED（机制已验，我方文件未建）

- **机制通过**：底座 GSC 文件 `out/googlee6ec037890b1d70e.html` 存在，SHA-256 `9d2f24c5…` 与底座原件逐字节一致；本地静态服务器上 `https://…/football-web-pages/googlee6ec037890b1d70e.html` 形式路径返回 200。文件落盘与项目路径可达机制成立。
- **阻塞原因**：该文件验证的是**底座资产而非我方资产**（Step 0 已记录）。我方属性专属文件 `google-site-verification-file.html` 在 `out/` 中不存在——尚未创建 GSC URL-prefix 属性、未取得我方 token；VERIFIED 状态无法确立。前置条件：在 Search Console 为 `https://danielch025.github.io/football-web-pages/` 建 URL-prefix 属性、取我方 token、加文件、部署后在 Search Console 验证。

## 门禁 7 — 旧 URL：BLOCKED（现生产全通，新导出中尚无兼容页）

- **现生产（v9 静态站）旧 URL 全通**：matches.html、match.html、picks.html、history.html、model.html 及 `match.html?match_id=001` 全部 HTTP 200。
- **新导出缺失**：`out/` 中仅有 index.html，matches.html、match.html、picks.html、history.html、model.html 均不存在；GPT 要求的“旧版兼容 HTML 本身出现在静态导出中”尚未满足（Step 1+ 工作）。
- **机制探针通过**：`public/match-legacy-probe.html` 在探针构建中落入 `out/match-legacy-probe.html`，证明 public/ 文件进 out/ 的机制成立（探针已删）。
- **match_id 编码规则已验**：`encodeURIComponent("2026-12-02:001")` = `2026-12-02%3A001`，`URLSearchParams` 解回原值（往返成立）；未编码的冒号同样往返成立；**双重编码会解成单编码形式而非原值**，须按未知编号处理、不得二次解码。v9 match.html 以 `URLSearchParams` 取 match_id，仅 `textContent` 回显、从不拼进 HTML 或文件路径（第 199–205 行）。
- **阻塞原因**：含 match_id 映射与冻结 slug 404 的正式兼容页尚未接入。前置条件：Step 1+ 接入兼容页后，按 GPT 清单重验 9 个 URL（含冒号编号编码/解码与防重复编码）。

## 禁令遵守

- 未修改线上六页、未动 main、未改 Pages 发布源、未部署、未改冻结合同与生产数据、未改模型/结算逻辑、未碰 JCZQ/CODEX1。
- 未向分支推送任何内容（含工作流文件）。工作树唯一新增为未跟踪的 `nextjs/.github/workflows/build.yml`；本报告文件为本次新增。
- 未降低任何一门的通过标准：凡本阶段无法验证者一律记 BLOCKED，凡实测不符者记 FAIL，不写勉强 PASS。

## 下一步（供父代理决定）

1. **门禁 2 FAIL**：Step 2 CSS 改编时修两处 `url("/images/match-tunnel-v2.webp")`（加 basePath 前缀或删规则；补图或去引用），或在 Step 1 前以独立小提交修掉——须父代理定。
2. **B5 FAIL**：Step 2 LiveClock 改动（显式 `timeZone: "Asia/Shanghai"`）已是排期工作；是否须在 Step 1 前修，须父代理定。
3. **门禁 4**：工作流文件待批准推送，推送后观察一次 Actions 运行。
4. **门禁 3/6/7**：均为 Step 1+ 前置工作完成后重验；门禁 5 的部署后渲染在首次部署时核对。
5. 本报告未进入 Step 1；7/7 PASS 的条件目前不满足（1 PASS、1 FAIL、5 BLOCKED，另 B5 FAIL）。
