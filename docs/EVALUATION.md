# 知识库评测记录

## 词项、向量与实体融合复测

用上轮的主库快照、62 道题和 DeepSeek 配置对比。综合检索将 BM25、段落向量和实体关系一起排序，先为子问题选证据，再补同一来源的其他相关段落，最多送入 16 段。第 Q23 题首轮引用格式失败，修正行内代码与引用编号的处理后补跑。最终 62 道题全部有记录，评分沿用同一模型的独立请求。 [本轮逐题结果](../data/reports/evaluation/evaluation-adaptive-62.json)

| 指标 | 原 BM25 | 原实体扩展 | 综合检索 |
| --- | ---: | ---: | ---: |
| 总回答要点 | 37 / 65 | 37 / 65 | 50 / 65 |
| 跨资料要点 | 12 / 20 | 14 / 20 | 15 / 20 |
| 正确原文段落进入候选 | 36 / 65 | 33 / 65 | 46 / 65 |
| 正确原文段落实际被引用 | 34 / 65 | 31 / 65 | 43 / 65 |
| 已覆盖要点获引用支持 | 35 / 37 | 36 / 37 | 49 / 50 |
| 有依据题前六来源召回率 | 92.86% | 92.86% | 90.82% |
| 无答案题输出无依据结论 | 0 / 13 | 0 / 13 | 0 / 13 |
| 问答链路 p95 | 50.51 秒 | 51.78 秒 | 54.08 秒 |

综合检索增加了正确段落的覆盖，同时传给模型的输入也更多。已接入本机向量服务的工作台默认选「综合检索」，仍可在问答设置切换 BM25。结果来自同一题集的分次运行，延迟包含模型服务波动。 [旧策略逐题结果](../data/reports/evaluation/evaluation-structured-62.json)

## 本机端到端验收

- GraphRAG 的官方 README 与发布订阅分别通过 GitHub 和 Atom 下载，定时目录同步发布并添加向量。将两份可核验的官方 README 版本关联后生成 3 份修订草稿。核对迁移笔记的新版原文后批准 1 条事实，旧版证据仍可回查。
- 用 RAG 论文的真实表格制成无文本层的扫描 PDF，核对表格中的 44.5，并通过 Chrome 打开原件截图。另检查了重复表头的跨页表格、论文公式和独立统计图区域。统计图转换成可检索的数据行，读数应和图像核对。
- 25 项 Node 测试全部通过。桌面和移动端浏览器检查覆盖会话恢复、网页剪藏入库、修订队列、知识全览和深度解析入口。团队部署验证了角色隔离、HTTPS 来源检查和分享页导出。Compose 配置完成解析检查，容器构建需要可用的 Docker 环境。

## 完成结构化抽取后的 62 题对照

在工作台主库的临时 SQLite 副本上，使用相同 62 道题、同一 DeepSeek 模型和逐行引用复核，对照 BM25 融合与实体图谱。副本包含 426 份已完成抽取的公开资料、4,518 条事实记录，并加入仅供留出题测试的两份告示。每种策略 62 道题均有结果。首轮两种策略各有一道调用错误，用 `--resume` 补跑后通过。 [本轮逐题结果](../data/reports/evaluation/evaluation-structured-62.json)

| 指标 | 上轮 BM25 | 结构化库 · BM25 | 结构化库 · 实体图谱 |
| --- | ---: | ---: | ---: |
| 总要点覆盖 | 35 / 65 | 37 / 65 | 37 / 65 |
| 10 道跨资料题的要点覆盖 | 14 / 20 | 12 / 20 | 14 / 20 |
| 已覆盖要点获引用支持 | 34 / 35 | 35 / 37 | 36 / 37 |
| 有依据题前六来源召回率 | 90.82% | 92.86% | 92.86% |
| 首个正确来源的平均倒数排名 | 88.61% | 89.63% | 79.15% |
| 正确原文段落出现在实际引用 | 33 / 65 | 34 / 65 | 31 / 65 |
| 有依据题整题未回答 | 0 / 49 | 0 / 49 | 0 / 49 |
| 无答案题输出无依据结论 | 0 / 13 | 0 / 13 | 0 / 13 |
| 问答端到端 p95 | 33.67 秒 | 50.51 秒 | 51.78 秒 |

