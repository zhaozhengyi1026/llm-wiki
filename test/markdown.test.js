import assert from 'node:assert/strict';
import { test } from 'node:test';
import MarkdownIt from 'markdown-it';
import katex from 'katex';
import highlighter from '@highlightjs/cdn-assets/es/highlight.min.js';
import { answerMarkdown, createMarkdown } from '../public/markdown.js';
import { openWiki } from '../src/wiki.js';

const markdown = createMarkdown(MarkdownIt, katex);
const body = [
  '## 阅读结论', '', '> 核对 **原始资料**。', '', '1. 查看结果', '   - 原件[1]', '',
  '| 方法 | 命中 |', '| --- | ---: |', '| GraphRAG | 3 [1] |', '',
  '```js', 'const item = rows[99];', '```', '', '$x^2$', '', '$$', '\\frac{1}{2}', '$$', '',
  '[[GraphRAG]]；<strong>原始文字</strong>；<https://example.org/>'
].join('\n');

test('renders model Markdown with structured blocks, safe links and original-evidence anchors', () => {
  const content = ['```markdown', body, '```'].join('\n');
  const html = markdown.render(content, { unwrap: true, resolvePage: () => '#page/sample',
    citations: [{ number: 1, title: '报告原文', id: 'a', passageId: 'b' }] });
  assert.match(html, /<h2>阅读结论<\/h2>/);
  assert.match(html, /<blockquote>[\s\S]*<strong>原始资料<\/strong>/);
  assert.match(html, /<ol>[\s\S]*<ul>/);
  assert.match(html, /<th data-align="right">命中<\/th>/);
  assert.match(html, /<code class="language-js">const item = rows\[99\];/);
  assert.equal((html.match(/<math(?:\s|>)/g) || []).length, 2);
  assert.match(html, /href="#passage\/b"/);
  assert.match(html, /href="#page\/sample"/);
  assert.match(html, /&lt;strong&gt;原始文字&lt;\/strong&gt;/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.deepEqual(markdown.references(content), [1]);
  assert.equal(answerMarkdown(content), body);
});

test('partial citation verification keeps Markdown tables intact and drops unsupported claims', async t => {
  const table = '| 方法 | 命中 |\n| --- | --- |\n| GraphRAG | 3 [1] |';
  const wiki = openWiki(':memory:', { configured: true, async ask(_, input) {
    if (input.lines) {
      assert.ok(input.lines.some(line => line.text === table));
      return { supported: false, keep: [1], issues: ['最后一段没有支持。'] };
    }
    return { answer: table + '\n\n另一个未经支持的说法。[1]' };
  } });
  t.after(() => wiki.close());
  const { id } = wiki.archive({ title: 'GraphRAG 命中记录', content: 'GraphRAG 命中记录显示共检索到 3 条。' });
  await wiki.compile(id, 'local');
  const result = await wiki.query({ question: 'GraphRAG 命中记录', mode: 'model', strategy: 'hybrid', verify: true });
  assert.equal(result.answer, table);
  assert.equal(result.grounding.partial, true);
  assert.match(markdown.render(result.answer), /<table>/);
});

test('restores split code fences and keeps the adjacent heading visible', () => {
  const fence = '`'.repeat(3);
  const source = [
    fence + 'py', 'if ready:', '    run()', fence, '', '## Options', '', fence + 'py', 'show_options()', fence
  ].join('\r\n');
  const start = source.indexOf('run()');
  const raw = source.slice(start);
  const render = markdown.render(markdown.restoreExcerptFence(source, start, raw));
  assert.equal((render.match(/class="language-py"/g) || []).length, 2);
  assert.match(render, /    run\(\)\n<\/code><\/pre><\/div>\n<h2>Options<\/h2>/);
  const closing = source.indexOf(fence, start);
  assert.match(markdown.restoreExcerptFence(source, closing, source.slice(closing)), /^\r\n## Options/);
});

test('renders Transformers documentation options and API links within a clipped excerpt', () => {
  const sourceUrl = 'https://github.com/huggingface/transformers/blob/ca4581c4421db872b9d94e3bcbde7a08def16718/docs/source/en/accelerate.md';
  const content = [
    'Use [`TrainingArguments`] and [`~Trainer.create_accelerator_and_postprocess`].',
    '<hfoptions id="backend">', '<hfoption id="FSDP">',
    'See [FSDP](./fsdp), [`~TrainingArguments.fsdp_config`], and [`~TrainingArguments#accelerator_config`].',
    '</hfoption>', '<hfoption id="DeepSpeed">', 'DeepSpeed config.',
    '', '```text', '<hfoption id="Example">', '```', '', '<script>unsafe</script>'
  ].join('\n');
  const html = markdown.render(content, { sourceUrl });
  assert.match(html, /href="https:\/\/huggingface\.co\/docs\/transformers\/en\/fsdp"/);
  assert.match(html, /#transformers\.TrainingArguments"[^>]*><code>TrainingArguments<\/code>/);
  assert.match(html, /#transformers\.Trainer\.create_accelerator_and_postprocess"[^>]*><code>create_accelerator_and_postprocess<\/code>/);
  assert.match(html, /#transformers\.TrainingArguments\.fsdp_config"[^>]*><code>fsdp_config<\/code>/);
  assert.match(html, /#transformers\.TrainingArguments\.accelerator_config"[^>]*><code>accelerator_config<\/code>/);
  assert.match(html, /<p class="hf-doc-option">FSDP<\/p>/);
  assert.match(html, /<p class="hf-doc-option">DeepSpeed<\/p>/);
  assert.match(html, /&lt;hfoption id=&quot;Example&quot;&gt;/);
  assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(html, /&lt;\/?hfoptions?\b[^>]*(?:backend|DeepSpeed|FSDP)/);
  assert.match(markdown.render(content), /&lt;hfoptions id=&quot;backend&quot;&gt;/);
});

test('renders original and flattened alerts and preserves literal file paths', () => {
  const html = markdown.render([
    '> [!NOTE]', '> Follow the official [instructions](https://example.com).', '',
    '> [!TIP] > Check the test. > > Keep the template.', '',
    'Use `tests/models/<model_name>/test_feature_extraction_<model_name>.py`.'
  ].join('\n'));
  assert.match(html, /class="markdown-alert markdown-alert-note"/);
  assert.match(html, /class="markdown-alert markdown-alert-tip"/);
  assert.match(html, /<p>Check the test\.\nKeep the template\.<\/p>/);
  assert.doesNotMatch(html, /\[!(?:NOTE|TIP)\]|&gt; &gt;/);
  assert.match(html, /<code>tests\/models\/&lt;model_name&gt;\/test_feature_extraction_&lt;model_name&gt;\.py<\/code>/);
});

test('retains archived relative image links and renders shell commands and options in separate colours', () => {
  const sourceUrl = 'https://github.com/microsoft/graphrag/blob/ad2c4f33cbb2c4b981bab7c0be23613c339b7d13/docs/get_started.md';
  const renderer = createMarkdown(MarkdownIt, katex, highlighter);
  const html = renderer.render([
    '![CLI pipeline](img/pipeline-running.png)', '', 'Caption.</small></i></p>', '',
    '```bash', 'docker run --device=/dev/kfd', '```', '', '```cli', 'accelerate launch train.py', '```'
  ].join('\n'), { sourceUrl });
  assert.match(html, /\/docs\/img\/pipeline-running\.png"[^>]*>CLI pipeline<\/a>/);
  assert.doesNotMatch(html, /&lt;\/small&gt;/);
  assert.match(html, /<span class="hljs-built_in">docker<\/span> run <span class="hljs-meta">--device<\/span>=\/dev\/kfd/);
  assert.match(html, /<span class="hljs-built_in">accelerate<\/span> launch train\.py/);
});

test('renders emphasis adjoining CJK text and paired punctuation without changing literal code', () => {
  const content = [
    'GraphRAG 的全局搜索以**社区报告（community reports）**为证据：[3]。',
    '请读**“原始资料”**再核对，或用*（局部搜索）*补充。',
    '请读__（说明）__后再试。',
    '字面量：`以**社区报告（community reports）**为证据`。'
  ].join('\n\n');
  const html = markdown.render(content, { unwrap: true,
    citations: [{ number: 3, title: '社区报告', id: 'a' }] });
  assert.match(html, /以<strong>社区报告（community reports）<\/strong>为证据：<a[^>]*data-citation="3"/);
  assert.match(html, /请读<strong>“原始资料”<\/strong>再核对，或用<em>（局部搜索）<\/em>补充。/);
  assert.match(html, /请读<strong>（说明）<\/strong>后再试。/);
  assert.match(html, /<code>以\*\*社区报告（community reports）\*\*为证据<\/code>/);
  assert.deepEqual(markdown.references(content), [3]);
});

test('keeps the original citation intact when the model merges the requested translations', async t => {
  const original = '## Global Search\n\nUse community reports.';
  const wiki = openWiki(':memory:', { configured: true, async ask(_, input) {
    if (input.excerpts) {
      assert.deepEqual(input.excerpts, [
        { number: 1, text: '## Global Search' },
        { number: 2, text: 'Use community reports.' }
      ]);
      return { translations: ['只返回一段'] };
    }
    assert.equal(input.excerpt, original);
    return { translation: '## 全局搜索\n\n使用社区报告。' };
  } });
  t.after(() => wiki.close());
  const result = await wiki.translateCitation({ excerpt: original });
  assert.deepEqual(result, { original: [original], translations: ['## 全局搜索\n\n使用社区报告。'] });
});
