# Step 0.5 闭环报告（2026-12-02）

## 总结论：两项 FAIL 全部修复并重验通过

| 门禁 | 闭环前 | 闭环后 |
|---|---|---|
| 2 域名及 basePath | **FAIL**（globals.css 两处 `url("/images/match-tunnel-v2.webp")` 无 basePath 前缀且目标文件缺失） | **PASS**（两处 background-image 声明已删除；源码与 out/ 中无残留、无指向不存在文件的 url()） |
| B5 北京时间（附于门禁 3） | **FAIL**（LiveClock 用浏览器本地时区，UTC 下显示 10:41 而非北京时间 18:41） | **PASS**（显式 `timeZone: "Asia/Shanghai"`；TZ=UTC 与 TZ=America/Denver 下同一固定时刻均显示北京时间 18:41:42；跨北京时间零点日期正确） |

执行基准：开始前 `git fetch origin` 核对远程 HEAD 仍为 `dd184bee964deae0ee7cba52edf96e1545243057`，与 Step 0.5 报告一致，无变化；本地 HEAD 为 `ec16336`（Step 0.5 报告提交）；未向分支推送任何内容；工作流文件 `nextjs/.github/workflows/build.yml` 保持未跟踪、未推送。

**范围说明**：本次闭环只修两项 FAIL。门禁 3/5/6/7 的 BLOCKED 已由父代理裁定为 Step 1 出口条件（内容须 Step 1 建好后才可验证），不在此闭环内修；本报告不声称 Step 0.5 已达 7/7，不进入 Step 1。

---

## 修复 1 — 门禁 2：删除两处 background-image 声明

### 改前

文件 `nextjs/app/globals.css`，选择器 `.match-explorer-stage::before`（暂缓组件 MatchExplorer），两处均为：

- 第 874 行（基础规则）：
  ```css
  .match-explorer-stage::before {
    content: ""; position: absolute; inset: 0; z-index: -2; background-image:
      linear-gradient(90deg, rgba(8,15,10,.44), rgba(8,15,10,.82) 52%, rgba(8,15,10,.97)),
      linear-gradient(0deg, rgba(8,15,10,.9), transparent 62%),
      url("/images/match-tunnel-v2.webp");
    background-position: center; background-size: cover; filter: saturate(.72) contrast(1.08); transform: scale(1.01);
    transition: filter .8s ease, transform 1.1s cubic-bezier(.16,1,.3,1);
  }
  ```
- 第 2601 行（媒体查询内覆盖规则）：
  ```css
  .match-explorer-stage::before {
    right: 42%;
    background-image:
      linear-gradient(90deg, rgba(10,18,12,.25), rgba(10,18,12,.86)),
      linear-gradient(0deg, rgba(10,18,12,.72), transparent 66%),
      url("/images/match-tunnel-v2.webp");
    filter: saturate(.82) contrast(1.04);
  }
  ```

### 改后

按父代理决定，**删除两处 background-image 声明**（不是只加 basePath 前缀——目标文件 `public/images/` 在 Step 0 已排除、不存在，加前缀后接入时仍会 404）。其余属性保留（position/size/filter/transform 在无背景图时无害，留待 Step 2 适配 MatchExplorer 时随真实资产一并处理）：

- 第 875 行：
  ```css
  .match-explorer-stage::before {
    content: ""; position: absolute; inset: 0; z-index: -2;
    background-position: center; background-size: cover; filter: saturate(.72) contrast(1.08); transform: scale(1.01);
    transition: filter .8s ease, transform 1.1s cubic-bezier(.16,1,.3,1);
  }
  ```
- 第 2598 行：
  ```css
  .match-explorer-stage::before {
    right: 42%;
    filter: saturate(.82) contrast(1.04);
  }
  ```
  （行号变化因文件头新增 5 行注释、第一处删 2 行、第二处删 4 行。）

文件头新增注释（第 1–5 行），记录删除原因与 Step 2 重加条件：

```css
/* Step 0.5 closure (2026-12-02): two `background-image` declarations were removed
   from `.match-explorer-stage::before` (base lines 874 and 2601). Both referenced
   `/images/match-tunnel-v2.webp`, which does not exist (public/images/ excluded in
   Step 0) and had no basePath prefix — it would 404 when the deferred MatchExplorer
   component is wired in Step 2. Re-add the image with a real asset at that time. */
```

### 重验证据（门禁 2）

- 源码中 `match-tunnel` 仅剩文件头注释第 3 行一处文字记录，无任何生效引用。
- `app/globals.css` 中全部 `url()` 只剩两处 `data:image/svg+xml` 内联数据 URI（第 558、2725 行），无指向文件的引用。
- 源码中裸绝对路径引用核查：`href="/…"`、`src="/…"` 出现处全部为 Next `<Link href="…">`（PortalMatchday、MainNav、layout.tsx），按 r2 §1.1 由 Next 自动加 basePath；无裸 `<a href="/…">`、`<img src="/…">`、`fetch("/…")`、`url("/…")`。
- 重新构建后 `out/` 中 `match-tunnel` 出现 0 次；`out/` CSS 的 `url()` 只剩内联 data URI 与带 `/football-web-pages/_next/static/media/` 前缀的字体文件。
- `images/` 引用：源码中仅文件头注释一处。

