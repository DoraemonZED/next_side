// Scoped to /games/ only. Always use fresh content; never cache auth, API or private data.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || !url.pathname.startsWith('/games/')) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>墨客游戏</title><body style="background:#101c24;color:#d6f5e7;font:16px system-ui;text-align:center;padding:20vh 20px"><h1>暂时无法联网</h1><p>连接网络后重新打开游戏列表。</p><a style="color:#9fe6c7" href="/games/">重试</a></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )));
});
