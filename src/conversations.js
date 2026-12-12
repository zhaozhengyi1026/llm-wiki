import { randomUUID } from 'node:crypto';
import { modelSignal } from './model-budget.js';

export function createConversations(db, fail) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS conversations_owner ON conversations(owner,updated);
    CREATE TABLE IF NOT EXISTS conversation_turns (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, id TEXT NOT NULL,
      question TEXT NOT NULL, settings TEXT NOT NULL, result TEXT NOT NULL, created TEXT NOT NULL, revision_id TEXT,
      PRIMARY KEY(conversation_id,id)
    );
  `);
  if (!db.prepare('PRAGMA table_info(conversations)').all().some(column => column.name === 'pinned')) {
    db.exec('ALTER TABLE conversations ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
  }
  if (!db.prepare('PRAGMA table_info(conversation_turns)').all().some(column => column.name === 'revision_id')) {
    db.exec('ALTER TABLE conversation_turns ADD COLUMN revision_id TEXT');
  }
  const now = () => new Date().toISOString();
  const active = new Set();
  const isId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
  const questionContext = prior =>
    prior.find(row => !/^(?:它|那|这个|这些|还有|what about|and\b|how about|does it|can it)/iu.test(row.question))?.question ?? prior[0]?.question;
  const titleOf = value => {
    if (typeof value !== 'string' || !value.trim() || value.length > 120) fail('会话标题需要 1 到 120 个字符。');
    return value.trim();
  };
  const get = (owner, id) => {
    const row = db.prepare('SELECT id,title,created,updated,pinned FROM conversations WHERE owner=? AND id=?').get(owner, id);
    if (!row) fail('找不到这段会话。', 404);
    return row;
  };
  const list = owner => db.prepare('SELECT id,title,created,updated,pinned FROM conversations WHERE owner=? ORDER BY pinned DESC,updated DESC,rowid DESC').all(owner);
  const create = (owner, input) => {
    const id = randomUUID();
    db.prepare('INSERT INTO conversations(id,owner,title,created,updated) VALUES(?,?,?,?,?)').run(id, owner, titleOf(input.title || '新会话'), now(), now());
    return get(owner, id);
  };
  const detail = (owner, id, allTurns = false) => {
    const chat = get(owner, id);
    const turns = db.prepare('SELECT id,settings,result,created,revision_id AS revision FROM conversation_turns WHERE conversation_id=? ORDER BY rowid DESC LIMIT ?')
      .all(id, allTurns ? -1 : 60).reverse().map(row => ({ ...row, settings: JSON.parse(row.settings), result: JSON.parse(row.result) }));
    return { ...chat, turns };
  };
  function change(owner, id, input) {
    get(owner, id);
    if (input === null) {
      if (active.has(id)) fail('请等待当前问答完成后删除会话。', 409);
      db.prepare('DELETE FROM conversations WHERE id=? AND owner=?').run(id, owner);
      return {};
    }
    if (typeof input.pinned === 'boolean') {
      db.prepare('UPDATE conversations SET pinned=? WHERE id=? AND owner=?').run(Number(input.pinned), id, owner);
    } else db.prepare('UPDATE conversations SET title=?,updated=? WHERE id=? AND owner=?').run(titleOf(input.title), now(), id, owner);
    return get(owner, id);
  }
  function batch(owner, input) {
    const { action, ids } = input || {};
    if (!['pin', 'delete'].includes(action) || !Array.isArray(ids) || !ids.length || ids.length > 500 ||
      new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id))) {
      fail('请选择有效的会话。');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of ids) get(owner, id);
      if (action === 'delete' && ids.some(id => active.has(id))) fail('请等待当前问答完成后删除会话。', 409);
      const statement = db.prepare(action === 'pin' ? 'UPDATE conversations SET pinned=1 WHERE owner=? AND id=?' :
        'DELETE FROM conversations WHERE owner=? AND id=?');
      for (const id of ids) statement.run(owner, id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { conversations: list(owner) };
  }
  async function answer(owner, input, query, progress) {
    const id = input.conversationId;
    const replacing = Object.hasOwn(input, 'replaceTurnId');
    if (!id && !replacing) {
      const { measurement, ...settings } = input;
      return query({ ...settings, previousQuestion: undefined }, progress, undefined, owner);
    }
    if (!isId(id) || !isId(input.turnId)) fail('会话请求编号无效。');
    const chat = get(owner, id);
    if (replacing) return reviseTurn(owner, chat, input, query, progress);
    const existing = db.prepare('SELECT question,settings,result FROM conversation_turns WHERE conversation_id=? AND id=?').get(id, input.turnId);
    if (existing) {
      if (existing.question !== input.question?.trim()) fail('请求编号已用于另一个问题。', 409);
      if ((JSON.parse(existing.settings).scope === 'general') !== (input.scope === 'general')) fail('请求编号已用于另一种回答方式。', 409);
      return JSON.parse(existing.result);
    }
    if (active.has(id)) fail('这段会话还有一条问题正在处理。', 409);
    const prior = db.prepare('SELECT question,settings FROM conversation_turns WHERE conversation_id=? ORDER BY rowid DESC LIMIT 6').all(id);
    const context = questionContext(prior);
    const { question, mode, strategy, asOf, verify, rerank } = input;
    const settings = { question, mode, strategy, asOf: asOf ?? (prior[0] ? JSON.parse(prior[0].settings).asOf : undefined), verify, rerank,
      ...(input.scope === 'general' ? { scope: 'general' } : {}) };
    active.add(id);
    try {
      const result = await query({ ...settings, previousQuestion: context }, progress, undefined, owner);
      modelSignal()?.throwIfAborted();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('INSERT INTO conversation_turns(conversation_id,id,question,settings,result,created) VALUES(?,?,?,?,?,?)').run(id, input.turnId, result.question,
          JSON.stringify(settings), JSON.stringify(result), now());
        db.prepare("UPDATE conversations SET updated=?,title=CASE WHEN title='新会话' THEN ? ELSE title END WHERE id=?")
          .run(now(), result.question.slice(0, 70), chat.id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return result;
    } finally {
      active.delete(id);
    }
  }

  async function reviseTurn(owner, chat, input, query, progress) {
    if (!isId(input.replaceTurnId) || (input.baseRevision != null && !isId(input.baseRevision))) fail('对话轮次编号无效。');
    const target = db.prepare('SELECT rowid AS position, question, settings, result, revision_id FROM conversation_turns WHERE conversation_id=? AND id=?')
      .get(chat.id, input.replaceTurnId);
    if (!target) fail('找不到这一轮对话。', 404);
    if (typeof input.question !== 'string' || !input.question.trim() || input.question.trim().length > 500) fail('问题需要 1 到 500 个字符。');
    const question = input.question.trim();
    if (target.revision_id === input.turnId) {
      if (target.question !== question) fail('请求编号已用于另一个问题。', 409);
      return JSON.parse(target.result);
    }
    if (target.revision_id !== (input.baseRevision ?? null)) fail('这一轮已更新，请重新打开会话。', 409);
    if (active.has(chat.id)) fail('这段会话还有一条问题正在处理。', 409);
    const prior = db.prepare('SELECT question FROM conversation_turns WHERE conversation_id=? AND rowid<? ORDER BY rowid DESC LIMIT 6')
      .all(chat.id, target.position);
    const previousQuestion = questionContext(prior);
    const settings = { ...JSON.parse(target.settings), question };
    active.add(chat.id);
    try {
      const result = await query({ ...settings, previousQuestion }, progress, undefined, owner);
      modelSignal()?.throwIfAborted();
      db.exec('BEGIN IMMEDIATE');
      try {
        const changed = db.prepare(`UPDATE conversation_turns SET question=?, settings=?, result=?, revision_id=?
          WHERE conversation_id=? AND id=? AND revision_id IS ?`)
          .run(result.question, JSON.stringify(settings), JSON.stringify(result), input.turnId, chat.id, input.replaceTurnId, target.revision_id);
        if (!changed.changes) fail('这一轮已更新，请重新打开会话。', 409);
        db.prepare('UPDATE conversations SET updated=? WHERE id=?').run(now(), chat.id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return result;
    } finally {
      active.delete(chat.id);
    }
  }

  function exportTurn(owner, id, turnId) {
    const chat = detail(owner, id, true);
    const index = chat.turns.findIndex(turn => turn.id === turnId);
    if (index < 0) fail('找不到这一轮对话。', 404);
    return { text: conversationMarkdown({ ...chat, turns: [chat.turns[index]] }, index),
      title: `${chat.title} - 第 ${index + 1} 轮` };
  }

  return { list, create, detail, change, batch, answer, exportTurn };
}

export function conversationMarkdown(chat, offset = 0) {
  const inline = value => String(value).replace(/[\r\n]+/g, ' ').replace(/[\\#*_[\]<>|]/g, '\\$&');
  const sections = [`# ${inline(chat.title)}`, `创建时间：${chat.created}`];
  for (const [index, { result, created }] of chat.turns.entries()) {
    sections.push(`## 第 ${index + offset + 1} 轮 · ${created}`, '### 用户问题', result.question, '### 答复',
      result.scope === 'general' ? '模型通用知识' : !result.modelCalled && result.citations.length ? '本地证据检索' : '',
      result.answer || (result.citations.length ? '本轮返回以下原文证据。' : '本轮没有找到足够的原文。'), '### 引用资料');
    if (!result.citations.length) sections.push('本轮共 0 条引用。');
    for (const citation of result.citations) {
      const page = citation.passage?.page;
      sections.push(`#### [${citation.number}] ${inline(citation.title)}${page ? ` · 第 ${page} 页` : ''}`);
      if (/^https?:\/\/[^\s<>]+$/i.test(citation.url || '')) sections.push(`<${citation.url}>`);
      if (citation.excerpt) sections.push(citation.excerpt.split(/\r?\n/).map(line => `> ${line}`).join('\n'));
    }
  }
  return sections.filter(Boolean).join('\n\n') + '\n';
}
