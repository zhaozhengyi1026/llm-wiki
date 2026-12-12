export function wikiOrigin(value) {
  const destination = new URL(value);
  const loopback = ['localhost', '127.0.0.1'].includes(destination.hostname);
  if (destination.username || destination.password || !(destination.protocol === 'https:' || loopback && destination.protocol === 'http:')) {
    throw new Error('请输入本机 HTTP 地址或团队 Wiki 的 HTTPS 地址。');
  }
  return destination.origin;
}

export function wikiPermission(destination) {
  const { protocol, hostname } = new URL(wikiOrigin(destination));
  return { origins: [`${protocol}//${hostname}/*`] };
}

async function waitForWiki(tabId, url) {
  await new Promise((resolve, reject) => {
    const done = error => {
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onRemoved.removeListener(closed);
      if (error) reject(error); else resolve();
    };
    const updated = (id, change, tab) => {
      if (id !== tabId || tab.status !== 'complete') return;
      if (tab.url === url) done();
      else if (tab.url && tab.url !== 'about:blank') done(new Error('Wiki 页面发生跳转，请检查工作台地址。'));
    };
    const closed = id => { if (id === tabId) done(new Error('剪藏页已关闭。')); };
    const timeout = setTimeout(() => done(new Error('工作台加载超时。')), 20000);
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.onRemoved.addListener(closed);
    chrome.tabs.get(tabId).then(tab => updated(tabId, {}, tab), done);
  });
}

export async function openClip(destination, tab, text) {
  if (!/^https?:\/\//.test(tab?.url || '') || typeof text !== 'string' || !text.trim()) throw new Error('当前网页没有可剪藏的文本。');
  if (!await chrome.permissions.contains(wikiPermission(destination))) throw new Error('请先打开剪藏扩展并授权工作台。');
  const id = crypto.randomUUID();
  const source = new URL(tab.url);
  const draft = { title: (tab.title || '网页剪藏').slice(0, 120), url: (source.origin + source.pathname).slice(0, 2000),
    text: text.slice(0, 15000), expires: Date.now() + 5 * 60 * 1000 };
  const url = wikiOrigin(destination) + '/#clip/' + id;
  const target = await chrome.tabs.create({ url });
  await waitForWiki(target.id, url);
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: target.id }, args: [url, id, draft],
    func: (expected, key, clip) => {
      if (location.href !== expected || clip.expires <= Date.now()) return false;
      sessionStorage.setItem('llm-wiki.clip.' + key, JSON.stringify(clip));
      window.dispatchEvent(new Event('wiki-clip-ready'));
      return true;
    }
  });
  if (!result) throw new Error('草稿已过期或剪藏页已跳转，请重新剪藏。');
}
