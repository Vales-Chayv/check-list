// Личное имя участника (alias), если задано — иначе официальное «Имя Фамилия»
function aliasedName(name) {
  if(!name || typeof getDisplayName !== 'function' || !currentSpace) return name;
  const m = (currentSpace.members||[]).find(mm=>mm.name===name);
  return m?.user_id ? getDisplayName(currentSpaceId, m.user_id, name) : name;
}
// ═══════════════════════════════════════════
//  VIEW MODAL
// ═══════════════════════════════════════════
let viewGroupState = new Map(); // groupId -> развёрнут(true)/свёрнут(false), по умолчанию развёрнут

function viewToggleGroup(cardId, groupId) {
  const cur = viewGroupState.get(groupId);
  viewGroupState.set(groupId, cur === false ? true : false);
  openView(cardId);
}
// Рубрики (разделы) в просмотре: переименовать / удалить вместе с записями
// ── Мультикарточка: файлы у каждой записи в разделе, по умолчанию свёрнуты (состояние не запоминается) ──
let mcVfOpen = new Set(), mcVfAll = false;
window._mcVfHTML = window._mcVfHTML || {};
function mcVfReset() { mcVfOpen = new Set(); mcVfAll = false; }
function mcVfAtts(e) { return [...(e.sessionAtts || []), ...(e.attachments || [])].filter(a => a && a.data); }
function mcVfLabel(atts) {
  const n = { p: 0, v: 0, a: 0, f: 0 };
  atts.forEach(a => { const t = a.type || ''; if(t.startsWith('image/')) n.p++; else if(t.startsWith('video/')) n.v++; else if(t.startsWith('audio/')) n.a++; else n.f++; });
  return [n.p ? '📷 ' + n.p : '', n.v ? '🎥 ' + n.v : '', n.a ? '🎙 ' + n.a : '', n.f ? '📎 ' + n.f : ''].filter(Boolean).join(' · ');
}
function mcVfBoxHTML(e) { // содержимое раскрытого блока (строится только при раскрытии)
  const atts = mcVfAtts(e), tiles = mediaTilesOf(atts);
  const auds = atts.filter(a => (a.type || '').startsWith('audio/'));
  const files = atts.filter(a => { const t = a.type || ''; return !t.startsWith('image/') && !t.startsWith('video/') && !t.startsWith('audio/'); });
  return (tiles.length ? mediaStripHTML(tiles, 'vf_' + e.id) : '') +
    auds.map(a => `<audio controls src="${a.data}" style="width:100%;height:32px;margin-top:5px"></audio>`).join('') +
    (files.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">${files.map(f => `<a href="${f.data}" download="${esc(f.name || 'file')}" class="file-action" style="margin:0">📎${esc(f.name || 'файл')}</a>`).join('')}</div>` : '');
}
function mcVfFilesHTML(e) {
  const atts = mcVfAtts(e); if(!atts.length) return '';
  const on = mcVfAll || mcVfOpen.has(e.id);
  return `<div class="mc-vf" data-eid="${e.id}" onclick="mcVfToggle('${e.id}')" style="display:inline-flex;align-items:center;gap:6px;margin:4px 0 4px 24px;padding:3px 10px;border-radius:12px;background:var(--s2);border:1px solid ${on ? 'var(--accent)' : 'var(--b1)'};color:${on ? 'var(--accent)' : 'var(--t2)'};font-size:12px;cursor:pointer;user-select:none">${mcVfLabel(atts)} <span class="mc-vf-ar">${on ? '▴' : '▾'}</span></div>
    <div id="mc-vfb-${e.id}" style="margin:0 0 6px 24px;${on ? '' : 'display:none'}">${on ? mcVfBoxHTML(e) : ''}</div>`;
}
function mcVfToggle(eid, force) {
  const box = document.getElementById('mc-vfb-' + eid), chip = document.querySelector('.mc-vf[data-eid="' + eid + '"]'); if(!box) return;
  const on = force === undefined ? box.style.display === 'none' : force;
  if(on && !box.innerHTML) {
    const card = (cards || []).find(c => c.id === window._openViewId), e = card && (card.entries || []).find(x => x.id === eid);
    if(e) box.innerHTML = mcVfBoxHTML(e);
  }
  box.style.display = on ? '' : 'none';
  if(on) mcVfOpen.add(eid); else mcVfOpen.delete(eid);
  if(chip) { chip.style.borderColor = on ? 'var(--accent)' : 'var(--b1)'; chip.style.color = on ? 'var(--accent)' : 'var(--t2)'; const ar = chip.querySelector('.mc-vf-ar'); if(ar) ar.textContent = on ? '▴' : '▾'; }
}
function mcVfToggleAll(cardId) {
  mcVfAll = !mcVfAll; if(!mcVfAll) mcVfOpen = new Set();
  if(mcVfAll) { // свёрнутые разделы тоже раскрываем, иначе файлов не видно
    const card = (cards || []).find(c => c.id === cardId);
    (card?.entryGroups || []).forEach(g => viewGroupState.set(g.id, true));
  }
  openView(cardId);
}

async function renameViewGroup(cardId, groupId) {
  const card = cards.find(c => c.id === cardId); if(!card) return;
  const g = (card.entryGroups||[]).find(x => x.id === groupId); if(!g) return;
  const name = ((await mcPrompt('Название рубрики', g.name || '')) || '').trim();
  if(!name || name === g.name) return;
  const _st = document.querySelector('#view-ov .sheet')?.scrollTop || 0;
  g.name = name;
  try { await dbUpdate(card); } catch(err) { toast('Ошибка синхронизации', true); }
  openView(cardId);
  setTimeout(() => { const s = document.querySelector('#view-ov .sheet'); if(s) s.scrollTop = _st; }, 60);
}
async function deleteViewGroup(cardId, groupId) {
  const card = cards.find(c => c.id === cardId); if(!card) return;
  const g = (card.entryGroups||[]).find(x => x.id === groupId); if(!g) return;
  const n = (card.entries||[]).filter(e => e.groupId === groupId).length;
  if(!(await mcAsk(`Удалить рубрику «${g.name || 'Без названия'}»${n ? ' вместе с записями (' + n + ')' : ''}?`, 'Удалить', 'Отмена', true))) return;
  const _st = document.querySelector('#view-ov .sheet')?.scrollTop || 0;
  card.entries = (card.entries||[]).filter(e => e.groupId !== groupId);
  card.entryGroups = (card.entryGroups||[]).filter(x => x.id !== groupId);
  card.deadline = ([...(card.entries||[])].filter(e => !e.done && e.deadline).map(e => e.deadline).sort()[0]) || null;
  if(!(card.entryGroups||[]).length && !(card.entries||[]).length && (await mcAsk('Списков в карточке не осталось. Удалить карточку?', 'Удалить', 'Оставить', true))) {
    closeView(); deleteCardById(cardId); return;
  }
  try { await dbUpdate(card); } catch(err) { toast('Ошибка синхронизации', true); }
  render(); openView(cardId);
  setTimeout(() => { const s = document.querySelector('#view-ov .sheet'); if(s) s.scrollTop = _st; }, 60);
}
async function addViewGroup(cardId) {
  const card = cards.find(c => c.id === cardId); if(!card) return;
  const name = ((await mcPrompt('Название рубрики')) || '').trim();
  if(!name) return;
  const _st = document.querySelector('#view-ov .sheet')?.scrollTop || 0;
  card.entryGroups = [...(card.entryGroups||[]), { id: uid(), name }];
  try { await dbUpdate(card); } catch(err) { toast('Ошибка синхронизации', true); }
  openView(cardId);
  setTimeout(() => { const s = document.querySelector('#view-ov .sheet'); if(s) s.scrollTop = _st; }, 60);
}
function openView(id) {
  const card = cards.find(c=>c.id===id); if(!card) return;
  if((currentSpace?.type==='family'||currentSpace?.type==='group') && typeof updateMyPresenceCard==='function') updateMyPresenceCard(id, card.title);
  if(window._openViewId !== id) mcVfReset(); // мультикарточка: файлы при каждом открытии свёрнуты
  window._openViewId = id;
  // открыли чат — убираем его пуш из системного трея и его попап в приложении
  try { window.mcClearNative?.(id, card.title); } catch(e) {}
  try {
    navigator.serviceWorker?.ready.then(reg => reg.getNotifications().then(list => list.forEach(n => { if((n.data?.url||'').includes('openCard='+id)) n.close(); })));
    document.querySelectorAll('#notice-popups .rem-pop').forEach(p => { if(p.innerHTML.includes("'"+id+"'")) { if(p.dataset.keep) { if(typeof mcNoticeInChat === 'function') mcNoticeInChat(p); } else p.remove(); } }); // окна о закрытии чата остаются (этап 5, п. 7.1)
  } catch(e) {}
  if(Array.isArray(card.chatParticipants) && typeof markChatRead==='function') markChatRead(id);
  const isChatCardView = (currentSpace?.type==='family'||currentSpace?.type==='group') && Array.isArray(card.chatParticipants);
  document.getElementById('view-ov')?.classList.toggle('chat-sheet', isChatCardView);
  if(isChatCardView) setTimeout(()=>renderChatQuickBar(id, card), 0);
  else { document.getElementById('chat-quick-bar')?.remove(); document.getElementById('chat-typing')?.remove(); }
  const col = catColor(card.category);
  const entries = (currentSpace?.type==='family'||currentSpace?.type==='group') ? [...(card.entries||[])] : [...(card.entries||[])].sort((a,b)=>(a.done===b.done)?0:a.done?1:-1);
  const atts = card.attachments||[];
  const _mt = mediaTilesOf(atts);
  const useStack = _mt.length >= 2; // 2+ фото/видео карточки — стопкой, а не сеткой
  const imgs = useStack ? [] : atts.filter(a=>a.type?.startsWith('image/'));
  const files = atts.filter(a=>!a.type?.startsWith('image/') && !(useStack && a.type?.startsWith('video/')));
  const allDeadlines = [mcNearestDeadline(card)].filter(Boolean); // этап 5: у чата срок гаснет, когда все задачи выполнены
  const dl = allDeadlines.length ? deadlineInfo(allDeadlines[0]) : null;
  const related = card.related_ids||[];
  const hist = card.history||[];
  const _lnk = h => (typeof window.mcLinkifyHtml === 'function' ? window.mcLinkifyHtml(h) : h); // 31 дек.: ссылки, почта, телефоны в тексте — кликабельны (app-linkify.js)

  let html = `<div style="background:${hex2rgba(col,.15)};border-bottom:3px solid ${hex2rgba(col,.5)};padding:16px 20px;position:sticky;top:0;z-index:10">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:9px">
      <div style="flex:1">
        <div style="font-size:18px;font-weight:700;color:${col};line-height:1.3">${esc(card.title)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
          ${card.category?`<span style="font-size:12px;background:rgba(0,0,0,.2);padding:2px 10px;border-radius:10px;color:${col}">${esc(card.category)}</span>`:''}
          <span class="badge" style="color:${col}">${ST_LABELS[card.status]||''}</span>
          ${dl?`<span class="dl-badge ${dl.cls}">${dl.text}</span>`:''}
          ${(isChatCardView && typeof mcChatMembersShow==='function')?`<button onclick="mcChatMembersShow('${id}')" title="Участники чата" style="font-size:12px;background:rgba(0,0,0,.2);border:1px solid var(--b1);padding:2px 10px;border-radius:10px;color:var(--t1);cursor:pointer;font-family:inherit">👥 ${new Set([...(card.chatParticipants||[]), card.created_by].filter(Boolean).map(x=>String(x).trim().toLowerCase())).size}</button>`:''}
          ${card.ball==='mine'?'<span style="font-size:12px;opacity:.7">⚽ У меня</span>':card.ball==='theirs'?'<span style="font-size:12px;opacity:.7">⚽ У них'+(card.ballWho?': '+esc(card.ballWho):'')+'</span>':''}
        </div>
        ${currentSpace?.type!=='family'?`<div style="display:flex;gap:5px;margin-top:8px">
          <button onclick="toggleBall('${id}','')" style="padding:3px 10px;border-radius:12px;font-size:12px;cursor:pointer;border:1px solid var(--b2);background:${!card.ball?'var(--s2)':'transparent'};color:${!card.ball?'var(--t1)':'var(--t3)'}">—</button>
          <button onclick="toggleBall('${id}','mine')" style="padding:3px 10px;border-radius:12px;font-size:12px;cursor:pointer;border:1px solid var(--b2);background:${card.ball==='mine'?'var(--s2)':'transparent'};color:${card.ball==='mine'?'var(--t1)':'var(--t3)'}">⚽ У меня</button>
          <button onclick="toggleBall('${id}','theirs')" style="padding:3px 10px;border-radius:12px;font-size:12px;cursor:pointer;border:1px solid var(--b2);background:${card.ball==='theirs'?'var(--s2)':'transparent'};color:${card.ball==='theirs'?'var(--t1)':'var(--t3)'}">⚽ У них</button>
        </div>`:''}
        ${currentSpace?.type==='family'&&card.created_by?`<div style="margin-top:8px;font-size:13px;color:var(--t2)">✍️ ${esc(aliasedName(card.created_by))}</div>`:''}
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;align-items:flex-end">
        <button onclick="closeView()" style="background:var(--s2);border:none;color:var(--t2);width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:14px">✕</button>
    ${(currentSpace?.type==='family'||currentSpace?.type==='group')?(card.chatStatus==='closed'?`
        <div style="font-size:12px;color:var(--t3);padding:6px 0">🔒 Чат закрыт — только просмотр</div>
        `:`
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
          <button onclick="closeView();setTimeout(()=>openChatCompose('${id}'),200)" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:9px 14px;font-size:15px;font-weight:700;cursor:pointer">📎</button>
          <button onclick="closeView();setTimeout(()=>openChatVoice('${id}'),200)" style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:15px;cursor:pointer">🎙️</button>
          ${(Array.isArray(card.chatParticipants) && ((typeof isChatCreator==='function' && isChatCreator(card)) || (typeof isGroupOwner==='function' && isGroupOwner())))?`<button onclick="openAddChatMember('${id}')" title="Добавить участника" style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:15px;cursor:pointer">👥＋</button>`:''}
          ${card.chatStatus==='pending_close' && (typeof isGroupOwner==='function' && isGroupOwner())?`
            <button onclick="actuallyCloseChat('${id}')" style="background:rgba(91,184,122,.15);color:var(--green);border:1px solid rgba(91,184,122,.25);border-radius:8px;padding:9px 12px;font-size:13px;cursor:pointer">✅ Подтвердить закрытие</button>
            <button onclick="rejectCloseChat('${id}')" style="background:var(--s2);color:var(--t2);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:13px;cursor:pointer">❌ Отклонить</button>
          `:(typeof isChatCreator==='function' && isChatCreator(card))?`
            <button onclick="requestCloseChat('${id}')" style="background:var(--s2);color:var(--t2);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:13px;cursor:pointer">🔒 Закрыть чат</button>
          `:(typeof isGroupOwner==='function' && isGroupOwner())?`
            <button onclick="actuallyCloseChat('${id}')" style="background:var(--s2);color:var(--t2);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:13px;cursor:pointer">🔒 Закрыть чат</button>
          `:''}
        </div>`):`<div style="display:flex;gap:6px">
          <button onclick="closeView();setTimeout(()=>openAddEntry('${id}'),200)" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:9px 14px;font-size:15px;font-weight:700;cursor:pointer">＋ Запись</button>
          <button onclick="closeView();setTimeout(()=>openBulkTransferPicker('${id}'),200)" style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:9px 12px;font-size:15px;cursor:pointer" title="Перенести несколько">📤</button>
        </div>${(currentSpace?.type==='personal'&&!Array.isArray(card.chatParticipants))?`
        <button onclick="mcCardMail('${id}')" title="Отмеченные записи — в текст письма, их файлы — во вложения" style="background:var(--s2);color:var(--accent);border:1px solid var(--b1);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">✉ Написать письмо</button>`:''}`}
       ${(card.status!=='done'&&currentSpace?.type!=='family'&&currentSpace?.type!=='group')?`<button onclick="openIntervalPicker('${id}')" style="background:${intervalRunActive(card)?'rgba(232,197,106,.3)':'var(--s2)'};color:var(--accent);border:1px solid rgba(232,197,106,.3);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">${intervalRunActive(card)?('⏱ Каждые '+intervalRunActive(card).everyMin+' мин ✕'):'⏱ Интервал'}</button>`:''}
        ${card.pinned?`<button onclick="resetCardChecks('${id}')" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">↺ Сбросить</button>`:''}
        ${(card.pinned && typeof mcShareBtn==='function') ? mcShareBtn(card) : ''}
        <button onclick="mcExportCardWord('${id}')" title="Выгрузить карточку в Word вместе с файлами" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">📄 Word</button>
        <button onclick="if(typeof mcArchiveCard==='function')mcArchiveCard('${id}')" title="Выгрузить карточку в ZIP вместе с файлами" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">📦 В ZIP</button>
		${(card.status!=='done'&&view!=='today'&&!['family','group'].includes(((spaces||[]).find(s=>s.id===card.space_id)||currentSpace||{}).type))?`<button onclick="toggleToday('${id}')" style="background:${card.today?'rgba(232,197,106,.3)':'rgba(232,197,106,.1)'};color:var(--accent);border:1px solid rgba(232,197,106,.3);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">${card.today?'⭐ В фокусе · убрать':'☆ В фокус'}</button>`:''}
		${card.status==='done'?`<button onclick="restoreCard('${id}')" style="background:rgba(91,184,122,.15);color:var(--green);border:1px solid rgba(91,184,122,.25);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">↩ Вернуть</button>`:''}
      ${(!Array.isArray(card.chatParticipants)&&(currentSpace?.type!=='family'||(card.created_by&&card.created_by.toLowerCase()===localStorage.getItem('mc_current_member')?.toLowerCase())))?
  (view==='today'
    ? `<button onclick="toggleToday('${id}');closeView()" style="background:rgba(232,96,96,.15);color:var(--red);border:1px solid rgba(232,96,96,.25);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">✕ Убрать из списка</button>`
    : `<button onclick="mcAsk('Удалить карточку?','Удалить','Отмена',true).then(ok=>{if(ok){closeView();deleteCardById('${id}')}})" style="background:rgba(232,96,96,.15);color:var(--red);border:1px solid rgba(232,96,96,.25);border-radius:8px;padding:9px 16px;font-size:15px;cursor:pointer">🗑 Удалить</button>`)
  :''}
      </div>
    </div>
  </div>`;


  if(entries.length) {
    // запись без текста, но с вложением (например, только голос): показываем её строкой с галочкой, иначе карточку нельзя завершить
    const _vOk = e => !e.text && ((e.sessionAtts&&e.sessionAtts.length)||(e.attachments&&e.attachments.length));
    const dc = entries.filter(e=>e.done && (e.text||_vOk(e))).length;
    // та же строка «🎙 Голосовая запись» с галочкой — для записей внутри разделов
    const _voiceRowG = e => {
        const _isAud = [...(e.sessionAtts||[]), ...(e.attachments||[])].some(x => x.type?.startsWith('audio/'));
        return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid rgba(128,128,128,.15)"><div style="width:16px;height:16px;border-radius:3px;border:2px solid var(--t2);flex-shrink:0;background:${e.done?'var(--green)':'transparent'};display:flex;align-items:center;justify-content:center;cursor:pointer" onclick="viewToggleEntry('${id}','${e.id}')">${e.done?'<svg width="10" height="8" viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" stroke="white" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>':''}</div><div style="flex:1;font-size:13px;${e.done?'text-decoration:line-through;opacity:.5':''}">${_isAud?'🎙 Голосовая запись':'📎 Вложение'}</div><div style="font-size:10px;color:var(--t3)">${e.date||''}</div></div>`;
    };
    const sessionMap = new Map();
    entries.forEach(e => {
      const sid = e.sessionId || e.id;
      if(!sessionMap.has(sid)) sessionMap.set(sid, {sid, note:e.sessionNote||null, atts:[...(e.sessionAtts||[])], entries:[], creator:e.sessionCreator||'', date:e.date||''});
      else {
        // «＋ Добавить» кладёт новые вложения в новую запись того же стикера — копим вложения всех записей, а не только самой свежей
        const _s = sessionMap.get(sid);
        if(!_s.note && e.sessionNote) _s.note = e.sessionNote;
        (e.sessionAtts||[]).forEach(a => { if(a && !_s.atts.some(x => x === a || (x.data && x.data === a.data))) _s.atts.push(a); });
      }
      sessionMap.get(sid).entries.push(e);
    });
    const sessions = [...sessionMap.values()];
    if(card.body && sessions.length) sessions[sessions.length-1].note = sessions[sessions.length-1].note || card.body;

    const isFamily = currentSpace?.type==='family' || currentSpace?.type==='group';
    const myName = localStorage.getItem('mc_current_member')||'';

    function entryRowHTML(e, textColor, bdrOverride, doneOverride) {
      const eDl = e.deadline ? deadlineInfo(e.deadline) : null;
      if(!e.text) return '';
      const col = textColor||'var(--t1)';
	  const _lt = textColor === '#fff';
	  const borderCol = textColor ? (bdrOverride || (_lt ? '#111' : 'rgba(0,0,0,.55)')) : 'var(--t2)';

const doneCol = textColor ? (doneOverride || '#5bb87a') : 'var(--green)';
const dateCol = textColor ? (_lt ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)') : 'var(--t3)';
      const myName = (localStorage.getItem('mc_current_member')||'').toLowerCase();
      const isAll = e.assigned_to==='all' && e.completions?.length;
      let myComp = isAll ? e.completions.find(c=>c.name.toLowerCase()===myName) : null;
      // этап 7, 3.3: участник чата, которого нет в списке «для всех» (вступил позже / создатель), — тоже может отметить
      if(isAll && !myComp && myName && card.chatStatus !== 'closed' && (typeof mcChatMine !== 'function' || mcChatMine(card))) myComp = { name: localStorage.getItem('mc_current_member') || '', done: false };
      const doneCount = isAll ? e.completions.filter(c=>c.done).length : 0;

      // Left checkbox
      const checkboxHTML = isAll
        ? (myComp
            ? `<div onclick="toggleMyCompletion('${id}','${e.id}','${esc(myComp.name)}')" style="width:16px;height:16px;border-radius:3px;border:2px solid ${borderCol};flex-shrink:0;margin-top:2px;background:${myComp.done?doneCol:'transparent'};display:flex;align-items:center;justify-content:center;cursor:pointer">${myComp.done?'<svg width="10" height="8" viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" stroke="white" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>':''}</div>`
            : `<div style="font-size:13px;flex-shrink:0;margin-top:1px">👥</div>`)
        : `<div style="width:16px;height:16px;border-radius:3px;border:2px solid ${borderCol};flex-shrink:0;margin-top:2px;background:${e.done?doneCol:'transparent'};display:flex;align-items:center;justify-content:center;cursor:pointer" onclick="viewToggleEntry('${id}','${e.id}')">${e.done?'<svg width="10" height="8" viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" stroke="white" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>':''}</div>`;

      // Circles for completions (read-only, shown on click)
      const circlesHTML = isAll ? `
        <div id="comp_${e.id}" style="display:none;flex-direction:row;gap:3px;align-items:center;margin-left:4px">
          ${e.completions.map(c=>{const dn=aliasedName(c.name);if(typeof mcAvatar==='function')return mcAvatar({name:c.name,label:dn,spaceId:currentSpaceId,size:20,faded:!c.done,menu:true,title:dn+(c.done?' — выполнил(а)':' — ещё не выполнил(а)')});return `<div style="width:18px;height:18px;border-radius:50%;background:${c.done?'rgba(0,0,0,.45)':'rgba(0,0,0,.08)'};border:${c.done?'none':'1px dashed rgba(0,0,0,.25)'};display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:600;color:${c.done?'white':'rgba(0,0,0,.4)'}" title="${esc(dn)}">${esc(dn.slice(0,1).toUpperCase())}</div>`}).join('')}
        </div>` : '';

     const isLocked = card.chatStatus === 'closed' || currentSpace?.status === 'closed';
      const isGroupSpace = currentSpace?.type==='family' || currentSpace?.type==='group';
      const hasAtts = (e.sessionAtts&&e.sessionAtts.length) || (e.attachments&&e.attachments.length);
      const swipeButtonsHTML = isGroupSpace
        ? `<button onclick="copyEntryToPersonal('${id}','${e.id}')" style="background:rgba(91,158,232,.85);border:none;border-radius:8px;width:36px;height:36px;font-size:18px;cursor:pointer" title="Копировать в личный">📋</button>${hasAtts?`<button onclick="downloadEntryAttachments('${id}','${e.id}')" style="background:rgba(91,184,122,.85);border:none;border-radius:8px;width:36px;height:36px;font-size:18px;cursor:pointer" title="Скачать">⬇️</button>`:''}`
        : `<button onclick="toggleEntryFlag('${id}','${e.id}')" title="${e.flag?'Снять отметку':'Отметить'}" style="background:rgba(232,197,106,${e.flag?'1':'.85'});border:${e.flag?'2px solid #fff':'none'};border-radius:8px;width:36px;height:36px;font-size:18px;cursor:pointer">🚩</button>
          <button onclick="deleteEntry('${id}','${e.id}')" style="background:rgba(232,96,96,.85);border:none;border-radius:8px;width:36px;height:36px;font-size:18px;cursor:pointer">🗑️</button>
          <button onclick="editEntry('${id}','${e.id}')" style="background:rgba(91,158,232,.85);border:none;border-radius:8px;width:36px;height:36px;font-size:18px;cursor:pointer">📝</button>
          <button onclick="moveEntry('${id}','${e.id}')" style="background:rgba(91,184,122,.85);border:none;border-radius:8px;width:36px;height:36px;font-size:18px;cursor:pointer">📤</button>`;
      return `<div class="swipe-entry-wrap" style="position:relative;overflow:hidden;${textColor ? 'border-bottom:2px solid ' + (_lt ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.18)') : 'border-bottom:1px solid ' + borderCol + '22'}">
        <div class="swipe-actions" style="position:absolute;left:0;top:0;bottom:0;display:flex;align-items:center;gap:4px;padding:0 8px;opacity:0;transition:opacity .2s">
          ${swipeButtonsHTML}
        </div>
        <div class="swipe-content" data-cardid="${id}" data-entryid="${e.id}" ${isGroupSpace ? '' : 'data-open="180"'} style="position:relative;display:flex;align-items:flex-start;gap:8px;padding:5px 0;background:transparent;will-change:transform;transition:transform .2s;${(!isGroupSpace && e.flag) ? 'border-left:3px solid #e8c56a;padding-left:6px;' : ''}">
          ${(!isGroupSpace && e.flag) ? '<span title="Отмечено" style="font-size:13px;flex-shrink:0;margin-top:1px">🚩</span>' : ''}
          ${checkboxHTML}
          <div style="flex:1">
            <div style="font-size:${textColor?(isGroupSpace?'13px':'15px'):'13px'};color:${col};${e.done?'text-decoration:line-through;opacity:.5':''};word-break:break-word;overflow-wrap:break-word" dir="auto">${_lnk(sanitizeRich(e.text))}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px">
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                <div style="font-size:10px;color:${dateCol};margin-top:1px">${e.date}</div>${e.sharedBy?`<span title="Запись получателя общей карточки" style="font-size:10px;color:${dateCol}">🤝 ${esc(e.sessionCreator||'')}</span>`:''}${e.mail?(()=>{const _mine=e.mail.by&&typeof currentUser!=='undefined'&&currentUser&&currentUser.id===e.mail.by;const _d=e.mail.at?new Date(e.mail.at):null;const _ds=_d&&!isNaN(_d)?_d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'';return `<span ${_mine?`onclick="event.stopPropagation();mcMailOpenFrom('${esc(e.mail.id)}')"`:''} title="${_mine?'Открыть письмо':'Запись из письма — само письмо личное и открывается только у его владельца'}" style="font-size:10px;color:${dateCol};${_mine?'cursor:pointer;text-decoration:underline':''}" dir="auto">✉️ из письма${e.mail.from?': '+esc(e.mail.from):''}${_ds?', '+esc(_ds):''}</span>`})():''}
                ${e.assigned_to&&e.assigned_to!=='all'?`<span style="font-size:10px;color:${dateCol};font-weight:600;display:inline-flex;align-items:center;gap:4px">${(typeof mcAvatar==='function'?mcAvatar({name:e.assigned_to,spaceId:currentSpaceId,size:15}):'👤')} ${esc(aliasedName(e.assigned_to))}</span>`:e.assigned_to==='all'?`<span style="font-size:10px;color:${dateCol}">👥 Для всех</span>`:''}
                ${isAll?`<div style="display:flex;align-items:center;gap:3px"><span onclick="toggleCompletions('${e.id}')" style="font-size:11px;font-weight:700;color:${col};cursor:pointer;background:${borderCol}22;border-radius:10px;padding:1px 6px">${doneCount}/${e.completions.length}</span>${circlesHTML}</div>`:''}
              </div>
              ${eDl?`<span style="font-size:10px;opacity:.7">⏰ ${eDl.text}</span>`:''}
            </div>
          </div>
          ${isGroupSpace ? '' : `<button onclick="toggleEntryStar('${id}','${e.id}')" style="background:none;border:none;cursor:pointer;font-size:15px;flex-shrink:0;padding:0 2px;opacity:${e.inTasks?1:.4}" title="В список задач">${e.inTasks?'⭐':'☆'}</button>`}
          ${isLocked ? '' : `<button class="entry-menu-btn" onclick="toggleEntryMenu(this,'${id}','${e.id}')">⋮</button>`}
        </div>
      </div>`;
    }

    // Color pairs: top → bottom
    const colorPairs = {'#5bb87a':'#e85bb0','#a07de8':'#5bb87a','#e8c56a':'#e86060','#5b9ee8':'#e8a83a','#e85bb0':'#5bc8e8','#e86060':'#a07de8','#5bc8e8':'#e8c56a','#e8a83a':'#5b9ee8'};
    const clipColors = ['#e8c56a','#e86060','#5b9ee8','#a07de8','#e85bb0','#5bc8e8','#5bb87a','#e8a83a'];
    // Find index of last "my" sticker
    const myLastIdx = sessions.reduce((first, s, i) => (first===-1 && (!s.creator||s.creator===myName)) ? i : first, -1);

    function stickerHTML(s, si) {
      const creator = s.creator||'';
      const isMe = !creator || creator===myName;
      // этап 5, п. 4.8: зелёный — только у своих сообщений; если у участника тоже зелёный, берём ему другой цвет (по имени, всегда один и тот же)
      const _mcOtherCol = (() => {
        const c = String((currentSpace?.members||[]).find(m=>m.name===creator)?.color || '#5b9ee8').toLowerCase();
        if(c !== '#5bb87a') return c;
        const alt = ['#5b9ee8','#a07de8','#e85bb0','#e8a83a','#5bc8e8','#e86060','#e8c56a'];
        let h = 0; for(const ch of String(creator)) h = (h * 31 + ch.charCodeAt(0)) | 0;
        return alt[Math.abs(h) % alt.length];
      })();
      const memberColor = isMe ? '#5bb87a' : _mcOtherCol;
      const bottomColor = colorPairs[memberColor] || '#e8c56a';
      const clipColor = clipColors.find(c=>c!==memberColor&&c!==bottomColor) || '#e8c56a';
      const align = isMe ? 'flex-start' : 'flex-end';
          const sAtts = s.atts||[];
      const sImgs = sAtts.filter(a=>a.type?.startsWith('image/'));
      const sVideos = sAtts.filter(a=>a.type?.startsWith('video/'));
      const sAudios = sAtts.filter(a=>a.type?.startsWith('audio/'));
      const sFiles = sAtts.filter(a=>!a.type?.startsWith('image/')&&!a.type?.startsWith('video/')&&!a.type?.startsWith('audio/'));
      const tiles = mediaTilesOf(sAtts);
      const gid = 'mg_' + id + '_' + si;
      const mediaOnly = tiles.length > 0 && !s.note && !s.entries.some(e => e.text);
      const inlineTiles = (!mediaOnly && tiles.length <= 2) ? tiles : [];
      const trayTiles = (!mediaOnly && tiles.length >= 3) ? tiles : [];
      const hasFiles = (trayTiles.length + sFiles.length) > 0; // аудио не прячем за уголком
      const stkId = 'stk_'+id+'_'+si;
      const showAddBtn = isMe && si === myLastIdx && card.chatStatus !== 'closed'; // этап 5, п. 7.4: в закрытом чате «＋ Добавить» нет
      const audioHTML = sAudios.length ? sAudios.map(a=>`<div style="margin:6px 0"><audio controls src="${a.data}" style="width:100%;height:36px"></audio></div>`).join('') : '';
      let filesHTML = '';
      if(trayTiles.length) filesHTML += `<div id="${stkId}_strip" data-tray="${stkId}">${mediaStripHTML(trayTiles, gid)}</div><div id="${stkId}_mos" data-tray="${stkId}" style="display:none">${mediaMosaicHTML(trayTiles, gid)}</div><div id="${stkId}_hd" data-tray="${stkId}" data-lbl="▾ показать все (${trayTiles.length})" onclick="toggleTrayMosaic('${stkId}')" style="text-align:center;font-size:12px;color:rgba(255,255,255,.92);padding:7px 0 2px;cursor:pointer;user-select:none">▾ показать все (${trayTiles.length})</div>`;
      if(sFiles.length) filesHTML+=`<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">${sFiles.map(f=>`<a href="${f.data}" download="${esc(f.name)}" style="font-size:12px;color:rgba(0,0,0,.7);background:rgba(0,0,0,.1);padding:3px 8px;border-radius:10px;text-decoration:none">📎${esc(f.name)}</a>`).join('')}</div>`;


     // этап 5, п. 3.3: тонкая рамка вокруг сообщения без стикера, чтобы текст и файлы не терялись на тёмном фоне; свои — золотистой
     const _mcFrame = isMe ? 'border:1px solid rgba(232,197,106,.45);background:rgba(232,197,106,.06);border-radius:12px;padding:8px;box-sizing:border-box' : 'border:1px solid var(--b2,rgba(255,255,255,.16));background:rgba(255,255,255,.03);border-radius:12px;padding:8px;box-sizing:border-box';
     if(s.entries.some(e => e.plainMsg)) {
        return `<div style="display:flex;justify-content:${align};margin:12px 0 6px"><div style="width:min(80%,330px);${_mcFrame}">
          <div style="font-size:10px;color:var(--t3);margin:0 2px 3px;text-align:${isMe?'left':'right'}">${isMe?'':(creator?esc(aliasedName(creator))+' '+(typeof mcAvatar==='function'?mcAvatar({name:creator,spaceId:currentSpaceId,size:16,menu:true,style:'margin:-2px 0 0'}):''):'?')+' · '}${s.date}</div>
          ${tiles.length ? mediaMosaicHTML(tiles, gid) : ''}
          ${attStripHTML(sFiles, 'file', gid)}
          ${attStripHTML(sAudios, 'audio', gid)}
          ${s.note ? `<div style="font-size:14px;color:var(--t1);margin-top:6px;line-height:1.45;word-break:break-word;white-space:pre-wrap" dir="auto">${_lnk(esc(s.note))}</div>` : ''}
        </div></div>`;
      }
     if(mediaOnly) {
        const _chips = sFiles.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px">${sFiles.map(f=>`<a href="${f.data}" download="${esc(f.name)}" class="file-action">📎${esc(f.name)}</a>`).join('')}</div>` : '';
        return `<div style="display:flex;justify-content:${align};margin:12px 0 6px"><div style="width:min(80%,330px);${_mcFrame}">
          <div style="font-size:10px;color:var(--t3);margin:0 2px 3px;text-align:${isMe?'left':'right'}">${isMe?'':(creator?esc(aliasedName(creator))+' '+(typeof mcAvatar==='function'?mcAvatar({name:creator,spaceId:currentSpaceId,size:16,menu:true,style:'margin:-2px 0 0'}):''):'?')+' · '}${s.date}</div>
          ${mediaMosaicHTML(tiles, gid)}
          ${audioHTML}${_chips}
          ${showAddBtn?`<button onclick="openAddEntry('${id}','${s.sid}',true)" style="margin-top:6px;background:var(--s2);border:1px solid var(--b1);border-radius:20px;padding:4px 12px;font-size:12px;color:var(--t2);cursor:pointer;font-family:inherit">＋ Добавить</button>`:''}
        </div></div>`;
      }
     // тона: каждый лист считает контраст отдельно, чёрный и белый слегка сдвигаются, чтобы были видны края и тени
     const _lumOf = c => 0.299*c[0] + 0.587*c[1] + 0.114*c[2];
     const _soft = c => { const l = _lumOf(c); return l < 40 ? c.map(v => Math.round(v*0.5 + 20)) : l > 225 ? c.map(v => Math.round(v*0.9)) : c; };
     const _deep = _soft(stkRgb(memberColor).map(v => Math.round(v*0.78)));
     const _backRgb = _soft(stkRgb(bottomColor).map(v => Math.round(v*0.82)));
     const _lum = _lumOf(_deep), _bLum = _lumOf(_backRgb);
     const _lightTxt = _lum <= 150, _bLight = _bLum <= 150;
     const _tx = _lightTxt ? '#fff' : 'rgba(0,0,0,.82)', _tx2 = _lightTxt ? 'rgba(255,255,255,.7)' : 'rgba(0,0,0,.55)';
     const _btx = _bLight ? '#fff' : 'rgba(0,0,0,.82)';
     const _frontBg = `rgb(${_deep.join(',')})`;
     const _backBg = `rgb(${_backRgb.join(',')})`;
     const _bdr = _lightTxt ? (_lum < 70 ? 'rgba(255,255,255,.85)' : '#111') : 'rgba(0,0,0,.55)';
     const _gDist = Math.hypot(_deep[0]-71, _deep[1]-143, _deep[2]-95);
     const _doneC = _gDist < 70 ? (_lightTxt ? '#111' : '#fff') : '#5bb87a';
     const _clip = [clipColor, ...clipColors, '#f2f2f2', '#333'].map(h => ({ h, l: _lumOf(stkRgb(h)) })).find(o => Math.abs(o.l - _lum) >= 60 && Math.abs(o.l - _bLum) >= 45) || { h: _lightTxt ? '#f2f2f2' : '#333' };
     const _clipC = _clip.h;
     const _flapBg = _lightTxt ? 'rgba(255,255,255,.3)' : 'rgba(0,0,0,.18)';
     const _grBg = _bLight ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.35)';
     const _chipBg = _bLight ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.12)';
     const _ft = n => n + ' ' + stkPlural(n, 'файл', 'файла', 'файлов');
     let _trayHTML = '';
     if(hasFiles) {
       window._mediaGroups[gid] = trayTiles;
       const _more = trayTiles.length - 3;
       const _tileW = trayTiles.slice(0, 4).map((t, i) => {
         let h = mediaTileHTML(t, gid, i, 'width:100%;height:100%;border-radius:inherit', (trayTiles.length > 4 && i === 3) ? _more : 0);
         h = h.replace('font-size:20px', 'font-size:var(--stkf,20px)');
         const mo = (trayTiles.length === 4 && i === 3) ? `<div id="${stkId}_mo" style="position:absolute;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-size:var(--stkf,20px);font-weight:600;color:#fff;pointer-events:none">+${_more}</div>` : '';
         return `<div id="${stkId}_t${i}" style="position:absolute;left:0;top:0;width:34px;height:34px;overflow:hidden;border-radius:5px;opacity:0;pointer-events:none"><div class="stk-unmir" style="width:100%;height:100%;position:relative">${h}${mo}</div></div>`;
       }).join('');
       const _rowTxt = [trayTiles.length ? mediaCountLabel(trayTiles) : '', sFiles.length ? '📄 ' + _ft(sFiles.length) : ''].filter(Boolean).join(' · ');
       const _bigFiles = sFiles.length ? sFiles.map(f => `<a href="${f.data}" download="${esc(f.name)}" class="file-action" style="margin:0;max-width:100%;box-sizing:border-box;background:${_chipBg};border:none;color:${_btx}"><span>📎</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span></a>`).join('') : '';
       _trayHTML = `
         <div id="${stkId}_b" data-n="${trayTiles.length}" style="position:absolute;left:0;right:8px;top:10px;z-index:1;background:${_backBg};transform-origin:left bottom;border-radius:0 0 4px 4px;color:${_btx}">
           ${_tileW}
           <div id="${stkId}_lbl" class="stk-unmir" style="position:absolute;right:24px;height:34px;display:flex;align-items:center;font-size:12px;line-height:1.4;pointer-events:none;opacity:0">${_rowTxt}</div>
           <div id="${stkId}_fi" class="stk-unmir" style="position:absolute;left:30px;right:28px;display:flex;flex-wrap:wrap;gap:4px;opacity:0;pointer-events:none">${_bigFiles}</div>
           <div id="${stkId}_gr" style="position:absolute;left:50%;top:8px;width:40px;height:5px;margin-left:-20px;border-radius:3px;background:${_grBg};pointer-events:none;opacity:0"></div>
         </div>
         <div id="${stkId}_fl" style="position:absolute;left:12px;z-index:5;clip-path:polygon(0 0,100% 0,100% 100%);pointer-events:none;background:${_flapBg}"></div>
         <div id="${stkId}_ch" style="position:absolute;left:19px;z-index:5;font-size:15px;color:${_tx2};pointer-events:none;opacity:0">⌃</div>
         <div id="${stkId}_th" data-stk-th="${stkId}" style="position:absolute;left:0;right:8px;z-index:7;cursor:grab;touch-action:none;display:none"></div>
         <div id="${stkId}_hit" data-stk-hit="${stkId}" style="position:absolute;left:12px;width:52px;height:52px;z-index:8;cursor:grab;touch-action:none"></div>`;
     }
     // этап 5 (решение Натальи 11 декабря, только чаты): у чужих стикеров слой с фото — справа (стикер зеркалится целиком, а текст и фото
     // разворачиваются обратно — класс stk-unmir); у всех стикеров постоянный отступ от противоположного края — видно, где чьё
     const _mir = isFamily && !isMe && hasFiles;
     const _side = isFamily ? (isMe ? 'padding-right:28px;' : 'padding-left:28px;') : '';
     return `<div style="display:flex;justify-content:${align};margin:18px 0 4px;${_side}box-sizing:border-box">
        <div id="${stkId}" class="${_mir ? 'stk-mir' : ''}" style="position:relative;${hasFiles?'width:100%;padding-bottom:14px':'max-width:88%;min-width:55%'}">
          ${_trayHTML}
          <div id="${stkId}_fw" style="position:relative;z-index:2;margin-left:12px;filter:drop-shadow(2px 3px 5px rgba(0,0,0,.35))">
           <div id="${stkId}_f" style="background:${_frontBg};color:${_tx};border-radius:3px;padding:12px 18px 16px 18px;position:relative">
            ${isMe?'':`<div style="font-size:12px;font-weight:700;color:${_tx};margin:0 0 1px;display:flex;justify-content:flex-end;align-items:center;gap:6px"><span>${creator?esc(aliasedName(creator)):'?'}</span>${(typeof mcAvatar==='function'?mcAvatar({name:creator,spaceId:currentSpaceId,size:24,menu:true}):'')}</div>`}
            <div style="font-size:10px;color:${_tx2};margin:0 0 8px;text-align:right">${s.date}</div>
            ${s.note?`<div style="font-size:14px;color:${_tx};margin-bottom:8px;font-style:italic;line-height:1.5;word-break:break-word;white-space:pre-wrap" dir="auto">${_lnk(esc(s.note))}</div>`:''}
            ${audioHTML}
            ${inlineTiles.length?`<div style="margin:6px 0 8px">${mediaMosaicHTML(inlineTiles, gid)}</div>`:''}
            ${s.entries.filter(e=>e.text).map(e=>entryRowHTML(e, _lightTxt ? '#fff' : 'rgba(0,0,0,.82)', _bdr, _doneC)).join('')}
            ${showAddBtn?`<div style="text-align:right;margin-top:8px"><button onclick="openAddEntry('${id}','${s.sid}',true)" style="background:rgba(${_lightTxt?'255,255,255':'0,0,0'},.2);border:none;border-radius:20px;padding:4px 12px;font-size:12px;color:${_tx};cursor:pointer;font-family:inherit">＋ Добавить</button></div>`:''}
            ${hasFiles ? '<div style="height:10px"></div>' : ''}
           </div>
          </div>
          <svg width="27" height="46" viewBox="-4 -6 52 88" style="position:absolute;left:26px;top:-8px;z-index:9;pointer-events:none;overflow:visible;transform:rotate(2deg);transform-origin:50% 20%"><path d="M30 10 C30 -3 13 -3 13 10 L6 60 C5 73 26 73 28 60 L36 17" fill="none" stroke="${_clipC}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
      </div>`;
    }

    function plainSessionHTML(s, si) {
      const sep = si > 0 ? '<div style="height:1px;background:var(--b1);margin:8px 0"></div>' : '';
      const noteHTML = s.note ? `<div style="font-size:13px;color:var(--t1);padding:5px 0 4px;font-style:italic">${_lnk(esc(s.note))}</div>` : '';
      const _voiceRow = e => {
        const _isAud = [...(e.sessionAtts||[]), ...(e.attachments||[])].some(x => x.type?.startsWith('audio/'));
        return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid rgba(128,128,128,.15)"><div style="width:16px;height:16px;border-radius:3px;border:2px solid var(--t2);flex-shrink:0;background:${e.done?'var(--green)':'transparent'};display:flex;align-items:center;justify-content:center;cursor:pointer" onclick="viewToggleEntry('${id}','${e.id}')">${e.done?'<svg width="10" height="8" viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" stroke="white" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>':''}</div><div style="flex:1;font-size:13px;${e.done?'text-decoration:line-through;opacity:.5':''}">${_isAud?'🎙 Голосовая запись':'📎 Вложение'}</div><div style="font-size:10px;color:var(--t3)">${e.date||''}</div></div>`;
      };
      const entriesHTML = s.entries.map(e=>e.text ? entryRowHTML(e,null) : (_vOk(e) ? _voiceRow(e) : '')).join('');
      const sAtts = s.atts||[];
      const sImgs = sAtts.filter(a=>a.type?.startsWith('image/'));
      const sAudios = sAtts.filter(a=>a.type?.startsWith('audio/'));
      const sVideos = sAtts.filter(a=>a.type?.startsWith('video/'));
      const sFiles = sAtts.filter(a=>!a.type?.startsWith('image/')&&!a.type?.startsWith('video/')&&!a.type?.startsWith('audio/'));
      let sAttHTML = '';
      const _tl = mediaTilesOf(sAtts);
      if(_tl.length >= 2) sAttHTML += mediaStackHTML(_tl, 'mg_' + id + '_p' + si);
      else {
      if(sImgs.length) sAttHTML+=`<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px">${sImgs.map(a=>`<img src="${a.data}" style="width:80px;height:80px;object-fit:cover;border-radius:7px;cursor:pointer" onclick="openImgDirect('${a.data}')">`).join('')}</div>`;
      if(sVideos.length) sAttHTML+=sVideos.map(a=>`<div style="width:95px;height:95px;border-radius:8px;overflow:hidden;cursor:pointer;position:relative;display:inline-block" onclick="openVideoViewer('${a.data}')"><video src="${a.data}#t=0.1" preload="metadata" muted playsinline style="width:100%;height:100%;object-fit:cover;pointer-events:none"></video><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.3);font-size:24px">▶</div></div>`).join('');
      }
      if(sAudios.length) sAttHTML+=sAudios.map(a=>`<audio controls src="${a.data}" style="width:100%;height:32px;margin-top:5px"></audio>`).join('');
      if(sFiles.length) sAttHTML+=`<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">${sFiles.map(f=>`<a href="${f.data}" download="${esc(f.name)}" class="file-action">📎${esc(f.name)}</a>`).join('')}</div>`;
      return sep + noteHTML + entriesHTML + sAttHTML;
    }

   const entryGroups = card.entryGroups||[];
    let sessionsHTML;
    if(!isFamily && entryGroups.length) {
      sessionsHTML = entryGroups.map(g => {
        const gEntries = entries.filter(e => e.groupId === g.id && (e.text || _vOk(e)));
        const expanded = viewGroupState.get(g.id) !== false;
        const gDone = gEntries.length > 0 && gEntries.every(e => e.done);
        return `<div style="border:1px solid ${gDone?'rgba(91,184,122,.55)':'var(--b1)'};border-radius:var(--rsm);margin-bottom:8px;overflow:hidden">
          <div onclick="viewToggleGroup('${id}','${g.id}')" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:${gDone?'rgba(91,184,122,.2)':'var(--s2)'};cursor:pointer">
            <span style="font-size:13px;font-weight:700;color:${gDone?'var(--green)':'var(--accent)'}">${gDone?'✓ ':''}${esc(g.name)||'Без названия'}</span>
            <span style="display:flex;align-items:center;gap:8px">${(()=>{ const _ga = gEntries.flatMap(mcVfAtts); return _ga.length ? `<span style="font-size:11px;color:var(--t3);white-space:nowrap">${mcVfLabel(_ga)}</span>` : ''; })()}<button onclick="event.stopPropagation();renameViewGroup('${id}','${g.id}')" title="Переименовать" style="background:none;border:none;color:var(--t3);font-size:13px;cursor:pointer;padding:2px 4px">✎</button><button onclick="event.stopPropagation();deleteViewGroup('${id}','${g.id}')" title="Удалить рубрику" style="background:none;border:none;color:var(--t3);font-size:13px;cursor:pointer;padding:2px 4px">🗑</button><button onclick="event.stopPropagation();openAddEntry('${id}',null,false,'${g.id}')" style="background:rgba(232,197,106,.15);color:var(--accent);border:1px solid rgba(232,197,106,.3);border-radius:6px;padding:2px 10px;font-size:15px;line-height:1.3;cursor:pointer">＋</button><span style="font-size:11px;color:var(--t3)">${gEntries.length} ${expanded?'▲':'▼'}</span></span>
          </div>
          ${expanded ? `<div style="padding:0 12px">${gEntries.map(e=>(e.text ? entryRowHTML(e,null) : _voiceRowG(e)) + mcVfFilesHTML(e)).join('')}</div>` : ''}
        </div>`;
      }).join('');
      // записи вне разделов (например, перенесённые раньше) — не прячем
      const _ungr = entries.filter(e => !entryGroups.some(g => g.id === e.groupId) && (e.text || _vOk(e)));
      if(_ungr.length) sessionsHTML += `<div style="border:1px dashed var(--b2);border-radius:var(--rsm);margin-bottom:8px;overflow:hidden"><div style="padding:10px 12px;background:var(--s2);font-size:13px;font-weight:700;color:var(--t2)">Без раздела <span style="font-weight:400;font-size:11px;color:var(--t3)">· ${_ungr.length}</span></div><div style="padding:0 12px">${_ungr.map(e => (e.text ? entryRowHTML(e,null) : _voiceRowG(e)) + mcVfFilesHTML(e)).join('')}</div></div>`;
    } else {
      sessionsHTML = sessions.map((s,si) => isFamily ? stickerHTML(s,si) : plainSessionHTML(s,si)).join('');
    }
    const _vfAny = !isFamily && entryGroups.length && entries.some(e => mcVfAtts(e).length);
    html+=`<div class="view-sec">${!isFamily?`<div class="view-lbl" style="display:flex;align-items:center;gap:8px"><span style="flex:1">Записи (${dc}/${entries.filter(e=>e.text||_vOk(e)).length})</span>${_vfAny?`<button onclick="mcVfToggleAll('${id}')" style="text-transform:none;letter-spacing:0;background:${mcVfAll?'var(--accent)':'var(--s2)'};color:${mcVfAll?'#0f0f0f':'var(--t2)'};border:1px solid ${mcVfAll?'var(--accent)':'var(--b1)'};border-radius:12px;padding:3px 10px;font-size:11px;font-weight:600;cursor:pointer;font-family:inherit">${mcVfAll?'Свернуть файлы':'Развернуть все'}</button>`:''}</div>`:''}${sessionsHTML}${(!isFamily&&entryGroups.length)?`<button onclick="addViewGroup('${id}')" style="width:100%;background:var(--s2);color:var(--accent);border:1px dashed rgba(232,197,106,.4);border-radius:var(--rsm);padding:10px;font-size:14px;cursor:pointer">＋ Новая рубрика</button>`:''}</div>`;
  }

  if(useStack) html+=`<div class="view-sec"><div class="view-lbl">Фото и видео</div>${mediaStackHTML(_mt, 'mg_'+id+'_c')}</div>`;
  if(imgs.length) html+=`<div class="view-sec"><div class="view-lbl">Фото (${imgs.length})</div><div style="display:flex;flex-wrap:wrap;gap:7px">${imgs.map((a,i)=>`<img src="${a.data}" style="width:95px;height:95px;object-fit:cover;border-radius:8px;cursor:pointer;border:1px solid rgba(255,255,255,.1)" onclick="App.viewImg('${id}',${i})">`).join('')}</div></div>`;

  if(files.length) html+=`<div class="view-sec"><div class="view-lbl">Файлы</div><div style="display:flex;flex-wrap:wrap;gap:7px">${files.map(f=>{
	if(f.type?.startsWith('video/')) return`<div style="width:95px;height:95px;border-radius:8px;overflow:hidden;cursor:pointer;position:relative;display:inline-block" onclick="openVideoViewer('${f.data}')"><video src="${f.data}#t=0.1" preload="metadata" muted playsinline style="width:100%;height:100%;object-fit:cover;pointer-events:none"></video><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.3);font-size:24px">▶</div></div>`;
    if(f.type?.startsWith('audio/')) return`<div style="width:100%"><div style="font-size:12px;color:var(--t3);margin-bottom:4px">🎙 ${esc(f.name)}</div><audio controls src="${f.data}" style="width:100%;height:36px"></audio></div>`;
    if(f.type?.includes('pdf')) return`<a href="${f.data}" target="_blank" class="file-action">📄${esc(f.name)}</a>`;
    return`<a href="${f.data}" download="${esc(f.name)}" class="file-action">📎${esc(f.name)} ⬇</a>`;
  }).join('')}</div></div>`;

  if(related.length) {
    const chips=related.map(rid=>{const rc=cards.find(x=>x.id===rid);if(!rc)return'';const rc_col=catColor(rc.category);return`<div onclick="closeView();setTimeout(()=>openView('${rid}'),200)" style="cursor:pointer;padding:4px 11px;border-radius:18px;font-size:13px;background:${hex2rgba(rc_col,.15)};border:1px solid ${hex2rgba(rc_col,.35)};color:${rc_col}">🔗${esc(rc.title)}</div>`;}).join('');
    if(chips) html+=`<div class="view-sec"><div class="view-lbl">Связанные</div><div style="display:flex;flex-wrap:wrap;gap:5px">${chips}</div></div>`;
  }
  if(typeof mcLkViewBlock==='function') html+=mcLkViewBlock(card); // «Связи»: темы и прямые связи (только личные кабинеты, app-links.js)

 document.getElementById('view-content').innerHTML=html;
// Сэндвич-градиент: шапка сверху перекрывает верх градиента, "хвост" торчит под шапкой
  const _vc = document.getElementById('view-content');
  const _head = _vc.firstElementChild;
  if(_head) {
    const _fade = document.createElement('div');
    _fade.id = 'view-fade';
    _vc.insertBefore(_fade, _head);              // перед шапкой в потоке, но шапка (z:10) ляжет сверху
    const _setFadeH = () => { _fade.style.setProperty('--head-h', _head.offsetHeight + 'px'); };
    setTimeout(_setFadeH, 450);                   // после анимации выезда листа
    const _sheet = _fade.closest('.sheet');
    if(_sheet) _sheet.addEventListener('scroll', _setFadeH, { passive: true });
  }
  document.getElementById('view-ov').classList.add('on');
  stkInitAll();
  setTimeout(()=>{ setupEntrySwipe(); stkInitAll(); }, 100);
  setTimeout(stkInitAll, 600);
}

function closeView() {
  if(window._backTo){ const _f = window._backTo; window._backTo = null; setTimeout(()=>{ try{ window[_f](); }catch(_){} }, 60); } // вернулись из карточки в окно, откуда её открыли
  document.getElementById('view-ov').classList.remove('on');
  window._openViewId = null;
  if((currentSpace?.type==='family'||currentSpace?.type==='group') && typeof updateMyPresenceCard==='function') updateMyPresenceCard(null, null);
  if(window._foreignCat){ cats = cats.filter(k=>k.name!==window._foreignCat); window._foreignCat=null; }
  if(window._foreignCardId){ const fid=window._foreignCardId; window._foreignCardId=null; cards=cards.filter(c=>c.id!==fid); }
  if(window._pinFromLobby){ window._pinFromLobby=false; if(typeof showSpaceSelector==='function'){ showSpaceSelector(); return; } }
  render();
}

async function toggleBall(cardId, val) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  if(val==='theirs'){ const who = await mcPrompt('У кого мяч?', card.ballWho||''); if(who===null) return; card.ballWho = who.trim(); } else { card.ballWho = ''; }
  card.ball = val;
  render(); openView(cardId);
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
}

function openImgDirect(src) {
  if(typeof openMediaViewer === 'function') { openMediaViewer([{ data: src, vid: false, name: '' }], 0); return; }
  imgScale = 1;
  const img = document.getElementById('viewer-img');
  img.src = src;
  img.style.transform = 'scale(1)';
  document.getElementById('img-viewer').style.display = 'flex';
}

async function resetCardChecks(cardId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  (card.entries||[]).forEach(e=>{ e.done=false; if(e.completions) e.completions.forEach(c=>c.done=false); });
  if(card.status==='done') card.status='in_progress';
  const dls=(card.entries||[]).filter(x=>x.deadline).map(x=>x.deadline).sort();
  card.deadline = dls[0]||null;
  render();
  if(document.getElementById('view-ov')?.classList.contains('on')) openView(cardId);
  try{await dbUpdate(card);}catch(e){toast('Ошибка',true);}
  toast('↺ Галочки сброшены');
}
function maybeOfferReset(cardId, justChecked) {
  const card = cards.find(c=>c.id===cardId); if(!card || !card.pinned || !justChecked) return;
  const allDone = (card.entries||[]).length>0 && (card.entries||[]).every(x=>x.done);
  if(allDone) setTimeout(async ()=>{ if(await mcAsk('Все записи отмечены. Сбросить галочки?', 'Сбросить', 'Не надо')) resetCardChecks(cardId); }, 120);
}
async function toggleEntryStar(cardId, entryId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const e = (card.entries||[]).find(x=>x.id===entryId); if(!e) return;
  e.inTasks = !e.inTasks;
  openView(cardId);
  try { await dbUpdate(card); } catch(err) { toast('Ошибка синхронизации', true); }
  if(typeof renderPersonalTasks === 'function') renderPersonalTasks();
  toast(e.inTasks ? '⭐ В списке задач' : 'Убрано из списка задач');
}
// Любое изменение в карточке: «Новая» → «В процессе»; «Готово» → «В процессе», если появилась невыполненная запись (только личные кабинеты)
function markInProgress(card) {
  if(!card) return false;
  if(currentSpace?.type==='family' || currentSpace?.type==='group') return false;
  const reopen = card.status==='done' && (card.entries||[]).some(x => x.text && !x.done);
  if(card.status !== 'new' && !reopen) return false;
  const old = card.status;
  card.status = 'in_progress';
  card.history = [...(card.history||[]), {date:nowStr(), text:`Статус: ${ST_LABELS[old]} → ${ST_LABELS.in_progress}`, type:'status'}];
  return true;
}
async function viewToggleEntry(cardId, entryId) {
  const card=cards.find(c=>c.id===cardId); if(!card)return;
  if(card.chatStatus === 'closed') { toast('🔒 Чат закрыт — только просмотр', true); return; } // этап 5, п. 7.4
  const e=(card.entries||[]).find(x=>x.id===entryId); if(!e)return;
  if(e.assigned_to && e.assigned_to !== 'all') {
    const myName = localStorage.getItem('mc_current_member')||'';
    if(myName.toLowerCase() !== e.assigned_to.toLowerCase()) {
      toast('Эта задача для ' + e.assigned_to, true); return;
    }
  }
  e.done=!e.done;
  const activeDls = (card.entries||[]).filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort();
  card.deadline = activeDls[0] || null; // не осталось записей со сроком — срок с обложки убираем
  if(!card.pinned && !(typeof mcIsChatCard==='function' && mcIsChatCard(card)) && (card.entries||[]).length>0&&(card.entries||[]).every(x=>x.done)){ // чат остаётся активным, пока не закроют
    card.status='done';
    card.history=[...(card.history||[]),{date:nowStr(),text:'Все записи выполнены → Готово',type:'status'}];
  } else markInProgress(card);
    { const _sh = document.querySelector('#view-ov .sheet'); const _st = _sh ? _sh.scrollTop : 0;
      render(); openView(cardId);
      setTimeout(()=>{ const s2 = document.querySelector('#view-ov .sheet'); if(s2) s2.scrollTop = _st; }, 60); }
    try{await dbUpdate(card);}catch(err){toast('Ошибка синхронизации',true);}
  if(typeof renderPersonalTasks === 'function') renderPersonalTasks();
  if(e.done && (currentSpace?.type==='family'||currentSpace?.type==='group') && typeof logEvent==='function') {
    logEvent(currentSpaceId, currentSpace?.name, 'task_done', `выполнил(а) «${e.text||card.title}»`, cardId);
  }
  maybeOfferReset(cardId, e.done);
}


// ─── QUICK ADD ENTRY ───────────────────────
let aeCardId = null, aeAtts = [], aeIsVoice = false, aeVoiceRec = null, aeWakeLock = null, aeStopResolve = null;
let aeStickerSessionId = null;

// Этап 6 (4.4): кому можно назначить задачу — в чате только его участникам, иначе всем участникам кабинета
function mcAssignPool(card) {
  const all = currentSpace?.members || [];
  if(!card || !Array.isArray(card.chatParticipants) || !card.chatParticipants.length) return all; // чат = непустой список участников
  const low = x => String(x || '').trim().toLowerCase();
  const part = card.chatParticipants.map(low);
  return all.filter(m => part.includes(low(m.name)) || (card.created_by && low(m.name) === low(card.created_by))); // этап 7, 3.3: создатель чата тоже получает галочку
}
function openAddEntry(cardId, sessionId = null, hideNote = false, groupId = null) {
  aeCardId = cardId;
  window._mcAeSess = 'ae:' + uid(); // окно «Уведомления выключены» — не больше одного раза за это окно
  aeStickerSessionId = sessionId;
  aeAtts = [];
  const card = cards.find(c => c.id === cardId);
  const title = card ? (card.title.length > 22 ? card.title.slice(0,20)+'…' : card.title) : '';
  document.getElementById('ae-card-title').textContent = '＋ Запись' + (title ? ' в «'+title+'»' : '');
  const noteEl = document.getElementById('ae-note');
  if(noteEl) { noteEl.value = ''; }
  if(noteEl) noteEl.style.display = (currentSpace?.type==='family' && !hideNote) ? 'block' : 'none';
  const noteLbl = noteEl?.previousElementSibling;
  if(noteLbl) noteLbl.style.display = (currentSpace?.type==='family' && !hideNote) ? 'block' : 'none';
  const listEl = document.getElementById('ae-entries-list');
  if(listEl) { listEl.innerHTML = ''; }
  document.getElementById('ae-att-prev').innerHTML = '';
  const dlEl = document.getElementById('ae-entry-deadline');
  if(dlEl) dlEl.value = card?.deadline||'';

  if(card) {
    const catSel = document.getElementById('ae-cat');
    catSel.innerHTML = cats.map(c=>`<option value="${esc(c.name)}"${c.name===card.category?' selected':''}>${esc(c.name)}</option>`).join('');
    document.getElementById('ae-status').value = card.status||'new';
    document.getElementById('ae-priority').value = card.priority||'normal';
    document.querySelectorAll('#ae-seg-ball .seg-btn').forEach(b=>b.classList.toggle('on', b.dataset.ball===(card.ball||'')));
  }

 const groupSel = document.getElementById('ae-group-select');
  if(groupSel) {
    if(card?.entryGroups?.length) {
      groupSel.style.display = 'block';
      groupSel.innerHTML = card.entryGroups.map(g=>`<option value="${g.id}">${esc(g.name)||'Без названия'}</option>`).join('') + `<option value="__new__">+ Новый раздел</option>`;
      groupSel.value = (groupId && card.entryGroups.some(g => g.id === groupId)) ? groupId : card.entryGroups[0].id;
    } else {
      groupSel.style.display = 'none';
    }
  }
  const newGroupInp = document.getElementById('ae-new-group-name');
  if(newGroupInp) { newGroupInp.style.display = 'none'; newGroupInp.value = ''; }

  document.getElementById('ae-extra').style.display = 'none';
  document.getElementById('ae-extra-arrow').textContent = '▼';
 document.getElementById('ae-ov').classList.add('on');
  aeAddEntryRow();                                   // авто-первая пустая строка записи
  setTimeout(() => { if(noteEl) noteEl.focus(); }, 300);
}

function aeToggleNewGroupInput() {
  const sel = document.getElementById('ae-group-select');
  const inp = document.getElementById('ae-new-group-name');
  if(!sel || !inp) return;
  inp.style.display = sel.value === '__new__' ? 'block' : 'none';
  if(sel.value === '__new__') setTimeout(()=>inp.focus(), 50);
}

function toggleAEExtra(btn) {
  const el = document.getElementById('ae-extra');
  const arrow = document.getElementById('ae-extra-arrow');
  const isOpen = el.style.display !== 'none';
  el.style.display = isOpen ? 'none' : 'flex';
  arrow.textContent = isOpen ? '▼' : '▲';
}

function closeAddEntry() {
  document.getElementById('ae-ov').classList.remove('on');
  if (aeIsVoice) stopAEVoice();
}

async function handleAEFiles(inp) {
  const files = Array.from(inp.files);
  inp.value = '';
  if(window.mcUpExpect) mcUpExpect(files.length);
  for(const f of files) {
    try {
      toast('⏳ Загрузка ' + f.name + '...');
      const att = await (window.uploadDeferred || uploadToStorage)(f);
      aeAtts.push(att);
      renderAEPrev();
    } catch(e) {
      toast('Ошибка загрузки: ' + e.message, true);
    }
  }
}

function renderAEPrev() {
  document.getElementById('ae-att-prev').innerHTML = aeAtts.map(a => {
    if (a.type?.startsWith('image/')) return `<div class="att-img"><img src="${a.data}" style="width:68px;height:68px;object-fit:cover;border-radius:7px"><button class="att-del" onclick="aeAtts=aeAtts.filter(x=>x.id!=='${a.id}');renderAEPrev()">✕</button></div>`;
    if (a.type?.startsWith('audio/')) return `<div class="att-file"><span style="color:var(--green)">🎙 ${esc(a.name)}</span></div>`;
    return `<div class="att-file">📎${esc(a.name.length>18?a.name.slice(0,16)+'…':a.name)}</div>`;
  }).join('');
}

function toggleAEVoice() {
  if (aeIsVoice) { stopAEVoice(); return; }
  navigator.mediaDevices.getUserMedia({audio:true}).then(stream => {
    const chunks = [];
    aeVoiceRec = new MediaRecorder(stream);
    aeVoiceRec.ondataavailable = e => chunks.push(e.data);
    aeVoiceRec.onstop = async () => {
  const blob = new Blob(chunks, {type:'audio/webm'});
  stream.getTracks().forEach(t => t.stop());
  try {
    const name = `Голос_${nowStr().replace(/[,:]/g,'-')}.webm`;
    const file = new File([blob], name, {type:'audio/webm'});
    const att = await (window.uploadDeferred || uploadToStorage)(file);
    aeAtts.push(att);
    renderAEPrev();
  } catch(e) {
    toast('Ошибка загрузки голоса: ' + e.message, true);
  }
  if(aeStopResolve) { aeStopResolve(); aeStopResolve = null; }
};
    aeVoiceRec.start(); aeIsVoice = true;
    if('wakeLock' in navigator) {
      navigator.wakeLock.request('screen').then(wl => { aeWakeLock = wl; }).catch(()=>{});
    }
    const btn = document.getElementById('ae-voice-btn');
    btn.classList.add('recording'); btn.innerHTML = '⏹';
  }).catch(() => toast('Нет доступа к микрофону', true));
}

function stopAEVoice() {
  if (aeVoiceRec && aeVoiceRec.state !== 'inactive') aeVoiceRec.stop();
  aeIsVoice = false;
  if (aeWakeLock) { aeWakeLock.release(); aeWakeLock = null; }
  const btn = document.getElementById('ae-voice-btn');
  btn.classList.remove('recording'); btn.innerHTML = '🎙';
}

function aeAddEntryRow() {
  const wrap = document.getElementById('ae-entries-list'); if(!wrap) return;
  const div = document.createElement('div');
  div.className = 'entry-row';
div.innerHTML = `<div class="entry-cb"></div>
    <div style="flex:1">
      <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;align-items:center">
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('bold')" title="Жирный" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px"><b>Ж</b></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('underline')" title="Подчеркнуть" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px"><u>Ч</u></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('fontSize','5')" title="Крупнее" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px">A↑</button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#e8c56a')" title="Жёлтый" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#e8c56a"></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#e86060')" title="Красный" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#e86060"></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#5bb87a')" title="Зелёный" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#5bb87a"></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#5b9ee8')" title="Синий" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#5b9ee8"></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#a07de8')" title="Фиолетовый" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#a07de8"></button>
        <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('removeFormat')" title="Убрать оформление" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t2);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px">⌫</button>
      </div>
      <div class="ae-entry-edit" contenteditable="true" dir="auto" style="background:transparent;border:none;border-bottom:1px solid var(--b1);color:var(--t1);font-size:14px;font-family:inherit;min-height:36px;line-height:1.6;width:100%;padding:4px 0;outline:none;overflow-wrap:break-word;word-break:break-word"></div>
      ${currentSpace?.type==='family'?`<div style="margin-top:6px">
  <div style="font-size:11px;color:rgba(var(--t2-rgb),.7);margin-bottom:4px">Назначить:</div>
  <div style="display:flex;flex-wrap:wrap;gap:4px">
    <button type="button" class="ae-assign-btn on" data-val="" onclick="aeToggleAssign(this,'',event)" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:var(--accent);color:#0f0f0f;cursor:pointer">👤 Никому</button>
    <button type="button" class="ae-assign-btn" data-val="all" onclick="aeToggleAssign(this,'all',event)" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:transparent;color:var(--t2);cursor:pointer">👥 Все</button>
    ${mcAssignPool(cards.find(c=>c.id===aeCardId)).map(m=>`<button type="button" class="ae-assign-btn" data-val="${esc(m.name)}" onclick="aeToggleAssign(this,'${esc(m.name)}',event)" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:transparent;color:var(--t2);cursor:pointer">${(typeof mcAvatar==='function'?mcAvatar({name:m.name,spaceId:currentSpaceId,size:15,style:'margin-right:4px'}):'')}${esc(aliasedName(m.name))}</button>`).join('')}
  </div>
</div>`:''}
    </div>
    <button onclick="this.closest('.entry-row').remove()" style="background:none;border:none;cursor:pointer;color:var(--t3);font-size:16px;padding:0 4px">✕</button>`;
  wrap.prepend(div);
  setTimeout(()=>{ const ta=div.querySelector('.ae-entry-edit'); if(ta){ta.focus();} },50);
}

