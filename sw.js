// オンラインなら常に最新を取りに行き、つながらないときだけ保存済みの内容を使う。
// そのため、問題やアプリを更新しても、このファイルを書き換える必要はない。
const CACHE = 'companyquiz-v1';
const SHELL = ['./', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'data/companies.json', 'data/images.json'];
const WAIT = 4000;

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL.map(u => new Request(u, { cache: 'no-cache' })));
  const { decks } = await (await cache.match('data/companies.json')).json();
  await cache.addAll(decks.map(d => new Request('data/' + d.file, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('companyquiz-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const root = new URL(self.registration.scope).pathname;
  const key = url.pathname === root + 'index.html' ? root : url.pathname;
  const load = async () => {
    const res = await fetch(url.origin + url.pathname, { cache: 'no-cache' });
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  };
  const saved = async () => (await caches.open(CACHE)).match(key);

  if (url.pathname.startsWith(root + 'img/')) {   // 写真: 保存済みがあればすぐ出し、裏で新しくしておく
    const fresh = load();
    e.respondWith(saved().then(hit => hit || fresh));
    e.waitUntil(fresh.catch(() => {}));
    return;
  }
  e.respondWith((async () => {   // それ以外: 最新を優先。遅い・つながらないときは保存済み
    const fresh = load();
    fresh.catch(() => {});
    try {
      const res = await Promise.race([fresh, new Promise((_, no) => setTimeout(no, WAIT, new Error('slow')))]);
      if (res.ok) return res;
      return (await saved()) || res;
    } catch { return (await saved()) || fresh; }
  })());
});
