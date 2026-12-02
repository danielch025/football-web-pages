# Step 0 父代理独立复核记录（2026-12-02）

复核人：Orion（父代理）。协调员交付后逐项独立复核，全部通过；发现一处计数错误已修正（见下）。

## 核实结果

- **分支与提交**：`migration/nextjs-step0`，提交 `718ffb5`（父提交 v9 `c2e6f4b`），工作树干净；无远程分支、无推送、无 PR。
- **底座**：clone HEAD `37eb014e33d0889ee7cc5fe0df6d6402ec331e41`，复核时仍 clean。
- **公开仓库 main HEAD**：复核时以 GitHub 只读接口重新核实，仍为 `c2e6f4b827718edc4789840004354a7217aa6c99`（v9），其后无新提交。
- **提交内容**：树中无 node_modules/、.next/、out/、tsconfig.tsbuildinfo；package-lock.json 已提交。
- **逐字复用文件**：16/16 SHA 与底座原件一致（自算：12 个组件 + globals.css + tsconfig.json + LICENSE + GSC 文件；GSC 文件 SHA `9d2f24c5…`）。
- **版本**：package.json 与 `npm ls` 一致——next@15.5.29、react@19.0.9、react-dom@19.0.9、sharp@0.35.6（overridden）；版本文件用勘误补正版表述（“11月3日安全发布共涉及7项公告，15.5.29修复其中适用于15.x的3项”）；16.x 升级计划已记录（目标日期 2026-12-31，早于 2027-01-31）。
- **构建**：父代理自跑 `npx tsc --noEmit` PASS、`npm run build` PASS（2/2 导出，路由 /、/_not-found、/robots.txt、/sitemap.xml，静态预渲染）；out/index.html 含 `/football-web-pages` 前缀；字体文件已进入 out/_next/static/media/；GSC 文件在 out/ 中 SHA 与原件一致。
- **安全桩**：lib/model.ts 的 matchProb 调用即抛错；lib/data.ts 的 logoFor 恒返回 undefined；api-sports.io 只出现在注释与文档中（均表述为不得使用）；占位首页无预测、无比赛、无虚构数据（所列数字为迁移本身计数：12 个组件、143 项测试）。
- **v9 独立备份**：备份在仓库外 `~/workspace/github-selection/football-web/v9-backup-step0/`；清单 `v9-backup-manifest.md`（SHA `ac07d990…`）自核——14/14 Blob SHA 与固定 commit 的 git ls-tree 一致、14/14 SHA-256 一致、14/14 `git hash-object` 一致、14 文件合计 270,822 字节；style.css SHA-256 `eb9bab6a…` 与 v9 记录一致。
- **禁令遵守**：线上六页暂存快照与 web/ 源码 mtime 仍为 v9 时态（02:38/05:40/06:03/06:04），零改动；JCZQ / CODEX1 未触碰。

## 发现并修正的一处错误

- 协调员交付的 `STEP0_REUSE.md` 称逐字复用“17 个文件”（17/17）且“其他文件 (5)”——计数有误，实为 **16 个**（12 组件 + 4 个其他文件）。内容无问题（16/16 SHA 全对），仅计数错误。已由父代理修正并提交为 `74fa4ae`（不改其他内容）。

## 结论

Step 0 本地准备完成，具备推送评审条件。推送本身需用户另行批准（每次 push-files 调用一张批准卡）。推送后进入 Step 0.5（7 项门禁，7/7 PASS 才进 Step 1）。
