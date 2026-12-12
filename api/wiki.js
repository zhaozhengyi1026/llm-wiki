import { createHash } from 'node:crypto';
import { createWikiServer } from '../server.js';
import { openWiki, WikiError } from '../src/wiki.js';

// Every serverless instance must resolve the same public citation links.
function contentId(key) {
  const hash = createHash('sha256').update(key).digest('hex');
  return [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
}
const wiki = openWiki(':memory:', { configured: false }, undefined, { contentId });
wiki.seed();
const demo = {
  ...wiki,
  snapshot: () => ({ ...wiki.snapshot(), demo: true }),
  conversations: {
    list: () => [],
    answer: (_owner, input, query, progress) => query({
      question: input.question, asOf: input.asOf, strategy: input.strategy,
      mode: 'local', measurement: true
    }, progress)
  }
};
const access = {
  authorize(request, permission) {
    const path = new URL(request.url, 'https://localhost').pathname;
    const query = request.method === 'POST' && ['/api/query', '/api/query/stream'].includes(path);
    if (permission !== 'read' || (!query && request.method !== 'GET') ||
        path.startsWith('/api/conversations/') || path === '/api/export') {
      throw new WikiError('公开演示仅支持浏览和检索。', 403);
    }
    return { wiki: demo, role: 'viewer' };
  }
};
const server = createWikiServer(null, access);
export default function handler(request, response) {
  const origin = request.headers.origin;
  if (origin && origin !== 'https://' + request.headers.host) {
    response.writeHead(403);
    return response.end();
  }
  request.headers.host = 'localhost';
  delete request.headers.origin;
  const url = new URL(request.url, 'https://localhost');
  const route = url.searchParams.get('route');
  if (route) {
    url.searchParams.delete('route');
    request.url = '/' + route + url.search;
  }
  if (new URL(request.url, 'https://localhost').pathname === '/api/session') {
    response.writeHead(403);
    return response.end();
  }
  server.emit('request', request, response);
}
