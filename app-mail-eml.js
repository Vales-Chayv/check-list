// ═══════════════════════════════════════════════════════════════════
//  ПИСЬМО ИЗ ФАЙЛА (.eml / .msg) → карточка (28 декабря 2026, первый шаг почтового модуля)
//  ПК: перетащить письмо из Outlook (.msg) или скачанное из Gmail/Outlook в браузере (.eml) на окно приложения.
//  Телефон и ПК: «＋ Запись» → 📎 → выбрать файл .eml/.msg.
//  Письмо разбирается прямо здесь, в браузере (lib-postal-mime.js, lib-msgreader.js — грузятся только когда нужны),
//  никуда не отправляется. В карточку ложится запись-письмо (✉️) с полем mail и вложениями.
//  Оригинал письма (по желанию) хранится только на этом устройстве (mcbig:), в облако не идёт.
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
        date: dt ? new Date(dt) : null, text, atts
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
      date: m.date ? new Date(m.date) : null, text: cleanText(m.text) || htmlToText(m.html), atts
    };
  }

  const fmtDate = d => { try { return d && !isNaN(d) ? d.toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; } catch (e) { return ''; } };

  // ── окно «Письмо из файла» ──
  function mailDialog(mail, file, ctx) {
    return new Promise(resolve => {
      document.getElementById('mc-mail-ov')?.remove();
      const ov = document.createElement('div');
      ov.id = 'mc-mail-ov';
      ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px');
      const space = (typeof currentSpace !== 'undefined' && currentSpace) || {};
      const shared = space.type === 'family' || space.type === 'group';
      const openId = ctx.cardId || window._openViewId || null;
      const list = (typeof cards !== 'undefined' ? cards : []).filter(c => c && c.status !== 'archived' && (!ctx.spaceId || c.space_id === ctx.spaceId));
      const openCard = openId && list.find(c => c.id === openId);
      const catNames = (typeof cats !== 'undefined' && Array.isArray(cats) ? cats : []).map(c => c.name);
      const MAILCAT = '✉️ Почта';
      const defCat = MAILCAT;
      const fromN = who(mail.from) || 'отправитель';
      const fromShort = mail.from.name || mail.from.address || '';
      const subj = mail.subject || '(без темы)';
      const toLine = [...mail.to.map(who), ...(mail.cc.length ? ['копия: ' + mail.cc.map(who).join(', ')] : [])].filter(Boolean).join(', ');
      const preview = (mail.text || '').slice(0, 280);
      const B = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:9px 10px;font-size:14px;font-family:inherit;width:100%;box-sizing:border-box';
      ov.innerHTML = `<div style="background:var(--s1);border:1px solid var(--accent);border-radius:14px;padding:16px;max-width:520px;width:100%;max-height:92vh;overflow:auto;box-sizing:border-box;color:var(--t1);font-size:14px">
        <div style="font-size:16px;font-weight:700;margin-bottom:8px" dir="auto">✉️ ${e2(subj)}</div>
        <div style="display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:13px">
          <span style="color:var(--t3)">От</span><span dir="auto">${e2(fromN)}${mail.from.name && mail.from.address ? ' &lt;' + e2(mail.from.address) + '&gt;' : ''}</span>
          ${toLine ? `<span style="color:var(--t3)">Кому</span><span dir="auto">${e2(toLine)}</span>` : ''}
          ${mail.date ? `<span style="color:var(--t3)">Дата</span><span>${e2(fmtDate(mail.date))}</span>` : ''}
        </div>
        <div id="mcm-prev" style="color:var(--t2);font-size:13px;margin:10px 0;white-space:pre-wrap;word-break:break-word" dir="auto">${e2(preview)}${mail.text.length > preview.length ? '…' : ''}</div>
        ${mail.text.length > preview.length ? '<div style="margin:-4px 0 8px"><span id="mcm-more" style="color:var(--accent);font-size:13px;cursor:pointer">▾ весь текст</span></div>' : ''}
        ${mail.atts.length ? `<div style="font-size:12px;color:var(--t3);margin-top:6px">Вложения</div>` + mail.atts.map((a, i) => `<label style="display:flex;gap:8px;align-items:center;padding:3px 0;font-size:13px"><input type="checkbox" class="mcm-att" data-i="${i}" ${a.inline ? '' : 'checked'}><span dir="auto" style="word-break:break-all">${e2(a.name)}</span><span style="color:var(--t3);white-space:nowrap">· ${KB(a.size)}${a.inline ? ' · похоже на картинку из подписи' : ''}</span></label>`).join('') : ''}
        <div style="font-size:12px;color:var(--t3);margin-top:12px">Куда</div>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-top:6px;cursor:pointer"><input type="radio" name="mcm-to" value="new" ${openCard ? '' : 'checked'} style="margin-top:3px"><span style="flex:1"><b>Новая карточка</b>
          <input id="mcm-title" value="${e2(subj)}" dir="auto" style="${B};margin-top:6px">
          <select id="mcm-cat" style="${B};margin-top:6px">${(defCat === MAILCAT && !catNames.includes(MAILCAT) ? `<option value="${MAILCAT}" selected>${MAILCAT} (новая рубрика)</option>` : '') + catNames.map(n => `<option value="${e2(n)}" ${n === defCat ? 'selected' : ''}>${e2(n)}</option>`).join('') + (defCat !== MAILCAT && !catNames.includes(MAILCAT) ? `<option value="${MAILCAT}">${MAILCAT} (новая рубрика)</option>` : '')}</select></span></label>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px;cursor:pointer"><input type="radio" name="mcm-to" value="card" ${openCard ? 'checked' : ''} ${list.length ? '' : 'disabled'} style="margin-top:3px"><span style="flex:1"><b>В карточку</b>
          <input id="mcm-q" placeholder="Поиск по названию…" dir="auto" style="${B};margin-top:6px">
          <select id="mcm-card" size="4" style="${B};margin-top:6px;padding:4px">${(openCard ? [openCard] : []).concat(list.filter(c => c !== openCard)).slice(0, 300).map((c, i) => `<option value="${c.id}" ${i === 0 ? 'selected' : ''}>${e2(c.title || '')}</option>`).join('')}</select></span></label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px"><input type="checkbox" id="mcm-reply" checked> добавить задачу «Ответить${fromShort ? ': ' + e2(fromShort) : ''}»</label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:13px"><input type="checkbox" id="mcm-orig" checked> сохранить оригинал письма <span style="color:var(--t3)">(только на этом устройстве, облако не тратится)</span></label>
        ${shared ? '<div style="margin-top:10px;font-size:12px;color:var(--orange,#e8a63a)">⚠ Кабинет общий: письмо и вложения увидят его участники.</div>' : ''}
        <div style="display:flex;gap:8px;margin-top:14px"><button type="button" data-a="no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Отмена</button>
          <button type="button" data-a="ok" style="flex:1;background:var(--accent);color:#141414;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Добавить</button></div>
        <div id="mcm-err" style="color:var(--red);font-size:12px;margin-top:6px;min-height:14px" aria-live="polite"></div>
      </div>`;
      document.body.appendChild(ov);
      const $ = s => ov.querySelector(s);
      const more = $('#mcm-more'); if (more) more.onclick = () => { $('#mcm-prev').textContent = mail.text.slice(0, TEXT_MAX); more.remove(); };
      const sel = $('#mcm-card');
      const all = [...sel.options].map(o => ({ v: o.value, t: o.textContent }));
      $('#mcm-q').oninput = e => { const q = e.target.value.trim().toLowerCase(); sel.innerHTML = all.filter(o => !q || o.t.toLowerCase().includes(q)).map((o, i) => `<option value="${o.v}" ${i === 0 ? 'selected' : ''}>${e2(o.t)}</option>`).join(''); ov.querySelector('[name=mcm-to][value=card]').checked = true; };
      sel.onfocus = () => { ov.querySelector('[name=mcm-to][value=card]').checked = true; };
      $('#mcm-title').onfocus = $('#mcm-cat').onfocus = () => { ov.querySelector('[name=mcm-to][value=new]').checked = true; };
      let done = false;
      const finish = v => { if (done) return; done = true; mo.disconnect(); ov.remove(); resolve(v); };
      const mo = new MutationObserver(() => { if (!ov.isConnected) finish(null); });
      mo.observe(document.body, { childList: true });
      ov.addEventListener('click', e => {
        if (e.target === ov) return finish(null);
        const b = e.target.closest('[data-a]'); if (!b) return;
        if (b.dataset.a === 'no') return finish(null);
        const to = (ov.querySelector('[name=mcm-to]:checked') || {}).value;
        const r = { to, title: $('#mcm-title').value.trim() || subj, cat: $('#mcm-cat').value, cardId: sel.value, reply: $('#mcm-reply').checked, orig: $('#mcm-orig').checked, fromShort,
          atts: [...ov.querySelectorAll('.mcm-att')].filter(x => x.checked).map(x => mail.atts[+x.dataset.i]) };
        if (to === 'card' && !r.cardId) { $('#mcm-err').textContent = 'Выбери карточку'; return; }
        finish(r);
      });
    });
  }

  // оригинал только на этом устройстве (как большие файлы: mcbig:, плитка «на другом устройстве» на остальных)
  async function keepLocal(file) {
    if (typeof mcVaultPut !== 'function' || typeof mcVaultLink !== 'function') return null;
    const id = await mcVaultPut(file, 'big');
    const url = 'mcbig:' + id;
    await mcVaultLink(id, url);
    try { _mcBigHave.add(url); } catch (_) {}
    const me = (typeof currentUser !== 'undefined' && currentUser) || {};
    return { id: uid(), name: file.name || 'письмо.eml', type: (typeof MC_BIG_TYPE !== 'undefined' ? MC_BIG_TYPE : 'application/octet-stream'), size: file.size, data: url, ts: Date.now(),
      big: { type: file.type || (isMsg(file) ? 'application/vnd.ms-outlook' : 'message/rfc822'), dev: typeof mcDevId === 'function' ? mcDevId() : '', devName: typeof mcDevName === 'function' ? mcDevName() : '', by: me.id || null, byName: localStorage.getItem('mc_current_member') || me.display_name || '' } };
  }

  async function importMail(file, ctx) {
    let mail;
    try { T('Читаю письмо…'); mail = await parseMail(file); }
    catch (e) { console.log('[mail parse]', e); T(navigator.onLine === false && !(isMsg(file) ? _mr : _pm) ? 'Нужен интернет, чтобы открыть письмо в первый раз' : 'Не удалось прочитать письмо «' + (file.name || '') + '»', true); return false; }
    const ch = await mailDialog(mail, file, ctx || {});
    if (!ch) return false;
    try {
      const space = (typeof currentSpace !== 'undefined' && currentSpace) || {};
      const spaceId = (typeof currentSpaceId !== 'undefined' && currentSpaceId) || space.id;
      let card = ch.to === 'card' ? cards.find(c => c.id === ch.cardId) : null;
      const isNew = !card;
      const entryId = uid();
      if (isNew) {
        if (ch.cat && Array.isArray(cats) && !cats.some(c => c.name === ch.cat)) { const nc = { name: ch.cat, color: '#b8892b' }; cats.push(nc); try { await dbAddCat(nc); } catch (_) {} try { renderCats(); } catch (_) {} }
        card = { id: uid(), created_at: today(), space_id: spaceId,
          created_by: localStorage.getItem('mc_current_member') || (typeof currentUser !== 'undefined' && currentUser && currentUser.display_name) || '',
          title: ch.title, body: '', category: ch.cat || '', status: 'new', priority: 'normal', deadline: null, ball: '', ballWho: '', assigned_to: null, attachments: [],
          entries: [], entryGroups: [], reminder: { enabled: false, freq: 'daily', days: [], hour: 9, monthDay: 1, intervalMin: null, intervalRun: null },
          history: [{ date: nowStr(), text: 'Создана из письма', type: 'created' }], related_ids: [] };
      }
      T('Сохраняю письмо…');
      const atts = [];
      for (const a of ch.atts) {
        try { atts.push(await window.uploadToStorage(new File([a.blob], a.name, { type: a.type || a.blob.type || '' }), card.id, entryId)); }
        catch (e) { T('Не сохранилось вложение «' + a.name + '»', true); }
      }
      let orig = null;
      if (ch.orig) { try { orig = await keepLocal(file); } catch (e) { T('Оригинал письма не поместился на устройстве', true); } }
      const fromN = who(mail.from);
      const entry = { id: entryId, text: '✉️ ' + (fromN ? fromN + ': ' : '') + (mail.subject || '(без темы)'), date: nowStr(), done: true, attachments: atts.filter(Boolean),
        deadline: null, completions: null, assigned_to: null,
        mail: { from: mail.from, to: mail.to, cc: mail.cc, date: mail.date && !isNaN(mail.date) ? mail.date.toISOString() : null, subject: mail.subject || '',
          text: (mail.text || '').slice(0, TEXT_MAX), cut: (mail.text || '').length > TEXT_MAX, file: file.name || '', orig: orig ? orig.data : null } };
      if (orig) entry.attachments.push(orig);
      card.entries = (card.entries || []).concat([entry]);
      if (ch.reply) card.entries.push({ id: uid(), text: 'Ответить' + (ch.fromShort ? ': ' + ch.fromShort : ''), date: nowStr(), done: false, attachments: [], deadline: null, completions: null, assigned_to: null, mailRef: entryId });
      (card.history = card.history || []).push({ date: nowStr(), text: '✉️ Добавлено письмо: ' + (mail.subject || '(без темы)'), type: 'note' });
      if (isNew) { cards.unshift(card); await dbInsert(card); }
      else { if (card.status === 'done' && ch.reply) card.status = 'in_progress'; await dbUpdate(card); }
      try { render(); } catch (_) {}
      try { if (typeof openView === 'function') openView(card.id); } catch (_) {}
      T('✓ Письмо добавлено в «' + card.title + '»');
      return true;
    } catch (e) { console.log('[mail save]', e); T('Не удалось сохранить письмо', true); return false; }
  }
  window.mcMailImport = importMail;
  window.mcMailParse = parseMail;

  async function importMany(files, ctx) { for (const f of files) { if (!(await importMail(f, ctx))) break; } }

  // ── перетаскивание на окно (раньше общего обработчика файлов из app-view.js) ──
  const dtHasMail = dt => { try { return [...(dt.items || [])].some(i => i.kind === 'file' && /message\/rfc822|vnd\.ms-outlook/i.test(i.type || '')); } catch (e) { return false; } };
  let hint = null;
  const hideHint = () => { if (hint) { hint.remove(); hint = null; } };
  document.addEventListener('dragenter', e => {
    if (!e.dataTransfer || !dtHasMail(e.dataTransfer)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!hint) { hint = document.createElement('div'); hint.setAttribute('style', 'position:fixed;inset:10px;z-index:2400;border:3px dashed var(--accent,#e8c56a);border-radius:18px;background:rgba(232,197,106,.12);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;color:var(--accent,#e8c56a);pointer-events:none;text-align:center;padding:20px'); document.body.appendChild(hint); }
    hint.textContent = '✉️ Отпусти, чтобы добавить письмо' + (window._openViewId ? ' в эту карточку или в новую' : ' в новую карточку или в существующую');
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
    if (mails.length < files.length) T('Добавляю только письма; остальные файлы перетащи отдельно');
    importMany(mails, { cardId: window._openViewId || null });
  }, true);

  // ── выбор файла в «＋ Запись» / правке записи: письмо уходит сюда, остальные файлы — как раньше ──
  document.addEventListener('change', e => {
    const inp = e.target;
    if (!inp || inp.type !== 'file' || !inp.files || !inp.files.length || inp.id === 'mcm-pick') return;
    const files = [...inp.files], mails = files.filter(isMailFile);
    if (!mails.length) return;
    e.stopImmediatePropagation();
    const rest = files.filter(f => !isMailFile(f));
    const cardId = window._openViewId || (typeof aeCardId !== 'undefined' ? aeCardId : null);
    if (rest.length) {
      const fake = { files: rest, value: '' };
      try {
        if (/^ae-/.test(inp.id) && typeof handleAEFiles === 'function') handleAEFiles(fake);
        else if (/^ee-|edit/.test(inp.id) && typeof handleEEFiles === 'function') handleEEFiles(fake);
        else T('Добавляю только письма; остальные файлы выбери отдельно');
      } catch (_) {}
    }
    try { inp.value = ''; } catch (_) {}
    importMany(mails, { cardId });
  }, true);

  // ── блок письма в окне карточки ──
  function decorate(root) {
    const id = window._openViewId; if (!id || !root) return;
    const card = (typeof cards !== 'undefined' ? cards : []).find(c => c.id === id); if (!card) return;
    const mailEntries = (card.entries || []).filter(x => x.mail);
    if (!mailEntries.length) return;
    for (const en of mailEntries) {
      root.querySelectorAll(`[data-entryid="${en.id}"]`).forEach(row => {
        if (row.dataset.mcMail) return; row.dataset.mcMail = '1';
        const m = en.mail;
        const cb = row.children && [...row.children].find(x => /width:16px;height:16px/.test(x.getAttribute('style') || '')); if (cb) cb.style.visibility = 'hidden';
        const txt = row.querySelector('[dir="auto"]'); if (!txt) return;
        const dt = m.date ? fmtDate(new Date(m.date)) : '';
        const full = String(m.text || '');
        const short = full.slice(0, 200);
        const box = document.createElement('div');
        box.setAttribute('style', 'border-left:3px solid var(--accent);padding:4px 0 4px 10px;margin:2px 0;text-decoration:none;opacity:1');
        box.innerHTML = `<div dir="auto" style="font-size:14px"><b>✉️ ${e2(who(m.from) || 'Письмо')}</b>${dt ? ` <span style="color:var(--t3);font-size:12px">· ${e2(dt)}</span>` : ''}</div>
          <div dir="auto" style="font-size:13px;font-weight:600;margin-top:2px">${e2(m.subject || '(без темы)')}</div>
          <div class="mcm-body" dir="auto" style="font-size:13px;color:var(--t2);white-space:pre-wrap;word-break:break-word;margin-top:3px">${e2(short)}${full.length > short.length ? '…' : ''}</div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px;margin-top:4px">
            ${full.length > short.length ? '<span class="mcm-x" data-a="more" style="color:var(--accent);cursor:pointer">▾ весь текст</span>' : ''}
            ${m.orig ? '<span class="mcm-x" data-a="orig" style="color:var(--accent);cursor:pointer">⬇ оригинал</span>' : ''}
            ${m.from && m.from.address ? '<span class="mcm-x" data-a="reply" style="color:var(--accent);cursor:pointer">↩ Ответить</span>' : ''}
          </div>`;
        txt.replaceWith(box);
        box.addEventListener('click', ev => {
          const a = ev.target.closest('.mcm-x'); if (!a) return;
          ev.stopPropagation(); ev.preventDefault();
          if (a.dataset.a === 'more') { box.querySelector('.mcm-body').textContent = full + (m.cut ? '\n…(письмо длиннее — полностью в оригинале)' : ''); a.remove(); }
          else if (a.dataset.a === 'reply') {
            const s = /^(re|ответ|תשובה)\s*:/i.test(m.subject || '') ? m.subject : 'Re: ' + (m.subject || '');
            location.href = 'mailto:' + encodeURIComponent(m.from.address) + '?subject=' + encodeURIComponent(s);
          }
          else if (a.dataset.a === 'orig') openOrig(m.orig, m.file);
        });
      });
    }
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
  const watch = () => {
    const v = document.getElementById('view-ov'); if (!v) return setTimeout(watch, 500);
    let t = 0;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => decorate(v), 30); }).observe(v, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