**门禁 2 新结论：PASS。**

---

## 修复 2 — B5：LiveClock 显式指定 Asia/Shanghai

### 改前

文件 `nextjs/app/components/LiveClock.tsx` 第 6 行：

```tsx
function timeNow() {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}
```

`Intl.DateTimeFormat(undefined, …)` 未指定时区，即浏览器本地时区。

### 改后

显式指定 `timeZone: "Asia/Shanghai"`（r2 已排期的 Step 2 改动，提前到本次闭环做；只改时区，不改其他逻辑），并附一行注释说明原因：

```tsx
function timeNow() {
  // Step 0.5 closure (B5, 2026-12-02): fixed to Asia/Shanghai. The previous
  // `undefined` locale used the browser's local timezone, so the clock showed
  // UTC/Denver time instead of Beijing time outside China.
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}
```

### 重验证据（B5）

测试脚本 `~/workspace/github-selection/football-web/b5-timezone-test-20261202.mjs`（SHA-256 `6d629ebd…`），用与组件同一 Intl 调用在固定时刻测试；Node v24.22.1。

固定时刻一：2026-12-02T10:41:42Z（北京时间 18:41:42）：

| TZ | 修复后（Asia/Shanghai） | 对照：旧逻辑（无 timeZone） |
|---|---|---|
| UTC | **18:41:42 PASS** | 10:41:42（旧 bug 复现） |
| America/Denver | **18:41:42 PASS** | 03:41:42（旧 bug 复现） |
| Asia/Shanghai（ sanity ） | 18:41:42 PASS | 18:41:42（本地即北京时区，一致） |

固定时刻二（跨北京时间零点）：2026-12-02T16:30:00Z（UTC 12 月 2 日、北京 12 月 3 日 00:30）：

| TZ | 修复后（Asia/Shanghai，日期+时间） | 对照：旧逻辑 |
|---|---|---|
| UTC | **12/03/2026, 00:30:00 PASS** | 12/02/2026, 16:30:00（日期错一日） |
| America/Denver | **12/03/2026, 00:30:00 PASS** | 12/02/2026, 09:30:00（日期错一日） |
| Asia/Shanghai（ sanity ） | 12/03/2026, 00:30:00 PASS | 12/03/2026, 00:30:00 |

三地输出完全一致，时区与日期转换均正确。无本地浏览器可用，测试用 Node 的同一 Intl API 完成（与 Step 0.5 报告同一方法）。

**B5 新结论：PASS。**

已知小项（不阻塞，留 Step 2）：`aria-label="Local time …"` 的文字未随本次改动更新——时钟现显示北京时间而非浏览器本地时间，标签文字应在 Step 2 随 LiveClock 其余改动一并修正。本次按“只改时区”范围未动它。

---

## 重新构建

两项修复后重新跑：

- `npx tsc --noEmit`：**PASS**（严格模式，零错误）。
- `npm run build`：**PASS**（2/2 导出；路由 `/`、`/_not-found`、`/robots.txt`、`/sitemap.xml`，静态预渲染；`out/index.html` 13,058 字节、`out/404.html` 12,712 字节）。

---

## 文件 SHA（闭环后）

| 文件 | SHA-256 |
|---|---|
| `nextjs/app/globals.css` | `f4d3a0ef1c6b2a414bf7adb06059695ed5393fd6e83c1494cfc052d2c52676e6` |
| `nextjs/app/components/LiveClock.tsx` | `21b7f6a6d7a2f5b5ac5b07eb3bf6271d144289cffa9cf10899779f4c1c848617` |
| 测试脚本 `~/workspace/github-selection/football-web/b5-timezone-test-20261202.mjs`（仓库外，不入提交） | `6d629ebd7ad136bf2df88b2265348b6198e82d0367fbc7fc78230f91db559d90` |

## 禁令遵守

- 未修改线上六页、未动 main、未改 Pages 发布源、未部署、未改冻结合同与生产数据、未改模型/结算逻辑、未碰 JCZQ/CODEX1。
- 未向分支推送任何内容；工作流文件 `nextjs/.github/workflows/build.yml` 保持未跟踪、未推送。
- 未降低任何一门的通过标准：门禁 2 与 B5 均为实测通过后才记 PASS；其余门禁的 BLOCKED 状态原样保留，不勉强改 PASS。

## 交付

本报告与两项修复在本地分支 `migration/nextjs-step0` 一个提交中（信息注明 Step 0.5 closure），待父代理复核；推送另行批准。
