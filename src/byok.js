import { AsyncLocalStorage } from 'node:async_hooks';
import { createPrivateKey, createPublicKey, privateDecrypt, createDecipheriv } from 'node:crypto';
import { request } from 'node:https';
import { publicLookup, webAddress } from './imports.js';
import { makeModel } from './model.js';
import { WikiError } from './wiki.js';

const context = new AsyncLocalStorage();
export const requestModel = {
  get configured() { return Boolean(context.getStore()); },
  name: '自选模型',
  ask(...args) {
    const current = context.getStore();
    if (!current) throw new WikiError('请先配置模型。', 400);
    return current.ask(...args);
  }
};

// Resolve and connect in one step. Never follow redirects with a user's credentials.
function providerRequest(url, options) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: 'POST', agent: false, lookup: publicLookup, headers: options.headers,
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(45000)])
    }, response => {
      const status = response.statusCode;
      response.on('error', reject);
      if (status !== 200) {
        response.destroy();
        resolve({ ok: false, status });
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) response.destroy(new Error('模型响应过大'));
        else chunks.push(chunk);
      });
      response.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve({ ok: true, json: () => JSON.parse(body) });
      });
    });
    req.on('error', reject);
    req.end(options.body);
  });
}

export function createByok(encoded, transport = providerRequest) {
  const privateKey = createPrivateKey({ key: Buffer.from(encoded.trim(), 'base64'), type: 'pkcs8', format: 'der' });
  const publicKey = createPublicKey(privateKey).export({ format: 'jwk' });
  function run(envelope, path, work) {
    let model;
    try {
      if (typeof envelope !== 'string' || envelope.length > 6000) throw new Error();
      const [wrapped, iv, ciphertext] = envelope.split('.').map(value => Buffer.from(value, 'base64'));
      if (envelope.split('.').length !== 3 || iv.length !== 12 || ciphertext.length < 17) throw new Error();
      const secret = privateDecrypt({ key: privateKey, oaepHash: 'sha256' }, wrapped);
      const decrypt = createDecipheriv('aes-256-gcm', secret, iv);
      secret.fill(0);
      decrypt.setAuthTag(ciphertext.subarray(-16));
      decrypt.setAAD(Buffer.from(path));
      const clear = Buffer.concat([decrypt.update(ciphertext.subarray(0, -16)), decrypt.final()]);
      let config;
      try { config = JSON.parse(clear.toString()); } finally { clear.fill(0); }
      const { base, name, key, issued } = config;
      const url = webAddress(base);
      if (!Number.isSafeInteger(issued) || Math.abs(Date.now() - issued) > 120000 ||
          url.search || base.includes('#') || base.length > 800 ||
          !/^[\x21-\x7e]{1,2048}$/.test(key) || typeof key !== 'string' ||
          typeof name !== 'string' || !name.trim() || name.length > 160) throw new Error();
      const client = makeModel({ WIKI_LLM_BASE_URL: url.href, WIKI_LLM_MODEL: name, WIKI_LLM_API_KEY: key }, undefined, transport);
      model = { async ask(...args) {
        const result = await client.ask(...args);
        if (JSON.stringify(result).includes(JSON.stringify(key).slice(1, -1))) throw new WikiError('模型响应包含敏感内容，已拦截。', 502);
        return result;
      } };
    } catch {
      throw new WikiError('加密配置无效或已过期，请检查时间、HTTPS 地址并重新配置。', 400);
    }
    return context.run(model, work);
  }
  return { publicKey, run };
}
