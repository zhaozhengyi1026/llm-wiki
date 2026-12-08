# LlamaIndex · Response Modes

原文摘录 · [归档原件](../../starter/originals/doc-llamaindex-1220f67ffe32.md) · [原始出处](https://github.com/run-llama/llama_index/blob/abf5e30743f8c2c46fce69c9a935091e10423fb9/docs/src/content/docs/framework/module_guides/deploying/query_engine/response_modes.md)

- `refine`: **_create and refine_** an answer by sequentially going through each retrieved text chunk. This makes a separate LLM call per Node/retrieved chunk.

**Details:** the first chunk is used in a query using the `text_qa_template` prompt. Then the answer and the next chunk (as well as the original question) are used in another query with the `refine_template` prompt. And so on until all chunks have been parsed.

If a chunk is too large to fit within the window (considering the prompt size), it is split using a `TokenTextSplitter` (allowing some text overlap between chunks) and the (new) additional chunks are considered as chunks of the original chunks collection (and thus queried with the `refine_template` as well).

- `compact` (default): similar to `refine` but **_compact_** (concatenate) the chunks beforehand, resulting in less LLM calls.
