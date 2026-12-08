# Hugging Face Transformers · BART

原文摘录 · [归档原件](../../starter/originals/doc-hf-9fe6a2a7b1f2.md) · [原始出处](https://github.com/huggingface/transformers/blob/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en/model_doc/bart.md)

BART is a sequence-to-sequence model that combines the pretraining objectives from BERT and GPT. It's pretrained by corrupting text in different ways like deleting words, shuffling sentences, or masking tokens and learning how to fix it. The encoder encodes the corrupted document and the corrupted text is fixed by the decoder. As it learns to recover the original text, BART gets really good at both understanding and generating language.

The example below demonstrates how to predict the `[MASK]` token with [`Pipeline`], [`AutoModel`], and from the command line.

- Inputs should be padded on the right because BART uses absolute position embeddings. - The facebook/bart-large-cnn checkpoint doesn't include `mask_token_id` which means it can't perform mask-filling tasks. - BART doesn't use `token_type_ids` for sequence classification. Use [`BartTokenizer`] or [`~PreTrainedTokenizerBase.encode`] to get the proper splitting. - The forward pass of [`BartModel`] creates the `decoder_input_ids` if they're not passed. This can be different from other model APIs, but it is a useful feature for mask-filling tasks. - Model predictions are intended to be identical to the original implementation when `forced_bos_token_id=0`. This only works if the text passed to `fairseq.encode` begins with a space. - [`~GenerationMixin.generate`] should be used for conditional generation tasks like summarization.
