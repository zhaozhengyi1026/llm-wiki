# GraphRAG · Visualizing and Debugging Your Knowledge Graph

来源页 · 2026-12-07T18:30:01.833Z

The following step-by-step guide walks through the process to visualize a knowledge graph after it's been constructed by graphrag. Note that some of the settings recommended below are based on our own experience of what works well. Feel free to change and explore other settings for a better visualization experience!

After running the indexing pipeline over your data, there will be an output folder (defined by the `storage.base_dir` setting).

2. Select `Nodes`, then `Partition`, and click the color palette icon in the upper right. 3. Choose `Cluster` from the dropdown. 4. Click the `Palette...` hyperlink, then `Generate...`. 5. Uncheck `Limit number of colors`, click `Generate`, and then `Ok`. 6. Click `Apply` to color the graph. This will color the graph based on the partitions discovered by Leiden.

## 来源

**[GraphRAG · Visualizing and Debugging Your Knowledge Graph（公开资料笔记）](../raw/f5d34b8b-d878-4060-8f81-94009f7ac8bb.md)**
