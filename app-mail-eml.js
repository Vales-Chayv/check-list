// ═══════════════════════════════════════════════════════════════════
//  ПОЧТОВЫЙ ЯЩИК (28 декабря 2026, mc-v538; первый шаг почтового модуля, решения Натальи)
//  Письмо — не карточка: оно лежит в личном ящике вне кабинетов (таблица mail_items, SQL mail-box.sql).
//  Хранение «смешанное»: в облаке список и текст письма (килобайты), вложения и оригинал — только на этом
//  устройстве (mcbig:, как большие файлы; на другом устройстве — «запросить с …»).
//  Вход: перетащить .eml/.msg на окно (ПК) или выбрать файл письма в 📎 (любое окно выбора файла).
//  Письмо разбирается прямо в браузере (lib-postal-mime.js, lib-msgreader.js — грузятся при первом письме).
//  Кнопка ✉️ в лобби и «✉️ Почта» в верхней панели ПК открывают ящик: ПК — правая половина, телефон — весь экран.
//  Шаг 2 (29 декабря, mc-v540, SQL mail-box-2.sql): «📌 Это я» — мои имена ищутся в тексте письма, такие письма
//  помечены «👤 вам», фильтр «👤 Мне»; «ответил другой» — по Message-ID / In-Reply-To (или теме Re: и получателям)
//  исходное письмо получает «↩ Ответил: …» и вопрос «Закрыть / Оставить себе», сигнал для него гаснет;
//  папка-наблюдатель (ПК, Chrome/Edge): письма из выбранной папки сами ложатся в почту и переносятся в «Загружено».
//  Шаг 3 (29 декабря, mc-v541, SQL mail-box-3.sql): разделы «☀ Сегодня / ⏰ Позже / ⏳ Жду ответа» (поле flow),
//  «Ждёшь ответа?» после «↩ Ответить», «📞 Устный ответ» со своей датой, напоминания о «Жду ответа» —
//  по сроку письма или раз в неделю (сводка «⏳ Без ответа» в выбранный день; только письма, ждущие ≥ 2 дней).
//  Шаг 4 (29 декабря, mc-v542): «🗂 В карточку» — выделенный текст / заметка / тема → запись в карточке выбранного
//  кабинета (или новой) со сроком и файлами; запись помнит письмо (entry.mail), письмо — карточки (flow.links);
//  все записи из письма выполнены → «Перейти к письму?». SQL не нужен (связи в поле flow шага 3).
//  Шаг 5 (29 декабря, mc-v544, SQL mail-box-4.sql): циклы — «↩ Ответить» (отправителю / всем + вручную / из группы),
//  «➡ Переслать» и «✂ Переслать часть» с ожиданием ответа (от группы — достаточно одного), ожидания по людям,
//  путь письма, «⚠ Внимание» (N напоминаний без ответа, напоминание каждый день), «Прочитано» → «Завершено»,
//  записная книжка (люди из писем + участники кабинетов с настоящей почтой profiles.contact_email) и группы получателей.
//  Шаг 6 (30 декабря, mc-v545): «Мост Outlook» (mc-bridge.exe, Windows + классический Outlook) через папку для писем:
//  мост кладёт письма (категория «Мои карточки» / флажок / новые в выбранных папках) как .msg в корень папки,
//  приложение кладёт задания в «На отправку» (ответ / ответ всем / пересылка / часть / напоминание), мост открывает
//  письмо в Outlook для проверки и сообщает в «Отчёты»: открыто / отправлено (+ Message-ID) / ошибка.
// ═══════════════════════════════════════════════════════════════════
(function () {
  const MAIL_RE = /\.(eml|msg)$/i;
  const isMailFile = f => !!f && (MAIL_RE.test(f.name || '') || /message\/rfc822|vnd\.ms-outlook/i.test(f.type || ''));
  const isMsg = f => /\.msg$/i.test(f.name || '') || /vnd\.ms-outlook/i.test(f.type || '');
  const TEXT_MAX = 20000;
  const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip', txt: 'text/plain', dwg: 'image/vnd.dwg', skp: 'application/vnd.sketchup.skp' };
  const e2 = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (m, bad) => { try { toast(m, bad); } catch (_) {} };
  const KB = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ';

  let _pm = null, _mr = null;
  const libPM = async () => _pm || (_pm = (await import('./lib-postal-mime.js')).default);
  const libMR = async () => _mr || (_mr = (await import('./lib-msgreader.js')).default);

  function htmlToText(html) {
    try {
      const d = new DOMParser().parseFromString(String(html || ''), 'text/html');
      d.querySelectorAll('style,script,head').forEach(x => x.remove());
      d.querySelectorAll('br').forEach(x => x.replaceWith('\n'));
      d.querySelectorAll('p,div,tr,li,h1,h2,h3,h4').forEach(x => x.append('\n'));
      return (d.body ? d.body.textContent : '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    } catch (e) { return ''; }
  }
  const cleanText = t => String(t || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const addr = a => a ? { name: String(a.name || '').replace(/^['"]|['"]$/g, '').trim(), address: String(a.address || a.email || '').trim() } : { name: '', address: '' };
  const who = a => (a && (a.name || a.address)) || '';

  // ── 30 декабря: письма .msg, загруженные до mc-v548, где иврит/кириллица прочитаны латиницей («ùìåí» вместо «שלום») ──
  // 31 декабря: выбор кодировки по всему тексту, а не по одному символу (макаф или огласовка в иврите не делают текст русским)
  const RARE_RU = /[\u0439\u0449\u044a]/g; // й щ ъ: в русском ~2% букв, в иврите, прочитанном «по-русски» (י ש ת), ~18%
  function heOrRu(v) { // v — строка байтов 0–255; 'he' | 'ru'
    const Y = (v.match(/[\u00fb\u00fc\u00ff]/g) || []).length; // ы ь я — в windows-1255 этих букв нет
    if (Y) return 'ru';
    let ru = ''; try { ru = new TextDecoder('windows-1251').decode(Uint8Array.from(v, c => c.charCodeAt(0))); } catch (e) { return 'he'; }
    const low = ru.toLowerCase(), C = (low.match(/[\u0430-\u044f]/g) || []).length, R = (low.match(RARE_RU) || []).length;
    return C && R / C > 0.07 ? 'he' : 'ru';
  }
  function unAnsi(v) {
    if (typeof v !== 'string' || !/[\u00c0-\u00ff]/.test(v) || /[^\u0000-\u00ff]/.test(v)) return v;
    const hi = (v.match(/[\u00c0-\u00ff]/g) || []).length; if (hi < 2) return v;
    const bytes = Uint8Array.from(v, c => c.charCodeAt(0));
    const dec = l => { try { return new TextDecoder(l).decode(bytes); } catch (e) { return null; } };
    const mixed = t => (t.match(/[a-z][\u05d0-\u05ea\u0400-\u04ff]|[\u05d0-\u05ea\u0400-\u04ff][a-z]/gi) || []).length; // «café» — буква внутри латинского слова
    const lang = heOrRu(v), out = dec(lang === 'he' ? 'windows-1255' : 'windows-1251');
    if (!out) return v;
    const L = (out.match(lang === 'he' ? /[\u05d0-\u05ea]/g : /[\u0400-\u04ff]/g) || []).length;
    if (L >= hi * 0.6 && mixed(out) <= L * 0.2) return out;
    return v;
  }
  // письма, «починенные» в mc-v548 не в ту сторону: иврит стал кириллицей («оаъ:» вместо «מאת:») — вернуть байты windows-1251 и прочитать как windows-1255
  let _cp1251 = null;
  function reHe(v) {
    if (typeof v !== 'string' || !/[\u0430-\u044f]/.test(v)) return v;
    if (!_cp1251) { _cp1251 = new Map(); try { const t = new TextDecoder('windows-1251').decode(Uint8Array.from({ length: 256 }, (_, k) => k)); [...t].forEach((c, k) => { if (k >= 128) _cp1251.set(c, k); }); } catch (e) { return v; } }
    // только куски из кириллицы (и знаков 0x80–0xBF), где «редких» букв много — это иврит
    return v.replace(/[\u0400-\u04ff\u0080-\u00bf\u2010-\u203a\u20ac\u2116\u2122][\u0400-\u04ff\u0080-\u00bf\u2010-\u203a\u20ac\u2116\u2122\s\d.,:;!?()"'\-]*/g, part => {
      const low = part.toLowerCase(), C = (low.match(/[\u0430-\u044f]/g) || []).length; if (C < 3) return part;
      if (/[\u044b\u044c\u044f\u0410-\u042f]/.test(part)) return part; // ы ь я и заглавные — настоящий русский
      if ((low.match(RARE_RU) || []).length / C <= 0.07) return part;
      const b = []; for (const ch of part) { const c = ch.charCodeAt(0); if (c < 128) b.push(c); else if (_cp1251.has(ch)) b.push(_cp1251.get(ch)); else return part; }
      try { return new TextDecoder('windows-1255').decode(Uint8Array.from(b)); } catch (e) { return part; }
    });
  }
  async function fixAnsiOld() {
    let me = new Set(); try { me = myAddrs(); } catch (e) {}
    for (const it of ITEMS) {
      if ((it.folder || 'inbox') === 'inbox' && it.from_addr && me.has(String(it.from_addr).trim().toLowerCase()) && !(it.flow && (it.flow.tag || it.flow.wait || ((it.flow.path || []).length)))) { /* 1 января: своё письмо с ответом («пришёл ответ») не прячем обратно */ it.folder = 'sent'; it.is_read = true; it.updated_at = new Date().toISOString(); await putLocal(it); push(it, 'upd'); } // своё письмо, пришедшее до mc-v549
      if (!/\.msg$/i.test(it.file_name || '')) continue;
      let ch = false;
      const f = v => { const n = reHe(unAnsi(v)); if (n !== v) ch = true; return n; };
      it.subject = f(it.subject); it.from_name = f(it.from_name); it.body = f(it.body); it.file_name = f(it.file_name);
      ['to_list', 'cc_list'].forEach(k => { if (Array.isArray(it[k])) it[k] = it[k].map(x => x && typeof x === 'object' ? { ...x, name: f(x.name) } : x); });
      if (Array.isArray(it.atts)) it.atts = it.atts.map(a => a && typeof a === 'object' ? { ...a, name: f(a.name) } : a);
      if (ch) { it.updated_at = new Date().toISOString(); await putLocal(it); push(it, 'upd'); }
    }
  }

  // → { subject, from, to[], cc[], date, text, atts[{name,type,size,blob,inline}] }
  async function parseMail(file) {
    const buf = await file.arrayBuffer();
    if (isMsg(file)) {
      const R = await libMR();
      let r = new R(new Uint8Array(buf));
      let d = r.getFileData();
      // 30 декабря: старый формат .msg хранит текст в кодировке письма (иврит — windows-1255), без неё читается латиницей
      const cp = d && !d.error && (+d.messageCodepage || +d.internetCodepage);
      if (cp && ![1200, 1201, 65001, 20127, 1252, 28591].includes(cp)) {
        try { const r2 = new R(new Uint8Array(buf)); r2.parserConfig = { ansiEncoding: String(cp) }; const d2 = r2.getFileData(); if (d2 && !d2.error) { r = r2; d = d2; } } catch (e) {}
      }
      if (!d || d.error) throw new Error(d && d.error || 'msg');
      const smtp = v => (v && !/^\/o=/i.test(v) && /@/.test(v)) ? v : '';
      const hdr = k => { const m = String(d.headers || '').match(new RegExp('^' + k + ':\\s*(.+(?:\\r?\\n[ \\t].+)*)', 'im')); return m ? m[1].replace(/\r?\n[ \t]+/g, ' ').trim() : ''; };
      const hFrom = hdr('From'), hMail = (hFrom.match(/<([^>]+)>/) || [, /@/.test(hFrom) ? hFrom : ''])[1];
      const rec = (d.recipients || []).map(x => ({ ...addr({ name: x.name, address: smtp(x.smtpAddress) || smtp(x.email) }), kind: x.recipType || 'to' }));
      const atts = [];
      for (const a of (d.attachments || [])) {
        if (a.innerMsgContent) continue;
        try {
          const c = r.getAttachment(a);
          const name = c.fileName || a.fileName || a.fileNameShort || 'file';
          const type = a.attachMimeTag || MIME[String(name).split('.').pop().toLowerCase()] || '';
          atts.push({ name, type, size: c.content.length, blob: new Blob([c.content], { type }), inline: !!(a.pidContentId && c.content.length < 40960) || !!a.attachmentHidden });
        } catch (e) {}
      }
      let text = cleanText(d.body);
      if (!text && d.bodyHtml) text = htmlToText(d.bodyHtml);
      const dt = d.messageDeliveryTime || d.clientSubmitTime || d.creationTime;
      return {
        subject: d.subject || '', from: addr({ name: d.senderName && d.senderName !== 'Unknown' ? d.senderName : hFrom.replace(/<[^>]*>/, '').trim(), address: smtp(d.senderSmtpAddress) || smtp(d.senderEmail) || smtp(hMail) }),
        to: rec.filter(x => x.kind !== 'cc' && x.kind !== 'bcc'), cc: rec.filter(x => x.kind === 'cc'),
        date: dt ? new Date(dt) : null, text, atts,
        mid: d.messageId || hdr('Message-ID'), irt: hdr('In-Reply-To'), refs: hdr('References')
      };
    }
    const P = await libPM();
    const m = await P.parse(buf);
    const atts = (m.attachments || []).map(a => {
      const size = a.content ? (a.content.byteLength != null ? a.content.byteLength : a.content.length) : 0;
      const name = a.filename || (a.mimeType && a.mimeType.startsWith('image/') ? 'image.' + a.mimeType.split('/')[1] : 'file');
      return { name, type: a.mimeType || '', size, blob: new Blob([a.content || ''], { type: a.mimeType || '' }), inline: (a.disposition === 'inline' || !!a.contentId) && size < 40960 };
    });
    return {
      subject: m.subject || '', from: addr(m.from), to: (m.to || []).map(addr), cc: (m.cc || []).map(addr),
      date: m.date ? new Date(m.date) : null, text: cleanText(m.text) || htmlToText(m.html), atts,
      mid: m.messageId || '', irt: m.inReplyTo || '', refs: m.references || ''
    };
  }

  const fmtDate = d => { try { return d && !isNaN(d) ? d.toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; } catch (e) { return ''; } };

  // оригинал только на этом устройстве (как большие файлы: mcbig:, плитка «на другом устройстве» на остальных)
  async function keepLocal(file) {
    if (typeof mcVaultPut !== 'function' || typeof mcVaultLink !== 'function') return null;
    const id = await mcVaultPut(file, 'big');
    const url = 'mcbig:' + id;
    await mcVaultLink(id, url);
    try { if (typeof _mcBigHave !== 'undefined') _mcBigHave.add(url); } catch (_) {}
    const me = (typeof currentUser !== 'undefined' && currentUser) || {};
    return { id: uid(), name: file.name || 'письмо.eml', type: (typeof MC_BIG_TYPE !== 'undefined' ? MC_BIG_TYPE : 'application/octet-stream'), size: file.size, data: url, ts: Date.now(),
      big: { type: file.type || (isMsg(file) ? 'application/vnd.ms-outlook' : 'message/rfc822'), dev: typeof mcDevId === 'function' ? mcDevId() : '', devName: typeof mcDevName === 'function' ? mcDevName() : '', by: me.id || null, byName: localStorage.getItem('mc_current_member') || me.display_name || '' } };
  }

  async function openOrig(url, name) {
    try {
      const b = typeof mcLocalBlob === 'function' ? await mcLocalBlob(url) : null;
      if (!b) { T('Оригинал письма хранится на другом устройстве', true); return; }
      if (typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof window.mcNativeSaveFile === 'function') { const w = await window.mcNativeSaveFile(b, name || 'письмо.eml'); if (w) { T('Сохранено: ' + w); return; } }
      const u = URL.createObjectURL(b), a = document.createElement('a');
      a.href = u; a.download = name || 'письмо.eml'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    } catch (e) { T('Не удалось открыть оригинал', true); }
  }

  // ── хранение: облако (mail_items) + копия на устройстве (IndexedDB mc-mail) ──
  let _db = null;
  function idb() {
    if (_db) return _db;
    _db = new Promise((res, rej) => { const r = indexedDB.open('mc-mail', 2); r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' }); if (!d.objectStoreNames.contains('pend')) d.createObjectStore('pend', { keyPath: 'id' }); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'k' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return _db;
  }
  async function st(store, mode, fn) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(store, mode); const o = t.objectStore(store); const out = fn(o); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); }
  const myId = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || localStorage.getItem('mc_user_id') || '';
  let ITEMS = [];
  async function loadLocal() { try { const all = await st('items', 'readonly', o => o.getAll()); ITEMS = (all || []).filter(x => !x.user_id || x.user_id === myId()); } catch (e) { ITEMS = []; } try { await fixAnsiOld(); } catch (e) {} sortItems(); }
  const sortItems = () => ITEMS.sort((a, b) => String(b.sent_at || b.created_at || '').localeCompare(String(a.sent_at || a.created_at || '')));
  const putLocal = it => st('items', 'readwrite', o => o.put(it)).catch(() => {});
  const delLocal = id => st('items', 'readwrite', o => o.delete(id)).catch(() => {});
  const NEWC = ['message_id', 'in_reply_to', 'refs', 'reply_of', 'replied_by', 'reply_ask']; // шаг 2 (mail-box-2.sql)
  const SRV = ['id', 'folder', 'is_read', 'from_name', 'from_addr', 'to_list', 'cc_list', 'sent_at', 'subject', 'body', 'body_cut', 'notes', 'atts', 'orig', 'file_name', 'msg_key', ...NEWC];
  SRV.push('flow'); // шаг 3 (mail-box-3.sql)
  let _noTable = false, _noCols = false, _noFlow = false;
  const srvRow = it => { const o = {}; SRV.forEach(k => { if (it[k] !== undefined && !(_noCols && NEWC.includes(k)) && !(_noFlow && k === 'flow')) o[k] = it[k]; }); return o; };
  async function push(it, kind) {
    if (_noTable) return false;
    try {
      if (!navigator.onLine || typeof sb === 'undefined') throw new Error('offline');
      let r;
      if (kind === 'del') r = await sb.from('mail_items').delete().eq('id', it.id);
      else if (kind === 'ins') r = await sb.from('mail_items').insert(srvRow(it));
      else r = await sb.from('mail_items').update(srvRow(it)).eq('id', it.id);
      if (r.error) {
        const em = (r.error.message || '') + ' ' + (r.error.code || '');
        if (kind !== 'del' && !_noFlow && /column|PGRST204|42703/i.test(em) && /\bflow\b/.test(em)) { _noFlow = true; T('Выполните SQL mail-box-3.sql в Supabase — пока разделы «Сегодня / Позже / Жду ответа» хранятся только на этом устройстве', true); return push(it, kind); }
        if (kind !== 'del' && !_noCols && /column|PGRST204|42703/i.test(em) && /message_id|in_reply_to|refs|reply_of|replied_by|reply_ask|PGRST204|42703/i.test(em)) { _noCols = true; T('Выполните SQL mail-box-2.sql в Supabase — пока пометки ответов хранятся только на этом устройстве', true); return push(it, kind); }
        if (/relation .*mail_items|does not exist|schema cache/i.test(r.error.message || '')) { _noTable = true; T('Сначала выполните SQL mail-box.sql в Supabase — письма пока хранятся только на этом устройстве', true); }
        else if (kind === 'ins' && r.error.code === '23505') return true;
        else throw r.error;
        return false;
      }
      await st('pend', 'readwrite', o => o.delete(it.id + ':' + kind)).catch(() => {});
      return true;
    } catch (e) {
      await st('pend', 'readwrite', o => o.put({ id: it.id + ':' + kind, kind, item: kind === 'del' ? { id: it.id } : it, ts: Date.now() })).catch(() => {});
      return false;
    }
  }
  async function flushPend() {
    if (!navigator.onLine || typeof sb === 'undefined') return;
    let p = []; try { p = await st('pend', 'readonly', o => o.getAll()); } catch (e) {}
    for (const x of (p || []).sort((a, b) => a.ts - b.ts)) { const cur = ITEMS.find(i => i.id === x.item.id); await push(x.kind === 'del' ? x.item : (cur || x.item), x.kind); }
  }
  async function pull() {
    if (_noTable || !navigator.onLine || typeof sb === 'undefined') return;
    try {
      await flushPend();
      const { data, error } = await sb.from('mail_items').select('*').order('sent_at', { ascending: false }).limit(1000);
      if (error) { if (/mail_items|does not exist|schema cache/i.test(error.message || '')) _noTable = true; return; }
      let pend = []; try { pend = await st('pend', 'readonly', o => o.getAll()); } catch (e) {}
      const pendIds = new Set((pend || []).map(x => x.item.id));
      const srv = new Map((data || []).map(r => [r.id, r]));
      ITEMS = ITEMS.filter(i => srv.has(i.id) || pendIds.has(i.id));
      for (const r of srv.values()) {
        const k = ITEMS.findIndex(i => i.id === r.id); if (pendIds.has(r.id) && k >= 0) continue;
        if (k >= 0) { const old = ITEMS[k]; [...NEWC, 'flow'].forEach(c => { if (!(c in r) && old[c] !== undefined) r[c] = old[c]; }); if (_noFlow && old.flow && ['today', 'later', 'wait'].includes(old.folder)) r.folder = old.folder; ITEMS[k] = r; } else ITEMS.push(r); // без mail-box-2.sql пометки ответов живут на устройстве
        await putLocal(r);
      }
      const d = await idb(); const keep = new Set(ITEMS.map(i => i.id));
      const all = await st('items', 'readonly', o => o.getAllKeys()); for (const id of all || []) if (!keep.has(id)) await delLocal(id);
      await fixAnsiOld();
      sortItems(); badge(); if (isOpen()) paint(); flowTick();
    } catch (e) { console.log('[mail pull]', e && e.message); }
  }

  // ── шаг 2: настройки почты (мои имена, мои адреса) — облако mail_settings + копия на устройстве ──
  const low = s => String(s || '').trim().toLowerCase();
  const msgIds = s => (String(s || '').match(/<[^<>\s]+>/g) || []).map(low);
  let SET = (() => { try { return JSON.parse(localStorage.getItem('mc_mail_set') || '{}') || {}; } catch (e) { return {}; } })();
  SET.names = Array.isArray(SET.names) ? SET.names : []; SET.addrs = Array.isArray(SET.addrs) ? SET.addrs : [];
  SET.wait = SET.wait && typeof SET.wait === 'object' ? SET.wait : { mode: 'each', day: 1, time: '09:00' };
  SET.groups = Array.isArray(SET.groups) ? SET.groups : [];
  let _noSet = false, _noWaitCol = false, _noGroupsCol = false;
  const keepSet = () => { try { localStorage.setItem('mc_mail_set', JSON.stringify(SET)); } catch (_) {} };
  async function saveSet() {
    keepSet(); NAMESIG = null;
    if (_noSet || typeof sb === 'undefined') return;
    if (!navigator.onLine) { SET.dirty = true; keepSet(); return; }
    try {
      const row = { user_id: myId(), names: SET.names, addrs: SET.addrs }; if (!_noWaitCol) row.wait = SET.wait; if (!_noGroupsCol) row.groups = SET.groups;
      let { error } = await sb.from('mail_settings').upsert(row);
      if (error && !_noGroupsCol && /\bgroups\b/.test(error.message || '')) { _noGroupsCol = true; delete row.groups; ({ error } = await sb.from('mail_settings').upsert(row)); }
      if (error && !_noWaitCol && /\bwait\b/.test(error.message || '')) { _noWaitCol = true; delete row.wait; ({ error } = await sb.from('mail_settings').upsert(row)); }
      if (error) { if (/mail_settings|does not exist|schema cache/i.test(error.message || '')) { _noSet = true; T('Выполните SQL mail-box-2.sql — пока настройки почты хранятся только на этом устройстве', true); } else { SET.dirty = true; keepSet(); } }
      else if (SET.dirty) { delete SET.dirty; keepSet(); }
    } catch (e) { SET.dirty = true; keepSet(); }
  }
  async function pullSet() {
    if (_noSet || !navigator.onLine || typeof sb === 'undefined') return;
    if (SET.dirty) return saveSet();
    try {
      const { data, error } = await sb.from('mail_settings').select('*').maybeSingle();
      if (error) { if (/mail_settings|does not exist|schema cache/i.test(error.message || '')) _noSet = true; return; }
      if (data) { SET.names = Array.isArray(data.names) ? data.names : []; SET.addrs = Array.isArray(data.addrs) ? data.addrs : []; if (!('wait' in data)) _noWaitCol = true; else if (data.wait && typeof data.wait === 'object') SET.wait = data.wait; if (!('groups' in data)) _noGroupsCol = true; else if (Array.isArray(data.groups)) SET.groups = data.groups; keepSet(); NAMESIG = null; badge(); if (isOpen()) paint(); }
    } catch (e) {}
  }
  // мой адрес: из настроек; адрес входа в приложение; пока настроек нет — тот, что чаще всего стоит в «кому/копия»
  function guessAddr() {
    const c = {}; for (const i of ITEMS) for (const x of [...(i.to_list || []), ...(i.cc_list || [])]) { const a = low(x && x.address); if (a) c[a] = (c[a] || 0) + 1; }
    let best = '', n = 0; for (const a in c) if (c[a] > n) { best = a; n = c[a]; }
    return n >= 2 && n >= ITEMS.length * 0.5 ? best : '';
  }
  function myAddrs() {
    const s = new Set(SET.addrs.map(low));
    const em = low(typeof currentUser !== 'undefined' && currentUser && currentUser.email); if (em) s.add(em);
    if (window._mcMyCEmail) s.add(low(window._mcMyCEmail));
    if (!s.size) { const g = guessAddr(); if (g) s.add(g); } // 1 января: угадываем, только если своего адреса нет совсем (иначе частый получатель мог стать «мной»)
    return s;
  }

  // ── шаг 2: «лично мне» — мои имена в тексте письма (без учёта регистра, с приставками иврита ל ש ו ה ב כ מ) ──
  let NAMESIG = null, NAMERE = null; const MECACHE = new Map();
  const reEsc = x => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function nameRe() {
    const sig = SET.names.join('\u0001');
    if (sig !== NAMESIG) {
      NAMESIG = sig; MECACHE.clear();
      const ns = SET.names.map(x => String(x).trim()).filter(Boolean).sort((a, b) => b.length - a.length);
      NAMERE = ns.length ? new RegExp('(^|[^\\p{L}\\p{N}])([לשוהבכמ]{0,2})(' + ns.map(reEsc).join('|') + ')(?![\\p{L}\\p{N}])', 'giu') : null;
    }
    return NAMERE;
  }
  function isMe(it) {
    const r = nameRe(); if (!r || !it) return false;
    const k = it.id + '|' + String(it.body || '').length;
    if (MECACHE.has(k)) return MECACHE.get(k);
    r.lastIndex = 0; const v = r.test(String(it.body || '')); r.lastIndex = 0;
    MECACHE.set(k, v); return v;
  }
  // 31 дек.: текстовый вид письма — убираем «хвосты» Outlook вида <https://…>, <tel:…>, <mailto:…>, картинки подписи; ссылки — кликабельны
  function tidyTxt(t) {
    return String(t || '').replace(/[ \t]*<((?:https?|mailto|tel|file):[^>\s]+)>/gi, (m, u, off, all) => {
      if (/^(tel|mailto|file):/i.test(u)) return '';
      if (/\.(png|jpe?g|gif|bmp|webp|svg)(\?|$)/i.test(u.split('#')[0])) return '';
      const before = all.slice(Math.max(0, off - 120), off).split(/\n/).pop().trim().split(/\s+/).pop() || '';
      if (/[\w-]+\.[a-z]{2,}|@|https?:/i.test(before)) return ''; // перед ссылкой уже стоит адрес сайта — второй раз не нужен
      return ' ' + u;
    }).replace(/^[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
  }
  const txtHTML = t => { const h = hl(tidyTxt(t)); return typeof window.mcLinkifyHtml === 'function' ? window.mcLinkifyHtml(h) : h; };
  function hl(text) {
    const s = String(text || ''), r = nameRe(); if (!r) return e2(s);
    let out = '', last = 0; r.lastIndex = 0;
    for (const m of s.matchAll(r)) { const a = m.index + m[1].length, len = m[2].length + m[3].length; out += e2(s.slice(last, a)) + '<mark class="mc-nm">' + e2(s.slice(a, a + len)) + '</mark>'; last = a + len; }
    return out + e2(s.slice(last));
  }

  // ── шаг 2: «ответил другой» ──
  const RE_PFX = /^\s*((re|fw|fwd|aw|wg|tr|ответ|отв|пересл|השב|תשובה|הועבר|העבר)\s*(\[\d+\])?\s*:\s*)+/i;
  const normSubj = x => low(String(x || '').replace(RE_PFX, '').replace(/\s+/g, ' '));
  const isReplySubj = x => /^\s*(re|aw|ответ|отв|השב|תשובה)\s*(\[\d+\])?\s*:/i.test(x || '');
  const people = it => [...(it.to_list || []), ...(it.cc_list || [])].map(x => low(x && x.address)).filter(Boolean);
  // служебный номер письма или одного из моих отправленных по нему через мост (flow.sent)
  const hasMid = (i, id) => !!id && (i.message_id === id || ((i.flow && i.flow.sent) || []).includes(id));
  function findOrig(r) {
    const ids = [r.in_reply_to, ...(r.refs || [])].filter(Boolean);
    if (ids.length) { // сначала прямой ответ (In-Reply-To), потом цепочка (References)
      const o = (r.in_reply_to && ITEMS.find(i => i.id !== r.id && hasMid(i, r.in_reply_to))) || ITEMS.find(i => i.id !== r.id && ids.some(x => hasMid(i, x)));
      if (o) return o;
    }
    if (!isReplySubj(r.subject)) return null;
    const ns = normSubj(r.subject), ra = low(r.from_addr); if (!ns || !ra) return null;
    const c = ITEMS.filter(i => i.id !== r.id && normSubj(i.subject) === ns && (!i.sent_at || !r.sent_at || i.sent_at < r.sent_at) && (people(i).includes(ra) || low(i.from_addr) === ra || people(r).includes(low(i.from_addr))));
    c.sort((a, b) => String(b.sent_at || '').localeCompare(String(a.sent_at || '')));
    return c.find(i => low(i.from_addr) !== ra) || null;
  }
  function applyReply(o, r) { // r — ответ на o; true, если o изменилось
    r.reply_of = o.id;
    const ra = low(r.from_addr); if (!ra || ra === low(o.from_addr)) return false; // написал сам отправитель — это не «вместо меня»
    const nm = r.from_name || r.from_addr;
    if (myAddrs().has(ra)) { // ответила я
      if (o.replied_by && !o.replied_by.me && o.replied_by.id !== r.id) { if (o.reply_ask === 'ask') { o.reply_ask = 'keep'; return true; } return false; }
      o.replied_by = { name: nm, addr: ra, at: r.sent_at, id: r.id, me: true }; if (o.reply_ask === 'ask') o.reply_ask = 'keep'; return true;
    }
    if (!people(o).includes(ra)) return false; // ответил не получатель этого письма
    if (o.replied_by && o.replied_by.id !== r.id && o.replied_by.at && r.sent_at && o.replied_by.at <= r.sent_at) return false; // уже отмечен более ранний ответ
    o.replied_by = { name: nm, addr: ra, at: r.sent_at, id: r.id };
    if (!o.reply_ask && (o.folder || 'inbox') === 'inbox') o.reply_ask = 'ask';
    return true;
  }
  function answered(o, r) { // шаг 3: ждала ответа — ответ пришёл (не мой)
    if (!o || !r || myAddrs().has(low(r.from_addr))) return false;
    if (o.folder !== 'wait' && !(o.folder === 'inbox' && o.flow && /noanswer|promise/.test(o.flow.tag || ''))) return false;
    o.flow = o.flow || {}; o.folder = 'inbox'; o.is_read = false; o.flow.tag = 'answered'; o.flow.answer_id = r.id;
    addPath(o, '✉ Ответ от ' + (r.from_name || r.from_addr)); if (r.sent_at) o.flow.path[o.flow.path.length - 1].at = r.sent_at;
    delete o.flow.wait; if (o.flow.promise) o.flow.promise.done = true;
    return true;
  }
  function waitAnswered(r) { // шаг 5: ответ на пересылку — от любого из тех, кому переслано
    const ra = low(r.from_addr); if (!ra || myAddrs().has(ra)) return [];
    const ids = [r.in_reply_to, ...(r.refs || [])].filter(Boolean), ns = normSubj(r.subject), out = [];
    for (const o of ITEMS) {
      if (o === r) continue;
      const W = ((o.flow && o.flow.waits) || []).filter(w => !w.done && (w.to || []).some(p => low(p.address) === ra));
      if (!W.length) continue;
      if (!(ids.some(x => hasMid(o, x)) || (ns && normSubj(o.subject) === ns))) continue;
      for (const w of W) { w.done = true; w.ans = r.id; w.at = new Date().toISOString(); }
      r.reply_of = r.reply_of || o.id;
      addPath(o, '✉ Ответ от ' + (r.from_name || r.from_addr));
      if (!openWaits(o).length && !(o.folder === 'wait' && o.flow.wait)) { if (['wait', 'attn', 'inbox'].includes(o.folder || 'inbox')) { o.folder = 'inbox'; o.is_read = false; o.flow.tag = 'allans'; } }
      out.push(o);
    }
    return out;
  }
  function doneOf(o) { // завершённое письмо этой переписки: o или выше по цепочке ответов (через мои ответы)
    for (let k = 0, x = o; x && k < 20; k++, x = x.reply_of && ITEMS.find(i => i.id === x.reply_of)) {
      if (x.folder === 'read') return x;
      if (x.folder !== 'sent') return null;
    }
    return null;
  }
  // ── 1 января: «переписка» — моё письмо и все ответы по цепочке (reply_of). Один общий путь, «Завершить» — вся переписка ──
  let _th = null, _thN = -1;
  function thMap() { // id → id корня; пересчёт, когда поменялся состав или связи
    const sig = ITEMS.length + ':' + ITEMS.reduce((n, i) => n + (i.reply_of ? i.reply_of.length : 0), 0);
    if (_th && _thN === sig) return _th;
    const by = new Map(ITEMS.map(i => [i.id, i])), m = new Map();
    for (const i of ITEMS) { let x = i, k = 0; const seen = new Set(); while (x.reply_of && by.has(x.reply_of) && !seen.has(x.id) && k++ < 40) { seen.add(x.id); x = by.get(x.reply_of); } m.set(i.id, x.id); }
    _th = m; _thN = sig; return m;
  }
  const thRootId = it => thMap().get(it.id) || it.id;
  function thItems(it) { const r = thRootId(it), M = thMap(); return ITEMS.filter(i => M.get(i.id) === r).sort((a, b) => String(a.sent_at || a.created_at || '').localeCompare(String(b.sent_at || b.created_at || ''))); }
  function thCredit(r) { // ответ засчитывается и письмам выше по цепочке, где я жду этого человека (даже если он ответил на чужое письмо)
    const ra = low(r.from_addr); if (!ra || myAddrs().has(ra)) return [];
    const by = new Map(ITEMS.map(i => [i.id, i])), out = []; let x = r.reply_of && by.get(r.reply_of), k = 0;
    while (x && k++ < 40) {
      if (x.folder === 'wait' || x.folder === 'attn' || ((x.folder || 'inbox') === 'inbox' && x.flow && /noanswer|promise/.test(x.flow.tag || ''))) {
        if ((people(x).includes(ra) || low(x.from_addr) === ra) && answered(x, r)) out.push(x);
      }
      x = x.reply_of && by.get(x.reply_of);
    }
    return out;
  }
  function linkReplies(it) { // новое письмо может быть и ответом, и исходным для уже лежащих ответов
    const out = [...waitAnswered(it)];
    const o = findOrig(it); if (o) { if (applyReply(o, it)) out.push(o); if (answered(o, it)) out.push(o); }
    { // 31 декабря, вариант «А»: ответ в уже завершённую переписку — новое письмо во «Входящих» с пометкой, завершённое остаётся как есть
      const d = o && !myAddrs().has(low(it.from_addr)) && doneOf(o);
      if (d) it.flow = { ...(it.flow || {}), tag: 'cont', cont_of: d.id };
    }
    for (const r of ITEMS) { if (r === it || r.reply_of) continue; if (findOrig(r) === it) { const ch = applyReply(it, r); out.push(r); void ch; answered(it, r); } }
    out.push(...thCredit(it));
    return out.filter((x, k, a) => x !== it && a.indexOf(x) === k);
  }

  // вложение → только на этом устройстве (mcbig:)
  async function keepFile(blob, name, type, inline) {
    const f = new File([blob], name || 'file', { type: type || blob.type || '' });
    const att = await keepLocal(f);
    if (!att) return null;
    return { id: att.id, name: f.name, type: f.type || '', size: f.size, data: att.data, inline: !!inline, dev: att.big.dev, devName: att.big.devName };
  }

  async function addMail(file, opt) {
    const quiet = !!(opt && opt.quiet);
    let mail;
    try { mail = await parseMail(file); }
    catch (e) { console.log('[mail parse]', e); if (!quiet) T(navigator.onLine === false && !(isMsg(file) ? _mr : _pm) ? 'Нужен интернет, чтобы открыть письмо в первый раз' : 'Не удалось прочитать письмо «' + (file.name || '') + '»', true); return null; }
    const sent = mail.date && !isNaN(mail.date) ? mail.date.toISOString() : null;
    const key = [mail.from.address || mail.from.name, mail.subject, sent].join('|').slice(0, 500);
    if (!ITEMS.length) await loadLocal();
    const mid0 = msgIds(mail.mid)[0] || low(mail.mid);
    const dup = ITEMS.find(i => i.msg_key === key || (mid0 && i.message_id === mid0));
    if (dup) { if (!quiet) T('Это письмо уже есть в почте'); return dup; }
    const atts = [];
    for (const a of mail.atts) { try { const x = await keepFile(a.blob, a.name, a.type, a.inline); if (x) atts.push(x); } catch (e) { T('Вложение «' + a.name + '» не поместилось на устройстве', true); } }
    let orig = null;
    try { const o = await keepLocal(file); if (o) orig = { id: o.id, name: o.name, size: o.size, data: o.data, dev: o.big.dev, devName: o.big.devName }; } catch (e) {}
    const mine = !!mail.from.address && myAddrs().has(low(mail.from.address)); // своё письмо (мой ответ) — сразу прочитано
    const it = { id: uid(), user_id: myId(), created_at: new Date().toISOString(), folder: mine ? 'sent' : 'inbox', is_read: mine, /* 31 декабря: своё письмо — не входящее, оно видно в переписке («↩ вы», путь письма) */
      from_name: mail.from.name || '', from_addr: mail.from.address || '', to_list: mail.to, cc_list: mail.cc, sent_at: sent,
      subject: mail.subject || '', body: (mail.text || '').slice(0, TEXT_MAX), body_cut: (mail.text || '').length > TEXT_MAX,
      notes: [], atts, orig, file_name: file.name || '', msg_key: key,
      message_id: msgIds(mail.mid)[0] || low(mail.mid) || null, in_reply_to: msgIds(mail.irt)[0] || null, refs: msgIds(mail.refs).slice(-30) };
    ITEMS.push(it); sortItems();
    const touched = linkReplies(it);
    await putLocal(it);
    push(it, 'ins');
    for (const o of touched) { o.updated_at = new Date().toISOString(); await putLocal(o); push(o, 'upd'); }
    badge(); if (isOpen()) paint();
    return it;
  }
  async function addMany(files) {
    let last = null, n = 0;
    for (const f of files) { const it = await addMail(f); if (it) { last = it; n++; } }
    void n;
    if (last) { badge(); bc('changed'); } // 29 декабря (п. 3): без плашки «Открыть» — сигнал на кнопке «✉️ Почта»
  }
  window.mcMailAdd = addMany;
  window.mcMailParse = parseMail;

  // ── ящик ──
  let LETTER_ERR = [];
  let FOLDER = 'inbox', SEL = null, SHOWINL = false, SETON = false, MENU = null, PATHOPEN = false, PDFV = null, _attT = null;
  const THOPEN = new Set(); // раскрытые переписки в списке (вариант 3)
  const WIN = /[?&]mail=1\b/.test(location.search); // «⧉ отдельное окно»: только почта на весь экран
  let FULL = localStorage.getItem('mc_mail_full') === '1';
  const isPC = () => matchMedia('(min-width:900px)').matches;
  const isOpen = () => !!document.getElementById('mail-ov');
  const unread = () => ITEMS.filter(i => i.folder === 'inbox' && !i.is_read && i.reply_ask !== 'ask').length; // «ответил другой» — сигнал гаснет
  const attnDue = () => ITEMS.filter(i => i.folder === 'attn' && !(i.flow && i.flow.attnSeen === todayStr())).length; // «⚠ Внимание» — напоминание каждый день
  function badge() {
    const n = unread() + summaryList().length + attnDue();
    document.querySelectorAll('.mc-mail-n').forEach(b => { b.textContent = ''; b.style.display = n ? '' : 'none'; }); // 1 января (п. 2): только кружочек, без числа
    ['desktop-mail-toggle', 'lobby-mail-btn'].forEach(id => sig(document.getElementById(id), n, n ? 'Почта · есть новое (' + n + ')' : 'Почта'));
    try { evStrip(); } catch (e) { console.log('[mail ev]', e && e.message); }
    try { hovRefresh(); feedPing(); } catch (e) { console.log('[mail hov]', e && e.message); }
  }
  // ── 31 декабря, этап 4: почта в панели «🗓️ События» — полоса-счётчик + важные события почты (настраивается в ⚙ почты) ──
  const EVC = { new: '✉ Новых', ans: '↩ Пришёл ответ', attn: '⚠ Требует внимания', today: '☀ На сегодня', wait: '⏳ Ждём ответа' };
  const evSet = () => { let o = {}; try { o = JSON.parse(localStorage.getItem('mc_mail_evset') || '{}') || {}; } catch (_) {} return { on: o.on !== false, list: o.list !== false, each: o.each !== false, c: o.c || { new: 1, ans: 1, attn: 1, today: 1, wait: 0 } }; };
  const evSave = o => { try { localStorage.setItem('mc_mail_evset', JSON.stringify(o)); } catch (_) {} evStrip(); hovRefresh(); feedPing(); };
  function evCounts() {
    const inb = i => (i.folder || 'inbox') === 'inbox';
    return {
      new: ITEMS.filter(i => inb(i) && !i.is_read).length,
      ans: ITEMS.filter(i => i.flow && /^(answered|allans)$/.test(i.flow.tag || '') && i.folder !== 'read').length,
      attn: ITEMS.filter(i => i.folder === 'attn').length,
      today: ITEMS.filter(i => i.folder === 'today').length,
      wait: ITEMS.filter(i => i.folder === 'wait').length
    };
  }
  function evList() { // важное за 7 дней: ответы, «требует внимания», вернулось из «Позже», письма «вам»
    const since = Date.now() - 7 * 864e5, out = [];
    for (const i of ITEMS) {
      if (i.folder === 'read' || i.folder === 'sent') continue;
      const f = i.flow || {}, subj = i.subject || '(без темы)';
      for (const p of (f.path || [])) {
        const t = String(p.t || ''), at = Date.parse(p.at || '') || 0; if (at < since) continue;
        if (/^✉ Ответ от/.test(t)) out.push({ at, id: i.id, ic: '↩', t: t.replace(/^✉ Ответ от\s*/, '') + ' ответил', s: subj });
      }
      if (i.folder === 'attn') out.push({ at: Date.parse(i.updated_at || i.created_at || '') || 0, id: i.id, ic: '⚠', t: 'Нет ответа', s: subj });
      if (f.tag === 'returned' && (i.folder || 'inbox') === 'inbox') out.push({ at: Date.parse(i.updated_at || '') || 0, id: i.id, ic: '⏰', t: 'Вернулось из «Позже»', s: subj });
      if ((i.folder || 'inbox') === 'inbox' && !i.is_read && evToMe(i)) out.push({ at: Date.parse(i.sent_at || i.created_at || '') || 0, id: i.id, ic: '👤', t: 'Вам: ' + fromOf(i), s: subj });
    }
    return out.filter(x => x.at >= since).sort((a, b) => b.at - a.at).slice(0, 4);
  }
  function evToMe(i) { // письмо лично вам (вы в «Кому», и адресатов не больше трёх)
    let me = []; try { me = [...myAddrs()].map(low); } catch (_) {}
    const to = (i.to_list || []).map(x => low((x && (x.address || x.addr)) || x));
    return me.length && to.length <= 3 && to.some(a => me.includes(a));
  }
  function evStrip() {
    const S0 = evSet(), lists = ['events-feed-list', 'member-events-feed-list'].map(id => document.getElementById(id)).filter(Boolean);
    lists.forEach((list, k) => {
      const id = 'mc-mail-ev' + k; let box = document.getElementById(id);
      if (true || !S0.on || !ITEMS.length) { if (box) box.remove(); return; } // 1 января (п. 1): почта ушла из «Событий» — карточка при наведении на «Почту» (hovShow)
      if (!box) { box = document.createElement('div'); box.id = id; box.className = 'mc-mail-ev'; box.addEventListener('click', evClick); }
      if (box.nextSibling !== list) list.parentNode.insertBefore(box, list);
      const C = evCounts(), chips = Object.keys(EVC).filter(k2 => S0.c[k2]).map(k2 => `<button type="button" data-ev="${k2}" class="${C[k2] ? 'on' : ''}">${EVC[k2]} <b>${C[k2]}</b></button>`).join('');
      const L = S0.list ? evList() : [];
      box.innerHTML = `<div class="mce-h"><span>✉ Почта</span><button type="button" data-ev="open" title="Открыть почту">›</button></div><div class="mce-c">${chips}</div>${L.map(x => `<div class="mce-i" data-ev="item" data-id="${e2(x.id)}"><span>${x.ic}</span><div><b dir="auto">${e2(x.t)}</b><div dir="auto">${e2(x.s)}</div></div><span class="mt">${e2(fdate(new Date(x.at).toISOString()))}</span></div>`).join('')}`;
    });
    if (!document.getElementById('mc-mail-ev-css')) {
      const c = document.createElement('style'); c.id = 'mc-mail-ev-css';
      c.textContent = `.mc-mail-ev{border:1px solid #3e5275;background:#141b27;border-radius:12px;padding:8px 10px;margin:0 0 10px;box-sizing:border-box;width:100%}
        .mc-mail-ev .mce-h{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;color:#cfd8e6;margin-bottom:6px}
        .mc-mail-ev .mce-h button{background:none;border:0;color:var(--accent);font-size:18px;cursor:pointer;line-height:1;padding:0 4px}
        .mc-mail-ev .mce-c{display:flex;flex-wrap:wrap;gap:5px}
        .mc-mail-ev .mce-c button{background:#1e2738;border:1px solid #2f3d57;color:#9fb0c8;border-radius:999px;padding:4px 9px;font-size:11px;cursor:pointer;font-family:inherit;min-height:28px}
        .mc-mail-ev .mce-c button.on{color:#efe9dc;border-color:#3e5275}.mc-mail-ev .mce-c button b{color:var(--accent)}
        .mc-mail-ev .mce-c button:not(.on) b{color:inherit;font-weight:400}
        .mc-mail-ev .mce-i{display:flex;gap:8px;align-items:flex-start;padding:6px 2px 2px;border-top:1px solid #2f3d57;margin-top:6px;cursor:pointer;font-size:12px}
        .mc-mail-ev .mce-i b{font-weight:600;color:#efe9dc}.mc-mail-ev .mce-i div div{color:#9fb0c8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}
        .mc-mail-ev .mce-i > div{flex:1;min-width:0}.mc-mail-ev .mce-i .mt{font-size:11px;color:#9fb0c8;flex:none}`;
      document.head.appendChild(c);
    }
  }
  // ── 1 января (п. 1): карточка почты при наведении на кнопку «Почта» (ПК) / долгом нажатии (телефон) ──
  let _hovT = null, _hovBtn = null;
  function hovHTML() {
    const S0 = evSet(), C = evCounts(), L = S0.list ? evList() : [];
    const chips = Object.keys(EVC).filter(k => S0.c[k]).map(k => `<button type="button" data-ev="${k}" class="${C[k] ? 'on' : ''}">${EVC[k]} <b>${C[k]}</b></button>`).join('');
    return `<div class="mce-h"><span>✉ Почта</span><button type="button" data-ev="open">открыть ›</button></div><div class="mce-c">${chips}</div>${L.length ? L.map(x => `<div class="mce-i" data-ev="item" data-id="${e2(x.id)}" role="button"><span>${x.ic}</span><div><b dir="auto">${e2(x.t)}</b><div dir="auto">${e2(x.s)}</div></div><span class="mt">${e2(fdate(new Date(x.at).toISOString()))}</span></div>`).join('') : '<div class="mce-e">Важного нет</div>'}`;
  }
  function hovShow(btn) {
    if (!evSet().on || !btn) return;
    clearTimeout(_hovT); _hovBtn = btn;
    let box = document.getElementById('mc-mail-hov');
    if (!box) { box = document.createElement('div'); box.id = 'mc-mail-hov'; box.className = 'mc-mail-ev'; box.addEventListener('click', e => { evClick(e); hovHide(0); }); box.addEventListener('mouseenter', () => clearTimeout(_hovT)); box.addEventListener('mouseleave', () => hovHide(300)); document.body.appendChild(box); }
    box.innerHTML = hovHTML();
    const r = btn.getBoundingClientRect(), w = Math.min(340, innerWidth - 16), left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    box.setAttribute('style', `position:fixed;top:${Math.round(r.bottom + 8)}px;left:${Math.round(left)}px;width:${w}px;z-index:2000;max-height:${Math.round(innerHeight - r.bottom - 24)}px;overflow:auto;box-shadow:0 14px 40px rgba(0,0,0,.55);background:#161d2a;border:1px solid #3e5275;border-radius:12px;padding:10px 12px;box-sizing:border-box`);
    evCssOnce();
  }
  function hovHide(ms) { clearTimeout(_hovT); _hovT = setTimeout(() => { const b = document.getElementById('mc-mail-hov'); if (b) b.remove(); _hovBtn = null; }, ms == null ? 250 : ms); }
  function hovRefresh() { const b = document.getElementById('mc-mail-hov'); if (b) b.innerHTML = hovHTML(); }
  function hovBind() {
    ['desktop-mail-toggle', 'lobby-mail-btn'].forEach(id => {
      const b = document.getElementById(id); if (!b || b._mcHov) return; b._mcHov = 1;
      b.addEventListener('mouseenter', () => { if (!matchMedia('(hover:hover)').matches) return; clearTimeout(_hovT); _hovT = setTimeout(() => hovShow(b), 280); });
      b.addEventListener('mouseleave', () => hovHide(300));
      b.addEventListener('click', () => hovHide(0), true);
      let lp = null; // телефон: долгое нажатие
      b.addEventListener('touchstart', () => { lp = setTimeout(() => { lp = 'done'; hovShow(b); }, 520); }, { passive: true });
      const stop = () => { if (lp && lp !== 'done') clearTimeout(lp); };
      b.addEventListener('touchmove', stop, { passive: true }); b.addEventListener('touchend', e => { if (lp === 'done') { e.preventDefault(); lp = null; setTimeout(() => document.addEventListener('touchstart', function f(ev) { if (!ev.target.closest('#mc-mail-hov')) { hovHide(0); document.removeEventListener('touchstart', f, true); } }, true), 0); } else stop(); });
    });
  }
  function evCssOnce() { try { evStrip(); } catch (_) {} if (!document.getElementById('mc-mail-ev-css')) { const c = document.createElement('style'); c.id = 'mc-mail-ev-css'; document.head.appendChild(c); } const c = document.getElementById('mc-mail-ev-css'); if (!/mce-e/.test(c.textContent)) c.textContent += `.mc-mail-ev .mce-e{color:#9fb0c8;font-size:12px;padding:8px 2px 2px;border-top:1px solid #2f3d57;margin-top:6px}.mc-mail-ev .mce-h button{font-size:12.5px!important;font-family:inherit}.mc-mail-ev .mce-c button{border-radius:8px!important}`; }
  // ── 1 января (п. 4): почта в ленте «События» — обычными записями с кнопкой «Посмотреть» (app-spaces.js loadEventsFeed берёт mcMailFeedEvents) ──
  function feedEvents(since) {
    const S0 = evSet(), out = [], sinceS = since || '';
    const push = (at, it, color, text, sub) => { if (!at || String(at) < sinceS) return; out.push({ id: 'ml' + it.id + ':' + out.length, created_at: new Date(at).toISOString(), type: 'mail', actor_name: '', space_id: null, space_name: sub || 'Почта', description: text, mail_id: it.id, mail_color: color }); };
    const q = x => '«' + String(x.subject || '(без темы)').slice(0, 90) + '»';
    for (const i of ITEMS) {
      if (i.folder === 'sent') continue;
      const mineI = mine(i), f = i.flow || {};
      if (!mineI && S0.each !== false) push(i.sent_at || i.created_at, i, '#6aa6ff', (evToMe(i) ? 'Пришло письмо вам от ' : 'Пришло письмо от ') + fromOf(i) + ' — ' + q(i), 'Почта' + ((i.atts || []).filter(a => !a.inline).length ? ' · 📎 ' + (i.atts || []).filter(a => !a.inline).length : ''));
      else if (!mineI && evToMe(i)) push(i.sent_at || i.created_at, i, '#6aa6ff', 'Пришло письмо вам от ' + fromOf(i) + ' — ' + q(i));
      for (const p of (f.path || [])) {
        const t = String(p.t || '');
        if (/^✉ Ответ от/.test(t)) push(p.at, i, '#5bbf83', 'Получен ответ от ' + t.replace(/^✉ Ответ от\s*/, '') + ' — ' + q(i));
        else if (/^↩ Все ответили|^✉ Все ответы/.test(t)) push(p.at, i, '#5bbf83', 'Все ответили — ' + q(i));
        else if (/вернулось|Вернулось/.test(t)) push(p.at, i, '#e7b53c', 'Вернулось из «Позже»: ' + q(i) + ' от ' + fromOf(i));
        else if (/^⚠/.test(t) && !/Мост/.test(t)) push(p.at, i, '#e85d5d', t.replace(/^⚠\s*/, '') + ' — ' + q(i), 'Почта · требует внимания');
      }
      if (i.folder === 'attn') { const w = f.wait || {}; push(w.until || i.updated_at || i.created_at, i, '#e85d5d', 'Нет ответа' + (people(i).length ? ' от ' + (i.to_list || []).map(y => short(y && (y.name || y.address))).filter(Boolean).slice(0, 3).join(', ') : '') + (w.since ? ' уже ' + Math.max(1, Math.round((Date.now() - Date.parse(w.since)) / 864e5)) + ' дн.' : '') + ' — ' + q(i), 'Почта · требует внимания'); }
      if (i.folder === 'today' && f.today) push(typeof f.today === 'string' && f.today.length > 10 ? f.today : (i.updated_at || i.created_at), i, '#e7b53c', 'На сегодня: ' + q(i) + ' от ' + fromOf(i));
    }
    const seen = new Set(); return out.filter(x => { const k = x.mail_id + '|' + x.description; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 80);
  }
  window.mcMailFeedEvents = feedEvents;
  window.mcMailFeedOpen = id => { try { window.mcMailApi.open(id); } catch (e) { console.log('[mail feed open]', e && e.message); } };
  let _feedSig = '', _feedT = null;
  function feedPing() { // письма поменялись — обновить ленту «События», если она на экране
    const sg = ITEMS.length + ':' + ITEMS.reduce((n, i) => n + ((i.flow && i.flow.path) || []).length + (i.folder || '').length, 0);
    if (sg === _feedSig) return; _feedSig = sg; clearTimeout(_feedT);
    _feedT = setTimeout(() => { try { if (document.getElementById('events-feed-list') && typeof loadEventsFeed === 'function') loadEventsFeed(); if (typeof window.mcMailMemberFeed === 'function') window.mcMailMemberFeed(); } catch (_) {} }, 1500);
  }
  function evClick(e) {
    const b = e.target.closest('[data-ev]'); if (!b) return; e.stopPropagation();
    const k = b.dataset.ev;
    if (k === 'item') { window.mcMailApi.open(b.dataset.id); return; }
    const to = { new: 'inbox', ans: 'inbox', attn: 'attn', today: 'today', wait: 'wait', open: null }[k];
    if (to) { FOLDER = to; SEL = null; SETON = false; }
    if (!isOpen()) openBox(); else paint();
  }
  // 29 декабря (п. 5): сигнал на кнопке — горит, пока есть непросмотренное
  function sig(btn, on, title) {
    if (!btn) return;
    btn.style.position = btn.style.position || 'relative';
    const num = btn.querySelector(':scope > .mc-mail-n'); // у кнопки почты уже есть число — пульсирует оно, без второй точки
    if (num) { num.classList.toggle('pulse', !!on); if (title) btn.title = title; return; }
    let d = btn.querySelector(':scope > .mc-sig');
    if (on && !d) { d = document.createElement('span'); d.className = 'mc-sig'; btn.appendChild(d); }
    if (!on) btn.querySelectorAll(':scope > .mc-sig').forEach(x => x.remove());
    if (title) btn.title = title;
  }
  // календарь (1 января, п. 3): кружочек — новое событие от других с последнего захода + «на сегодня» в первый заход дня; гаснет, когда календарь открыт
  const calSeen = () => { try { return JSON.parse(localStorage.getItem('mc_cal_seen') || '{}') || {}; } catch (_) { return {}; } };
  function calMarkSeen() { try { localStorage.setItem('mc_cal_seen', JSON.stringify({ at: new Date().toISOString(), day: todayStr() })); } catch (_) {} ['desktop-cal-toggle', 'lobby-cal-btn'].forEach(id => sig(document.getElementById(id), 0, 'Календарь')); }
  async function calSignal() {
    try {
      const calOn = !!document.getElementById('desktop-cal-toggle')?.classList.contains('active') || !!document.querySelector('#desktop-cal-toggle.on,#calendar-modal.open,#cal-modal.open');
      if (calOn) { calMarkSeen(); return; }
      const td = typeof calTodayStr === 'function' ? calTodayStr() : new Date().toLocaleDateString('sv-SE');
      let evs = (typeof calAllEvents !== 'undefined' && calAllEvents.length) ? calAllEvents : [];
      if (!evs.length && typeof local !== 'undefined') { try { evs = await local.getAll('events'); } catch (_) { evs = []; } }
      const ids = new Set((typeof spaces !== 'undefined' ? spaces : []).map(x => x.id)), me = String((typeof currentUser !== 'undefined' && currentUser && currentUser.id) || '');
      const vis = ev => (!ids.size || ids.has(ev.space_id)) && (typeof calEvVisible !== 'function' || calEvVisible(ev));
      let n = (evs || []).filter(ev => vis(ev) && typeof calEventOccursOn === 'function' && calEventOccursOn(ev, td)).length;
      let cs = []; if (typeof local !== 'undefined') { try { cs = await local.getAll('cards'); } catch (_) {} }
      if (!cs.length && typeof cards !== 'undefined') cs = cards;
      for (const c of cs || []) {
        if (!c || (ids.size && !ids.has(c.space_id)) || c.status === 'archived') continue;
        if (c.deadline === td && c.status !== 'done') n++;
        for (const en of c.entries || []) if (!en.done && en.deadline === td) n++;
      }
      const S0 = calSeen(), since = S0.at || '';
      const fresh = (evs || []).filter(ev => vis(ev) && me && ev.created_by && String(ev.created_by) !== me && String(ev.created_at || ev.updated_at || '') > since).length;
      const today = n && S0.day !== todayStr();
      const on = fresh > 0 || today;
      ['desktop-cal-toggle', 'lobby-cal-btn'].forEach(id => sig(document.getElementById(id), on, on ? 'Календарь · ' + [fresh ? 'новое от других: ' + fresh : '', today ? 'на сегодня: ' + n : ''].filter(Boolean).join(' · ') : 'Календарь'));
    } catch (e) {}
  }
  window.mcCalSignal = calSignal;
  // 31 декабря (вариант «Г»): своя расцветка почты (⚙ → «🎨 Цвет почты»), кнопки по группам, яркий ответ, путь письма
  const TINTS = { blue: 'Синий', plum: 'Сливовый', green: 'Изумрудный', graphite: 'Графит', dark: 'Как приложение' };
  const PANES = { graphite: 'Графит', light: 'Чуть светлее', slate: 'Сине-серый', paper: 'Светло-серый (тёмный текст)', tint: 'Как цвет почты' }; // 1 января (п. 5)
  const pane = () => { let v = null; try { v = localStorage.getItem('mc_mail_pane'); } catch (_) {} return PANES[v] ? v : 'graphite'; };
  const tint = () => { const v = localStorage.getItem('mc_mail_tint'); return TINTS[v] ? v : 'blue'; };
  function cssG() {
    if (document.getElementById('mc-mail-css-g')) return;
    const c = document.createElement('style'); c.id = 'mc-mail-css-g';
    c.textContent = `
      #mail-ov[data-tint=blue]{--s1:#141b27;--s2:#1e2738;--b1:#2f3d57;--b2:#3e5275;--t2:#b4c0d2;--t3:#8a9ab3;--mce:#3e5275}
      #mail-ov[data-tint=plum]{--s1:#1b1524;--s2:#261d33;--b1:#3d2f50;--b2:#5a4680;--t2:#c3b5d4;--t3:#9a89b0;--mce:#5a4680}
      #mail-ov[data-tint=green]{--s1:#10201d;--s2:#173029;--b1:#28493f;--b2:#336657;--t2:#b2cfc6;--t3:#86a89e;--mce:#336657}
      #mail-ov[data-tint=graphite]{--s1:#1c1d20;--s2:#26282c;--b1:#3a3d43;--b2:#4a4e56;--t2:#bcbec4;--t3:#8d9097;--mce:#4a4e56}
      @media (min-width:900px){#mail-ov[data-tint]:not([data-tint=dark]){box-shadow:inset 0 0 0 1px var(--mce),inset 0 0 0 4px rgba(0,0,0,.18)}}
      @media (max-width:899px){#mail-ov[data-tint]:not([data-tint=dark]){border-top:3px solid var(--mce)}}
      #mail-ov .mh .mnew{background:var(--accent);color:#141414;border-color:var(--accent);font-weight:700;width:auto;padding:0 12px}
      @media (max-width:520px){#mail-ov .mh .mnt{display:none}#mail-ov .mh .mnew{padding:0 10px}}
      #mail-ov .mact{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0 6px}
      #mail-ov .mact button,#mail-ov .mseg button{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:10px;padding:8px 12px;font-size:13px;cursor:pointer;font-family:inherit;min-height:36px}
      #mail-ov .mact button.pri{border-color:var(--accent);font-weight:600}
      #mail-ov .mact button.on{border-color:var(--accent);color:var(--accent)}
      #mail-ov .mseg{display:inline-flex;border:1px solid var(--b1);border-radius:10px;overflow:hidden}
      #mail-ov .mseg button{border:0;border-radius:0;border-inline-end:1px solid var(--b1)}#mail-ov .mseg button:last-child{border-inline-end:0}
      #mail-ov .mact .fin{margin-inline-start:auto;background:var(--accent);color:#141414;border-color:var(--accent);font-weight:700;padding:9px 16px}
      #mail-ov .mact .fin2{margin-inline-start:auto}
      #mail-ov .mtools{display:flex;flex-wrap:wrap;gap:2px;margin:0 0 10px}
      #mail-ov .mtools button{background:none;border:0;color:var(--t2);font-size:12px;padding:5px 8px;border-radius:7px;cursor:pointer;font-family:inherit}
      #mail-ov .mtools button:hover{background:var(--s2);color:var(--t1)}#mail-ov .mtools .del{color:var(--red)}
      #mail-ov .mrb{display:flex;align-items:center;gap:12px;margin:10px 0 4px;padding:10px 12px;border-radius:12px;border:1px solid var(--accent);background:linear-gradient(90deg,rgba(232,197,106,.30),rgba(232,197,106,.10))}
      #mail-ov .mrb-i{width:32px;height:32px;border-radius:50%;background:var(--accent);color:#141414;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}
      #mail-ov .mrb-t{flex:1;min-width:0}#mail-ov .mrb-t b{color:#ffd87a;font-weight:600;font-size:13px}
      #mail-ov .mrb-t div{font-size:12px;color:#f3e6c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #mail-ov .mrb button{background:var(--accent);color:#141414;border:0;border-radius:9px;padding:8px 12px;font-weight:700;font-size:12px;cursor:pointer;font-family:inherit;flex:none}
      #mail-ov .mtag.y{background:var(--accent);color:#141414;font-weight:700}
      #mail-ov .mpb{background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:9px;padding:6px 11px;font-size:12px;cursor:pointer;font-family:inherit}
      #mail-ov .mpath{margin:2px 0 12px;background:var(--s2);border:1px solid var(--b1);border-radius:12px;padding:10px 12px}
      #mail-ov .mpath .mpb{background:none;border:0;padding:0 0 8px;color:var(--t1);font-weight:600}
      #mail-ov .mpath ol{list-style:none;margin:0;padding:0}
      #mail-ov .mpath li{display:flex;gap:10px;position:relative;padding:0 0 12px;font-size:13px}
      #mail-ov .mpath li.last{padding-bottom:0}
      #mail-ov .mpath li::before{content:'';position:absolute;left:6px;top:14px;bottom:-2px;width:2px;background:var(--b2)}
      #mail-ov .mpath li.last::before{display:none}
      #mail-ov .mpath li.wait::before{background:none;border-left:2px dashed #c99a2e}
      #mail-ov .mpath .d{width:14px;height:14px;border-radius:50%;flex:none;margin-top:2px;background:var(--t3);position:relative;z-index:1}
      #mail-ov .mpath .in .d{background:#6aa6ff}#mail-ov .mpath .my .d{background:var(--accent)}
      #mail-ov .mpath .wait .d{background:var(--s1);border:2px solid #c99a2e;box-sizing:border-box}
      #mail-ov .mpath .ok .d{background:var(--green)}#mail-ov .mpath .bad .d{background:var(--red)}
      #mail-ov .mpath .ok > div > div:first-child{color:var(--green)}
      /* 1 января (П8): три зоны разного тона, строки списка, шапка письма, меню под кнопками, PDF, заметки, переписка */
      #mail-ov[data-tint=blue]{--z0:#0d131d;--z1:#111925;--z2:#1a2333;--zs:#253250}
      #mail-ov[data-tint=plum]{--z0:#120d19;--z1:#17111f;--z2:#221a2e;--zs:#33274a}
      #mail-ov[data-tint=green]{--z0:#0a1513;--z1:#0e1b18;--z2:#162824;--zs:#1f3a34}
      #mail-ov[data-tint=graphite]{--z0:#121315;--z1:#17181b;--z2:#222327;--zs:#30333a}
      #mail-ov .mh,#mail-ov .mf{background:var(--z0,var(--s1))}
      #mail-ov .ml{background:var(--z1,var(--s1))}
      #mail-ov .mv{background:var(--z2,var(--s1));border-left-color:var(--b2)}
      #mail-ov .mi.on{background:var(--zs,var(--s2));box-shadow:inset 3px 0 0 var(--accent)}
      #mail-ov .mi[data-ms],#mail-ov .mth{display:flex;gap:10px;align-items:flex-start}
      #mail-ov .mi .mc,#mail-ov .mth .mc{flex:1;min-width:0}
      #mail-ov .mav{width:32px;height:32px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#10151f;flex:none;margin-top:1px}
      #mail-ov .mav::before{content:attr(data-ch)}#mail-ov .mav.sm{width:24px;height:24px;font-size:11px}#mail-ov .mav.lg{width:38px;height:38px;font-size:15px}
      #mail-ov .mi .mpv,#mail-ov .mth .mpv{font-size:12.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
      #mail-ov .mp{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
      #mail-ov .mpl{display:inline-flex;align-items:center;gap:3px;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:500;white-space:nowrap;line-height:1.5}
      #mail-ov .mpl.pw{color:#ffd88a;background:#4a3a14}#mail-ov .mpl.pa{color:#9ff0c0;background:#173d2b}#mail-ov .mpl.px{color:#ffb3a8;background:#4a1f1c}
      #mail-ov .mpl.pn{color:#c9d6ff;background:#26324f}#mail-ov .mpl.pt{color:#e6c9ff;background:#3a2550}#mail-ov .mpl.pf{color:var(--t2);background:rgba(255,255,255,.07)}
      #mail-ov .mgh{padding:9px 12px 4px;font-size:11px;letter-spacing:.06em;color:var(--t3);font-weight:600;text-transform:uppercase;background:var(--z0,var(--s1));border-bottom:1px solid var(--b1);position:sticky;top:0;z-index:2}
      #mail-ov .mth{padding:10px 12px;border-bottom:1px solid var(--b1);cursor:pointer}
      #mail-ov .mth:hover,#mail-ov .mi:hover{background:rgba(255,255,255,.03)}#mail-ov .mi.on:hover{background:var(--zs,var(--s2))}
      #mail-ov .mth .a{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--t2)}#mail-ov .mth .a span:first-child{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #mail-ov .mth .s{font-size:14px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #mail-ov .mth.nw .a span:first-child,#mail-ov .mth.nw .s{font-weight:700;color:var(--t1)}
      #mail-ov .mth .mtc{font-size:11.5px;border:1px solid var(--b2);border-radius:999px;padding:0 7px;color:var(--t2);flex:none}
      #mail-ov .mth.op{background:rgba(255,255,255,.025)}
      #mail-ov .mstk{display:flex;flex:none;padding-top:4px}#mail-ov .mstk .mav{border:2px solid var(--z1,var(--s1));margin-left:-9px}#mail-ov .mstk .mav:first-child{margin-left:0}
      #mail-ov .mi.mchild{padding-left:40px;background:rgba(0,0,0,.14)}#mail-ov.pc .ml .mi.mchild[data-ms]{padding-left:44px}
      #mail-ov .mi.mchild .mck{left:20px}
      #mail-ov .msubj{font-size:19px;font-weight:700;line-height:1.3}
      #mail-ov .mfrom{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:13.5px}
      #mail-ov .mfrom .mfw{flex:1;min-width:0}#mail-ov .mfrom .mfw .mt{margin-top:2px}#mail-ov .mfrom .mdate{flex:none;white-space:nowrap;align-self:flex-start;margin-top:3px}
      #mail-ov .matt{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 2px}
      #mail-ov .matt .ma{margin:0;padding:6px 10px;border-radius:10px;font-size:13px;gap:7px;background:rgba(255,255,255,.05)}
      #mail-ov .matt .ma:hover,#mail-ov .matt .ma.on{border-color:var(--accent)}
      #mail-ov .mfx{font-size:10px;font-weight:700;border-radius:4px;padding:2px 4px;background:#4b5a75;color:#fff;flex:none;letter-spacing:.02em}
      #mail-ov .mfx.pdf{background:#c0392b}#mail-ov .mfx.xls{background:#2e7d32}#mail-ov .mfx.doc{background:#1f5fbf}#mail-ov .mfx.img{background:#7b4bbf}#mail-ov .mfx.cad{background:#b26a00}
      #mail-ov .mact button.pri{border-color:var(--b1);font-weight:400}
      #mail-ov .mact button:hover,#mail-ov .mseg button:hover{border-color:var(--accent);background:rgba(232,197,106,.08)}
      #mail-ov .mact .fin:hover{background:var(--accent);filter:brightness(1.07)}
      #mail-ov .mseg{overflow:visible;border:0}
      #mail-ov .mseg .mdd>button{border:1px solid var(--b1);border-radius:0;margin-inline-start:-1px}
      #mail-ov .mseg .mdd:first-child>button{border-radius:10px 0 0 10px;margin-inline-start:0}#mail-ov .mseg .mdd:last-child>button{border-radius:0 10px 10px 0}
      #mail-ov .mseg .mdd:only-child>button{border-radius:10px}
      #mail-ov .mdd{position:relative;display:inline-flex}
      #mail-ov .mend{margin-inline-start:auto;display:inline-flex;gap:8px;align-items:center}
      #mail-ov .mend .fin{margin:0}#mail-ov .mdots{min-width:40px;font-weight:700;letter-spacing:1px}
      #mail-ov .mpop{position:absolute;top:calc(100% + 6px);left:0;z-index:20;min-width:220px;background:var(--s2);border:1px solid var(--b2);border-radius:12px;padding:5px;box-shadow:0 12px 32px rgba(0,0,0,.5);display:flex;flex-direction:column}
      #mail-ov .mend .mpop{left:auto;right:0}
      #mail-ov .mpop button{display:block;width:100%;text-align:start;background:none!important;border:0!important;border-radius:8px!important;margin:0!important;padding:8px 10px;font-size:13px;color:var(--t1);cursor:pointer;font-family:inherit;white-space:nowrap;min-height:34px}
      #mail-ov .mpop button:hover,#mail-ov .mpop button:focus-visible{background:rgba(232,197,106,.14)!important}
      #mail-ov .mpop .del{color:var(--red)}#mail-ov .mpop .mph{font-size:11.5px;color:var(--t3);padding:6px 10px 2px}
      #mail-ov .mnotes{margin:10px 0 12px;border:1px solid var(--b1);border-radius:12px;padding:8px 10px;background:rgba(0,0,0,.12)}
      #mail-ov .mnh{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--t2);margin-bottom:6px}#mail-ov .mnh span{flex:1}
      #mail-ov .mnh button{background:none;border:1px solid var(--b1);color:var(--t2);border-radius:8px;padding:3px 9px;font-size:12px;cursor:pointer;font-family:inherit}#mail-ov .mnh button:hover{border-color:var(--accent);color:var(--t1)}
      #mail-ov .mnh2{font-size:11.5px;color:var(--t3);margin:8px 0 4px;font-weight:600}
      #mail-ov .mn.oth{opacity:.72;cursor:pointer;background:rgba(255,255,255,.04);border-color:var(--b1)}#mail-ov .mn.oth:hover{opacity:1}
      #mail-ov .mpdf{margin:12px 0;border:1px solid var(--b2);border-radius:12px;overflow:hidden;background:#0e1420}
      #mail-ov .mpdh{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--b2);background:var(--s2);font-size:13px}
      #mail-ov .mpdh button{background:none;border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:5px 10px;font-size:12.5px;cursor:pointer;font-family:inherit}#mail-ov .mpdh button:hover{border-color:var(--accent)}
      #mail-ov .mpdh b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
      #mail-ov .mpdf iframe{display:block;width:100%;height:calc(100vh - 300px);min-height:420px;border:0;background:#525659}
      /* 1 января, доработка 2: фон окна письма (п. 5), прямоугольные кнопки с золотыми значками (п. 6, 8), «Новое письмо» в ряду рубрик (п. 9), путь поверх письма (п. 11) */
      html #mail-ov[data-pane=graphite] .mv{background:#30343c}html #mail-ov[data-pane=light] .mv{background:#212b3d}html #mail-ov[data-pane=slate] .mv{background:#2a3448}
      html #mail-ov[data-pane=paper] .mv{background:#d9dde4;--t1:#1c2230;--t2:#38404f;--t3:#5b6477;--b1:#bfc6d1;--b2:#a9b1be;--s1:#e7eaef;--s2:#eef1f5;color:#1c2230}
      html #mail-ov[data-pane=paper] .mv .mpl.pf{background:rgba(0,0,0,.07)}html #mail-ov[data-pane=paper] .mv .me{color:#5b6477}
      html #mail-ov[data-pane=graphite]{--zs:#2a2f38}
      html #mail-ov .mv{position:relative}
      html #mail-ov .mh{padding:10px 14px;gap:8px;min-height:56px;box-sizing:border-box}html #mail-ov .mh > b{font-size:16px}
      html #mail-ov .mh .mw,html #mail-ov .mh .mx{height:34px;min-width:34px;padding:0 10px;border-radius:8px;border:1px solid var(--b2);background:rgba(255,255,255,.03);color:var(--accent);font-size:14px;display:inline-flex;align-items:center;justify-content:center;gap:5px;cursor:pointer;font-family:inherit;flex:none;box-sizing:border-box}
      html #mail-ov .mh .mw[data-a="win"]{color:var(--t1)}html #mail-ov .mh .mw[data-a="win"]::first-letter{color:var(--accent)}
      html #mail-ov .mh .mw:hover,html #mail-ov .mh .mx:hover{border-color:var(--accent);background:rgba(232,197,106,.08)}
      html #mail-ov .mh .mx{width:34px;padding:0}
      html #mail-ov .mf{align-items:center;gap:6px}
      html #mail-ov .mf button{height:34px;border-radius:8px;padding:0 12px;border-color:var(--b2);background:rgba(255,255,255,.03);color:var(--t1);display:inline-flex;align-items:center;gap:5px;flex:none}
      html #mail-ov .mf button:hover{border-color:var(--accent)}
      html #mail-ov .mf button.on{background:var(--accent);border-color:var(--accent);color:#141414;font-weight:600}
      html #mail-ov .mf .mfgap{flex:1;min-width:24px}
      html #mail-ov .mf .mnew2{background:var(--accent);border-color:var(--accent);color:#141414;font-weight:700}
      html #mail-ov .mf .mnew2:hover{filter:brightness(1.07)}
      html #mail-ov .mact button,html #mail-ov .mseg .mdd>button{border-radius:8px;height:34px;padding:0 12px}
      html #mail-ov .mseg .mdd>button{border-radius:0}html #mail-ov .mseg .mdd:first-child>button{border-radius:8px 0 0 8px}html #mail-ov .mseg .mdd:last-child>button{border-radius:0 8px 8px 0}html #mail-ov .mseg .mdd:only-child>button{border-radius:8px}
      html #mail-ov .mpathb{flex:none;align-self:flex-start;height:28px;padding:0 10px;border:1px solid var(--b2);border-radius:8px;background:rgba(255,255,255,.04);color:var(--t1);font:500 12px inherit;font-family:inherit;cursor:pointer;white-space:nowrap;margin-left:6px}
      html #mail-ov .mpathb:hover,html #mail-ov .mpathb.on{border-color:var(--accent)}
      html #mail-ov .mpath.mpathp{position:absolute;z-index:15;top:96px;right:14px;width:min(380px,calc(100% - 28px));max-height:min(70vh,560px);overflow:auto;margin:0;background:var(--s2);border:1px solid var(--accent);border-radius:12px;padding:12px 14px;box-shadow:0 16px 40px rgba(0,0,0,.55);box-sizing:border-box}
      html #mail-ov .mpph{display:flex;align-items:center;gap:8px;margin-bottom:10px}html #mail-ov .mpph b{font-size:13px}html #mail-ov .mpph .mt{flex:1}
      html #mail-ov .mpph button{background:none;border:1px solid var(--b1);border-radius:8px;width:28px;height:28px;color:var(--t2);cursor:pointer}html #mail-ov .mpph button:hover{border-color:var(--accent)}
      html #mail-ov .mlerr{margin:0 0 10px;padding:8px 10px;border:1px solid rgba(232,96,96,.5);border-radius:8px;background:rgba(232,96,96,.1);font-size:12.5px;color:var(--t1)}
      #mail-ov .mpath li.cur > div > div:first-child{font-weight:700}#mail-ov .mpath li.cur .d{box-shadow:0 0 0 3px rgba(232,197,106,.45)}
      #mail-ov.pc .ml .mi[data-ms]{padding-left:32px}
    `;
    document.head.appendChild(c);
  }
  function css() {
    cssG();
    if (document.getElementById('mc-mail-css')) return;
    const c = document.createElement('style'); c.id = 'mc-mail-css';
    c.textContent = `
      #mail-ov{position:fixed;inset:0;z-index:1600;background:var(--s1);display:flex;flex-direction:column;color:var(--t1);font-size:14px}
      @media (min-width:900px){#mail-ov{top:40px;left:var(--split-left);right:0;bottom:0;z-index:32;border-left:1px solid var(--b1)}body.pane-full #mail-ov{left:0}}
      @media (min-width:900px){html.mc-swap #mail-ov{left:0;right:var(--split-left);border-left:none;border-right:1px solid var(--b1)}html.mc-swap body.pane-full #mail-ov{right:0}}
      #mail-ov.full{left:0!important;right:0!important;top:0!important;z-index:1650!important;border:none}
      @media (min-width:900px){#mail-ov.full{display:grid;grid-template-columns:190px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
        #mail-ov.full .mh{grid-column:1/3}#mail-ov.full .mf{flex-direction:column;border-bottom:none;border-right:1px solid var(--b1);overflow-y:auto}
        #mail-ov.full .mf button{text-align:left;border-radius:var(--rsm)}#mail-ov.full .ml{max-width:38%}}
      body.mc-mail-win #mail-ov{top:0!important;left:0!important;right:0!important}
      .mc-sig{position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 0 rgba(232,197,106,.7);animation:mcSig 1.6s infinite;pointer-events:none}
      @keyframes mcSig{0%{box-shadow:0 0 0 0 rgba(232,197,106,.7)}70%{box-shadow:0 0 0 8px rgba(232,197,106,0)}100%{box-shadow:0 0 0 0 rgba(232,197,106,0)}}
.mc-mail-n.pulse{animation:mcSig 1.6s infinite}
      @media (prefers-reduced-motion:reduce){.mc-sig,.mc-mail-n.pulse{animation:none}}
      #mail-ov .mh .mw{background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:5px 9px;cursor:pointer;font-size:13px;font-family:inherit}
      #mail-ov .mh{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--b1)}
      #mail-ov .mh b{font-size:16px;flex:1}
      #mail-ov .mx{background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:50%;width:32px;height:32px;cursor:pointer;font-size:15px;flex-shrink:0}
      #mail-ov .mf{display:flex;gap:6px;padding:8px 12px;overflow-x:auto;border-bottom:1px solid var(--b1);flex-shrink:0}
      #mail-ov .mf button{background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:16px;padding:5px 12px;font-size:13px;cursor:pointer;white-space:nowrap;font-family:inherit}
      #mail-ov .mf button.on{background:var(--accent);color:#141414;border-color:var(--accent);font-weight:700}
      #mail-ov .mb{flex:1;display:flex;min-height:0}
      #mail-ov .ml{flex:1;overflow-y:auto;min-width:0}
      #mail-ov .mv{flex:1.5;overflow-y:auto;border-left:1px solid var(--b1);padding:12px 14px;min-width:0;display:none}
      #mail-ov.pc .mv{display:block}#mail-ov.pc .ml{max-width:42%}
      #mail-ov.ph.sel .ml{display:none}#mail-ov.ph.sel .mv{display:block;border:none}
      #mail-ov .mi{padding:9px 12px;border-bottom:1px solid var(--b1);cursor:pointer}
      #mail-ov .mi.on{background:var(--s2)}
      #mail-ov .mi .a{display:flex;gap:8px;justify-content:space-between;font-size:13px;color:var(--t2)}
      #mail-ov .mi .s{font-size:14px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #mail-ov .mi.nw .a span:first-child,#mail-ov .mi.nw .s{font-weight:700;color:var(--t1)}
      #mail-ov .mi.nw .a span:first-child::before{content:'● ';color:var(--accent)}
      #mail-ov .mt{color:var(--t3);font-size:12px}
      #mail-ov .ma{display:inline-flex;gap:5px;align-items:center;background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:5px 9px;margin:0 6px 6px 0;font-size:12px;cursor:pointer;max-width:100%}
      #mail-ov .ma span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #mail-ov .mbt{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
      #mail-ov .mbt button{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:7px 11px;font-size:13px;cursor:pointer;font-family:inherit}
      #mail-ov .mn{background:rgba(232,197,106,.12);border:1px solid rgba(232,197,106,.4);border-radius:8px;padding:7px 10px;margin-bottom:6px;font-size:13px;display:flex;gap:8px}
      #mail-ov .mn div{flex:1;white-space:pre-wrap;word-break:break-word}
      #mail-ov .mi.mme{border-left:3px solid var(--accent);padding-left:9px}
      #mail-ov .mtag{font-size:11px;font-weight:400;padding:1px 7px;border-radius:9px;background:rgba(232,197,106,.16);color:var(--accent);white-space:nowrap;margin-left:6px}
      #mail-ov .mtag.g{background:var(--s2);color:var(--t2);border:1px solid var(--b1)}
      #mail-ov mark.mc-nm{background:rgba(232,197,106,.35);color:inherit;border-radius:3px;padding:0 2px}
      #mail-ov .mrq{background:var(--s2);border:1px solid var(--b1);border-radius:10px;padding:9px 11px;margin:4px 0 10px;font-size:13px}
      #mail-ov .mrq .mbt{margin:8px 0 0}
      #mail-ov .ms h4{margin:16px 0 6px;font-size:14px}#mail-ov .ms h4:first-of-type{margin-top:4px}
      #mail-ov .ms .chip{display:inline-flex;gap:6px;align-items:center;background:var(--s2);border:1px solid var(--b1);border-radius:14px;padding:4px 6px 4px 10px;margin:0 6px 6px 0;font-size:13px}
      #mail-ov .ms .chip span{cursor:pointer;color:var(--t3);padding:0 4px}
      #mail-ov .ms input{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:7px 9px;font-size:13px;font-family:inherit;min-width:0;flex:1}
      #mail-ov .mbt button.on{border-color:var(--accent);color:var(--accent)}
      #mail-ov .msum{border-bottom:2px solid var(--accent);background:rgba(232,197,106,.07)}
      #mail-ov .msum .mi{border-bottom-color:rgba(232,197,106,.25)}
      #mail-ov .mfl{border-radius:10px;padding:9px 11px;margin:6px 0 8px;font-size:13px;background:var(--s2);border:1px solid var(--b1)}
      #mail-ov .mfl.y{background:rgba(232,197,106,.12);border-color:rgba(232,197,106,.45)}
      #mail-ov .mfl .mbt{margin:8px 0 0}
      #mail-ov .ms label{display:flex;gap:8px;align-items:center;margin:4px 0;font-size:13px;cursor:pointer}
      #mail-ov .ms select,#mail-ov .ms input[type=time]{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:6px 8px;font-size:13px;font-family:inherit}
      #mail-ov .mlk{display:inline-flex;gap:5px;align-items:center;font-size:12px;padding:3px 9px;border-radius:12px;background:rgba(232,197,106,.14);border:1px solid rgba(232,197,106,.4);color:var(--t1);margin:0 6px 6px 0;cursor:pointer;max-width:100%}
      #mail-ov .mlk span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #mail-ov .mlk.ok{background:rgba(91,184,122,.12);border-color:rgba(91,184,122,.45)}
      #mail-ov .me{color:var(--t3);text-align:center;padding:40px 16px;font-size:14px;line-height:1.6}
      #mail-ov .ml .mi[data-ms]{position:relative}
      #mail-ov.pc .ml .mi[data-ms]{padding-left:32px}#mail-ov.pc .ml .mi.mme[data-ms]{padding-left:29px}
      #mail-ov .mck{position:absolute;left:9px;top:50%;width:16px;height:16px;margin-top:-8px;border:1.5px solid var(--t3);border-radius:4px;box-sizing:border-box;display:none;align-items:center;justify-content:center;font-size:11px;line-height:1;color:#141414;cursor:pointer;background:var(--s1)}
      #mail-ov.pc .mi:hover .mck,#mail-ov.pc.msel .mck,#mail-ov.ph.mmode .mck{display:flex}
      #mail-ov.ph.mmode .ml .mi[data-ms]{padding-left:44px}#mail-ov.ph.mmode .ml .mi.mme[data-ms]{padding-left:41px}
      #mail-ov.ph.mmode .mck{left:11px;width:22px;height:22px;margin-top:-11px;font-size:14px}
      #mail-ov .mi.ck{background:rgba(232,197,106,.13)}
      #mail-ov .mi.ck .mck{background:var(--accent);border-color:var(--accent)}#mail-ov .mi.ck .mck::after{content:'✓';font-weight:700}
      #mail-ov.ph .ml .mi[data-ms]{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
      #mail-ov .mbar{position:sticky;top:0;z-index:3;background:var(--s1);border-bottom:2px solid var(--accent);padding:8px 10px;display:flex;flex-direction:column;gap:7px;box-shadow:0 3px 10px rgba(0,0,0,.22)}
      #mail-ov .mbar .mbh{display:flex;align-items:center;gap:8px}#mail-ov .mbar .mbh b{flex:1;font-size:14px}
      #mail-ov .mbar .mbb{display:flex;flex-wrap:wrap;gap:6px}
      #mail-ov .mbar button{min-height:36px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:6px 11px;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap}
      #mail-ov .mbar .mbb button{flex:1 1 auto}#mail-ov .mbar button:hover{border-color:var(--accent)}
      #mail-ov .mbar button.mbx{background:none;border-color:transparent;color:var(--t2);min-width:36px}
      #mail-ov .mf button.mdt{outline:2px dashed var(--accent);outline-offset:-2px}
      #mail-ov .mf button.mdov{background:rgba(232,197,106,.25);color:var(--t1)}
      .mc-mdg{position:fixed;top:-200px;left:-200px;background:var(--accent,#e8c56a);color:#141414;font:700 13px system-ui,sans-serif;padding:6px 12px;border-radius:14px;white-space:nowrap}
      .lb-ev-go{flex:none;align-self:flex-start;margin-left:8px;height:28px;padding:0 10px;border:1px solid var(--b2);border-radius:8px;background:transparent;color:var(--t1);font:500 12px inherit;font-family:inherit;cursor:pointer;white-space:nowrap}.lb-ev-go:hover{border-color:var(--accent);color:var(--accent)}
      .mc-mail-n{position:absolute;top:-2px;right:-2px;width:11px;height:11px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--bg,#141414);box-sizing:border-box;font-size:0;padding:0} /* 1 января: только кружочек */
      #desktop-mail-toggle{background:var(--s2);border:1px solid var(--b1);border-radius:18px;padding:6px 12px;color:var(--t2);font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;position:relative}
      body.mail-on #desktop-mail-toggle{background:var(--accent);color:#0f0f0f;border-color:var(--accent)}`;
    document.head.appendChild(c);
  }
  async function openBox(id) {
    css();
    if (isPC()) { // на ПК — вместо галереи / календаря / калькулятора справа
      try { if (document.body.classList.contains('gal-on') && typeof closeGallery === 'function') closeGallery(); } catch (_) {}
      try { if (document.body.classList.contains('calc-on') && typeof toggleDesktopCalc === 'function') toggleDesktopCalc(); } catch (_) {}
      document.body.classList.remove('cal-on');
    }
    if (!isOpen()) {
      const ov = document.createElement('div'); ov.id = 'mail-ov'; ov.className = 'on'; ov.dataset.tint = tint(); ov.dataset.pane = pane();
      ov.innerHTML = `<div class="mh">${isPC() ? '' : '<button type="button" class="mx" data-a="back" aria-label="Закрыть">✕</button>'}<b>✉️ Почта</b><span class="mt mhint">только твоя, вне кабинетов</span><span class="mhx"></span>${isPC() ? '' : '<button type="button" class="mw mnew" data-a="new" title="Новое письмо — откроется в Outlook на проверку">✉<span class="mnt"> Новое письмо</span></button>'}<button type="button" class="mw" data-a="srch" title="Поиск по почте (Ctrl+F)">🔍</button><button type="button" class="mw" data-a="set" title="Настройки почты: мои имена, мои адреса, папка для писем">⚙</button>${isPC() ? (WIN ? '' : '<button type="button" class="mw" data-a="win" title="Открыть почту отдельным окном (например, на втором мониторе)"><span style="color:var(--accent)">⧉</span> Окно</button>') + '<button type="button" class="mw" data-a="full" title="На весь экран / обратно">⤢</button>' : ''}${isPC() ? '<button type="button" class="mx" data-a="back" aria-label="Закрыть" title="Закрыть почту">✕</button>' : ''}</div>
        <div class="mf"></div><div class="mb"><div class="ml"></div><div class="mv"></div></div>`;
      document.body.appendChild(ov);
      if (FULL || WIN) ov.classList.add('full');
      document.body.classList.add('mail-on');
      ov.addEventListener('click', onClick);
      ov.addEventListener('dblclick', e => { const b = e.target.closest('[data-a="att"]'); if (!b) return; clearTimeout(_attT); const it = SEL && ITEMS.find(i => i.id === SEL); const x = it && (it.atts || []).find(y => y.data === b.dataset.u); if (x && (/pdf/.test(x.type || '') || /\.pdf$/i.test(x.name || ''))) { pdfClose(); paint(); openAtt(x); } });
      ov.addEventListener('change', e => { // шаг 3: настройка напоминаний
        const t = e.target; if (!t) return;
        if (t.name === 'mail-wm') { SET.wait = { ...(SET.wait || {}), mode: t.value }; if (t.value === 'week') SET.wait.from = new Date().toISOString(); }
        else if (t.id === 'mail-wd') SET.wait = { ...(SET.wait || {}), day: +t.value };
        else if (t.id === 'mail-wt') { if (!/^\d\d:\d\d$/.test(t.value)) return; SET.wait = { ...(SET.wait || {}), time: t.value }; }
        else if (t.id === 'br-flag' || t.id === 'br-inbox' || t.dataset.brf != null) {
          BRC = BRC || { folders: [], category: 'Мои карточки', flag: false };
          if (t.id === 'br-flag') BRC.flag = t.checked;
          else if (t.id === 'br-inbox') { BRC.inboxAll = t.checked; if (t.checked) T('📥 Письма из «Входящих» придут в течение минуты'); }
          else { const f = (((BRF && BRF.folders) || []).filter(x => x !== (BRF && BRF.inbox)))[+t.dataset.brf]; BRC.folders = (BRC.folders || []).filter(x => x !== f); if (t.checked && f) BRC.folders.push(f); }
          { const h = document.getElementById('br-hint'); if (h) h.innerHTML = brHint(BRC); }
          bridgeSaveCfg(); return;
        }
        else if (t.name === 'mail-thl' || t.name === 'mail-thn') { try { localStorage.setItem(t.name === 'mail-thl' ? 'mc_mail_thlist' : 'mc_mail_thnotes', t.value); } catch (_) {} return; }
        else if (t.id === 'mail-ev-on' || t.id === 'mail-ev-list' || t.id === 'mail-ev-each' || (t.dataset && t.dataset.evc)) { const o = evSet(); if (t.id === 'mail-ev-each') { o.each = t.checked; _feedSig = ''; } else if (t.id === 'mail-ev-on') o.on = t.checked; else if (t.id === 'mail-ev-list') o.list = t.checked; else o.c[t.dataset.evc] = t.checked ? 1 : 0; evSave(o); return; }
        else if (t.id === 'mail-pane') { try { localStorage.setItem('mc_mail_pane', t.value); } catch (_) {} const o = document.getElementById('mail-ov'); if (o) o.dataset.pane = pane(); return; }
        else if (t.id === 'mail-tint') { try { localStorage.setItem('mc_mail_tint', t.value); } catch (_) {} const o = document.getElementById('mail-ov'); if (o) o.dataset.tint = tint(); return; }
        else if (t.id === 'mail-attn') { const v = Math.round(+t.value); if (!(v >= 1 && v <= 10)) { T('Число от 1 до 10', true); t.value = attnMax(); return; } SET.wait = { ...(SET.wait || {}), attn: v }; }
        else return;
        saveSet(); badge(); paint();
      });
      ov.addEventListener('mousedown', e => { if (e.target.closest('[data-a="pin"],[data-a="tocard"],[data-a="fwdp"],[data-a="mmore"],[data-a="mfwd"]')) e.preventDefault(); }); // не сбрасывать выделение (имя / текст для карточки)
    }
    if (!ITEMS.length) await loadLocal();
    if (DIR && DIRPERM !== 'granted' && navigator.userActivation && navigator.userActivation.isActive) { await dirPerm(true); if (DIRPERM === 'granted') scanDir(); }
    setTimeout(() => myEmailCheck(true), 800); loadMembers();
    if (id) { const it = ITEMS.find(i => i.id === id); if (it) { refreshLinks(it); olRead(it); FOLDER = it.folder === 'read' ? 'read' : 'inbox'; SEL = id; if (!it.is_read) { it.is_read = true; await putLocal(it); push(it, 'upd'); badge(); } } }
    paint(); pull();
  }
  function closeBox() { document.getElementById('mail-ov')?.remove(); document.body.classList.remove('mail-on'); SEL = null; SETON = false; MENU = null; selClear(); }
  function backStep() { const ov = document.getElementById('mail-ov'); if (!ov) return false; if (MSEL.size || MMODE) { selClear(); paint(); } else if (MENU) { MENU = null; paint(); } else if (PATHOPEN) { PATHOPEN = false; paint(); } else if (SETON) { SETON = false; paint(); } else if (!isPC() && SEL) { SEL = null; paint(); } else closeBox(); return true; }
  window.mcMailOpen = () => (isOpen() ? closeBox() : openBox());
  window.mcMailBack = backStep;

  const fdate = s => { if (!s) return ''; const d = new Date(s); if (isNaN(d)) return ''; const now = new Date(); if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); const y = new Date(now); y.setDate(y.getDate() - 1); if (d.toDateString() === y.toDateString()) return 'вчера'; return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }); };
  const fromOf = it => it.from_name || it.from_addr || 'без отправителя';
  // ── выбор нескольких писем (31 декабря): ПК — Ctrl/⌘ / Shift / ☐, телефон — долгое нажатие; панель действий; перетаскивание на разделы ──
  const MSEL = new Set(); let MANCH = null, MMODE = false, MDRAG = null;
  function paint() {
    const ov = document.getElementById('mail-ov'); if (!ov) return;
    ov.classList.toggle('pc', isPC()); ov.classList.toggle('ph', !isPC()); ov.classList.toggle('sel', !!SEL || SETON);
    const n = unread(), nMe = ITEMS.filter(i => (i.folder || 'inbox') === 'inbox' && isMe(i)).length;
    ov.querySelector('.mf').innerHTML = `<button type="button" data-f="inbox" class="${FOLDER === 'inbox' ? 'on' : ''}">Входящие${n ? ' ' + n : ''}</button><button type="button" data-f="me" class="${FOLDER === 'me' ? 'on' : ''}" title="Письма во «Входящих», где в тексте есть твоё имя">👤 Мне${nMe ? ' ' + nMe : ''}</button>${[['today', '☀ Сегодня'], ['later', '⏰ Позже'], ['wait', '⏳ Жду ответа'], ['attn', '⚠ Внимание']].filter(([k]) => k !== 'attn' || ITEMS.some(i => i.folder === 'attn')).map(([k, t]) => { const c = ITEMS.filter(i => i.folder === k).length; return `<button type="button" data-f="${k}" class="${FOLDER === k ? 'on' : ''}">${t}${c ? ' ' + c : ''}</button>`; }).join('')}<button type="button" data-f="read" class="${FOLDER === 'read' ? 'on' : ''}">✔ Завершено</button>${isPC() ? '<span class="mfgap"></span><button type="button" class="mnew2" data-a="new" title="Новое письмо — откроется в Outlook на проверку">✉ Новое письмо</button>' : ''}`;
    const hx = ov.querySelector('.mhx'); if (hx) hx.innerHTML = DIR && DIRPERM && DIRPERM !== 'granted' ? '<button type="button" class="mw" data-a="perm" title="Браузер просит заново разрешить доступ к папке для писем">📂 Разрешить папку</button>' : '';
    const list = FOLDER === 'me' ? ITEMS.filter(i => (i.folder || 'inbox') === 'inbox' && isMe(i)) : ITEMS.filter(i => (i.folder || 'inbox') === FOLDER);
    { const vis = new Set(list.map(i => i.id)); for (const id of [...MSEL]) if (!vis.has(id)) MSEL.delete(id); if (!MSEL.size) MMODE = false; } // письмо ушло из раздела (другое окно, облако) — снимаем выбор
    ov.classList.toggle('msel', MSEL.size > 0); ov.classList.toggle('mmode', MMODE && !isPC());
    const tags = i => (flowTag(i) ? `<span class="mtag ${/пришёл ответ|все ответы/.test(flowTag(i)) ? 'y' : /вернулось|ответ|обещали/.test(flowTag(i)) ? '' : 'g'}">${e2(flowTag(i))}</span>` : '') + (isMe(i) ? '<span class="mtag">👤 вам</span>' : '') + (i.replied_by ? `<span class="mtag g" dir="auto">↩ ${e2(i.replied_by.me ? 'вы' : String(i.replied_by.name || '').split(/[\s@]/)[0])}</span>` : '');
    const SUM = FOLDER === 'inbox' ? summaryList() : [];
    const sumH = SUM.length ? `<div class="msum"><div style="display:flex;gap:8px;align-items:center;padding:9px 12px"><b style="flex:1">⏳ Без ответа: ${SUM.length}</b><span class="mt">сводка ${e2(DAYN[(SET.wait || {}).day ?? 1])} ${e2((SET.wait || {}).time || '09:00')}</span><span data-a="shide" class="mt" style="cursor:pointer;text-decoration:underline">скрыть</span></div>${SUM.map(i => `<div class="mi ${SEL === i.id ? 'on' : ''}" data-id="${e2(i.id)}"><div class="a"><span dir="auto">${e2(waitWho(i))}</span><span>ждём ${daysSince(i.flow.wait.since)} дн.</span></div><div class="s" dir="auto">${e2(i.subject || '(без темы)')}</div></div>`).join('')}</div>` : '';
    ov.querySelector('.ml').innerHTML = selBar() + sumH + (list.length ? listHTML(list, tags)
      : `<div class="me">${FOLDER === 'inbox' ? 'Писем нет.<br>Перетащи письмо (.eml или .msg) на окно приложения<br>или выбери файл письма в 📎.' : FOLDER === 'me' ? 'Писем с твоим именем нет.<br>Открой письмо, выдели в тексте своё имя и нажми «📌 Это я».' : FOLDER === 'today' ? 'Здесь письма, которыми ты занимаешься сегодня.<br>Открой письмо и нажми «☀ Сегодня».' : FOLDER === 'later' ? 'Здесь письма, отложенные на потом.<br>В назначенное время они вернутся во «Входящие».' : FOLDER === 'wait' ? 'Здесь письма, на которые ты ждёшь ответа.' : FOLDER === 'attn' ? 'Здесь письма, по которым напоминания остались без ответа.' : 'Здесь письма, с которыми всё сделано.'}</div>`);
    const it = SEL && ITEMS.find(i => i.id === SEL);
    if (PDFV && (!it || PDFV.id !== it.id)) pdfClose();
    LETTER_ERR = [];
    let lh; try { lh = SETON ? setHTML() : it ? letterHTML(it) : (isPC() ? '<div class="me">Выбери письмо слева</div>' : ''); }
    catch (e) { console.log('[mail letter]', e); LETTER_ERR.push((e && e.message) || String(e)); lh = it ? `<div class="msubj" dir="auto">${e2(it.subject || '(без темы)')}</div><div class="mt" style="margin:6px 0">${e2(fromOf(it))}</div><div class="mbody" dir="auto" style="white-space:pre-wrap">${e2(it.body || '')}</div>` : ''; }
    const mv = ov.querySelector('.mv'); mv.innerHTML = lh;
    if (it && LETTER_ERR.length) mv.insertAdjacentHTML('afterbegin', `<div class="mlerr">⚠ Часть письма не показалась: ${e2(LETTER_ERR.slice(0, 2).join(' · '))} — пришлите эту строку разработчику</div>`);
    fixPops(ov);
    if (it && !SETON) { try { richMount(it); } catch (e) { console.log('[mail rich mount]', e); } }
  }
  // ── 1 января (П8): строки списка — кружок, превью, цветные метки, группы по дате; переписка одной строкой с ▾ (вариант 3) ──
  const AVC = ['#8fb3ff', '#f0a37a', '#7fd1b0', '#c79bff', '#e7b53c', '#ff9fb2', '#9fd8ff', '#c6e37c'];
  const avCol = x => { let h = 0; for (const c of String(x || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return AVC[h % AVC.length]; };
  const avCh = x => (String(x || '?').match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase();
  const avHTML = (i, cls) => { const m = mine(i), k = m ? 'Я' : avCh(fromOf(i)); return `<span class="mav ${cls || ''}" style="background:${m ? 'var(--accent)' : avCol(low(i.from_addr) || fromOf(i))}" data-ch="${e2(k)}" aria-hidden="true"></span>`; }; // буква — через ::before, чтобы не попадала в текст строки
  const thMode = () => { try { return localStorage.getItem('mc_mail_thlist') === '2' ? '2' : '3'; } catch (_) { return '3'; } };
  const noteMode = () => { try { return localStorage.getItem('mc_mail_thnotes') === '2' ? '2' : '3'; } catch (_) { return '3'; } };
  const prevOf = i => (tidyTxt(i.body || '').split(/\n/).map(x => x.trim()).find(Boolean) || '').slice(0, 140);
  const nameOf = i => mine(i) ? 'Я' + ((i.to_list || []).length ? ' → ' + (i.to_list || []).map(y => short(y.name || y.address)).slice(0, 3).join(', ') : '') : fromOf(i);
  function pillsOf(i, tags) { // цветные метки: состояние, заметки, файлы, карточки
    const k = t => /пришёл ответ|все ответы|вернулось/.test(t) ? 'pa' : /⚠|⌛|нет ответа/.test(t) ? 'px' : /ждём|📞|обещали|до |вчера/.test(t) ? 'pw' : 'pf';
    let h = String(tags(i) || '').replace(/<span class="mtag([^"]*)"([^>]*)>([^<]*)<\/span>/g, (m0, c, attr, t) => `<span class="mpl ${k(t)}"${attr}>${t}</span>`);
    const n = (i.notes || []).length, at = (i.atts || []).filter(a => !a.inline).length, ln = ((i.flow && i.flow.links) || []).length;
    if (n) h += `<span class="mpl pn" title="Заметки">📝 ${n}</span>`;
    if (at) h += `<span class="mpl pf" title="Вложения">📎 ${at}</span>`;
    if (ln) h += `<span class="mpl pt" title="Связано с карточкой">🗂 ${ln}</span>`;
    return h;
  }
  function dGroup(s0) {
    const d = new Date(s0 || 0); if (isNaN(d)) return 'Раньше';
    const t0 = new Date(); t0.setHours(0, 0, 0, 0); const dd = Math.floor((t0 - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    return dd <= 0 ? 'Сегодня' : dd === 1 ? 'Вчера' : dd < 7 ? 'На этой неделе' : dd < 31 ? 'В этом месяце' : 'Раньше';
  }
  function rowHTML(i, tags, child) {
    const thN = !child && thItems(i).length; const pl = pillsOf(i, tags) + (thN > 1 ? `<span class="mpl pt" title="Письмо из переписки">🧵 переписка · ${thN}</span>` : '');
    return `<div class="mi ${i.is_read || i.reply_ask === 'ask' ? '' : 'nw'} ${isMe(i) ? 'mme' : ''} ${SEL === i.id ? 'on' : ''} ${MSEL.has(i.id) ? 'ck' : ''} ${child ? 'mchild' : ''}" data-id="${e2(i.id)}" data-ms="1"${isPC() ? ' draggable="true"' : ''}><span class="mck" role="checkbox" aria-checked="${MSEL.has(i.id)}" title="Выбрать"></span>${avHTML(i, child ? 'sm' : '')}<div class="mc"><div class="a"><span dir="auto">${e2(nameOf(i))}</span><span>${e2(fdate(i.sent_at || i.created_at))}</span></div>${child ? '' : `<div class="s" dir="auto">${e2(i.subject || '(без темы)')}</div>`}<div class="mpv" dir="auto">${e2(prevOf(i))}</div>${pl ? `<div class="mp">${pl}</div>` : ''}</div></div>`;
  }
  function thRowHTML(root, kids, tags) {
    const all = thItems(kids[0]), last = kids[0], open = THOPEN.has(root) || kids.some(k => k.id === SEL);
    const ppl = []; for (const x of all) { const n = mine(x) ? 'Я' : short(fromOf(x)); if (!ppl.includes(n)) ppl.push(n); }
    const av = all.filter((x, k, a) => a.findIndex(y => (mine(y) ? 'me' : low(y.from_addr)) === (mine(x) ? 'me' : low(x.from_addr))) === k).slice(0, 3);
    const pl = [...new Set(kids.map(k => pillsOf(k, tags).match(/<span class="mpl[^>]*>[^<]*<\/span>/g) || []).flat().filter(x => !/📝|📎|🗂|dir="auto"/.test(x)))].join('');
    const nN = kids.reduce((n, k) => n + (k.notes || []).length, 0), nA = kids.reduce((n, k) => n + (k.atts || []).filter(a => !a.inline).length, 0);
    const head = `<div class="mth ${kids.some(k => !k.is_read) ? 'nw' : ''} ${open ? 'op' : ''}" data-a="thx" data-t="${e2(root)}" role="button" aria-expanded="${open}"><span class="mstk">${av.map(x => avHTML(x, 'sm')).join('')}</span><div class="mc"><div class="a"><span dir="auto">${e2(ppl.join(', '))}</span><span class="mtc">${open ? '▴' : '▾'} ${kids.length}${all.length > kids.length ? ' из ' + all.length : ''}</span><span>${e2(fdate(last.sent_at || last.created_at))}</span></div><div class="s" dir="auto">${e2(String(all[0].subject || last.subject || '(без темы)').replace(RE_PFX, '') || '(без темы)')}</div>${open ? '' : `<div class="mpv" dir="auto">${e2((mine(last) ? 'Я' : short(fromOf(last))) + ': ' + prevOf(last))}</div>`}<div class="mp">${pl}${nN ? `<span class="mpl pn">📝 ${nN}</span>` : ''}${nA ? `<span class="mpl pf">📎 ${nA}</span>` : ''}</div></div></div>`;
    return head + (open ? [...kids].reverse().map(k => rowHTML(k, tags, true)).join('') : '');
  }
  function listHTML(list, tags) {
    const M = thMap(), cnt = new Map(), T3 = thMode() === '3';
    if (T3) for (const i of list) { const r = M.get(i.id) || i.id; cnt.set(r, (cnt.get(r) || 0) + 1); }
    const done = new Set(); let g = null, h = '';
    const grp = i => { const x = dGroup(i.sent_at || i.created_at); if (x !== g) { g = x; h += `<div class="mgh">${x}</div>`; } };
    for (const i of list) {
      const r = M.get(i.id) || i.id;
      if (T3 && cnt.get(r) > 1) { if (done.has(r)) continue; done.add(r); grp(i); h += thRowHTML(r, list.filter(x => (M.get(x.id) || x.id) === r), tags); }
      else { grp(i); h += rowHTML(i, tags); }
    }
    return h;
  }
  // ── 31 декабря: письмо «как в Outlook» (HTML из оригинала на этом устройстве, app-mail-view.js); иначе — текст, как раньше ──
  const RICH_OFF = new Set(), RICH_BAD = new Map(), RICH_H = new Map(); // RICH_BAD: id → причина
  // выделенный текст письма: в текстовом виде (.mbody) или внутри письма «как в Outlook» (iframe)
  function mailSel() {
    const sel = window.getSelection(), mb = document.querySelector('#mail-ov .mbody');
    if (mb && sel && sel.rangeCount && String(sel).trim() && mb.contains(sel.anchorNode) && mb.contains(sel.focusNode)) return { sel, text: String(sel), inside: true };
    try { const f = document.querySelector('#mail-ov .mrich iframe'); const s2 = f && f.contentWindow && f.contentWindow.getSelection(); if (s2 && s2.rangeCount && String(s2).trim()) return { sel: s2, text: String(s2), inside: true }; } catch (_) {}
    return { sel, text: String(sel || ''), inside: false };
  }
  let _richLib = null;
  const richLib = () => window.mcMailRich ? Promise.resolve(true) : (_richLib = _richLib || new Promise(res => { const sc = document.createElement('script'); sc.src = 'app-mail-view.js'; sc.onload = () => res(!!window.mcMailRich); sc.onerror = () => { _richLib = null; res(false); }; document.head.appendChild(sc); }));
  const richCan = it => { if (!it.orig || !it.orig.data || RICH_OFF.has(it.id) || RICH_BAD.has(it.id)) return false; try { return typeof _mcBigHave === 'undefined' || _mcBigHave.has(it.orig.data); } catch (_) { return true; } };
  function richNote(it) { // почему письмо показано текстом + «↻ Повторить»
    const why = RICH_BAD.get(it.id); let here = true; try { here = typeof _mcBigHave === 'undefined' || _mcBigHave.has(it.orig.data); } catch (_) {}
    const R = { 'no-html': 'в письме нет оформления — только текст', empty: 'оформление письма пустое', args: 'оригинал письма не прочитан' };
    const t = !here ? 'Оригинал письма не на этом устройстве — показан текст' : why === 'no-html' ? '' : why ? 'Не удалось показать как в Outlook: ' + (R[why] || why) : '';
    return t ? `<span class="mt">📧 ${e2(t)}</span>${here ? ' · <span data-a="richre" style="color:var(--accent);cursor:pointer">↻ Повторить</span>' : ''}` : '';
  }
  async function richMount(it) {
    const el = document.querySelector('#mail-ov .mrich'); if (!el || el.dataset.id !== it.id) return;
    const txt = document.querySelector('#mail-ov .mtxt');
    const fail = why => { console.log('[mail rich] не вышло:', why); RICH_BAD.set(it.id, why || 'ошибка'); el.remove(); if (txt) txt.style.display = ''; const sw = document.querySelector('#mail-ov [data-a="richsw"]'); if (sw) sw.outerHTML = richNote(it); };
    try {
      if (!(await richLib())) return fail('не загрузился app-mail-view.js');
      const b = typeof mcLocalBlob === 'function' ? await mcLocalBlob(it.orig.data) : null;
      if (!b) return fail('оригинал письма не найден на этом устройстве');
      const r = await window.mcMailRich(b, it.orig.name || it.file_name || 'letter.eml', el, { dark: true });
      if (!el.isConnected) return;
      if (!r || !r.ok) { if (r && r.reason === 'superseded') return; return fail(r && r.reason); }
      if (txt) txt.style.display = 'none'; // письмо «как в Outlook» готово — текстовый вид прячем
      const names = new Set(r.inlineIds || []);
      document.querySelectorAll('#mail-ov .ma[data-a="att"]').forEach(x => { if (names.has(x.getAttribute('title'))) x.style.display = 'none'; });
      { const il = document.querySelector('#mail-ov [data-a="inl"]'); if (il && !SHOWINL) il.style.display = 'none'; } // картинки подписи уже стоят на месте в письме
      setTimeout(() => { if (el.isConnected && el.offsetHeight > 40) RICH_H.set(it.id, el.offsetHeight); }, 800);
    } catch (e) { fail(e && e.message); }
  }
  function setHTML() {
    const g = guessAddr(), hasG = g && !SET.addrs.map(low).includes(g);
    const em = low(typeof currentUser !== 'undefined' && currentUser && currentUser.email);
    return `<button type="button" class="mx" data-a="back" style="margin-bottom:8px" aria-label="Назад">←</button>
      <div class="ms">
      <h4>🧵 Переписка</h4>
      <div class="mt" style="margin-bottom:6px">Переписка — письмо и все ответы на него по цепочке. У неё один общий путь, а «✔ Завершить» закрывает её целиком.</div>
      <div class="mt" style="margin:6px 0 2px">В списке писем:</div>
      <label><input type="radio" name="mail-thl" value="3" ${thMode() === '3' ? 'checked' : ''}> одной строкой, ▾ раскрывает письма на месте</label>
      <label><input type="radio" name="mail-thl" value="2" ${thMode() === '2' ? 'checked' : ''}> каждое письмо отдельно, с меткой «🧵 переписка»</label>
      <div class="mt" style="margin:8px 0 2px">Заметки в письме:</div>
      <label><input type="radio" name="mail-thn" value="3" ${noteMode() === '3' ? 'checked' : ''}> заметки этого письма + ниже остальные из переписки</label>
      <label><input type="radio" name="mail-thn" value="2" ${noteMode() === '2' ? 'checked' : ''}> только заметки этого письма</label>
      <h4>🗓 Почта в «Событиях» и на кнопке «Почта»</h4>
      <label><input type="checkbox" id="mail-ev-each" ${evSet().each !== false ? 'checked' : ''}> в «Событиях» — каждое новое письмо (выключите, чтобы остались только ответы и то, что требует внимания)</label>
      <div class="mt" style="margin:8px 0 6px">Карточка при наведении на кнопку «✉️ Почта» (на телефоне — долгое нажатие):</div>
      <label><input type="checkbox" id="mail-ev-on" ${evSet().on ? 'checked' : ''}> показывать карточку</label>
      <div style="display:flex;flex-wrap:wrap;gap:4px 14px;margin:4px 0 4px 22px">${Object.entries(EVC).map(([k, n]) => `<label><input type="checkbox" data-evc="${k}" ${evSet().c[k] ? 'checked' : ''}> ${n}</label>`).join('')}</div>
      <label><input type="checkbox" id="mail-ev-list" ${evSet().list ? 'checked' : ''}> важные события почты (ответы, «нет ответа», вернулось из «Позже», письма «вам»)</label>
      <h4>🎨 Цвет почты</h4>
      <div class="mt" style="margin-bottom:6px">Почта выделена своим цветом, чтобы её не спутать с кабинетами.</div>
      <label>Цвет: <select id="mail-tint">${Object.entries(TINTS).map(([k, n]) => `<option value="${k}" ${tint() === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label style="margin-top:6px">Фон окна письма: <select id="mail-pane">${Object.entries(PANES).map(([k, n]) => `<option value="${k}" ${pane() === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <h4>👤 Мои имена</h4>
      <div class="mt" style="margin-bottom:8px">Письма, где в тексте есть одно из этих слов, помечены «👤 вам». Добавить: открой письмо, выдели своё имя и нажми «📌 Это я». Каждую форму имени закрепляй отдельно (Наталья, Наталье, Натальи); в иврите приставки <bdi dir="rtl">ל ש ו ה ב כ מ</bdi> учитываются сами.</div>
      <div>${SET.names.length ? SET.names.map((x, k) => `<span class="chip" dir="auto">${e2(x)}<span data-a="sdel" data-t="n" data-k="${k}" title="Убрать">✕</span></span>`).join('') : '<span class="mt">Пока нет имён</span>'}</div>
      <h4>✉️ Мои адреса</h4>
      <div class="mt" style="margin-bottom:8px">Нужны, чтобы отличать твои ответы от ответов других получателей.${em ? ' Адрес входа в приложение (' + e2(em) + ') учитывается сам.' : ''}</div>
      <div>${SET.addrs.map((x, k) => `<span class="chip">${e2(x)}<span data-a="sdel" data-t="a" data-k="${k}" title="Убрать">✕</span></span>`).join('')}</div>
      ${hasG ? `<div class="mrq">Похоже, твой адрес — <b>${e2(g)}</b> (чаще всего в «кому»). <button type="button" data-a="sadd" data-v="${e2(g)}" style="margin-inline-start:6px;background:var(--accent);color:#141414;border:none;border-radius:var(--rsm);padding:4px 10px;cursor:pointer;font-family:inherit">Да, это я</button></div>` : ''}
      <div style="display:flex;gap:6px;margin-top:6px"><input type="email" id="mail-addr-in" placeholder="имя@фирма.org" dir="ltr"><button type="button" data-a="sadd" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:7px 12px;cursor:pointer;font-family:inherit;font-size:13px">Добавить</button></div>
      <h4>⏳ Напоминания о письмах без ответа</h4>
      <label><input type="radio" name="mail-wm" value="each" ${(SET.wait || {}).mode !== 'week' ? 'checked' : ''}> По сроку каждого письма (по умолчанию — через 2 дня)</label>
      <label><input type="radio" name="mail-wm" value="week" ${(SET.wait || {}).mode === 'week' ? 'checked' : ''}> Раз в неделю — сводка «⏳ Без ответа»</label>
      <div style="display:flex;gap:8px;align-items:center;margin:6px 0 4px 26px;${(SET.wait || {}).mode === 'week' ? '' : 'opacity:.45;pointer-events:none'}"><select id="mail-wd" aria-label="День сводки">${DAYF.map((d, k) => `<option value="${k}" ${((SET.wait || {}).day ?? 1) === k ? 'selected' : ''}>${d}</option>`).join('')}</select><input type="time" id="mail-wt" value="${e2((SET.wait || {}).time || '09:00')}" aria-label="Время сводки"></div>
      <div class="mt" style="margin:4px 0 0">В сводку попадают письма, которые ждут ответа не меньше 2 дней. Письмо с устным ответом или со своим сроком напоминает отдельно, в свою дату.</div>
      <label style="margin-top:10px">⚠ «Требует внимания» после <input type="number" id="mail-attn" min="1" max="10" step="1" value="${attnMax()}" style="width:58px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:5px 6px;font-family:inherit"> напоминаний без ответа</label>
      <h4>👥 Группы получателей</h4>
      <div class="mt" style="margin-bottom:8px">Для пересылки: нажатие на группу добавляет всех её людей. Ответ любого из группы закрывает ожидание.</div>
      ${(SET.groups || []).length ? SET.groups.map((g, k) => `<div style="border:1px solid var(--b1);border-radius:10px;padding:8px 10px;margin-bottom:6px"><div style="display:flex;gap:8px;align-items:center"><b dir="auto" style="flex:1">👥 ${e2(g.name)}</b><span data-a="gedit" data-k="${k}" style="cursor:pointer;color:var(--accent);font-size:13px">изменить</span><span data-a="gdel" data-k="${k}" style="cursor:pointer;color:var(--t3);padding:0 4px" title="Удалить группу">✕</span></div><div class="mt" dir="auto" style="margin-top:4px">${e2((g.people || []).map(p => p.name ? p.name + ' <' + p.address + '>' : p.address).join(', '))}</div></div>`).join('') : '<div class="mt" style="margin-bottom:6px">Групп пока нет</div>'}
      <div class="mbt" style="margin-top:4px"><button type="button" data-a="gnew">＋ Новая группа</button><button type="button" data-a="gspace">Из кабинета…</button></div>
      ${_noGroupsCol ? '<div class="mrq" style="margin-top:8px">Выполните SQL <b>mail-box-4.sql</b> — пока группы хранятся только на этом устройстве.</div>' : ''}
      ${bridgeHTML()}
      ${canDir() ? `<h4>📂 Папка для писем</h4>
      <div class="mt" style="margin-bottom:8px">Сохраняй или перетаскивай письма из Outlook в эту папку — приложение само заберёт их в почту (каждые 30 секунд, пока оно открыто) и переложит в подпапку «Загружено». Работает в Chrome и Edge на ПК.</div>
      ${DIR ? `<div style="margin-bottom:8px">Папка: <b dir="auto">${e2(DIR.name)}</b> ${DIRPERM === 'granted' ? '<span class="mt">· подключена</span>' : '<span style="color:var(--red)">· нужно разрешение</span>'}</div>` : '<div class="mt" style="margin-bottom:8px">Папка не выбрана</div>'}
      <div class="mbt" style="margin-top:0">${DIR ? (DIRPERM === 'granted' ? '<button type="button" data-a="dscan">⟳ Проверить сейчас</button>' : '<button type="button" data-a="perm">📂 Разрешить доступ</button>') + '<button type="button" data-a="dpick">Другая папка</button><button type="button" data-a="doff">Отключить</button>' : '<button type="button" data-a="dpick">📂 Выбрать папку</button>'}</div>` : ''}
      ${_noSet || _noCols ? '<div class="mrq" style="margin-top:14px">Выполните SQL <b>mail-box-2.sql</b> в Supabase — пока имена, адреса и пометки ответов хранятся только на этом устройстве.</div>' : ''}
      ${_noFlow || _noWaitCol ? '<div class="mrq" style="margin-top:14px">Выполните SQL <b>mail-box-3.sql</b> в Supabase — пока разделы «Сегодня / Позже / Жду ответа» и настройка напоминаний хранятся только на этом устройстве.</div>' : ''}
      </div>`;
  }
  function letterHTML(it) { // 1 января (П8): шапка с кружком, файлы под шапкой, кнопки с меню под ними, «⋯», PDF внутри, заметки переписки
    const to = [...(it.to_list || []).map(who), ...((it.cc_list || []).length ? ['копия: ' + it.cc_list.map(who).join(', ')] : [])].filter(Boolean).join(', ');
    const body = String(it.body || ''), long = body.length > 1500;
    const atts = (it.atts || []).filter(a => SHOWINL || !a.inline), hidden = (it.atts || []).filter(a => a.inline).length;
    const here = a => { try { return typeof _mcBigHave !== 'undefined' && _mcBigHave.has(a.data); } catch (_) { return true; } };
    const ext = a => { const m = String(a.name || '').match(/\.([a-z0-9]{1,5})$/i); return m ? m[1].toUpperCase() : /^image\//.test(a.type) ? 'IMG' : 'FILE'; };
    const exc = a => /pdf/i.test(ext(a)) ? 'pdf' : /xls|csv/i.test(ext(a)) ? 'xls' : /doc|rtf/i.test(ext(a)) ? 'doc' : /^image\//.test(a.type) || /jpe?g|png|gif|webp|heic/i.test(ext(a)) ? 'img' : /dwg|dxf|skp/i.test(ext(a)) ? 'cad' : '';
    const own = /^new:/.test(it.msg_key || ''), pv = PDFV && PDFV.id === it.id ? PDFV : null;
    const canReply = it.from_addr && !(own || myAddrs().has(low(it.from_addr)));
    const dd = (k, label, cls) => `<span class="mdd"><button type="button" data-a="m${k}" class="${cls || ''} ${MENU === k ? 'on' : ''}" aria-haspopup="menu" aria-expanded="${MENU === k}">${label}</button>${MENU === k ? `<div class="mpop" role="menu">${menuHTML(it, k)}</div>` : ''}</span>`;
    return `${isPC() ? '' : '<button type="button" class="mx" data-a="back" style="margin-bottom:8px" aria-label="Назад">←</button>'}
      <div class="msubj" dir="auto">${e2(it.subject || '(без темы)')}</div>
      <div class="mfrom">${avHTML(it, 'lg')}<div class="mfw">
        ${own ? `<div><b>✉ Моё письмо</b> <span class="mt">— написано в приложении, отправлено через Outlook</span></div>` : `<div dir="auto">${it.from_addr ? `<b data-a="person" data-addr="${e2(it.from_addr)}" title="Карточка человека: переписка, ожидания, карточки" style="cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px">${e2(fromOf(it))}</b>` : `<b>${e2(fromOf(it))}</b>`}${it.from_name && it.from_addr ? ' <span class="mt">' + e2(it.from_addr) + '</span>' : ''}</div>`}
        ${to ? `<div class="mt" dir="auto">кому: ${e2(to)}</div>` : ''}</div><span class="mt mdate">${e2(fmtDate(it.sent_at ? new Date(it.sent_at) : null))}</span>${sect(() => pathHTML(it, 'btn'))}</div>
      ${sect(() => pathHTML(it, 'panel'))}
      ${atts.length || hidden ? `<div class="matt">${atts.map(a => `<span class="ma ${pv && pv.u === a.data ? 'on' : ''}" data-a="att" data-u="${e2(a.data)}" title="${e2(a.name)}${/pdf/i.test(ext(a)) && isPC() ? ' — 1 клик: просмотр здесь · 2 клика: на весь экран' : ''}"><span class="mfx ${exc(a)}">${e2(ext(a))}</span><span dir="auto">${e2(a.name)}</span> <span class="mt">${KB(a.size || 0)}${here(a) ? '' : ' · 📲 на «' + e2(a.devName || 'другом устройстве') + '»'}</span></span>`).join('')}${hidden ? `<span class="mt" data-a="inl" style="cursor:pointer;text-decoration:underline;align-self:center">${SHOWINL ? 'скрыть' : 'показать'} картинки из подписи (${hidden})</span>` : ''}</div>` : ''}
      ${(it.folder || 'inbox') === 'inbox' && it.flow && it.flow.tag === 'cont' ? `<div class="mrq"><div>↩ Это продолжение переписки, которая уже была завершена.</div><div class="mbt" style="margin-top:6px"><button type="button" data-a="contopen">↺ Вернуть переписку в работу</button><button type="button" data-a="contdone">✔ Оставить завершённой</button></div></div>` : ''}
      ${sect(() => linksHTML(it))}
      ${sect(() => replyHTML(it))}
      ${sect(() => flowHTML(it))}
      ${sect(() => replyBanner(it))}
      <div class="mact">
        ${canReply ? dd('reply', '↩ Ответить ▾') : ''}
        ${dd('fwd', '➡ Переслать ▾')}
        ${it.folder !== 'read' ? `<span class="mseg">${!['today'].includes(it.folder) ? '<span class="mdd"><button type="button" data-a="today">☀ Сегодня</button></span>' : ''}${dd('later', '⏰ Позже ▾')}${dd('wait', '⏳ ' + (it.folder === 'wait' ? 'Срок ожидания' : 'Жду') + ' ▾')}</span>` : ''}
        ${it.folder === 'wait' || it.folder === 'attn' || (it.flow && /noanswer|promise/.test(it.flow.tag || '')) ? '<button type="button" data-a="oral">📞 Устный ответ</button>' : ''}
        ${['today', 'later', 'wait', 'attn'].includes(it.folder) ? '<button type="button" data-a="toin">↩ Во входящие</button>' : ''}
        <span class="mend">${dd('more', '⋯', 'mdots')}${(it.folder || 'inbox') === 'inbox' ? '<button type="button" class="fin" data-a="read">✔ Завершить</button>' : it.folder === 'read' ? '<button type="button" class="fin2" data-a="read">↩ Во входящие</button>' : '<button type="button" class="fin" data-a="finish">✔ Завершить</button>'}</span>
      </div>
      ${sect(() => waitsHTML(it))}
      ${sect(() => notesHTML(it))}
      ${pv ? `<div class="mpdf"><div class="mpdh"><button type="button" data-a="pdfx">← к письму</button><b dir="auto">${e2(pv.name)}</b><span style="flex:1"></span><button type="button" data-a="pdfdl" title="Скачать">⬇</button><button type="button" data-a="pdff">⤢ На весь экран</button></div><iframe src="${e2(pv.url)}#view=FitH" title="${e2(pv.name)}"></iframe></div>` : ''}
      <div class="mbw" style="${pv ? 'display:none' : ''}">
      ${it.orig ? `<div style="margin:2px 0 6px;font-size:12px"><span data-a="richsw" style="color:var(--accent);cursor:pointer">${richCan(it) ? '📝 Показать текстом' : RICH_OFF.has(it.id) ? '📧 Как в Outlook' : ''}</span>${!richCan(it) && !RICH_OFF.has(it.id) ? richNote(it) : ''}</div>` : ''}
      ${richCan(it) ? `<div class="mrich" data-id="${e2(it.id)}" style="min-height:${RICH_H.get(it.id) || 0}px"></div>` : ''}
      <div class="mtxt" style="${richCan(it) && RICH_H.has(it.id) ? 'display:none' : ''}">
      <div class="mbody" dir="auto" style="white-space:pre-wrap;word-break:break-word;line-height:1.6;font-size:14.5px;color:var(--t1)">${txtHTML(long ? body.slice(0, 1500) + '…' : body)}</div>
      ${long ? '<div style="margin-top:6px"><span data-a="more" style="color:var(--accent);cursor:pointer;font-size:13px">▾ весь текст</span></div>' : ''}
      </div>
      ${it.body_cut ? '<div class="mt" style="margin-top:6px">Письмо длинное — целиком в оригинале.</div>' : ''}
      </div>
`;
  }
  function fixPops(ov) { // 1 января (п. 10): меню у края экрана открывается внутрь — влево / вверх
    requestAnimationFrame(() => { const pp = ov.querySelector('.mpathp'), pb = ov.querySelector('.mpathb'), mv = ov.querySelector('.mv'); if (pp && pb && mv) { const a = pb.getBoundingClientRect(), v = mv.getBoundingClientRect(); pp.style.top = Math.round(a.bottom - v.top + mv.scrollTop + 6) + 'px'; } }); // путь — сразу под своей кнопкой
    requestAnimationFrame(() => ov.querySelectorAll('.mpop, .mpathp').forEach(m => {
      const box = (ov.querySelector('.mv') || ov).getBoundingClientRect(), R = Math.min(innerWidth, box.right) - 6, B = Math.min(innerHeight, box.bottom) - 6;
      let r = m.getBoundingClientRect();
      if (r.right > R) { m.style.left = 'auto'; m.style.right = '0'; r = m.getBoundingClientRect(); if (r.left < box.left + 4) { m.style.right = 'auto'; m.style.left = Math.round(box.left + 4 - m.parentElement.getBoundingClientRect().left) + 'px'; } }
      if (m.classList.contains('mpop') && r.bottom > B) { const up = m.parentElement.getBoundingClientRect().top - box.top; if (up > r.height + 8) { m.style.top = 'auto'; m.style.bottom = 'calc(100% + 6px)'; } }
    }));
  }
  function sect(f) { try { return f(); } catch (e) { console.log('[mail letter part]', e); LETTER_ERR.push((e && e.message) || String(e)); return ''; } } // 1 января (п. 7): часть письма не получилась — письмо всё равно открывается
  function notesHTML(it) { // 1 января, вариант 3: свои заметки письма + бледнее — остальные из переписки (вариант 2 — только свои)
    const own = it.notes || [];
    const other = noteMode() === '3' ? thItems(it).filter(x => x.id !== it.id).flatMap(x => (x.notes || []).map(n => ({ n, x }))) : [];
    if (!own.length && !other.length) return '';
    const row = n => `<div class="mn"><div dir="auto"><span class="mt">${e2(fdate(n.ts))} · </span>${e2(n.text)}</div><span data-a="ndel" data-n="${e2(n.id)}" style="cursor:pointer;color:var(--t3)" title="Удалить заметку">✕</span></div>`;
    return `<div class="mnotes"><div class="mnh"><span>📝 Заметки${other.length ? ' этого письма' : ''} · ${own.length}</span><button type="button" data-a="note">＋ Заметка</button></div>${own.map(row).join('')}${other.length ? `<div class="mnh2">Ещё в переписке · ${other.length}</div>${other.map(({ n, x }) => `<div class="mn oth" data-a="ropen" data-r="${e2(x.id)}" title="Открыть письмо с этой заметкой" role="button"><div dir="auto"><span class="mt">${e2(fdate(n.ts))} · в письме ${e2(mine(x) ? 'моём' : short(fromOf(x)))} · </span>${e2(n.text)}</div><span class="mt">→</span></div>`).join('')}` : ''}</div>`;
  }
  async function pdfInline(it, a) { // 1 клик по PDF (ПК) — просмотр внутри письма
    const b = typeof mcLocalBlob === 'function' ? await mcLocalBlob(a.data) : null;
    if (!b) return openAtt(a);
    pdfClose(); const blob = new Blob([b], { type: 'application/pdf' });
    PDFV = { id: it.id, u: a.data, name: a.name || 'файл.pdf', url: URL.createObjectURL(blob), a }; paint();
  }
  function pdfClose() { if (PDFV) { try { URL.revokeObjectURL(PDFV.url); } catch (_) {} PDFV = null; } }
  // 31 декабря (вариант «Г»): ответ виден ярко — золотая полоса над письмом
  function replyBanner(it) {
    let who = '', at = '', rid = '';
    const rb = it.replied_by;
    if (rb && !rb.me && it.reply_ask !== 'ask') { who = rb.name || rb.addr; at = rb.at; rid = rb.id; }
    const f = it.flow || {};
    if (!who && f.answer_id) { const r = ITEMS.find(i => i.id === f.answer_id); if (r) { who = fromOf(r); at = r.sent_at || r.created_at; rid = r.id; } }
    if (!who && f.tag === 'allans') { const last = [...ITEMS].filter(r => r.reply_of === it.id).sort((a, b) => String(b.sent_at || '').localeCompare(String(a.sent_at || '')))[0]; if (last) { who = fromOf(last); at = last.sent_at; rid = last.id; } }
    if (!who) return '';
    const r = rid && ITEMS.find(i => i.id === rid);
    const first = r ? String(r.body || '').split(/\n/).map(x => x.trim()).find(Boolean) || '' : '';
    return `<div class="mrb"><span class="mrb-i">↩</span><div class="mrb-t"><b dir="auto">${e2(who)} ответил${at ? ' · ' + e2(fdate(at)) : ''}</b>${first ? `<div dir="auto">${e2(first.slice(0, 140))}</div>` : ''}</div>${r ? `<button type="button" data-a="ropen" data-r="${e2(r.id)}">Открыть ответ</button>` : ''}</div>`;
  }
  function replyHTML(it) {
    let h = '';
    const ref = it.reply_of && ITEMS.find(i => i.id === it.reply_of);
    if (ref) h += `<div class="mt" dir="auto" style="margin-top:6px">↩ Ответ на письмо: <span data-a="ropen" data-r="${e2(ref.id)}" style="color:var(--accent);cursor:pointer;text-decoration:underline">${e2(ref.subject || '(без темы)')}</span></div>`;
    const rb = it.replied_by; if (!rb) return h;
    const has = rb.id && ITEMS.some(i => i.id === rb.id);
    const line = `↩ ${rb.me ? 'Вы ответили' : 'Ответил: <b dir="auto">' + e2(rb.name || rb.addr) + '</b>'}${rb.at ? ' · ' + e2(fdate(rb.at)) : ''}`;
    if (it.reply_ask === 'ask') return h + `<div class="mrq"><div>${line}</div><div style="margin-top:4px">${e2(rb.name || rb.addr)} уже ответил отправителю. Что сделать с письмом?</div><div class="mbt"><button type="button" data-a="rclose">✔ Завершить</button><button type="button" data-a="rkeep">Оставить себе</button>${has ? `<button type="button" data-a="ropen" data-r="${e2(rb.id)}">Открыть ответ</button>` : ''}</div></div>`;
    if (!rb.me && it.reply_ask !== 'ask') return h; // показан золотой полосой (replyBanner)
    return h + `<div class="mt" style="margin-top:6px">${line}${it.reply_ask === 'closed' ? ' · закрыто' : ''}${has ? ` · <span data-a="ropen" data-r="${e2(rb.id)}" style="color:var(--accent);cursor:pointer;text-decoration:underline">открыть ответ</span>` : ''}</div>`;
  }
  async function save(it) { { const k = ITEMS.findIndex(i => i.id === it.id); if (k >= 0 && ITEMS[k] !== it) ITEMS[k] = it; } it.updated_at = new Date().toISOString(); /* письмо могли заменить при загрузке из облака, пока было открыто окно */ await putLocal(it); push(it, 'upd'); badge(); paint(); bc('changed'); }
  // окна приложения (основное и «⧉ отдельное окно») сообщают друг другу об изменениях
  let _bc = null; try { _bc = new BroadcastChannel('mc-mail'); _bc.onmessage = async ev => { if (ev && ev.data === 'changed') { await loadLocal(); badge(); if (isOpen()) paint(); } }; } catch (_) {}
  function bc(m) { try { _bc && _bc.postMessage(m); } catch (_) {} }
  async function onClick(e) {
    if (MENU && !e.target.closest('.mdd')) { MENU = null; if (!e.target.closest('[data-a],[data-f],.mi')) { paint(); return; } } // щелчок мимо меню — закрыть
    if (PATHOPEN && !e.target.closest('.mpathp,[data-a="pathx"]')) { PATHOPEN = false; if (!e.target.closest('[data-a],[data-f],.mi')) { paint(); return; } } // и панель пути
    { const th = e.target.closest('[data-a="thx"]'); if (th) { const r = th.dataset.t; if (THOPEN.has(r) || (SEL && thRootId(ITEMS.find(i => i.id === SEL) || {}) === r)) { THOPEN.delete(r); if (SEL && thRootId(ITEMS.find(i => i.id === SEL) || {}) === r && isPC()) SEL = null; paint(); } else { THOPEN.add(r); paint(); } return; } }
    const f = e.target.closest('[data-f]'); if (f) { FOLDER = f.dataset.f; SEL = null; SETON = false; selClear(); paint(); return; }
    if (selClick(e)) return;
    const row = e.target.closest('.mi'); if (row) { SETON = false; SEL = row.dataset.id; { const r0 = ITEMS.find(i => i.id === SEL); if (r0) { refreshLinks(r0); if (r0.folder === 'attn' && r0.flow && r0.flow.attnSeen !== todayStr()) { r0.flow.attnSeen = todayStr(); save(r0); } } } const it = ITEMS.find(i => i.id === SEL); olRead(it); if (it && !it.is_read) { it.is_read = true; save(it); } else paint(); const v = document.querySelector('#mail-ov .mv'); if (v) v.scrollTop = 0; return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, it = SEL && ITEMS.find(i => i.id === SEL);
    if (b.closest('.mpop')) MENU = null; // пункт меню выбран — меню закрывается
    if (a === 'mbk') return bulk(b.dataset.v);
    if (a === 'back') return WIN && !SEL && !SETON ? window.close() : backStep();
    if (a === 'new') { window.mcMailApi.compose({}); return; }
    if (a === 'srch') { window.mcMailApi.search({}); return; }
    if (a === 'set') { SETON = !SETON; if (SETON && DIR && isWin()) bridgeLoadInfo().then(() => { if (SETON) paint(); }); paint(); return; }
    if (a === 'brstart') { localStorage.setItem('mc_bridge_auto', '1'); bridgeLaunch(); T('▶ Запускаю мост… Если браузер спросит «Открыть mc-bridge.exe?» — разреши (можно «всегда»)'); setTimeout(async () => { await bridgeSync(); await bridgeLoadInfo(); if (SETON) paint(); }, 8000); return; }
    if (a === 'brstop') { localStorage.setItem('mc_bridge_auto', '0'); try { await wrFile(DIR, 'cmd-stop', '1'); } catch (e) {} if (BR) BR.running = false; T('⏹ Мост выключится в течение минуты'); paint(); return; }
    if (a === 'brdl') { window.open(BR_URL, '_blank'); return; }
    if (a === 'brfold') { try { await wrFile(DIR, 'cmd-folders', '1'); } catch (e) {} T('⟳ Мост обновит список папок (до минуты)'); setTimeout(async () => { await bridgeLoadInfo(); if (SETON) paint(); }, 40000); return; }
    if (a === 'gnew') return groupEdit(null);
    if (a === 'gedit') return groupEdit(+b.dataset.k);
    if (a === 'gspace') return groupFromSpace();
    if (a === 'gdel') { const g = SET.groups[+b.dataset.k]; if (g && await mcAsk('Удалить группу «' + g.name + '»?\nЛюди останутся в записной книжке.', 'Удалить', 'Отмена', true)) { SET.groups.splice(+b.dataset.k, 1); await saveSet(); paint(); } return; }
    if (a === 'shide') { try { localStorage.setItem('mc_mail_sum', JSON.stringify({ occ: lastOcc(Date.now()), hide: true })); } catch (_) {} badge(); paint(); return; }
    if (a === 'perm') { await dirPerm(true); if (DIRPERM === 'granted') { T('📂 Доступ к папке разрешён'); scanDir(true); } else T('Без разрешения приложение не может забирать письма из папки', true); paint(); return; }
    if (a === 'dpick') return dirPick();
    if (a === 'dscan') return scanDir(true);
    if (a === 'doff') { if (await mcAsk('Отключить папку «' + (DIR && DIR.name) + '»?\nПисьма из неё больше не будут забираться сами. Файлы в папке останутся.', 'Отключить', 'Отмена')) { DIR = null; DIRPERM = ''; await st('kv', 'readwrite', o => o.delete('dir')).catch(() => {}); paint(); } return; }
    if (a === 'sdel') { const arr = b.dataset.t === 'n' ? SET.names : SET.addrs; arr.splice(+b.dataset.k, 1); await saveSet(); paint(); return; }
    if (a === 'sadd') {
      const inp = document.getElementById('mail-addr-in'); const v = low(b.dataset.v || (inp && inp.value));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { T('Введите адрес почты, например имя@фирма.org', true); if (inp) inp.focus(); return; }
      if (!SET.addrs.map(low).includes(v)) SET.addrs.push(v); await saveSet(); paint(); return;
    }
    if (a === 'ropen') { const r = ITEMS.find(i => i.id === b.dataset.r); if (!r) return; olRead(r); FOLDER = (r.folder || 'inbox') === 'read' ? 'read' : 'inbox'; SEL = r.id; if (!r.is_read) { r.is_read = true; save(r); } else paint(); return; }
    if (a === 'full') { const ov = document.getElementById('mail-ov'); FULL = !ov.classList.contains('full'); ov.classList.toggle('full', FULL); try { localStorage.setItem('mc_mail_full', FULL ? '1' : '0'); } catch (_) {} return; }
    if (a === 'win') { const w = window.open(location.pathname + '?mail=1', 'mc-mail', 'popup,width=1200,height=820'); if (w) { closeBox(); try { w.focus(); } catch (_) {} } else T('Браузер не дал открыть окно — разреши всплывающие окна для сайта', true); return; }
    if (!it) return;
    if (a === 'contopen' || a === 'contdone') {
      const d = it.flow && it.flow.cont_of && ITEMS.find(i => i.id === it.flow.cont_of);
      if (a === 'contopen') { if (d && d.folder === 'read') { addPath(d, '↺ Возвращено в работу: пришло новое письмо'); await moveTo(d, 'inbox', {}); } const f = { ...(it.flow || {}) }; delete f.tag; delete f.cont_of; it.flow = Object.keys(f).length ? f : null; await save(it); T('↺ Переписка снова в работе'); }
      else { addPath(it, '✔ Оставлено завершённым'); SEL = null; await moveTo(it, 'read', {}); T('✔ Письмо добавлено к завершённой переписке'); }
      badge(); paint(); bc('changed'); return;
    }
    if (a === 'person') { window.mcMailApi.person({ address: b.dataset.addr }); return; }
    if (a === 'newto') { const me = myAddrs(), seen = new Set(), to = []; [{ name: it.from_name, address: it.from_addr }, ...(it.to_list || []), ...(it.cc_list || [])].forEach(p => { const a2 = low(p && p.address); if (a2 && !me.has(a2) && !seen.has(a2)) { seen.add(a2); to.push({ name: (p.name || ''), address: a2 }); } }); window.mcMailApi.compose({ to, subject: String(it.subject || '').replace(/^((re|fw|fwd|השב|הע)\s*:\s*)+/i, ''), fromLetter: it.id }); return; }
    if (a === 'richre') { RICH_BAD.delete(it.id); _richLib = window.mcMailRich ? _richLib : null; paint(); return; }
    if (a === 'richsw') { RICH_OFF.has(it.id) ? RICH_OFF.delete(it.id) : RICH_OFF.add(it.id); paint(); return; }
    if (a === 'more') { const m = document.querySelector('#mail-ov .mbody'); if (m) m.innerHTML = txtHTML(it.body); b.remove(); }
    else if (a === 'pin') {
      const ms = mailSel(), sel = ms.sel;
      const txt = String(ms.text || '').replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const inside = ms.inside;
      if (!txt || !inside) { T('Сначала выдели в тексте письма своё имя, потом нажми «📌 Это я»', true); return; }
      if (txt.length > 40 || txt.split(' ').length > 3) { T('Выдели только имя — до трёх слов', true); return; }
      if (!SET.names.some(x => low(x) === low(txt))) SET.names.push(txt);
      await saveSet(); try { sel.removeAllRanges(); } catch (_) {}
      T('📌 Закреплено: «' + txt + '». Письма с ним помечены «👤 вам»'); paint();
    }
    else if (a === 'rclose') { it.is_read = true; it.reply_ask = 'closed'; SEL = null; await moveTo(it, 'read', {}); T('✔ В «Завершено» — ответил ' + ((it.replied_by && it.replied_by.name) || 'другой получатель')); }
    else if (a === 'rkeep') { it.reply_ask = 'keep'; await save(it); }
    else if (a === 'inl') { SHOWINL = !SHOWINL; paint(); }
    else if (a === 'note') {
      const t = typeof mcPrompt === 'function' ? await mcPrompt('Заметка к письму', '') : prompt('Заметка к письму', '');
      if (t && String(t).trim()) { (it.notes = it.notes || []).push({ id: uid(), ts: new Date().toISOString(), text: String(t).trim().slice(0, 2000) }); save(it); }
    }
    else if (a === 'ndel') { if (await mcAsk('Удалить заметку?', 'Удалить', 'Отмена', true)) { it.notes = (it.notes || []).filter(n => n.id !== b.dataset.n); save(it); } }
    else if (a === 'reply') replyDlg(it); // шаг 5: отправителю / всем + вручную / из группы; потом «Ждёшь ответа?»
    else if (a === 'tocard') { const ms = mailSel(); const t = ms.inside ? String(ms.text).trim() : ''; toCard(it, t); }
    else if (a === 'lnk') { const l = ((it.flow && it.flow.links) || [])[+b.dataset.k]; if (l) openLinkedCard(l.space, l.card, l.entry); }
    else if (a === 'today') { addPath(it, '☀ В «Сегодня»'); moveTo(it, 'today', { today: todayStr() }); T('☀ В «Сегодня»'); }
    else if (a === 'tclear') { moveTo(it, 'inbox', {}); T('↩ Во «Входящих»'); }
    else if (a === 'toin' || a === 'fback') { moveTo(it, 'inbox', {}); T('↩ Во «Входящих»'); }
    else if (a === 'mlater' || a === 'mwait' || a === 'mfwd' || a === 'mreply' || a === 'mmore') { MENU = MENU === a.slice(1) ? null : a.slice(1); paint(); }
    else if (a === 'rone' || a === 'rall') { paint(); replyGo(it, a === 'rall', []); }
    else if (a === 'pdfx') { pdfClose(); paint(); }
    else if (a === 'pdff') { const x = PDFV && PDFV.a; pdfClose(); paint(); if (x) openAtt(x); }
    else if (a === 'pdfdl') { if (PDFV) openOrig(PDFV.u, PDFV.name); }
    else if (a === 'lat') {
      let at = null; const v = b.dataset.v;
      if (v === 'pick') { const r = await pickWhen({ title: '⏰ Вернуть письмо', at: nextAt(1, 9) }); if (!r) return; at = r.at; } else at = laterAt(v);
      MENU = null; addPath(it, '⏰ Отложено до ' + fwhen(at)); moveTo(it, 'later', { later: at.toISOString() }); T('⏰ Вернётся ' + fwhen(at));
    }
    else if (a === 'wt') {
      let until = null; const v = b.dataset.v;
      if (v === 'pick') { const r = await pickWhen({ title: '⏳ Ждать ответа до', at: nextAt(2, 9) }); if (!r) return; until = r.at.toISOString(); }
      else if (v === '2d' || v === '7d') until = new Date(Date.now() + (v === '2d' ? 2 : 7) * 864e5).toISOString();
      MENU = null; await waitSet(it, until); T('⏳ В «Жду ответа» — ' + waitWord(it));
    }
    else if (a === 'oral') {
      const r = await pickWhen({ title: '📞 Устный ответ', text: true, at: nextAt(2, 9) }); if (!r) return;
      const nid = uid(); (it.notes = it.notes || []).push({ id: nid, ts: new Date().toISOString(), text: '📞 ' + r.text + ' · ⏰ ' + fwhen(r.at) });
      it.flow = it.flow || {}; const w = it.flow.wait || { since: new Date().toISOString() };
      it.flow.promise = { text: r.text, at: r.at.toISOString(), done: false, note: nid }; addPath(it, '📞 Устный ответ: ' + r.text + ' · напомнить ' + fwhen(r.at));
      moveTo(it, 'wait', { wait: w }); T('📞 Напомню ' + fwhen(r.at));
    }
    else if (a === 'remind') {
      const to = waitAddr(it); const s = /^(re|ответ|תשובה)\s*:/i.test(it.subject || '') ? it.subject : 'Re: ' + (it.subject || '');
      if (useBridge()) { const sid = ((it.flow && it.flow.sent) || []).slice(-1)[0]; if (!(await bridgeJob(it, sid ? { kind: 'replyAll', orig: sid, to: [], cc: [], subject: s, text: '' } : { kind: 'new', to: [{ name: waitWho(it), address: to }], cc: [], subject: s, text: '' }, 'напоминание — ' + (waitWho(it) || to)))) return; }
      else goMail('mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(s));
      (it.notes = it.notes || []).push({ id: uid(), ts: new Date().toISOString(), text: '🔔 Напоминание отправлено' + (to ? ': ' + to : '') });
      const n0 = ((it.flow && it.flow.wait && it.flow.wait.n) || 0) + 1;
      addPath(it, '🔔 Напоминание ' + (waitWho(it) || to) + ' (' + n0 + ' из ' + attnMax() + ')');
      await waitMore(it); it.flow.wait.n = n0;
      if (n0 >= attnMax()) { addPath(it, '⚠ Требует внимания'); it.folder = 'attn'; delete it.flow.attnSeen; }
      await save(it); T(n0 >= attnMax() ? '⚠ ' + n0 + ' напоминаний без ответа — письмо в «Внимание»' : '🔔 Письмо-напоминание открыто в почтовой программе');
    }
    else if (a === 'wmore') { await waitMore(it); T('⏳ Ждём дальше — ' + waitWord(it)); }
    else if (a === 'wclose') { moveTo(it, 'read', {}); SEL = null; T('✔ В «Завершено»'); }
    else if (a === 'read' || a === 'finish') {
      if (it.folder !== 'read') { const ow = thItems(it).flatMap(x => openWaits(x)); if (ow.length) { T('Нельзя завершить — ещё ждём ответа: ' + ow.map(w => whoShort(w)).join(', ') + '. Закрой ожидание («Ответ получен» или «Не жду»)', true); return; } await finishOne(it, a); T('✔ В «Завершено»'); }
      else { addPath(it, '↩ Снова во «Входящих»'); it.is_read = true; SEL = null; await moveTo(it, 'inbox', {}); T('↩ Во «Входящих»'); }
    }
    else if (a === 'fwd' || a === 'fwdp') {
      let part = '';
      if (a === 'fwdp') { const ms = mailSel(); part = ms.inside ? String(ms.text).trim() : ''; if (!part) { T('Сначала выдели в тексте письма часть, которую нужно переслать', true); return; } }
      forwardDlg(it, part);
    }
    else if (a === 'wrem' || a === 'wmore2' || a === 'wdone' || a === 'wdrop') { await waitAct(it, a, b.dataset.w); }
    else if (a === 'pathx') { PATHOPEN = !PATHOPEN; paint(); }
    else if (a === 'orig') openOrig(it.orig.data, it.orig.name || it.file_name || 'письмо.eml');
    else if (a === 'att') {
      const x = (it.atts || []).find(y => y.data === b.dataset.u); if (!x) return;
      const pdf = /pdf/.test(x.type || '') || /\.pdf$/i.test(x.name || '');
      if (pdf && isPC()) { clearTimeout(_attT); if (e.detail > 1) return; _attT = setTimeout(() => pdfInline(it, x), 260); return; } // 1 клик — здесь, 2 клика — на весь экран (dblclick)
      openAtt(x);
    }
    else if (a === 'del') {
      if (!(await mcAsk('Удалить письмо «' + (it.subject || 'без темы') + '» из почты?\nЗаметки удалятся вместе с ним.', 'Удалить', 'Отмена', true))) return;
      ITEMS = ITEMS.filter(i => i.id !== it.id); SEL = null; await delLocal(it.id); push(it, 'del'); badge(); paint(); bc('changed');
    }
  }
  // ── выбор нескольких писем: щелчки, панель, действия ──
  const pis = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'письмо' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'письма' : 'писем');
  function selClear() { MSEL.clear(); MANCH = null; MMODE = false; }
  const rowIds = () => [...document.querySelectorAll('#mail-ov .ml .mi[data-ms]')].map(r => r.dataset.id);
  function selClick(e) { // true — щелчок ушёл в выбор (письмо не открываем)
    const row = e.target.closest('.mi[data-ms]'); if (!row) return false;
    const id = row.dataset.id;
    if (isPC() && e.shiftKey) {
      const ids = rowIds(); if (!MANCH || !ids.includes(MANCH)) MANCH = SEL && ids.includes(SEL) ? SEL : id;
      const a = ids.indexOf(MANCH), b = ids.indexOf(id);
      if (!(e.ctrlKey || e.metaKey)) MSEL.clear();
      ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => MSEL.add(x));
      try { getSelection().removeAllRanges(); } catch (_) {}
      paint(); return true;
    }
    if (e.target.closest('.mck') || (isPC() && (e.ctrlKey || e.metaKey)) || (!isPC() && MMODE)) {
      if (isPC() && !MSEL.size && SEL && SEL !== id && rowIds().includes(SEL)) MSEL.add(SEL); // открытое письмо — первым в выбор
      if (MSEL.has(id)) MSEL.delete(id); else MSEL.add(id);
      MANCH = id; if (!MSEL.size) selClear();
      paint(); return true;
    }
    if (MSEL.size) selClear(); // обычный щелчок — открыть письмо, выбор снять
    return false;
  }
  function selBar() {
    const n = MSEL.size; if (isPC() ? n < 2 : !(MMODE && n >= 1)) return '';
    const rd = FOLDER === 'read';
    return `<div class="mbar"><div class="mbh"><b>Выбрано: ${n}</b><button type="button" class="mbx" data-a="mbk" data-v="x" title="Снять выбор (Esc)">✕ Снять</button></div><div class="mbb">${FOLDER !== 'today' && !rd ? '<button type="button" data-a="mbk" data-v="today">☀ Сегодня</button>' : ''}${!rd ? '<button type="button" data-a="mbk" data-v="later" title="Вернуть во «Входящие» завтра в 9:00">⏰ Позже</button><button type="button" data-a="mbk" data-v="fin">✔ Завершить</button>' : ''}${FOLDER !== 'inbox' && FOLDER !== 'me' ? '<button type="button" data-a="mbk" data-v="in">↩ Во входящие</button>' : ''}</div></div>`;
  }
  async function finishOne(it, a) { // «✔ Завершить»: с 1 января — вся переписка; false — есть открытые ожидания
    const all = thItems(it).filter(x => x.folder !== 'read' && x.folder !== 'sent');
    if (all.some(x => openWaits(x).length)) return false;
    addPath(it, all.length > 1 ? '✔ Переписка завершена' : '✔ Завершено');
    for (const x of all) { x.is_read = true; if (SEL === x.id) SEL = null; await moveTo(x, 'read', {}); }
    if (it.folder !== 'read') { it.is_read = true; await moveTo(it, 'read', {}); }
    return true;
  }
  async function bulk(v, ids) {
    const its = (ids || [...MSEL]).map(id => ITEMS.find(i => i.id === id)).filter(Boolean);
    selClear();
    if (v === 'x' || !its.length) { paint(); return; }
    if (v === 'today') { for (const it of its) await moveTo(it, 'today', { today: todayStr() }); T('☀ В «Сегодня»: ' + pis(its.length)); }
    else if (v === 'later') { const at = laterAt('tom'); for (const it of its) await moveTo(it, 'later', { later: at.toISOString() }); T('⏰ ' + pis(its.length) + ' — вернутся ' + fwhen(at)); }
    else if (v === 'in') { for (const it of its) { if (it.folder === 'read') { addPath(it, '↩ Снова во «Входящих»'); it.is_read = true; } await moveTo(it, 'inbox', {}); } T('↩ Во «Входящих»: ' + pis(its.length)); }
    else if (v === 'fin') {
      let ok = 0, skip = 0;
      for (const it of its) { if (it.folder === 'read') continue; if (await finishOne(it, (it.folder || 'inbox') === 'inbox' ? 'read' : 'finish')) ok++; else skip++; }
      if (!skip) T('✔ В «Завершено»: ' + pis(ok));
      else T((ok ? '✔ В «Завершено»: ' + pis(ok) + '. ' : '') + 'Пропущено ' + pis(skip) + ' — ещё ждём ответа (закрой ожидание в письме)', true);
    }
    paint();
  }
  // телефон: долгое нажатие на письмо — режим выбора
  const inList = e => { const r = e.target && e.target.closest && e.target.closest('#mail-ov .ml .mi[data-ms]'); return r || null; };
  let _lp = null, _lpDone = false, _lpKill = null;
  const lpOff = () => { if (_lp) { clearTimeout(_lp.t); _lp = null; } };
  const lpUp = () => { // отпустили палец после долгого нажатия — следующий щелчок (от этого же нажатия) гасим
    lpOff(); if (!_lpDone) return; _lpDone = false;
    const kill = _lpKill = ev => { ev.stopPropagation(); ev.preventDefault(); unkill(); };
    document.addEventListener('click', kill, true); setTimeout(() => { if (_lpKill === kill) unkill(); }, 400);
  };
  const unkill = () => { if (_lpKill) { document.removeEventListener('click', _lpKill, true); _lpKill = null; } }; // новое нажатие — уже настоящий щелчок
  document.addEventListener('pointerdown', e => {
    lpOff(); unkill(); if (isPC() || e.button > 0) return; const r = inList(e); if (!r) return;
    const id = r.dataset.id;
    _lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { _lp = null; _lpDone = true; MMODE = true; MSEL.add(id); MANCH = id; try { navigator.vibrate && navigator.vibrate(15); } catch (_) {} paint(); }, 500) };
  }, true);
  document.addEventListener('pointermove', e => { if (_lp && Math.hypot(e.clientX - _lp.x, e.clientY - _lp.y) > 10) lpOff(); }, true);
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, lpUp, true));
  document.addEventListener('scroll', lpOff, true);
  document.addEventListener('contextmenu', e => { if (!isPC() && inList(e)) e.preventDefault(); }, true);
  document.addEventListener('mousedown', e => { if (e.shiftKey && isPC() && inList(e)) e.preventDefault(); }, true); // Shift+щелчок не выделяет текст
  // ПК: перетаскивание писем на разделы (свой тип данных — обработчики файлов его не трогают)
  const DROPV = { inbox: 'in', today: 'today', later: 'later', read: 'fin' };
  const dropOk = f => !!DROPV[f] && f !== FOLDER && !(FOLDER === 'me' && f === 'inbox') && !(FOLDER === 'read' && f !== 'inbox');
  function dragEnd() { MDRAG = null; const ov = document.getElementById('mail-ov'); if (ov) { ov.classList.remove('mdrag'); ov.querySelectorAll('.mf .mdt,.mf .mdov').forEach(b => b.classList.remove('mdt', 'mdov')); } }
  document.addEventListener('dragstart', e => {
    const r = inList(e); if (!r || !isPC()) return;
    const id = r.dataset.id, ids = MSEL.has(id) ? rowIds().filter(x => MSEL.has(x)) : [id]; MDRAG = ids;
    try { e.dataTransfer.setData('application/x-mc-mail', JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'move'; } catch (_) {}
    if (ids.length > 1) { const g = document.createElement('div'); g.className = 'mc-mdg'; g.textContent = '✉️ ' + pis(ids.length); document.body.appendChild(g); try { e.dataTransfer.setDragImage(g, 14, 14); } catch (_) {} setTimeout(() => g.remove(), 0); }
    const ov = document.getElementById('mail-ov'); ov.classList.add('mdrag');
    ov.querySelectorAll('.mf button[data-f]').forEach(b => b.classList.toggle('mdt', dropOk(b.dataset.f)));
  });
  const dropBtn = e => MDRAG && e.target && e.target.closest ? e.target.closest('#mail-ov .mf button.mdt') : null;
  document.addEventListener('dragover', e => {
    if (!MDRAG) return; const b = dropBtn(e);
    document.querySelectorAll('#mail-ov .mf .mdov').forEach(x => { if (x !== b) x.classList.remove('mdov'); });
    if (!b) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; b.classList.add('mdov');
  });
  document.addEventListener('drop', e => { const b = dropBtn(e); if (!b) return; e.preventDefault(); e.stopPropagation(); const ids = MDRAG, v = DROPV[b.dataset.f]; dragEnd(); bulk(v, ids); });
  document.addEventListener('dragend', () => { if (MDRAG) dragEnd(); });
  async function openAtt(a) {
    if (!a) return;
    const b = typeof mcLocalBlob === 'function' ? await mcLocalBlob(a.data) : null;
    if (!b) {
      if (typeof window.mcFileAsk === 'function' && await mcAsk('Файл «' + a.name + '» хранится на «' + (a.devName || 'другом устройстве') + '».\nЗапросить его оттуда?', 'Запросить', 'Отмена')) window.mcFileAsk({ url: a.data, name: a.name, size: a.size, type: a.type });
      return;
    }
    const blob = b.type ? b : new Blob([b], { type: a.type || '' });
    if (/pdf/.test(a.type) || /\.pdf$/i.test(a.name)) { if (typeof window.mcPdfView === 'function') return window.mcPdfView(blob, a.name); }
    if (/^(image|video)\//.test(a.type) && typeof window.openMediaViewer === 'function') {
      const ims = (ITEMS.find(i => i.id === SEL)?.atts || []).filter(x => /^(image|video)\//.test(x.type) && (SHOWINL || !x.inline));
      const tiles = []; for (const x of ims) { const bb = x === a ? blob : await mcLocalBlob(x.data); if (bb) tiles.push({ data: URL.createObjectURL(bb), vid: /^video/.test(x.type), name: x.name, _a: x }); }
      const k = Math.max(0, tiles.findIndex(t => t._a === a)); return window.openMediaViewer(tiles, k);
    }
    openOrig(a.data, a.name);
  }

  // ── шаг 3: «Сегодня / Позже / Жду ответа», устный ответ, напоминания ──
  const DAYN = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const DAYA = ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'];
  const DAYF = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const todayStr = () => new Date().toLocaleDateString('sv-SE');
  const daysSince = iso => Math.max(1, Math.floor((Date.now() - Date.parse(iso || 0)) / 864e5));
  function nextAt(days, h) { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; }
  function laterAt(v) {
    if (v === '3h') return new Date(Date.now() + 3 * 3600e3);
    if (v === 'tom') return nextAt(1, 9);
    const d = new Date(); d.setHours(9, 0, 0, 0); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return d; // ближайшее воскресенье 9:00
  }
  function fwhen(x) {
    const d = x instanceof Date ? x : new Date(x); if (isNaN(d)) return '';
    const t = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const td = new Date(); const tm = new Date(); tm.setDate(tm.getDate() + 1);
    if (d.toDateString() === td.toDateString()) return 'сегодня ' + t;
    if (d.toDateString() === tm.toDateString()) return 'завтра ' + t;
    return DAYN[d.getDay()] + ', ' + d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + ' ' + t;
  }
  const weekMode = () => (SET.wait || {}).mode === 'week';
  function lastOcc(now) { // последний назначенный день сводки (день недели + время), не позже now
    const w = SET.wait || {}, day = w.day ?? 1, [hh, mm] = String(w.time || '09:00').split(':').map(Number);
    const d = new Date(now); d.setHours(hh || 0, mm || 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7));
    if (d.getTime() > now) d.setDate(d.getDate() - 7);
    return d.getTime();
  }
  function summaryList() {
    if (!weekMode()) return [];
    const now = Date.now(), occ = lastOcc(now), w = SET.wait || {};
    if (w.from && Date.parse(w.from) > occ) return []; // сводка — только с первого назначенного дня после включения
    let seen = {}; try { seen = JSON.parse(localStorage.getItem('mc_mail_sum') || '{}') || {}; } catch (_) {}
    if (seen.hide && seen.occ === occ) return [];
    const fwOk = i => openWaits(i).some(w => !w.until && Date.parse(w.since) <= occ - 2 * 864e5 && !(w.skip && w.skip >= occ));
    return ITEMS.filter(i => i.folder === 'wait' && i.flow && !(i.flow.promise && !i.flow.promise.done) && ((i.flow.wait && !i.flow.wait.until
      && Date.parse(i.flow.wait.since) <= occ - 2 * 864e5
      && !(i.flow.wait.skip && i.flow.wait.skip >= occ)) || fwOk(i)));
  }
  const waitDefault = () => weekMode() ? null : new Date(Date.now() + 2 * 864e5).toISOString();
  function waitWord(it) { const w = it.flow && it.flow.wait; return w && w.until ? 'напомню ' + fwhen(w.until) : weekMode() ? 'в сводке ' + DAYA[(SET.wait || {}).day ?? 1] + ' в ' + ((SET.wait || {}).time || '09:00') : 'без срока'; }
  function waitAddr(it) { const me = myAddrs(); const f = low(it.from_addr); if (f && !me.has(f)) return it.from_addr; const x = [...(it.to_list || []), ...(it.cc_list || [])].find(p => p && p.address && !me.has(low(p.address))); return x ? x.address : (it.from_addr || ''); }
  function waitWho(it) { const a = waitAddr(it); if (low(a) === low(it.from_addr)) return fromOf(it); const x = [...(it.to_list || []), ...(it.cc_list || [])].find(p => p && low(p.address) === low(a)); return (x && (x.name || x.address)) || a || fromOf(it); }
  // ── 1 января (П7): обратная связь с Outlook через мост 1.3 — задание kind:'sync' (прочитано, категория, флажок, папка «Завершено») ──
  const OLCAT = { today: 'Сегодня', later: 'Позже', wait: 'Жду ответа', attn: 'Жду ответа', read: 'Завершено', inbox: '' };
  async function olSync(it, ops) {
    try {
      if (!it || !it.message_id || /^new:/.test(it.msg_key || '') || !useBridge()) return false;
      const out = await DIR.getDirectoryHandle('На отправку', { create: true });
      const job = { id: uid(), kind: 'sync', at: new Date().toISOString(), mid: it.message_id, ops };
      await wrFile(out, job.id + '.json', JSON.stringify(job)); return true;
    } catch (e) { console.log('[mail ol-sync]', e && e.message); return false; }
  }
  function olRead(it) { if (!it || (it.flow && it.flow.olRead)) return; if (it.message_id && useBridge()) { olSync(it, { read: true }); it.flow = it.flow || {}; it.flow.olRead = 1; } }
  function olFolder(it, from, to) {
    if (from === to || to === 'sent' || !(to in OLCAT)) return;
    const f = it.flow || {}, ops = { read: true, cat: OLCAT[to] };
    if (to === 'later' && f.later) ops.flag = typeof f.later === 'string' ? f.later : new Date(f.later).toISOString();
    else if (to === 'wait' && f.wait) ops.flag = f.wait.until || new Date(Date.now() + 2 * 864e5).toISOString();
    else if (to === 'read') { ops.flag = 'done'; ops.move = 'done'; }
    else if (to === 'inbox' || to === 'today') { ops.flag = 'clear'; if (from === 'read') ops.move = 'inbox'; }
    olSync(it, ops);
  }
  function moveTo(it, folder, patch) {
    const _from = it.folder || 'inbox'; Promise.resolve().then(() => olFolder(it, _from, folder));
    const f = { ...(it.flow || {}), ...patch };
    if (folder !== 'inbox' || !patch.tag) delete f.tag;
    if (folder !== 'today') delete f.today;
    if (folder !== 'later') delete f.later;
    if (folder === 'inbox' || folder === 'read' || folder === 'today' || folder === 'later') { delete f.wait; delete f.promise; delete f.answer_id; }
    if (folder !== 'inbox') { MENU = null; }
    it.folder = folder; it.flow = Object.keys(f).length ? f : null;
    if (folder !== 'inbox') it.is_read = true;
    return save(it);
  }
  async function waitSet(it, until) {
    const old = it.flow && it.flow.wait;
    const w = { since: (old && old.since) || new Date().toISOString() }; if (until) w.until = until;
    const keepP = it.flow && it.flow.promise && !it.flow.promise.done ? it.flow.promise : null;
    addPath(it, '⏳ Жду ответа' + (until ? ' до ' + fwhen(until) : '')); // 31.12: шаги ожидания видны в пути письма
    await moveTo(it, 'wait', { wait: w }); if (keepP) { it.flow.promise = keepP; await save(it); }
  }
  async function waitMore(it) { // «Ещё подождать»: по сроку — ещё 2 дня; в режиме «раз в неделю» — до следующей сводки
    const w = { ...((it.flow && it.flow.wait) || { since: new Date().toISOString() }) };
    delete w.until; if (weekMode()) w.skip = lastOcc(Date.now()); else w.until = new Date(Date.now() + 2 * 864e5).toISOString();
    if (SEL === it.id && FOLDER === 'inbox') SEL = null;
    await moveTo(it, 'wait', { wait: w });
  }
  function flowTag(i) {
    const f = i.flow || {};
    if (i.folder === 'attn') return '⚠ напоминаний без ответа: ' + Math.max(...[0, ...((f.waits || []).filter(w => !w.done).map(w => w.n || 0)), (f.wait && f.wait.n) || 0]);
    if (i.folder === 'wait' && openWaits(i).length && !(f.wait || (f.promise && !f.promise.done))) return 'ждём: ' + openWaits(i).map(w => whoShort(w)).join(', ');
    if ((i.folder || 'inbox') === 'inbox' && f.tag === 'allans') return '↩ все ответы пришли';
    if ((i.folder || 'inbox') === 'inbox' && f.tag === 'noanswer' && !f.wait && openWaits(i).length) return '⌛ нет ответа: ' + openWaits(i).filter(w => w.flag).map(w => whoShort(w)).join(', ');
    if (i.folder === 'today') return f.today && f.today < todayStr() ? 'со вчера' : '';
    if (i.folder === 'later') return f.later ? 'до ' + fwhen(f.later) : '';
    if (i.folder === 'wait') { if (f.promise && !f.promise.done) return '📞 до ' + fwhen(f.promise.at); if (f.wait && f.wait.until) return 'ждём до ' + fwhen(f.wait.until); return f.wait ? 'ждём ' + daysSince(f.wait.since) + ' дн.' : ''; }
    if ((i.folder || 'inbox') === 'inbox' && f.tag === 'cont') return '↩ продолжение завершённой переписки';
    if ((i.folder || 'inbox') === 'inbox' && f.tag) return { returned: '⏰ вернулось', answered: '↩ пришёл ответ', noanswer: '⌛ нет ответа ' + (f.wait ? daysSince(f.wait.since) + ' дн.' : ''), promise: '📞 обещали ответить' }[f.tag] || '';
    return '';
  }
  function flowHTML(it) {
    const f = it.flow || {}, inSum = summaryList().includes(it);
    const btn3 = `<div class="mbt"><button type="button" data-a="remind">🔔 Напомнить</button><button type="button" data-a="wmore">⏳ Ещё подождать</button><button type="button" data-a="wclose">✓ Закрыть</button></div>`;
    if (it.folder === 'today') return f.today && f.today < todayStr() ? `<div class="mfl">☀ В «Сегодня» со вчера <div class="mbt"><button type="button" data-a="tclear">Снять пометку — во «Входящие»</button></div></div>` : `<div class="mfl">☀ Занимаюсь сегодня</div>`;
    if (it.folder === 'later') return `<div class="mfl">⏰ Вернётся во «Входящие» ${e2(fwhen(f.later))} <div class="mbt"><button type="button" data-a="fback">Вернуть сейчас</button></div></div>`;
    if (it.folder === 'wait' && !f.wait && !(f.promise && !f.promise.done)) return inSum ? `<div class="mfl y">В сегодняшней сводке «Без ответа» — см. «Жду ответа от» ниже</div>` : '';
    if (it.folder === 'wait') {
      const p = f.promise && !f.promise.done ? `<div style="margin-top:4px" dir="auto">📞 ${e2(f.promise.text)} · напомню ${e2(fwhen(f.promise.at))}</div>` : '';
      return `<div class="mfl ${inSum ? 'y' : ''}">⏳ Жду ответа${f.wait ? ' с ' + e2(fwhen(f.wait.since)) + ' (' + daysSince(f.wait.since) + ' дн.)' : ''} · ${e2(p ? 'по устному ответу' : waitWord(it))}${p}${inSum ? '<div style="margin-top:6px">В сегодняшней сводке «Без ответа».</div>' + btn3 : ''}</div>`;
    }
    if (it.folder === 'attn') return `<div class="mfl y">⚠ Требует внимания: напоминания остались без ответа. Напоминаю каждый день, пока письмо здесь.</div>`;
    if ((it.folder || 'inbox') === 'inbox' && f.tag === 'allans') return `<div class="mfl y">↩ Все ответы пришли — можно отвечать на главное письмо</div>`;
    if ((it.folder || 'inbox') === 'inbox' && f.tag === 'noanswer' && !f.wait) return `<div class="mfl y">⌛ Нет ответа — см. «Жду ответа от» ниже</div>`;
    if ((it.folder || 'inbox') === 'inbox' && f.tag) {
      if (f.tag === 'returned') return `<div class="mfl y">⏰ Вернулось из «Позже»</div>`;
      if (f.tag === 'answered' && replyBanner(it)) return ''; // 31.12: ответ уже показан золотой полосой
      if (f.tag === 'answered') { const has = f.answer_id && ITEMS.some(i => i.id === f.answer_id); return `<div class="mfl y">↩ Пришёл ответ${has ? ` · <span data-a="ropen" data-r="${e2(f.answer_id)}" style="color:var(--accent);cursor:pointer;text-decoration:underline">открыть ответ</span>` : ''}</div>`; }
      if (f.tag === 'noanswer') return `<div class="mfl y">⌛ Нет ответа${f.wait ? ' ' + daysSince(f.wait.since) + ' дн.' : ''} от ${e2(waitWho(it))}${btn3}</div>`;
      if (f.tag === 'promise') return `<div class="mfl y" dir="auto">📞 Обещали ответить: ${e2((f.promise && f.promise.text) || '')}${btn3}</div>`;
    }
    return '';
  }
  function menuHTML(it, k) { // 1 января: содержимое выпадающего меню под кнопкой
    k = k || MENU;
    if (k === 'reply') { const me = myAddrs(), oth = [...(it.to_list || []), ...(it.cc_list || [])].filter(p => p && p.address && !me.has(low(p.address)) && low(p.address) !== low(it.from_addr)); return `<button type="button" data-a="rone">↩ Ответить ${e2(short(fromOf(it)))}</button>${oth.length ? `<button type="button" data-a="rall">↩↩ Ответить всем <span class="mt">+${oth.length}</span></button>` : ''}<button type="button" data-a="reply">👥 Выбрать получателей…</button>`; }
    if (k === 'fwd') return `<button type="button" data-a="fwd">➡ Всё письмо</button><button type="button" data-a="fwdp" title="Выдели в тексте часть письма и нажми">✂ Только выделенную часть</button>`;
    if (k === 'later') return `<div class="mph">Вернуть во «Входящие»:</div><button type="button" data-a="lat" data-v="3h">через 3 часа</button><button type="button" data-a="lat" data-v="tom">завтра 9:00</button><button type="button" data-a="lat" data-v="sun">в воскресенье 9:00</button><button type="button" data-a="lat" data-v="pick">Выбрать…</button>`;
    if (k === 'wait') return `<div class="mph">Ждать ответа и напомнить:</div>${weekMode() ? `<button type="button" data-a="wt" data-v="sum">в сводке (${e2(DAYN[(SET.wait || {}).day ?? 1])} ${e2((SET.wait || {}).time || '09:00')})</button>` : ''}<button type="button" data-a="wt" data-v="2d">через 2 дня</button><button type="button" data-a="wt" data-v="7d">через неделю</button><button type="button" data-a="wt" data-v="pick">Выбрать…</button>`;
    if (k === 'more') return `<button type="button" data-a="note">＋ Заметка</button><button type="button" data-a="tocard" title="Выделенный текст, заметку или тему письма — записью в карточку">🗂 В карточку</button><button type="button" data-a="pin" title="Выдели в тексте письма своё имя и нажми — письма с ним будут помечены «👤 вам»">📌 Это я</button><button type="button" data-a="newto" title="Новое письмо всем участникам этой переписки — без старой цепочки">✉ Письмо этим людям</button>${it.orig ? '<button type="button" data-a="orig">⬇ Оригинал письма</button>' : ''}<button type="button" data-a="del" class="del">🗑 Удалить</button>`;
    return '';
  }
  // окно выбора даты и времени (+ текст для устного ответа); z-index:2000 строкой — «назад»/Esc нажимают «Отмена»
  function pickWhen(o) {
    return new Promise(res => {
      const pad = n => String(n).padStart(2, '0'), d0 = o.at || nextAt(1, 9);
      const w = document.createElement('div');
      w.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px');
      w.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:14px;padding:16px;width:100%;max-width:380px;color:var(--t1);font-size:14px">
        <div style="font-weight:700;font-size:16px;margin-bottom:10px">${e2(o.title)}</div>
        ${o.text ? '<div style="margin-bottom:4px;font-size:13px;color:var(--t2)">Что сказали?</div><textarea id="mpw-t" rows="2" dir="auto" placeholder="Например: Давид ответит через 2 дня" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;resize:vertical"></textarea>' : ''}
        <div style="margin:8px 0 4px;font-size:13px;color:var(--t2)">${o.text ? 'Напомнить' : 'Когда'}</div>
        <div style="display:flex;gap:8px"><input type="date" id="mpw-d" value="${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit"><input type="time" id="mpw-h" value="${pad(d0.getHours())}:${pad(d0.getMinutes())}" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit"></div>
        <div id="mpw-e" aria-live="polite" style="color:var(--red);font-size:13px;min-height:18px;margin-top:6px"></div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><button type="button" id="mpw-n" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px 14px;cursor:pointer;font-family:inherit">Отмена</button><button type="button" id="mpw-y" style="background:var(--accent);border:none;color:#141414;border-radius:8px;padding:8px 14px;cursor:pointer;font-weight:700;font-family:inherit">Готово</button></div></div>`;
      document.body.appendChild(w);
      const done = v => { w.remove(); res(v); };
      w.querySelector('#mpw-n').onclick = () => done(null);
      w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); w.querySelector('#mpw-y').click(); } });
      w.addEventListener('click', e => { if (e.target === w) done(null); });
      w.querySelector('#mpw-y').onclick = () => {
        const err = w.querySelector('#mpw-e'), t = o.text ? w.querySelector('#mpw-t').value.trim() : '';
        const dv = w.querySelector('#mpw-d').value, hv = w.querySelector('#mpw-h').value || '09:00';
        if (o.text && !t) { err.textContent = 'Напиши, что сказали'; w.querySelector('#mpw-t').focus(); return; }
        const at = new Date(dv + 'T' + hv);
        if (!dv || isNaN(at)) { err.textContent = 'Выбери дату'; return; }
        if (at.getTime() <= Date.now()) { err.textContent = 'Это время уже прошло — выбери позже'; return; }
        done({ at, text: t.slice(0, 500) });
      };
      w.querySelectorAll('input,textarea').forEach(x => x.addEventListener('input', () => { w.querySelector('#mpw-e').textContent = ''; }));
      setTimeout(() => (w.querySelector('#mpw-t') || w.querySelector('#mpw-d')).focus(), 50);
    });
  }
  // часы почты: раз в минуту, при возврате в приложение и после загрузки из облака
  async function flowTick() {
    const now = Date.now(), ch = [];
    for (const it of ITEMS) {
      const f = it.flow; if (!f) continue;
      if (it.folder === 'later' && f.later && Date.parse(f.later) <= now) { it.folder = 'inbox'; it.is_read = false; delete f.later; f.tag = 'returned'; ch.push(it); }
      else if (it.folder === 'wait') {
        const p = f.promise && !f.promise.done ? f.promise : null;
        if (p && Date.parse(p.at) <= now) { p.done = true; it.folder = 'inbox'; it.is_read = false; f.tag = 'promise'; ch.push(it); }
        else if (!p && f.wait && f.wait.until && Date.parse(f.wait.until) <= now) { it.folder = 'inbox'; it.is_read = false; f.tag = 'noanswer'; ch.push(it); }
      }
      if (it.folder !== 'read' && !(f.promise && !f.promise.done)) { // шаг 5: срок ожидания ответа на пересылку
        const due = (f.waits || []).filter(w => !w.done && !w.flag && w.until && Date.parse(w.until) <= now);
        if (due.length) { due.forEach(w => { w.flag = true; }); if (it.folder !== 'attn') { it.folder = 'inbox'; it.is_read = false; if (!f.tag) f.tag = 'noanswer'; } if (!ch.includes(it)) ch.push(it); }
      }
    }
    for (const it of ch) { it.updated_at = new Date().toISOString(); await putLocal(it); push(it, 'upd'); }
    badge(); if (ch.length) { bc('changed'); if (isOpen()) paint(); }
  }
  window.mcMailTick = flowTick;

  // ── шаг 4: письмо → карточка ──
  const spIcon = sp => !sp ? '🗂️' : sp.type === 'personal' ? '👤' : (sp.type === 'family' || sp.type === 'group') ? '👨‍👩‍👧' : '🗂️';
  const memberName = () => localStorage.getItem('mc_current_member') || (typeof currentUser !== 'undefined' && currentUser && currentUser.display_name) || '';
  const nowS = () => (typeof nowStr === 'function' ? nowStr() : new Date().toLocaleString('ru-RU'));
  function linksHTML(it) {
    const L = (it.flow && it.flow.links) || []; if (!L.length) return '';
    return `<div style="margin-top:8px">${L.map((l, k) => `<span class="mlk ${l.done ? 'ok' : ''}" data-a="lnk" data-k="${k}" title="Открыть карточку"><span dir="auto">${l.done ? '✓' : '🗂'} ${e2(l.title || 'карточка')}</span><span class="mt" dir="auto">· ${e2(l.spaceName || '')}</span></span>`).join('')}</div>`;
  }
  async function openLinkedCard(spaceId, cardId, entryId) {
    if (!isPC()) closeBox();
    try {
      if (!(document.body.classList.contains('in-cabinet') && typeof currentSpaceId !== 'undefined' && currentSpaceId === spaceId) && typeof setCurrentSpace === 'function') await setCurrentSpace(spaceId, true);
      setTimeout(() => { if (typeof openView === 'function') openView(cardId); }, 300);
      if (entryId) setTimeout(() => { const el = document.querySelector('#view-ov .swipe-content[data-entryid="' + String(entryId).replace(/"/g, '') + '"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.style.background = 'rgba(232,197,106,.28)'; el.style.borderRadius = '6px'; setTimeout(() => { el.style.background = 'transparent'; }, 3000); } }, 900);
    } catch (e) { T('Не удалось открыть карточку', true); }
  }
  // запись в карточке → письмо (только у владельца письма)
  window.mcMailOpenFrom = id => { const it = ITEMS.find(i => i.id === id); if (!it) { T('Письма нет в почте на этом устройстве — возможно, его удалили', true); return; } openBox(id); };
  // состояние связей: выполнены ли записи (карточки текущего кабинета — сразу, остальные — из облака)
  async function refreshLinks(it) {
    const L = (it.flow && it.flow.links) || []; if (!L.length) return;
    let ch = false; const far = [];
    for (const l of L) {
      const c = typeof cards !== 'undefined' ? cards.find(x => x.id === l.card) : null;
      if (c) { const e = (c.entries || []).find(x => x.id === l.entry); const d = !!(e && e.done); if (d !== !!l.done || (c.title && c.title !== l.title)) { l.done = d; l.title = c.title || l.title; ch = true; } }
      else far.push(l);
    }
    if (far.length && navigator.onLine && typeof sb !== 'undefined') {
      try {
        const { data } = await sb.from('cards').select('id,title,entries').in('id', [...new Set(far.map(l => l.card))]);
        for (const l of far) { const c = (data || []).find(x => x.id === l.card); if (!c) continue; const e = (c.entries || []).find(x => x.id === l.entry); const d = !!(e && e.done); if (d !== !!l.done || (c.title && c.title !== l.title)) { l.done = d; l.title = c.title || l.title; ch = true; } }
      } catch (e) {}
    }
    if (ch) { await save(it); }
  }
  async function spaceCards(spaceId) {
    if (typeof currentSpaceId !== 'undefined' && spaceId === currentSpaceId && typeof cards !== 'undefined') return cards.filter(c => c.status !== 'done' && c.status !== 'archived');
    try { const { data, error } = await sb.from('cards').select('id,title,category,status,created_at,chatParticipants,created_by').eq('space_id', spaceId).neq('status', 'done'); if (!error) return (data || []).filter(c => c.status !== 'archived'); } catch (e) {}
    try { if (typeof local !== 'undefined') return (await local.getAll('cards')).filter(c => c.space_id === spaceId && c.status !== 'done' && c.status !== 'archived'); } catch (e) {}
    return [];
  }
  async function spaceCats(spaceId) {
    if (typeof currentSpaceId !== 'undefined' && spaceId === currentSpaceId && Array.isArray(typeof cats !== 'undefined' ? cats : null)) return cats.map(c => c.name);
    try { const { data } = await sb.from('categories').select('name').eq('space_id', spaceId); return (data || []).map(c => c.name); } catch (e) { return []; }
  }
  function toCard(it, selText) {
    const notes = (it.notes || []).filter(n => n.text);
    const atts = (it.atts || []).filter(a => !a.inline);
    const prom = it.flow && it.flow.promise && !it.flow.promise.done ? it.flow.promise.at : (it.flow && it.flow.wait && it.flow.wait.until) || '';
    const dl0 = prom ? new Date(prom).toLocaleDateString('sv-SE') : '';
    const SP = (typeof spaces !== 'undefined' ? spaces : []).filter(x => x && x.status !== 'closed');
    SP.sort((a, b) => (a.type === 'personal' ? 0 : 1) - (b.type === 'personal' ? 0 : 1));
    const st = { what: selText ? 'sel' : notes.length ? 'n0' : 'subj', space: null, cardsList: [], card: null, newCat: null, files: new Set(atts.map(a => a.data)), asg: null, asked: false };
    const isGrp = () => !!st.space && (st.space.type === 'family' || st.space.type === 'group');
    function pool() { // кому можно назначить: в чате — его участникам (и создателю), иначе — всем участникам кабинета
      const all = ((st.space && st.space.members) || []).map(m => m.name).filter(Boolean);
      const c = st.card && st.card !== '__new' ? st.cardsList.find(x => x.id === st.card) : null;
      if (!c || !Array.isArray(c.chatParticipants) || !c.chatParticipants.length) return all;
      const part = c.chatParticipants.map(low);
      return all.filter(n => part.includes(low(n)) || (c.created_by && low(n) === low(c.created_by)));
    }
    const textOf = w => w === 'sel' ? selText : w === 'subj' ? (it.subject || '') : w[0] === 'n' ? String((notes[+w.slice(1)] || {}).text || '').replace(/^📞\s*/, '') : '';
    const w = document.createElement('div');
    w.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px');
    const B = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:9px 12px;font-size:14px;cursor:pointer;text-align:start;font-family:inherit';
    w.innerHTML = `<div id="m2c" style="background:var(--s1);border:1px solid var(--b1);border-radius:14px;padding:16px;width:100%;max-width:440px;max-height:88vh;overflow-y:auto;color:var(--t1);font-size:14px;box-sizing:border-box">
      <div style="font-weight:700;font-size:16px;margin-bottom:2px">🗂 Из письма в карточку</div>
      <div class="mt" dir="auto" style="font-size:12px;color:var(--t3);margin-bottom:10px">${e2(fromOf(it))} · ${e2(it.subject || '(без темы)')}</div>
      <div style="font-size:13px;color:var(--t2);margin-bottom:6px">Что перенести</div>
      <div id="m2c-w" style="display:flex;flex-wrap:wrap;gap:6px"></div>
      <textarea id="m2c-t" rows="3" dir="auto" style="width:100%;box-sizing:border-box;margin:8px 0 10px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;resize:vertical"></textarea>
      <div style="font-size:13px;color:var(--t2);margin-bottom:6px">Кабинет</div>
      <div id="m2c-s" style="display:flex;flex-direction:column;gap:6px">${SP.length ? SP.map((x, k) => `<button type="button" data-s="${k}" style="${B}">${spIcon(x)} ${e2(x.name || 'Кабинет')}</button>`).join('') : '<div style="color:var(--t3);font-size:13px">Кабинетов нет</div>'}</div>
      <div id="m2c-cw" style="display:none;margin-top:12px">
        <div style="font-size:13px;color:var(--t2);margin-bottom:6px">Карточка</div>
        <input id="m2c-q" type="search" dir="auto" placeholder="Поиск по названию…" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;margin-bottom:6px">
        <div id="m2c-c" style="display:flex;flex-direction:column;gap:6px"></div>
      </div>
      <div id="m2c-nw" style="display:none;margin-top:12px"></div>
      <div id="m2c-as" style="display:none;margin-top:12px"></div>
      <div style="font-size:13px;color:var(--t2);margin:12px 0 6px">⏰ Срок записи (необязательно)</div>
      <div style="display:flex;gap:8px"><input type="date" id="m2c-d" value="${e2(dl0)}" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit"><button type="button" id="m2c-dx" title="Без срока" style="${B};padding:8px 11px">✕</button></div>
      ${atts.length ? `<label style="display:flex;gap:8px;align-items:center;margin:12px 0 6px;font-size:13px;cursor:pointer"><input type="checkbox" id="m2c-fa"> Файлы письма</label><div id="m2c-f" style="display:flex;flex-wrap:wrap;gap:6px"></div>` : ''}
      <div id="m2c-e" aria-live="polite" style="color:var(--red);font-size:13px;min-height:18px;margin-top:8px"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px"><button type="button" id="m2c-n" style="${B}">Отмена</button><button type="button" id="m2c-y" style="background:var(--accent);border:none;color:#141414;border-radius:var(--rsm);padding:9px 14px;cursor:pointer;font-weight:700;font-family:inherit;font-size:14px">Добавить запись</button></div></div>`;
    document.body.appendChild(w);
    const $ = id => w.querySelector('#' + id), err = m => { $('m2c-e').textContent = m || ''; };
    const chip = (on, html, attr) => `<button type="button" ${attr} style="font-size:12px;padding:5px 10px;border-radius:14px;cursor:pointer;font-family:inherit;border:1px solid ${on ? 'var(--accent)' : 'var(--b1)'};background:${on ? 'rgba(232,197,106,.18)' : 'var(--s2)'};color:${on ? 'var(--accent)' : 'var(--t2)'};max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${html}</button>`;
    function paintW() {
      $('m2c-w').innerHTML = (selText ? chip(st.what === 'sel', 'Выделенный текст', 'data-w="sel"') : '') + notes.map((n, k) => chip(st.what === 'n' + k, 'Заметка' + (notes.length > 1 ? ' ' + (k + 1) : '') + ': ' + e2(String(n.text).slice(0, 24)), `data-w="n${k}" dir="auto"`)).join('') + chip(st.what === 'subj', 'Тема письма', 'data-w="subj"');
    }
    function paintF() {
      if (!atts.length) return;
      $('m2c-fa').checked = st.files.size === atts.length; $('m2c-fa').indeterminate = st.files.size > 0 && st.files.size < atts.length;
      $('m2c-f').innerHTML = atts.map(a => chip(st.files.has(a.data), (st.files.has(a.data) ? '✓ ' : '') + e2(a.name), `data-f="${e2(a.data)}" dir="auto" title="Нажми, чтобы выбрать или убрать только этот файл"`)).join('');
    }
    function paintC() {
      const q = low($('m2c-q').value);
      const list = st.cardsList.filter(c => !q || low(c.title).includes(q)).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, q ? 30 : 8);
      const nt = $('m2c-q').value.trim() || it.subject || 'Новая карточка';
      $('m2c-c').innerHTML = list.map(c => `<button type="button" data-c="${e2(c.id)}" style="${B};${st.card === c.id ? 'border-color:var(--accent);color:var(--accent)' : ''}" dir="auto">${e2(c.title || '(без названия)')}${c.category ? ` <span style="font-size:11px;color:var(--t3)">· ${e2(c.category)}</span>` : ''}</button>`).join('')
        + (list.length ? '' : `<div style="font-size:13px;color:var(--t3)">${q ? 'Не нашлось' : 'В этом кабинете нет открытых карточек'}</div>`)
        + `<button type="button" data-c="__new" style="${B};border-style:dashed;color:var(--accent);${st.card === '__new' ? 'border-color:var(--accent)' : ''}" dir="auto">＋ Новая карточка «${e2(nt.slice(0, 60))}»</button>`;
    }
    async function paintNew() {
      const box = $('m2c-nw');
      if (st.card !== '__new') { box.style.display = 'none'; box.innerHTML = ''; return; }
      box.style.display = 'block'; box.innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка рубрик…</div>';
      const cs = await spaceCats(st.space.id);
      if (st.card !== '__new') return;
      st.newCat = st.newCat && cs.includes(st.newCat) ? st.newCat : (cs[0] || null);
      box.innerHTML = `<div style="font-size:13px;color:var(--t2);margin-bottom:6px">Название новой карточки</div><input id="m2c-nt" dir="auto" value="${e2(($('m2c-q').value.trim() || it.subject || '').slice(0, 120))}" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;margin-bottom:8px"><div style="font-size:13px;color:var(--t2);margin-bottom:6px">Рубрика</div><div id="m2c-k" style="display:flex;flex-wrap:wrap;gap:6px">${cs.length ? cs.map(c => chip(st.newCat === c, e2(c), `data-k="${e2(c)}" dir="auto"`)).join('') : '<span style="font-size:13px;color:var(--t3)">В кабинете нет рубрик — карточка будет без рубрики</span>'}</div>`;
    }
    function paintA() { // «Назначить» — как при переносе записей
      const box = $('m2c-as');
      if (!isGrp() || !st.card) { box.style.display = 'none'; box.innerHTML = ''; return; }
      const P = pool(); if (st.asg && st.asg.names) st.asg.names = st.asg.names.filter(n => P.includes(n));
      const on = v => v === '' ? (!st.asg || st.asg.mode === 'none') : v === 'all' ? !!st.asg && st.asg.mode === 'all' : !!st.asg && st.asg.mode === 'names' && st.asg.names.includes(v);
      const av = n => typeof mcAvatar === 'function' ? mcAvatar({ name: n, spaceId: st.space.id, size: 15, style: 'margin-right:4px' }) : '';
      box.style.display = 'block';
      box.innerHTML = `<div style="font-size:13px;color:var(--t2);margin-bottom:6px">Назначить${st.card !== '__new' ? ' (участники этого чата)' : ''}</div><div style="display:flex;flex-wrap:wrap;gap:6px">${chip(on(''), '👤 Никому', 'data-a2=""')}${chip(on('all'), '👥 Все', 'data-a2="all"')}${P.map(n => chip(on(n), av(n) + e2(typeof aliasedName === 'function' ? aliasedName(n) : n), `data-a2="${e2(n)}" dir="auto"`)).join('')}</div>`;
    }
    paintW(); $('m2c-t').value = textOf(st.what); paintF();
    const done = () => w.remove();
    $('m2c-n').onclick = done;
    w.addEventListener('click', e => { if (e.target === w) done(); });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    $('m2c-dx').onclick = () => { $('m2c-d').value = ''; };
    $('m2c-q').addEventListener('input', () => { paintC(); });
    w.querySelectorAll('textarea,input').forEach(x => x.addEventListener('input', () => err('')));
    if (atts.length) $('m2c-fa').onchange = () => { st.files = $('m2c-fa').checked ? new Set(atts.map(a => a.data)) : new Set(); paintF(); };
    w.addEventListener('click', async e => {
      const ww = e.target.closest('[data-w]'); if (ww) { st.what = ww.dataset.w; $('m2c-t').value = textOf(st.what); paintW(); err(''); return; }
      const ff = e.target.closest('[data-f]'); if (ff) { const u = ff.dataset.f; st.files.has(u) ? st.files.delete(u) : st.files.add(u); paintF(); return; }
      const kk = e.target.closest('[data-k]'); if (kk) { st.newCat = kk.dataset.k; paintNew(); return; }
      const aa = e.target.closest('[data-a2]');
      if (aa) {
        const v = aa.dataset.a2; st.asked = true;
        if (v === '') st.asg = { mode: 'none', names: [] };
        else if (v === 'all') st.asg = { mode: 'all', names: [] };
        else { const ns = st.asg && st.asg.mode === 'names' ? [...st.asg.names] : []; const k = ns.indexOf(v); k >= 0 ? ns.splice(k, 1) : ns.push(v); st.asg = ns.length ? { mode: 'names', names: ns } : { mode: 'none', names: [] }; }
        paintA(); return;
      }
      const ss = e.target.closest('[data-s]');
      if (ss) {
        st.space = SP[+ss.dataset.s]; st.card = null; st.cardsList = []; st.asg = null; st.asked = false; err(''); paintA();
        w.querySelectorAll('[data-s]').forEach(x => { x.style.borderColor = x === ss ? 'var(--accent)' : 'var(--b1)'; x.style.color = x === ss ? 'var(--accent)' : 'var(--t1)'; });
        $('m2c-cw').style.display = 'block'; $('m2c-c').innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка…</div>'; paintNew();
        const sid = st.space.id, list = await spaceCards(sid); if (!st.space || st.space.id !== sid) return;
        st.cardsList = list; paintC(); setTimeout(() => { try { $('m2c-cw').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {} }, 50);
        return;
      }
      const cc = e.target.closest('[data-c]'); if (cc) { st.card = cc.dataset.c; err(''); paintC(); paintNew(); paintA(); return; }
    });
    $('m2c-y').onclick = async () => {
      const text = $('m2c-t').value.trim();
      if (!text) { err('Напиши текст записи'); $('m2c-t').focus(); return; }
      if (!st.space) { err('Выбери кабинет'); return; }
      if (!st.card) { err('Выбери карточку или создай новую'); return; }
      let title = '';
      if (st.card === '__new') { title = ($('m2c-nt') && $('m2c-nt').value.trim()) || ''; if (!title) { err('Напиши название новой карточки'); $('m2c-nt') && $('m2c-nt').focus(); return; } }
      if (isGrp() && !st.asked) { // как при переносе: адресат не выбран — переспросить
        if (await mcAsk('Кому адресована запись?\nВы не выбрали, кому из участников кабинета она предназначена. Выбрать сейчас?', 'Выбрать', 'Нет, никому')) {
          const b2 = $('m2c-as'); if (b2) { b2.scrollIntoView({ block: 'center', behavior: 'smooth' }); b2.style.outline = '2px solid var(--accent)'; b2.style.borderRadius = '8px'; setTimeout(() => { b2.style.outline = ''; }, 1800); }
          return;
        }
        st.asked = true; st.asg = { mode: 'none', names: [] };
      }
      let asg = null;
      if (isGrp() && st.asg && st.asg.mode === 'all') asg = { to: 'all', comps: pool().map(n => ({ name: n, done: false })) };
      else if (isGrp() && st.asg && st.asg.mode === 'names' && st.asg.names.length > 1) asg = { to: 'all', comps: st.asg.names.map(n => ({ name: n, done: false })) };
      else if (isGrp() && st.asg && st.asg.mode === 'names' && st.asg.names.length === 1) asg = { to: st.asg.names[0], comps: null };
      $('m2c-y').disabled = true;
      try { const ok = await addToCard(it, { text, space: st.space, cardId: st.card, title, cat: st.newCat, deadline: $('m2c-d').value || null, files: atts.filter(a => st.files.has(a.data)), asg }); if (ok) done(); else $('m2c-y').disabled = false; }
      catch (e2x) { $('m2c-y').disabled = false; err('Не получилось: ' + ((e2x && e2x.message) || 'ошибка')); }
    };
    setTimeout(() => $('m2c-t').focus(), 50);
  }
  async function addToCard(it, o) {
    const me = (typeof currentUser !== 'undefined' && currentUser) || {};
    const isChat = o.space.type === 'family' || o.space.type === 'group';
    const eid = uid();
    const entry = { id: eid, text: o.text.slice(0, 5000), date: nowS(), done: false, deadline: o.deadline || null, sessionId: eid, sessionCreator: memberName(),
      attachments: o.files.map(a => ({ id: uid(), name: a.name, type: (typeof MC_BIG_TYPE !== 'undefined' ? MC_BIG_TYPE : 'application/x-mc-big'), size: a.size || 0, data: a.data, ts: Date.now(), big: { type: a.type || '', dev: a.dev || '', devName: a.devName || '', by: me.id || null, byName: memberName() } })),
      mail: { id: it.id, by: myId(), from: fromOf(it), at: it.sent_at || it.created_at || null, subject: it.subject || '' } };
    if (o.asg) { entry.assigned_to = o.asg.to; if (o.asg.comps && o.asg.comps.length) entry.completions = o.asg.comps; }
    const cur = typeof currentSpaceId !== 'undefined' && o.space.id === currentSpaceId;
    const nextDl = es => ([...es].filter(x => !x.done && x.deadline).map(x => x.deadline).sort()[0]) || null;
    let cardId = o.cardId, title = o.title;
    if (o.cardId === '__new') {
      if (!navigator.onLine && !cur) { T('Нет сети — новую карточку в другом кабинете можно создать, когда сеть появится', true); return false; }
      cardId = uid();
      const nc = { id: cardId, title: o.title, category: o.cat || '', status: 'in_progress', space_id: o.space.id, created_at: typeof today === 'function' ? today() : new Date().toLocaleDateString('sv-SE'),
        entries: [entry], entryGroups: [], attachments: [], history: [], deadline: entry.deadline, created_by: memberName(),
        chatParticipants: isChat ? (o.space.members || []).map(m => m.name) : undefined };
      if (cur && typeof dbInsert === 'function') { if (typeof cards !== 'undefined') cards.unshift(nc); await dbInsert(nc); }
      else { const { error } = await sb.from('cards').insert(nc); if (error) throw error; }
    } else if (cur && typeof cards !== 'undefined' && cards.find(c => c.id === o.cardId)) {
      const c = cards.find(x => x.id === o.cardId); title = c.title;
      c.entries = [entry, ...(c.entries || [])]; c.deadline = nextDl(c.entries) || c.deadline || null;
      if (typeof markInProgress === 'function') markInProgress(c);
      await dbUpdate(c);
    } else {
      if (!navigator.onLine) { T('Нет сети — запись в карточку другого кабинета можно добавить, когда сеть появится', true); return false; }
      const { data, error } = await sb.from('cards').select('*').eq('id', o.cardId).single();
      if (error || !data) throw (error || new Error('карточка не найдена'));
      title = data.title; const es = [entry, ...(data.entries || [])];
      const up = await sb.from('cards').update({ entries: es, deadline: nextDl(es) || data.deadline || null }).eq('id', o.cardId);
      if (up.error) throw up.error;
    }
    if (cur && typeof render === 'function') { try { render(); } catch (_) {} }
    { const fresh = ITEMS.find(i => i.id === it.id); if (fresh && fresh !== it) { fresh.flow = fresh.flow || {}; if (!fresh.flow.links && it.flow && it.flow.links) fresh.flow.links = it.flow.links; it = fresh; } }
    it.flow = it.flow || {}; addPath(it, '🗂 Запись в карточку «' + (title || 'карточка') + '» · ' + (o.space.name || ''));
    it.flow.links = [...(it.flow.links || []), { card: cardId, space: o.space.id, spaceName: o.space.name || '', title: title || '', entry: eid, done: false, at: new Date().toISOString() }];
    await save(it);
    T('🗂 Запись добавлена в «' + (title || 'карточку') + '»');
    return true;
  }
  // все записи из письма выполнены → «Перейти к письму?» (обычная процедура карточки идёт своим порядком)
  async function afterToggle(cardId, entryId) {
    try {
      const card = (typeof cards !== 'undefined' && cards.find(c => c.id === cardId)) || (typeof calFindCard === 'function' ? calFindCard(cardId) : null);
      const e = card && (card.entries || []).find(x => x.id === entryId);
      if (!e || !e.mail || e.mail.by !== myId()) return;
      if (!ITEMS.length) await loadLocal();
      const it = ITEMS.find(i => i.id === e.mail.id); if (!it || !it.flow || !it.flow.links) return;
      const l = it.flow.links.find(x => x.entry === entryId); if (!l) return;
      l.done = !!e.done; if (card.title) l.title = card.title;
      await save(it);
      if (!e.done) return;
      await refreshLinks(it);
      if (!it.flow.links.every(x => x.done)) return;
      for (let k = 0; k < 120 && document.querySelector('body > div[style*="z-index:2000"], body > div[style*="z-index: 2000"], body > div[style*="z-index:2100"], body > div[style*="z-index:2200"], body > div[style*="z-index:2300"]'); k++) await new Promise(r => setTimeout(r, 500));
      if (await mcAsk('Все записи из письма «' + (it.subject || 'без темы') + '» выполнены.\nПерейти к письму?', 'Да', 'Нет')) openBox(it.id);
    } catch (err) { console.log('[mail links]', err && err.message); }
  }
  function wrapToggles() {
    ['viewToggleEntry', 'toggleEntry', 'toggleMyCompletion', 'calToggleDone'].forEach(n => {
      const f = window[n]; if (typeof f !== 'function' || f._mcMail) return;
      const g = async function (cardId, entryId, ...rest) { const r = await f.call(this, cardId, entryId, ...rest); if (entryId) afterToggle(cardId, entryId); return r; };
      g._mcMail = true; window[n] = g;
    });
  }

  // ── шаг 5: циклы — ответить / переслать / переслать часть, ожидания по людям, путь письма, «Внимание» ──
  const openWaits = it => ((it && it.flow && it.flow.waits) || []).filter(w => !w.done);
  const whoShort = w => (w.group ? '👥 ' + w.group : (w.to || []).map(p => String(p.name || p.address || '').split(/[\s@]/)[0]).join(', ')) || '…';
  const attnMax = () => Math.max(1, Math.min(10, +((SET.wait || {}).attn) || 3));
  function addPath(it, t) { it.flow = it.flow || {}; (it.flow.path = it.flow.path || []).push({ at: new Date().toISOString(), t: String(t).slice(0, 300) }); }
  const pisW = n => n % 10 === 1 && n % 100 !== 11 ? 'письмо' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'письма' : 'писем';
  function pathKind(t) { // цвет кружка по виду шага
    t = String(t || '');
    if (/^✉ Письмо пришло/.test(t)) return 'in';
    if (/^(↩ Ответ:|↩ Мой ответ|➡|✉ Моё письмо)/.test(t)) return 'my'; // не 'me': так называется пустой список (.me)
    if (/^(✉ Ответ|✔|✓|↩ Все|↩ Ответил)/.test(t)) return 'ok';
    if (/^(⚠|✕)/.test(t)) return 'bad';
    if (/^(⏳|⏰|🔔|📞|☀)/.test(t)) return 'wait';
    return 'oth';
  }
  const mine = x => /^new:/.test(x.msg_key || '') || myAddrs().has(low(x.from_addr));
  const short = x => String(x || '').split(/[\s@]/)[0];
  function thPath(it) { // 1 января: один общий путь на всю переписку; шаги других писем — со ссылкой на них
    const L = thItems(it); if (L.length < 2) return null;
    const rootId = L[0].id, by = new Map(L.map(x => [x.id, x])), out = [];
    for (const x of L) {
      const at = x.sent_at || x.created_at, p = x.reply_of && by.get(x.reply_of);
      let t;
      if (x.id === rootId) t = mine(x) ? '✉ Моё письмо' + ((x.to_list || []).length ? ' → ' + (x.to_list || []).map(y => short(y.name || y.address)).join(', ') : '') : '✉ Письмо пришло от ' + fromOf(x);
      else t = mine(x) ? '↩ Мой ответ' : '↩ Ответил ' + fromOf(x) + (p && p.id !== rootId ? ' — на письмо ' + (mine(p) ? 'моё' : short(fromOf(p))) : '');
      out.push({ at, t, id: x.id });
      for (const y of ((x.flow && x.flow.path) || [])) if (!/^✉ Ответ от/.test(y.t || '')) out.push({ at: y.at, t: y.t, id: x.id });
    }
    out.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    return out;
  }
  function pathHTML(it, mode) { // 1 января (п. 11): mode 'btn' — кнопка «🧭 Путь · N» в шапке; 'panel' — панель поверх письма (текст не сдвигается)
    const TP = thPath(it);
    const P = (it.flow && it.flow.path) || [];
    const first = { at: it.sent_at || it.created_at, t: '✉ Письмо пришло' + (it.from_name || it.from_addr ? ' от ' + fromOf(it) : '') };
    const all = TP || [first, ...P]; if (all.length < 2) return '';
    const days = (() => { try { const d = (new Date(all[all.length - 1].at) - new Date(all[0].at)) / 864e5; return d >= 1 ? Math.round(d) + ' дн.' : ''; } catch (e) { return ''; } })();
    const btn = `<button type="button" class="mpb" data-a="pathx" aria-expanded="${PATHOPEN}">${PATHOPEN ? '▾' : '▸'} ${TP ? '🧭 Путь переписки · ' + thItems(it).length + ' ' + pisW(thItems(it).length) + ' ·' : 'Путь письма ·'} ${all.length} ${all.length < 5 ? 'шага' : 'шагов'}${days ? ' · ' + days : ''}</button>`;
    if (mode === 'btn') return `<button type="button" class="mpathb ${PATHOPEN ? 'on' : ''}" data-a="pathx" aria-expanded="${PATHOPEN}" title="Путь ${TP ? 'переписки' : 'письма'}: ${all.length} ${all.length < 5 ? 'шага' : 'шагов'}${days ? ' за ' + days : ''}">🧭 Путь · ${all.length}</button>`;
    if (mode === 'panel' && !PATHOPEN) return '';
    if (!PATHOPEN) return `<div style="margin:2px 0 10px">${btn}</div>`;
    return `<div class="mpath${mode === 'panel' ? ' mpathp' : ''}" role="dialog" aria-label="Путь ${TP ? 'переписки' : 'письма'}">${mode === 'panel' ? `<div class="mpph"><b>🧭 Путь ${TP ? 'переписки · ' + thItems(it).length + ' ' + pisW(thItems(it).length) : 'письма'}</b><span class="mt">${all.length} ${all.length < 5 ? 'шага' : 'шагов'}${days ? ' · ' + days : ''}</span><button type="button" data-a="pathx" aria-label="Закрыть путь">✕</button></div>` : btn}<ol>${all.map((x, k) => `<li class="${pathKind(x.t)}${k === all.length - 1 ? ' last' : ''}${TP && x.id === it.id ? ' cur' : ''}"><span class="d"></span><div><div dir="auto">${e2(String(x.t).replace(/^[^\p{L}\p{N}]+/u, ''))}</div><div class="mt">${e2(fwhen(x.at))}${TP && x.id !== it.id ? ` · <span data-a="ropen" data-r="${e2(x.id)}" style="color:var(--accent);cursor:pointer">открыть письмо</span>` : ''}</div></div></li>`).join('')}</ol></div>`;
  }
  function waitsHTML(it) {
    const W = (it.flow && it.flow.waits) || []; if (!W.length) return '';
    const B = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:5px 9px;font-size:12px;cursor:pointer;font-family:inherit';
    return `<div class="mfl"><div style="font-weight:600;margin-bottom:6px">⏳ Жду ответа от</div>${W.map(w => `<div style="padding:6px 0;border-top:1px solid var(--b1)">
      <div dir="auto">${e2(whoShort(w))}${w.group ? ` <span class="mt">(${e2((w.to || []).map(p => p.name || p.address).join(', '))}) — достаточно ответа одного</span>` : ''} · <span class="mt">${e2(w.what || 'всё письмо')}</span></div>
      <div class="mt" style="margin-top:2px">${w.done ? (w.ans ? '✓ ответ пришёл ' + e2(fwhen(w.at)) : '✓ закрыто ' + e2(fwhen(w.at)) + (w.why ? ' — ' + e2(w.why) : '')) : 'с ' + e2(fwhen(w.since)) + ' · ' + (w.until ? (w.flag ? '⌛ срок прошёл' : 'напомню ' + e2(fwhen(w.until))) : weekMode() ? 'в сводке' : 'без срока') + ' · напоминаний: ' + (w.n || 0) + ' из ' + attnMax()}</div>
      ${w.done ? (w.ans && ITEMS.some(i => i.id === w.ans) ? `<div style="margin-top:4px"><span data-a="ropen" data-r="${e2(w.ans)}" style="color:var(--accent);cursor:pointer;text-decoration:underline;font-size:12px">открыть ответ</span></div>` : '') : `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px"><button type="button" data-a="wrem" data-w="${e2(w.id)}" style="${B}">🔔 Напомнить</button><button type="button" data-a="wmore2" data-w="${e2(w.id)}" style="${B}">⏳ Ещё подождать</button><button type="button" data-a="wdone" data-w="${e2(w.id)}" style="${B}">✓ Ответ получен</button><button type="button" data-a="wdrop" data-w="${e2(w.id)}" style="${B}">✕ Не жду</button></div>`}</div>`).join('')}</div>`;
  }
  const nextWaitUntil = () => weekMode() ? null : new Date(Date.now() + 2 * 864e5).toISOString();
  function afterWaitClosed(it) { // все ожидания закрыты → во «Входящие» «все ответы пришли»
    if (openWaits(it).length || (it.flow && it.flow.wait && it.folder === 'wait')) return;
    if (['wait', 'attn'].includes(it.folder) || (it.folder === 'inbox' && it.flow && it.flow.tag === 'noanswer')) { it.folder = 'inbox'; it.is_read = false; it.flow.tag = 'allans'; }
  }
  async function waitAct(it, a, id) {
    const w = ((it.flow && it.flow.waits) || []).find(x => x.id === id); if (!w) return;
    if (a === 'wrem') {
      const s = 'Re: Fwd: ' + String(it.subject || '').replace(RE_PFX, '');
      if (useBridge()) { if (!(await bridgeJob(it, w.sentId ? { kind: 'replyAll', orig: w.sentId, to: [], cc: [], subject: s, text: '' } : { kind: 'new', to: w.to || [], cc: [], subject: s, text: '' }, 'напоминание — ' + whoShort(w), w.id))) return; }
      else goMail('mailto:' + (w.to || []).map(p => encodeURIComponent(p.address)).join(',') + '?subject=' + encodeURIComponent(s));
      w.n = (w.n || 0) + 1; w.last = new Date().toISOString(); w.flag = false;
      if (weekMode()) { delete w.until; w.skip = lastOcc(Date.now()); } else w.until = nextWaitUntil();
      addPath(it, '🔔 Напоминание ' + whoShort(w) + ' (' + w.n + ' из ' + attnMax() + ')');
      if (w.n >= attnMax()) { addPath(it, '⚠ Требует внимания'); it.folder = 'attn'; delete it.flow.attnSeen; T('⚠ ' + w.n + ' напоминаний без ответа — письмо в «Внимание»'); }
      else { if (it.folder !== 'attn') { it.folder = 'wait'; it.is_read = true; } if (it.flow.tag === 'noanswer') delete it.flow.tag; T('🔔 Письмо-напоминание открыто в почтовой программе'); }
    } else if (a === 'wmore2') {
      w.flag = false; if (weekMode()) { delete w.until; w.skip = lastOcc(Date.now()); } else w.until = nextWaitUntil();
      if (it.folder !== 'attn') { it.folder = 'wait'; it.is_read = true; } if (it.flow.tag === 'noanswer') delete it.flow.tag;
      T('⏳ Ждём дальше');
    } else {
      w.done = true; w.at = new Date().toISOString(); w.why = a === 'wdone' ? 'ответ получен' : 'больше не жду';
      addPath(it, (a === 'wdone' ? '✓ Ответ получен от ' : '✕ Больше не жду ответа от ') + whoShort(w));
      if (it.flow.tag === 'noanswer' && !openWaits(it).some(x => x.flag)) delete it.flow.tag;
      afterWaitClosed(it);
      T(a === 'wdone' ? '✓ Ожидание закрыто' : '✕ Больше не ждём');
    }
    await save(it);
  }

  // ── записная книжка: люди из писем + участники кабинетов с настоящей почтой + группы ──
  let MEMB = [], _membAt = 0;
  async function loadMembers(force) {
    if (!force && Date.now() - _membAt < 10 * 60e3) return MEMB;
    _membAt = Date.now();
    try {
      const SP = (typeof spaces !== 'undefined' ? spaces : []).filter(x => x && x.status !== 'closed');
      const byId = new Map();
      for (const sp of SP) for (const m of [...(sp.members_auth || []), ...(sp.members || [])]) if (m && m.user_id && m.user_id !== myId()) { const r = byId.get(m.user_id) || { name: m.name, spaces: new Set() }; r.spaces.add(sp.name || ''); if (!r.name && m.name) r.name = m.name; byId.set(m.user_id, r); }
      if (!byId.size || typeof sb === 'undefined' || !navigator.onLine) return MEMB;
      const { data, error } = await sb.from('profiles').select('id,display_name,contact_email').in('id', [...byId.keys()]);
      if (error) return MEMB;
      MEMB = (data || []).filter(p => p.contact_email).map(p => ({ name: (byId.get(p.id) || {}).name || p.display_name || '', address: low(p.contact_email), spaces: [...((byId.get(p.id) || {}).spaces || [])] }));
    } catch (e) {}
    return MEMB;
  }
  function contacts() {
    const me = myAddrs(), M = new Map();
    const add = (name, address, src) => { const a = low(address); if (!a || me.has(a) || !/@/.test(a)) return; const x = M.get(a); if (!x) M.set(a, { name: name || '', address: a, src }); else if (!x.name && name) x.name = name; };
    MEMB.forEach(m => add(m.name, m.address, '🗂 ' + (m.spaces || []).join(', ')));
    (SET.groups || []).forEach(g => (g.people || []).forEach(p => add(p.name, p.address, '👥 ' + g.name)));
    ITEMS.forEach(i => { add(i.from_name, i.from_addr, '✉'); [...(i.to_list || []), ...(i.cc_list || [])].forEach(p => p && add(p.name, p.address, '✉')); });
    return [...M.values()];
  }
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
  // окно выбора людей: выбранные (✕), поиск по записной книжке / ввод адреса, группы — первыми, «Сохранить как группу»
  function peopleDlg(o) {
    return new Promise(res => {
      let sel = (o.initial || []).map(p => ({ name: p.name || '', address: low(p.address) })).filter(p => p.address);
      const st = o.state || {};
      const w = document.createElement('div');
      w.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px');
      const B = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:9px 12px;font-size:14px;cursor:pointer;font-family:inherit';
      w.innerHTML = `<div id="mpd" style="background:var(--s1);border:1px solid var(--b1);border-radius:14px;padding:16px;width:100%;max-width:460px;max-height:88vh;overflow-y:auto;color:var(--t1);font-size:14px;box-sizing:border-box">
        <div style="font-weight:700;font-size:16px;margin-bottom:2px">${e2(o.title)}</div>
        ${o.sub ? `<div dir="auto" style="font-size:12px;color:var(--t3);margin-bottom:10px">${e2(o.sub)}</div>` : ''}
        <div id="mpd-top">${o.top ? o.top(st) : ''}</div>
        <div style="font-size:13px;color:var(--t2);margin:6px 0">${e2(o.label || 'Кому')}</div>
        <div id="mpd-sel" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px"></div>
        <div id="mpd-g" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px"></div>
        <input id="mpd-q" type="text" dir="auto" autocomplete="off" placeholder="Имя или адрес почты — Enter, чтобы добавить" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px">
        <div id="mpd-s" style="display:flex;flex-direction:column;gap:4px;margin-top:6px"></div>
        <div id="mpd-sv" style="margin-top:6px"></div>
        <div id="mpd-bot">${o.bottom ? o.bottom(st) : ''}</div>
        <div id="mpd-e" aria-live="polite" style="color:var(--red);font-size:13px;min-height:18px;margin-top:8px"></div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px"><button type="button" id="mpd-n" style="${B}">Отмена</button><button type="button" id="mpd-y" style="background:var(--accent);border:none;color:#141414;border-radius:var(--rsm);padding:9px 14px;cursor:pointer;font-weight:700;font-family:inherit;font-size:14px">${e2(o.ok || 'Готово')}</button></div></div>`;
      document.body.appendChild(w);
      const $ = id => w.querySelector('#' + id), err = m => { $('mpd-e').textContent = m || ''; };
      const chip = (html, attr, on) => `<button type="button" ${attr} style="font-size:12px;padding:5px 10px;border-radius:14px;cursor:pointer;font-family:inherit;border:1px solid ${on ? 'var(--accent)' : 'var(--b1)'};background:${on ? 'rgba(232,197,106,.18)' : 'var(--s2)'};color:${on ? 'var(--accent)' : 'var(--t2)'};max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${html}</button>`;
      const has = a => sel.some(p => p.address === low(a));
      function paintSel() {
        $('mpd-sel').innerHTML = sel.length ? sel.map((p, k) => chip(`${e2(p.name || p.address)}${p.name ? ` <span style="opacity:.6">${e2(p.address)}</span>` : ''} ✕`, `data-x="${k}" dir="auto" title="Убрать"`, true)).join('') : '<span style="font-size:12px;color:var(--t3)">Пока никого</span>';
        $('mpd-g').innerHTML = o.groups === false ? '' : (SET.groups || []).map((g, k) => chip('👥 ' + e2(g.name) + ' (' + (g.people || []).length + ')', `data-g="${k}" dir="auto" title="Добавить всю группу"`, (g.people || []).length && (g.people || []).every(p => has(p.address)))).join('');
        $('mpd-sv').innerHTML = o.saveGroup !== false && sel.length > 1 ? chip('💾 Сохранить как группу', 'data-sg="1"', false) : '';
      }
      function paintSug() {
        const q = low($('mpd-q').value); const C = contacts().filter(c => !has(c.address));
        const L = (q ? C.filter(c => low(c.name).includes(q) || c.address.includes(q)) : C.filter(c => /🗂/.test(c.src))).slice(0, q ? 8 : 6);
        $('mpd-s').innerHTML = L.map(c => `<button type="button" data-p="${e2(c.address)}" data-nm="${e2(c.name)}" style="${B};text-align:start;padding:7px 10px;font-size:13px" dir="auto">${e2(c.name || c.address)} <span style="color:var(--t3);font-size:12px">${c.name ? e2(c.address) + ' · ' : ''}${e2(c.src)}</span></button>`).join('')
          + (q && emailOk(q) && !has(q) && !L.some(c => c.address === q) ? `<button type="button" data-p="${e2(q)}" data-nm="" style="${B};text-align:start;padding:7px 10px;font-size:13px;border-style:dashed;color:var(--accent)">＋ ${e2(q)}</button>` : '');
      }
      const addP = (address, name) => { const a = low(address); if (!emailOk(a)) { err('Адрес почты указан неверно'); return false; } if (!has(a)) sel.push({ name: name || ((contacts().find(c => c.address === a) || {}).name) || '', address: a }); err(''); return true; };
      const repaint = () => { paintSel(); paintSug(); if (o.top) $('mpd-top').innerHTML = o.top(st, sel); if (o.bottom) $('mpd-bot').innerHTML = o.bottom(st, sel); };
      repaint();
      const done = v => { w.remove(); res(v); };
      $('mpd-n').onclick = () => done(null);
      w.addEventListener('click', async e => {
        if (e.target === w) return done(null);
        const x = e.target.closest('[data-x]'); if (x) { sel.splice(+x.dataset.x, 1); repaint(); return; }
        const g = e.target.closest('[data-g]'); if (g) { const G = SET.groups[+g.dataset.g]; (G.people || []).forEach(p => addP(p.address, p.name)); st.group = G.name; repaint(); return; }
        const pp = e.target.closest('[data-p]'); if (pp) { addP(pp.dataset.p, pp.dataset.nm); $('mpd-q').value = ''; repaint(); $('mpd-q').focus(); return; }
        const sg = e.target.closest('[data-sg]');
        if (sg) { const nm = typeof mcPrompt === 'function' ? await mcPrompt('Название группы', '') : prompt('Название группы', ''); if (!nm || !String(nm).trim()) return; SET.groups.push({ id: uid(), name: String(nm).trim().slice(0, 60), people: sel.map(p => ({ ...p })) }); await saveSet(); st.group = String(nm).trim(); T('👥 Группа «' + String(nm).trim() + '» сохранена'); repaint(); return; }
        if (o.onClick) { const r = o.onClick(e, st, sel); if (r) repaint(); }
      });
      w.addEventListener('change', e => { if (o.onChange && o.onChange(e, st, sel)) repaint(); });
      $('mpd-q').addEventListener('input', () => { err(''); paintSug(); });
      $('mpd-q').addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ',' || e.key === ';') { const v = $('mpd-q').value.trim().replace(/[,;]$/, ''); if (!v) return; e.preventDefault(); const f = $('mpd-s').querySelector('[data-p]'); if (emailOk(v)) addP(v); else if (f) addP(f.dataset.p, f.dataset.nm); else { err('Нет такого человека в записной книжке — впиши адрес почты'); return; } $('mpd-q').value = ''; repaint(); }
      });
      w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } });
      $('mpd-y').onclick = () => { const v = $('mpd-q').value.trim(); if (v && emailOk(v)) { addP(v); $('mpd-q').value = ''; } const m = o.validate ? o.validate(st, sel) : (sel.length ? '' : 'Выбери, кому'); if (m) { err(m); return; } done({ people: sel, st }); };
      setTimeout(() => $('mpd-q').focus(), 60);
      loadMembers().then(() => { if (document.body.contains(w)) paintSug(); });
    });
  }
  function goMail(u) { if (typeof window.mcMailtoHook === 'function') return window.mcMailtoHook(u); location.href = u; } // открыть почтовую программу
  const mailtoOf = (to, cc, subj, body) => 'mailto:' + to.map(p => encodeURIComponent(p.address)).join(',') + '?' + [cc && cc.length ? 'cc=' + cc.map(p => encodeURIComponent(p.address)).join(',') : '', 'subject=' + encodeURIComponent(subj), body ? 'body=' + encodeURIComponent(body) : ''].filter(Boolean).join('&');
  async function replyDlg(it) {
    const me = myAddrs(), sender = { name: it.from_name || '', address: low(it.from_addr) };
    const others = [...(it.to_list || []), ...(it.cc_list || [])].filter(p => p && p.address && !me.has(low(p.address)) && low(p.address) !== sender.address).map(p => ({ name: p.name || '', address: low(p.address) }));
    const r = await peopleDlg({
      title: '↩ Ответить', sub: (it.subject || '(без темы)'), label: 'Добавить (вручную или из группы)', ok: useBridge() ? '📨 Открыть в Outlook' : 'Открыть ответ', saveGroup: false, state: { all: false },
      top: st => `<div style="display:flex;flex-direction:column;gap:4px;margin-bottom:6px"><label style="display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer"><input type="radio" name="mrp" value="one" ${st.all ? '' : 'checked'}> Только отправителю — ${e2(sender.name || sender.address)}</label>${others.length ? `<label style="display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer"><input type="radio" name="mrp" value="all" ${st.all ? 'checked' : ''}> Всем — ещё ${others.length}: ${e2(others.map(p => p.name || p.address).join(', ').slice(0, 120))}</label>` : ''}</div>`,
      onChange: (e, st) => { if (e.target.name === 'mrp') { st.all = e.target.value === 'all'; return true; } return false; },
      validate: () => ''
    });
    if (!r) return;
    return replyGo(it, r.st.all, r.people);
  }
  async function replyGo(it, all, add) { // 1 января: ответ сразу из меню «↩ Ответить ▾» (отправителю / всем) или после выбора людей
    const me = myAddrs(), sender = { name: it.from_name || '', address: low(it.from_addr) };
    const others = [...(it.to_list || []), ...(it.cc_list || [])].filter(p => p && p.address && !me.has(low(p.address)) && low(p.address) !== sender.address).map(p => ({ name: p.name || '', address: low(p.address) }));
    const r = { st: { all: !!all }, people: add || [] };
    const cc = [...(r.st.all ? others : []), ...r.people].filter((p, k, a) => p.address !== sender.address && a.findIndex(x => x.address === p.address) === k);
    const s = /^(re|ответ|תשובה)\s*:/i.test(it.subject || '') ? it.subject : 'Re: ' + (it.subject || '');
    const who = [sender, ...cc].map(p => p.name || p.address).join(', ');
    if (useBridge()) { // через Outlook: настоящий «השב / השב לכולם» с цепочкой и подписью
      const extra = r.people.filter(p => p.address !== sender.address && !(r.st.all && others.some(o => o.address === p.address)));
      const job = it.message_id ? { kind: r.st.all ? 'replyAll' : 'reply', orig: it.message_id, to: [sender], cc: extra, subject: s, text: '' } : { kind: 'new', to: [sender], cc, subject: s, text: '' };
      if (!(await bridgeJob(it, job, 'ответ: ' + who))) return;
      T('📨 Мост открывает ответ в Outlook — проверь и нажми «Отправить»');
    } else goMail(mailtoOf([sender], cc, s, ''));
    addPath(it, '↩ Ответ: ' + who);
    await save(it);
    if (it.folder !== 'wait') setTimeout(async () => { if (await mcAsk('Ждёшь ответа на это письмо?', 'Да, жду', 'Нет')) { await waitSet(it, waitDefault()); T('⏳ В «Жду ответа» — ' + waitWord(it)); } }, 700);
  }
  async function forwardDlg(it, part) {
    const atts = (it.atts || []).filter(a => !a.inline);
    const r = await peopleDlg({
      title: part ? '✂ Переслать часть' : '➡ Переслать', sub: (it.subject || '(без темы)'), ok: useBridge() ? '📨 Открыть в Outlook' : 'Открыть письмо', state: { wait: true, part },
      top: st => st.part ? `<div style="font-size:13px;color:var(--t2);margin-bottom:6px">Что переслать</div><textarea id="mpd-pt" rows="3" dir="auto" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;resize:vertical">${e2(st.part)}</textarea>` : '',
      bottom: (st, sel) => `<label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px;cursor:pointer"><input type="checkbox" id="mpd-w" ${st.wait ? 'checked' : ''}> ⏳ Жду ответа${sel && sel.length > 1 ? ' — достаточно ответа любого из них' : ''}</label>${atts.length && !useBridge() ? `<div style="font-size:12px;color:var(--t3);margin-top:6px">📎 Файлы письма (${atts.length}) ссылка не прикладывает — добавь их в почтовой программе (⬇ Оригинал) или перешли из Outlook.</div>` : ''}${atts.length && useBridge() && !st.part ? `<div style="font-size:12px;color:var(--t3);margin-top:6px">📎 Outlook приложит файлы письма сам (${atts.length}).</div>` : ''}`,
      onChange: (e, st) => { if (e.target.id === 'mpd-w') { st.wait = e.target.checked; return false; } return false; },
      onClick: () => false,
      validate: (st, sel) => { const ta = document.getElementById('mpd-pt'); if (ta) st.part = ta.value.trim(); if (part && !st.part) return 'Текст части пустой'; return sel.length ? '' : 'Выбери, кому переслать' }
    });
    if (!r) return;
    const to = r.people, st = r.st;
    const subj = 'Fwd: ' + (it.subject || '');
    const when = fmtDate(it.sent_at ? new Date(it.sent_at) : null);
    const head = `---------- Пересланное сообщение ----------\nОт: ${fromOf(it)}${it.from_addr && it.from_name ? ' <' + it.from_addr + '>' : ''}\nДата: ${when}\nТема: ${it.subject || ''}\n`;
    let body;
    if (st.part) body = st.part + '\n\n— из письма ' + fromOf(it) + (when ? ', ' + when : '') + ': «' + (it.subject || '') + '»';
    else { const b = String(it.body || ''); body = head + '\n' + (b.length > 1500 ? b.slice(0, 1500) + '\n…(полный текст — в оригинале письма)' : b); }
    const names = to.map(p => p.name || p.address).join(', ');
    const wid = st.wait ? uid() : null;
    if (useBridge()) { // через Outlook: «העבר» с файлами письма; часть — новое письмо с выделенным текстом
      const job = st.part ? { kind: 'forwardPart', to, cc: [], subject: 'FW: ' + (it.subject || ''), text: body }
        : it.message_id ? { kind: 'forward', orig: it.message_id, to, cc: [], subject: 'FW: ' + (it.subject || ''), text: '' }
        : { kind: 'new', to, cc: [], subject: 'FW: ' + (it.subject || ''), text: body };
      if (!(await bridgeJob(it, job, (st.part ? 'часть — ' : 'пересылка — ') + names, wid))) return;
      T('📨 Мост открывает письмо в Outlook — проверь и нажми «Отправить»');
    } else goMail(mailtoOf(to, [], subj, body));
    addPath(it, (st.part ? '✂ Часть переслана: ' : '➡ Переслано: ') + names + (st.part ? ' — «' + st.part.slice(0, 60) + (st.part.length > 60 ? '…' : '') + '»' : ''));
    if (st.wait) {
      const grp = st.group && (SET.groups || []).find(g => g.name === st.group && (g.people || []).length === to.length && g.people.every(p => to.some(x => x.address === low(p.address))));
      it.flow = it.flow || {}; (it.flow.waits = it.flow.waits || []).push({ id: wid, to: to.map(p => ({ ...p })), group: grp ? grp.name : (to.length > 1 ? '' : ''), what: st.part ? 'часть «' + st.part.slice(0, 40) + (st.part.length > 40 ? '…' : '') + '»' : 'всё письмо', since: new Date().toISOString(), until: nextWaitUntil(), n: 0, done: false });
      if (it.folder !== 'attn') { it.folder = 'wait'; it.is_read = true; }
      delete it.flow.tag; delete it.flow.today; delete it.flow.later;
    }
    await save(it);
    T(st.wait ? '➡ Письмо открыто в почтовой программе · ⏳ жду ответа от ' + names : '➡ Письмо открыто в почтовой программе');
  }
  // настоящая почта: сохранить отложенную с регистрации; один раз попросить, если её нет
  async function myEmailCheck(ask) {
    if (typeof sb === 'undefined' || !navigator.onLine || !myId()) return;
    try {
      const pend = localStorage.getItem('mc_cemail_pending');
      const { data, error } = await sb.from('profiles').select('contact_email').eq('id', myId()).single();
      if (error) return; // база без mail-box-4.sql
      let v = (data && data.contact_email) || '';
      if (!v && pend) { const u = await sb.from('profiles').update({ contact_email: pend }).eq('id', myId()); if (!u.error) { v = pend; localStorage.removeItem('mc_cemail_pending'); } }
      window._mcMyCEmail = v;
      const k = 'mc_cemail_asked_' + myId();
      if (!v && ask && !localStorage.getItem(k)) {
        localStorage.setItem(k, '1');
        const x = typeof mcPrompt === 'function' ? await mcPrompt('📧 Твоя почта для работы с письмами (по желанию).\nЕё увидят только участники твоих общих кабинетов — чтобы пересылать тебе письма. Вход — по-прежнему по логину. Можно позже в ⚙ Настройках.', '') : null;
        const e = low(x);
        if (e) { if (!emailOk(e)) { T('Почта указана неверно — её можно добавить в ⚙ Настройках', true); return; } const u = await sb.from('profiles').update({ contact_email: e }).eq('id', myId()); if (!u.error) { window._mcMyCEmail = e; T('✓ Почта сохранена'); } }
      }
    } catch (e) {}
  }
  async function groupEdit(k) { // ＋ новая группа / изменить группу
    const G = k == null ? null : SET.groups[k];
    const r = await peopleDlg({ title: G ? '👥 Группа «' + G.name + '»' : '👥 Новая группа', label: 'Люди в группе', ok: 'Сохранить', groups: false, saveGroup: false, initial: G ? G.people : [], state: { name: G ? G.name : '' },
      top: st => `<div style="font-size:13px;color:var(--t2);margin-bottom:6px">Название</div><input id="mpd-gn" dir="auto" value="${e2(st.name)}" placeholder="Например: Офис Kidan" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;margin-bottom:6px">`,
      validate: (st, sel) => { const n = (document.getElementById('mpd-gn') || {}).value; st.name = String(n || '').trim(); if (!st.name) return 'Напиши название группы'; if (!sel.length) return 'Добавь хотя бы одного человека'; if (SET.groups.some((g, j) => j !== k && low(g.name) === low(st.name))) return 'Группа с таким названием уже есть'; return ''; } });
    if (!r) return;
    const g = { id: G ? G.id : uid(), name: r.st.name.slice(0, 60), people: r.people.map(p => ({ name: p.name, address: p.address })) };
    if (G) SET.groups[k] = g; else SET.groups.push(g);
    await saveSet(); paint(); T('👥 Группа «' + g.name + '» сохранена');
  }
  async function groupFromSpace() {
    await loadMembers(true);
    const SP = (typeof spaces !== 'undefined' ? spaces : []).filter(x => x && x.status !== 'closed' && x.type !== 'personal');
    if (!SP.length) { T('Общих кабинетов нет', true); return; }
    const opts = SP.map(sp => ({ sp, people: MEMB.filter(m => (m.spaces || []).includes(sp.name || '')) }));
    const w = document.createElement('div');
    w.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px');
    const B = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:9px 12px;font-size:14px;cursor:pointer;font-family:inherit;text-align:start';
    w.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:14px;padding:16px;width:100%;max-width:400px;color:var(--t1);box-sizing:border-box"><div style="font-weight:700;font-size:16px;margin-bottom:8px">👥 Группа из кабинета</div><div style="display:flex;flex-direction:column;gap:6px">${opts.map((x, k) => `<button type="button" data-k="${k}" style="${B}" dir="auto">${e2(x.sp.name || 'Кабинет')} <span style="color:var(--t3);font-size:12px">· с почтой: ${x.people.length}</span></button>`).join('')}</div><div style="font-size:12px;color:var(--t3);margin-top:8px">В группу попадут только участники, которые указали свою почту.</div><div style="display:flex;justify-content:flex-end;margin-top:10px"><button type="button" data-n="1" style="${B}">Отмена</button></div></div>`;
    document.body.appendChild(w);
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); });
    w.addEventListener('click', async e => {
      if (e.target === w || e.target.closest('[data-n]')) { w.remove(); return; }
      const b = e.target.closest('[data-k]'); if (!b) return;
      const x = opts[+b.dataset.k]; if (!x.people.length) { T('В этом кабинете никто ещё не указал свою почту', true); return; }
      w.remove();
      let nm = x.sp.name || 'Группа'; while (SET.groups.some(g => low(g.name) === low(nm))) nm += ' 2';
      SET.groups.push({ id: uid(), name: nm, people: x.people.map(p => ({ name: p.name, address: p.address })) });
      await saveSet(); paint(); T('👥 Группа «' + nm + '»: ' + x.people.length + ' чел.');
    });
  }

  // ── шаг 2: папка-наблюдатель (ПК, Chrome/Edge; File System Access) ──
  let DIR = null, DIRPERM = '', SCANNING = false; const FAILED = new Set(); const DONE_DIR = 'Загружено'; const LOADED = new Map(); // ключ файла → имя: загружен, ждёт переноса мостом
  const canDir = () => typeof window.showDirectoryPicker === 'function' && !(typeof window.isNativeApp === 'function' && window.isNativeApp());
  async function dirLoad() { if (!canDir()) return; try { const r = await st('kv', 'readonly', o => o.get('dir')); DIR = (r && r.h) || null; } catch (e) { DIR = null; } try { const l = await st('kv', 'readonly', o => o.get('loaded')); ((l && l.m) || []).forEach(([k, v]) => LOADED.set(k, v)); } catch (e) {} if (DIR) await dirPerm(false); }
  async function dirPerm(ask) {
    if (!DIR) return '';
    try { let p = await DIR.queryPermission({ mode: 'readwrite' }); if (p !== 'granted' && ask) p = await DIR.requestPermission({ mode: 'readwrite' }); DIRPERM = p; }
    catch (e) { try { DIRPERM = await DIR.queryPermission({ mode: 'readwrite' }); } catch (_) { DIRPERM = 'prompt'; } }
    return DIRPERM;
  }
  async function dirPick() {
    try {
      const h = await window.showDirectoryPicker({ id: 'mc-mail', mode: 'readwrite' });
      if (h.name === DONE_DIR) { T('Выбери основную папку, а не «' + DONE_DIR + '»', true); return; }
      DIR = h; DIRPERM = 'granted'; FAILED.clear();
      await st('kv', 'readwrite', o => o.put({ k: 'dir', h }));
      T('📂 Папка «' + h.name + '» подключена'); startWatch(); paint(); scanDir(true);
    } catch (e) { if (e && e.name !== 'AbortError') T('Не удалось подключить папку', true); }
  }
  async function uniqName(dir, name) {
    const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    for (let k = 1; k < 200; k++) { const nm = k === 1 ? name : base + ' (' + k + ')' + ext; try { await dir.getFileHandle(nm); } catch (e) { return nm; } }
    return base + ' ' + Date.now() + ext;
  }
  async function moveDone(h, file, done) {
    const nm = await uniqName(done, h.name);
    if (typeof h.move === 'function') { try { await h.move(done, nm); return; } catch (e) {} }
    const nh = await done.getFileHandle(nm, { create: true }); const w = await nh.createWritable(); await w.write(file); await w.close();
    await DIR.removeEntry(h.name);
  }
  async function scanDir(manual) {
    if (!DIR || SCANNING) return;
    if (DIRPERM !== 'granted' && (await dirPerm(!!manual)) !== 'granted') { if (isOpen()) paint(); return; }
    const run = async () => {
      SCANNING = true; let n = 0, bad = 0;
      try {
        const list = [];
        for await (const [name, h] of DIR.entries()) if (h.kind === 'file' && MAIL_RE.test(name)) list.push(h);
        let done = null;
        for (const h of list) {
          let f; try { f = await h.getFile(); } catch (e) { continue; }
          const key = h.name + '|' + f.size + '|' + f.lastModified; if (FAILED.has(key) || LOADED.has(key)) continue;
          const it = await addMail(f, { quiet: true });
          if (!it) { FAILED.add(key); bad++; continue; }
          n++; void done;
          // 31 декабря: файл в «Загружено» переносит сам мост (у браузера перенос .msg вызывает окно «Файл может быть опасен» на каждое письмо).
          // Приложение только запоминает, что файл загружен, и пишет список для моста — app-loaded.json
          LOADED.set(key, h.name);
        }
        if (LOADED.size) {
          const here = new Set(list.map(h => h.name));
          for (const [k, nm] of LOADED) if (!here.has(nm)) LOADED.delete(k); // мост уже перенёс — забываем
          await st('kv', 'readwrite', o => o.put({ k: 'loaded', m: [...LOADED] })).catch(() => {});
          try { await wrFile(DIR, 'app-loaded.json', JSON.stringify({ files: [...new Set(LOADED.values())], ts: Date.now() })); } catch (e) {}
        }
      } catch (e) { console.log('[mail dir]', e && e.message); if (e && e.name === 'NotFoundError') { T('Папка для писем не найдена — выбери её заново в настройках почты', true); DIR = null; await st('kv', 'readwrite', o => o.delete('dir')).catch(() => {}); } }
      finally { SCANNING = false; }
      if (n) { badge(); bc('changed'); if (isOpen()) paint(); }
      await bridgeSync();
      if (bad) T('Из папки не удалось прочитать писем: ' + bad + ' — они остались в папке', true);
      if (manual && !n && !bad) T('В папке новых писем нет');
    };
    if (navigator.locks && navigator.locks.request) await navigator.locks.request('mc-mail-scan', { ifAvailable: true }, async l => { if (l) await run(); });
    else await run();
  }
  let _watch = false;
  function startWatch() { if (_watch) return; _watch = true; setInterval(() => { if (DIR && !document.hidden) scanDir(); }, 30000); window.addEventListener('focus', () => { if (DIR) scanDir(); }); }
  window.mcMailScan = () => scanDir(true);
  // ── 31 декабря, этап 3: внутренний интерфейс почты для модулей app-mail-compose.js / app-mail-search.js / app-mail-person.js ──
  // модули подгружаются по требованию (как app-mail-view.js); всё, что им нужно от почты, — только через window.mcMailApi
  const _libs = {};
  // Ctrl+F при открытой почте — поиск (до первой загрузки модуля поиска; дальше ключи слушает сам модуль)
  document.addEventListener('keydown', e => {
    if (window.mcMailSearch || !(e.ctrlKey || e.metaKey) || (e.key || '').toLowerCase() !== 'f' || !isOpen()) return;
    const t = e.target; if (t && (/^(input|textarea|select)$/i.test(t.tagName) || t.isContentEditable)) return;
    e.preventDefault(); window.mcMailApi.search({});
  });
  const mailLib = (file, glob) => window[glob] ? Promise.resolve(true) : (_libs[file] = _libs[file] || new Promise(res => { const sc = document.createElement('script'); sc.src = file; sc.onload = () => res(!!window[glob]); sc.onerror = () => { _libs[file] = null; res(false); }; document.head.appendChild(sc); }));
  window.mcMailApi = {
    items: () => ITEMS, find: id => ITEMS.find(i => i.id === id) || null,
    save: it => save(it), paint: () => { if (isOpen()) paint(); }, badge: () => badge(), isOpen: () => isOpen(), openBox: () => { if (!isOpen()) openBox(); },
    open: id => { const it = ITEMS.find(i => i.id === id); if (!it) return false; olRead(it); if (!it.is_read) { it.is_read = true; save(it); badge(); } if (!isOpen()) openBox(); SETON = false; FOLDER = it.folder === 'sent' ? 'read' : (it.folder || 'inbox'); SEL = id; MENU = null; paint(); return true; },
    addItem: async it => { ITEMS.push(it); sortItems(); await putLocal(it); push(it, 'ins'); badge(); if (isOpen()) paint(); return it; },
    T, e2, low, fdate, fwhen, fromOf, todayStr, addPath, myAddrs: () => myAddrs(), myId: () => myId(),
    thread: it => thItems(it), // 1 января: письма одной переписки (от первого к последнему)
    contacts: () => contacts(), loadMembers: f => loadMembers(f), groups: () => SET.groups || [], peopleDlg: o => peopleDlg(o),
    addToGroup: async (gname, p) => { // добавить человека в группу (новую — если такой нет); true — сохранено
      const nm = String(gname || '').trim(), ad = low(p && p.address); if (!nm || !ad) return false;
      SET.groups = SET.groups || []; let g = SET.groups.find(x => low(x.name) === low(nm));
      if (!g) { g = { name: nm, people: [] }; SET.groups.push(g); }
      if (!(g.people || []).some(x => low(x.address) === ad)) (g.people = g.people || []).push({ name: (p.name || ''), address: ad });
      await saveSet(); return true;
    },
    brOn: () => brOn(), useBridge: () => useBridge(), bridgeJob: (it, job, label, waitId, files) => bridgeJob(it, job, label, waitId, files), bridgeLaunch: () => bridgeLaunch(),
    goMail: u => goMail(u), waitSet: (it, until) => waitSet(it, until), laterAt: k => laterAt(k), nextAt: k => nextAt(k),
    attBlob: async a => { try { return a && a.data && typeof mcLocalBlob === 'function' ? await mcLocalBlob(a.data) : null; } catch (_) { return null; } },
    toCard: (it, txt) => toCard(it, txt), addToCard: (it, o) => addToCard(it, o),
    openCard: (space, card, entry) => openLinkedCard(space, card, entry), closeBox: () => closeBox(), isPC: () => isPC(),
    compose: async o => (await mailLib('app-mail-compose.js', 'mcMailCompose')) ? window.mcMailCompose(o || {}) : T('Не удалось открыть окно письма', true),
    search: async o => (await mailLib('app-mail-search.js', 'mcMailSearch')) ? window.mcMailSearch(o || {}) : T('Не удалось открыть поиск', true),
    person: async o => (await mailLib('app-mail-person.js', 'mcMailPerson')) ? window.mcMailPerson(o || {}) : T('Не удалось открыть карточку человека', true)
  };

  // ── шаг 6: «Мост Outlook» (mc-bridge.exe) — обмен через папку для писем ──
  const BR_URL = 'https://github.com/vales-chayv/check-list/releases/download/bridge/mc-bridge.zip';
  let BR = null, BRF = null, BRC = null, _brArmed = false;
  const brOn = () => !!(BR && BR.running && Date.now() - (+BR.ts || 0) < 120e3);
  const isWin = () => /Windows/i.test(navigator.userAgent || '') && !(typeof window.isNativeApp === 'function' && window.isNativeApp());
  const useBridge = () => brOn() && !!DIR && DIRPERM === 'granted';
  async function rdJson(dir, name) { try { const h = await dir.getFileHandle(name); return JSON.parse(await (await h.getFile()).text()); } catch (e) { return null; } }
  async function wrFile(dir, name, data) { const h = await dir.getFileHandle(name, { create: true }); const w = await h.createWritable(); await w.write(data); await w.close(); }
  async function bridgeJob(it, job, label, waitId, files) {
    try {
      const out = await DIR.getDirectoryHandle('На отправку', { create: true });
      job.id = job.id || uid(); job.at = new Date().toISOString(); job.cc = job.cc || []; job.to = job.to || [];
      if (files && files.length) { // 31.12: вложения нового письма — в «На отправку/<id>/» до файла задания (мост читает их при открытии)
        const fd = await out.getDirectoryHandle(job.id, { create: true }); const used = new Set(); job.files = [];
        for (const f of files) {
          let nm = String(f.name || 'file').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || 'file';
          for (let k = 2; used.has(nm.toLowerCase()); k++) nm = nm.replace(/(\.[^.]*)?$/, m => ' (' + k + ')' + m);
          used.add(nm.toLowerCase());
          const h = await fd.getFileHandle(nm, { create: true }), w = await h.createWritable(); await w.write(f.blob); await w.close();
          job.files.push(nm);
        }
      }
      await wrFile(out, job.id + '.json', JSON.stringify(job));
      it.flow = it.flow || {}; (it.flow.jobs = it.flow.jobs || {})[job.id] = { kind: job.kind, at: job.at, label, wait: waitId || null };
      return true;
    } catch (e) { T('Не удалось передать письмо мосту Outlook: ' + ((e && e.message) || e), true); return false; }
  }
  async function applyReport(r) {
    const it = ITEMS.find(i => i.flow && i.flow.jobs && i.flow.jobs[r.id]); if (!it) return;
    const J = it.flow.jobs[r.id];
    if (r.state === 'opened') { if (J.opened) return; J.opened = r.at; addPath(it, '📨 Открыто в Outlook (' + (J.label || '') + ') — ждёт «Отправить»'); }
    else if (r.state === 'sent') {
      if (J.sent) return; J.sent = r.at; addPath(it, '📤 Отправлено через Outlook — ' + (J.label || ''));
      const mid = low(r.messageId || '');
      if (mid) { (it.flow.sent = it.flow.sent || []).push(mid); if (J.wait) { const w = (it.flow.waits || []).find(x => x.id === J.wait); if (w) w.sentId = mid; } }
      T('📤 Письмо отправлено через Outlook');
    } else if (r.state === 'error') { J.err = r.error || 'ошибка'; addPath(it, '⚠ Мост Outlook: ' + J.err); T('Мост Outlook: ' + J.err, true); }
    await save(it);
  }
  async function bridgeSync() {
    if (!DIR || DIRPERM !== 'granted') return;
    try { await wrFile(DIR, 'app-alive.json', JSON.stringify({ ts: Date.now() })); } catch (e) {}
    const was = brOn(); BR = await rdJson(DIR, 'bridge.json');
    try {
      const rep = await DIR.getDirectoryHandle('Отчёты');
      const L = []; for await (const [n, h] of rep.entries()) if (h.kind === 'file' && /\.json$/i.test(n)) L.push([n, h]);
      L.sort((a, b) => a[0].localeCompare(b[0]));
      for (const [n, h] of L) { try { const r = JSON.parse(await (await h.getFile()).text()); if (!ITEMS.length) await loadLocal(); await applyReport(r); } catch (e) {} try { await rep.removeEntry(n); } catch (e) {} }
    } catch (e) {}
    if (was !== brOn() && isOpen() && SETON && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) paint();
  }
  function bridgeLaunch() { if (typeof window.mcBridgeHook === 'function') return window.mcBridgeHook('mcbridge://start'); location.href = 'mcbridge://start'; }
  function bridgeAuto() { // запуск вместе с приложением (браузер спросит «Открыть mc-bridge.exe?» — «Всегда разрешать»)
    if (!isWin() || !DIR || localStorage.getItem('mc_bridge_auto') !== '1' || brOn() || _brArmed) return;
    _brArmed = true;
    document.addEventListener('pointerdown', function go() { document.removeEventListener('pointerdown', go, true); _brArmed = false; if (!brOn()) bridgeLaunch(); }, true);
  }
  async function bridgeLoadInfo() { if (!DIR || DIRPERM !== 'granted') return; BRF = await rdJson(DIR, 'outlook-folders.json'); BRC = (await rdJson(DIR, 'bridge-config.json')) || { folders: [], category: 'Мои карточки', flag: false }; }
  async function bridgeSaveCfg() { try { await wrFile(DIR, 'bridge-config.json', JSON.stringify(BRC)); T('✓ Настройки моста сохранены'); } catch (e) { T('Не удалось сохранить настройки моста', true); } }
  function brHint(C) {
    const cat = e2(C.category || 'Мои карточки');
    return (C.inboxAll ? 'Из «Входящих» приходят все письма; из других папок — новые письма отмеченных папок и письма с категорией «' + cat + '»' : '«Входящие» просматриваются по категории «' + cat + '»') + (C.flag ? (C.inboxAll ? ' или с флажком' : ' и флажку') : '') + '.'
      + (C.inboxAll ? '' : ' В Outlook: правая кнопка на письме → «סווג» → «' + cat + '» (категорию создай один раз).');
  }
  function bridgeHTML() {
    if (!isWin() || !canDir()) return '';
    const B = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:7px 11px;font-size:13px;cursor:pointer;font-family:inherit';
    const on = brOn(), inbox = (BRF && BRF.inbox) || '', F = ((BRF && BRF.folders) || []).filter(f => f !== inbox), C = BRC || { folders: [], flag: false, category: 'Мои карточки' };
    const short = f => String(f).replace(/^\\\\[^\\]+\\/, '').replace(/\\/g, ' › ');
    return `<h4>🔗 Мост Outlook (Windows)</h4>
      <div class="mt" style="margin-bottom:8px">Программа-помощник для классического Outlook: письма с категорией «${e2(C.category || 'Мои карточки')}» и новые письма выбранных папок приходят сюда сами; «Ответить» и «Переслать» открывают настоящее письмо Outlook (с цепочкой, подписью и файлами) — проверяешь и нажимаешь «Отправить». Письма в Outlook остаются как есть.</div>
      ${!DIR ? '<div class="mrq">Сначала запусти мост — он покажет свою папку обмена (по умолчанию «C:\\Users\\имя\\Мои карточки — почта», не в OneDrive). Потом ниже, в «📂 Папка для писем», выбери именно её.</div>' : ''}
      <div style="margin:6px 0">${on ? `🟢 Работает · ${BR.outlook ? 'Outlook: ' + e2(BR.account || '') : 'Outlook закрыт — откроется сам при отправке'}${BR.err ? ` <span style="color:var(--red)">· ${e2(BR.err)}</span>` : ''}` : '⚪ Не запущен'}</div>
      <div class="mbt" style="margin-top:0">${on ? `<button type="button" data-a="brstop" style="${B}">⏹ Выключить</button>` : `<button type="button" data-a="brstart" style="${B}">▶ Запустить мост</button>`}<button type="button" data-a="brdl" style="${B}">⬇ Скачать мост</button>${DIR ? `<button type="button" data-a="brfold" style="${B}">⟳ Обновить список папок</button>` : ''}</div>
      <div class="mt" style="margin:4px 0 8px">${localStorage.getItem('mc_bridge_auto') === '1' ? 'Запускается вместе с приложением (после первого нажатия в окне). «Выключить» — до следующего «Запустить».' : 'Запуск вручную. «Запустить» — и дальше будет запускаться вместе с приложением.'} Если приложение закрыто дольше 10 минут, мост выключается сам.</div>
      ${DIR && BRF ? `<label><input type="checkbox" id="br-flag" ${C.flag ? 'checked' : ''}> Также письма с флажком Outlook</label>
      <label dir="auto" style="margin-top:6px"><input type="checkbox" id="br-inbox" ${C.inboxAll ? 'checked' : ''}> 📥 Все письма из «Входящих»${inbox ? ` (${e2(short(inbox))})` : ''} — и уже лежащие там, и новые</label>
      <div style="font-size:13px;color:var(--t2);margin:8px 0 4px">Папки, из которых приходят все новые письма (${(C.folders || []).length}):</div>
      <div style="max-height:220px;overflow-y:auto;border:1px solid var(--b1);border-radius:8px;padding:4px 8px">${F.length ? F.map((f, k) => `<label dir="auto" style="margin:3px 0"><input type="checkbox" data-brf="${k}" ${(C.folders || []).includes(f) ? 'checked' : ''}> ${e2(short(f))}</label>`).join('') : '<div class="mt">Список папок появится, когда мост подключится к Outlook</div>'}</div>
      <div class="mt" id="br-hint" style="margin-top:4px">${brHint(C)}</div>` : ''}`;
  }

  // ── кнопки: лобби (index.html) и верхняя панель ПК ──
  function addButtons() {
    css();
    const lb = document.getElementById('lobby-mail-btn');
    if (lb && !lb.querySelector('.mc-mail-n')) { lb.style.position = 'relative'; lb.insertAdjacentHTML('beforeend', '<span class="mc-mail-n" style="display:none"></span>'); }
    const gt = document.getElementById('desktop-gal-toggle');
    if (gt && !document.getElementById('desktop-mail-toggle')) {
      gt.insertAdjacentHTML('afterend', '<button type="button" id="desktop-mail-toggle" onclick="mcMailOpen()" title="Почта">✉️ Почта<span class="mc-mail-n" style="display:none"></span></button>');
      ['desktop-gal-toggle', 'desktop-cal-toggle', 'desktop-calc-toggle'].forEach(id => { const x = document.getElementById(id); if (x) x.addEventListener('click', () => { if (isOpen()) closeBox(); }, true); });
      const ct = document.getElementById('desktop-cal-toggle'); if (ct) ct.addEventListener('click', calMarkSeen, true);
    }
    { const lc = document.getElementById('lobby-cal-btn'); if (lc && !lc._mcSeen) { lc._mcSeen = 1; lc.addEventListener('click', calMarkSeen, true); } }
    hovBind();
    badge();
  }
  // Esc на ПК: письмо → список → закрыть (окна поверх почты закрываются своим порядком)
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !isOpen() || !isPC()) return;
    if (document.querySelector('body > div[style*="z-index:2000"], body > div[style*="z-index:2100"], .overlay.on, #mv-ov, #mc-pdf-ov')) return;
    const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (MSEL.size) { selClear(); paint(); } else if (MENU) { MENU = null; paint(); } else if (PATHOPEN) { PATHOPEN = false; paint(); } else if (SETON) { SETON = false; paint(); } else if (SEL) { SEL = null; paint(); } else closeBox();
  }, true);
  window.addEventListener('online', () => { flushPend(); });
  const boot = async () => {
    await loadLocal(); addButtons(); setTimeout(pull, 4000); setTimeout(pullSet, 4500); setTimeout(() => myEmailCheck(false), 5000);
    await dirLoad();
    if (DIR) { setTimeout(() => scanDir(), 5000); startWatch(); setTimeout(async () => { await bridgeSync(); bridgeAuto(); }, 7000); }
    setTimeout(calSignal, 3000); setInterval(calSignal, 10 * 60 * 1000);
    flowTick(); setInterval(flowTick, 60 * 1000);
    wrapToggles(); setTimeout(wrapToggles, 3000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { calSignal(); flowTick(); if (DIR) scanDir(); } });
    if (WIN) { document.body.classList.add('mc-mail-win'); document.title = '✉️ Почта — Мои карточки'; for (let i = 0; i < 60 && !myId(); i++) await new Promise(r => setTimeout(r, 250)); openBox(); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  // ── перетаскивание на окно (раньше общего обработчика файлов из app-view.js) ──
  const dtHasMail = dt => { try { return [...(dt.items || [])].some(i => i.kind === 'file' && /message\/rfc822|vnd\.ms-outlook/i.test(i.type || '')); } catch (e) { return false; } };
  let hint = null;
  const hideHint = () => { if (hint) { hint.remove(); hint = null; } };
  document.addEventListener('dragenter', e => {
    if (!e.dataTransfer || !dtHasMail(e.dataTransfer)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!hint) { hint = document.createElement('div'); hint.setAttribute('style', 'position:fixed;inset:10px;z-index:2400;border:3px dashed var(--accent,#e8c56a);border-radius:18px;background:rgba(232,197,106,.12);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;color:var(--accent,#e8c56a);pointer-events:none;text-align:center;padding:20px'); document.body.appendChild(hint); }
    hint.textContent = '✉️ Отпусти, чтобы положить письмо в почту';
  }, true);
  document.addEventListener('dragover', e => { if (e.dataTransfer && dtHasMail(e.dataTransfer)) { e.preventDefault(); e.stopImmediatePropagation(); e.dataTransfer.dropEffect = 'copy'; } }, true);
  document.addEventListener('dragleave', e => { if (hint && (!e.relatedTarget || e.relatedTarget === document.documentElement)) hideHint(); }, true);
  document.addEventListener('drop', e => {
    const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
    const mails = files.filter(isMailFile);
    hideHint();
    if (!mails.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    try { document.querySelectorAll('body > div[style*="z-index:2400"]').forEach(x => { if (/Отпусти файлы/.test(x.textContent || '')) x.remove(); }); } catch (_) {}
    if (mails.length < files.length) T('Кладу в почту только письма; остальные файлы перетащи отдельно');
    addMany(mails);
  }, true);

  // ── выбор файла письма в любом 📎: письмо уходит в почту, остальные файлы — как раньше ──
  document.addEventListener('change', e => {
    const inp = e.target;
    if (!inp || inp.type !== 'file' || !inp.files || !inp.files.length) return;
    const files = [...inp.files], mails = files.filter(isMailFile);
    if (!mails.length) return;
    e.stopImmediatePropagation();
    const rest = files.filter(f => !isMailFile(f));
    if (rest.length) {
      const fake = { files: rest, value: '' };
      try {
        if (/^ae-/.test(inp.id) && typeof handleAEFiles === 'function') handleAEFiles(fake);
        else if (/^ee-|edit/.test(inp.id) && typeof handleEEFiles === 'function') handleEEFiles(fake);
        else T('Кладу в почту только письма; остальные файлы выбери отдельно');
      } catch (_) {}
    }
    try { inp.value = ''; } catch (_) {}
    addMany(mails);
  }, true);
})();
