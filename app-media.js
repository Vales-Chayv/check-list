// ═══════════════════════════════════════════
//  СЖАТИЕ ВЛОЖЕНИЙ И ЛИМИТЫ (перед загрузкой в облако)
//  Подключается после app-config.js и оборачивает uploadToStorage.
//  Все загрузки в приложении идут через uploadToStorage, поэтому правила действуют везде.
// ═══════════════════════════════════════════
const MC_IMG_MAX = 1920;            // длинная сторона фото, px
const MC_IMG_QUALITY = 0.82;        // качество JPEG
const MC_IMG_SKIP = 350 * 1024;     // меньше — не трогаем
const MC_MB = 1024 * 1024;
const MC_LIMITS = { video: 40 * MC_MB, audio: 15 * MC_MB, image: 30 * MC_MB, other: 20 * MC_MB };

async function mcCompressImage(file) {
  if(!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '')) return file; // gif, svg, heic оставляем как есть
  if(file.size <= MC_IMG_SKIP) return file;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch(e) { return file; }
  try {
    const k = Math.min(1, MC_IMG_MAX / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', MC_IMG_QUALITY));
    if(!blob || blob.size >= file.size) return file;
    const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
  } catch(e) { return file; }
  finally { try { bmp.close(); } catch(_) {} }
}

async function mcPrepareFile(file) {
  const t = file.type || '';
  if(t.startsWith('image/')) file = await mcCompressImage(file);
  if(t.startsWith('video/') && typeof window.mcCompressVideo === 'function') { try { file = await window.mcCompressVideo(file); } catch(e) {} } // сжатие видео работает только в APK
  const kind = t.startsWith('video/') ? 'video' : t.startsWith('audio/') ? 'audio' : t.startsWith('image/') ? 'image' : 'other';
  const lim = MC_LIMITS[kind];
  if(file.size > lim) {
    if(kind === 'video' || kind === 'audio') { const e = new Error('file_big_local'); e.big = true; e.file = file; throw e; } // большой ролик/аудио остаётся на устройстве (см. «Большие файлы на устройстве»)
    const mb = Math.round(lim / MC_MB);
    const names = { video: 'Ролик', audio: 'Аудио', image: 'Фото', other: 'Файл' };
    setTimeout(() => { try { toast(names[kind] + ' слишком большой: максимум ' + mb + ' МБ', true); } catch(_) {} }, 400);
    throw new Error('file_too_big');
  }
  return file;
}

// оборачиваем загрузку: сначала сжимаем и проверяем размер, потом грузим
const mcOrigUpload = uploadToStorage;
uploadToStorage = async function(file, cardId, entryId) {
  const _capKey = mcCapKey(file), _capId = _mcCapPend.get(_capKey); // если это снимок из камеры приложения — у него есть оригинал в 💎
  try { file = await mcPrepareFile(file); }
  catch(e) { if(e && e.big) return await mcBigStore(e.file); throw e; } // больше лимита: в облако не отправляем, храним здесь
  const _vid = (file.type || '').startsWith('video/') && typeof window.mcNativeStatus === 'function';
  const _t0 = Date.now();
  const _say = () => window.mcNativeStatus('⬆ Отправляю ролик (' + (file.size / MC_MB).toFixed(1) + ' МБ)… ' + Math.round((Date.now() - _t0) / 1000) + ' с');
  let _tm = null;
  if(_vid) { _say(); _tm = setInterval(_say, 1000); }
  let att;
  try {
    att = await Promise.race([mcOrigUpload(file, cardId, entryId), new Promise((_, rej) => setTimeout(() => rej(new Error('отправка заняла больше 5 минут')), 5 * 60000))]);
  } catch(e) {
    if(_tm) clearInterval(_tm);
    if(_vid) { window.mcNativeStatus('⚠ Отправка: ' + String((e && e.message) || e).slice(0, 120)); setTimeout(() => window.mcNativeStatus(null), 6000); }
    throw e;
  }
  if(_tm) clearInterval(_tm);
  if(_vid) window.mcNativeStatus(null);
  if(att && typeof att === 'object' && !att.ts) att.ts = Date.now(); // время загрузки: нужно для галереи
  try { if(_capId && att && att.data && MC_ATT_RE.test(String(att.data))) { _mcCapPend.delete(_capKey); mcVaultLink(_capId, String(att.data)).catch(() => {}); } } catch(e) {}
  try { // у отправителя файл уже есть: кладём его на устройство и только после этого отмечаем «получено»
    const p = att && mcPathOf(att.data);
    if(p) mcCacheOwn(String(att.data), file).then(() => {
      if(typeof currentUser !== 'undefined' && currentUser && currentUser.id) sb.from('attachment_receipts').upsert([{ path: p, user_id: currentUser.id }], { onConflict: 'path,user_id', ignoreDuplicates: true }).then(() => {}, () => {});
    }, e => { if(mcIsQuota(e)) mcNoSpace('«' + (file.name || 'файл') + '» не сохранён здесь'); }); // не поместился — отметку не ставим: облако его не сотрёт
  } catch(e) {}
  return att;
};

