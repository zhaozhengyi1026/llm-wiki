import { createServer } from 'node:http';
import { chmodSync, lstatSync, unlinkSync } from 'node:fs';
import { isolatedExtraction } from '../src/imports.js';
import { importFileLimit } from '../src/folder-sync.js';

const socket = process.argv[2];
if (!socket) throw new Error('需要配置文档解析器套接字。');
if (process.platform !== 'win32') {
  const existing = lstatSync(socket, { throwIfNoEntry: false });
  if (existing?.isSocket()) unlinkSync(socket);
}

let active = 0;
const server = createServer({ maxHeaderSize: 4096, requestTimeout: 15000, headersTimeout: 5000 }, async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/parse') return response.writeHead(404).end();
  const size = Number(request.headers['content-length']);
  if (!Number.isSafeInteger(size) || size <= 0 || size > importFileLimit) return response.writeHead(413).end();
  if (active >= 2) return response.writeHead(429).end('隔离解析器繁忙，请稍后重试。');
  active++;
  const controller = new AbortController();
  response.once('close', () => { if (!response.writableFinished) controller.abort(); });
  try {
    const input = JSON.parse(request.headers['x-wiki-parser']);
    const buffer = Buffer.alloc(size);
    let offset = 0;
    for await (const chunk of request) {
      if (offset + chunk.length > size) throw new Error('文档长度无效。');
      offset += chunk.copy(buffer, offset);
    }
    if (offset !== size) throw new Error('文档长度无效。');
    const output = await isolatedExtraction(input, buffer, controller.signal);
    if (!response.destroyed) response.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(output);
  } catch {
    if (!response.destroyed) response.writeHead(422).end('无法解析此文档，请核对格式或缩小文件后重试。');
  } finally {
    active--;
  }
});
server.listen(socket, () => {
  if (process.platform !== 'win32') chmodSync(socket, 0o666);
});
