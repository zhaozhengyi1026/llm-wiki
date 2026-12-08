import { WikiError } from './wiki.js';

export function makeModel(env = process.env) {
  const base = env.WIKI_LLM_BASE_URL?.trim();
  const name = env.WIKI_LLM_MODEL?.trim();
  const key = env.WIKI_LLM_API_KEY?.trim();
  const configured = Boolean(base && name);
  return {
    configured,
    name: configured ? name : '',
    async ask(system, input) {
      if (!configured) throw new WikiError('请先在 .env 配置模型地址和名称，然后重启工作台。', 503);
      let response;
      try {
        const url = new URL(`${base.replace(/\/+$/, '')}/chat/completions`);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
        response = await fetch(url, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(90000),
          headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
          body: JSON.stringify({ model: name, messages: [
            { role: 'system', content: system },
            { role: 'user', content: JSON.stringify(input) }
          ] })
        });
      } catch {
        throw new WikiError('无法连接模型，或模型响应超时。请检查接口地址并重试。', 502);
      }
      if (!response.ok) throw new WikiError(`模型接口返回 HTTP ${response.status}。请检查配置或稍后重试。`, 502);
      try {
        const data = await response.json();
        const content = data.choices[0].message.content.trim();
        const result = JSON.parse(content.replace(/^```(?:json)?\s*\n([\s\S]+?)\n```$/i, '$1'));
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
        return result;
      } catch {
        throw new WikiError('模型没有返回可解析的 JSON，请重试或更换模型。', 502);
      }
    }
  };
}