async function saveAddEntry() {
  if (aeIsVoice) {
    await new Promise(resolve => { aeStopResolve = resolve; stopAEVoice(); });
  }

 const sessionNote = (document.getElementById('ae-note')?.value||'').trim();
  const entryRows = document.getElementById('ae-entries-list')?.querySelectorAll('.entry-row')||[];
  const entryTexts = [...entryRows].map(r=>sanitizeRich(r.querySelector('.ae-entry-edit')?.innerHTML||'')).filter(t=>stripTags(t).trim());
  if(!sessionNote && !entryTexts.length && !aeAtts.length) { toast('Введи заметку или добавь запись', true); return; }
  const card = cards.find(c => c.id === aeCardId); if (!card) return;

  // Раздел (если у карточки уже есть группировка записей)
  let targetGroupId = null;
  const groupSel = document.getElementById('ae-group-select');
  if(groupSel && groupSel.style.display !== 'none') {
    if(groupSel.value === '__new__') {
      const newName = (document.getElementById('ae-new-group-name')?.value||'').trim();
      targetGroupId = uid();
      card.entryGroups = [...(card.entryGroups||[]), {id: targetGroupId, name: newName}];
    } else {
      targetGroupId = groupSel.value;
    }
  }

  // Build session
  const sessionId = aeStickerSessionId || uid();
  const isNewSession = !aeStickerSessionId;
  const deadline = document.getElementById('ae-entry-deadline')?.value||null;
  const sessionEntries = [];
  const texts = entryTexts.length ? entryTexts : [''];
  texts.forEach((text, i) => {
  const entryRow = [...entryRows][i];
const onBtns = [...(entryRow?.querySelectorAll('.ae-assign-btn.on')||[])];
const onVals = onBtns.map(b=>b.dataset.val).filter(v=>v);
let assignedTo = null, completions = null;
if(onVals.includes('all')) {
  assignedTo = 'all';
  completions = mcAssignPool(cards.find(c=>c.id===aeCardId)).map(m=>({name:m.name, done:false})); // этап 6 (4.4): «всем» — участникам этого чата
} else if(onVals.length > 1) {
  assignedTo = 'all';
  completions = onVals.map(name=>({name, done:false}));
} else if(onVals.length === 1) {
  assignedTo = onVals[0];
  completions = null;
}
   sessionEntries.push({
      id: uid(), text: text, date: nowStr(), done: false, attachments: [],
      sessionId,
      sessionNote: (i === 0 && isNewSession) ? (sessionNote||null) : null,
      sessionAtts: (i === 0) ? [...aeAtts] : [],
      sessionCreator: isNewSession ? (localStorage.getItem('mc_current_member')||currentUser?.display_name||'') : (localStorage.getItem('mc_current_member')||currentUser?.display_name||''),
      assigned_to: assignedTo,
completions: completions,
      deadline,
           groupId: targetGroupId,
      inTasks: !!deadline && !(currentSpace?.type==='family' || currentSpace?.type==='group')
    });
  });
  // Общий кабинет: новая запись с файлами, что ещё грузятся, скрыта от других, пока не догрузятся все её файлы (см. app-pending.js)
  if((currentSpace?.type==='family' || currentSpace?.type==='group') && sessionEntries.some(e => (e.sessionAtts||[]).some(a => a && a.pending))) sessionEntries.forEach(e => { e.mcHold = true; });
  card.entries = [...sessionEntries, ...(card.entries||[])];
  card.deadline = ([...(card.entries||[])].filter(e=>!e.done&&e.deadline).map(e=>e.deadline).sort()[0])||null;

  // Save extra settings if expanded
  if(document.getElementById('ae-extra').style.display !== 'none') {
    card.category = document.getElementById('ae-cat').value;
    card.status = document.getElementById('ae-status').value;
    card.priority = document.getElementById('ae-priority').value;
    const ballBtn = document.querySelector('#ae-seg-ball .seg-btn.on');
    if(ballBtn) card.ball = ballBtn.dataset.ball;
  }

  if(card.status === 'new') card.status = 'in_progress';
  if(card.status === 'done' && sessionEntries.some(e => e.text && !e.done)) markInProgress(card);
  if(!card.pinned && !(typeof mcIsChatCard==='function' && mcIsChatCard(card)) && (card.entries||[]).filter(e=>e.text).length && (card.entries||[]).filter(e=>e.text).every(e=>e.done)) card.status='done';

   closeAddEntry();
  render();
  toast('✓ Сохранено');
  await dbUpdate(card);
  if(Array.isArray(card.chatParticipants) && (currentSpace?.type==='family'||currentSpace?.type==='group') && typeof notifyUsers === 'function' && !sessionEntries.some(e => e.mcHold)) { // запись с файлами в пути: пуш уйдёт, когда всё загрузится
    const senderName = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
    const preview = (sessionEntries[0]?.text || sessionNote || '📎 Вложение').slice(0,60);
    const _plain = sessionEntries.some(e => !e.assigned_to);
    const _names = _plain ? null : [...new Set(sessionEntries.flatMap(e => e.assigned_to === 'all' ? (e.completions||[]).map(c => c.name) : [e.assigned_to]))];
    const recipientIds = chatRecipientIds(card, _names);
    if(recipientIds.length) await notifyUsers(recipientIds, '💬 ' + card.title, `{{name}}: ${preview}`, currentUser?.id, senderName, `https://vales-chayv.github.io/check-list/?openSpace=${currentSpaceId}&openCard=${card.id}`);
  }
  setTimeout(() => openView(aeCardId), 300);
}