// ═══════════════════════════════════════════
//  ЛОКАЛЬНАЯ КОПИЯ ВЛОЖЕНИЙ (работает вместе с sw-media.js в service worker)
//  Фоновая «прогревка»: фото из карточек и чатов скачиваются на устройство один раз.
// ═══════════════════════════════════════════
const MC_ATT_RE = /\/storage\/v1\/object\/(public|sign)\/attachments\//;
const MC_DANGER_DAYS = 46;          // облако стирает файлы через 60 дней: с этого возраста файл «под угрозой» — его скачиваем в первую очередь и закрепляем
const _mcWarmed = new Set();        // эти файлы за текущий сеанс уже пробовали скачать
const _mcGone = new Set();          // в облаке этих файлов уже нет
const mcIsRec = x => x.url !== '__cap__' && x.url.indexOf('__ev__') !== 0; // служебные записи в списке файлов: лимит и метки вытеснения
function mcMediaDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('mc-media', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('files', { keyPath: 'url' }); d.createObjectStore('idx', { keyPath: 'url' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function mcIdxAll() {
  const db = await mcMediaDb();
  return new Promise((res, rej) => { const q = db.transaction('idx').objectStore('idx').getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
// дописать поля (например pin) в записи файлов
async function mcIdxPatch(urls, patch) {
  if(!urls.length) return;
  const db = await mcMediaDb();
  await new Promise((res) => {
    const t = db.transaction('idx', 'readwrite'), st = t.objectStore('idx');
    urls.forEach(u => { const g = st.get(u); g.onsuccess = () => { if(g.result) st.put({ ...g.result, ...patch }); }; });
    t.oncomplete = t.onerror = t.onabort = () => res();
  });
}
function mcGalCfg() {
  const d = { videosWifi: true, photosAuto: true, capMB: 500 };
  try { return Object.assign(d, JSON.parse(localStorage.getItem('mc_gal_cfg') || '{}')); } catch(e) { return d; }
}
// лимит места на устройстве: записываем туда, откуда его читает service worker
async function mcApplyCap() {
  try {
    const db = await mcMediaDb();
    const t = db.transaction('idx', 'readwrite');
    t.objectStore('idx').put({ url: '__cap__', size: 0, t: 0, cap: mcGalCfg().capMB * 1024 * 1024 });
  } catch(e) {}
}
// сколько места занимают сохранённые на устройстве вложения (байты); pinned — закреплённые (последние копии, не вытесняются)
async function mcMediaUsage() {
  try {
    const all = (await mcIdxAll()).filter(mcIsRec);
    const pin = all.filter(x => x.pin);
    return { files: all.length, bytes: all.reduce((s, x) => s + x.size, 0), pinned: pin.length, pinnedBytes: pin.reduce((s, x) => s + x.size, 0) };
  } catch(e) { return { files: 0, bytes: 0, pinned: 0, pinnedBytes: 0 }; }
}
// все вложения карточки (карточка, записи, файлы сеанса)
function mcAttsOfCard(c) {
  const out = [], add = a => { if(a && a.data) out.push(a); };
  (c.attachments || []).forEach(add);
  (c.entries || []).forEach(e => { (e.attachments || []).forEach(add); (e.sessionAtts || []).forEach(add); });
  return out;
}
// карточки всех кабинетов: из памяти устройства, открытого кабинета и (раз в 6 часов) с сервера
// 27 ноября: было «раз в 30 минут и при каждом запуске» — это съедало основной трафик Supabase. Время последней загрузки
// теперь помнится и между запусками (mc_media_remote_t). force (резервная копия) грузит сразу.
const MC_REMOTE_EVERY = 6 * 3600000;
let _mcRemote = { t: (() => { try { return +localStorage.getItem('mc_media_remote_t') || 0; } catch(e) { return 0; } })(), cards: [] };
async function mcAllCardsForMedia(force) {
  const map = new Map();
  try { if(typeof local !== 'undefined') (await local.getAll('cards')).forEach(c => map.set(c.id, c)); } catch(e) {}
  _mcRemote.cards.forEach(c => map.set(c.id, c));
  (typeof cards !== 'undefined' ? cards : []).forEach(c => map.set(c.id, c));
  if(navigator.onLine && typeof sb !== 'undefined' && typeof spaces !== 'undefined' && spaces.length && (force || Date.now() - _mcRemote.t > MC_REMOTE_EVERY)) {
    _mcRemote.t = Date.now();
    try { localStorage.setItem('mc_media_remote_t', String(_mcRemote.t)); } catch(e) {}
    try {
      const { data } = await sb.from('cards').select('*').in('space_id', spaces.map(s => s.id));
      if(data) {
        const fresh = data.filter(c => !map.has(c.id)); // только тех, которых на устройстве ещё нет (свои правки не затираем)
        _mcRemote.cards = data; fresh.forEach(c => map.set(c.id, c));
        try { if(fresh.length && typeof local !== 'undefined') await local.putAll('cards', fresh); } catch(e) {} // после перезапуска они уже есть на устройстве
      }
    } catch(e) {}
  }
  const mine = new Set((typeof spaces !== 'undefined' ? spaces : []).map(s => s.id)); // только кабинеты этого аккаунта (тест-драйв 1, п. 5)
  return [...map.values()].filter(c => !mine.size || mine.has(c.space_id || 'personal'));
}

// Догрузка файлов на устройство. Сначала те, которым меньше всего осталось жить в облаке; такие файлы закрепляются.
let _mcWarmBusy = false;
async function mcWarmMedia(force) {
  if(_mcWarmBusy) return;
  _mcWarmBusy = true;
  try {
    if(!navigator.onLine || (document.hidden && force !== true) || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    await mcSyncEvictions();
    const cfg = mcGalCfg(), conn = navigator.connection || {};
    const cell = conn.type === 'cellular' || conn.saveData === true;
    const wifiLoose = !cell && (!conn.type || conn.type === 'wifi' || conn.type === 'ethernet');
    const idx = (await mcIdxAll()).filter(mcIsRec);
    const info = new Map(idx.map(x => [x.url, x]));
    let used = idx.reduce((s, x) => s + x.size, 0);
    const cap = cfg.capMB * 1024 * 1024, now = Date.now();
    const list = [], seen = new Set();
    (await mcAllCardsForMedia(force === true)).forEach(c => {
      const base = Date.parse(c.created_at || '') || 0;
      mcAttsOfCard(c).forEach(a => {
        const u = String(a.data || '');
        if(!MC_ATT_RE.test(u) || seen.has(u)) return;
        seen.add(u);
        const age = (now - (a.ts || base || now)) / 864e5;
        list.push({ u, vid: (a.type || '').startsWith('video/'), size: a.size || 0, age, urgent: age >= MC_DANGER_DAYS });
      });
    });
    // уже сохранённые файлы, которым осталось мало: закрепляем
    await mcIdxPatch(list.filter(x => x.urgent && info.has(x.u) && !info.get(x.u).pin).map(x => x.u), { pin: true });
    // что скачивать
    const todo = list.filter(x => !info.has(x.u) && !_mcWarmed.has(x.u) && !_mcGone.has(x.u)).filter(x => {
      if(x.urgent) return x.vid ? (force === true || !cell) : true;
      if(x.vid ? !(cfg.videosWifi && wifiLoose) : !cfg.photosAuto) return false;
      return used + x.size <= cap * 0.8; // обычные файлы не заполняют память больше чем на 80%: иначе они вытесняли бы друг друга по кругу
    }).sort((a, b) => (b.urgent - a.urgent) || (b.age - a.age));
    const got = [];
    for(const x of todo.slice(0, 30)) {
      _mcWarmed.add(x.u);
      try {
        const r = await fetch(x.u, { mode: 'cors' });
        if(r.status === 404 || r.status === 400) { _mcGone.add(x.u); continue; }
        if(!r.ok) { _mcWarmed.delete(x.u); continue; }
        await r.arrayBuffer();
        used += x.size; got.push(x);
      } catch(e) { _mcWarmed.delete(x.u); }
    }
    await mcIdxPatch(got.filter(x => x.urgent).map(x => x.u), { pin: true });
    // сколько файлов под угрозой и ещё не сохранено здесь
    const have = new Set((await mcIdxAll()).filter(mcIsRec).map(x => x.url));
    window._mcDanger = list.filter(x => x.urgent && !have.has(x.u) && !_mcGone.has(x.u)).length;
    await mcStorageNotice();
  } catch(e) {}
  finally { _mcWarmBusy = false; }
}
setInterval(mcWarmMedia, 25000);
setTimeout(mcWarmMedia, 6000);
setTimeout(mcApplyCap, 1500);
try { if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch(e) {} // просим браузер не чистить хранилище самому

// ═══════════════════════════════════════════
//  СЧЁТЧИКИ И ПРЕДУПРЕЖДЕНИЯ О ПАМЯТИ
// ═══════════════════════════════════════════
async function mcStorageStatus() {
  const u = await mcMediaUsage(), cap = mcGalCfg().capMB * 1024 * 1024;
  let dev = null;
  try { const e = await navigator.storage.estimate(); dev = { quota: e.quota, usage: e.usage }; } catch(_) {}
  return { bytes: u.bytes, files: u.files, pinned: u.pinned, pinnedBytes: u.pinnedBytes, cap, pct: cap ? u.bytes / cap : 0, danger: window._mcDanger || 0, dev };
}
function mcWarnOnce(key, msg) { // каждое предупреждение — не чаще раза в сутки
  try {
    const m = JSON.parse(localStorage.getItem('mc_warn') || '{}');
    if(Date.now() - (m[key] || 0) < 864e5) return;
    m[key] = Date.now(); localStorage.setItem('mc_warn', JSON.stringify(m));
  } catch(e) {}
  try { toast(msg, true); } catch(e) {}
}
async function mcStorageNotice() {
  const st = await mcStorageStatus(), mb = b => Math.round(b / 1048576);
  if(st.danger > 0) mcWarnOnce('danger', '⚠ ' + st.danger + ' файл(ов) скоро исчезнут из облака и ещё не сохранены на этом устройстве. Зайди в Галерею — там кнопка «Сохранить сейчас».');
  if(st.pct >= 0.95) mcWarnOnce('cap95', '🔴 Память приложения почти заполнена: ' + mb(st.bytes) + ' из ' + mb(st.cap) + ' МБ. Увеличь лимит в Галерее (⚙) или сделай резервную копию.');
  else if(st.pct >= 0.8) mcWarnOnce('cap80', '🟡 Память приложения заполнена на ' + Math.round(st.pct * 100) + '% (' + mb(st.bytes) + ' из ' + mb(st.cap) + ' МБ).');
  try { const v = await mcVaultStats(); if(v.bytes >= 1536 * 1048576) mcWarnOnce('vault', '💎 Оригиналы занимают ' + (v.bytes / 1073741824).toFixed(1) + ' ГБ на устройстве. Сделай резервную копию и освободи место (скоро появится кнопка в Галерее).'); } catch(e) {}
  if(st.dev && st.dev.quota && st.dev.quota - st.dev.usage < 300 * 1048576) mcWarnOnce('dev', '🔴 На устройстве заканчивается свободное место: осталось ' + mb(st.dev.quota - st.dev.usage) + ' МБ.');
}

// ═══════════════════════════════════════════
//  ЗАЩИТА ПОСЛЕДНЕЙ КОПИИ
//  Облако стирает файл, когда все получатели его забрали. Поэтому, если файл убрали с устройства
//  (кэш вытеснил или пользователь удалил), отметка «получено» снимается — тогда облако его не стирает.
// ═══════════════════════════════════════════
async function mcRetract(urls) {
  try {
    if(typeof sb === 'undefined' || typeof currentUser === 'undefined' || !currentUser || !currentUser.id || !navigator.onLine) return false;
    const paths = urls.map(mcPathOf).filter(Boolean);
    for(let i = 0; i < paths.length; i += 100) {
      const { error } = await sb.from('attachment_receipts').delete().eq('user_id', currentUser.id).in('path', paths.slice(i, i + 100));
      if(error) { console.log('retract error:', error.message); return false; }
    }
    return true;
  } catch(e) { return false; }
}
async function mcSyncEvictions() {
  try {
    const db = await mcMediaDb();
    const ev = (await mcIdxAll()).filter(x => x.url.indexOf('__ev__') === 0).slice(0, 200);
    if(!ev.length) return;
    if(!(await mcRetract(ev.map(x => x.url.slice(6))))) return;
    const t = db.transaction('idx', 'readwrite');
    ev.forEach(x => t.objectStore('idx').delete(x.url));
  } catch(e) {}
}
// есть ли файл ещё в облаке: dead — нет, unknown — не удалось проверить
async function mcCloudCheck(urls) {
  const dead = [], unknown = [];
  let i = 0;
  const worker = async () => {
    while(i < urls.length) {
      const u = urls[i++];
      if(!MC_ATT_RE.test(u)) continue;
      try {
        const r = await fetch(u, { method: 'HEAD', mode: 'cors', cache: 'no-store' });
        if(r.status === 404 || r.status === 400) dead.push(u); else if(!r.ok) unknown.push(u);
      } catch(e) { unknown.push(u); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, urls.length) }, worker));
  return { dead, unknown };
}
// у отправителя свой файл должен сразу лежать на устройстве (отметку «получено» мы ему ставим сразу)
async function mcCacheOwn(url, file) {
  const db = await mcMediaDb();
  const t = db.transaction(['files', 'idx'], 'readwrite');
  t.objectStore('files').put({ url, blob: file, type: file.type || 'application/octet-stream' });
  t.objectStore('idx').put({ url, size: file.size, t: Date.now(), a: Date.now(), rep: true });
  t.objectStore('idx').delete('__ev__' + url);
  await _mcTx(t); // ошибка записи (в том числе «нет места») доходит до вызвавшего
}

// ═══════════════════════════════════════════
//  ОТМЕТКИ «ФАЙЛ ПОЛУЧЕН НА УСТРОЙСТВО»
//  Когда файл сохранился на устройстве, в таблицу attachment_receipts пишется «этот пользователь его получил».
//  Ночная очистка стирает файл из облака, когда его получили все участники (см. функцию cleanup-attachments).
// ═══════════════════════════════════════════
function mcPathOf(url) {
  const u = String(url || '');
  if(!MC_ATT_RE.test(u)) return null;
  try { return decodeURIComponent(u.split('/attachments/')[1].split('?')[0]); } catch(e) { return null; }
}
async function mcReportReceipts() {
  try {
    if(!navigator.onLine || typeof sb === 'undefined' || typeof currentUser === 'undefined' || !currentUser || !currentUser.id) return;
    const all = await mcIdxAll();
    const fresh = all.filter(x => mcIsRec(x) && !x.rep && mcPathOf(x.url)).slice(0, 200);
    if(!fresh.length) return;
    const rows = fresh.map(x => ({ path: mcPathOf(x.url), user_id: currentUser.id }));
    const { error } = await sb.from('attachment_receipts').upsert(rows, { onConflict: 'path,user_id', ignoreDuplicates: true });
    if(error) { console.log('receipts error:', error.message); return; }
    await mcIdxPatch(fresh.map(x => x.url), { rep: true });
  } catch(e) {}
}
setInterval(mcReportReceipts, 60000);
setTimeout(mcReportReceipts, 12000);

// файл удалён из облака (срок вышел) и на этом устройстве его нет: вместо «битой» картинки показываем заглушку
const MC_GONE_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="#2a2a2a"/><g fill="none" stroke="#8a8a8a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M70 150a26 26 0 0 1-3-51.8A34 34 0 0 1 132 90a28 28 0 0 1 6 60z"/><path d="M100 112l40 40M140 112l-40 40" stroke="#c85a5a"/></g><text x="120" y="190" font-size="15" fill="#aaa" text-anchor="middle" font-family="sans-serif">Файла нет в облаке</text><text x="120" y="214" font-size="14" fill="#e8c56a" text-anchor="middle" font-family="sans-serif">нажмите — запросить</text></svg>');
document.addEventListener('error', e => {
  const el = e.target;
  if(!el || !/^(IMG|VIDEO|AUDIO)$/.test(el.tagName) || el.dataset.gone) return;
  const src = el.currentSrc || el.src || '';
  if(!MC_ATT_RE.test(src)) return;
  el.dataset.gone = '1'; el.dataset.src0 = src; // адрес файла: по нажатию его можно запросить с другого своего устройства (29 ноября)
  mcLocalBlob(src).then(b => { // копия есть на этом устройстве (например, фото, перенесённое из карточки) — показываем её
    if(b) { el.dataset.gone = 'here'; el.src = URL.createObjectURL(b); return; }
    if(el.tagName === 'IMG') el.src = MC_GONE_IMG;
    el.title = 'Файла нет в облаке и на этом устройстве. Нажмите, чтобы запросить с другого своего устройства';
    el.style.cursor = 'pointer';
  });
}, true);

// ═══════════════════════════════════════════
//  ХРАНИЛИЩЕ ОРИГИНАЛОВ (💎)
//  Снимки и ролики, снятые камерой внутри приложения, можно оставить на устройстве в исходном качестве,
//  а в облако отправить сжатую копию. Оригиналы лежат в отдельной базе 'mc-vault' и сами никогда не удаляются.
//  meta — описание (быстро читается), orig — сам файл.
// ═══════════════════════════════════════════
let _mcVaultP = null;
function mcVaultDb() {
  if(_mcVaultP) return _mcVaultP;
  _mcVaultP = new Promise((res, rej) => {
    const r = indexedDB.open('mc-vault', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('orig', { keyPath: 'id' });
      d.createObjectStore('meta', { keyPath: 'id' }).createIndex('url', 'url');
    };
    r.onsuccess = () => res(r.result); r.onerror = () => { _mcVaultP = null; rej(r.error); };
  });
  return _mcVaultP;
}
const _mcIdb = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const _mcTx = t => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
async function mcVaultPut(file, kind) {
  const db = await mcVaultDb(), id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const t = db.transaction(['orig', 'meta'], 'readwrite');
  t.objectStore('orig').put({ id, blob: file });
  t.objectStore('meta').put({ id, name: file.name || (kind === 'video' ? 'video' : 'photo'), type: file.type || '', size: file.size, ts: Date.now(), kind: kind || '', url: null });
  await _mcTx(t);
  return id;
}
async function mcVaultLink(id, url) {
  const db = await mcVaultDb();
  const t = db.transaction('meta', 'readwrite'), st = t.objectStore('meta');
  const r = await _mcIdb(st.get(id));
  if(r) st.put({ ...r, url });
  await _mcTx(t);
}
// привязка оригинала: origOf — «оригинал до правки» для этого адреса; url — обычный оригинал снимка
async function mcVaultSetOrigOf(id, origOf, url) {
  const db = await mcVaultDb();
  const t = db.transaction('meta', 'readwrite'), st = t.objectStore('meta');
  const r = await _mcIdb(st.get(id));
  if(r) st.put({ ...r, origOf: origOf || null, url: url || null });
  await _mcTx(t);
}
async function mcVaultMeta() {
  try { const db = await mcVaultDb(); return await _mcIdb(db.transaction('meta').objectStore('meta').getAll()); } catch(e) { return []; }
}
async function mcVaultStats() {
  const m = await mcVaultMeta();
  return { count: m.length, bytes: m.reduce((s, x) => s + (x.size || 0), 0) };
}
async function _mcVaultFile(db, id, m) {
  const o = await _mcIdb(db.transaction('orig').objectStore('orig').get(id));
  return o ? new File([o.blob], m.name, { type: m.type || o.blob.type }) : null;
}
// оригинал по адресу копии в облаке (или null)
async function mcVaultBlobByUrl(url) {
  try {
    if(!url || !MC_ATT_RE.test(url)) return null;
    const db = await mcVaultDb();
    const m = await _mcIdb(db.transaction('meta').objectStore('meta').index('url').get(url));
    return m ? await _mcVaultFile(db, m.id, m) : null;
  } catch(e) { return null; }
}
window.mcVaultBlobByUrl = mcVaultBlobByUrl;
// все оригиналы в виде {url, name} для «Сохранить в ZIP»
async function mcVaultAllItems() {
  const db = await mcVaultDb(), out = [];
  for(const m of await mcVaultMeta()) {
    const f = await _mcVaultFile(db, m.id, m);
    if(f) out.push({ url: URL.createObjectURL(f), name: m.name });
  }
  setTimeout(() => out.forEach(x => { try { URL.revokeObjectURL(x.url); } catch(e) {} }), 20 * 60000);
  return out;
}

// ── Вопрос после съёмки ──
const _mcCapPend = new Map(); // ключ файла → id оригинала, пока файл не загрузился в облако
const mcCapKey = f => (f.name || '') + '|' + f.size + '|' + f.lastModified;
function mcCapMode() { try { return localStorage.getItem('mc_cap_mode') || 'ask'; } catch(e) { return 'ask'; } }
function mcCapAsk(kind, file, canEdit) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:inherit';
    const mb = (file.size / 1048576).toFixed(1);
    const b = 'width:100%;border-radius:12px;padding:13px 12px;font-size:14px;cursor:pointer;font-family:inherit;text-align:left;line-height:1.35;border:1px solid #555;background:#2a2a2a;color:#eee';
    ov.innerHTML = '<div style="background:#1c1c1c;color:#eee;border-radius:16px;padding:18px 16px;max-width:380px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.6)">' +
      '<div style="font-size:16px;font-weight:700;margin-bottom:4px">' + (kind === 'video' ? '🎥 Ролик снят' : '📷 Снимок сделан') + ' · ' + mb + ' МБ</div>' +
      '<div style="font-size:12px;opacity:.7;margin-bottom:12px">В облако всегда уходит сжатая копия (фото до 1920 px). Что сделать с оригиналом?</div>' +
      '<button id="mc-cap-o" style="' + b + ';background:#B8892B;color:#111;border-color:#B8892B;font-weight:600;margin-bottom:8px">💎 Оставить оригинал на устройстве<br><span style="font-weight:400;font-size:12px">и отправить сжатую копию</span></button>' +
      '<button id="mc-cap-s" style="' + b + '">☁ Только сжатая копия<br><span style="opacity:.7;font-size:12px">оригинал не сохранять</span></button>' +
      (canEdit ? '<button id="mc-cap-e" style="' + b + ';margin-top:8px;text-align:center">✎ Править фото</button>' : '') +
      '<label style="display:flex;align-items:center;gap:8px;margin-top:12px;font-size:13px;opacity:.85"><input type="checkbox" id="mc-cap-r"> Запомнить выбор (меняется в Галерее ⚙)</label></div>';
    document.body.appendChild(ov);
    const fin = mode => { const r = ov.querySelector('#mc-cap-r').checked; ov.remove(); resolve({ mode, remember: r }); };
    ov.querySelector('#mc-cap-o').onclick = () => fin('orig');
    ov.querySelector('#mc-cap-s').onclick = () => fin('small');
    const ce = ov.querySelector('#mc-cap-e'); if(ce) ce.onclick = () => { ov.remove(); resolve({ mode: 'edit' }); };
  });
}
// правка снимка до отправки: вернёт исправленный файл или null, если закрыли без сохранения
function mcEditReturn(file) {
  return new Promise(resolve => {
    const u = URL.createObjectURL(file);
    window.mcPhotoEdit(u, { name: file.name, custom: async f => { resolve(f); }, onClose: () => resolve(null) }).then(() => setTimeout(() => URL.revokeObjectURL(u), 60000), () => resolve(null));
  });
}
// вызывается для каждого снимка/ролика, снятого через камеру приложения
async function mcCapFlow(kind, file, deliver) {
  try {
    let mode = mcCapMode(), raw = file;
    const canEdit = kind === 'photo' && typeof window.mcPhotoEdit === 'function' && /^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '');
    if(mode === 'ask') {
      for(;;) {
        const r = await mcCapAsk(kind, file, canEdit);
        if(r.mode === 'edit') { const f = await mcEditReturn(file); if(f) file = f; continue; }
        mode = r.mode;
        if(r.remember) { try { localStorage.setItem('mc_cap_mode', mode); } catch(e) {} }
        break;
      }
    }
    if(mode === 'orig') { // оригинал — то, что снято камерой, до правок
      try { _mcCapPend.set(mcCapKey(file), await mcVaultPut(raw, kind)); }
      catch(e) { if(mcIsQuota(e)) { try { mcNoSpace('оригинал не сохранён'); } catch(_) {} } else try { toast('Не удалось сохранить оригинал на устройстве. Отправляю только копию.', true); } catch(_) {} }
    }
  } catch(e) {}
  deliver(file);
}

// ═══════════════════════════════════════════
//  РЕЗЕРВНАЯ КОПИЯ
//  Всё содержимое всех кабинетов: карточки (текст, cards.json) и файлы, разложенные по папкам кабинетов и карточек.
//  Если у файла есть оригинал 💎 — в резерв кладётся оригинал. Куда: папка на компьютере или ZIP (на телефоне — по частям через «Поделиться»).
//  Раз в месяц приложение напоминает сделать копию.
// ═══════════════════════════════════════════
const MC_BK_DAYS = 30;
const mcBkGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch(e) { return null; } };
const mcBkSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e) {} };
const mcSafe = (s, n) => (String(s || '').replace(/[\\\/:*?"<>|\r\n\t]/g, '_').trim().slice(0, n || 80)) || '_';
const mcFmtMB = b => (b / 1048576 < 10 ? Math.round(b / 104857.6) / 10 : Math.round(b / 1048576)) + ' МБ';
let _mcBkBusy = false;

function mcBkDialog(html) { // общая оболочка окон резервного копирования
  const ov = document.createElement('div');
  ov.setAttribute('data-mc-bk', '1');
  ov.style.cssText = 'position:fixed;inset:0;z-index:100002;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:inherit';
  ov.innerHTML = '<div style="background:#1c1c1c;color:#eee;border-radius:16px;padding:18px 16px;max-width:400px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.6);max-height:90vh;overflow:auto">' + html + '</div>';
  document.body.appendChild(ov);
  return ov;
}
const MC_BK_BTN = 'width:100%;border-radius:12px;padding:13px 12px;font-size:14px;cursor:pointer;font-family:inherit;text-align:left;line-height:1.35;border:1px solid #555;background:#2a2a2a;color:#eee;margin-top:8px';
const MC_BK_GOLD = ';background:#B8892B;color:#111;border-color:#B8892B;font-weight:600';

async function mcVaultGet(url) { // оригинал и его описание по адресу копии в облаке
  try {
    if(!url || !MC_ATT_RE.test(url)) return null;
    const db = await mcVaultDb();
    const m = await _mcIdb(db.transaction('meta').objectStore('meta').index('url').get(url));
    if(!m) return null;
    const f = await _mcVaultFile(db, m.id, m);
    return f ? { meta: m, file: f } : null;
  } catch(e) { return null; }
}
async function mcBkBlob(url) {
  const o = await mcVaultGet(url);
  if(o) return { blob: o.file, name: o.meta.name, vid: o.meta.id };
  const r = await fetch(url, url.startsWith('data:') ? undefined : { mode: 'cors' });
  if(!r.ok) throw new Error('http ' + r.status);
  return { blob: await r.blob() };
}

// ── куда писать ──
function mcBkFolderSink(root) {
  return {
    async write(path, blob) {
      const parts = path.split('/'); let d = root;
      for(let i = 0; i < parts.length - 1; i++) d = await d.getDirectoryHandle(parts[i], { create: true });
      const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
      const w = await fh.createWritable(); await w.write(blob); await w.close();
    },
    async finish() { return true; }
  };
}
const mcBkEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mcBkNat = () => !!(window.mcSysFolder && window.mcSysFolder.available && window.mcSysFolder.hasDirs);
function mcBkNativeSink(folder, root) { // телефон: пишем в выбранную папку через нативный плагин, вложенные папки создаются по пути
  const dirs = new Map();
  return {
    async write(path, blob) {
      const parts = path.split('/'), file = parts.pop(), dp = [root].concat(parts).join('/');
      let d = dirs.get(dp); if(!d) { d = await window.mcSysFolder.mkdirs(folder, dp); dirs.set(dp, d); }
      await window.mcSysFolder.write(folder, file, blob.type || 'application/octet-stream', blob, null, d);
    },
    async finish() { return true; }
  };
}
async function mcBkDeliver(out, fileName) { // отдать готовый ZIP: родное «Поделиться» → системное «Поделиться» → скачивание
  try {
    if(typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof mcNativeShareFile === 'function') { const sr = await mcNativeShareFile(out, 'mycards_backup.zip', fileName); if(sr === true) return true; if(sr === 'cancel') return false; }
  } catch(e) {}
  try {
    const f = new File([out], fileName, { type: 'application/zip' });
    if(mcIsMobile() && navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: fileName }); return true; }
  } catch(e) { if(e && e.name === 'AbortError') return false; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
function mcBkZipSink(limit, date, deliver) {
  let z = new (window.JSZip)(), bytes = 0, part = 0, ok = true;
  const flush = async final => {
    if(!bytes && !final) return;
    const out = await z.generateAsync({ type: 'blob', compression: 'STORE' });
    part++;
    const name = 'Резерв ' + date + (final && part === 1 ? '' : ' часть ' + part) + '.zip';
    try { toast('📦 Сохраняю ' + name + ' (' + mcFmtMB(out.size) + ')'); } catch(e) {}
    if(!(await deliver(out, name))) ok = false;
    z = new (window.JSZip)(); bytes = 0;
  };
  return {
    async write(path, blob) { z.file(path, blob); bytes += blob.size; if(bytes >= limit) await flush(false); },
    async finish() { await flush(true); return ok; }
  };
}

// ── окно выбора места ──
function mcBkAskDest(stats) {
  return new Promise(resolve => {
    const natDir = mcBkNat(), canDir = !!window.showDirectoryPicker || natDir, mobile = mcIsMobile();
    const ov = mcBkDialog(
      '<div style="font-size:16px;font-weight:700">🛡 Куда сохранить резервную копию?</div>' +
      '<div style="font-size:12px;opacity:.7;margin-top:4px">Файлы разложатся по папкам кабинетов и карточек.</div>' +
      '<div style="margin-top:10px"><div style="font-size:12px;opacity:.7;margin-bottom:4px">Что копировать</div><select id="bk-sc" style="width:100%;background:#2a2a2a;color:#eee;border:1px solid #555;border-radius:10px;padding:10px;font-size:14px;font-family:inherit">' +
      '<option value="all">Всё: все кабинеты' + (stats.orig ? ' и оригиналы 💎 (' + stats.orig + ', ' + mcFmtMB(stats.origBytes) + ')' : '') + '</option>' +
      (typeof spaces !== 'undefined' ? spaces.map(s => '<option value="sp:' + mcBkEsc(s.id) + '">Только кабинет: ' + mcBkEsc(s.name || 'Кабинет') + '</option>').join('') : '') +
      '<option value="d:7">Файлы за последние 7 дней</option><option value="d:30">Файлы за последние 30 дней</option>' +
      (stats.orig ? '<option value="orig">Только оригиналы 💎</option>' : '') +
      '</select></div>' +
      (canDir ? '<button id="bk-dir" style="' + MC_BK_BTN + MC_BK_GOLD + '">📁 Папка на этом устройстве<br><span style="font-weight:400;font-size:12px">' + (natDir && window.mcSysFolder.get() ? 'в папку «' + mcBkEsc(window.mcSysFolder.get().name) + '» создам «Мои карточки — резерв»' : 'выбери любую папку, внутри создам «Мои карточки — резерв»') + '</span></button>' + (natDir && window.mcSysFolder.get() ? '<button id="bk-dir2" style="' + MC_BK_BTN + ';text-align:center;padding:9px 12px;font-size:13px">Другая папка…</button>' : '') : '') +
      '<button id="bk-zip" style="' + MC_BK_BTN + (canDir ? '' : MC_BK_GOLD) + '">' + (mobile ? '📤 Отправить / сохранить файлами<br><span style="font-weight:400;font-size:12px">откроется меню телефона: Google Диск, Файлы, Telegram… Копия идёт частями по ~100 МБ' : '📦 ZIP-файл(ы)<br><span style="font-weight:400;font-size:12px">скачаются в «Загрузки», большие копии — несколькими частями') + '</span></button>' +
      (mobile && !canDir ? '<div style="font-size:11px;opacity:.6;margin-top:8px">Выбор папки на телефоне появится в следующем обновлении приложения.</div>' : '') +
      '<button id="bk-x" style="' + MC_BK_BTN + ';text-align:center">Отмена</button>');
    const done = v => { const sc = (ov.querySelector('#bk-sc') || {}).value || 'all'; ov.remove(); resolve(v && Object.assign(v, { scope: sc })); };
    ov.querySelector('#bk-x').onclick = () => done(null);
    ov.querySelector('#bk-zip').onclick = () => done({ mode: 'zip', limit: (mobile ? 100 : 500) * 1048576 });
    const bd = ov.querySelector('#bk-dir');
    if(bd && natDir) { // телефон: прежняя папка из настроек или выбор новой
      bd.onclick = async () => { const f = await window.mcSysFolder.ensure(); if(f) done({ mode: 'folder', native: true, folder: f }); };
      const b2 = ov.querySelector('#bk-dir2');
      if(b2) b2.onclick = async () => { const f = await window.mcSysFolder.pick(); if(f) done({ mode: 'folder', native: true, folder: f }); };
    } else if(bd) bd.onclick = async () => { try { const dir = await window.showDirectoryPicker({ mode: 'readwrite' }); done({ mode: 'folder', dir }); } catch(e) { /* выбор папки отменён: остаёмся в окне */ } };
  });
}
function mcBkProgress() {
  const ov = mcBkDialog('<div style="font-size:16px;font-weight:700">🛡 Делаю резервную копию</div><div id="bk-t" style="font-size:13px;margin:10px 0 6px;word-break:break-all">Готовлю…</div><div style="height:8px;background:#333;border-radius:4px;overflow:hidden"><div id="bk-b" style="height:100%;width:0;background:#B8892B"></div></div><div style="font-size:11px;opacity:.6;margin-top:8px">Не закрывай приложение, пока копия не готова.</div><button id="bk-c" style="' + MC_BK_BTN + ';text-align:center">Отменить</button>');
  const o = { cancelled: false, set(i, n, t) { ov.querySelector('#bk-t').textContent = i + ' из ' + n + ' · ' + t; ov.querySelector('#bk-b').style.width = Math.round(n ? i / n * 100 : 0) + '%'; }, close() { ov.remove(); } };
  ov.querySelector('#bk-c').onclick = () => { o.cancelled = true; ov.querySelector('#bk-t').textContent = 'Останавливаю…'; };
  return o;
}

// ── сама копия ──
async function mcBackupRun(dest) {
  const ui = mcBkProgress(), now = Date.now(), date = new Date(now).toISOString().slice(0, 10);
  const root = 'Мои карточки — резерв ' + date;
  const manifest = { app: 'Мои карточки', version: 1, created: new Date(now).toISOString(), spaces: [], files: [], missing: [] };
  let sink;
  try {
    window._mcWork = 'Резервная копия…'; try { if(window.mcKeepSync) window.mcKeepSync(); } catch(_) {}
    sink = dest.mode === 'folder' ? (dest.native ? mcBkNativeSink(dest.folder, root) : mcBkFolderSink(await dest.dir.getDirectoryHandle(root, { create: true }))) : mcBkZipSink(dest.limit, date, mcBkDeliver);
    if(dest.mode === 'zip' && typeof window.JSZip === 'undefined') throw new Error('Архиватор не загрузился');
    let all = await mcAllCardsForMedia(true);
    const sc = String(dest.scope || 'all'), cutoff = sc.indexOf('d:') === 0 ? now - (+sc.slice(2)) * 864e5 : 0, origOnly = sc === 'orig';
    if(sc.indexOf('sp:') === 0) all = all.filter(c => String(c.space_id || 'personal') === sc.slice(3));
    const vurls = origOnly ? new Set((await mcVaultMeta()).map(m => m.url).filter(Boolean)) : null;
    const attOk = c => a => (!cutoff || (a.ts || Date.parse(c.created_at || '') || 0) >= cutoff) && (!origOnly || vurls.has(String(a.data || '')));
    if(cutoff || origOnly) all = all.filter(c => mcAttsOfCard(c).some(attOk(c))); // в частичную копию попадают только карточки с нужными файлами
    manifest.scope = sc;
    const names = new Map((typeof spaces !== 'undefined' ? spaces : []).map(s => [s.id, s.name || 'Кабинет']));
    const by = new Map();
    all.forEach(c => { const k = c.space_id || 'personal'; if(!by.has(k)) by.set(k, []); by.get(k).push(c); });
    // список задач
    const usedSp = new Set(), tasks = [], seenUrl = new Set();
    for(const [k, list] of by) {
      let sp = mcSafe(k === 'personal' ? 'Личный кабинет' : names.get(k) || 'Кабинет', 50);
      if(usedSp.has(sp)) sp += ' (' + String(k).slice(0, 4) + ')'; usedSp.add(sp);
      manifest.spaces.push({ id: k, name: sp, cards: list.length });
      tasks.push({ json: sp + '/cards.json', data: list });
      list.forEach(c => {
        const dir = sp + '/' + mcSafe(c.title || 'Без названия', 50) + ' [' + String(c.id).slice(0, 6) + ']', used = new Set();
        mcAttsOfCard(c).filter(attOk(c)).forEach(a => {
          const u = String(a.data || ''); if(!u || seenUrl.has(u)) return; seenUrl.add(u);
          if(!MC_ATT_RE.test(u) && !u.startsWith('data:')) return;
          let raw = a.name; if(!raw) { try { raw = decodeURIComponent(u.split('?')[0].split('/').pop() || 'file').replace(/^[A-Za-z0-9]{6,}_/, ''); } catch(_) { raw = 'file'; } }
          let n = mcSafe(raw, 90);
          tasks.push({ url: u, dir, n, used });
        });
      });
    }
    // оригиналы без привязки к карточке
    const loose = (sc === 'all' || origOnly) ? (await mcVaultMeta()).filter(m => !m.url) : [];
    const total = tasks.filter(t => t.url).length + loose.length;
    if(!total && sc !== 'all') { ui.close(); try { toast('По выбранному нет файлов для копии'); } catch(_) {} return; }
    let i = 0, bytes = 0; const vids = [];
    const uniq = (n, used) => { if(!used.has(n)) { used.add(n); return n; } const d = n.lastIndexOf('.'), a = d > 0 ? n.slice(0, d) : n, b = d > 0 ? n.slice(d) : ''; let k = 2; while(used.has(a + ' (' + k + ')' + b)) k++; const r = a + ' (' + k + ')' + b; used.add(r); return r; };
    for(const t of tasks) {
      if(ui.cancelled) break;
      if(t.json) { await sink.write(t.json, new Blob([JSON.stringify(t.data, null, 1)], { type: 'application/json' })); continue; }
      ui.set(++i, total, t.n);
      try {
        const g = await mcBkBlob(t.url);
        const name = uniq(g.name ? mcSafe(g.name, 90) : /\.[A-Za-z0-9]{2,5}$/.test(t.n) ? t.n : t.n + (g.blob.type === 'image/jpeg' ? '.jpg' : ''), t.used);
        await sink.write(t.dir + '/' + name, g.blob);
        bytes += g.blob.size; if(g.vid) vids.push(g.vid);
        manifest.files.push({ url: t.url.startsWith('data:') ? 'data' : t.url, path: t.dir + '/' + name, size: g.blob.size, original: !!g.vid });
      } catch(e) { manifest.missing.push(t.url.startsWith('data:') ? 'data' : t.url); }
    }
    const dbv = loose.length ? await mcVaultDb() : null, usedL = new Set();
    for(const m of loose) {
      if(ui.cancelled) break;
      ui.set(++i, total, m.name);
      try {
        const f = await _mcVaultFile(dbv, m.id, m);
        if(f) { await sink.write('Оригиналы без привязки/' + uniq(mcSafe(m.name, 90), usedL), f); bytes += f.size; vids.push(m.id); manifest.files.push({ url: null, path: 'Оригиналы без привязки/' + m.name, size: f.size, original: true }); }
      } catch(e) { manifest.missing.push(m.name); }
    }
    if(ui.cancelled) { ui.close(); try { toast('Резервная копия отменена'); } catch(e) {} return; }
    await sink.write('backup.json', new Blob([JSON.stringify(manifest, null, 1)], { type: 'application/json' }));
    const ok = await sink.finish();
    ui.close();
    if(!ok) { toast('Копия не сохранена: отправка была отменена', true); return; }
    await mcVaultMark(vids, now);
    if(sc === 'all') mcBkSet('mc_bk_last', { ts: now, files: manifest.files.length, bytes, mode: dest.mode, missing: manifest.missing.length });
    toast('✓ Резервная копия готова: ' + manifest.files.length + ' файлов, ' + mcFmtMB(bytes) + (manifest.missing.length ? '. Не удалось взять: ' + manifest.missing.length : ''), !!manifest.missing.length);
  } catch(e) {
    try { ui.close(); } catch(_) {}
    try { toast('Не удалось сделать копию: ' + String((e && e.message) || e).slice(0, 100), true); } catch(_) {}
  } finally { window._mcWork = null; }
}
const mcIsApk = () => typeof window.isNativeApp === 'function' && window.isNativeApp();
async function mcBackupStart() {
  if(_mcBkBusy) return;
  if(mcIsApk() && typeof window.mcNativeShareFile !== 'function') { // в старом APK большие файлы нельзя передавать через мост Android: приложение вылетает по памяти. Включим вместе с плагином «Поделиться» в следующей сборке APK
    const ov = mcBkDialog('<div style="font-size:16px;font-weight:700">🛡 Резервная копия на телефоне</div><div style="font-size:13px;margin-top:8px;line-height:1.5">В приложении на телефоне резервная копия пока недоступна: для неё нужен новый компонент, он войдёт в следующее обновление APK. Сделай копию на компьютере: в Галерее ⚙ → «Резерв».</div><button id="bk-ok" style="' + MC_BK_BTN + ';text-align:center">Понятно</button>');
    ov.querySelector('#bk-ok').onclick = () => ov.remove();
    return;
  }
  _mcBkBusy = true;
  try {
    const v = await mcVaultStats();
    const dest = await mcBkAskDest({ orig: v.count, origBytes: v.bytes });
    if(!dest) { mcBkSet('mc_bk_snooze', Date.now() + 864e5); return; }
    await mcBackupRun(dest);
  } finally { _mcBkBusy = false; }
}

// ── какие оригиналы уже в резерве, и освобождение места ──
async function mcVaultMark(ids, ts) {
  if(!ids.length) return;
  const db = await mcVaultDb();
  const t = db.transaction('meta', 'readwrite'), st = t.objectStore('meta');
  ids.forEach(id => { const g = st.get(id); g.onsuccess = () => { if(g.result) st.put({ ...g.result, bk: ts }); }; });
  await _mcTx(t);
}
async function mcVaultBacked() {
  const m = (await mcVaultMeta()).filter(x => x.bk && x.kind !== 'big'); // большие файлы не освобождаем: на устройстве у них единственная копия
  return { count: m.length, bytes: m.reduce((s, x) => s + (x.size || 0), 0), ids: m.map(x => x.id) };
}
async function mcVaultFreeBacked() { // удаляет оригиналы, которые попали в резервную копию
  const b = await mcVaultBacked();
  if(!b.ids.length) return b;
  const db = await mcVaultDb();
  const t = db.transaction(['orig', 'meta'], 'readwrite');
  b.ids.forEach(id => { t.objectStore('orig').delete(id); t.objectStore('meta').delete(id); });
  await _mcTx(t);
  return b;
}

// ── напоминание раз в месяц ──
async function mcBackupRemind() {
  try {
    if(_mcBkBusy || mcIsApk() || document.hidden || typeof currentUser === 'undefined' || !currentUser || document.querySelector('[data-mc-bk]')) return;
    let first = mcBkGet('mc_bk_first');
    if(!first) { first = Date.now() - (MC_BK_DAYS - 7) * 864e5; mcBkSet('mc_bk_first', first); } // первое напоминание — через неделю после обновления
    const last = mcBkGet('mc_bk_last'), base = last ? last.ts : first;
    if(Date.now() < base + MC_BK_DAYS * 864e5 || Date.now() < (mcBkGet('mc_bk_snooze') || 0)) return;
    mcBkSet('mc_bk_snooze', Date.now() + 864e5); // пока окно открыто или закрыто крестиком — не чаще раза в сутки
    const v = await mcVaultStats();
    const ov = mcBkDialog(
      '<div style="font-size:16px;font-weight:700">🛡 Пора сделать резервную копию</div>' +
      '<div style="font-size:13px;margin-top:8px;line-height:1.5">' + (last ? 'Последняя копия была ' + new Date(last.ts).toLocaleDateString('ru') + '.' : 'Копию ещё ни разу не делали.') + ' Если удалить приложение или очистить данные браузера, файлы, которых нет в облаке' + (v.count ? ' (в том числе ' + v.count + ' оригиналов 💎)' : '') + ', будут утрачены. Советуем сохранить копию.</div>' +
      '<button id="bk-go" style="' + MC_BK_BTN + MC_BK_GOLD + '">Сохранить сейчас</button>' +
      '<button id="bk-w" style="' + MC_BK_BTN + ';text-align:center">Напомнить через неделю</button>');
    ov.querySelector('#bk-go').onclick = () => { ov.remove(); mcBackupStart(); };
    ov.querySelector('#bk-w').onclick = () => { mcBkSet('mc_bk_snooze', Date.now() + 7 * 864e5); ov.remove(); };
  } catch(e) {}
}
setTimeout(mcBackupRemind, 30000);
setInterval(mcBackupRemind, 3600000);


// ═══════════════════════════════════════════
//  НЕХВАТКА МЕСТА НА УСТРОЙСТВЕ
//  Браузер не сообщает, сколько на диске свободно: его «квота» — это 60% всего диска. Поэтому места
//  не хватает только по факту — при записи. Тогда свой файл остаётся в облаке (отметка «получено» не ставится)
//  и показывается предупреждение.
// ═══════════════════════════════════════════
const mcIsQuota = e => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message || e)));
function mcNoSpace(where) {
  window._mcNoSpace = Date.now();
  mcWarnOnce('nospace', '🔴 На устройстве не хватает места: ' + (where || 'файл не сохранён здесь') + '. Он остаётся в облаке. Освободите место на телефоне или компьютере, сделайте резервную копию (Галерея ⚙ → «Резерв») или уменьшите лимит. Подробно: ⚙ Настройки → «📊 Память».');
}
// проверка выбранного лимита: сколько места браузер вообще разрешает приложению
async function mcCapCheck(capMB) {
  try {
    const e = await navigator.storage.estimate(), u = await mcMediaUsage();
    const room = e.quota - (e.usage - u.bytes); // сколько может занять кэш вместе с тем, что уже лежит
    if(capMB * 1048576 > room) {
      await mcAlert('Браузер разрешает приложению занять не больше ' + mcFmtMB(Math.max(0, room)) + ' на этом устройстве, а выбран лимит ' + (capMB >= 1024 ? capMB / 1024 + ' ГБ' : capMB + ' МБ') + '.\n\nЛимит сохранён, но заполнится он не полностью. Когда место кончится, файлы останутся в облаке, а приложение предупредит.');
      return false;
    }
    if(capMB >= 1024) toast('Лимит ' + capMB / 1024 + ' ГБ. Свободное место на диске браузер не сообщает: если его не хватит, приложение предупредит, а файлы останутся в облаке.');
    return true;
  } catch(e) { return true; }
}
window.mcCapCheck = mcCapCheck;

