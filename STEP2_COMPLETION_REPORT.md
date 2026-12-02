# Step 2 完成报告（全局壳，2026-12-02）

## 结论

Step 2 全局壳已完成，本地提交（未推送）。`tsc --noEmit` 通过；两次干净
构建均通过；Step 1 的 74 项检查重跑全部通过；Step 2 新检查 107/107 通
过；B5 多时区验证通过（含北京时间零点翻日）。

**门禁结论：门禁 5 PASS（已加强：字体本地化，两次构建 woff2 文件名与
SHA 逐项一致）；门禁 6 BLOCKED（无变化：仍需用户在 Search Console 建资
产并提供验证文件——未擅自建任何资产，步骤见 Step 1 报告 §5）。**

## 批准与实施依据

- r2 方案 `benchmark-theopenmodel/reports/ui_reuse_plan_2026-12-02_r2.md`
  （SHA `051ee089…`）+ 勘误（含“归档补正”），Step 2 行见 r2 §5、§2.2、
  §7.1、§8.1，B5 见勘误 E5。
- Step 1 已完成并经父代理独立复核通过（本地提交 ff7f25a，未推送；
  门禁 3/5/7 PASS，门禁 6 BLOCKED）。
- 冻结数据：仓库根目录 `data/` 的 6 份文件 SHA 与 Step 1 报告逐项一致，
  构建前后均未改动（见 §6）。

## 交付物（本地分支 migration/nextjs-step0，全部未推送）

### 新文件