async function deleteCardById(id) {
  const _gone = cards.find(c => c.id === id);
  cards = cards.filter(c => c.id !== id);
  render(); toast('Карточка удалена');
  await dbDelete(id, _gone);
}

// Ball segment in ae panel
document.getElementById('ae-seg-ball').addEventListener('click', e => {
  const btn = e.target.closest('.seg-btn'); if(!btn) return;
  document.querySelectorAll('#ae-seg-ball .seg-btn').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
});
// ── Стикер: загнутый угол, нижний лист с вложениями, раскрытие ──
function stkRgb(hex) { const n = parseInt(String(hex).replace('#',''), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function stkPlural(n, one, few, many) { return (n%10===1 && n%100!==11) ? one : (n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20)) ? few : many; }
function stkApply(id, x, anim) {
  const g = s => document.getElementById(id + s);
  const w = g(''), f = g('_f'); if(!w || !f) return;
  const F = f.offsetHeight; if(!F) return;
  const b = g('_b'), fl = g('_fl'), ch = g('_ch'), lbl = g('_lbl'), fi = g('_fi'), gr = g('_gr'), th = g('_th'), hit = g('_hit'), mo = g('_mo');
  const n = parseInt(b.dataset.n || 0), shown = Math.min(n, 4);
  const cl = (v, a, c) => Math.max(a, Math.min(c, v));
  const CUT = 46, X1 = 66, X3 = 70;
  const W = w.clientWidth - 8;
  const tw = (W - 56 - 6) / 2, bh = Math.min(112, Math.round(tw * 0.75));
  const fiH = fi.offsetHeight, gridH = n ? 2 * bh + 6 : 0;
  const Hs = Math.max(F, 18 + gridH + (fiH ? (n ? 8 : 0) + fiH : 0) + 16);
  const X2 = Math.max(20, Hs - 76), XM = X1 + X2 + X3;
  if(x === undefined || x === null || isNaN(x)) x = parseFloat(w.dataset.x || 0);
  x = cl(x, 0, XM);
  w.dataset.x = x; w.dataset.x1 = X1; w.dataset.x2 = X2; w.dataset.xm = XM;
  const p = cl(x / X1, 0, 1), y2 = cl(x - X1, 0, X2), r = cl(x - X1 - X2, 0, X3);
  const t = y2 / X2, k = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const Bo = F + 10 + X1 * p + y2, top = Bo - Hs - r, hh = Hs + r;
  const all = [b, fl, th, lbl, fi, gr, mo, g('_t0'), g('_t1'), g('_t2'), g('_t3')];
  const tr = anim ? 'all .24s ease' : 'none';
  all.forEach(e => { if(e) e.style.transition = tr; });
  w.style.transition = anim ? 'padding-bottom .24s ease' : 'none';
  const cut = Math.round(CUT * (1 - p));
  f.style.clipPath = `polygon(0 0,100% 0,100% 100%,${cut}px 100%,0 calc(100% - ${cut}px))`;
  fl.style.width = cut + 'px'; fl.style.height = cut + 'px'; fl.style.top = (F - cut) + 'px'; fl.style.opacity = cut < 4 ? 0 : 1;
  ch.style.top = (F - 26) + 'px'; ch.style.opacity = (p > 0.6 && y2 < 5) ? 1 : 0;
  hit.style.top = (F - 52) + 'px'; hit.style.display = y2 < 5 ? 'block' : 'none';
  // нижний лист: тот же размер, что и верхний, едет жёстко; наклон исчезает по мере разгибания уголка
  b.style.top = top + 'px'; b.style.height = hh + 'px';
  b.style.transform = `rotate(${(-2.2 * (1 - p)).toFixed(2)}deg)`;
  b.style.zIndex = r > 0 ? 4 : 1;
  b.style.boxShadow = r > 0 ? '0 -3px 8px rgba(0,0,0,.28)' : 'none';
  b.style.borderRadius = r > 0 ? '5px 5px 4px 4px' : '0 0 4px 4px';
  const clipTop = Math.max(0, 10 - top);
  b.style.clipPath = clipTop > 0 ? `inset(${clipTop}px 0 0 0)` : 'none';
  // миниатюры → крупные плитки (морфинг: позиция и размер)
  const rowOp = cl((p - 0.55) / 0.45, 0, 1), rowY = hh - 14 - 34;
  const expanded = x >= X1 + X2 - 2;
  for(let i = 0; i < shown; i++) {
    const el = g('_t' + i); if(!el) continue;
    const sx = 34 + i * 39, sy = rowY, sw = 34, sh = 34;
    const ex = 30 + (i % 2) * (tw + 6), ey = 18 + r / 2 + Math.floor(i / 2) * (bh + 6), ew = tw, eh = bh;
    el.style.left = (sx + (ex - sx) * k) + 'px'; el.style.top = (sy + (ey - sy) * k) + 'px';
    el.style.width = (sw + (ew - sw) * k) + 'px'; el.style.height = (sh + (eh - sh) * k) + 'px';
    el.style.borderRadius = (5 + 3 * k) + 'px';
    el.style.setProperty('--stkf', (11 + 9 * k) + 'px');
    el.style.opacity = rowOp; el.style.pointerEvents = expanded ? 'auto' : 'none';
  }
  if(mo) mo.style.opacity = 1 - k;
  lbl.style.left = (34 + shown * 39 + (shown ? 6 : 0)) + 'px'; lbl.style.top = rowY + 'px';
  lbl.style.opacity = rowOp * (1 - Math.min(1, t * 2.2));
  fi.style.top = (18 + r / 2 + gridH + (n ? 8 : 0)) + 'px'; fi.style.opacity = cl((k - 0.55) / 0.35, 0, 1);
  fi.style.pointerEvents = expanded ? 'auto' : 'none';
  gr.style.opacity = r > 0 ? 1 : 0;
  const vt = r > 0 ? F - r : Math.max(top, F);
  th.style.top = vt + 'px'; th.style.height = Math.max(0, Bo - vt) + 'px'; th.style.display = p > 0.9 ? 'block' : 'none';
  w.style.paddingBottom = (Bo - F + 8) + 'px';
}
// этап 5, п. 5.6: в раскрытом лотке стикера (3+ фото) плитки закрыты слоем, который тянет лоток, — фото нельзя было вынести.
// На ПК с мышью: пока курсор над плиткой, слой пропускает мышь к фото (перетаскивание на рабочий стол и ⠿ работают как в карточке).
(function(){
  if(window._stkThPass) return; window._stkThPass = true;
  let off = null;
  const restore = () => { if(off) { off.style.pointerEvents = ''; off = null; } };
  document.addEventListener('pointermove', e => {
    if(e.pointerType !== 'mouse' || e.buttons) return;
    const th = e.target.closest && e.target.closest('[data-stk-th]');
    if(th) {
      const b = document.getElementById(th.dataset.stkTh + '_b');
      const under = b && document.elementsFromPoint(e.clientX, e.clientY).find(x => x !== th && b.contains(x) && x.closest('[data-dl]'));
      if(under) { th.style.pointerEvents = 'none'; off = th; }
      return;
    }
    if(off) { const b = document.getElementById(off.dataset.stkTh + '_b'); if(!(b && b.contains(e.target) && e.target.closest('[data-dl]'))) restore(); }
  }, true);
  document.addEventListener('dragend', restore, true);
})();
// ставим стикеры в исходное положение (угол загнут) и пересчитываем размеры, когда лист уже показан
function stkInitAll() {
  document.querySelectorAll('[data-stk-hit]').forEach(h => {
    const id = h.dataset.stkHit, w = document.getElementById(id);
    if(!w) return;
    stkApply(id, parseFloat(w.dataset.x || 0), false);
  });
}
window.addEventListener('resize', () => { try { stkInitAll(); } catch(e) {} });
(function(){
  if(window._stkDragInit2) return; window._stkDragInit2 = true;
  let d = null;
  const geo = id => { const w = document.getElementById(id); const D = w?.dataset || {}; return { w, x: parseFloat(D.x || 0), X1: parseFloat(D.x1 || 66), X2: parseFloat(D.x2 || 100), XM: parseFloat(D.xm || 236) }; };
  const snap = (id, G) => {
    const pts = [0, G.X1, G.X1 + G.X2, G.XM]; let best = pts[0];
    pts.forEach(v => { if(Math.abs(v - G.x) < Math.abs(best - G.x)) best = v; });
    stkApply(id, best, true);
  };
  document.addEventListener('pointerdown', e => {
    const hit = e.target.closest && e.target.closest('[data-stk-hit]');
    const th = !hit && e.target.closest && e.target.closest('[data-stk-th]');
    const el = hit || th; if(!el) return;
    const id = hit ? hit.dataset.stkHit : th.dataset.stkTh;
    const G = geo(id); if(!G.w) return;
    d = { id, kind: hit ? 'corner' : 'tray', y0: e.clientY, x0: G.x, m: 0, pid: e.pointerId, el };
    try { el.setPointerCapture(e.pointerId); } catch(_) {}
  });
  document.addEventListener('pointermove', e => {
    if(!d || e.pointerId !== d.pid) return;
    const dy = e.clientY - d.y0;
    d.m = Math.max(d.m, Math.abs(dy));
    if(d.m < 6) return;
    stkApply(d.id, d.x0 + dy, false);
  });
  const end = e => {
    if(!d || e.pointerId !== d.pid) return;
    const x = d; d = null;
    const G = geo(x.id);
    if(x.m >= 6) { snap(x.id, G); return; }
    if(x.kind === 'corner') { stkApply(x.id, G.x > G.X1 / 2 ? 0 : G.X1, true); return; }
    if(G.x >= G.X1 + G.X2 * 0.9) {
      // нажатие по раскрытому листу: передаём его плитке или файлу под пальцем, иначе сворачиваем
      x.el.style.display = 'none';
      const t = document.elementFromPoint(e.clientX, e.clientY);
      x.el.style.display = 'block';
      const hitEl = t && t.closest && t.closest('[onclick], a');
      if(hitEl && G.w.contains(hitEl)) hitEl.click(); else stkApply(x.id, G.X1, true);
    } else stkApply(x.id, G.X1 + G.X2, true);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
})();


// ── Медиа в записях: мозаика (чат), полоса в лотке, стопка (личные кабинеты) ──
window._mediaGroups = window._mediaGroups || {};
function attStackToggle(id) {
  const l = document.getElementById(id + '_l'), c = document.getElementById(id + '_c');
  if(!l) return;
  const open = l.style.display === 'none';
  l.style.display = open ? 'block' : 'none';
  if(c) c.textContent = open ? '⌃' : '⌄';
}
// Полоска файлов/записей под медиа: до двух — строками, три и больше — стопкой
function attStripHTML(items, kind, gid) {
  if(!items.length) return '';
  const rowHTML = a => kind === 'audio'
    ? `<div style="margin-top:5px"><audio controls src="${a.data}" style="width:100%;height:34px"></audio></div>`
    : `<div style="margin-top:5px"><a href="${a.data}" download="${esc(a.name)}" class="file-action" style="margin:0;max-width:100%;box-sizing:border-box"><span>📎</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.name)}</span></a></div>`;
  if(items.length <= 2) return items.map(rowHTML).join('');
  const n = items.length, w = kind === 'audio'
    ? ((n%10===1&&n%100!==11) ? 'запись' : (n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)) ? 'записи' : 'записей')
    : ((n%10===1&&n%100!==11) ? 'файл' : (n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)) ? 'файла' : 'файлов');
  const sid = 'as_' + gid + '_' + kind;
  return `<div style="margin-top:6px"><div onclick="attStackToggle('${sid}')" style="position:relative;cursor:pointer"><div style="position:absolute;inset:0;background:var(--s2);border:1px solid var(--b1);border-radius:8px;transform:rotate(-2deg)"></div><div style="position:relative;background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:8px 12px;font-size:13px;color:var(--t1)">${kind==='audio'?'🎤':'📄'} ${n} ${w} <span id="${sid}_c">⌄</span></div></div><div id="${sid}_l" style="display:none">${items.map(rowHTML).join('')}</div></div>`;
}
function mediaTilesOf(atts) {
  return (atts||[]).filter(a => a.type && (a.type.startsWith('image/') || a.type.startsWith('video/')))
    .map(a => ({data: a.data, vid: a.type.startsWith('video/'), name: a.name || ''}));
}
function mediaCountLabel(tiles) {
  const v = tiles.filter(t => t.vid).length, p = tiles.length - v;
  return [p ? p + ' фото' : '', v ? v + ' видео' : ''].filter(Boolean).join(' · ');
}
// ручка «⠿» для перетаскивания файла на рабочий стол (только мышь, при наведении)
function mcGripHTML(t) {
  if(!t || !/^https?:/i.test(String(t.data || ''))) return '';
  return `<span class="mc-grip" draggable="true" data-dl="${esc(t.data)}" data-nm="${esc(t.name || (t.vid ? 'video' : 'photo'))}" onclick="event.stopPropagation()" title="Перетащить на рабочий стол">⠿</span>`;
}
function mediaTileHTML(t, gid, i, extra, more) {
  const click = more ? `openMediaGroup('${gid}')` : `mediaOpen('${gid}',${i})`;
  const inner = t.vid
    ? `<video src="${t.data}#t=0.1" preload="metadata" muted playsinline style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none"></video><span style="position:absolute;left:5px;bottom:4px;font-size:10px;color:#fff;background:rgba(0,0,0,.55);border-radius:9px;padding:0 5px">▶</span>`
    : `<img src="${t.data}" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">`;
  return `<div data-dl="${esc(t.data || '')}" data-nm="${esc(t.name || (t.vid ? 'video' : 'photo'))}" onclick="event.stopPropagation();${click}" style="position:relative;border-radius:7px;overflow:hidden;cursor:pointer;background:#333;min-height:0;${extra||''}">${inner}${more ? '' : mcGripHTML(t)}${more ? `<div style="position:absolute;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:600;color:#fff">+${more}</div>` : ''}</div>`;
}
// Мозаика А: 1, 2, 3, 4 или 4 окна + «+N»
function mediaMosaicHTML(tiles, gid) {
  window._mediaGroups[gid] = tiles;
  const n = tiles.length, T = (i, ex, more) => mediaTileHTML(tiles[i], gid, i, ex, more);
  if(n === 1) return `<div style="display:grid;grid-template-columns:1fr;height:min(260px,62vw);gap:3px">${T(0)}</div>`;
  if(n === 2) return `<div style="display:grid;grid-template-columns:1fr 1fr;height:min(160px,40vw);gap:3px">${T(0)}${T(1)}</div>`;
  if(n === 3) return `<div style="display:grid;grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr;height:min(180px,46vw);gap:3px">${T(0,'grid-row:span 2')}${T(1)}${T(2)}</div>`;
  if(n === 4) return `<div style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;height:min(200px,52vw);gap:3px">${T(0)}${T(1)}${T(2)}${T(3)}</div>`;
  return `<div style="display:grid;grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr 1fr;height:min(200px,52vw);gap:3px">${T(0,'grid-row:span 3')}${T(1)}${T(2)}${T(3,'',n-3)}</div>`;
}
// Полоса В: до 4 плиток в ряд
function mediaStripHTML(tiles, gid) {
  window._mediaGroups[gid] = tiles;
  const n = tiles.length, show = Math.min(n, 4);
  return `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px">${tiles.slice(0, show).map((t, i) => mediaTileHTML(t, gid, i, 'aspect-ratio:1', (n > 4 && i === 3) ? n - 3 : 0)).join('')}</div>`;
}
// Стопка Г (личные кабинеты)
function mediaStackHTML(tiles, gid) {
  window._mediaGroups[gid] = tiles;
  const n = tiles.length, t0 = tiles[0], t1 = tiles[1];
  const face = t => t.vid
    ? `<video src="${t.data}#t=0.1" preload="metadata" muted playsinline style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none"></video>`
    : `<img src="${t.data}" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">`;
  if(n === 2) { // ровно два файла — рядом, каждый раскрывается так же, как первое фото стопки
    return `<div style="margin-top:8px">
      <div style="display:flex;gap:8px;align-items:flex-start">
        ${[t0, t1].map((t, i) => `<div data-reveal="${gid}" data-idx="${i}" data-pair="1" style="position:relative;flex:1;min-width:0;height:100px;border-radius:8px;overflow:hidden;cursor:pointer;touch-action:pan-y">${face(t)}${mcGripHTML(t)}</div>`).join('')}
      </div>
      <div style="font-size:11px;color:var(--t3);margin-top:4px">${mediaCountLabel(tiles)}</div>
    </div>`;
  }
  return `<div style="margin-top:8px">
    <div style="display:flex;gap:8px;align-items:flex-start">
      <div data-reveal="${gid}" data-idx="0" style="position:relative;width:60%;height:100px;border-radius:8px;overflow:hidden;cursor:pointer;touch-action:pan-y">${face(t0)}${mcGripHTML(t0)}</div>
      <div onclick="openMediaGroup('${gid}')" style="position:relative;flex:1;height:100px;cursor:pointer">
        <div style="position:absolute;left:12px;top:0;right:0;bottom:12px;border-radius:8px;background:rgba(255,255,255,.10)"></div>
        <div style="position:absolute;left:6px;top:6px;right:6px;bottom:6px;border-radius:8px;background:rgba(255,255,255,.18)"></div>
        <div style="position:absolute;left:0;top:12px;right:12px;bottom:0;border-radius:8px;overflow:hidden">${face(t1)}<div style="position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:6px"><span style="background:rgba(0,0,0,.65);color:#fff;border-radius:10px;padding:1px 8px;font-size:12px">+${n - 1}</span></div></div>
      </div>
    </div>
    <div style="font-size:11px;color:var(--t3);margin-top:4px">${mediaCountLabel(tiles)}</div>
  </div>`;
}
// Фото стопки: потянуть вниз — показывается целиком; нажатие открывает его.
// Палец (телефон): сначала лента листается как обычно; раскрытие включается, только если фото чуть придержать (~0,25 с), потом потянуть.
// Мышь (ПК): тянуть сразу.
(function(){
  if(window._revealInit) return; window._revealInit = true;
  const HOLD = 250, SLOP = 8;
  let r = null;
  const mk = (el, y, pid, keepDrag) => {
    const img = el.querySelector('img'); if(img && !keepDrag) img.draggable = false; // мышь: фото можно вынести на рабочий стол
    let target = 0;
    if(img && img.naturalWidth) target = Math.min(Math.round(el.offsetWidth * img.naturalHeight / img.naturalWidth), Math.round(window.innerHeight * 0.6));
    const peers = [];
    if(el.dataset.pair) { // два фото: раскрываются вместе
      document.querySelectorAll('[data-reveal][data-pair]').forEach(p => {
        if(p === el || p.dataset.reveal !== el.dataset.reveal || !p.parentNode || p.parentNode !== el.parentNode) return;
        const pi = p.querySelector('img'); let pt = 0;
        if(pi && pi.naturalWidth) pt = Math.min(Math.round(p.offsetWidth * pi.naturalHeight / pi.naturalWidth), Math.round(window.innerHeight * 0.6));
        peers.push({ el: p, h0: p.offsetHeight, target: pt });
      });
    }
    return { el, peers, gid: el.dataset.reveal, idx: parseInt(el.dataset.idx || '0', 10), y0: y, h0: el.offsetHeight, min: 100, target, moved: 0, h: el.offsetHeight, pid, armed: false, timer: null };
  };
  const drag = (x, y) => {
    const dy = y - x.y0;
    x.moved = Math.max(x.moved, Math.abs(dy));
    if(x.moved < 6 || x.target <= x.min + 4) return;
    x.el.style.transition = 'none';
    x.h = Math.max(x.min, Math.min(x.h0 + dy, x.target));
    x.el.style.height = x.h + 'px';
    x.peers.forEach(p => { if(p.target <= x.min + 4) return; p.el.style.transition = 'none'; p.el.style.height = Math.max(x.min, Math.min(p.h0 + dy, p.target)) + 'px'; });
  };
  const finish = x => {
    if(x.moved < 6) { mediaOpen(x.gid, x.idx); return; }
    if(x.target <= x.min + 4) return;
    x.el.style.transition = 'height .2s ease';
    const open = x.h > x.min + (x.target - x.min) * 0.35;
    x.el.style.height = (open ? x.target : x.min) + 'px';
    x.peers.forEach(p => { if(p.target <= x.min + 4) return; p.el.style.transition = 'height .2s ease'; p.el.style.height = (open ? p.target : x.min) + 'px'; });
  };
  // мышь
  document.addEventListener('pointerdown', e => {
    if(e.pointerType === 'touch') return;
    if(e.target.closest && e.target.closest('.mc-grip')) return;
    const el = e.target.closest && e.target.closest('[data-reveal]'); if(!el) return;
    r = mk(el, e.clientY, e.pointerId, true); r.armed = true; r.x0 = e.clientX; r.lx = e.clientX; r.ly = e.clientY;
    // без захвата мыши: иначе Chrome не даст вынести фото на рабочий стол (движение и так ловим на всём документе)
  });
  document.addEventListener('pointermove', e => { if(r && r.pid === e.pointerId && e.pointerType !== 'touch') { r.lx = e.clientX; r.ly = e.clientY; drag(r, e.clientY); } });
  // Вариант 1 (тест-драйв 4, п. 4.7): вверх/вниз — раскрытие фото, в сторону — перенос на рабочий стол
  document.addEventListener('dragstart', e => {
    if(!r || !r.el.contains(e.target)) return;
    const x = (e.clientX || r.lx) - r.x0, y = (e.clientY || r.ly) - r.y0;
    if(Math.abs(y) >= Math.abs(x)) { e.preventDefault(); return; } // раскрытие продолжается
    r = null; // переносим файл; раскрытие отменяем (высота ещё не менялась — движение было в сторону)
  }, true);
  const pend = e => { if(!r || r.pid !== e.pointerId || e.pointerType === 'touch') return; const x = r; r = null; if(e.type === 'pointercancel' && x.moved < 6) return; finish(x); };
  document.addEventListener('pointerup', pend);
  document.addEventListener('pointercancel', pend);
  // палец
  let t = null;
  document.addEventListener('touchstart', e => {
    const el = e.target.closest && e.target.closest('[data-reveal]'); if(!el || e.touches.length !== 1) { t = null; return; }
    t = mk(el, e.touches[0].clientY, 0); t.x0 = e.touches[0].clientX; t.scrolled = false;
    t.timer = setTimeout(() => { if(t && !t.scrolled) { t.armed = true; t.el.style.outline = '2px solid var(--accent)'; try { navigator.vibrate && navigator.vibrate(12); } catch(_) {} } }, HOLD);
  }, {passive: true});
  document.addEventListener('touchmove', e => {
    if(!t) return;
    const y = e.touches[0].clientY, x = e.touches[0].clientX;
    if(!t.armed) { // ещё не «зацепили» — это обычная прокрутка ленты
      if(Math.abs(y - t.y0) > SLOP || Math.abs(x - t.x0) > SLOP) { t.scrolled = true; clearTimeout(t.timer); t = null; }
      return;
    }
    if(e.cancelable) e.preventDefault();
    drag(t, y);
  }, {passive: false});
  const tend = () => {
    if(!t) return; const x = t; t = null; clearTimeout(x.timer);
    x.el.style.outline = '';
    if(x.scrolled) return;
    finish(x);
  };
  document.addEventListener('touchend', tend, {passive: true});
  document.addEventListener('touchcancel', () => { if(t) { clearTimeout(t.timer); t.el.style.outline = ''; t = null; } }, {passive: true});
})();
function mediaOpen(gid, i) {
  const tiles = window._mediaGroups[gid] || []; if(!tiles[i]) return;
  openMediaViewer(tiles, i);
}
// ── Просмотр фото/видео: листание (виден край соседних), масштаб, перемещение ──
(function(){
  if(window.openMediaViewer) return;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let S = null;

  function setZ(sl, animate) {
    const m = sl.media;
    m.style.transition = animate ? 'transform .22s ease' : 'none';
    m.style.transform = `translate(${sl.tx}px,${sl.ty}px) scale(${sl.s})`;
    sl.el.style.overflow = sl.s > 1.001 ? 'visible' : 'hidden';
    sl.el.style.zIndex = sl.s > 1.001 ? '5' : '1';
  }
  function resetZ(sl, animate) { sl.s = 1; sl.tx = 0; sl.ty = 0; setZ(sl, animate); }
  function clampPan(sl) {
    const nw = sl.media.naturalWidth || S.slideW, nh = sl.media.naturalHeight || S.H;
    const fit = Math.min(S.slideW / nw, S.H / nh);
    const dw = nw * fit * sl.s, dh = nh * fit * sl.s;
    const mx = Math.max(0, (dw - S.W) / 2), my = Math.max(0, (dh - S.H) / 2);
    sl.tx = clamp(sl.tx, -mx, mx); sl.ty = clamp(sl.ty, -my, my);
  }
  function baseX() { return (S.W - S.slideW) / 2 - S.i * S.stride; }
  function layout(animate) {
    if(!S) return;
    S.track.style.transition = animate ? 'transform .26s cubic-bezier(.2,.8,.2,1)' : 'none';
    S.track.style.transform = `translate(${baseX()}px,0)`;
    S.ov.style.background = '#000';
  }
  function measure() {
    S.W = S.ov.clientWidth; S.H = S.ov.clientHeight;
    const many = S.slides.length > 1;
    S.slideW = many ? S.W * 0.84 : S.W;
    S.stride = S.slideW + (many ? S.W * 0.02 : 0);
    S.slides.forEach(sl => { sl.el.style.width = S.slideW + 'px'; sl.el.style.marginRight = (S.stride - S.slideW) + 'px'; });
  }
  function head() {
    S.cnt.textContent = S.slides.length > 1 ? (S.i + 1) + ' / ' + S.slides.length : '';
    S.prev.style.visibility = S.i > 0 ? '' : 'hidden';
    S.next.style.visibility = S.i < S.slides.length - 1 ? '' : 'hidden';
    // кнопки редактора: только для фото
    const t = S.slides[S.i] && S.slides[S.i].tile, ed = S.ov.querySelector('#mv-ed'), rs = S.ov.querySelector('#mv-rs');
    if(ed) ed.style.display = (t && !t.vid && window.mcPhotoEdit) ? '' : 'none';
    if(rs) { rs.style.display = 'none'; if(t && !t.vid && window.mcPhotoIsEdited) mcPhotoIsEdited(t.data).then(x => { if(S && S.slides[S.i] && S.slides[S.i].tile === t) rs.style.display = x ? '' : 'none'; }); }
  }
  function go(i, animate) {
    i = clamp(i, 0, S.slides.length - 1);
    if(i !== S.i) {
      resetZ(S.slides[S.i], false);
      S.slides.forEach((sl, k) => { if(k !== i && sl.tile.vid) { try { sl.media.pause(); } catch(_) {} } });
      S.i = i;
    }
    head(); layout(animate !== false);
    // этап 5, п. 3.5: в чате видео запускается сразу, без лишних нажатий
    const _cur = S.slides[S.i];
    if(_cur && _cur.tile.vid && _cur.media.paused && mvInChat()) toggleVideo(_cur);
  }
  function mvInChat() { const v = document.getElementById('view-ov'); return !!(v && v.classList.contains('on') && v.classList.contains('chat-sheet')); }
  function toggleVideo(sl) {
    const v = sl.media;
    // кнопки плеера показываем, когда видео уже пошло: иначе то же нажатие доходит до плеера и сразу ставит паузу (было: 3 нажатия)
    if(!v.controls && !v._mcCtl) { v._mcCtl = true; v.addEventListener('playing', () => { v.controls = true; }, { once: true }); }
    if(v.paused) { const p = v.play(); if(p && p.catch) p.catch(() => { v.muted = true; v.play().catch(() => {}); }); } else v.pause();
  }
  function zoomAt(sl, x, y, s) {
    const px = x - S.W / 2, py = y - S.H / 2;
    sl.s = s; sl.tx = px * (1 - s); sl.ty = py * (1 - s);
    clampPan(sl); setZ(sl, true);
  }
  function tap(e) {
    const sl = S.slides[S.i];
    const left = (S.W - S.slideW) / 2, right = left + S.slideW;
    if(S.slides.length > 1 && e.clientX < left) { go(S.i - 1); return; }
    if(S.slides.length > 1 && e.clientX > right) { go(S.i + 1); return; }
    if(sl.tile.vid) { if(!sl.media.controls) toggleVideo(sl); return; } // кнопки плеера уже видны — паузу и запуск делает сам плеер
    const now = Date.now(), lt = S.lastTap;
    if(lt && now - lt.t < 330 && Math.hypot(lt.x - e.clientX, lt.y - e.clientY) < 40) {
      S.lastTap = null;
      if(sl.s > 1.02) resetZ(sl, true); else zoomAt(sl, e.clientX, e.clientY, 2.5);
    } else S.lastTap = { t: now, x: e.clientX, y: e.clientY };
  }

  window.openMediaViewer = function(tiles, start) {
    tiles = (tiles || []).filter(Boolean); if(!tiles.length) return;
    window.closeMediaViewer(true);
    const ov = document.createElement('div');
    ov.id = 'mv-ov';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2100;background:#000;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none';
    ov.innerHTML = `<div id="mv-track" style="position:absolute;left:0;top:0;bottom:0;display:flex;will-change:transform"></div>
      <div style="position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;padding:10px 14px;pointer-events:none;z-index:20;background:linear-gradient(rgba(0,0,0,.55),transparent)">
        <span id="mv-cnt" style="color:#fff;font:600 14px system-ui,sans-serif"></span>
        <span style="display:flex;gap:8px;align-items:center;pointer-events:auto">
          <button data-mvbtn id="mv-rs" style="display:none;background:rgba(255,255,255,.14);border:none;color:#fff;height:36px;border-radius:18px;padding:0 12px;font-size:13px;cursor:pointer">↩ Оригинал</button>
          <button data-mvbtn id="mv-ed" style="display:none;background:rgba(255,255,255,.14);border:none;color:#fff;height:36px;border-radius:18px;padding:0 12px;font-size:13px;cursor:pointer">✎ Править</button>
          <button data-mvbtn onclick="closeMediaViewer()" style="background:rgba(255,255,255,.14);border:none;color:#fff;width:36px;height:36px;border-radius:50%;font-size:17px;cursor:pointer">✕</button>
        </span>
      </div>
      <button data-mvbtn id="mv-prev" class="mv-arrow" style="left:10px">‹</button>
      <button data-mvbtn id="mv-next" class="mv-arrow" style="right:10px">›</button>
      <style>.mv-arrow{display:none;position:absolute;top:50%;transform:translateY(-50%);z-index:20;background:rgba(255,255,255,.14);border:none;color:#fff;width:44px;height:44px;border-radius:50%;font-size:26px;cursor:pointer}@media (hover:hover){.mv-arrow{display:block}}</style>`;
    document.body.appendChild(ov);
    S = { ov, track: ov.querySelector('#mv-track'), cnt: ov.querySelector('#mv-cnt'), prev: ov.querySelector('#mv-prev'), next: ov.querySelector('#mv-next'), slides: [], i: clamp(start || 0, 0, tiles.length - 1), ptrs: new Map(), g: null, lastTap: null };
    tiles.forEach(t => {
      const el = document.createElement('div');
      el.style.cssText = 'flex:0 0 auto;height:100%;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center';
      let media;
      if(t.vid) {
        media = document.createElement('video');
        media.preload = 'metadata'; media.playsInline = true; media.src = t.data + '#t=0.1';
      } else { media = document.createElement('img'); media.src = t.data; media.draggable = false; }
      media.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;transform-origin:50% 50%;pointer-events:' + (t.vid ? 'auto' : 'none');
      el.appendChild(media);
      const sl = { el, media, tile: t, s: 1, tx: 0, ty: 0 };
      if(t.vid) {
        const pl = document.createElement('div');
        pl.textContent = '▶';
        pl.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:64px;height:64px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;font-size:28px;display:flex;align-items:center;justify-content:center;pointer-events:none';
        el.appendChild(pl);
        media.addEventListener('play', () => { pl.style.display = 'none'; });
        media.addEventListener('pause', () => { pl.style.display = 'flex'; });
        media.addEventListener('ended', () => { pl.style.display = 'flex'; });
      }
      S.slides.push(sl); S.track.appendChild(el);
    });
    measure(); go(S.i, false);
    S.prev.onclick = () => go(S.i - 1); S.next.onclick = () => go(S.i + 1);
    S.ov.querySelector('#mv-ed').onclick = () => { const t = S.slides[S.i].tile; mcPhotoEdit(t.data, { name: t.name, onSaved: () => window.closeMediaViewer(true) }); };
    S.ov.querySelector('#mv-rs').onclick = async () => { const t = S.slides[S.i].tile; if(await mcAsk('Вернуть оригинал фото? Исправленная версия будет заменена.', 'Вернуть оригинал', 'Отмена')) { await mcPhotoRestore(t.data); window.closeMediaViewer(true); } };

    ov.addEventListener('pointerdown', e => {
      if(e.target.closest('[data-mvbtn]')) return;
      const sl = S.slides[S.i];
      if(sl.tile.vid && sl.media.controls && e.target === sl.media) { // низ ролика — родные кнопки плеера
        const r = sl.media.getBoundingClientRect(); if(e.clientY > r.bottom - 64) return;
      }
      S.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { ov.setPointerCapture(e.pointerId); } catch(_) {}
      if(S.ptrs.size === 1) {
        S.g = { mode: null, x0: e.clientX, y0: e.clientY, t0: Date.now(), tx0: sl.tx, ty0: sl.ty, moved: 0 };
        S.track.style.transition = 'none';
      } else if(S.ptrs.size === 2) {
        layout(false);
        if(sl.tile.vid) { S.g = { mode: 'none' }; return; }
        const [a, b] = [...S.ptrs.values()];
        S.g = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: sl.s, tx0: sl.tx, ty0: sl.ty, mx0: (a.x + b.x) / 2 - S.W / 2, my0: (a.y + b.y) / 2 - S.H / 2 };
      }
    });
    ov.addEventListener('pointermove', e => {
      const p = S.ptrs.get(e.pointerId); if(!p) return;
      p.x = e.clientX; p.y = e.clientY;
      const g = S.g; if(!g) return;
      const sl = S.slides[S.i];
      if(g.mode === 'pinch' && S.ptrs.size >= 2) {
        const [a, b] = [...S.ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const s = clamp(g.s0 * d / g.d0, 0.8, 6);
        const mx = (a.x + b.x) / 2 - S.W / 2, my = (a.y + b.y) / 2 - S.H / 2;
        sl.s = s; sl.tx = mx - (g.mx0 - g.tx0) * s / g.s0; sl.ty = my - (g.my0 - g.ty0) * s / g.s0;
        if(s > 1) clampPan(sl);
        setZ(sl, false); return;
      }
      if(S.ptrs.size !== 1 || g.mode === 'none' || g.mode === 'pinch') return;
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      g.moved = Math.max(g.moved, Math.hypot(dx, dy));
      if(!g.mode && g.moved > 8) g.mode = sl.s > 1.02 ? 'pan' : (Math.abs(dx) >= Math.abs(dy) ? 'swipe' : 'vdrag');
      if(g.mode === 'pan') { sl.tx = g.tx0 + dx; sl.ty = g.ty0 + dy; clampPan(sl); setZ(sl, false); }
      else if(g.mode === 'swipe') {
        let x = dx;
        if((S.i === 0 && dx > 0) || (S.i === S.slides.length - 1 && dx < 0)) x = dx * 0.3;
        S.track.style.transform = `translate(${baseX() + x}px,0)`;
      } else if(g.mode === 'vdrag') {
        S.track.style.transform = `translate(${baseX()}px,${dy}px)`;
        S.ov.style.background = `rgba(0,0,0,${1 - Math.min(Math.abs(dy) / 420, .6)})`;
      }
    });
    const up = e => {
      if(!S.ptrs.has(e.pointerId)) return;
      const sl = S.slides[S.i], g = S.g;
      S.ptrs.delete(e.pointerId);
      if(!g) return;
      if(g.mode === 'pinch' || g.mode === 'none') {
        if(sl.s < 1.05) resetZ(sl, true);
        if(S.ptrs.size === 1) { const [p] = [...S.ptrs.values()]; S.g = { mode: sl.tile.vid ? 'none' : 'pan', x0: p.x, y0: p.y, tx0: sl.tx, ty0: sl.ty, moved: 99, t0: Date.now() }; }
        else S.g = null;
        return;
      }
      if(S.ptrs.size > 0) return;
      S.g = null;
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0, dt = Math.max(1, Date.now() - g.t0);
      if(g.mode === 'swipe') {
        const v = dx / dt;
        if(e.type !== 'pointercancel' && (dx < -S.W * 0.15 || v < -0.5)) go(S.i + 1);
        else if(e.type !== 'pointercancel' && (dx > S.W * 0.15 || v > 0.5)) go(S.i - 1);
        else layout(true);
      } else if(g.mode === 'vdrag') {
        if(Math.abs(dy) > 140 && e.type !== 'pointercancel') window.closeMediaViewer(); else layout(true);
      } else if(!g.mode && e.type === 'pointerup' && dt < 450) tap(e);
    };
    ov.addEventListener('pointerup', up);
    ov.addEventListener('pointercancel', up);
    ov.addEventListener('wheel', e => { // ПК: колесо — масштаб
      e.preventDefault();
      const sl = S.slides[S.i]; if(sl.tile.vid) return;
      const s0 = sl.s, s = clamp(s0 * Math.exp(-e.deltaY * 0.002), 1, 6);
      if(s <= 1.01) { resetZ(sl, false); return; }
      const px = e.clientX - S.W / 2, py = e.clientY - S.H / 2;
      sl.s = s; sl.tx = px - (px - sl.tx) * s / s0; sl.ty = py - (py - sl.ty) * s / s0;
      clampPan(sl); setZ(sl, false);
    }, { passive: false });
    ov.addEventListener('contextmenu', e => e.preventDefault());
    S.onKey = e => {
      if(e.key === 'Escape') { if(!window.mvBack()) {} e.preventDefault(); }
      else if(e.key === 'ArrowLeft') go(S.i - 1); else if(e.key === 'ArrowRight') go(S.i + 1);
    };
    S.onRes = () => { measure(); S.slides.forEach(sl => { if(sl.s > 1) resetZ(sl, false); }); layout(false); };
    document.addEventListener('keydown', S.onKey);
    window.addEventListener('resize', S.onRes);
  };
  window.closeMediaViewer = function(silent) {
    if(!S) return;
    document.removeEventListener('keydown', S.onKey); window.removeEventListener('resize', S.onRes);
    S.slides.forEach(sl => { if(sl.tile.vid) { try { sl.media.pause(); } catch(_) {} } });
    S.ov.remove(); S = null;
  };
  // «Назад»: сначала возвращает масштаб, следующее нажатие закрывает просмотр
  window.mvBack = function() {
    if(!S) return false;
    const sl = S.slides[S.i];
    if(sl.s > 1.02 || sl.tx || sl.ty) { resetZ(sl, true); return true; }
    window.closeMediaViewer(); return true;
  };
  // Матрица: долгое нажатие увеличивает плитку, пока держишь; отпустила — плитка вернулась
  window.mxAttach = function(root, tiles) {
    let timer = null, prev = null, sx = 0, sy = 0;
    const hide = () => { clearTimeout(timer); timer = null; if(prev) { prev.remove(); prev = null; setTimeout(() => { window._mxSuppress = false; }, 60); } };
    root.addEventListener('pointerdown', e => {
      const t = e.target.closest('[data-mx]'); if(!t || window._mxSelMode) return;
      sx = e.clientX; sy = e.clientY;
      timer = setTimeout(() => {
        const tile = tiles[+t.dataset.mx]; if(!tile) return;
        window._mxSuppress = true;
        prev = document.createElement('div');
        prev.style.cssText = 'position:fixed;inset:0;z-index:1700;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;pointer-events:none';
        prev.innerHTML = tile.vid
          ? `<video src="${tile.data}#t=0.1" preload="metadata" muted playsinline style="max-width:94vw;max-height:84vh;border-radius:10px"></video>`
          : `<img src="${tile.data}" style="max-width:94vw;max-height:84vh;border-radius:10px;object-fit:contain">`;
        document.body.appendChild(prev);
        try { navigator.vibrate && navigator.vibrate(10); } catch(_) {}
      }, 380);
    });
    root.addEventListener('pointermove', e => { if(timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { clearTimeout(timer); timer = null; } });
    // Android при долгом нажатии на картинку присылает «cancel» (меню/перетаскивание) — пока плитка показана, его игнорируем
    root.addEventListener('pointercancel', () => { if(!prev) hide(); });
    ['pointerup'].forEach(n => root.addEventListener(n, hide));
    document.addEventListener('touchend', hide, { passive: true });
    document.addEventListener('touchcancel', hide, { passive: true });
    document.addEventListener('pointerup', hide);
    // ПК с мышью: фото из сетки выносится на рабочий стол так же, как одно фото из карточки (тест-драйв 4, п. 4.7)
    const mouse = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    root.addEventListener('dragstart', e => { if(!mouse) e.preventDefault(); else hide(); }); // увеличенный показ при долгом нажатии убираем, иначе он останется висеть
    root.querySelectorAll(mouse ? 'video' : 'img,video').forEach(m => { m.draggable = false; m.style.pointerEvents = 'none'; m.style.webkitUserDrag = 'none'; });
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('click', e => { if(window._mxSuppress) { e.stopPropagation(); e.preventDefault(); } }, true);
  };
})();

function openMediaGroup(gid) {
  const tiles = window._mediaGroups[gid] || []; if(!tiles.length) return;
  document.getElementById('media-group-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'media-group-ov';
  ov.style.cssText = 'position:fixed;inset:0;z-index:1600;background:rgba(0,0,0,.95);display:flex;flex-direction:column';
  ov.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;color:var(--t1)"><span id="mx-title" style="font-size:14px;font-weight:700">${mediaCountLabel(tiles)}</span><span style="flex:1"></span><button id="mx-sel" style="background:rgba(255,255,255,.12);border:none;color:var(--t1);font-size:13px;border-radius:14px;padding:6px 12px;cursor:pointer;margin-right:10px">☑ Выбрать</button><button onclick="document.getElementById('media-group-ov').remove()" style="background:none;border:none;color:var(--t1);font-size:22px;cursor:pointer">✕</button></div>
    <div style="flex:1;overflow-y:auto;padding:0 10px 16px"><div class="mx-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:4px;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none">${tiles.map((t, i) => mediaTileHTML(t, gid, i, 'aspect-ratio:1', 0)).join('')}</div></div>
    <div id="mx-bar" style="display:none;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));background:#1b1b1f;border-top:1px solid #333;color:var(--t1);font-size:13px"></div>`;
  document.body.appendChild(ov);
  const gr = ov.querySelector('.mx-grid');
  window._mxSelMode = false;
  if(gr) {
    [...gr.children].forEach((c, k) => { c.dataset.mx = k; const ck = document.createElement('span'); ck.className = 'mx-ck'; ck.style.cssText = 'position:absolute;right:5px;top:5px;width:20px;height:20px;border-radius:50%;border:2px solid #fff;background:rgba(0,0,0,.4);display:none;align-items:center;justify-content:center;font-size:12px;color:#111;pointer-events:none;z-index:3'; c.appendChild(ck); });
    const picked = new Set(), bar = ov.querySelector('#mx-bar'), selBtn = ov.querySelector('#mx-sel');
    const items = () => [...picked].sort((a, b) => a - b).map(i => ({ url: tiles[i].data, name: tiles[i].name || '' }));
    const paint = () => {
      [...gr.children].forEach((c, k) => { const on = picked.has(k), ck = c.querySelector('.mx-ck'); if(ck) { ck.style.display = window._mxSelMode ? 'flex' : 'none'; ck.style.background = on ? 'var(--accent,#e8c56a)' : 'rgba(0,0,0,.4)'; ck.style.borderColor = on ? 'var(--accent,#e8c56a)' : '#fff'; ck.textContent = on ? '✓' : ''; } c.style.outline = on ? '3px solid var(--accent,#e8c56a)' : ''; c.style.outlineOffset = '-3px'; });
      selBtn.textContent = window._mxSelMode ? '✕ Отмена' : '☑ Выбрать';
      bar.style.display = window._mxSelMode ? 'flex' : 'none';
      if(!window._mxSelMode) return;
      const b = 'background:#2a2a30;border:1px solid #444;border-radius:12px;color:var(--t1);padding:7px 12px;font-size:13px;cursor:pointer;font-family:inherit';
      const one = picked.size === 1 && /^https?:/i.test(String(tiles[[...picked][0]].data || ''));
      const dis = picked.size ? '' : ';opacity:.4;pointer-events:none';
      bar.innerHTML = `<span style="color:var(--t2)">Выбрано ${picked.size}</span>
        <button data-a="all" style="${b}">Все</button>
        ${one ? `<span class="mx-grip-chip" draggable="true" data-dl="${esc(tiles[[...picked][0]].data)}" data-nm="${esc(tiles[[...picked][0]].name || 'file')}" style="${b};cursor:grab">⠿ Перетащить</span>` : ''}
        ${(window.showDirectoryPicker || (window.mcSysFolder && window.mcSysFolder.available)) ? `<button data-a="folder" style="${b}${dis}">📁 В папку</button>` : ''}
        <button data-a="zip" style="${b}${dis}">⬇ ZIP</button>`;
    };
    selBtn.onclick = () => { window._mxSelMode = !window._mxSelMode; picked.clear(); paint(); };
    gr.addEventListener('click', e => {
      if(!window._mxSelMode) return;
      const t = e.target.closest('[data-mx]'); if(!t) return;
      e.stopPropagation(); e.preventDefault();
      const k = +t.dataset.mx; if(picked.has(k)) picked.delete(k); else picked.add(k);
      paint();
    }, true);
    bar.addEventListener('click', async e => {
      const a = e.target.closest('[data-a]'); if(!a) return;
      if(a.dataset.a === 'all') { if(picked.size === tiles.length) picked.clear(); else tiles.forEach((_, i) => picked.add(i)); paint(); }
      else if(a.dataset.a === 'folder') await mcSaveFolder(items());
      else if(a.dataset.a === 'zip') await mcSaveZip(items(), 'Файлы.zip');
    });
    if(window.mxAttach) mxAttach(gr, tiles);
  }
}
// ── сохранение нескольких файлов на устройство: в выбранную папку или одним ZIP ──
(function(){
  if(window.mcSaveFolder) return;
  const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'audio/webm': '.webm', 'application/pdf': '.pdf' };
  const baseName = (it, blob, k) => {
    let n = (blob && blob.name) || it.name || '';
    if(!n) { try { n = decodeURIComponent(String(it.url).split('?')[0].split('/').pop() || ''); } catch(_) { n = ''; } n = n.replace(/^[A-Za-z0-9]{6,}_/, ''); }
    if(!n || String(it.url).startsWith('data:')) n = n || 'mycards_' + (k + 1);
    if(!/\.[A-Za-z0-9]{2,5}$/.test(n)) n += EXT[blob.type] || '';
    return n.replace(/[\\/:*?"<>|]/g, '_');
  };
  const uniq = (n, used) => { if(!used.has(n)) { used.add(n); return n; } const d = n.lastIndexOf('.'), a = d > 0 ? n.slice(0, d) : n, b = d > 0 ? n.slice(d) : ''; let i = 2; while(used.has(a + ' (' + i + ')' + b)) i++; const r = a + ' (' + i + ')' + b; used.add(r); return r; };
  async function getBlob(url) { try { const o = typeof mcVaultBlobByUrl === 'function' ? await mcVaultBlobByUrl(url) : null; if(o) return o; } catch(_) {} const r = await fetch(url, url.startsWith('data:') ? undefined : { mode: 'cors' }); if(!r.ok) throw new Error('http ' + r.status); return await r.blob(); }
  // Сообщение поверх всех окон: обычный toast прячется под просмотром группы файлов, и не видно, что сохранение идёт
  let sayEl = null, sayTm = 0, saveBusy = false;
  const say = (m, bad, kind) => {
    try { if(typeof toast === 'function' && !document.getElementById('media-group-ov')) toast(m, bad); } catch(_) {}
    if(!sayEl) { sayEl = document.createElement('div'); sayEl.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 14px);transform:translateX(-50%);z-index:100100;max-width:calc(100% - 28px);box-sizing:border-box;padding:10px 18px;border-radius:18px;font:600 14px system-ui,sans-serif;color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.5);text-align:center;pointer-events:none'; document.body.appendChild(sayEl); }
    const prog = kind === 'p' || (!kind && /^⏳/.test(String(m)));
    sayEl.textContent = m; sayEl.style.display = 'block';
    sayEl.style.background = bad ? '#c0392b' : prog ? '#2b2b30' : '#2e7d4f';
    clearTimeout(sayTm); if(!prog) sayTm = setTimeout(() => { sayEl.style.display = 'none'; }, 4500);
  };
  window.mcSaveFolder = async function(items) {
    if(!items || !items.length) return;
    if(window.mcSysFolder && window.mcSysFolder.available) { // приложение на телефоне: папка выбирается один раз и запоминается
      const fd = await window.mcSysFolder.ensure(); if(!fd) return;
      const used = new Set(); let ok = 0;
      window._mcWork = 'Сохраняю файлы в папку…'; try { if(window.mcKeepSync) window.mcKeepSync(); } catch(_) {}
      for(let k = 0; k < items.length; k++) {
        const it = items[k], label = '⏳ Сохраняю ' + (k + 1) + ' из ' + items.length + '…';
        try {
          say(label);
          let src = null, meta = { name: '', type: '' };
          try { const o = typeof mcVaultBlobByUrl === 'function' ? await mcVaultBlobByUrl(it.url) : null; if(o) { src = o; meta = o; } } catch(_) {}
          if(!src) { const r = await fetch(it.url, String(it.url).startsWith('data:') ? undefined : { mode: 'cors' }); if(!r.ok) throw new Error('http ' + r.status); src = r; meta = { name: '', type: r.headers.get('content-type') || '' }; }
          let last = 0;
          await window.mcSysFolder.write(fd, uniq(baseName(it, meta, k), used), meta.type, src, (d, t) => { if(t && Date.now() - last > 1500) { last = Date.now(); say(label + ' ' + Math.round(d / t * 100) + '%'); } });
          ok++;
        } catch(e) { console.log('save folder', e && e.message); }
      }
      window._mcWork = null;
      say(ok === items.length ? '✓ Сохранено в «' + fd.name + '»: ' + ok : 'Сохранено ' + ok + ' из ' + items.length, ok !== items.length);
      return;
    }
    if(!window.showDirectoryPicker) { say('Этот браузер не умеет сохранять в папку — нажми «ZIP»', true); return; }
    let dir; try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch(e) { return; } // отменила выбор папки
    const used = new Set(); let ok = 0;
    for(let k = 0; k < items.length; k++) {
      try {
        say('⏳ Сохраняю ' + (k + 1) + ' из ' + items.length + '…');
        const blob = await getBlob(items[k].url);
        const fh = await dir.getFileHandle(uniq(baseName(items[k], blob, k), used), { create: true });
        const w = await fh.createWritable(); await w.write(blob); await w.close(); ok++;
      } catch(e) { console.log('save folder', e && e.message); }
    }
    say(ok === items.length ? '✓ Сохранено файлов: ' + ok : 'Сохранено ' + ok + ' из ' + items.length, ok !== items.length);
  };
  window.mcSaveZip = async function(items, zipName) {
    if(!items || !items.length) return;
    if(typeof JSZip === 'undefined') { say('Архиватор не загрузился — попробуй позже', true); return; }
    const z = new JSZip(), used = new Set(); let ok = 0;
    for(let k = 0; k < items.length; k++) {
      try { say('⏳ Собираю архив ' + (k + 1) + ' из ' + items.length + '…'); const blob = await getBlob(items[k].url); z.file(uniq(baseName(items[k], blob, k), used), blob); ok++; }
      catch(e) { console.log('zip', e && e.message); }
    }
    if(!ok) { say('Не удалось собрать архив', true); return; }
    const out = await z.generateAsync({ type: 'blob', compression: 'STORE' });
    const name = zipName || 'Файлы.zip';
    // 21 декабря (тест 8, 7.4): в APK архив кладётся в «Документы / Мои карточки» (до 200 МБ — больше телефон может не выдержать по памяти)
    if(typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof window.mcNativeSaveFile === 'function' && out.size <= 200 * 1048576) {
      try { const where = await window.mcNativeSaveFile(out, name); if(where) { say('✓ Архив сохранён: ' + where + (ok === items.length ? '' : ' (в архиве ' + ok + ' из ' + items.length + ')')); return; } } catch(e) { console.log('zip save', e && e.message); }
    }
    if(typeof window.isNativeApp === 'function' && window.isNativeApp() && out.size > (typeof mcNativeShareFile === 'function' ? 250 : 8) * 1048576) { say('На телефоне большие архивы пока не сохраняются (нужно обновление APK). Выбери меньше файлов или сделай это на компьютере.', true); return; }
    if(typeof window.isNativeApp === 'function' && window.isNativeApp() && typeof mcNativeShareFile === 'function') { const sr = await mcNativeShareFile(out, 'mycards_files.zip', name); if(sr) return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    say(ok === items.length ? '✓ Архив готов: ' + ok + ' файлов' : 'В архиве ' + ok + ' из ' + items.length);
  };
  // повторное нажатие во время сохранения не запускает второе (раньше файлы множились)
  ['mcSaveFolder', 'mcSaveZip'].forEach(n => {
    const f = window[n];
    window[n] = async function() {
      if(saveBusy) { say('Ещё сохраняю — подожди, это займёт немного времени', false, 'p'); return; }
      saveBusy = true;
      try { return await f.apply(this, arguments); } finally { saveBusy = false; }
    };
  });
  // стили ручки «⠿»
  const st = document.createElement('style');
  st.textContent = '.mc-grip{display:none;position:absolute;left:5px;top:5px;width:24px;height:24px;border-radius:7px;background:rgba(0,0,0,.65);color:#fff;font-size:16px;line-height:24px;text-align:center;cursor:grab;z-index:6;user-select:none;-webkit-user-select:none}@media (hover:hover) and (pointer:fine){[data-reveal]:hover>.mc-grip,[data-dl]:hover>.mc-grip{display:block}}.mc-grip:active{cursor:grabbing}';
  document.head.appendChild(st);
})();
// Лоток под стикером: полоса ⇄ мозаика (кнопка или слайд пальцем вниз/вверх)
function toggleTrayMosaic(stkId, force) {
  const st = document.getElementById(stkId + '_strip'), mo = document.getElementById(stkId + '_mos'), hd = document.getElementById(stkId + '_hd');
  if(!st || !mo) return;
  const open = force !== undefined ? force : mo.style.display === 'none';
  st.style.display = open ? 'none' : '';
  mo.style.display = open ? '' : 'none';
  if(hd) hd.textContent = open ? '▴ свернуть' : (hd.dataset.lbl || '▾ показать все');
}
(function(){
  if(window._trayTouchInit) return; window._trayTouchInit = true;
  let tId = null, tY = 0;
  document.addEventListener('touchstart', e => {
    const t = e.target.closest && e.target.closest('[data-tray]');
    if(t) { tId = t.dataset.tray; tY = e.touches[0].clientY; } else tId = null;
  }, {passive: true});
  document.addEventListener('touchend', e => {
    if(!tId) return;
    const dy = e.changedTouches[0].clientY - tY;
    if(dy > 40) toggleTrayMosaic(tId, true); else if(dy < -40) toggleTrayMosaic(tId, false);
    tId = null;
  }, {passive: true});
})();

// зеркальные стикеры чужих сообщений в чате: слой с фото справа (этап 5)
(function(){
  if(document.getElementById('mc-stk-mir-css')) return;
  const st = document.createElement('style'); st.id = 'mc-stk-mir-css';
  // лист зеркалится вместе с загнутым уголком; каждая строка внутри разворачивается обратно (читается как обычно); скрепка — слева, не на имени
  st.textContent = '.stk-mir{transform:scaleX(-1)}.stk-mir .stk-unmir{transform:scaleX(-1)}.stk-mir [id$="_f"]>*{transform:scaleX(-1)}.stk-mir>svg{left:auto!important;right:26px!important}';
  document.head.appendChild(st);
})();
// ─── ЧАТ: долгое нажатие на задачу показывает её файлы (решение Натальи 11 декабря) ───
// Держишь палец/мышь на тексте задачи ~0,5 с — по очереди показываются файлы, прикреплённые к этой задаче:
// фото ~1,5 с, видео ~3 с без звука, PDF — первая страница ~2 с, остальное — только название; дальше по кругу.
// Отпустил — всё закрывается, галочка не меняется. Только в чатах; у задачи без своих файлов ничего не происходит.
(function(){
  if(window._mcTaskPeek) return; window._mcTaskPeek = true;
  const DUR = { img: 3000, vid: 5000, pdf: 3500, file: 2500 }; // просьба Натальи: файлы менялись слишком быстро (было 1,5 / 3 / 1,8 / 1,5 с)
  let timer = null, step = null, row = null, x0 = 0, y0 = 0, shown = false, eatClick = 0, list = [], idx = 0, pid = null;
  const kindOf = a => {
    const t = String(a.type || ''), n = String(a.name || a.data || '').split('?')[0].toLowerCase();
    if(t.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp)$/.test(n)) return 'img';
    if(t.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(n)) return 'vid';
    if(t === 'application/pdf' || /\.pdf$/.test(n)) return 'pdf';
    return 'file';
  };
  const filesOf = el => {
    const card = (cards||[]).find(c => c.id === el.dataset.cardid);
    const e = card && (card.entries||[]).find(x => x.id === el.dataset.entryid);
    if(!e) return [];
    const own = (e.attachments||[]).filter(a => a && a.data);
    if(own.length) return own;
    // у Натальи фото привязаны к задачам как файлы своих стикеров (sessionAtts): после переноса в чат у каждой задачи — свои.
    // Берём их, только если файлы в сообщении разложены по нескольким задачам (у обычного сообщения все файлы — у первой записи)
    const sid = e.sessionId || e.id;
    const withFiles = (card.entries||[]).filter(x => (x.sessionId || x.id) === sid && (x.sessionAtts||[]).length);
    return withFiles.length > 1 ? (e.sessionAtts||[]).filter(a => a && a.data) : [];
  };
  const inChat = () => { const v = document.getElementById('view-ov'); return !!(v && v.classList.contains('on') && v.classList.contains('chat-sheet')); };
  function ov() {
    let o = document.getElementById('mc-tpeek');
    if(!o) {
      o = document.createElement('div'); o.id = 'mc-tpeek';
      o.setAttribute('style', 'position:fixed;inset:0;z-index:150000;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;pointer-events:none');
      o.innerHTML = '<div style="width:min(86vw,520px);background:#1c1c1f;border-radius:12px;overflow:hidden;color:#eee;font-size:13px">'
        + '<div id="mc-tpeek-slot" style="height:min(62vh,420px);display:flex;align-items:center;justify-content:center;background:#111"></div>'
        + '<div id="mc-tpeek-bar" style="height:3px;width:0;background:#e8c56a"></div>'
        + '<div id="mc-tpeek-cap" dir="auto" style="padding:8px 12px 4px;text-align:center;word-break:break-word"></div>'
        + '<div id="mc-tpeek-dots" style="display:flex;gap:5px;justify-content:center;padding:4px 0 10px"></div></div>';
      document.body.appendChild(o);
    }
    return o;
  }
  async function pdfFirstPage(a, slot) {
    try {
      const lib = await mcPdfLib();
      let src = a.data;
      try { const b = typeof mcLocalBlob === 'function' ? await mcLocalBlob(a.data) : null; if(b) src = { data: new Uint8Array(await b.arrayBuffer()) }; } catch(_) {}
      const doc = await lib.getDocument(typeof src === 'string' ? { url: src } : src).promise;
      const pg = await doc.getPage(1);
      if(!shown || !slot.isConnected) return;
      const v1 = pg.getViewport({ scale: 1 }), sc = Math.min(slot.clientWidth / v1.width, slot.clientHeight / v1.height) * (window.devicePixelRatio || 1);
      const vp = pg.getViewport({ scale: sc }), cv = document.createElement('canvas');
      cv.width = vp.width; cv.height = vp.height; cv.style.cssText = 'max-width:100%;max-height:100%;background:#fff';
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      if(shown && slot.isConnected) { slot.innerHTML = ''; slot.appendChild(cv); }
    } catch(e) { if(slot.isConnected) slot.innerHTML = '<div style="font-size:40px">📄</div>'; }
  }
  function draw() {
    const a = list[idx], k = kindOf(a), o = ov();
    const slot = o.querySelector('#mc-tpeek-slot'), bar = o.querySelector('#mc-tpeek-bar');
    slot.innerHTML = '';
    if(k === 'img') {
      const im = document.createElement('img'); im.src = a.data; im.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain';
      im.onerror = async () => { try { const b = await mcLocalBlob(a.data); if(b) { im.onerror = null; im.src = URL.createObjectURL(b); return; } } catch(_) {} slot.innerHTML = '<div style="font-size:40px">🖼</div>'; };
      slot.appendChild(im);
    } else if(k === 'vid') {
      const v = document.createElement('video'); v.src = a.data; v.muted = true; v.playsInline = true; v.autoplay = true; v.setAttribute('playsinline', ''); v.style.cssText = 'max-width:100%;max-height:100%';
      slot.appendChild(v); v.play().catch(() => {});
    } else if(k === 'pdf') {
      slot.innerHTML = '<div style="color:#999">Загрузка…</div>'; pdfFirstPage(a, slot);
    } else {
      slot.innerHTML = '<div style="font-size:44px">📎</div>';
    }
    o.querySelector('#mc-tpeek-cap').textContent = String(a.name || 'Файл') + (list.length > 1 ? `  (${idx + 1} из ${list.length})` : '');
    o.querySelector('#mc-tpeek-dots').innerHTML = list.length > 1 ? list.map((_, j) => `<span style="width:7px;height:7px;border-radius:50%;background:${j === idx ? '#e8c56a' : '#555'}"></span>`).join('') : '';
    bar.style.transition = 'none'; bar.style.width = '0'; void bar.offsetWidth;
    if(list.length > 1) {
      bar.style.transition = `width ${DUR[k]}ms linear`; bar.style.width = '100%';
      step = setTimeout(() => { idx = (idx + 1) % list.length; draw(); }, DUR[k]);
    }
  }
  function hide() {
    clearTimeout(timer); clearTimeout(step); timer = step = null;
    if(shown) eatClick = Date.now();
    shown = false; pid = null;
    if(row) { row.style.userSelect = ''; row.style.webkitUserSelect = ''; row.style.webkitTouchCallout = ''; row = null; }
    const o = document.getElementById('mc-tpeek'); if(o) { o.querySelectorAll('video').forEach(v => { try { v.pause(); } catch(_) {} }); o.remove(); }
  }
  document.addEventListener('pointerdown', e => {
    if(!inChat() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.target.closest && e.target.closest('#view-ov .swipe-content[data-entryid]');
    if(!el) return;
    // галочка, ⋮, «2/2» и т.п. — как раньше. Ищем только ВНУТРИ строки: у самого окна чата (#view-ov) тоже есть onclick — из-за него в mc-v494/495 показ не срабатывал
    const _ctl = e.target.closest('button, input, [onclick], a, .entry-menu-btn');
    if(_ctl && el.contains(_ctl)) return;
    const files = filesOf(el); if(!files.length) return;
    hide();
    row = el; x0 = e.clientX; y0 = e.clientY; pid = e.pointerId;
    el.style.userSelect = 'none'; el.style.webkitUserSelect = 'none'; el.style.webkitTouchCallout = 'none'; // иначе телефон выделяет текст и прерывает нажатие
    timer = setTimeout(() => {
      timer = null; list = files; idx = 0; shown = true;
      const o = ov();
      // палец не должен закрывать файл: окно — в той половине экрана, где пальца нет
      const low = y0 > window.innerHeight / 2;
      o.style.alignItems = low ? 'flex-start' : 'flex-end';
      o.style.padding = low ? 'max(16px, env(safe-area-inset-top)) 0 0' : '0 0 max(24px, env(safe-area-inset-bottom))';
      const sl = o.querySelector('#mc-tpeek-slot'); if(sl) sl.style.height = 'min(42vh, 380px)';
      draw();
    }, 500);
  }, true);
  // этап 5: пока файл показан, телефон не прокручивает чат — иначе малейший сдвиг пальца закрывал показ
  document.addEventListener('touchmove', e => { if(shown) { e.preventDefault(); e.stopPropagation(); } }, { passive: false, capture: true }); // и запись не сдвигается свайпом
  document.addEventListener('touchend', e => { if(eatClick && Date.now() - eatClick < 400) e.stopPropagation(); }, true); // отпускание после показа — не свайп
  document.addEventListener('pointermove', e => {
    if(!row || e.pointerId !== pid) return;
    if(!shown && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) hide(); // начали листать или сдвигать запись — это не долгое нажатие
  }, true);
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, e => { if(row && (pid === null || e.pointerId === pid)) hide(); }, true));
  window.addEventListener('blur', () => { if(row) hide(); });
  document.addEventListener('contextmenu', e => { if(row || shown) e.preventDefault(); }, true);
  document.addEventListener('click', e => { if(eatClick && Date.now() - eatClick < 500) { e.preventDefault(); e.stopPropagation(); eatClick = 0; } }, true); // отпускание после показа — не нажатие
})();

// ─── ENTRY SWIPE ─────────────────────────────
function setupEntrySwipe() {
  document.querySelectorAll('.swipe-content').forEach(el => {
    let startX = 0, startY = 0, swiped = false;
    const wrap = el.closest('.swipe-entry-wrap');
    const actions = wrap?.querySelector('.swipe-actions');
    const THRESHOLD = 60;
    const OPEN = parseInt(el.dataset.open || '120', 10);

    function reset() {
      el.style.transform = 'translateX(0)';
      if(actions) actions.style.opacity = '0';
      swiped = false;
    }
    // на ПК слайд мышью отключён: все действия — через меню «⋮»
    el.addEventListener('touchstart', e => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      swiped = false;
    }, {passive:true});

    el.addEventListener('touchmove', e => {
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if(Math.abs(dy) > Math.abs(dx)) return;
      if(dx > 0) {
        el.style.transform = `translateX(${Math.min(dx, OPEN)}px)`;
        if(actions) actions.style.opacity = Math.min(dx/THRESHOLD, 1).toString();
        e.preventDefault();
      }
    }, {passive:false});

    el.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - startX;
      if(dx >= THRESHOLD) {
        el.style.transform = `translateX(${OPEN}px)`;
        if(actions) actions.style.opacity = '1';
        swiped = true;
        document.querySelectorAll('.swipe-content').forEach(other => {
          if(other !== el) { other.style.transform='translateX(0)'; other.closest('.swipe-entry-wrap')?.querySelector('.swipe-actions')?.style.setProperty('opacity','0'); }
        });
      } else { reset(); }
    }, {passive:true});
  });

  document.getElementById('view-content')?.addEventListener('click', e => {
    if(!e.target.closest('.swipe-actions') && !e.target.closest('.swipe-content')) return;
    if(!e.target.closest('.swipe-actions')) {
      document.querySelectorAll('.swipe-content').forEach(el => {
        el.style.transform='translateX(0)';
        el.closest('.swipe-entry-wrap')?.querySelector('.swipe-actions')?.style.setProperty('opacity','0');
      });
    }
  });
  if('ontouchstart' in window) {
    document.querySelectorAll('.entry-menu-btn').forEach(b=>b.style.display='none');
  }
}

async function toggleEntryFlag(cardId, entryId) {
  const card = cards.find(c => c.id === cardId); if(!card) return;
  if(currentSpace?.type === 'family' || currentSpace?.type === 'group') return; // отметка — только в личных кабинетах
  const e = (card.entries || []).find(x => x.id === entryId); if(!e) return;
  if(e.flag) delete e.flag; else e.flag = true;
  const sh = document.querySelector('#view-ov .sheet'); const st = sh ? sh.scrollTop : 0;
  openView(cardId);
  setTimeout(() => { const s2 = document.querySelector('#view-ov .sheet'); if(s2) s2.scrollTop = st; }, 60);
  toast(e.flag ? '🚩 Запись отмечена' : 'Отметка снята');
  try { await dbUpdate(card); } catch(err) { toast('Ошибка синхронизации', true); }
}

async function deleteEntry(cardId, entryId) {
  if(!(await mcAsk('Удалить запись?', 'Удалить', 'Отмена', true))) return;
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const _goneEntry = (card.entries||[]).find(e=>e.id===entryId);
  card.entries = (card.entries||[]).filter(e=>e.id!==entryId);
  markInProgress(card);
  if(!card.entries.length && (await mcAsk('Записей в карточке не осталось. Удалить карточку?', 'Удалить', 'Оставить', true))) {
    closeView(); deleteCardById(cardId); return;
  }
  render(); openView(cardId);
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
  if(_goneEntry) storageRemoveAtts([...(_goneEntry.attachments||[]), ...(_goneEntry.sessionAtts||[])]); // файлы удалённой записи — и из хранилища
}

let _eeAtts = []; // файлы, добавленные в окне редактирования записи (ещё не сохранённые)
async function handleEEFiles(inp) {
  const files = Array.from(inp.files);
  inp.value = '';
  if(window.mcUpExpect) mcUpExpect(files.length);
  for(const f of files) {
    try {
      toast('⏳ Загрузка ' + f.name + '...');
      const att = await (window.uploadDeferred || uploadToStorage)(f);
      _eeAtts.push(att);
      renderEEPrev();
    } catch(e) {
      toast('Ошибка загрузки: ' + e.message, true);
    }
  }
}
function renderEEPrev() {
  const el = document.getElementById('ee-att-prev'); if(!el) return;
  el.innerHTML = _eeAtts.map(a => {
    const del = `<button class="att-del" onclick="_eeAtts=_eeAtts.filter(x=>x.id!=='${a.id}');renderEEPrev()">✕</button>`;
    if (a.type?.startsWith('image/')) return `<div class="att-img"><img src="${a.data}" style="width:68px;height:68px;object-fit:cover;border-radius:7px">${del}</div>`;
    if (a.type?.startsWith('audio/')) return `<div class="att-file"><span style="color:var(--green)">🎙 ${esc(a.name)}</span>${del}</div>`;
    return `<div class="att-file">${a.type?.startsWith('video/')?'🎥':'📎'}${esc(a.name.length>18?a.name.slice(0,16)+'…':a.name)}${del}</div>`;
  }).join('');
}
function closeEditEntry(discard) {
  if(discard && _eeAtts.length) { const gone = _eeAtts; _eeAtts = []; try { storageRemoveAtts(gone); } catch(e) {} }
  _eeAtts = [];
  document.getElementById('edit-entry-dialog')?.remove();
}
function editEntry(cardId, entryId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const entry = (card.entries||[]).find(e=>e.id===entryId); if(!entry) return;
  _eeAtts = [];
  const div = document.createElement('div');
  div.id = 'edit-entry-dialog';
div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;width:100%;max-width:420px">
    <div style="font-size:16px;font-weight:700;margin-bottom:12px">Редактировать запись</div>
    <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;align-items:center">
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('bold')" title="Жирный" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:6px 10px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:14px;min-width:32px"><b>Ж</b></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('underline')" title="Подчеркнуть" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:6px 10px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:14px;min-width:32px"><u>Ч</u></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('fontSize','5')" title="Крупнее" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:6px 10px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:14px;min-width:32px">A↑</button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#e8c56a')" title="Жёлтый" style="width:22px;height:22px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#e8c56a"></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#e86060')" title="Красный" style="width:22px;height:22px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#e86060"></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#5bb87a')" title="Зелёный" style="width:22px;height:22px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#5bb87a"></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#5b9ee8')" title="Синий" style="width:22px;height:22px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#5b9ee8"></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#a07de8')" title="Фиолетовый" style="width:22px;height:22px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#a07de8"></button>
      <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('removeFormat')" title="Убрать оформление" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:6px 10px;color:var(--t2);cursor:pointer;font-family:inherit;font-size:14px;min-width:32px">⌫</button>
    </div>
    <div id="edit-entry-txt" contenteditable="true" dir="auto" style="width:100%;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px;font-size:15px;color:var(--t1);font-family:inherit;min-height:80px;outline:none;overflow-wrap:break-word;word-break:break-word">${sanitizeRich(entry.text)}</div>
    <div style="margin-top:8px">
      <label style="font-size:12px;color:var(--t2)">Срок выполнения</label>
      <input type="date" id="edit-entry-dl" value="${entry.deadline||''}" style="width:100%;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px;font-size:14px;color:var(--t1);font-family:inherit;margin-top:4px">
    </div>
    <div style="margin-top:10px">
      <label style="font-size:12px;color:var(--t2)">Добавить файлы${((entry.attachments||[]).length+(entry.sessionAtts||[]).length)?' (уже прикреплено: '+((entry.attachments||[]).length+(entry.sessionAtts||[]).length)+')':''}</label>
      <input type="file" id="ee-cam" multiple accept="image/*,video/*" style="display:none" onchange="handleEEFiles(this)">
      <input type="file" id="ee-file" multiple accept="*/*" style="display:none" onchange="handleEEFiles(this)">
      <input type="file" id="ee-shot" accept="image/*" capture="environment" style="display:none" onchange="handleEEFiles(this)">
      <input type="file" id="ee-rec" accept="video/*" capture="environment" style="display:none" onchange="handleEEFiles(this)">
      <div id="ee-att-prev" class="att-prev" style="margin-top:4px"></div>
      <div style="display:flex;gap:6px;margin-top:4px">
        <button type="button" onclick="mcCam('photo','ee-shot')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:9px 4px;font-size:13px;color:var(--t2);cursor:pointer;flex:1;font-family:inherit">📷 Фото</button>
        <button type="button" onclick="mcCam('video','ee-rec')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:9px 4px;font-size:13px;color:var(--t2);cursor:pointer;flex:1;font-family:inherit">🎥 Видео</button>
        <button type="button" onclick="document.getElementById('ee-cam').click()" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:9px 4px;font-size:13px;color:var(--t2);cursor:pointer;flex:1;font-family:inherit">🖼 Галерея</button>
        <button type="button" onclick="document.getElementById('ee-file').click()" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:9px 4px;font-size:13px;color:var(--t2);cursor:pointer;flex:1;font-family:inherit">📎 Файл</button>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button onclick="saveEntryEdit('${cardId}','${entryId}')" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer">Сохранить</button>
      <button onclick="closeEditEntry(true)" style="background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px 16px;cursor:pointer">Отмена</button>
    </div>
  </div>`;
  document.body.appendChild(div);
  setTimeout(()=>document.getElementById('edit-entry-txt')?.focus(),100);
}

async function saveEntryEdit(cardId, entryId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const entry = (card.entries||[]).find(e=>e.id===entryId); if(!entry) return;
  const el = document.getElementById('edit-entry-txt');
  const txt = sanitizeRich(el?.innerHTML || '');
  const hadAtts = (entry.attachments||[]).length + (entry.sessionAtts||[]).length + _eeAtts.length;
  if(!stripTags(txt).trim() && !hadAtts) return;
  entry.text = txt;
  // в карточке файлы показываются из sessionAtts (вложения «стикера»), поэтому новые кладём туда же
  if(_eeAtts.length) { entry.sessionAtts = [...(entry.sessionAtts||[]), ..._eeAtts]; _eeAtts = []; }
  const dl = document.getElementById('edit-entry-dl')?.value;
if(dl && !entry.deadline && !(currentSpace?.type==='family' || currentSpace?.type==='group')) entry.inTasks = true;
entry.deadline = dl || null;
  card.deadline = ([...(card.entries||[])].filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort()[0]) || null; // срок обложки (его берёт календарь) = ближайший срок записей
  markInProgress(card);
  document.getElementById('edit-entry-dialog')?.remove();
  render(); openView(cardId);
    try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
  if(typeof renderPersonalTasks === 'function') renderPersonalTasks();
}

let _mcTargetSpace = null;
function moveCardToSpace(cardId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  _mcTargetSpace = null;
  const curFam = currentSpace?.type==='family' || currentSpace?.type==='group';
  const famLike = t => t==='family' || t==='group';
  const targets = spaces.filter(s => s.id!==currentSpaceId && famLike(s.type)===curFam);
  const chatGroups = spaces.filter(s => famLike(s.type) && s.status!=='closed');
  _mccSpace = null; _mccTarget = null;
  const div = document.createElement('div');
  div.id = 'move-card-dialog';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  const spaceBtns = targets.length ? targets.map(s =>
    `<button onclick="mcSelectSpace('${cardId}','${s.id}',this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">${famLike(s.type)?'👨‍👩‍👧':'🗂️'} ${esc(s.name)}</button>`
  ).join('') : `<div style="font-size:13px;color:var(--t3)">Нет других кабинетов того же типа</div>`;
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;width:100%;max-width:420px;max-height:80vh;overflow-y:auto">
    <div style="font-size:16px;font-weight:700;margin-bottom:4px">📦 Переместить карточку</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:10px">«${esc(card.title)}» → выбери кабинет</div>
    ${(!curFam && chatGroups.length) ? `<label style="display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:13px;color:var(--t1);cursor:pointer"><input type="checkbox" id="mc-to-chat" onchange="mcToggleChat(this.checked)"> Отправить в общий кабинет</label>` : ''}
    <div id="mc-normal">
    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">${spaceBtns}</div>
    <div id="mc-cat-section" style="display:none">
      <div style="font-size:13px;color:var(--t2);margin-bottom:8px">Рубрика в новом кабинете</div>
      <div style="display:flex;flex-direction:column;gap:6px" id="mc-cat-list"></div>
    </div>
    </div>
    <div id="mc-chat" style="display:none">
      <div style="font-size:13px;color:var(--t2);margin-bottom:8px">Общий кабинет</div>
      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">${chatGroups.map(s=>`<button onclick="mcChatSelectGroup('${cardId}','${s.id}',this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">👨‍👩‍👧 ${esc(s.name)}</button>`).join('')}</div>
      <div id="mcc-chats" style="display:flex;flex-direction:column;gap:6px"></div>
      <div id="mcc-confirm"></div>
    </div>
    <button onclick="document.getElementById('move-card-dialog')?.remove()" style="width:100%;margin-top:12px;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer">Отмена</button>
  </div>`;
  document.body.appendChild(div);
}
// ── Добавить участников в существующий чат (создатель чата или владелец группы) ──
function openAddChatMember(cardId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const low = s => String(s||'').trim().toLowerCase();
  const inChat = new Set((card.chatParticipants||[]).map(low));
  const cand = (currentSpace?.members||[]).filter(m => !inChat.has(low(m.name)));
  if(!cand.length) { toast('Все участники кабинета уже в этом чате'); return; }
  window._addChatSel = new Set();
  document.getElementById('add-chat-member-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'add-chat-member-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:360px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:4px">Добавить в чат</div>
    <div style="font-size:12px;color:var(--t2);margin-bottom:12px">«${esc(card.title)}». Новые участники увидят всю переписку.</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px">${cand.map(m=>`<button type="button" data-name="${esc(m.name)}" onclick="toggleAddChatMember(this)" style="background:transparent;color:var(--t2);border:1px solid var(--b1);border-radius:14px;padding:6px 12px;font-size:13px;cursor:pointer;font-family:inherit">${esc(aliasedName(m.name))}</button>`).join('')}</div>
    <div style="display:flex;gap:8px">
      <button type="button" onclick="document.getElementById('add-chat-member-ov').remove()" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;font-size:13px;cursor:pointer;font-family:inherit">Отмена</button>
      <button type="button" onclick="confirmAddChatMember('${cardId}')" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">Добавить</button>
    </div></div>`;
  document.body.appendChild(ov);
}
function toggleAddChatMember(btn) {
  const n = btn.dataset.name;
  if(window._addChatSel.has(n)) { window._addChatSel.delete(n); btn.style.background='transparent'; btn.style.color='var(--t2)'; }
  else { window._addChatSel.add(n); btn.style.background='var(--accent)'; btn.style.color='#0f0f0f'; }
}
async function confirmAddChatMember(cardId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const names = [...(window._addChatSel||[])];
  if(!names.length) { toast('Выбери хотя бы одного участника', true); return; }
  document.getElementById('add-chat-member-ov')?.remove();
  card.chatParticipants = [...(card.chatParticipants||[]), ...names];
  card.history = [...(card.history||[]), { date: nowStr(), text: 'В чат добавлены: ' + names.join(', '), type: 'note' }];
  render(); openView(cardId);
  toast('✓ Участники добавлены');
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); return; }
  try {
    const low = s => String(s||'').trim().toLowerCase();
    const want = names.map(low);
    const me = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
    const ids = [...new Set([...(currentSpace?.members||[]), ...(currentSpace?.members_auth||[])].filter(m => m?.user_id && want.includes(low(m.name)) && m.user_id !== currentUser?.id).map(m => m.user_id))];
    if(ids.length && typeof notifyUsers === 'function') await notifyUsers(ids, '💬 Тебя добавили в чат', `{{name}} добавил(а) тебя в чат «${card.title}»`, currentUser?.id, me, `https://vales-chayv.github.io/check-list/?openSpace=${currentSpaceId}&openCard=${card.id}`);
    if(typeof logEvent === 'function') logEvent(currentSpaceId, currentSpace?.name, 'chat_member_added', `добавил(а) в чат «${card.title}»: ${names.join(', ')}`, cardId);
  } catch(e) {}
}

// Настоящая копия вложения: новый файл в хранилище, чтобы удаление исходной карточки не задевало копию
async function cloneAtt(a) {
  if(!a || !a.data) return a;
  const url = String(a.data);
  if(!url.includes('/attachments/') || !navigator.onLine) return { ...a, id: uid() }; // base64 или офлайн — независимая копия данных
  const src = decodeURIComponent(url.split('/attachments/')[1].split('?')[0]);
  const dst = uid() + '_' + String(a.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  try {
    const { error } = await sb.storage.from('attachments').copy(src, dst);
    if(!error) { const { data: { publicUrl } } = sb.storage.from('attachments').getPublicUrl(dst); return { ...a, id: uid(), data: publicUrl }; }
  } catch(e) {}
  try {
    const blob = await (await fetch(url)).blob();
    const f = new File([blob], a.name || 'file', { type: a.type || blob.type });
    return await uploadToStorage(f);
  } catch(e) {}
  window._cloneFailed = (window._cloneFailed || 0) + 1;
  return { ...a, id: uid() }; // не удалось скопировать — остаётся ссылка на оригинал
}
async function cloneAttList(list) {
  const out = [];
  for(const a of (list || [])) out.push(await cloneAtt(a));
  return out;
}

// ── Карточка целиком → сообщение в чате группы ──
let _mccSpace = null, _mccTarget = null, _mccChats = [];
function mcToggleChat(on) {
  document.getElementById('mc-normal').style.display = on ? 'none' : 'block';
  document.getElementById('mc-chat').style.display = on ? 'block' : 'none';
}
async function mcChatSelectGroup(cardId, spaceId, btn) {
  _mccSpace = spaceId; _mccTarget = null;
  document.querySelectorAll('#mc-chat > div:nth-child(2) button').forEach(b=>{ b.style.borderColor='var(--b1)'; b.style.color='var(--t1)'; });
  if(btn){ btn.style.borderColor='var(--accent)'; btn.style.color='var(--accent)'; }
  document.getElementById('mcc-confirm').innerHTML = '';
  const box = document.getElementById('mcc-chats');
  box.innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка чатов…</div>';
  let list = [];
  try {
    const { data } = await sb.from('cards').select('id,title,chatParticipants,chatStatus,status').eq('space_id', spaceId);
    list = (data||[]).filter(c => Array.isArray(c.chatParticipants) && c.chatStatus !== 'closed' && c.status !== 'done');
  } catch(e) { box.innerHTML = '<div style="font-size:13px;color:var(--red)">Ошибка загрузки</div>'; return; }
  _mccChats = list;
  const card = cards.find(c=>c.id===cardId);
  box.innerHTML = `<div style="font-size:13px;color:var(--t2);margin:4px 0 2px">Чат</div>` +
    list.map((c,i)=>`<button onclick="mcChatPick('${cardId}',${i},this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">${esc(c.title)}</button>`).join('') +
    `<button onclick="mcChatPick('${cardId}',-1,this)" style="background:transparent;border:1px dashed var(--b2);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--accent);cursor:pointer;text-align:left;font-family:inherit">＋ Новый чат «${esc(card?.title||'')}»</button>`;
}
function mcChatPick(cardId, idx, btn) {
  _mccTarget = idx >= 0 ? { type:'existing', card:_mccChats[idx] } : { type:'new' };
  document.querySelectorAll('#mcc-chats button').forEach(b=>{ b.style.borderColor = b.style.borderStyle==='dashed' ? 'var(--b2)' : 'var(--b1)'; });
  if(btn) btn.style.borderColor = 'var(--accent)';
  document.getElementById('mcc-confirm').innerHTML = `<div style="background:rgba(232,197,106,.12);border:1px solid rgba(232,197,106,.3);color:var(--accent);border-radius:var(--rsm);padding:9px 11px;font-size:12px;line-height:1.5;margin-top:10px">Все участники чата увидят содержимое карточки, включая личные данные.</div>
    <div style="font-size:13px;color:var(--t2);margin:12px 0 6px">⏰ Срок выполнения задач (необязательно)</div>
    <div style="display:flex;gap:8px;align-items:center">
      <input type="date" id="mcc-deadline" style="flex:1;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 10px;font-size:14px;color:var(--t1);font-family:inherit">
      <button type="button" onclick="document.getElementById('mcc-deadline').value=''" title="Без срока" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 10px;color:var(--t2);cursor:pointer">✕</button>
    </div>
    <div style="font-size:11px;color:var(--t3);margin-top:4px">Срок получат все задачи карточки. Пусто — у задач останутся их сроки.</div>
    <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:var(--t1);cursor:pointer"><input type="checkbox" id="mcc-keep" checked> Оставить карточку у меня</label>
    <button onclick="mcChatSend('${cardId}')" style="width:100%;margin-top:10px;background:var(--accent);border:none;color:#0f0f0f;font-weight:700;border-radius:var(--rsm);padding:11px;cursor:pointer">Понимаю, отправить</button>`;
}
async function mcChatSend(cardId) {
  const card = cards.find(c=>c.id===cardId);
  const sp = spaces.find(s=>s.id===_mccSpace);
  if(!card || !sp || !_mccTarget) return;
  const me = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
  const sessionId = uid();
  const keepCard = !!document.getElementById('mcc-keep')?.checked;
  const _mccDl = document.getElementById('mcc-deadline')?.value || ''; // этап 5: срок задач при переносе карточки в чат
  document.getElementById('move-card-dialog')?.remove();
  window._cloneFailed = 0;
  // этап 5, п. 8.1: берём ВСЕ файлы карточки — и у записей-стикеров (sessionAtts), а не только attachments (раньше терялись фото);
  // без «оставить копию» файлы переносятся как есть (без дубликатов в облаке), с копией — копируются
  const _seen = new Set();
  const _uniq = list => (list||[]).filter(a => a && a.data && !_seen.has(a.data) && (_seen.add(a.data), true));
  const _take = async list => { const u = _uniq(list); return keepCard ? await cloneAttList(u) : u.map(a => ({ ...a })); };
  const _allAtts = [...(card.attachments||[]), ...(card.entries||[]).flatMap(e => [...(e?.attachments||[]), ...(e?.sessionAtts||[])])];
  if(keepCard && _allAtts.length) toast('⏳ Копирую файлы…');
  const _notes = [card.title, (card.body||'').trim()];
  const _sidSeen = new Set();
  (card.entries||[]).forEach(e => { const sid = e && (e.sessionId || e.id); if(e && e.sessionNote && !_sidSeen.has(sid)) { _sidSeen.add(sid); _notes.push(String(e.sessionNote).trim()); } });
  const note = [...new Set(_notes.filter(Boolean))].join('\n');
  const atts = [];
  let bubbles = [];
  for(const e of (card.entries||[])) {
    if(!e) continue;
    const eOwn = await _take(e.attachments||[]);              // файлы, прикреплённые к самой записи (связь «задача — файл»)
    const eAtts = [...eOwn, ...(await _take(e.sessionAtts||[]))];
    if(!e.text && !eAtts.length) continue;
    if(!e.text) { atts.push(...eAtts); continue; } // файлы без текста — в общее сообщение
    bubbles.push({
      id: uid(), text: e.text, date: e.date||nowStr(), done: !!e.done, attachments: eOwn, deadline: _mccDl || e.deadline || null,
      assigned_to: null, completions: null, sessionId, sessionCreator: me, sessionNote: null, sessionAtts: eAtts // в чате показываются файлы сообщения (sessionAtts), attachments записи там не видны
    });
  }
  // файлы самой карточки — после записей: если те же фото привязаны к задачам, связь «задача — файл» не теряется (повтор отсеивается здесь)
  atts.unshift(...(await _take(card.attachments)));
  if(!bubbles.length) bubbles = [{ id: uid(), text:'', date: nowStr(), done:false, attachments:[], deadline:null, assigned_to:null, completions:null, sessionId, sessionCreator: me, sessionNote: note, sessionAtts: atts }];
  else { bubbles[0].sessionNote = note; bubbles[0].sessionAtts = [...atts, ...(bubbles[0].sessionAtts||[])]; }
  let chatCard = null;
  try {
    if(_mccTarget.type === 'existing') {
      const { data, error } = await sb.from('cards').select('*').eq('id', _mccTarget.card.id).single();
      if(error || !data) throw new Error('Чат не найден');
      chatCard = data;
      const _all = [...bubbles, ...(data.entries||[])];
      const _dl = _all.filter(x => !x.done && x.deadline).map(x => x.deadline).sort()[0] || null; // этап 6, 4.2: срок чата — по задачам (календарь ищет карточки со сроком)
      const { error: ue } = await sb.from('cards').update({ entries: _all, deadline: _dl }).eq('id', data.id);
      if(ue) throw ue;
    } else {
      chatCard = {
        id: uid(), title: card.title, category: '', status: 'in_progress', space_id: sp.id, created_at: today(),
        entries: bubbles, entryGroups: [], attachments: [], history: [], body: '',
        deadline: bubbles.filter(x => !x.done && x.deadline).map(x => x.deadline).sort()[0] || null, // этап 6, 4.2
        created_by: me, chatParticipants: (sp.members||[]).map(m=>m.name)
      };
      const { error: ie } = await sb.from('cards').insert(chatCard);
      if(ie) throw ie;
    }
  } catch(e) { toast('Ошибка: ' + (e.message||e), true); return; }
  if(!keepCard) {
    // исходную карточку убираем (файлы в хранилище не трогаем — они теперь в чате)
    cards = cards.filter(c => c.id !== cardId);
    try { await local.delete('cards', cardId); } catch(e) {}
    try { const { error } = await sb.from('cards').delete().eq('id', cardId); if(error) await queueOp({type:'delete', data:{id:cardId}}); } catch(e) { try { await queueOp({type:'delete', data:{id:cardId}}); } catch(_) {} }
    if(typeof closeView === 'function') closeView();
  }
  render();
  toast('✓ Карточка отправлена в чат «' + (chatCard.title||'') + '»' + (keepCard ? ', у тебя осталась копия' : '') + (window._cloneFailed ? ' (файлов не скопировано: ' + window._cloneFailed + ')' : ''));
  try {
    if(typeof notifyUsers === 'function') {
      const part = Array.isArray(chatCard.chatParticipants) ? chatCard.chatParticipants.map(x=>String(x).toLowerCase().trim()) : null;
      const ids = [...new Set((sp.members||[]).filter(m => m.user_id && m.user_id !== currentUser?.id && (!part || part.includes(String(m.name).toLowerCase().trim()))).map(m => m.user_id))];
      if(ids.length) await notifyUsers(ids, '💬 ' + chatCard.title, `{{name}}: ${card.title}`.slice(0,90), currentUser?.id, me, `https://vales-chayv.github.io/check-list/?openSpace=${sp.id}&openCard=${chatCard.id}`);
    }
  } catch(e) {}
}
async function mcSelectSpace(cardId, spaceId, btn) {
  _mcTargetSpace = spaceId;
  document.querySelectorAll('#move-card-dialog button[onclick^="mcSelectSpace"]').forEach(b=>{ b.style.borderColor='var(--b1)'; b.style.color='var(--t1)'; });
  if(btn){ btn.style.borderColor='var(--accent)'; btn.style.color='var(--accent)'; }
  const sec = document.getElementById('mc-cat-section');
  const list = document.getElementById('mc-cat-list');
  if(!sec || !list) return;
  sec.style.display='block';
  list.innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка рубрик…</div>';
  let targetCats = [];
  try { const { data } = await sb.from('categories').select('name,color').eq('space_id', spaceId); targetCats = data||[]; } catch(e) {}
  const catBtns = targetCats.map(c =>
    `<button onclick="mcConfirm('${cardId}','${esc(c.name)}')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c.color||'#888'};margin-right:8px;vertical-align:middle"></span>${esc(c.name)}</button>`
  ).join('');
  list.innerHTML = catBtns + `<button onclick="mcConfirm('${cardId}','')" style="background:transparent;border:1px dashed var(--b2);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t2);cursor:pointer;text-align:left;font-family:inherit">— Без рубрики</button>`;
}
async function mcConfirm(cardId, catName) {
  const card = cards.find(c=>c.id===cardId);
  const target = _mcTargetSpace;
  if(!card || !target) return;
  document.getElementById('move-card-dialog')?.remove();
  const updated = { ...card, space_id: target, category: catName || '' };
  try { await dbUpdate(updated); } catch(e) { toast('Ошибка переноса', true); return; }
  cards = cards.filter(c => c.id !== cardId);
  try { await local.delete('cards', cardId); } catch(e) {}
  if(typeof closeView === 'function') closeView();
  render();
  toast('✓ Карточка перемещена');
}
let moveAssignedTo = null, moveAssignedCompletions = null, moveDeleteSource = false, moveSelection = null, moveTargetCard = null, moveSessionNote = '';
let moveDeadline = ''; // этап 5: срок для задач при переносе в чат (пусто — у задач остаются их сроки)

function openBulkTransferPicker(cardId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const groups = card.entryGroups||[];
  const entries = (card.entries||[]).filter(e=>e.text || (e.sessionAtts||[]).length || (e.attachments||[]).length); // и записи только с голосом/файлом
  const _btTxt = e => e.text ? esc(stripTags(e.text)) : ([...(e.sessionAtts||[]), ...(e.attachments||[])].some(a => (a.type||'').startsWith('audio/')) ? '🎙 Голосовая запись' : '📎 Вложение') + (e.date ? ` <span style="color:var(--t3);font-size:11px">${esc(e.date)}</span>` : '');
  const div = document.createElement('div');
  div.id = 'bulk-transfer-ov';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  const groupBlocks = groups.map(g => {
    const gEntries = entries.filter(e=>e.groupId===g.id);
    const itemRows = gEntries.map(e => `<label style="display:flex;align-items:flex-start;gap:8px;padding:6px 0 6px 26px;cursor:pointer">
        <input type="checkbox" class="bt-entry-cb bt-entry-in-group" data-entryid="${e.id}" data-groupid="${g.id}" style="margin-top:2px" onchange="bulkCount()">
        <div style="font-size:13px" dir="auto">${_btTxt(e)}</div>
      </label>`).join('');
    return `<div style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 12px;margin-bottom:6px">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
        <input type="checkbox" class="bt-group-cb" data-groupid="${g.id}" onchange="bulkToggleGroup(this)">
        <div><div style="font-weight:700;color:var(--accent);font-size:13px">${esc(g.name)||'Без названия'}</div><div style="font-size:11px;color:var(--t3)">${gEntries.length} записей — весь раздел</div></div>
      </label>
      ${itemRows ? `<div style="margin-top:4px">${itemRows}</div>` : ''}
    </div>`;
  }).join('');
  const ungrouped = entries.filter(e=>!groups.some(g=>g.id===e.groupId)); // и записи «Без раздела»
  const entryBlocks = ungrouped.map(e => `<label style="display:flex;align-items:flex-start;gap:8px;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 12px;cursor:pointer;margin-bottom:6px">
      <input type="checkbox" class="bt-entry-cb" data-entryid="${e.id}" style="margin-top:2px" onchange="bulkCount()">
      <div style="font-size:13px" dir="auto">${_btTxt(e)}</div>
    </label>`).join('');
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px 20px 16px;width:100%;max-width:420px;max-height:80vh;display:flex;flex-direction:column;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:4px;flex-shrink:0">Что перенести?</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:8px;flex-shrink:0">Отметьте «весь раздел» целиком или только нужные записи внутри</div>
    ${entries.length ? `<label style="display:flex;align-items:center;gap:8px;padding:9px 12px;margin-bottom:8px;border:1px solid rgba(232,197,106,.4);border-radius:var(--rsm);background:rgba(232,197,106,.08);cursor:pointer;flex-shrink:0"><input type="checkbox" id="bt-all" onchange="bulkSelectAll(this)"> <span style="font-size:14px;font-weight:700;color:var(--accent)">Выбрать все (${entries.length})</span></label>` : ''}
    <div style="flex:1;min-height:0;overflow-y:auto">
    ${groupBlocks}
    ${entryBlocks}
    ${!groups.length && !ungrouped.length ? '<div style="color:var(--t3);font-size:13px">Нет записей</div>' : ''}
    </div>
    <div id="bt-count" style="font-size:12px;color:var(--t3);margin-top:8px;flex-shrink:0">Выбрано: 0</div>
    <div style="display:flex;gap:8px;margin-top:8px;flex-shrink:0">
      <button onclick="document.getElementById('bulk-transfer-ov')?.remove()" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer">Отмена</button>
      <button onclick="confirmBulkSelection('${cardId}')" style="flex:1;background:var(--accent);border:none;color:#0f0f0f;font-weight:700;border-radius:var(--rsm);padding:11px;cursor:pointer">Далее →</button>
    </div>
  </div>`;
  document.body.appendChild(div);
}
// 31 декабря (почта, этап 3): «✉ Написать письмо» из карточки личного кабинета — отмеченные записи → текст письма, их файлы → вложения,
// тема = название карточки; письмо связывается с карточкой (окно письма — app-mail-compose.js через mcMailApi.compose)
function mcCardMail(cardId) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const atOf = e => [...(e.sessionAtts||[]), ...(e.attachments||[])].filter(a => a && a.data);
  const entries = (card.entries||[]).filter(e => (e.text && stripTags(e.text).trim()) || atOf(e).length);
  const div = document.createElement('div');
  div.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px');
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px 20px 16px;width:100%;max-width:440px;max-height:80vh;display:flex;flex-direction:column;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:4px">✉ Письмо из карточки</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:8px">Отмеченные записи — в текст письма, их файлы — во вложения</div>
    ${entries.length ? `<label style="display:flex;align-items:center;gap:8px;padding:8px 12px;margin-bottom:8px;border:1px solid rgba(232,197,106,.4);border-radius:var(--rsm);background:rgba(232,197,106,.08);cursor:pointer"><input type="checkbox" id="cm-all" checked> <span style="font-size:14px;font-weight:700;color:var(--accent)">Все записи (${entries.length})</span></label>` : ''}
    <div style="flex:1;min-height:0;overflow-y:auto">${entries.map(e => { const n = atOf(e).length; return `<label style="display:flex;align-items:flex-start;gap:8px;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:9px 12px;cursor:pointer;margin-bottom:6px"><input type="checkbox" class="cm-e" data-eid="${esc(e.id)}" checked style="margin-top:2px"><div style="font-size:13px;min-width:0" dir="auto">${e.done ? '✔ ' : ''}${esc(stripTags(e.text||'')) || '📎'}${n ? ` <span style="color:var(--t3);font-size:11px">📎 ${n}</span>` : ''}</div></label>`; }).join('') || '<div style="color:var(--t3);font-size:13px">Записей нет — письмо будет только с темой</div>'}</div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button type="button" data-a="no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer;font-family:inherit">Отмена</button>
      <button type="button" data-a="ok" style="flex:1;background:var(--accent);border:none;color:#0f0f0f;font-weight:700;border-radius:var(--rsm);padding:11px;cursor:pointer;font-family:inherit">Далее → письмо</button>
    </div></div>`;
  document.body.appendChild(div);
  const all = div.querySelector('#cm-all');
  if(all) all.onchange = () => div.querySelectorAll('.cm-e').forEach(c => { c.checked = all.checked; });
  div.addEventListener('change', e => { if(all && e.target.classList.contains('cm-e')) { const L = [...div.querySelectorAll('.cm-e')]; all.checked = L.every(c => c.checked); all.indeterminate = !all.checked && L.some(c => c.checked); } });
  div.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if(e.target !== div && !b) return;
    if(e.target === div || b.dataset.a === 'no') { div.remove(); return; }
    const on = new Set([...div.querySelectorAll('.cm-e:checked')].map(c => c.dataset.eid));
    const sel = entries.filter(x => on.has(x.id)), seen = new Set(), files = [];
    sel.forEach(x => atOf(x).forEach(a => { if(!seen.has(a.data)) { seen.add(a.data); files.push({ name: a.name || 'файл', data: a.data, size: a.size || 0, src: 'card' }); } }));
    const text = sel.map(x => stripTags(x.text||'').trim()).map((t, k) => t ? (sel[k].done ? '✔ ' : '') + t : '').filter(Boolean).join('\n');
    div.remove();
    const o = { subject: card.title || '', text, files, card: { space: card.space_id || currentSpaceId, card: card.id, title: card.title || '' } };
    if(!window.mcMailApi) await new Promise(r => { const sc = document.createElement('script'); sc.src = 'app-mail-eml.js'; sc.onload = r; sc.onerror = r; document.head.appendChild(sc); });
    if(window.mcMailApi) window.mcMailApi.compose(o); else toast('Почта не загружена', true);
  });
}
function bulkToggleGroup(cb) {
  const groupId = cb.dataset.groupid;
  document.querySelectorAll(`.bt-entry-in-group[data-groupid="${groupId}"]`).forEach(item => {
    item.checked = cb.checked;
    item.disabled = cb.checked;
  });
  bulkCount();
}
// «Выбрать все»: все разделы целиком и все записи вне разделов
function bulkSelectAll(cb) {
  const on = cb.checked; // запоминаем сразу: bulkCount по ходу пересчитывает саму галочку «Выбрать все»
  document.querySelectorAll('#bulk-transfer-ov .bt-entry-cb:not(.bt-entry-in-group)').forEach(e => { e.checked = on; });
  document.querySelectorAll('#bulk-transfer-ov .bt-group-cb').forEach(g => { g.checked = on; bulkToggleGroup(g); });
  bulkCount();
}
function bulkCount() {
  const ov = document.getElementById('bulk-transfer-ov'); if(!ov) return;
  const all = ov.querySelectorAll('.bt-entry-cb'), on = ov.querySelectorAll('.bt-entry-cb:checked');
  const c = document.getElementById('bt-count'); if(c) c.textContent = 'Выбрано: ' + on.length + ' из ' + all.length;
  const a = document.getElementById('bt-all'); if(a) a.checked = all.length > 0 && on.length === all.length;
}
function confirmBulkSelection(cardId) {
  const checkedGroupIds = [...document.querySelectorAll('.bt-group-cb:checked')].map(cb=>cb.dataset.groupid);
  // индивидуальные записи — кроме тех, что уже покрыты выбором целого раздела (чтобы не задваивать)
  const entryIds = [...document.querySelectorAll('.bt-entry-cb:checked')]
    .filter(cb => !(cb.classList.contains('bt-entry-in-group') && checkedGroupIds.includes(cb.dataset.groupid)))
    .map(cb=>cb.dataset.entryid);
  if(!entryIds.length && !checkedGroupIds.length) { toast('Выбери хотя бы одну запись или раздел', true); return; }
  document.getElementById('bulk-transfer-ov')?.remove();
  moveEntry(cardId, {entryIds, groupIds: checkedGroupIds});
}

