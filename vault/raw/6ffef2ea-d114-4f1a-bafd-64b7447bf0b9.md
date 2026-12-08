# Hugging Face Transformers · How caching works

原文摘录 · [归档原件](../../starter/originals/doc-hf-02ff21ae89f4.md) · [原始出处](https://github.com/huggingface/transformers/blob/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en/cache_explanation.md)

Imagine you're having a conversation with someone, and instead of remembering what they previously said, they have to start from scratch every time you respond. This would be slow and inefficient, right?

You can extend this analogy to transformer models. Autoregressive model generation can be slow because it makes a prediction one token at a time. Each new prediction is dependent on all the previous context.

To predict the 1000th token, the model requires information from the previous 999 tokens. The information is represented as matrix multiplications across the token representations.

To predict the 1001th token, you need the same information from the previous 999 tokens in addition to any information from the 1000th token. This is a lot of matrix multiplications a model has to compute over and over for each token!
