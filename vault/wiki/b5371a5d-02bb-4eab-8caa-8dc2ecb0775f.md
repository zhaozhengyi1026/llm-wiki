# Hugging Face Transformers · Web server inference

来源页 · 2026-12-07T18:30:02.005Z

A web server is a system that waits for requests and serves them as they come in. This means you can use [`Pipeline`] as an inference engine on a web server, since you can use an iterator (similar to how you would iterate over a dataset) to handle each incoming request.

Designing a web server with [`Pipeline`] is unique though because they're fundamentally different. Web servers are multiplexed (multithreaded, async, etc.) to handle multiple requests concurrently. [`Pipeline`] and its underlying model on the other hand are not designed for parallelism because they take a lot of memory. It's best to give a [`Pipeline`] all the available resources when they're running or for a compute intensive job.

This guide shows how to work around this difference by using a web server to handle the lighter load of receiving and sending requests, and having a single thread to handle the heavier load of running [`Pipeline`].

## 来源

**[Hugging Face Transformers · Web server inference（公开资料笔记）](../raw/407b3c13-7f85-4b9e-bb6e-7d35538860a2.md)**
