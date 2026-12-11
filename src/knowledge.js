import { createHash } from 'node:crypto';

const regionMarker = /^<!-- wiki-region (body|column|table|figure|formula) (-?\d+\.\d+) (-?\d+\.\d+) (-?\d+\.\d+) (-?\d+\.\d+) -->\r?$/gm;

export function withoutPdfRegions(content) {
  return content.replace(regionMarker, '');
}

export function passagesOf(sourceId, content, kind) {
  const boundaries = [...content.matchAll(/^## PDF page (\d+)\s*$/gm)];
  const sections = boundaries.length ? boundaries.map((match, index) => ({
    page: Number(match[1]), start: match.index + match[0].length, end: boundaries[index + 1]?.index ?? content.length
  })) : [{ start: 0, end: content.length, page: null }];
  const parts = [];
  const ranges = sections.flatMap(section => {
    if (!section.page) return [section];
    const markers = [...content.slice(section.start, section.end).matchAll(regionMarker)];
    if (!markers.length) return [section];
    return [
      { ...section, end: section.start + markers[0].index },
      ...markers.map((marker, index) => ({
        page: section.page,
        start: section.start + marker.index + marker[0].length,
        end: markers[index + 1] ? section.start + markers[index + 1].index : section.end,
        region: { type: marker[1], bounds: marker.slice(2).map(Number) }
      }))
    ];
  });
  for (const section of ranges) {
    let start = section.start;
    while (start < section.end) {
      let end = Math.min(section.end, start + 820);
      if (end < section.end && section.region?.type === 'table') {
        const rowEnd = content.lastIndexOf('\n\n', end);
        if (rowEnd > start) end = rowEnd + 2;
      } else if (end < section.end) {
        const breakAt = Math.max(content.lastIndexOf('\n\n', end - 2), content.lastIndexOf('。', end - 1), content.lastIndexOf('. ', end - 2));
        if (breakAt > start + 440) end = breakAt + 1;
      }
      const raw = content.slice(start, end);
      const text = raw.trim();
      if (text) {
        const first = start + raw.indexOf(text);
        const id = createHash('sha256').update(`${sourceId}\0${kind}\0${first}\0${text}`).digest('hex').slice(0, 24);
        parts.push({ id, sourceId, kind, page: section.page, start: first, end: first + text.length, text, region: section.region });
      }
      start = end;
    }
  }
  return parts;
}

const passageFields = 'p.id, p.source_id AS sourceId, p.kind, p.page, p.start, p.end, p.text, p.region';

function parsedRegion(part) {
  return part?.region ? { ...part, region: JSON.parse(part.region) } : part;
}

export function createPassageIndex(db, segments) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS passages (
      id TEXT PRIMARY KEY, source_id TEXT NOT NULL REFERENCES sources(id), kind TEXT NOT NULL,
      page INTEGER, start INTEGER NOT NULL, end INTEGER NOT NULL, text TEXT NOT NULL, region TEXT
    );
    CREATE INDEX IF NOT EXISTS passages_source ON passages(source_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS passage_fts USING fts5(passage_id UNINDEXED, title, content);
    CREATE TABLE IF NOT EXISTS passage_vectors (
      passage_id TEXT NOT NULL REFERENCES passages(id), model TEXT NOT NULL,
      vector TEXT NOT NULL, PRIMARY KEY(passage_id, model)
    );
  `);
  if (!db.prepare('PRAGMA table_info(passages)').all().some(column => column.name === 'region')) {
    db.exec('ALTER TABLE passages ADD COLUMN region TEXT');
  }
  const add = db.prepare('INSERT OR IGNORE INTO passages (id, source_id, kind, page, start, end, text, region) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const fts = db.prepare('INSERT INTO passage_fts VALUES (?, ?, ?)');
  const present = db.prepare('SELECT 1 FROM passages WHERE source_id = ? AND kind = ? LIMIT 1');
  const bySource = db.prepare('SELECT ' + passageFields + ' FROM passages p WHERE source_id = ? ORDER BY rowid');
  const version = db.prepare('PRAGMA data_version');
  let vectorCache;
  const terms = text => [...segments(text)].join(' ');

  function index(source, original) {
    const formats = original && original !== source.content ? [['notes', source.content], ['original', original]] : [['original', source.content]];
    for (const [kind, content] of formats) {
      if (present.get(source.id, kind)) continue;
      for (const part of passagesOf(source.id, content, kind)) {
        if (!add.run(part.id, part.sourceId, part.kind, part.page, part.start, part.end, part.text,
          part.region ? JSON.stringify(part.region) : null).changes) continue;
        fts.run(part.id, terms(source.title), terms(part.text));
      }
    }
  }

  function lexical(question, eligible) {
    const tokens = [...segments(question)].slice(0, 36);
    if (!tokens.length) return [];
    const match = tokens.map(token => `"${token}"`).join(' OR ');
    const rows = db.prepare(`SELECT ${passageFields}, bm25(passage_fts, 0, 3, 1) AS score
      FROM passage_fts JOIN passages p ON p.id = passage_fts.passage_id
      WHERE passage_fts MATCH ? ORDER BY score LIMIT 160`).all(match);
    const bySource = new Map();
    for (const row of rows) {
      if (!eligible.has(row.sourceId) || bySource.has(row.sourceId)) continue;
      const body = segments(row.text);
      const matches = tokens.filter(token => body.has(token)).length;
      if (matches >= Math.min(2, tokens.length)) bySource.set(row.sourceId, row);
    }
    return [...bySource.values()].map(parsedRegion);
  }

  function best(sourceId, question, preferOriginal = false) {
    const keywords = [...segments(question)];
    let highest = -1;
    let found;
    for (const part of bySource.all(sourceId)) {
      const terms = segments(part.text);
      const score = keywords.filter(token => terms.has(token)).length * 3 + Number(preferOriginal && part.kind === 'original');
      if (score > highest) {
        highest = score;
        found = part;
      }
    }
    return parsedRegion(found);
  }

  function supportingParts(sourceId, question, title, primaryId, limit = 1) {
    const titleTerms = segments(title);
    const keywords = [...segments(question)];
    const ranked = bySource.all(sourceId).filter(part => part.id !== primaryId).map(part => {
      const terms = segments(part.text);
      const score = keywords.reduce((sum, token) => sum + (terms.has(token) ? (titleTerms.has(token) ? 1 : 3) : 0), 0);
      return { part, score };
    }).filter(item => item.score > 0);
    ranked.sort((a, b) => b.score - a.score || Number(b.part.kind === 'original') - Number(a.part.kind === 'original'));
    return ranked.slice(0, limit).map(item => parsedRegion(item.part));
  }

  function relationPassage(sourceId, terms) {
    let best;
    let highest = 0;
    for (const part of bySource.all(sourceId)) {
      if (part.kind !== 'original') continue;
      const text = part.text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
      const score = terms.reduce((sum, term) => sum + (text.includes(term) ? Math.min(term.length, 18) : 0), 0);
      if (score > highest) {
        best = part;
        highest = score;
      }
    }
    return parsedRegion(best);
  }

  async function embedPending(provider, limit = 48, sourceId = null) {
    const rows = db.prepare(`SELECT p.id, p.text FROM passages p LEFT JOIN passage_vectors v
      ON p.id = v.passage_id AND v.model = ? WHERE v.passage_id IS NULL AND (? IS NULL OR p.source_id = ?)
      ORDER BY p.rowid LIMIT ?`).all(provider.name, sourceId, sourceId, limit);
    if (!rows.length) return 0;
    const vectors = await provider.embed(rows.map(row => row.text));
    const store = db.prepare('INSERT OR REPLACE INTO passage_vectors VALUES (?, ?, ?)');
    db.exec('BEGIN IMMEDIATE');
    try {
      rows.forEach((row, index) => store.run(row.id, provider.name, JSON.stringify(vectors[index])));
      db.exec('COMMIT');
      vectorCache = undefined;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return rows.length;
  }

  function indexedVectors(model) {
    const current = version.get().data_version;
    if (vectorCache?.model === model && vectorCache.version === current) return vectorCache.rows;
    const stored = db.prepare(`SELECT ${passageFields}, v.vector FROM passage_vectors v JOIN passages p ON p.id = v.passage_id WHERE v.model = ?`).all(model);
    const rows = stored.flatMap(({ vector, ...part }) => {
      const values = JSON.parse(vector);
      const length = Math.hypot(...values);
      return length ? [{ part: parsedRegion(part), values: Float32Array.from(values, item => item / length) }] : [];
    });
    vectorCache = { model, version: current, rows };
    return rows;
  }

  async function semantic(question, eligible, provider) {
    const stored = indexedVectors(provider.name);
    if (!stored.length) return [];
    const [queryVector] = await provider.embed([question]);
    const queryLength = Math.hypot(...queryVector);
    if (!queryLength) return [];
    const normalized = Float32Array.from(queryVector, value => value / queryLength);
    const matches = new Map();
    for (const { part, values } of stored) {
      if (!eligible.has(part.sourceId) || values.length !== normalized.length) continue;
      let similarity = 0;
      for (let index = 0; index < values.length; index++) similarity += normalized[index] * values[index];
      if (similarity < .35 || similarity <= (matches.get(part.sourceId)?.similarity ?? -1)) continue;
      matches.set(part.sourceId, { ...part, similarity });
    }
    return [...matches.values()].sort((a, b) => b.similarity - a.similarity).slice(0, 12);
  }

  return { index, lexical, best, supportingParts, supporting: (...args) => supportingParts(...args)[0], relationPassage, embedPending, semantic,
    forSource: sourceId => bySource.all(sourceId).map(parsedRegion),
    passage: id => parsedRegion(db.prepare(`SELECT ${passageFields} FROM passages p WHERE p.id = ?`).get(id)),
    count: name => db.prepare('SELECT count(*) AS count FROM passage_vectors WHERE model = ?').get(name).count };
}

export function reciprocalRanks(lists) {
  const scores = new Map();
  for (const { ids, weight } of lists) {
    for (const [rank, id] of ids.entries()) scores.set(id, (scores.get(id) || 0) + weight / (20 + rank + 1));
  }
  return [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a));
}
