import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const digest = value => createHash('sha256').update(value).digest('hex');
const start = '<!-- WIKI BODY START -->';
const end = '<!-- WIKI BODY END -->';
const pageLimit = 200000;
const metadataLimit = 32 * 1024 * 1024;
const checkSize = (size, limit, label) => {
  if (size > limit) throw new Error(`${label}过大。`);
};
const read = (path, limit = pageLimit, label = 'Markdown 文件') => {
  if (!existsSync(path)) return null;
  const file = lstatSync(path);
  if (!file.isFile()) throw new Error(`${label}必须是普通文件。`);
  checkSize(file.size, limit, label);
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
};

function parseManifest(value) {
  const records = JSON.parse(value);
  if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('同步清单格式无效。');
  return records;
}

function manifestContent(records) {
  const value = JSON.stringify(records);
  checkSize(Buffer.byteLength(value), metadataLimit, '同步清单');
  parseManifest(value);
  return value;
}
function replace(path, value) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, value, { flag: 'wx' });
    renameSync(temporary, path);
  } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}

export function createVault(directory, { snapshot, page, review, fail }) {
  if (!directory) return null;
  const root = resolve(directory);
  mkdirSync(root, { recursive: true });
  const manifest = join(root, '.wiki-sync.json');
  const journal = join(root, '.wiki-publish.json');
  const indexPath = join(root, 'Wiki 索引.md');
  // A crash can leave a prefix of the batch installed. Adopt only exact matches.
  function latest() {
    const records = parseManifest(read(manifest, metadataLimit, '同步清单') || '{}');
    const interrupted = read(journal, metadataLimit, '发布记录');
    if (interrupted === null) return records;
    for (const [id, expected] of Object.entries(parseManifest(interrupted))) {
      if (id === 'index') {
        const index = read(indexPath, metadataLimit, 'Wiki 索引');
        if (index !== null && digest(index) === expected) records.index = expected;
      } else if (/^[a-f0-9-]{36}$/.test(id)) {
        const file = read(fileFor(id));
        if (file !== null && digest(file) === expected?.file) records[id] = expected;
      }
    }
    replace(manifest, manifestContent(records));
    unlinkSync(journal);
    return records;
  }
  const fileFor = id => join(root, id + '.md');
  const normalize = value => value.replace(/\r\n/g, '\n');
  const markdown = item => `# ${item.title.replace(/[\r\n]/g, ' ')}\n\n${start}\n${normalize(item.body)}\n${end}\n`;
  function change(item, baseline, file = read(fileFor(item.id))) {
    if (file === null || digest(file) === baseline?.file) return null;
    if (!baseline) return { status: 'unmanaged' };
    const revised = file.match(/^# [^\n]*\n\n<!-- WIKI BODY START -->\n([\s\S]*)\n<!-- WIKI BODY END -->\n?$/);
    if (!revised || revised[1].length > 16000) return { status: 'invalid' };
    if (digest(normalize(item.body)) !== baseline.body) return { status: 'conflict' };
    return { status: 'ready', body: revised[1], current: item.body, token: digest(file) };
  }
  function scan() {
    const records = latest();
    return snapshot().pages.flatMap(item => {
      const result = change(page(item.id), records[item.id]);
      return result ? [{ id: item.id, title: item.title, ...result }] : [];
    });
  }
  function publish() {
    const records = latest();
    const writes = [];
    const changes = [];
    const index = ['# llm-wiki', ''];
    for (const item of snapshot().pages) {
      index.push(`- [${item.title.replace(/[\[\]\r\n]/g, ' ')}](${item.id}.md)`);
      const current = page(item.id);
      const path = fileFor(item.id);
      const existing = read(path);
      const edit = change(current, records[item.id], existing);
      if (edit) {
        changes.push({ id: item.id, title: item.title, ...edit });
        continue;
      }
      const content = markdown(current);
      checkSize(Buffer.byteLength(content), pageLimit, 'Markdown 文件');
      if (existing !== content) writes.push({ path, content, existing });
      records[item.id] = { body: digest(normalize(current.body)), file: digest(content) };
    }
    const existing = read(indexPath, metadataLimit, 'Wiki 索引');
    let indexContent;
    if (existing === null || records.index === digest(existing)) {
      indexContent = index.join('\n') + '\n';
      checkSize(Buffer.byteLength(indexContent), metadataLimit, 'Wiki 索引');
      records.index = digest(indexContent);
    }
    const content = manifestContent(records);
    const written = writes.length;
    if (indexContent !== undefined && indexContent !== existing) {
      writes.push({ path: indexPath, content: indexContent, existing });
    }
    if (writes.length) {
      replace(journal, content);
      for (const file of writes) {
        const current = file.path === indexPath ? read(indexPath, metadataLimit, 'Wiki 索引') : read(file.path);
        if (current !== file.existing) fail('发布期间文件已变化，请重新检查目录。', 409);
        replace(file.path, file.content);
      }
    }
    replace(manifest, content);
    if (writes.length) unlinkSync(journal);
    return { directory: root, written, changes };
  }
  function apply(id, token) {
    if (!/^[a-f0-9-]{36}$/.test(id)) fail('知识页编号无效。');
    const records = latest();
    const edit = change(page(id), records[id]);
    if (edit?.status !== 'ready' || token !== edit.token) fail('Markdown 或知识页已变化，请刷新并重新核对。', 409);
    const updated = review(id, { body: edit.body, status: 'approved', reason: '从本地 Markdown 审阅后同步' });
    records[id] = { body: digest(normalize(updated.body)), file: token };
    replace(manifest, manifestContent(records));
    return updated;
  }
  return { directory: root, scan, publish, apply };
}