同批对照中，实体图谱多覆盖两个跨资料要点，首个正确来源的排名整体下降。工作台继续默认使用 BM25 融合，需要沿实体关系查证时可手动选择「按实体关系扩展」。本轮使用 6 路并发，上轮使用 4 路并发，延迟受模型服务负载影响。覆盖和引用支撑由同一模型另发请求判分，结果会随生成波动。 [上轮逐题结果](../data/reports/evaluation/evaluation-focus-model.json)

## 全库结构化抽取与质检

DeepSeek 对 **426/426** 份公开资料完成结构化抽取，覆盖 **4,977** 个原文段落。初始队列有 479 批，最后 3 份资料超时后拆小补跑，最终 **488 批全部成功**。每份资料均有事实记录。

| 检查项 | 结果 |
| --- | ---: |
| 结构化词条 | 3,161 |
| 已存事实记录 | 4,518，其中 1 条抽查后被拒绝 |
| 引文逐字出现在指定来源段落 | 4,518 / 4,518 |
| 抽取时因字段或证据规则过滤 | 93 条 |
| 展示事实去重后 | 4,512 个不同陈述，5 条额外来源证据 |
| 修订后的模型独立复核样本 | 20 / 20 条得到支持 |

逐字引文定位只衡量可追溯性。另一次 10 条逐条查证发现了两处范围问题：修订一条量化设置的限定条件，拒绝一条只适用于 Apple MPS 的泛化关系。模型复核还发现视频预处理配置遗漏旧检查点的例外，已补回条件和逐字引文。20 条复核结果反映本次样本，完整词条仍可进入人工审核。 [最终质检明细](../data/reports/quality/entry-audit.json) · [逐条查证记录](../data/reports/quality/entry-case-review.json)

运行验证覆盖定时目录入库、SQLite 与 HTTPS JSON 连接器、词条审核及反馈复测、实体关系证据、Markdown 导出、桌面和移动端。数据库连接器使用本地测试库，HTTPS 接口使用可控测试响应。当前主库还保有 5,638 个经独立本地检索验证的 MiniLM 段落向量。

## 复合问题与段落诊断

这一轮保留全句的前六份资料，并为可以辨认的子问题补查候选段落。补查使用与全句相同的资料有效期。模型收到原问题、局部问题和对应候选编号。正式回答仍需完成配置的引用核验。

逐题 JSON 中的 `referenceCoverage` 为每个标注要点记录三个信号。先看预期来源是否在前六名，再看送给模型的原文段落是否与标注区域重叠，最后看模型是否引用了该区域。原文重叠是定位指标，具体事实是否得到支持由逐要点评分另行判断。 `evidenceReadyMs` 记录候选准备完成时的耗时，`firstReadableAnswerMs` 记录非空正式答案可返回的耗时。空答案不进入首个可读答案的延迟分位数。

DeepSeek 全量复测覆盖 **35/65** 个要点（前次 **32/65**），49 道有依据题均返回了非空回答（前次有 2 道整题没有回答）；13 道无答案题均未生成无依据结论。按编号定位的参考区域有 35/65 进入候选，33/65 出现在实际引用里。候选准备 p95 为 111 毫秒，首个可读正式答案 p95 为 38.06 秒，核验后一次显示。专项 8 道题仍覆盖 4/10 个要点。全量首次有 1 道模型的引用格式失败，重跑该题后 62 道均有评分结果。 [全量逐题结果](../data/reports/evaluation/evaluation-focus-model.json) · [专项结果](../data/reports/evaluation/evaluation-focus-sample.json)

