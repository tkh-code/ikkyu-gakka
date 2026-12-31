// 通信が 3 秒以内に届けば最新を使って控えも更新し、届かなければ控えを使う
const C = 'k1q-12b0c3b40d';         // 版名：publish.bat（work\scripts\swver.py）がデータとコードの内容ハッシュから書く
const IMG = 'k1q-img';       // 実例集の写真（開いたものだけ控える）
const WAIT = 3000;
// 控えを作るときは HTTP の控えを確かめてから使う（no-cache：変わっていなければ 304 で中身を送らない）
const FILES = ['./', './index.html', './app.js', './style.css', './data.js', './data_keikaku.js', './data_kankyo.js', './data_houki.js', './data_kouzou.js', './data_sekou.js', './data_jr.js', './data_num.js', './manifest.json', './icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/img/jitsurei/')) {   // 写真は控えがあれば控えを使う（中身が変わらないため）
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(IMG).then(c => c.put(e.request, cp)); } return r; })));
    return;
  }
  const net = fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  const cached = () => caches.open(C).then(c => c.match(e.request, { ignoreSearch: true }));
  e.respondWith(new Promise(resolve => {
    let done = false;
    const use = r => { if (!done && r) { done = true; resolve(r); } };
    // 3 秒待っても届かなければ控え。控えが無ければ通信を待ち続ける
    const t = setTimeout(() => cached().then(use), WAIT);
    net.then(r => { clearTimeout(t); use(r); })
      .catch(() => { clearTimeout(t); cached().then(r => r ? use(r) : use(Response.error())); });
  }));
  e.waitUntil(net.catch(() => {}));
});