// ── Перенос в мультикарточку / из неё: выбор раздела, распаковка раздела ──
let moveTargetGroup = null, moveSecUnpack = false, moveSecConvert = false;
function mvSecReset() { moveTargetGroup = null; moveSecUnpack = false; moveSecConvert = false; }
function mvSecUI(targetCard, spaceId) {
  mvSecReset();
  const sp = spaces.find(s => s.id === spaceId); if(sp && (sp.type === 'family' || sp.type === 'group')) return; // чаты — как раньше
  const box = document.getElementById('move-confirm-block'); if(!box || !targetCard) return;
  const tg = targetCard.entryGroups || [], singles = (moveSelection.entryIds || []).length > 0, secs = (moveSelection.groupIds || []).length > 0;
  const chip = (id, name, on) => `<button type="button" data-mvg="${id}" onclick="mvSecPick(this)" style="background:${on ? 'rgba(232,197,106,.15)' : 'var(--s2)'};border:1px solid ${on ? 'var(--accent)' : 'var(--b1)'};color:${on ? 'var(--accent)' : 'var(--t1)'};border-radius:14px;padding:6px 12px;font-size:13px;cursor:pointer;font-family:inherit">${esc(name || 'Без названия')}</button>`;
  let h = '';
  if(tg.length && singles) {
    moveTargetGroup = { id: tg[0].id };
    h += `<div style="font-size:12px;color:var(--t3);margin:12px 0 6px">В какой раздел карточки «${esc(targetCard.title || '')}»</div>
      <div id="mv-sec-chips" style="display:flex;flex-wrap:wrap;gap:6px">${tg.map((g, i) => chip(g.id, g.name, i === 0)).join('')}<button type="button" onclick="mvSecNew(this)" style="background:transparent;border:1px dashed var(--b2);color:var(--accent);border-radius:14px;padding:6px 12px;font-size:13px;cursor:pointer;font-family:inherit">＋ Новый раздел</button></div>`;
  }
  if(!tg.length && secs) {
    moveSecUnpack = true;
    const r = (v, t, d, on) => `<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;cursor:pointer;font-size:13px;color:var(--t1)"><input type="radio" name="mv-sec-mode" value="${v}"${on ? ' checked' : ''} onchange="mvSecMode(this.value)" style="margin-top:3px"><span>${t}<br><span style="font-size:11px;color:var(--t3)">${d}</span></span></label>`;
    h += `<div style="font-size:12px;color:var(--t3);margin:12px 0 4px">Карточка «${esc(targetCard.title || '')}» без разделов</div>` +
      r('unpack', 'Распаковать раздел в обычные записи', 'вид карточки не меняется', true) +
      r('convert', 'Сделать карточку мультикарточкой', 'её прежние записи соберутся в раздел «Общее»', false);
  }
  if(h) box.insertAdjacentHTML('afterbegin', '<div id="move-sec-block">' + h + '</div>');
}
function mvSecPick(btn) {
  moveTargetGroup = { ...(moveTargetGroup && moveTargetGroup.isNew && moveTargetGroup.id === btn.dataset.mvg ? moveTargetGroup : {}), id: btn.dataset.mvg };
  document.querySelectorAll('#mv-sec-chips [data-mvg]').forEach(b => { const on = b === btn; b.style.background = on ? 'rgba(232,197,106,.15)' : 'var(--s2)'; b.style.borderColor = on ? 'var(--accent)' : 'var(--b1)'; b.style.color = on ? 'var(--accent)' : 'var(--t1)'; });
}
async function mvSecNew(btn) {
  const n = ((await mcPrompt('Название нового раздела:')) || '').trim(); if(!n) return;
  const id = uid();
  btn.insertAdjacentHTML('beforebegin', `<button type="button" data-mvg="${id}" onclick="mvSecPick(this)" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:14px;padding:6px 12px;font-size:13px;cursor:pointer;font-family:inherit">${esc(n)}</button>`);
  moveTargetGroup = { id, name: n, isNew: true };
  mvSecPick(btn.previousElementSibling);
}
function mvSecMode(v) { moveSecUnpack = v === 'unpack'; moveSecConvert = v === 'convert'; }