// ═══════════════════════════════════════════
//  📊 ПАМЯТЬ: где и сколько хранится (устройство, облако, резерв) и где это посмотреть
//  Облако считает функция mc_usage() в базе (файл memory-usage.sql). Трафик за месяц знает только панель Supabase.
// ═══════════════════════════════════════════
const MC_FREE = { files: 1024 * 1048576, db: 500 * 1048576 }; // бесплатный тариф Supabase
async function mcMemoryData() {
  const r = { cfg: mcGalCfg() };
  try { r.cache = await mcMediaUsage(); } catch(e) {}
  try { r.vault = await mcVaultStats(); } catch(e) {}
  try { r.backed = await mcVaultBacked(); } catch(e) {}
  try { const e = await navigator.storage.estimate(); r.est = { usage: e.usage, quota: e.quota }; } catch(e) {}
  try { r.persist = navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch(e) {}
  try { if(typeof local !== 'undefined') { const c = await local.getAll('cards'); r.texts = { n: c.length, bytes: new Blob([JSON.stringify(c)]).size }; } } catch(e) {}
  r.bk = mcBkGet('mc_bk_last');
  try {
    if(navigator.onLine && typeof sb !== 'undefined') { const { data, error } = await sb.rpc('mc_usage'); if(error) throw error; r.cloud = data; }
  } catch(e) { r.cloudErr = /mc_usage|function|PGRST202|404/i.test(String((e && (e.code || e.message)) || e)) ? 'nofn' : 'net'; }
  return r;
}
async function mcMemoryOpen() {
  let ov = document.getElementById('mc-mem-ov'); if(ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'mc-mem-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;font-family:inherit'); // строкой: так окно закрывает общий «назад»
  ov.onclick = e => { if(e.target === ov) ov.remove(); };
  ov.innerHTML = '<div style="background:var(--s1);color:var(--t1);border:1px solid var(--b1);border-radius:14px;padding:30px;font-size:14px">Считаю…</div>';
  document.body.appendChild(ov);
  mcMemoryPaint(await mcMemoryData());
}
window.mcMemoryOpen = mcMemoryOpen;
function mcMemoryPaint(d) {
  const ov = document.getElementById('mc-mem-ov'); if(!ov) return;
  const E = mcBkEsc, F = b => b == null ? '—' : b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' ГБ' : mcFmtMB(b);
  const bar = (used, cap, col) => { const p = cap ? Math.min(1, used / cap) : 0; return '<div style="height:8px;border-radius:5px;background:var(--s2);overflow:hidden;margin:4px 0 9px"><i style="display:block;height:100%;width:' + Math.max(p > 0 ? 2 : 0, Math.round(p * 100)) + '%;background:' + (p >= .95 ? '#e06060' : p >= .8 ? '#e88a3a' : col) + '"></i></div>'; };
  const line = (ic, name, val, note) => '<div style="display:flex;gap:8px;align-items:baseline;font-size:13.5px"><span>' + ic + ' ' + name + '</span><span style="margin-left:auto;white-space:nowrap">' + val + '</span></div>' + (note ? '<div style="font-size:11.5px;color:var(--t3);margin:1px 0 8px;line-height:1.4">' + note + '</div>' : '');
  const lb = t => '<div style="font-size:11px;color:var(--t3);text-transform:uppercase;letter-spacing:.05em;margin:14px 0 7px">' + t + '</div>';
  const btn = 'background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:7px 11px;font-size:12.5px;cursor:pointer;font-family:inherit';
  const cap = d.cfg.capMB * 1048576, c = d.cache || {}, v = d.vault || {}, cl = d.cloud;
  let h = '<div style="padding:16px 18px 4px;font-size:17px;font-weight:700">📊 Память</div><div style="overflow:auto;min-height:0;padding:0 18px 8px">';
  if(window._mcNoSpace && Date.now() - window._mcNoSpace < 864e5) h += '<div style="margin:8px 0;padding:8px 10px;border-radius:10px;border:1px solid #e06060;font-size:12.5px;line-height:1.5">🔴 Сегодня на этом устройстве не хватило места для файла. Он остался в облаке. Освободите место на устройстве, сделайте резерв или уменьшите лимит.</div>';
  h += lb('Это устройство');
  h += line('🗂', 'Кэш просмотра', F(c.bytes) + ' из ' + F(cap), (c.files || 0) + ' файлов' + (c.pinned ? ' · 📌 ' + c.pinned + ' закреплено (последние копии, не вытесняются)' : '') + '. Сжатые копии из карточек и чатов. При лимите старое вытесняется само, если копия есть в облаке.') + bar(c.bytes || 0, cap, '#e8c56a');
  h += '<div style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:-2px 0 10px">Лимит кэша <select id="mem-cap" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:6px;padding:4px">' + [300, 500, 1024, 2048].map(m => '<option value="' + m + '"' + (m === d.cfg.capMB ? ' selected' : '') + '>' + (m >= 1024 ? m / 1024 + ' ГБ' : m + ' МБ') + '</option>').join('') + '</select></div>';
  h += line('💎', 'Оригиналы', F(v.bytes || 0), (v.count || 0) + ' файлов. Снятое камерой приложения в полном качестве. Само не удаляется' + (v.bytes >= 1536 * 1048576 ? ' — <b style="color:#e88a3a">много, сделайте резерв и освободите место</b>' : '') + '.');
  if(d.texts) h += line('📝', 'Тексты карточек', F(d.texts.bytes), d.texts.n + ' карточек для работы без интернета.');
  if(d.est) h += line('🧮', 'Всего занято приложением', F(d.est.usage), 'Браузер разрешает приложению до ' + F(d.est.quota) + ' (это 60% всего диска). Сколько на диске свободно на самом деле, браузер не сообщает: смотрите в настройках устройства.' + (d.persist === false ? ' <b style="color:#e88a3a">Браузер может сам очистить данные при нехватке места</b> — установите приложение на экран или сделайте резерв.' : d.persist ? ' Хранилище защищено от автоочистки браузером.' : ''));
  h += lb('Облако (Supabase, бесплатный тариф)');
  if(cl) {
    h += line('☁', 'Файлы', F(cl.files_bytes) + ' из 1 ГБ', (cl.files_count || 0) + ' файлов. Временные копии: удаляются, когда все получили, и не позже 60 дней.' + (cl.my_bytes != null ? ' Ваших: ' + F(cl.my_bytes) + '.' : '')) + bar(cl.files_bytes || 0, MC_FREE.files, '#5b9ee8');
    h += line('🗄', 'База (тексты)', F(cl.db_bytes) + ' из 500 МБ', 'Карточки, записи, рубрики, история, события.') + bar(cl.db_bytes || 0, MC_FREE.db, '#5b9ee8');
  } else h += '<div style="font-size:12.5px;color:var(--t3);line-height:1.5;margin-bottom:6px">' + (d.cloudErr === 'nofn' ? 'Объём облака пока не виден: в Supabase нужно один раз выполнить файл <b>memory-usage.sql</b> (SQL Editor → Run).' : 'Нет связи с облаком — объём покажется, когда появится интернет.') + '</div>';
  h += line('⇅', 'Трафик за месяц', 'до 5 ГБ', 'Сколько скачано из облака, знает только панель Supabase: Organization → Usage.');
  h += lb('Резерв');
  h += line('🛡', 'Последняя копия', d.bk ? new Date(d.bk.ts).toLocaleDateString('ru') + ' · ' + d.bk.files + ' файлов' : 'ещё не делали');
  h += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 4px"><button id="mem-bk" style="' + btn + '">🛡 Сделать резерв</button>' + (d.backed && d.backed.count ? '<button id="mem-free" style="' + btn + '">Освободить ' + F(d.backed.bytes) + ' (оригиналы в резерве)</button>' : '') + '</div>';
  h += '<details style="margin-top:12px;border-top:1px solid var(--b1);padding-top:9px"><summary style="cursor:pointer;font-size:13.5px;font-weight:600">Где это посмотреть</summary><div style="font-size:12.5px;color:var(--t2);line-height:1.6;margin-top:6px">' +
    '<b>Телефон (APK):</b> Настройки Android → Приложения → Мои карточки → Хранилище. Свободное место — Настройки → Память.<br>' +
    '<b>Chrome (телефон и ПК):</b> Настройки → Конфиденциальность → Настройки сайтов → Данные сайтов → адрес приложения. На ПК ещё F12 → Application → Storage.<br>' +
    '<b>Облако:</b> supabase.com → проект → Storage → attachments (файлы); Database (размер базы); Organization → Usage (трафик, место, лимиты).<br>' +
    '<b>Резерв:</b> папка «Мои карточки — резерв ДАТА» там, куда вы его сохранили.</div></details>';
  h += '</div><div style="padding:10px 18px 14px;border-top:1px solid var(--b1);text-align:right"><button id="mem-x" style="' + btn + ';background:var(--accent);color:#0f0f0f;border:none;font-weight:700;padding:9px 18px">Закрыть</button></div>';
  ov.innerHTML = '<div style="background:var(--s1);color:var(--t1);border:1px solid var(--b1);border-radius:14px;width:min(460px,100%);max-height:92vh;display:flex;flex-direction:column;box-sizing:border-box">' + h + '</div>';
  const $ = id => ov.querySelector('#' + id);
  $('mem-x').onclick = () => ov.remove();
  $('mem-cap').onchange = async e => { const cfg = mcGalCfg(); cfg.capMB = +e.target.value; try { localStorage.setItem('mc_gal_cfg', JSON.stringify(cfg)); } catch(_) {} mcApplyCap(); await mcCapCheck(cfg.capMB); mcMemoryPaint(await mcMemoryData()); };
  $('mem-bk').onclick = () => { ov.remove(); mcBackupStart(); };
  const fr = $('mem-free'); if(fr) fr.onclick = async () => {
    if(!await mcAsk('Удалить с устройства ' + d.backed.count + ' оригинал(ов) (' + F(d.backed.bytes) + '), которые попали в резервную копию?\n\nСначала убедитесь, что файлы резерва лежат в нужном месте. Сжатые копии в карточках останутся.', 'Удалить', 'Отмена', true)) return;
    await mcVaultFreeBacked(); toast('Освобождено: ' + F(d.backed.bytes)); mcMemoryPaint(await mcMemoryData());
  };
}

// ===== Камера: снимок и запись ролика =====
// Телефон: родная камера Android (input capture). ПК: своё окно с веб-камерой.
// target — id скрытого input (положим файл в него и вызовем его onchange) или функция(file)
function mcIsMobile() {
  return !!window._mcNativeApp || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
function mcCamDeliver(target, file) {
  if (typeof target === 'function') { target(file); return; }
  const inp = document.getElementById(target);
  if (!inp) return;
  try {
    const dt = new DataTransfer(); dt.items.add(file); inp.files = dt.files;
    inp.dispatchEvent(new Event('change'));
  } catch (e) { toast('Не удалось передать файл: ' + e.message, true); }
}
function mcCam(kind, target) {
  // снятый файл сначала проходит через вопрос «оставить оригинал?» (mcCapFlow), потом попадает в поле загрузки
  const give = f => mcCapFlow(kind, f, x => { if (typeof target === 'function') target(x); else mcCamDeliver(target, x); });
  const useInput = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = kind === 'video' ? 'video/*' : 'image/*'; inp.setAttribute('capture', 'environment');
    inp.onchange = () => { if (inp.files && inp.files[0]) give(inp.files[0]); };
    inp.click();
  };
  if (mcIsMobile() || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { useInput(); return; }
  mcCamOpen(kind, give, useInput);
}
function mcCamOpen(kind, onFile, onFail) {
  if (document.getElementById('mc-cam-ov')) return;
  const isVid = kind === 'video';
  const ov = document.createElement('div');
  ov.id = 'mc-cam-ov';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;box-sizing:border-box;font-family:inherit;color:#eee';
  const btnCss = 'border:1px solid #555;background:#2a2a2a;color:#eee;border-radius:10px;padding:11px 20px;font-size:15px;cursor:pointer;font-family:inherit';
  ov.innerHTML =
    '<div id="mc-cam-title" style="font-size:15px;opacity:.85">' + (isVid ? '🎥 Запись видео' : '📷 Фото') + '</div>' +
    '<video id="mc-cam-live" autoplay playsinline muted style="max-width:min(92vw,900px);max-height:62vh;background:#000;border-radius:12px"></video>' +
    '<video id="mc-cam-rev" playsinline controls style="display:none;max-width:min(92vw,900px);max-height:62vh;background:#000;border-radius:12px"></video>' +
    '<img id="mc-cam-img" style="display:none;max-width:min(92vw,900px);max-height:62vh;border-radius:12px">' +
    '<div id="mc-cam-info" style="font-size:14px;min-height:20px;opacity:.85"></div>' +
    '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">' +
      '<select id="mc-cam-dev" style="' + btnCss + ';display:none;max-width:240px"></select>' +
      '<button id="mc-cam-go" style="' + btnCss + ';background:#B8892B;color:#111;border-color:#B8892B;font-weight:600">' + (isVid ? '⏺ Начать запись' : '📸 Снять') + '</button>' +
      '<button id="mc-cam-again" style="' + btnCss + ';display:none">↺ Переснять</button>' +
      '<button id="mc-cam-edit" style="' + btnCss + ';display:none">✎ Править</button>' +
      '<button id="mc-cam-use" style="' + btnCss + ';display:none;background:#B8892B;color:#111;border-color:#B8892B;font-weight:600">✓ Использовать</button>' +
      '<button id="mc-cam-x" style="' + btnCss + '">Отмена</button>' +
    '</div>';
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  const live = $('mc-cam-live'), rev = $('mc-cam-rev'), img = $('mc-cam-img'), info = $('mc-cam-info');
  const go = $('mc-cam-go'), again = $('mc-cam-again'), use = $('mc-cam-use'), dev = $('mc-cam-dev'), edit = $('mc-cam-edit');
  let stream = null, rec = null, chunks = [], result = null, timer = null, t0 = 0, closed = false, url = null;
  const MAX_SEC = 300;
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
  function stopStream() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
  function close() {
    if (closed) return; closed = true;
    clearInterval(timer);
    try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } } catch (e) {}
    stopStream();
    if (url) URL.revokeObjectURL(url);
    document.removeEventListener('keydown', onKey, true);
    ov.remove();
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
  document.addEventListener('keydown', onKey, true);
  async function start(deviceId) {
    stopStream();
    try {
      const v = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' };
      stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: isVid });
    } catch (e) {
      close();
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      toast(denied ? 'Нет доступа к камере. Разреши её значком 🔒 или 📷 в адресной строке браузера.' : 'Камера недоступна: ' + (e && e.message || e), true);
      if (!denied && onFail) onFail();
      return;
    }
    if (closed) { stopStream(); return; }
    live.srcObject = stream;
    try {
      const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      if (all.length > 1) {
        const cur = stream.getVideoTracks()[0].getSettings().deviceId;
        dev.innerHTML = all.map((d, i) => '<option value="' + d.deviceId + '"' + (d.deviceId === cur ? ' selected' : '') + '>' + (d.label || 'Камера ' + (i + 1)) + '</option>').join('');
        dev.style.display = '';
      }
    } catch (e) {}
  }
  dev.onchange = () => start(dev.value);
  function showResult(isVideoResult) {
    live.style.display = 'none'; go.style.display = 'none'; dev.style.display = 'none';
    again.style.display = ''; use.style.display = '';
    if (isVideoResult) { rev.style.display = ''; } else { img.style.display = ''; if (window.mcPhotoEdit) edit.style.display = ''; }
  }
  function retake() {
    result = null; info.textContent = '';
    if (url) { URL.revokeObjectURL(url); url = null; }
    rev.style.display = 'none'; img.style.display = 'none'; rev.removeAttribute('src');
    live.style.display = ''; go.style.display = ''; again.style.display = 'none'; use.style.display = 'none'; edit.style.display = 'none';
    go.textContent = isVid ? '⏺ Начать запись' : '📸 Снять'; go.dataset.rec = '';
    start(dev.value || '');
  }
  function stopRec() { clearInterval(timer); try { if (rec && rec.state === 'recording') rec.stop(); } catch (e) {} }
  go.onclick = () => {
    if (!stream) return;
    if (!isVid) {
      const c = document.createElement('canvas');
      c.width = live.videoWidth || 1280; c.height = live.videoHeight || 720;
      c.getContext('2d').drawImage(live, 0, 0, c.width, c.height);
      c.toBlob(b => {
        if (!b) { toast('Не удалось сделать снимок', true); return; }
        result = new File([b], 'photo_' + stamp() + '.jpg', { type: 'image/jpeg' });
        url = URL.createObjectURL(b); img.src = url;
        stopStream(); showResult(false);
      }, 'image/jpeg', 0.92);
      return;
    }
    if (go.dataset.rec === '1') { stopRec(); return; }
    const types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mt = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    try { rec = mt ? new MediaRecorder(stream, { mimeType: mt }) : new MediaRecorder(stream); }
    catch (e) { toast('Запись видео не поддерживается этим браузером', true); return; }
    chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      const type = (rec.mimeType || mt || 'video/webm').split(';')[0];
      const ext = type.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
      const b = new Blob(chunks, { type });
      if (!b.size) { toast('Запись пустая, попробуй ещё раз', true); retake(); return; }
      result = new File([b], 'video_' + stamp() + '.' + ext, { type });
      url = URL.createObjectURL(b); rev.src = url;
      stopStream(); info.textContent = '≈ ' + (b.size / 1048576).toFixed(1) + ' МБ';
      showResult(true);
    };
    rec.start(1000);
    go.dataset.rec = '1'; go.textContent = '⏹ Остановить'; dev.style.display = 'none';
    t0 = Date.now();
    timer = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      info.textContent = '🔴 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' (максимум 5 минут)';
      if (s >= MAX_SEC) stopRec();
    }, 500);
  };
  again.onclick = retake;
  edit.onclick = () => { // правка снятого фото до «Использовать»
    if (!result || !url) return;
    window.mcPhotoEdit(url, { name: result.name, custom: async f => { result = f; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); img.src = url; } });
  };
  use.onclick = () => { const f = result; close(); if (f) onFile(f); };
  $('mc-cam-x').onclick = close;
  start('');
}


