# v9 独立可发布备份清单（Step 0，2026-12-02）

- 发布源 commit：`c2e6f4b827718edc4789840004354a7217aa6c99`（main 分支 HEAD，2026-12-02T06:05:38Z，"v9: natural table width inside table-scroll (fix desktop header squeeze), rebind v9"；Step 0 开始时以 GitHub 只读接口重新核实，HEAD 仍为该值，其后无新提交）
- 独立备份路径：`~/workspace/github-selection/football-web/v9-backup-step0/`（在新构建仓库之外，不依赖 nextjs/ 的任何文件；恢复时直接取用，与线上 main/root 的 14 文件布局一致）
- 核验方法：每文件以 `git hash-object` 重算备份文件的 Blob SHA，与固定 commit 的 `git ls-tree` Blob SHA 对比；另以 SHA-256 对比备份文件与发布源工作树文件的字节一致性；恢复验证：将备份整份复制到临时目录并与发布源 14 文件逐字节 diff。
- 结果：**14/14 Blob SHA MATCH，14/14 字节 MATCH，恢复验证 PASS**。

| # | 原始文件路径 | 原始 Blob SHA | 独立备份路径 | 备份文件 SHA-256 | SHA 对比 | 大小（字节） |
|---|---|---|---|---|---|---|
| 1 | `.nojekyll` | `e69de29bb2d1d6434b8b29ae775ad8c2e48c5391` | `v9-backup-step0/.nojekyll` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | MATCH | 0 |
| 2 | `assets/style.css` | `771b13737b9cf405103b5e5c8d92e36c74a11741` | `v9-backup-step0/assets/style.css` | `eb9bab6ad9b26ad1d2eec4c993e3eea8c202d789b2e2d8cf657b83371f830a2e` | MATCH | 3096 |
| 3 | `data/history_contract.json` | `c1e2631170b9e43a8188056bb9f2ffe020fafb2a` | `v9-backup-step0/data/history_contract.json` | `bf5e72448e3eba6151970c9b3d8d7a707838e4844be5129a129d0130080145ca` | MATCH | 47964 |
| 4 | `data/homepage_contract.json` | `70d7a8f28af2fb518c3d6ecb0238e54afb44e899` | `v9-backup-step0/data/homepage_contract.json` | `7a9a209f4dcf12d8cd99631242d9ac282133fd806bb13e40d9e3f5d516698674` | MATCH | 6702 |
| 5 | `data/match_detail_contract.json` | `ce68f58c5cb4fbf2ef01f935e80787b69b8abbad` | `v9-backup-step0/data/match_detail_contract.json` | `27c224581a63c6846d37457d444d027007802ffe2bb0fbd9ab553725dcf5493d` | MATCH | 13323 |
| 6 | `data/model_quality_contract.json` | `1a3af969240dc6a73d8c5ec6e6b07a9bee38c359` | `v9-backup-step0/data/model_quality_contract.json` | `65eb6f9843b00cab0f3ecab2d2ab0d35ba2da232fa6cb6e1522a33e34a574a5b` | MATCH | 84984 |
| 7 | `data/picks_contract.json` | `94f0c11f16e1f40861169db363f9165705d32f79` | `v9-backup-step0/data/picks_contract.json` | `87f7622669cb713be8de0e90ff6d9e56ea40bd9896dfd065424cc90a4ffd81dd` | MATCH | 13283 |
| 8 | `data/status.json` | `c5702dc4e78cb2159b384134e02ef7d1972cd58a` | `v9-backup-step0/data/status.json` | `4931aedd9547e1382274dbbcffcc51a53ab2af0ecba2d3fc440f64cf056718e3` | MATCH | 821 |
| 9 | `history.html` | `8ef6d700eb5201329293846a8e88d17b3afe6975` | `v9-backup-step0/history.html` | `320e557e747110408af98ff2dfe735a382e07722df347a8fda500f0b3f110ba1` | MATCH | 52868 |
| 10 | `index.html` | `0101a5cb88100e1e101719882bc1081f5dac2fec` | `v9-backup-step0/index.html` | `5147187f58f89ed20382b377a1f5ba4887659df3e0034c2d18a9ca7818b7fad2` | MATCH | 7719 |
| 11 | `match.html` | `eec001a8b4f041f4cf15e4832e246c13b537f352` | `v9-backup-step0/match.html` | `e027aba50830077640a852684edde019876b0f22054262181a4ccddad56c1a98` | MATCH | 12522 |
| 12 | `matches.html` | `249b4191de5b37d0c1067d5eaf74ba23fea850ef` | `v9-backup-step0/matches.html` | `9db83e3ad812fb5179d3f993f9166e034443fd67a2775e497ed344fe4194e4cf` | MATCH | 3381 |
| 13 | `model.html` | `d23e866f1315570abf9ddc4110917291e9c515e4` | `v9-backup-step0/model.html` | `fe79ad8ae5fb8d4bab888e2cf248a062458b5ccde9c8d08e6d59a10c62f76dec` | MATCH | 19167 |
| 14 | `picks.html` | `3c9d4a0b8f147d545063b370761dc1aff400cb99` | `v9-backup-step0/picks.html` | `eb75e21b594ce627c61248a84ea2373e3960e957de420d357310e5242f485cf6` | MATCH | 4992 |

恢复验证：2026-12-02 将备份整份复制到 /tmp/v9-restore-test，与发布源 14 文件逐字节 diff，14/14 一致（含空文件 `.nojekyll`，0 字节）。

回滚用途：Pages 源改回 main/root 静态文件时，即以本备份的 14 文件原样恢复（r2 §6.3）；回滚后重新访问六页并检查状态数据与静态资源。Step 0 开始时已核验 main HEAD；若后续出现新提交，不得继续把旧 SHA 当成未经变化的当前发布源。
