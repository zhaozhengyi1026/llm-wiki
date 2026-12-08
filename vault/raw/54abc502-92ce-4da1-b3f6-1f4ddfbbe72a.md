# Hugging Face Transformers · Longformer

原文摘录 · [归档原件](../../starter/originals/doc-hf-1269defdd91f.md) · [原始出处](https://github.com/huggingface/transformers/blob/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en/model_doc/longformer.md)

Longformer is a transformer model designed for processing long documents. The self-attention operation usually scales quadratically with sequence length, preventing transformers from processing longer sequences. The Longformer attention mechanism overcomes this by scaling linearly with sequence length. It combines local windowed attention with task-specific global attention, enabling efficient processing of documents with thousands of tokens.

> [!TIP] > Click on the Longformer models in the right sidebar for more examples of how to apply Longformer to different language tasks.

The example below demonstrates how to fill the `` token with [`Pipeline`], [`AutoModel`] and from the command line.

- Longformer is based on RoBERTa and doesn't have `token_type_ids`. You don't need to indicate which token belongs to which segment. You only need to separate the segments with the separation token `` or `tokenizer.sep_token`. - You can set which tokens can attend locally and which tokens attend globally with the `global_attention_mask` at inference (see this [`~LongformerModel.forward#example`] for more details). A value of `0` means a token attends locally and a value of `1` means a token attends globally. - [`LongformerForMaskedLM`] is trained like [`RobertaForMaskedLM`] and should be used as shown below.
