// «Досье человека» (этап 3, s3-start, колонка 3): кто это, откуда знаем, сколько писем, чего ждём, как быстро отвечает,
// последние письма, карточки по его письмам; ✉ Написать · 🔍 Вся переписка · 👥 В группу.
// Открывается: mcMailApi.person({address, name?}) (нажатие на имя отправителя в письме).
(function () {
  'use strict';
  const A = () => window.mcMailApi || null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lw = s => String(s || '').trim().toLowerCase();
  const RE_PFX = /^\s*((re|fw|fwd|aw|wg|tr|ответ|отв|пересл|השב|תשובה|הועבר|העבר)\s*(\[\d+\])?\s*:\s*)+/i;
  const nsub = x => lw(String(x || '').replace(RE_PFX, '').replace(/\s+/g, ' '));
  const tm = x => { const t = Date.parse(x || ''); return isNaN(t) ? 0 : t; };
  const isPC = () => { try { return matchMedia('(min-width:900px)').matches; } catch (e) { return true; } };
  const ppl = it => [...(it.to_list || []), ...(it.cc_list || [])].filter(p => p && p.address);

  function css() {
    if (document.getElementById('mc-mp-css')) return;
    const c = document.createElement('style'); c.id = 'mc-mp-css';
    c.textContent = `
      #mc-mp .mpw{background:var(--s1);border:1px solid var(--b1);border-radius:14px;width:100%;max-width:520px;max-height:90vh;display:flex;flex-direction:column;color:var(--t1);font-size:14px;box-sizing:border-box;overflow:hidden}
      #mc-mp .mph{display:flex;gap:12px;align-items:center;padding:16px 16px 10px}
      #mc-mp .mpa{width:48px;height:48px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;background:rgba(232,197,106,.18);color:var(--accent);border:1px solid var(--accent)}
      #mc-mp .mpn{font-weight:700;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #mc-mp .mpm{font-size:12px;color:var(--t3);margin-top:2px;overflow-wrap:anywhere}
      #mc-mp .mpx{margin-inline-start:auto;align-self:flex-start;background:none;border:none;color:var(--t2);font-size:20px;cursor:pointer;min-width:36px;min-height:36px;border-radius:var(--rsm)}
      #mc-mp .mpb{flex:1;overflow-y:auto;padding:0 16px 8px}
      #mc-mp .mpsrc{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
      #mc-mp .mpsrc span{font-size:12px;padding:3px 9px;border-radius:12px;background:var(--s2);border:1px solid var(--b1);color:var(--t2)}
      #mc-mp .mpnum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:6px}
      #mc-mp .mpnum div{background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 6px;text-align:center;font-size:12px;color:var(--t2)}
      #mc-mp .mpnum b{display:block;font-size:18px;color:var(--t1);margin-bottom:2px}
      #mc-mp .mpnum .on b{color:var(--accent)}
      #mc-mp .mplast{font-size:12px;color:var(--t3);margin-bottom:8px}
      #mc-mp .mpsec{font-size:12px;font-weight:700;color:var(--t2);text-transform:uppercase;letter-spacing:.04em;margin:12px 0 4px}
      #mc-mp .mpl{display:flex;flex-direction:column;gap:2px;max-height:190px;overflow-y:auto}
      #mc-mp .mpi{display:flex;gap:8px;align-items:center;text-align:start;background:none;border:none;border-radius:var(--rsm);padding:7px 8px;min-height:36px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;width:100%;box-sizing:border-box}
      #mc-mp .mpi:hover{background:var(--s2)}
      #mc-mp .mpi .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #mc-mp .mpi .d{flex:none;font-size:12px;color:var(--t3)}
      #mc-mp .mpi .k{flex:none;width:16px;text-align:center;color:var(--t3)}
      #mc-mp .mpe{font-size:12px;color:var(--t3);padding:4px 8px}
      #mc-mp .mpf{display:flex;flex-wrap:wrap;gap:8px;padding:12px 16px;border-top:1px solid var(--b1);position:relative}
      #mc-mp .mpf button{background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:8px 12px;min-height:36px;font-size:14px;cursor:pointer;font-family:inherit}
      #mc-mp .mpf .pri{background:var(--accent);border-color:var(--accent);color:#141414;font-weight:700}
      #mc-mp .mpg{position:absolute;bottom:calc(100% - 6px);inset-inline-end:16px;background:var(--s1);border:1px solid var(--b2,var(--b1));border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.45);padding:4px;min-width:220px;max-width:calc(100% - 32px);max-height:260px;overflow-y:auto;display:flex;flex-direction:column}
      #mc-mp .mpg button{background:none;border:none;text-align:start;border-radius:var(--rsm);padding:8px 10px;min-height:36px}
      #mc-mp .mpg button:hover:not(:disabled){background:var(--s2)}
      #mc-mp .mpg button:disabled{color:var(--t3);cursor:default}
      #mc-mp.ph{padding:0!important;align-items:stretch!important}
      #mc-mp.ph .mpw{max-width:none;max-height:none;height:100%;border-radius:0;border:none}
      #mc-mp.ph .mpf button{flex:1 1 auto}
      #mc-mp.ph .mpf{padding-bottom:calc(12px + env(safe-area-inset-bottom,0px))}
    `;
    document.head.appendChild(c);
  }

  // одна переписка = письма, связанные служебными номерами / ответами, иначе — по теме
  function threads(ITEMS) {
    const P = new Map(), f = x => { while (P.get(x) !== x) { P.set(x, P.get(P.get(x))); x = P.get(x); } return x; };
    const u = (a, b) => { if (!P.has(a)) P.set(a, a); if (!P.has(b)) P.set(b, b); const x = f(a), y = f(b); if (x !== y) P.set(x, y); };
    for (const it of ITEMS) {
      const k = 'i:' + it.id; if (!P.has(k)) P.set(k, k);
      const mids = [it.message_id, ...((it.flow && it.flow.sent) || [])].filter(Boolean).map(lw);
      mids.forEach(m => u(k, 'm:' + m));
      [it.in_reply_to, ...(it.refs || [])].filter(Boolean).forEach(m => u(k, 'm:' + lw(m)));
      if (it.reply_of) u(k, 'i:' + it.reply_of);
      const s = nsub(it.subject); if (s) u(k, 's:' + s);
    }
    return it => f('i:' + it.id);
  }
  const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const dur = ms => { const m = ms / 60e3; if (m < 60) return '~' + Math.max(1, Math.round(m)) + ' мин'; const h = m / 60; if (h < 24) return '~' + Math.round(h) + ' ч'; return '~' + Math.round(h / 24) + ' дн.'; };
  const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m >= 11 && m <= 14 ? c : k === 1 ? a : k >= 2 && k <= 4 ? b : c; };

  function dossier(addr, hint) {
    const api = A(), ITEMS = (api.items() || []).filter(Boolean), me = api.myAddrs();
    const isFrom = it => lw(it.from_addr) === addr;
    const isTo = it => ppl(it).some(p => lw(p.address) === addr);
    const L = ITEMS.filter(it => isFrom(it) || isTo(it)).sort((a, b) => tm(b.sent_at || b.created_at) - tm(a.sent_at || a.created_at));
    // имя
    let name = String(hint || '').trim();
    if (!name) { const c = (api.contacts() || []).find(x => lw(x.address) === addr); if (c && c.name) name = c.name; }
    if (!name) for (const it of L) { if (isFrom(it) && it.from_name) { name = it.from_name; break; } const p = ppl(it).find(p => lw(p.address) === addr && p.name); if (p) { name = p.name; break; } }
    // ожидания
    const waitAddr = it => { const fa = lw(it.from_addr); if (fa && !me.has(fa)) return fa; const x = ppl(it).find(p => !me.has(lw(p.address))); return x ? lw(x.address) : fa; };
    const W = [];
    for (const it of ITEMS) {
      if (['wait', 'attn'].includes(it.folder) && it.flow && it.flow.wait && waitAddr(it) === addr) W.push({ it, what: 'ответ на письмо', since: it.flow.wait.since });
      for (const w of ((it.flow && it.flow.waits) || [])) if (!w.done && (w.to || []).some(p => lw(p && p.address) === addr)) W.push({ it, what: w.what || 'всё письмо', since: w.since, grp: w.group });
    }
    // как быстро отвечает: мой шаг (своё письмо ему / ответ / пересылка / отправка мостом) → его следующее письмо в той же переписке
    const th = threads(ITEMS), ev = new Map(), put = (k, t, mine) => { if (!t) return; if (!ev.has(k)) ev.set(k, []); ev.get(k).push({ t, mine }); };
    const nm = lw(name), nm1 = nm.split(/\s+/)[0];
    const mentions = s => { s = lw(s); return !!s && (s.includes(addr) || (nm && s.includes(nm)) || (nm1.length > 2 && s.includes(nm1))); };
    for (const it of ITEMS) {
      const k = th(it);
      if (isFrom(it)) put(k, tm(it.sent_at || it.created_at), false);
      else if (it.folder === 'sent' && isTo(it)) put(k, tm(it.sent_at || it.created_at), true);
      const f = it.flow || {};
      for (const p of (f.path || [])) if (/^(↩|➡|✂|🔔)/.test(String(p.t || '')) && mentions(p.t)) put(k, tm(p.at), true);
      for (const id in (f.jobs || {})) { const j = f.jobs[id]; if (j && j.sent && mentions(j.label)) put(k, tm(j.sent), true); }
      for (const w of (f.waits || [])) if ((w.to || []).some(p => lw(p && p.address) === addr)) put(k, tm(w.since), true);
    }
    const S = [];
    for (const E of ev.values()) {
      E.sort((a, b) => a.t - b.t); let pend = 0;
      for (const e of E) { if (e.mine) { if (!pend) pend = e.t; } else if (pend) { if (e.t > pend) S.push(e.t - pend); pend = 0; } }
    }
    // карточки по письмам этого человека
    const C = [], seen = new Set();
    for (const it of L) for (const l of ((it.flow && it.flow.links) || [])) { const k = l.space + '|' + l.card; if (!l.card || seen.has(k)) continue; seen.add(k); C.push(l); }
    return { name, L, W, S, C, n: L.length, isFrom };
  }

  async function openCard(l) {
    if (window.mcMailApi && typeof mcMailApi.openCard === 'function') { try { await mcMailApi.openCard(l.space, l.card, l.entry); return; } catch (e) {} } // 31.12: общий путь почты
    try {
      if (!isPC() && A().isOpen() && typeof window.mcMailOpen === 'function') window.mcMailOpen();
      if (!(document.body.classList.contains('in-cabinet') && typeof currentSpaceId !== 'undefined' && currentSpaceId === l.space) && typeof setCurrentSpace === 'function') await setCurrentSpace(l.space, true);
      setTimeout(() => { try { if (typeof openView === 'function') openView(l.card); } catch (e) {} }, 300);
      if (l.entry) setTimeout(() => { const el = document.querySelector('#view-ov .swipe-content[data-entryid="' + String(l.entry).replace(/"/g, '') + '"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.style.background = 'rgba(232,197,106,.28)'; el.style.borderRadius = '6px'; setTimeout(() => { el.style.background = 'transparent'; }, 3000); } }, 900);
    } catch (e) { A().T('Не удалось открыть карточку', true); }
  }

  window.mcMailPerson = async function (o) {
    try {
      const api = A(); if (!api) return;
      o = o || {}; const addr = lw(o.address); if (!addr) { api.T('Нет адреса почты', true); return; }
      document.getElementById('mc-mp')?.remove();
      css();
      let MEMB = []; try { MEMB = (await Promise.race([api.loadMembers(), new Promise(r => setTimeout(() => r(null), 2500))])) || []; } catch (e) {}
      const D = dossier(addr, o.name), name = D.name || addr;
      const spaces = [...new Set(MEMB.filter(m => lw(m.address) === addr).flatMap(m => m.spaces || []).filter(Boolean))];
      const grps = () => (api.groups() || []).filter(g => (g.people || []).some(p => lw(p.address) === addr)).map(g => g.name);
      const letter = ([...name.replace(/^[^\p{L}\p{N}]+/u, '')][0] || '?').toUpperCase();
      const last = D.L[0], lastD = last ? (api.fdate(last.sent_at || last.created_at) || '') : '';
      const fd = x => api.fdate(x) || '';
      const row = (data, k, t, d, title) => `<button type="button" class="mpi" ${data}${title ? ` title="${esc(title)}"` : ''}><span class="k">${k}</span><span class="t" dir="auto">${esc(t)}</span><span class="d">${esc(d)}</span></button>`;
      const srcHTML = () => [...spaces.map(s => '🗂 кабинет «' + s + '»'), ...grps().map(g => '👥 группа «' + g + '»')].map(s => `<span dir="auto">${esc(s)}</span>`).join('') || (D.n ? '<span>✉ из писем</span>' : '<span>новый адрес</span>');
      const ov = document.createElement('div'); ov.id = 'mc-mp'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Досье человека');
      ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px');
      if (!isPC()) ov.className = 'ph';
      const wl = D.W.map((w, k) => row(`data-o="${esc(w.it.id)}"`, '⏳', (w.it.subject || '(без темы)') + ' · ' + w.what + (w.grp ? ' · 👥 ' + w.grp : ''), w.since ? 'с ' + fd(w.since) : '', w.it.subject)).join('');
      const ll = D.L.slice(0, 5).map(it => row(`data-o="${esc(it.id)}"`, D.isFrom(it) ? '←' : '→', it.subject || '(без темы)', fd(it.sent_at || it.created_at), D.isFrom(it) ? 'От него / от неё' : 'Ему / ей')).join('');
      const cl = D.C.map((l, k) => row(`data-c="${k}"`, '🗂', (l.title || 'Карточка') + (l.spaceName ? ' · ' + l.spaceName : ''), l.done ? '✓' : '', l.title)).join('');
      ov.innerHTML = `<div class="mpw">
        <div class="mph"><span class="mpa" aria-hidden="true">${esc(letter)}</span>
          <div style="min-width:0;flex:1"><div class="mpn"><span dir="auto">${esc(name)}</span></div><div class="mpm"><span dir="ltr">${esc(addr)}</span> <button type="button" data-a="copy" title="Скопировать адрес" style="background:none;border:none;color:var(--accent);cursor:pointer;font-size:12px;padding:4px 6px;min-height:28px;font-family:inherit">⧉ копировать</button></div></div>
          <button type="button" class="mpx" data-a="x" title="Закрыть" aria-label="Закрыть">✕</button></div>
        <div class="mpb">
          <div class="mpsrc">${srcHTML()}</div>
          <div class="mpnum">
            <div><b>${D.n}</b>${plural(D.n, 'письмо', 'письма', 'писем')}</div>
            <div class="${D.W.length ? 'on' : ''}"><b>${D.W.length}</b>ждём ответа</div>
            <div title="${D.S.length >= 2 ? 'Медиана по ' + D.S.length + ' ответам' : 'Мало данных: нужно хотя бы 2 ответа'}"><b>${D.S.length >= 2 ? esc(dur(median(D.S))) : '—'}</b>обычно отвечает</div>
          </div>
          <div class="mplast">${last ? 'последнее письмо: ' + esc(lastD) : 'писем пока нет'}</div>
          ${D.W.length ? `<div class="mpsec">Ждём от ${D.name ? 'него / неё' : 'этого адреса'}</div><div class="mpl">${wl}</div>` : ''}
          <div class="mpsec">Последние письма</div><div class="mpl">${ll || '<div class="mpe">Писем нет</div>'}</div>
          ${D.C.length ? `<div class="mpsec">Карточки</div><div class="mpl">${cl}</div>` : ''}
        </div>
        <div class="mpf"><button type="button" class="pri" data-a="write">✉ Написать</button><button type="button" data-a="all">🔍 Вся переписка</button><button type="button" data-a="grp" aria-haspopup="menu">👥 В группу ▾</button></div>
      </div>`;
      document.body.appendChild(ov);
      const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
      const onKey = e => { if (e.key !== 'Escape' || !document.body.contains(ov)) return; e.preventDefault(); e.stopPropagation(); const m = ov.querySelector('.mpg'); if (m) m.remove(); else close(); };
      document.addEventListener('keydown', onKey, true);
      const who = { name: D.name || '', address: addr };
      const grpMenu = () => {
        const f = ov.querySelector('.mpf'), old = f.querySelector('.mpg'); if (old) { old.remove(); return; }
        const G = api.groups() || [], mine = new Set(grps()), can = typeof api.addToGroup === 'function';
        const m = document.createElement('div'); m.className = 'mpg'; m.setAttribute('role', 'menu');
        m.innerHTML = G.map((g, k) => `<button type="button" role="menuitem" data-g="${k}" dir="auto" ${mine.has(g.name) || !can ? 'disabled' : ''} ${!can ? 'title="Сохранение групп пока недоступно"' : ''}>👥 ${esc(g.name)} <span style="color:var(--t3);font-size:12px">${mine.has(g.name) ? '✓ уже в группе' : '(' + (g.people || []).length + ')'}</span></button>`).join('')
          + `<button type="button" role="menuitem" data-g="new" ${!can ? 'disabled title="Сохранение групп пока недоступно"' : ''}>＋ Новая группа…</button>`;
        f.appendChild(m);
      };
      ov.addEventListener('click', async e => {
        try {
          if (e.target === ov) return close();
          const menu = ov.querySelector('.mpg');
          const g = e.target.closest('[data-g]');
          if (g) {
            if (g.disabled) return;
            let gn = g.dataset.g === 'new' ? (typeof mcPrompt === 'function' ? await mcPrompt('Название новой группы', '') : prompt('Название новой группы', '')) : ((api.groups() || [])[+g.dataset.g] || {}).name;
            gn = String(gn || '').trim().slice(0, 60); if (!gn) return;
            if (await api.addToGroup(gn, who)) { api.T('👥 ' + name + ' — в группе «' + gn + '»'); const s = ov.querySelector('.mpsrc'); if (s) s.innerHTML = srcHTML(); }
            else api.T('Не удалось сохранить группу', true);
            ov.querySelector('.mpg')?.remove(); return;
          }
          if (menu && !e.target.closest('[data-a=grp]')) menu.remove();
          const b = e.target.closest('[data-a],[data-o],[data-c]'); if (!b) return;
          if (b.dataset.o) { close(); api.open(b.dataset.o); return; }
          if (b.dataset.c != null) { const l = D.C[+b.dataset.c]; close(); if (l) openCard(l); return; }
          const a = b.dataset.a;
          if (a === 'x') close();
          else if (a === 'copy') { let ok = false; try { await navigator.clipboard.writeText(addr); ok = true; } catch (_) {} api.T(ok ? '⧉ Адрес скопирован' : 'Не удалось скопировать: ' + addr, !ok); }
          else if (a === 'write') { close(); api.compose({ to: [who] }); }
          else if (a === 'all') { close(); api.search({ from: [addr], to: [addr], mode: 'either' }); }
          else if (a === 'grp') grpMenu();
        } catch (err) { try { api.T('Ошибка: ' + ((err && err.message) || err), true); } catch (_) {} }
      });
      setTimeout(() => { try { ov.querySelector('[data-a=write]').focus(); } catch (_) {} }, 50);
    } catch (e) { try { A().T('Не удалось открыть карточку человека', true); } catch (_) {} console.log('[mail person]', e && e.message); }
  };
})();