// ═══════════════════════════════════════════
//  БОЛЬШИЕ ФАЙЛЫ НА УСТРОЙСТВЕ (15 ноября)
//  Ролик или аудио больше лимита не уходит в облако: лежит в хранилище оригиналов 💎 на этом устройстве (kind 'big').
//  В записи — обычное вложение с адресом «mcbig:<id>» и типом application/x-mc-big (везде рисуется как файл 📎),
//  ниже такая ссылка превращается в плитку, а нажатие открывает окно с кнопками по устройству.
//  fetch('mcbig:…') отдаёт файл из хранилища — так его берут ZIP, резерв, Word.
//  На компьютер — через «📤 Отправить на компьютер»: принятый файл ложится и в хранилище компьютера.
// ═══════════════════════════════════════════
const MC_BIG_TYPE = 'application/x-mc-big';
const _mcBigHave = new Set(); // адреса больших файлов, которые есть на этом устройстве
function mcDevId() { try { let d = localStorage.getItem('mc_dev_id'); if(!d) { d = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); localStorage.setItem('mc_dev_id', d); } return d; } catch(e) { return 'd'; } }
function mcDevName() {
  const nat = typeof window.isNativeApp === 'function' && window.isNativeApp();
  if(nat) return 'Телефон (приложение)';
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '') ? 'Телефон' : 'Компьютер';
}
const mcBigMB = b => { const m = (b || 0) / MC_MB; return (m >= 1024 ? (m / 1024).toFixed(1).replace('.', ',') + ' ГБ' : (m < 10 ? m.toFixed(1).replace('.', ',') : Math.round(m)) + ' МБ'); };
window.mcBigHas = url => _mcBigHave.has(url);
async function mcBigLoadHave() {
  try { (await mcVaultMeta()).forEach(m => { if(m.kind === 'big' && m.url) _mcBigHave.add(m.url); }); } catch(e) {}
  mcBigDecorate(true);
  try { if(_mcBigHave.size && typeof render === 'function') render(); } catch(e) {} // значки «на этом устройстве» на карточках
}
async function mcBigBlob(url) { // файл из хранилища по адресу «mcbig:…» или null
  try {
    const db = await mcVaultDb();
    const m = await _mcIdb(db.transaction('meta').objectStore('meta').index('url').get(url));
    return m ? await _mcVaultFile(db, m.id, m) : null;
  } catch(e) { return null; }
}
window.mcBigBlob = mcBigBlob;
async function mcBigStore(file) { // вызывает обёртка загрузки вместо отправки в облако
  let id;
  try { id = await mcVaultPut(file, 'big'); }
  catch(e) {
    if(mcIsQuota(e)) mcNoSpace('«' + (file.name || 'файл') + '» (' + mcBigMB(file.size) + ') не поместился');
    else setTimeout(() => { try { toast('Не удалось сохранить большой файл на устройстве', true); } catch(_) {} }, 300);
    throw new Error('file_too_big');
  }
  const url = 'mcbig:' + id;
  await mcVaultLink(id, url);
  _mcBigHave.add(url);
  const me = (typeof currentUser !== 'undefined' && currentUser) || {};
  const who = localStorage.getItem('mc_current_member') || me.display_name || '';
  setTimeout(() => { try { toast('Файл большой (' + mcBigMB(file.size) + '): хранится только на этом устройстве, в облако не отправляется'); } catch(_) {} }, 300);
  return {
    id: (typeof uid === 'function' ? uid() : id), name: file.name || ((file.type || '').startsWith('video/') ? 'video.mp4' : 'audio'),
    type: MC_BIG_TYPE, size: file.size, data: url, ts: Date.now(),
    big: { type: file.type || '', dev: mcDevId(), devName: mcDevName(), by: me.id || null, byName: who }
  };
}
// принятый на компьютере большой файл кладём в хранилище под тем же адресом — плитка здесь станет «Открыть»
async function mcBigImport(url, blob, name) {
  if(!url || String(url).indexOf('mcbig:') !== 0 || _mcBigHave.has(url)) return;
  const f = new File([blob], name || 'file', { type: blob.type || '' });
  const id = await mcVaultPut(f, 'big');
  await mcVaultLink(id, url);
  _mcBigHave.add(url);
  mcBigDecorate(true);
  try { toast('«' + (name || 'файл') + '» теперь есть и в карточке на этом компьютере'); } catch(e) {}
}
window.mcBigImport = mcBigImport;