## 实体关系检索试验

另外标注 4 道实体关系题。启用实体关系策略后，前六来源召回从 **87.50%** 到 **100%**，命中原文标注区域的候选由 **2/7** 增到 **5/7**。例如「GraphRAG 索引如何给 Global Search 准备资料」，关系扩展找回了融合检索漏掉的《GraphRAG 的索引产物》。该策略用预置的已复核关系发现来源，按有效期过滤后再用中英文实体名优选原文段落。 [本地对照](../data/reports/evaluation/evaluation-relations.json)

在该试验用 DeepSeek 和逐行核验作答时，BM25 融合覆盖 **4/7** 个标注要点，第一版实体关系策略覆盖 **5/7**，加入双语实体名选段后覆盖 **7/7**。同一 DeepSeek 模型另发请求评分，判定最终 7 个要点均获引用支持。融合对照首次有 1 道模型失败，补跑后全部记录可评分。这个小样本用于验证明确实体和已知关系的查证路径。BM25 融合仍是工作台默认策略。 [融合对照逐题结果](../data/reports/evaluation/evaluation-relations-model.json) · [改进后实体逐题结果](../data/reports/evaluation/evaluation-relations-refined-model.json)

## 问答改进后的复测

本轮让模型看到查询日期、来源版本有效期和多段独立引用。二次核验按行检查原文，未通过的部分被去掉，其他有依据的结论可以保留。融合检索加入原件标题作为信号。

在同样的 12 道留出题上，融合检索的来源召回率从 **72.22%** 提升到 **83.33%**。问答的要点覆盖从 **5/12** 提升到 **9/12**，有依据题误拒从 **5/9** 降到 **0/9**。旧版和新版告示分别答出 21 天和 9 天；两道部分可回答题都说明了缺失信息。3 道无答案题均未给出无依据的事实，其中 1 道用文字说明缺少资料。评委判定 9 个已覆盖要点中有 7 个得到了引用支持。 [改进前留出题](../data/reports/evaluation/evaluation-holdout-model.json) · [改进后留出题](../data/reports/evaluation/evaluation-improved-holdout.json)

| 同一套 62 道题，DeepSeek，4 路并发 | 改进前 | 改进后 |
| --- | ---: | ---: |
| 有来源题 Recall@6 | 88.78% | 90.82% |
| 答案要点覆盖 | 21 / 65 | 32 / 65 |
| 整题没有返回答案的有依据题 | 15 / 49 | 2 / 49 |
| 无答案题给出无依据事实 | 0 / 13 | 0 / 13 |
| 被评委判定有引用支持的已覆盖要点 | 21 / 21 | 32 / 32 |
| 问答端到端 p95 | 20.21 秒 | 32.19 秒 |

全量复测中，4 道题启用了逐行核验的部分保留。评委沿用同一 DeepSeek 模型另发请求判分。单独留出题运行与全量运行的生成存在波动。评测中的问答调用和评分均记录逐题结果；延迟包含模型问答链路，评委调用单独运行。 [改进后 62 题逐题结果](../data/reports/evaluation/evaluation-current-model.json)

下文的开发集、首轮 DeepSeek 和重排表保留为改进前的基准。新版模型问答默认使用 BM25 融合和引用核验。向量及图谱策略仍可选择。

**检索开销。** 50 道开发题重跑后，词项召回仍为 96.25%，本地检索 p95 从 150 毫秒降到 55 毫秒。程序缓存已分词的资料和已归一化的向量，并在内容或索引变化后刷新缓存。工作台数据库副本已有 5,638 个向量，取 8 道无需日期测试资料的题各跑三次，融合检索热 p95 为 106 毫秒，向量融合为 114 毫秒。首次向量查询含缓存初始化，本机测得 736 毫秒。

