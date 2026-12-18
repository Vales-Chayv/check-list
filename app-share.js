// ══ Общий доступ к закреплённой карточке (mc-v524 → mc-v525, 18.12) ══
// Владелец: окно «🤝 Поделиться» (люди, разделы, права), значок и точка «новое» на плитке, предупреждение при откреплении,
// напоминания и строки «заход получателя» в журнале, вопрос «открыть новый раздел?».
// Получатель: в окне закреплённых переключатель «📌 Мои / 👥 Поделились», чужие карточки по владельцам (заголовок сворачивается),
// свой просмотр карточки (без экспорта/переноса), копия без сети в IndexedDB «mc-share».
// Точка на кнопке 📌: новое от других / получатель что-то сделал в моей карточке. Журнал доступа обновляется сразу (realtime).
// Сервер: card-share.sql + card-share-2.sql (функции mc_share_*). Чужая карточка НЕ попадает в cards → её нет в поиске, Фокусе, календаре.
(function () {
  const S = window.MCSH = { owned: {}, withMe: [], due: [], loaded: false, showHidden: false, tab: 'mine' };
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const J = s => E(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")); // строка внутри onclick='…'
  const me = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || null;
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw error; return data; };
  const say = (m, bad) => { if (typeof toast === 'function') toast(m, bad); };
  const ask = (t, ok, no, danger) => (typeof mcAsk === 'function' ? mcAsk(t, ok, no, danger) : Promise.resolve(confirm(t)));
  const dmy = d => { try { return new Date(d).toLocaleDateString('ru', { day: '2-digit', month: '2-digit', year: '2-digit' }); } catch (_) { return ''; } };
  const ago = d => {
    if (!d) return '';
    const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
    if (m < 1) return 'только что'; if (m < 60) return m + ' мин назад';
    const h = Math.round(m / 60); if (h < 24) return h + ' ч назад';
    return Math.round(h / 24) + ' дн назад';
  };
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const ACT = { done: 'отметка выполнения', undone: 'снятие отметки', add: 'новая запись', reset: 'сброс галочек', section: 'новый раздел' };
  const netErr = e => !navigator.onLine || /fetch|network|Failed/i.test(String(e && (e.message || e)));
  const errText = e => {
    const m = String(e && (e.message || e) || '');
    if (netErr(e)) return 'Нет связи. Попробуйте, когда появится интернет';
    if (/no_access/.test(m)) return 'Доступ к карточке закрыт';
    if (/files_not_allowed/.test(m)) return 'Владелец не разрешил файлы';
    if (/file_too_big/.test(m)) return 'Файл больше 20 МБ';
    if (/no_uncheck/.test(m)) return 'Владелец не разрешил снимать отметки и сбрасывать';
    if (/need_section/.test(m)) return 'Выберите раздел';
    if (/no_sections_chosen/.test(m)) return 'Отметьте хотя бы один раздел';
    if (/no_sections/.test(m)) return 'Владелец не разрешил создавать разделы';
    if (/no_entry/.test(m)) return 'Эта запись вам недоступна';
    if (/not_allowed/.test(m)) return 'Делиться можно только закреплённой карточкой своего личного кабинета';
    if (/bad_until/.test(m)) return 'Дата «до» должна быть в будущем';
    return 'Не получилось: ' + m.slice(0, 80);
  };

  // ── копия без сети (только карточки, которыми поделились; по пользователю) ──
  function db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('mc-share', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function kvSet(k, v) { try { const d = await db(); await new Promise(r => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = r; t.onerror = r; }); d.close(); } catch (_) {} }
  async function kvGet(k) { try { const d = await db(); const v = await new Promise(r => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); d.close(); return v; } catch (_) { return null; } }
  window.mcShareWipe = function () {
    try { Object.keys(localStorage).filter(k => /^mcsh_/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
    return new Promise(r => { try { const q = indexedDB.deleteDatabase('mc-share'); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch (_) { r(); } });
  };
  const saveWith = () => { if (me()) kvSet('with:' + me(), S.withMe); };

  // ── «видел» (для точки): у получателя — время изменения карточки при последнем открытии ──
  const seenKey = () => 'mcsh_seen:' + me();
  const isUnseen = x => { const s = lsGet(seenKey(), {}); const u = x.card && x.card.updated_at; return !(x.card_id in s) || (u && String(u) > String(s[x.card_id] || '')); };
  const markSeen = x => { if (!x || !me()) return; const s = lsGet(seenKey(), {}); s[x.card_id] = (x.card && x.card.updated_at) || new Date().toISOString(); lsSet(seenKey(), s); };

  // ── точка на кнопке 📌 ──
  function dotOn() {
    if (S.off || !me()) return false;
    if (Object.values(S.owned).some(o => o && o.new)) return true;
    return S.withMe.some(x => !x.hidden && isUnseen(x));
  }
  window.mcSharePinDot = function () {
    if (!document.getElementById('mcsh-dot-css')) {
      const st = document.createElement('style'); st.id = 'mcsh-dot-css';
      st.textContent = '.mcsh-pdot{position:absolute;top:3px;right:3px;width:9px;height:9px;border-radius:50%;background:#e8c56a;border:2px solid var(--s2,#222);pointer-events:none;box-sizing:content-box}#pin-tab .mcsh-pdot{top:-4px;right:-4px;background:#e86060;border-color:var(--bg,#111)}';
      document.head.appendChild(st);
    }
    const on = dotOn();
    const els = [...document.querySelectorAll('[onclick="openPinPopup()"]'), document.getElementById('pin-tab')].filter(Boolean);
    els.forEach(el => {
      let d = el.querySelector(':scope > .mcsh-pdot');
      if (on && !d) { if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; d = document.createElement('span'); d.className = 'mcsh-pdot'; d.title = 'Есть новое в общих карточках'; el.appendChild(d); }
      if (!on && d) d.remove();
    });
  };

  // ── загрузка состояния ──
  let _busy = null;
  window.mcShareRefresh = function () {
    if (_busy) return _busy;
    _busy = (async () => {
      const uid = me(); if (!uid || typeof sb === 'undefined') return;
      try {
        const [owned, withMe, due] = await Promise.all([rpc('mc_share_owned'), rpc('mc_shared_with_me'), rpc('mc_share_due')]);
        S.owned = {}; (owned || []).forEach(o => { S.owned[o.card_id] = o; });
        S.withMe = withMe || []; S.due = due || []; S.loaded = true;
        saveWith(); // замена целиком: закрытые доступы из копии исчезают
        watch();
        if (Object.keys(S.owned).length) askNewSections();
      } catch (e) {
        if (/function .* does not exist|PGRST202/i.test(String(e && (e.message || e.code)))) { S.off = true; return; } // SQL ещё не установлен
        const cached = await kvGet('with:' + uid);
        if (cached && !S.loaded) S.withMe = cached;
      }
    })().finally(() => { _busy = null; try { window.mcSharePinDot(); } catch (_) {} });
    return _busy;
  };

  // ── журнал без F5: база сообщает о новых пометках доступа ──
  let _ch = null, _chUid = null, _chT = null;
  function watch() {
    if (!me() || typeof sb === 'undefined' || !sb.channel || (_ch && _chUid === me())) return;
    try {
      if (_ch && sb.removeChannel) sb.removeChannel(_ch);
      _chUid = me();
      _ch = sb.channel('mc-share-log-' + _chUid)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'card_share_log' }, pl => {
          const r = (pl && pl.new) || {};
          if (r.card_id && r.owner_id === me()) _liveIds.add(r.card_id); // получатель что-то сделал в моей карточке
          clearTimeout(_chT);
          _chT = setTimeout(async () => { await window.mcShareRefresh(); await liveOwnerView(); mcShareRepaint(); }, 700);
        }).subscribe();
    } catch (_) { _ch = null; }
  }

  // ── владелец: открытая карточка сразу показывает изменения получателя ──
  // (обычное обновление «на лету» работает только для карточек текущего кабинета, а закреплённую часто открывают из лобби)
  const _liveIds = new Set();
  async function liveOwnerView() {
    const ids = [..._liveIds]; _liveIds.clear();
    const id = window._openViewId;
    if (!id || !ids.includes(id) || !document.getElementById('view-ov')?.classList.contains('on')) return;
    const ov = document.getElementById('view-ov');
    const busy = [...ov.querySelectorAll('textarea, input[type=text]')].some(x => x.value || document.activeElement === x);
    if (busy) return; // человек что-то пишет — не перерисовываем
    try {
      const { data, error } = await sb.from('cards').select('*').eq('id', id).single();
      if (error || !data) return;
      const put = arr => { if (!Array.isArray(arr)) return; const i = arr.findIndex(c => c.id === id); if (i >= 0) arr[i] = Object.assign(arr[i], data); };
      if (typeof cards !== 'undefined') put(cards);
      put(window._pinnedCache);
      try { if (typeof local !== 'undefined' && typeof cards !== 'undefined' && cards.some(c => c.id === id && c.space_id === (typeof currentSpaceId !== 'undefined' ? currentSpaceId : null))) local.put('cards', data); } catch (_) {}
      const sh = ov.querySelector('.sheet'), st = sh ? sh.scrollTop : 0;
      if (typeof openView === 'function') openView(id);
      setTimeout(() => { const s2 = document.querySelector('#view-ov .sheet'); if (s2) s2.scrollTop = st; }, 60);
    } catch (_) {}
  }

  // ── владелец: плитка в окне закреплённых ──
  window.mcShareTileBadge = function (cardId) {
    const o = S.owned[cardId]; if (!o || !o.n) return '';
    const names = (o.names || []).join(', ');
    return ` <span title="Открыта: ${E(names)}" style="font-size:11px;font-weight:600;color:#e8c56a;background:rgba(232,197,106,.15);border-radius:9px;padding:1px 6px;margin-left:4px;vertical-align:1px">🤝 ${o.n}</span>${o.new ? '<span title="Есть новое от получателя" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#e8c56a;margin-left:5px;vertical-align:1px"></span>' : ''}`;
  };
  window.mcShareConfirmUnpin = async function (cardId) {
    const o = S.owned[cardId]; if (!o || !o.n) return true;
    return await ask(`Карточка открыта для: ${(o.names || []).join(', ')}.\nЕсли открепить, доступ отменится у всех и сам не вернётся. Открепить?`, 'Открепить', 'Отмена', true);
  };
  // кнопка в открытой карточке (app-view.js); заодно гасит точку «новое»
  window.mcShareBtn = function (card) {
    if (S.off || !card || !card.pinned || !me()) return '';
    if (Array.isArray(card.chatParticipants) && card.chatParticipants.length) return '';
    const sp = (typeof spaces !== 'undefined' ? spaces : []).find(s => s.id === card.space_id);
    if (!sp || sp.type === 'family' || sp.type === 'group' || sp.owner_id !== me()) return '';
    const o = S.owned[card.id];
    if (o && o.new) { o.new = false; rpc('mc_share_seen', { p_card: card.id }).catch(() => {}); setTimeout(() => window.mcSharePinDot(), 0); }
    return `<button onclick="mcShareOpen('${J(card.id)}')" title="Открыть карточку другому человеку" style="background:var(--s2);color:var(--accent);border:1px solid rgba(232,197,106,.3);border-radius:8px;padding:9px 14px;font-size:15px;cursor:pointer">🤝 ${o && o.n ? 'Доступ · ' + o.n : 'Поделиться'}</button>`;
  };

  // ── владелец: новый раздел в карточке, где получателю открыты не все разделы → спросить ──
  let _asking = false, _askT = 0;
  async function askNewSections(force) {
    if (_asking || (!force && Date.now() - _askT < 3000)) return;
    _asking = true; _askT = Date.now();
    try {
      const list = await rpc('mc_share_new_sections');
      const by = {};
      (list || []).forEach(x => { const k = x.card_id + '|' + x.group_id; (by[k] = by[k] || []).push(x); });
      for (const k of Object.keys(by)) {
        const xs = by[k], x = xs[0];
        const yes = await ask(`В карточке «${x.title || ''}» новый раздел «${x.group_name || ''}».\nОткрыть его для: ${xs.map(y => y.name).join(', ')}?`, 'Открыть', 'Не открывать');
        for (const y of xs) await rpc('mc_share_section_answer', { p_share: y.share_id, p_group: y.group_id, p_open: !!yes });
      }
    } catch (_) {}
    _asking = false;
  }
  // закрыли окно своей карточки — проверить, не появился ли новый раздел (свои функции не трогаем: следим за окном)
  (function watchView() {
    const v = document.getElementById('view-ov');
    if (!v) { setTimeout(watchView, 1500); return; }
    let was = v.classList.contains('on');
    new MutationObserver(() => {
      const now = v.classList.contains('on');
      if (was && !now && Object.keys(S.owned).length) setTimeout(() => askNewSections(true), 600);
      was = now;
    }).observe(v, { attributes: true, attributeFilter: ['class'] });
  })();

  // ── владелец: окно «Поделиться» ──
  function sheet(id, inner) {
    document.getElementById(id)?.remove();
    const ov = document.createElement('div'); ov.id = id;
    ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:2000;display:flex;align-items:flex-end;justify-content:center');
    ov.onclick = e => { if (e.target === ov) ov.remove(); };
    ov.innerHTML = `<div class="mcsh-box" style="background:var(--s1);border:1px solid var(--b1);border-radius:16px 16px 0 0;width:100%;max-width:560px;max-height:92vh;overflow-y:auto;padding:16px 16px calc(16px + env(safe-area-inset-bottom));box-sizing:border-box">${inner}</div>`;
    document.body.appendChild(ov);
    return ov;
  }
  const chk = (id, on, label, sub, extra) => `<label style="display:flex;align-items:flex-start;gap:10px;margin:10px 0 2px;font-size:14px;color:var(--t1);cursor:pointer">
      <input id="${id}" type="checkbox" ${on ? 'checked' : ''} ${extra || ''} style="width:20px;height:20px;accent-color:#e8c56a;flex-shrink:0;margin:0"><span>${label}${sub ? `<div style="font-size:12px;color:var(--t3);margin-top:2px">${sub}</div>` : ''}</span></label>`;
  window.mcShareOpen = async function (cardId) {
    const ov = sheet('mcsh-own-ov', '<div style="text-align:center;color:var(--t3);padding:30px">Загрузка…</div>');
    let list;
    try { list = await rpc('mc_share_candidates', { p_card: cardId }); }
    catch (e) { ov.remove(); say(errText(e), true); return; }
    let card = (typeof cards !== 'undefined' ? cards : []).find(c => c.id === cardId) || (window._pinnedCache || []).find(c => c.id === cardId);
    if (!card) { try { const { data } = await sb.from('cards').select('*').eq('id', cardId).single(); card = data; } catch (_) {} }
    card = card || {};
    const groups = Array.isArray(card.entryGroups) ? card.entryGroups.filter(g => g && g.id) : [];
    const act = list.filter(p => p.active);
    const first = act[0] || {};
    const st = {
      allow: !!first.allow_files, until: first.until ? String(first.until).slice(0, 10) : '', days: first.hide_days || 30,
      secs: Array.isArray(first.sections) ? first.sections : null, // null — все
      secOk: !!first.allow_sections, unch: first.allow_uncheck === undefined || first.allow_uncheck === null ? true : !!first.allow_uncheck
    };
    const row = p => {
      const det = p.active ? [
        'открыт с ' + dmy(p.since),
        p.last_action_at ? 'последнее: ' + (ACT[p.last_action] || 'действие') + ', ' + ago(p.last_action_at) : 'пока ничего не делал(а)',
        p.hidden_at ? 'скрыта у себя ' + Math.floor((Date.now() - new Date(p.hidden_at)) / 864e5) + ' дн' : '',
        groups.length ? (Array.isArray(p.sections) ? 'разделов открыто: ' + p.sections.length : 'все разделы') : ''
      ].filter(Boolean).join(' · ') : '';
      return `<div class="mcsh-row" data-name="${E(p.name)}" style="display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid var(--b1)">
        <input type="checkbox" data-uid="${E(p.id)}" data-was="${p.active ? 1 : 0}" ${p.active ? 'checked' : ''} style="width:20px;height:20px;accent-color:#e8c56a;flex-shrink:0">
        ${typeof mcAvatar === 'function' ? mcAvatar({ name: p.name, size: 26 }) : ''}
        <div style="flex:1;min-width:0">
          <div ${p.active ? `onclick="this.nextElementSibling.style.display=this.nextElementSibling.style.display==='none'?'block':'none'"` : ''} style="font-size:15px;color:var(--t1);${p.active ? 'cursor:pointer' : ''}" dir="auto">${E(p.name)}${p.active ? ' <span style="font-size:11px;color:var(--t3)">▾</span>' : ''}</div>
          ${p.active ? `<div style="display:none;font-size:12px;color:var(--t3);margin-top:2px">${E(det)}</div>` : ''}
        </div>
        ${p.active ? `<button onclick="mcShareRevoke('${J(cardId)}','${J(p.id)}','${J(p.name)}')" style="background:none;border:1px solid rgba(232,96,96,.35);color:var(--red);border-radius:8px;padding:5px 9px;font-size:12px;cursor:pointer;flex-shrink:0">Отменить</button>` : ''}
      </div>`;
    };
    const secAll = st.secs === null;
    const secBlock = groups.length ? `
      <div style="margin-top:14px;font-size:13px;font-weight:700;color:var(--t2)">Какие разделы открыть</div>
      ${chk('mcsh-sec-all', secAll, '<b>Все разделы</b>', 'и те, что появятся позже', `onchange="document.querySelectorAll('#mcsh-own-ov input[data-sec]').forEach(x=>{x.checked=this.checked;})"`)}
      <div style="margin-left:30px">${groups.map(g => `<label style="display:flex;align-items:center;gap:10px;padding:5px 0;font-size:14px;color:var(--t1);cursor:pointer"><input type="checkbox" data-sec="${E(g.id)}" ${secAll || st.secs.includes(g.id) ? 'checked' : ''} onchange="if(!this.checked)document.getElementById('mcsh-sec-all').checked=false" style="width:18px;height:18px;accent-color:#e8c56a"><span dir="auto">${E(g.name || 'Раздел')}</span></label>`).join('')}</div>
      <div style="font-size:12px;color:var(--t3);margin:2px 0 0 30px">Записи без раздела получатель не увидит.</div>
      ${chk('mcsh-secok', st.secOk, 'Разрешить создавать разделы', 'Свой раздел получатель видит всегда')}` : '';
    ov.querySelector('.mcsh-box').innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px"><b style="flex:1;font-size:17px;color:var(--t1)">🤝 Кому открыть карточку</b>
        <button onclick="document.getElementById('mcsh-own-ov').remove()" style="background:var(--s2);border:none;color:var(--t2);width:30px;height:30px;border-radius:50%;cursor:pointer">✕</button></div>
      <div style="font-size:13px;color:var(--t2);margin-bottom:8px" dir="auto">«${E(card.title || '')}» · люди из ваших общих кабинетов</div>
      ${list.length ? list.map(row).join('') : '<div style="color:var(--t3);padding:18px 0;text-align:center">Нет людей, с которыми у вас общий кабинет</div>'}
      ${secBlock}
      ${chk('mcsh-unch', st.unch, 'Разрешить снимать отметки и сбрасывать', 'Без этого получатель может только отмечать выполненное')}
      ${chk('mcsh-allow', st.allow, 'Разрешить фото и файлы', 'Видеть и добавлять (до 20 МБ). Файлы получателя останутся у вас.')}
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--t1);margin:14px 0 8px">
        <span>Доступ до</span><input id="mcsh-until" type="date" value="${E(st.until)}" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:6px 8px">
        <span style="font-size:12px;color:var(--t3)">пусто — без срока</span></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--t1);margin-bottom:14px">
        <span>Напомнить, если скрыта дольше</span><input id="mcsh-days" type="number" min="1" max="3650" step="1" value="${st.days}" style="width:70px;background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:6px 8px"><span>дн</span></div>
      <div style="font-size:12px;color:var(--t3);margin-bottom:12px;line-height:1.4">Получатель сможет отмечать и добавлять записи. Исправлять и удалять — нет. Переслать карточку дальше или выгрузить её — нет. Если открепить карточку, доступ отменится у всех. Настройки применяются ко всем отмеченным.</div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button onclick="document.getElementById('mcsh-own-ov').remove()" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:10px 16px;font-size:15px;cursor:pointer">Закрыть</button>
        ${list.length ? `<button id="mcsh-save" onclick="mcShareSave('${J(cardId)}')" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:10px 16px;font-size:15px;font-weight:700;cursor:pointer">${act.length ? 'Сохранить' : 'Открыть доступ'}</button>` : ''}
      </div>`;
  };
  window.mcShareSave = async function (cardId) {
    const ov = document.getElementById('mcsh-own-ov'); if (!ov) return;
    const boxes = [...ov.querySelectorAll('input[data-uid]')];
    const on = boxes.filter(b => b.checked).map(b => b.dataset.uid);
    const off = boxes.filter(b => !b.checked && b.dataset.was === '1');
    const days = Math.round(Number(ov.querySelector('#mcsh-days').value) || 30);
    if (days < 1 || days > 3650) { say('Срок напоминания: от 1 до 3650 дней', true); return; }
    const u = ov.querySelector('#mcsh-until').value;
    const until = u ? new Date(u + 'T23:59:59').toISOString() : null;
    if (!on.length && !off.length) { say('Отметьте, кому открыть карточку', true); return; }
    let sections = null;
    const allEl = ov.querySelector('#mcsh-sec-all');
    if (allEl && !allEl.checked) {
      sections = [...ov.querySelectorAll('input[data-sec]')].filter(x => x.checked).map(x => x.dataset.sec);
      if (on.length && !sections.length) { say('Отметьте хотя бы один раздел', true); return; }
    }
    if (off.length) {
      const names = off.map(b => b.closest('.mcsh-row').dataset.name).join(', ');
      if (!(await ask('Отменить доступ: ' + names + '?', 'Отменить доступ', 'Назад', true))) return;
    }
    const btn = ov.querySelector('#mcsh-save'); if (btn) btn.disabled = true;
    try {
      if (on.length) await rpc('mc_share_set', {
        p_card: cardId, p_users: on, p_allow_files: ov.querySelector('#mcsh-allow').checked, p_until: until, p_hide_days: days,
        p_sections: sections, p_allow_sections: !!ov.querySelector('#mcsh-secok')?.checked, p_allow_uncheck: ov.querySelector('#mcsh-unch').checked
      });
      for (const b of off) await rpc('mc_share_revoke', { p_card: cardId, p_user: b.dataset.uid });
      ov.remove(); say('🤝 Доступ обновлён');
      await window.mcShareRefresh(); mcShareRepaint();
    } catch (e) { if (btn) btn.disabled = false; say(errText(e), true); }
  };
  window.mcShareRevoke = async function (cardId, uid, name) {
    if (!(await ask('Отменить доступ: ' + name + '?\nВсё, что сделано в карточке, останется у вас.', 'Отменить доступ', 'Назад', true))) return;
    try { await rpc('mc_share_revoke', { p_card: cardId, p_user: uid }); say('Доступ отменён'); await window.mcShareRefresh(); mcShareRepaint(); if (document.getElementById('mcsh-own-ov')) window.mcShareOpen(cardId); }
    catch (e) { say(errText(e), true); }
  };
  function mcShareRepaint() {
    try { if (document.getElementById('pin-popup-ov')?.classList.contains('on') && typeof renderPinDeck === 'function') renderPinDeck(); } catch (_) {}
    try { window.mcShareRenderPinSection(); } catch (_) {}
    try { window.mcSharePinDot(); } catch (_) {}
    try { if (window._openViewId && document.getElementById('view-ov')?.classList.contains('on') && typeof openView === 'function' && (typeof cards !== 'undefined') && cards.some(c => c.id === window._openViewId)) openView(window._openViewId); } catch (_) {}
    try { if (typeof loadEventsFeed === 'function' && document.getElementById('events-feed-list')) loadEventsFeed(); } catch (_) {}
  }
  window.mcShareRepaint = mcShareRepaint;

  // ── окно закреплённых: переключатель «Мои / Поделились» и чужие карточки по владельцам ──
  const foldKey = () => 'mcsh_fold:' + me();
  window.mcShareTab = function (t) { S.tab = t; window.mcShareRenderPinSection(); };
  window.mcShareFold = function (ownerKey) { const f = lsGet(foldKey(), {}); f[ownerKey] = !f[ownerKey]; lsSet(foldKey(), f); window.mcShareRenderPinSection(); };
  window.mcShareRenderPinSection = function () {
    const wrap = document.getElementById('pin-deck-wrap'); if (!wrap) return;
    const deck = document.getElementById('pin-deck');
    let seg = document.getElementById('mcsh-seg'), box = document.getElementById('pin-shared');
    if (!S.withMe.length) { seg?.remove(); box?.remove(); if (deck) deck.style.display = ''; return; }
    if (!seg) { seg = document.createElement('div'); seg.id = 'mcsh-seg'; seg.setAttribute('style', 'flex:none;display:flex;gap:3px;background:var(--s2);border:1px solid var(--b1);border-radius:10px;padding:3px;margin:0 2px 10px'); }
    if (!box) { box = document.createElement('div'); box.id = 'pin-shared'; box.setAttribute('style', 'flex:1;min-height:0;overflow-y:auto'); }
    const anchor = deck && deck.parentNode === wrap ? deck : null;
    if (seg.parentNode !== wrap) wrap.insertBefore(seg, anchor);
    if (box.parentNode !== wrap) wrap.insertBefore(box, anchor);
    const mineN = (window._pinnedCache || []).length;
    const vis = S.withMe.filter(x => !x.hidden), hid = S.withMe.filter(x => x.hidden);
    const unseen = vis.some(isUnseen);
    const myNew = Object.values(S.owned).some(o => o && o.new);
    const dot = '<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:currentColor;margin-left:5px;vertical-align:1px"></span>';
    const sb_ = (t, label, on, d) => `<button onclick="mcShareTab('${t}')" style="flex:1;border:none;border-radius:8px;padding:8px 4px;font-size:13px;cursor:pointer;font-family:inherit;${on ? 'background:var(--accent);color:#0f0f0f;font-weight:700' : 'background:none;color:var(--t2)'}">${label}${d ? dot : ''}</button>`;
    seg.innerHTML = sb_('mine', '📌 Мои · ' + mineN, S.tab !== 'shared', myNew) + sb_('shared', '👥 Поделились · ' + vis.length, S.tab === 'shared', unseen);
    const shared = S.tab === 'shared';
    if (deck) deck.style.display = shared ? 'none' : '';
    box.style.display = shared ? '' : 'none';
    if (!shared) return;
    const fold = lsGet(foldKey(), {});
    const tile = x => {
      const c = x.card || {}, ents = c.entries || [], dn = ents.filter(e => e.done).length, nw = !x.hidden && isUnseen(x);
      return `<div class="pin-tile" onclick="mcShareView('${J(x.card_id)}')" style="position:relative;margin-bottom:8px;padding:14px;min-height:0;${x.hidden ? 'opacity:.6' : ''}">
        <div style="font-size:14px;font-weight:700;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" dir="auto">🤝 ${E(c.title || 'Карточка')}${nw ? '<span title="Новое" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#e8c56a;margin-left:6px;vertical-align:1px"></span>' : ''}</div>
        <div style="font-size:12px;color:var(--t3);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ents.length ? `записи ${dn}/${ents.length}` : 'записей нет'}${c.multi ? ' · разделов ' + (c.entryGroups || []).length : ''}${x.until ? ' · до ' + dmy(x.until) : ''}</div>
      </div>`;
    };
    const owners = [];
    vis.forEach(x => { const k = x.owner_id || x.owner_name; let o = owners.find(y => y.k === k); if (!o) owners.push(o = { k, name: x.owner_name, list: [] }); o.list.push(x); });
    owners.sort((a, b) => String(a.name).localeCompare(String(b.name), 'ru'));
    box.innerHTML = owners.map(o => {
      const closed = !!fold[o.k], nw = o.list.some(isUnseen);
      return `<div onclick="mcShareFold('${J(o.k)}')" style="display:flex;align-items:center;gap:8px;margin:6px 4px 8px;cursor:pointer;color:var(--t1);text-shadow:0 1px 4px rgba(0,0,0,.7)">
          <span style="font-size:11px;color:var(--t3);width:10px">${closed ? '▸' : '▾'}</span>
          ${typeof mcAvatar === 'function' ? mcAvatar({ name: o.name, size: 20 }) : ''}
          <b style="font-size:14px" dir="auto">${E(o.name)}</b><span style="font-size:12px;color:var(--t3)">· ${o.list.length}</span>${closed && nw ? '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#e8c56a"></span>' : ''}
        </div>` + (closed ? '' : o.list.map(tile).join(''));
    }).join('')
      + (hid.length ? `<button onclick="MCSH.showHidden=!MCSH.showHidden;mcShareRenderPinSection()" style="background:none;border:none;color:var(--t3);font-size:13px;cursor:pointer;padding:6px 4px">${S.showHidden ? '▾' : '▸'} Скрытые (${hid.length})</button>` + (S.showHidden ? hid.map(x => tile(x).replace('🤝 ', '🤝 ' + E(x.owner_name) + ': ')).join('') : '') : '')
      + (!vis.length && !hid.length ? '' : '');
  };

  // ── получатель: просмотр карточки ──
  let _cur = null, _timer = null, _openGr = {}, _addSec = '';
  function fileHTML(a) {
    if (!a || !a.data) return '';
    const u = String(a.data), n = a.name || u.split('/').pop().split('?')[0];
    const img = /^image\//.test(a.type || '') || /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(u);
    if (img) return `<a href="${E(u)}" target="_blank" rel="noopener"><img src="${E(u)}" loading="lazy" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:8px;border:1px solid var(--b1)"></a>`;
    return `<a href="${E(u)}" target="_blank" rel="noopener" style="display:inline-block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--accent);background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:6px 8px">📎 ${E(n)}</a>`;
  }
  function entryHTML(e, x) {
    const allow = !!x.allow_files, canUn = x.allow_uncheck !== false;
    const files = allow ? [...(e.attachments || []), ...(e.sessionAtts || [])].map(fileHTML).join('') : '';
    const txt = typeof sanitizeRich === 'function' ? sanitizeRich(e.text || '') : E(e.text);
    const locked = e.done && !canUn;
    return `<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--b1)">
      <div ${locked ? 'title="Снимать отметки нельзя"' : `onclick="mcShareToggle('${J(e.id)}',${e.done ? 'false' : 'true'})"`} role="checkbox" aria-checked="${e.done ? 'true' : 'false'}" style="width:20px;height:20px;border-radius:5px;border:2px solid #e8c56a;flex-shrink:0;margin-top:1px;cursor:${locked ? 'default' : 'pointer'};display:flex;align-items:center;justify-content:center;background:${e.done ? '#e8c56a' : 'transparent'};${locked ? 'opacity:.6' : ''}">${e.done ? '<svg width="12" height="10" viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" stroke="#0f0f0f" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>' : ''}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:15px;color:var(--t1);word-break:break-word;${e.done ? 'text-decoration:line-through;opacity:.5' : ''}" dir="auto">${txt}</div>
        ${e.sessionNote ? `<div style="font-size:12px;color:var(--t2);margin-top:2px" dir="auto">${E(e.sessionNote)}</div>` : ''}
        <div style="font-size:10px;color:var(--t3);margin-top:2px">${E(e.date || '')}${e.deadline ? ' · ⏰ ' + E(typeof e.deadline === 'string' ? e.deadline : '') : ''}</div>
        ${files ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${files}</div>` : ''}
      </div></div>`;
  }
  window.mcShareGr = function (gid) { const k = _cur && _cur.card_id; if (!k) return; const o = _openGr[k] || (_openGr[k] = {}); o[gid] = !isOpen(gid); paint(); };
  window.mcShareGrAll = function (open) { const k = _cur && _cur.card_id; if (!k) return; const o = _openGr[k] = {}; (_cur.card.entryGroups || []).forEach(g => { o[g.id] = open; }); paint(); };
  const isOpen = gid => { const o = _openGr[_cur.card_id] || {}; return gid in o ? o[gid] : true; }; // по умолчанию разделы раскрыты
  window.mcShareSecPick = function (v) { _addSec = v; const b = document.getElementById('mcsh-addbtn'); if (b) b.style.opacity = v ? '1' : '.45'; };
  function paint() {
    const ov = document.getElementById('mcsh-view-ov'); if (!ov || !_cur) return;
    const ta0 = document.getElementById('mcsh-new'), keep = ta0 ? ta0.value : '';
    const x = _cur, c = x.card || {}, ents = c.entries || [], groups = c.entryGroups || [], allow = !!x.allow_files, multi = !!c.multi || groups.length > 0;
    let body = '';
    if (multi) {
      if (groups.length > 1) {
        const allOpen = groups.every(g => isOpen(g.id));
        body += `<div style="text-align:right;margin-top:6px"><button onclick="mcShareGrAll(${allOpen ? 'false' : 'true'})" style="background:none;border:1px solid var(--b1);color:var(--t2);border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer">${allOpen ? 'Свернуть все' : 'Развернуть все'}</button></div>`;
      }
      groups.forEach(g => {
        const list = ents.filter(e => e.groupId === g.id), dn = list.filter(e => e.done).length, open = isOpen(g.id);
        body += `<div onclick="mcShareGr('${J(g.id)}')" style="display:flex;align-items:center;gap:8px;margin:12px 0 2px;padding:8px 10px;background:rgba(232,197,106,.12);border:1px solid rgba(232,197,106,.3);border-radius:10px;cursor:pointer">
            <span style="font-size:11px;color:#e8c56a;width:10px">${open ? '▾' : '▸'}</span><b style="flex:1;font-size:14px;color:#e8c56a" dir="auto">${E(g.name)}</b><span style="font-size:12px;color:var(--t2)">${dn}/${list.length}</span></div>`
          + (open ? (list.length ? list.map(e => entryHTML(e, x)).join('') : '<div style="font-size:12px;color:var(--t3);padding:6px 2px">Записей нет</div>') : '');
      });
      if (!groups.length) body = '<div style="color:var(--t3);padding:16px 0;text-align:center">Вам не открыт ни один раздел</div>';
    } else body = ents.map(e => entryHTML(e, x)).join('');
    if (multi && _addSec && !groups.some(g => g.id === _addSec)) _addSec = '';
    const atts = allow ? (c.attachments || []).map(fileHTML).join('') : '';
    const canAdd = !multi || groups.length > 0;
    ov.querySelector('.mcsh-box').innerHTML = `
      <div style="display:flex;align-items:flex-start;gap:8px">
        <div style="flex:1;min-width:0"><div style="font-size:18px;font-weight:700;color:var(--t1);word-break:break-word" dir="auto">🤝 ${E(c.title || 'Карточка')}</div>
          <div style="font-size:12px;color:var(--t3);margin-top:3px">Карточка: ${E(x.owner_name)} · с ${dmy(x.since)}${x.until ? ' · до ' + dmy(x.until) : ''}${allow ? ' · фото и файлы' : ''}</div></div>
        <button onclick="mcShareMenu(this)" aria-label="Ещё" style="background:var(--s2);border:none;color:var(--t2);width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:16px">⋮</button>
        <button onclick="mcShareViewClose()" aria-label="Закрыть" style="background:var(--s2);border:none;color:var(--t2);width:32px;height:32px;border-radius:50%;cursor:pointer">✕</button>
      </div>
      ${c.body ? `<div style="font-size:14px;color:var(--t2);margin-top:10px;white-space:pre-wrap;word-break:break-word" dir="auto">${E(c.body)}</div>` : ''}
      ${atts ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${atts}</div>` : ''}
      <div style="margin-top:8px">${body || '<div style="color:var(--t3);padding:16px 0;text-align:center">Записей пока нет</div>'}</div>
      ${canAdd || (multi && x.allow_sections) ? `<div style="margin-top:14px;display:flex;flex-direction:column;gap:8px">
        ${canAdd ? `<textarea id="mcsh-new" rows="2" placeholder="Новая запись" dir="auto" style="width:100%;box-sizing:border-box;background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:8px;font-size:15px;font-family:inherit;resize:vertical"></textarea>` : ''}
        ${multi ? `<div style="display:flex;gap:8px;align-items:center">
          ${groups.length ? `<select id="mcsh-grp" onchange="mcShareSecPick(this.value)" style="flex:1;min-width:0;background:var(--s2);color:var(--t1);border:1px solid ${_addSec ? 'var(--b1)' : 'rgba(232,197,106,.6)'};border-radius:8px;padding:8px"><option value="" ${_addSec ? '' : 'selected'} disabled>— Выберите раздел —</option>${groups.map(g => `<option value="${E(g.id)}" ${g.id === _addSec ? 'selected' : ''}>${E(g.name)}</option>`).join('')}</select>` : ''}
          ${x.allow_sections ? `<button onclick="mcShareNewSec()" style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:8px 10px;font-size:13px;cursor:pointer;white-space:nowrap">＋ Раздел</button>` : ''}
        </div>` : ''}
        <div id="mcsh-files" style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--t2)"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${canAdd ? `<button id="mcsh-addbtn" onclick="mcShareAdd()" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:9px 14px;font-size:15px;font-weight:700;cursor:pointer;${multi && !_addSec ? 'opacity:.45' : ''}">＋ Запись</button>` : ''}
          ${canAdd && allow ? `<label style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:15px;cursor:pointer">📎<input id="mcsh-pick" type="file" multiple style="display:none" onchange="mcSharePick(this)"></label>` : ''}
          ${x.allow_uncheck !== false ? `<button onclick="mcShareReset()" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:9px 14px;font-size:15px;cursor:pointer">↺ Сбросить</button>` : ''}
        </div>
      </div>` : ''}`;
    const ta = document.getElementById('mcsh-new'); if (ta && keep) ta.value = keep;
    showPicked();
  }
  async function fetchCur(id) {
    try {
      const x = await rpc('mc_share_card', { p_card: id });
      if (!x) { // доступ закрыт: убрать и из копии
        S.withMe = S.withMe.filter(y => y.card_id !== id); saveWith();
        if (_cur && _cur.card_id === id) { window.mcShareViewClose(); say('Доступ к карточке закрыт'); }
        window.mcShareRenderPinSection(); window.mcSharePinDot(); return null;
      }
      const i = S.withMe.findIndex(y => y.card_id === id); if (i >= 0) S.withMe[i] = x; else S.withMe.unshift(x);
      saveWith();
      return x;
    } catch (e) { return null; }
  }
  window.mcShareView = async function (id) {
    _cur = S.withMe.find(y => y.card_id === id) || null; _addSec = ''; _picked = [];
    sheet('mcsh-view-ov', '<div style="text-align:center;color:var(--t3);padding:30px">Загрузка…</div>');
    if (_cur) paint();
    const fresh = await fetchCur(id);
    if (fresh) { _cur = fresh; paint(); } else if (!_cur) { document.getElementById('mcsh-view-ov')?.remove(); return; }
    markSeen(_cur); window.mcSharePinDot();
    clearInterval(_timer);
    _timer = setInterval(async () => {
      if (!document.getElementById('mcsh-view-ov')) { clearInterval(_timer); return; }
      if (document.hidden || !navigator.onLine) return;
      const ta = document.getElementById('mcsh-new'); if (ta && (ta.value || document.activeElement === ta)) return; // не мешать, пока человек пишет
      const f = await fetchCur(id); if (f && _cur && _cur.card_id === id) { _cur = f; markSeen(f); paint(); }
    }, 20000);
  };
  window.mcShareViewClose = function () { clearInterval(_timer); _cur = null; _picked = []; _addSec = ''; document.getElementById('mcsh-view-ov')?.remove(); window.mcShareRenderPinSection(); window.mcSharePinDot(); };
  const applyCard = card => { if (_cur && card) { _cur.card = card; const i = S.withMe.findIndex(y => y.card_id === _cur.card_id); if (i >= 0) S.withMe[i] = _cur; saveWith(); markSeen(_cur); paint(); window.mcShareRenderPinSection(); window.mcSharePinDot(); } };
  window.mcShareToggle = async function (entryId, done) {
    if (!_cur) return;
    if (!done && _cur.allow_uncheck === false) { say('Владелец не разрешил снимать отметки', true); return; }
    const e = (_cur.card.entries || []).find(x => x.id === entryId); if (!e) return;
    const was = e.done; e.done = done; paint();
    try { applyCard(await rpc('mc_share_toggle', { p_card: _cur.card_id, p_entry: entryId, p_done: done })); }
    catch (err) { e.done = was; paint(); say(errText(err), true); if (/no_access|no_entry/.test(String(err && err.message))) fetchCur(_cur.card_id).then(f => { if (f && _cur) { _cur = f; paint(); } }); }
  };
  window.mcShareReset = async function () {
    if (!_cur) return;
    if (_cur.allow_uncheck === false) { say('Владелец не разрешил сбрасывать', true); return; }
    if (!(await ask('Сбросить все галочки в этой карточке?', 'Сбросить', 'Отмена'))) return;
    try { applyCard(await rpc('mc_share_reset', { p_card: _cur.card_id })); say('↺ Галочки сброшены'); }
    catch (err) { say(errText(err), true); }
  };
  window.mcShareNewSec = function () {
    if (!_cur || !_cur.allow_sections) return;
    const box = document.getElementById('mcsh-files'); if (!box) return;
    if (document.getElementById('mcsh-secname')) { document.getElementById('mcsh-secname').focus(); return; }
    const row = document.createElement('div'); row.setAttribute('style', 'display:flex;gap:6px;width:100%');
    row.innerHTML = `<input id="mcsh-secname" maxlength="100" placeholder="Название раздела" dir="auto" style="flex:1;min-width:0;background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:8px;font-size:14px">
      <button onclick="mcShareNewSecSave()" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:8px 12px;font-weight:700;cursor:pointer">Создать</button>
      <button onclick="this.parentNode.remove()" style="background:var(--s2);color:var(--t2);border:1px solid var(--b1);border-radius:8px;padding:8px 10px;cursor:pointer">✕</button>`;
    box.parentNode.insertBefore(row, box);
    const inp = row.querySelector('input'); inp.focus();
    inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); window.mcShareNewSecSave(); } });
  };
  window.mcShareNewSecSave = async function () {
    const inp = document.getElementById('mcsh-secname'); if (!inp || !_cur) return;
    const name = inp.value.trim(); if (!name) { say('Введите название раздела', true); inp.focus(); return; }
    try {
      const before = new Set((_cur.card.entryGroups || []).map(g => g.id));
      const card = await rpc('mc_share_add_group', { p_card: _cur.card_id, p_name: name });
      const ng = (card.entryGroups || []).find(g => !before.has(g.id));
      if (ng) _addSec = ng.id;
      applyCard(card); say('Раздел создан');
    } catch (err) { say(errText(err), true); }
  };
  let _picked = [];
  function showPicked() {
    const box = document.getElementById('mcsh-files');
    if (box) box.innerHTML = _picked.map((f, i) => `<span style="background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:4px 8px">📎 ${E(f.name)} <b onclick="mcShareUnpick(${i})" style="cursor:pointer;color:var(--red)">✕</b></span>`).join('');
  }
  window.mcSharePick = function (inp) {
    const fs = [...(inp.files || [])]; inp.value = '';
    for (const f of fs) { if (f.size > 20 * 1024 * 1024) { say('«' + f.name + '» больше 20 МБ', true); continue; } _picked.push(f); }
    if (_picked.length > 10) { _picked = _picked.slice(0, 10); say('Не больше 10 файлов за раз', true); }
    showPicked();
  };
  window.mcShareUnpick = function (i) { _picked.splice(i, 1); showPicked(); };
  window.mcShareAdd = async function () {
    if (!_cur) return;
    const c = _cur.card || {}, multi = !!c.multi || (c.entryGroups || []).length > 0;
    const ta = document.getElementById('mcsh-new'), text = (ta && ta.value || '').trim();
    if (multi && !_addSec) { say('Сначала выберите раздел', true); document.getElementById('mcsh-grp')?.focus(); return; }
    if (!text && !_picked.length) { say('Напишите запись', true); ta && ta.focus(); return; }
    if (!navigator.onLine) { say('Нет связи. Запись можно добавить, когда появится интернет', true); return; }
    const btns = [...document.querySelectorAll('#mcsh-view-ov button')]; btns.forEach(b => b.disabled = true);
    try {
      const atts = [];
      for (const f of _picked) {
        const prev = window._upQuiet; window._upQuiet = true; // без очереди «загрузить потом»: файл нужен сразу
        let a; try { a = await uploadToStorage(f, null, null); } finally { window._upQuiet = prev; }
        if (!a || !a.data || !/\/attachments\//.test(String(a.data))) throw new Error('Файл не отправлен в облако');
        atts.push({ data: a.data, name: a.name || f.name, type: a.type || f.type });
      }
      let date; try { date = nowStr(); } catch (_) { date = new Date().toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
      const card = await rpc('mc_share_add', { p_card: _cur.card_id, p_text: text, p_date: date, p_group: multi ? _addSec : null, p_atts: atts });
      _picked = []; if (ta) ta.value = ''; applyCard(card); say('Запись добавлена');
    } catch (err) { say(errText(err), true); }
    finally { document.querySelectorAll('#mcsh-view-ov button').forEach(b => b.disabled = false); }
  };
  window.mcShareMenu = function (btn) {
    if (!_cur) return;
    document.getElementById('mcsh-menu')?.remove();
    const m = document.createElement('div'); m.id = 'mcsh-menu';
    const r = btn.getBoundingClientRect();
    m.setAttribute('style', `position:fixed;top:${Math.round(r.bottom + 6)}px;right:${Math.max(8, Math.round(window.innerWidth - r.right))}px;z-index:2001;background:var(--s1);border:1px solid var(--b1);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.5);overflow:hidden;min-width:220px`);
    const it = (t, f, red) => `<button onclick="document.getElementById('mcsh-menu').remove();${f}" style="display:block;width:100%;text-align:left;background:none;border:none;border-bottom:1px solid var(--b1);color:${red ? 'var(--red)' : 'var(--t1)'};padding:12px 14px;font-size:14px;cursor:pointer">${t}</button>`;
    m.innerHTML = (_cur.hidden ? it('👁 Вернуть в список', 'mcShareHide(false)') : it('🙈 Скрыть у меня', 'mcShareHide(true)')) + it('🚪 Больше не нужна', 'mcShareLeave()', true);
    document.body.appendChild(m);
    setTimeout(() => document.addEventListener('click', function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', off, true); } }, true), 0);
  };
  window.mcShareHide = async function (h) {
    if (!_cur) return;
    try { await rpc('mc_share_hide', { p_card: _cur.card_id, p_hidden: h }); _cur.hidden = h; const i = S.withMe.findIndex(y => y.card_id === _cur.card_id); if (i >= 0) S.withMe[i].hidden = h; saveWith();
      say(h ? 'Скрыта. Вернуть: «Скрытые» в окне закреплённых' : 'Карточка снова в списке'); if (h) window.mcShareViewClose(); else paint(); window.mcShareRenderPinSection(); window.mcSharePinDot(); }
    catch (err) { say(errText(err), true); }
  };
  window.mcShareLeave = async function () {
    if (!_cur || !(await ask('Отказаться от карточки «' + (_cur.card.title || '') + '»?\nДоступ закроется насовсем, владелец увидит пометку.', 'Отказаться', 'Отмена', true))) return;
    try { await rpc('mc_share_leave', { p_card: _cur.card_id }); const id = _cur.card_id; S.withMe = S.withMe.filter(y => y.card_id !== id); saveWith(); window.mcShareViewClose(); say('Вы отказались от карточки'); }
    catch (err) { say(errText(err), true); }
  };

  // ── журнал: пометки доступа (видят только владелец и получатель) ──
  const WHY = { unpinned: 'карточку открепили', deleted: 'карточку удалили', moved: 'карточку перенесли', no_common: 'нет общего кабинета', expired: 'истёк срок' };
  function actText(k) {
    const n = k || {}, p = [];
    if (n.done) p.push('отмечено ' + n.done);
    if (n.undone) p.push('снято ' + n.undone);
    if (n.add) p.push('добавлено записей ' + n.add);
    if (n.section) p.push('новых разделов ' + n.section);
    if (n.reset) p.push('сброс галочек' + (n.reset > 1 ? ' ×' + n.reset : ''));
    return p.join(', ') || 'действия';
  }
  function logText(r) {
    const mine = r.owner_id === me(), t = '«' + (r.card_title || 'карточка') + '»', g = r.grantee_name || 'Участник', o = r.owner_name || 'Владелец';
    if (mine) {
      if (r.type === 'activity') return `${g}: ${actText(r.counts)} · ${t}`;
      if (r.type === 'granted') return `Вы открыли карточку ${t}: ${g}`;
      if (r.type === 'revoked') return `Вы отменили доступ к ${t}: ${g}`;
      if (r.type === 'left') return `${g}: отказ от карточки ${t}`;
      if (r.type === 'hidden_due') return `${t} давно скрыта у получателя: ${g}`;
      return `Доступ к ${t} закрыт (${g}): ${WHY[r.type] || r.type}`;
    }
    if (r.type === 'granted') return `Вам открыта карточка ${t} (${o})`;
    if (r.type === 'left') return `Вы отказались от карточки ${t} (${o})`;
    if (r.type === 'revoked') return `Доступ к карточке ${t} (${o}) отменён`;
    return `Доступ к карточке ${t} (${o}) закрыт: ${WHY[r.type] || r.type}`;
  }
  // события для ленты (app-spaces.js loadEventsFeed): в формате group_events
  window.mcShareLogEvents = async function (since) {
    if (S.off || !me() || typeof sb === 'undefined') return [];
    try {
      let q = sb.from('card_share_log').select('*').neq('type', 'changed').order('created_at', { ascending: false }).limit(50); // 'changed' — служебная отметка «карточку изменили», в журнал не идёт
      if (since) q = q.gte('created_at', since);
      const { data, error } = await q; if (error) throw error;
      await window.mcShareRefresh(); // заодно напоминания (для пометки вверху журнала)
      return (data || []).filter(r => r.type !== 'changed').map(r => ({ id: 'sh' + r.id, created_at: r.created_at, type: 'share', actor_name: '', space_id: null, space_name: 'Общий доступ', description: logText(r) }));
    } catch (_) { return []; }
  };
  // закреплённая пометка вверху журнала: карточка скрыта у получателя дольше срока
  window.mcShareDueHTML = function () {
    if (!S.due || !S.due.length) return '';
    return S.due.map(d => `<div style="background:rgba(232,197,106,.12);border:1px solid rgba(232,197,106,.4);border-radius:10px;padding:10px;margin:0 0 8px;font-size:13px;color:var(--t1)">
      <div dir="auto">⏳ <b>${E(d.name)}</b> скрыл(а) у себя карточку «${E(d.title || '')}» ${Math.max(0, d.days | 0)} дн назад</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        <button onclick="mcShareDueOpen('${J(d.card_id)}')" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer">Открыть карточку</button>
        <button onclick="mcShareDueRevoke(${Number(d.id)},'${J(d.card_id)}','${J(d.user)}','${J(d.name)}')" style="background:none;color:var(--red);border:1px solid rgba(232,96,96,.35);border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer">Отменить доступ</button>
        <button onclick="mcShareDueDismiss(${Number(d.id)})" title="Убрать пометку" style="background:none;color:var(--t3);border:1px solid var(--b1);border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;margin-left:auto">✕ Убрать</button>
      </div></div>`).join('');
  };
  window.mcShareDueOpen = async function (cardId) {
    try {
      let c = (typeof cards !== 'undefined' ? cards : []).find(x => x.id === cardId);
      if (!c) { const { data } = await sb.from('cards').select('*').eq('id', cardId).single(); c = data; }
      if (!c) return;
      window._pinnedCache = [...(window._pinnedCache || []).filter(x => x.id !== cardId), c];
      if (typeof openPinnedCard === 'function') openPinnedCard(cardId); else openView(cardId);
    } catch (e) { say(errText(e), true); }
  };
  window.mcShareDueRevoke = async function (id, cardId, uid, name) {
    if (!(await ask('Отменить доступ: ' + name + '?', 'Отменить доступ', 'Назад', true))) return;
    try { await rpc('mc_share_revoke', { p_card: cardId, p_user: uid }); S.due = S.due.filter(d => d.id !== id); say('Доступ отменён'); await window.mcShareRefresh(); mcShareRepaint(); }
    catch (e) { say(errText(e), true); }
  };
  window.mcShareDueDismiss = async function (id) {
    try { await rpc('mc_share_dismiss', { p_id: id }); S.due = S.due.filter(d => d.id !== id); mcShareRepaint(); }
    catch (e) { say(errText(e), true); }
  };

  // ── запуск: после входа, при возврате в приложение, раз в 5 минут ──
  let _tries = 0;
  const boot = setInterval(() => { if (me()) { clearInterval(boot); window.mcShareRefresh(); } else if (++_tries > 120) clearInterval(boot); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me()) window.mcShareRefresh(); });
  setInterval(() => { if (!document.hidden && me()) window.mcShareRefresh(); }, 5 * 60000);
})();