// fetch('mcbig:…') — файл из хранилища (ZIP-архив, резерв, Word берут вложения через fetch)
(function () {
  const f0 = window.fetch && window.fetch.bind(window);
  if(!f0 || window._mcBigFetch) return; window._mcBigFetch = true;
  window.fetch = async function (input, init) {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    if(String(u).indexOf('mcbig:') === 0) {
      const b = await mcBigBlob(u);
      return b ? new Response(b, { status: 200, headers: { 'Content-Type': b.type || 'application/octet-stream' } }) : new Response('', { status: 404 });
    }
    return f0(input, init);
  };
})();

// поиск вложения по адресу: открытые карточки, затем копии на устройстве
async function mcBigFind(url) {
  const hit = list => { for(const c of (list || [])) { for(const a of (c.attachments || [])) if(a && a.data === url) return a; for(const e of (c.entries || [])) for(const k of ['attachments', 'sessionAtts']) for(const a of ((e && e[k]) || [])) if(a && a.data === url) return a; } return null; };
  let a = hit(typeof cards !== 'undefined' ? cards : []);
  if(!a) { try { a = hit(await local.getAll('cards')); } catch(e) {} }
  return a;
}

// ── ссылка 📎 на большой файл → плитка ──
(function () {
  const st = document.createElement('style');
  st.textContent = 'a.mc-big{display:inline-flex !important;align-items:center;gap:8px;max-width:100%;box-sizing:border-box;border-color:rgba(232,197,106,.45) !important;color:var(--t1) !important;text-decoration:none;padding:7px 11px !important}' +
    'a.mc-big .mcb-i{font-size:20px;flex-shrink:0}a.mc-big .mcb-t{display:flex;flex-direction:column;min-width:0;line-height:1.3}a.mc-big .mcb-n{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}a.mc-big .mcb-w{font-size:11px;color:var(--t3)}a.mc-big.here .mcb-w{color:var(--accent)}';
  document.head.appendChild(st);
})();
let _mcBigT = null;
function mcBigDecorate(all) {
  const sel = all ? 'a[href^="mcbig:"]' : 'a[href^="mcbig:"]:not([data-mcb])';
  document.querySelectorAll(sel).forEach(a => {
    const url = a.getAttribute('href'), here = _mcBigHave.has(url);
    if(a.dataset.mcb === (here ? '1' : '0')) return;
    a.dataset.mcb = here ? '1' : '0';
    if(!a.dataset.nm) a.dataset.nm = (a.getAttribute('download') || a.textContent || '').replace(/^(?:📎|📄|\s)+|\s*⬇$/g, '').trim();
    a.removeAttribute('download'); a.removeAttribute('target');
    a.classList.add('mc-big'); a.classList.toggle('here', here);
    a.innerHTML = '<span class="mcb-i">🎞</span><span class="mcb-t"><span class="mcb-n"></span><span class="mcb-w">' + (here ? 'Большой файл · на этом устройстве' : 'Большой файл · на другом устройстве') + '</span></span>';
    a.querySelector('.mcb-n').textContent = a.dataset.nm || 'файл';
    mcBigFind(url).then(att => {
      if(!att) return;
      const vid = /^video/.test((att.big && att.big.type) || '');
      a.querySelector('.mcb-i').textContent = vid ? '🎞' : '🎤';
      a.querySelector('.mcb-n').textContent = (att.name || 'файл') + ' · ' + mcBigMB(att.size);
      if(!here && att.big && att.big.devName) a.querySelector('.mcb-w').textContent = 'Большой файл · на устройстве «' + att.big.devName + '»';
    });
  });
}
new MutationObserver(() => { if(!document.querySelector('a[href^="mcbig:"]:not([data-mcb])')) return; clearTimeout(_mcBigT); _mcBigT = setTimeout(() => mcBigDecorate(false), 60); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('click', e => {
  const a = e.target && e.target.closest && e.target.closest('a[href^="mcbig:"]'); if(!a) return;
  e.preventDefault(); e.stopPropagation();
  mcBigOpen(a.getAttribute('href'));
}, true);

// ── окно большого файла ──
async function mcBigOpen(url, att) {
  att = att || await mcBigFind(url) || { name: 'файл', size: 0, big: {} };
  const big = att.big || {}, here = _mcBigHave.has(url) || !!(await mcBigBlob(url).then(b => { if(b) _mcBigHave.add(url); return b; }));
  const vid = /^video/.test(big.type || ''), me = (typeof currentUser !== 'undefined' && currentUser) || {};
  const mine = !big.by || big.by === me.id;
  const phoneHere = (typeof window.isNativeApp === 'function' && window.isNativeApp()) || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
  document.getElementById('mc-big-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'mc-big-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px'); // строкой: «Назад» закрывает окно
  const bs = 'display:block;width:100%;margin-top:8px;padding:11px;border-radius:var(--rsm);font-size:14px;cursor:pointer;font-family:inherit;border:1px solid var(--b1);background:var(--s1);color:var(--t1);text-align:left';
  let where, btns = '';
  if(here) {
    where = 'Хранится на этом устройстве · в облако не отправлялся';
    btns = `<button data-a="open" style="${bs};background:var(--accent);color:#0f0f0f;font-weight:700;border-color:var(--accent)">▶ Открыть</button>` +
      `<button data-a="save" style="${bs}">⬇ Сохранить на устройство</button>` +
      (phoneHere && window.mcXferSend ? `<button data-a="send" style="${bs}">⇄ Передать на компьютер</button>` : '');
  } else if(mine) {
    where = 'Файл на устройстве «' + (big.devName || 'другое устройство') + '». На этом устройстве его нет.';
    btns = (window.mcFileAsk ? `<button data-a="fq" style="${bs};background:var(--accent);color:#0f0f0f;font-weight:700;border-color:var(--accent)">📥 Запросить с «${(big.devName || 'другого устройства').replace(/[<>&"]/g, '')}»</button>` : '') +
      `<button data-a="how" style="${bs}">Как получить вручную</button>`;
  } else {
    where = 'Большой файл у автора записи' + (big.byName ? ' (' + big.byName + ')' : '') + ', в облако не отправлялся.';
    btns = `<button data-a="ask" style="${bs}">💬 Попросить файл</button>`;
  }
  ov.innerHTML = `<div style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--r);padding:18px;width:100%;max-width:380px">
    <div style="display:flex;gap:10px;align-items:center"><span style="font-size:30px">${vid ? '🎞' : '🎤'}</span><div style="flex:1;min-width:0"><div class="mcb-name" style="font-size:15px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="font-size:12px;color:var(--t3)">${mcBigMB(att.size)}</div></div>
    <button data-a="x" style="background:var(--s1);border:none;color:var(--t2);width:30px;height:30px;border-radius:50%;cursor:pointer;font-size:15px;flex-shrink:0">✕</button></div>
    <div class="mcb-where" style="font-size:13px;color:var(--t2);margin:10px 0 2px;line-height:1.5"></div>${btns}
    <div class="mcb-note" style="font-size:12.5px;color:var(--t2);margin-top:10px;line-height:1.5"></div></div>`;
  ov.querySelector('.mcb-name').textContent = att.name || 'файл';
  ov.querySelector('.mcb-where').textContent = where;
  const note = t => { ov.querySelector('.mcb-note').textContent = t; };
  const close = () => ov.remove();
  ov.addEventListener('click', async e => {
    if(e.target === ov) { close(); return; }
    const b = e.target.closest('[data-a]'); if(!b) return;
    const a = b.dataset.a;
    if(a === 'x') { close(); return; }
    if(a === 'how') {
      note('1) На этом компьютере откройте «📥 Принять с телефона». 2) На телефоне откройте эту запись, нажмите на большой файл → «⇄ Передать на компьютер». Файл придёт напрямую, без облака, и появится в этой карточке.');
      if(window.mcXferReceive && !ov.querySelector('[data-a="recv"]')) b.insertAdjacentHTML('afterend', `<button data-a="recv" style="${bs};background:var(--accent);color:#0f0f0f;font-weight:700;border-color:var(--accent)">📥 Принять с телефона</button>`);
      return;
    }
    if(a === 'recv') { close(); window.mcXferReceive(); return; }
    if(a === 'fq') { close(); window.mcFileAsk({ url, name: att.name || 'файл', size: att.size || 0, type: big.type || '' }); return; }
    if(a === 'ask') {
      const txt = 'Пришли, пожалуйста, файл «' + (att.name || 'файл') + '» (' + mcBigMB(att.size) + ')';
      const inp = document.getElementById('chat-quick-input');
      if(inp && inp.offsetParent !== null) { inp.value = txt; inp.dispatchEvent(new Event('input', { bubbles: true })); close(); inp.focus(); toast('Текст просьбы в строке сообщения: нажмите «Отправить»'); }
      else { try { await navigator.clipboard.writeText(txt); toast('Текст просьбы скопирован: вставьте его в чат'); } catch(_) { note(txt); } }
      return;
    }
    const f = await mcBigBlob(url);
    if(!f) { note('Файл на этом устройстве не найден.'); return; }
    if(a === 'open') {
      const u = URL.createObjectURL(f);
      setTimeout(() => { try { URL.revokeObjectURL(u); } catch(_) {} }, 30 * 60000);
      close();
      if(vid && typeof openVideoViewer === 'function') { openVideoViewer(u); return; }
      document.getElementById('gal-audio-ov')?.remove();
      const d = document.createElement('div');
      d.id = 'gal-audio-ov';
      d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.9);z-index:2600;display:flex;align-items:center;justify-content:center;padding:20px';
      d.innerHTML = vid ? '<video controls autoplay playsinline style="max-width:96vw;max-height:88vh"></video>' : '<audio controls autoplay style="width:min(420px,100%)"></audio>';
      d.firstElementChild.src = u;
      d.onclick = ev => { if(ev.target === d) d.remove(); };
      document.body.appendChild(d);
      return;
    }
    if(a === 'save') {
      const nm = att.name || f.name || 'file';
      if(typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof mcNativeShareFile === 'function') { if(await mcNativeShareFile(f, nm.replace(/[^a-zA-Z0-9._-]/g, '_'), nm)) return; }
      const l = document.createElement('a'); l.href = URL.createObjectURL(f); l.download = nm;
      document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => { try { URL.revokeObjectURL(l.href); } catch(_) {} }, 60000);
      return;
    }
    if(a === 'send') {
      const s = new File([f], att.name || f.name || 'file', { type: big.type || f.type || '' });
      try { s.mcBig = url; } catch(_) {} // метка: компьютер положит файл и в карточку
      close(); window.mcXferSend([s]);
    }
  });
  document.body.appendChild(ov);
}
window.mcBigOpen = mcBigOpen;
setTimeout(mcBigLoadHave, 500);

// ═══════════════════════════════════════════
//  БОЛЬШИЕ ФАЙЛЫ: ПОМЕТКИ НА ДРУГИХ УСТРОЙСТВАХ (15 ноября)
//  1) значок на карточке в списке (mcBigBadge — вызывает cardHTML в app-render.js);
//  2) устройство, где добавили большой файл, пишет заметку в облачные настройки пользователя (word_settings, data.bigNew),
//     другое устройство раз в минуту их проверяет и один раз показывает сообщение. Только самому пользователю.
// ═══════════════════════════════════════════
function mcBigOfCard(card) {
  const out = [];
  const add = a => { if(a && a.type === MC_BIG_TYPE && a.data) out.push(a); };
  ((card && card.attachments) || []).forEach(add);
  ((card && card.entries) || []).forEach(e => { if(e) ['attachments', 'sessionAtts'].forEach(k => ((e[k]) || []).forEach(add)); });
  return out;
}
function mcBigBadge(card) {
  const L = mcBigOfCard(card); if(!L.length) return '';
  const away = L.filter(a => !_mcBigHave.has(a.data));
  const n = L.length, word = n === 1 ? 'большой файл' : n + (n < 5 ? ' больших файла' : ' больших файлов');
  if(!away.length) return '<span style="font-size:11px;padding:2px 8px;border-radius:10px;background:rgba(255,255,255,.06);color:var(--t2)">🎞 ' + word + ' · на этом устройстве</span>';
  const devs = [...new Set(away.map(a => (a.big && a.big.devName) || 'другом устройстве'))];
  const where = devs.length === 1 ? (/^Телефон/.test(devs[0]) ? 'на телефоне' : /^Компьютер/.test(devs[0]) ? 'на компьютере' : 'на ' + devs[0]) : 'на других устройствах';
  return '<span style="font-size:11px;padding:2px 8px;border-radius:10px;background:rgba(232,197,106,.16);color:var(--accent)">🎞 ' + word + ' · ' + esc(where) + '</span>';
}
window.mcBigBadge = mcBigBadge;
const _mcBigLS = (k, v) => { try { if(v === undefined) return JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(v.slice(-200))); } catch(e) { return []; } };
// это устройство: новые большие файлы в карточках → заметка в облако
async function mcBigAnnounce() {
  if(typeof cards === 'undefined' || typeof mcWordSave !== 'function') return;
  const me = (typeof currentUser !== 'undefined' && currentUser) || {}; if(!me.id) return;
  const sent = new Set(_mcBigLS('mc_big_sent')), dev = mcDevId(), add = [];
  cards.forEach(c => mcBigOfCard(c).forEach(a => {
    const b = a.big || {};
    if(b.dev !== dev || b.by !== me.id || sent.has(a.data) || !_mcBigHave.has(a.data)) return;
    add.push({ url: a.data, name: a.name || 'файл', size: a.size || 0, vid: /^video/.test(b.type || ''), cardId: c.id, cardTitle: c.title || '', spaceId: c.space_id || null, dev, devName: b.devName || mcDevName(), ts: Date.now() });
  }));
  if(!add.length) return;
  try { if(navigator.onLine && typeof mcWordPull === 'function') await Promise.race([mcWordPull(), new Promise(r => setTimeout(r, 3000))]); } catch(e) {} // сначала свежая копия, чтобы не затереть чужие правки
  mcWordSave(d => { const old = (d.bigNew || []).filter(x => x && Date.now() - (x.ts || 0) < 30 * 864e5 && !add.some(y => y.url === x.url)); d.bigNew = old.concat(add).slice(-40); });
  _mcBigLS('mc_big_sent', [...sent, ...add.map(x => x.url)]);
}
// другое устройство: проверить заметки и показать сообщение
async function mcBigNotice() {
  if(document.hidden || typeof mcWordLocal !== 'function') return;
  const me = (typeof currentUser !== 'undefined' && currentUser) || {}; if(!me.id) return;
  try { if(navigator.onLine && typeof mcWordPull === 'function') await mcWordPull(); } catch(e) {}
  const seen = new Set(_mcBigLS('mc_big_seen')), dev = mcDevId();
  const list = ((mcWordLocal().data || {}).bigNew || []).filter(x => x && x.url && x.dev !== dev && !_mcBigHave.has(x.url) && !seen.has(x.url));
  const box = document.getElementById('mc-bignote');
  if(!list.length) { if(box) box.remove(); return; }
  const x = list[list.length - 1];
  if(box && box.dataset.url === x.url) return;
  if(box) box.remove();
  const el = document.createElement('div');
  el.id = 'mc-bignote'; el.dataset.url = x.url;
  el.setAttribute('style', 'position:fixed;top:calc(10px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:1460;width:min(440px,calc(100vw - 20px));background:var(--s2);border:1px solid var(--accent);border-radius:var(--r);padding:12px 14px;box-shadow:0 6px 24px rgba(0,0,0,.5);font-size:13.5px;color:var(--t1);line-height:1.45');
  const phone = /^Телефон/.test(x.devName || '');
  el.innerHTML = '<div class="t"></div><div style="display:flex;gap:6px;margin-top:9px"><button data-a="o" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">Открыть карточку</button><button data-a="x" style="background:var(--s1);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:8px 12px;font-size:13px;cursor:pointer;font-family:inherit">Понятно</button></div>';
  el.querySelector('.t').textContent = (phone ? '📱 На телефоне' : '💻 На компьютере') + ' добавлен большой файл «' + x.name + '» (' + mcBigMB(x.size) + ')' + (x.cardTitle ? ' — карточка «' + x.cardTitle + '»' : '') + (list.length > 1 ? ' · ещё ' + (list.length - 1) : '');
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if(!b) return;
    _mcBigLS('mc_big_seen', [..._mcBigLS('mc_big_seen'), x.url]);
    el.remove();
    if(b.dataset.a === 'o' && x.cardId) {
      try {
        if(x.spaceId && typeof currentSpaceId !== 'undefined' && x.spaceId !== currentSpaceId && typeof setCurrentSpace === 'function') { await setCurrentSpace(x.spaceId, true); setTimeout(() => { if(typeof openView === 'function') openView(x.cardId); }, 600); }
        else if(typeof openView === 'function') openView(x.cardId);
      } catch(_) {}
    }
    setTimeout(mcBigNotice, 400); // следующий, если есть
  });
  document.body.appendChild(el);
}
setInterval(() => { mcBigAnnounce(); }, 15000);
setInterval(() => { mcBigNotice(); }, 60000);
setTimeout(() => { mcBigAnnounce(); mcBigNotice(); }, 8000);
document.addEventListener('visibilitychange', () => { if(!document.hidden) setTimeout(mcBigNotice, 1500); });


