# Hugging Face Transformers · TensorRT-LLM

原文摘录 · [归档原件](../../starter/originals/doc-hf-ecbe4ac76677.md) · [原始出处](https://github.com/huggingface/transformers/blob/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en/community_integrations/tensorrt-llm.md)

TensorRT-LLM optimizes LLM inference on NVIDIA GPUs. It compiles models into a TensorRT engine with in-flight batching, paged KV caching, and tensor parallelism. AutoDeploy accepts Transformers models without requiring any changes. It automatically converts the model to an optimized runtime.

Under the hood, AutoDeploy creates an LLM class. It loads the model configuration with [`AutoConfig.from_pretrained`] and extracts any parallelism metadata stored in `tp_plan`. [`AutoModelForCausalLM.from_pretrained`] loads the model with the config and enables Transformers' built-in tensor parallelism.

TensorRT-LLM extracts the model graph with `torch.export` and applies optimizations. It replaces Transformers attention with TensorRT-LLM attention kernels and compiles the model into an optimized execution backend.

- TensorRT-LLM docs for more detailed usage guides. - AutoDeploy guide explains how it works with advanced examples.