**向量与图谱。** 重测的 12 道留出题中，融合和向量融合的 Recall@6 同为 83.33%，向量将 MRR 从 65.74% 提升到 75.00%。两者使用同一批资料。样本规模较小，默认保持融合检索。图谱融合的来源召回为 72.22%，保留给需要查看关系路径的情况。 [开发集复测](../data/reports/evaluation/evaluation-current-dev.json) · [向量复测](../data/reports/evaluation/evaluation-current-vector.json) · [工作台缓存测试](../data/reports/evaluation/evaluation-current-runtime.json)

## 题集和标注

- **50 道开发题**有 32 道单来源题、8 道多来源题及 10 道无答案题。可回答题都给出要覆盖的事实及固定提交原件中的证据位置。 [开发题](../evaluation/development.mjs) · [答案要点与证据锚点](../evaluation/answer-key.txt)
- **12 道留出题**包含 7 道完整可回答题、2 道部分可回答题和 3 道无答案题，覆盖口语改写、中英混合、易混淆能力及日期边界。两份虚构的借阅告示只放在临时评测库，用来验证版本规则。 [留出题和日期样例](../evaluation/holdout.mjs)
- 默认开发集加载 426 份真实资料。含留出题的评测再加载两份告示。导出结果包含检索候选、答案、段落原文、模型核验、逐要点评分和问题耗时。脚本自动校验真实资料的证据锚点，并生成带源码行号的链接。 [数据加载](../evaluation/dataset.mjs) · [评分脚本](../scripts/evaluate.mjs)

## 本地检索

Recall@6 先计算每题前六份候选找回了多少标注来源，再对有来源的题目取平均。MRR 关注第一份标注来源的排名。无答案拦截表示检索返回零候选。在留出题的 3 道无答案题上，四种检索策略都返回了候选。

| 策略 | 开发集 Recall@6 | 开发集 MRR | 开发集零候选 | 留出集 Recall@6 | 留出集 MRR | 留出集 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 词项 | 96.25% | 94.58% | 70% | 66.67% | 61.11% | 173 ms |
| 词项与 BM25 融合 | 92.50% | 93.75% | 70% | 72.22% | 63.89% | 178 ms |
| 图谱融合 | 90.00% | 75.46% | 70% | 72.22% | 52.78% | 194 ms |
| 融合本地 MiniLM 向量 | — | — | — | 72.22% | 63.89% | 582 ms |

开发集上词项基线召回最高，仍作为工作台默认策略。留出集的两道多来源题上，BM25 融合与图谱融合的召回均为 75%。图谱按主题和来源标题对同分候选排序，使重建临时数据库时结果不会被随机 ID 改变。向量试验用 CPU 为 5,640 个段落建立向量，耗时约 65 秒；本轮同样的留出题上，向量和 BM25 融合的召回及排名相同。 [开发集逐题结果](../data/reports/evaluation/evaluation.json) · [留出集逐题结果](../data/reports/evaluation/evaluation-holdout.json) · [向量逐题结果](../data/reports/evaluation/evaluation-vector.json)

## DeepSeek 答案质量

62 道题使用融合检索，并开启问答链路的引用复核。同一 DeepSeek 模型另发一次请求按答案要点评分。评分区分模型答了什么，以及它提供的摘录是否直接支持该要点。统计耗时包含问答链路中的模型生成和引用复核，评分请求的耗时与调用数另计。

| 指标 | 实测 |
| --- | ---: |
| 答案要点覆盖 | 21 / 65（32.31%） |
| 已覆盖要点获引用支持 | 21 / 21（由模型评委判定） |
| 有依据题或部分有依据题被拒答 | 15 / 49（30.61%） |
| 无答案题给出无依据答案 | 0 / 13 |
| 部分可回答题正确说明缺失信息 | 2 / 2 |
| 问答端到端 p50 / p95 | 8.88 秒 / 20.21 秒 |