// ═══════════════════════════════════════════
//  ФАЙЛЫ ТОЛЬКО НА УСТРОЙСТВАХ (29 ноября, вариант Б)
//  1) mcLocalBlob / mcLocalPut — найти и положить файл на этом устройстве (для запроса с другого своего устройства,
//     сама передача — в app-transfer.js: mcFileAsk / приём запроса).
//  2) Нажатие на «Файла нет в облаке» → запрос.
//  3) Фото, которые лежат прямо в тексте карточек (data:…;base64, старый путь «без интернета»), каждое устройство
//     молча сохраняет у себя под постоянным адресом attachments/dev/<карточка>/<ключ>.<расш.> (в облако не грузится).
//     После согласия владельца в карточке на сервере остаётся только этот адрес: карточка становится лёгкой.
// ═══════════════════════════════════════════
async function mcMediaFile(url) {
  try { const db = await mcMediaDb(); const r = await _mcIdb(db.transaction('files').objectStore('files').get(url)); return r && r.blob ? r.blob : null; } catch(e) { return null; }
}
async function mcLocalBlob(url) {
  if(!url) return null;
  if(String(url).indexOf('mcbig:') === 0) return await mcBigBlob(url);
  return (await mcMediaFile(url)) || (await mcVaultBlobByUrl(url));
}
window.mcLocalBlob = mcLocalBlob;
async function mcLocalPut(url, blob, meta) {
  const name = (meta && meta.name) || 'файл';
  if(String(url).indexOf('mcbig:') === 0) { await mcBigImport(url, blob, name); return; }
  const f = blob.type || !(meta && meta.type) ? blob : new Blob([blob], { type: meta.type });
  await mcCacheOwn(url, f);
  await mcIdxPatch([url], { pin: true, rep: true }); // закреплён: не вытесняется, отметку «получено» не шлём
  const u = URL.createObjectURL(f);
  document.querySelectorAll('[data-src0]').forEach(el => { if(el.dataset.src0 === url) { el.dataset.gone = 'here'; el.style.cursor = ''; el.title = ''; el.src = u; } });
}
window.mcLocalPut = mcLocalPut;
async function mcAskGone(url, nm) {
  if(!window.mcFileAsk) { try { toast('Запрос файла недоступен: обновите приложение', true); } catch(e) {} return; }
  const a = await mcBigFind(url) || {};
  window.mcFileAsk({ url, name: a.name || nm || decodeURIComponent(String(url).split('/').pop().split('?')[0]) || 'файл', size: a.size || 0, type: a.type || '' });
}
document.addEventListener('click', e => {
  const el = e.target && e.target.closest && e.target.closest('[data-gone="1"]');
  if(!el || !el.dataset.src0) return;
  e.preventDefault(); e.stopPropagation();
  mcAskGone(el.dataset.src0);
}, true);

