export function answerMarkdown(value) {
  const source = String(value ?? '').trim();
  const wrapper = source.match(/^(`{3,}|~{3,})[ \t]*(?:markdown|md)[ \t]*\r?\n([\s\S]*)\r?\n(\1)[ \t]*$/i);
  return wrapper ? wrapper[2] : source;
}

const transformersApi = new Map([
  ...['Trainer', 'Trainer.create_accelerator_and_postprocess', 'TrainingArguments', 'TrainingArguments.accelerator_config',
    'TrainingArguments.fsdp_config', 'TrainingArguments.deepspeed', 'TrainingArguments.dataloader_pin_memory']
    .map(symbol => [symbol, 'main_classes/trainer']),
  ['AutoFeatureExtractor', 'model_doc/auto'],
  ['SequenceFeatureExtractor', 'main_classes/feature_extractor']
]);
const alertLabels = { NOTE: '提示', TIP: '技巧', IMPORTANT: '重要', WARNING: '警告', CAUTION: '注意' };
const shellLanguages = new Set(['bash', 'sh', 'shell', 'zsh', 'cli', 'console']);

function transformersDocsUrl(sourceUrl) {
  const archived = sourceUrl?.match(/^https:\/\/github\.com\/huggingface\/transformers\/blob\/[a-f0-9]{40}\/docs\/source\/en\/([\w./-]+)\.mdx?$/);
  if (archived) return new URL(archived[1], 'https://huggingface.co/docs/transformers/en/');
  if (/^https:\/\/huggingface\.co\/docs\/transformers\/[\w./-]+$/.test(sourceUrl || '')) return new URL(sourceUrl);
  return null;
}

export function createMarkdown(MarkdownIt, katex, highlighter) {
  const md = new MarkdownIt({ html: false, linkify: true, breaks: false });
  const bash = highlighter?.getLanguage('bash');
  if (bash) highlighter.registerLanguage('wiki-shell', () => {
    const grammar = bash.rawDefinition();
    grammar.aliases = [];
    grammar.contains.unshift(
      { scope: 'built_in', match: /\b(?:accelerate|docker|git|graphrag|npm|pip3?|python3?|uv)(?=[ \t]|$)/ },
      { scope: 'meta', match: /(?<!\S)--?[A-Za-z][\w-]*/ }
    );
    return grammar;
  });
  const InlineState = md.inline.State;
  md.inline.State = class extends InlineState {
    scanDelims(start, canSplitWord) {
      const delimiters = super.scanDelims(start, canSplitWord);
      const marker = this.src[start];
      if (marker !== '*' && (marker !== '_' || delimiters.length < 2)) return delimiters;

      // Inline CJK prose often places emphasis directly next to a quoted or parenthesized phrase.
      const end = start + delimiters.length;
      const before = this.src.slice(Math.max(0, start - 2), start);
      const after = this.src.slice(end, Math.min(end + 2, this.posMax));
      if (/[\p{Pe}\p{Pf}]$/u.test(before) && /^\p{Script=Han}/u.test(after)) delimiters.can_close = true;
      if (/\p{Script=Han}$/u.test(before) && /^[\p{Ps}\p{Pi}]/u.test(after)) delimiters.can_open = true;
      return delimiters;
    }
  };
  const escape = md.utils.escapeHtml;
  const renderMath = (value, displayMode) => {
    if (!katex || value.length > 3000) return `<code>${escape(value)}</code>`;
    try {
      return katex.renderToString(value, { displayMode, output: 'mathml', trust: false, maxExpand: 200, maxSize: 20 });
    } catch {
      return `<code>${escape(value)}</code>`;
    }
  };

  md.block.ruler.before('html_block', 'hf_doc_option', (state, start, _end, silent) => {
    if (!state.env.transformersDocs || state.sCount[start] - state.blkIndent >= 4) return false;
    const line = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]).trimEnd();
    const opening = line.match(/^<hf(options|option)\s+id=["']([\w -]+)["']>$/);
    if (!opening && !/^<\/hfoptions?>$/.test(line)) return false;
    if (silent) return true;
    if (opening?.[1] === 'option') state.push('hf_doc_option', '', 0).content = opening[2];
    state.line = start + 1;
    return true;
  }, { alt: ['paragraph'] });
  md.renderer.rules.hf_doc_option = (tokens, index) =>
    `<p class="hf-doc-option">${escape(tokens[index].content)}</p>\n`;

  md.core.ruler.after('block', 'wiki_alert', ({ tokens }) => {
    for (let index = 0; index < tokens.length - 3; index++) {
      const [quote, paragraph, inline] = tokens.slice(index, index + 3);
      if (quote.type !== 'blockquote_open' || paragraph.type !== 'paragraph_open' || inline.type !== 'inline') continue;
      const match = inline.content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+>[ \t]*|[ \t]*(?:\n|$))/i);
      if (!match) continue;
      quote.meta = match[1].toUpperCase();
      inline.content = inline.content.slice(match[0].length);
      if (match[0].includes('>')) inline.content = inline.content.replace(/[ \t]+>[ \t]+>[ \t]+/g, '\n');
      if (!inline.content) tokens.splice(index + 1, 3);
    }
  });
  md.renderer.rules.blockquote_open = (tokens, index) => {
    const kind = tokens[index].meta;
    return kind ? `<blockquote class="markdown-alert markdown-alert-${kind.toLowerCase()}"><div class="markdown-alert-title">${alertLabels[kind]}</div>\n`
      : '<blockquote>\n';
  };

  md.inline.ruler.before('html_inline', 'archived_caption_end', state => {
    if (!state.env.sourceUrl?.startsWith('https://github.com/microsoft/graphrag/blob/')) return false;
    const match = state.src.slice(state.pos, state.posMax).match(/^<\/small><\/i><\/p>(?=\s*$)/);
    if (!match) return false;
    state.pos += match[0].length;
    return true;
  });

  md.inline.ruler.before('link', 'hf_doc_reference', (state, silent) => {
    if (!state.env.transformersDocs || state.linkLevel) return false;
    const match = state.src.slice(state.pos, state.posMax).match(/^\[`(~?)([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*(?:#[A-Za-z_]\w*)?)`\](?![\[(])/);
    if (!match) return false;
    if (!silent) {
      const token = state.push('hf_doc_reference', '', 0);
      const name = match[2].replace('#', '.');
      token.content = match[1] ? name.split('.').at(-1) : name;
      token.meta = name.replace(/^transformers\./, '');
    }
    state.pos += match[0].length;
    return true;
  });
  md.renderer.rules.hf_doc_reference = (tokens, index, _options, env) => {
    const { content, meta } = tokens[index];
    const label = `<code>${escape(content)}</code>`;
    const page = transformersApi.get(meta);
    if (!page) return label;
    const docs = env.transformersDocs.pathname.match(/^\/docs\/transformers\/(?:((?:v\d[\w.-]*|main))\/)?/);
    const base = `https://huggingface.co/docs/transformers/${docs?.[1] ? docs[1] + '/' : ''}en/`;
    return `<a href="${base}${page}#transformers.${meta}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  };

  md.inline.ruler.before('link', 'wiki_reference', (state, silent) => {
    const match = state.src.slice(state.pos, state.posMax).match(
      /^(?:\[\[([^\]\n]+)\]\]|\[(\d+(?:\s*[,，、]\s*\d+)*)\](?!\())/
    );
    if (!match || state.linkLevel) return false;
    const env = state.env;
    if (match[1]) {
      const href = env.resolvePage?.(match[1]);
      if (href && !silent) {
        const token = state.push('wiki_internal', '', 0);
        token.content = match[1];
        token.meta = href;
      }
      if (href) {
        state.pos += match[0].length;
        return true;
      }
      return false;
    }
    const numbers = match[2].split(/\s*[,，、]\s*/).map(Number);
    if (!env.citationIds && !numbers.some(number => env.citations?.has(number))) return false;
    if (!silent) {
      for (const number of numbers) {
        env.citationIds?.add(number);
        const token = state.push('wiki_citation', '', 0);
        token.meta = { number, reference: env.citations?.get(number) };
      }
    }
    state.pos += match[0].length;
    return true;
  });
  md.renderer.rules.wiki_internal = (tokens, index) => {
    const token = tokens[index];
    return `<a href="${escape(token.meta)}">${escape(token.content)}</a>`;
  };
  md.renderer.rules.wiki_citation = (tokens, index) => {
    const { number, reference } = tokens[index].meta;
    if (!reference) return `[${number}]`;
    const passage = reference.passage?.id || reference.passageId;
    const href = /^#reference-\d+$/.test(reference.anchor || '') ? reference.anchor :
      passage ? `#passage/${encodeURIComponent(passage)}` : `#source/${encodeURIComponent(reference.id)}`;
    return `<a class="citation-marker" data-citation="${number}" href="${href}" aria-label="引用 ${number}：${escape(String(reference.title))}">[${number}]</a>`;
  };
  md.inline.ruler.before('escape', 'wiki_math', (state, silent) => {
    const match = state.src.slice(state.pos, state.posMax).match(/^(?:\\\((.+?)\\\)|\$\$([^$\n]+?)\$\$|\$(?![\s$])([^$\n]+?(?<!\s))\$(?!\d))/);
    if (!match) return false;
    if (!silent) {
      const token = state.push('wiki_math', '', 0);
      token.content = match[1] ?? match[2] ?? match[3];
      token.meta = Boolean(match[2]);
    }
    state.pos += match[0].length;
    return true;
  });
  md.block.ruler.before('fence', 'wiki_math_block', (state, start, end, silent) => {
    if (state.sCount[start] - state.blkIndent >= 4) return false;
    const line = index => state.src.slice(state.bMarks[index] + state.tShift[index], state.eMarks[index]);
    const first = line(start);
    const left = first.startsWith('$$') ? '$$' : first.startsWith('\\[') ? '\\[' : '';
    if (!left) return false;
    const right = left === '$$' ? '$$' : '\\]';
    let current = start;
    const content = [];
    let text = first.slice(left.length);
    while (!text.trimEnd().endsWith(right)) {
      content.push(text);
      if (++current >= end) return false;
      text = line(current);
    }
    if (silent) return true;
    content.push(text.trimEnd().slice(0, -right.length));
    const token = state.push('wiki_math', '', 0);
    token.block = true;
    token.map = [start, current + 1];
    token.content = content.join('\n').trim();
    token.meta = true;
    state.line = current + 1;
    return true;
  }, { alt: ['paragraph', 'blockquote', 'list'] });
  md.renderer.rules.wiki_math = (tokens, index) => {
    const token = tokens[index];
    const html = renderMath(token.content, token.meta);
    return token.meta ? `<div class="math-display">${html}</div>` : html;
  };

  const renderToken = md.renderer.renderToken.bind(md.renderer);
  const sourceLink = (href, env) => {
    const base = env.transformersDocs ?? env.sourceUrl;
    if (!href || !base || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) return href;
    if (!env.transformersDocs && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\/[a-f0-9]{40}\//.test(base)) return href;
    const destination = URL.parse(href, base);
    return destination?.origin === new URL(base).origin ? destination.href : href;
  };
  md.renderer.rules.link_open = (tokens, index, options, env) => {
    const token = tokens[index];
    const href = sourceLink(token.attrGet('href') || '', env);
    if (/^https?:\/\//i.test(href)) {
      token.attrSet('href', href);
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer');
    }
    return renderToken(tokens, index, options);
  };
  md.renderer.rules.image = (tokens, index, _options, env) => {
    const token = tokens[index];
    const url = sourceLink(token.attrGet('src') || '', env);
    const alt = token.content || '查看原图';
    if (!/^https?:\/\//i.test(url)) return escape(alt);
    return `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(alt)}</a>`;
  };
  md.renderer.rules.table_open = () => '<div class="markdown-table" tabindex="0" role="region" aria-label="表格"><table>';
  md.renderer.rules.table_close = () => '</table></div>\n';
  for (const tag of ['th_open', 'td_open']) md.renderer.rules[tag] = (tokens, index, options) => {
    const token = tokens[index];
    const attribute = token.attrIndex('style');
    if (attribute >= 0) {
      const align = token.attrs[attribute][1].match(/^text-align:(left|center|right)$/)?.[1];
      token.attrs.splice(attribute, 1);
      if (align) token.attrSet('data-align', align);
    }
    return renderToken(tokens, index, options);
  };
  md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, index, _, env) => {
    const token = tokens[index];
    const type = token.info.trim().split(/\s+/)[0];
    const language = /^[a-z0-9_+#.-]{1,32}$/i.test(type) ? type.toLowerCase() : '';
    const syntax = bash && shellLanguages.has(language) ? 'wiki-shell' : language;
    const highlighted = syntax && highlighter?.getLanguage(syntax)
      ? highlighter.highlight(token.content, { language: syntax, ignoreIllegals: true }).value : null;
    const classes = [highlighted !== null ? 'hljs' : '', language ? `language-${language}` : ''].filter(Boolean).join(' ');
    const className = classes ? ` class="${escape(classes)}"` : '';
    const diagram = language === 'mermaid' && /^https:\/\//i.test(env.sourceUrl || '');
    const title = diagram ? `<a href="${escape(env.sourceUrl)}" target="_blank" rel="noopener noreferrer">在原文查看完整图表</a>`
      : escape(type || '代码');
    return `<div class="code-block"><div class="code-toolbar"><span>${title}</span>${env.copyCode ? '<button type="button" data-action="copy-code">复制代码</button>' : ''}</div><pre><code${className}>${highlighted ?? escape(token.content)}</code></pre></div>\n`;
  };

  const referencesIn = text => {
    const references = new Set();
    md.parse(text, { citationIds: references });
    return [...references];
  };
  return {
    restoreExcerptFence(source, start, excerpt) {
      const before = source.slice(0, start);
      if (!/^ {0,3}(?:`{3,}|~{3,})/m.test(before)) return excerpt;
      const line = (before.match(/\r\n?|\n/g) || []).length;
      const fence = md.parse(source, {}).find(token => token.type === 'fence' && token.level === 0 && token.map[0] < line && line < token.map[1]);
      if (!fence) return excerpt;
      const indentation = before.match(/[^\r\n]*$/)[0];
      const closing = new RegExp(`^[ \\t]{0,3}${fence.markup[0]}{${fence.markup.length},}[ \\t]*(?:\\r\\n?|\\n|$)`);
      if (line === fence.map[1] - 1 && closing.test(indentation + excerpt)) return (indentation + excerpt).replace(closing, '');
      return `${fence.markup}${fence.info.trim()}\n${/^\s*$/.test(indentation) ? indentation : ''}${excerpt}`;
    },
    render(value, { citations = [], resolvePage, unwrap = false, copyCode = true, sourceUrl } = {}) {
      if (!value) return '';
      const clean = (unwrap ? answerMarkdown(value) : value).replace(
        /^<!-- wiki-region (?:body|column|table|figure|formula) [-\d. ]+ -->\r?\n/gm, ''
      );
      if (!clean) return '';
      const numbered = new Map(citations.map(reference => [reference.number ?? Number(reference.body?.match(/^\[(\d+)\]$/)?.[1]), reference]));
      return md.render(clean, { citations: numbered, resolvePage, copyCode, sourceUrl, transformersDocs: transformersDocsUrl(sourceUrl) });
    },
    references(text) {
      return referencesIn(answerMarkdown(text));
    },
    blocks(text) {
      const lines = text.split(/\r?\n/);
      return md.parse(text, {}).filter(token => token.level === 0 && token.map)
        .map(token => lines.slice(...token.map).join('\n'));
    },
    verificationUnits(text) {
      const lines = text.split('\n');
      const units = [];
      for (const token of md.parse(text, {}).filter(token => token.level === 0 && token.map)) {
        const raw = lines.slice(...token.map);
        if (token.type === 'paragraph_open') {
          units.push(...raw.filter(line => line.trim()));
        } else if (token.type === 'fence' && units.length && referencesIn(units.at(-1)).length) {
          units[units.length - 1] += '\n\n' + raw.join('\n');
        } else {
          units.push(raw.join('\n'));
        }
      }
      return units;
    }
  };
}