// ── Окно переноса: автопрокрутка к следующему выбору и «＋ Новый кабинет / ＋ Новая рубрика» ──
function mvScrollTo(target) {
  setTimeout(() => {
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    const box = document.querySelector('#move-entry-dialog > div'); if(!el || !box || !el.offsetParent) return;
    box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 10, behavior: 'smooth' });
  }, 60);
}
const _mvBtnCss = 'background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit';
const _mvNewCss = 'background:transparent;border:1px dashed var(--b2);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--accent);cursor:pointer;text-align:left;font-family:inherit';
function mvNewSpace(cardId) {
  const dlg = document.getElementById('move-entry-dialog'), ov = document.getElementById('create-space-ov');
  if(!dlg || !ov || typeof openCreateSpace !== 'function') return;
  const before = new Set(spaces.map(s => s.id)), z = ov.style.zIndex;
  ov.style.zIndex = '2100'; dlg.style.display = 'none'; // окно переноса прячем, пока создаётся кабинет («назад» закроет окно создания)
  openCreateSpace();
  if(window._mcCopyPersonal) { const _t = document.getElementById('new-space-type'); if(_t) { _t.value = 'personal'; _t.dispatchEvent(new Event('change')); } } // копия из чата — только в личный
  const t = setInterval(() => {
    const created = spaces.find(s => !before.has(s.id)), open = ov.classList.contains('on');
    if(open && !created) return;
    clearInterval(t); ov.style.zIndex = z;
    if(!document.body.contains(dlg)) return;
    dlg.style.display = 'flex';
    if(!created) return;
    const list = document.getElementById('move-space-list'), plus = document.getElementById('move-space-new');
    const b = document.createElement('button');
    b.style.cssText = _mvBtnCss; b.textContent = (created.type === 'family' ? '👨‍👩‍👧' : '🗂️') + ' ' + created.name;
    b.setAttribute('onclick', `selectMoveSpace('${cardId}','${created.id}',this)`); // как у остальных кнопок: подсветка сбрасывается по [onclick*=selectMoveSpace]
    if(list && plus) list.insertBefore(b, plus);
    selectMoveSpace(cardId, created.id, b);
  }, 300);
}
function mvNewCat(cardId, spaceId) {
  const pal = (typeof COLORS !== 'undefined' && COLORS.length) ? COLORS : ['#e8c56a','#e8a63a','#e86060','#e85bb0','#c05be8','#a07de8','#5b9ee8','#5bc8e8','#5be8d0','#5bb87a','#8ee85b','#c8e85b'];
  let color = pal[0];
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  d.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:18px;max-width:360px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:12px">Новая рубрика</div>
    <input id="mv-cat-name" dir="auto" placeholder="Название рубрики" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 12px;font-size:15px;color:var(--t1);font-family:inherit">
    <div style="font-size:12px;color:var(--t3);margin:12px 0 6px">Цвет</div>
    <div class="pal" id="mv-cat-pal">${pal.map((c, i) => `<div class="swatch${i ? '' : ' on'}" data-c="${c}" style="background:${c}"></div>`).join('')}</div>
    <div style="display:flex;gap:8px;margin-top:16px"><button type="button" class="btn-s" style="flex:1" data-x="0">Отмена</button><button type="button" class="btn-p" style="flex:1" data-x="1">Создать</button></div></div>`;
  document.body.appendChild(d);
  const inp = d.querySelector('#mv-cat-name'); setTimeout(() => inp.focus(), 60);
  d.querySelectorAll('[data-c]').forEach(sw => sw.onclick = () => { color = sw.dataset.c; d.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === sw)); });
  d.querySelector('[data-x="0"]').onclick = () => d.remove();
  d.onclick = e => { if(e.target === d) d.remove(); };
  const save = async (force) => {
    const nm = inp.value.trim(); if(!nm) { inp.focus(); return; }
    // рубрики выбранного кабинета — из списка в окне переноса
    const _btns = [...(document.querySelectorAll('#move-cat-list button') || [])].filter(b => b.id !== 'move-cat-new');
    const _names = _btns.map(b => b.textContent.trim());
    const _sim = force === true ? null : (typeof catFindSimilar === 'function' ? catFindSimilar(nm, _names) : null);
    if(_sim) {
      d.remove();
      catSimilarAsk(nm, _sim, name => { const b = _btns.find(x => x.textContent.trim() === name); if(b) b.click(); }, () => save(true));
      return;
    }
    d.remove();
    try {
      if(spaceId === currentSpaceId) {
        if(!cats.some(c => c.name === nm)) { const cat = { name: nm, color }; cats.push(cat); await dbAddCat(cat); if(typeof renderCats === 'function') renderCats(); }
      } else { // рубрика в другом кабинете — так же, как dbAddCat, но со своим space_id
        const cat = { name: nm, color, space_id: spaceId }; cat.catKey = catKey(spaceId, nm);
        try { await local.put('categories', cat); } catch(_) {}
        const { catKey: _ck, ...catSrv } = cat; // catKey — только локальный ключ, на сервере такого столбца нет
        if(navigator.onLine) { const { error } = await sb.from('categories').insert(catSrv); if(error && error.code !== '23505') { toast('Рубрика «' + nm + '» не сохранилась на сервере: ' + (error.message || error.code), true); await queueOp({ type: 'insert_cat', data: cat }); } }
        else await queueOp({ type: 'insert_cat', data: cat });
      }
    } catch(e) { toast('Не удалось создать рубрику: ' + e.message, true); return; }
    const list = document.getElementById('move-cat-list'), plus = document.getElementById('move-cat-new'); if(!list) return;
    list.querySelectorAll('div').forEach(x => { if(/Нет рубрик/.test(x.textContent)) x.remove(); });
    const b = document.createElement('button');
    b.style.cssText = _mvBtnCss; b.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:6px"></span>${esc(nm)}`;
    b.onclick = () => selectMoveCat(cardId, spaceId, nm, b);
    if(plus) list.insertBefore(b, plus); else list.appendChild(b);
    toast('✓ Рубрика «' + nm + '» создана');
    selectMoveCat(cardId, spaceId, nm, b);
  };
  d.querySelector('[data-x="1"]').onclick = () => save();
  inp.onkeydown = e => { if(e.key === 'Enter') save(); };
}

