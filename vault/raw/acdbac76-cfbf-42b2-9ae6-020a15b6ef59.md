# LlamaIndex · LlamaCloud MCP Servers & Tools

原文摘录 · [归档原件](../../starter/originals/doc-llamaindex-0166da38d6b2.md) · [原始出处](https://github.com/run-llama/llama_index/blob/abf5e30743f8c2c46fce69c9a935091e10423fb9/docs/src/content/docs/framework/module_guides/mcp/llamacloud_mcp.md)

LlamaIndex provides official MCP servers that integrate with LlamaCloud services like LlamaCloud Indexes and LlamaExtract.

The `llamacloud-mcp` Python package provides an alternative implementation that supports both query and extraction capabilities, using LlamaCloud indexes as knowledge bases and LlamaExtract agents for structured extraction.

By default, the MCP server is launched with the `stdio` transport. This is useful for hosts like Claude Desktop that support MCP servers via stdin/stdout, but you can also launch the server with the `streamable-http` or `sse` transport, which is useful for hosts that support MCP servers via HTTP.
