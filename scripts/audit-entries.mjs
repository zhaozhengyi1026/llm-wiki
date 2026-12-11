import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openWiki } from '../src/wiki.js';
import { makeModel } from '../src/model.js';

const filename = resolve(process.env.WIKI_DATABASE_PATH || 'data/wiki.sqlite');
const wiki = openWiki(filename, makeModel());
const db = new DatabaseSync(filename, { readOnly: true });
try {
  const rows = db.prepare(`SELECT f.id,e.name,f.kind,f.predicate,f.value,f.quote,s.title,s.url,p.page,p.start,p.end,f.passage_id AS passageId
    FROM entry_facts f JOIN entries e ON e.id=f.entity JOIN sources s ON s.id=f.source_id JOIN passages p ON p.id=f.passage_id
    WHERE f.status IN ('pending','approved') ORDER BY f.id LIMIT 20`).all();
  const checks = [];
  for (let offset = 0; offset < rows.length; offset += 10) {
    const ids = rows.slice(offset, offset + 10).map(row => row.id);
    try { checks.push(...await wiki.entries.audit(ids)); }
    catch { checks.push(...await wiki.entries.audit(ids)); }
  }
  const citations = db.prepare(`SELECT count(*) AS facts,
    sum(CASE WHEN p.source_id=f.source_id AND instr(p.text,f.quote)>0 THEN 1 ELSE 0 END) AS traceable
    FROM entry_facts f JOIN passages p ON p.id=f.passage_id`).get();
  const report = { ...wiki.entries.stats(), citations, sample: rows.map(row => ({ ...row, ...checks.find(check => check.id === row.id) })),
    modelSupported: checks.filter(item => item.supported).length, sampleSize: checks.length };
  const destination = 'data/reports/quality/entry-audit.json';
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ documents: report.documents, citations, modelSupported: report.modelSupported, sampleSize: report.sampleSize }));
} finally {
  db.close();
  wiki.close();
}