function moveEntry(cardId, selection, opts) {
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  window._mcCopyPersonal = !!(opts && opts.copyPersonal); // этап 5, п. 5.2: из чата — копия в личный кабинет (тем же окном, что и перенос)
  const _cp = window._mcCopyPersonal;
    moveSelection = typeof selection === 'string' ? {entryIds:[selection], groupIds:[]} : selection;
  moveAssignedTo = null; moveAssignedCompletions = null; moveDeleteSource = false; moveTargetCard = null; moveSessionNote = ''; moveDeadline = ''; mvSecReset();
  const div = document.createElement('div');
  div.id = 'move-entry-dialog';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  const spaceList = spaces.filter(s=>s.id!==currentSpaceId && (!_cp || (s.type==='personal' && s.status!=='closed'))).map(s=>
    `<button onclick="selectMoveSpace('${cardId}','${s.id}',this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">${s.type==='family'?'👨‍👩‍👧':'🗂️'} ${esc(s.name)}</button>`
  ).join('');
  const n = moveSelection.entryIds.length + moveSelection.groupIds.length;
  const _famLike = t => t==='family' || t==='group';
  const _curFam = _famLike(currentSpace?.type);
  const _chatGroups = spaces.filter(s => _famLike(s.type) && s.status!=='closed');
  _mecSpace = null; _mecTarget = null;
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;width:100%;max-width:420px;max-height:80vh;overflow-y:auto">
    <div style="font-size:16px;font-weight:700;margin-bottom:4px">${_cp ? '📋 Копировать в личный кабинет' : `Перенести${n>1?` (${n})`:' запись'}`}</div>
    ${_cp ? `<div style="font-size:12px;color:var(--t3);margin:4px 0 12px">Сообщение и его файлы скопируются, в чате всё останется как было.</div>` : `<label style="display:flex;align-items:center;gap:8px;margin:8px 0 10px;font-size:13px;color:var(--t2);cursor:pointer">
      <input type="checkbox" id="move-delete-source" onchange="moveDeleteSource=this.checked">
      Стереть в источнике после переноса
    </label>
    <div style="font-size:13px;color:var(--t2);margin-bottom:6px">Текст-обращение (необязательно)</div>
    <textarea id="move-session-note" oninput="moveSessionNote=this.value" placeholder="Привет, вот три пункта…" style="width:100%;min-height:50px;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 10px;font-size:13px;color:var(--t1);font-family:inherit;resize:vertical;margin-bottom:14px;box-sizing:border-box"></textarea>`}
    ${(!_cp && !_curFam && _chatGroups.length) ? `<label style="display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:13px;color:var(--t1);cursor:pointer"><input type="checkbox" id="me-to-chat" onchange="mecToggleChat(this.checked)"> Отправить в общий кабинет</label>` : ''}
    <div id="me-normal">
    <div style="font-size:13px;color:var(--t2);margin-bottom:8px">${_cp ? 'Личный кабинет' : 'Кабинет'}</div>
    ${(_cp && !spaceList) ? `<div style="font-size:13px;color:var(--t3);margin-bottom:8px">Личного кабинета пока нет — создайте его кнопкой ниже.</div>` : ''}
    <div id="move-space-list" style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">
      ${_cp ? '' : `<button onclick="selectMoveSpace('${cardId}','${currentSpaceId}',this)" style="background:var(--s2);border:1px solid var(--accent);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--accent);cursor:pointer;text-align:left;font-family:inherit">📂 Текущий кабинет</button>`}
      ${spaceList}
      <button id="move-space-new" onclick="mvNewSpace('${cardId}')" style="${_mvNewCss}">＋ Новый кабинет</button>
    </div>
    <div id="move-cat-lbl" style="font-size:13px;color:var(--t2);margin-bottom:8px">Рубрика</div>
    <div style="display:flex;flex-direction:column;gap:6px" id="move-cat-list"></div>
    <div id="move-assign-block"></div>
    <div id="move-card-list" style="margin-top:12px;display:flex;flex-direction:column;gap:6px"></div>
    <div id="move-confirm-block"></div>
    </div>
    <div id="me-chat" style="display:none">
      <div style="font-size:13px;color:var(--t2);margin-bottom:8px">Общий кабинет</div>
      <div id="mec-groups" style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">${_chatGroups.map(s=>`<button onclick="mecSelectGroup('${cardId}','${s.id}',this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">👨‍👩‍👧 ${esc(s.name)}</button>`).join('')}</div>
      <div id="mec-chats" style="display:flex;flex-direction:column;gap:6px"></div>
      <div id="mec-assign-slot"></div>
      <div id="mec-confirm"></div>
    </div>
    <button onclick="document.getElementById('move-entry-dialog')?.remove()" style="width:100%;margin-top:12px;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer">Отмена</button>
  </div>`;
  document.body.appendChild(div);
}

// Если запись уходит в групповой кабинет и адресат не выбран — переспросить, чтобы не пропустить
function moveAssignGuard(spaceId, next) {
  const sp = spaces.find(s => s.id === spaceId);
  if(!sp || !(sp.type==='family' || sp.type==='group')) return false;
  if(moveAssignedTo !== null || window._moveAssignAsked) return false;
  document.getElementById('move-assign-ask')?.remove();
  const ov = document.createElement('div');
  ov.id = 'move-assign-ask';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2300;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:6px">Кому адресована запись?</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:16px">Вы не выбрали, кому из участников кабинета она предназначена. Выбрать сейчас?</div>
    <div style="display:flex;gap:8px">
      <button type="button" id="ma-no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Нет, никому</button>
      <button type="button" id="ma-yes" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Выбрать</button>
    </div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#ma-yes').onclick = () => {
    ov.remove();
    const b = document.getElementById('move-assign-block');
    if(b) { b.scrollIntoView({block:'center', behavior:'smooth'}); b.style.outline = '2px solid var(--accent)'; b.style.borderRadius = '8px'; setTimeout(()=>{ b.style.outline = ''; }, 1800); }
  };
  ov.querySelector('#ma-no').onclick = () => { ov.remove(); window._moveAssignAsked = true; next(); };
  return true;
}

function renderMoveAssignBlock(targetSpace, chatParticipants) {
  const block = document.getElementById('move-assign-block'); if(!block) return;
  window._moveAssignAsked = false;
  moveAssignedTo = null; moveAssignedCompletions = null; moveDeadline = '';
  if(!targetSpace || !(targetSpace.type==='family' || targetSpace.type==='group')) { block.innerHTML = ''; return; }
  // Живой список участников группы, а не устаревший снимок chatParticipants на момент создания чата
  const pool = (targetSpace.members||[]).map(m=>m.name);
  block.innerHTML = `<div style="margin:12px 0">
    <div style="font-size:13px;color:var(--t2);margin-bottom:8px">Назначить (участники этого чата)</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px">
      <button type="button" class="move-assign-btn on" data-val="" onclick="moveToggleAssign(this,'',event)" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:var(--accent);color:#0f0f0f;cursor:pointer">👤 Никому</button>
      <button type="button" class="move-assign-btn" data-val="all" onclick="moveToggleAssign(this,'all',event)" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:transparent;color:var(--t2);cursor:pointer">👥 Все</button>
      ${pool.map(name=>`<button type="button" class="move-assign-btn" data-val="${esc(name)}" onclick="moveToggleAssign(this,'${esc(name)}',event)" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:transparent;color:var(--t2);cursor:pointer">${(typeof mcAvatar==='function'?mcAvatar({name,spaceId:targetSpace.id,size:15,style:'margin-right:4px'}):'')}${esc(aliasedName(name))}</button>`).join('')}
    </div>
    <div style="font-size:13px;color:var(--t2);margin:12px 0 6px">⏰ Срок выполнения задач (необязательно)</div>
    <div style="display:flex;gap:8px;align-items:center">
      <input type="date" id="move-deadline" oninput="moveDeadline=this.value" onchange="moveDeadline=this.value" style="flex:1;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 10px;font-size:14px;color:var(--t1);font-family:inherit">
      <button type="button" onclick="const i=document.getElementById('move-deadline');i.value='';moveDeadline=''" title="Без срока" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 10px;color:var(--t2);cursor:pointer">✕</button>
    </div>
    <div style="font-size:11px;color:var(--t3);margin-top:4px">Срок получат все переносимые задачи. Пусто — у задач останутся их сроки.</div>
  </div>`;
  block.dataset.pool = JSON.stringify(pool);
}

function moveToggleAssign(btn, val, event) {
  event.stopPropagation();
  if(val === '') window._moveAssignAsked = true; // «Никому» выбрано осознанно
  const wrap = document.getElementById('move-assign-block');
  const allBtns = wrap.querySelectorAll('.move-assign-btn');
  if(val === '' || val === 'all') {
    allBtns.forEach(b => { b.style.background='transparent'; b.style.color='var(--t2)'; b.classList.remove('on'); });
    btn.style.background = 'var(--accent)'; btn.style.color = '#0f0f0f'; btn.classList.add('on');
  } else {
    const noneBtns = wrap.querySelectorAll('[data-val=""], [data-val="all"]');
    noneBtns.forEach(b => { b.style.background='transparent'; b.style.color='var(--t2)'; b.classList.remove('on'); });
    btn.classList.toggle('on');
    btn.style.background = btn.classList.contains('on') ? 'var(--accent)' : 'transparent';
    btn.style.color = btn.classList.contains('on') ? '#0f0f0f' : 'var(--t2)';
  }
  const onVals = [...wrap.querySelectorAll('.move-assign-btn.on')].map(b=>b.dataset.val).filter(v=>v);
  const pool = JSON.parse(wrap.dataset.pool || '[]');
  if(onVals.includes('all')) {
    moveAssignedTo = 'all';
    moveAssignedCompletions = pool.map(name=>({name, done:false}));
  } else if(onVals.length > 1) {
    moveAssignedTo = 'all';
    moveAssignedCompletions = onVals.map(name=>({name, done:false}));
  } else if(onVals.length === 1) {
    moveAssignedTo = onVals[0];
    moveAssignedCompletions = null;
  } else {
    moveAssignedTo = null; moveAssignedCompletions = null;
  }
}

async function selectMoveSpace(cardId, spaceId, btn) {
  document.querySelectorAll('[onclick*="selectMoveSpace"]').forEach(b=>b.style.borderColor='var(--b1)');
  btn.style.borderColor = 'var(--accent)';
  document.getElementById('move-assign-block').innerHTML = '';
  document.getElementById('move-confirm-block').innerHTML = '';
  moveTargetCard = null;
  const catListEl = document.getElementById('move-cat-list');
  const cardListEl = document.getElementById('move-card-list');
  cardListEl.innerHTML = '';
  if(spaceId === currentSpaceId) {
    catListEl.innerHTML = cats.map(c=>`<button onclick="selectMoveCat('${cardId}','${spaceId}','${esc(c.name)}',this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c.color||'#888'};margin-right:8px"></span>${esc(c.name)}</button>`).join('');
  } else {
    catListEl.innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка...</div>';
    try {
      const {data} = await sb.from('categories').select('*').eq('space_id', spaceId);
      const spaceCats = data||[];
      catListEl.innerHTML = spaceCats.length
        ? spaceCats.map(c=>`<button onclick="selectMoveCat('${cardId}','${spaceId}','${esc(c.name)}',this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c.color||'#888'};margin-right:8px"></span>${esc(c.name)}</button>`).join('')
        : '<div style="font-size:13px;color:var(--t3)">Нет рубрик</div>';
    } catch(e) { catListEl.innerHTML = '<div style="font-size:13px;color:var(--red)">Ошибка загрузки</div>'; }
  }
  if(document.getElementById('move-cat-list') === catListEl) {
    catListEl.insertAdjacentHTML('beforeend', `<button id="move-cat-new" onclick="mvNewCat('${cardId}','${spaceId}')" style="${_mvNewCss}">＋ Новая рубрика</button>`);
    mvScrollTo('move-cat-lbl');
  }
}

async function selectMoveCat(cardId, spaceId, catName, btn) {
  document.querySelectorAll('#move-cat-list button').forEach(b=>b.style.background='var(--s2)');
  if(btn) btn.style.background='var(--s3,rgba(255,255,255,.1))';
  const cardListEl = document.getElementById('move-card-list'); if(!cardListEl) return;
  document.getElementById('move-assign-block').innerHTML = '';
  document.getElementById('move-confirm-block').innerHTML = '';
  moveTargetCard = null;
  let targetCards = [];
  if(spaceId === currentSpaceId) {
    targetCards = cards.filter(c=>c.category===catName && c.id!==cardId && c.status!=='done').map(c=>({id:c.id, title:c.title, chatParticipants:c.chatParticipants, entryGroups:c.entryGroups||[]}));
  } else {
    cardListEl.innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка...</div>';
    try {
      const {data} = await sb.from('cards').select('id,title,chatParticipants,entryGroups').eq('space_id', spaceId).eq('category', catName).neq('status','done');
      targetCards = data||[];
    } catch(e) { cardListEl.innerHTML = '<div style="font-size:13px;color:var(--red)">Ошибка загрузки</div>'; return; }
  }
  window._moveTargetCards = targetCards;
  const _tSpM = spaces.find(s=>s.id===spaceId), _multiOk = !(_tSpM && (_tSpM.type==='family'||_tSpM.type==='group'));
  const _newMultiBtn = _multiOk ? `<button onclick="createCardAndMove('${cardId}','${spaceId}','${esc(catName)}',true)" style="${_mvNewCss}">＋ Новая мультикарточка</button>` : '';
  const _newCardBtn = `<button onclick="createCardAndMove('${cardId}','${spaceId}','${esc(catName)}')" style="background:transparent;border:1px dashed var(--b2);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--accent);cursor:pointer;text-align:left;font-family:inherit">＋ Новая карточка…</button>`;
  cardListEl.innerHTML = targetCards.length
    ? `<div style="font-size:12px;color:var(--t3);margin-bottom:4px">Выбери карточку:</div>` +
      targetCards.map((c,i)=>`<button onclick="selectMoveTarget('${cardId}','${spaceId}',${i},this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">${esc(c.title)}</button>`).join('') + _newCardBtn + _newMultiBtn
    : `<div style="font-size:13px;color:var(--t3);margin-bottom:8px">Нет карточек в этой рубрике</div>
   <button onclick="createCardAndMove('${cardId}','${spaceId}','${esc(catName)}')" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px 14px;font-size:14px;font-weight:700;cursor:pointer;width:100%">＋ Создать карточку и перенести</button>${_newMultiBtn ? '<div style="height:6px"></div>' + _newMultiBtn : ''}`;
  renderMoveAssignBlock(spaces.find(s=>s.id===spaceId)); // «Кому из группы» — для новой и для существующей карточки в групповом кабинете
  mvScrollTo(cardListEl);
}

function selectMoveTarget(cardId, spaceId, idx, btn) {
  document.querySelectorAll('#move-card-list button').forEach(b=>b.style.borderColor='var(--b1)');
  if(btn) btn.style.borderColor='var(--accent)';
  const targetCard = (window._moveTargetCards||[])[idx];
  if(!targetCard) return;
  moveTargetCard = {id: targetCard.id, spaceId};
  const targetSpace = spaces.find(s=>s.id===spaceId);
  document.getElementById('move-confirm-block').innerHTML = `<button onclick="confirmMove('${cardId}')" style="width:100%;margin-top:10px;background:var(--accent);border:none;color:#0f0f0f;font-weight:700;border-radius:var(--rsm);padding:11px;cursor:pointer">Перенести</button>`;
  mvSecUI(targetCard, spaceId); // мультикарточка: выбор раздела / распаковка
  mvScrollTo('move-confirm-block');
}

// ── Окно «Сроки сегодня» (по нажатию на пуш о нескольких записях) ──
let _dueRows = [];
async function openDueDialog() {
  const ids = spaces.filter(s => s.type==='personal' && s.status!=='closed').map(s => s.id);
  let list = [];
  try {
    const { data, error } = await sb.from('cards').select('*').in('space_id', ids).not('deadline','is',null).neq('status','done');
    if(error) throw error;
    list = data || [];
  } catch(e) {
    try { list = (await local.getAll('cards')).filter(c => ids.includes(c.space_id) && c.deadline && c.status!=='done'); } catch(_) { list = []; }
  }
  const t = today();
  _dueRows = [];
  list.forEach(c => (c.entries||[]).forEach(e => { if(e && !e.done && e.text && e.deadline && String(e.deadline).slice(0,10) <= t) _dueRows.push({ c, e }); }));
  _dueRows.sort((a,b) => String(a.e.deadline).localeCompare(String(b.e.deadline)));
  if(!_dueRows.length) { toast('Сегодня сроков нет'); return; }
  renderDueDialog();
}
function renderDueDialog() {
  document.getElementById('due-ov')?.remove();
  if(!_dueRows.length) { toast('✓ Все записи отмечены'); return; }
  const t = today();
  const nCards = new Set(_dueRows.map(r => r.c.id)).size;
  const ov = document.createElement('div');
  ov.id = 'due-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;width:100%;max-width:420px;max-height:80vh;overflow-y:auto;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:2px">Сроки сегодня</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:10px">${_dueRows.length} зап. в ${nCards} карт.</div>
    ${_dueRows.map((r,i) => {
      const dl = String(r.e.deadline).slice(0,10);
      const late = dl < t;
      return `<div style="display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-top:1px solid var(--b1)">
        <div onclick="dueDone(${i})" style="width:18px;height:18px;border-radius:4px;border:2px solid var(--t2);flex-shrink:0;margin-top:1px;cursor:pointer"></div>
        <div style="flex:1;min-width:0"><div style="font-size:13px;word-break:break-word" dir="auto">${esc(stripTags(r.e.text))}</div><div style="font-size:11px;color:var(--t3)">${esc(r.c.title||'')}</div></div>
        <div style="font-size:11px;color:${late?'var(--red)':'var(--accent)'};white-space:nowrap">${late?'просрочено':'сегодня'}</div>
        <button onclick="dueOpen(${i})" style="background:none;border:none;color:var(--accent);font-size:18px;cursor:pointer;padding:0 2px" title="Открыть карточку">›</button>
      </div>`;
    }).join('')}
    <button onclick="document.getElementById('due-ov').remove()" style="width:100%;margin-top:14px;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer;font-family:inherit">Закрыть</button>
  </div>`;
  document.body.appendChild(ov);
}
async function dueDone(i) {
  const r = _dueRows[i]; if(!r) return;
  const { c, e } = r;
  e.done = true;
  const act = (c.entries||[]).filter(x => !x.done && x.deadline).map(x => x.deadline).sort();
  c.deadline = act[0] || null;
  if(!c.pinned && (c.entries||[]).length && (c.entries||[]).every(x => x.done)) {
    c.status = 'done';
    c.history = [...(c.history||[]), { date: nowStr(), text: 'Все записи выполнены → Готово', type: 'status' }];
  }
  const loc = cards.find(x => x.id === c.id);
  if(loc && loc !== c) Object.assign(loc, c);
  _dueRows = _dueRows.filter(x => x !== r);
  renderDueDialog();
  try { await dbUpdate(c); } catch(err) { toast('Ошибка синхронизации', true); }
  try { render(); } catch(_) {}
}
async function dueOpen(i) {
  const r = _dueRows[i]; if(!r) return;
  document.getElementById('due-ov')?.remove();
  await setCurrentSpace(r.c.space_id, true);
  setTimeout(() => openView(r.c.id), 300);
}

// ── Записи карточки → одним списком в чат группы (с адресатом) ──
let _mecSpace = null, _mecTarget = null, _mecChats = [];
function mecToggleChat(on) {
  document.getElementById('me-normal').style.display = on ? 'none' : 'block';
  document.getElementById('me-chat').style.display = on ? 'block' : 'none';
  const block = document.getElementById('move-assign-block');
  if(block) {
    block.innerHTML = ''; moveAssignedTo = null; moveAssignedCompletions = null; moveTargetCard = null;
    if(on) document.getElementById('mec-assign-slot').appendChild(block);
    else { const list = document.getElementById('move-card-list'); list.parentNode.insertBefore(block, list); }
  }
}
async function mecSelectGroup(cardId, spaceId, btn) {
  _mecSpace = spaceId; _mecTarget = null;
  document.querySelectorAll('#mec-groups button').forEach(b=>{ b.style.borderColor='var(--b1)'; b.style.color='var(--t1)'; });
  if(btn){ btn.style.borderColor='var(--accent)'; btn.style.color='var(--accent)'; }
  document.getElementById('mec-confirm').innerHTML = '';
  document.getElementById('move-assign-block').innerHTML = '';
  const box = document.getElementById('mec-chats');
  box.innerHTML = '<div style="font-size:13px;color:var(--t3)">Загрузка чатов…</div>';
  let list = [];
  try {
    const { data } = await sb.from('cards').select('id,title,chatParticipants,chatStatus,status').eq('space_id', spaceId);
    list = (data||[]).filter(c => Array.isArray(c.chatParticipants) && c.chatStatus !== 'closed' && c.status !== 'done');
  } catch(e) { box.innerHTML = '<div style="font-size:13px;color:var(--red)">Ошибка загрузки</div>'; return; }
  _mecChats = list;
  mvScrollTo(box);
  const card = cards.find(c=>c.id===cardId);
  box.innerHTML = `<div style="font-size:13px;color:var(--t2);margin:4px 0 2px">Чат</div>` +
    list.map((c,i)=>`<button onclick="mecPick('${cardId}',${i},this)" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--t1);cursor:pointer;text-align:left;font-family:inherit">${esc(c.title)}</button>`).join('') +
    `<button onclick="mecPick('${cardId}',-1,this)" style="background:transparent;border:1px dashed var(--b2);border-radius:var(--rsm);padding:10px 14px;font-size:14px;color:var(--accent);cursor:pointer;text-align:left;font-family:inherit">＋ Новый чат «${esc(card?.title||'')}»</button>`;
}
function mecPick(cardId, idx, btn) {
  _mecTarget = idx >= 0 ? { type:'existing', card:_mecChats[idx] } : { type:'new' };
  document.querySelectorAll('#mec-chats button').forEach(b=>{ b.style.borderColor = b.style.borderStyle==='dashed' ? 'var(--b2)' : 'var(--b1)'; });
  if(btn) btn.style.borderColor = 'var(--accent)';
  renderMoveAssignBlock(spaces.find(s=>s.id===_mecSpace));
  document.getElementById('mec-confirm').innerHTML = `<div style="background:rgba(232,197,106,.12);border:1px solid rgba(232,197,106,.3);color:var(--accent);border-radius:var(--rsm);padding:9px 11px;font-size:12px;line-height:1.5;margin-top:10px">Все участники чата увидят эти записи.</div>
    <button onclick="mecSend('${cardId}')" style="width:100%;margin-top:10px;background:var(--accent);border:none;color:#0f0f0f;font-weight:700;border-radius:var(--rsm);padding:11px;cursor:pointer">Отправить в чат</button>`;
  mvScrollTo('mec-confirm');
}
async function mecSend(cardId) {
  const fromCard = cards.find(c=>c.id===cardId);
  const sp = spaces.find(s=>s.id===_mecSpace);
  if(!fromCard || !sp || !_mecTarget) return;
  if(moveAssignGuard(sp.id, () => mecSend(cardId))) return;
  const me = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
  window._cloneFailed = 0;
  toast('⏳ Отправляю…');
  const {entries: movedEntries} = await collectMoveEntries(fromCard, sp.id);
  if(!movedEntries.length) { toast('Нечего отправлять', true); return; }
  let chatCard = null;
  try {
    if(_mecTarget.type === 'existing') {
      const { data, error } = await sb.from('cards').select('*').eq('id', _mecTarget.card.id).single();
      if(error || !data) throw new Error('Чат не найден');
      chatCard = data;
      const { error: ue } = await sb.from('cards').update({ entries: [...movedEntries, ...(data.entries||[])] }).eq('id', data.id);
      if(ue) throw ue;
    } else {
      chatCard = {
        id: uid(), title: fromCard.title, category: '', status: 'in_progress', space_id: sp.id, created_at: today(),
        entries: movedEntries, entryGroups: [], attachments: [], history: [], body: '',
        created_by: me, chatParticipants: (sp.members||[]).map(m=>m.name)
      };
      const { error: ie } = await sb.from('cards').insert(chatCard);
      if(ie) throw ie;
    }
  } catch(e) { toast('Ошибка: ' + (e.message||e), true); return; }
  document.getElementById('move-entry-dialog')?.remove();
  stripMovedFromSource(fromCard);
  try {
    if(moveDeleteSource && (fromCard.entries||[]).length === 0 && (await mcAsk('Карточка «' + fromCard.title + '» пуста. Удалить её?', 'Удалить', 'Оставить', true))) deleteCardById(fromCard.id);
    else { fromCard.deadline = ([...(fromCard.entries||[])].filter(e => !e.done && e.deadline).map(e => e.deadline).sort()[0]) || null; await dbUpdate(fromCard); }
  } catch(e) {}
  render(); try { openView(cardId); } catch(e) {}
  toast('✓ Отправлено в чат «' + (chatCard.title||'') + '»' + (moveDeleteSource ? '' : ', у тебя осталось') + (window._cloneFailed ? ' (файлов не скопировано: ' + window._cloneFailed + ')' : ''));
  try {
    if(typeof notifyUsers === 'function') {
      const low = s => String(s||'').trim().toLowerCase();
      let names = null;
      if(moveAssignedTo && moveAssignedTo !== 'all') names = [moveAssignedTo];
      else if(moveAssignedTo === 'all' && moveAssignedCompletions) names = moveAssignedCompletions.map(c=>c.name);
      const part = Array.isArray(chatCard.chatParticipants) ? chatCard.chatParticipants.map(low) : null;
      const ids = [...new Set((sp.members||[]).filter(m => m.user_id && m.user_id !== currentUser?.id && (names ? names.map(low).includes(low(m.name)) : (!part || part.includes(low(m.name))))).map(m => m.user_id))];
      const first = movedEntries.find(e=>e.text);
      const txt = (moveSessionNote.trim() || (first ? stripTags(first.text) : 'Новые записи')) + (movedEntries.length > 1 ? ` (+${movedEntries.length-1})` : '');
      if(ids.length) await notifyUsers(ids, '💬 ' + chatCard.title, `{{name}}: ${txt}`.slice(0,90), currentUser?.id, me, `https://vales-chayv.github.io/check-list/?openSpace=${sp.id}&openCard=${chatCard.id}`);
    }
  } catch(e) {}
}

