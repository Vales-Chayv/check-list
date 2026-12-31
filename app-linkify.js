// ═══════════════════════════════════════════
//  ССЫЛКИ, ПОЧТА И ТЕЛЕФОНЫ В ТЕКСТЕ (31 декабря 2026)
//  Только режим чтения: карточка (записи, заметки), чаты и стикеры, события календаря.
//  window.mcLinkifyHtml(escapedHtml) → строка: уже экранированный HTML (esc()/sanitizeRich()) → с <a>/<span class="mc-lk">
//  window.mcLinkifyEl(element)       → то же прямо в готовом DOM (только текстовые узлы, без innerHTML)
//  Нажатие: ссылка — новая вкладка (в APK — системный браузер); почта — меню «Написать / Досье / Копировать»;
//  телефон — меню «Позвонить / WhatsApp / Копировать».
// ═══════════════════════════════════════════
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : {};
  const D = typeof document !== 'undefined' ? document : null;

  // ── поиск ──
  const TLD = 'com|net|org|il|ru|info|io|biz|edu|gov|ua|uk|de|eu|us|by|kz|uz|me|app|dev|tv|co';
  const URL_CH = '[^\\s<>"\'«»\\u00a0\\u200e\\u200f\\u202a-\\u202e]';
  const RE = new RegExp(
    '(https?:\\/\\/' + URL_CH + '+)' +                                                  // 1 полная ссылка
    '|([A-Za-z0-9][A-Za-z0-9._%+\\-]*@[A-Za-z0-9](?:[A-Za-z0-9\\-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9\\-]*[A-Za-z0-9])?)*\\.[A-Za-z]{2,24})' + // 2 почта
    '|(www\\.[A-Za-z0-9\\-]+(?:\\.[A-Za-z0-9\\-]+)+(?:[:/?#]' + URL_CH + '*)?)' +       // 3 www.
    '|((?:[A-Za-z0-9](?:[A-Za-z0-9\\-]{0,61}[A-Za-z0-9])?\\.)+(?:' + TLD + ')(?![A-Za-z0-9\\-@])(?:[:/?#]' + URL_CH + '*)?)' + // 4 домен без www
    '|(\\+\\d{1,3}(?:[ \\-.]?\\(?\\d{1,4}\\)?){2,6}' +                                   // 5 телефон: международный
    '|0[5-7]\\d[ \\-]?\\d{3}[ \\-]?\\d{4}' +                                              //   мобильный / 07X
    '|0[234689][ \\-]?\\d{3}[ \\-]?\\d{4}' +                                              //   городской
    '|1[ \\-]?[78]00[ \\-]?\\d{2,3}[ \\-]?\\d{3,4})',                                    //   1-800 / 1-700
    'gi');
  const WORD = /[\p{L}\p{N}_]/u;
  const trimTail = u => {
    for (;;) {
      const c = u.slice(-1);
      if (!c) return u;
      if (c === ')' && u.split('(').length > u.split(')').length - 1) return u; // (…) внутри ссылки — часть её
      if (!/[.,;:!?)\]}'"»…\u05be]/.test(c)) return u;
      u = u.slice(0, -1);
    }
  };
  function safelinks(u) {
    try {
      const x = new URL(u);
      if (/(^|\.)safelinks\.protection\.outlook\.com$/i.test(x.hostname)) { const r = x.searchParams.get('url'); if (r && /^https?:\/\//i.test(r)) return r; }
    } catch (e) {}
    return u;
  }
  function shortUrl(u, typed) {
    const s = String(typed || u);
    if (s.length <= 48) return s;
    const ns = s.replace(/^https?:\/\//i, '');
    const host = ns.split(/[/?#]/)[0];
    if (ns.length <= 44) return ns;
    return ns.slice(0, Math.max(host.length + 14, 38)) + '…';
  }
  const digits = s => String(s).replace(/\D/g, '');
  function telIntl(raw) { // → номер для tel:/wa.me (только цифры, международный вид); null — не телефон
    const d = digits(raw);
    if (/^\s*\+/.test(raw)) return (d.length >= 9 && d.length <= 15) ? d : null;
    if (/^1[78]00/.test(d)) return d.length >= 9 ? d : null;
    if (/^0[5-7]\d{8}$/.test(d)) return '972' + d.slice(1);
    if (/^0[234689]\d{7}$/.test(d) && /\D/.test(raw.trim())) return '972' + d.slice(1); // городской — только с разделителем: 9 цифр подряд бывают номером ת.ז.
    return null;
  }
  // text — обычный текст (без сущностей); → [{s,e,k:'url'|'mail'|'tel', href, show, title, v}]
  function scan(text) {
    const out = [];
    if (!text || !/[.@\d]/.test(text)) return out;
    RE.lastIndex = 0;
    let m;
    while ((m = RE.exec(text))) {
      const st = m.index, prev = st > 0 ? text[st - 1] : '';
      let raw = m[0], ok = true, item = null;
      if (m[1] || m[3] || m[4]) {
        if (prev && (WORD.test(prev) || /[@.\/\-:%=&?#~+]/.test(prev))) ok = false;
        raw = trimTail(raw);
        if (ok && m[4]) { const lab = raw.split('.')[0]; if ((lab.length < 2 && !/[/?#]/.test(raw)) || /^\d+$/.test(lab)) ok = false; } // «t.me/канал» — можно, «b.ru» — нет
        if (ok && raw.length >= 4) {
          let href = m[1] ? raw : 'http://' + raw;
          const real = safelinks(href);
          let show = raw, title = href;
          if (real !== href) { href = real; title = real; show = shortUrl(real, real.replace(/^https?:\/\//i, '')); }
          else show = shortUrl(href, raw);
          try { const x = new URL(href); if (!/^https?:$/.test(x.protocol) || !x.hostname) ok = false; } catch (e) { ok = false; }
          if (ok) item = { k: 'url', href, show, title };
        } else ok = false;
      } else if (m[2]) {
        if (prev && /[A-Za-z0-9._%+]/.test(prev)) ok = false; // «ל-ron@…» — дефис перед адресом допустим
        raw = raw.replace(/[.\-]+$/, '');
        if (ok) item = { k: 'mail', v: raw.toLowerCase(), show: raw, title: raw };
      } else if (m[5]) {
        raw = raw.replace(/[ \-.(]+$/, '');
        const nx = text[st + raw.length] || '';
        if (prev && (WORD.test(prev) || /[+.\/\-,]/.test(prev))) ok = false;
        if (nx && (WORD.test(nx) || (/[.\/\-,:]/.test(nx) && /\d/.test(text[st + raw.length + 1] || '')))) ok = false;
        if (/[(]/.test(raw) && !/\)/.test(raw)) ok = false;
        const v = ok ? telIntl(raw) : null;
        if (v) item = { k: 'tel', v, show: raw, title: raw };
        else ok = false;
      }
      if (!ok || !item) { RE.lastIndex = st + 1; continue; }
      item.s = st; item.e = st + raw.length;
      out.push(item);
      RE.lastIndex = item.e;
    }
    return out;
  }

  // ── строка HTML ──
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const e2 = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', '#39': "'" };
  function decode(seg) { // → {t: текст, p: позиции в seg для каждого символа t (+ конец)}
    let t = '', p = [];
    for (let i = 0; i < seg.length;) {
      if (seg[i] === '&') {
        const mm = /^&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,8});/i.exec(seg.slice(i, i + 12));
        if (mm) {
          const n = mm[1].toLowerCase(); let ch = null;
          if (n[0] === '#') { const cp = n[1] === 'x' ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10); try { if (cp > 0 && cp <= 0x10ffff) ch = String.fromCodePoint(cp); } catch (e) {} }
          else if (NAMED[n]) ch = NAMED[n];
          if (ch != null) { for (let k = 0; k < ch.length; k++) p.push(i); t += ch; i += mm[0].length; continue; }
        }
      }
      p.push(i); t += seg[i]; i++;
    }
    p.push(seg.length);
    return { t, p };
  }
  function tagHTML(it) {
    if (it.k === 'url') return '<a class="mc-lk" href="' + e2(it.href) + '" target="_blank" rel="noopener noreferrer" dir="ltr" title="' + e2(it.title) + '">' + e2(it.show) + '</a>';
    if (it.k === 'mail') return '<span class="mc-lk mc-lk-m" role="link" tabindex="0" dir="ltr" data-mc-mail="' + e2(it.v) + '" title="' + e2(it.title) + '">' + e2(it.show) + '</span>';
    return '<span class="mc-lk mc-lk-p" role="link" tabindex="0" dir="ltr" data-mc-tel="' + e2(it.v) + '" title="' + e2(it.title) + '">' + e2(it.show) + '</span>';
  }
  function linkSeg(seg) {
    if (!seg || !/[.@\d]/.test(seg)) return seg;
    const d = decode(seg), list = scan(d.t);
    if (!list.length) return seg;
    let o = '', last = 0;
    for (const it of list) { o += seg.slice(last, d.p[it.s]) + tagHTML(it); last = d.p[it.e]; }
    return o + seg.slice(last);
  }
  const SKIP_TAG = /^(a|button|code|pre|script|style|textarea|select|option|title|svg)$/;
  function linkifyHtml(html) {
    if (html == null) return '';
    const s = String(html);
    if (!/[.@\d]/.test(s)) return s;
    try {
      const parts = s.split(/(<[^>]*>)/);
      const stack = []; // открытые теги, внутри которых ссылки не делаем (и span, чтобы знать, какой закрылся)
      let skip = 0, out = '';
      for (const part of parts) {
        if (!part) continue;
        if (part[0] === '<' && part[part.length - 1] === '>') {
          out += part;
          const mm = /^<\s*(\/)?\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(part);
          if (!mm) continue;
          const nm = mm[2].toLowerCase(), close = !!mm[1];
          if (nm !== 'span' && !SKIP_TAG.test(nm)) continue;
          if (/\/\s*>$/.test(part) && !close) continue;
          if (!close) {
            const sk = SKIP_TAG.test(nm) || (nm === 'span' && /\bmc-lk\b|contenteditable/i.test(part));
            stack.push({ nm, sk }); if (sk) skip++;
          } else {
            for (let i = stack.length - 1; i >= 0; i--) if (stack[i].nm === nm) { const x = stack.splice(i); x.forEach(y => { if (y.sk) skip--; }); break; }
          }
          continue;
        }
        out += skip > 0 ? part : linkSeg(part);
      }
      return out;
    } catch (e) { return s; }
  }

  // ── готовый DOM ──
  const SKIP_SEL = 'a,button,input,textarea,select,option,code,pre,script,style,svg,[contenteditable]:not([contenteditable="false"]),.mc-lk,[data-mc-nolink],.editing,.is-editing';
  function linkifyEl(root) {
    try {
      if (!root || !D || !root.nodeType) return;
      if (root.nodeType === 1 && ((root.closest && root.closest(SKIP_SEL)) || root.isContentEditable)) return;
      const nodes = [];
      const tw = D.createTreeWalker(root, 4 /* SHOW_TEXT */);
      while (tw.nextNode()) {
        const n = tw.currentNode, pe = n.parentElement;
        if (!n.nodeValue || !/[.@\d]/.test(n.nodeValue) || !pe) continue;
        if (pe.closest(SKIP_SEL) || pe.isContentEditable) continue;
        nodes.push(n);
      }
      for (const n of nodes) {
        const v = n.nodeValue, list = scan(v);
        if (!list.length) continue;
        const fr = D.createDocumentFragment();
        let last = 0;
        for (const it of list) {
          if (it.s > last) fr.appendChild(D.createTextNode(v.slice(last, it.s)));
          let el;
          if (it.k === 'url') { el = D.createElement('a'); el.setAttribute('href', it.href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); el.className = 'mc-lk'; }
          else { el = D.createElement('span'); el.className = 'mc-lk ' + (it.k === 'mail' ? 'mc-lk-m' : 'mc-lk-p'); el.setAttribute('role', 'link'); el.setAttribute('tabindex', '0'); el.setAttribute(it.k === 'mail' ? 'data-mc-mail' : 'data-mc-tel', it.v); }
          el.setAttribute('dir', 'ltr'); el.setAttribute('title', it.title); el.textContent = it.show;
          fr.appendChild(el); last = it.e;
        }
        if (last < v.length) fr.appendChild(D.createTextNode(v.slice(last)));
        n.parentNode.replaceChild(fr, n);
      }
    } catch (e) {}
  }

  W.mcLinkifyHtml = linkifyHtml;
  W.mcLinkifyEl = linkifyEl;
  if (!D) { W.__mcLinkifyScan = scan; return; } // node-тесты

  // ── стиль ──
  (function css() {
    if (D.getElementById('mc-lk-css')) return;
    const st = D.createElement('style'); st.id = 'mc-lk-css';
    st.textContent =
      '.mc-lk{color:var(--accent,#e8c56a);cursor:pointer;text-decoration:underline;text-decoration-color:rgba(232,197,106,.4);text-underline-offset:2px;overflow-wrap:anywhere;word-break:break-word;border-radius:3px}' +
      '.mc-lk:hover,.mc-lk:focus-visible{text-decoration-color:currentColor;outline:none;background:rgba(232,197,106,.1)}' +
      '.mc-lk-m,.mc-lk-p{text-decoration-style:dotted}.mc-lk-p{white-space:nowrap}' +
      // стикеры чата (свой цвет фона, светлый или тёмный текст) — цвет текста, но всегда подчёркнуто
      '[id^="stk_"] .mc-lk{color:inherit;text-decoration-color:currentColor;font-weight:600}' +
      '[id^="stk_"] .mc-lk:hover{background:rgba(127,127,127,.18)}' +
      '#mc-lk-ov .mlm{position:absolute;min-width:220px;max-width:calc(100vw - 16px);background:var(--s1,#1a1a1a);border:1px solid var(--b2,rgba(255,255,255,.26));border-radius:12px;box-shadow:0 10px 32px rgba(0,0,0,.6);padding:6px;box-sizing:border-box;font-family:inherit}' +
      '#mc-lk-ov .mlh{font-size:12px;color:var(--t3,#707070);padding:6px 10px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid var(--b1,rgba(255,255,255,.16));margin-bottom:4px}' +
      '#mc-lk-ov button{display:flex;align-items:center;gap:10px;width:100%;min-height:40px;background:none;border:none;border-radius:8px;color:var(--t1,#f0f0f0);font-size:14px;text-align:left;padding:8px 10px;cursor:pointer;font-family:inherit}' +
      '#mc-lk-ov button:hover,#mc-lk-ov button:focus-visible{background:var(--s2,#242424);outline:none}' +
      '#mc-lk-ov button .i{width:20px;text-align:center;flex-shrink:0}';
    (D.head || D.documentElement).appendChild(st);
  })();

  // ── действия ──
  const isNative = () => { try { return typeof W.isNativeApp === 'function' && !!W.isNativeApp(); } catch (e) { return false; } };
  const toastMsg = (m, bad) => { try { if (typeof W.toast === 'function') W.toast(m, !!bad); else if (typeof toast === 'function') toast(m, !!bad); } catch (e) {} };
  function clickHref(href, blank) {
    const a = D.createElement('a'); a.href = href;
    if (blank) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    a.style.display = 'none'; D.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 0);
  }
  function openExt(url) {
    try {
      const B = isNative() && W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.Browser;
      if (B && typeof B.open === 'function') { B.open({ url }); return; }
    } catch (e) {}
    clickHref(url, true);
  }
  async function copy(txt) {
    let ok = false;
    try { if (navigator.clipboard && W.isSecureContext !== false) { await navigator.clipboard.writeText(txt); ok = true; } } catch (e) {}
    if (!ok) try { const ta = D.createElement('textarea'); ta.value = txt; ta.setAttribute('style', 'position:fixed;left:-9999px;top:0;opacity:0'); D.body.appendChild(ta); ta.select(); ok = D.execCommand('copy'); ta.remove(); } catch (e) {}
    toastMsg(ok ? 'Скопировано' : 'Не удалось скопировать', !ok);
  }
  let _mailLoad = null;
  function mailReady() { // почтовый модуль грузится в index.html; если его нет (другая страница) — подгружаем так же, тегом script
    if (W.mcMailApi) return Promise.resolve(true);
    if (!_mailLoad) _mailLoad = new Promise(res => {
      try {
        const sc = D.createElement('script'); sc.src = 'app-mail-eml.js';
        const tm = setTimeout(() => res(!!W.mcMailApi), 6000);
        sc.onload = () => { clearTimeout(tm); res(!!W.mcMailApi); }; sc.onerror = () => { clearTimeout(tm); _mailLoad = null; res(false); };
        D.head.appendChild(sc);
      } catch (e) { res(false); }
    });
    return _mailLoad;
  }
  async function writeMail(addr) {
    try { if (await mailReady() && W.mcMailApi && typeof W.mcMailApi.compose === 'function') { await W.mcMailApi.compose({ to: [{ name: '', address: addr }] }); return; } } catch (e) {}
    clickHref('mailto:' + addr, false);
  }
  async function dossier(addr) {
    try { if (await mailReady() && W.mcMailApi && typeof W.mcMailApi.person === 'function') { await W.mcMailApi.person({ address: addr }); return; } } catch (e) {}
    toastMsg('Досье доступно в почте', true);
  }
  const telShow = v => v.startsWith('972') ? '+' + v : (/^1[78]00/.test(v) ? v : '+' + v);

  // ── меню ──
  function closeMenu() {
    const ov = D.getElementById('mc-lk-ov'); if (!ov) return;
    ov.remove(); D.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', closeMenu); D.removeEventListener('scroll', onScroll, true);
    try { if (_from && _from.isConnected) _from.focus({ preventScroll: true }); } catch (e) {}
    _from = null;
  }
  let _from = null;
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const bs = [...D.querySelectorAll('#mc-lk-ov button')]; if (!bs.length) return;
      e.preventDefault(); const i = bs.indexOf(D.activeElement);
      bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus();
    }
  }
  function place() { // меню у ссылки; прокрутили так, что ссылки не видно, — закрываем
    const ov = D.getElementById('mc-lk-ov'), box = ov && ov.querySelector('.mlm'); if (!box || !_from) return;
    if (!_from.isConnected) { closeMenu(); return; }
    const r = _from.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    if (r.bottom < 0 || r.top > vh || (!r.width && !r.height)) { closeMenu(); return; }
    const bw = box.offsetWidth, bh = box.offsetHeight;
    let left = r.left; if (left + bw > vw - 8) left = vw - 8 - bw; left = Math.max(8, left);
    let top = r.bottom + 6; if (top + bh > vh - 8) top = r.top - 6 - bh; top = Math.max(8, Math.min(top, vh - 8 - bh));
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }
  function onScroll(e) { if (e.target && e.target.closest && e.target.closest('#mc-lk-ov')) return; place(); }
  function zOver(el) { // меню поверх окна, в котором ссылка (у некоторых окон z-index выше 2000)
    let z = 2000;
    for (let p = el; p && p !== D.body && p.nodeType === 1; p = p.parentElement) {
      const cs = getComputedStyle(p); const v = parseInt(cs.zIndex, 10);
      if (cs.position !== 'static' && v >= z) z = v + 1;
    }
    return z;
  }
  function openMenu(el, head, items) {
    closeMenu();
    _from = el;
    const ov = D.createElement('div'); ov.id = 'mc-lk-ov';
    ov.setAttribute('style', 'position:fixed;inset:0;z-index:' + zOver(el) + ';background:transparent');
    const box = D.createElement('div'); box.className = 'mlm'; box.setAttribute('role', 'menu');
    const h = D.createElement('div'); h.className = 'mlh'; h.setAttribute('dir', 'ltr'); h.textContent = head; box.appendChild(h);
    items.forEach(([ico, lbl, fn]) => {
      const b = D.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      const i = D.createElement('span'); i.className = 'i'; i.textContent = ico;
      const t = D.createElement('span'); t.textContent = lbl;
      b.append(i, t);
      b.addEventListener('click', ev => { ev.stopPropagation(); closeMenu(); try { fn(); } catch (e) {} });
      box.appendChild(b);
    });
    ov.appendChild(box);
    ov.addEventListener('click', ev => { if (ev.target === ov) { ev.stopPropagation(); closeMenu(); } });
    ov.addEventListener('contextmenu', ev => { if (ev.target === ov) { ev.preventDefault(); closeMenu(); } });
    D.body.appendChild(ov);
    place();
    D.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', closeMenu); D.addEventListener('scroll', onScroll, true);
    const fb = box.querySelector('button'); if (fb) try { fb.focus({ preventScroll: true }); } catch (e) {}
  }
  function mailMenu(el) {
    const a = el.getAttribute('data-mc-mail'); if (!a) return;
    openMenu(el, a, [
      ['✉', 'Написать письмо', () => writeMail(a)],
      ['👤', 'Досье', () => dossier(a)],
      ['⧉', 'Копировать', () => copy(a)]
    ]);
  }
  function telMenu(el) {
    const v = el.getAttribute('data-mc-tel'); if (!v) return;
    const shown = el.textContent || telShow(v);
    openMenu(el, shown, [
      ['📞', 'Позвонить', () => clickHref('tel:' + (/^1[78]00/.test(v) ? v : '+' + v), false)],
      ['💬', 'WhatsApp', () => openExt('https://wa.me/' + v)],
      ['⧉', 'Копировать', () => copy(shown.trim())]
    ]);
  }
  const swiped = el => { const sc = el.closest && el.closest('.swipe-content'); if (!sc) return false; const tr = sc.style.transform || ''; return /translateX\(\s*-?[1-9]/.test(tr); };
  const selecting = el => { try { const s = W.getSelection && W.getSelection(); return !!(s && !s.isCollapsed && String(s).trim() && s.containsNode(el, true)); } catch (e) { return false; } };
  function act(el, e) {
    if (el.closest('[contenteditable]:not([contenteditable="false"])')) return false; // в редакторе — обычный текст
    e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    if (el.tagName === 'A') {
      if (swiped(el) || selecting(el)) { e.preventDefault(); return true; }
      const href = el.getAttribute('href') || '';
      if (isNative()) { e.preventDefault(); openExt(href); }
      return true; // в браузере — обычный переход по <a target=_blank>
    }
    e.preventDefault();
    if (swiped(el) || selecting(el)) return true;
    if (el.hasAttribute('data-mc-mail')) mailMenu(el); else telMenu(el);
    return true;
  }
  D.addEventListener('click', e => {
    const el = e.target && e.target.closest && e.target.closest('.mc-lk');
    if (!el || e.button > 0) return;
    act(el, e);
  }, true);
  D.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target && e.target.classList && e.target.classList.contains('mc-lk') && e.target.tagName !== 'A' ? e.target : null;
    if (el) act(el, e);
  }, true);
})();
