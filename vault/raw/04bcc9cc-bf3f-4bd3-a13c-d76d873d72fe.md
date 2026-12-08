# LlamaIndex · Introduction to RAG

原文摘录 · [归档原件](../../starter/originals/doc-llamaindex-bc9b0f46c59a.mdx) · [原始出处](https://github.com/run-llama/llama_index/blob/abf5e30743f8c2c46fce69c9a935091e10423fb9/docs/src/content/docs/framework/understanding/rag/index.mdx)

LLMs are trained on enormous bodies of data but they aren't trained on **your** data. Retrieval-Augmented Generation (RAG) solves this problem by adding your data to the data LLMs already have access to. You will see references to RAG frequently in this documentation. Query engines, chat engines and agents often use RAG to complete their tasks.

In RAG, your data is loaded and prepared for queries or "indexed". User queries act on the index, which filters your data down to the most relevant context. This context and your query then go to the LLM along with a prompt, and the LLM provides a response.

Even if what you're building is a chatbot or an agent, you'll want to know RAG techniques for getting data into your application.

There are five key stages within RAG, which in turn will be a part of most larger applications you build. These are:
