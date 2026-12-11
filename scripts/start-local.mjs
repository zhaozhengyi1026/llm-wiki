import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const model = 'paraphrase-multilingual-MiniLM-L12-v2';
const env = { ...process.env };
const children = new Set();
let stopping = false;
let serviceFailure;

function stop() {
  stopping = true;
  for (const child of children) child.kill();
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);

function launch(name, command, args, childEnv) {
  const child = spawn(command, args, { cwd: root, env: childEnv, stdio: 'inherit', windowsHide: true });
  children.add(child);
  child.once('error', error => {
    serviceFailure = new Error(`${name} 启动失败（${error.code || error.name}）。`);
    process.exitCode = 1;
    stop();
  });
  child.once('exit', (code, signal) => {
    children.delete(child);
    if (stopping) return;
    serviceFailure = new Error(`${name} 已退出（${code ?? signal}）。`);
    console.error(serviceFailure.message);
    process.exitCode = 1;
    stop();
  });
}

function portOpen(port) {
  return new Promise(resolve => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const finish = open => { socket.destroy(); resolve(open); };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(500, () => finish(false));
  });
}

async function waitFor(name, probe, timeout) {
  const deadline = Date.now() + timeout;
  while (!stopping && Date.now() < deadline) {
    if (await probe().catch(() => false)) return;
    await delay(350);
  }
  if (serviceFailure) throw serviceFailure;
  if (!stopping) throw new Error(`${name}未通过启动检查。`);
}

async function start() {
  const port = Number(env.PORT || 8787);
  const embedding = new URL(env.WIKI_EMBEDDING_BASE_URL || 'http://127.0.0.1:8789/v1');
  const embedPort = Number(embedding.port || 80);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === embedPort) {
    throw new Error('工作台和向量服务需要两个不同的有效端口。');
  }
  if (embedding.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(embedding.hostname) ||
      embedding.pathname.replace(/\/$/, '') !== '/v1' || embedding.username || embedding.password ||
      embedding.search || embedding.hash || (env.WIKI_EMBEDDING_MODEL && env.WIKI_EMBEDDING_MODEL !== model)) {
    throw new Error('start:local 需要本机 MiniLM 的 HTTP /v1 地址和对应模型名。');
  }
  env.WIKI_EMBEDDING_BASE_URL = `http://127.0.0.1:${embedPort}/v1`;
  env.WIKI_EMBEDDING_MODEL = model;
  const directory = env.WIKI_MINILM_DIRECTORY || join(root, 'data', 'minilm');
  const [wikiInUse, embeddingsInUse] = await Promise.all([portOpen(port), portOpen(embedPort)]);
  if (wikiInUse) throw new Error(`工作台端口 ${port} 已被占用。请关闭旧工作台，或为新版配置其他端口。`);
  if (!embeddingsInUse) {
    if (!['tokenizer.json', 'onnx/model_quantized.onnx'].every(file => existsSync(join(directory, file)))) {
      throw new Error('缺少 MiniLM 模型文件。请按照 docs/EVALUATION.md 的复现章节下载模型。');
    }
    launch('MiniLM', env.WIKI_PYTHON || 'python',
      [join(root, 'evaluation', 'embedding_server.py'), '--directory', directory, '--port', String(embedPort)], env);
  }
  await waitFor('MiniLM 向量服务', async () => {
    const response = await fetch(env.WIKI_EMBEDDING_BASE_URL + '/embeddings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: ['本地向量服务启动检查'] }),
      signal: AbortSignal.timeout(2200)
    });
    if (!response.ok) return false;
    const payload = await response.json();
    const vector = payload.data?.[0]?.embedding;
    return payload.model === model && Array.isArray(vector) && vector.length === 384 &&
      vector.every(Number.isFinite) && vector.some(value => value !== 0);
  }, embeddingsInUse ? 4000 : 45000);
  if (stopping) return;
  const address = `http://127.0.0.1:${port}`;
  const options = process.argv.slice(2);
  launch('Wiki 工作台', process.execPath, [join(root, 'server.js'), ...options.filter(option => option !== '--open')], env);
  await waitFor('Wiki 工作台', async () => {
    const response = await fetch(address + '/api/health', { signal: AbortSignal.timeout(2200) });
    if (!response.ok) return false;
    const status = await response.json();
    return status.ready === true && status.embeddingConfigured === true;
  }, 60000);
  if (!stopping) {
    console.log(`工作台和 384 维向量生成均已通过检查 · ${address}/`);
    if (options.includes('--open') && process.platform === 'win32') {
      const browser = spawn('explorer.exe', [address + '/'], { stdio: 'ignore', windowsHide: true, detached: true });
      browser.on('error', () => console.warn('请在浏览器打开上方地址。'));
      browser.unref();
    }
  }
}

start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
  stop();
});