// ── фото внутри текста карточек → на устройство ──
const MC_B64_RE = /^data:([^;,]*);base64,/;
function mcB64Atts(card) { // [{a}] — вложения карточки, лежащие прямо в тексте
  const out = [], add = a => { if(a && typeof a.data === 'string' && a.data.length > 3000 && MC_B64_RE.test(a.data)) out.push(a); };
  (card.attachments || []).forEach(add);
  (card.entries || []).forEach(e => { if(!e) return; (e.attachments || []).forEach(add); (e.sessionAtts || []).forEach(add); });
  return out;
}
function mcB64Key(a) { // одинаковый на всех устройствах: id вложения или отпечаток содержимого
  if(a.id) return String(a.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  let h = 0; const d = a.data; for(let i = 0; i < d.length; i += 97) h = (h * 31 + d.charCodeAt(i)) >>> 0;
  return 'h' + h.toString(36) + d.length.toString(36);
}
function mcB64Ext(a) {
  const m = String(a.name || '').match(/\.([a-zA-Z0-9]{1,5})$/); if(m) return m[1].toLowerCase();
  const t = (a.data.match(MC_B64_RE) || [])[1] || a.type || '';
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' })[t] || 'bin';
}
function mcDevUrl(cardId, a) {
  const path = 'dev/' + String(cardId).replace(/[^a-zA-Z0-9_-]/g, '_') + '/' + mcB64Key(a) + '.' + mcB64Ext(a);
  try { return sb.storage.from('attachments').getPublicUrl(path).data.publicUrl; } catch(e) { return null; }
}
function mcB64Size(d) { const n = d.length - d.indexOf(',') - 1; return Math.max(0, Math.floor(n * 3 / 4) - (d.endsWith('==') ? 2 : d.endsWith('=') ? 1 : 0)); }
const mcCardsWord = n => n % 10 === 1 && n % 100 !== 11 ? 'карточки' : 'карточек'; // «из 1 карточки», «из 4 карточек»
function mcB64Blob(dataUrl) {
  const m = dataUrl.match(MC_B64_RE), type = (m && m[1]) || 'application/octet-stream';
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), n = bin.length, u8 = new Uint8Array(n);
  for(let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type });
}
async function mcB64Cards() { // карточки с такими фото: из памяти, с устройства и из последней загрузки всех карточек
  const map = new Map();
  try { (await local.getAll('cards')).forEach(c => map.set(c.id, c)); } catch(e) {}
  try { (_mcRemote.cards || []).forEach(c => map.set(c.id, c)); } catch(e) {}
  (typeof cards !== 'undefined' ? cards : []).forEach(c => map.set(c.id, c));
  return [...map.values()].filter(c => c && c.id && mcB64Atts(c).length);
}
let _mcB64Busy = false;
async function mcB64Extract() { // молча: копия каждого такого фото — на этом устройстве (закреплена)
  if(_mcB64Busy || typeof sb === 'undefined') return [];
  _mcB64Busy = true;
  const list = [];
  try {
    for(const c of await mcB64Cards()) {
      const items = [];
      for(const a of mcB64Atts(c)) {
        const url = mcDevUrl(c.id, a); if(!url) continue;
        let size = 0;
        if(!(await mcMediaFile(url))) {
          try { const b = mcB64Blob(a.data); size = b.size; await mcCacheOwn(url, b); await mcIdxPatch([url], { pin: true, rep: true }); }
          catch(e) { if(mcIsQuota(e)) { mcNoSpace('Фото из карточки «' + (c.title || '') + '» не поместились'); return list; } continue; }
        } else size = mcB64Size(a.data);
        items.push({ a, url, size });
      }
      if(items.length) list.push({ card: c, items });
    }
  } finally { _mcB64Busy = false; }
  return list;
}
function mcB64Mine(card) { // переносить можно в своих кабинетах (личный или общий, где я владелец)
  const sp = (typeof spaces !== 'undefined' ? spaces : []).find(s => s.id === card.space_id);
  return !!sp && !!currentUser && sp.owner_id === currentUser.id;
}
async function mcB64Run(force) {
  try {
    if(typeof currentUser === 'undefined' || !currentUser || !navigator.onLine) return;
    const list = await mcB64Extract();
    const mine = list.filter(x => mcB64Mine(x.card));
    if(!mine.length) return;
    if(!force) { const later = +localStorage.getItem('mc_b64_later') || 0; if(Date.now() - later < 3 * 86400000) return; }
    if(document.getElementById('mc-b64-ov')) return;
    mcB64Ask(mine);
  } catch(e) { console.log('b64', e); }
}
window.mcB64Run = mcB64Run;
function mcB64Ask(list) {
  const n = list.reduce((s, x) => s + x.items.length, 0), bytes = list.reduce((s, x) => s + x.items.reduce((t, i) => t + i.size, 0), 0);
  const ov = document.createElement('div');
  ov.id = 'mc-b64-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px');
  const bs = 'display:block;width:100%;margin-top:8px;padding:12px;border-radius:var(--rsm);font-size:14px;cursor:pointer;font-family:inherit;border:1px solid var(--b1);background:var(--s1);color:var(--t1)';
  ov.innerHTML = `<div style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--r);padding:18px;width:100%;max-width:420px;max-height:92vh;overflow:auto">
    <div style="font-size:16px;font-weight:700">🗂 Фото внутри карточек</div>
    <div style="font-size:13px;color:var(--t2);line-height:1.55;margin-top:8px">В ${list.length} ${list.length === 1 ? 'карточке' : 'карточках'} ${n} фото (${mcBigMB(bytes)}) лежат прямо в тексте карточки. Из-за этого каждое открытие кабинета тянет эти мегабайты из Supabase.</div>
    <div class="b64-l" style="margin:10px 0;font-size:13px;line-height:1.6"></div>
    <div style="font-size:13px;color:var(--t2);line-height:1.55">После переноса фото остаются на этом устройстве и на тех, где кабинет уже открывался. На остальных — «нажмите — запросить». Сначала лучше сохранить ZIP-копию.</div>
    <button data-a="zip" style="${bs}">📦 Сохранить ZIP-копию</button>
    <button data-a="go" style="${bs};background:var(--accent);color:#0f0f0f;font-weight:700;border-color:var(--accent)">Перенести на устройства</button>
    <button data-a="later" style="${bs}">Позже</button>
    <div class="b64-n" style="font-size:12.5px;color:var(--t2);margin-top:10px;line-height:1.5"></div></div>`;
  const L = ov.querySelector('.b64-l');
  list.forEach(x => { const d = document.createElement('div'), t = document.createElement('bdi'); t.textContent = x.card.title || 'Без названия'; d.append('• ', t, ' — ' + x.items.length + ' фото, ' + mcBigMB(x.items.reduce((s2, i) => s2 + i.size, 0))); L.appendChild(d); }); // bdi: иврит в названии не путает порядок слов
  const note = t => { ov.querySelector('.b64-n').textContent = t; };
  ov.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if(!b) return;
    const a = b.dataset.a;
    if(a === 'later') { try { localStorage.setItem('mc_b64_later', String(Date.now())); } catch(_) {} ov.remove(); return; }
    if(a === 'zip') { b.disabled = true; note('Собираю ZIP…'); try { await mcB64Zip(list); note('✓ ZIP-копия сохранена. Теперь можно переносить.'); } catch(err) { note('ZIP не получился: ' + (err.message || err)); } b.disabled = false; return; }
    if(a === 'go') {
      ov.querySelectorAll('button').forEach(x => { x.disabled = true; });
      note('Переношу…');
      const r = await mcB64Move(list, t => note(t));
      if(r.ok) { note('✓ Перенесено ' + r.n + ' фото из ' + r.cards + ' ' + mcCardsWord(r.cards) + '. Карточки стали легче на ' + mcBigMB(r.bytes) + '.'); setTimeout(() => ov.remove(), 3500); }
      else { note('Не получилось: ' + r.err + '. Ничего не потеряно, можно повторить.'); ov.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
    }
  });
  document.body.appendChild(ov);
}
async function mcB64Zip(list) {
  if(typeof JSZip === 'undefined') throw new Error('нет модуля ZIP');
  const z = new JSZip(), used = new Set();
  const clean = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 60) || 'карточка';
  list.forEach(x => {
    let dir = clean(x.card.title), k = 2; while(used.has(dir)) dir = clean(x.card.title) + ' (' + (k++) + ')'; used.add(dir);
    const names = new Set();
    x.items.forEach((it, i) => {
      let nm = clean(it.a.name || ('фото_' + (i + 1) + '.' + mcB64Ext(it.a))), q = 2;
      while(names.has(nm)) nm = nm.replace(/(\.[^.]*)?$/, m => ' (' + (q++) + ')' + m); names.add(nm);
      z.file(dir + '/' + nm, mcB64Blob(it.a.data));
    });
  });
  const blob = await z.generateAsync({ type: 'blob' });
  const name = 'Фото_из_карточек_' + new Date().toISOString().slice(0, 10) + '.zip';
  if(typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof mcNativeShareFile === 'function') { if(await mcNativeShareFile(blob, name.replace(/[^a-zA-Z0-9._-]/g, '_'), name)) return; }
  const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = name;
  document.body.appendChild(l); l.click(); l.remove();
  setTimeout(() => { try { URL.revokeObjectURL(l.href); } catch(_) {} }, 60000);
}
async function mcB64Move(list, say) {
  const me = currentUser, out = { ok: true, n: 0, cards: 0, bytes: 0 };
  for(const x of list) {
    say('Карточка «' + (x.card.title || '') + '»…');
    const { data: c, error } = await sb.from('cards').select('*').eq('id', x.card.id).maybeSingle();
    if(error) return { ok: false, err: error.message };
    if(!c) continue;
    const atts = mcB64Atts(c); if(!atts.length) continue;
    let n = 0, bytes = 0;
    for(const a of atts) {
      const url = mcDevUrl(c.id, a); if(!url) continue;
      if(!(await mcMediaFile(url))) { try { const b = mcB64Blob(a.data); await mcCacheOwn(url, b); await mcIdxPatch([url], { pin: true, rep: true }); } catch(e) { return { ok: false, err: 'не удалось сохранить фото на устройстве' }; } }
      bytes += a.data.length;
      a.type = a.type || ((a.data.match(MC_B64_RE) || [])[1]) || '';
      a.size = a.size || mcB64Size(a.data);
      a.data = url; delete a.offline;
      a.dev = { dev: mcDevId(), devName: mcDevName(), by: me.id, ts: Date.now() }; // фото только на устройствах
      n++;
    }
    const { error: ue } = await sb.from('cards').update({ attachments: c.attachments || [], entries: c.entries || [] }).eq('id', c.id);
    if(ue) return { ok: false, err: ue.message };
    try { await local.put('cards', c); } catch(e) {}
    try { if(typeof cards !== 'undefined') { const i = cards.findIndex(k => k.id === c.id); if(i >= 0) cards[i] = c; } } catch(e) {}
    try { const i = (_mcRemote.cards || []).findIndex(k => k.id === c.id); if(i >= 0) _mcRemote.cards[i] = c; } catch(e) {}
    out.n += n; out.cards++; out.bytes += bytes;
  }
  try { if(typeof render === 'function') render(); if(window._openViewId && typeof openView === 'function' && document.getElementById('view-ov')?.classList.contains('on')) openView(window._openViewId); } catch(e) {}
  return out;
}
setTimeout(() => mcB64Run(false), 20000);
setTimeout(() => mcB64Run(false), 150000);

// ── ссылки 📎 на документы (29 ноября): копия на устройстве → облако → «нет в облаке, запросить» ──
// 1) копия файла есть на этом устройстве — открываем её (работает и без интернета);
// 2) иначе короткая проверка облака (HEAD, до 2 с): файл есть или проверить не удалось — открываем как раньше;
// 3) облако ответило «нет» (404/400) — окно запроса с другого своего устройства.
function mcLinkPass(a) { // открыть ссылку так же, как без перехвата
  const l = document.createElement('a');
  l.href = a.href; if(a.hasAttribute('download')) l.setAttribute('download', a.getAttribute('download') || ''); if(a.target) l.target = a.target;
  l.dataset.mcPass = '1'; l.style.display = 'none';
  document.body.appendChild(l); l.click(); setTimeout(() => l.remove(), 1000);
}
async function mcLinkOpenLocal(blob, name) {
  if(typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof mcNativeShareFile === 'function') {
    try { if(await mcNativeShareFile(blob, String(name).replace(/[^a-zA-Z0-9._-]/g, '_'), name)) return; } catch(e) {}
  }
  const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = name || 'file'; l.style.display = 'none';
  document.body.appendChild(l); l.click(); l.remove();
  setTimeout(() => { try { URL.revokeObjectURL(l.href); } catch(e) {} }, 60000);
}
document.addEventListener('click', async e => {
  if(e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target && e.target.closest && e.target.closest('a[href]');
  if(!a || a.dataset.mcPass || !MC_ATT_RE.test(a.href) || a.closest('#mc-fq-ov,#mc-fq-sv,#mc-big-ov')) return;
  e.preventDefault(); e.stopPropagation();
  if(a.dataset.mcBusy) return; a.dataset.mcBusy = '1';
  const url = a.href, name = (a.getAttribute('download') || a.textContent || 'файл').replace(/^[📎📄]\s*|\s*⬇$/gu, '').trim() || 'файл';
  try {
    const b = await mcLocalBlob(url);
    if(mcIsPdf(name, url)) { // тест-драйв 4, п. 4.4: PDF открывается в окне просмотра, скачать — по кнопке
      if(!b && !navigator.onLine) { try { toast('Нет сети, а на этом устройстве файла нет', true); } catch(_) {} return; }
      mcPdfOpen(b || url, name, url); return;
    }
    if(b) { await mcLinkOpenLocal(b, name); return; }
    if(!navigator.onLine) { try { toast('Нет сети, а на этом устройстве файла нет', true); } catch(_) {} return; }
    let st = 0;
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 2000);
      const r = await fetch(url, { method: 'HEAD', mode: 'cors', cache: 'no-store', signal: ctl.signal });
      clearTimeout(t); st = r.status;
    } catch(_) { st = 0; } // не удалось проверить — открываем как раньше
    if(st === 404 || st === 400) { _mcGone.add(url); mcAskGone(url, name); return; }
    mcLinkPass(a);
  } finally { delete a.dataset.mcBusy; }
}, true);

