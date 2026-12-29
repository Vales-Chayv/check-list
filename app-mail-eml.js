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

  // → { subject, from, to[], cc[], date, text, atts[{name,type,size,blob,inline}] }
  async function parseMail(file) {
    const buf = await file.arrayBuffer();
    if (isMsg(file)) {
      const R = await libMR();
      const r = new R(new Uint8Array(buf));
      const d = r.getFileData();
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
  async function loadLocal() { try { const all = await st('items', 'readonly', o => o.getAll()); ITEMS = (all || []).filter(x => !x.user_id || x.user_id === myId()); } catch (e) { ITEMS = []; } sortItems(); }
  const sortItems = () => ITEMS.sort((a, b) => String(b.sent_at || b.created_at || '').localeCompare(String(a.sent_at || a.created_at || '')));
  const putLocal = it => st('items', 'readwrite', o => o.put(it)).catch(() => {});
  const delLocal = id => st('items', 'readwrite', o => o.delete(id)).catch(() => {});
  const NEWC = ['message_id', 'in_reply_to', 'refs', 'reply_of', 'replied_by', 'reply_ask']; // шаг 2 (mail-box-2.sql)
  const SRV = ['id', 'folder', 'is_read', 'from_name', 'from_addr', 'to_list', 'cc_list', 'sent_at', 'subject', 'body', 'body_cut', 'notes', 'atts', 'orig', 'file_name', 'msg_key', ...NEWC];
  let _noTable = false, _noCols = false;
  const srvRow = it => { const o = {}; SRV.forEach(k => { if (it[k] !== undefined && !(_noCols && NEWC.includes(k))) o[k] = it[k]; }); return o; };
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
        if (k >= 0) { const old = ITEMS[k]; NEWC.forEach(c => { if (!(c in r) && old[c] !== undefined) r[c] = old[c]; }); ITEMS[k] = r; } else ITEMS.push(r); // без mail-box-2.sql пометки ответов живут на устройстве
        await putLocal(r);
      }
      const d = await idb(); const keep = new Set(ITEMS.map(i => i.id));
      const all = await st('items', 'readonly', o => o.getAllKeys()); for (const id of all || []) if (!keep.has(id)) await delLocal(id);
      sortItems(); badge(); if (isOpen()) paint();
    } catch (e) { console.log('[mail pull]', e && e.message); }
  }

  // ── шаг 2: настройки почты (мои имена, мои адреса) — облако mail_settings + копия на устройстве ──
  const low = s => String(s || '').trim().toLowerCase();
  const msgIds = s => (String(s || '').match(/<[^<>\s]+>/g) || []).map(low);
  let SET = (() => { try { return JSON.parse(localStorage.getItem('mc_mail_set') || '{}') || {}; } catch (e) { return {}; } })();
  SET.names = Array.isArray(SET.names) ? SET.names : []; SET.addrs = Array.isArray(SET.addrs) ? SET.addrs : [];
  let _noSet = false;
  const keepSet = () => { try { localStorage.setItem('mc_mail_set', JSON.stringify(SET)); } catch (_) {} };
  async function saveSet() {
    keepSet(); NAMESIG = null;
    if (_noSet || typeof sb === 'undefined') return;
    if (!navigator.onLine) { SET.dirty = true; keepSet(); return; }
    try {
      const { error } = await sb.from('mail_settings').upsert({ user_id: myId(), names: SET.names, addrs: SET.addrs });
      if (error) { if (/mail_settings|does not exist|schema cache/i.test(error.message || '')) { _noSet = true; T('Выполните SQL mail-box-2.sql — пока настройки почты хранятся только на этом устройстве', true); } else { SET.dirty = true; keepSet(); } }
      else if (SET.dirty) { delete SET.dirty; keepSet(); }
    } catch (e) { SET.dirty = true; keepSet(); }
  }
  async function pullSet() {
    if (_noSet || !navigator.onLine || typeof sb === 'undefined') return;
    if (SET.dirty) return saveSet();
    try {
      const { data, error } = await sb.from('mail_settings').select('names,addrs').maybeSingle();
      if (error) { if (/mail_settings|does not exist|schema cache/i.test(error.message || '')) _noSet = true; return; }
      if (data) { SET.names = Array.isArray(data.names) ? data.names : []; SET.addrs = Array.isArray(data.addrs) ? data.addrs : []; keepSet(); NAMESIG = null; badge(); if (isOpen()) paint(); }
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
    if (!SET.addrs.length) { const g = guessAddr(); if (g) s.add(g); }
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
  function findOrig(r) {
    const ids = [r.in_reply_to, ...(r.refs || [])].filter(Boolean);
    if (ids.length) { // сначала прямой ответ (In-Reply-To), потом цепочка (References)
      const o = (r.in_reply_to && ITEMS.find(i => i.id !== r.id && i.message_id === r.in_reply_to)) || ITEMS.find(i => i.id !== r.id && i.message_id && ids.includes(i.message_id));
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
  function linkReplies(it) { // новое письмо может быть и ответом, и исходным для уже лежащих ответов
    const out = [];
    const o = findOrig(it); if (o && applyReply(o, it)) out.push(o);
    for (const r of ITEMS) { if (r === it || r.reply_of) continue; if (findOrig(r) === it) { const ch = applyReply(it, r); out.push(r); void ch; } }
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
    const it = { id: uid(), user_id: myId(), created_at: new Date().toISOString(), folder: 'inbox', is_read: mine,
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
  let FOLDER = 'inbox', SEL = null, SHOWINL = false, SETON = false;
  const WIN = /[?&]mail=1\b/.test(location.search); // «⧉ отдельное окно»: только почта на весь экран
  let FULL = localStorage.getItem('mc_mail_full') === '1';
  const isPC = () => matchMedia('(min-width:900px)').matches;
  const isOpen = () => !!document.getElementById('mail-ov');
  const unread = () => ITEMS.filter(i => i.folder === 'inbox' && !i.is_read && i.reply_ask !== 'ask').length; // «ответил другой» — сигнал гаснет
  function badge() {
    const n = unread();
    document.querySelectorAll('.mc-mail-n').forEach(b => { b.textContent = n > 99 ? '99+' : n; b.style.display = n ? '' : 'none'; });
    ['desktop-mail-toggle', 'lobby-mail-btn'].forEach(id => sig(document.getElementById(id), n, n ? 'Новых писем: ' + n : 'Почта'));
  }
  // 29 декабря (п. 5): сигнал на кнопке — горит, пока есть непросмотренное
  function sig(btn, on, title) {
    if (!btn) return;
    btn.style.position = btn.style.position || 'relative';
    const num = btn.querySelector(':scope > .mc-mail-n'); // у кнопки почты уже есть число — пульсирует оно, без второй точки
    if (num) { num.classList.toggle('pulse', !!on); if (title) btn.title = title; return; }
    let d = btn.querySelector(':scope > .mc-sig');
    if (on && !d) { d = document.createElement('span'); d.className = 'mc-sig'; btn.appendChild(d); }
    if (!on && d) d.remove();
    if (title) btn.title = title;
  }
  // календарь: сигнал, если сегодня есть событие или запись/карточка со сроком на сегодня
  async function calSignal() {
    try {
      const td = typeof calTodayStr === 'function' ? calTodayStr() : new Date().toLocaleDateString('sv-SE');
      let evs = (typeof calAllEvents !== 'undefined' && calAllEvents.length) ? calAllEvents : [];
      if (!evs.length && typeof local !== 'undefined') { try { evs = await local.getAll('events'); } catch (_) { evs = []; } }
      const ids = new Set((typeof spaces !== 'undefined' ? spaces : []).map(x => x.id));
      let n = (evs || []).filter(ev => (!ids.size || ids.has(ev.space_id)) && (typeof calEvVisible !== 'function' || calEvVisible(ev)) && typeof calEventOccursOn === 'function' && calEventOccursOn(ev, td)).length;
      let cs = []; if (typeof local !== 'undefined') { try { cs = await local.getAll('cards'); } catch (_) {} }
      if (!cs.length && typeof cards !== 'undefined') cs = cards;
      for (const c of cs || []) {
        if (!c || (ids.size && !ids.has(c.space_id)) || c.status === 'archived') continue;
        if (c.deadline === td && c.status !== 'done') n++;
        for (const en of c.entries || []) if (!en.done && en.deadline === td) n++;
      }
      ['desktop-cal-toggle', 'lobby-cal-btn'].forEach(id => sig(document.getElementById(id), n, n ? 'Календарь · сегодня: ' + n : 'Календарь'));
    } catch (e) {}
  }
  window.mcCalSignal = calSignal;
  function css() {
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
      #mail-ov .me{color:var(--t3);text-align:center;padding:40px 16px;font-size:14px;line-height:1.6}
      .mc-mail-n{position:absolute;top:-4px;right:-4px;min-width:16px;height:16px;border-radius:8px;background:var(--accent);color:#141414;font-size:10px;font-weight:700;line-height:16px;padding:0 3px;box-sizing:border-box}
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
      const ov = document.createElement('div'); ov.id = 'mail-ov'; ov.className = 'on';
      ov.innerHTML = `<div class="mh"><button type="button" class="mx" data-a="back" aria-label="Закрыть">✕</button><b>✉️ Почта</b><span class="mt mhint">только твоя, вне кабинетов</span><span class="mhx"></span><button type="button" class="mw" data-a="set" title="Настройки почты: мои имена, мои адреса, папка для писем">⚙</button>${isPC() ? '<button type="button" class="mw" data-a="full" title="На весь экран / обратно">⤢</button>' + (WIN ? '' : '<button type="button" class="mw" data-a="win" title="Открыть почту отдельным окном (например, на втором мониторе)">⧉ Окно</button>') : ''}</div>
        <div class="mf"></div><div class="mb"><div class="ml"></div><div class="mv"></div></div>`;
      document.body.appendChild(ov);
      if (FULL || WIN) ov.classList.add('full');
      document.body.classList.add('mail-on');
      ov.addEventListener('click', onClick);
      ov.addEventListener('mousedown', e => { if (e.target.closest('[data-a="pin"]')) e.preventDefault(); }); // не сбрасывать выделение имени
    }
    if (!ITEMS.length) await loadLocal();
    if (DIR && DIRPERM !== 'granted' && navigator.userActivation && navigator.userActivation.isActive) { await dirPerm(true); if (DIRPERM === 'granted') scanDir(); }
    if (id) { const it = ITEMS.find(i => i.id === id); if (it) { FOLDER = it.folder === 'read' ? 'read' : 'inbox'; SEL = id; if (!it.is_read) { it.is_read = true; await putLocal(it); push(it, 'upd'); badge(); } } }
    paint(); pull();
  }
  function closeBox() { document.getElementById('mail-ov')?.remove(); document.body.classList.remove('mail-on'); SEL = null; SETON = false; }
  function backStep() { const ov = document.getElementById('mail-ov'); if (!ov) return false; if (SETON) { SETON = false; paint(); } else if (!isPC() && SEL) { SEL = null; paint(); } else closeBox(); return true; }
  window.mcMailOpen = () => (isOpen() ? closeBox() : openBox());
  window.mcMailBack = backStep;

  const fdate = s => { if (!s) return ''; const d = new Date(s); if (isNaN(d)) return ''; const now = new Date(); if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); const y = new Date(now); y.setDate(y.getDate() - 1); if (d.toDateString() === y.toDateString()) return 'вчера'; return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }); };
  const fromOf = it => it.from_name || it.from_addr || 'без отправителя';
  function paint() {
    const ov = document.getElementById('mail-ov'); if (!ov) return;
    ov.classList.toggle('pc', isPC()); ov.classList.toggle('ph', !isPC()); ov.classList.toggle('sel', !!SEL || SETON);
    const n = unread(), nMe = ITEMS.filter(i => (i.folder || 'inbox') === 'inbox' && isMe(i)).length;
    ov.querySelector('.mf').innerHTML = `<button type="button" data-f="inbox" class="${FOLDER === 'inbox' ? 'on' : ''}">Входящие${n ? ' ' + n : ''}</button><button type="button" data-f="me" class="${FOLDER === 'me' ? 'on' : ''}" title="Письма во «Входящих», где в тексте есть твоё имя">👤 Мне${nMe ? ' ' + nMe : ''}</button><button type="button" data-f="read" class="${FOLDER === 'read' ? 'on' : ''}">Прочитано</button>`;
    const hx = ov.querySelector('.mhx'); if (hx) hx.innerHTML = DIR && DIRPERM && DIRPERM !== 'granted' ? '<button type="button" class="mw" data-a="perm" title="Браузер просит заново разрешить доступ к папке для писем">📂 Разрешить папку</button>' : '';
    const list = FOLDER === 'me' ? ITEMS.filter(i => (i.folder || 'inbox') === 'inbox' && isMe(i)) : ITEMS.filter(i => (i.folder || 'inbox') === FOLDER);
    const tags = i => (isMe(i) ? '<span class="mtag">👤 вам</span>' : '') + (i.replied_by ? `<span class="mtag g" dir="auto">↩ ${e2(i.replied_by.me ? 'вы' : String(i.replied_by.name || '').split(/[\s@]/)[0])}</span>` : '');
    ov.querySelector('.ml').innerHTML = list.length ? list.map(i => `<div class="mi ${i.is_read || i.reply_ask === 'ask' ? '' : 'nw'} ${isMe(i) ? 'mme' : ''} ${SEL === i.id ? 'on' : ''}" data-id="${e2(i.id)}"><div class="a"><span dir="auto">${e2(fromOf(i))}</span><span>${e2(fdate(i.sent_at || i.created_at))}</span></div><div class="s" dir="auto">${e2(i.subject || '(без темы)')}${tags(i)}</div></div>`).join('')
      : `<div class="me">${FOLDER === 'inbox' ? 'Писем нет.<br>Перетащи письмо (.eml или .msg) на окно приложения<br>или выбери файл письма в 📎.' : FOLDER === 'me' ? 'Писем с твоим именем нет.<br>Открой письмо, выдели в тексте своё имя и нажми «📌 Это я».' : 'Здесь будут прочитанные письма.'}</div>`;
    const it = SEL && ITEMS.find(i => i.id === SEL);
    ov.querySelector('.mv').innerHTML = SETON ? setHTML() : it ? letterHTML(it) : (isPC() ? '<div class="me">Выбери письмо слева</div>' : '');
  }
  function setHTML() {
    const g = guessAddr(), hasG = g && !SET.addrs.map(low).includes(g);
    const em = low(typeof currentUser !== 'undefined' && currentUser && currentUser.email);
    return `<button type="button" class="mx" data-a="back" style="margin-bottom:8px" aria-label="Назад">←</button>
      <div class="ms">
      <h4>👤 Мои имена</h4>
      <div class="mt" style="margin-bottom:8px">Письма, где в тексте есть одно из этих слов, помечены «👤 вам». Добавить: открой письмо, выдели своё имя и нажми «📌 Это я». Каждую форму имени закрепляй отдельно (Наталья, Наталье, Натальи); в иврите приставки <bdi dir="rtl">ל ש ו ה ב כ מ</bdi> учитываются сами.</div>
      <div>${SET.names.length ? SET.names.map((x, k) => `<span class="chip" dir="auto">${e2(x)}<span data-a="sdel" data-t="n" data-k="${k}" title="Убрать">✕</span></span>`).join('') : '<span class="mt">Пока нет имён</span>'}</div>
      <h4>✉️ Мои адреса</h4>
      <div class="mt" style="margin-bottom:8px">Нужны, чтобы отличать твои ответы от ответов других получателей.${em ? ' Адрес входа в приложение (' + e2(em) + ') учитывается сам.' : ''}</div>
      <div>${SET.addrs.map((x, k) => `<span class="chip">${e2(x)}<span data-a="sdel" data-t="a" data-k="${k}" title="Убрать">✕</span></span>`).join('')}</div>
      ${hasG ? `<div class="mrq">Похоже, твой адрес — <b>${e2(g)}</b> (чаще всего в «кому»). <button type="button" data-a="sadd" data-v="${e2(g)}" style="margin-inline-start:6px;background:var(--accent);color:#141414;border:none;border-radius:var(--rsm);padding:4px 10px;cursor:pointer;font-family:inherit">Да, это я</button></div>` : ''}
      <div style="display:flex;gap:6px;margin-top:6px"><input type="email" id="mail-addr-in" placeholder="имя@фирма.org" dir="ltr"><button type="button" data-a="sadd" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:7px 12px;cursor:pointer;font-family:inherit;font-size:13px">Добавить</button></div>
      ${canDir() ? `<h4>📂 Папка для писем</h4>
      <div class="mt" style="margin-bottom:8px">Сохраняй или перетаскивай письма из Outlook в эту папку — приложение само заберёт их в почту (каждые 30 секунд, пока оно открыто) и переложит в подпапку «Загружено». Работает в Chrome и Edge на ПК.</div>
      ${DIR ? `<div style="margin-bottom:8px">Папка: <b dir="auto">${e2(DIR.name)}</b> ${DIRPERM === 'granted' ? '<span class="mt">· подключена</span>' : '<span style="color:var(--red)">· нужно разрешение</span>'}</div>` : '<div class="mt" style="margin-bottom:8px">Папка не выбрана</div>'}
      <div class="mbt" style="margin-top:0">${DIR ? (DIRPERM === 'granted' ? '<button type="button" data-a="dscan">⟳ Проверить сейчас</button>' : '<button type="button" data-a="perm">📂 Разрешить доступ</button>') + '<button type="button" data-a="dpick">Другая папка</button><button type="button" data-a="doff">Отключить</button>' : '<button type="button" data-a="dpick">📂 Выбрать папку</button>'}</div>` : ''}
      ${_noSet || _noCols ? '<div class="mrq" style="margin-top:14px">Выполните SQL <b>mail-box-2.sql</b> в Supabase — пока имена, адреса и пометки ответов хранятся только на этом устройстве.</div>' : ''}
      </div>`;
  }
  function letterHTML(it) {
    const to = [...(it.to_list || []).map(who), ...((it.cc_list || []).length ? ['копия: ' + it.cc_list.map(who).join(', ')] : [])].filter(Boolean).join(', ');
    const body = String(it.body || ''), long = body.length > 1500;
    const atts = (it.atts || []).filter(a => SHOWINL || !a.inline), hidden = (it.atts || []).filter(a => a.inline).length;
    const here = a => { try { return typeof _mcBigHave !== 'undefined' && _mcBigHave.has(a.data); } catch (_) { return true; } };
    const ic = a => /^image\//.test(a.type) ? '🖼' : /pdf/.test(a.type) ? '📄' : /^video\//.test(a.type) ? '▶️' : /^audio\//.test(a.type) ? '🎵' : '📎';
    return `${isPC() ? '' : '<button type="button" class="mx" data-a="back" style="margin-bottom:8px" aria-label="Назад">←</button>'}
      <div dir="auto" style="font-size:17px;font-weight:700">${e2(it.subject || '(без темы)')}</div>
      <div dir="auto" style="margin-top:6px;font-size:13px"><b>${e2(fromOf(it))}</b>${it.from_name && it.from_addr ? ' <span class="mt">&lt;' + e2(it.from_addr) + '&gt;</span>' : ''}</div>
      <div class="mt" dir="auto" style="margin-top:2px">${e2(fmtDate(it.sent_at ? new Date(it.sent_at) : null))}${to ? ' · кому: ' + e2(to) : ''}</div>
      ${replyHTML(it)}
      <div class="mbt">
        <button type="button" data-a="note">+ Заметка</button>
        <button type="button" data-a="pin" title="Выдели в тексте письма своё имя и нажми — письма с ним будут помечены «👤 вам»">📌 Это я</button>
        ${it.from_addr ? '<button type="button" data-a="reply">↩ Ответить</button>' : ''}
        <button type="button" data-a="read">${it.folder === 'read' ? '↩ Во входящие' : '✓ Прочитано'}</button>
        ${it.orig ? '<button type="button" data-a="orig">⬇ Оригинал</button>' : ''}
        <button type="button" data-a="del" style="color:var(--red)">🗑</button>
      </div>
      ${(it.notes || []).map(n => `<div class="mn"><div dir="auto"><span class="mt">${e2(fdate(n.ts))} · </span>${e2(n.text)}</div><span data-a="ndel" data-n="${e2(n.id)}" style="cursor:pointer;color:var(--t3)" title="Удалить заметку">✕</span></div>`).join('')}
      ${atts.length || hidden ? `<div style="margin:6px 0 8px">${atts.map(a => `<span class="ma" data-a="att" data-u="${e2(a.data)}" title="${e2(a.name)}">${ic(a)} <span dir="auto">${e2(a.name)}</span> <span class="mt">${KB(a.size || 0)}${here(a) ? '' : ' · 📲 на «' + e2(a.devName || 'другом устройстве') + '»'}</span></span>`).join('')}${hidden ? `<span class="mt" data-a="inl" style="cursor:pointer;text-decoration:underline">${SHOWINL ? 'скрыть' : 'показать'} картинки из подписи (${hidden})</span>` : ''}</div>` : ''}
      <div class="mbody" dir="auto" style="white-space:pre-wrap;word-break:break-word;line-height:1.55;font-size:14px;color:var(--t1)">${hl(long ? body.slice(0, 1500) + '…' : body)}</div>
      ${long ? '<div style="margin-top:6px"><span data-a="more" style="color:var(--accent);cursor:pointer;font-size:13px">▾ весь текст</span></div>' : ''}
      ${it.body_cut ? '<div class="mt" style="margin-top:6px">Письмо длинное — целиком в оригинале.</div>' : ''}`;
  }
  function replyHTML(it) {
    let h = '';
    const ref = it.reply_of && ITEMS.find(i => i.id === it.reply_of);
    if (ref) h += `<div class="mt" dir="auto" style="margin-top:6px">↩ Ответ на письмо: <span data-a="ropen" data-r="${e2(ref.id)}" style="color:var(--accent);cursor:pointer;text-decoration:underline">${e2(ref.subject || '(без темы)')}</span></div>`;
    const rb = it.replied_by; if (!rb) return h;
    const has = rb.id && ITEMS.some(i => i.id === rb.id);
    const line = `↩ ${rb.me ? 'Вы ответили' : 'Ответил: <b dir="auto">' + e2(rb.name || rb.addr) + '</b>'}${rb.at ? ' · ' + e2(fdate(rb.at)) : ''}`;
    if (it.reply_ask === 'ask') return h + `<div class="mrq"><div>${line}</div><div style="margin-top:4px">${e2(rb.name || rb.addr)} уже ответил отправителю. Что сделать с письмом?</div><div class="mbt"><button type="button" data-a="rclose">✓ Закрыть — в «Прочитано»</button><button type="button" data-a="rkeep">Оставить себе</button>${has ? `<button type="button" data-a="ropen" data-r="${e2(rb.id)}">Открыть ответ</button>` : ''}</div></div>`;
    return h + `<div class="mt" style="margin-top:6px">${line}${it.reply_ask === 'closed' ? ' · закрыто' : ''}${has ? ` · <span data-a="ropen" data-r="${e2(rb.id)}" style="color:var(--accent);cursor:pointer;text-decoration:underline">открыть ответ</span>` : ''}</div>`;
  }
  async function save(it) { it.updated_at = new Date().toISOString(); await putLocal(it); push(it, 'upd'); badge(); paint(); bc('changed'); }
  // окна приложения (основное и «⧉ отдельное окно») сообщают друг другу об изменениях
  let _bc = null; try { _bc = new BroadcastChannel('mc-mail'); _bc.onmessage = async ev => { if (ev && ev.data === 'changed') { await loadLocal(); badge(); if (isOpen()) paint(); } }; } catch (_) {}
  function bc(m) { try { _bc && _bc.postMessage(m); } catch (_) {} }
  async function onClick(e) {
    const f = e.target.closest('[data-f]'); if (f) { FOLDER = f.dataset.f; SEL = null; SETON = false; paint(); return; }
    const row = e.target.closest('.mi'); if (row) { SETON = false; SEL = row.dataset.id; const it = ITEMS.find(i => i.id === SEL); if (it && !it.is_read) { it.is_read = true; save(it); } else paint(); const v = document.querySelector('#mail-ov .mv'); if (v) v.scrollTop = 0; return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, it = SEL && ITEMS.find(i => i.id === SEL);
    if (a === 'back') return WIN && !SEL && !SETON ? window.close() : backStep();
    if (a === 'set') { SETON = !SETON; paint(); return; }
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
    if (a === 'ropen') { const r = ITEMS.find(i => i.id === b.dataset.r); if (!r) return; FOLDER = (r.folder || 'inbox') === 'read' ? 'read' : 'inbox'; SEL = r.id; if (!r.is_read) { r.is_read = true; save(r); } else paint(); return; }
    if (a === 'full') { const ov = document.getElementById('mail-ov'); FULL = !ov.classList.contains('full'); ov.classList.toggle('full', FULL); try { localStorage.setItem('mc_mail_full', FULL ? '1' : '0'); } catch (_) {} return; }
    if (a === 'win') { const w = window.open(location.pathname + '?mail=1', 'mc-mail', 'popup,width=1200,height=820'); if (w) { closeBox(); try { w.focus(); } catch (_) {} } else T('Браузер не дал открыть окно — разреши всплывающие окна для сайта', true); return; }
    if (!it) return;
    if (a === 'more') { const m = document.querySelector('#mail-ov .mbody'); if (m) m.innerHTML = hl(it.body); b.remove(); }
    else if (a === 'pin') {
      const sel = window.getSelection(), mb = document.querySelector('#mail-ov .mbody');
      const txt = String(sel || '').replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const inside = mb && sel && sel.rangeCount && mb.contains(sel.anchorNode) && mb.contains(sel.focusNode);
      if (!txt || !inside) { T('Сначала выдели в тексте письма своё имя, потом нажми «📌 Это я»', true); return; }
      if (txt.length > 40 || txt.split(' ').length > 3) { T('Выдели только имя — до трёх слов', true); return; }
      if (!SET.names.some(x => low(x) === low(txt))) SET.names.push(txt);
      await saveSet(); try { sel.removeAllRanges(); } catch (_) {}
      T('📌 Закреплено: «' + txt + '». Письма с ним помечены «👤 вам»'); paint();
    }
    else if (a === 'rclose') { it.folder = 'read'; it.is_read = true; it.reply_ask = 'closed'; SEL = null; await save(it); T('✓ В «Прочитано» — ответил ' + ((it.replied_by && it.replied_by.name) || 'другой получатель')); }
    else if (a === 'rkeep') { it.reply_ask = 'keep'; await save(it); }
    else if (a === 'inl') { SHOWINL = !SHOWINL; paint(); }
    else if (a === 'note') {
      const t = typeof mcPrompt === 'function' ? await mcPrompt('Заметка к письму', '') : prompt('Заметка к письму', '');
      if (t && String(t).trim()) { (it.notes = it.notes || []).push({ id: uid(), ts: new Date().toISOString(), text: String(t).trim().slice(0, 2000) }); save(it); }
    }
    else if (a === 'ndel') { if (await mcAsk('Удалить заметку?', 'Удалить', 'Отмена', true)) { it.notes = (it.notes || []).filter(n => n.id !== b.dataset.n); save(it); } }
    else if (a === 'reply') { const s = /^(re|ответ|תשובה)\s*:/i.test(it.subject || '') ? it.subject : 'Re: ' + (it.subject || ''); location.href = 'mailto:' + encodeURIComponent(it.from_addr) + '?subject=' + encodeURIComponent(s); }
    else if (a === 'read') { it.folder = it.folder === 'read' ? 'inbox' : 'read'; it.is_read = true; const id = it.id; SEL = isPC() ? null : null; await save(it); T(it.folder === 'read' ? '✓ В «Прочитано»' : '↩ Во «Входящих»'); void id; }
    else if (a === 'orig') openOrig(it.orig.data, it.orig.name || it.file_name || 'письмо.eml');
    else if (a === 'att') openAtt((it.atts || []).find(x => x.data === b.dataset.u));
    else if (a === 'del') {
      if (!(await mcAsk('Удалить письмо «' + (it.subject || 'без темы') + '» из почты?\nЗаметки удалятся вместе с ним.', 'Удалить', 'Отмена', true))) return;
      ITEMS = ITEMS.filter(i => i.id !== it.id); SEL = null; await delLocal(it.id); push(it, 'del'); badge(); paint(); bc('changed');
    }
  }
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

  // ── шаг 2: папка-наблюдатель (ПК, Chrome/Edge; File System Access) ──
  let DIR = null, DIRPERM = '', SCANNING = false; const FAILED = new Set(); const DONE_DIR = 'Загружено';
  const canDir = () => typeof window.showDirectoryPicker === 'function' && !(typeof window.isNativeApp === 'function' && window.isNativeApp());
  async function dirLoad() { if (!canDir()) return; try { const r = await st('kv', 'readonly', o => o.get('dir')); DIR = (r && r.h) || null; } catch (e) { DIR = null; } if (DIR) await dirPerm(false); }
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
          const key = h.name + '|' + f.size + '|' + f.lastModified; if (FAILED.has(key)) continue;
          const it = await addMail(f, { quiet: true });
          if (!it) { FAILED.add(key); bad++; continue; }
          n++;
          try { done = done || await DIR.getDirectoryHandle(DONE_DIR, { create: true }); await moveDone(h, f, done); }
          catch (e) { FAILED.add(key); console.log('[mail dir move]', e && e.message); }
        }
      } catch (e) { console.log('[mail dir]', e && e.message); if (e && e.name === 'NotFoundError') { T('Папка для писем не найдена — выбери её заново в настройках почты', true); DIR = null; await st('kv', 'readwrite', o => o.delete('dir')).catch(() => {}); } }
      finally { SCANNING = false; }
      if (n) { badge(); bc('changed'); if (isOpen()) paint(); }
      if (bad) T('Из папки не удалось прочитать писем: ' + bad + ' — они остались в папке', true);
      if (manual && !n && !bad) T('В папке новых писем нет');
    };
    if (navigator.locks && navigator.locks.request) await navigator.locks.request('mc-mail-scan', { ifAvailable: true }, async l => { if (l) await run(); });
    else await run();
  }
  let _watch = false;
  function startWatch() { if (_watch) return; _watch = true; setInterval(() => { if (DIR && !document.hidden) scanDir(); }, 30000); window.addEventListener('focus', () => { if (DIR) scanDir(); }); }
  window.mcMailScan = () => scanDir(true);

  // ── кнопки: лобби (index.html) и верхняя панель ПК ──
  function addButtons() {
    css();
    const lb = document.getElementById('lobby-mail-btn');
    if (lb && !lb.querySelector('.mc-mail-n')) { lb.style.position = 'relative'; lb.insertAdjacentHTML('beforeend', '<span class="mc-mail-n" style="display:none"></span>'); }
    const gt = document.getElementById('desktop-gal-toggle');
    if (gt && !document.getElementById('desktop-mail-toggle')) {
      gt.insertAdjacentHTML('afterend', '<button type="button" id="desktop-mail-toggle" onclick="mcMailOpen()" title="Почта">✉️ Почта<span class="mc-mail-n" style="display:none"></span></button>');
      ['desktop-gal-toggle', 'desktop-cal-toggle', 'desktop-calc-toggle'].forEach(id => { const x = document.getElementById(id); if (x) x.addEventListener('click', () => { if (isOpen()) closeBox(); }, true); });
      const ct = document.getElementById('desktop-cal-toggle'); if (ct) ct.addEventListener('click', () => setTimeout(calSignal, 1500));
    }
    badge();
  }
  // Esc на ПК: письмо → список → закрыть (окна поверх почты закрываются своим порядком)
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !isOpen() || !isPC()) return;
    if (document.querySelector('body > div[style*="z-index:2000"], body > div[style*="z-index:2100"], .overlay.on, #mv-ov, #mc-pdf-ov')) return;
    const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (SETON) { SETON = false; paint(); } else if (SEL) { SEL = null; paint(); } else closeBox();
  }, true);
  window.addEventListener('online', () => { flushPend(); });
  const boot = async () => {
    await loadLocal(); addButtons(); setTimeout(pull, 4000); setTimeout(pullSet, 4500);
    await dirLoad();
    if (DIR) { setTimeout(() => scanDir(), 5000); startWatch(); }
    setTimeout(calSignal, 3000); setInterval(calSignal, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { calSignal(); badge(); if (DIR) scanDir(); } });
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
