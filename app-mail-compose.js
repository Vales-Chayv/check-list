// «✉ Новое письмо» (31 декабря, этап 3) — окно нового письма поверх почты (или без неё — например, из карточки).
// Подгружается по требованию через mcMailApi.compose(o); всё, что нужно от почты, — только через window.mcMailApi.
// o: { to:[{name,address}], cc, bcc, subject, text, files:[{name,blob}|{name,data,size}], card:{space,card,title}, fromLetter }
// Письмо открывается в Outlook через мост («На отправку/<id>.json» + файлы в «На отправку/<id>/»); без моста — mailto: без файлов.
(function () {
  'use strict';
  const LIM = 20 * 1024 * 1024;
  const DRAFT = 'mc_mail_draft', QUICK = 'mc_mail_quick';
  const QDEF = ['Получил, спасибо.', 'מאשר/ת, תודה.', 'Отвечу до конца дня.'];
  const WAITD = [[0, 'не жду ответа'], [1, '1 день'], [3, '3 дня'], [7, '7 дней'], [-1, 'без срока']];
  const TINT = { blue: '--s1:#141b27;--s2:#1e2738;--b1:#2f3d57;--b2:#3e5275;--t2:#b4c0d2;--t3:#8a9ab3', plum: '--s1:#1b1524;--s2:#261d33;--b1:#3d2f50;--b2:#5a4680;--t2:#c3b5d4;--t3:#9a89b0',
    green: '--s1:#10201d;--s2:#173029;--b1:#28493f;--b2:#336657;--t2:#b2cfc6;--t3:#86a89e', graphite: '--s1:#1c1d20;--s2:#26282c;--b1:#3a3d43;--b2:#4a4e56;--t2:#bcbec4;--t3:#8d9097' };
  // «забыли файл?»: иврит (с приставками), русский, английский
  const ATT_RE = /(בקובץ המצורף|מצרפת|מצרפים|מצרף|מצורפת|מצורפים|מצורפות|מצורף|прикрепляю|прикрепляем|прилагаю|прилагаем|во вложении|приложен(?:о|а|ы|ный|ная|ное|ные)?(?![а-яё])|attach(?:ed|ment|ments|ing)?|enclosed)/i;
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
  const API = () => window.mcMailApi;
  const e2 = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const low = s => String(s || '').trim().toLowerCase();
  const T = (m, bad) => { try { API() ? API().T(m, bad) : toast(m, bad); } catch (_) {} };
  const mkId = () => (typeof uid === 'function' ? uid() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const fmtSize = b => { b = +b || 0; if (b >= 1024 * 1024) return (b / 1048576).toFixed(1).replace('.', ',') + ' МБ'; return Math.max(1, Math.round(b / 1024)) + ' КБ'; };
  const fwhen = iso => { try { return API().fwhen(iso); } catch (_) { return new Date(iso).toLocaleString('ru-RU'); } };
  const stripT = t => { try { return (typeof stripTags === 'function' ? stripTags(t || '') : String(t || '').replace(/<[^>]*>/g, '')); } catch (_) { return String(t || ''); } };
  let OPEN = null; // текущее окно (одно)

  function css() {
    if (document.getElementById('mcmp-css')) return;
    const c = document.createElement('style'); c.id = 'mcmp-css';
    c.textContent = `
#mcmp{background:var(--s1);color:var(--t1);border:1px solid var(--b1);border-radius:14px;width:100%;max-width:900px;height:min(760px,94vh);display:flex;flex-direction:column;box-sizing:border-box;font-size:14px;position:relative;box-shadow:0 10px 40px rgba(0,0,0,.5)}
#mcmp *{box-sizing:border-box}
#mcmp .ch{display:flex;align-items:center;gap:10px;padding:14px 18px 8px;flex-wrap:wrap}
#mcmp .ch b{font-size:18px}#mcmp .ch .sub{font-size:12px;color:var(--t3)}
#mcmp .br{margin-inline-start:auto;font-size:12px;padding:4px 10px;border-radius:999px;background:var(--s2);color:var(--t2);white-space:nowrap}
#mcmp .br.on{background:#173a2a;color:#7fe0a8}
#mcmp .cx{background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:50%;width:36px;height:36px;cursor:pointer;font-size:15px;flex:none;font-family:inherit}
#mcmp .cb{flex:1;overflow-y:auto;padding:0 18px 8px;min-height:0}
#mcmp .row{display:grid;grid-template-columns:86px minmax(0,1fr) auto;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--b1);position:relative}
#mcmp .row .lb{color:var(--t3);font-size:13px}
#mcmp .mrf{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:36px}
#mcmp .mrf input,#mcmp .row>input{flex:1 1 140px;width:auto;min-width:120px;margin:0;background:transparent;border:0;color:var(--t1);font:inherit;font-size:14px;padding:7px 2px;outline:none}
#mcmp .row>input{grid-column:2/4;font-size:15px}
#mcmp .lnks:empty{display:none}#mcmp .lnks{font-size:12px;white-space:nowrap}#mcmp .lnks a{color:var(--t2);cursor:pointer;text-decoration:underline dotted;margin-inline-start:8px}
#mcmp .chip{margin:0;display:inline-flex;align-items:center;gap:6px;padding:0 6px 0 11px;min-height:32px;border-radius:999px;font-size:13px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);max-width:100%;cursor:default;font-family:inherit}
#mcmp .chip>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mcmp .chip .cxx{background:none;border:0;color:var(--t3);cursor:pointer;font-size:15px;min-width:26px;min-height:28px;padding:0;font-family:inherit}
#mcmp .chip.g{cursor:pointer;border-color:var(--b2)}#mcmp .chip.bad{border-color:var(--red);color:var(--red)}#mcmp .chip.ld{opacity:.7}
#mcmp .chip .mt{color:var(--t3);font-size:12px}
#mcmp .gm{grid-column:2/4;display:flex;flex-wrap:wrap;gap:6px;padding:4px 0 2px}
#mcmp .gm .chip{font-size:12px;min-height:30px;background:transparent}
#mcmp .sg{position:absolute;top:100%;inset-inline-start:96px;z-index:5;background:var(--s1);border:1px solid var(--b2);border-radius:10px;padding:6px;width:min(460px,calc(100% - 96px));box-shadow:0 8px 24px rgba(0,0,0,.45);max-height:300px;overflow-y:auto}
#mcmp .sg div{padding:8px 10px;border-radius:7px;cursor:pointer;font-size:13px;min-height:36px;display:flex;align-items:center;gap:6px;overflow:hidden}
#mcmp .sg div span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mcmp .sg div.on,#mcmp .sg div:hover{background:var(--s2)}#mcmp .sg .mt{color:var(--t3)}#mcmp .sg .raw{color:var(--accent)}
#mcmp .rerr{color:var(--red);font-size:12px;min-height:0}
#mcmp textarea{width:100%;min-height:170px;resize:vertical;background:rgba(0,0,0,.18);border:1px solid var(--b1);border-radius:12px;padding:12px 14px;color:var(--t1);font:inherit;font-size:14px;line-height:1.6;margin-top:10px;outline:none}
#mcmp textarea:focus,#mcmp .row:focus-within{border-color:var(--b2)}
#mcmp .warn{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:rgba(201,154,46,.16);border:1px solid #c99a2e;border-radius:10px;padding:7px 12px;font-size:13px;color:#ffd87a;margin-top:8px}
#mcmp .warn button,#mcmp .nb button{background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:10px;padding:6px 12px;cursor:pointer;font-family:inherit;font-size:13px;min-height:34px}
#mcmp .frow,#mcmp .orow{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
#mcmp .orow{padding-top:10px;border-top:1px solid var(--b1)}
#mcmp .btn{background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:10px;padding:8px 14px;cursor:pointer;font-family:inherit;font-size:14px;min-height:38px}
#mcmp .btn.acc{border-color:var(--accent)}
#mcmp .opt{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border-radius:999px;font-size:13px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);cursor:pointer;font-family:inherit}
#mcmp .opt.off{color:var(--t2)}#mcmp .opt.on{border-color:var(--accent);color:var(--accent)}#mcmp .opt.dash{border-style:dashed;cursor:default;color:var(--t3)}
#mcmp .opt .cxx{background:none;border:0;color:inherit;opacity:.7;cursor:pointer;font-size:15px;padding:0 0 0 4px;font-family:inherit}
#mcmp .tot{font-size:12px;color:var(--t3)}#mcmp .tot.bad{color:var(--red);font-weight:600}
#mcmp .dnote{font-size:12px;color:#ffd87a;margin-top:6px}
#mcmp .cf{border-top:1px solid var(--b1);padding:10px 18px 14px}
#mcmp .nb{background:var(--s2);border:1px solid var(--b1);border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--t2)}
#mcmp .nb.flash{border-color:var(--accent)}
#mcmp .bts{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#mcmp .pri{background:var(--accent);color:#141414;border:0;border-radius:10px;padding:10px 20px;font-weight:700;cursor:pointer;font-family:inherit;font-size:14px;min-height:40px}
#mcmp .pri:disabled{opacity:.6;cursor:wait}
#mcmp .kh{margin-inline-start:auto;font-size:12px;color:var(--t3)}
#mcmp .pop{position:absolute;z-index:8;background:var(--s1);border:1px solid var(--b2);border-radius:10px;padding:6px;min-width:220px;max-width:min(360px,94vw);box-shadow:0 8px 24px rgba(0,0,0,.5)}
#mcmp .pop button{display:flex;width:100%;text-align:start;background:none;border:0;color:var(--t1);padding:8px 10px;border-radius:7px;cursor:pointer;font-family:inherit;font-size:13px;min-height:36px;align-items:center;gap:6px}
#mcmp .pop button:hover,#mcmp .pop button.on{background:var(--s2)}#mcmp .pop hr{border:0;border-top:1px solid var(--b1);margin:4px 0}
#mcmp .pop input[type=datetime-local]{width:100%;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;margin:4px 0;color-scheme:dark}
#mcmp .pop .ph{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
@media (max-width:640px){
  #mcmp-ov{padding:0!important}
  #mcmp{max-width:none;height:100%;border-radius:0;border:0}
  #mcmp .ch{padding:10px 12px 6px}#mcmp .ch .sub{display:none}#mcmp .ch b{font-size:16px}
  #mcmp .cb{padding:0 12px 8px}#mcmp .cf{padding:8px 12px 12px}
  #mcmp .row{grid-template-columns:58px minmax(0,1fr);align-items:start}#mcmp .row .lb{padding-top:9px}#mcmp .row .lnks{grid-column:2/3}
  #mcmp .sg{inset-inline-start:0;width:100%}
  #mcmp .kh{display:none}#mcmp .bts .pri{flex:1 1 100%}#mcmp .bts .btn{flex:1}
}
.mcmp-dlg{background:var(--s1);border:1px solid var(--b1);border-radius:14px;padding:16px;width:100%;max-width:480px;max-height:88vh;overflow-y:auto;color:var(--t1);font-size:14px;box-sizing:border-box}
.mcmp-dlg *{box-sizing:border-box}
.mcmp-dlg h3{margin:0 0 8px;font-size:16px}
.mcmp-dlg .it{display:flex;gap:8px;align-items:center;width:100%;text-align:start;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm,8px);padding:8px 11px;margin:0 0 6px;font-size:14px;cursor:pointer;font-family:inherit;min-height:38px}
.mcmp-dlg .it.on{border-color:var(--accent);color:var(--accent)}
.mcmp-dlg .it span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mcmp-dlg .mt{color:var(--t3);font-size:12px}
.mcmp-dlg input[type=search],.mcmp-dlg input[type=text]{width:100%;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:8px;font-family:inherit;font-size:14px;margin-bottom:8px;min-height:38px}
.mcmp-dlg label{display:flex;gap:8px;align-items:center;padding:6px 4px;font-size:13px;cursor:pointer;min-height:34px}
.mcmp-dlg .bb{display:flex;gap:8px;justify-content:flex-end;margin-top:10px;flex-wrap:wrap}
.mcmp-dlg .bb button,.mcmp-dlg .sm{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm,8px);padding:9px 14px;font-size:14px;cursor:pointer;font-family:inherit;min-height:38px}
.mcmp-dlg .bb .y{background:var(--accent);border:0;color:#141414;font-weight:700}
.mcmp-dlg .sm{padding:4px 9px;min-height:34px;min-width:36px;font-size:13px}
.mcmp-dlg .ql{display:flex;gap:6px;align-items:center;margin-bottom:6px}
.mcmp-dlg .ql input{flex:1;margin:0}
.mcmp-dlg .tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.mcmp-dlg .grp{border:1px solid var(--b1);border-radius:10px;padding:6px 10px;margin-bottom:8px}
`;
    document.head.appendChild(c);
  }

  // ── маленькие окна поверх окна письма (Esc закрывает верхнее) ──
  const DLG = [];
  function dlg(html, onClose) {
    const w = document.createElement('div');
    w.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px');
    w.innerHTML = `<div class="mcmp-dlg">${html}</div>`;
    document.body.appendChild(w);
    const d = { w, close: v => { const k = DLG.indexOf(d); if (k >= 0) DLG.splice(k, 1); w.remove(); if (onClose) onClose(v); } };
    DLG.push(d);
    w.addEventListener('click', e => { if (e.target === w) d.close(null); });
    return d;
  }
  function ask3(text, a, b, c) { // три кнопки: a / b / c → 'a' | 'b' | 'c' (Esc и фон — c)
    return new Promise(res => {
      const d = dlg(`<div dir="auto" style="font-size:15px;line-height:1.5;margin-bottom:6px;white-space:pre-line">${e2(text)}</div><div class="bb"><button type="button" data-v="c">${e2(c)}</button><button type="button" data-v="b">${e2(b)}</button><button type="button" class="y" data-v="a">${e2(a)}</button></div>`, v => res(v || 'c'));
      d.w.addEventListener('click', e => { const x = e.target.closest('[data-v]'); if (x) d.close(x.dataset.v); });
      setTimeout(() => { const y = d.w.querySelector('.y'); if (y) y.focus(); }, 30);
    });
  }
  async function ask(text, ok, no) {
    if (typeof window.mcAsk === 'function') { try { return !!(await window.mcAsk(text, ok, no)); } catch (_) {} }
    return new Promise(res => {
      const d = dlg(`<div dir="auto" style="font-size:15px;line-height:1.5;margin-bottom:6px;white-space:pre-line">${e2(text)}</div><div class="bb"><button type="button" data-v="0">${e2(no || 'Отмена')}</button><button type="button" class="y" data-v="1">${e2(ok || 'Да')}</button></div>`, v => res(v === '1'));
      d.w.addEventListener('click', e => { const x = e.target.closest('[data-v]'); if (x) d.close(x.dataset.v); });
    });
  }

  // ── файлы карточек: личные кабинеты, карточки, вложения записей ──
  const persSpaces = () => (typeof spaces !== 'undefined' && Array.isArray(spaces) ? spaces : []).filter(s => s && s.type === 'personal' && s.status !== 'closed');
  async function spaceCards(sp) {
    try { if (typeof currentSpaceId !== 'undefined' && currentSpaceId === sp.id && typeof cards !== 'undefined' && Array.isArray(cards)) return cards.filter(c => c.status !== 'archived'); } catch (_) {}
    try { if (typeof sb !== 'undefined' && navigator.onLine) { const { data, error } = await sb.from('cards').select('id,title,category,status,created_at,entries,attachments,space_id').eq('space_id', sp.id); if (!error && data) return data.filter(c => c.status !== 'archived'); } } catch (_) {}
    try { if (typeof local !== 'undefined') return (await local.getAll('cards')).filter(c => c.space_id === sp.id && c.status !== 'archived'); } catch (_) {}
    return [];
  }
  function cardFiles(c) { // [{a, hint}] без повторов
    const seen = new Set(), out = [];
    const add = (a, hint) => { if (a && a.data && !seen.has(a.data)) { seen.add(a.data); out.push({ a, hint }); } };
    (c.attachments || []).forEach(a => add(a, 'файл карточки'));
    (c.entries || []).forEach(e => [...(e.sessionAtts || []), ...(e.attachments || [])].forEach(a => add(a, stripT(e.text).replace(/\s+/g, ' ').trim().slice(0, 60))));
    return out;
  }
  async function blobOfData(data) { // копия на устройстве → облако (как «Скачать файлы» в карточке)
    if (!data) return null;
    try { if (/^mcbig:/.test(data) && typeof window.mcBigBlob === 'function') { const b = await window.mcBigBlob(data); if (b) return b; } } catch (_) {}
    try { if (typeof window.mcLocalBlob === 'function') { const b = await window.mcLocalBlob(data); if (b) return b; } } catch (_) {}
    try { if (!/^mcbig:/.test(data)) { const r = await fetch(data); if (r.ok) return await r.blob(); } } catch (_) {}
    return null;
  }

  // ── окно письма ──
  async function compose(o) {
    o = o || {};
    const api = API(); if (!api) { T('Почта не загружена', true); return; }
    css();
    if (OPEN) { try { OPEN.focus(); } catch (_) {} T('Окно письма уже открыто'); return; }
    try { await api.loadMembers(); } catch (_) {}
    const given = ['to', 'cc', 'bcc', 'subject', 'text', 'files', 'card'].some(k => o[k] && (!Array.isArray(o[k]) || o[k].length));
    const st = { to: [], cc: [], bcc: [], showCc: false, showBcc: false, files: [], link: null, wait: 0, defer: null, dnames: [], dirty: false, fromLetter: o.fromLetter || null };
    let draft = null; try { draft = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch (_) {}
    let subj0 = String(o.subject || ''), text0 = String(o.text || '');
    const toP = l => (Array.isArray(l) ? l : []).filter(p => p && emailOk(p.address)).map(p => ({ t: 'p', name: p.name || '', address: low(p.address) }));
    if (!given && draft && (draft.subject || draft.text || (draft.to || []).length)) {
      const nm = (draft.subject || String(draft.text || '').slice(0, 40) || '(без темы)');
      if (await ask('Продолжить черновик?\n«' + nm + '»' + (draft.ts ? ' · ' + fwhen(draft.ts) : ''), 'Продолжить', 'Начать заново')) {
        ['to', 'cc', 'bcc'].forEach(f => { st[f] = (draft[f] || []).filter(r => r && (r.t === 'g' ? (r.people || []).length : emailOk(r.address))); });
        st.showCc = !!st.cc.length; st.showBcc = !!st.bcc.length; subj0 = draft.subject || ''; text0 = draft.text || '';
        st.link = draft.link || null; st.wait = +draft.wait || 0; st.defer = draft.defer && new Date(draft.defer) > new Date() ? draft.defer : null;
        st.dnames = (draft.files || []).filter(Boolean);
      } else { try { localStorage.removeItem(DRAFT); } catch (_) {} }
    } else {
      st.to = toP(o.to); st.cc = toP(o.cc); st.bcc = toP(o.bcc); st.showCc = !!st.cc.length; st.showBcc = !!st.bcc.length;
      if (o.card && o.card.card) st.link = { space: o.card.space, card: o.card.card, title: o.card.title || '', spaceName: o.card.spaceName || ((persSpaces().find(s => s.id === o.card.space) || {}).name || '') };
    }

    const ov = document.createElement('div'); ov.id = 'mcmp-ov';
    ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px');
    const tn = localStorage.getItem('mc_mail_tint') || 'blue';
    ov.innerHTML = `<div id="mcmp" role="dialog" aria-label="Новое письмо" style="${TINT[tn] || (tn === 'dark' ? '' : TINT.blue)}">
      <div class="ch"><b>✉ Новое письмо</b><span class="sub" id="mcmp-sub"></span><span class="br" id="mcmp-br"></span><button type="button" class="cx" data-a="cancel" aria-label="Закрыть" title="Закрыть (Esc)">✕</button></div>
      <div class="cb" id="mcmp-cb">
        <div class="row" data-row="to"><span class="lb">Кому</span><div class="mrf" data-fld="to"></div><span class="lnks" id="mcmp-lk"></span></div>
        <div class="row" data-row="cc" hidden><span class="lb">Копия</span><div class="mrf" data-fld="cc"></div><span></span></div>
        <div class="row" data-row="bcc" hidden><span class="lb">Скрытая копия</span><div class="mrf" data-fld="bcc"></div><span></span></div>
        <div class="rerr" id="mcmp-rerr" aria-live="polite"></div>
        <div class="row"><span class="lb">Тема</span><input id="mcmp-s" dir="auto" autocomplete="off" placeholder="Тема письма"></div>
        <textarea id="mcmp-t" dir="auto" placeholder="Текст письма"></textarea>
        <div id="mcmp-w"></div>
        <div class="frow" id="mcmp-f"></div>
        <div id="mcmp-dn"></div>
        <div class="orow" id="mcmp-o"></div>
      </div>
      <div class="cf" id="mcmp-cf"></div>
      <input type="file" id="mcmp-fi" multiple hidden>
    </div>`;
    document.body.appendChild(ov); OPEN = ov;
    const box = ov.querySelector('#mcmp'), $ = id => ov.querySelector('#' + id);
    $('mcmp-s').value = subj0; $('mcmp-t').value = text0;
    let caret = null; // где стоял курсор в тексте — туда вставляются быстрые фразы
    const rerr = m => { $('mcmp-rerr').textContent = m || ''; $('mcmp-rerr').style.padding = m ? '4px 0 0 96px' : '0'; };

    // ── получатели ──
    const allAddr = () => { const s = new Set(); ['to', 'cc', 'bcc'].forEach(f => st[f].forEach(r => r.t === 'g' ? (r.people || []).forEach(p => s.add(low(p.address))) : s.add(r.address))); return s; };
    const flat = f => { const out = [], seen = new Set(); st[f].forEach(r => (r.t === 'g' ? (r.people || []) : [r]).forEach(p => { const a = low(p.address); if (a && !seen.has(a)) { seen.add(a); out.push({ name: p.name || '', address: a }); } })); return out; };
    const counts = (() => { const m = {}; try { api.items().forEach(i => { const a = low(i.from_addr); if (a) m[a] = (m[a] || 0) + 1; }); } catch (_) {} return m; })();
    const where = a => { for (const f of ['to', 'cc', 'bcc']) if (st[f].some(r => r.t === 'g' ? (r.people || []).some(p => low(p.address) === a) : r.address === a)) return { to: 'Кому', cc: 'Копия', bcc: 'Скрытая копия' }[f]; return ''; };
    function addPerson(f, p) {
      const a = low(p.address); if (!emailOk(a)) { rerr('Адрес почты указан неверно: ' + a); return false; }
      const w = where(a); if (w) { rerr(a + ' — уже есть в «' + w + '»'); return false; }
      const c = (api.contacts() || []).find(x => x.address === a);
      st[f].push({ t: 'p', name: p.name || (c && c.name) || '', address: a }); rerr(''); return true;
    }
    function addGroup(f, g) {
      const have = allAddr(), ppl = (g.people || []).filter(p => emailOk(p.address) && !have.has(low(p.address))).map(p => ({ name: p.name || '', address: low(p.address) }));
      if (!ppl.length) { rerr('Все из группы «' + g.name + '» уже в письме'); return false; }
      st[f].push({ t: 'g', name: g.name, people: ppl, open: false }); rerr(''); return true;
    }
    const SUG = { f: null, list: [], k: 0 };
    function sugList(q) {
      q = low(q); const have = allAddr(), L = [];
      (api.groups() || []).forEach((g, k) => { if (!q || low(g.name).includes(q)) L.push({ k: 'g', g: k, html: `👥 <span dir="auto">Группа «${e2(g.name)}» · ${(g.people || []).length}</span>` }); });
      const C = (api.contacts() || []).filter(c => !have.has(c.address) && (q ? (low(c.name).includes(q) || c.address.includes(q)) : /🗂/.test(c.src || '')));
      C.sort((a, b) => (counts[b.address] || 0) - (counts[a.address] || 0));
      C.slice(0, q ? 8 : 6).forEach(c => L.push({ k: 'p', a: c.address, n: c.name, html: `<span dir="auto">${e2(c.name || c.address)}${c.name ? ' · ' + e2(c.address) : ''}</span><span class="mt" dir="auto">· ${/^🗂/.test(c.src || '') ? 'кабинет «' + e2(String(c.src).replace(/^🗂\s*/, '')) + '»' : counts[c.address] ? 'писем: ' + counts[c.address] : e2(c.src || '')}</span>` }));
      if (q && emailOk(q) && !have.has(q) && !L.some(x => x.a === q)) L.push({ k: 'p', a: q, n: '', raw: 1, html: `<span class="raw">＋ ${e2(q)}</span>` });
      return L.slice(0, 10);
    }
    function paintSug(f, q) {
      ov.querySelectorAll('.sg').forEach(x => x.remove());
      SUG.f = f; SUG.list = f ? sugList(q) : []; if (SUG.k >= SUG.list.length) SUG.k = 0;
      if (!f || !SUG.list.length) { SUG.f = f; return; }
      const row = ov.querySelector(`[data-row="${f}"]`);
      row.insertAdjacentHTML('beforeend', `<div class="sg" role="listbox">${SUG.list.map((x, k) => `<div role="option" data-sk="${k}" class="${k === SUG.k ? 'on' : ''}">${x.html}</div>`).join('')}</div>`);
    }
    const closeSug = () => { ov.querySelectorAll('.sg').forEach(x => x.remove()); SUG.list = []; };
    function pickSug(k) {
      const x = SUG.list[k], f = SUG.f; if (!x || !f) return;
      const ok = x.k === 'g' ? addGroup(f, api.groups()[x.g]) : addPerson(f, { name: x.n, address: x.a });
      paintR(f); const inp = ov.querySelector(`[data-fld="${f}"] input`); if (inp) { inp.value = ''; inp.focus(); }
      if (ok) changed(); closeSug();
    }
    function paintR(f) {
      const el = ov.querySelector(`[data-fld="${f}"]`), row = ov.querySelector(`[data-row="${f}"]`);
      if (f !== 'to') row.hidden = !(f === 'cc' ? st.showCc : st.showBcc);
      const old = el.querySelector('input'); const v = old ? old.value : '', foc = old && document.activeElement === old;
      el.innerHTML = st[f].map((r, k) => r.t === 'g'
        ? `<span class="chip g" data-g="${k}" title="Нажми, чтобы увидеть, кто в группе"><span dir="auto">👥 ${e2(r.name)} · ${r.people.length}</span><button type="button" class="cxx" data-x="${k}" aria-label="Убрать">×</button></span>`
        : `<span class="chip" title="${e2(r.address)}"><span dir="auto">${e2(r.name || r.address)}</span><button type="button" class="cxx" data-x="${k}" aria-label="Убрать">×</button></span>`).join('')
        + `<input data-f="${f}" dir="auto" autocomplete="off" placeholder="${st[f].length ? '' : 'имя, адрес или группа…'}" aria-label="${f === 'to' ? 'Кому' : f === 'cc' ? 'Копия' : 'Скрытая копия'}">`;
      row.querySelectorAll('.gm').forEach(x => x.remove());
      st[f].forEach((r, k) => { if (r.t === 'g' && r.open) row.insertAdjacentHTML('beforeend', `<div class="gm" data-gm="${k}">${r.people.map((p, j) => `<span class="chip" title="${e2(p.address)}"><span dir="auto">${e2(p.name || p.address)}</span><span class="mt">${p.name ? e2(p.address) : ''}</span><button type="button" class="cxx" data-gx="${k}:${j}" aria-label="Убрать из письма">×</button></span>`).join('')}<button type="button" class="opt" data-gsp="${k}" title="Заменить группу отдельными людьми">Разложить на людей</button></div>`); });
      const ni = el.querySelector('input'); ni.value = v; if (foc) ni.focus();
      if (f === 'to') $('mcmp-lk').innerHTML = (st.showCc ? '' : '<a data-a="showcc">Копия</a>') + (st.showBcc ? '' : '<a data-a="showbcc">Скрытая копия</a>');
    }
    const paintAllR = () => ['to', 'cc', 'bcc'].forEach(paintR);

    // ── файлы ──
    const totalSize = () => st.files.filter(x => x.state === 'ok').reduce((s, x) => s + (x.size || 0), 0);
    function addFile(x) { // x: {name, blob?, data?, size?, src, from}
      const f = { id: mkId(), name: String(x.name || 'файл'), size: x.blob ? x.blob.size : (+x.size || 0), blob: x.blob || null, src: x.src || 'pc', from: x.from || '', state: x.blob ? 'ok' : 'load' };
      if (!f.blob && !x.data) f.state = 'bad';
      st.files.push(f);
      if (f.state === 'load') blobOfData(x.data).then(b => { if (b) { f.blob = b; f.size = b.size; f.state = 'ok'; } else f.state = 'bad'; paintF(); paintW(); });
      st.dnames = st.dnames.filter(n => n !== f.name);
      return f;
    }
    const ico = s => s === 'card' ? '🗂' : s === 'mail' ? '✉' : '💻';
    function paintF() {
      const tot = totalSize();
      $('mcmp-f').innerHTML = `<button type="button" class="btn acc" data-a="fmenu" aria-haspopup="menu">📎 Добавить файл ▾</button>`
        + st.files.map(f => `<span class="chip ${f.state === 'bad' ? 'bad' : f.state === 'load' ? 'ld' : ''}" title="${e2(f.name + (f.from ? ' — ' + f.from : ''))}"><span dir="auto">${ico(f.src)} ${e2(f.name)}</span><span class="mt">${f.state === 'bad' ? '⚠ файл недоступен' : f.state === 'load' ? 'загрузка…' : fmtSize(f.size) + (f.src === 'card' ? ' · из карточки' : f.src === 'mail' ? ' · из письма' : '')}</span><button type="button" class="cxx" data-fx="${e2(f.id)}" aria-label="Убрать файл">×</button></span>`).join('')
        + (st.files.length ? `<span class="tot ${tot > LIM ? 'bad' : ''}">${tot > LIM ? '⚠ ' : ''}всего ${fmtSize(tot)} из 20 МБ${tot > LIM ? ' — больше, чем примет Outlook' : ''}</span>` : '');
      $('mcmp-dn').innerHTML = st.dnames.length ? `<div class="dnote" dir="auto">📎 В черновике были файлы — их нужно добавить заново: ${e2(st.dnames.join(', '))}</div>` : '';
    }
    // ── «забыли файл?» ──
    const attWord = () => { const m = ($('mcmp-s').value + '\n' + $('mcmp-t').value).match(ATT_RE); return m ? m[0] : ''; };
    function paintW() {
      const w = attWord(), has = st.files.some(f => f.state !== 'bad');
      $('mcmp-w').innerHTML = w && !has ? `<div class="warn" role="status"><span dir="auto">⚠ В тексте «${e2(w)}» — а файлов нет. Забыли приложить?</span><button type="button" data-a="fmenu">+ Добавить файл</button></div>` : '';
    }
    // ── параметры ──
    const waitLbl = () => (WAITD.find(x => x[0] === st.wait) || WAITD[0])[1];
    function paintO() {
      $('mcmp-o').innerHTML =
        (st.link ? `<span class="opt on" dir="auto">🗂 Связано: ${e2(st.link.title || 'карточка')}<button type="button" class="cxx" data-a="unlink" aria-label="Убрать связь">×</button></span>` : `<button type="button" class="opt off" data-a="link">🗂 Связать с карточкой</button>`)
        + `<button type="button" class="opt ${st.wait ? 'on' : 'off'}" data-a="wmenu" aria-haspopup="menu">⏳ После отправки: ${st.wait ? 'жду ответа · ' + e2(waitLbl()) : 'не жду ответа'} ▾</button>`
        + (st.defer ? `<span class="opt on">🕓 Outlook отправит: ${e2(fwhen(st.defer))}<button type="button" class="cxx" data-a="undefer" aria-label="Отправить сразу">×</button></span>` : `<button type="button" class="opt off" data-a="defer">🕓 Отправить позже</button>`)
        + `<button type="button" class="opt off" data-a="qmenu" aria-haspopup="menu">💬 Быстрые фразы ▾</button>`
        + `<span class="opt dash">✍ Подпись добавит Outlook</span>`;
    }
    // ── низ окна: мост / кнопки ──
    let BRIDGE = null;
    function paintFoot() {
      const br = !!api.useBridge(); BRIDGE = br;
      const on = (() => { try { return api.brOn(); } catch (_) { return false; } })();
      $('mcmp-br').className = 'br' + (br ? ' on' : ''); $('mcmp-br').textContent = br ? '● Мост Outlook работает' : on ? '◐ Мост работает, но нет доступа к папке почты' : '○ Мост Outlook не запущен';
      $('mcmp-sub').textContent = br ? 'откроется в Outlook — проверишь и нажмёшь «Отправить»' : 'откроется в почтовой программе';
      const nf = st.files.length > 0;
      $('mcmp-cf').innerHTML = (br ? '' : `<div class="nb" id="mcmp-nb"><span>Мост Outlook ${on ? 'работает, но у почты нет доступа к его папке (открой ✉ Почта → ⚙)' : 'выключен'} — письмо с файлами и отложенной отправкой открывается только через него. Без моста письмо откроется в почтовой программе${nf ? ', <b>без файлов</b>' : ''}.</span>${on ? '' : '<button type="button" data-a="brstart">▶ Запустить мост</button>'}</div>`)
        + `<div class="bts"><button type="button" class="pri" data-a="send">${br ? 'Открыть в Outlook' : 'Открыть в почтовой программе' + (nf ? ' (без файлов)' : '')}</button><button type="button" class="btn" data-a="keep">Сохранить черновик</button><button type="button" class="btn" data-a="cancel">Отмена</button><span class="kh">Ctrl+Enter — ${br ? 'открыть в Outlook' : 'открыть письмо'}</span></div>`;
    }
    const brPoll = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(brPoll); return; } if (!!api.useBridge() !== BRIDGE) paintFoot(); }, 2000);

    // ── черновик ──
    let dT = null;
    const isEmpty = () => !$('mcmp-s').value.trim() && !$('mcmp-t').value.trim() && !st.to.length && !st.cc.length && !st.bcc.length && !st.files.length;
    function saveDraft() {
      clearTimeout(dT); dT = null;
      if (isEmpty()) { try { localStorage.removeItem(DRAFT); } catch (_) {} return; }
      const strip = l => l.map(r => r.t === 'g' ? { t: 'g', name: r.name, people: r.people } : { t: 'p', name: r.name, address: r.address });
      const d = { to: strip(st.to), cc: strip(st.cc), bcc: strip(st.bcc), subject: $('mcmp-s').value, text: $('mcmp-t').value, files: [...st.files.map(f => f.name), ...st.dnames], link: st.link, wait: st.wait, defer: st.defer, ts: new Date().toISOString() };
      try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch (_) {}
    }
    function changed() { st.dirty = true; clearTimeout(dT); dT = setTimeout(saveDraft, 600); }

    // ── всплывающие меню ──
    let POP = null;
    const closePop = () => { if (POP) { POP.remove(); POP = null; } };
    function pop(anchor, html, onPick) {
      closePop();
      const p = document.createElement('div'); p.className = 'pop'; p.setAttribute('role', 'menu'); p.innerHTML = html; box.appendChild(p); POP = p;
      const br = box.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
      let left = ar.left - br.left; left = Math.max(6, Math.min(left, br.width - p.offsetWidth - 6));
      let top = ar.bottom - br.top + 4; if (top + p.offsetHeight > br.height - 6) top = Math.max(6, ar.top - br.top - p.offsetHeight - 4);
      p.style.left = left + 'px'; p.style.top = top + 'px';
      p.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) onPick(b.dataset.p, p, e); });
      p.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // курсор в тексте остаётся на месте
      const first = p.querySelector('button,input'); if (first) setTimeout(() => first.focus(), 20);
      return p;
    }
    const quick = () => { try { const v = JSON.parse(localStorage.getItem(QUICK) || 'null'); if (Array.isArray(v)) return v.map(String).filter(x => x.trim()); } catch (_) {} return QDEF.slice(); };
    function insertText(s) {
      const ta = $('mcmp-t'), v = ta.value, a = caret ? caret[0] : v.length, b = caret ? caret[1] : v.length;
      const pre = v.slice(0, a), ins = (pre && !/\s$/.test(pre) ? ' ' : '') + s;
      ta.value = pre + ins + v.slice(b); const c = a + ins.length; ta.focus(); ta.setSelectionRange(c, c); caret = [c, c]; changed(); paintW();
    }

    // ── выбор: карточка (связь или файлы), письмо с вложениями, правка фраз ──
    async function cardDlg(mode) {
      const SP = persSpaces();
      if (!SP.length) { T('Нет личного кабинета', true); return; }
      const s2 = { sp: SP.find(s => typeof currentSpaceId !== 'undefined' && s.id === currentSpaceId) || SP[0], list: [], card: null, pick: new Set() };
      const d = dlg(`<h3>${mode === 'link' ? '🗂 Связать письмо с карточкой' : '🗂 Файлы из карточки'}</h3>
        <div class="mt" style="margin-bottom:8px">${mode === 'link' ? 'Письмо появится в записях карточки' : 'Личный кабинет'}</div>
        ${SP.length > 1 ? `<div class="tabs">${SP.map((s, k) => `<button type="button" class="sm" data-sp="${k}" dir="auto">👤 ${e2(s.name || 'Кабинет')}</button>`).join('')}</div>` : ''}
        <input type="search" id="mcd-q" dir="auto" placeholder="Поиск карточки…"><div id="mcd-l"><div class="mt">Загрузка…</div></div>
        <div class="bb"><button type="button" data-v="n">Отмена</button>${mode === 'link' ? '' : '<button type="button" class="y" data-v="y" id="mcd-y" hidden>Добавить</button>'}</div>`);
      const q = () => low(d.w.querySelector('#mcd-q').value);
      function paintL() {
        const L = d.w.querySelector('#mcd-l');
        if (s2.card) {
          const fs = cardFiles(s2.card);
          L.innerHTML = `<button type="button" class="it" data-back="1">← <span dir="auto">${e2(s2.card.title || '(без названия)')}</span></button>` + (fs.length ? fs.map((x, k) => `<label><input type="checkbox" data-fk="${k}" ${s2.pick.has(k) ? 'checked' : ''}> <span dir="auto">📎 ${e2(x.a.name || 'файл')}</span> <span class="mt" dir="auto">${x.a.size ? fmtSize(x.a.size) + ' · ' : ''}${e2(x.hint || '')}</span></label>`).join('') : '<div class="mt">В этой карточке нет файлов</div>');
          const y = d.w.querySelector('#mcd-y'); if (y) { y.hidden = !fs.length; y.textContent = 'Добавить' + (s2.pick.size ? ' (' + s2.pick.size + ')' : ''); }
          d.w.querySelector('#mcd-q').hidden = true; return;
        }
        d.w.querySelector('#mcd-q').hidden = false; const y = d.w.querySelector('#mcd-y'); if (y) y.hidden = true;
        const qq = q(); const list = s2.list.filter(c => !qq || low(c.title).includes(qq)).sort((a, b) => ((a.status === 'done') - (b.status === 'done')) || String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, qq ? 40 : 15);
        L.innerHTML = list.map(c => { const n = cardFiles(c).length; return `<button type="button" class="it ${st.link && st.link.card === c.id ? 'on' : ''}" data-c="${e2(c.id)}"><span dir="auto">${c.status === 'done' ? '✓ ' : ''}${e2(c.title || '(без названия)')}</span><span class="mt" dir="auto">${c.category ? '· ' + e2(c.category) : ''}${n ? ' · 📎 ' + n : ''}</span></button>`; }).join('') || `<div class="mt">${qq ? 'Не нашлось' : 'Карточек нет'}</div>`;
      }
      async function load() { const sp = s2.sp; s2.card = null; s2.list = []; paintL(); const l = await spaceCards(sp); if (s2.sp !== sp) return; s2.list = l; paintL(); d.w.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('it-on', false)); }
      d.w.querySelector('#mcd-q').addEventListener('input', paintL);
      d.w.addEventListener('change', e => { const c = e.target.closest('[data-fk]'); if (c) { const k = +c.dataset.fk; c.checked ? s2.pick.add(k) : s2.pick.delete(k); paintL(); } });
      d.w.addEventListener('click', e => {
        const v = e.target.closest('[data-v]');
        if (v && v.dataset.v === 'n') return d.close(null);
        if (v && v.dataset.v === 'y') {
          const fs = cardFiles(s2.card); [...s2.pick].sort((a, b) => a - b).forEach(k => { const x = fs[k]; if (x) addFile({ name: x.a.name || 'файл', data: x.a.data, size: x.a.size, src: 'card', from: s2.card.title || '' }); });
          d.close(null); paintF(); paintW(); paintFoot(); changed(); return;
        }
        const sp = e.target.closest('[data-sp]'); if (sp) { s2.sp = SP[+sp.dataset.sp]; s2.pick = new Set(); load(); return; }
        if (e.target.closest('[data-back]')) { s2.card = null; s2.pick = new Set(); paintL(); return; }
        const c = e.target.closest('[data-c]');
        if (c) {
          const card = s2.list.find(x => x.id === c.dataset.c); if (!card) return;
          if (mode === 'link') { st.link = { space: s2.sp.id, card: card.id, title: card.title || '', spaceName: s2.sp.name || '' }; d.close(null); paintO(); changed(); return; }
          s2.card = card; s2.pick = new Set(cardFiles(card).length === 1 ? [0] : []); paintL();
        }
      });
      load(); setTimeout(() => { const i = d.w.querySelector('#mcd-q'); if (i) i.focus(); }, 40);
    }
    function mailDlg() {
      const L0 = (api.items() || []).filter(i => (i.atts || []).some(a => !a.inline && a.data)).sort((a, b) => (b.id === st.fromLetter) - (a.id === st.fromLetter) || String(b.sent_at || b.created_at || '').localeCompare(String(a.sent_at || a.created_at || '')));
      const pick = new Set();
      const d = dlg(`<h3>✉ Файлы из писем</h3><input type="search" id="mcd-q" dir="auto" placeholder="Поиск: тема, отправитель, файл…"><div id="mcd-l"></div><div class="bb"><button type="button" data-v="n">Отмена</button><button type="button" class="y" data-v="y" id="mcd-y">Добавить</button></div>`);
      function paintL() {
        const qq = low(d.w.querySelector('#mcd-q').value);
        const L = L0.filter(i => !qq || low(i.subject).includes(qq) || low(api.fromOf(i)).includes(qq) || (i.atts || []).some(a => low(a.name).includes(qq))).slice(0, 25);
        d.w.querySelector('#mcd-l').innerHTML = L.map(i => `<div class="grp"><div class="mt" dir="auto">${e2(api.fromOf(i))} · ${e2(api.fdate(i.sent_at || i.created_at))}</div><div dir="auto" style="font-size:13px;margin:2px 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${e2(i.subject || '(без темы)')}</div>${(i.atts || []).filter(a => !a.inline && a.data).map(a => `<label><input type="checkbox" data-ma="${e2(i.id)}|${e2(a.id || a.data)}" ${pick.has(i.id + '|' + (a.id || a.data)) ? 'checked' : ''}> <span dir="auto">📎 ${e2(a.name || 'файл')}</span> <span class="mt">${a.size ? fmtSize(a.size) : ''}</span></label>`).join('')}</div>`).join('') || `<div class="mt">${L0.length ? 'Не нашлось' : 'В почте нет писем с файлами'}</div>`;
        d.w.querySelector('#mcd-y').textContent = 'Добавить' + (pick.size ? ' (' + pick.size + ')' : '');
      }
      d.w.querySelector('#mcd-q').addEventListener('input', paintL);
      d.w.addEventListener('change', e => { const c = e.target.closest('[data-ma]'); if (c) { c.checked ? pick.add(c.dataset.ma) : pick.delete(c.dataset.ma); d.w.querySelector('#mcd-y').textContent = 'Добавить' + (pick.size ? ' (' + pick.size + ')' : ''); } });
      d.w.addEventListener('click', e => {
        const v = e.target.closest('[data-v]'); if (!v) return;
        if (v.dataset.v === 'n') return d.close(null);
        for (const key of pick) {
          const [iid, aid] = key.split('|'); const it = L0.find(i => i.id === iid); const a = it && (it.atts || []).find(x => (x.id || x.data) === aid); if (!a) continue;
          const f = addFile({ name: a.name || 'файл', size: a.size, src: 'mail', from: it.subject || '' }); f.state = 'load';
          Promise.resolve(api.attBlob(a)).then(async b => b || blobOfData(a.data)).then(b => { if (b) { f.blob = b; f.size = b.size; f.state = 'ok'; } else f.state = 'bad'; paintF(); paintW(); });
        }
        d.close(null); paintF(); paintW(); paintFoot(); changed();
      });
      paintL(); setTimeout(() => { const i = d.w.querySelector('#mcd-q'); if (i) i.focus(); }, 40);
    }
    function quickDlg() {
      let L = quick();
      const d = dlg(`<h3>💬 Быстрые фразы</h3><div class="mt" style="margin-bottom:8px">Свои короткие фразы — вставляются туда, где стоит курсор</div><div id="mcq-l"></div><button type="button" class="sm" data-q="add" style="margin-top:4px">＋ Добавить фразу</button><div class="bb"><button type="button" data-q="n">Отмена</button><button type="button" class="y" data-q="y">Сохранить</button></div>`);
      const grab = () => { L = [...d.w.querySelectorAll('[data-qi]')].map(i => i.value); };
      function paintQ() { d.w.querySelector('#mcq-l').innerHTML = L.map((p, k) => `<div class="ql"><input type="text" dir="auto" data-qi="${k}" value="${e2(p)}" maxlength="300"><button type="button" class="sm" data-q="up" data-k="${k}" ${k ? '' : 'disabled'} aria-label="Выше">↑</button><button type="button" class="sm" data-q="dn" data-k="${k}" ${k < L.length - 1 ? '' : 'disabled'} aria-label="Ниже">↓</button><button type="button" class="sm" data-q="del" data-k="${k}" aria-label="Удалить">✕</button></div>`).join('') || '<div class="mt">Фраз нет</div>'; }
      d.w.addEventListener('click', e => {
        const b = e.target.closest('[data-q]'); if (!b) return; const a = b.dataset.q, k = +b.dataset.k;
        if (a === 'n') return d.close(null);
        grab();
        if (a === 'y') { const v = L.map(x => x.trim()).filter(Boolean); try { localStorage.setItem(QUICK, JSON.stringify(v)); } catch (_) {} T('💬 Фразы сохранены'); return d.close(null); }
        if (a === 'add') { L.push(''); paintQ(); const ins = d.w.querySelectorAll('[data-qi]'); ins[ins.length - 1].focus(); return; }
        if (a === 'del') L.splice(k, 1);
        if (a === 'up' && k > 0) [L[k - 1], L[k]] = [L[k], L[k - 1]];
        if (a === 'dn' && k < L.length - 1) [L[k + 1], L[k]] = [L[k], L[k + 1]];
        paintQ();
      });
      paintQ();
    }

    // ── закрыть / отправить ──
    let closed = false;
    function close(keep) {
      if (closed) return; closed = true; clearInterval(brPoll); closePop();
      clearTimeout(dT);
      if (keep === true) saveDraft(); else if (keep === false) { try { localStorage.removeItem(DRAFT); } catch (_) {} } // иначе черновик не трогаем
      window.removeEventListener('keydown', onKey, true); ov.remove(); OPEN = null;
    }
    async function askClose() {
      if (!st.dirty) { close(null); return; } // ничего не меняли — прежний черновик (если был) остаётся как есть
      if (isEmpty()) { close(false); return; }
      const v = await ask3('Закрыть письмо?\nЧерновик можно сохранить и продолжить потом' + (st.files.length ? ' (файлы придётся добавить заново)' : '') + '.', 'Сохранить черновик', 'Удалить', 'Остаться');
      if (v === 'a') { close(true); T('📝 Черновик сохранён'); } else if (v === 'b') close(false);
    }
    async function send() {
      const btn = ov.querySelector('[data-a="send"]');
      ['to', 'cc', 'bcc'].forEach(f => { const i = ov.querySelector(`[data-fld="${f}"] input`); const v = i && i.value.trim().replace(/[,;]$/, ''); if (v && emailOk(v) && addPerson(f, { address: v })) { i.value = ''; paintR(f); } });
      closeSug();
      const to = flat('to'), cc = flat('cc'), bcc = flat('bcc');
      if (!to.length) { rerr(cc.length || bcc.length ? 'Добавь хотя бы одного получателя в «Кому»' : 'Кому отправить? Добавь получателя'); const i = ov.querySelector('[data-fld="to"] input'); if (i) i.focus(); return; }
      const subject = $('mcmp-s').value.trim(), text = $('mcmp-t').value;
      if (st.files.some(f => f.state === 'load')) { T('Файлы ещё загружаются — подожди секунду', true); return; }
      const files = st.files.filter(f => f.state === 'ok' && f.blob), bad = st.files.filter(f => f.state === 'bad');
      if (bad.length && !(await ask('Недоступны файлы: ' + bad.map(f => f.name).join(', ') + '.\nОткрыть письмо без них?', 'Без них', 'Вернуться'))) return;
      const br = !!api.useBridge();
      if (br && totalSize() > LIM && !(await ask('Файлов на ' + fmtSize(totalSize()) + ' — больше 20 МБ, Outlook может не отправить такое письмо.\nВсё равно открыть?', 'Открыть', 'Вернуться'))) return;
      if (attWord() && !files.length && !(await ask('Отправить без файла?\nВ тексте «' + attWord() + '», а файлов нет.', 'Без файла', 'Добавить файл'))) { const b = ov.querySelector('[data-a="fmenu"]'); if (b) b.click(); return; }
      if (!subject && !(await ask('Письмо без темы. Открыть так?', 'Открыть', 'Вернуться'))) { $('mcmp-s').focus(); return; }
      if (st.defer && new Date(st.defer) <= new Date()) { st.defer = null; paintO(); }
      if (btn) btn.disabled = true;
      try {
        const now = new Date().toISOString(), id = mkId();
        const names = [...to, ...cc].map(p => p.name || p.address).join(', ');
        const myA = [...(api.myAddrs() || [])][0] || '';
        const it = { id, user_id: api.myId(), created_at: now, folder: st.wait ? 'wait' : 'read', is_read: true, from_name: '', from_addr: myA, to_list: to, cc_list: cc, sent_at: now,
          subject, body: text, notes: [], atts: [], orig: null, file_name: '', msg_key: 'new:' + id, message_id: null, in_reply_to: null, refs: [],
          flow: { path: [{ at: now, t: ('✉ Моё новое письмо → ' + names + (br ? '' : ' (через почтовую программу)') + (bcc.length ? ' · скрытая копия: ' + bcc.length : '')).slice(0, 300) }] } };
        if (br && files.length) it.flow.path.push({ at: now, t: ('📎 Файлы: ' + files.map(f => f.name).join(', ')).slice(0, 300) });
        if (br && st.defer) it.flow.path.push({ at: now, t: '🕓 Outlook отправит ' + fwhen(st.defer) });
        if (br) {
          const job = { kind: 'new', to, cc, bcc, subject, text }; if (st.defer) job.defer = st.defer;
          if (!(await api.bridgeJob(it, job, 'новое письмо', null, files.map(f => ({ name: f.name, blob: f.blob }))))) { if (btn) btn.disabled = false; return; }
        } else {
          const q = [cc.length ? 'cc=' + cc.map(p => encodeURIComponent(p.address)).join(',') : '', bcc.length ? 'bcc=' + bcc.map(p => encodeURIComponent(p.address)).join(',') : '', 'subject=' + encodeURIComponent(subject), text ? 'body=' + encodeURIComponent(text) : ''].filter(Boolean).join('&');
          api.goMail('mailto:' + to.map(p => encodeURIComponent(p.address)).join(',') + '?' + q);
        }
        await api.addItem(it);
        if (st.link) { // связь с карточкой: запись в карточке (письмо там видно; ответы — по связи письма)
          const sp = (typeof spaces !== 'undefined' && Array.isArray(spaces) ? spaces : []).find(s => s.id === st.link.space);
          let ok = false;
          if (sp) { try { ok = await api.addToCard(it, { text: '✉ Письмо «' + (subject || 'без темы') + '» → ' + names, space: sp, cardId: st.link.card, title: '', cat: null, deadline: null, files: [], asg: null }); } catch (_) { ok = false; } }
          if (!ok) { it.flow.links = [...(it.flow.links || []), { card: st.link.card, space: st.link.space, spaceName: st.link.spaceName || '', title: st.link.title || '', entry: null, done: false, at: now }]; }
        }
        if (st.wait) { const until = st.wait > 0 ? new Date(Date.now() + st.wait * 864e5).toISOString() : null; await api.waitSet(it, until); }
        await api.save(it);
        close(false);
        T(br ? '📨 Письмо открывается в Outlook — проверь и нажми «Отправить»' : '✉ Письмо открыто в почтовой программе' + (st.files.length ? ' — файлы приложи там' : ''));
        if (api.isOpen()) api.open(it.id);
      } catch (e) { if (btn) btn.disabled = false; T('Не получилось открыть письмо: ' + ((e && e.message) || e), true); }
    }

    // ── события ──
    function onKey(e) {
      if (closed) return;
      const tops = [...document.querySelectorAll('body > div[style*="z-index:2000"], body > div[style*="z-index: 2000"]')], top = tops[tops.length - 1];
      if (e.key === 'Escape') {
        const d = DLG.find(x => x.w === top); if (d) { e.preventDefault(); e.stopImmediatePropagation(); d.close(null); return; }
        if (top !== ov) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (POP) { closePop(); return; }
        if (SUG.list.length) { closeSug(); return; }
        askClose(); return;
      }
      if (top !== ov) return;
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopImmediatePropagation(); send(); }
    }
    window.addEventListener('keydown', onKey, true);
    ov.addEventListener('keydown', e => {
      const i = e.target; if (!i || !i.matches || !i.matches('.mrf input')) return;
      const f = i.dataset.f;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!SUG.list.length) { paintSug(f, i.value); return; } e.preventDefault(); SUG.k = (SUG.k + (e.key === 'ArrowDown' ? 1 : -1) + SUG.list.length) % SUG.list.length; ov.querySelectorAll('.sg [data-sk]').forEach(x => x.classList.toggle('on', +x.dataset.sk === SUG.k)); return; }
      if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === ',' || e.key === ';' || (e.key === 'Tab' && i.value.trim())) {
        const v = i.value.trim().replace(/[,;]$/, ''); if (!v) { if (e.key === 'Enter') e.preventDefault(); return; }
        e.preventDefault();
        if (SUG.list.length && SUG.f === f && (!emailOk(v) || e.key === 'Enter')) { pickSug(SUG.k); return; }
        if (emailOk(v)) { if (addPerson(f, { address: v })) { i.value = ''; changed(); } paintR(f); closeSug(); return; }
        rerr('Нет такого человека в записной книжке — впиши адрес почты'); return;
      }
      if (e.key === 'Backspace' && !i.value && st[f].length) { st[f].pop(); paintR(f); changed(); }
    });
    ov.addEventListener('input', e => {
      const t = e.target;
      if (t.matches('.mrf input')) { SUG.k = 0; rerr(''); if (t.value.trim()) paintSug(t.dataset.f, t.value); else closeSug(); return; }
      if (t.id === 'mcmp-s' || t.id === 'mcmp-t') { changed(); paintW(); }
    });
    ov.addEventListener('focusin', e => { const t = e.target; if (t.matches && t.matches('.mrf input') && t.value.trim()) { SUG.k = 0; paintSug(t.dataset.f, t.value); } });
    ov.addEventListener('focusout', e => {
      const t = e.target;
      if (t.id === 'mcmp-t') caret = [t.selectionStart, t.selectionEnd];
      if (t.matches && t.matches('.mrf input')) setTimeout(() => {
        if (closed || (document.activeElement && document.activeElement.closest && document.activeElement.closest(`[data-row="${t.dataset.f}"]`))) return;
        const v = t.value.trim().replace(/[,;]$/, ''); if (v && emailOk(v) && document.body.contains(t)) { if (addPerson(t.dataset.f, { address: v })) { t.value = ''; changed(); paintR(t.dataset.f); } }
        if (SUG.f === t.dataset.f) closeSug();
      }, 150);
    });
    ov.addEventListener('mousedown', e => { if (e.target.closest('.sg')) e.preventDefault(); });
    $('mcmp-fi').addEventListener('change', e => { [...(e.target.files || [])].forEach(f => addFile({ name: f.name, blob: f, src: 'pc' })); e.target.value = ''; paintF(); paintW(); paintFoot(); changed(); });
    ov.addEventListener('click', async e => {
      if (e.target === ov) return; // фон: не закрываем — легко потерять письмо
      if (POP && !e.target.closest('.pop') && !e.target.closest('[data-a$="menu"],[data-a="defer"]')) closePop();
      const sk = e.target.closest('[data-sk]'); if (sk) { pickSug(+sk.dataset.sk); return; }
      const fld = e.target.closest('.mrf');
      const x = e.target.closest('[data-x]'); if (x && fld) { st[fld.dataset.fld].splice(+x.dataset.x, 1); paintR(fld.dataset.fld); changed(); return; }
      const gx = e.target.closest('[data-gx]'); if (gx) { const f = gx.closest('[data-row]').dataset.row, [k, j] = gx.dataset.gx.split(':').map(Number); const g = st[f][k]; g.people.splice(j, 1); if (!g.people.length) st[f].splice(k, 1); paintR(f); changed(); return; }
      const gsp = e.target.closest('[data-gsp]'); if (gsp) { const f = gsp.closest('[data-row]').dataset.row, k = +gsp.dataset.gsp; const g = st[f][k]; st[f].splice(k, 1, ...g.people.map(p => ({ t: 'p', name: p.name, address: low(p.address) }))); paintR(f); changed(); return; }
      const g = e.target.closest('[data-g]'); if (g && fld) { const r = st[fld.dataset.fld][+g.dataset.g]; r.open = !r.open; paintR(fld.dataset.fld); return; }
      if (fld && e.target === fld) { const i = fld.querySelector('input'); if (i) i.focus(); return; }
      const fx = e.target.closest('[data-fx]'); if (fx) { st.files = st.files.filter(f => f.id !== fx.dataset.fx); paintF(); paintW(); paintFoot(); changed(); return; }
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'cancel') return askClose();
      if (a === 'keep') { close(true); T('📝 Черновик сохранён — «✉ Новое письмо» предложит продолжить'); return; }
      if (a === 'send') return send();
      if (a === 'showcc' || a === 'showbcc') { st[a === 'showcc' ? 'showCc' : 'showBcc'] = true; paintAllR(); const i = ov.querySelector(`[data-fld="${a === 'showcc' ? 'cc' : 'bcc'}"] input`); if (i) i.focus(); return; }
      if (a === 'brstart') { try { api.bridgeLaunch(); } catch (_) {} T('▶ Запускаю мост Outlook…'); return; }
      if (a === 'unlink') { st.link = null; paintO(); changed(); return; }
      if (a === 'link') return cardDlg('link');
      if (a === 'undefer') { st.defer = null; paintO(); changed(); return; }
      if (a === 'fmenu') {
        if (POP && POP.dataset.k === 'f') return closePop();
        pop(b, `<button type="button" data-p="pc">💻 С компьютера</button><button type="button" data-p="card">🗂 Из карточки</button><button type="button" data-p="mail">✉ Из письма</button>`, v => { closePop(); if (v === 'pc') $('mcmp-fi').click(); else if (v === 'card') cardDlg('files'); else mailDlg(); }).dataset.k = 'f';
        return;
      }
      if (a === 'wmenu') {
        if (POP && POP.dataset.k === 'w') return closePop();
        pop(b, WAITD.map(([v, l]) => `<button type="button" data-p="${v}" class="${st.wait === v ? 'on' : ''}">${v ? '⏳ Жду ответа · ' + e2(l) : '— Не ждать ответа'}</button>`).join('') + '<hr><div class="mt" style="font-size:12px;color:var(--t3);padding:4px 10px">Письмо сразу попадёт в «Жду ответа»</div>', v => { st.wait = +v; closePop(); paintO(); changed(); }).dataset.k = 'w';
        return;
      }
      if (a === 'qmenu') {
        if (POP && POP.dataset.k === 'q') return closePop();
        const Q = quick();
        pop(b, Q.map((p, k) => `<button type="button" data-p="${k}"><span class="ph" dir="auto">${e2(p)}</span></button>`).join('') + (Q.length ? '<hr>' : '') + '<button type="button" data-p="edit">✎ Изменить фразы</button>', v => { closePop(); if (v === 'edit') quickDlg(); else insertText(Q[+v]); }).dataset.k = 'q';
        return;
      }
      if (a === 'defer') {
        if (POP && POP.dataset.k === 'd') return closePop();
        if (!api.useBridge()) { T('Отправить позже можно только через мост Outlook', true); return; }
        const loc = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        const tm = new Date(); tm.setDate(tm.getDate() + 1); tm.setHours(8, 0, 0, 0);
        const ev = new Date(); ev.setHours(18, 0, 0, 0);
        const P = [...(ev > new Date(Date.now() + 15 * 60e3) ? [['ev', 'Сегодня в 18:00', ev]] : []), ['tm', 'Завтра в 08:00', tm]];
        const p = pop(b, P.map(x => `<button type="button" data-p="${x[0]}">🕓 ${x[1]}</button>`).join('') + `<hr><div style="padding:4px 6px"><input type="datetime-local" id="mcmp-dt" min="${loc(new Date())}" value="${loc(tm)}"><button type="button" data-p="set" style="justify-content:center;border:1px solid var(--b1)">Готово</button></div>`, v => {
          let d = null; if (v === 'set') d = new Date(p.querySelector('#mcmp-dt').value); else d = (P.find(x => x[0] === v) || [])[2];
          if (!d || isNaN(d) || d <= new Date()) { T('Выбери время в будущем', true); return; }
          st.defer = d.toISOString(); closePop(); paintO(); changed();
        }); p.dataset.k = 'd';
        return;
      }
    });

    paintAllR(); paintF(); paintW(); paintO(); paintFoot();
    (o.files || []).forEach(f => f && addFile({ name: f.name, blob: f.blob, data: f.data, size: f.size, src: f.src || (f.blob ? 'pc' : 'card'), from: f.from || (o.card && o.card.title) || '' }));
    if ((o.files || []).length) { paintF(); paintW(); paintFoot(); }
    setTimeout(() => { const i = st.to.length ? (subj0 ? $('mcmp-t') : $('mcmp-s')) : ov.querySelector('[data-fld="to"] input'); if (i) i.focus(); }, 60);
    return true;
  }
  window.mcMailCompose = function (o) { try { return compose(o).catch(e => { OPEN = null; T('Не удалось открыть окно письма: ' + ((e && e.message) || e), true); }); } catch (e) { return Promise.resolve(); } };
})();
