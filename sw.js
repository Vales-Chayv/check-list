importScripts('sw-media.js');
const CACHE = 'mc-v555';
const APP_FILES = [
  '/check-list/',
  '/check-list/index.html',
  '/check-list/style.css',
  '/check-list/app-config.js',
  '/check-list/app-i18n.js',
  '/check-list/app-auth.js',
  '/check-list/app-spaces.js',
  '/check-list/app-avatars.js',
  '/check-list/app-db.js',
  '/check-list/app-render.js',
  '/check-list/app-view.js',
  '/check-list/app-edit.js',
  '/check-list/app-settings.js',
  '/check-list/app-init.js',
  '/check-list/app-utils.js',
  '/check-list/app-calc.js',
  '/check-list/app-chat.js',
  '/check-list/app-calendar.js',
  '/check-list/app-push-sheets.js',
  '/check-list/app-search.js',
  '/check-list/app-transfer.js',
  '/check-list/app-zip-archive.js',
  '/check-list/app-links.js',
  '/check-list/app-share.js',
  '/check-list/app-sketch.js',
  '/check-list/app-mail-eml.js',
  '/check-list/app-mail-view.js',
  '/check-list/app-linkify.js',
  '/check-list/app-mail-compose.js',
  '/check-list/app-mail-search.js',
  '/check-list/app-mail-person.js',
  
];
// Внешние библиотеки (грузятся с CDN): без них приложение не запускается без интернета
const CDN_FILES = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/fabric@5.3.0/dist/fabric.min.js', // редактор скетч-листа
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(async cache => {
      // по одному: если какой-то файл не скачался, остальные всё равно сохраняются
      await Promise.all(APP_FILES.map(u => fetch(new Request(u, {cache:'reload'})).then(r => { if(!r.ok) throw 0; return cache.put(u, r); }).catch(()=>{})));
      await Promise.all(CDN_FILES.map(u => {
        const req = new Request(u, {mode:'no-cors'});
        return fetch(req).then(r => cache.put(req, r)).catch(()=>{});
      }));
    })
  );
});
self.addEventListener('message', e => {
  if(e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))
    ).then(() => clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Supabase API — network only, no cache
  if(url.hostname.includes('supabase.co')) {
    e.respondWith(fetch(e.request).catch(()=>new Response('{}',{headers:{'Content-Type':'application/json'}})));
    return;
  }
  if(e.request.method !== 'GET') return;
  // App files — cache first, update in background (ignoreSearch: адрес с ?openCard=… тоже открывается без интернета)
  e.respondWith(
    caches.match(e.request, {ignoreSearch:true}).then(cached => {
      const network = fetch(e.request, {cache:'no-cache'}).then(res => {
        if(res.ok || res.type === 'opaque') { const clone = res.clone(); caches.open(CACHE).then(c=>c.put(e.request,clone)); }
return res;
      }).catch(()=>cached);
      return cached || network.catch(()=>new Response('', {status: 404}));
    })
  );
});

self.addEventListener('push', e => {
  let data = {title:'🔔 Напоминания', body:'Есть карточки на сегодня', url:'https://vales-chayv.github.io/check-list/'};
  try { if(e.data) data = {...data, ...e.data.json()}; } catch{}
  e.waitUntil((async () => {
    const m = /[?&]openCard=([^&]+)/.exec(data.url || '');
    if(m) {
      const list = await clients.matchAll({type:'window', includeUncontrolled:true});
      for(const c of list) {
        if(c.visibilityState !== 'visible') continue;
        if(!/[?&]openEntry=/.test(data.url || '')) return; // тест-драйв 3, п. 0.5: приложение открыто на экране — о сообщении скажет окошко внутри приложения, пуш не нужен
        const open = await new Promise(res => {
          const ch = new MessageChannel();
          ch.port1.onmessage = ev => res(ev.data);
          setTimeout(() => res(null), 400);
          c.postMessage({type:'whichCard'}, [ch.port2]);
        });
        if(open === m[1]) return; // этот чат уже открыт на экране — пуш не нужен
      }
    }
    await self.registration.showNotification(data.title, {
      body: data.body,
      icon: 'https://vales-chayv.github.io/check-list/icon-192.png',
      tag: data.tag || ('msg-' + Date.now()), renotify: true,
      data: {url: data.url}
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const targetUrl = e.notification.data?.url || 'https://vales-chayv.github.io/check-list/';
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list => {
    for(const c of list) if(c.url.includes('check-list') && 'focus' in c) {
      if('navigate' in c) c.navigate(targetUrl);
      return c.focus();
    }
    return clients.openWindow(targetUrl);
  }));
});
