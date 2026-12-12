import { randomUUID } from 'node:crypto';

const states = new Set(['active', 'archived', 'superseded']);
const boundaryMigration = 'repair-version-boundaries-v1';
const isDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00.000Z`).toJSON()?.slice(0, 10) === value;

export function createLifecycle(db, fail) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS source_versions (
      source_id TEXT PRIMARY KEY REFERENCES sources(id), family TEXT NOT NULL,
      version TEXT NOT NULL, status TEXT NOT NULL, valid_from TEXT NOT NULL,
      valid_to TEXT NOT NULL, replaces TEXT REFERENCES sources(id)
    );
    CREATE INDEX IF NOT EXISTS versions_family ON source_versions(family);
    CREATE INDEX IF NOT EXISTS versions_replaces ON source_versions(replaces);
    CREATE TABLE IF NOT EXISTS source_retirements (
      source_id TEXT PRIMARY KEY REFERENCES sources(id), retired_on TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lifecycle_migrations (name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS knowledge_reviews (
      id TEXT PRIMARY KEY, page_id TEXT NOT NULL REFERENCES pages(id),
      status TEXT NOT NULL, body TEXT NOT NULL, note TEXT NOT NULL,
      reason TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS answer_passages (
      page_id TEXT NOT NULL REFERENCES pages(id), source_id TEXT NOT NULL REFERENCES sources(id),
      passage_id TEXT NOT NULL REFERENCES passages(id), PRIMARY KEY(page_id, source_id)
    );
    CREATE TABLE IF NOT EXISTS request_metrics (
      seq INTEGER PRIMARY KEY, at TEXT NOT NULL, method TEXT NOT NULL,
      elapsed_ms REAL NOT NULL, ok INTEGER NOT NULL, candidates INTEGER NOT NULL
    );
  `);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const versionFields = 'source_id AS sourceId, family, version, status, valid_from AS validFrom, valid_to AS validTo, replaces';
  const defaultVersion = id => ({ sourceId: id, family: id, version: '', status: 'active', validFrom: '', validTo: '', replaces: null });
  const read = id => get(`SELECT ${versionFields} FROM source_versions WHERE source_id = ?`, id) || defaultVersion(id);
  const successorOf = id => get(`SELECT ${versionFields} FROM source_versions WHERE replaces = ?`, id);
  const instant = () => new Date().toISOString();
  const retirement = id => get('SELECT retired_on FROM source_retirements WHERE source_id = ?', id)?.retired_on;
  const boundary = (id, date) => {
    const retiredOn = retirement(id);
    return retiredOn && retiredOn < date ? retiredOn : date;
  };

  function day(value) {
    if (!value) return '';
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('有效期应使用 YYYY-MM-DD。');
    if (!isDay(value)) fail('有效期日期无效。');
    return value;
  }

  function migrateBoundaries() {
    if (get('SELECT 1 FROM lifecycle_migrations WHERE name = ?', boundaryMigration)) return;
    const links = all(`SELECT old.source_id AS id, old.valid_from AS oldStart, old.valid_to AS oldEnd,
      next.source_id AS successor, next.valid_from AS nextStart, r.retired_on AS retiredOn
      FROM source_versions next JOIN source_versions old ON old.source_id = next.replaces
      LEFT JOIN source_retirements r ON r.source_id = old.source_id
      WHERE next.family = old.family AND old.source_id <> next.source_id
        AND (SELECT COUNT(*) FROM source_versions sibling WHERE sibling.replaces = old.source_id) = 1
        AND old.valid_to <> CASE WHEN r.retired_on < next.valid_from THEN r.retired_on ELSE next.valid_from END`);
    const folderJobs = new Map(all(`SELECT source_id AS id, json_extract(settings, '$.folder.root') AS root,
      json_extract(settings, '$.folder.path') AS path, substr(updated, 1, 10) AS importedOn
      FROM import_jobs WHERE state = 'done' AND source_id IS NOT NULL
        AND json_type(CASE WHEN json_valid(settings) THEN settings END, '$.folder') = 'object'`)
      .map(item => [item.id, item]));
    const recordRetirement = db.prepare('INSERT INTO source_retirements VALUES (?, ?)');
    const updateEnd = db.prepare('UPDATE source_versions SET valid_to = ? WHERE source_id = ?');
    for (const { id, oldStart, oldEnd, successor, nextStart, retiredOn } of links) {
      if (!isDay(nextStart) || (oldStart && (!isDay(oldStart) || oldStart > nextStart))) continue;
      let cap = retiredOn;
      const oldJob = folderJobs.get(id);
      const newJob = folderJobs.get(successor);
      // Older folder restores did not record retirement separately. The predecessor's
      // saved end predates the restore job, whereas a normal replacement ends on its import day.
      if (!cap && oldJob?.root && oldJob.path && oldJob.root === newJob?.root && oldJob.path === newJob.path &&
          isDay(oldEnd) && isDay(newJob.importedOn) && oldEnd < newJob.importedOn && oldEnd >= oldStart) {
        recordRetirement.run(id, oldEnd);
        cap = oldEnd;
      }
      const end = cap && cap < nextStart ? cap : nextStart;
      if (end !== oldEnd && end >= oldStart) updateEnd.run(end, id);
    }
    run('INSERT INTO lifecycle_migrations VALUES (?)', boundaryMigration);
  }

  function store(item) {
    run(`INSERT INTO source_versions VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(source_id) DO UPDATE SET
      family=excluded.family, version=excluded.version, status=excluded.status, valid_from=excluded.valid_from,
      valid_to=excluded.valid_to, replaces=excluded.replaces`, item.sourceId, item.family, item.version, item.status, item.validFrom, item.validTo, item.replaces);
  }

  function reviewSourcePages(sourceId, reason) {
    const affected = all(`SELECT p.* FROM pages p JOIN evidence e ON p.id = e.page_id
      WHERE e.source_id = ? AND p.kind <> 'source'`, sourceId);
    for (const page of affected) recordReview(page, 'pending', reason);
  }

  function changeVersion(id, input, folderSync = false) {
    const previous = read(id);
    const version = input.version ?? previous.version;
    const status = input.status ?? previous.status;
    const validFrom = day(input.validFrom ?? previous.validFrom);
    const validTo = day(input.validTo ?? previous.validTo);
    const replaces = input.replaces ?? previous.replaces;
    if (previous.replaces && replaces !== previous.replaces) fail('已关联的版本链不能从这里改写。');
    if (typeof version !== 'string' || version.length > 80 || !states.has(status)) fail('版本号或资料状态无效。');
    const next = { ...previous, version: version.trim(), status, validFrom, validTo, replaces: replaces || null };
    const linking = Boolean(replaces && replaces !== previous.replaces);
    const successor = successorOf(id);
    let predecessor;
    if (linking) {
      if (typeof replaces !== 'string' || replaces === id || !get('SELECT 1 FROM sources WHERE id = ?', replaces)) fail('要替代的资料不存在或指向自身。');
      if (successor) fail('这份资料已有后续版本，不能改写版本链。');
      predecessor = read(replaces);
      if (successorOf(replaces) || (predecessor.status === 'superseded' && !folderSync) || predecessor.family === id) {
        fail('请从文档族的最新记录创建新版。');
      }
      next.family = predecessor.family;
      next.validFrom ||= instant().slice(0, 10);
      next.status = 'active';
    } else if (replaces) predecessor = read(replaces);

    const unchangedStart = !linking && next.validFrom === previous.validFrom;
    if (predecessor && (!next.validFrom || predecessor.validFrom &&
        (next.validFrom < predecessor.validFrom || (!folderSync && !unchangedStart && next.validFrom === predecessor.validFrom)))) {
      fail('新版本的生效日期须晚于上一版。');
    }
    if (successor) {
      if (next.validFrom && (next.validFrom > successor.validFrom || (!unchangedStart && next.validFrom === successor.validFrom))) {
        fail('生效日期须早于下一版。');
      }
      next.validTo = boundary(id, successor.validFrom);
      if (validTo !== previous.validTo && validTo !== next.validTo) fail('请调整下一版的生效日期来修改失效日期。');
    }
    const zeroLengthFolderVersion = next.validFrom === next.validTo && unchangedStart &&
      (previous.validTo === next.validTo || Boolean(successor) || Boolean(retirement(id)));
    if (next.validFrom && next.validTo && next.validFrom >= next.validTo && !zeroLengthFolderVersion) {
      fail('失效日期必须晚于生效日期。');
    }
    if (predecessor) {
      if (linking && folderSync && predecessor.status === 'superseded' && predecessor.validTo) {
        run('INSERT OR IGNORE INTO source_retirements VALUES (?, ?)', replaces, predecessor.validTo);
      }
      store({ ...predecessor, status: linking ? 'superseded' : predecessor.status, validTo: boundary(replaces, next.validFrom) });
      if (linking || !unchangedStart) reviewSourcePages(replaces, linking ? '引用的资料已有新版' : '引用的资料有效期已调整');
    }
    store(next);
    return next;
  }

  function retireFolderSource(id) {
    const old = read(id);
    if (old.status === 'superseded') return;
    const date = instant().slice(0, 10);
    const validTo = old.validTo && old.validTo < date ? old.validTo : date;
    run('INSERT OR IGNORE INTO source_retirements VALUES (?, ?)', id, validTo);
    store({ ...old, status: 'superseded', validTo });
    reviewSourcePages(id, '引用的资料已从来源目录移除');
  }

  function eligible(asOf) {
    const at = day(asOf) || instant().slice(0, 10);
    return new Set(all(`SELECT s.id FROM sources s JOIN pages p ON p.key = 'source:' || s.id
      LEFT JOIN source_versions v ON v.source_id = s.id
      WHERE (v.source_id IS NULL OR ((v.status = 'active' OR (v.status = 'superseded' AND v.valid_to <> ''))
        AND (v.valid_from = '' OR v.valid_from <= ?) AND (v.valid_to = '' OR ? < v.valid_to)))`, at, at).map(item => item.id));
  }

  function recordReview(page, status, reason) {
    if (!['pending', 'approved', 'rejected', 'restored'].includes(status) || typeof reason !== 'string' || reason.length > 2000) fail('审阅状态或说明无效。');
    const id = randomUUID();
    run('INSERT INTO knowledge_reviews VALUES (?, ?, ?, ?, ?, ?, ?)', id, page.id, status, page.body, page.notes, reason.trim(), instant());
    return id;
  }

  function restore(page, revision) {
    const previous = get('SELECT * FROM knowledge_reviews WHERE id = ? AND page_id = ?', revision, page.id);
    if (!previous) fail('找不到该知识页版本。', 404);
    recordReview(page, 'pending', '回退前快照');
    run('UPDATE pages SET body = ?, notes = ?, updated = ? WHERE id = ?', previous.body, previous.note, instant(), page.id);
    recordReview({ ...page, body: previous.body, notes: previous.note }, 'restored', '恢复了历史正文与笔记');
  }

  function stats() {
    const rows = all('SELECT elapsed_ms AS elapsed, method, ok, candidates FROM request_metrics ORDER BY seq DESC LIMIT 1000');
    const sorted = rows.map(row => row.elapsed).sort((a, b) => a - b);
    const percentile = ratio => sorted.length ? Math.round(sorted[Math.ceil(sorted.length * ratio) - 1]) : null;
    return { count: rows.length, errors: rows.filter(row => !row.ok).length, p50: percentile(.5), p95: percentile(.95),
      modelCount: rows.filter(row => row.method === 'model').length };
  }

  return { read, eligible, changeVersion, retireFolderSource, migrateBoundaries, recordReview, restore, stats,
    reviews: id => all('SELECT id, status, reason, created FROM knowledge_reviews WHERE page_id = ? ORDER BY rowid DESC LIMIT 20', id),
    pending: () => all(`SELECT r.page_id AS pageId, p.title, r.reason FROM knowledge_reviews r JOIN pages p ON p.id = r.page_id
      WHERE r.status = 'pending' AND r.rowid = (SELECT max(q.rowid) FROM knowledge_reviews q WHERE q.page_id = r.page_id) ORDER BY r.rowid DESC`),
    measure: (method, elapsed, ok, count) => run('INSERT INTO request_metrics(at,method,elapsed_ms,ok,candidates) VALUES (?,?,?,?,?)', instant(), method, elapsed, Number(ok), count) };
}
