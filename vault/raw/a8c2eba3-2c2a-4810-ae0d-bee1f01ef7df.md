# LlamaIndex · Tools

原文摘录 · [归档原件](../../starter/originals/doc-llamaindex-bbcf4e09c4eb.md) · [原始出处](https://github.com/run-llama/llama_index/blob/abf5e30743f8c2c46fce69c9a935091e10423fb9/docs/src/content/docs/framework/module_guides/deploying/agents/tools.md)

Having proper tool abstractions is at the core of building agentic systems in LlamaIndex. Defining a set of Tools is similar to defining any API interface, with the exception that these Tools are meant for agent rather than human use. We allow users to define both a **Tool** as well as a **ToolSpec** containing a series of functions under the hood.

When using an agent or LLM with function calling, the tool selected (and the arguments written for that tool) rely strongly on the **tool name** and **description** of the tools purpose and arguments. Spending time tuning these parameters can result in larges changes in how the LLM calls these tools.

A Tool implements a very generic interface - simply define `__call__` and also return some basic metadata (name, description, function schema).

- `FunctionTool`: A function tool allows users to easily convert any user-defined function into a Tool. It can also auto-infer the function schema, or let you customize various aspects. - `QueryEngineTool`: A tool that wraps an existing query engine. Note: since our agent abstractions inherit from `BaseQueryEngine`, these tools can also wrap other agents. - Community contributed `ToolSpecs` that define one or more tools around a single service (like Gmail) - Utility tools for wrapping other tools to handle returning large amounts of data from a tool
