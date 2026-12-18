// ══ Общий доступ к закреплённой карточке (mc-v524, 18.12) ══
// Владелец: окно «🤝 Поделиться», значок и точка «новое» на плитке, предупреждение при откреплении, напоминания в журнале.
// Получатель: раздел «👥 Поделились со мной» в окне закреплённых, свой просмотр карточки (без экспорта/переноса),
// копия без сети в отдельной IndexedDB «mc-share» (стирается, когда доступ закрыт, и при выходе из аккаунта).
// Сервер: card-share.sql (функции mc_share_*). Чужая карточка НЕ попадает в cards → её нет в поиске, Фокусе, календаре.
(function () {
  const S = window.MCSH = { owned: {}, withMe: [], due: [], log: [], loaded: false, showHidden: false };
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
  const ACT = { done: 'отметка выполнения', undone: 'снятие отметки', add: 'новая запись', reset: 'сброс галочек' };
  const netErr = e => !navigator.onLine || /fetch|network|Failed/i.test(String(e && (e.message || e)));
  const errText = e => {
    const m = String(e && (e.message || e) || '');
    if (netErr(e)) return 'Нет связи. Попробуйте, когда появится интернет';
    if (/no_access/.test(m)) return 'Доступ к карточке закрыт';
    if (/files_not_allowed/.test(m)) return 'Владелец не разрешил файлы';
    if (/file_too_big/.test(m)) return 'Файл больше 20 МБ';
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
  window.mcShareWipe = function () { return new Promise(r => { try { const q = indexedDB.deleteDatabase('mc-share'); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch (_) { r(); } }); };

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
        kvSet('with:' + uid, S.withMe); // замена целиком: закрытые доступы из копии исчезают
      } catch (e) {
        if (/function .* does not exist|PGRST202/i.test(String(e && (e.message || e.code)))) { S.off = true; return; } // SQL ещё не установлен
        const cached = await kvGet('with:' + uid);
        if (cached && !S.loaded) S.withMe = cached;
      }
    })().finally(() => { _busy = null; });
    return _busy;
  };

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
    if (o && o.new) { o.new = false; rpc('mc_share_seen', { p_card: card.id }).catch(() => {}); }
    return `<button onclick="mcShareOpen('${J(card.id)}')" title="Открыть карточку другому человеку" style="background:var(--s2);color:var(--accent);border:1px solid rgba(232,197,106,.3);border-radius:8px;padding:9px 14px;font-size:15px;cursor:pointer">🤝 ${o && o.n ? 'Доступ · ' + o.n : 'Поделиться'}</button>`;
  };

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
  window.mcShareOpen = async function (cardId) {
    const ov = sheet('mcsh-own-ov', '<div style="text-align:center;color:var(--t3);padding:30px">Загрузка…</div>');
    let list;
    try { list = await rpc('mc_share_candidates', { p_card: cardId }); }
    catch (e) { ov.remove(); say(errText(e), true); return; }
    const card = (typeof cards !== 'undefined' ? cards : []).find(c => c.id === cardId) || (window._pinnedCache || []).find(c => c.id === cardId) || {};
    const act = list.filter(p => p.active);
    const first = act[0] || {};
    const st = { allow: !!first.allow_files, until: first.until ? String(first.until).slice(0, 10) : '', days: first.hide_days || 30 };
    const row = p => {
      const det = p.active ? [
        'открыт с ' + dmy(p.since),
        p.last_action_at ? 'последнее: ' + (ACT[p.last_action] || 'действие') + ', ' + ago(p.last_action_at) : 'пока ничего не делал(а)',
        p.hidden_at ? 'скрыта у себя ' + Math.floor((Date.now() - new Date(p.hidden_at)) / 864e5) + ' дн' : ''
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
    ov.querySelector('.mcsh-box').innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px"><b style="flex:1;font-size:17px;color:var(--t1)">🤝 Кому открыть карточку</b>
        <button onclick="document.getElementById('mcsh-own-ov').remove()" style="background:var(--s2);border:none;color:var(--t2);width:30px;height:30px;border-radius:50%;cursor:pointer">✕</button></div>
      <div style="font-size:13px;color:var(--t2);margin-bottom:8px" dir="auto">«${E(card.title || '')}» · люди из ваших общих кабинетов</div>
      ${list.length ? list.map(row).join('') : '<div style="color:var(--t3);padding:18px 0;text-align:center">Нет людей, с которыми у вас общий кабинет</div>'}
      <label style="display:flex;align-items:center;gap:10px;margin:14px 0 6px;font-size:14px;color:var(--t1);cursor:pointer">
        <input id="mcsh-allow" type="checkbox" ${st.allow ? 'checked' : ''} style="width:20px;height:20px;accent-color:#e8c56a"> Разрешить фото и файлы</label>
      <div style="font-size:12px;color:var(--t3);margin:-2px 0 10px 30px">Видеть и добавлять (до 20 МБ). Файлы получателя останутся у вас.</div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--t1);margin-bottom:8px">
        <span>Доступ до</span><input id="mcsh-until" type="date" value="${E(st.until)}" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:6px 8px">
        <span style="font-size:12px;color:var(--t3)">пусто — без срока</span></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--t1);margin-bottom:14px">
        <span>Напомнить, если скрыта дольше</span><input id="mcsh-days" type="number" min="1" max="3650" step="1" value="${st.days}" style="width:70px;background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:6px 8px"><span>дн</span></div>
      <div style="font-size:12px;color:var(--t3);margin-bottom:12px;line-height:1.4">Получатель сможет отмечать, сбрасывать галочки и добавлять записи. Исправлять и удалять — нет. Переслать карточку дальше или выгрузить её — нет. Если открепить карточку, доступ отменится у всех.</div>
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
    if (off.length) {
      const names = off.map(b => b.closest('.mcsh-row').dataset.name).join(', ');
      if (!(await ask('Отменить доступ: ' + names + '?', 'Отменить доступ', 'Назад', true))) return;
    }
    const btn = ov.querySelector('#mcsh-save'); if (btn) btn.disabled = true;
    try {
      if (on.length) await rpc('mc_share_set', { p_card: cardId, p_users: on, p_allow_files: ov.querySelector('#mcsh-allow').checked, p_until: until, p_hide_days: days });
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
    try { if (window._openViewId && document.getElementById('view-ov')?.classList.contains('on') && typeof openView === 'function' && (typeof cards !== 'undefined') && cards.some(c => c.id === window._openViewId)) openView(window._openViewId); } catch (_) {}
    try { if (typeof loadEventsFeed === 'function' && document.getElementById('events-feed-list')) loadEventsFeed(); } catch (_) {}
  }
  window.mcShareRepaint = mcShareRepaint;

  // ── получатель: раздел в окне закреплённых ──
  window.mcShareRenderPinSection = function () {
    const wrap = document.getElementById('pin-deck-wrap'); if (!wrap) return;
    let box = document.getElementById('pin-shared');
    if (!S.withMe.length) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'pin-shared'; box.setAttribute('style', 'flex:none;max-height:42%;overflow-y:auto;margin-bottom:12px'); const deck = document.getElementById('pin-deck'); if (deck && deck.parentNode === wrap) wrap.insertBefore(box, deck); else wrap.appendChild(box); } // над своими закреплёнными: стопка своих занимает всё остальное место
    const vis = S.withMe.filter(x => !x.hidden), hid = S.withMe.filter(x => x.hidden);
    const tile = x => {
      const c = x.card || {}, ents = c.entries || [], dn = ents.filter(e => e.done).length;
      return `<div class="pin-tile" onclick="mcShareView('${J(x.card_id)}')" style="position:relative;margin-bottom:8px;padding:14px;min-height:0;${x.hidden ? 'opacity:.6' : ''}">
        <div style="font-size:14px;font-weight:700;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" dir="auto">🤝 ${E(c.title || 'Карточка')}</div>
        <div style="font-size:12px;color:var(--t3);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Карточка: ${E(x.owner_name)}${ents.length ? ` · записи ${dn}/${ents.length}` : ''}${x.until ? ' · до ' + dmy(x.until) : ''}</div>
      </div>`;
    };
    box.innerHTML = `<div style="font-size:14px;font-weight:700;color:var(--t2);margin:0 6px 8px;text-shadow:0 1px 4px rgba(0,0,0,.7)">👥 Поделились со мной</div>`
      + vis.map(tile).join('')
      + (hid.length ? `<button onclick="MCSH.showHidden=!MCSH.showHidden;mcShareRenderPinSection()" style="background:none;border:none;color:var(--t3);font-size:13px;cursor:pointer;padding:4px 6px">${S.showHidden ? '▾' : '▸'} Скрытые (${hid.length})</button>` + (S.showHidden ? hid.map(tile).join('') : '') : '');
  };

  // ── получатель: просмотр карточки ──
  let _cur = null, _timer = null;
  function fileHTML(a) {
    if (!a || !a.data) return '';
    const u = String(a.data), n = a.name || u.split('/').pop().split('?')[0];
    const img = /^image\//.test(a.type || '') || /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(u);
    if (img) return `<a href="${E(u)}" target="_blank" rel="noopener"><img src="${E(u)}" loading="lazy" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:8px;border:1px solid var(--b1)"></a>`;
    return `<a href="${E(u)}" target="_blank" rel="noopener" style="display:inline-block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--accent);background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:6px 8px">📎 ${E(n)}</a>`;
  }
  function entryHTML(e, allow) {
    const files = allow ? [...(e.attachments || []), ...(e.sessionAtts || [])].map(fileHTML).join('') : '';
    const txt = typeof sanitizeRich === 'function' ? sanitizeRich(e.text || '') : E(e.text);
    return `<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--b1)">
      <div onclick="mcShareToggle('${J(e.id)}',${e.done ? 'false' : 'true'})" role="checkbox" aria-checked="${e.done ? 'true' : 'false'}" style="width:20px;height:20px;border-radius:5px;border:2px solid #e8c56a;flex-shrink:0;margin-top:1px;cursor:pointer;display:flex;align-items:center;justify-content:center;background:${e.done ? '#e8c56a' : 'transparent'}">${e.done ? '<svg width="12" height="10" viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" stroke="#0f0f0f" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>' : ''}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:15px;color:var(--t1);word-break:break-word;${e.done ? 'text-decoration:line-through;opacity:.5' : ''}" dir="auto">${txt}</div>
        ${e.sessionNote ? `<div style="font-size:12px;color:var(--t2);margin-top:2px" dir="auto">${E(e.sessionNote)}</div>` : ''}
        <div style="font-size:10px;color:var(--t3);margin-top:2px">${E(e.date || '')}${e.deadline ? ' · ⏰ ' + E(typeof e.deadline === 'string' ? e.deadline : '') : ''}</div>
        ${files ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${files}</div>` : ''}
      </div></div>`;
  }
  function paint() {
    const ov = document.getElementById('mcsh-view-ov'); if (!ov || !_cur) return;
    const x = _cur, c = x.card || {}, ents = c.entries || [], groups = c.entryGroups || [], allow = !!x.allow_files;
    let body = '';
    if (groups.length) {
      groups.forEach(g => { const list = ents.filter(e => e.groupId === g.id); if (list.length) body += `<div style="font-size:13px;font-weight:700;color:#e8c56a;margin:14px 0 2px" dir="auto">${E(g.name)}</div>` + list.map(e => entryHTML(e, allow)).join(''); });
      const rest = ents.filter(e => !e.groupId || !groups.some(g => g.id === e.groupId));
      if (rest.length) body += `<div style="font-size:13px;font-weight:700;color:var(--t3);margin:14px 0 2px">Без раздела</div>` + rest.map(e => entryHTML(e, allow)).join('');
    } else body = ents.map(e => entryHTML(e, allow)).join('');
    const atts = allow ? (c.attachments || []).map(fileHTML).join('') : '';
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
      <div style="margin-top:14px;display:flex;flex-direction:column;gap:8px">
        <textarea id="mcsh-new" rows="2" placeholder="Новая запись" dir="auto" style="width:100%;box-sizing:border-box;background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:8px;font-size:15px;font-family:inherit;resize:vertical"></textarea>
        ${groups.length ? `<select id="mcsh-grp" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:7px"><option value="">Без раздела</option>${groups.map(g => `<option value="${E(g.id)}">${E(g.name)}</option>`).join('')}</select>` : ''}
        <div id="mcsh-files" style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--t2)"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button onclick="mcShareAdd()" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:9px 14px;font-size:15px;font-weight:700;cursor:pointer">＋ Запись</button>
          ${allow ? `<label style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:15px;cursor:pointer">📎<input id="mcsh-pick" type="file" multiple style="display:none" onchange="mcSharePick(this)"></label>` : ''}
          <button onclick="mcShareReset()" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:9px 14px;font-size:15px;cursor:pointer">↺ Сбросить</button>
        </div>
      </div>`;
  }
  async function fetchCur(id) {
    try {
      const x = await rpc('mc_share_card', { p_card: id });
      if (!x) { // доступ закрыт: убрать и из копии
        S.withMe = S.withMe.filter(y => y.card_id !== id); if (me()) kvSet('with:' + me(), S.withMe);
        if (_cur && _cur.card_id === id) { window.mcShareViewClose(); say('Доступ к карточке закрыт'); }
        window.mcShareRenderPinSection(); return null;
      }
      const i = S.withMe.findIndex(y => y.card_id === id); if (i >= 0) S.withMe[i] = x; else S.withMe.unshift(x);
      if (me()) kvSet('with:' + me(), S.withMe);
      return x;
    } catch (e) { return null; }
  }
  window.mcShareView = async function (id) {
    _cur = S.withMe.find(y => y.card_id === id) || null;
    sheet('mcsh-view-ov', '<div style="text-align:center;color:var(--t3);padding:30px">Загрузка…</div>');
    if (_cur) paint();
    const fresh = await fetchCur(id);
    if (fresh) { _cur = fresh; paint(); } else if (!_cur) { document.getElementById('mcsh-view-ov')?.remove(); return; }
    clearInterval(_timer);
    _timer = setInterval(async () => {
      if (!document.getElementById('mcsh-view-ov')) { clearInterval(_timer); return; }
      if (document.hidden || !navigator.onLine) return;
      const ta = document.getElementById('mcsh-new'); if (ta && (ta.value || document.activeElement === ta)) return; // не мешать, пока человек пишет
      const f = await fetchCur(id); if (f && _cur && _cur.card_id === id) { _cur = f; paint(); }
    }, 20000);
  };
  window.mcShareViewClose = function () { clearInterval(_timer); _cur = null; _picked = []; document.getElementById('mcsh-view-ov')?.remove(); window.mcShareRenderPinSection(); };
  const applyCard = card => { if (_cur && card) { _cur.card = card; const i = S.withMe.findIndex(y => y.card_id === _cur.card_id); if (i >= 0) S.withMe[i] = _cur; if (me()) kvSet('with:' + me(), S.withMe); paint(); window.mcShareRenderPinSection(); } };
  window.mcShareToggle = async function (entryId, done) {
    if (!_cur) return;
    const e = (_cur.card.entries || []).find(x => x.id === entryId); if (!e) return;
    const was = e.done; e.done = done; paint();
    try { applyCard(await rpc('mc_share_toggle', { p_card: _cur.card_id, p_entry: entryId, p_done: done })); }
    catch (err) { e.done = was; paint(); say(errText(err), true); if (/no_access/.test(String(err && err.message))) fetchCur(_cur.card_id); }
  };
  window.mcShareReset = async function () {
    if (!_cur || !(await ask('Сбросить все галочки в этой карточке?', 'Сбросить', 'Отмена'))) return;
    try { applyCard(await rpc('mc_share_reset', { p_card: _cur.card_id })); say('↺ Галочки сброшены'); }
    catch (err) { say(errText(err), true); }
  };
  let _picked = [];
  window.mcSharePick = function (inp) {
    const fs = [...(inp.files || [])]; inp.value = '';
    for (const f of fs) { if (f.size > 20 * 1024 * 1024) { say('«' + f.name + '» больше 20 МБ', true); continue; } _picked.push(f); }
    if (_picked.length > 10) { _picked = _picked.slice(0, 10); say('Не больше 10 файлов за раз', true); }
    const box = document.getElementById('mcsh-files');
    if (box) box.innerHTML = _picked.map((f, i) => `<span style="background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:4px 8px">📎 ${E(f.name)} <b onclick="mcShareUnpick(${i})" style="cursor:pointer;color:var(--red)">✕</b></span>`).join('');
  };
  window.mcShareUnpick = function (i) { _picked.splice(i, 1); const inp = { files: [], value: '' }; window.mcSharePick(inp); };
  window.mcShareAdd = async function () {
    if (!_cur) return;
    const ta = document.getElementById('mcsh-new'), text = (ta && ta.value || '').trim();
    if (!text && !_picked.length) { say('Напишите запись', true); ta && ta.focus(); return; }
    if (!navigator.onLine) { say('Нет связи. Запись можно добавить, когда появится интернет', true); return; }
    const grp = document.getElementById('mcsh-grp')?.value || null;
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
      const card = await rpc('mc_share_add', { p_card: _cur.card_id, p_text: text, p_date: date, p_group: grp, p_atts: atts });
      _picked = []; applyCard(card); say('Запись добавлена');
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
    try { await rpc('mc_share_hide', { p_card: _cur.card_id, p_hidden: h }); _cur.hidden = h; const i = S.withMe.findIndex(y => y.card_id === _cur.card_id); if (i >= 0) S.withMe[i].hidden = h; if (me()) kvSet('with:' + me(), S.withMe);
      say(h ? 'Скрыта. Вернуть: «Скрытые» в окне закреплённых' : 'Карточка снова в списке'); if (h) window.mcShareViewClose(); else paint(); window.mcShareRenderPinSection(); }
    catch (err) { say(errText(err), true); }
  };
  window.mcShareLeave = async function () {
    if (!_cur || !(await ask('Отказаться от карточки «' + (_cur.card.title || '') + '»?\nДоступ закроется насовсем, владелец увидит пометку.', 'Отказаться', 'Отмена', true))) return;
    try { await rpc('mc_share_leave', { p_card: _cur.card_id }); const id = _cur.card_id; S.withMe = S.withMe.filter(y => y.card_id !== id); if (me()) kvSet('with:' + me(), S.withMe); window.mcShareViewClose(); say('Вы отказались от карточки'); }
    catch (err) { say(errText(err), true); }
  };

  // ── журнал: пометки доступа (видят только владелец и получатель) ──
  const WHY = { unpinned: 'карточку открепили', deleted: 'карточку удалили', moved: 'карточку перенесли', no_common: 'нет общего кабинета', expired: 'истёк срок' };
  function logText(r) {
    const mine = r.owner_id === me(), t = '«' + (r.card_title || 'карточка') + '»', g = r.grantee_name || 'Участник', o = r.owner_name || 'Владелец';
    if (mine) {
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
      let q = sb.from('card_share_log').select('*').order('created_at', { ascending: false }).limit(50);
      if (since) q = q.gte('created_at', since);
      const { data, error } = await q; if (error) throw error;
      await window.mcShareRefresh(); // заодно напоминания (для пометки вверху журнала)
      return (data || []).map(r => ({ id: 'sh' + r.id, created_at: r.created_at, type: 'share', actor_name: '', space_id: null, space_name: 'Общий доступ', description: logText(r) }));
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
