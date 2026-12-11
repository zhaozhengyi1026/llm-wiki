import { createHash } from 'node:crypto';
import { open, readdir, realpath } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path';

export const importExtensions = new Set(['.txt', '.md', '.markdown', '.pdf', '.docx', '.xlsx', '.pptx', '.csv', '.png', '.jpg', '.jpeg', '.webp']);
export const importFileLimit = 12 * 1024 * 1024;
const digest = data => createHash('sha256').update(data).digest('hex');
const replaceable = row => !row?.job_id || row.state === 'failed' || row.state === 'cancelled';

async function readFile(path, root) {
  const resolved = await realpath(path);
  const inside = relative(root, resolved);
  if (resolved !== path || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw new Error('目录条目已移动或不是普通文件。');
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > importFileLimit) throw new Error('文件必须是 12 MB 以内的普通文件。');
    const bytes = Buffer.allocUnsafe(stat.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    const after = await handle.stat();
    if (length !== stat.size || after.mtimeMs !== stat.mtimeMs || await realpath(path) !== resolved) throw new Error('文件读取时发生变化。');
    return bytes.subarray(0, length);
  } finally { await handle.close(); }
}

export function createFolderSync(db, { directory, fail }) {
  if (!directory) return null;
  db.exec(`CREATE TABLE IF NOT EXISTS folder_sources (
    root TEXT NOT NULL, path TEXT NOT NULL, checksum TEXT NOT NULL DEFAULT '', source_id TEXT REFERENCES sources(id),
    removed INTEGER NOT NULL DEFAULT 0, job_id TEXT REFERENCES import_jobs(id), PRIMARY KEY(root,path)
  )`);
  const registry = db.prepare(`SELECT f.*,j.state FROM folder_sources f LEFT JOIN import_jobs j ON j.id=f.job_id WHERE f.root=?`);

  async function scan() {
    try {
      const root = await realpath(directory);
      const rootId = digest(root);
      const tracked = new Map(registry.all(rootId).map(row => [row.path, row]));
      const changes = [];
      const pending = [];
      const warnings = [];
      const visited = new Set();
      let entries = 0;
      let totalBytes = 0;
      async function visit(parent) {
        for (const row of (await readdir(parent, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
          if (++entries > 1000) fail('扫描目录最多包含 1000 个条目。', 413);
          if (row.name.startsWith('.') || row.isSymbolicLink()) continue;
          const absolute = join(parent, row.name);
          if (row.isDirectory()) {
            if (await realpath(absolute) === absolute) await visit(absolute);
            continue;
          }
          if (!row.isFile() || !importExtensions.has(extname(row.name).toLowerCase())) continue;
          const path = relative(root, absolute).split(sep).join('/');
          visited.add(path);
          const old = tracked.get(path);
          if (old?.job_id) pending.push({ path, state: old.state });
          let bytes;
          try { bytes = await readFile(absolute, root); }
          catch {
            warnings.push({ path, reason: '无法读取、文件正在修改，或超过 12 MB。' });
            continue;
          }
          if (!bytes.length) {
            warnings.push({ path, reason: '文件为空。' });
            continue;
          }
          totalBytes += bytes.length;
          if (totalBytes > 256 * 1024 * 1024) fail('已超过单次扫描的 256 MB 上限。', 413);
          const checksum = digest(bytes);
          if (!replaceable(old)) continue;
          if (!old?.source_id || old.removed || old.checksum !== checksum || old.job_id) {
            changes.push({ path, absolute, size: bytes.length, checksum, previousJob: old?.job_id ?? null, previousState: old?.state ?? null, wasRemoved: Boolean(old?.removed),
              action: old?.source_id ? (old.removed ? 'restore' : 'update') : 'add', previous: old?.source_id ?? null });
          }
        }
      }
      await visit(root);
      for (const [path, old] of tracked) {
        if (visited.has(path)) continue;
        if (old.job_id) pending.push({ path, state: old.state });
        if (replaceable(old) && (old.source_id || old.job_id) && !old.removed) {
          changes.push({ path, size: 0, checksum: old.checksum, action: 'remove', previous: old.source_id, previousJob: old.job_id, previousState: old.state, wasRemoved: false });
        }
      }
      changes.sort((a, b) => a.path.localeCompare(b.path));
      pending.sort((a, b) => a.path.localeCompare(b.path));
      return { root, rootId, changes, pending, warnings };
    } catch (error) {
      if (error.status) throw error;
      fail('无法扫描来源目录。请检查目录权限、单份文件大小，或等待正在编辑的文件保存。', 409);
    }
  }

  const token = result => digest(JSON.stringify([result.rootId, result.changes.map(({ path, action, checksum, previous, previousJob }) =>
    [path, action, checksum, previous, previousJob]), result.pending]));
  return {
    async preview() {
      const result = await scan();
      return { configured: true, token: token(result),
        changes: result.changes.map(({ path, action, size }) => ({ path, action, size })), pending: result.pending, warnings: result.warnings };
    },
    async selection(input) {
      if (!Array.isArray(input.paths) || !input.paths.length || input.paths.length > 10 || new Set(input.paths).size !== input.paths.length) {
        fail('每批确认 1 到 10 项不同的变更。');
      }
      const result = await scan();
      if (input.token !== token(result)) fail('目录或导入队列已有更新，请重新预览。', 409);
      const changes = result.changes.filter(item => input.paths.includes(item.path));
      if (changes.length !== input.paths.length) fail('选中的变更已失效，请重新预览。', 409);
      if (changes.reduce((total, item) => total + item.size, 0) > 30 * 1024 * 1024) fail('每批文件最多 30 MB。');
      for (const item of changes) {
        if (item.action === 'remove') continue;
        try { item.bytes = await readFile(item.absolute, result.root); }
        catch { fail('文件已更新，请重新预览。', 409); }
        if (!item.bytes.length || digest(item.bytes) !== item.checksum) fail('文件为空或内容已有更新，请重新预览。', 409);
        item.name = basename(item.absolute);
        item.title = item.name.slice(0, -extname(item.name).length).slice(0, 120);
      }
      return { root: result.rootId, changes };
    }
  };
}
