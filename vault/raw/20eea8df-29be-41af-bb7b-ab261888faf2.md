# Hugging Face Transformers · Summarization

原文摘录 · [归档原件](../../starter/originals/doc-hf-905a22de653b.md) · [原始出处](https://github.com/huggingface/transformers/blob/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en/tasks/summarization.md)

Summarization creates a shorter version of a document or an article that captures all the important information. Along with translation, it is another example of a task that can be formulated as a sequence-to-sequence task. Summarization can be:

- Extractive: extract the most relevant information from a document. - Abstractive: generate new text that captures the most relevant information.

1. Finetune T5 on the California state bill subset of the BillSum dataset for abstractive summarization. 2. Use your finetuned model for inference.

To see all architectures and checkpoints compatible with this task, we recommend checking the task-page
