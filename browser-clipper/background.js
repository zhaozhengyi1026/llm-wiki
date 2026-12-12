import { openClip } from './clip.js';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'clip-selection', title: '剪藏选中文字到 llm-wiki', contexts: ['selection'] });
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL('popup.html') || message?.type !== 'deliver-clip') return;
  const { destination, url, title, text } = message;
  openClip(destination, { url, title }, text).then(() => respond({ ok: true }), error => respond({ error: error.message }));
  return true;
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'clip-selection' || !info.selectionText?.trim()) return;
  const { origin = 'http://127.0.0.1:8787' } = await chrome.storage.local.get('origin');
  try { await openClip(origin, { ...tab, url: info.pageUrl }, info.selectionText); }
  catch (error) { console.warn(error.message); }
});