// ═══════════════════════════════════════════
//  ОБЩИЙ ЗАПАС КАРТОЧЕК (29 ноября, трафик, часть 2)
//  Календарь, чек-лист, «Готово», напоминания, «Сейчас важно», «Мои задачи», закреплённые, галерея и др.
//  при каждом открытии запрашивали ВСЕ карточки нескольких кабинетов: sb.from('cards').select('*').in('space_id', […]).
//  Теперь такой запрос отвечается из памяти, если эти кабинеты загружались недавно:
//  до 10 минут при живом канале изменений (изменения с других устройств приходят по Realtime и сразу правят запас),
//  до 1 минуты без него. Карточки открытого кабинета берутся из памяти приложения (они самые свежие).
//  Перехватываются только простые запросы: in('space_id') + eq / neq / not(…,'is',null) / order. Всё остальное
//  (одна карточка, выбор полей, limit, single…) идёт в Supabase как раньше. Без сети — тоже как раньше.
//  Вызывающие файлы не менялись. Отладка: mcCardsCacheStats().
// ═══════════════════════════════════════════
(function mcCardsCache() {
  if(typeof sb === 'undefined' || !sb || !sb.from || sb._mcCC) return;
  sb._mcCC = true;
  const TTL_LIVE = 10 * 60000, TTL_OFF = 60000;
  const C = { by: new Map(), sp: new Map(), live: false, ch: null, hits: 0, fetched: 0, pass: 0, hiddenAt: 0 };
  const f0 = sb.from.bind(sb);
  const OK_OPS = new Set(['in', 'eq', 'neq', 'not', 'order']);
  function fresh(id) { const t = C.sp.get(id); return !!t && Date.now() - t < (C.live ? TTL_LIVE : TTL_OFF); }
  function listen() {
    if(C.ch || typeof currentUser === 'undefined' || !currentUser) return;
    try {
      C.ch = sb.channel('cards:mc-cache')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'cards' }, p => {
          if(p.eventType === 'DELETE') { const id = p.old && p.old.id; if(id) C.by.delete(id); return; }
          const n = p.new; if(!n || !n.id) return;
          if(n.entries === undefined) { C.sp.delete(n.space_id); return; } // пришло не всё (очень большая строка) — перечитаем
          const old = C.by.get(n.id);
          if(C.sp.has(n.space_id) || old) C.by.set(n.id, n); // кабинет в запасе (или карточку перенесли из него)
        })
        .subscribe(st => { C.live = st === 'SUBSCRIBED'; if(!C.live) C.sp.clear(); });
    } catch(e) { C.ch = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'hidden') C.hiddenAt = Date.now();
    else if(C.hiddenAt && Date.now() - C.hiddenAt > 5 * 60000) C.sp.clear(); // долго был свёрнут: канал мог пропустить изменения
  });
  window.addEventListener('online', () => C.sp.clear());
  const same = (a, b) => typeof b === 'boolean' ? a === b : (a != null && String(a) === String(b));
  function apply(list, ops) {
    let out = list;
    for(const [m, a] of ops) {
      if(m === 'eq') out = out.filter(c => same(c[a[0]], a[1]));
      else if(m === 'neq') out = out.filter(c => c[a[0]] != null && !same(c[a[0]], a[1])); // как в SQL: пустое значение не проходит
      else if(m === 'not') out = out.filter(c => c[a[0]] != null);
    }
    const ord = ops.filter(o => o[0] === 'order');
    if(ord.length) {
      const [f, o] = ord[ord.length - 1][1], asc = !o || o.ascending !== false;
      out = out.slice().sort((x, y) => {
        const a = x[f], b = y[f];
        if(a == null && b == null) return 0; if(a == null) return asc ? 1 : -1; if(b == null) return asc ? -1 : 1;
        return (a < b ? -1 : a > b ? 1 : 0) * (asc ? 1 : -1);
      });
    }
    return out;
  }
  function eligible(ops) {
    const ins = ops.filter(o => o[0] === 'in');
    if(ins.length !== 1 || ins[0][1][0] !== 'space_id' || !Array.isArray(ins[0][1][1])) return false;
    return ops.every(([m, a]) => OK_OPS.has(m) && (m !== 'not' || (a[1] === 'is' && a[2] === null)) && (m !== 'in' || a[0] === 'space_id'));
  }
  async function serve(ops) {
    listen();
    const ids = [...new Set(ops.find(o => o[0] === 'in')[1][1])];
    const need = ids.filter(id => !fresh(id));
    if(need.length) {
      const r = await f0('cards').select('*').in('space_id', need);
      if(r.error) return r;
      const ns = new Set(need);
      for(const [id, c] of C.by) if(ns.has(c.space_id)) C.by.delete(id);
      (r.data || []).forEach(c => C.by.set(c.id, c));
      const t = Date.now(); need.forEach(id => C.sp.set(id, t));
      C.fetched++;
    } else C.hits++;
    const want = new Set(ids), map = new Map();
    for(const c of C.by.values()) if(want.has(c.space_id)) map.set(c.id, c);
    try { (typeof cards !== 'undefined' ? cards : []).forEach(c => { if(c && want.has(c.space_id) && !(c.pending || c._local) && !map.has(c.id)) map.set(c.id, c); /* тест-драйв 3, п. 0.5: данные сервера важнее старой копии в памяти */ }); } catch(e) {}
    let data = apply([...map.values()], ops.filter(o => o[0] !== 'in'));
    try { data = structuredClone(data); } catch(e) { data = JSON.parse(JSON.stringify(data)); } // вызывающие могут менять карточки — запас не портится
    return { data, error: null, count: null, status: 200, statusText: 'OK' };
  }
  function wrap(b) {
    const ops = [];
    ['in', 'eq', 'neq', 'not', 'order', 'limit', 'range', 'single', 'maybeSingle', 'is', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'or', 'filter', 'match', 'contains', 'containedBy', 'overlaps', 'textSearch', 'abortSignal', 'csv', 'returns'].forEach(m => {
      const o = b[m]; if(typeof o !== 'function') return;
      b[m] = function() { ops.push([m, [...arguments]]); const r = o.apply(b, arguments); return r === b ? b : r; };
    });
    const then0 = b.then.bind(b);
    b.then = function(res, rej) {
      if(navigator.onLine && eligible(ops)) return serve(ops).then(res, rej);
      C.pass++;
      return then0(res, rej);
    };
    return b;
  }
  sb.from = function(t) {
    const qb = f0(t);
    if(t !== 'cards' || !qb || typeof qb.select !== 'function') return qb;
    const s0 = qb.select;
    qb.select = function(cols, opts) {
      const b = s0.apply(qb, arguments);
      if((cols !== undefined && String(cols).replace(/\s/g, '') !== '*') || opts || !b || typeof b.then !== 'function') return b;
      return wrap(b);
    };
    return qb;
  };
  window.mcCardsCacheStats = () => ({ cards: C.by.size, spaces: C.sp.size, live: C.live, fromMemory: C.hits, fromServer: C.fetched, other: C.pass });
  window.mcCardsCacheReset = () => C.sp.clear();
})();


// ═══════════════════════════════════════════
//  ОКНА ВОПРОСОВ ПО-РУССКИ (тест-драйв 4, п. 3.5, 2 декабря)
//  Вместо confirm() / prompt() / alert(): у браузерных окон кнопки на языке браузера («Cancel», «OK»).
//  mcAsk(текст, «да», «нет», красная) → Promise<true|false>; mcPrompt(текст, значение) → Promise<строка|null>; mcAlert(текст) → Promise.
//  z-index:200000 — выше всех окон приложения (и редактора фото); строка содержит «z-index:2000», поэтому общий «назад» тоже закрывает окно (= «нет»).
// ═══════════════════════════════════════════
function mcDlgEsc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c])); }
function mcDlg(text, opt) {
  return new Promise(res => {
    const prev = document.activeElement;
    const ov = document.createElement('div');
    ov.className = 'mc-dlg';
    ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:200000;display:flex;align-items:center;justify-content:center;padding:20px');
    const btn = (a, label, main) => `<button type="button" data-a="${a}" style="flex:1;${main ? `background:${opt.danger ? 'var(--red)' : 'var(--accent)'};color:${opt.danger ? '#fff' : '#0f0f0f'};border:none;font-weight:700` : 'background:var(--s2);border:1px solid var(--b1);color:var(--t1)'};border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">${mcDlgEsc(label)}</button>`;
    ov.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:20px;max-width:360px;width:100%;box-sizing:border-box">
      <div style="font-size:15px;line-height:1.5;margin-bottom:14px;white-space:pre-line;overflow-wrap:anywhere" dir="auto">${mcDlgEsc(text)}</div>
      ${opt.input ? `<input data-a="inp" dir="auto" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px;color:var(--t1);font-size:15px;font-family:inherit;margin-bottom:14px">` : ''}
      <div style="display:flex;gap:8px">${opt.noCancel ? '' : btn('no', opt.cancel || 'Отмена', false)}${btn('ok', opt.ok || 'OK', true)}</div></div>`;
    const inp = ov.querySelector('[data-a="inp"]');
    if(inp) inp.value = opt.value == null ? '' : String(opt.value);
    let done = false;
    const finish = v => { if(done) return; done = true; ov.remove(); try { prev && prev.focus && prev.focus(); } catch(e) {} res(v); };
    const no = () => finish(opt.input ? null : (opt.noCancel ? undefined : false));
    const ok = () => finish(opt.input ? inp.value : (opt.noCancel ? undefined : true));
    ov.querySelector('[data-a="ok"]').onclick = ok;
    const nb = ov.querySelector('[data-a="no"]'); if(nb) nb.onclick = no;
    ov.onclick = e => { if(e.target === ov) no(); };
    ov.addEventListener('keydown', e => { if(e.key === 'Escape') { e.stopPropagation(); no(); } else if(e.key === 'Enter' && inp) { e.preventDefault(); ok(); } });
    // окно убрали общим «назад» — считаем, что нажали «нет»
    new MutationObserver((m, o) => { if(!ov.isConnected) { o.disconnect(); no(); } }).observe(document.body, { childList: true });
    document.body.appendChild(ov);
    setTimeout(() => { try { (inp || ov.querySelector('[data-a="ok"]')).focus(); if(inp) inp.select(); } catch(e) {} }, 60);
  });
}
function mcAsk(text, okLabel, cancelLabel, danger) { return mcDlg(text, { ok: okLabel || 'Да', cancel: cancelLabel || 'Отмена', danger: !!danger }); }
function mcPrompt(text, value, okLabel) { return mcDlg(text, { input: true, value, ok: okLabel || 'Готово', cancel: 'Отмена' }); }
function mcAlert(text) { return mcDlg(text, { noCancel: true, ok: 'Понятно' }); }


// ═══════════════════════════════════════════
//  ПРОСМОТР PDF ВНУТРИ ПРИЛОЖЕНИЯ (тест-драйв 4, п. 4.4, 2 декабря; вариант А)
//  Нажали на PDF — открывается окно: страницы одна под другой, «−» / «+» — масштаб, двойное нажатие — крупнее/обратно.
//  Внизу «⬇ Скачать» (ПК — в «Загрузки»; APK — в выбранную папку телефона, иначе через «Поделиться») и в APK «↗ Поделиться».
//  Библиотека pdf.js загружается только при первом открытии PDF (cdnjs). Окно — z-index:2000 строкой: закрывается общим «назад».
// ═══════════════════════════════════════════
const MC_PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let _mcPdfLib = null;
function mcIsPdf(name, url) { return /\.pdf$/i.test(String(name || '')) || /\.pdf(\?|#|$)/i.test(String(url || '')); }
function mcPdfLib() {
  if(window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if(_mcPdfLib) return _mcPdfLib;
  _mcPdfLib = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = MC_PDFJS + 'pdf.min.js';
    s.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = MC_PDFJS + 'pdf.worker.min.js'; res(window.pdfjsLib); } catch(e) { rej(e); } };
    s.onerror = () => { _mcPdfLib = null; rej(new Error('Не удалось загрузить просмотрщик PDF')); };
    document.head.appendChild(s);
  });
  return _mcPdfLib;
}
async function mcPdfSave(blob, name) {
  const nm = String(name || 'document.pdf').replace(/[\\/:*?"<>|]/g, '_');
  const native = typeof window.isNativeApp === 'function' && window.isNativeApp();
  if(native && window.mcSysFolder && window.mcSysFolder.available) {
    try { const f = await window.mcSysFolder.ensure(); if(f) { await window.mcSysFolder.write(f, nm, 'application/pdf', blob); toast('✓ Сохранено в папку «' + f.name + '»'); return; } return; } catch(e) {}
  }
  await mcLinkOpenLocal(blob, nm); // ПК — скачивание; APK без папки — «Поделиться»
}
async function mcPdfOpen(src, name, url) {
  document.getElementById('mc-pdf-ov')?.remove();
  const native = typeof window.isNativeApp === 'function' && window.isNativeApp();
  const ov = document.createElement('div');
  ov.id = 'mc-pdf-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:#1b1b1b;color:#eee;display:flex;flex-direction:column');
  const bt = 'background:#2c2c2c;border:1px solid #444;color:#eee;border-radius:10px;padding:8px 12px;font-size:14px;cursor:pointer;font-family:inherit';
  ov.innerHTML = `<div style="display:flex;align-items:center;gap:8px;padding:max(8px,env(safe-area-inset-top,0px)) 10px 8px;border-bottom:1px solid #333;flex-shrink:0">
      <button data-a="x" style="${bt}">✕</button>
      <div style="flex:1;min-width:0;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" dir="auto">📄 ${mcDlgEsc(name)}</div>
      <span data-a="pg" style="font-size:12px;color:#aaa;white-space:nowrap"></span>
    </div>
    <div data-a="body" style="flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding:10px 0;text-align:center"><div style="padding:40px;color:#aaa">⏳ Открываю…</div></div>
    <div style="display:flex;gap:8px;align-items:center;justify-content:center;padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));border-top:1px solid #333;flex-shrink:0;flex-wrap:wrap">
      <button data-a="zo" style="${bt};min-width:44px">−</button>
      <button data-a="zi" style="${bt};min-width:44px">+</button>
      <button data-a="dl" style="${bt};background:var(--accent);border-color:var(--accent);color:#111;font-weight:700">⬇ Скачать</button>
      ${native ? `<button data-a="sh" style="${bt}">↗ Поделиться</button>` : ''}
    </div>`;
  document.body.appendChild(ov);
  const body = ov.querySelector('[data-a="body"]'), pgEl = ov.querySelector('[data-a="pg"]');
  let blob = src instanceof Blob ? src : null, pdf = null, zoom = 1, io = null, alive = true;
  const close = () => { alive = false; try { io && io.disconnect(); } catch(e) {} try { pdf && pdf.destroy(); } catch(e) {} ov.remove(); };
  new MutationObserver((m, o) => { if(!ov.isConnected) { o.disconnect(); if(alive) close(); } }).observe(document.body, { childList: true }); // закрыли «назад»
  const getBlob = async () => {
    if(blob) return blob;
    const r = await fetch(url, { mode: 'cors' });
    if(r.status === 404 || r.status === 400) { const e = new Error('gone'); e.gone = true; throw e; }
    if(!r.ok) throw new Error('http ' + r.status);
    blob = await r.blob(); return blob;
  };
  ov.querySelector('[data-a="x"]').onclick = close;
  ov.querySelector('[data-a="dl"]').onclick = async () => { try { await mcPdfSave(await getBlob(), name); } catch(e) { toast('Не удалось скачать файл', true); } };
  const shb = ov.querySelector('[data-a="sh"]');
  if(shb) shb.onclick = async () => { try { await mcLinkOpenLocal(await getBlob(), name); } catch(e) { toast('Не удалось поделиться файлом', true); } };
  const render = () => {
    if(!pdf || !alive) return;
    try { io && io.disconnect(); } catch(e) {}
    const W = Math.max(200, body.clientWidth - 20), dpr = Math.min(2, window.devicePixelRatio || 1);
    body.innerHTML = '';
    const holders = [];
    for(let i = 1; i <= pdf.numPages; i++) {
      const h = document.createElement('div');
      h.dataset.p = i; h.style.cssText = 'margin:0 auto 10px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.5);width:' + Math.round(W * zoom) + 'px;min-height:' + Math.round(W * zoom * 1.41) + 'px';
      body.appendChild(h); holders.push(h);
    }
    const draw = async h => {
      if(h._done) return; h._done = true;
      try {
        const page = await pdf.getPage(+h.dataset.p); if(!alive) return;
        const v1 = page.getViewport({ scale: 1 }), sc = (W * zoom) / v1.width, vp = page.getViewport({ scale: sc * dpr });
        const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.style.cssText = 'display:block;width:' + Math.round(vp.width / dpr) + 'px;height:' + Math.round(vp.height / dpr) + 'px';
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        if(!alive) return; h.style.minHeight = ''; h.innerHTML = ''; h.appendChild(c);
      } catch(e) { h._done = false; }
    };
    io = new IntersectionObserver(es => es.forEach(en => { if(en.isIntersecting) draw(en.target); }), { root: body, rootMargin: '600px 0px' });
    holders.forEach(h => io.observe(h));
  };
  const setZoom = (z, keep) => { const top = body.scrollTop / Math.max(1, body.scrollHeight); zoom = Math.max(0.5, Math.min(4, z)); render(); body.scrollTop = top * body.scrollHeight; };
  ov.querySelector('[data-a="zi"]').onclick = () => setZoom(zoom * 1.25);
  ov.querySelector('[data-a="zo"]').onclick = () => setZoom(zoom / 1.25);
  body.addEventListener('dblclick', () => setZoom(zoom > 1.01 ? 1 : 2));
  body.addEventListener('scroll', () => { // номер страницы — та, что сейчас по середине экрана
    if(!pdf) return; const mid = body.scrollTop + body.clientHeight / 2; let n = 1;
    body.querySelectorAll('[data-p]').forEach(h => { if(h.offsetTop <= mid) n = +h.dataset.p; });
    pgEl.textContent = n + ' / ' + pdf.numPages;
  }, { passive: true });
  try {
    const lib = await mcPdfLib();
    const data = new Uint8Array(await (await getBlob()).arrayBuffer());
    if(!alive) return;
    pdf = await lib.getDocument({ data }).promise;
    if(!alive) { pdf.destroy(); return; }
    pgEl.textContent = '1 / ' + pdf.numPages;
    render();
  } catch(e) {
    if(e && e.gone) { close(); try { _mcGone.add(url); mcAskGone(url, name); } catch(_) {} return; }
    body.innerHTML = `<div style="padding:30px 20px;color:#ccc;line-height:1.6">Не получилось показать PDF здесь.<br><span style="font-size:12px;color:#888">${mcDlgEsc((e && e.message) || '')}</span><br><br>Можно скачать файл кнопкой ниже.</div>`;
  }
}