单独用词项基线复跑 Q41、Q42、Q49，确认检索都给出了候选，模型都返回空答案。完整评测中的 H05 召回了当日有效的旧告示，仍被模型拒答，说明有正确候选时也会丢答案。人工抽查 Q08、H02、H06、H07、H08 的关键结论及引用，对照摘录可复核通过。H07 在全量运行中同时解释了公开技术和缺失的内部字段，在单独的留出集运行中被模型拒答。当前结果仍受单次生成的波动和同模型评分偏差影响。 [完整模型结果](../data/reports/evaluation/evaluation-model.json) · [三道误召回复跑](../data/reports/evaluation/evaluation-refusal-initial.json)

### 重排对照

对同一组 12 道留出题各用 2 路并发，均开启引用复核。费用受供应商计价影响，表中记录问答链路的调用次数，两边均不含评委调用。

| 策略 | Recall@6 | MRR | 要点覆盖 | 有依据题拒答 | 问答调用 | 问答 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BM25 融合 | 72.22% | 63.89% | 5 / 12 | 5 / 9 | 17 | 16.97 秒 |
| BM25 融合加模型重排 | 72.22% | 72.22% | 6 / 12 | 4 / 9 | 29 | 39.63 秒 |

重排把已有来源排得更靠前，这一小组的来源召回持平。两组单次运行都正确拒答了三道无答案题。p95 会受当时模型服务的负载影响。 [融合逐题结果](../data/reports/evaluation/evaluation-holdout-model.json) · [重排逐题结果](../data/reports/evaluation/evaluation-rerank.json)

## 复现

```powershell
npm run eval -- --out=data/reports/evaluation/evaluation.json
npm run eval -- --split=holdout --out=data/reports/evaluation/evaluation-holdout.json
npm run eval -- --model --split=all --strategy=hybrid --concurrency=4 --out=data/reports/evaluation/evaluation-model.json
npm run eval -- --database=data/wiki.sqlite --model --split=all --strategy=hybrid,entity --concurrency=6 --out=data/reports/evaluation/evaluation-structured-62.json
npm run eval -- --database=data/wiki.sqlite --model --split=all --strategy=adaptive --concurrency=6 --out=data/reports/evaluation/evaluation-adaptive-62.json
npm run eval -- --model --split=holdout --strategy=hybrid,rerank --concurrency=2 --out=data/reports/evaluation/evaluation-rerank-paired.json
npm run eval -- --model --ids=Q41,Q42,Q49 --strategy=baseline --out=data/reports/evaluation/evaluation-refusal.json
```

有模型调用或评分错误时，脚本仍保存逐题记录并返回非零退出状态。在相同模型、策略、题集和并发的命令后追加 `--resume` 可以只重试失败项。如果之前仅评分失败，脚本用已保存的回答重新评分。可选用 `WIKI_EVAL_JUDGE_*` 指定独立评委，变量见 [.env.example](../.env.example)。

本地向量试验用固定提交的 8 位 ONNX 模型、128 个 token 截断和带掩码的均值池化。若要复现，可准备 `numpy`、`onnxruntime`、`tokenizers`，在 PowerShell 下载两个公开文件后启动服务。 [固定提交与权重](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/2c4055b12046f11709e9df2c122e59ffbdc2f900)

```powershell
$miniModel = 'https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900'
New-Item -ItemType Directory -Force 'data/minilm/onnx' | Out-Null
curl.exe -fL "$miniModel/tokenizer.json" -o data/minilm/tokenizer.json
curl.exe -fL "$miniModel/onnx/model_quantized.onnx" -o data/minilm/onnx/model_quantized.onnx
python evaluation/embedding_server.py
```

保持向量服务在运行，在另一个 PowerShell 中执行以下命令。

```powershell
$env:WIKI_EMBEDDING_BASE_URL = 'http://127.0.0.1:8789/v1'
$env:WIKI_EMBEDDING_MODEL = 'paraphrase-multilingual-MiniLM-L12-v2'
npm run eval -- --split=holdout --strategy=semantic --out=data/reports/evaluation/evaluation-vector.json
```