async function collectMoveEntries(fromCard, targetSpaceId) {
  const _tSp = spaces.find(x => x.id === targetSpaceId);
  const _toChat = !!_tSp && (_tSp.type === 'family' || _tSp.type === 'group');
  const picked = [];
  const movedGroups = [];
  const groupIdMap = {}; // старый groupId (в источнике) -> новый groupId (в цели)
  const sharedSessionId = uid();
  const sessMap = {}; // старый sessionId -> новый (для переноса в личный кабинет)
  const sessionCreator = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
  let isFirst = true;
  const _mvCache = new Map(); // адрес исходного файла → его копия
  const _mvClone = async list => { const out = []; for(const a of list) { if(!a || !a.data) { out.push(a); continue; } if(!_mvCache.has(a.data)) _mvCache.set(a.data, (await cloneAttList([a]))[0]); out.push(_mvCache.get(a.data)); } return out; };

  const sourceGroups = (fromCard.entryGroups||[]).filter(g => moveSelection.groupIds.includes(g.id));
  const _mvUnpack = !_toChat && moveSecUnpack;            // раздел → обычные записи
  const _mvTg = (!_toChat && moveTargetGroup) || null;     // отдельные записи → выбранный раздел цели
  sourceGroups.forEach(g => {
    const newId = uid();
    groupIdMap[g.id] = newId;
    if(!_mvUnpack) movedGroups.push({id: newId, name: g.name});
  });
  if(_mvTg && _mvTg.isNew) movedGroups.push({id: _mvTg.id, name: _mvTg.name});
  // Если переносим целый раздел и не ввели свой текст-обращение — используем название раздела как заголовок сообщения в чате
  const autoNote = (!moveSessionNote.trim() && sourceGroups.length) ? sourceGroups[0].name : '';

  for(const e of (fromCard.entries||[])) {
    const fromSelectedGroup = e.groupId && moveSelection.groupIds.includes(e.groupId);
    if(moveSelection.entryIds.includes(e.id) || fromSelectedGroup) {
      // в личный кабинет записи переносятся теми же «стикерами», что и были (с разделительной полосой между ними);
      // в чат всё уходит одним сообщением
      const _ssid = e.sessionId || e.id;
      if(!_toChat && !(_ssid in sessMap)) sessMap[_ssid] = uid();
      const copy = _toChat ? {
        ...e, id: uid(),
        groupId: fromSelectedGroup ? groupIdMap[e.groupId] : undefined,
        sessionId: sharedSessionId,
        sessionCreator,
        sessionNote: isFirst ? (moveSessionNote.trim() || autoNote || e.sessionNote || null) : null,
        // этап 5, п. 8.1: файлы КАЖДОЙ записи (раньше — только первой). Свои файлы записи остаются и у неё (связь «задача — файл»),
        // а показываются в сообщении через sessionAtts (одинаковые файлы стикер показывает один раз)
        attachments: [...(e.attachments||[])],
        sessionAtts: [...(e.attachments||[]), ...(e.sessionAtts||[])].filter((a, i, arr) => a && a.data && arr.findIndex(x => x && x.data === a.data) === i)
      } : {
        ...e, id: uid(),
        groupId: fromSelectedGroup ? (_mvUnpack ? undefined : groupIdMap[e.groupId]) : (_mvTg ? _mvTg.id : undefined),
        sessionId: sessMap[_ssid],
        sessionCreator: e.sessionCreator || sessionCreator,
        sessionNote: isFirst ? (moveSessionNote.trim() || autoNote || e.sessionNote || null) : (e.sessionNote || null),
        sessionAtts: (e.sessionAtts && e.sessionAtts.length) ? e.sessionAtts : (isFirst ? (e.attachments||[]) : [])
      };
      isFirst = false;
      if(_toChat) delete copy.flag; // в чате отметок нет
      if(_toChat && moveDeadline && copy.text) copy.deadline = moveDeadline; // этап 5: срок задач, выбранный при переносе в чат
      // один и тот же файл копируется в облаке один раз, даже если он и у записи, и в сообщении (иначе появлялись дубликаты)
      if((copy.attachments||[]).length) copy.attachments = await _mvClone(copy.attachments);
      if((copy.sessionAtts||[]).length) copy.sessionAtts = await _mvClone(copy.sessionAtts);
      if(moveAssignedTo !== null) { copy.assigned_to = moveAssignedTo; copy.completions = moveAssignedCompletions; copy.done = false; }
      if(window._mcCopyPersonal) { copy.assigned_to = null; copy.completions = null; copy.done = false; delete copy.plainMsg; } // копия из чата в личный — обычная запись
      picked.push(copy);
    }
  }
  return { entries: picked, groups: movedGroups };
}

function stripMovedFromSource(fromCard) {
  if(!moveDeleteSource) return;
  fromCard.entries = (fromCard.entries||[]).filter(e =>
    !moveSelection.entryIds.includes(e.id) && !(e.groupId && moveSelection.groupIds.includes(e.groupId))
  );
  if(moveSelection.groupIds.length) {
    fromCard.entryGroups = (fromCard.entryGroups||[]).filter(g => !moveSelection.groupIds.includes(g.id));
  }
}

