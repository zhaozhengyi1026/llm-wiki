# LlamaIndex · Finding Data Connectors

来源页 · 2026-12-07T18:30:01.899Z

Data connectors (also called `Reader`s) load data from external sources into LlamaIndex `Document` objects. Beyond the built-in `SimpleDirectoryReader`, every connector is published as its own package so you only install what you need.

- Browse the `readers` directory of the LlamaIndex repo. Each package has a README with installation and usage instructions. - Search PyPI for `llama-index-readers-`. Package names follow the pattern `llama-index-readers-`, for example `llama-index-readers-google` or `llama-index-readers-database`. - The same layout holds for other integration types: agent tools live under `tools`, LLMs under `llms`, embeddings under `embeddings`, and so on. See the integrations overview for the full picture.

`SimpleDirectoryReader` can parse a wide range of file types including `.md`, `.pdf`, `.jpg`, `.png`, `.docx`, as well as audio and video types. It is available directly as part of LlamaIndex:

## 来源

**[LlamaIndex · Finding Data Connectors（公开资料笔记）](../raw/ad224c83-bba0-4167-aafe-d023e4e22b8b.md)**
