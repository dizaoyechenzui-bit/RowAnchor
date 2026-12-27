# RowAnchor

**Keep manual notes attached to the correct record after a CSV refresh.** A MoonBit library with a small CLI and an offline browser demo.

表格重新导出后，顺序可能变，编号也可能被再次分配。RowAnchor 先按业务键查找唯一行，再用独立字段核对身份。只有两步都通过，才逐个处理备注单元格。无法确定时保留新表原值，另列出复核原因。

**一分钟看懂原始版的作用**　打开离线页，点「寄存交接」。展开「对比原始版后，3 格结果不同」并点柜号 17。手填表的“送到前台”原本就存在，新表已经删掉。按两表补空会把旧指令填回去。原始版能证明手填者没改过，所以三表模式保留删除。再看 08 的主动清空、11 的改期，以及留在待核对的 14 和 22。可随时下载完整记录，按原始文件行号复核。

**[下载 ZIP，离线试用](https://github.com/dizaoyechenzui-bit/RowAnchor/archive/refs/heads/main.zip)**

解压后打开 `RowAnchor-main → demo → RowAnchor.html`。无需安装开发工具。只想下载一个文件，也可以在 [RowAnchor.html 文件页](demo/RowAnchor.html)点击右上角的「Download raw file」。

点「视频审片」，看看镜头 S01 和 S02。S01 从第一行挪到了第二行，原来的修改意见跟了过去。S02 换了素材版本，旧意见留在「待核对」里。点击 S02 的橙色「待核对」，核实素材版本从 B13-v1 变成了 B13-v2。点「用自己的表格」就能换上自己的 CSV，文件留在本机。

**想知道原始版能帮你发现什么？** 打开网页顶部「双轮对照试用」，用常用方法和 RowAnchor 各处理一份合成表。两轮结束后，本地查看耗时、误写、漏改和原因判断，支持记录未完成。没有上传或联网统计。[试用方法和独立答案](benchmark/TRIAL.md)

[评审复跑指南](VERIFY.md) · [Excel 对照实验与独立造题](benchmark/README.md) · [自动测试](https://github.com/dizaoyechenzui-bit/RowAnchor/actions/workflows/verify.yml)

**同号换人时，为什么不能只按编号查？** 在一份刻意含重号和换号的 1,050 行合成表里，只按编号精确查找误写了 300 格。Excel 加入身份和双表唯一性检查后与 RowAnchor 一样，均为 0 格误写。RowAnchor 同时生成可追溯到原文件行号的复核清单。数据、公式和判分程序可在本地重跑。

![视频审片示例，S01 的意见随镜头移到第二行，S02 换版后意见留空](demo/video-review.png)

## 直接在 MoonBit 工程使用

[Mooncakes 包页](https://mooncakes.io/docs/dizaoyechenzui-bit/rowanchor) · [可执行文档示例](PACKAGE.mbt.md) · [公开接口](pkg.generated.mbti)

在已有工程运行 `moon add dizaoyechenzui-bit/rowanchor`。将 `"dizaoyechenzui-bit/rowanchor"` 加入消费包 moon.pkg 的 import 列表，使用 [最小示例](cmd/example/main.mbt) 即可。整个库直接使用 MoonBit 标准库，无需浏览器、Node 或服务器。

```mermaid
flowchart LR
  A[MoonBit 用户] --> C[解析 CSV 与定位复合键]
  B[网页或命令行] --> D[MoonBit 接口适配] --> C
  C --> E[唯一性和身份检查]
  E --> F[逐格合并及原始版对照]
  F --> G[审核写入条件]
  G --> H[结果与复核清单]
```

[解析](csv.mbt)、[组合字段](table.mbt)、[行匹配与冲突判定](anchor.mbt)、[身份质量](guard.mbt)、[写入条件与差异](safety.mbt)、[审计](audit.mbt) 都在 MoonBit 中。浏览器用 JS 管理文件和交互，命令行处理参数与输出目录。两者都从同一个 MoonBit 预览读取 `safety`。直接调用库的开发者仍应核实业务列名及补列范围。

- 一般使用 `refresh`，高风险组默认返回错误。若需要先预览，调用 `trace_refresh`，查看 `t.safety()`，确认后通过 `t.release()` 获取结果。确认重复组合时传 `allow_weak_identity=true`，只对本次调用有效。不要直接导出预览中的草稿。底层数组函数 `carry` 和 `rebase` 由调用方检查核对值的区分度。
- 三表模式给 `trace_refresh` 传 `compare_baseline=true`，得到与两表补空相比实际值不同的 `impact`。两套判定共用解析结果和索引，差异按列和物理行号定位。码不同但结果相同的格子不计入。差异数不能作为准确率。
- 相同编号和核对信息一起被复用时，无法可靠识别换人。建议选不可重复使用的运单、票据或版本号。

## 从源码试运行

安装 [MoonBit 工具链](https://www.moonbitlang.com/download/)，在仓库根目录执行以下命令。核心库和示例只使用 MoonBit 标准库。

```sh
moon test
moon run cmd/example
```

[示例源码](cmd/example/main.mbt) 有三行调度记录。运行后应看到 `applied=1 unchanged=0 review=2`，接着输出新表和复核清单。

| 调度位 | 新版变化 | 结果 |
| --- | --- | --- |
| 01 | 货单 A 移到末行 | 备注随它移到末行 |
| 02 | 货单 B 换成 D | 留空，记为 `identity_changed` |
| 03 | 货单 C 在新表已有不同备注 | 保留新版 `main door`，记为 `conflict` |

### 离线网页

另需 Node.js 22 或更新版本和 npm，无需安装 npm 依赖。已在 MoonBit v1.0.0-rc3+59b6157b9、moon 0.1.20261218、Node.js 24.14.0 上验证。

```sh
npm run demo
```

打开生成的 `dist/RowAnchor.html`，点「出差排班」「仓库盘点」「寄存交接」或「视频审片」即可查看结果。网页内置编译好的 MoonBit 模块和示例，无需启动服务器。

**核对自己的表格**

1. 点「用自己的表格」。将有手填内容的旧表放进「手填表」，将系统重新导出的表放进「新表」。可选取文件、拖放或粘贴带表头的 CSV 文本。Excel 工作簿请先另存为 CSV UTF-8。
2. 在「列名设置」中用下拉菜单选择用途。例如用「镜头号」定位记录，用「素材版本」核对身份，将「修改意见」和「复核人」设为带回内容。每种用途至少选一列，其余列保持忽略。新表缺少手填列时，可勾选允许补列。
3. 点「核对备注」，查看「待核对」清单。切回「合并结果」下载更新后的表格。「完整记录」可查看所有判定。每页显示 100 条。可按编号、内容或原因查找，筛选只影响预览，下载包含当前标签的全部记录。点击绿色、橙色单元格或判定文字，可查看对应原文和行号。

替换手填表时，如果已经选过的列消失，页面会暂停核对并列出缺失列。换回完整文件，或点击「清空用途，重新选列」后重新指定。仅调整列顺序不需要重选。清空列用途会保留当前自定义身份占位值。另开一组个人表格、载入示例或点「恢复默认值」会重置这些词。窄屏按列号显示完整列名，核对字段不符时点开判定可查看首个不同字符的位置和 Unicode 编码。

**下载前的三项检查**

- **相似列名**。例如新表里已有「备注␠」，手填表中是「备注」。选择相关列时先提示，再显示所在表、列号、首行样本和字符编码。确认后才会当作两列处理。若本应是同一列，请先在原表副本统一名称。空白、不可见字符、大小写和 Unicode 兼容形式只用于提醒，匹配始终按原名。
- **新增范围**。勾选补列只批准当时列出的名称。更换新表后，如果还需新增其他列，逐列选「允许新增」或「本次不带回」。跳过的缺列不会进入本次结果、复核或完整记录。新表原有的列仍会保留。批准范围限当前页面，以最近实际补列为准。
- **身份质量**。核对字段中任一项为「未建档」「未知」「N/A」等占位值时，该行暂停写入。可在「身份占位值」增删业务用语。高级配置 `"guard_placeholders": ["待派单","未知"]` 会替换[默认列表](guard.mbt)，空数组仍拦截空白。默认也拦截“待分配”。占位值检测忽略首尾空白、大小写和部分不可见字符，兼容全角 ASCII 字母、数字和符号。身份匹配仍逐字比较。

「身份字段检查」按每张表统计核对列的组合。有效记录 2–4 条且全部核对组合相同，或有效记录至少 5 条且最常见组合占比达到 80% 或不同组合数不超过有效记录的 20% 时，提示复查。如果拟写入或可恢复的内容使用了这张表中重复的核对组合，即使只涉及一格，网页也要求先确认。与当前写入无关的重复组合只提示。CLI 的 `--profile` 中 `risky_groups` 是涉及写入或恢复的高集中表内重复组合数。重复可能是合理批次，此检查不能保证身份唯一。

默认只填新表的空白单元格。若要同步有意清空的备注，可勾选「对比原始版本」并提供手填前的原始表。只有高级设置需要编辑 JSON。读取文件后，网页局部编辑会按原始文本保留编辑区域外的 CR、LF 和 CRLF。整段粘贴和新输入的换行可能被浏览器统一为 LF。需要逐字保留时请直接读文件。

### 四个可复现的示例

| 示例和输入文件 | 如何核对 | 预期结果 |
| --- | --- | --- |
| [出差排班](examples/travel) | 区域和位置编号定位，再核对行程号 | 东区 007 的集合地点跟到新位置，西区 007 换了行程，旧备注不写入 |
| [仓库盘点](examples/stock) | 按库位和批次比对原始版、手填表与新表 | A1 的旧值被主动清空，C5 的两次修改不同，保留新表值 |
| [寄存交接](examples/handover) | 按柜号定位，按寄存单核对 | 2 格写入、1 格无需更改、2 格复核。与两表补空有 3 格差异 |
| [视频审片](examples/cuts) | 按镜头号定位，核对素材版本，允许补齐两列审片信息 | S01 和 S03 带回意见和复核人。S02 换版，S04 被删，旧意见均不写入 |

### 命令行

先运行 `npm run build`。第一条命令只打印统计，后三条命令分别运行三个示例，每次写入全新目录。

```sh
node rowanchor.mjs --layout examples/travel/layout.json --edited examples/travel/edited.csv --fresh examples/travel/fresh.csv --check

node rowanchor.mjs --layout examples/travel/layout.json --edited examples/travel/edited.csv --fresh examples/travel/fresh.csv --out travel-result

node rowanchor.mjs --layout examples/stock/layout.json --base examples/stock/base.csv --edited examples/stock/edited.csv --fresh examples/stock/fresh.csv --out stock-result

node rowanchor.mjs --layout examples/cuts/layout.json --edited examples/cuts/edited.csv --fresh examples/cuts/fresh.csv --out cuts-result
```

- 出差样例应得到 `{"applied":2,"unchanged":1,"review":5}`，盘点样例应得到 `{"applied":2,"unchanged":1,"review":1}`，审片样例应得到 `{"applied":4,"unchanged":0,"review":4}`。统计单位是手填表里的备注单元格。
- 退出码 **0** 表示无需复核，**3** 表示运行成功但需要人工复核，**2** 表示出错。**4** 表示拟写入或恢复涉及过于集中的重复核对值，未生成输出目录。此时用 `--profile` 查看 `safety.affected_tables` 并优先增加核对字段。仅在确认这组重复值合理后追加 `--allow-weak-identity`。此选项不跳过重号、冲突或占位值检查。上面四个命令预期都返回 **3**。
- `--profile` 将身份统计和新增列名写到标准错误。遇到相似列名默认停止，检查后可用 `--allow-similar-headers` 显式接受。自动化若启用补列，建议加 `--allowed-added '["备注"]'` 限定允许新增的列名，超出时停止。未提供名单时按配置中的 notes 补列。网页单独确认相似列名和新列，直接调用 MoonBit 库时请自行核实列名与授权范围。
- `--check` 不写文件。`--out` 拒绝现有路径，输出 `refreshed.csv`、`review.csv`、`audit.csv`，最后才写 `totals.json`。写入中断时可能留下部分文件，请换新目录重试。
- 复核清单和完整记录包含列名、手填表和新表的物理起始行号、判定码。表头从第 1 行算起。无法确定唯一目标时新表行号留空。审计文件省略编号和备注正文，分享前仍应检查列名。

## 选择列和合并策略

```json
{
  "keys": ["desk", "slot"],
  "checks": ["trip"],
  "notes": ["note", "owner"]
}
```

`keys` 指定业务键，`checks` 指定独立、稳定的身份依据，`notes` 指定要迁移的列。三组都必须非空，列名不能重复。组合字段按长度分隔，保留前导零、空格、大小写。若业务键和核对字段都能被复用，程序无法识别换人，请先改选可靠字段。

默认各表都要具备配置的列。新导出缺备注列时，可在配置中增加 `"append_missing_notes": true`，只在新表末尾按配置顺序补缺列。两表模式可直接填入安全匹配的值。键、核对字段和其他输入表仍严格验证。

**三表模式下缺整列**。补列后默认保留空格并把可恢复的非空内容列入待核对。可在网页确认恢复，或撤销这次预览。重新核对或更换输入后需再次确认。高级配置和 CLI 同时指定 `"append_missing_notes": true` 与 `"restore_missing_notes": true` 时，每次都恢复缺列中的非空手填值，包含相对原始版未改的内容。三份身份仍须一致，已有列仍按下表处理。恢复不能用于两表模式。

| 输入 | 写入条件 |
| --- | --- |
| 手填表 + 新表 | 只将非空备注补入空单元格。空串才算空，空格会保留 |
| 原始版 + 手填表 + 新表 | 原始版是手填之前的快照。仅当手填值相对原始版变动，且新表仍为原值时写入。允许主动清空。两边改成相同值时无需再写 |

新表决定输出行序、列序和非备注值。只出现在新表里的行保持原样。缺行不会触发删除。每条手填记录的每个备注列都有一个结果，先验证身份，再判断内容。

| 判定码 | 处理 |
| --- | --- |
| `applied` | 已写入或主动清空 |
| `already_present` / `unedited` / `no_note` | 内容已相同、手填值未改、两表模式没有备注 |
| `no_note_<原因>` | 两表模式中空备注伴随身份异常，计入无需更改。保留完整记录和原因，不占复核清单 |
| `missing_note_column` | 三表模式新表整列缺失，待确认恢复非空内容 |
| `placeholder_guard` | 核对字段包含占位值，保留新表 |
| `missing_id` / `missing_guard` | 业务键或核对字段不完整 |
| `duplicate_source` / `duplicate_target` / `duplicate_baseline` | 相应表中编号不唯一 |
| `missing_target` / `missing_baseline` | 新表或原始版找不到记录 |
| `identity_changed` / `conflict` | 身份不符或备注冲突 |

## 实现和边界

- [MoonBit 公共接口](pkg.generated.mbti) 包括内存数组接口 `carry`、`rebase` 和 CSV 接口 `refresh`。后者返回 `Result[Report, Problem]`。用 `report.audit_csv()` 获取待复核项，用 `report.audit_csv(review_only=false)` 查看所有判定。
- [CSV 解析器](csv.mbt) 支持逗号分隔、文件开头 UTF-8 BOM、双引号转义和引号内换行。输出全部加引号，记录间使用 CRLF。重复表头、字段数不齐、空字节（NUL）或引号错误将终止处理。
- 只处理文本 CSV。不会保留工作簿样式，也不会求值或移除公式。**含不可信内容时，请按纯文本导入，避免表格软件执行公式。** 所有输入在内存处理，大型文件请先小规模试跑。
- [JS 接口](bridge/api.mbt) 只负责参数和结果转换。trace_refresh 可为本地界面保留输入记录及匹配位置，含原文，请勿将其直接写入共享日志。命令行和网页共用同一套 MoonBit 判定逻辑。

## 验证

GitHub Actions 固定编译器版本，先执行 `moon fmt --check`、`moon check --target all --deny-warn` 和 `moon package --list`。Windows 发布环境通过 `npm run verify` 逐字节校验整个离线页。Linux 校验整个页面及编译模块，只允许核心库两个数值表的指数前导零写法不同，并在浏览器分别运行仓库页与 Linux 重建页。Linux 在四个目标执行调试和发布测试，检查浏览器操作和实际下载。编译器变动可能造成字节级差异，精确版本与安装参数见[工作流](.github/workflows/verify.yml)。

```sh
npm test
moon test --target wasm
```

`npm test` 运行 Wasm GC 和 JavaScript 目标测试、命令行集成测试、700 轮随机输入对照与重放、64 种三方修改组合。可选的[浏览器测试](test/browser.py)需要 Python Playwright 和 Chromium。构建网页后执行 `python test/browser.py`，也可用环境变量 `BROWSER_CHANNEL=msedge` 选择已安装的 Edge。

运行 `npm run verify` 可从源码重建并逐字节比对离线页。请使用相同版本工具链。发布版本由 `npm run snapshot` 生成。它从 `MOON_HOME`（默认 `~/.moon`）读取本次构建使用的 MoonBit 核心库许可和声明，内嵌至 `demo/RowAnchor.html`。使用 `python test/browser.py --snapshot` 可直接验证仓库内的离线文件。

## 来源与许可

独立实现，示例全部为合成数据。未移植其他项目代码。开发使用 OpenAI Codex 辅助完成实现、测试和文档。[MIT License](LICENSE)。
