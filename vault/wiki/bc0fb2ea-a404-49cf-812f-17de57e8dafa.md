# Hugging Face Transformers · Mask generation

来源页 · 2026-12-07T18:30:02.041Z

Mask generation is the task of generating semantically meaningful masks for an image. This task is very similar to image segmentation, but many differences exist. Image segmentation models are trained on labeled datasets and are limited to the classes they have seen during training; they return a set of masks and corresponding classes, given an image.

- Prompting mode: In this mode, the model takes in an image and a prompt, where a prompt can be a 2D point location (XY coordinates) in the image within an object or a bounding box surrounding an object. In prompting mode, the model only returns the mask over the object that the prompt is pointing out. - Segment Everything mode: In segment everything, given an image, the model generates every mask in the image. To do so, a grid of points is generated and overlaid on the image for inference. - Video Inference: The model accepts a video, and a point or box prompt in a video frame, which is tracked throughout the video. You can get more information on how to do video inference by following SAM 2 docs.

Mask generation task is supported by Segment Anything Model (SAM) and Segment Anything Model 2 (SAM2), while video inference is supporte…

## 来源

**[Hugging Face Transformers · Mask generation（公开资料笔记）](../raw/c86a3bed-7595-4f9c-85f6-213781d7a43e.md)**
