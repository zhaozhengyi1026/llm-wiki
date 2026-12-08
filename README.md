# 溯知 Wiki

本地知识工作台。预置 **426 份真实公开资料、451 个知识页与三种可交互图谱**，围绕 LLM Wiki、检索增强生成、模型服务和引用评估。支持导入自己的资料、增量维护主题、检索证据、保存笔记并导出 Markdown。

## 启动

环境需要 Node.js 22.13 或更高版本。运行时没有第三方 npm 依赖。

```powershell
git clone https://github.com/zhaozhengyi1026/llm-wiki.git
cd llm-wiki
npm start
```

打开 [http://127.0.0.1:8787](http://127.0.0.1:8787/)。首次启动会创建 `data/wiki.sqlite` 并导入公开资料。已有旧库会补齐新增的公开资料，继续保留现有来源 ID、个人资料和笔记。若需要全新空库，在启动前把 `.env.example` 复制成 `.env`，设置 `WIKI_EMPTY=1`，再通过界面按需加载公开资料。

没有启动服务时，也可以打开 [Markdown 知识库索引](vault/index.md) 阅读成品。它是公开资料的静态快照，工作台里的后续修改可通过「导出 Markdown」下载最新版本。

## 展示路线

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

先查官方版本记录，确认新版替代的是整份文档，还是某几个接口、配置或结论。导入和整理新版后，在旧来源页的「我的笔记」记录适用范围、核验日期和替代页面，例如「历史版本，仅适用于 v1。已于 YYYY-MM-DD 核验，最新版见 [[文档名称（v2）]]」。同时检查引用这份资料的主题页或综合页，在笔记中指出受影响的段落。

如果只是链接失效，可以先下载资料页的归档原件，再通过项目的发布记录查找新地址。确认正文未变后，把新地址写在旧来源页的「我的笔记」里，并注明核验日期。

目前这些标记靠人工维护。「库内检查」检查内部链接和资料整理状态。旧资料仍可能出现在检索结果中，使用结论前请核对引用版本。启动时加载的官方文档固定在指定提交。`fetch_sources.py` 用于补下载或核对这批归档，更新到官方新版时按上述流程导入内容和新出处。

## 模型与存储

本地模式会用可解释的关键词匹配找到来源，并展示相关笔记与综合页。整理本地资料时，使用首段摘录和手动填写的主题。这个模式离线可用。

需要模型摘要、自动识别主题和带引用的综合回答时，复制 `.env.example` 为 `.env`，取消相应行的注释并填写 `WIKI_LLM_BASE_URL`、`WIKI_LLM_MODEL` 和服务所需的 `WIKI_LLM_API_KEY`。基础地址由服务商提供，工作台会追加 `/chat/completions`。密钥留在本机配置文件中。

重启服务后，打开左侧「模型接入」，点击「测试模型连接」。测试会发一条固定消息，并验证指定模型能返回可解析的结果。接入后，问答框使用「LLM 综合问答」，资料页用「LLM 整理资料」；两处也可以切回本地模式。模型调用会向配置的服务发送当前任务需要的资料或证据。有效的模型回答可以保存成综合页。

日常使用的原始资料、Markdown 正文、引用关系和日志保存在本地 SQLite。重新整理按资料更新证据关系，用户笔记单独保存。静态 `vault/` 是预置库的 Markdown 成品，`starter/` 是预置数据及其出处。页面规范见 [SCHEMA.md](SCHEMA.md)。

## 测试

`npm test` 运行端到端 API、资料校验、主题合并、引用验证和 Markdown 导出测试。模型的协议集成测试使用测试服务。

浏览器测试需要 Python Playwright 和 Chromium。可使用已安装 Chrome 的路径运行：

```powershell
python .\test\browser_smoke.py --chrome 'C:\Program Files\Google\Chrome\Application\chrome.exe'
```