| 文件 | 说明 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/fonts/barlow-condensed-500-latin.woff2` | Barlow Condensed 500，latin 子集 | `31ff5e6e96a096fd…` |
| `nextjs/app/fonts/barlow-condensed-600-latin.woff2` | Barlow Condensed 600，latin 子集 | `5bc49d41f32810a1…` |
| `nextjs/app/fonts/barlow-condensed-700-latin.woff2` | Barlow Condensed 700，latin 子集 | `e3e520cb7468f2ef…` |
| `nextjs/app/fonts/ibm-plex-mono-400-latin.woff2` | IBM Plex Mono 400，latin 子集 | `52de70091213c9ea…` |
| `nextjs/app/fonts/ibm-plex-mono-600-latin.woff2` | IBM Plex Mono 600，latin 子集 | `5b7716398b823c97…` |
| `nextjs/app/fonts/barlow-condensed-OFL.txt` | Barlow Condensed OFL 1.1 许可文本 | `046ee27d8bddc6b6…` |
| `nextjs/app/fonts/ibm-plex-mono-OFL.txt` | IBM Plex Mono OFL 1.1 许可文本 | `23b0a9d0c6d3f140…` |
| `nextjs/app/fonts/fonts-manifest.json` | 字体清单（ family/weight/文件/SHA/来源/许可） | `142b1e854b98d951…` |
| `nextjs/scripts/step2-checks.ts` | Step 2 单元检查（107 项，见 §4） | `4add848512f27a33…` |
| `nextjs/scripts/step2-b5-checks.mjs` | B5 多时区验证（见 §5） | `b23e9a4368c0423a…` |

### 修改的文件

| 文件 | 改动 | SHA-256（前 16 位） |
|---|---|---|
| `nextjs/app/layout.tsx` | `next/font/google` 改为 `next/font/local`（§1）；页脚六页链接文案与导航统一（§2）；注释更新 | `c11a16353ddeaa1e…` |
| `nextjs/app/components/MainNav.tsx` | 重写：六页中文导航（§2） | `8aca0d4de3c08069…` |
| `nextjs/app/components/LiveClock.tsx` | locale 显式 `zh-CN`；文案“北京时间”（§5） | `f8d2c931547b77c8…` |
| `nextjs/app/components/Kickoff.tsx` | Countdown 单位改为中文天/时/分/秒（§5） | `6472a8608827ff48…` |
| `nextjs/app/page.tsx` | 占位页“下一步”文案更新（Step 0.5/Step 1 已过，改为 Step 6） | `a00e76a22283d20c…` |
| `nextjs/package.json` | 新增 `check:step2`、`check:b5` 两个脚本（仅此两项，单行格式不变） | — |

## 1. 字体本地化（r2 §7.1）

- **来源**：5 个 latin 子集 woff2 文件取自 Step 1 构建产物
  `out/_next/static/media/`——即 `next/font/google` 在构建时从 Google
  Fonts 下载的文件。身份用构建产物 CSS 的 `@font-face` 规则逐项核对
  （family / weight / unicode-range）：latin 子集文件是 5 个
  `*-s.p.woff2`（unicode-range `u+00??…`），其余 16 个文件是
  cyrillic / greek / vietnamese / latin-ext 子集。
- **只本地化 latin 子集**：站内文字是中文（走系统 CJK fallback）+
  拉丁字母/数字；其余四个子集无内容使用。`next/font/local` 无法表达
  unicode-range，因此每 weight 一个文件是正确形式（不是偷工减料）。
  该取舍写在 `fonts-manifest.json` 的 note 中。
- **独立来源交叉核对（已记录，未采用）**：从 npm 取
  `@fontsource/barlow-condensed@5.3.0` 与 `@fontsource/ibm-plex-mono@5.3.0`
  对比，5 个 latin 文件的 SHA **全部不一致**（如 Barlow 500：
  @fontsource `460f141e…` vs Google Fonts `31ff5e6e…`）。原因是两家子
  集化管线不同，不是文件损坏。决定仍用 Google Fonts 原文件（本站迄今
  实际服务的字节），@fontsource 只取其 OFL 许可文本（两份 LICENSE，
  OFL-1.1，见上表）。如后续有人质疑字体来源，以本节为准。
- **接线**：`layout.tsx` 用 `next/font/local`，`src` 指向
  `./fonts/*.woff2`，`variable` 保持 `--font-plex` / `--font-barlow`
  不变，`display: "swap"`；`globals.css` 无需改动。
- **构建不再联网下载字体**：构建产物 CSS/HTML 中无任何
  `fonts.googleapis.com` / `fonts.gstatic.com` 引用（step2-checks §5
  已断言）；`next/font/local` 只读本地文件。
- **两次干净构建逐项一致**：构建 #1 与 #2 的 `out/_next/static/media/`
  均为 5 个 woff2 文件，文件名与 SHA-256 逐项一致（diff 无差异）；
  且与本地源文件逐字节一致（next/font/local 原样复制）。

## 2. 导航改为六页、中文（r2 §2.2）

- MainNav 重写：`首页 /`、`在售 /matches/`、`单场 /match/`、`推荐
  /picks/`、`历史 /history/`、`模型 /model/`。
- 删除：底座 7 个英文链接、营销 CTA（指向不存在的 `/#live`）、快照
  props 与抽屉内快照链接（冻结快照 Step 7 接入，在此之前无快照链接）、
  窄屏折叠集（6 个短中文标签放得下桌面栏；窄屏走抽屉）。
- 页脚“六页”链接文案与导航统一（Step 1 的页脚曾用“竞彩比赛列表 /
  单场详情”，现改为“在售 / 单场”；href 不变）。
- 无障碍文案中文：`aria-label="主导航"`，菜单按钮“打开菜单 / 关闭菜单”。
- **basePath 下高亮判定已核实**：Next.js 15.5.29 的 `usePathname()` 返回
  的 pathname 已去掉 basePath（`app-router.js` 中 `removeBasePath`），
  因此与 `/`、`/matches/` 等比较在生产站（basePath
  `/football-web-pages`）与本地均正确。本地静态服务器实测：访问 `/`
  时“首页”带 `is-active` 与 `aria-current="page"`，其余五项正常。
- 移动端抽屉 CSS 未动（`@media (max-width: 980px)` 下导航变为宽
  `min(82vw, 320px)` 的固定抽屉，链接 52px 高、纵向排列；6 个短标签
  不会溢出）。DOM/CSS 级核对通过；真实 360/390 渲染仍须 Step 10 用
  浏览器核对（本步无浏览器，见 §8）。

## 3. 可访问性基线（r2 Step 2 验收，§8.1）

- 对比度（WCAG，实测计算）：正文 ink 15.68:1、次级 ink-soft 10.67:1、
  辅助 muted 6.77:1、金色 accent 10.34:1、accent-solid 8.00:1、按钮字
  8.19:1、胜 7.91:1、负 4.97:1——全部 ≥4.5:1（AA 正文）。
  **例外**：最淡色 faint `#6e7a67` 在纸面背景上为 4.05:1，低于正文
  4.5:1，但高于大字 3:1。faint 只用于脚注来源行等非核心元信息与装饰
  线（如下划线色、分隔符），主要次级文字用 muted（6.77:1）。未擅自改
  主题色值（主题已由用户冻结）；建议 Step 10 复议：提高 faint 亮度
  或将其限制为非文字装饰。
- 状态标识同时有文字：DATA_NOT_READY 等状态均以文字呈现，不单靠颜色。
- 键盘焦点：`:focus-visible` 2px 金色描边（globals.css:59）+ 跳到正文链接。
- 动效：两处 `@media (prefers-reduced-motion: reduce)` 均停用动画/过渡
  （globals.css:1397、2947）。
- 金色强调不单靠颜色：桌面端当前导航项除金色外还有加粗与下划线。

## 4. 单元检查

- `node scripts/step1-checks.ts`：**74/74 PASS**（重跑，无改动）。
- `node scripts/step2-checks.ts`：**107/107 PASS**（新脚本）。覆盖：
  字体清单 5+2 项 SHA、layout 接线、MainNav 六项与全部底座残留排除
  （英文标签/旧路由/CTA/快照 props）、B5 源码审计（4 处
  `DateTimeFormat` 全部显式 `Asia/Shanghai`，无 `undefined` locale，
  无日期类 `toLocale*`）、LiveClock/Kickoff 文案中文、安全桩
  （`matchProb` 调用即抛错、`logoFor` 恒返回 `undefined`）、冻结 6 份
  文件 SHA 对批次清单、tsconfig 决策（§7）、构建产物检查（5 个
  woff2、字节一致、无 Google Fonts URL、导航与页脚在 built HTML 中）。
- 检查脚本本身的教训（已修）：初版对 MainNav/LiveClock 的“不再包含”
  断言误报——被删的英文词出现在文件头注释的删除说明中。已把注释改
  写为不引用原词；Kickoff 的 `timeZone: TIME_ZONE` 常量形式也被初版
  正则漏判，现已接受常量并断言其定义为 `"Asia/Shanghai"`。

## 5. B5 全量验证（勘误 E5：P1–P6 全部时间）

**全站时间渲染点清点（grep 全量，无遗漏）**：

| 位置 | 渲染内容 | 时区处理 |
|---|---|---|
| LiveClock（P1 占位页） | 当前时间（时:分:秒） | `zh-CN` + `Asia/Shanghai`（Step 2 把 locale 由 `undefined` 改为显式 `zh-CN`；`undefined` locale 在个别设备上可能渲染非拉丁数字） |
| Kickoff（单场页开球/截止） | 开球时间、售卖截止 | `zh-CN` + `Asia/Shanghai`（Step 1 已修；常量 `TIME_ZONE`） |
| Kickoff Countdown | 倒计时（天/时/分/秒） | 时长（目标减现在），与时区无关；Step 2 把单位改为中文 |
| layout 页脚（每页） | 页面构建时间 | `zh-CN` + `Asia/Shanghai` |
| sitemap.xml | `lastModified` | 构建时刻的原始 `Date`（XML 中为 UTC）；是构建元数据，不向用户展示时间，不在 B5 显示口径内 |

**多时区实测**（`scripts/step2-b5-checks.mjs`，同一脚本在
`TZ=UTC`、`TZ=America/Los_Angeles`、`TZ=Asia/Shanghai` 三档下各跑一次，
输出 JSON 逐项比对）：

- 5 个时刻 × 4 种格式（LiveClock / Kickoff 长格式 / Kickoff 仅时间 /
  构建时间），三档时区输出**逐字一致**。
- 北京时间零点翻日：`2026-12-02T15:59:59Z` → `2026/12/02 23:59:59`；
  `2026-12-02T16:00:00Z` → `2026/12/03 00:00:00`，Kickoff 长格式显示
  “12月3日周四 00:00”；三档时区均通过。
- 对照组（去掉显式 timeZone 的旧写法）：同一时刻在三档时区下分别为
  15:59:59 / 07:59:59 / 23:59:59，证明显式时区是输出稳定的原因。
- 页脚实测（构建 #1 在 `TZ=America/Los_Angeles` 下跑）：页脚显示
  `2026/12/02 19:56:18（北京时间）`，与 UTC+8 的当前时刻偏差 0.4 分钟；
  构建 #2（默认时区）页脚 `19:57:20`，偏差 0.4 分钟。均 PASS。

**当前可验证的上限**：在售 0 场，单场页无真实开球时间实例；P3–P6 的
页面级时间（单场五玩法时间、历史日期列、模型页时间）随 Step 3–8 的
页面接入后，在各步验收中复核——B5 的格式层（上述 4 处调用点）已全部
锁定为北京时间，不会因页面增多而漂移。

## 6. 构建记录与冻结数据

- `tsc --noEmit`：PASS（严格模式）。
- 干净构建 #1：`npm run build`（包装器）通过，49 秒（`TZ=America/Los_Angeles`
  下跑，见 §5 页脚核对）；路由表：`/`、`/match/`、`/robots.txt`、
  `/sitemap.xml`（`○` 静态页）；`/match/[slug]/` 因清单为空未生成
  （与 Step 1 一致，包装器暂存机制正常恢复路由）。
- 干净构建 #2：通过，46 秒；woff2 文件名与 SHA 与 #1 逐项一致。
- 本地静态服务器实测（构建 #2 的 `out/`）：`/` 200、`/match/` 200、
  5 个 woff2 之一 200、GSC 文件 200、5 个兼容 HTML 均 200、
  `robots.txt`/`sitemap.xml` 200；未知 slug `/match/does-not-exist/`
  404；实测导航六项中文链接均带 `/football-web-pages` 前缀。
- 冻结 6 份文件 SHA（构建后重算，与 Step 1 报告一致，未改动）：

| 文件 | SHA-256（前 16 位） |
|---|---|
| `data/status.json` | `4931aedd9547e138…` |
| `data/history_contract.json` | `bf5e72448e3eba61…` |
| `data/homepage_contract.json` | `7a9a209f4dcf12d8…` |
| `data/match_detail_contract.json` | `27c224581a63c684…` |
| `data/model_quality_contract.json` | `65eb6f9843b00cab…` |
| `data/picks_contract.json` | `87f7622669cb713b…` |

## 7. tsconfig `allowImportingTsExtensions` 复核（Step 1 报告 §7 要求）

**决定：保留。** 理由：检查脚本（step1/step2-checks.ts）用 Node 24
类型剥离直接运行 TS 模块，相对导入须写显式 `.ts` 扩展名，而 `tsc`
默认禁止该写法；该选项只影响类型检查（`noEmit`），不改变产物、不
影响 Next.js 行为；两次构建（含自带类型检查）均通过。替代方案（先编
译检查脚本再运行）会增加构建步骤而无收益。若后续检查脚本改走编译后
运行，可随之移除；移除前须同步改脚本导入方式，不能只删选项。

## 8. 门禁重验与未闭合项

### 门禁 5 — 字体：PASS（已加强）

- 两次干净构建的 `out/_next/static/media/` 均为 5 个 woff2，文件名与
  SHA 逐项一致，且与本地源文件逐字节一致；构建产物无 Google Fonts
  URL；本地服务器字体 200。
- 部署后实际渲染效果仍须首次部署时核对（Step 0.5 已记录的限制）。

### 门禁 6 — GSC：BLOCKED（无变化）

- 底座验证文件 `googlee6ec037890b1d70e.html` 仍在 `out/` 根目录，逐字
  节一致（SHA `9d2f24c5…`），本地服务器 200；但它验证的是底座资产，
  不是我方站点。
- 仍需用户操作（Step 1 报告 §5 的五步，未擅自创建任何资产）：在
  Search Console 建 URL 前缀资产
  `https://danielch025.github.io/football-web-pages/`，提供我方专属
  HTML 验证文件，收到后接入 `public/`、重建、核对、记录 VERIFIED。

### 未闭合项清单（下一步）

1. **门禁 6**：同上，等用户提供验证文件。
2. **360/390 真实渲染**：本步只做了 DOM/CSS 级核对（抽屉机制、链接
   尺寸）；真实 360/390/768/1024 渲染须 Step 10 用浏览器核对。
3. **faint 对比度 4.05:1**：见 §3，建议 Step 10 复议（未改冻结主题）。
4. **MatchExplorer 背景图**：Step 0.5 闭环删掉的两处
   `match-tunnel-v2.webp` 引用仍缺真实素材；该组件暂缓（Step 0 未复
   制），接入时再配真实图片。
5. **Step 3/4**：P2 在售列表、P3 单场五玩法；届时单场页出现真实开球
   时间实例，B5 在页面级复核。
6. **sitemap `lastModified`**：构建时刻 UTC 元数据；Step 9 补全
   sitemap 时只列在售 slug，届时一并确认口径。

## 附录：关键文件 SHA（构建后）

- 字体清单 `nextjs/app/fonts/fonts-manifest.json`：`142b1e854b98d951…`
- 布局 `nextjs/app/layout.tsx`：`c11a16353ddeaa1e…`
- 导航 `nextjs/app/components/MainNav.tsx`：`8aca0d4de3c08069…`
- 时钟 `nextjs/app/components/LiveClock.tsx`：`f8d2c931547b77c8…`
- 开球 `nextjs/app/components/Kickoff.tsx`：`6472a8608827ff48…`
- 检查脚本 `nextjs/scripts/step2-checks.ts`：`4add848512f27a33…`
- B5 脚本 `nextjs/scripts/step2-b5-checks.mjs`：`b23e9a4368c0423a…`

## 未改动

`main`、线上站、`web/`（v9 源码）、冻结数据本身（6 份文件 SHA 与
Step 1 一致）、工作流文件（`.github/workflows/build.yml`）、底座原仓
库、JCZQ/CODEX1。未推送、未部署。
