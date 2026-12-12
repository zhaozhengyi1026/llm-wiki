# 松间 Wiki · llm-wiki

本地知识工作台。预置 **426 份真实公开资料、451 个知识页与三种可交互图谱**，围绕 LLM Wiki、检索增强生成、模型服务和引用评估。支持导入自己的资料、增量维护主题、检索证据、保存笔记并导出 Markdown。

[在线体验](https://llm-wiki-ruby.vercel.app/) · [模型设置与语言包](https://llm-wiki-ruby.vercel.app/#models)

## 在线体验

线上版提供只读的公开资料库。无需 API Key，选择「本地证据检索」，输入 `GraphRAG Global Search` 即可试用。展开「引用资料」中的多张卡片可以对照原文。点击回答里的引用编号会定位到对应卡片，其他卡片保持展开。需要导入个人资料、保存会话或编辑知识页时，请在本地启动工作台。

### 使用自己的模型（BYOK）

1. 在「模型设置」填写 OpenAI 兼容服务的 Base URL、模型 ID 和 API Key。使用公开的 HTTPS 地址，例如 `https://api.example.com/v1`。应用会追加 `/chat/completions`。
2. 核对服务商域名，点击「测试并启用」。测试会发送一条固定消息。成功后即可使用「LLM 综合问答」、引用核验、重排和模型翻译。服务商可能按调用收费。
3. 在设置中点击「清除配置」即可断开连接。刷新页面也会清除配置。

配置仅在当前页面内存中保留，应用不会将它写入浏览器存储或数据库。浏览器加密配置后发送给本站服务端，服务端在请求期间解密，通过 HTTPS 向指定服务商鉴权。模型问答会发送问题和相关证据，模型翻译会发送所选摘录。只使用你信任的服务商。

### 引用翻译与语言包

本地证据检索和模型问答都支持翻译引用。展开卡片不会自动翻译或下载语言包。

| 翻译方式 | 使用条件 | 摘录处理位置 |
| --- | --- | --- |
| 本地翻译（英译中） | 浏览器支持并已安装英中语言包，无需 API Key | 当前设备 |
| 翻译为中文 | 已接入模型，无需浏览器语言包 | 配置的模型服务商 |

**下载**　打开「模型设置」中的「本地翻译 · 英译中」，点击「下载语言包」。首次使用可参考 [Chrome Translator API 的设备与语言支持说明](https://developer.chrome.com/docs/ai/translator-api)。进度条按浏览器报告更新。保持标签页打开即可在站内切换页面。下载期间卡片会显示「等待语言包下载中」，完成后当前页面会弹出提示，已展开的卡片会自动显示本地翻译按钮。

**中断与重试**　下载失败后点击「重试下载」。刷新页面或重新打开网站时，应用会重新检查语言包状态。浏览器负责管理下载和缓存，应用无法保证断点续传。重试时可能需要重新下载整个语言包。

**卸载**　在设置中展开「卸载语言包」，复制 `chrome://on-device-translation-internals/` 到 Chrome 新标签页的地址栏，找到 `en - zh` 并点击 `Uninstall`。显示 `Not installed` 后返回本站，卡片会自动更新，也可以点击「重新检查状态」。该语言包由浏览器共享，卸载可能影响其他网站。其他浏览器请使用各自的语言包管理功能。

## 本地启动

环境需要 Node.js 22.13 或更高版本。网页、文本检索和 SQLite 使用 Node.js 自带功能。PDF、网页正文、Office 和 OCR 解析使用 Python。

```powershell
git clone https://github.com/zhaozhengyi1026/llm-wiki.git
cd llm-wiki
npm ci
npm start
```

如果要使用批量文件、网页和 OCR 解析，在运行服务的同一台机器执行 `python -m pip install -r requirements-ingest.txt`。使用虚拟环境时，在 `.env` 中设置 `WIKI_PYTHON` 为该环境的 Python 路径。

打开 [http://127.0.0.1:8787](http://127.0.0.1:8787/)。首次启动会创建 `data/wiki.sqlite` 并导入公开资料。已有旧库会补齐新增的公开资料，继续保留现有来源 ID、个人资料和笔记。若需要全新空库，在启动前把 `.env.example` 复制成 `.env`，设置 `WIKI_EMPTY=1`，再通过界面按需加载公开资料。

没有启动服务时，也可以打开 [Markdown 知识库索引](vault/index.md) 阅读成品。它是公开资料的静态快照，工作台里的后续修改可通过「导出 Markdown」下载最新版本。

## 项目目录

| 路径 | 内容 |
| --- | --- |
| `server.js` | HTTP 服务入口，负责路由、工作区权限与配置加载 |
| `src/` | 知识库、检索索引、模型调用、导入、会话与版本维护 |
| `public/`、`browser-clipper/` | 问答工作台和浏览器剪藏扩展 |
| `docs/` | 维护规范、评测报告和项目面试问答 |
| `scripts/`、`test/`、`evaluation/` | 运维命令、回归测试和可复现的评测题集 |
| `starter/`、`vault/`、`showcase/` | 预置公开资料、静态 Markdown 快照和展示截图 |
| `data/` | 本地运行数据，主库为 `data/wiki.sqlite`，包括资料、会话和向量索引 |

本机评测输出放在 `data/reports/evaluation/`，词条质检输出放在 `data/reports/quality/`，历史数据库备份、日志和打包文件分别放在 `data/backups/`、`data/logs/` 和 `data/artifacts/`。应用读取项目根目录的 `.env`，可提交的配置示例见 [.env.example](.env.example)。本机配置和运行数据由 Git 忽略。

## 展示路线

- 在「知识问答」选择「综合检索」，可以在同一轮使用词项、向量和实体关系。右上方的会话切换可查看既往问答，追问时仍以本轮原文为证据。保存为综合页后，可在右栏下载带引用的离线 HTML。
- 在「知识全览」打开相关主题群组，查看共同来源并发起综合问答。
- 在「版本修订」核对新旧内容、打开原文证据，再批准或驳回。批准综合页修订会生成带新引用的修订页，历史页仍可打开。词条中的定义和属性保留各自适用版本。
- 在「审阅与备份」发布本地 Markdown 目录，可用 Obsidian 打开。编辑正文标记之间的内容，再回到工作台检查文件修改并逐项同步。网页与文件同时有改动时会提示冲突。

1. 打开 [实体关系图](http://127.0.0.1:8787/#graph/entities)。定位 `Global Search`，点开「使用 → 社区报告」，在详情中访问关联的官方文档。
2. 切到「主题共现」和「项目与主题」对比不同图谱。可筛选资料集合、定位节点、切换全图、缩放和平移。关系详情提供键盘可操作的节点和证据导航。
3. 在知识问答输入 `GraphRAG Global Search`，点击关联综合页。资料库提供项目筛选、标题和主题筛选及分页。
4. 导入自己的 UTF-8 `.md`、`.markdown`、`.txt` 文件或粘贴文本，填写主题并整理。库内检查可发现待整理资料、缺少来源的页和异常的内部链接。
5. 导出 `llm-wiki.tar.gz`，解压后打开 `index.md`。压缩包包含知识页、文字资料、活动记录、三种图谱的关系数据、归档原件和校验清单。

## 资料从哪里来

`starter/originals/` 随仓库提供 **423 份开源项目官方文档**、一份 ACL 论文 PDF 和四份仓库许可证。`starter/provenance.json` 还记录了作者笔记和 arXiv 论文的出处、下载地址和 SHA-256。项目文档固定到原仓库的 Git 提交，并保存 Git blob 哈希。

| 来源 | 份数 | 重点 |
| --- | ---: | --- |
| [Microsoft GraphRAG](https://github.com/microsoft/graphrag/tree/ad2c4f33cbb2c4b981bab7c0be23613c339b7d13/docs) | 22 | 索引架构、图谱产物、Local、Global 和 DRIFT 查询 |
| [LlamaIndex](https://github.com/run-llama/llama_index/tree/abf5e30743f8c2c46fce69c9a935091e10423fb9) | 128 | 文档加载、属性图、重排、检索评估和应用指南 |
| [Ollama](https://github.com/ollama/ollama/tree/5823000cfc7ce4f4d30b291503eeedd0441a9510/docs) | 49 | 兼容接口、结构化输出、嵌入、部署和工具集成 |
| [Hugging Face Transformers](https://github.com/huggingface/transformers/tree/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en) | 224 | 模型与任务指南、推理、量化、缓存、训练和服务 |
| [Karpathy LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)、[RAG 论文](https://arxiv.org/abs/2005.11401v4)、[ALCE 论文](https://aclanthology.org/2023.emnlp-main.398/) | 3 | Wiki 维护、检索增强和引用质量 |

核心资料有中文编译笔记和 5 篇综合导读。扩展资料保留原语言摘录，已归档的原件可从资料页下载。离线检索覆盖摘录、已归档的原文和可用的论文提取文本。`starter/build_corpus.py` 根据固定版本的源码归档批量选取文档，跳过短页面及重复文件。

实体图有 40 个节点和 40 条经过标注的关系。其余两种图谱由资料与实际 Wiki 主题证据计算。新增资料整理后会更新项目与主题视图。页面采用宋体、浅色侧栏、居中问答区和移动端单列布局。

```powershell
python .\starter\fetch_sources.py --verify-only
```

去掉 `--verify-only` 会直接从来源网站下载缺失的原件，并校验文件哈希。若要启用 RAG 论文全文检索，先安装 `pypdf`，运行 `python starter/fetch_sources.py --extract-rag`，再重启工作台。常规启动和测试都可直接使用随仓库附带的资料、编译笔记和出处链接。

## 更新资料和处理过期版本

### 新增资料或导入新版

1. 点击右上角「导入资料」，粘贴正文或上传 UTF-8 的 Markdown、TXT 文件。填好来源链接。更新已有资料时，给新资料标题加上官方版本号或发布日期，并沿用原来的主题。
2. 点击「归档资料」，再进入资料页点击「整理资料」。新的来源页会出现在知识页中，沿用的主题会汇集新版和历史来源。
3. 如果原文没变，只想重新生成整理结果，打开原资料页点击「重新整理」。需要修正自己的说明时，在知识页编辑「我的笔记」。

### 旧版不再适用时

先导入并整理新版。进入新版资料的「版本与有效期」，填写版本号、生效日期，并在「替代哪份旧资料」选择上一版。上一版到该日期失效，引用上一版的主题页和综合页进入待审阅。要查询某天的历史版本，在问答框展开「检索与引用设置」，填写「资料生效日期」。没有填写日期时按当天选择有效资料。

如果只是链接失效，可以先下载资料页的归档原件，再通过项目的发布记录查找新地址。确认正文未变后，把新地址写在旧来源页的「我的笔记」里，并注明核验日期。

启动时加载的官方文档固定在指定提交。`fetch_sources.py` 用来补下载和核对这批归档。已整理的旧版可以从旧引用直接打开，追查当时的依据；常规问答按有效日期过滤版本。

## 查资料、审阅与备份

- **批量导入**保留原文件，支持 PDF、扫描 PDF、图片、Office、CSV 及 UTF-8 文本。每批最多 10 个文件和 30 MB，单个文件最多 12 MB。可直接导入公开 HTTPS 网页的最终地址。失败任务支持单独重试，已归档的数据会被复用。加密 PDF、复杂跨页表格与低清 OCR 可能需要手工处理。
- **检索和引用**提供词项、BM25 融合、图谱扩展，以及配置向量服务后的语义检索。点击答案中的编号可打开对应段落，同一份资料可以引用多个位置。使用生效日期查询历史版本，模型会在证据可覆盖部分问题时给出部分答案，并指出缺失的信息。可以开启模型重排和逐行引用核验。
- **审阅和回退**在知识页侧栏编辑正文、记录审阅、执行模型冲突检查或恢复历史正文与笔记。「审阅与备份」查看最新待审页、最近查询 p50/p95 和完整数据库备份。
- **向量索引**使用 `WIKI_EMBEDDING_BASE_URL`、`WIKI_EMBEDDING_MODEL` 和服务需要的 `WIKI_EMBEDDING_API_KEY`。在「审阅与备份」建立向量，每次处理下一批段落。历史向量按模型 ID 区分。可选模型调用会发送相应文档或问题。
- **工作区**默认是本机单用户。要隔离多个工作区，在 `data/workspaces.json` 配置不同的 `workspace`、`token`、`role`，并设置 `WIKI_WORKSPACES_FILE`。角色为 `viewer`、`editor`、`admin`，令牌应由可信密码生成器随机产生，只放在本地 `data/`。各工作区使用独立 SQLite 文件。此服务监听回环地址，正式企业部署的统一身份接入和负载能力需要另行验证。
- **恢复**运行 `npm run restore -- backup.sqlite data/restored.sqlite`，脚本先检查备份完整性，再写入一个新文件。确认后可用 `WIKI_DATABASE_PATH=data/restored.sqlite` 启动恢复后的单用户库。原先文件保持可用。
- **MCP**使用 `node --env-file-if-exists=.env scripts/mcp.mjs` 启动本地 stdio 连接。先启动工作台，配置 `WIKI_MCP_URL` 和需要的 `WIKI_MCP_TOKEN`。默认提供搜索、读页和读引用段落。设置 `WIKI_MCP_WRITE=1` 可开放记录待审动作，仍受工作区权限约束。

### 同步来源目录

本机单用户模式默认扫描数据库旁的 `source-inbox`。默认数据库下对应 `data/source-inbox`，也可用 `WIKI_SOURCE_FOLDER` 指定现有目录。将资料放到这个目录，在「批量导入」打开「预览目录变更」，核对相对路径和变更类型，选中最多 10 项后确认同步。目录在确认前又有变化时，重新预览即可。

同步会按文件内容检测差异。变更经整理后发布为新版，已配置向量服务时会先为该文件的新段落生成向量。处理失败可以从导入队列重试，已经发布的上一版继续服务。移除会停止当天起的检索，保留既有归档、历史引用和待审记录。当天连续两次替换按最后发布的版本作答。同步会跳过隐藏条目和符号链接，单次扫描最多 1000 个条目及 256 MB。隔离工作区模式应为各用户使用其独立的上传入口。

本机单用户模式可设 `WIKI_FOLDER_AUTO_SECONDS=30` 定时扫描并应用变更。若自动同步的资料也需要送给配置的 LLM 整理和抽取，设 `WIKI_FOLDER_AUTO_MODEL=1`。启用 `WIKI_CONNECTORS_AUTO_SECONDS=300` 后，工作台会定时刷新已配置的连接器快照，目录同步负责发布快照的新版本。

配置 `WIKI_CONNECTORS_FILE` 后，「批量导入」也可刷新 SQLite 只读查询或 HTTPS JSON 接口。连接器配置使用下面的 JSON 数组格式。

```json
[
  {"id":"local-catalog","kind":"sqlite","database":"data/catalog.sqlite","query":"SELECT title, description FROM catalog ORDER BY title LIMIT 200"},
  {"id":"catalog-api","kind":"api","url":"https://example.com/api/catalog","arrayField":"items","tokenEnv":"CATALOG_API_TOKEN"}
]
```

SQLite 路径相对于配置文件，HTTPS 接口可返回对象数组或用 `arrayField` 指定数组字段。令牌从服务端环境变量读取。每个连接器生成可预览的 Markdown 归档，查询或请求失败时保留上一份快照。

### 抽取结构化词条

「结构化词条」可查询词条、查看引文、抽查事实和处理问答反馈。可逐条审核、修订或标记冲突。引用复核拦下结论时，系统自动记录待办；用户也可在问答页提交说明。待办可以关联词条，修订后重新运行原问题并查看引用。使用模型方式整理新资料会追加它的抽取任务。图谱检索和 Markdown 导出都使用词条及其证据。

```powershell
npm run extract -- --concurrency=8
npm run extract -- --retry --concurrency=8
node --env-file-if-exists=.env scripts/audit-entries.mjs
```

首条命令处理预置公开资料，已有成功批次会跳过。要把非预置资料也发给配置的模型，增加 `--include-private`。若上次进程异常中止，确认旧进程已退出后用 `--recover` 恢复中断批次。若大批次反复超时，可在旧进程退出后用 `--split-stalled --retry` 只分割未完成的大批次。每批按原文段落组织模型上下文，统计中的「资料完成」表示该资料的全部原文批次处理成功。

## 本地模型配置与存储

本地模式会用可解释的关键词匹配找到来源，并展示相关笔记与综合页。整理本地资料时，使用首段摘录和手动填写的主题。这个模式离线可用。

已接入向量服务时，工作台新开的模型问答默认使用词项、向量与实体融合，并开启逐行引用核验。仅配置 LLM 时默认使用 BM25 与词项融合。原文标题作为附加匹配信号，便于找到使用英文标题的官方资料。

包含多个可分辨子问题时，系统会在已生效的资料里分别补找证据，再和全句检索结果一起交给模型。等待期间可查看候选段落数量，并打开最靠前的候选段落。正式回答会在配置的引用检查结束后显示。

「按共享主题扩展」沿资料间的共现主题补找来源。「按实体关系扩展」使用结构化关系和预置关系查找证据，适合含明确实体名称的技术问题。结果会在引用旁显示关系路径，模型根据实际引用段落核验结论。运行 `npm run eval -- --split=relation --strategy=hybrid,entity` 可比较两种策略在实体试验题上的检索结果。

需要模型摘要、自动识别主题和带引用的综合回答时，复制 `.env.example` 为 `.env`，取消相应行的注释并填写 `WIKI_LLM_BASE_URL`、`WIKI_LLM_MODEL` 和服务所需的 `WIKI_LLM_API_KEY`。基础地址由服务商提供，工作台会追加 `/chat/completions`。密钥留在本机配置文件中。

重启服务后，打开[本地模型接入页](http://127.0.0.1:8787/#models)，点击「测试模型连接」。测试会发一条固定消息，并验证指定模型能返回可解析的结果。接入后，问答框使用「LLM 综合问答」，资料页用「LLM 整理资料」；两处也可以切回本地模式。模型调用会向配置的服务发送当前任务需要的资料或证据。有效的模型回答可以保存成综合页。

日常使用的原始资料、Markdown 正文、引用关系和日志保存在本地 SQLite。重新整理按资料更新证据关系，用户笔记单独保存。静态 `vault/` 是预置库的 Markdown 成品，`starter/` 是预置数据及其出处。页面规范见 [SCHEMA.md](docs/SCHEMA.md)。

## 项目面试准备

80 道零基础项目问答，附公开面经与 GitHub 同类项目。 [LLM Wiki 面试问答](docs/LLM-Wiki面经与项目对照.md)

## 评测

运行 `npm run eval`，在 426 份预置资料上复现 50 道开发题的检索对比。使用 `--split=holdout` 跑 12 道留出题。使用 `--model --split=all` 评估 62 道题的最终答案、引用支撑、拒答和延迟；该命令会调用配置的模型。用 `--out=data/reports/evaluation/result.json` 将逐题结果保存为 JSON。 [评测数据、记录与复现命令](docs/EVALUATION.md)

### 使用本机已建立的向量索引

本机主库 `data/wiki.sqlite` 已包含 5,638 个 MiniLM 段落向量。向量服务负责把新问题和新增段落转成向量，工作台负责问答、索引和定时目录同步。项目目录运行 `npm run start:local`，看到“工作台和 384 维向量生成均已通过检查”后打开启动地址。命令结束时会停止自己启动的进程，已运行且通过检查的 MiniLM 服务可直接复用。首次运行需要准备 Python 依赖和模型文件。 [模型文件与依赖](docs/EVALUATION.md#复现)

在项目的 `.env` 中保留以下配置。

```dotenv
WIKI_EMBEDDING_BASE_URL=http://127.0.0.1:8789/v1
WIKI_EMBEDDING_MODEL=paraphrase-multilingual-MiniLM-L12-v2
WIKI_FOLDER_AUTO_SECONDS=30
```

在「知识问答」的「检索与引用设置」选择「融合语义向量」。若使用独立部署的向量服务，通过 `npm start` 启动工作台即可。

### 核对 PDF 引用

新导入的文本型 PDF 会识别常见双栏版面，将有网格的表格和可识别的横线统计表转换成带列名的逐行证据。在问答中点击标注「PDF 第 N 页 · 表格」或「正文栏」的引用，可查看提取文本和对应原件区域的截图。扫描 PDF 使用 OCR 并保留页码。复杂合并单元格、无框线表格以及扫描表格建议打开原件核对。已有的引用仍可按原页码打开，区域截图适用于按新版流程导入的 PDF 附件。

「批量导入」可选择 Docling 深度版面解析。它使用本地模型分析 OCR、标题、表格结构和坐标。对识别到的连续表格，会将有相同表头的相邻页连起来并保留分页面定位。公式转写、图形描述及图表读数可从 PDF 解析下拉框选择，也可分别通过 `WIKI_DOCLING_FORMULAS`、`WIKI_DOCLING_PICTURES`、`WIKI_DOCLING_CHARTS` 设为服务默认。它们使用独立模型，首次下载和 CPU 推理耗时更长。抽取结果可点击原件截图复核。

可在独立环境安装解析器，再指定 `WIKI_DOCLING_PYTHON`。本机程序也会查找项目中的 `data/docling-env`。

```powershell
python -m venv data/docling-env
.\data\docling-env\Scripts\python.exe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
.\data\docling-env\Scripts\python.exe -m pip install --index-url https://pypi.org/simple "docling==2.157.0" "PyMuPDF>=1.26,<2" onnxruntime socksio
```

### 官方来源和浏览器剪藏

`connectors.public.json` 提供两个实际来源。GitHub 连接器按仓库和文件路径获取文档，RSS 或 Atom 连接器获取发布摘要。也可保留已有的 SQLite 和 HTTPS JSON 来源。设置 `WIKI_CONNECTORS_FILE=connectors.public.json` 和 `WIKI_CONNECTORS_AUTO_SECONDS=900` 后，刷新结果会进入来源目录，再由目录同步处理。批量导入页会显示每个来源的同步记录和文件处理阶段。

把 [网页剪藏扩展](browser-clipper/) 作为已解压扩展加载到 Chrome 或 Edge。升级后在扩展管理页重新加载扩展。首次使用时打开扩展，授权本机或团队工作台地址。正文通过五分钟草稿送到核对页，页面地址只含草稿 ID。归档时会移除来源链接的登录信息、查询参数和片段。授权完成后也可用网页右键菜单剪藏选中的文字。

### 本地启动与团队部署

Windows 可双击 `Start-Wiki.cmd` 启动工作台和向量服务。团队使用独立数据目录和身份配置。

```powershell
npm run invite -- research admin
npm run invite -- research viewer
docker compose up --build -d
```

Docker 默认仅将端口发布到本机。若同一台电脑已有工作台使用 8787，先关闭该实例再启动团队容器。首次生成身份配置后，用脚本输出的令牌登录。新增成员后重启容器加载新配置。Linux 上用 `WIKI_CONTAINER_USER` 指定可读写团队数据目录的 UID:GID。

团队远程访问时通过 HTTPS 反向代理转发到 127.0.0.1:8787，保留原始 Host，并在环境变量中设置一致的 `WIKI_PUBLIC_ORIGIN`。如需向量，启用 Compose 的 `semantic` 配置并设置 `WIKI_TEAM_EMBEDDING_BASE_URL=http://vectors:8789/v1`，沿用已经下载的 `data/minilm`。

- **账号与记录**。会话和反馈按账号隔离，共享活动仅显示问答事件和引用数量。升级首次打开每个工作区时，会清理历史共享问答文本、无法确认归属的旧反馈及其复测内容。升级前已保存的导出文件和备份需按原有敏感数据管理。
- **登录和令牌轮换**。浏览器会话最长八小时，退出立即撤销当前会话。API 客户端使用 `Authorization: Bearer`。先运行 `npm run invite -- --list` 找到账号标识，再执行 `npm run rotate-token -- research <账号标识>`。保存新令牌并运行 `docker compose restart wiki`。重启后旧令牌与旧浏览器会话失效，已有对话和反馈继续归该账号。单独配置文件可作为命令最后一个参数。
- **模型用量**。默认账号与工作区并发分别为 2 和 6，每分钟上游调用上限分别为 24 和 96，每个 UTC 日上限分别为 400 和 2400。问答、翻译、核验、向量请求按实际调用计数，后台任务使用工作区的后台额度。可通过 `WIKI_MODEL_LIMITS` 调整。分钟和每日用量保存在数据库路径旁的 `<数据库文件名>.usage.sqlite`，重启后继续计数。并发上限按服务进程计算。管理员可以运行模型连通性检查和启动批量抽取。
- **文档解析**。Compose 的解析容器以非 root 用户运行，无网络、工作区数据挂载或模型密钥。Web 服务只通过共享套接字发送文件。容器限制内存、CPU、临时文件大小和进程数，解析并发上限为 2。Windows 单机直启隔离子进程环境变量和临时目录，使用当前 Windows 用户权限，适合处理可信来源。团队部署用 Compose 或配置 `WIKI_PARSER_SOCKET` 接入同等隔离的解析器。

## 测试

`npm test` 运行端到端 API、资料校验、主题合并、引用验证和 Markdown 导出测试。模型的协议集成测试使用测试服务。

浏览器测试覆盖多张引用卡片的独立开合与刷新恢复，并模拟语言包下载进度、失败重试、跨页面通知和卸载后的状态同步。测试需要 Python Playwright 和 Chromium。可使用已安装 Chrome 的路径运行：

```powershell
python .\test\browser_smoke.py --chrome 'C:\Program Files\Google\Chrome\Application\chrome.exe'
```
