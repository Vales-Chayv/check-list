// ═══════════════════════════════════════════
//  НАТИВНЫЙ СЛОЙ ДЛЯ ANDROID-ПРИЛОЖЕНИЯ (Capacitor + Firebase)
//  Работает только внутри APK. В браузере и в PWA этот файл ничего не делает.
//  Заменяет функции пушей из app-init.js / app-settings.js, потому что
//  веб-пуши (PushManager) в оболочке Android не работают.
// ═══════════════════════════════════════════
(function () {
  const cap = window.Capacitor;
  let native = false;
  try {
    native = !!(cap && (typeof cap.isNativePlatform === 'function'
      ? cap.isNativePlatform()
      : (cap.getPlatform && cap.getPlatform() !== 'web')));
  } catch (e) {}
  window.isNativeApp = () => native;
  if (!native) return;

  // ═══ Встроенная копия сайта: сама подтягивает свежую версию, без пересборки APK ═══
  (function () {
    const CU = cap.Plugins && cap.Plugins.CapacitorUpdater;
    // сообщения об ошибках обновления: короткая строка сверху, нажатием убирается
    let dbgEl = null, dbgT = null;
    const dbg = t => {
      try {
        if (!dbgEl) {
          dbgEl = document.createElement('div');
          dbgEl.style.cssText = 'position:fixed;left:8px;right:8px;top:70px;background:rgba(0,0,0,.9);color:#9f9;padding:8px 10px;border-radius:8px;font:12px/1.4 monospace;z-index:2147483647;white-space:pre-wrap';
          document.body.appendChild(dbgEl);
        }
        dbgEl.textContent += (dbgEl.textContent ? '\n' : '') + t;
        clearTimeout(dbgT); dbgT = setTimeout(() => { if (dbgEl) { dbgEl.remove(); dbgEl = null; } }, 30000);
        dbgEl.onclick = () => { dbgEl.remove(); dbgEl = null; };
      } catch (e) {}
    };
    if (!CU) { setTimeout(() => dbg('upd: плагин обновления НЕ найден'), 3000); return; }
    const REL = 'https://api.github.com/repos/vales-chayv/check-list/releases/tags/bundle';
    try { CU.notifyAppReady(); } catch (e) {} // «страница запустилась нормально» — иначе плагин откатит версию
    let lastCheck = 0, busy = false;
    async function check(force) {
      if (busy || (!force && Date.now() - lastCheck < 20 * 60000)) return;
      if (navigator.onLine === false) return; // 15 декабря (этап 7, 2.10): без сети не проверяем и не пугаем «failed to fetch»
      busy = true; lastCheck = Date.now();
      try {
        let have = '';
        try { have = (await (await fetch('mc-bundle.json', { cache: 'no-store' })).json()).version; } catch (e) { dbg('upd: нет mc-bundle.json'); }
        const r = await fetch(REL, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
        if (!r.ok) { dbg('upd: GitHub ответил ' + r.status); return; }
        const rel = await r.json();
        const ver = String(rel.name || '').trim();
        const asset = (rel.assets || []).find(a => a.name === 'app.zip');
        if (!ver || !asset) return;
        if (have === ver) return;
        const sum = String(rel.body || '').trim().toLowerCase(); // контрольная сумма архива (SHA-256), её кладёт в релиз Publish site bundle
        if (!/^[0-9a-f]{64}$/.test(sum)) { dbg('upd: у релиза нет контрольной суммы'); return; }
        const list = ((await CU.list()).bundles) || [];
        let b = list.find(x => x.version === ver);
        if (!b) { b = await CU.download({ url: asset.browser_download_url, version: ver, checksum: sum }); }
        await CU.next({ id: b.id }); // включится, когда приложение свернут
        const cur = (await CU.current()).bundle || {};
        for (const x of list) { if (x.id !== b.id && x.id !== cur.id && x.id !== 'builtin') { try { await CU.delete({ id: x.id }); } catch (e) {} } }
      } catch (e) { const m = ((e && e.message) || String(e)); if (navigator.onLine === false || /failed to fetch|network|load failed|internet/i.test(m)) { lastCheck = 0; return; } dbg('upd: ошибка ' + m.slice(0, 140)); }
      finally { busy = false; }
    }
    setTimeout(() => check(true), 6000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(false); });
  })();

  // ═══ Сжатие видео перед отправкой (нативный плагин McVideo, только APK) ═══
  (function () {
    const McV = (cap.Plugins && cap.Plugins.McVideo) || (cap.registerPlugin && cap.registerPlugin('McVideo'));
    const FS = cap.Plugins && cap.Plugins.Filesystem;
    if (!McV || !FS) return;
    const MIN = 6 * 1024 * 1024, MAX = 400 * 1024 * 1024, CH = 3 * 1024 * 1024;
    let ui = null;
    const show = t => {
      if (window.mcUpStage) { window.mcUpStage(t); return; } // статус живёт в верхней капсуле загрузки
      if (!ui) {
        ui = document.createElement('div');
        ui.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:rgba(20,20,20,.92);color:#fff;padding:10px 16px;border-radius:14px;font:600 14px system-ui,sans-serif;z-index:99999;box-shadow:0 4px 18px rgba(0,0,0,.4)';
        document.body.appendChild(ui);
      }
      ui.textContent = t;
    };
    const hide = () => { if (window.mcUpStage) { window.mcUpStage(null); return; } if (ui) { ui.remove(); ui = null; } };
    const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('таймаут: ' + label)), ms))]);
    const mb = n => (n / 1048576).toFixed(1) + ' МБ';

    // вернёт сжатый File, а при любой неудаче — исходный файл
    window.mcCompressVideo = async function (file) {
      if (file.size < MIN || file.size > MAX) return file;
      const inName = 'mcv_' + Date.now() + '.mp4';
      const outName = inName + '.out.mp4';
      let h = null;
      window._mcCompressing = true; try { if (window.mcKeepSync) window.mcKeepSync(); } catch (e) {}
      try {
        show('🎞 Готовлю видео…');
        for (let off = 0, i = 0; off < file.size; off += CH, i++) {
          const data = await b64(file.slice(off, off + CH));
          if (i === 0) await FS.writeFile({ path: inName, directory: 'CACHE', data });
          else await FS.appendFile({ path: inName, directory: 'CACHE', data });
          show('🎞 Готовлю видео… ' + Math.min(99, Math.round((off + CH) / file.size * 100)) + '%');
        }
        show('🎞 Сжимаю видео…');
        h = await McV.addListener('progress', p => show('🎞 Сжимаю видео… ' + Math.round(p.percent || 0) + '%'));
        await withTimeout(McV.compress({ name: inName, maxShort: 720, bitrate: 2500000 }), 15 * 60000, 'сжатие');
        show('🎞 Читаю результат…');
        const { uri } = await FS.getUri({ path: outName, directory: 'CACHE' });
        let blob;
        try {
          const rr = await withTimeout(fetch(cap.convertFileSrc(uri)), 15000, 'чтение файла');
          if (!rr.ok) throw new Error('http ' + rr.status);
          blob = await withTimeout(rr.blob(), 90000, 'загрузка в память');
        } catch (e) {
          show('🎞 Читаю другим способом…');
          const rd = await withTimeout(FS.readFile({ path: outName, directory: 'CACHE' }), 180000, 'readFile');
          blob = await (await fetch('data:video/mp4;base64,' + rd.data)).blob();
        }
        if (!blob || !blob.size) throw new Error('пустой результат');
        // переносим данные в обычную память: файл из временного файла Android при отправке может «зависать»
        show('🎞 Копирую в память…');
        blob = new Blob([await withTimeout(blob.arrayBuffer(), 90000, 'копирование')], { type: 'video/mp4' });
        show('🎞 Готово: ' + mb(file.size) + ' → ' + mb(blob.size));
        await sleep(900);
        if (blob.size >= file.size * 0.95) return file; // не стало меньше — оставляем исходный
        return new File([blob], (file.name || 'video').replace(/\.[^.]+$/, '') + '.mp4', { type: 'video/mp4', lastModified: Date.now() });
      } catch (e) {
        console.log('[video]', e && e.message);
        show('⚠ Видео: ' + ((e && e.message) || String(e)).slice(0, 120));
        await sleep(6000);
        return file;
      } finally {
        window._mcCompressing = false;
        hide();
        try { if (h) h.remove(); } catch (e) {}
        // временные файлы удаляем в фоне, не дожидаясь: отправка ролика не должна от этого зависеть
        for (const n of [inName, outName]) { try { FS.deleteFile({ path: n, directory: 'CACHE' }).catch(() => {}); } catch (e) {} }
      }
    };
    window.mcNativeStatus = t => { if (t) show(t); else hide(); };
  })();

  // ═══ Служба «идёт загрузка»: пока грузятся или сжимаются файлы, Android не усыпляет приложение (только APK) ═══
  (function () {
    const McS = (cap.Plugins && cap.Plugins.McSys) || (cap.registerPlugin && cap.registerPlugin('McSys'));
    if (!McS) return;
    let on = false, text = '', dead = false, idle = 0, busy = false;
    async function set(want, t) {
      if (dead || busy) return;
      if (want === on && (!want || t === text)) return;
      busy = true;
      try { await McS.keepAlive({ on: want, text: t }); on = want; text = t; }
      catch (e) { if (/implemented|unavailable/i.test(String((e && e.message) || e))) dead = true; } // старое приложение без службы — молчим
      finally { busy = false; }
    }
    function sync() {
      let n = 0;
      try {
        const l = window.mcPendList && window.mcPendList();
        n = l ? l.active.filter(r => r.state !== 'err' && !r.wifi).length : 0;
      } catch (e) {}
      const comp = !!window._mcCompressing, work = window._mcWork || '';
      if (n > 0 || comp || work) {
        idle = 0;
        set(true, work ? work : comp ? 'Сжимаю видео…' : 'Загружается файлов: ' + n);
      } else if (on && ++idle >= 2) { // выключаем не сразу: между сжатием и отправкой бывает пауза
        set(false, '');
      }
    }
    window.mcKeepSync = sync;
    setInterval(sync, 2500);
    // перед выходом из приложения службу выключаем явно
    window.mcKeepOff = async () => { try { await McS.keepAlive({ on: false }); on = false; } catch (e) {} };
  })();

  // ═══ Большие файлы только по Wi-Fi (только APK; плагин @capacitor/network) ═══
  (function () {
    const N = cap.Plugins && cap.Plugins.Network;
    const KEY = 'mc_wifi_big', MINB = 50 * 1024 * 1024;
    let type = 'unknown';
    const get = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
    window.mcWifiOnly = {
      available: !!N,
      get,
      set: v => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} try { if (window.mcPendNet) window.mcPendNet(); } catch (e) {} },
      limit: MINB
    };
    window.mcWifiBlocks = size => !!N && get() && (size || 0) >= MINB && type === 'cellular';
    if (!N) return;
    const apply = s => { type = !s || s.connected === false ? 'none' : (s.connectionType || 'unknown'); };
    try { N.getStatus().then(apply).catch(() => {}); } catch (e) {}
    try { N.addListener('networkStatusChange', s => { apply(s); try { if (window.mcPendNet) window.mcPendNet(); } catch (e) {} }); } catch (e) {}
  })();

  // ═══ Папка на телефоне: выбор, запоминание и запись файлов кусками (только APK; плагин McSys) ═══
  (function () {
    const McS = (cap.Plugins && cap.Plugins.McSys) || (cap.registerPlugin && cap.registerPlugin('McSys'));
    const KEY = 'mc_save_dir', CH = 3 * 1024 * 1024;
    const api = { available: false };
    window.mcSysFolder = api;
    if (!McS) return;
    const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    const toastX = (m, bad) => { try { if (window.toast) window.toast(m, !!bad); } catch (e) {} };
    api.get = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); return o && o.uri ? o : null; } catch (e) { return null; } };
    api.forget = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
    // выбор папки системным окном; null — отменила
    api.pick = async () => {
      let r; try { r = await McS.pickFolder(); } catch (e) { toastX('Не удалось выбрать папку', true); return null; }
      if (!r || r.cancelled || !r.uri) return null;
      const o = { uri: r.uri, name: r.name || 'Папка' };
      try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
      return o;
    };
    // папка, в которую можно писать: прежняя, если доступ ещё действует, иначе просим выбрать
    api.ensure = async () => {
      const f = api.get();
      if (f) { try { const r = await McS.hasFolder({ uri: f.uri }); if (r && r.ok) return f; } catch (e) {} }
      toastX('Выбери папку, куда сохранять файлы');
      return await api.pick();
    };
    // записать файл (Blob или Response с body) в папку кусками, без загрузки всего файла в память
    api.copy = async (folder, cacheName, name, mime) => McS.copyToFolder({ folder: folder.uri, cacheName, name, mime: mime || 'application/octet-stream' }); // файл из кэша приложения → в папку
    api.mkdirs = async (folder, path) => (await McS.mkdirs({ folder: folder.uri, path })).dir; // вложенные папки; вернёт адрес последней
    api.write = async (folder, name, mime, src, onProgress, dir) => {
      const { id } = await McS.openWrite({ folder: folder.uri, dir: dir || undefined, name, mime: mime || 'application/octet-stream' });
      let ok = false;
      try {
        if (src && typeof src.slice === 'function') {
          for (let off = 0; off < src.size; off += CH) {
            await McS.writeChunk({ id, data: await b64(src.slice(off, off + CH)) });
            if (onProgress) onProgress(Math.min(off + CH, src.size), src.size);
          }
        } else if (src && src.body && src.body.getReader) {
          const total = +(src.headers && src.headers.get('content-length')) || 0;
          const rd = src.body.getReader(); let buf = [], n = 0, got = 0;
          for (;;) {
            const { done, value } = await rd.read();
            if (value && value.length) {
              for (let o = 0; o < value.length; o += CH) { // кусок из сети бывает любого размера: режем по 3 МБ
                const part = value.subarray(o, o + CH);
                buf.push(part); n += part.length; got += part.length;
                if (n >= CH) { await McS.writeChunk({ id, data: await b64(new Blob(buf)) }); buf = []; n = 0; if (onProgress) onProgress(got, total); }
              }
            }
            if (done) { if (n > 0) { await McS.writeChunk({ id, data: await b64(new Blob(buf)) }); buf = []; n = 0; if (onProgress) onProgress(got, total); } break; }
          }
        } else {
          const bl = await src.blob();
          for (let off = 0; off < bl.size; off += CH) await McS.writeChunk({ id, data: await b64(bl.slice(off, off + CH)) });
        }
        ok = true;
      } finally {
        try { await McS.closeWrite({ id, abort: !ok }); } catch (e) { if (ok) throw e; }
      }
    };
    // плагин есть в этой сборке приложения?
    McS.hasFolder({ uri: '' }).then(() => { api.available = true; }).catch(() => {});
    // умеет ли эта сборка приложения вложенные папки (нужны резервной копии)? В старой сборке метода нет
    try { McS.mkdirs({}).then(() => { api.hasDirs = true; }).catch(e => { if (!/implemented|unavailable/i.test(String((e && e.message) || e))) api.hasDirs = true; }); } catch (e) {}
  })();

  // ═══ Отправка большого файла через «Поделиться»: пишем в кэш кусками, отдаём системному меню по адресу файла (только APK) ═══
  (function () {
    const FS = cap.Plugins && cap.Plugins.Filesystem, SH = cap.Plugins && cap.Plugins.Share;
    if (!FS || !SH) return;
    const CH = 3 * 1024 * 1024;
    const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    // true — отправлено; 'cancel' — человек закрыл меню; false — не получилось (можно пробовать другой способ)
    window.mcNativeShareFile = async function (blob, cacheName, title) {
      const name = 'mcs_' + Date.now() + '_' + String(cacheName || 'file').replace(/[^\w.\-]/g, '_');
      try {
        for (let off = 0, i = 0; i === 0 || off < blob.size; off += CH, i++) {
          const data = await b64(blob.slice(off, off + CH));
          if (i === 0) await FS.writeFile({ path: name, directory: 'CACHE', data });
          else await FS.appendFile({ path: name, directory: 'CACHE', data });
        }
        const { uri } = await FS.getUri({ path: name, directory: 'CACHE' });
        try { await SH.share({ title: title || name, url: uri, dialogTitle: title || 'Поделиться' }); }
        catch (e) { if (/cancel/i.test(String((e && e.message) || e))) return 'cancel'; throw e; }
        return true;
      } catch (e) {
        console.log('[share]', e && e.message);
        return false;
      } finally {
        setTimeout(() => { try { FS.deleteFile({ path: name, directory: 'CACHE' }).catch(() => {}); } catch (e) {} }, 10 * 60000);
      }
    };
    // временные файлы прошлых запусков убираем
    setTimeout(async () => {
      try { const r = await FS.readdir({ path: '', directory: 'CACHE' }); for (const f of (r && r.files) || []) { const n = f && (f.name || f); if (typeof n === 'string' && n.indexOf('mcs_') === 0) { try { await FS.deleteFile({ path: n, directory: 'CACHE' }); } catch (e) {} } } } catch (e) {}
    }, 20000);
  })();

  // ═══ Запись голоса в фоне: пока идёт запись с микрофона, держим службу переднего плана (только APK) ═══
  (function () {
    const McR = (cap.Plugins && cap.Plugins.McRec) || (cap.registerPlugin && cap.registerPlugin('McRec'));
    const md = navigator.mediaDevices;
    if (!McR || !md || !md.getUserMedia || !window.MediaStreamTrack) return;
    const live = new Set();
    const svcStart = async () => { try { await McR.start(); } catch (e) { console.log('[rec] start', e && e.message); } };
    const svcStop = async () => { try { await McR.stop(); } catch (e) { console.log('[rec] stop', e && e.message); } };
    const forget = t => { if (live.delete(t) && live.size === 0) svcStop(); };
    const origGUM = md.getUserMedia.bind(md);
    md.getUserMedia = async function (c) {
      const s = await origGUM(c);                       // разрешение на микрофон уже получено
      try {
        if (c && c.audio) {
          const tr = s.getAudioTracks();
          if (tr.length) {
            tr.forEach(t => { live.add(t); t.addEventListener('ended', () => forget(t)); });
            await svcStart();
          }
        }
      } catch (e) {}
      return s;
    };
    const origStop = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function () { origStop.call(this); forget(this); };
  })();

  // ═══ Пересборка (декабрь 2026): Галерея / Загрузки и выбор контакта через McSys ═══
  // Новые методы есть только в новой сборке APK; в старой всё работает как раньше (Документы, без контактов).
  (function () {
    const McS = (cap.Plugins && cap.Plugins.McSys) || (cap.registerPlugin && cap.registerPlugin('McSys'));
    const FS = cap.Plugins && cap.Plugins.Filesystem;
    if (!McS) return;
    const has = m => { try { const h = (cap.PluginHeaders || []).find(x => x && x.name === 'McSys'); return !!(h && (h.methods || []).some(x => x && x.name === m)); } catch (e) { return false; } };
    const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    const CH = 3 * 1024 * 1024;
    const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', aac: 'audio/aac', pdf: 'application/pdf', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain' };
    const mimeOf = (blob, name) => { const t = blob && blob.type; if (t && t !== 'application/octet-stream') return t.split(';')[0]; const e = String(name || '').split('.').pop().toLowerCase(); return MIME[e] || 'application/octet-stream'; };

    // фото и видео → Галерея › Мои карточки, аудио → Музыка › Мои карточки, остальное → Загрузки › Мои карточки.
    // Возвращает строку «Галерея › Мои карточки › имя» или null (старая сборка, Android 9 и ниже, ошибка) — тогда сохраняем по-старому.
    if (has('saveToMedia') && FS) {
      window.mcNativeMediaSave = async function (blob, name) {
        const cacheName = 'mcm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        try {
          for (let off = 0, i = 0; i === 0 || off < blob.size; off += CH, i++) {
            const data = await b64(blob.slice(off, off + CH));
            if (i === 0) await FS.writeFile({ path: cacheName, directory: 'CACHE', data });
            else await FS.appendFile({ path: cacheName, directory: 'CACHE', data });
          }
          const r = await McS.saveToMedia({ cacheName, name: String(name || 'file'), mime: mimeOf(blob, name) });
          if (!r || r.unsupported) { window._mcMediaErr = r && r.unsupported ? 'Android 9 или старше' : 'нет ответа'; return null; }
          window._mcMediaErr = '';
          return (r.where || 'Загрузки') + ' › Мои карточки › ' + (r.name || name);
        } catch (e) { console.log('[media save]', e && e.message); window._mcMediaErr = String((e && e.message) || e).slice(0, 80); return null; }
        finally { try { FS.deleteFile({ path: cacheName, directory: 'CACHE' }).catch(() => {}); } catch (e) {} }
      };
    }

    // выбор контакта: системное окно Android, приложение видит только выбранный контакт.
    // Подменяем navigator.contacts.select — так работают все прежние кнопки «📱 Выбрать из контактов».
    if (has('pickContact')) {
      window.mcNativeContacts = true;
      const select = async () => {
        const r = await McS.pickContact();
        if (!r || r.cancelled) return [];
        return [{ name: r.name ? [r.name] : [], tel: r.phone ? [r.phone] : [] }];
      };
      try {
        if (!('contacts' in navigator)) Object.defineProperty(navigator, 'contacts', { value: { select, getProperties: async () => ['name', 'tel'] }, configurable: true });
        else navigator.contacts.select = select;
        if (!('ContactsManager' in window)) window.ContactsManager = function () {};
      } catch (e) { console.log('[contacts]', e && e.message); }
    }
  })();

  const PN = cap.Plugins && cap.Plugins.PushNotifications;
  if (!PN) { console.log('[native] плагин PushNotifications не найден'); return; }

  const TOKEN_KEY = 'mc_fcm_token';
  const ON_KEY = 'mc_native_push'; // '1' — включены, '0' — выключены вручную, пусто — ещё не выбирали
  const SITE_PREFIX = 'https://vales-chayv.github.io/check-list/';
  // ссылка из уведомления: берём из неё только параметры и открываем их на нашей (встроенной) странице
  function openSiteUrl(url) {
    if (!url || url.indexOf(SITE_PREFIX) !== 0) return;
    const q = url.slice(SITE_PREFIX.length).replace(/^\/?/, '');
    const target = location.pathname + (q ? (q.charAt(0) === '?' ? q : '?' + q) : '');
    if (target !== location.pathname + location.search) location.href = target;
  }
  const post = async body => fetch(FUNC_URL, {
    method: 'POST',
    headers: await mcFuncHeaders(), // 17 декабря: сервер проверяет, кто прислал
    body: JSON.stringify(body)
  });

  // ждём, пока приложение узнает, кто вошёл (иначе подписка сохранится без владельца)
  async function waitForUser() {
    for (let i = 0; i < 600 && !currentUser?.id; i++) await new Promise(r => setTimeout(r, 500));
    return !!currentUser?.id;
  }

  async function sendTokenToServer(token) {
    if (!(await waitForUser())) return;
    await post({
      fcmToken: token,
      deviceName: 'Android-приложение',
      userId: currentUser.id,
      timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || null)
    });
  }

  async function registerNative(ask) {
    let perm = await PN.checkPermissions();
    if (perm.receive !== 'granted') {
      if (!ask) return false;
      perm = await PN.requestPermissions();
    }
    if (perm.receive !== 'granted') return false;
    try {
      await PN.createChannel({ id: 'mc_default', name: 'Мои карточки', description: 'Напоминания и сообщения', importance: 5, visibility: 1, vibration: true });
    } catch (e) {}
    await PN.register(); // токен придёт в событие 'registration'
    return true;
  }

  // ── события от Firebase ──
  PN.addListener('registration', t => {
    try { localStorage.setItem(TOKEN_KEY, t.value); } catch (e) {}
    sendTokenToServer(t.value)
      .then(() => { if (typeof checkPushStatus === 'function') checkPushStatus(); })
      .catch(e => console.log('[native] ошибка отправки токена', e && e.message));
  });
  PN.addListener('registrationError', e => console.log('[native] ошибка регистрации FCM', JSON.stringify(e)));
  // тап по уведомлению — открываем нужный чат/карточку
  PN.addListener('pushNotificationActionPerformed', a => {
    const url = a && a.notification && a.notification.data && a.notification.data.url;
    openSiteUrl(url);
  });

  // ── подмена функций из app-init.js / app-settings.js ──
  window.subscribeToPush = async function () {
    try {
      const st = localStorage.getItem(ON_KEY);
      if (st === '0') return;
      if (!(await waitForUser())) return;
      const ok = await registerNative(st === null);
      if (ok && st === null) localStorage.setItem(ON_KEY, '1');
    } catch (e) { console.log('[native] subscribeToPush', e && e.message); }
  };

  window.checkPushStatus = async function () {
    const txt = document.getElementById('push-txt');
    const on = document.getElementById('push-on-btn');
    const off = document.getElementById('push-off-btn');
    if (!txt || !on || !off) return;
    let perm = { receive: 'prompt' };
    try { perm = await PN.checkPermissions(); } catch (e) {}
    if (perm.receive === 'denied') {
      txt.textContent = '⛔ Запрещено в настройках телефона';
      on.style.display = 'none'; off.style.display = 'none';
      return;
    }
    const enabled = localStorage.getItem(ON_KEY) === '1' && perm.receive === 'granted';
    txt.textContent = enabled ? '✅ Включены на этом устройстве' : '⭕ Не включены';
    on.style.display = enabled ? 'none' : 'block';
    off.style.display = enabled ? 'block' : 'none';
  };

  window.subscribePush = async function () {
    try {
      const ok = await registerNative(true);
      if (!ok) { toast('Разрешение не дано', true); return; }
      localStorage.setItem(ON_KEY, '1');
      toast('✅ Уведомления включены!');
      checkPushStatus();
    } catch (e) { toast('Ошибка: ' + (e.message || String(e)), true); }
  };

  window.unsubscribePush = async function () {
    try {
      const token = localStorage.getItem(TOKEN_KEY);
      localStorage.setItem(ON_KEY, '0');
      if (token) { try { await post({ unsubscribe: true, fcmToken: token }); } catch (e) {} }
      try { await PN.unregister(); } catch (e) {}
      localStorage.removeItem(TOKEN_KEY);
      toast('Уведомления отключены');
      checkPushStatus();
    } catch (e) { toast('Ошибка: ' + (e.message || String(e)), true); }
  };

  // ── открыли чат — убираем именно его пуши из шторки Android ──
  window.mcClearNative = async function (cardId, cardTitle) {
    try {
      const r = await PN.getDeliveredNotifications();
      const mine = (r.notifications || []).filter(n =>
        String((n.data && n.data.url) || '').includes('openCard=' + cardId) ||
        (cardTitle && (n.title === '💬 ' + cardTitle || String(n.body || '').includes('«' + cardTitle + '»')))
      );
      if (mine.length) await PN.removeDeliveredNotifications({ notifications: mine });
    } catch (e) { console.warn('clear native', e); }
  };
  // ── локальные будильники для интервальных напоминаний ──
  const LN = cap.Plugins && cap.Plugins.LocalNotifications;
  const ALARMS_KEY = 'mc_alarms';   // {cardId: номер последнего поставленного будильника}
  const ALARMS_AHEAD = 100;         // сколько будильников ставим вперёд
  const alarmsLoad = () => { try { return JSON.parse(localStorage.getItem(ALARMS_KEY) || '{}'); } catch (e) { return {}; } };
  const alarmsSave = m => { try { localStorage.setItem(ALARMS_KEY, JSON.stringify(m)); } catch (e) {} };
  function alarmBase(cardId) {
    let h = 0;
    for (let i = 0; i < cardId.length; i++) h = (h * 31 + cardId.charCodeAt(i)) >>> 0;
    return (h % 20000) * 100000;
  }
  const alarmId = (cardId, k) => alarmBase(cardId) + (k % 100000);

  async function alarmsPerm(ask) {
    try {
      let p = await LN.checkPermissions();
      if (p.display !== 'granted' && ask) p = await LN.requestPermissions();
      if (p.display !== 'granted') return false;
    } catch (e) { return false; }
    try {
      const ex = await LN.checkExactNotificationSetting();
      if (ex.exact_alarm !== 'granted' && ask) {
        toast('Разреши «Будильники и напоминания» для этого приложения');
        await LN.changeExactNotificationSetting();
      }
    } catch (e) {}
    return true;
  }

  async function alarmsCancel(cardId) {
    const map = alarmsLoad();
    const lastK = map[cardId] || 0;
    try {
      const list = [];
      for (let k = 1; k <= lastK; k++) list.push({ id: alarmId(cardId, k) });
      if (list.length) await LN.cancel({ notifications: list });
    } catch (e) { console.log('[native] alarms cancel', e && e.message); }
    delete map[cardId];
    alarmsSave(map);
  }

  async function alarmsFill(card, run) {
    const every = parseInt(run.everyMin, 10);
    const start = Date.parse(run.startedAt);
    if (!every || isNaN(start)) return 0;
    const step = every * 60000;
    const now = Date.now();
    const kNow = Math.floor((now - start) / step);
    const map = alarmsLoad();
    const lastK = map[card.id] || 0;
    if (lastK - kNow >= 50) return 0; // запас ещё большой
    const end = new Date(); end.setHours(24, 0, 0, 0);
    const url = SITE_PREFIX + '?openSpace=' + encodeURIComponent(card.space_id) + '&openCard=' + encodeURIComponent(card.id);
    const items = [];
    let lastUsed = lastK;
    for (let k = Math.max(lastK + 1, kNow + 1); items.length < ALARMS_AHEAD; k++) {
      const t = start + k * step;
      if (t >= end.getTime()) break;
      if (t <= now + 3000) continue;
      items.push({
        id: alarmId(card.id, k),
        title: card.title || 'Напоминание',
        body: 'Напоминание · каждые ' + every + ' мин',
        channelId: 'mc_default',
        schedule: { at: new Date(t), allowWhileIdle: true },
        extra: { url }
      });
      lastUsed = k;
    }
    if (!items.length) return 0;
    await LN.schedule({ notifications: items });
    map[card.id] = lastUsed;
    alarmsSave(map);
    return items.length;
  }

  // проверка: что стоит — актуально ли, при необходимости снять или дозавести
  async function alarmsSync() {
    if (!LN || typeof cards === 'undefined' || !Array.isArray(cards)) return;
    const token = localStorage.getItem(TOKEN_KEY);
    const map = alarmsLoad();
    for (const cardId of Object.keys(map)) {
      const card = cards.find(c => c.id === cardId);
      if (!card) continue; // карточка из другого кабинета — не трогаем
      const run = (typeof intervalRunActive === 'function') ? intervalRunActive(card) : null;
      if (!run || card.status === 'done' || !token || run.localToken !== token) { await alarmsCancel(cardId); continue; }
      try { await alarmsFill(card, run); } catch (e) {}
    }
  }

  window.mcAlarmsStart = async function (card, run) {
    try {
      if (!LN || !localStorage.getItem(TOKEN_KEY)) return null;
      if (!(await alarmsPerm(true))) return null;
      await alarmsCancel(card.id);
      const n = await alarmsFill(card, run);
      return n > 0 ? localStorage.getItem(TOKEN_KEY) : null;
    } catch (e) { console.log('[native] alarms start', e && e.message); return null; }
  };
  window.mcAlarmsCancel = alarmsCancel;
  window.mcAlarmsSync = alarmsSync;

  if (LN) {
    LN.addListener('localNotificationActionPerformed', a => {
      const url = a && a.notification && a.notification.extra && a.notification.extra.url;
      openSiteUrl(url);
    });
    setInterval(alarmsSync, 60000);
    setTimeout(alarmsSync, 8000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) alarmsSync(); });
  }
  // ── старт: при каждом запуске обновляем токен, при первом запуске сами просим разрешение ──
  window.subscribeToPush();
})();
