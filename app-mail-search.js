// ═══════════════════════════════════════════════════════════════════
//  ПОИСК ПО ПОЧТЕ (31 декабря 2026, этап 3; макеты s3-search / s3-phone-search)
//  window.mcMailSearch(o) — окно поиска поверх почты. o — готовые фильтры:
//    { q, from:[адрес], to:[адрес], mine:true, folder, period, att, state:[...], card:{space,card}, open:true }
//  Ищет по письмам на этом устройстве (mcMailApi.items()), без интернета: отправитель, кому/копия, тема, текст,
//  заметки, названия вложений. Регистр, огласовки иврита, конечные буквы (ך ם ן ף ץ) и «ё» не мешают.
//  Все слова должны найтись (И), «фраза в кавычках» — точно. Слова-подсказки: от: кому: файл: тема: до: после:
//  есть:вложение жду: (и from: to:). Фильтры по вопросам: где? кто? когда? вложения? состояние?
//  Сохранённые поиски — localStorage 'mc_mail_saved_searches'. Ctrl+F при открытой почте — поиск, Esc — закрыть.
//  Телефон (< 700 px): весь экран, фильтры — в нижней шторке.
// ═══════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const A = () => window.mcMailApi || null;
  const e2 = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const low = s => String(s || '').trim().toLowerCase();
  const T = (m, bad) => { try { A() && A().T(m, bad); } catch (_) {} };
  const LS = 'mc_mail_saved_searches';
  const isPh = () => window.innerWidth < 700;
  const DAY = 864e5;

  const FOLD = [['inbox', 'Входящие'], ['today', '☀ Сегодня'], ['later', '⏰ Позже'], ['wait', '⏳ Жду ответа'], ['attn', '⚠ Внимание'], ['read', '✔ Завершено']];
  const FNAME = { inbox: 'Входящие', today: '☀ Сегодня', later: '⏰ Позже', wait: '⏳ Жду ответа', attn: '⚠ Внимание', read: '✔ Завершено', sent: '✉ Отправлено' };
  const PER = [['today', 'Сегодня'], ['week', 'Неделя'], ['month', 'Месяц'], ['year', 'Год']];
  const ATT = [['any', '📎 Есть'], ['pdf', 'PDF'], ['img', 'Фото'], ['office', 'Office'], ['other', 'Другое']];
  const STS = [['wait', '⏳ Ждём ответа'], ['answered', '↩ Пришёл ответ'], ['note', '📝 С заметкой'], ['card', '🗂 Связано с карточкой'], ['attn', '⚠ Требует внимания'], ['noreply', '🕰 Не ответил(а)']];
  const STSH = { wait: '⏳ Ждём', answered: '↩ Ответ', note: '📝 Заметка', card: '🗂 С карточкой', attn: '⚠ Внимание', noreply: '🕰 Без ответа' };
  const DAYS = [1, 2, 3, 7];
  const SUG = { name: 'Ждём больше 3 дней', q: '', f: { state: ['wait'], waitOver: 3 } };

  // ── нормализация: регистр, огласовки и знаки кантилляции иврита, конечные буквы, ё ──
  const FIN = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  const NIQ = /[\u0591-\u05BD\u05BF-\u05C7]/g;
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\u05BE/g, ' ').replace(NIQ, '').replace(/[ךםןףץ]/g, c => FIN[c]).replace(/ё/g, 'е').replace(/ς/g, 'σ').replace(/\s+/g, ' '); }
  function normMap(s) { // то же, что norm, + для каждой буквы результата — её место в исходной строке (для подсветки)
    s = String(s == null ? '' : s); let n = ''; const m = []; let ws = false;
    for (let i = 0; i < s.length; i++) {
      let c = s[i]; const code = s.charCodeAt(i);
      if (code >= 0x591 && code <= 0x5C7 && code !== 0x5BE) continue;
      if (code === 0x5BE) c = ' ';
      if (/\s/.test(c)) { if (ws) continue; ws = true; n += ' '; m.push(i); continue; }
      ws = false;
      let l = c.toLowerCase(); if (FIN[l]) l = FIN[l]; else if (l === 'ё') l = 'е'; else if (l === 'ς') l = 'σ';
      for (let k = 0; k < l.length; k++) { n += l[k]; m.push(i); }
    }
    return { n, m };
  }
  const RE_PFX = /^\s*((re|fw|fwd|aw|wg|tr|ответ|отв|пересл|השב|תשובה|הועבר|העבר)\s*(\[\d+\])?\s*:\s*)+/i;
  const normSubj = x => norm(String(x || '').replace(RE_PFX, '')).trim();

  // ── письмо: поля для поиска (кэш по updated_at) ──
  const realAtts = it => (it.atts || []).filter(a => a && !a.inline);
  const ppl = it => [...(it.to_list || []), ...(it.cc_list || [])].filter(Boolean);
  const dOf = it => it.sent_at || it.created_at || '';
  const CACHE = new WeakMap();
  function idx(it) {
    const k = (it.updated_at || '') + '|' + String(it.subject || '').length + '|' + String(it.body || '').length + '|' + (it.notes || []).length + '|' + (it.atts || []).length + '|' + ppl(it).length + '|' + (it.from_addr || '');
    let c = CACHE.get(it); if (c && c.k === k) return c;
    c = {
      k, from: norm((it.from_name || '') + ' ' + (it.from_addr || '')),
      to: norm(ppl(it).map(p => (p.name || '') + ' ' + (p.address || '')).join(' ; ')),
      subj: norm(it.subject), body: norm(it.body),
      notes: norm((it.notes || []).map(x => (x && x.text) || '').join(' ; ')),
      atts: norm(realAtts(it).map(a => a.name || '').join(' ; '))
    };
    CACHE.set(it, c); return c;
  }
  function attKind(a) {
    const nm = low(a.name), ext = (nm.match(/\.([a-z0-9]{1,5})$/) || [])[1] || '', ty = low(a.type);
    if (ext === 'pdf' || ty === 'application/pdf') return 'pdf';
    if (/^(jpe?g|png|gif|webp|heic|heif|bmp|tiff?)$/.test(ext) || /^image\//.test(ty)) return 'img';
    if (/^(docx?|xlsx?|xlsm|pptx?|rtf|odt|ods|odp|csv)$/.test(ext) || /msword|officedocument|ms-excel|ms-powerpoint|opendocument/.test(ty)) return 'office';
    return 'other';
  }

  // ── состояние поиска ──
  const blank = () => ({ folder: '', from: [], to: [], with: [], mine: false, period: '', after: '', before: '', att: [], file: [], subj: [], state: [], waitOver: 0, waitWho: '', noreplyDays: 3, card: null, sort: 'date', group: false });
  let S = blank();
  let P = null, MIN = false, SHEET = false, LIM = 200, EXP = new Set(), LAST = null, SCROLL = 0, TMR = 0, POP = null, BACK = null, OBS = null;
  const clone = x => JSON.parse(JSON.stringify(x));
  const FKEYS = ['folder', 'from', 'to', 'with', 'mine', 'period', 'after', 'before', 'att', 'file', 'subj', 'state', 'waitOver', 'waitWho', 'noreplyDays', 'card', 'sort', 'group'];
  const snap = () => { const o = {}; FKEYS.forEach(k => { o[k] = clone(S[k]); }); return o; };

  // ── даты ──
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function parseD(v) {
    v = String(v || '').trim(); let y, mo, d, m;
    if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = v.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?$/))) {
      d = +m[1]; mo = +m[2]; y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : new Date().getFullYear();
      if (!m[3]) { const t = new Date(y, mo - 1, d); if (t > new Date()) y--; } // 15.12 без года — последнее прошедшее 15 декабря
    } else return '';
    const t = new Date(y, mo - 1, d); if (isNaN(t) || t.getMonth() !== mo - 1 || t.getDate() !== d) return '';
    return ymd(t);
  }
  const dShow = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)$/); return m ? m[3] + '.' + m[2] + (+m[1] !== new Date().getFullYear() ? '.' + m[1] : '') : ''; };
  function range(f) {
    const now = Date.now(), t0 = new Date(); t0.setHours(0, 0, 0, 0);
    if (f.period === 'today') return [t0.getTime(), Infinity];
    if (f.period === 'week') return [now - 7 * DAY, Infinity];
    if (f.period === 'month') return [now - 30 * DAY, Infinity];
    if (f.period === 'year') return [now - 365 * DAY, Infinity];
    if (f.period === 'custom') {
      const a = f.after ? new Date(f.after + 'T00:00:00').getTime() : -Infinity, b = f.before ? new Date(f.before + 'T23:59:59.999').getTime() : Infinity;
      return [a, b];
    }
    return [-Infinity, Infinity];
  }

  // ── строка поиска: слова, «фразы», слова-подсказки ──
  const OPS = { 'от': 'from', 'from': 'from', 'кому': 'to', 'to': 'to', 'файл': 'file', 'file': 'file', 'тема': 'subj', 'subject': 'subj', 'до': 'before', 'before': 'before', 'после': 'after', 'after': 'after', 'есть': 'has', 'has': 'has', 'жду': 'wait', 'wait': 'wait' };
  function lex(q) {
    const out = [], re = /([^\s:"]+):(?:"([^"]*)"?|(\S*))|"([^"]*)"?|(\S+)/g; let m;
    while ((m = re.exec(q))) {
      const end = m.index + m[0].length, done = end < q.length && /\s/.test(q[end]);
      if (m[1] != null && OPS[low(m[1])]) out.push({ op: OPS[low(m[1])], val: m[2] != null ? m[2] : (m[3] || ''), raw: m[0], start: m.index, end, done });
      else if (m[1] != null) out.push({ word: m[0], raw: m[0], start: m.index, end, done });
      else if (m[4] != null) out.push({ phrase: m[4], raw: m[0], start: m.index, end, done });
      else out.push({ word: m[5], raw: m[0], start: m.index, end, done });
    }
    return out;
  }
  function applyOp(f, t) { // true — слово-подсказка понято и стало фильтром
    const v = String(t.val || '').trim();
    if (t.op === 'from' || t.op === 'to') { if (!v) return false; const L = f[t.op]; if (!L.some(x => x.text && norm(x.text) === norm(v))) L.push({ text: v }); return true; }
    if (t.op === 'file' || t.op === 'subj') { if (!v) return false; if (!f[t.op].some(x => norm(x) === norm(v))) f[t.op].push(v); return true; }
    if (t.op === 'before' || t.op === 'after') { const d = parseD(v); if (!d) return false; f.period = 'custom'; f[t.op] = d; return true; }
    if (t.op === 'has') { if (!/^(вложени\S*|attach\S*|файл\S*|📎)$/i.test(v)) return false; if (!f.att.includes('any')) f.att.push('any'); return true; }
    if (t.op === 'wait') {
      if (!f.state.includes('wait')) f.state.push('wait');
      const n = v.match(/^>?(\d{1,3})\s*(д|дн|дня|дней|d|days?)?\.?$/i);
      if (n) f.waitOver = +n[1]; else if (v && !/^(ответа?|да|yes|answer|reply)$/i.test(v)) f.waitWho = v;
      return true;
    }
    return false;
  }
  function terms(tokens) { return tokens.filter(t => !t.op).map(t => norm(t.phrase != null ? t.phrase : t.word).trim()).filter(Boolean); }

  // ── переписки: цепочка ответов, In-Reply-To / References, иначе — тема без RE: ──
  let THR = null, THRSIG = '';
  function threads(items) {
    let mx = ''; for (const it of items) { const u = it.updated_at || ''; if (u > mx) mx = u; }
    const sig = items.length + '|' + mx + '|' + (items[0] && items[0].id) + '|' + (items[items.length - 1] && items[items.length - 1].id);
    if (THR && sig === THRSIG) return THR;
    const par = new Map(), byId = new Map(), byMid = new Map(), bySub = new Map();
    const fnd = x => { let r = x; while (par.get(r) !== r) r = par.get(r); while (par.get(x) !== r) { const n = par.get(x); par.set(x, r); x = n; } return r; };
    const uni = (a, b) => { if (!par.has(a) || !par.has(b)) return; const ra = fnd(a), rb = fnd(b); if (ra !== rb) par.set(ra, rb); };
    for (const it of items) { par.set(it.id, it.id); byId.set(it.id, it); if (it.message_id) byMid.set(low(it.message_id), it.id); ((it.flow && it.flow.sent) || []).forEach(m => byMid.set(low(m), it.id)); }
    for (const it of items) {
      if (it.reply_of && byId.has(it.reply_of)) uni(it.id, it.reply_of);
      [it.in_reply_to, ...(Array.isArray(it.refs) ? it.refs : String(it.refs || '').split(/\s+/))].filter(Boolean).forEach(m => { const o = byMid.get(low(m)); if (o) uni(it.id, o); });
      const ns = normSubj(it.subject); if (ns.length >= 3) { if (bySub.has(ns)) uni(it.id, bySub.get(ns)); else bySub.set(ns, it.id); }
    }
    const root = new Map(), size = new Map();
    for (const it of items) { const r = fnd(it.id); root.set(it.id, r); size.set(r, (size.get(r) || 0) + 1); }
    THR = { root, size }; THRSIG = sig; return THR;
  }

  // ── отбор ──
  function ctxOf(items) {
    const me = A().myAddrs(), mine = it => it.folder === 'sent' || me.has(low(it.from_addr));
    const byMid = new Map(); items.forEach(it => { if (it.message_id) byMid.set(low(it.message_id), it.id); });
    const answeredByMe = new Set();
    items.forEach(it => { if (!mine(it)) return; if (it.reply_of) answeredByMe.add(it.reply_of); const o = it.in_reply_to && byMid.get(low(it.in_reply_to)); if (o) answeredByMe.add(o); });
    return { me, mine, answeredByMe, now: Date.now() };
  }
  const openWaits = it => ((it.flow && it.flow.waits) || []).filter(w => w && !w.done);
  function waitSince(it) {
    const f = it.flow || {}; const c = [];
    if (f.wait && f.wait.since) c.push(f.wait.since);
    openWaits(it).forEach(w => w.since && c.push(w.since));
    if (!c.length) c.push(dOf(it));
    return Date.parse(c.sort()[0]) || 0;
  }
  const isWaiting = it => it.folder === 'wait' || it.folder === 'attn' || openWaits(it).length > 0 || !!(it.flow && /noanswer|promise/.test(it.flow.tag || ''));
  const isAnswered = it => !!(it.flow && /^(answered|allans)$/.test(it.flow.tag || '')) || !!(it.replied_by && !it.replied_by.me);
  function waitWhoText(it, c) {
    const xs = [];
    openWaits(it).forEach(w => (w.to || []).forEach(p => xs.push((p.name || '') + ' ' + (p.address || ''))));
    if (w8(it)) { if (!c.me.has(low(it.from_addr))) xs.push((it.from_name || '') + ' ' + (it.from_addr || '')); else ppl(it).forEach(p => xs.push((p.name || '') + ' ' + (p.address || ''))); }
    return norm(xs.join(' ; '));
  }
  const w8 = it => it.folder === 'wait' || it.folder === 'attn' || !!(it.flow && it.flow.wait);
  function personOk(list, it, side) {
    if (!list.length) return true;
    const x = idx(it);
    return list.some(p => {
      if (p.address) { const a = low(p.address); return side === 'from' ? low(it.from_addr) === a : ppl(it).some(q => low(q.address) === a); }
      const t = norm(p.text).trim(); return !!t && (side === 'from' ? x.from : x.to).includes(t);
    });
  }
  function stateOk(it, f, c) {
    for (const s of f.state) {
      if (s === 'wait') { if (!isWaiting(it)) return false; if (f.waitOver && c.now - waitSince(it) < f.waitOver * DAY) return false; if (f.waitWho && !waitWhoText(it, c).includes(norm(f.waitWho).trim())) return false; }
      else if (s === 'answered') { if (!isAnswered(it)) return false; }
      else if (s === 'note') { if (!(it.notes || []).some(n => n && String(n.text || '').trim())) return false; }
      else if (s === 'card') { const L = (it.flow && it.flow.links) || []; if (!L.length) return false; if (f.card && !L.some(l => String(l.card) === String(f.card.card) && (!f.card.space || String(l.space) === String(f.card.space)))) return false; }
      else if (s === 'attn') { if (it.folder !== 'attn') return false; }
      else if (s === 'noreply') {
        if (c.mine(it) || it.folder === 'read' || it.folder === 'sent') return false;
        if (it.replied_by && it.replied_by.me) return false;
        if (c.answeredByMe.has(it.id)) return false;
        if (c.now - (Date.parse(dOf(it)) || c.now) < (f.noreplyDays || 3) * DAY) return false;
      }
    }
    return true;
  }
  const W = { subj: 5, from: 3, to: 2, atts: 3, notes: 2, body: 1 };
  const FIELDS = ['subj', 'from', 'to', 'atts', 'notes', 'body'];
  function search(f, tk) {
    const items = (A() && A().items()) || [];
    const c = ctxOf(items), [r0, r1] = range(f), tw = terms(tk);
    const fileT = f.file.map(x => norm(x).trim()).filter(Boolean), subjT = f.subj.map(x => norm(x).trim()).filter(Boolean);
    const out = [];
    for (const it of items) {
      try {
        if (f.folder && (it.folder || 'inbox') !== f.folder) continue;
        if (f.mine && !c.mine(it)) continue;
        if (!personOk(f.from, it, 'from') || !personOk(f.to, it, 'to')) continue;
        if (f.with.length && !(personOk(f.with, it, 'from') || personOk(f.with, it, 'to'))) continue; // «Вся переписка»: от него или ему (в т.ч. мои)
        if (r0 !== -Infinity || r1 !== Infinity) { const t = Date.parse(dOf(it)); if (!(t >= r0 && t <= r1)) continue; }
        if (f.att.length) { const as = realAtts(it); if (!as.length) continue; const ks = f.att.filter(k => k !== 'any'); if (ks.length && !as.some(a => ks.includes(attKind(a)))) continue; }
        const x = (tw.length || fileT.length || subjT.length) ? idx(it) : null;
        if (fileT.length && !fileT.every(t => x.atts.includes(t))) continue;
        if (subjT.length && !subjT.every(t => x.subj.includes(t))) continue;
        if (f.state.length && !stateOk(it, f, c)) continue;
        let score = 0; const hit = {};
        if (tw.length) {
          let ok = true;
          for (const t of tw) { let any = false; for (const k of FIELDS) if (x[k].includes(t)) { hit[k] = 1; any = true; score += W[k]; } if (!any) { ok = false; break; } }
          if (!ok) continue;
        }
        out.push({ it, hit, score, mine: c.mine(it) });
      } catch (_) {}
    }
    const byDate = (a, b) => String(dOf(b.it)).localeCompare(String(dOf(a.it)));
    out.sort(f.sort === 'rel' ? ((a, b) => b.score - a.score || byDate(a, b)) : byDate);
    return { rows: out, terms: tw, fileT, subjT, c };
  }

  // ── подсветка: сначала экранирование, потом <mark> ──
  function rangesOf(orig, ts) {
    if (!ts.length || !orig) return [];
    const { n, m } = normMap(orig), R = [];
    for (const t of ts) { if (!t) continue; let i = 0; while ((i = n.indexOf(t, i)) >= 0) { R.push([i, i + t.length]); i += t.length; } }
    if (!R.length) return [];
    R.sort((a, b) => a[0] - b[0]); const M = [];
    for (const r of R) { const l = M[M.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else M.push([r[0], r[1]]); }
    return M.map(([a, b]) => [m[a], b < n.length ? m[b] : orig.length]);
  }
  function marked(orig, R, from, to) {
    orig = String(orig || ''); from = from || 0; to = to == null ? orig.length : to;
    let out = '', p = from;
    for (const [a0, b0] of R) { const a = Math.max(a0, from), b = Math.min(b0, to); if (b <= a) continue; out += e2(orig.slice(p, a)) + '<mark>' + e2(orig.slice(a, b)) + '</mark>'; p = b; }
    return out + e2(orig.slice(p, to));
  }
  const hl = (s, ts) => marked(s, rangesOf(s, ts));
  function snippet(s, ts, pre, post) {
    s = String(s || '').replace(/\s+/g, ' ').trim(); const R = rangesOf(s, ts); if (!R.length) return null;
    let a = Math.max(0, R[0][0] - (pre || 45)), b = Math.min(s.length, R[0][1] + (post || 70));
    if (a > 0) { const sp = s.indexOf(' ', a); if (sp >= 0 && sp < R[0][0]) a = sp + 1; }
    if (b < s.length) { const sp = s.lastIndexOf(' ', b); if (sp > R[0][1]) b = sp; }
    return (a > 0 ? '…' : '') + marked(s, R, a, b) + (b < s.length ? '…' : '');
  }

  // ── сохранённые поиски ──
  const svLoad = () => { try { const v = JSON.parse(localStorage.getItem(LS) || '[]'); return Array.isArray(v) ? v.filter(x => x && x.name) : []; } catch (_) { return []; } };
  const svKeep = L => { try { localStorage.setItem(LS, JSON.stringify(L)); } catch (_) { T('Не удалось сохранить', true); } };
  const sid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const sameF = (a, b) => { const x = { ...blank(), ...a }, y = { ...blank(), ...b }; return FKEYS.filter(k => k !== 'sort' && k !== 'group').every(k => JSON.stringify(x[k]) === JSON.stringify(y[k])); };

  // ── оформление ──
  function css() {
    if (document.getElementById('mc-msr-css')) return;
    const c = document.createElement('style'); c.id = 'mc-msr-css';
    c.textContent = `
      #msr{background:var(--s1);color:var(--t1);font-size:14px;display:flex;flex-direction:column;font-family:inherit}
      #msr *{box-sizing:border-box}
      #msr .sx-in{width:100%;max-width:1200px;margin:0 auto}
      #msr .sx-top{border-bottom:1px solid var(--b1);padding:14px 18px 10px;flex:none}
      #msr .sx-row1{display:flex;gap:10px;align-items:center}
      #msr .sx-bar{flex:1;min-width:0;display:flex;align-items:center;gap:8px;background:rgba(0,0,0,.22);border:1px solid var(--accent);border-radius:12px;padding:4px 12px;min-height:44px;flex-wrap:wrap}
      #msr .sx-bar input::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}
      #msr .sx-bar input{flex:1;min-width:120px;background:none;border:0;outline:0;color:var(--t1);font-size:15px;font-family:inherit;padding:7px 0}
      #msr .sx-hint{color:var(--t3);font-size:12px;white-space:nowrap}
      #msr .sx-tk{display:inline-flex;align-items:center;gap:4px;background:var(--s2);border:1px solid var(--b2);border-radius:8px;padding:2px 4px 2px 8px;font-size:13px;color:var(--t2);max-width:100%}
      #msr .sx-tk b{font-weight:500;color:var(--t1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #msr button{font-family:inherit}
      #msr .sx-btn{background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:10px;padding:8px 14px;font-size:14px;cursor:pointer;min-height:40px;white-space:nowrap}
      #msr .sx-btn:hover{border-color:var(--accent)}
      #msr .sx-xx{background:none;border:0;color:var(--t3);cursor:pointer;font-size:14px;min-width:24px;min-height:24px;padding:0 4px;border-radius:6px}
      #msr .sx-xx:hover{color:var(--t1);background:rgba(255,255,255,.08)}
      #msr .sx-f{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px;align-items:center;margin-top:10px}
      #msr .sx-l{color:var(--t3);font-size:12px;white-space:nowrap;text-align:end}
      #msr .sx-cs{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
      #msr .sx-c{display:inline-flex;align-items:center;gap:5px;padding:0 12px;min-height:34px;border-radius:999px;font-size:13px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);cursor:pointer;white-space:nowrap;max-width:100%}
      #msr .sx-c:hover{border-color:var(--b2)}
      #msr .sx-c.on{background:var(--accent);border-color:var(--accent);color:#1d1a14;font-weight:600}
      #msr .sx-c.sel{border-color:var(--accent);color:var(--t1);background:rgba(232,197,106,.14);padding-inline-end:4px}
      #msr .sx-c.sel .sx-xx{color:var(--t2)}
      #msr .sx-c.sug{border-style:dashed;color:var(--t2)}
      #msr .sx-c > span{overflow:hidden;text-overflow:ellipsis}
      #msr .sx-sel{background:var(--s2);border:1px solid var(--accent);color:var(--t1);border-radius:999px;padding:0 8px;min-height:34px;font-size:13px;font-family:inherit;cursor:pointer}
      #msr .sx-date{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:0 6px;min-height:34px;font-size:13px;font-family:inherit;color-scheme:dark}
      #msr .sx-rst{margin-inline-start:auto;background:none;border:0;color:var(--t2);font-size:13px;cursor:pointer;text-decoration:underline;min-height:34px;padding:0 6px}
      #msr .sx-sv{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px;font-size:12px;color:var(--t3)}
      #msr .sx-sv .sx-c{padding-inline-end:4px}
      #msr .sx-h{flex:none;border-bottom:1px solid var(--b1);padding:6px 18px;color:var(--t2);font-size:13px}
      #msr .sx-h .sx-in{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}
      #msr .sx-h label{display:inline-flex;gap:6px;align-items:center;cursor:pointer;min-height:34px}
      #msr .sx-h input[type=checkbox]{width:17px;height:17px;accent-color:var(--accent)}
      #msr .sx-seg{display:inline-flex;border:1px solid var(--b1);border-radius:9px;overflow:hidden}
      #msr .sx-seg button{background:none;border:0;color:var(--t2);padding:0 10px;min-height:32px;font-size:13px;cursor:pointer}
      #msr .sx-seg button.on{background:var(--s2);color:var(--accent);font-weight:600}
      #msr .sx-r{flex:1;min-height:0;overflow-y:auto}
      #msr .sx-i{padding:11px 12px;border-bottom:1px solid var(--b1);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 10px;cursor:pointer}
      #msr .sx-i:hover{background:rgba(255,255,255,.035)}
      #msr .sx-i.sub{padding-inline-start:40px;background:rgba(0,0,0,.12)}
      #msr .sx-i .w{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #msr .sx-i.nw .w::before{content:'● ';color:var(--accent)}
      #msr .sx-i .d{color:var(--t3);font-size:12px;white-space:nowrap}
      #msr .sx-i .s{grid-column:1/3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #msr .sx-i .m{grid-column:1/3;font-size:12px;color:var(--t3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #msr .sx-i .m > span{color:var(--t1)}
      #msr .sx-i .m.pv > span{color:var(--t3)}
      #msr .sx-i .g{grid-column:1/3;display:flex;flex-wrap:wrap;gap:5px;margin-top:3px}
      #msr .sx-t{font-size:11px;padding:2px 8px;border-radius:9px;background:var(--s2);border:1px solid var(--b1);color:var(--t2);white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
      #msr .sx-t.y{background:rgba(232,197,106,.16);border-color:rgba(232,197,106,.4);color:var(--accent)}
      #msr button.sx-t{cursor:pointer;font-family:inherit;min-height:24px}
      #msr button.sx-t:hover{border-color:var(--accent)}
      #msr mark{background:var(--accent);color:#1d1a14;border-radius:3px;padding:0 2px}
      #msr .sx-e{color:var(--t3);text-align:center;padding:46px 16px;line-height:1.6}
      #msr .sx-more{display:block;margin:14px auto}
      #msr .sx-pop{position:fixed;z-index:5;background:var(--s1);border:1px solid var(--b2);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.5);padding:6px;min-width:200px;max-width:min(360px,92vw);max-height:60vh;overflow-y:auto}
      #msr .sx-pop button{display:block;width:100%;text-align:start;background:none;border:0;color:var(--t1);padding:0 10px;min-height:38px;border-radius:8px;font-size:14px;cursor:pointer}
      #msr .sx-pop button:hover{background:var(--s2)}
      #msr .sx-pop button.on{color:var(--accent);font-weight:600}
      #msr .sx-pop .sx-pm{color:var(--t3);font-size:12px}
      #msr .sx-pc{display:flex;gap:6px;overflow-x:auto;margin-top:10px;padding-bottom:2px;scrollbar-width:none}
      #msr .sx-pc::-webkit-scrollbar{display:none}
      #msr .sx-pc .sx-c{flex:none}
      #msr .sx-shade{position:absolute;inset:0;background:rgba(0,0,0,.5);z-index:3}
      #msr .sx-sh{position:absolute;left:0;right:0;bottom:0;z-index:4;background:var(--s1);border-top:1px solid var(--b2);border-radius:18px 18px 0 0;box-shadow:0 -10px 30px rgba(0,0,0,.5);max-height:86%;display:flex;flex-direction:column}
      #msr .sx-sh .hd{flex:none;padding:8px 16px 4px;display:flex;flex-direction:column;gap:6px}
      #msr .sx-sh .hd i{width:40px;height:4px;border-radius:2px;background:var(--b2);align-self:center}
      #msr .sx-sh .hd div{display:flex;align-items:center;justify-content:space-between}
      #msr .sx-sh .bd{flex:1;min-height:0;overflow-y:auto;padding:4px 16px 10px}
      #msr .sx-sh .gl{font-size:12px;color:var(--t3);margin:12px 0 6px}
      #msr .sx-sh .ft{flex:none;display:flex;gap:8px;padding:10px 16px calc(14px + env(safe-area-inset-bottom));border-top:1px solid var(--b1)}
      #msr .sx-go{flex:1;background:var(--accent);color:#1d1a14;border:0;border-radius:10px;min-height:44px;font-weight:600;font-size:15px;cursor:pointer}
      #msr.ph .sx-top{padding:10px 12px 8px}
      #msr.ph .sx-bar{padding:2px 10px;min-height:42px}
      #msr.ph .sx-hint{display:none}
      #msr.ph .sx-h{padding:6px 12px}
      #msr.ph .sx-i{padding:10px 12px}
      #msr.ph .sx-i.sub{padding-inline-start:28px}
      #msr-back{position:fixed;bottom:18px;transform:translateX(-50%);display:inline-flex;align-items:center;gap:6px;background:var(--accent,#e8c56a);color:#1d1a14;border:0;border-radius:999px;padding:0 8px 0 16px;min-height:42px;font:600 14px system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer;max-width:92vw}
      #msr-back > span:first-child{white-space:nowrap}
      #msr-back span.q{max-width:min(200px,30vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400}
      #msr-back span.x{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.12);font-weight:400}
      #msr-back span.x:hover{background:rgba(0,0,0,.25)}`;
    document.head.appendChild(c);
  }
  const VARS = ['--s1', '--s2', '--b1', '--b2', '--t1', '--t2', '--t3', '--accent', '--red', '--green', '--rsm'];
  function varStr() { // цвета почты (оттенок ящика) — окно поиска лежит поверх неё
    const ov = document.getElementById('mail-ov'); if (!ov) return '';
    const cs = getComputedStyle(ov); return VARS.map(v => { const x = cs.getPropertyValue(v).trim(); return x ? v + ':' + x + ';' : ''; }).join('');
  }

  // ── разметка ──
  const chip = (label, attrs, cls) => `<button type="button" class="sx-c${cls ? ' ' + cls : ''}" ${attrs || ''}>${label}</button>`;
  const xchip = (label, rm, title) => `<span class="sx-c sel" dir="auto"><span>${label}</span><button type="button" class="sx-xx" data-a="rm" data-r="${e2(rm)}" title="${e2(title || 'Убрать')}" aria-label="Убрать">✕</button></span>`;
  const pname = p => p.text ? '«' + p.text + '»' : (p.name || p.address || '');
  function linkedCards() {
    const M = new Map();
    for (const it of (A().items() || [])) for (const l of ((it.flow && it.flow.links) || [])) { if (!l || !l.card) continue; const k = l.space + '|' + l.card; const x = M.get(k); if (x) x.n++; else M.set(k, { space: l.space, card: l.card, title: l.title || 'карточка', spaceName: l.spaceName || '', n: 1 }); }
    return [...M.values()].sort((a, b) => b.n - a.n);
  }
  function rowsHTML(sheet) {
    const st = k => S.state.includes(k);
    const rows = [];
    const R = (label, html) => sheet ? `<div class="gl">${label}</div><div class="sx-cs">${html}</div>` : `<div class="sx-l">${label}:</div><div class="sx-cs">${html}</div>`;
    rows.push(R('Где', chip('Все', 'data-a="f" data-v=""', S.folder ? '' : 'on') + FOLD.map(([k, t]) => chip(e2(t), `data-a="f" data-v="${k}"`, S.folder === k ? 'on' : '')).join('')));
    rows.push(R('Кто', S.with.map((p, k) => xchip('С: ' + e2(pname(p)) + ' <span style="opacity:.7">(от или кому)</span>', 'with:' + k, 'Убрать')).join('') + S.from.map((p, k) => xchip('От: ' + e2(pname(p)), 'from:' + k)).join('') + chip(S.from.length ? '＋ От ▾' : 'От ▾', 'data-a="pick" data-v="from" title="Выбрать, от кого письма"')
      + S.to.map((p, k) => xchip('Кому: ' + e2(pname(p)), 'to:' + k)).join('') + chip(S.to.length ? '＋ Кому ▾' : 'Кому ▾', 'data-a="pick" data-v="to" title="Выбрать, кому написаны письма"')
      + chip('✉ Отправленные мной', 'data-a="mine" title="Письма, которые написаны с твоего адреса"', S.mine ? 'on' : '')));
    rows.push(R('Когда', chip(sheet ? 'Всё время' : 'Всё время', 'data-a="per" data-v=""', S.period ? '' : 'on') + PER.map(([k, t]) => chip(t, `data-a="per" data-v="${k}"`, S.period === k ? 'on' : '')).join('')
      + chip('Свой период' + (S.period === 'custom' && (S.after || S.before) ? ': ' + (S.after ? 'с ' + dShow(S.after) : '') + (S.after && S.before ? ' ' : '') + (S.before ? 'по ' + dShow(S.before) : '') : ''), 'data-a="per" data-v="custom"', S.period === 'custom' ? 'on' : '')
      + (S.period === 'custom' ? `<label class="sx-l" style="display:inline-flex;gap:5px;align-items:center">с <input type="date" class="sx-date" data-c="after" value="${e2(S.after)}"></label><label class="sx-l" style="display:inline-flex;gap:5px;align-items:center">по <input type="date" class="sx-date" data-c="before" value="${e2(S.before)}"></label>` : '')));
    rows.push(R('Вложения', ATT.map(([k, t]) => chip(t, `data-a="att" data-v="${k}"`, S.att.includes(k) || (k === 'any' && S.att.length) ? 'on' : '')).join('') + S.file.map((x, k) => xchip('📎 ' + e2('«' + x + '»'), 'file:' + k)).join('')));
    const cardLbl = S.card ? '🗂 ' + e2(S.card.title || 'карточка') : '🗂 Связано с карточкой';
    rows.push(R('Состояние',
      chip('⏳ Ждём ответа', 'data-a="st" data-v="wait" title="Письма, на которые ждём ответа (Жду ответа, Внимание, ожидания по людям)"', st('wait') ? 'on' : '')
      + (st('wait') ? `<select class="sx-sel" data-c="waitOver" title="Сколько уже ждём" aria-label="Сколько уже ждём"><option value="0">любой срок</option>${DAYS.map(n => `<option value="${n}"${S.waitOver === n ? ' selected' : ''}>дольше ${n} дн.</option>`).join('')}</select>` : '')
      + (S.waitWho ? xchip('⏳ от: ' + e2(S.waitWho), 'waitWho') : '')
      + chip('↩ Пришёл ответ', 'data-a="st" data-v="answered"', st('answered') ? 'on' : '')
      + chip('📝 С заметкой', 'data-a="st" data-v="note"', st('note') ? 'on' : '')
      + chip(cardLbl + ' ▾', 'data-a="cardm" title="Письма, из которых сделаны записи в карточках; ▾ — выбрать карточку"', st('card') ? 'on' : '')
      + chip('⚠ Требует внимания', 'data-a="st" data-v="attn"', st('attn') ? 'on' : '')
      + chip('🕰 Не ответил(а)', 'data-a="st" data-v="noreply" title="Письма от других, на которые ещё нет твоего ответа (кроме завершённых)"', st('noreply') ? 'on' : '')
      + `<select class="sx-sel" data-c="noreplyDays" title="Дольше скольких дней" aria-label="Дольше скольких дней" style="${st('noreply') ? '' : 'border-color:var(--b1)'}">${DAYS.map(n => `<option value="${n}"${(S.noreplyDays || 3) === n ? ' selected' : ''}>&gt; ${n} дн.</option>`).join('')}</select>`
      + (!sheet && actives().length ? '<button type="button" class="sx-rst" data-a="reset">Сбросить всё</button>' : '')));
    return rows.join('');
  }
  function savedHTML(sheet) {
    const L = svLoad(), cur = snap(), q = inputQ();
    const one = s => `<span class="sx-c${sameF(s.f || {}, cur) && (s.q || '') === q ? ' on' : ''}" dir="auto"><span data-a="sv" data-v="${e2(s.id)}" style="cursor:pointer">${e2(s.name)}</span><button type="button" class="sx-xx" data-a="svm" data-v="${e2(s.id)}" title="Переименовать или удалить" aria-label="Ещё">⋯</button></span>`;
    const sug = L.some(s => s.name === SUG.name || (sameF(s.f || {}, SUG.f) && !s.q)) ? '' : `<span class="sx-c sug"><span data-a="sug" style="cursor:pointer" title="Подсказка: применить этот поиск">${e2(SUG.name)}</span><button type="button" class="sx-xx" data-a="sugsave" title="Сохранить этот поиск" aria-label="Сохранить">＋</button></span>`;
    if (sheet) return L.map(one).join('') + sug;
    return `<span>★ Сохранённые:</span>${L.map(one).join('')}${sug}${!L.length ? '<span style="opacity:.8">— нажми «★ Сохранить поиск», чтобы вернуться к нему одной кнопкой</span>' : ''}`;
  }
  function actives() { // включённые фильтры: подпись + как убрать
    const o = [];
    if (S.folder) o.push([e2(FNAME[S.folder] || S.folder), 'folder']);
    S.with.forEach((p, k) => o.push(['С: ' + e2(pname(p)) + ' (от или кому)', 'with:' + k]));
    S.from.forEach((p, k) => o.push(['От: ' + e2(pname(p)), 'from:' + k]));
    S.to.forEach((p, k) => o.push(['Кому: ' + e2(pname(p)), 'to:' + k]));
    if (S.mine) o.push(['✉ Отправленные мной', 'mine']);
    if (S.period && S.period !== 'custom') o.push([e2((PER.find(x => x[0] === S.period) || [])[1] || ''), 'period']);
    if (S.period === 'custom') o.push(['📅 ' + (S.after ? 'с ' + dShow(S.after) : '') + (S.after && S.before ? ' ' : '') + (S.before ? 'по ' + dShow(S.before) : '') || 'Свой период', 'period']);
    S.att.forEach(k => o.push([e2((ATT.find(x => x[0] === k) || [])[1] || k), 'att:' + k]));
    S.file.forEach((x, k) => o.push(['📎 «' + e2(x) + '»', 'file:' + k]));
    S.subj.forEach((x, k) => o.push(['тема: ' + e2(x), 'subj:' + k]));
    S.state.forEach(k => o.push([e2(k === 'card' && S.card ? '🗂 ' + (S.card.title || 'карточка') : k === 'wait' && S.waitOver ? '⏳ Ждём > ' + S.waitOver + ' дн.' : k === 'noreply' ? '🕰 Не ответил(а) > ' + (S.noreplyDays || 3) + ' дн.' : STSH[k] || k), 'st:' + k]));
    if (S.waitWho) o.push(['⏳ от: ' + e2(S.waitWho), 'waitWho']);
    return o;
  }
  const inputQ = () => { const i = P && P.querySelector('#msr-q'); return i ? i.value.trim() : ''; };
  const pis = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'письмо' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'письма' : 'писем');
  const per = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'переписка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'переписки' : 'переписок');

  function rowHTML(r, R, sub, cnt, root) {
    const it = r.it, Ap = A(), ts = R.terms;
    const who = r.mine ? 'Я → ' + (ppl(it).map(p => p.name || p.address).filter(Boolean).slice(0, 2).join(', ') || '…') + (ppl(it).length > 2 ? ' +' + (ppl(it).length - 2) : '') : Ap.fromOf(it);
    const subjTs = ts.concat(R.subjT);
    let m = '';
    const fl = (lbl, html, nd) => `<div class="m">${lbl}: <span${nd ? '' : ' dir="auto"'}>${html}</span>${also(lbl)}</div>`;
    const LBL = { subj: 'в теме', body: 'в тексте', atts: 'во вложении', notes: 'в заметке', from: 'от', to: 'кому' };
    const hitK = Object.keys(r.hit); if (R.fileT.length) hitK.push('atts');
    const also = lbl => { const rest = [...new Set(hitK.map(k => LBL[k]))].filter(x => x !== lbl); return rest.length ? ` <span style="color:var(--t3)">· также ${e2(rest.join(', '))}</span>` : ''; };
    const atsTs = ts.concat(R.fileT);
    if (r.hit.notes && ts.length) { const n = (it.notes || []).map(x => String((x && x.text) || '')).find(x => rangesOf(x, ts).length); if (n != null) m = fl(LBL.notes, '«' + snippet(n, ts, 30, 60) + '»'); }
    if (!m && (r.hit.atts || R.fileT.length)) { const a = realAtts(it).find(x => rangesOf(x.name || '', atsTs).length); if (a) m = fl(LBL.atts, '📎 <bdi dir="auto">' + hl(a.name || '', atsTs) + '</bdi>', 1); }
    if (!m && r.hit.body) { const s = snippet(it.body, ts); if (s) m = fl(LBL.body, s); }
    if (!m && r.hit.from) m = fl(LBL.from, hl((it.from_name || '') + (it.from_addr ? ' <' + it.from_addr + '>' : ''), ts));
    if (!m && r.hit.to) { const p = ppl(it).find(x => rangesOf((x.name || '') + ' ' + (x.address || ''), ts).length); if (p) m = fl(LBL.to, hl((p.name ? p.name + ' ' : '') + '<' + (p.address || '') + '>', ts)); }
    if (!m && (r.hit.subj || R.subjT.length)) m = fl(LBL.subj, hl(it.subject || '', subjTs));
    if (!m) { const pv = String(it.body || '').replace(/\s+/g, ' ').trim().slice(0, 140); if (pv) m = `<div class="m pv"><span dir="auto">${e2(pv)}</span></div>`; }
    const tg = [];
    if (it.folder !== 'sent') tg.push(`<span class="sx-t">${e2(FNAME[it.folder || 'inbox'] || it.folder)}</span>`);
    if (r.mine) tg.push('<span class="sx-t">✉ отправлено мной</span>');
    if (isAnswered(it)) tg.push('<span class="sx-t y">↩ пришёл ответ</span>');
    else if (isWaiting(it) && !r.mine) tg.push(`<span class="sx-t y">⏳ ждём ${Math.max(1, Math.floor((Date.now() - waitSince(it)) / DAY))} дн.</span>`);
    else if (isWaiting(it)) tg.push(`<span class="sx-t y">⏳ ждём ${Math.max(1, Math.floor((Date.now() - waitSince(it)) / DAY))} дн.</span>`);
    const nn = (it.notes || []).filter(x => x && String(x.text || '').trim()).length; if (nn) tg.push(`<span class="sx-t">📝 ${nn}</span>`);
    const na = realAtts(it).length; if (na) tg.push(`<span class="sx-t">📎 ${na}</span>`);
    const L = (it.flow && it.flow.links) || []; if (L.length) tg.push(`<span class="sx-t" dir="auto">🗂 ${e2(L[0].title || 'карточка')}${L.length > 1 ? ' +' + (L.length - 1) : ''}</span>`);
    if (cnt > 1) tg.push(`<button type="button" class="sx-t y" data-a="thr" data-v="${e2(root)}" title="${EXP.has(root) ? 'Свернуть переписку' : 'Показать все найденные письма переписки'}">💬 ${cnt} в переписке ${EXP.has(root) ? '▴' : '▾'}</button>`);
    const whoTs = r.hit.from || r.hit.to ? ts : [];
    return `<div class="sx-i${sub ? ' sub' : ''}${!it.is_read && !r.mine ? ' nw' : ''}" data-id="${e2(it.id)}" role="button" tabindex="0">
      <span class="w" dir="auto">${whoTs.length ? hl(who, whoTs) : e2(who)}</span><span class="d">${e2(Ap.fdate(dOf(it)))}</span>
      <span class="s" dir="auto">${subjTs.length ? hl(it.subject || '(без темы)', subjTs) : e2(it.subject || '(без темы)')}</span>
      ${m}<div class="g">${tg.join('')}</div></div>`;
  }

  // ── поиск и вывод ──
  function current() { // фильтры + незавершённое слово-подсказка в конце строки (действует сразу, в фишку — после пробела)
    const q = inputQ(), tk = lex(q), f = snap(); const rest = [];
    for (const t of tk) { if (t.op && applyOp(f, t)) continue; rest.push(t); }
    return { f, tk: rest };
  }
  function absorb(all) { // понятые слова-подсказки → фильтры; в строке остаётся остальное
    const inp = P && P.querySelector('#msr-q'); if (!inp) return false;
    const q = inp.value, tk = lex(q); let out = '', p = 0, ch = false;
    for (const t of tk) { if (t.op && (all || t.done) && applyOp(S, t)) { out += q.slice(p, t.start); p = t.end; ch = true; } }
    if (!ch) return false;
    out += q.slice(p); inp.value = out.replace(/\s{2,}/g, ' ').replace(/^\s+/, '');
    return true;
  }
  function run() {
    if (!P || !A()) return;
    try {
      const { f, tk } = current();
      const R = search(f, tk); LAST = R;
      paintRes(R); if (SHEET) paintSheetFoot();
    } catch (e) { try { console.warn('mail search', e); } catch (_) {} }
  }
  function paintRes(R) {
    const box = P.querySelector('.sx-rl'), hd = P.querySelector('.sx-h .sx-in'); if (!box) return;
    let list = R.rows, groups = null;
    if (S.group) {
      const th = threads(A().items() || []); const G = new Map();
      for (const r of list) { const k = th.root.get(r.it.id) || r.it.id; if (!G.has(k)) G.set(k, []); G.get(k).push(r); }
      groups = [...G.entries()];
    }
    const n = R.rows.length;
    hd.innerHTML = `<b style="color:var(--t1);font-weight:600">Найдено ${e2(pis(n))}${groups ? ' · ' + e2(per(groups.length)) : ''}</b>
      <span class="sx-seg" role="group" aria-label="Порядок"><button type="button" data-a="sort" data-v="date" class="${S.sort !== 'rel' ? 'on' : ''}">по дате</button><button type="button" data-a="sort" data-v="rel" class="${S.sort === 'rel' ? 'on' : ''}" title="Сначала письма, где слова нашлись в теме и у отправителя">по совпадению</button></span>
      <label><input type="checkbox" data-c="group"${S.group ? ' checked' : ''}> сгруппировать по переписке</label>`;
    if (!n) {
      const empty = !inputQ() && !actives().length;
      box.innerHTML = `<div class="sx-e">${empty ? 'Напиши слово, имя или адрес — поиск идёт сразу по теме, тексту, заметкам, вложениям и людям.<br>Подсказки: <b>от:</b>имя · <b>кому:</b> · <b>файл:</b> · <b>тема:</b> · <b>после:</b>01.12 · <b>до:</b>31.12 · <b>есть:вложение</b> · <b>жду:</b>3<br>«Слова в кавычках» — точная фраза.' : 'Ничего не нашлось.<br>Попробуй меньше слов или сними часть фильтров.' + (actives().length ? '<br><button type="button" class="sx-btn" data-a="reset" style="margin-top:10px">Сбросить фильтры</button>' : '')}</div>`;
      return;
    }
    let html = '', shown = 0;
    if (groups) {
      for (const [k, rs] of groups) {
        if (shown >= LIM) break;
        html += rowHTML(rs[0], R, false, rs.length, k); shown++;
        if (rs.length > 1 && EXP.has(k)) for (const r of rs.slice(1)) { html += rowHTML(r, R, true, 0, k); shown++; }
      }
      if (groups.length > LIM) html += `<button type="button" class="sx-btn sx-more" data-a="more">Показать ещё</button>`;
    } else {
      for (const r of list.slice(0, LIM)) html += rowHTML(r, R, false, 0, '');
      if (list.length > LIM) html += `<button type="button" class="sx-btn sx-more" data-a="more">Показать ещё ${Math.min(200, list.length - LIM)} из ${list.length - LIM}</button>`;
    }
    box.innerHTML = html;
    if (SHEET) paintSheetFoot();
  }
  function paintTop() {
    if (!P) return;
    const ph = isPh(); P.classList.toggle('ph', ph);
    const tk = P.querySelector('.sx-tks');
    if (tk) tk.innerHTML = S.subj.map((x, k) => `<span class="sx-tk" dir="auto">тема: <b>${e2(x)}</b><button type="button" class="sx-xx" data-a="rm" data-r="subj:${k}" aria-label="Убрать">✕</button></span>`).join('');
    const fb = P.querySelector('.sx-fb');
    if (ph) {
      const a = actives();
      fb.innerHTML = `<div class="sx-pc">${chip('⚙ Фильтры' + (a.length ? ' · ' + a.length : ''), 'data-a="sheet"', a.length ? 'sel' : '')}${a.map(([l, r]) => xchip(l, r)).join('')}${!a.length ? svLoad().slice(0, 6).map(s => chip('★ ' + e2(s.name), `data-a="sv" data-v="${e2(s.id)}"`)).join('') : ''}</div>`;
    } else fb.innerHTML = `<div class="sx-f">${rowsHTML(false)}</div><div class="sx-sv">${savedHTML(false)}</div>`;
    P.querySelector('.sx-cl').textContent = ph ? 'Отмена' : '✕';
    P.querySelector('.sx-save').innerHTML = ph ? '★' : '★ Сохранить поиск';
    if (SHEET) paintSheet();
  }
  function refresh() { paintTop(); run(); }

  // ── шторка фильтров (телефон) ──
  function paintSheet() {
    let sh = P.querySelector('.sx-sh');
    if (!sh) {
      const shade = document.createElement('div'); shade.className = 'sx-shade'; shade.dataset.a = 'sheetx'; P.appendChild(shade);
      sh = document.createElement('div'); sh.className = 'sx-sh'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', 'Фильтры');
      sh.innerHTML = '<div class="hd"><i></i><div><b style="font-size:16px">Фильтры</b><button type="button" class="sx-rst" data-a="reset" style="margin:0">Сбросить всё</button></div></div><div class="bd"></div><div class="ft"><button type="button" class="sx-go" data-a="sheetx"></button></div>';
      P.appendChild(sh);
    }
    const bd = sh.querySelector('.bd'), y = bd.scrollTop;
    const sv = savedHTML(true);
    bd.innerHTML = rowsHTML(true) + `<div class="gl">Порядок</div><div class="sx-cs">${chip('По дате', 'data-a="sort" data-v="date"', S.sort !== 'rel' ? 'on' : '')}${chip('По совпадению', 'data-a="sort" data-v="rel"', S.sort === 'rel' ? 'on' : '')}${chip('💬 Сгруппировать по переписке', 'data-a="grp"', S.group ? 'on' : '')}</div>`
      + `<div class="gl">★ Сохранённые поиски</div><div class="sx-cs">${sv}${chip('★ Сохранить этот поиск', 'data-a="save"')}</div>`;
    bd.scrollTop = y;
    paintSheetFoot();
  }
  function paintSheetFoot() { const b = P && P.querySelector('.sx-sh .sx-go'); if (b && LAST) b.textContent = 'Показать ' + pis(LAST.rows.length); }
  function sheetOpen(on) {
    SHEET = !!on;
    if (!SHEET) { P.querySelectorAll('.sx-sh,.sx-shade').forEach(x => x.remove()); return; }
    paintSheet();
  }

  // ── всплывающие меню ──
  function popClose() { if (POP) { POP.remove(); POP = null; } }
  function pop(btn, html, onPick) {
    popClose();
    const d = document.createElement('div'); d.className = 'sx-pop'; d.innerHTML = html; P.appendChild(d); POP = d;
    const r = btn.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight;
    let x = Math.min(r.left, window.innerWidth - w - 8), y = r.bottom + 4; if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 4);
    d.style.left = Math.max(8, x) + 'px'; d.style.top = y + 'px';
    d.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; e.stopPropagation(); popClose(); onPick(b.dataset.p); });
  }

  // ── окно для названия ──
  function askName(title, def) {
    return new Promise(res => {
      const w = document.createElement('div');
      w.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px;' + varStr());
      w.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b2);border-radius:14px;padding:16px;width:100%;max-width:400px;color:var(--t1);font-size:14px;box-sizing:border-box">
        <div style="font-weight:700;font-size:16px;margin-bottom:10px">${e2(title)}</div>
        <input id="msr-nm" type="text" dir="auto" maxlength="60" autocomplete="off" value="${e2(def || '')}" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:10px;font-family:inherit;font-size:15px">
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button type="button" id="msr-nn" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;padding:9px 14px;cursor:pointer;font-family:inherit;font-size:14px;min-height:40px">Отмена</button><button type="button" id="msr-ny" style="background:var(--accent);border:0;color:#141414;border-radius:8px;padding:9px 16px;cursor:pointer;font-weight:700;font-family:inherit;font-size:14px;min-height:40px">Сохранить</button></div></div>`;
      document.body.appendChild(w);
      const inp = w.querySelector('#msr-nm');
      const done = v => { w.remove(); res(v); const q = P && P.isConnected && !isPh() && P.querySelector('#msr-q'); if (q) q.focus(); };
      w.querySelector('#msr-nn').onclick = () => done(null);
      w.querySelector('#msr-ny').onclick = () => { const v = inp.value.trim(); if (!v) { inp.focus(); inp.style.borderColor = 'var(--red)'; return; } done(v.slice(0, 60)); };
      w.addEventListener('click', e => { if (e.target === w) done(null); });
      w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } else if (e.key === 'Enter') { e.preventDefault(); w.querySelector('#msr-ny').click(); } });
      setTimeout(() => { inp.focus(); inp.select(); }, 40);
    });
  }

  // ── действия ──
  function removeF(r) {
    const [k, v] = String(r).split(':');
    if (k === 'folder') S.folder = '';
    else if (k === 'from' || k === 'to' || k === 'with' || k === 'file' || k === 'subj') S[k].splice(+v, 1);
    else if (k === 'mine') S.mine = false;
    else if (k === 'period') { S.period = ''; S.after = ''; S.before = ''; }
    else if (k === 'att') S.att = v === 'any' ? [] : S.att.filter(x => x !== v);
    else if (k === 'st') { S.state = S.state.filter(x => x !== v); if (v === 'card') S.card = null; if (v === 'wait') { S.waitOver = 0; S.waitWho = ''; } }
    else if (k === 'waitWho') S.waitWho = '';
  }
  async function pick(side) {
    const Ap = A(); if (!Ap || !Ap.peopleDlg) return;
    const cur = S[side].filter(p => p.address);
    const r = await Ap.peopleDlg({ title: side === 'from' ? 'От кого письма' : 'Кому написаны письма', sub: 'Можно выбрать нескольких — найдутся письма любого из них', label: side === 'from' ? 'От' : 'Кому', initial: cur, ok: 'Готово', saveGroup: false, validate: () => '' });
    if (!r) return;
    const txt = S[side].filter(p => !p.address);
    S[side] = [...r.people.map(p => ({ name: p.name || '', address: low(p.address) })), ...txt];
    refresh();
  }
  async function saveCur(def, f, q) {
    const nm = await askName('★ Сохранить поиск', def || (q || inputQ()) || autoName()); if (!nm) return;
    const L = svLoad(); const ex = L.find(s => s.name === nm);
    const o = { id: ex ? ex.id : sid(), name: nm, q: q != null ? q : inputQ(), f: f || snap() };
    if (ex) Object.assign(ex, o); else L.push(o);
    svKeep(L); T('★ Поиск «' + nm + '» сохранён'); refresh();
  }
  function autoName() { const a = actives().map(x => x[0].replace(/&[^;]+;/g, '')); return a.slice(0, 2).join(', ').slice(0, 50) || 'Мой поиск'; }
  function applySaved(s) {
    S = { ...blank(), ...clone(s.f || {}) }; LIM = 200; EXP.clear();
    const i = P.querySelector('#msr-q'); if (i) i.value = s.q || '';
    refresh();
  }
  async function onClick(e) {
    const t = e.target;
    if (POP && !POP.contains(t)) popClose();
    const b = t.closest('[data-a]');
    if (!b) {
      const row = t.closest('.sx-i'); if (row) return openRes(row.dataset.id);
      return;
    }
    const a = b.dataset.a, v = b.dataset.v;
    if (a === 'close') return closeAll();
    if (a === 'save') return saveCur();
    if (a === 'f') { S.folder = v || ''; }
    else if (a === 'pick') return pick(v);
    else if (a === 'mine') S.mine = !S.mine;
    else if (a === 'per') { if (v === 'custom') { S.period = S.period === 'custom' ? '' : 'custom'; if (!S.period) { S.after = ''; S.before = ''; } } else { S.period = v || ''; S.after = ''; S.before = ''; } }
    else if (a === 'att') { if (v === 'any') S.att = S.att.length ? [] : ['any']; else { S.att = S.att.filter(x => x !== 'any'); S.att = S.att.includes(v) ? S.att.filter(x => x !== v) : [...S.att, v]; } }
    else if (a === 'st') { S.state = S.state.includes(v) ? S.state.filter(x => x !== v) : [...S.state, v]; if (v === 'wait' && !S.state.includes('wait')) { S.waitOver = 0; S.waitWho = ''; } }
    else if (a === 'cardm') {
      const C = linkedCards();
      if (!C.length) { S.state = S.state.includes('card') ? S.state.filter(x => x !== 'card') : [...S.state, 'card']; S.card = null; }
      else {
        pop(b, `<button type="button" data-p="__any" class="${S.state.includes('card') && !S.card ? 'on' : ''}">🗂 С любой карточкой</button>${C.map((c, k) => `<button type="button" data-p="${k}" dir="auto" class="${S.card && String(S.card.card) === String(c.card) ? 'on' : ''}">${e2(c.title)} <span class="sx-pm">· ${e2(c.spaceName)} · ${c.n}</span></button>`).join('')}${S.state.includes('card') ? '<button type="button" data-p="__off" class="sx-pm">✕ Не важно</button>' : ''}`, p => {
          if (p === '__off') { S.state = S.state.filter(x => x !== 'card'); S.card = null; }
          else { if (!S.state.includes('card')) S.state.push('card'); S.card = p === '__any' ? null : { space: C[+p].space, card: C[+p].card, title: C[+p].title }; }
          refresh();
        });
        return;
      }
    }
    else if (a === 'rm') removeF(b.dataset.r);
    else if (a === 'reset') { const keep = { sort: S.sort, group: S.group }; S = { ...blank(), ...keep }; const i = P.querySelector('#msr-q'); if (i && !SHEET) i.value = ''; }
    else if (a === 'sort') S.sort = v === 'rel' ? 'rel' : 'date';
    else if (a === 'grp') S.group = !S.group;
    else if (a === 'sv') { const s = svLoad().find(x => x.id === v); if (s) applySaved(s); return; }
    else if (a === 'svm') {
      pop(b, '<button type="button" data-p="ren">✎ Переименовать</button><button type="button" data-p="upd">↻ Заменить текущим поиском</button><button type="button" data-p="del" style="color:var(--red)">🗑 Удалить</button>', async p => {
        const L = svLoad(), s = L.find(x => x.id === v); if (!s) return;
        if (p === 'ren') { const nm = await askName('✎ Новое название', s.name); if (!nm) return; s.name = nm; svKeep(L); T('✎ Переименовано'); }
        else if (p === 'upd') { s.q = inputQ(); s.f = snap(); svKeep(L); T('↻ Поиск «' + s.name + '» обновлён'); }
        else if (p === 'del') { const ok = typeof window.mcAsk === 'function' ? await window.mcAsk('Удалить сохранённый поиск «' + s.name + '»?', 'Удалить', 'Отмена', true) : window.confirm('Удалить сохранённый поиск «' + s.name + '»?'); if (!ok) return; svKeep(L.filter(x => x.id !== v)); T('🗑 Поиск «' + s.name + '» удалён'); }
        refresh();
      });
      return;
    }
    else if (a === 'sug') { applySaved({ q: SUG.q, f: SUG.f }); return; }
    else if (a === 'sugsave') return saveCur(SUG.name, { ...blank(), ...clone(SUG.f) }, SUG.q);
    else if (a === 'more') { LIM += 200; run(); return; }
    else if (a === 'thr') { e.stopPropagation(); if (EXP.has(v)) EXP.delete(v); else EXP.add(v); if (LAST) paintRes(LAST); return; }
    else if (a === 'sheet') { sheetOpen(true); return; }
    else if (a === 'sheetx') { sheetOpen(false); return; }
    else return;
    LIM = 200; refresh();
  }
  function onChange(e) {
    const t = e.target, c = t && t.dataset && t.dataset.c; if (!c) return;
    if (c === 'group') S.group = !!t.checked;
    else if (c === 'waitOver') S.waitOver = +t.value || 0;
    else if (c === 'noreplyDays') { S.noreplyDays = +t.value || 3; if (!S.state.includes('noreply')) S.state.push('noreply'); }
    else if (c === 'after' || c === 'before') { S[c] = /^\d{4}-\d\d-\d\d$/.test(t.value) ? t.value : ''; S.period = 'custom'; }
    else return;
    refresh();
  }

  // ── открыть письмо / вернуться к результатам ──
  function openRes(id) {
    const Ap = A(); if (!Ap) return;
    const r = P.querySelector('.sx-r'); SCROLL = r ? r.scrollTop : 0;
    minimize();
    if (!Ap.open(id)) T('Письмо не найдено — возможно, его удалили', true);
  }
  function minimize() {
    if (!P) return; popClose(); sheetOpen(false); MIN = true; P.remove(); showBack();
  }
  function showBack() {
    hideBack(); const ov = document.getElementById('mail-ov'); if (!ov) return;
    const r = ov.getBoundingClientRect(), q = inputQ() || actives().map(x => x[0].replace(/&[^;]+;/g, '')).join(', ');
    const b = document.createElement('button'); b.type = 'button'; b.id = 'msr-back';
    b.setAttribute('style', 'z-index:1700;left:' + Math.round(r.left + r.width / 2) + 'px;' + varStr());
    b.innerHTML = `<span>← К результатам</span>${q ? `<span class="q" dir="auto">· ${e2(q)}</span>` : ''}<span class="x" data-x="1" title="Закрыть поиск" aria-label="Закрыть поиск">✕</span>`;
    b.addEventListener('click', e => { if (e.target.closest('[data-x]')) closeAll(); else restore(); });
    document.body.appendChild(b); BACK = b;
  }
  function hideBack() { if (BACK) { BACK.remove(); BACK = null; } const o = document.getElementById('msr-back'); if (o) o.remove(); }
  function restore() {
    if (!P) return; hideBack(); MIN = false;
    P.setAttribute('style', baseStyle()); document.body.appendChild(P); refresh();
    const r = P.querySelector('.sx-r'); if (r) r.scrollTop = SCROLL;
    if (!isPh()) { const i = P.querySelector('#msr-q'); if (i) i.focus(); }
  }
  function closeAll() {
    popClose(); hideBack(); if (P) P.remove(); P = null; MIN = false; SHEET = false; LAST = null; EXP.clear();
    clearTimeout(TMR);
  }
  const baseStyle = () => 'position:fixed;inset:0;z-index:2000;' + varStr();

  function build() {
    css();
    P = document.createElement('div'); P.id = 'msr';
    P.setAttribute('style', baseStyle());
    P.setAttribute('role', 'dialog'); P.setAttribute('aria-label', 'Поиск по почте');
    P.innerHTML = `<div class="sx-top"><div class="sx-in"><div class="sx-row1"><label class="sx-bar"><span aria-hidden="true">🔍</span><span class="sx-tks" style="display:contents"></span><input id="msr-q" type="search" dir="auto" autocomplete="off" spellcheck="false" enterkeyhint="search" placeholder="Слова, «фраза», от:имя, файл:, тема:, после:01.12" aria-label="Что искать"><span class="sx-hint">Esc — закрыть</span></label><button type="button" class="sx-btn sx-save" data-a="save" title="Сохранить поиск (слова и фильтры)"></button><button type="button" class="sx-btn sx-cl" data-a="close" title="Закрыть поиск (Esc)"></button></div><div class="sx-fb"></div></div></div>
      <div class="sx-h"><div class="sx-in"></div></div><div class="sx-r"><div class="sx-in sx-rl"></div></div>`;
    document.body.appendChild(P);
    P.addEventListener('click', e => { onClick(e).catch(() => {}); });
    P.addEventListener('change', onChange);
    P.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('sx-i')) { e.preventDefault(); openRes(e.target.dataset.id); } });
    const inp = P.querySelector('#msr-q');
    inp.addEventListener('input', () => {
      if (absorb(false)) paintTop();
      clearTimeout(TMR); TMR = setTimeout(() => { LIM = 200; run(); }, 150);
    });
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(TMR); absorb(true); LIM = 200; refresh(); const f = P.querySelector('.sx-r .sx-i'); if (f && (e.ctrlKey || e.metaKey)) openRes(f.dataset.id); }
      else if (e.key === 'Backspace' && !inp.value && inp.selectionStart === 0 && S.subj.length) { S.subj.pop(); refresh(); }
    });
  }
  function presets(o) {
    const Ap = A(); const C = (() => { try { return Ap.contacts(); } catch (_) { return []; } })();
    const pp = L => (Array.isArray(L) ? L : [L]).filter(Boolean).map(x => typeof x === 'object' ? { name: x.name || '', address: low(x.address) } : { name: ((C.find(c => c.address === low(x)) || {}).name) || '', address: low(x) }).filter(p => p.address);
    S = blank();
    if (o.mode === 'either') { const M = new Map(); [...pp(o.from || []), ...pp(o.to || [])].forEach(p => { if (!M.has(p.address) || (!M.get(p.address).name && p.name)) M.set(p.address, p); }); S.with = [...M.values()]; }
    else { if (o.from) S.from = pp(o.from); if (o.to) S.to = pp(o.to); }
    if (o.mine) S.mine = true;
    if (o.folder && FNAME[o.folder] && o.folder !== 'sent') S.folder = o.folder; else if (o.folder === 'sent') S.mine = true;
    if (o.period) { if (typeof o.period === 'object') { S.period = 'custom'; S.after = parseD(o.period.after || o.period.from || '') || ''; S.before = parseD(o.period.before || o.period.to || '') || ''; } else if (PER.some(x => x[0] === o.period)) S.period = o.period; }
    if (o.att) { const L = o.att === true ? ['any'] : (Array.isArray(o.att) ? o.att : [o.att]); S.att = L.filter(k => ATT.some(x => x[0] === k)); }
    if (o.state) S.state = (Array.isArray(o.state) ? o.state : [o.state]).filter(k => STS.some(x => x[0] === k));
    if (o.waitOver) S.waitOver = +o.waitOver || 0;
    if (o.noreplyDays) S.noreplyDays = +o.noreplyDays || 3;
    if (o.card && o.card.card) { if (!S.state.includes('card')) S.state.push('card'); const c = linkedCards().find(x => String(x.card) === String(o.card.card)); S.card = { space: o.card.space || (c && c.space) || '', card: o.card.card, title: o.card.title || (c && c.title) || 'карточка' }; }
    const i = P.querySelector('#msr-q'); i.value = o.q ? String(o.q) : ''; absorb(true);
  }
  function openSearch(o) {
    const Ap = A(); if (!Ap) return;
    if (!Ap.isOpen()) Ap.openBox();
    const hasPre = ['q', 'from', 'to', 'mine', 'folder', 'period', 'att', 'state', 'card', 'waitOver', 'noreplyDays'].some(k => o[k] != null && o[k] !== '' && !(Array.isArray(o[k]) && !o[k].length));
    if (P && !hasPre) { if (MIN) restore(); else { const i = P.querySelector('#msr-q'); if (i) { i.focus(); i.select(); } } return; }
    if (!P) build(); else if (MIN) { hideBack(); MIN = false; P.setAttribute('style', baseStyle()); document.body.appendChild(P); }
    SHEET = false; EXP.clear(); LIM = 200;
    if (hasPre) presets(o); else { S = blank(); P.querySelector('#msr-q').value = ''; }
    refresh();
    if (o.open && LAST && LAST.rows.length) { openRes(LAST.rows[0].it.id); return; }
    if (!isPh() || !hasPre) setTimeout(() => { const i = P && P.querySelector('#msr-q'); if (i && P.isConnected) { i.focus(); try { const n = i.value.length; i.setSelectionRange(n, n); } catch (_) {} } }, 30);
  }

  // ── клавиши (один раз): Ctrl+F при открытой почте, Esc ──
  const topDlg = () => { // есть ли окно поверх поиска (выбор людей, название, вопрос)
    if (!P || !P.isConnected) return true;
    let x = P.nextElementSibling;
    for (; x; x = x.nextElementSibling) { const s = x.getAttribute('style') || ''; if (x.tagName === 'DIV' && /z-index:\s*(2000|2100)/.test(s) && getComputedStyle(x).display !== 'none') return true; }
    return !!document.querySelector('.overlay.on');
  };
  if (!window.__mcMailSearchKeys) {
    window.__mcMailSearchKeys = true;
    window.addEventListener('keydown', e => {
      try {
        if (e.key === 'Escape' && P && !MIN && P.isConnected) {
          if (topDlg()) return;
          e.preventDefault(); e.stopImmediatePropagation();
          if (POP) popClose(); else if (SHEET) sheetOpen(false); else closeAll();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyF' || /^[fFаА]$/.test(e.key))) {
          const Ap = A(); if (!Ap || !Ap.isOpen()) return;
          if (P && !MIN && P.isConnected) { if (topDlg()) return; e.preventDefault(); const i = P.querySelector('#msr-q'); if (i) { i.focus(); i.select(); } return; }
          const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
          if (document.querySelector('body > div[style*="z-index:2000"], body > div[style*="z-index:2100"]')) return;
          e.preventDefault(); openSearch({});
        }
      } catch (_) {}
    }, true);
    window.addEventListener('resize', () => { if (P && !MIN && P.isConnected) { const ph = isPh(); if (ph !== P.classList.contains('ph')) { if (!ph) sheetOpen(false); paintTop(); } } else if (MIN && BACK) showBack(); });
  }
  // почту закрыли — поиск и «← К результатам» уходят вместе с ней; «назад» на телефоне убрал окно — забыть его
  if (!OBS && typeof MutationObserver === 'function') {
    OBS = new MutationObserver(() => {
      try {
        if (MIN && !(A() && A().isOpen())) closeAll();
        else if (P && !MIN && !P.isConnected) closeAll();
      } catch (_) {}
    });
    OBS.observe(document.body, { childList: true });
  }

  window.mcMailSearch = function (o) {
    try { openSearch(o && typeof o === 'object' ? o : {}); } catch (e) { try { console.warn('mcMailSearch', e); } catch (_) {} T('Не удалось открыть поиск', true); }
  };
  // для проверки (t48): нормализация и разбор строки
  window.mcMailSearch._norm = norm; window.mcMailSearch._lex = lex; window.mcMailSearch._run = () => { run(); return LAST ? LAST.rows.length : -1; };
})();
