import { wikiOrigin, wikiPermission } from './clip.js';

const origin = document.querySelector('#origin');
const status = document.querySelector('#status');
const form = document.querySelector('form');
chrome.storage.local.get('origin').then(settings => { if (settings.origin) origin.value = settings.origin; });

function pageText() {
  const selection = window.getSelection().toString().trim();
  if (selection) return selection.slice(0, 15000);
  const source = document.querySelector('article, main, [role="main"]') || document.body;
  const isolated = source.cloneNode(true);
  isolated.querySelectorAll('nav, footer, script, style, header, aside, form, [hidden]').forEach(element => element.remove());
  return [...isolated.querySelectorAll('h1,h2,h3,p,li,pre,blockquote')].map(element => element.textContent.trim())
    .filter(Boolean).join('\n\n').slice(0, 15000) || (source.innerText || '').trim().slice(0, 15000);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const destination = wikiOrigin(origin.value);
    if (!await chrome.permissions.request(wikiPermission(destination))) throw new Error('需要授权扩展把草稿送到工作台。');
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!/^https?:\/\//.test(tab?.url || '')) throw new Error('请在网页中打开剪藏。');
    const [{ result: text }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: pageText });
    if (!text) throw new Error('网页里没有可剪藏的文本。');
    await chrome.storage.local.set({ origin: destination });
    const result = await chrome.runtime.sendMessage({ type: 'deliver-clip', destination, url: tab.url, title: tab.title, text });
    if (!result?.ok) throw new Error(result?.error || '剪藏草稿未送达。');
    status.textContent = '已送到工作台核对。';
  } catch (error) {
    status.textContent = error.message;
  } finally { button.disabled = false; }
});