async function confirmMove(fromCardId) {
  const fromCard = cards.find(c=>c.id===fromCardId); if(!fromCard || !moveTargetCard) return;
  if(moveAssignGuard(moveTargetCard.spaceId, () => confirmMove(fromCardId))) return;
  const {entries: movedEntries, groups: movedGroups} = await collectMoveEntries(fromCard, moveTargetCard.spaceId);
  if(!movedEntries.length) { toast('Нечего переносить', true); return; }
  stripMovedFromSource(fromCard);
  document.getElementById('move-entry-dialog')?.remove();
  try {
    if(moveTargetCard.spaceId === currentSpaceId) {
      const toCard = cards.find(c=>c.id===moveTargetCard.id);
      if(!toCard) { toast('Карточка не найдена', true); return; }
      if(moveSecConvert && !(toCard.entryGroups||[]).length) { const _gid = uid(); toCard.entries = (toCard.entries||[]).map(x => x.groupId ? x : {...x, groupId: _gid}); toCard.entryGroups = [{id: _gid, name: 'Общее'}]; }
      toCard.entries = [...movedEntries, ...(toCard.entries||[])];
      toCard.entryGroups = [...(toCard.entryGroups||[]), ...movedGroups];
      toCard.deadline = ([...toCard.entries].filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort()[0]) || toCard.deadline || null;
      await dbUpdate(toCard);
    } else {
      const {data:toCardData} = await sb.from('cards').select('*').eq('id', moveTargetCard.id).single();
      if(!toCardData) { toast('Карточка не найдена', true); return; }
      if(moveSecConvert && !(toCardData.entryGroups||[]).length) { const _gid = uid(); toCardData.entries = (toCardData.entries||[]).map(x => x.groupId ? x : {...x, groupId: _gid}); toCardData.entryGroups = [{id: _gid, name: 'Общее'}]; }
      const updatedEntries = [...movedEntries, ...(toCardData.entries||[])];
      const updatedGroups = [...(toCardData.entryGroups||[]), ...movedGroups];
      const _newDl = ([...updatedEntries].filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort()[0]) || toCardData.deadline || null;
      await sb.from('cards').update({entries: updatedEntries, entryGroups: updatedGroups, deadline: _newDl}).eq('id', moveTargetCard.id);
    }
    if(window._mcCopyPersonal) { // копия из чата: источник не трогаем и не предлагаем удалить
      window._mcCopyPersonal = false;
      const _sp = spaces.find(x => x.id === moveTargetCard.spaceId);
      toast('✓ Скопировано в «' + (_sp?.name || 'личный кабинет') + '»');
      return;
    }
    if(moveDeleteSource && (fromCard.entries||[]).length === 0 && (await mcAsk('Карточка «' + fromCard.title + '» пуста. Удалить её?', 'Удалить', 'Оставить', true))) {
      deleteCardById(fromCard.id);
    } else {
      await dbUpdate(fromCard);
    }
    render(); openView(fromCardId);
    toast('✓ Перенесено');
    if(!moveDeleteSource) askDeleteMoved(fromCardId, JSON.parse(JSON.stringify(moveSelection)));
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

// Если «Стереть в источнике» не было отмечено — спросить после переноса
function askDeleteMoved(fromCardId, sel) {
  document.getElementById('del-moved-ov')?.remove();
  const n = (sel.entryIds||[]).length + (sel.groupIds||[]).length;
  const ov = document.createElement('div');
  ov.id = 'del-moved-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2200;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:6px">Удалить записи при переносе?</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:16px">Перенесённое (${n}) уже скопировано. В этой карточке его можно убрать.</div>
    <div style="display:flex;gap:8px">
      <button type="button" id="dm-no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Оставить</button>
      <button type="button" id="dm-yes" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Да, удалить</button>
    </div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#dm-no').onclick = () => ov.remove();
  ov.querySelector('#dm-yes').onclick = () => {
    // второй вопрос: защита от случайного (инстинктивного) нажатия — кнопки меняются местами, 0,8 с неактивны
    ov.firstElementChild.innerHTML = `<div style="font-size:16px;font-weight:700;margin-bottom:6px">Вы уверены?</div>
      <div style="font-size:13px;color:var(--t2);margin-bottom:16px">Записи (${n}) будут удалены из этой карточки. Копия уже лежит в новом месте.</div>
      <div style="display:flex;gap:8px">
        <button type="button" id="dm-sure" disabled style="flex:1;background:rgba(232,96,96,.12);border:1px solid rgba(232,96,96,.4);color:var(--red);border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;opacity:.4">Да, удалить</button>
        <button type="button" id="dm-keep" disabled style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit;opacity:.4">Нет, оставить</button>
      </div>`;
    const sure = ov.querySelector('#dm-sure'), keep = ov.querySelector('#dm-keep');
    setTimeout(() => { [sure, keep].forEach(b => { b.disabled = false; b.style.opacity = ''; }); }, 800);
    keep.onclick = () => ov.remove();
    sure.onclick = () => doDelete();
  };
  const doDelete = async () => {
    ov.remove();
    const c = cards.find(x => x.id === fromCardId); if(!c) return;
    const prevSel = moveSelection, prevDel = moveDeleteSource;
    moveSelection = sel; moveDeleteSource = true;
    stripMovedFromSource(c);
    moveSelection = prevSel; moveDeleteSource = prevDel;
    if((c.entries||[]).length === 0 && (await mcAsk('Карточка «' + c.title + '» пуста. Удалить её?', 'Удалить', 'Оставить', true))) { closeView && closeView(); deleteCardById(c.id); return; }
    c.deadline = ([...(c.entries||[])].filter(e => !e.done && e.deadline).map(e => e.deadline).sort()[0]) || null;
    try { await dbUpdate(c); } catch(e) { toast('Ошибка', true); }
    render(); openView(fromCardId);
    toast('✓ Записи удалены из источника');
  };
}

async function createCardAndMove(fromCardId, spaceId, catName, multi) {
  const fromCard = cards.find(c=>c.id===fromCardId); if(!fromCard) return;
  if(moveAssignGuard(spaceId, () => createCardAndMove(fromCardId, spaceId, catName, multi))) return;
  const title = await mcPrompt(multi ? 'Название новой мультикарточки:' : 'Название новой карточки:');
  if(!title) return;
  // мультикарточка: отдельные записи ложатся в раздел (целые разделы остаются разделами)
  let _mSec = null;
  if(multi && (moveSelection.entryIds||[]).length) {
    const sn = await mcPrompt('Раздел для перенесённых записей:', 'Общее'); if(sn === null) return;
    _mSec = { id: uid(), name: sn.trim() || 'Общее' };
  }
  mvSecReset(); // выбор раздела относился к другой (существующей) карточке
  const {entries: movedEntries, groups: movedGroups} = await collectMoveEntries(fromCard, spaceId);
  if(_mSec) { movedEntries.forEach(e => { if(!e.groupId) e.groupId = _mSec.id; }); movedGroups.unshift(_mSec); }
  if(!movedEntries.length) { toast('Нечего переносить', true); return; }
  const targetSpace = spaces.find(s=>s.id===spaceId);
  const isChat = targetSpace?.type==='family' || targetSpace?.type==='group';
  const newCard = {
    id:uid(), title, category:catName, status:'in_progress', space_id:spaceId, created_at:today(),
    entries:movedEntries, entryGroups:movedGroups, attachments:[], history:[],
    created_by:localStorage.getItem('mc_current_member')||currentUser?.display_name||'',
    chatParticipants: isChat ? (targetSpace.members||[]).map(m=>m.name) : undefined
  };
  stripMovedFromSource(fromCard);
  try {
    await sb.from('cards').insert(newCard);
    if(window._mcCopyPersonal) { // копия из чата: источник не трогаем
      window._mcCopyPersonal = false;
      if(spaceId===currentSpaceId) cards.unshift(newCard);
      document.getElementById('move-entry-dialog')?.remove();
      toast('✓ Скопировано в «' + (targetSpace?.name || 'личный кабинет') + '»: ' + title);
      return;
    }
    if(moveDeleteSource && (fromCard.entries||[]).length === 0 && (await mcAsk('Карточка «' + fromCard.title + '» пуста. Удалить её?', 'Удалить', 'Оставить', true))) {
      deleteCardById(fromCard.id);
    } else {
      await dbUpdate(fromCard);
    }
    if(spaceId===currentSpaceId) { cards.unshift(newCard); }
    document.getElementById('move-entry-dialog')?.remove();
    render(); openView(fromCardId);
    toast('✓ Карточка создана и запись перенесена');
    if(!moveDeleteSource) askDeleteMoved(fromCardId, JSON.parse(JSON.stringify(moveSelection)));
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
				
function openVideoViewer(src) {
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.95);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<video controls autoplay playsinline src="${src}" style="max-width:100%;max-height:90vh;border-radius:8px"></video>`;
  div.onclick = e => { if(e.target===div) div.remove(); };
  document.body.appendChild(div);
  const v = div.querySelector('video');
  if(v) v.addEventListener('error', function onVErr() {
    // 17 декабря (шаг 3б): первая ошибка закрытого хранилища — приложение пробует временную ссылку (app-media), ждём её
    if(v.dataset.mcSig === '1' && !v.dataset.mcSig2) { v.dataset.mcSig2 = '1'; return; }
    v.removeEventListener('error', onVErr);
    // формат не поддерживается (например WMV) или нет связи: вместо чёрного окна показываем подсказку и ссылку
    const box = document.createElement('div');
    box.style.cssText = 'max-width:320px;text-align:center;color:#fff;font:15px/1.5 system-ui,sans-serif';
    box.innerHTML = '<div style="font-size:42px;margin-bottom:8px">🎞</div><div style="font-weight:700;margin-bottom:6px">Не удалось воспроизвести ролик</div><div style="opacity:.75;font-size:13px;margin-bottom:14px">Возможно, формат не поддерживается этим устройством (например WMV) или нет связи.</div>';
    const link = document.createElement('a');
    link.href = src; link.target = '_blank'; link.rel = 'noopener'; link.setAttribute('download', '');
    link.textContent = '⬇ Скачать файл';
    link.style.cssText = 'display:inline-block;background:#fff;color:#111;padding:10px 18px;border-radius:12px;font-weight:700;text-decoration:none';
    box.appendChild(link);
    v.replaceWith(box);
  });
  if(v) { const pr = v.play(); if(pr && pr.catch) pr.catch(() => { v.muted = true; v.play().catch(() => {}); }); }
}
async function restoreCard(id) {
  const card = cards.find(c=>c.id===id); if(!card) return;
  card.status = 'in_progress';
  card.history = [...(card.history||[]), {date:nowStr(), text:'Возвращена в работу', type:'status'}];
  render(); openView(id);
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
}
// ── Интервальное напоминание на карточке: каждый день с 07:00 до 23:00, пока не выключено ──
function intervalTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
}
function intervalRunActive(card) {
  const r = card && card.reminder && card.reminder.intervalRun;
  return (r && r.everyMin) ? r : null;
}
function openIntervalPicker(id) {
  const card = cards.find(c=>c.id===id); if(!card) return;
  if(intervalRunActive(card)) { stopCardInterval(id); return; }
  document.getElementById('interval-pick-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'interval-pick-ov';
  // 22 декабря (этап 9, 1.1): z-index:2000 строкой — окно закрывается Esc на ПК и «назад» на телефоне
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:20px');
  ov.onclick = e => { if(e.target === ov) ov.remove(); };
  const b = m => `<button onclick="startCardInterval('${id}',${m})" style="background:var(--s1);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:10px 14px;font-size:14px;cursor:pointer;font-family:inherit">${m<60?m+' мин':(m/60)+' ч'}</button>`;
  ov.innerHTML = `<div style="background:var(--s2);border:1px solid var(--accent);border-radius:var(--r);padding:18px;max-width:340px;width:100%">
    <div style="font-size:15px;font-weight:700;margin-bottom:4px">⏱ Напоминать каждые…</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:12px">Каждый день с 07:00 до 23:00, пока не выключишь</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${b(15)}${b(30)}${b(60)}${b(120)}</div>
    <div style="display:flex;gap:8px;align-items:center">
      <input id="interval-pick-custom" type="number" min="5" max="720" placeholder="Своё (мин, от 5)" style="flex:1;font-size:13px">
      <button onclick="startCardInterval('${id}', parseInt(document.getElementById('interval-pick-custom').value))" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px 14px;font-size:13px;font-weight:700;cursor:pointer">OK</button>
    </div>
  </div>`;
  document.body.appendChild(ov);
}
async function startCardInterval(id, mins) {
  const card = cards.find(c=>c.id===id); if(!card) return;
  if(!mins || mins < 5 || mins > 720) { toast('Укажи от 5 до 720 минут', true); return; }
  document.getElementById('interval-pick-ov')?.remove();
  const _run = { everyMin: mins, startedAt: new Date().toISOString(), day: intervalTodayKey() };
  if(window.mcAlarmsStart) { try { const _tk = await window.mcAlarmsStart(card, _run); if(_tk) _run.localToken = _tk; } catch(e) {} }
  card.reminder = { ...(card.reminder||{}), intervalRun: _run };
  render(); openView(id);
  toast('⏱ Напоминания каждые ' + mins + ' мин — ежедневно с 07:00 до 23:00');
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
}
async function stopCardInterval(id) {
  const card = cards.find(c=>c.id===id); if(!card) return;
  try { await window.mcAlarmsCancel?.(id); } catch(e) {}
  card.reminder = { ...(card.reminder||{}), intervalRun: null };
  render(); openView(id);
  toast('Интервальные напоминания выключены');
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
}

async function toggleToday(id) {
  const card = cards.find(c=>c.id===id); if(!card) return;
  card.today = !card.today;
  render(); openView(id);
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
}

async function copyEntryToPersonal(cardId, entryId) {
  // этап 5, п. 5.2: раньше копия уходила в несуществующий кабинет 'personal' и терялась.
  // Теперь — то же окно, что и перенос из личного: выбор личного кабинета, рубрики и карточки (или новой). Копируется всё сообщение с файлами.
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const entry = (card.entries||[]).find(e=>e.id===entryId); if(!entry) return;
  const sid = entry.sessionId || entry.id;
  const ids = (card.entries||[]).filter(e => (e.sessionId || e.id) === sid).map(e => e.id);
  moveEntry(cardId, { entryIds: ids.length ? ids : [entryId], groupIds: [] }, { copyPersonal: true });
}

async function downloadEntryAttachments(cardId, entryId) {
  // этап 5, п. 5.3: файлы берём у всего сообщения (стикера), а не только у строки с ⋮ — раньше выходило «Нет вложений»
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const entry = (card.entries||[]).find(e=>e.id===entryId); if(!entry) return;
  const sid = entry.sessionId || entry.id, seen = new Set(), atts = [];
  (card.entries||[]).filter(e => (e.sessionId || e.id) === sid).forEach(e => [...(e.sessionAtts||[]), ...(e.attachments||[])].forEach(a => { if(a && a.data && !seen.has(a.data)) { seen.add(a.data); atts.push(a); } }));
  if(!atts.length) { toast('В этом сообщении нет файлов', true); return; }
  const nameOf = (a, i) => { let n = String(a.name || ('файл_' + (i + 1))).replace(/[\\/:*?"<>|]/g, '_'); if(!/\.[a-z0-9]{2,5}$/i.test(n)) { const m = String(a.data).split('?')[0].match(/\.([a-z0-9]{2,5})$/i); if(m) n += '.' + m[1]; } return n; };
  const blobOf = async a => { try { if(typeof mcLocalBlob === 'function') { const b = await mcLocalBlob(a.data); if(b) return b; } } catch(e) {} const r = await fetch(a.data); if(!r.ok) throw new Error(r.status); return r.blob(); };
  // APK: в выбранную папку телефона, а если её нет — «Поделиться» (несколько файлов — одним ZIP)
  const _native = typeof window.isNativeApp === 'function' && window.isNativeApp();
  if(_native) {
    toast(atts.length > 1 ? `Готовлю файлы… (${atts.length})` : 'Готовлю файл…');
    try {
      const folder = (window.mcSysFolder && window.mcSysFolder.available) ? await window.mcSysFolder.ensure() : null;
      if(folder) {
        let ok = 0;
        for(let i = 0; i < atts.length; i++) { try { const b = await blobOf(atts[i]); await window.mcSysFolder.write(folder, nameOf(atts[i], i), b.type || atts[i].type || 'application/octet-stream', b); ok++; } catch(e) {} }
        toast(ok ? `✓ Сохранено в папку «${folder.name}»: ${ok}` : 'Не удалось сохранить файлы', !ok);
        return;
      }
      if(atts.length === 1) { await mcLinkOpenLocal(await blobOf(atts[0]), nameOf(atts[0], 0)); return; }
      if(typeof JSZip !== 'undefined') {
        const zip = new JSZip(), used = new Set();
        for(let i = 0; i < atts.length; i++) { let nm = nameOf(atts[i], i); while(used.has(nm.toLowerCase())) nm = nm.replace(/(\.[^.]*)?$/, m => '_' + (i + 1) + m); used.add(nm.toLowerCase()); zip.file(nm, await blobOf(atts[i])); }
        await mcLinkOpenLocal(await zip.generateAsync({ type: 'blob' }), String(card.title || 'Чат').replace(/[\\/:*?"<>|]/g, '_') + '.zip');
        return;
      }
      for(let i = 0; i < atts.length; i++) await mcLinkOpenLocal(await blobOf(atts[i]), nameOf(atts[i], i));
    } catch(e) { toast('Не удалось сохранить: ' + (e.message || e), true); }
    return;
  }
  // ПК: один файл — сразу, несколько — одним ZIP
  const save = (blob, nm) => { const u = URL.createObjectURL(blob); const l = document.createElement('a'); l.href = u; l.download = nm; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  try {
    if(atts.length === 1) { toast('Скачиваю…'); save(await blobOf(atts[0]), nameOf(atts[0], 0)); return; }
    if(typeof JSZip === 'undefined') { atts.forEach((a, i) => blobOf(a).then(b => save(b, nameOf(a, i))).catch(() => {})); return; }
    toast(`Собираю ZIP… (${atts.length})`);
    const zip = new JSZip(), used = new Set();
    for(let i = 0; i < atts.length; i++) {
      let nm = nameOf(atts[i], i); while(used.has(nm.toLowerCase())) nm = nm.replace(/(\.[^.]*)?$/, m => '_' + (i + 1) + m); used.add(nm.toLowerCase());
      zip.file(nm, await blobOf(atts[i]));
    }
    const d = new Date(), stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    save(await zip.generateAsync({ type: 'blob' }), String(card.title || 'Чат').replace(/[\\/:*?"<>|]/g, '_') + '_' + stamp + '.zip');
    toast('✓ Скачано: ' + atts.length + ' файлов в ZIP');
  } catch(e) { toast('Не удалось скачать: ' + (e.message || e), true); }
}

function toggleEntryMenu(btn, cardId, entryId) {
  // Close any open menus
  document.querySelectorAll('.entry-menu-popup').forEach(p=>p.remove());
  const wrap = btn.closest('.swipe-entry-wrap');
  const popup = document.createElement('div');
  popup.className = 'entry-menu-popup';
  popup.innerHTML = `
  ${(currentSpace?.type==='family'||currentSpace?.type==='group') ? `
    <button onclick="copyEntryToPersonal('${cardId}','${entryId}');this.closest('.entry-menu-popup').remove()" style="background:rgba(91,158,232,.85);border:none;border-radius:8px;width:40px;height:40px;font-size:20px;cursor:pointer" title="Копировать в личный">📋</button>
    <button onclick="downloadEntryAttachments('${cardId}','${entryId}');this.closest('.entry-menu-popup').remove()" style="background:rgba(91,184,122,.85);border:none;border-radius:8px;width:40px;height:40px;font-size:20px;cursor:pointer" title="Скачать">⬇️</button>
    ` : `
    <button onclick="toggleEntryFlag('${cardId}','${entryId}');this.closest('.entry-menu-popup').remove()" title="Отметить / снять отметку" style="background:rgba(232,197,106,.9);border:none;border-radius:8px;width:40px;height:40px;font-size:20px;cursor:pointer">🚩</button>
    <button onclick="deleteEntry('${cardId}','${entryId}');this.closest('.entry-menu-popup').remove()" style="background:rgba(232,96,96,.85);border:none;border-radius:8px;width:40px;height:40px;font-size:20px;cursor:pointer">🗑️</button>
    <button onclick="editEntry('${cardId}','${entryId}');this.closest('.entry-menu-popup').remove()" style="background:rgba(91,158,232,.85);border:none;border-radius:8px;width:40px;height:40px;font-size:20px;cursor:pointer">📝</button>
    <button onclick="moveEntry('${cardId}','${entryId}');this.closest('.entry-menu-popup').remove()" style="background:rgba(91,184,122,.85);border:none;border-radius:8px;width:40px;height:40px;font-size:20px;cursor:pointer">📤</button>
    `}
  `;
  wrap.style.position = 'relative';
  wrap.appendChild(popup);
  setTimeout(()=>document.addEventListener('click', function h(e){
    if(!popup.contains(e.target)&&e.target!==btn){popup.remove();document.removeEventListener('click',h);}
  }), 100);
}

function toggleCompletions(entryId) {
  const el = document.getElementById('comp_'+entryId);
  if(!el) return;
  el.style.display = el.style.display === 'none' ? 'flex' : 'none';
}

async function toggleMyCompletion(cardId, entryId, memberName) {
  if(cards.find(c=>c.id===cardId)?.chatStatus === 'closed') { toast('🔒 Чат закрыт — только просмотр', true); return; } // этап 5, п. 7.4
  const myName = localStorage.getItem('mc_current_member')||'';
  if(myName.toLowerCase() !== memberName.toLowerCase()) {
    toast('Это не твоя галочка', true); return;
  }
  const card = cards.find(c=>c.id===cardId); if(!card) return;
  const entry = (card.entries||[]).find(e=>e.id===entryId); if(!entry) return;
  let comp = (entry.completions||[]).find(c=>c.name.toLowerCase()===memberName.toLowerCase());
  if(!comp) { // этап 7, 3.3: меня не было в списке «для всех» — добавляем
    if(typeof mcChatMine === 'function' && !mcChatMine(card)) return;
    comp = { name: memberName, done: false };
    entry.completions = [...(entry.completions||[]), comp];
  }
  comp.done = !comp.done;
  entry.done = entry.completions.every(c=>c.done);
  // этап 5, п. 3.8: все отметились — срок этой задачи на обложке гаснет
  card.deadline = ([...(card.entries||[])].filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort()[0]) || null;
  render(); openView(cardId);
  try { await dbUpdate(card); } catch(e) { toast('Ошибка синхронизации', true); }
  if(comp.done && (currentSpace?.type==='family'||currentSpace?.type==='group') && typeof logEvent==='function') {
    logEvent(currentSpaceId, currentSpace?.name, 'task_done', `выполнил(а) «${entry.text||card.title}»`, cardId, memberName);
  }
}
function aeToggleAssign(btn, val, event) {
  event.stopPropagation();
  const wrap = btn.closest('div[style*="margin-top:6px"]');
  if(!wrap) return;
  const allBtns = wrap.querySelectorAll('.ae-assign-btn');
  if(val === '' || val === 'all') {
    allBtns.forEach(b => { b.style.background='transparent'; b.style.color='var(--t2)'; b.classList.remove('on'); });
    btn.style.background = 'var(--accent)'; btn.style.color = '#0f0f0f'; btn.classList.add('on');
  } else {
    const noneBtns = wrap.querySelectorAll('[data-val=""], [data-val="all"]');
    noneBtns.forEach(b => { b.style.background='transparent'; b.style.color='var(--t2)'; b.classList.remove('on'); });
    btn.classList.toggle('on');
    btn.style.background = btn.classList.contains('on') ? 'var(--accent)' : 'transparent';
    btn.style.color = btn.classList.contains('on') ? '#0f0f0f' : 'var(--t2)';
  }
}

// ═══════════════════════════════════════════
//  ИНДИКАТОР ЗАГРУЗКИ ФАЙЛОВ: капсула сверху → кружок в левом нижнем углу
// ═══════════════════════════════════════════
(function(){
  if(window._mcUpInit) return; window._mcUpInit = true;
  const orig = window.uploadToStorage;
  if(typeof orig !== 'function') return;
  const POS_KEY = 'mc_up_pos';
  let seq = 0, st = 'idle'; // idle | run | done | err
  let total = 0, finished = 0, started = 0, exp = 0, failed = [], doneJobs = [], endTimer = null, capTimer = null, capOpen = false;
  window.mcUpExpect = n => { exp += (n || 0); }; // сколько файлов выбрано сразу — чтобы счёт был «1 из 5», а не «1 из 1»
  let cap = null, dot = null;

  const curCtx = cardId => ({
    spaceId: (typeof currentSpaceId !== 'undefined') ? currentSpaceId : null,
    cardId: cardId || window._openViewId || ((typeof editId !== 'undefined') ? editId : null) || null
  });
  const inThatCard = t => !!t && !!t.cardId && t.cardId === window._openViewId &&
    ((typeof currentSpaceId === 'undefined') || t.spaceId === currentSpaceId) &&
    !!document.getElementById('view-ov') && document.getElementById('view-ov').classList.contains('on');

  // ── капсула загрузки: одна на всё. Сначала сверху, потом собирается в кружок, из кружка раскрывается на его месте ──
  let stage = null, flash = null, errMsg = '', fromTop = true, anim = false, panel = false, panelAt = 0, panelTm = null, lsTxt = '', scr = null;
  const CAPW = 250;
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  function ensureUI() {
    if(cap) return;
    const style = document.createElement('style');
    style.textContent = `
      #mc-up-cap{position:fixed;z-index:2500;background:var(--s2,#2a2a30);border:1.5px solid var(--accent,#e8c56a);overflow:hidden;cursor:pointer;box-sizing:border-box;display:none;box-shadow:0 6px 20px rgba(0,0,0,.55);touch-action:none;user-select:none;-webkit-user-select:none;transition:left .45s cubic-bezier(.4,0,.2,1),top .45s cubic-bezier(.4,0,.2,1),width .45s cubic-bezier(.4,0,.2,1),height .45s cubic-bezier(.4,0,.2,1),border-radius .45s cubic-bezier(.4,0,.2,1),border-color .3s,background .3s}
      #mc-up-cap.nt{transition:none}
      #mc-up-cap.ok{border-color:var(--green,#5bb87a)}
      #mc-up-cap.bad{border-color:var(--red,#e86060)}
      #mc-up-cap.ok.closed{background:var(--green,#5bb87a)}
      #mc-up-cap.bad.closed{background:var(--red,#e86060)}
      #mc-up-in{position:absolute;inset:0;padding:8px 16px;display:flex;flex-direction:column;justify-content:center;gap:6px;color:var(--t1,#eee);font-size:14px;transition:opacity .15s}
      #mc-up-cap.closed #mc-up-in{opacity:0;pointer-events:none}
      #mc-up-cap:not(.closed) #mc-up-in{opacity:1;transition:opacity .2s .25s}
      #mc-up-row{display:flex;align-items:center;gap:10px;white-space:nowrap}
      #mc-up-tx{overflow:hidden;text-overflow:ellipsis;min-width:0}
      #mc-up-pc{margin-left:auto;font-weight:600;color:var(--accent,#e8c56a);flex-shrink:0}
      #mc-up-cap.ok #mc-up-pc,#mc-up-cap.bad #mc-up-pc{display:none}
      #mc-up-sp{width:16px;height:16px;border:2px solid #555;border-top-color:var(--accent,#e8c56a);border-radius:50%;animation:mcupspin .8s linear infinite;flex-shrink:0}
      @keyframes mcupspin{to{transform:rotate(360deg)}}
      #mc-up-bar{height:4px;border-radius:2px;background:rgba(255,255,255,.18);overflow:hidden;flex-shrink:0}
      #mc-up-bar i{display:block;height:100%;background:var(--accent,#e8c56a);width:0;transition:width .3s}
      #mc-up-bar.ind i{width:38%;animation:mcupind 1.3s ease-in-out infinite}
      @keyframes mcupind{0%{margin-left:-38%}100%{margin-left:100%}}
      #mc-up-sub{font-size:12px;color:var(--t3,#a8a8a8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #mc-up-dl{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:var(--accent,#e8c56a);opacity:0;pointer-events:none;transition:opacity .15s}
      #mc-up-cap.closed #mc-up-dl{opacity:1;transition:opacity .2s .3s}
      #mc-up-cap.ok.closed #mc-up-dl,#mc-up-cap.bad.closed #mc-up-dl{color:#fff;font-size:20px}
      #mc-up-ring{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);pointer-events:none;opacity:0;transition:opacity .2s}
      #mc-up-cap.closed #mc-up-ring{opacity:1;transition:opacity .2s .3s}
      #mc-up-cap.ok #mc-up-ring,#mc-up-cap.bad #mc-up-ring{display:none}
      #mc-up-cap.closed.ok.pulse{animation:mcuppulse 1.6s ease-in-out infinite}
      @keyframes mcuppulse{0%,100%{box-shadow:0 6px 20px rgba(0,0,0,.6),0 0 0 0 rgba(91,184,122,.55)}50%{box-shadow:0 6px 20px rgba(0,0,0,.6),0 0 0 9px rgba(91,184,122,0)}}
      #mc-up-cap.pn{touch-action:auto;cursor:default}
      #mc-up-cap.pn #mc-up-in,#mc-up-cap.pn #mc-up-dl,#mc-up-cap.pn #mc-up-ring{opacity:0;pointer-events:none;transition:opacity .12s}
      #mc-up-ls{position:absolute;inset:0;display:flex;flex-direction:column;opacity:0;pointer-events:none;color:var(--t1,#eee);font-size:14px;transition:opacity .12s}
      #mc-up-cap.pn #mc-up-ls{opacity:1;pointer-events:auto;transition:opacity .2s .25s}
      #mc-up-scr{position:fixed;inset:0;z-index:2490;background:rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:opacity .3s}
      #mc-up-scr.on{opacity:1;pointer-events:auto}
      .mc-ls-h{display:flex;align-items:center;gap:8px;padding:12px 14px 6px;font-weight:700;font-size:15px;flex-shrink:0}
      .mc-ls-h .p{margin-left:auto;color:var(--t3,#a8a8a8);font-weight:500;font-size:13px}
      .mc-ls-h button{background:none;border:0;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:2px 4px}
      .mc-ls-bar{height:5px;border-radius:3px;background:rgba(255,255,255,.14);margin:0 14px 4px;overflow:hidden;flex-shrink:0}
      .mc-ls-bar i{display:block;height:100%;background:var(--accent,#e8c56a);border-radius:3px;transition:width .3s}
      .mc-ls-b{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:0 10px 12px;touch-action:pan-y;-webkit-overflow-scrolling:touch}
      .mc-ls-f{border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:9px 11px;margin-top:7px;display:flex;gap:10px;align-items:flex-start}
      .mc-ls-f[data-c]{cursor:pointer}
      .mc-ls-f.dim{opacity:.62}
      .mc-ls-ty{flex:0 0 auto;width:34px;height:34px;border-radius:8px;background:rgba(255,255,255,.08);display:grid;place-items:center;font-size:10px;font-weight:700;letter-spacing:.03em;color:var(--accent,#e8c56a)}
      .mc-ls-in{flex:1;min-width:0}
      .mc-ls-nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mc-ls-nm s{text-decoration:none;color:var(--t3,#a8a8a8);font-weight:400;font-size:11.5px;margin-left:6px}
      .mc-ls-st{font-size:12px;color:var(--t3,#a8a8a8);margin-top:2px}
      .mc-ls-st.e{color:var(--red,#e86060)} .mc-ls-st.g{color:var(--green,#5bb87a)}
      .mc-ls-go{flex:0 0 auto;align-self:center;opacity:.5;font-size:18px}
      .mc-ls-bt{display:flex;gap:6px;margin-top:7px}
      .mc-ls-bt button{font:inherit;font-size:12px;border:1px solid rgba(255,255,255,.25);background:none;color:inherit;border-radius:14px;padding:4px 11px;cursor:pointer}
      .mc-ls-ib{height:4px;border-radius:2px;background:rgba(255,255,255,.14);margin-top:7px;overflow:hidden}
      .mc-ls-ib i{display:block;height:100%;width:38%;background:var(--accent,#e8c56a);animation:mcupind 1.3s ease-in-out infinite}
      .mc-ls-t{font-size:11.5px;color:var(--t3,#a8a8a8);margin:12px 4px 0;display:flex;justify-content:space-between}
      .mc-ls-t button{background:none;border:0;color:inherit;text-decoration:underline;cursor:pointer;font-size:11.5px}`;
    document.head.appendChild(style);
    cap = document.createElement('div'); cap.id = 'mc-up-cap'; cap.className = 'closed nt';
    cap.innerHTML = '<svg id="mc-up-ring" viewBox="0 0 46 46"><circle cx="23" cy="23" r="20" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3.5"/><circle id="mc-up-rg" cx="23" cy="23" r="20" fill="none" stroke="#e8c56a" stroke-width="3.5" stroke-dasharray="125.7" stroke-dashoffset="125.7" stroke-linecap="round" style="transition:stroke-dashoffset .35s"/></svg>' +
      '<div id="mc-up-ls"></div><div id="mc-up-in"><div id="mc-up-row"><span id="mc-up-sp"></span><span id="mc-up-tx"></span><span id="mc-up-pc"></span></div><div id="mc-up-bar"><i></i></div><div id="mc-up-sub"></div></div><div id="mc-up-dl"></div>';
    scr = document.createElement('div'); scr.id = 'mc-up-scr'; document.body.appendChild(scr);
    scr.addEventListener('click', e => { e.stopPropagation(); if(Date.now() - panelAt > 450) closePanel(); });
    document.body.appendChild(cap);
    cap.addEventListener('click', lsClick);
    dot = cap; // старое имя: «кружок» теперь та же капсула в свёрнутом виде
    // перетаскивание кружка; короткое нажатие — действие
    let d = null;
    cap.addEventListener('pointerdown', e => {
      if(panel) return; // в списке нажатия обрабатывает сам список, а прокрутка пальцем должна работать
      d = { x0: e.clientX, y0: e.clientY, l0: dotPos.l, t0: dotPos.t, moved: false, closed: !capOpen };
      try { cap.setPointerCapture(e.pointerId); } catch(_) {}
    });
    cap.addEventListener('pointermove', e => {
      if(!d || !d.closed) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if(!d.moved && Math.hypot(dx, dy) > 6) d.moved = true;
      if(d.moved) { setDotPos(d.l0 + dx, d.t0 + dy); cap.classList.add('nt'); geom(); }
    });
    const end = e => {
      if(!d) return; const x = d; d = null; cap.classList.remove('nt');
      if(x.moved) { try { localStorage.setItem(POS_KEY, JSON.stringify({ l: dotPos.l / innerWidth, t: dotPos.t / innerHeight })); } catch(_) {} return; }
      if(e.type === 'pointerup') tap();
    };
    cap.addEventListener('pointerup', end); cap.addEventListener('pointercancel', end);
    cap.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); }); // нажатие целиком забирает капсула
    window.addEventListener('resize', () => { placeDot(); geom(); });
    placeDot();
  }
  let dotPos = { l: 12, t: 400 };
  let wf = 0; // сколько файлов ждёт Wi-Fi (нет активной загрузки: показываем кружок «📶»)
  const wfOn = () => st === 'idle' && !flash && wf > 0;
  function setDotPos(l, t) { dotPos.l = clampN(l, 4, innerWidth - 50); dotPos.t = clampN(t, 4, innerHeight - 50); }
  function placeDot() {
    let p = null; try { p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch(_) {}
    if(p && typeof p.l === 'number') setDotPos(p.l * innerWidth, p.t * innerHeight);
    else setDotPos(12, innerHeight - 46 - (innerWidth < 900 ? 92 : 24)); // по умолчанию — левый нижний угол
  }
  function mode() { return st === 'done' ? 'ok' : st === 'err' ? 'bad' : flash ? flash.cls : (stage && stage.bad) ? 'bad' : ''; }
  function geom() {
    if(!cap) return;
    const D = 46;
    if(capOpen && panel) {
      const w = Math.min(360, innerWidth - 16), h = clampN(Math.round(innerHeight * 0.62), 260, 460), bottom = dotPos.t + D;
      cap.style.width = w + 'px'; cap.style.height = h + 'px'; cap.style.left = clampN(dotPos.l, 8, innerWidth - w - 8) + 'px'; cap.style.top = clampN(bottom - h, 8, innerHeight - h - 8) + 'px'; cap.style.borderRadius = '18px'; return;
    }
    if(!capOpen) { cap.style.width = D + 'px'; cap.style.height = D + 'px'; cap.style.left = dotPos.l + 'px'; cap.style.top = dotPos.t + 'px'; cap.style.borderRadius = (D / 2) + 'px'; return; }
    const m = mode(), w = Math.min(CAPW, innerWidth - 16), h = (m === 'ok' || m === 'bad' || wfOn()) ? 44 : 84;
    let l, t;
    if(fromTop) { l = (innerWidth - w) / 2; t = 'calc(env(safe-area-inset-top,0px) + 10px)'; }
    else { l = clampN(dotPos.l, 8, innerWidth - w - 8); t = clampN(dotPos.t - (h - D), 8, innerHeight - h - 8) + 'px'; }
    cap.style.width = w + 'px'; cap.style.height = h + 'px'; cap.style.left = l + 'px'; cap.style.top = t; cap.style.borderRadius = (h === 44 ? 22 : 18) + 'px';
  }
  function paint() {
    if(st === 'idle' && !flash && !wf) return;
    ensureUI();
    const $ = id => document.getElementById(id), m = mode(), n = Math.min(finished + 1, total || 1), qt = m === 'ok' || m === 'bad' || wfOn();
    let title, right, sub, pct = null;
    if(st === 'done') { title = '✓ Загружено' + (total > 1 ? ' · ' + total + ' файла' : ''); right = ''; sub = ''; }
    else if(st === 'err') { title = '⚠ ' + (errMsg || 'Не загрузилось'); right = ''; sub = ''; }
    else if(flash) { title = flash.msg; right = ''; sub = ''; }
    else if(stage && stage.bad) { title = '⚠ ' + stage.title; right = ''; sub = ''; }
    else if(wfOn()) { title = '📶 Ждёт Wi-Fi: ' + wf; right = ''; sub = ''; }
    else {
      title = stage ? stage.title : 'Загружаю…';
      pct = stage && stage.pct != null ? stage.pct : (finished > 0 ? Math.round(finished / Math.max(1, total) * 100) : null);
      right = stage && stage.pct != null ? stage.pct + '%' : (total > 1 ? n + ' из ' + total : '');
      sub = stage && stage.sub ? stage.sub : (stage && stage.pct != null ? 'Файл ' + n + ' из ' + total + ' · можно сохранять карточку' : 'Можно ходить по кабинетам');
    }
    $('mc-up-tx').textContent = title; $('mc-up-pc').textContent = right; $('mc-up-sub').textContent = sub;
    $('mc-up-sp').style.display = qt ? 'none' : '';
    const bar = $('mc-up-bar'); bar.style.display = qt ? 'none' : ''; $('mc-up-sub').style.display = bar.style.display;
    bar.classList.toggle('ind', pct == null); bar.firstChild.style.width = pct == null ? '' : pct + '%';
    $('mc-up-rg').style.strokeDashoffset = (125.7 * (1 - (pct == null ? 0.08 : pct / 100))) + '';
    $('mc-up-dl').textContent = m === 'ok' ? '✓' : m === 'bad' ? '!' : wfOn() ? '📶' : (pct != null ? Math.round(pct) + '%' : (total > 1 ? n + '/' + total : ''));
    cap.classList.toggle('closed', !capOpen); cap.classList.toggle('ok', m === 'ok'); cap.classList.toggle('bad', m === 'bad'); cap.classList.toggle('pulse', st === 'done');
    cap.style.display = 'block';
    cap.classList.toggle('pn', panel);
    if(panel) lsPaint();
    geom();
  }
  // файлы, которые ждут Wi-Fi (вызывает модуль фоновой загрузки): без активной загрузки показываем кружок «📶»
  window.mcUpWifi = function (n) {
    n = n | 0;
    if (n === wf) { if (n && st === 'idle' && !flash && !panel && (!cap || cap.style.display !== 'block')) { ensureUI(); capOpen = false; paint(); } return; }
    wf = n;
    if (st !== 'idle' || flash) return; // идёт обычная загрузка или итог: капсула сама, кружок появится после
    if (wf) { ensureUI(); if (!panel) capOpen = false; paint(); }
    else if (!panel) hideAll(); else paint();
  };
  function hideAll() { clearTimeout(capTimer); capOpen = false; flash = null; panel = false; clearInterval(panelTm); if(scr) scr.classList.remove('on'); if(cap) { cap.classList.remove('pn'); cap.style.display = 'none'; } }
  function openAt(top) { // раскрыть: сверху (при старте) или на месте кружка
    ensureUI();
    const first = cap.style.display === 'none' || cap.style.display === '';
    fromTop = !!top; capOpen = true;
    if(first || top) { cap.classList.add('nt'); paint(); void cap.offsetWidth; cap.classList.remove('nt'); if(first && top) try { cap.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }); } catch(_) {} }
    else paint();
  }
  function collapse() { clearTimeout(capTimer); capOpen = false; fromTop = false; panel = false; clearInterval(panelTm); if(scr) scr.classList.remove('on'); if(cap) cap.classList.remove('pn'); if(wfOn()) { paint(); return; } if(st === 'idle' && !flash) { hideAll(); return; } if(st === 'idle') { hideAll(); return; } paint(); }
  function openCapTemp() { openAt(false); clearTimeout(capTimer); }
  function showCap() { openAt(true); }
  // текст нижней капсулы приложения («Готовлю видео… 32%», «Отправляю ролик…») теперь живёт в этой же капсуле
  window.mcUpStage = function (text) {
    if(!text) { stage = null; if(cap) paint(); return; }
    let t = String(text).replace(/^[^A-Za-zА-Яа-яЁё0-9]+/, '').trim(), bad = /^[⚠]/.test(String(text).trim()), pct = null, sub = '', m;
    if((m = t.match(/(\d+)%\s*$/))) { pct = +m[1]; t = t.replace(/\s*\d+%\s*$/, ''); }
    if((m = t.match(/^Отправляю ролик \(([^)]+)\)…?\s*(\d+)\s*с$/))) { t = 'Загружаю ролик…'; sub = m[1] + ' · ' + m[2] + ' с'; }
    stage = { title: t, pct, sub, bad };
    if(st === 'run' || flash) { if(!cap || cap.style.display === 'none') openAt(false); else paint(); }
  };
  function tap() { // нажатие на капсулу или кружок
    if(panel) return; // внутри списка нажатия обрабатывает сам список
    if(capOpen) { // раскрытая капсула: нажатие открывает список файлов
      if((st === 'run' || st === 'err' || wfOn()) && hasList()) { openPanel(); return; }
      collapse(); return;
    }
    if(st === 'done') { const t = window._mcUpTarget; st = 'idle'; setTimeout(() => { hideAll(); goTo(t); }, 380); return; } // чуть позже: иначе «хвост» нажатия попадёт в только что открытую карточку и закроет её
    if(st === 'err' && hasList()) { openAt(false); return; } // красный кружок: раскрыть, дальше список с «Повторить»
    if(st === 'err') { const names = failed.map(j => j.name).join(', '); st = 'idle'; failed = []; setTimeout(hideAll, 380); toast('Не загрузилось: ' + names, true); return; }
    if(st === 'run') { openAt(false); }
    else if(wfOn()) { openAt(false); clearTimeout(capTimer); capTimer = setTimeout(() => { if(!panel) collapse(); }, 4000); }
  }

  // ── список файлов внутри капсулы (журнал загрузок) ──
  const hasList = () => !!(window.mcPendList && window.mcPendList().active.length);
  const lsEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lsMb = b => !b ? '' : (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' КБ' : (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' МБ');
  const lsTy = (n, t) => { const m = /\.([A-Za-z0-9]{1,4})$/.exec(n || ''); return m ? m[1].toUpperCase() : /^video/.test(t) ? 'ВИД' : /^image/.test(t) ? 'ФОТО' : /^audio/.test(t) ? 'ЗВУК' : 'ФАЙЛ'; };
  const lsCard = id => {
    if(!id) return 'новая карточка (ещё не сохранена)';
    const c = (typeof cards !== 'undefined' ? cards : []).find(x => x.id === id);
    const t = c && (c.title || c.name || c.text); return t ? 'карточка «' + String(t).slice(0, 40) + '»' : 'карточка';
  };
  const LS_ST = { wait: 'ждёт очереди', run: 'загружается…', err: 'нет связи, повторю сама', deliver: 'в облаке, прикрепляю к карточке' };
  function lsHtml() {
    const L = window.mcPendList ? window.mcPendList() : { active: [], hist: [] };
    const finishedAll = st === 'done' || (st === 'idle' && !!flash);
    const pct = stage && stage.pct != null ? stage.pct : (finished > 0 ? Math.round(finished / Math.max(1, total) * 100) : null);
    const head = finishedAll ? 'Готово' : 'Загрузки · ' + L.active.length;
    const right = finishedAll ? '' : st === 'err' ? 'пауза' : wfOn() ? 'ждёт Wi-Fi' : (pct != null ? pct + '%' : '');
    let h = '<div class="mc-ls-h"><span>' + head + '</span><span class="p">' + right + '</span><button data-x aria-label="Свернуть">✕</button></div>';
    if(st === 'run' && pct != null) h += '<div class="mc-ls-bar"><i style="width:' + pct + '%"></i></div>';
    h += '<div class="mc-ls-b">';
    if(!L.active.length && !L.hist.length) h += '<div style="opacity:.6;padding:18px 4px;text-align:center">Загрузок нет</div>';
    L.active.forEach(r => {
      const go = r.cardId ? ' data-c="' + lsEsc(r.cardId) + '" data-s="' + lsEsc(r.spaceId || '') + '"' : '';
      h += '<div class="mc-ls-f"' + go + '><div class="mc-ls-ty">' + lsEsc(lsTy(r.name, r.type)) + '</div><div class="mc-ls-in"><div class="mc-ls-nm">' + lsEsc(r.name) + '<s>' + lsMb(r.size) + '</s></div>' +
        '<div class="mc-ls-st' + (r.state === 'err' ? ' e' : '') + '">' + (r.wifi ? 'ждёт Wi-Fi (файл большой)' : LS_ST[r.state]) + ' · ' + lsEsc(lsCard(r.cardId)) + '</div>' +
        (r.state === 'run' ? '<div class="mc-ls-ib"><i></i></div>' : '') +
        '<div class="mc-ls-bt">' + (r.state === 'err' || r.state === 'wait' ? '<button data-re="' + lsEsc(r.id) + '">' + (r.wifi ? 'Загрузить сейчас' : 'Повторить') + '</button>' : '') + '<button data-ca="' + lsEsc(r.id) + '">Отменить</button></div></div>' + (r.cardId ? '<span class="mc-ls-go">›</span>' : '') + '</div>';
    });
    if(L.hist.length) {
      h += '<div class="mc-ls-t"><span>Недавно</span><button data-clr>очистить</button></div>';
      L.hist.forEach(r => {
        const m = r.state === 'done' ? ['✓ прикреплено', 'g'] : r.state === 'cancel' ? ['✕ отменено', ''] : ['⚠ не загрузилось', 'e'];
        const go = r.state === 'done' && r.cardId ? ' data-c="' + lsEsc(r.cardId) + '" data-s="' + lsEsc(r.spaceId || '') + '"' : '';
        h += '<div class="mc-ls-f dim"' + go + '><div class="mc-ls-ty">' + lsEsc(lsTy(r.name, r.type)) + '</div><div class="mc-ls-in"><div class="mc-ls-nm">' + lsEsc(r.name) + '<s>' + lsMb(r.size) + '</s></div><div class="mc-ls-st ' + m[1] + '">' + m[0] + '</div></div>' + (go ? '<span class="mc-ls-go">›</span>' : '') + '</div>';
      });
    }
    return h + '</div>';
  }
  function lsPaint() {
    const el = document.getElementById('mc-up-ls'); if(!el) return;
    const h = lsHtml(); if(h === lsTxt) return;
    const sc = el.querySelector('.mc-ls-b'), top = sc ? sc.scrollTop : 0;
    lsTxt = h; el.innerHTML = h;
    const sc2 = el.querySelector('.mc-ls-b'); if(sc2 && top) sc2.scrollTop = top;
  }
  function openPanel() {
    ensureUI(); clearTimeout(capTimer);
    panel = true; capOpen = true; fromTop = false; panelAt = Date.now(); lsTxt = '';
    scr.classList.add('on'); paint();
    clearInterval(panelTm); panelTm = setInterval(() => { if(panel) lsPaint(); else clearInterval(panelTm); }, 1000);
  }
  function closePanel() { collapse(); }
  window.mcJournalBack = function () { if(!panel) return false; closePanel(); return true; }; // системная «назад» закрывает список
  function lsClick(e) {
    if(!panel) return;
    if(Date.now() - panelAt < 450) return; // «хвост» нажатия по капсуле
    const b = e.target.closest('button');
    if(b) {
      if(b.hasAttribute('data-x')) { closePanel(); return; }
      if(b.dataset.re) { window.mcPendRetry && window.mcPendRetry(b.dataset.re); }
      else if(b.dataset.ca) { const _ca = b.dataset.ca; mcAsk('Отменить загрузку этого файла?', 'Отменить загрузку', 'Не отменять', true).then(ok => { if(ok && window.mcPendCancel) window.mcPendCancel(_ca); setTimeout(lsPaint, 80); }); }
      else if(b.hasAttribute('data-clr')) { window.mcPendClearHist && window.mcPendClearHist(); }
      setTimeout(lsPaint, 80); return;
    }
    const row = e.target.closest('.mc-ls-f[data-c]');
    if(row) { const t = { spaceId: row.dataset.s || null, cardId: row.dataset.c, urls: [] }; closePanel(); setTimeout(() => goTo(t), 380); }
  }

  function begin(j) {
    ensureUI();
    clearTimeout(endTimer);
    if(st !== 'run') { total = 0; finished = 0; started = 0; failed = []; doneJobs = []; stage = null; flash = null; errMsg = ''; if(st === 'done' || st === 'err') { hideAll(); } st = 'run'; openCapFirst(); }
    started++; total = Math.max(total, started, exp);
    paint();
  }
  function openCapFirst() { showCap(); clearTimeout(capTimer); capTimer = setTimeout(() => collapse(), 2600); }
  function finish(j, ok) {
    finished++;
    if(ok) doneJobs.push(j); else failed.push(j);
    paint();
    if(finished >= started) { // больше ничего не грузится: ждём следующий файл пачки (до 6 с), иначе завершаем
      clearTimeout(endTimer);
      endTimer = setTimeout(() => { if(finished >= started) { total = finished; complete(); } }, finished >= total ? 900 : 6000);
    }
  }
  // файл, который грузился в фоне, при старте не знал свою карточку: берём её у модуля фоновой загрузки
  function ctxOf(j) {
    let c = j.ctx;
    if(j.file && window._mcPendCards && window._mcPendCards.has(j.file)) { // у фоновой загрузки адрес известен точно (старый «открытый раньше» неверен)
      const m = window._mcPendCards.get(j.file);
      c = m && m.cardId ? { spaceId: m.spaceId || null, cardId: m.cardId } : {};
    }
    return c || {};
  }
  function complete() {
    if(finished < total) return;
    exp = 0;
    clearTimeout(capTimer); stage = null;
    if(failed.length) {
      st = 'err'; errMsg = 'Не загрузилось: ' + failed.length + ' из ' + total;
      paint();
      if(capOpen) capTimer = setTimeout(() => collapse(), 2500);
      return;
    }
    const last = doneJobs[doneJobs.length - 1];
    const target = last ? ctxOf(last) : null;
    if(inThatCard(target)) { // остался в той же карточке: капсула покажет «Загружено» и уйдёт сама
      st = 'idle'; flash = { msg: '✓ Загружено' + (total > 1 ? ' · ' + total + ' файла' : ''), cls: 'ok' };
      if(panel) { paint(); return; } // смотрит список: не прячем, закроет сама
      openAt(true);
      capTimer = setTimeout(() => hideAll(), 1800);
      return;
    }
    st = 'done';
    window._mcUpTarget = { spaceId: target && target.spaceId, cardId: target && target.cardId, urls: doneJobs.filter(j => target && ctxOf(j).cardId === target.cardId).map(j => j.url).filter(Boolean) };
    paint();
    if(capOpen && !panel) capTimer = setTimeout(() => collapse(), 1800);
  }
  async function goTo(t) {
    if(!t || !t.cardId) { toast('Файлы загружены. Карточку найти не удалось: адрес не сохранился'); return; }
    try {
      const sel = document.getElementById('space-selector');
      const inLobby = !!sel && sel.style.display !== 'none' && getComputedStyle(sel).display !== 'none'; // лобби закрывает карточку, пока не выйти из него
      const known = typeof spaces !== 'undefined' && spaces.some(x => x.id === t.spaceId);
      const other = t.spaceId && typeof currentSpaceId !== 'undefined' && t.spaceId !== currentSpaceId;
      if(known && (other || inLobby) && typeof setCurrentSpace === 'function') await setCurrentSpace(t.spaceId, true);
      else if(inLobby && typeof hideSpaceSelector === 'function') hideSpaceSelector();
    } catch(e) { try { if(typeof hideSpaceSelector === 'function') hideSpaceSelector(); } catch(_) {} }
    let tries = 0, synced = false;
    (function w() {
      const c = (typeof cards !== 'undefined' ? cards : []).find(x => x.id === t.cardId);
      if(!c) {
        if(++tries === 14 && !synced && typeof syncFromServer === 'function') { synced = true; try { syncFromServer(); } catch(_) {} }
        if(tries < 40) { setTimeout(w, 150); return; }
        toast('Карточку не нашла: кабинет ' + (t.spaceId || '?') + ', карточка ' + String(t.cardId).slice(0, 6), true); return;
      }
      openView(t.cardId);
      setTimeout(() => focusEntry(c, t.urls || []), 700);
    })();
  }
  function focusEntry(c, urls) {
    const has = a => a && urls.some(u => u && a.data === u);
    const e = (c.entries || []).find(en => (en.attachments || []).some(has) || (en.sessionAtts || []).some(has));
    if(!e) return;
    const el = document.querySelector('#view-ov .swipe-content[data-entryid="' + String(e.id).replace(/"/g, '') + '"]');
    if(el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.style.background = 'rgba(232,197,106,.28)'; el.style.borderRadius = '6px'; setTimeout(() => { el.style.background = 'transparent'; }, 3000); }
  }

  let _offToastAt = 0;
  const offlineToast = () => { const n = Date.now(); if(n - _offToastAt > 4000) { _offToastAt = n; try { toast('📴 Нет сети: файл сохранён на устройстве и загрузится сам, когда появится интернет'); } catch(_) {} } };
  const isNetErr = e => !!e && (e instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed|timeout|timed out/i.test(String(e.message || e)));
  async function saveOffline(file, cardId, entryId) { // сеть пропала посреди загрузки: кладём файл в очередь, как при обычном офлайне
    const tempId = uid();
    const base64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = ev => res(ev.target.result); r.onerror = rej; r.readAsDataURL(file); });
    await saveOfflineFile(tempId, cardId || null, entryId || null, file, base64);
    return { id: tempId, name: file.name, type: file.type, data: base64, offline: true };
  }
  // 29 ноября: без интернета файл больше НЕ кладётся внутрь карточки (data:…;base64 уходил на сервер и раздувал трафик).
  // Он ждёт на устройстве в очереди фоновой загрузки (app-pending.js) и уходит в облако, когда появится сеть.
  // file._mcDefer — файл уже в этой очереди: при её попытке без сети отвечаем «нет сети», очередь повторит сама.
  const netErr = () => new TypeError('Failed to fetch');
  const localBig = file => { try { const t = file.type || '', k = t.startsWith('video/') ? 'video' : t.startsWith('audio/') ? 'audio' : ''; return !!k && typeof MC_LIMITS !== 'undefined' && file.size > MC_LIMITS[k]; } catch(e) { return false; } }; // большой ролик/аудио и так остаётся на устройстве, сеть не нужна
  const canDefer = file => !!file && !file._mcDefer && !localBig(file) && typeof window.uploadDeferred === 'function';
  const defer = (file, cardId, entryId) => { try { file._mcDefer = true; } catch(e) {} offlineToast(); return window.uploadDeferred(file, cardId, entryId); };
  window.uploadToStorage = async function(file, cardId, entryId) {
    if(window._upQuiet) return orig.apply(this, arguments);
    if(file && file._mcDefer && !navigator.onLine && !localBig(file)) throw netErr();
    if(!navigator.onLine) {
      if(file && file.size > 60 * 1024 * 1024) throw new Error('Файл больше 60 МБ: без интернета его не сохранить, дождись сети');
      if(canDefer(file)) return defer(file, cardId, entryId);
      const r = await orig.apply(this, arguments); offlineToast(); return r;
    }
    const j = { id: ++seq, name: (file && file.name) || 'файл', ctx: curCtx(cardId), url: null, file };
    begin(j);
    try { const att = await orig.apply(this, arguments); j.url = att && att.data; finish(j, true); return att; }
    catch(e) {
      if(isNetErr(e) && file && file._mcDefer) { finish(j, false); throw e; } // очередь фоновой загрузки повторит сама
      if(isNetErr(e) && canDefer(file) && !(file.size > 60 * 1024 * 1024)) {
        try { const r = await defer(file, cardId, entryId); finish(j, true); return r; } catch(e2) {}
      }
      if(isNetErr(e) && typeof saveOfflineFile === 'function' && !(file && file.size > 60 * 1024 * 1024)) {
        try { const r = await saveOffline(file, cardId, entryId); finish(j, true); offlineToast(); return r; } catch(e2) {}
      }
      finish(j, false); throw e;
    }
  };
})();


// ═══════════════════════════════════════════
//  ПЕРЕТАСКИВАНИЕ ФАЙЛОВ (ПК): в приложение с компьютера и из приложения на компьютер
// ═══════════════════════════════════════════
(function(){
  if(window._mcDndInit) return; window._mcDndInit = true;
  const isFiles = e => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
  const on = id => { const el = document.getElementById(id); return !!el && el.classList.contains('on'); };
  let hint = null, cnt = 0;
  // куда упадут файлы: открыто окно записи / редактирования записи / карточка
  function target() {
    if(on('ae-ov')) return 'ae';
    if(on('view-ov') && window._openViewId) return 'view';
    return null;
  }
  function eeOpen() { const p = document.getElementById('ee-att-prev'); return !!(p && p.offsetParent !== null); }
  function resolve() { if(eeOpen()) return 'ee'; return target(); }
  function showHint(t) {
    if(!hint) {
      hint = document.createElement('div');
      hint.style.cssText = 'position:fixed;inset:10px;z-index:2400;border:3px dashed var(--accent,#e8c56a);border-radius:18px;background:rgba(232,197,106,.10);display:flex;align-items:center;justify-content:center;pointer-events:none;font:600 18px system-ui,sans-serif;color:var(--accent,#e8c56a);text-align:center;padding:20px';
      document.body.appendChild(hint);
    }
    hint.textContent = t === 'view' ? 'Отпусти файлы — добавим новую запись в эту карточку' : 'Отпусти файлы — прикрепим к записи';
  }
  function hideHint() { if(hint) { hint.remove(); hint = null; } cnt = 0; }
  document.addEventListener('dragenter', e => { if(!isFiles(e)) return; e.preventDefault(); cnt++; const t = resolve(); if(t) showHint(t); });
  document.addEventListener('dragover', e => { if(!isFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = resolve() ? 'copy' : 'none'; });
  document.addEventListener('dragleave', e => { if(!isFiles(e)) return; cnt = Math.max(0, cnt - 1); if(!cnt) hideHint(); });
  document.addEventListener('drop', async e => {
    if(!isFiles(e)) return;
    e.preventDefault(); hideHint();
    const files = [...e.dataTransfer.files]; if(!files.length) return;
    const t = resolve();
    if(!t) { try { toast('Открой карточку, чтобы добавить в неё файлы'); } catch(_) {} return; }
    const fake = { files, value: '' };
    try {
      if(t === 'ee') { await handleEEFiles(fake); }
      else if(t === 'ae') { await handleAEFiles(fake); }
      else { openAddEntry(window._openViewId); setTimeout(() => handleAEFiles(fake), 250); }
    } catch(err) { try { toast('Не удалось добавить файлы: ' + (err && err.message), true); } catch(_) {} }
  });
  // из приложения на компьютер: тянешь фото или файл за окно — он сохраняется
  // тест-драйв 4, п. 4.7: Chrome блокирует перенос файла прямо из облака (другой адрес) — «заблокировано организацией».
  // Поэтому файл заранее подгружаем в приложение, пока мышь над ⠿, и отдаём на рабочий стол уже свою копию.
  let _lnkT = null;
  document.addEventListener('pointerover', e => {
    if(e.pointerType === 'touch' || !e.target.closest) return;
    const g = e.target.closest('.mc-grip,.mx-grip-chip,.mc-agrip'); if(g) { mcDragPrep(g.dataset.dl || ''); return; }
    // ссылка на файл (PDF, Word…): готовим копию, если мышь задержалась на ней (чтобы не качать всё подряд)
    const a = e.target.closest('a[download]'); clearTimeout(_lnkT);
    if(a) _lnkT = setTimeout(() => mcDragPrep(a.href || ''), 250);
  }, true);
  document.addEventListener('dragstart', e => {
    const el = e.target.closest && e.target.closest('[data-dl],a[download]'); if(!el) return;
    const url = el.dataset.dl || el.href || '';
    if(!/^https?:/i.test(url)) return;
    // саму картинку Chrome переносит сам (как в стопке) — свой адрес облака не подставляем, иначе «заблокировано»
    if(e.target.tagName === 'IMG' && !el.matches('.mc-grip,.mx-grip-chip,.mc-agrip,a[download]') && !(_mcDragB.get(url))) return;
    if(el.matches('.mc-grip,.mx-grip-chip,.mc-agrip,a[download]') && mcDragWait(url)) { e.preventDefault(); return; }
    let nm = (el.dataset.nm || el.getAttribute('download') || 'file').replace(/[:\\/]/g, '_');
    if(!/\.[a-z0-9]{2,5}$/i.test(nm)) { const ext = (url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i) || [])[1]; if(ext) nm += '.' + ext; }
    // тест-драйв 4, п. 4.7: настоящий тип файла вместо «application/octet-stream» — Chrome не принимает перенос «неизвестного» файла за опасную загрузку
    const mt = mcDragMime(nm);
    try { e.dataTransfer.setData('DownloadURL', mt + ':' + nm + ':' + mcDragSrc(url)); e.dataTransfer.effectAllowed = 'copy'; if(el.classList.contains('mc-grip') && el.parentElement) e.dataTransfer.setDragImage(el.parentElement, 20, 20); } catch(_) {}
  });
})();

// Фото из карточки (в списке и в открытой карточке) открываем новым просмотром: там листание, масштаб и «✎ Править»
(function(){
  try {
    if(typeof App === 'undefined' || !App || typeof App.viewImg !== 'function' || App._mvImg) return;
    const old = App.viewImg.bind(App);
    App.viewImg = function(cardId, i) {
      try {
        const card = cards.find(c => c.id === cardId);
        if(card && typeof window.openMediaViewer === 'function') {
          const imgs = (card.attachments || []).filter(a => a.type && a.type.startsWith('image/'));
          if(imgs[i]) { window.openMediaViewer(imgs.map(a => ({ data: a.data, vid: false, name: a.name || '' })), i); return; }
        }
      } catch(e) {}
      return old(cardId, i);
    };
    App._mvImg = true;
  } catch(e) {}
})();


// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 3, п. 10.1 (1 декабря): поставили срок записи в окне «＋ Запись» (или в окне правки записи ✎),
//  а уведомления на этом устройстве выключены — окно «🔔 Уведомления выключены» (mcPushNudge в app-init.js).
//  Не больше одного раза за одно открытие окна.
// ═══════════════════════════════════════════
document.addEventListener('change', e => {
  const t = e.target;
  if(!t || !t.value || typeof mcPushNudge !== 'function') return;
  if(t.id === 'ae-entry-deadline') mcPushNudge(window._mcAeSess);
  else if(t.id === 'edit-entry-dl') mcPushNudge(t._mcSess || (t._mcSess = 'ee:' + uid())); // поле создаётся заново при каждом открытии окна правки
});


// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 4, п. 4.7 (2 декабря): перетаскивание на рабочий стол (ПК)
//  — тип файла по расширению (jpg → image/jpeg, pdf → application/pdf …);
//  — у голосовых записей и аудио тоже есть ручка «⠿» (сам плеер перетащить нельзя).
// ═══════════════════════════════════════════
// Копии файлов для переноса на рабочий стол (тест-драйв 4, п. 4.7)
const _mcDragB = new Map(); // адрес → blob-адрес (null — ещё грузится)
function mcDragPrep(url) {
  if(!/^https?:/i.test(url || '') || _mcDragB.has(url)) return;
  _mcDragB.set(url, null);
  (async () => {
    let b = null;
    try { if(typeof mcLocalBlob === 'function') b = await mcLocalBlob(url); } catch(_) {}
    if(!b) { const r = await fetch(url, { mode: 'cors' }); if(!r.ok) throw new Error(r.status); b = await r.blob(); }
    _mcDragB.set(url, URL.createObjectURL(b));
    while(_mcDragB.size > 30) { const [k, v] = _mcDragB.entries().next().value; if(v) URL.revokeObjectURL(v); _mcDragB.delete(k); }
  })().catch(() => { _mcDragB.delete(url); _mcDragB.set(url, false); }); // false — не вышло, тянем по старому адресу
}
function mcDragSrc(url) { const v = _mcDragB.get(url); return v || url; }
function mcDragWait(url) { // true — файл ещё готовится, перенос отменяем и просим потянуть снова
  if(!_mcDragB.has(url)) mcDragPrep(url);
  if(_mcDragB.get(url) !== null) return false;
  try { toast('Готовлю файл… потяните ещё раз через секунду'); } catch(_) {}
  return true;
}
window.mcDragPrep = mcDragPrep; window.mcDragSrc = mcDragSrc; window.mcDragWait = mcDragWait;
function mcDragMime(nm) {
  const ext = (String(nm).match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '';
  return ({ jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', gif:'image/gif', webp:'image/webp', heic:'image/heic', bmp:'image/bmp',
    mp4:'video/mp4', mov:'video/quicktime', m4v:'video/mp4', webm:'video/webm', mp3:'audio/mpeg', m4a:'audio/mp4', ogg:'audio/ogg', wav:'audio/wav', aac:'audio/aac',
    pdf:'application/pdf', doc:'application/msword', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls:'application/vnd.ms-excel', xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt:'text/plain', zip:'application/zip' })[ext.toLowerCase()] || 'application/octet-stream';
}
(function () {
  if(!window.matchMedia || !window.matchMedia('(hover:hover) and (pointer:fine)').matches) return; // только ПК с мышью
  const st = document.createElement('style');
  st.textContent = '.mc-agrip{display:inline-block;visibility:hidden;margin-right:6px;width:22px;height:22px;border-radius:6px;background:rgba(0,0,0,.55);color:#fff;font-size:15px;line-height:22px;text-align:center;cursor:grab;vertical-align:middle;user-select:none}.mc-arow:hover>.mc-agrip{visibility:visible}.mc-agrip:active{cursor:grabbing}';
  document.head.appendChild(st);
  const deco = root => {
    (root.querySelectorAll ? root.querySelectorAll('audio[src]') : []).forEach(a => {
      if(a._mcGrip || !/^https?:/i.test(a.getAttribute('src') || '')) return;
      a._mcGrip = true;
      const box = a.parentElement; if(!box) return;
      const lbl = [...box.children].find(d => d.tagName === 'DIV' && /^\s*🎙/.test(d.textContent || '')); // подпись «🎙 имя», если есть
      const nm = ((lbl && lbl.textContent || '').replace(/^\s*🎙\s*/, '').trim()) || ('Голосовое_' + Date.now() + '.webm');
      const g = document.createElement('span');
      g.className = 'mc-agrip'; g.draggable = true; g.textContent = '⠿'; g.title = 'Перетащить на рабочий стол';
      g.dataset.dl = a.getAttribute('src'); g.dataset.nm = nm;
      g.onclick = e => e.stopPropagation();
      // своя строка только для плеера: соседние фото и файлы не трогаем (раньше вся запись становилась строкой и съезжала)
      const row = document.createElement('div');
      row.className = 'mc-arow'; row.style.cssText = 'display:flex;align-items:center;width:100%;margin-top:' + (a.style.marginTop || '0');
      a.style.marginTop = '0'; a.style.flex = '1'; a.style.minWidth = '0';
      box.insertBefore(row, a); row.appendChild(g); row.appendChild(a);
    });
  };
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if(n.nodeType === 1) deco(n.tagName === 'AUDIO' ? n.parentElement || n : n); }))).observe(document.body, { childList: true, subtree: true });
  deco(document);
})();
