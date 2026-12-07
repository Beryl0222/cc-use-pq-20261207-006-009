# 历史短剧台词与史料核对台

短剧编辑从本地字幕中整理任职、到访和器物使用的线索。戏剧情景保留原字幕并标为演绎。历史说明引用可定位的史料，争议和未核对片段保留在编辑台账。

## 安装与验收

项目使用 Node.js 22 和锁定的 TypeScript 开发依赖。编译后的工具可离线运行。已准备依赖时执行：

```sh
npm test
npm run acceptance
npm start -- --help
```

`npm run acceptance` 用完全虚构的年号、人物和史料运行实际命令，检查文献引文、两个核对岗位和暂扣判定。输入样例由 `tests/fixture.ts` 定义，完整文件往返见 `tests/acceptance.ts`。

## 编辑流程

```sh
npm start -- import work.json --out desk.json
npm start -- dispatch desk.json research-plan.json --out research-sheet.json
npm start -- receive desk.json research-sheet.json research-answer.json --out first-reviewed.json
npm start -- dispatch first-reviewed.json advisor-plan.json --out advisor-sheet.json
npm start -- receive first-reviewed.json advisor-sheet.json advisor-answer.json --out fully-reviewed.json
npm start -- publish fully-reviewed.json publication-plan.json --out history-notes.json
```

作品含场景、字幕、人物实体、纪年、文献和文献引证。场景内字幕以毫秒定位，时间不能重叠。正文坐标为 JavaScript UTF-16 半开区间，引文必须逐字匹配。`tests/fixture.ts` 中的格式可作为输入范本。

核对计划以 `kind` 指定 `researcher` 或 `advisor`，另填唯一 `ticket`。回单填相同的 `ticket` 和核对单的 `fingerprint`，填写 `reviewer` 和 `answers`。每条回答含 `assertion`、`disposition` 和 `note`。两级审阅由不同人员作出，复核单仅列初核已通过的关系。

发布计划示例为 `{"release":"first","mode":"companion","scene":"annotation"}`。单独发布戏剧字幕可使用 `mode: "drama"`。输出路径若已有不同内容，命令会退出并保留原文件。可去掉 `--out` 在终端查看 JSON。退出码 2 表示输入或状态校验未通过。

## 一句话里的多条关系

提取器先按句末标点切分句，再在句内按顶层逗号把多个动作拆成各自的原文范围（`Candidate.actionSpan`，与整句范围 `span` 并存），每个动作分别走初核与复核：

- **混合肯否**：“阮岑担任校历使，到访了榆渡，但未使用青纹筹”拆成任职、到访、使用三条；否定词（未/并未/不曾/从未/没有）只标记并管辖它所在小句的动作，`Candidate.negation` 保留否定词坐标，被否定的动作记为 `negated`/`nonassertion`，不成为已证实事实。
- **省略主语跨标点**：后半句没有已登记人名时，沿用同一字幕上一动作的主体，`subjectEvidence` 仍指回上一处人名的原文坐标；换字幕则不继承，落 `ambiguous-subject`。
- **分别一一对应**：“阮岑和阮峤分别到了榆渡和北庭”按“分别”与并列顺序配对为阮岑→榆渡、阮峤→北庭，`coordination.mode=respectively` 且 `index` 记录次序。
- **或选多种读法**：“阮岑和阮峤到访榆渡或北庭”不按排列顺序认定，而是给出全部可核查候选（`provisional`）并落 `coordinate-ambiguity` 疑点，疑点段为“榆渡或北庭”，`readings` 列出候选与坐标，留待人工确定。
- 同一小句仍有多个谓语（如“担任并使用”）、年份越界、对象无法唯一判定等情况，照旧只给疑点、不产出关系。

本地备有上述四类完全虚构的例子与端到端验证：

```sh
npm run examples
```

样例输入在 `examples/`（含 `examples/propagation/work-v1.json` 与局部加否定的 `work-v2.json`），脚本用真实 CLI 验证：三条拆开动作各自的范围与立场、分别配对、或选候选与疑点、跨标点主语继承；v1 全签认发布后，经 `carry` 携带到 v2，未变的任职/到访两条保留初核与复核签认，被改否定的使用动作旧签认回到待核；同句未核对的正面断言会使整条字幕进入 `rejected`。产物与 `verification-report.json` 写入 `var/examples/`。

## 编辑回查

| 命令 | 用途 |
| --- | --- |
| queue、scene、brief | 查当前核对事项、原句和同年出处 |
| library、docket、timeline、concordance | 定位文献片段并查明被哪些字幕引用 |
| compare、align、source-delta、impact | 对读字幕和史料版本，定位可能受影响的关系 |
| carry | 字幕局部修订后，把主体与出处未变动作的两级签认携带到新台账；被改的对应动作回到待核 |
| reader、subtitles、broadcast、cast-diff | 生成观众说明、字幕及比对播出版时间 |
| register、release-history | 登记历史说明发布摘要并按版本对照 |
| measure、gate、regression | 按已检查的人工标注范围核对提取效果 |
| reconcile | 合并两份已核对的同一台账并报告回单冲突 |

词语识别适用于本项目已登记的关系、纪年和别名。面对缺少证据或暂时无法解析的关系，编辑可查看疑点和原文，再决定如何补充材料。
