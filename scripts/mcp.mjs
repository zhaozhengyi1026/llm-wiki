import { createInterface } from 'node:readline';

const base = new URL(process.env.WIKI_MCP_URL || 'http://127.0.0.1:8787');
if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(base.hostname) || base.username || base.password) throw new Error('MCP 仅连接本机工作台。');
const token = process.env.WIKI_MCP_TOKEN;
const reviewEnabled = process.env.WIKI_MCP_WRITE === '1';
const schema = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const uuid = { type: 'string', pattern: '^[a-f0-9-]{36}$' };
const tools = [
  { name: 'search_wiki', description: 'Search indexed passages in the current wiki.', inputSchema: schema({ question: { type: 'string', maxLength: 500 } }), annotations: { readOnlyHint: true } },
  { name: 'read_wiki_page', description: 'Read a wiki page by ID.', inputSchema: schema({ id: uuid }), annotations: { readOnlyHint: true } },
  { name: 'read_wiki_passage', description: 'Read a cited passage with source and position.', inputSchema: schema({ id: { type: 'string', pattern: '^[a-f0-9]{24}$' } }), annotations: { readOnlyHint: true } },
  ...(reviewEnabled ? [{ name: 'flag_wiki_page', description: 'Flag a page for human review. Records an audit entry.', inputSchema: schema({ id: uuid, reason: { type: 'string', maxLength: 2000 } }) }] : [])
];

async function api(path, data) {
  const response = await fetch(new URL(`/api/${path}`, base), { method: data ? 'POST' : 'GET', redirect: 'error',
    signal: AbortSignal.timeout(30000), headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Wiki request failed.');
  return body;
}

async function callTool(name, args) {
  if (name === 'search_wiki' && typeof args.question === 'string') return api('query', { question: args.question, strategy: 'hybrid', mode: 'local' });
  if (name === 'read_wiki_page' && /^[a-f0-9-]{36}$/.test(args.id)) return api(`pages/${args.id}`);
  if (name === 'read_wiki_passage' && /^[a-f0-9]{24}$/.test(args.id)) return api(`passages/${args.id}`);
  if (name === 'flag_wiki_page' && reviewEnabled && /^[a-f0-9-]{36}$/.test(args.id) && typeof args.reason === 'string') return api(`pages/${args.id}/review`, { status: 'pending', reason: args.reason });
  throw new Error('Unknown tool or invalid arguments.');
}

const send = value => process.stdout.write(`${JSON.stringify(value)}\n`);
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let request;
  try { request = JSON.parse(line); }
  catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }); continue; }
  if (request?.id === undefined) continue;
  const envelope = { jsonrpc: '2.0', id: request.id };
  let result;
  switch (request.method) {
    case 'initialize':
      result = { protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'llm-wiki', version: '1.0.0' } };
      break;
    case 'ping': result = {}; break;
    case 'tools/list': result = { tools }; break;
    case 'tools/call':
      try {
        const output = await callTool(request.params?.name, request.params?.arguments || {});
        result = { content: [{ type: 'text', text: JSON.stringify(output) }] };
      } catch (error) { result = { isError: true, content: [{ type: 'text', text: error.message }] }; }
      break;
    default:
      send({ ...envelope, error: { code: -32601, message: 'Method not found' } });
      continue;
  }
  send({ ...envelope, result });
}
