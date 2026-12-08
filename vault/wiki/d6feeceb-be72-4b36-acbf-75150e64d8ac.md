# Hugging Face Transformers · Loading models

来源页 · 2026-12-07T18:30:01.988Z

Transformers provides many pretrained models that are ready to use with a single line of code. It requires a model class and the [`~PreTrainedModel.from_pretrained`] method.

Call [`~PreTrainedModel.from_pretrained`] to download and load a model's weights and configuration stored on the Hugging Face Hub.

> [!TIP] > The [`~PreTrainedModel.from_pretrained`] method loads weights stored in the safetensors file format if they're available. Traditionally, PyTorch model weights are serialized with the pickle utility which is known to be insecure. Safetensor files are more secure and faster to load.

## 来源

**[Hugging Face Transformers · Loading models（公开资料笔记）](../raw/7dc59b22-0255-4a4e-a02b-af3fb9927610.md)**
