// ═══════════════════════════════════════════════════════════════════
//  ПИСЬМО «КАК В OUTLOOK» (31 декабря 2026)
//  window.mcMailRich(blob, fileName, el, opt) → Promise<{ ok, inlineIds, reason? }>
//  Показывает настоящее HTML-письмо (.eml / .msg): таблицы, картинки подписи (cid:), ссылки, иврит справа налево.
//  Письмо рисуется в <iframe sandbox> без скриптов, на белом «листе», высота — по содержимому.
//  .msg: HTML берётся из bodyHtml / html, а если Outlook хранит его только внутри сжатого RTF —
//  распаковка LZFu (MS-OXRTFCP) и извлечение HTML из RTF (\fromhtml1, MS-OXRTFEX) здесь же.
//  Картинки из интернета по умолчанию скрыты (приватность и трафик): полоса «Показать» над письмом.
//  Нет HTML или ошибка → { ok:false } и ничего не рисуется (остаётся обычный текст письма).
// ═══════════════════════════════════════════════════════════════════
(function () {
  'use strict';

  let _pm = null, _mr = null;
  const libPM = async () => _pm || (_pm = (await import('./lib-postal-mime.js')).default);
  const libMR = async () => _mr || (_mr = (await import('./lib-msgreader.js')).default);

  // ── кодировки ──
  const CP = {
    437: 'ibm866', 708: 'iso-8859-6', 720: 'ibm866', 866: 'ibm866', 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5',
    1250: 'windows-1250', 1251: 'windows-1251', 1252: 'windows-1252', 1253: 'windows-1253', 1254: 'windows-1254', 1255: 'windows-1255',
    1256: 'windows-1256', 1257: 'windows-1257', 1258: 'windows-1258', 10000: 'macintosh', 10007: 'x-mac-cyrillic', 20127: 'windows-1252',
    20866: 'koi8-r', 21866: 'koi8-u', 28591: 'windows-1252', 28592: 'iso-8859-2', 28595: 'iso-8859-5', 28596: 'iso-8859-6', 28597: 'iso-8859-7',
    28598: 'iso-8859-8', 38598: 'iso-8859-8-i', 28599: 'windows-1254', 28605: 'iso-8859-15', 50220: 'iso-2022-jp', 50221: 'iso-2022-jp',
    50222: 'iso-2022-jp', 51932: 'euc-jp', 51949: 'euc-kr', 52936: 'gbk', 54936: 'gb18030', 65001: 'utf-8', 1200: 'utf-16le', 1201: 'utf-16be'
  };
  // \fcharsetN → кодовая страница (только «не западные»; остальные идут по \ansicpg)
  const CHARSET_CP = { 77: 10000, 128: 932, 129: 949, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 222: 874, 238: 1250 };
  function decoder(cp) {
    const lbl = CP[+cp] || 'windows-1252';
    try { return new TextDecoder(lbl); } catch (e) { return new TextDecoder('windows-1252'); }
  }
  const toU8 = c => c instanceof Uint8Array ? c : (c instanceof ArrayBuffer ? new Uint8Array(c) : (c && c.buffer ? new Uint8Array(c.buffer, c.byteOffset || 0, c.byteLength) : new Uint8Array(0)));

  // ── LZFu: сжатый RTF Outlook (MS-OXRTFCP) ──
  const LZ_PRE = '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx';
  function lzfu(src) {
    src = toU8(src);
    if (src.length < 16) return null;
    const u32 = o => (src[o] | (src[o + 1] << 8) | (src[o + 2] << 16) | (src[o + 3] << 24)) >>> 0;
    const compSize = u32(0), rawSize = u32(4), magic = u32(8);
    const end = Math.min(src.length, compSize + 4);
    if (magic === 0x414c454d) return src.slice(16, Math.min(src.length, 16 + rawSize)); // «MELA» — без сжатия
    if (magic !== 0x75465a4c) return null; // не «LZFu»
    const dict = new Uint8Array(4096);
    for (let i = 0; i < LZ_PRE.length; i++) dict[i] = LZ_PRE.charCodeAt(i);
    let wp = LZ_PRE.length;
    const out = new Uint8Array(rawSize + 64);
    let o = 0, p = 16;
    outer: while (p < end) {
      const ctrl = src[p++];
      for (let b = 0; b < 8; b++) {
        if (p >= end) break outer;
        if (ctrl & (1 << b)) {
          if (p + 1 >= end) break outer;
          const w = (src[p] << 8) | src[p + 1]; p += 2;
          const off = w >> 4, len = (w & 15) + 2;
          if (off === wp) break outer; // конец данных
          for (let k = 0; k < len; k++) {
            const c = dict[(off + k) & 4095];
            if (o < out.length) out[o++] = c;
            dict[wp] = c; wp = (wp + 1) & 4095;
          }
        } else {
          const c = src[p++];
          if (o < out.length) out[o++] = c;
          dict[wp] = c; wp = (wp + 1) & 4095;
        }
      }
    }
    return out.slice(0, Math.min(o, rawSize || o));
  }

  // ── HTML, вложенный в RTF (MS-OXRTFEX): \fromhtml1, {\*\htmltagN …}, \htmlrtf … \htmlrtf0 ──
  const SKIP_DEST = { fonttbl: 1, colortbl: 1, stylesheet: 1, info: 1, pict: 1, object: 1, header: 1, footer: 1, listtable: 1, listoverridetable: 1, rsidtbl: 1, generator: 1, xmlnstbl: 1, themedata: 1, colorschememapping: 1, latentstyles: 1, datastore: 1, mhtmltag: 1, filetbl: 1, revtbl: 1, pgdsctbl: 1, nonshppict: 1 };
  const SYM = { lquote: '\u2018', rquote: '\u2019', ldblquote: '\u201c', rdblquote: '\u201d', bullet: '\u2022', endash: '\u2013', emdash: '\u2014', enspace: '\u2002', emspace: '\u2003', qmspace: '\u2005', ltrmark: '\u200e', rtlmark: '\u200f', zwj: '\u200d', zwnj: '\u200c' };
  function rtfToHtml(bytes) {
    bytes = toU8(bytes);
    const n = bytes.length;
    let head = '';
    for (let i = 0; i < Math.min(n, 2048); i++) head += String.fromCharCode(bytes[i]);
    if (!/^\s*\{\\rtf/.test(head) || !/\\fromhtml1?\b/.test(head)) return null;
    const ansiCp = +((head.match(/\\ansicpg(\d+)/) || [])[1]) || 1252;
    const fontCp = {}; // \fN → кодовая страница по \fcharset
    const decs = {};
    const dec = cp => decs[cp] || (decs[cp] = decoder(cp));
    let out = '', pend = [], pendCp = ansiCp;
    const flush = () => { if (pend.length) { out += dec(pendCp).decode(new Uint8Array(pend)); pend = []; } };
    const put = s => { if (pend.length) flush(); out += s; };
    const putByte = (b, cp) => { if (pend.length && pendCp !== cp) flush(); pendCp = cp; pend.push(b); };

    // состояние группы: skip — пропуск всей группы; tag — внутри \htmltag; hr — \htmlrtf; uc; font; ft — внутри fonttbl
    let st = { skip: false, tag: false, hr: false, uc: 1, f: -1, ft: false, ftCur: -1 };
    const stack = [];
    let ucSkip = 0; // сколько «запасных» символов пропустить после \uN
    let groupStart = false; // только что открыта группа ({ — следующим может быть \*)
    let starDest = false;
    const visible = () => !st.skip && (st.tag || !st.hr);
    const curCp = () => (st.f >= 0 && fontCp[st.f]) || ansiCp;
    let i = 0;
    while (i < n) {
      const c = bytes[i];
      if (c === 0x7b) { // {
        stack.push(st); st = Object.assign({}, st); i++; groupStart = true; starDest = false; ucSkip = 0; continue;
      }
      if (c === 0x7d) { // }
        if (st.ft && st.ftCur >= 0) { /* конец описания шрифта */ }
        st = stack.pop() || st; i++; groupStart = false; ucSkip = 0;
        if (!stack.length) break;
        continue;
      }
      if (c === 0x5c) { // \
        const c2 = bytes[i + 1];
        if (c2 === undefined) break;
        // символ-управление
        if (!((c2 >= 0x61 && c2 <= 0x7a) || (c2 >= 0x41 && c2 <= 0x5a))) {
          i += 2;
          if (c2 === 0x27) { // \'xx
            const hx = String.fromCharCode(bytes[i] || 48, bytes[i + 1] || 48); i += 2;
            const b = parseInt(hx, 16);
            if (ucSkip > 0) { ucSkip--; continue; }
            if (visible() && !isNaN(b)) putByte(b, curCp());
            groupStart = false; continue;
          }
          if (c2 === 0x2a) { starDest = true; continue; } // \*
          if (ucSkip > 0) { ucSkip--; groupStart = false; continue; }
          groupStart = false;
          if (!visible()) continue;
          if (c2 === 0x5c || c2 === 0x7b || c2 === 0x7d) put(String.fromCharCode(c2));
          else if (c2 === 0x7e) put('\u00a0');
          else if (c2 === 0x5f) put('\u2011');
          else if (c2 === 0x2d) { /* \- мягкий перенос */ }
          else if (c2 === 0x0d || c2 === 0x0a) put('\r\n');
          else if (c2 === 0x09) put('\t');
          continue;
        }
        // слово-управление
        let j = i + 1;
        while (j < n && ((bytes[j] >= 0x61 && bytes[j] <= 0x7a) || (bytes[j] >= 0x41 && bytes[j] <= 0x5a))) j++;
        const word = String.fromCharCode.apply(null, bytes.subarray(i + 1, j));
        let num = null, k = j;
        if (bytes[k] === 0x2d || (bytes[k] >= 0x30 && bytes[k] <= 0x39)) {
          let s = ''; if (bytes[k] === 0x2d) { s = '-'; k++; }
          while (k < n && bytes[k] >= 0x30 && bytes[k] <= 0x39) s += String.fromCharCode(bytes[k++]);
          num = parseInt(s, 10); if (isNaN(num)) num = null;
        }
        if (bytes[k] === 0x20) k++; // пробел-разделитель
        i = k;
        const first = groupStart; groupStart = false;
        const star = starDest; starDest = false;
        if (first) {
          if (word === 'htmltag') { st.tag = true; st.hr = false; continue; }
          if (SKIP_DEST[word]) {
            if (word === 'fonttbl') { st.ft = true; st.skip = true; } else st.skip = true;
            continue;
          }
          if (star) { st.skip = true; continue; } // неизвестное \*-назначение
        }
        if (ucSkip > 0) { ucSkip--; continue; }
        // таблица шрифтов: {\f1\fswiss\fcharset177 Arial;}
        if (st.ft) {
          if (word === 'f' && num != null) st.ftCur = num;
          else if (word === 'fcharset' && num != null && st.ftCur >= 0 && CHARSET_CP[num]) fontCp[st.ftCur] = CHARSET_CP[num];
          else if (word === 'cpg' && num != null && st.ftCur >= 0 && CP[num]) fontCp[st.ftCur] = num;
          continue;
        }
        switch (word) {
          case 'htmlrtf': st.hr = num !== 0; continue;
          case 'uc': st.uc = num == null ? 1 : Math.max(0, num); continue;
          case 'u': if (num != null) { if (visible()) { const cc = num < 0 ? num + 65536 : num; put(String.fromCharCode(cc)); } ucSkip = st.uc; } continue;
          case 'f': if (num != null) st.f = num; continue;
          case 'par': case 'line': if (visible()) put('\r\n'); continue;
          case 'tab': if (visible()) put('\t'); continue;
          case 'bin': i += Math.max(0, num || 0); continue;
          default: if (SYM[word] && visible()) put(SYM[word]); continue;
        }
      }
      // обычный символ
      i++;
      if (c === 0x0d || c === 0x0a) continue;
      groupStart = false;
      if (ucSkip > 0) { ucSkip--; continue; }
      if (st.ft) continue;
      if (!visible()) continue;
      if (c < 0x80) put(String.fromCharCode(c)); else putByte(c, curCp());
    }
    flush();
    return /<[a-z!]/i.test(out) ? out : null;
  }

  // ── разбор письма → { html, atts:[{name, type, cid, bytes}] } ──
  const imgName = t => (t && t.startsWith('image/') ? 'image.' + t.split('/')[1] : 'file');
  async function readMail(blob, fileName) {
    const buf = await blob.arrayBuffer();
    if (/\.msg$/i.test(fileName || '') || /vnd\.ms-outlook/i.test(blob.type || '')) {
      const R = await libMR();
      let r = new R(new Uint8Array(buf));
      let d = r.getFileData();
      const cp = d && !d.error && (+d.messageCodepage || +d.internetCodepage);
      if (cp && ![1200, 1201, 65001, 20127, 1252, 28591].includes(cp)) {
        try { const r2 = new R(new Uint8Array(buf)); r2.parserConfig = { ansiEncoding: String(cp) }; const d2 = r2.getFileData(); if (d2 && !d2.error) { r = r2; d = d2; } } catch (e) {}
      }
      if (!d || d.error) throw new Error(d && d.error || 'msg');
      let html = '', src = '';
      if (typeof d.bodyHtml === 'string' && d.bodyHtml.trim()) { html = d.bodyHtml; src = 'bodyHtml'; }
      if (!html && d.html && d.html.length) {
        const u8 = toU8(d.html);
        let icp = +d.internetCodepage || 65001;
        const meta = new TextDecoder('latin1').decode(u8.subarray(0, 2048)).match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i);
        let txt = '';
        if (meta) { try { txt = new TextDecoder(meta[1]).decode(u8); } catch (e) { txt = ''; } }
        html = txt || decoder(icp).decode(u8); src = 'html';
      }
      if (!html && d.compressedRtf && d.compressedRtf.length) {
        const raw = lzfu(d.compressedRtf);
        const h = raw && rtfToHtml(raw);
        if (h) { html = h; src = 'rtf'; }
      }
      const atts = [];
      for (const a of (d.attachments || [])) {
        if (a.innerMsgContent) continue;
        try {
          const c = r.getAttachment(a);
          const name = c.fileName || a.fileName || a.fileNameShort || 'file';
          atts.push({ name, type: a.attachMimeTag || '', cid: a.pidContentId || '', bytes: toU8(c.content) });
        } catch (e) {}
      }
      return { html, atts, src };
    }
    const P = await libPM();
    const m = await P.parse(buf);
    const atts = (m.attachments || []).map(a => ({
      name: a.filename || imgName(a.mimeType), type: a.mimeType || '', cid: a.contentId || '', bytes: toU8(a.content || new Uint8Array(0))
    }));
    return { html: m.html || '', atts, src: 'eml' };
  }

  // ── очистка HTML ──
  const BAD_TAGS = 'script,noscript,iframe,frame,frameset,object,embed,applet,input,button,select,textarea,option,meta,base,link,title,audio,video,source,track,portal,dialog,template,animate,animatemotion,animatetransform,set,handler,listener,xml';
  const KILL_ATTR = /^(on|formaction|srcset|ping|xmlns:xlink$|http-equiv)/i;
  const URL_ATTR = { href: 1, 'xlink:href': 1, src: 1, background: 1, action: 1, poster: 1, data: 1, codebase: 1, cite: 1, longdesc: 1, lowsrc: 1, dynsrc: 1, usemap: 0 };
  const normCid = s => String(s || '').trim().replace(/^<|>$/g, '').trim().toLowerCase();

  function safelinks(u) {
    try {
      const x = new URL(u);
      if (/(^|\.)safelinks\.protection\.outlook\.com$/i.test(x.hostname)) { const r = x.searchParams.get('url'); if (r) return r; }
    } catch (e) {}
    return u;
  }
  const okHref = u => /^(https?:|mailto:|tel:)/i.test(u);

  function blockedSvg(w, h) {
    w = Math.max(16, Math.min(2000, w || 48)); h = Math.max(12, Math.min(2000, h || 36));
    const s = Math.min(w, h, 26) * 0.6;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect width="100%" height="100%" fill="#f1f3f5" stroke="#d5d9de"/>' +
      '<g transform="translate(' + (w / 2 - s / 2) + ',' + (h / 2 - s / 2) + ') scale(' + (s / 24) + ')" fill="none" stroke="#a6adb5" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2"/><path d="M3 18l6-6 4 4 3-3 5 5"/></g></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  const PIX = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

  function sanitize(html, ctx) {
    // ctx: { cidUrl(cid)→url|null, allowRemote } → { html, remote }
    let remote = 0;
    const doc = new DOMParser().parseFromString(String(html), 'text/html');
    const mapUrl = (u, isImg) => { // → новый url или '' (удалить)
      u = String(u || '').trim().replace(/[\u0000-\u001f]/g, '');
      if (/^cid:/i.test(u)) return ctx.cidUrl(u.slice(4)) || '';
      if (/^data:image\//i.test(u)) return isImg ? u : '';
      if (/^https?:/i.test(u) || /^\/\//.test(u)) { if (ctx.allowRemote) return /^\/\//.test(u) ? 'https:' + u : u; remote++; return null; }
      if (/^blob:/i.test(u)) return '';
      return '';
    };
    // CSS-экранирование (\6a avascript, u\72l) прячет опасное от проверки — тогда раскрываем его и проверяем;
    // обычные экранирования (китайские имена шрифтов, content:"\201C") оставляем
    const DANGER = /script\s*:|expression|behavior|binding|@import|url\s*\(/gi;
    const cssUnesc = t => t.replace(/\\([0-9a-f]{1,6})\s?/gi, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ''; } }).replace(/\\(.)/g, '$1');
    const cnt = t => (t.match(DANGER) || []).length;
    const css = t => {
      let x = String(t || '');
      if (x.indexOf('\\') >= 0 && cnt(cssUnesc(x)) > cnt(x)) x = cssUnesc(x).replace(/\\/g, '');
      return x.replace(/@import[^;]*(;|$)/gi, '')
      .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi, (all, a, b, c) => { const r = mapUrl(a != null ? a : b != null ? b : c, true); return r ? 'url("' + r.replace(/"/g, '%22').replace(/\)/g, '%29') + '")' : 'none'; })
      .replace(/expression\s*\(/gi, 'x(').replace(/behavior\s*:/gi, 'x-b:').replace(/-moz-binding/gi, 'x-mb').replace(/(java|vb)script\s*:/gi, '');
    };

    // комментарии (в т.ч. условные <!--[if mso]-->) — прочь
    const tw = doc.createTreeWalker(doc, NodeFilter.SHOW_COMMENT);
    const cm = []; while (tw.nextNode()) cm.push(tw.currentNode); cm.forEach(x => x.remove());

    doc.querySelectorAll(BAD_TAGS).forEach(x => x.remove());
    doc.querySelectorAll('form').forEach(f => f.replaceWith(...f.childNodes));
    doc.querySelectorAll('style').forEach(s => { s.textContent = css(s.textContent); s.removeAttribute('media') ; });
    for (const elx of Array.from(doc.querySelectorAll('*'))) {
      const tag = elx.localName;
      for (const at of Array.from(elx.attributes)) {
        const nm = at.name.toLowerCase();
        if (KILL_ATTR.test(nm)) { elx.removeAttribute(at.name); continue; }
        if (nm === 'style') { elx.setAttribute('style', css(at.value)); continue; }
        if (URL_ATTR[nm] && !(tag === 'a' && nm === 'href') && !(tag === 'img' && nm === 'src') && nm !== 'background') { elx.removeAttribute(at.name); continue; }
        if (/^(java|vb)script:/i.test(at.value.trim())) elx.removeAttribute(at.name);
      }
      if (elx.hasAttribute('background')) {
        const r = mapUrl(elx.getAttribute('background'), true);
        if (r) elx.setAttribute('background', r); else elx.removeAttribute('background');
      }
      if (tag === 'img') {
        const w = parseInt(elx.getAttribute('width'), 10), h = parseInt(elx.getAttribute('height'), 10);
        const s0 = elx.getAttribute('src') || '';
        const r = mapUrl(s0, true);
        if (r === null) { elx.setAttribute('src', blockedSvg(w, h)); elx.setAttribute('data-mc-blocked', '1'); if (!elx.getAttribute('title')) elx.setAttribute('title', 'Картинка из интернета скрыта'); }
        else elx.setAttribute('src', r || PIX);
        elx.setAttribute('referrerpolicy', 'no-referrer');
      } else if (tag === 'a') {
        let h = (elx.getAttribute('href') || '').trim();
        if (h && h[0] === '#') { /* якорь внутри письма */ }
        else {
          const real = safelinks(h);
          if (real !== h) {
            for (const t of textNodes(elx)) if (/safelinks\.protection\.outlook\.com/i.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/https?:\/\/[^\s<>"]*safelinks\.protection\.outlook\.com[^\s<>"]*/gi, m => safelinks(m));
            h = real;
          }
          if (okHref(h)) { elx.setAttribute('href', h); elx.setAttribute('target', '_blank'); elx.setAttribute('rel', 'noopener noreferrer'); }
          else { elx.removeAttribute('href'); elx.removeAttribute('target'); }
        }
      } else if (tag === 'area') {
        const h = safelinks((elx.getAttribute('href') || '').trim());
        if (okHref(h)) { elx.setAttribute('href', h); elx.setAttribute('target', '_blank'); elx.setAttribute('rel', 'noopener noreferrer'); } else elx.removeAttribute('href');
      } else if (tag === 'svg' || elx.namespaceURI === 'http://www.w3.org/2000/svg') {
        // ссылки внутри svg — только разрешённые
        for (const nm of ['href', 'xlink:href']) if (elx.hasAttribute(nm) && !okHref(elx.getAttribute(nm))) elx.removeAttribute(nm);
      }
    }
    linkify(doc);
    // заголовок письма: только стили
    const head = doc.head;
    Array.from(head.childNodes).forEach(x => { if (!(x.nodeType === 1 && x.localName === 'style')) x.remove(); });
    // стили, оказавшиеся в body (Outlook так делает), оставляем на месте — они работают
    const body = doc.body;
    const hd = doc.documentElement.getAttribute('dir');
    if (!body.hasAttribute('dir')) body.setAttribute('dir', hd || 'auto');
    return { doc, remote };
  }
  function textNodes(root) {
    const a = [], w = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) a.push(w.currentNode);
    return a;
  }
  const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'«»\u00a0]+/gi;
  function linkify(doc) {
    if (!doc.body) return;
    for (const t of textNodes(doc.body)) {
      const v = t.nodeValue;
      if (!v || !/(https?:\/\/|www\.)/i.test(v)) continue;
      if (t.parentElement && t.parentElement.closest('a,style,script,textarea,title,head,svg')) continue;
      URL_RE.lastIndex = 0;
      const frag = doc.createDocumentFragment();
      let last = 0, m, any = false;
      while ((m = URL_RE.exec(v))) {
        let u = m[0];
        // хвостовая пунктуация — не часть ссылки
        while (/[.,;:!?)\]}'"»]$/.test(u)) {
          if (u.endsWith(')') && (u.split('(').length > u.split(')').length - 1)) break;
          u = u.slice(0, -1);
        }
        if (u.length < 8) continue;
        const href = safelinks(/^www\./i.test(u) ? 'http://' + u : u);
        if (!okHref(href)) continue;
        frag.append(v.slice(last, m.index));
        const a = doc.createElement('a');
        a.setAttribute('href', href); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer');
        a.textContent = href !== u && /safelinks/i.test(u) ? href : u;
        frag.append(a);
        last = m.index + u.length; any = true;
        URL_RE.lastIndex = last;
      }
      if (!any) continue;
      frag.append(v.slice(last));
      t.replaceWith(frag);
    }
  }

  // ── показ ──
  const STATE = new WeakMap(); // el → { urls[], off() }
  const SEQ = new WeakMap();   // el → номер последнего вызова
  function cleanup(el) {
    const s = STATE.get(el);
    if (!s) return;
    try { s.off && s.off(); } catch (e) {}
    (s.urls || []).forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
    STATE.delete(el);
  }

  const BASE_CSS = 'html{background:#fff;color-scheme:light}' +
    'body{margin:0;padding:14px 16px;background:#fff;color:#1f1f1f;font:14px/1.45 Arial,"Segoe UI",Helvetica,sans-serif;overflow-wrap:break-word;word-wrap:break-word}' +
    'img{max-width:100%;height:auto;border:0}table{border-collapse:collapse}td,th{vertical-align:top}' +
    'pre{white-space:pre-wrap}blockquote{margin:0 0 0 .8em;padding:0 0 0 .8em;border-left:2px solid #c8c8c8}' +
    '[dir=rtl] blockquote,blockquote[dir=rtl]{margin:0 .8em 0 0;padding:0 .8em 0 0;border-left:0;border-right:2px solid #c8c8c8}' +
    'a{color:#0563c1}a:not([href]){color:inherit;text-decoration:none}p.MsoNormal,div.MsoNormal{margin:0}';
  const LAST_CSS = 'img{max-width:100%!important}';

  function paint(el, mail, opt, allowRemote) {
    cleanup(el);
    const urls = [], used = new Set();
    const byCid = new Map(), byName = new Map();
    for (const a of mail.atts) {
      if (a.cid) byCid.set(normCid(a.cid), a);
      if (a.name) byName.set(a.name.toLowerCase(), a);
    }
    const made = new Map();
    const cidUrl = raw => {
      let k = normCid(decodeURIComponent(String(raw).replace(/%(?![0-9a-f]{2})/gi, '%25')));
      let a = byCid.get(k);
      if (!a) { const nm = k.split('@')[0]; a = byName.get(nm) || null; } // cid:image001.png@01D… ↔ image001.png
      if (!a) return null;
      if (!made.has(a)) {
        let type = a.type || '';
        if (!/^image\//i.test(type)) { const ext = (a.name.split('.').pop() || '').toLowerCase(); type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' }[ext] || 'image/png'; }
        const u = URL.createObjectURL(new Blob([a.bytes], { type }));
        urls.push(u); made.set(a, u);
      }
      used.add(a.name);
      return made.get(a);
    };
    const { doc, remote } = sanitize(mail.html, { cidUrl, allowRemote });
    if (!doc.body || (!doc.body.textContent.trim() && !doc.body.querySelector('img,table,hr'))) { urls.forEach(u => URL.revokeObjectURL(u)); return { ok: false, inlineIds: [], reason: 'empty' }; }

    const head = doc.head;
    const csp = doc.createElement('meta');
    csp.setAttribute('http-equiv', 'Content-Security-Policy');
    csp.setAttribute('content', "default-src 'none'; img-src blob: data:" + (allowRemote ? ' https: http:' : '') + "; style-src 'unsafe-inline'; font-src data:; form-action 'none'");
    const cs = doc.createElement('meta'); cs.setAttribute('charset', 'utf-8');
    const rf = doc.createElement('meta'); rf.setAttribute('name', 'referrer'); rf.setAttribute('content', 'no-referrer');
    const base = doc.createElement('style'); base.textContent = BASE_CSS;
    const last = doc.createElement('style'); last.textContent = LAST_CSS;
    head.prepend(cs, csp, rf, base);
    head.append(last);
    const srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;

    el.textContent = '';
    const dark = !!(opt && opt.dark);
    let bar = null;
    if (remote > 0 && !allowRemote) {
      bar = document.createElement('div');
      bar.setAttribute('role', 'note');
      bar.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 6px;padding:5px 10px;border-radius:6px;font:12.5px/1.35 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;' +
        (dark ? 'background:rgba(255,255,255,.07);color:#c9cdd3;border:1px solid rgba(255,255,255,.12)' : 'background:#f3f4f6;color:#4b5563;border:1px solid #e1e4e8');
      const sp = document.createElement('span'); sp.textContent = '🖼 Картинки из интернета скрыты';
      const dot = document.createElement('span'); dot.textContent = '·'; dot.style.opacity = '.6';
      const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Показать';
      b.style.cssText = 'all:unset;cursor:pointer;font-weight:600;text-decoration:underline;color:' + (dark ? '#8ab4ff' : '#0563c1');
      b.addEventListener('click', () => { try { paint(el, mail, opt, true); } catch (e) {} });
      bar.append(sp, dot, b);
      el.append(bar);
    }
    const fr = document.createElement('iframe');
    fr.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    fr.setAttribute('referrerpolicy', 'no-referrer');
    fr.setAttribute('title', 'Письмо');
    fr.style.cssText = 'display:block;width:100%;height:120px;border:0;border-radius:6px;background:#fff;color-scheme:light;' +
      (dark ? 'box-shadow:0 0 0 1px rgba(255,255,255,.10)' : 'box-shadow:0 0 0 1px #e3e3e3');
    fr.srcdoc = srcdoc;
    el.append(fr);

    let ro = null, timers = [], alive = true;
    const fit = () => {
      if (!alive) return;
      try {
        if (!fr.isConnected) { off(); return; }
        const d = fr.contentDocument; if (!d || !d.documentElement || !d.body) return;
        const de = d.documentElement;
        let h = Math.ceil(Math.max(de.getBoundingClientRect().height, d.body.getBoundingClientRect().height));
        if (de.scrollWidth > de.clientWidth + 1) h += 18; // горизонтальная прокрутка широкой таблицы
        h = Math.max(40, h + 2);
        if (Math.abs(fr.offsetHeight - h) > 1) fr.style.height = h + 'px';
      } catch (e) {}
    };
    const onWin = () => fit();
    function off() {
      alive = false;
      window.removeEventListener('resize', onWin);
      try { ro && ro.disconnect(); } catch (e) {}
      timers.forEach(clearTimeout); timers = [];
    }
    fr.addEventListener('load', () => {
      fit();
      try {
        const d = fr.contentDocument;
        d.querySelectorAll('img').forEach(im => { if (!im.complete) { im.addEventListener('load', fit); im.addEventListener('error', fit); } });
        if (window.ResizeObserver) { ro = new ResizeObserver(() => fit()); ro.observe(d.body); ro.observe(fr); }
      } catch (e) {}
      timers.push(setTimeout(fit, 250), setTimeout(fit, 1200));
    });
    window.addEventListener('resize', onWin);
    STATE.set(el, { urls, off });
    return { ok: true, inlineIds: Array.from(used) };
  }

  window.mcMailRich = async function (blob, fileName, el, opt) {
    try {
      if (!blob || !el) return { ok: false, inlineIds: [], reason: 'args' };
      cleanup(el);
      const my = (SEQ.get(el) || 0) + 1; SEQ.set(el, my);
      const mail = await readMail(blob, fileName || blob.name || '');
      if (SEQ.get(el) !== my) return { ok: false, inlineIds: [], reason: 'superseded' }; // пока читали, в el уже показывают другое письмо
      if (!mail.html || !String(mail.html).trim()) return { ok: false, inlineIds: [], reason: 'no-html' };
      const r = paint(el, mail, opt || {}, false);
      return r;
    } catch (e) {
      try { cleanup(el); el.textContent = ''; } catch (_) {}
      return { ok: false, inlineIds: [], reason: String(e && e.message || e) };
    }
  };
  // для проверок
  window.mcMailRich._lzfu = lzfu;
  window.mcMailRich._rtfToHtml = rtfToHtml;
})();
