# 本地四类关系拆分示例

全部人名（阮岑、阮峤）、地名（榆渡、北庭）、官职（校历使）、器物（青纹筹）、
年号（昭宁）与史料（《昭宁历簿》甲叶等）均为虚构，仅用于本地验证，不对应真实文献。

## 运行验证

```sh
npm run examples
```

该命令先编译 TypeScript，再运行 `tests/examples.ts`：

1. 用真实 CLI（`import` / `dispatch` / `receive` / `publish` / `scene` / `explain` / `carry`）
   跑通 `examples/patterns.json` 中四个场景的拆分；
2. 用 `examples/propagation/work-v1.json`（三动作均为肯定、已走完初核+复核）
   与 `work-v2.json`（第三动作局部改为“但未使用”）验证签认携带；
3. 在进程内验证“同句任一正面动作未核对 → 整条字幕被发布门禁暂扣”。

生成的台账、核对单、回单、发布结果与结构化报告写入 `var/examples/`
（该目录被 `.gitignore` 忽略），报告见 `var/examples/verification-report.json`。
脚本任一不变量不满足都会以非零码退出。

## 四个例子与预期

| 文件 / 场景 | 原句 | 字面能拆开的关系 | 预期处理 |
| --- | --- | --- | --- |
| `patterns.json` → `mixed` | 阮岑担任校历使，到访了榆渡，但未使用青纹筹。 | ① 阮岑—担任—校历使（肯定，范围「阮岑担任校历使」）<br>② 阮岑—到访—榆渡（肯定，范围「到访了榆渡」，主语承前）<br>③ 阮岑—使用—青纹筹（**否定**，范围「但未使用青纹筹」，否定词「未」只管辖本动作） | 产出 3 条动作候选；第 3 条 `view=negated`、`state=nonassertion`；后两条省略人名时 `subjectEvidence` 仍指向第一处「阮岑」坐标 |
| `patterns.json` → `respectively` | 阮岑和阮峤分别到了榆渡和北庭。 | 按「分别」与并列顺序一一对应：阮岑→榆渡、阮峤→北庭 | 产出 2 条候选，`coordination.mode=respectively`，`index` 记录配对次序，各自保留人物/地点原词坐标；两条均有同年一手支持 |
| `patterns.json` → `disjunction` | 阮岑和阮峤到访榆渡或北庭。 | 主体两人 × 地点「或」选两可 | 不按排列顺序认定：产出 4 条 `provisional` 候选（含顺序与交叉读法），并落 `coordinate-ambiguity` 疑点，疑点段为「榆渡或北庭」，`readings` 列出全部候选；该字幕在人工确定前阻止科普发布 |
| `patterns.json` → `cross-punctuation` | 阮岑担任校历使；次年到访榆渡，随后使用青纹筹。 | 三个动作跨 `；` 与 `，`，后两个小句省略人名 | 产出 3 条候选，主体均为阮岑，`subjectEvidence` 都指回句首「阮岑」的原文坐标；连接词「次年/随后」只帮助定位小句，不更换主体 |

## 审核变更如何影响整条说明（传播链）

`examples/propagation/` 是同一条字幕的两个版本：

- `work-v1.json`：`阮岑担任校历使，到访了榆渡，使用了青纹筹。`
  三个动作都有 820 年一手支持，初核（clerk）与复核（historian）全部 approve 后，
  `publish` 生成含 3 条关系的完整 companion 说明，`rejected` 为空。
- `work-v2.json`：仅把第三动作局部改为 `但未使用青纹筹`，其余文字、实体、史料不变。

对修订后的作品重新导入，再把旧台账的签认携带到新台账：

```sh
node dist/src/cli.js import examples/propagation/work-v2.json --out var/examples/p2-desk.json
node dist/src/cli.js carry var/examples/p1-signed.json var/examples/p2-desk.json --out var/examples/p2-carried.json
```

（`p1-signed.json` 由 `work-v1.json` 经 `import` → researcher `dispatch`/`receive`
→ advisor `dispatch`/`receive` 得到；`npm run examples` 会自动跑完整条链。）

`carry` 按 `场景/字幕/类别/主体/对象/年份` 找同一条对应动作，再比对动作小句字面、
肯否立场与出处引文：

- 任职、到访两条动作的 `actionSpan`、主体依据、出处均未变 → 4 条两级签认重新绑定新指纹后保留，
  在 `queue`/`scene` 中仍显示 `cleared` 与原审阅人；
- 使用青纹筹一条因局部否定导致立场与范围变化 → 旧的 2 条签认不写入新台账，
  报告 `reopened` 记为 `polarity-changed` 并保留旧签认备查，该动作回到待核/非断言视图；
- 携带后的 v2 发布只含 2 条仍有效的正面关系，原字幕全文（含「未」）仍保留；
- 若同一字幕里还有**尚未核对的正面断言**（脚本第 ⑥ 步模拟只签前两条），
  `publish` 会把整条字幕放入 `rejected` 并列出待核断言 id，
  补齐该动作的初核与复核后整条说明才能恢复发布。
