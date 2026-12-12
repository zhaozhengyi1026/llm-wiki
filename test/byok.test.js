import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, publicEncrypt, createCipheriv } from 'node:crypto';
import { createByok, requestModel } from '../src/byok.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const path = '/api/model/check';
const config = { base: 'https://example.invalid/v1', name: 'test-model', key: 'dummy-key' };
function seal(overrides = {}) {
  const secret = randomBytes(32);
  const wrapped = publicEncrypt({ key: publicKey, oaepHash: 'sha256' }, secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(Buffer.from(path));
  const data = cipher.update(JSON.stringify({ issued: Date.now(), ...config, ...overrides }));
  return [wrapped, iv, Buffer.concat([data, cipher.final(), cipher.getAuthTag()])]
    .map(part => part.toString('base64')).join('.');
}
const service = createByok(privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  async (url, options) => {
    assert.equal(url.href, config.base + '/chat/completions');
    const name = JSON.parse(options.body).model;
    assert.equal(options.headers.authorization, 'Bearer ' + name + '-secret');
    const content = JSON.stringify({ answer: name === 'echo' ? 'echo-secret' : name });
    return { ok: true, json: () => ({ choices: [{ message: { content } }] }) };
  });

test('BYOK rejects invalid, expired and misdirected configurations', () => {
  assert.equal(service.publicKey.d, undefined);
  for (const value of ['invalid', seal({ issued: 0 }), seal({ base: 'https://127.0.0.1' }),
    seal({ base: 'http://example.invalid' }), seal({ base: 'https://example.invalid/?key=x' })]) {
    assert.throws(() => service.run(value, path, () => {}), /加密配置/);
  }
  assert.throws(() => service.run(seal(), '/api/query', () => {}), /加密配置/);
});

test('BYOK isolates concurrent requests and blocks key echoes', async () => {
  const run = name => service.run(seal({ name, key: name + '-secret' }), path, async () => {
    await Promise.resolve();
    return requestModel.ask('test', {});
  });
  assert.deepEqual(await Promise.all(['alpha', 'beta'].map(run)), [{ answer: 'alpha' }, { answer: 'beta' }]);
  await assert.rejects(run('echo'), /敏感内容/);
  assert.equal(requestModel.configured, false);
});
