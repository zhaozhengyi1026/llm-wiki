export function wikiOrigin(value) {
  const destination = new URL(value);
  const loopback = ['localhost', '127.0.0.1'].includes(destination.hostname);
  if (destination.username || destination.password || !(destination.protocol === 'https:' || loopback && destination.protocol === 'http:')) {
    throw new Error('请输入本机 HTTP 地址或团队 Wiki 的 HTTPS 地址。');
  }
  return destination.origin;
}

export async function openClip(destination, tab, text) {
  if (!/^https?:\/\//.test(tab?.url || '') || typeof text !== 'string' || !text.trim()) throw new Error('当前网页没有可剪藏的文本。');
  const clip = new URLSearchParams({ title: (tab.title || '网页剪藏').slice(0, 120),
    url: tab.url.slice(0, 2000), text: text.slice(0, 15000) });
  return chrome.tabs.create({ url: wikiOrigin(destination) + '/#clip/' + clip.toString() });
}
