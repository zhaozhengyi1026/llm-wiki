import { WikiError } from './wiki.js';
import { modelSignal, upstreamSignal } from './model-budget.js';

function nonnegative(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function billablePrice(usage, rates) {
  const billed = nonnegative(usage?.cost);
  if (billed !== undefined && /^[A-Z]{3}$/.test(usage?.currency || '')) {
    return { amount: billed, currency: usage.currency, estimated: false };
  }
  const prompt = nonnegative(usage?.prompt_tokens);
  const output = nonnegative(usage?.completion_tokens);
  if (!rates || prompt === undefined || output === undefined) return undefined;
  const cached = rates.cached === undefined ? 0 :
    nonnegative(usage?.prompt_tokens_details?.cached_tokens ?? usage?.prompt_cache_hit_tokens);
  if (cached === undefined || cached > prompt) return undefined;
  const amount = ((prompt - cached) * rates.input + cached * (rates.cached ?? rates.input) + output * rates.output) / 1_000_000;
  return Number.isFinite(amount) ? { amount, currency: rates.currency, estimated: true } : undefined;
}

export function makeModel(env = process.env, observeUsage, transport = fetch) {
  const base = env.WIKI_LLM_BASE_URL?.trim();
  const name = env.WIKI_LLM_MODEL?.trim();
  const key = env.WIKI_LLM_API_KEY?.trim();
  const configured = Boolean(base && name);
  const currency = env.WIKI_LLM_BILLING_CURRENCY?.trim().toUpperCase();
  const input = nonnegative(env.WIKI_LLM_PRICE_INPUT_PER_MILLION);
  const output = nonnegative(env.WIKI_LLM_PRICE_OUTPUT_PER_MILLION);
  const cached = nonnegative(env.WIKI_LLM_PRICE_CACHED_INPUT_PER_MILLION);
  const rates = /^[A-Z]{3}$/.test(currency || '') && input !== undefined && output !== undefined ?
    { currency, input, output, cached } : undefined;
  return {
    configured,
    name: configured ? name : '',
    async ask(system, input, onUsage) {
      if (!configured) throw new WikiError('请先在 .env 配置模型地址和名称，然后重启工作台。', 503);
      let response;
      const signal = upstreamSignal(90000);
      try {
        const url = new URL(`${base.replace(/\/+$/, '')}/chat/completions`);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
        response = await transport(url, {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
          body: JSON.stringify({ model: name, messages: [
            { role: 'system', content: system },
            { role: 'user', content: JSON.stringify(input) }
          ] })
        });
      } catch {
        modelSignal()?.throwIfAborted();
        throw new WikiError('无法连接模型，或模型响应超时。请检查接口地址并重试。', 502);
      }
      if (!response.ok) throw new WikiError(`模型接口返回 HTTP ${response.status}。请检查配置或稍后重试。`, 502);
      try {
        const data = await response.json();
        observeUsage?.(data.usage);
        onUsage?.(data.usage, billablePrice(data.usage, rates));
        const content = data.choices[0].message.content.trim();
        const result = JSON.parse(content.replace(/^```(?:json)?\s*\n([\s\S]+?)\n```$/i, '$1'));
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
        return result;
      } catch {
        modelSignal()?.throwIfAborted();
        throw new WikiError('模型没有返回可解析的 JSON，请重试或更换模型。', 502, 'MODEL_JSON');
      }
    }
  };
}

export function makeEmbeddings(env = process.env) {
  const base = env.WIKI_EMBEDDING_BASE_URL?.trim();
  const name = env.WIKI_EMBEDDING_MODEL?.trim();
  const key = env.WIKI_EMBEDDING_API_KEY?.trim();
  return {
    configured: Boolean(base && name), name,
    async embed(input) {
      let response;
      const signal = upstreamSignal(45000);
      try {
        const url = new URL(`${base.replace(/\/+$/, '')}/embeddings`);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
        response = await fetch(url, {
          method: 'POST', redirect: 'error', signal,
          headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
          body: JSON.stringify({ model: name, input })
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()).data;
        if (!Array.isArray(data) || data.length !== input.length) throw new Error();
        const vectors = data.sort((a, b) => a.index - b.index).map((item, index) => {
          if (item.index !== index) throw new Error();
          return item.embedding;
        });
        if (!vectors.every(vector => Array.isArray(vector) && vector.length > 0 && vector.length <= 8192 && vector.length === vectors[0].length && vector.every(Number.isFinite))) throw new Error();
        return vectors;
      } catch {
        modelSignal()?.throwIfAborted();
        throw new WikiError('向量模型无法使用，请检查接口、模型名称或响应格式。', 502);
      }
    }
  };
}
