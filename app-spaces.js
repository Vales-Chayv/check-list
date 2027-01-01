// ═══════════════════════════════════════════
//  SPACES — КАБИНЕТЫ
// ═══════════════════════════════════════════
let spaces = [], currentSpaceId = null, currentSpace = null;
let pendingSpaceId = null;
let presenceChannel = null;
let memberAliases = {}; // "spaceId||userId" -> личное имя, видно только текущему пользователю

async function loadMemberAliases() {
  if(!currentUser?.id) return;
  try {
    const {data, error} = await sb.from('member_aliases').select('*').eq('viewer_user_id', currentUser.id);
    if(error) throw error;
    memberAliases = {};
    (data||[]).forEach(row => { memberAliases[row.target_user_id] = row.alias; }); // сквозное имя — по всем группам сразу
  } catch(e) { console.log('loadMemberAliases error:', e.message); }
}
function getDisplayName(spaceId, userId, fallbackName) {
  return memberAliases[userId] || fallbackName;
}

function offerAliasMatch(userId, contactName, officialName) {
  return new Promise(resolve => {
    if(!userId || !contactName || contactName===officialName) return resolve();
    if(memberAliases[userId] === contactName) return resolve(); // уже так и показывается
    const div = document.createElement('div');
    div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1003;display:flex;align-items:center;justify-content:center;padding:20px';
    div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%">
      <div style="font-size:15px;font-weight:700;margin-bottom:8px">📇 Найдено совпадение</div>
      <div style="font-size:13px;color:var(--t2);margin-bottom:16px">«${esc(officialName)}» есть у вас в контактах как «${esc(contactName)}». Показывать его вам под этим именем?</div>
      <div style="display:flex;gap:8px">
        <button id="alias-match-no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Нет</button>
        <button id="alias-match-yes" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">Да, показывать так</button>
      </div>
    </div>`;
    document.body.appendChild(div);
    div.querySelector('#alias-match-no').onclick = () => { div.remove(); resolve(); };
    div.querySelector('#alias-match-yes').onclick = async () => {
      await saveMemberAlias(null, userId, contactName);
      div.remove();
      resolve();
    };
  });
}

async function matchContactToMember() {
  if(!('contacts' in navigator) || !('ContactsManager' in window)) return;
  try {
    const contacts = await navigator.contacts.select(['name','tel'], {multiple:false});
    if(!contacts.length) return;
    const c = contacts[0];
    const phone = (c.tel && c.tel[0]) ? normalizePhone(c.tel[0]) : '';
    const contactName = (c.name && c.name[0]) ? c.name[0] : '';
    if(!phone) { toast('У контакта нет номера телефона', true); return; }
    const { data: found } = await sb.from('profiles').select('id,display_name').eq('phone', phone).maybeSingle();
    if(!found) { toast('Совпадений не найдено', true); return; }
    const isKnown = spaces.some(s => (s.members||[]).some(m=>m.user_id===found.id));
    if(!isKnown) { toast('Этот человек не состоит ни в одном из ваших общих кабинетов', true); return; }
    await offerAliasMatch(found.id, contactName, found.display_name);
  } catch(e) { /* пользователь отменил выбор контакта */ }
}

function openEditMemberAlias(spaceId, userId, officialName) {
  const current = memberAliases[userId] || '';
  const div = document.createElement('div');
  div.id = 'edit-alias-ov';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1002;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%">
    <div style="font-size:15px;font-weight:700;margin-bottom:4px">Личное имя для «${esc(officialName)}»</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:12px">Видно только вам, на всех ваших устройствах</div>
    <input id="alias-inp" value="${esc(current)}" placeholder="${esc(officialName)}" dir="auto" style="width:100%;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px;font-size:14px;color:var(--t1);font-family:inherit;box-sizing:border-box;margin-bottom:10px">
    ${typeof mcAvOpen==='function' ? `<button onclick="document.getElementById('edit-alias-ov').remove();mcAvOpen({uid:'${esc(userId)}',spaceId:'${esc(spaceId)}',name:'${esc(officialName)}'})" style="width:100%;background:var(--s2);border:1px solid var(--b1);color:var(--accent);border-radius:var(--rsm);padding:9px;font-size:13px;cursor:pointer;font-family:inherit;margin-bottom:10px;display:flex;align-items:center;justify-content:center;gap:8px">${mcAvatar({userId,name:officialName,spaceId,size:22})} 🖼 Картинка для себя</button>` : ''}
    ${('contacts' in navigator && 'ContactsManager' in window) ? `<button onclick="pickContactNameForAlias()" style="width:100%;background:var(--s2);border:1px solid var(--b1);color:var(--accent);border-radius:var(--rsm);padding:9px;font-size:13px;cursor:pointer;margin-bottom:10px;font-family:inherit">📱 Взять имя из контактов</button>` : ''}
    <div style="display:flex;gap:8px">
      ${current ? `<button onclick="saveMemberAlias('${spaceId}','${userId}','')" style="flex:1;background:none;border:1px solid var(--red);color:var(--red);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Сбросить</button>` : ''}
      <button onclick="document.getElementById('edit-alias-ov').remove()" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Отмена</button>
      <button onclick="saveMemberAlias('${spaceId}','${userId}',document.getElementById('alias-inp').value.trim())" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">Сохранить</button>
    </div>
  </div>`;
  document.body.appendChild(div);
  setTimeout(()=>document.getElementById('alias-inp')?.focus(), 100);
}
async function pickContactNameForAlias() {
  try {
    const contacts = await navigator.contacts.select(['name'], {multiple:false});
    if(!contacts.length) return;
    const n = (contacts[0].name && contacts[0].name[0]) ? contacts[0].name[0] : '';
    if(n) document.getElementById('alias-inp').value = n;
  } catch(e) {}
}
async function saveMemberAlias(spaceId, userId, alias) {
  try {
    if(!alias && typeof mcAvOwn !== 'undefined' && mcAvOwn[userId]) { // есть «картинка для себя» — имя сбрасываем, картинку оставляем
      await sb.from('member_aliases').update({alias: null}).eq('viewer_user_id', currentUser.id).eq('target_user_id', userId);
      delete memberAliases[userId];
    } else if(!alias) {
      await sb.from('member_aliases').delete().eq('viewer_user_id', currentUser.id).eq('target_user_id', userId);
      delete memberAliases[userId];
    } else {
      await sb.from('member_aliases').upsert({space_id: spaceId, viewer_user_id: currentUser.id, target_user_id: userId, alias, updated_at: new Date().toISOString()}, {onConflict:'viewer_user_id,target_user_id'});
      memberAliases[userId] = alias;
    }
    document.getElementById('edit-alias-ov')?.remove();
    renderManageMembersList();
    toast('✓ Сохранено');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
// ─── INIT ───────────────────────────────────
async function initSpaces() {
  const _pend = (typeof getPendingSpace === 'function') ? getPendingSpace() : null;
  const urlToken = new URLSearchParams(window.location.search).get('space') || (_pend && _pend.token) || null;
  const urlAs = new URLSearchParams(window.location.search).get('as') || (_pend && _pend.as) || '';
  if(!navigator.onLine) {
    const saved = JSON.parse(localStorage.getItem('mc_spaces')||'[]');
    spaces = Array.isArray(saved) ? saved : [{id:'personal',name:'Личный',type:'personal',members:[]}];
    showSpaceSelector();
    return;
  }
  if(currentUser) {
    const el = document.getElementById('lobby-user');
    if(el) el.textContent = 'Привет, ' + (currentUser.display_name||'') + ' 👋';
  }
  try {
       const joinedIds = JSON.parse(localStorage.getItem('mc_joined_spaces')||'[]');
    const mkQuery = withReq => {
      let q = sb.from('spaces').select('*').order('created_at');
      if(currentUser) {
        const memberFilter = `members_auth.cs.[{"user_id":"${currentUser.id}"}]`;
        const inviteFilter = `pendingInvites.cs.[{"user_id":"${currentUser.id}"}]`;
        const reqFilter = withReq ? `,joinRequests.cs.[{"user_id":"${currentUser.id}"}]` : '';
        q = q.or(`owner_id.eq.${currentUser.id}${joinedIds.length?',id.in.('+joinedIds.join(',')+')'  :''},${memberFilter},${inviteFilter}${reqFilter}`);
      }
      return q;
    };
    let {data, error} = await mkQuery(true);
    if(error) { ({data, error} = await mkQuery(false)); } // колонки joinRequests ещё нет — работаем по-старому
    if(error) throw error;
    spaces = data || [];
 } catch(e) {
    const saved = JSON.parse(localStorage.getItem('mc_spaces')||'[]');
spaces = Array.isArray(saved) ? saved : [];
    if(!spaces.length) spaces = [{id:'personal',name:'Личный',type:'personal',members:[]}];
    showSpaceSelector();
    return;
  }
   localStorage.setItem('mc_spaces', JSON.stringify(spaces));
  if(typeof subscribeRealtimeSpaces === 'function') subscribeRealtimeSpaces();
  if(typeof loadMemberAliases === 'function') loadMemberAliases();
   // Ссылка-приглашение: человек сам не входит — запрос уходит владельцу и ждёт подтверждения
  if(urlToken) {
    try {
      // 17 декабря (защита базы): чужой кабинет по ссылке — только через сервер, без списка участников и пароля
      const { data: _tk } = await sb.rpc('mc_space_by_token', { t: urlToken });
      const data = _tk ? Object.assign({}, _tk, {
        members: [], members_auth: _tk.is_member ? [{ user_id: currentUser?.id }] : [],
        pendingInvites: _tk.has_invite ? [{ user_id: currentUser?.id }] : [], joinRequests: _tk.requested ? [{ user_id: currentUser?.id }] : [] }) : null;
      if(!data || data.status === 'closed') {
        clearPendingSpace();
        history.replaceState({}, '', window.location.pathname);
        mcLinkBadDialog(); // окно с кнопкой «Понятно»: всплывающая подсказка исчезала раньше, чем её успевали прочитать (тест-драйв 1, п. 6)
      } else {
        if(!spaces.find(s=>s.id===data.id)) spaces.push(data);
        const isMember = !!data.is_member;
        const hasInvite = (data.pendingInvites||[]).some(p=>p.user_id===currentUser?.id);

        if(data.has_password && !isMember) {
          clearPendingSpace();
          pendingSpaceId = data.id;
          document.getElementById('space-pwd-name').textContent = data.name;
          document.getElementById('space-pwd-inp').value = '';
          document.getElementById('space-pwd-err').textContent = '';
          document.getElementById('space-pwd-ov').classList.add('on');
          setTimeout(()=>document.getElementById('space-pwd-inp').focus(), 300);
          return;
        }
        if(isMember || data.owner_id === currentUser?.id) { clearPendingSpace(); setCurrentSpace(data.id, true); return; }
        if(hasInvite) clearPendingSpace();                     // владелец сам приглашал — карточка с «Принять» уже в лобби
        else if(currentUser) await sendJoinRequest(data, urlAs); // иначе — запрос владельцу
      }
    } catch(e) { console.log('invite link error:', e); }
  }
  if(new URLSearchParams(window.location.search).get('showReq')) {
    const _rid = new URLSearchParams(window.location.search).get('showReq');
    history.replaceState({}, '', window.location.pathname);
    showSpaceSelector();
    setTimeout(()=>{ if(spaces.find(s=>s.id===_rid) && typeof openManageMembers === 'function') openManageMembers(_rid); }, 500);
    return;
  }
  // Открытие конкретного чата по ссылке из push-уведомления
  const openSpaceId = new URLSearchParams(window.location.search).get('openSpace');
  const openCardId = new URLSearchParams(window.location.search).get('openCard');
  const openEntryId = new URLSearchParams(window.location.search).get('openEntry');
  if(new URLSearchParams(window.location.search).get('showEv')) {
    const _evId = new URLSearchParams(window.location.search).get('evId'), _evDate = new URLSearchParams(window.location.search).get('evDate');
    history.replaceState({}, '', window.location.pathname);
    // из push про конкретное событие: сначала экран этого события; общее окно «Напоминания» его не перекрывает
    if(_evId && typeof mcPushEventSheet === 'function') {
      window._evPopLast = Date.now();
      showSpaceSelector();
      setTimeout(()=>mcPushEventSheet(_evId, _evDate), 500);
      return;
    }
    showSpaceSelector();
    setTimeout(()=>{ if(typeof evPopupCheck === 'function') evPopupCheck(true); }, 500);
    return;
  }
  if(new URLSearchParams(window.location.search).get('showDay') && typeof mcPushDaySheet === 'function') {
    history.replaceState({}, '', window.location.pathname);
    window._evPopLast = Date.now();
    showSpaceSelector();
    setTimeout(()=>mcPushDaySheet(), 500);
    return;
  }
  if(openEntryId && openCardId && typeof mcPushEntrySheet === 'function') {
    // из push про срок записи: экран записи (выполнить / перенести / открыть карточку)
    history.replaceState({}, '', window.location.pathname);
    window._evPopLast = Date.now();
    showSpaceSelector();
    setTimeout(()=>mcPushEntrySheet(openSpaceId, openCardId, openEntryId), 500);
    return;
  }
  if(new URLSearchParams(window.location.search).get('showDue')) {
    history.replaceState({}, '', window.location.pathname);
    showSpaceSelector();
    setTimeout(()=>{ if(typeof openDueDialog === 'function') openDueDialog(); }, 400);
    return;
  }
  if(openSpaceId && openCardId) {
    history.replaceState({}, '', window.location.pathname); // убираем параметры из адреса, чтобы не сработало повторно при обновлении
    if(spaces.find(s=>s.id===openSpaceId)) {
      await setCurrentSpace(openSpaceId, true);
      // из уведомления: если в карточке включён интервал и есть записи со ⭐ — открываем окно «Сейчас важно», иначе саму карточку
      (function(){ let tries = 0; (function w(){
        const c = (cards||[]).find(x=>x.id===openCardId);
        if(!c && ++tries < 14) { setTimeout(w, 150); return; }
        const famLike = currentSpace?.type==='family' || currentSpace?.type==='group';
        const star = c && (c.entries||[]).some(e=>e.inTasks && !e.done && e.text);
        if(c && !famLike && star && typeof intervalRunActive==='function' && intervalRunActive(c) && typeof openImportant==='function') openImportant(openCardId);
        else { openView(openCardId); mcWatchFreshChat(openCardId); } // тест-драйв 3, п. 0.5 (APK): следим, пока не придут свежие сообщения
      })(); })();
      if(openEntryId) setTimeout(()=>{
        const el = document.querySelector('#view-ov .swipe-content[data-entryid="' + String(openEntryId).replace(/"/g,'') + '"]');
        if(el) { el.scrollIntoView({block:'center'}); el.style.background = 'rgba(232,197,106,.28)'; el.style.borderRadius = '6px'; setTimeout(()=>{ el.style.background = 'transparent'; }, 3000); }
      }, 900);
      return;
    }
  }
  // Always show lobby — no auto-enter
  showSpaceSelector();
}
// ─── SELECTOR ───────────────────────────────
// Круглая кнопка календаря в лобби: показывает месяц и сегодняшнее число
function updateLobbyCalIcon() {
  const b = document.getElementById('lobby-cal-btn'); if(!b) return;
  const d = new Date();
  const mo = ['ЯНВ','ФЕВ','МАР','АПР','МАЙ','ИЮН','ИЮЛ','АВГ','СЕН','ОКТ','НОЯ','ДЕК'][d.getMonth()];
  b.style.overflow = 'hidden';
  b.innerHTML = `<svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"><defs><clipPath id="lcc"><circle cx="20" cy="20" r="19"/></clipPath></defs><g clip-path="url(#lcc)"><rect width="40" height="40" fill="#f2f2f2"/><rect width="40" height="15" fill="#e86060"/><text x="20" y="11.2" text-anchor="middle" font-size="8" font-weight="700" fill="#fff" font-family="sans-serif">${mo}</text><text x="20" y="32" text-anchor="middle" font-size="17" font-weight="700" fill="#222" font-family="sans-serif">${d.getDate()}</text></g></svg>`;
}
function showSpaceSelector() {
  updateLobbyCalIcon();
  renderSpacesList();
  const cb = document.getElementById('lobby-cal-btn');
  if(cb) cb.style.display = currentUser ? 'flex' : 'none';
  updateLobbyGreeting();
  document.getElementById('space-selector').style.display = 'flex';
  document.body.classList.add('in-lobby');
  document.body.classList.remove('in-cabinet');
  if(typeof desktopCalSync === 'function') desktopCalSync(); // ПК: загрузить календарь, даже если в кабинет ещё не заходили
  if(typeof subscribeGlobalChatWatch === 'function') subscribeGlobalChatWatch();
  if(typeof refreshChatWatchState === 'function') refreshChatWatchState();
  if(typeof evPopupCheck === 'function') setTimeout(evPopupCheck, 800); // всплывающие напоминания о событиях
}
function hideSpaceSelector() {
  lobbyOpenActs.clear(); // при выходе из лобби кнопки под линией снова скрыты
  document.getElementById('space-selector').style.display = 'none';
  document.body.classList.remove('in-lobby');
}

function openCalendarFromLobby() {
  calFromLobby = true;
  hideSpaceSelector();
  openCalendar();
}
let showClosedSpaces = false;
function toggleClosedSpaces(){ showClosedSpaces = !showClosedSpaces; renderSpacesList(); }

let spacesUnreadCounts = {}; // spaceId -> суммарное число непрочитанных по всем чатам этого кабинета
let _globalEntryCounts = {}; // cardId -> последнее известное число записей (для детекции новых сообщений где угодно в приложении)
let _globalChatChannel = null;

let _cwMarks = {}, _cwCards = {}, _cwT = 0, _cwStatus = {};
async function refreshChatWatchState(force) {
  if(!currentUser?.id) return;
  if(force !== true && Date.now() - _cwT < 60000) { mcChatUnreadPaint(); return; } // не чаще раза в минуту (трафик, 27 ноября)
  _cwT = Date.now();
  const groupIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.status!=='closed').map(s=>s.id);
  if(!groupIds.length) { spacesUnreadCounts = {}; renderSpacesList(); return; }
  try {
    const [{ data: allCards }, { data: marks }] = await Promise.all([
      sb.from('cards').select('id,space_id,entries,chatParticipants,title,chatStatus,created_by').in('space_id', groupIds),
      sb.from('chat_read_marks').select('card_id,last_read_count').eq('user_id', currentUser.id)
    ]);
    const markMap = {}; (marks||[]).forEach(m=>markMap[m.card_id]=m.last_read_count||0);
    _cwMarks = markMap; _cwCards = {};
    { let ch = false; Object.keys(markMap).forEach(id => { if(mcCabinetMarkSet(id, markMap[id], true)) ch = true; }); // тест-драйв 3, п. 0.6: отметки из лобби — и для карточек чатов в кабинете
      if(ch && currentSpace && (currentSpace.type === 'family' || currentSpace.type === 'group') && typeof render === 'function') render(); }
    (allCards||[]).forEach(c => {
      if(!Array.isArray(c.chatParticipants) || !c.chatParticipants.length) return; // этап 7, 3.1: чат = непустой список участников
      _cwStatus[c.id] = c.chatStatus || 'active';
      if(c.chatStatus === 'closed') { _globalEntryCounts[c.id] = (c.entries||[]).length; return; } // закрытый чат непрочитанным не считаем // этап 5, п. 7.1: запоминаем статус, чтобы заметить запрос на закрытие в любом кабинете
      if(typeof mcChatMine === 'function' && !mcChatMine(c)) { _globalEntryCounts[c.id] = (c.entries||[]).length; return; } // этап 5, п. 1.5 и 4.9: чужой чат — не считаем непрочитанные
      const total = (c.entries||[]).length;
      _globalEntryCounts[c.id] = total;
      _cwCards[c.id] = { space: c.space_id, total, own: mcOwnFlags(c.entries, c.space_id) };
    });
    mcChatUnreadPaint();
  } catch(e) { console.log('refreshChatWatchState error:', e.message); }
}

function subscribeGlobalChatWatch() {
  if(_globalChatChannel) return; // уже подписаны, повторно не нужно
  _globalChatChannel = sb.channel('cards:all-watch')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cards' }, payload => {
      const n = payload.new;
      if(!n || !Array.isArray(n.chatParticipants)) return;
      const groupIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.status!=='closed').map(s=>s.id);
      if(!groupIds.includes(n.space_id)) return;
      const myName = (localStorage.getItem('mc_current_member')||currentUser?.display_name||'').toLowerCase().trim();
      if(!myName) return;
      const part = n.chatParticipants.map(x=>String(x).toLowerCase().trim());
      if(!part.includes(myName)) return;
      if(String(n.created_by||'').toLowerCase().trim() === myName) return;
      if(typeof showChatNotice === 'function') showChatNotice('💬 Новый чат', `${n.created_by||'Кто-то'} пригласил(а) тебя в чат «${n.title}»`, n.id, n.space_id);
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cards' }, payload => {
      const n = payload.new;
      const groupIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.status!=='closed').map(s=>s.id);
      if(!groupIds.includes(n.space_id) || !Array.isArray(n.chatParticipants)) return;
      // этап 5, п. 7.1–7.4: статус чата сменился — окно владельцу/участникам, даже если они в другом кабинете или в лобби
      { const _now = n.chatStatus || 'active', _was = _cwStatus[n.id]; _cwStatus[n.id] = _now;
        if(_was !== undefined && _was !== _now) {
          const _here = n.space_id === currentSpaceId && document.getElementById('space-selector')?.style.display === 'none'; // в открытом кабинете окно покажет обработчик кабинета (app-db)
          // в открытом кабинете и окно, и перерисовку делает обработчик кабинета (app-db); если здесь заранее подменить карточку,
          // он не увидит смены статуса и окно «❌ Запрос отклонён» не покажет (этап 5, п. 7.3)
          if(!_here) {
            if(typeof mcChatStatusNotice === 'function') mcChatStatusNotice(n, _was, _now);
            if(window._openViewId === n.id) { const i = (typeof cards !== 'undefined' ? cards : []).findIndex(c => c.id === n.id); if(i >= 0) { cards[i] = n; try { openView(n.id); } catch(e) {} } }
          }
        } }
      // этап 5, п. 1.5, 4.9, 6.2: чужой чат — без окон и счётчиков; меня только что добавили — сообщаем
      const _mine = typeof mcChatMine === 'function' ? mcChatMine(n) : true;
      if(!_mine) { _globalEntryCounts[n.id] = (n.entries||[]).length; if(_cwCards[n.id]) { delete _cwCards[n.id]; mcChatUnreadPaint(); } return; }
      if(_cwCards[n.id] === undefined && _globalEntryCounts[n.id] !== undefined && typeof showChatNotice === 'function') {
        showChatNotice('💬 Тебя добавили в чат', `«${n.title}» — теперь ты видишь всю переписку`, n.id, n.space_id);
      }
      const prevCount = _globalEntryCounts[n.id] ?? (n.entries||[]).length;
      const newTotal = (n.entries||[]).length;
      if(newTotal > prevCount) {
        const newEntry = (n.entries||[])[0];
        const myName = (localStorage.getItem('mc_current_member')||currentUser?.display_name||'').toLowerCase();
        const senderName = newEntry?.sessionCreator || '';
              if(senderName && senderName.toLowerCase() !== myName && window._openViewId !== n.id && typeof showChatNotice === 'function') {
          const preview = (newEntry.text || newEntry.sessionNote || '📎 Вложение').slice(0,60);
          showChatNotice('💬 ' + n.title, `${senderName}: ${preview}`, n.id, n.space_id);
        }
      }
      _globalEntryCounts[n.id] = newTotal;
      // считаем по самому сообщению из уведомления базы, без повторной загрузки всех карточек
      _cwCards[n.id] = { space: n.space_id, total: newTotal, own: mcOwnFlags(n.entries, n.space_id) };
      if(window._openViewId === n.id) _cwMarks[n.id] = newTotal; // чат открыт — прочитано
      mcChatUnreadPaint();
    })
    .subscribe();
}

// ─── ЛОББИ: цвет, инициалы, раскрытие кнопок ───
const SPACE_COLORS = ['#e8c56a','#5b9ee8','#5bb87a','#a07de8','#e88a3a','#e85bb0','#5bc8e8'];
let lobbyOpenActs = new Set(); // кабинеты с раскрытыми кнопками; сбрасывается при выходе из лобби
function spaceColor(s) {
  if(s.color) return s.color; // выбранный владельцем (появится позже)
  let h = 0; const n = s.name || '';
  for(let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  return SPACE_COLORS[h % SPACE_COLORS.length];
}
function spaceInitials(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if(!w.length) return '?';
  const a = Array.from(w[0])[0] || '?';
  const b = w.length > 1 ? (Array.from(w[1])[0] || '') : '';
  return (a + b).toUpperCase();
}
function membersWord(n) {
  const m = n % 10, c = n % 100;
  return n + (m === 1 && c !== 11 ? ' участник' : (m >= 2 && m <= 4 && (c < 10 || c >= 20) ? ' участника' : ' участников'));
}
// ─── ЛОББИ: виды кабинетов, фильтр, сортировка, закрепление (хранится на устройстве, отдельно для каждого пользователя) ───
// Чтобы добавить новый вид кабинета в фильтр — допиши сюда одну строку: id, список type из базы и название кнопки.
// icon и tag — обозначение вида на карточке; round — форма значка (круг / скруглённый квадрат).
const SPACE_TYPES = [
  {id:'group',    keys:['family','group'], label:'Чаты', tag:'Общий кабинет', icon:'💬', round:'50%'}, // бывший «Групповой»
  {id:'personal', keys:['personal'],       label:'Личные',    tag:'Личный',    icon:'👤', round:'16px'}
];
const LOBBY_SORTS = [['recent','Недавние'], ['unread','Непрочитанные'], ['name','По имени'], ['mine','Мой порядок']];
function spaceTypeOf(s) { return SPACE_TYPES.find(tp => tp.keys.includes(s.type)) || null; }
let lobbyType = null, lobbySort = null;
function lk(name) { return 'mc_' + name + '_' + (currentUser?.id || 'x'); }
function getSpacePins() { try { return new Set(JSON.parse(localStorage.getItem(lk('pins')) || '[]')); } catch(e) { return new Set(); } }
function toggleSpacePin(id) {
  const p = getSpacePins(); if(p.has(id)) p.delete(id); else p.add(id);
  try { localStorage.setItem(lk('pins'), JSON.stringify([...p])); } catch(e) {}
  renderSpacesList();
}
function getSpaceOpened() { try { return JSON.parse(localStorage.getItem(lk('opened')) || '{}') || {}; } catch(e) { return {}; } }
function markSpaceOpened(id) {
  const o = getSpaceOpened(); o[id] = Date.now();
  try { localStorage.setItem(lk('opened'), JSON.stringify(o)); } catch(e) {}
}
function setLobbyType(id) { lobbyType = id; try { localStorage.setItem(lk('lobby_type'), id); } catch(e) {} renderSpacesList(); }
function setLobbySort(id) { lobbySort = id; try { localStorage.setItem(lk('lobby_sort'), id); } catch(e) {} renderSpacesList(); }
function sortSpaces(arr) {
  const pins = getSpacePins(), opened = getSpaceOpened();
  const idx = new Map(arr.map((s, i) => [s.id, i]));
  const byOpened = (a, b) => (opened[b.id] || 0) - (opened[a.id] || 0);
  const ord = getSpaceOrder();
  const oi = s => { const i = ord.indexOf(s.id); return i < 0 ? 1e9 : i; };
  const cmp = {
    mine:   (a, b) => oi(a) - oi(b),
    recent: byOpened,
    unread: (a, b) => (spacesUnreadCounts[b.id] || 0) - (spacesUnreadCounts[a.id] || 0) || byOpened(a, b),
    name:   (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, {numeric:true, sensitivity:'base'})
  }[lobbySort] || (() => 0);
  const req = s => (s.owner_id === currentUser?.id && s.status !== 'closed' && (s.joinRequests||[]).length) ? 1 : 0; // тест-драйв 2, п. 6.2: запросы на вход — всегда наверху
  return arr.slice().sort((a, b) => (req(b) - req(a)) || (pins.has(b.id) - pins.has(a.id)) || cmp(a, b) || (idx.get(a.id) - idx.get(b.id)));
}
function renderLobbyFilters(typeBtns, count) {
  const box = document.getElementById('lobby-filters'); if(!box) return;
  let h = '';
  if(typeBtns.length > 1) {
    h += '<div class="lb-row">' + [{id:'all', label:'Все'}].concat(typeBtns).map(tp =>
      `<button class="lb-chip${lobbyType===tp.id?' on':''}" onclick="setLobbyType('${tp.id}')">${tp.icon ? tp.icon + ' ' : ''}${t(tp.label)}</button>`).join('') + '</div>';
  }
  if(count > 1) {
    h += '<div class="lb-row">' + LOBBY_SORTS.map(s =>
      `<button class="lb-chip sm${lobbySort===s[0]?' on':''}" onclick="setLobbySort('${s[0]}')">${t(s[1])}</button>`).join('') + '</div>';
    if(lobbySort === 'mine') h += '<div style="font-size:11px;color:var(--t3);padding:0 2px 8px">Переставляй карточки, потянув за значок ≡</div>';
  }
  box.innerHTML = h;
}
// ─── «Мой порядок»: перетаскивание карточек за значок ≡ ───
function getSpaceOrder() { try { return JSON.parse(localStorage.getItem(lk('order')) || '[]') || []; } catch(e) { return []; } }
function saveLobbyOrder(ids) {
  const regular = spaces.filter(s => s.status !== 'closed' && !(s.pendingInvites||[]).some(p => p.user_id === currentUser?.id));
  const saved = getSpaceOrder();
  const oi = s => { const i = saved.indexOf(s.id); return i < 0 ? 1e9 : i; };
  const all = regular.map((s, i) => [s, i]).sort((a, b) => oi(a[0]) - oi(b[0]) || a[1] - b[1]).map(x => x[0].id);
  const set = new Set(ids); let k = 0;
  const merged = all.map(id => set.has(id) ? ids[k++] : id);
  try { localStorage.setItem(lk('order'), JSON.stringify(merged)); } catch(e) {}
}
let _drag = null;
function spGripDown(e, id) {
  const card = e.currentTarget.closest('.sp-card'), list = document.getElementById('spaces-list');
  if(!card || !list) return;
  e.preventDefault();
  _drag = {id, card, list, pid: e.pointerId, y0: e.clientY, s0: list.scrollTop, y: e.clientY, before: null};
  card.classList.add('dragging');
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch(err) {}
  requestAnimationFrame(spDragTick);
}
function spGripMove(e) { if(_drag && e.pointerId === _drag.pid) _drag.y = e.clientY; }
function spDragTick() {
  const d = _drag; if(!d) return;
  if(!d.card.isConnected) { _drag = null; return; }
  const lr = d.list.getBoundingClientRect();
  if(d.y < lr.top + 50) d.list.scrollTop -= 10; else if(d.y > lr.bottom - 50) d.list.scrollTop += 10;
  d.card.style.transform = `translateY(${d.y - d.y0 + (d.list.scrollTop - d.s0)}px)`;
  const others = [...d.list.querySelectorAll('.sp-card[data-drag]')].filter(c => c !== d.card);
  others.forEach(c => c.classList.remove('drop-before', 'drop-after'));
  d.before = others.find(c => { const r = c.getBoundingClientRect(); return d.y < r.top + r.height / 2; }) || null;
  if(d.before) d.before.classList.add('drop-before'); else if(others.length) others[others.length - 1].classList.add('drop-after');
  requestAnimationFrame(spDragTick);
}
function spDragFinish(e, save) {
  const d = _drag; if(!d || e.pointerId !== d.pid) return;
  _drag = null;
  d.card.classList.remove('dragging'); d.card.style.transform = '';
  d.list.querySelectorAll('.sp-card').forEach(c => c.classList.remove('drop-before', 'drop-after'));
  if(save) {
    const ids = [...d.list.querySelectorAll('.sp-card[data-drag]')].map(c => c.dataset.drag).filter(x => x !== d.id);
    const at = d.before ? ids.indexOf(d.before.dataset.drag) : ids.length;
    ids.splice(at < 0 ? ids.length : at, 0, d.id);
    saveLobbyOrder(ids);
  }
  renderSpacesList();
}
function spGripUp(e) { spDragFinish(e, true); }
function spGripCancel(e) { spDragFinish(e, false); }
// ─── Выбор цвета значка кабинета (владелец) ───
const SPACE_PALETTE = SPACE_COLORS.concat(['#e86060', '#c8e85b']);
let _spaceColorPick = null; // null = автоматически по названию
function renderSpaceColorPal(boxId, current) {
  _spaceColorPick = current || null;
  const box = document.getElementById(boxId); if(!box) return;
  box.innerHTML = `<div class="swatch${!_spaceColorPick?' on':''}" onclick="pickSpaceColor(this,'${boxId}',null)" title="Автоматически" style="background:var(--s2);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:var(--t2)">A</div>`
    + SPACE_PALETTE.map(c => `<div class="swatch${_spaceColorPick===c?' on':''}" style="background:${c}" onclick="pickSpaceColor(this,'${boxId}','${c}')"></div>`).join('');
}
function pickSpaceColor(el, boxId, c) {
  _spaceColorPick = c;
  document.querySelectorAll('#' + boxId + ' .swatch').forEach(x => x.classList.remove('on'));
  el.classList.add('on');
}
function toggleSpaceActs(id) {
  if(lobbyOpenActs.has(id)) lobbyOpenActs.delete(id); else lobbyOpenActs.add(id);
  renderSpacesList();
}
function updateLobbyGreeting() {
  const g = document.getElementById('lobby-greet'), u = document.getElementById('lobby-user');
  const hr = new Date().getHours();
  const txt = hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
  if(g) g.textContent = t(txt);
  if(u) u.textContent = currentUser?.display_name || '';
}

function spaceRowHTML(s) {
  const members = (s.members||[]).length;
  const isOwner = s.owner_id===currentUser?.id;
  const isClosed = s.status==='closed';
  const myInvite = (s.pendingInvites||[]).find(p=>p.user_id===currentUser?.id);
  if(myInvite) {
    return `<div style="background:var(--s2);border:1px solid var(--accent);border-radius:var(--r);padding:18px 16px;margin-bottom:10px">
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">
        <div style="font-size:32px">👋</div>
        <div style="flex:1">
          <div style="font-size:17px;font-weight:700">${esc(s.name)}</div>
          <div style="font-size:13px;color:var(--t2);margin-top:2px">${esc(myInvite.invitedBy)} зовёт тебя в общий кабинет</div>
        </div>
      </div>
      <div style="display:flex;gap:8px">
        <button onclick="acceptGroupInvite('${s.id}')" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px;font-size:14px;font-weight:700;cursor:pointer">✓ Принять</button>
        <button onclick="declineGroupInvite('${s.id}')" style="flex:1;background:var(--s1);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px;font-size:14px;cursor:pointer">✕ Отклонить</button>
      </div>
    </div>`;
  }
  const myReq = (s.joinRequests||[]).find(r=>r.user_id===currentUser?.id);
  if(myReq && !isOwner && !(s.members_auth||[]).some(m=>m.user_id===currentUser?.id)) {
    return `<div style="background:var(--s2);border:1px dashed var(--accent);border-radius:var(--r);padding:16px;margin-bottom:12px">
      <div style="display:flex;align-items:center;gap:14px">
        <div style="font-size:28px">⏳</div>
        <div style="flex:1;min-width:0">
          <div dir="auto" style="font-size:17px;font-weight:700;overflow-wrap:anywhere">${esc(s.name)}</div>
          <div style="font-size:13px;color:var(--t2);margin-top:2px">Запрос отправлен владельцу. Кабинет откроется, когда он подтвердит</div>
        </div>
      </div>
      <button onclick="cancelJoinRequest('${s.id}')" style="margin-top:10px;background:var(--s1);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:8px 14px;font-size:13px;cursor:pointer;font-family:inherit">Отменить запрос</button>
    </div>`;
  }
  const isGroup = s.type==='family';
  const amMember = isGroup && !isOwner && (s.members||[]).some(m=>m.user_id===currentUser?.id);
  const bb = 'border-radius:8px;padding:8px 12px;font-size:13px;cursor:pointer;font-family:inherit;';
  const acts = [];
  if(!isClosed && isGroup && isOwner) {
    acts.push(`<button onclick="getShareLink('${s.id}')" style="${bb}background:rgba(232,197,106,.15);border:1px solid rgba(232,197,106,.3);color:var(--accent)">🔗 Пригласить</button>`);
    acts.push(`<button onclick="openManageMembers('${s.id}')" style="${bb}background:var(--s1);border:1px solid var(--b1);color:var(--t2)">👥 Участники</button>`);
  }
  if(!isClosed && (!isGroup || isOwner)) {
    acts.push(`<button onclick="openEditSpace('${s.id}')" style="${bb}background:var(--s1);border:1px solid var(--b1);color:var(--t2)">✏️ Изменить</button>`);
  }
  if(!isClosed && isGroup && isOwner) {
    acts.push(`<button onclick="closeGroupSpace('${s.id}')" style="${bb}background:rgba(232,96,96,.12);border:1px solid rgba(232,96,96,.3);color:var(--red)">🔒 Закрыть</button>`);
  }
  if(!isClosed && amMember) {
    acts.push(`<button onclick="leaveGroup('${s.id}')" style="${bb}background:rgba(232,96,96,.12);border:1px solid rgba(232,96,96,.3);color:var(--red)">🚪 Выйти</button>`);
  }
  const open = acts.length > 0 && lobbyOpenActs.has(s.id);
  const unreadN = (!isClosed && spacesUnreadCounts[s.id]) || 0; // красный кружок на значке (16 ноября: вместо метки после названия)
  const tp = spaceTypeOf(s);
  const sub = tp ? (tp.icon + ' ' + t(tp.tag) + (tp.id === 'group' && members ? ' · ' + membersWord(members) : '')) : (members ? '👥 ' + membersWord(members) : '');
  const canDrag = lobbySort === 'mine' && !isClosed;
  const pinned = getSpacePins().has(s.id);
  spCardCss();
  const below = open || (isOwner && !isClosed && (s.joinRequests||[]).length); // есть ли что-то под верхней частью
  return `<div style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--r);padding:16px 16px ${below ? 16 : 0}px;margin-bottom:12px;opacity:${isClosed?.7:1}"${canDrag ? ` class="sp-card" data-drag="${s.id}"` : ' class="sp-card"'}>
    <div class="sp-top${below ? '' : ' solo'}">
      ${spCoverHTML(s.cover)}
      <div style="display:flex;align-items:center;gap:10px;position:relative">
        ${canDrag ? `<div class="sp-grip" onpointerdown="spGripDown(event,'${s.id}')" onpointermove="spGripMove(event)" onpointerup="spGripUp(event)" onpointercancel="spGripCancel(event)" title="Потяни, чтобы переставить">≡</div>` : ''}
        <div onclick="onSpaceClick('${s.id}')" style="display:flex;align-items:center;gap:14px;flex:1;min-width:0;cursor:pointer;padding-right:${(!isClosed || acts.length) ? 62 : 0}px">
          ${spIconHTML(s, unreadN)}
          <div style="flex:1;min-width:0">
            <div style="font-size:17px;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span dir="auto" style="overflow-wrap:anywhere">${esc(s.name)}</span>${(s.has_password||s.password)?'<span style="font-size:13px;opacity:.55">🔒</span>':''}${isClosed?'<span style="font-size:11px;color:var(--t3);font-weight:400">(закрыт)</span>':''}</div>
            <div style="font-size:12px;color:var(--t3);margin-top:3px">${sub}</div>
          </div>
        </div>
      </div>
      <div class="sp-btns">
        ${!isClosed ? `<button class="sp-star${pinned?' on':''}" onclick="toggleSpacePin('${s.id}')" aria-label="Закрепить" title="Закрепить вверху">${spStarSVG(pinned)}</button>` : ''}
        ${acts.length ? `<button class="sp-chev${open?' on':''}" onclick="toggleSpaceActs('${s.id}')" aria-label="Действия" title="Действия">${SP_TRI_SVG}</button>` : ''}
      </div>
    </div>
    ${(isOwner && !isClosed && (s.joinRequests||[]).length) ? `<div onclick="openManageMembers('${s.id}')" style="margin-top:10px;background:rgba(232,197,106,.15);border:1px solid rgba(232,197,106,.4);border-radius:8px;padding:8px 12px;font-size:13px;color:var(--accent);cursor:pointer">🔔 Запросов на вход: ${(s.joinRequests||[]).length} — посмотреть</div>` : ''}
    ${open ? `<div class="sp-acts">${acts.join('')}</div>` : ''}
  </div>`;
}

async function leaveGroup(spaceId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  if(!(await mcAsk('Выйти из общего кабинета «' + space.name + '»?', 'Выйти', 'Остаться', true))) return;
  const myName = (space.members||[]).find(m=>m.user_id===currentUser?.id)?.name;
  space.members = (space.members||[]).filter(m=>m.user_id!==currentUser?.id);
  space.members_auth = (space.members_auth||[]).filter(m=>m.user_id!==currentUser?.id);
  spaces = spaces.filter(s=>s.id!==spaceId);
  try {
    if(typeof logEvent === 'function') await logEvent(spaceId, space.name, 'member_left', 'покинул(а) общий кабинет', null, myName); // пока ещё участник: после выхода запись в журнал кабинета уже не пустят
    if(space.owner_id && typeof notifyUsers==='function') await notifyUsers([space.owner_id], '🚪 Участник вышел из общего кабинета', `${myName||'Участник'} покинул(а) «${space.name}»`); // тоже до выхода: сервер пушей пропускает только людей из общих кабинетов
    const { error } = await sb.rpc('mc_leave_space', { sid: spaceId }); if(error) throw error; // 17 декабря: через сервер
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    renderSpacesList();
    toast('Ты вышел(ла) из общего кабинета');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

function renderSpacesList() {
  document.getElementById('space-selector')?.classList.toggle('has-space', !!(spaces && spaces.length));
  document.body.classList.toggle('lobby-empty', !(spaces && spaces.length)); // ПК: пустое лобби на весь экран, без разделителя (тест-драйв 1, п. 1)
  const ownsGroup = (spaces||[]).some(s => (s.type==='family'||s.type==='group') && s.owner_id === currentUser?.id);
  document.body.classList.toggle('owns-group', ownsGroup);
   renderLobbyPanels();
  if(lobbyType === null) lobbyType = localStorage.getItem(lk('lobby_type')) || 'all';
  if(lobbySort === null) lobbySort = localStorage.getItem(lk('lobby_sort')) || 'recent';
  const list = document.getElementById('spaces-list');
  const hasInvite = s => (s.pendingInvites||[]).some(p=>p.user_id===currentUser?.id)
    || ((s.joinRequests||[]).some(r=>r.user_id===currentUser?.id) && s.owner_id!==currentUser?.id && !(s.members_auth||[]).some(m=>m.user_id===currentUser?.id));
  const activeAll = spaces.filter(s=>s.status!=='closed');
  const invites = activeAll.filter(hasInvite);
  const regular = activeAll.filter(s=>!hasInvite(s));
  const closedAll = spaces.filter(s=>s.status==='closed');
  // кнопки фильтра появляются только для видов, у которых есть кабинеты
  const typeBtns = SPACE_TYPES.filter(tp => regular.concat(closedAll).some(s=>tp.keys.includes(s.type)));
  if(lobbyType !== 'all' && !typeBtns.some(tp=>tp.id===lobbyType)) lobbyType = 'all';
  const flt = lobbyType === 'all' ? null : SPACE_TYPES.find(tp=>tp.id===lobbyType);
  const match = s => !flt || flt.keys.includes(s.type);
  const shown = sortSpaces(regular.filter(match));
  const closed = closedAll.filter(match);
  renderLobbyFilters(typeBtns, regular.length);
  list.innerHTML = invites.map(spaceRowHTML).join('')
    + shown.map(spaceRowHTML).join('')
    + (closed.length ? `<div onclick="toggleClosedSpaces()" style="text-align:center;font-size:13px;color:var(--t3);cursor:pointer;padding:10px 0">🔒 Закрытые общие кабинеты (${closed.length}) ${showClosedSpaces?'▲':'▼'}</div>` : '')
    + (showClosedSpaces ? closed.map(spaceRowHTML).join('') : '');
  if(!(spaces && spaces.length)) list.innerHTML = mcEmptyLobbyHTML(); // тест-драйв 2, п. 0.3: пустое лобби, вариант Б
}

// ── Мобильный свайп для открытия/закрытия панелей А/Б — в лобби и в кабинетах, но не в карточке/чате ──
function canSwipeLobbyPanels() {
  const cardOpen = document.getElementById('view-ov')?.classList.contains('on');
  const editOpen = document.getElementById('edit-ov')?.classList.contains('on');
  if(cardOpen || editOpen) return false;
  if(window.matchMedia && matchMedia('(min-width:900px)').matches) return false; // ПК: панель и так видна справа, жест не нужен
  return document.body.classList.contains('in-lobby') || !!currentSpaceId;
}

function isInsideHorizontalScroller(target) {
  let el = target;
  while(el && el !== document.body) {
    if(el.scrollWidth > el.clientWidth + 2) {
      const style = getComputedStyle(el);
      if(style.overflowX === 'auto' || style.overflowX === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

let lobbySwipeStartX = null, lobbySwipeStartY = null;
document.addEventListener('touchstart', e => {
  if(!canSwipeLobbyPanels()) return;
  if(e.touches.length !== 1) return;
  if(isInsideHorizontalScroller(e.target)) return; // не мешаем прокрутке рубрик/вкладок/фото
  lobbySwipeStartX = e.touches[0].clientX;
  lobbySwipeStartY = e.touches[0].clientY;
}, {passive:true});

document.addEventListener('touchend', e => {
  if(lobbySwipeStartX === null) return;
  const t = e.changedTouches[0];
  const dx = (t?.clientX ?? lobbySwipeStartX) - lobbySwipeStartX;
  const dy = (t?.clientY ?? lobbySwipeStartY) - lobbySwipeStartY;
  lobbySwipeStartX = null; lobbySwipeStartY = null;
  if(Math.abs(dx) < 60 || Math.abs(dy) > 80) return;
  if(!canSwipeLobbyPanels()) return; // на случай если карточка открылась ровно во время жеста
  const isOpen = document.body.classList.contains('lobby-panels-open');
  if(dx < 0 && !isOpen) {
    document.body.classList.add('lobby-panels-open');
    if(typeof renderLobbyPanels === 'function') renderLobbyPanels();
  } else if(dx > 0 && isOpen) {
    closeLobbyPanelsSwipe();
  }
}, {passive:true});

function closeLobbyPanelsSwipe() {
  document.body.classList.remove('lobby-panels-open');
}

async function closeGroupSpace(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  if(!(await mcAsk('Закрыть общий кабинет «' + space.name + '»? Все её чаты станут доступны только для просмотра.', 'Закрыть кабинет', 'Отмена', true))) return;
  space.status = 'closed';
  try { await sb.from('spaces').update({status:'closed'}).eq('id', id); } catch(e) {}
  localStorage.setItem('mc_spaces', JSON.stringify(spaces));
  renderSpacesList();
    const closedTitle = '🔒 Общий кабинет закрыт';
  const closedBody = `«${space.name}» закрыт и перемещён в архив`;
  if(typeof showChatNotice === 'function') showChatNotice(closedTitle, closedBody, null);
  if(typeof logEvent === 'function') logEvent(id, space.name, 'group_closed', 'закрыл(а) общий кабинет', null);
  const authIds = (space.members_auth||[]).map(m=>m.user_id).filter(Boolean);
  if(authIds.length && typeof notifyUsers === 'function') await notifyUsers(authIds, closedTitle, closedBody);
  toast('✓ Общий кабинет закрыт');
}

function onSpaceClick(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  if(space.has_password || space.password) {
    pendingSpaceId = id;
    document.getElementById('space-pwd-name').textContent = space.name;
    document.getElementById('space-pwd-inp').value = '';
    document.getElementById('space-pwd-err').textContent = '';
    document.getElementById('space-pwd-ov').classList.add('on');
    setTimeout(()=>document.getElementById('space-pwd-inp').focus(), 300);
  } else {
    afterPasswordOrDirect(id);
  }
}
let _mcPwdTyped = ''; // пароль, который человек только что ввёл: нужен серверу при входе по ссылке
async function enterSpacePwd() {
  const space = spaces.find(s=>s.id===pendingSpaceId); if(!space) return;
  const v = document.getElementById('space-pwd-inp').value;
  // 17 декабря (защита базы): пароль кабинета больше не скачивается — проверяет сервер
  const amIn = space.owner_id === currentUser?.id || (space.members_auth||[]).some(m=>m.user_id===currentUser?.id);
  let ok = false;
  if(amIn) {
    try { const { data, error } = await sb.rpc('mc_check_space_password', { sid: space.id, pwd: v }); if(error) throw error; ok = !!data; }
    catch(e) {
      if(space.password) ok = v === space.password; // база ещё не обновлена (до security-step1.sql) — по-старому
      else { document.getElementById('space-pwd-err').textContent = 'Нет связи с сервером — попробуйте ещё раз'; return; }
    }
  } else ok = !!v; // не участник: пароль проверит сервер при входе (mcJoinByPassword)
  if(ok) {
    _mcPwdTyped = amIn ? '' : v;
    document.getElementById('space-pwd-ov').classList.remove('on');
    afterPasswordOrDirect(pendingSpaceId);
  } else {
    document.getElementById('space-pwd-err').textContent = '❌ Неверный пароль';
    const inp = document.getElementById('space-pwd-inp');
    inp.value = ''; inp.classList.add('err');
    setTimeout(()=>inp.classList.remove('err'), 600);
  }
}
function setCurrentSpace(id, loadNew) {
  currentSpaceId = id;
  currentSpace = spaces.find(s=>s.id===id);
  localStorage.setItem('mc_current_space', id);
  if(typeof markSpaceOpened === 'function') markSpaceOpened(id);
   hideSpaceSelector();
  document.body.classList.add('in-cabinet');
  if(typeof renderLobbyPanels === 'function') renderLobbyPanels();
  document.getElementById('space-pwd-ov').classList.remove('on');
  document.getElementById('space-member-ov').classList.remove('on');
document.getElementById('current-space-name').textContent = currentSpace.name;
    if(typeof updateNewCardBtnLabel === 'function') updateNewCardBtnLabel();
  if(typeof updateTabsForSpaceType === 'function') updateTabsForSpaceType();
  const btn = document.getElementById('current-member-btn');
  const lbl = document.getElementById('current-member-label');
  if(btn && lbl) {
    const member = localStorage.getItem('mc_current_member');
    if(currentSpace.type === 'family' && member) {
      lbl.textContent = 'Я онлайн';
      btn.style.display = 'inline-flex';
    } else {
      btn.style.display = 'none';
    }
  }
  if(loadNew) { loadData(); if(typeof mcCabinetMarksReload === 'function') mcCabinetMarksReload(); } // тест-драйв 3, п. 0.6: свежие отметки «прочитано» при входе в кабинет
  if(currentSpace?.type === 'family') {
    subscribeRealtimeCards(id);
    subscribePresence(id);
  } else if(currentSpace && typeof subscribeRealtimeCards === 'function') {
    subscribeRealtimeCards(id); // тест-драйв 3, п. 10.2: и в личном кабинете карточка с другого устройства появляется сама
  }
}
function switchSpace() {
  localStorage.removeItem('mc_current_space');
  unsubscribeRealtimeCards();
  unsubscribePresence();
  currentSpaceId = null; currentSpace = null;
  cards = []; cats = [];
  render();
  renderSpacesList();
  showSpaceSelector();
}
// ─── CREATE SPACE ────────────────────────────
function openCreateSpace() {
  document.getElementById('new-space-name').value = '';
  document.getElementById('new-space-pwd').value = '';
  document.getElementById('new-space-type').value = 'personal';
  document.getElementById('new-space-name').placeholder = 'Например: Наша семья';
  renderSpaceColorPal('new-space-pal', null);
  document.getElementById('create-space-ov').classList.add('on');
  setTimeout(()=>document.getElementById('new-space-name').focus(), 300);
}
function closeCreateSpace() { document.getElementById('create-space-ov').classList.remove('on'); }

let newSpaceSelectedContacts = new Set();
function renderNewSpaceContacts() {
  const box = document.getElementById('new-space-contacts'); if(!box) return;
  newSpaceSelectedContacts.clear();
  const known = getKnownContacts(null);
  box.innerHTML = known.length
    ? known.map(c=>`<button type="button" class="ns-contact-btn" data-uid="${c.user_id}" onclick="toggleNewSpaceContact('${c.user_id}',this)" style="background:transparent;border:1px solid var(--b1);border-radius:14px;padding:6px 12px;font-size:13px;color:var(--t2);cursor:pointer">${esc(c.name)}</button>`).join('')
    : '<div style="font-size:12px;color:var(--t3)">Пока нет знакомых людей — пригласишь позже</div>';
}
function toggleNewSpaceContact(userId, btn) {
  if(newSpaceSelectedContacts.has(userId)) {
    newSpaceSelectedContacts.delete(userId);
    btn.style.background = 'transparent'; btn.style.color = 'var(--t2)';
  } else {
    newSpaceSelectedContacts.add(userId);
    btn.style.background = 'var(--accent)'; btn.style.color = '#0f0f0f';
  }
}
function showCreatedSpacePopup(spaceName, invitedNames) {
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1001;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:22px;max-width:380px;width:100%">
    <div style="font-size:18px;font-weight:700;margin-bottom:10px">✓ «${esc(spaceName)}» создан</div>
    ${invitedNames.length
      ? `<div style="font-size:13px;color:var(--t2);margin-bottom:8px">Приглашены:</div>
         <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px">${invitedNames.map(n=>`<span style="background:var(--s2);border:1px solid var(--b1);border-radius:14px;padding:6px 12px;font-size:13px;color:var(--t1)">${esc(n)}</span>`).join('')}</div>`
      : `<div style="font-size:13px;color:var(--t2);margin-bottom:16px">Пока никого не пригласили — можно сделать это в «Управлении участниками»</div>`}
    <button onclick="this.closest('[style*=fixed]').remove()" style="width:100%;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer">Готово</button>
  </div>`;
  document.body.appendChild(div);
}

async function createSpace() {
  const name = document.getElementById('new-space-name').value.trim(); if(!name) return;
  const type = document.getElementById('new-space-type').value;
  if(type==='family' && !currentUser?.phone) { openPhoneRequiredModal(()=>createSpace()); return; }
  const pwd  = document.getElementById('new-space-pwd').value.trim() || null;
  const id   = 'sp_' + uid();
  const share_token = uid().slice(0,12);
  const owner_id = currentUser?.id || null;
  const memberColors = ['#e8a83a','#5b9ee8','#a07de8','#5bb87a','#e85bb0','#5bc8e8','#e86060','#c8e85b'];
  const initialMembers = type==='family' ? [{name: currentUser?.display_name||'', color: memberColors[0], user_id: owner_id}] : [];
  const initialAuth = type==='family' && owner_id ? [{user_id: owner_id, name: currentUser?.display_name||''}] : [];
  const space = {id, name, type, password:pwd, members:initialMembers, members_auth:initialAuth, share_token, owner_id, color:_spaceColorPick};
  try {
    const {error} = await sb.from('spaces').insert(space);
    if(error) throw error;
       // Стартовые рубрики — только для личного кабинета; у группового/семейного рубрики появляются только вручную при создании чатов
    const defaultCats = type === 'personal'
      ? [{name:'Личное',color:'#5b9ee8'}]
      : [];
    if(defaultCats.length) await sb.from('categories').insert(defaultCats.map(c => ({...c, space_id: id})));
    space.has_password = !!pwd; space.password = null; // 17 декабря: пароль хранится только на сервере (space_secrets)
      spaces.push(space);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    if(localStorage.getItem('mc_current_member')===null || type==='family') localStorage.setItem('mc_current_member', currentUser?.display_name||'');

    let invitedNames = [];
    if(type==='family' && newSpaceSelectedContacts.size) {
      const known = getKnownContacts(null);
      const invitedBy = currentUser?.display_name || 'Кто-то';
      const invites = [...newSpaceSelectedContacts].map(uid=>{
        const c = known.find(k=>k.user_id===uid);
        return c ? {user_id:uid, name:c.name, invitedBy, invitedAt:new Date().toISOString()} : null;
      }).filter(Boolean);
      if(invites.length) {
        space.pendingInvites = invites;
        await sb.from('spaces').update({pendingInvites: invites}).eq('id', id);
        localStorage.setItem('mc_spaces', JSON.stringify(spaces));
        if(typeof notifyUsers === 'function') await notifyUsers(invites.map(i=>i.user_id), '👋 Приглашение в общий кабинет', `${invitedBy} зовёт тебя в «${name}»`);
        invitedNames = invites.map(i=>i.name);
      }
    }

    closeCreateSpace();
    renderSpacesList();
    toast('✓ Кабинет «'+name+'» создан');
    if(type === 'family') showCreatedSpacePopup(name, invitedNames);
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
function showShareLink(space) {
  const link = `${_SITE_URL}?space=${space.share_token}`;
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1001;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:24px;max-width:380px;width:100%">
    <div style="font-size:18px;font-weight:700;margin-bottom:10px">🔗 Пригласить в «${esc(space.name)}»</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:12px">Отправь ссылку или дай отсканировать QR — человек получит приглашение с подтверждением</div>
     <div id="share-qr-box" style="display:flex;justify-content:center;background:#fff;border-radius:var(--rsm);padding:14px;margin-bottom:10px"></div>
    <div style="background:var(--s2);border-radius:var(--rsm);padding:11px;font-size:12px;word-break:break-all;color:var(--accent);margin-bottom:10px">${link}</div>
    ${(space.has_password||space.password)?`<div style="font-size:13px;color:var(--t2);margin-bottom:12px">🔒 Пароль: <strong id="share-pwd-val" style="color:var(--t1)">…</strong></div>`:''}
    <button onclick="const b=document.getElementById('share-known-contacts-box');const show=b.style.display==='none';b.style.display=show?'block':'none';if(show)renderKnownContacts('${space.id}','share-known-contacts-list')" style="width:100%;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;margin-bottom:10px">👥 Добавить из списка знакомых</button>
    <div id="share-known-contacts-box" style="display:none;margin-bottom:4px"><div id="share-known-contacts-list"></div></div>
    <div style="display:flex;gap:8px">
      <button onclick="navigator.clipboard.writeText('${link}').then(()=>toast('✓ Скопировано'))" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer">Скопировать</button>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px 16px;font-size:14px;cursor:pointer">Закрыть</button>
    </div>
  </div>`;
  document.body.appendChild(div);
  if(div.querySelector('#share-pwd-val')) sb.rpc('mc_space_password', { sid: space.id }).then(({ data }) => { const el = div.querySelector('#share-pwd-val'); if(el) el.textContent = data || '—'; }).catch(() => {}); // 17 декабря: пароль видит только владелец, с сервера
  const qrBox = div.querySelector('#share-qr-box');
  if(qrBox && typeof QRCode !== 'undefined') {
    new QRCode(qrBox, { text: link, width: 180, height: 180, colorDark: '#0f0f0f', colorLight: '#ffffff' });
  }
}
// ─── MEMBER SELECTOR ────────────────────────
async function afterPasswordOrDirect(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  const members = space.members||[];
  // 17 декабря (защита базы): не участник видит кабинет только по ссылке — войти можно лишь с паролем (проверяет сервер)
  const _me = currentUser?.id, _amIn = !_me || space.owner_id === _me || (space.members_auth||[]).some(m=>m.user_id===_me);
  if(!_amIn) { if(space.has_password || space.password) await mcJoinByPassword(space); else mcRemovedFromSpace(space); return; }
 if(space.type==='family' && members.length > 0) {
    const matched = members.find(m => m.user_id && m.user_id === currentUser?.id);
    if(matched) {
      localStorage.setItem('mc_current_member', matched.name);
      setCurrentSpace(id, true);
    } else if(currentUser?.id && !(space.has_password || space.password) && space.owner_id !== currentUser.id) {
      // тест-драйв 2, п. 5.8: без пароля сам себя не добавляет. Старый участник (имя записано без аккаунта) — имя привязывается к нему;
      // иначе владелец его убрал
      // 17 декабря (защита базы): привязка «по совпадению имени» убрана — не-участник не может менять кабинет (таких записей в базе нет)
      mcRemovedFromSpace(space);
    } else if(currentUser?.id) {
      await mcJoinByPassword(space); // тест-драйв 1, п. 7: человек входит под своим именем, владельцу — пуш
    } else {
      showMemberSelector(id); // без аккаунта (старый режим)
    }
  } else {
    setCurrentSpace(id, true);
  }
}
function showMemberSelector(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  pendingSpaceId = id;
  document.getElementById('space-member-name').textContent = space.name;
  const list = document.getElementById('space-member-list');
  list.innerHTML = (space.members||[]).map(m =>
    `<button onclick="selectMember('${esc(m.name)}')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:13px 16px;font-size:16px;font-weight:600;color:var(--t1);cursor:pointer;font-family:inherit;text-align:left">${esc(m.name)}</button>`
  ).join('');
  document.getElementById('space-member-ov').classList.add('on');
}
function selectMember(name) {
  localStorage.setItem('mc_current_member', name);
  setCurrentSpace(pendingSpaceId, true);
}
function switchMember() {
  if(!currentSpaceId) return;
  memberFilterOn = !memberFilterOn;
  const btn = document.getElementById('current-member-btn');
  if(btn) btn.style.background = memberFilterOn ? 'rgba(232,197,106,.4)' : 'rgba(232,197,106,.15)';
  render();
}
// ─── DELETE SPACE ────────────────────────────
async function deleteSpace(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  if(!(await mcAsk('Удалить кабинет «'+space.name+'»? Все карточки будут удалены.', 'Удалить', 'Отмена', true))) return;
  try {
    let _spCards = [];
    try { const { data: _d } = await sb.from('cards').select('id,attachments,entries').eq('space_id', id); _spCards = _d || []; } catch(e) {}
    await sb.from('cards').delete().eq('space_id', id);
    await sb.from('spaces').delete().eq('id', id);
    try { await storageRemoveAtts(_spCards.flatMap(c => cardAttsOf(c)), _spCards.map(c => c.id)); } catch(e) {}
    try { await spCoverRemoveAll(id, space.cover); } catch(e) {} // обложка кабинета (16 ноября)
    spaces = spaces.filter(s=>s.id!==id);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
document.getElementById('edit-space-dialog')?.remove();
    document.getElementById('manage-members-ov')?.classList.remove('on');
    if(currentSpaceId===id) switchSpace();
    else renderSpacesList();
    toast('✓ Кабинет удалён');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
// ─── MANAGE MEMBERS ─────────────────────────
let managingSpaceId = null;
async function pickFromContacts() {
  if(!('contacts' in navigator) || !('ContactsManager' in window)) return;
  try {
    const contacts = await navigator.contacts.select(['name','tel'], {multiple:false});
    if(!contacts.length) return;
    const c = contacts[0];
    const phone = (c.tel && c.tel[0]) ? normalizePhone(c.tel[0]) : '';
    if(!phone) { toast('У выбранного контакта нет номера телефона', true); return; }
    const contactName = (c.name && c.name[0]) ? c.name[0] : '';
    addMemberToSpace(phone, contactName);
  } catch(e) { /* пользователь отменил выбор контакта */ }
}

function getKnownContacts(excludeSpaceId) {
  const seen = new Map();
  spaces.forEach(s => {
    if(s.id === excludeSpaceId) return;
    (s.members_auth||[]).forEach(m => {
      if(m.user_id === currentUser?.id) return;
      if(!seen.has(m.user_id)) seen.set(m.user_id, m.name);
    });
  });
  return [...seen.entries()].map(([user_id,name])=>({user_id,name}));
}

function renderKnownContacts(spaceId, containerId) {
  const cid = containerId || 'known-contacts-list';
  const box = document.getElementById(cid);
  if(!box) return;
  const space = spaces.find(s=>s.id===spaceId);
  const alreadyIn = new Set((space?.members_auth||[]).map(m=>m.user_id));
  const alreadyInvited = new Set((space?.pendingInvites||[]).map(p=>p.user_id));
  const known = getKnownContacts(spaceId).filter(c=>!alreadyIn.has(c.user_id) && !alreadyInvited.has(c.user_id));
  box.innerHTML = known.length ? `<div style="font-size:12px;color:var(--t3);margin:10px 0 6px">Уже знакомые</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px">
      ${known.map(c=>`<button onclick="inviteKnownContact('${spaceId}','${c.user_id}','${esc(c.name)}','${cid}')" style="background:var(--s2);border:1px solid var(--b1);border-radius:14px;padding:6px 12px;font-size:13px;color:var(--t1);cursor:pointer">${esc(typeof getDisplayName==='function' ? getDisplayName(spaceId, c.user_id, c.name) : c.name)}</button>`).join('')}
    </div>` : '<div style="font-size:12px;color:var(--t3);margin:10px 0 6px">Нет новых знакомых для добавления</div>';
}

async function inviteKnownContact(spaceId, userId, name, containerId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  const invitedBy = localStorage.getItem('mc_current_member') || currentUser?.display_name || 'Кто-то';
  space.pendingInvites = [...(space.pendingInvites||[]), {user_id:userId, name, invitedBy, invitedAt:new Date().toISOString()}];
  try {
    await sb.from('spaces').update({pendingInvites: space.pendingInvites}).eq('id', spaceId);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    if(typeof notifyUsers === 'function') await notifyUsers([userId], '👋 Приглашение в общий кабинет', `${invitedBy} зовёт тебя в «${space.name}»`);
    renderKnownContacts(spaceId, containerId);
    toast('✓ Приглашение отправлено ' + name);
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

function openManageMembers(id) {
  const btn = document.getElementById('contacts-pick-btn');
  const matchBtn = document.getElementById('match-contact-btn');
  const hasContactsApi = ('contacts' in navigator && 'ContactsManager' in window) && (window.mcNativeContacts || !(typeof window.isNativeApp === 'function' && window.isNativeApp())); // тест-драйв 2, п. 5.7: в старой сборке APK нет; в новой — McSys.pickContact (app-native.js)
  if(btn) btn.style.display = hasContactsApi ? 'block' : 'none';
  if(matchBtn) matchBtn.style.display = hasContactsApi ? 'block' : 'none';
  renderKnownContacts(id);
  managingSpaceId = id;
  const space = spaces.find(s=>s.id===id); if(!space) return;
  document.getElementById('manage-members-title').textContent = space.name + ' — Участники';
  renderManageMembersList();
  document.getElementById('manage-members-ov').classList.add('on');
}
function renderManageMembersList() {
  const space = spaces.find(s=>s.id===managingSpaceId); if(!space) return;
  const el = document.getElementById('manage-members-list');
  const members = space.members||[];
  const reqs = space.joinRequests||[];
  const reqHTML = reqs.length ? `<div style="font-size:13px;font-weight:700;color:var(--accent);margin-bottom:6px">🔔 Запросы на вход</div>`
    + reqs.map(r => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:rgba(232,197,106,.1);border:1px solid rgba(232,197,106,.4);border-radius:var(--rsm);padding:10px 12px;margin-bottom:6px">
        <span dir="auto" style="font-size:15px;overflow-wrap:anywhere">${esc(r.name)}</span>
        <span style="display:flex;gap:6px;flex-shrink:0">
          <button onclick="approveJoinRequest('${space.id}','${r.user_id}')" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:7px 12px;font-size:13px;font-weight:700;cursor:pointer">✓ Принять</button>
          <button onclick="declineJoinRequest('${space.id}','${r.user_id}')" style="background:var(--s1);border:1px solid var(--b1);color:var(--t2);border-radius:8px;padding:7px 10px;font-size:13px;cursor:pointer">✕</button>
        </span></div>`).join('') + '<div style="height:10px"></div>' : '';
  if(!members.length) { el.innerHTML = reqHTML + '<div style="font-size:14px;color:var(--t3)">Нет участников</div>'; return; }
  el.innerHTML = reqHTML + members.map(m => {
       const shown = m.user_id ? getDisplayName(managingSpaceId, m.user_id, m.name) : m.name;
    const hasAlias = m.user_id && memberAliases[m.user_id];
    return `<div style="display:flex;align-items:center;justify-content:space-between;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:11px 14px">
      <span style="font-size:15px;display:flex;align-items:center;gap:8px;min-width:0">${typeof mcAvatar==='function'?mcAvatar({userId:m.user_id,name:m.name,label:m.user_id===currentUser?.id?'Я':shown,spaceId:managingSpaceId,size:28,menu:!!m.user_id}):''}<span>${esc(shown)}</span>${hasAlias?` <span style="color:var(--t3);font-size:11px">(${esc(m.name)})</span>`:''}</span>
      <div style="display:flex;align-items:center;gap:10px">
        ${m.user_id && m.user_id!==currentUser?.id ? `<button onclick="openEditMemberAlias('${managingSpaceId}','${m.user_id}','${esc(m.name)}')" style="background:none;border:none;cursor:pointer;color:var(--t3);font-size:15px;padding:0">✏️</button>` : ''}
        <button onclick="removeMemberFromSpace('${esc(m.name)}')" style="background:none;border:none;cursor:pointer;color:var(--red);font-size:18px;padding:0 4px">✕</button>
      </div>
    </div>`;
  }).join('');
}
async function searchUserByLoginOrPhone(query) {
  const q = query.trim(); if(!q) return null;
  const qPhone = normalizePhone(q);
  try {
    // 17 декабря (защита базы): чужие профили закрыты — поиск через сервер, он отдаёт только id и имя
    const { data, error } = await sb.rpc('mc_find_user', { q, qphone: qPhone || '' });
    if(error) { const { data: d2 } = await sb.from('profiles').select('id,display_name').or(`login.eq.${q},phone.eq.${qPhone}`).maybeSingle(); return d2 || null; } // база ещё без security-step2.sql
    return data || null;
  } catch(e) { return null; }
}

function openPhoneRequiredModal(onSaved) {
  window._phoneRequiredCallback = onSaved;
  const div = document.createElement('div');
  div.id = 'phone-required-ov';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1002;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:22px;max-width:360px;width:100%">
    <div style="font-size:16px;font-weight:700;margin-bottom:8px">📱 Нужен номер телефона</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:14px">Для общих кабинетов нужен телефон — по нему тебя смогут находить и приглашать другие участники.</div>
    <div style="display:flex;gap:6px;margin-bottom:6px">
      <span style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 12px;font-size:14px;color:var(--t2)">+972</span>
      <input id="phone-required-inp" type="tel" placeholder="501234567" dir="ltr" style="flex:1;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px;font-size:14px;color:var(--t1);font-family:inherit;box-sizing:border-box">
    </div>
    <div id="phone-required-err" style="color:var(--red);font-size:12px;margin-bottom:10px;min-height:14px"></div>
    <div style="display:flex;gap:8px">
      <button onclick="document.getElementById('phone-required-ov').remove()" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Отмена</button>
      <button onclick="savePhoneAndContinue()" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">Сохранить</button>
    </div>
  </div>`;
  document.body.appendChild(div);
  setTimeout(()=>document.getElementById('phone-required-inp')?.focus(), 100);
}
async function savePhoneAndContinue() {
  const normalized = normalizePhone(document.getElementById('phone-required-inp').value.trim());
  if(!normalized) { document.getElementById('phone-required-err').textContent = 'Введи номер телефона'; return; }
  try {
    await sb.from('profiles').update({phone: normalized}).eq('id', currentUser.id);
    currentUser.phone = normalized;
    document.getElementById('phone-required-ov')?.remove();
    toast('✓ Телефон сохранён');
    const cb = window._phoneRequiredCallback; window._phoneRequiredCallback = null;
    if(typeof cb === 'function') cb();
  } catch(e) { document.getElementById('phone-required-err').textContent = 'Ошибка: '+e.message; }
}

function offerInvite(query, space, contactName) {
  const link = `${_SITE_URL}?space=${space.share_token}${contactName ? '&as=' + encodeURIComponent(contactName) : ''}`;
  const text = encodeURIComponent(`Присоединяйся к общему кабинету «${space.name}» в Моих карточках: ${link}`);
  const isPhone = /^\+?\d[\d\s\-()]{6,}$/.test(query);
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1001;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:24px;max-width:380px;width:100%">
    <div style="font-size:17px;font-weight:700;margin-bottom:10px">Пользователь не найден</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:14px">«${esc(query)}» ещё не зарегистрирован(а) в приложении. Отправь приглашение:</div>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${isPhone ? `<a href="https://wa.me/${query.replace(/\D/g,'')}?text=${text}" target="_blank" style="text-decoration:none;background:#25D366;color:#fff;border-radius:var(--rsm);padding:12px;font-size:14px;font-weight:700;text-align:center">📱 Отправить в WhatsApp</a>` : ''}
      <a href="mailto:?subject=Приглашение в общий кабинет&body=${text}" style="text-decoration:none;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:12px;font-size:14px;text-align:center">✉️ Отправить по почте</a>
      <button onclick="navigator.clipboard.writeText(decodeURIComponent('${text}')).then(()=>toast('✓ Скопировано'))" style="background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:12px;font-size:14px;cursor:pointer">📋 Скопировать текст</button>
    </div>
    <button onclick="this.closest('[style*=fixed]').remove()" style="width:100%;margin-top:10px;background:none;border:none;color:var(--t3);font-size:13px;cursor:pointer;padding:8px">Закрыть</button>
  </div>`;
  document.body.appendChild(div);
}

async function addMemberToSpace(query, overrideName) {
  query = (query||'').trim(); if(!query) return;
  const space = spaces.find(s=>s.id===managingSpaceId); if(!space) return;

  const found = await searchUserByLoginOrPhone(query);
  if(found && overrideName) await offerAliasMatch(found.id, overrideName, found.display_name);
  const alreadyMember = (space.members||[]).find(m=>found ? m.user_id===found.id : m.name===query);
  const alreadyPending = (space.pendingInvites||[]).find(p=>found && p.user_id===found.id);
  if(alreadyMember) { toast('Участник уже есть', true); return; }
  if(alreadyPending) { toast('Приглашение уже отправлено', true); return; }

  if(!found) { offerInvite(query, space); return; }

  // Если приглашали через выбор из телефонных контактов — берём имя, как оно записано у приглашающего,
  // а не display_name из аккаунта приглашённого (иначе путаница при совпадении имён)
  const inviteName = overrideName || found.display_name;
  const invitedBy = localStorage.getItem('mc_current_member') || currentUser?.display_name || 'Кто-то';
  space.pendingInvites = [...(space.pendingInvites||[]), {user_id: found.id, name: inviteName, invitedBy, invitedAt: new Date().toISOString()}];
  try {
    await sb.from('spaces').update({pendingInvites: space.pendingInvites}).eq('id', managingSpaceId);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    const title = '👋 Приглашение в общий кабинет';
    const body = `${invitedBy} зовёт тебя в «${space.name}»`;
    if(typeof notifyUsers === 'function') await notifyUsers([found.id], title, body);
    toast('✓ Приглашение отправлено ' + inviteName);
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

// ── Запрос на вход по ссылке: владелец подтверждает ──
const _SITE_URL = 'https://vales-chayv.github.io/check-list/';
async function sendJoinRequest(space, asName) {
  if(!currentUser) return false;
  if(!currentUser.phone) { openPhoneRequiredModal(() => sendJoinRequest(space, asName)); return false; }
  const reqs = space.joinRequests || [];
  const already = reqs.some(r => r.user_id === currentUser.id);
  const name = asName || currentUser.display_name || '';
  if(!already) {
    space.joinRequests = [...reqs, {user_id: currentUser.id, name, requestedAt: new Date().toISOString()}];
    const { error } = await sb.rpc('mc_request_join', { t: space.share_token || '', nm: name }); // 17 декабря: запрос — через сервер
    if(error) {
      space.joinRequests = reqs;
      toast('Не удалось отправить запрос: ' + (error.message || error.code), true);
      return false;
    }
    if(typeof notifyUsers === 'function') await notifyUsers([space.owner_id], '🔔 Запрос на вход', `${name} просит войти в «${space.name}»`, currentUser.id, name, `${_SITE_URL}?showReq=${space.id}`);
  }
  clearPendingSpace();
  localStorage.setItem('mc_spaces', JSON.stringify(spaces));
  if(!spaces.find(s=>s.id===space.id)) spaces.push(space);
  toast(already ? 'Запрос уже отправлен владельцу' : '✓ Запрос отправлен владельцу кабинета «' + space.name + '»');
  if(typeof renderSpacesList === 'function' && document.getElementById('space-selector')?.style.display !== 'none') renderSpacesList();
  return true;
}
async function cancelJoinRequest(spaceId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  space.joinRequests = (space.joinRequests||[]).filter(r=>r.user_id!==currentUser?.id);
  try {
    const { error } = await sb.rpc('mc_cancel_join', { sid: spaceId }); if(error) throw error;
    spaces = spaces.filter(s=>s.id!==spaceId);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    renderSpacesList();
    toast('Запрос отменён');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
async function approveJoinRequest(spaceId, userId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  const req = (space.joinRequests||[]).find(r=>r.user_id===userId); if(!req) return;
  const memberColors = ['#e8a83a','#5b9ee8','#a07de8','#5bb87a','#e85bb0','#5bc8e8','#e86060','#c8e85b'];
  const usedColors = (space.members||[]).map(m=>m.color);
  const freeColors = memberColors.filter(c=>!usedColors.includes(c));
  const color = freeColors.length ? freeColors[0] : memberColors[Math.floor(Math.random()*memberColors.length)];
  space.members = [...(space.members||[]), {name: req.name, color, user_id: userId}];
  space.members_auth = [...(space.members_auth||[]).filter(m=>m.user_id!==userId), {user_id: userId, name: req.name}];
  space.joinRequests = (space.joinRequests||[]).filter(r=>r.user_id!==userId);
  try {
    const { error } = await sb.from('spaces').update({members: space.members, members_auth: space.members_auth, joinRequests: space.joinRequests}).eq('id', spaceId);
    if(error) throw error;
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    renderManageMembersList(); renderSpacesList();
    if(typeof notifyUsers === 'function') await notifyUsers([userId], '✅ Тебя приняли', `Теперь ты в «${space.name}»`, currentUser?.id, null, _SITE_URL);
    if(typeof logEvent === 'function') logEvent(spaceId, space.name, 'member_joined', 'присоединился(лась) к общему кабинету', null, req.name);
    toast('✓ ' + req.name + ' в общем кабинете');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
async function declineJoinRequest(spaceId, userId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  const req = (space.joinRequests||[]).find(r=>r.user_id===userId); if(!req) return;
  if(!(await mcAsk('Отклонить запрос «' + req.name + '»?', 'Отклонить', 'Отмена', true))) return;
  space.joinRequests = (space.joinRequests||[]).filter(r=>r.user_id!==userId);
  try {
    if(typeof notifyUsers === 'function') await notifyUsers([userId], 'Запрос на вход', `Владелец не принял запрос в «${space.name}»`, currentUser?.id, null, _SITE_URL); // 17 декабря: пока человек ещё в списке запросов — иначе сервер пушей его не пропустит
    await sb.from('spaces').update({joinRequests: space.joinRequests}).eq('id', spaceId);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    renderManageMembersList(); renderSpacesList();
    toast('Запрос отклонён');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

async function acceptGroupInvite(spaceId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  if(!currentUser?.phone) { openPhoneRequiredModal(()=>acceptGroupInvite(spaceId)); return; }
  const invite = (space.pendingInvites||[]).find(p=>p.user_id===currentUser?.id); if(!invite) return;
  const memberColors = ['#e8a83a','#5b9ee8','#a07de8','#5bb87a','#e85bb0','#5bc8e8','#e86060','#c8e85b'];
  const usedColors = (space.members||[]).map(m=>m.color);
  const freeColors = memberColors.filter(c=>!usedColors.includes(c));
  const color = freeColors.length ? freeColors[0] : memberColors[Math.floor(Math.random()*memberColors.length)];
  space.members = [...(space.members||[]), {name: invite.name, color, user_id: currentUser.id}];
  space.members_auth = [...(space.members_auth||[]), {user_id: currentUser.id, name: invite.name}];
  space.pendingInvites = (space.pendingInvites||[]).filter(p=>p.user_id!==currentUser.id);
  try {
    const { error } = await sb.rpc('mc_accept_invite', { sid: spaceId, col: color }); if(error) throw error; // 17 декабря: через сервер
    try { const { data: fresh } = await sb.from('spaces').select('*').eq('id', spaceId).maybeSingle(); if(fresh) Object.assign(space, fresh); } catch(e) {}
       localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    renderSpacesList();
    if(typeof logEvent === 'function') logEvent(spaceId, space.name, 'member_joined', 'присоединился(лась) к общему кабинету', null, invite.name);
    toast('✓ Ты в общем кабинете «' + space.name + '»');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

async function declineGroupInvite(spaceId) {
  const space = spaces.find(s=>s.id===spaceId); if(!space) return;
  space.pendingInvites = (space.pendingInvites||[]).filter(p=>p.user_id!==currentUser?.id);
  try {
    const { error } = await sb.rpc('mc_decline_invite', { sid: spaceId }); if(error) throw error; // 17 декабря: через сервер
    spaces = spaces.filter(s=>s.id!==spaceId || (s.owner_id===currentUser?.id));
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    renderSpacesList();
    toast('Приглашение отклонено');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
async function removeMemberFromSpace(name) {
  if(!(await mcAsk('Удалить участника «'+name+'»?', 'Удалить', 'Отмена', true))) return;
  const space = spaces.find(s=>s.id===managingSpaceId); if(!space) return;
  const gone = (space.members||[]).find(m=>m.name===name);
  const uid = gone && gone.user_id;
  space.members = (space.members||[]).filter(m=>m.name!==name);
  // тест-драйв 2, п. 5.8: раньше человек оставался в members_auth и снова входил, нажав на кабинет
  space.members_auth = (space.members_auth||[]).filter(m=>!(uid ? m.user_id===uid : m.name===name));
  renderManageMembersList();
  renderSpacesList();
  try {
    if(uid && uid !== currentUser?.id && typeof notifyUsers === 'function') { try { await notifyUsers([uid], '🚪 Вас убрали из общего кабинета', `Владелец убрал вас из «${space.name}»`); } catch(_) {} } // 17 декабря: пока он ещё участник — иначе сервер пушей его не пропустит
    const { error } = await sb.from('spaces').update({members: space.members, members_auth: space.members_auth}).eq('id', managingSpaceId);
    if(error) throw error;
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    if(typeof logEvent === 'function') logEvent(space.id, space.name, 'member_left', 'удалён(а) из общего кабинета', null, name);
    toast('✓ Участник удалён');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
// ─── SPACE MEMBERS ───────────────────────────
function getSpaceMembers() {
  return (currentSpace?.members||[]).map(m=>m.name);
}
async function getShareLink(spaceId) {
  let space = spaces.find(s=>s.id===spaceId); if(!space) return;
  if(!space.share_token) {
    space.share_token = uid().slice(0,12);
    await sb.from('spaces').update({share_token:space.share_token}).eq('id',spaceId);
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
  }
  showShareLink(space);
}
// ─── PRESENCE ────────────────────────────────
let _presenceSubscribing = false;
async function subscribePresence(spaceId) {
  if(_presenceSubscribing) return; // защита от повторного вызова, пока предыдущая подписка ещё не осела
  _presenceSubscribing = true;
  try {
    if(presenceChannel) { await sb.removeChannel(presenceChannel); presenceChannel = null; }
    const myName = localStorage.getItem('mc_current_member') || '';
    // Если дашборд владельца уже создал канал для этого же кабинета — переиспользуем его, а не плодим второй с тем же именем
       if(typeof ownerPresenceChannels !== 'undefined' && ownerPresenceChannels.has(spaceId)) {
      presenceChannel = ownerPresenceChannels.get(spaceId);
      await presenceChannel.track({ name: myName, user_id: currentUser?.id });
      updatePresenceUI();
    } else {
      presenceChannel = sb.channel('presence:' + spaceId)
        .on('presence', { event: 'sync' }, () => { updatePresenceUI(); if(typeof renderOwnerPresence==='function') renderOwnerPresence(); })
        .subscribe(async status => {
          if(status === 'SUBSCRIBED') await presenceChannel.track({ name: myName, user_id: currentUser?.id });
        });
    }
  } finally {
    _presenceSubscribing = false;
  }
}
// Самовосстановление присутствия после сворачивания/обрыва сети
async function healPresence() {
  try {
    if(!currentUser?.id || !currentSpaceId || currentSpace?.type !== 'family') return;
    if(!presenceChannel || presenceChannel.state !== 'joined') { await subscribePresence(currentSpaceId); return; }
    const _id = window._openViewId;
    const _c = _id && (cards||[]).find(x => x.id === _id);
    updateMyPresenceCard(_c ? _id : null, _c ? _c.title : null);
  } catch(e) {}
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') healPresence(); });
window.addEventListener('online', healPresence);
window.addEventListener('focus', healPresence);
document.addEventListener('resume', healPresence);
setInterval(() => { if(document.visibilityState === 'visible' && presenceChannel && presenceChannel.state !== 'joined') healPresence(); }, 10000);
function updateMyPresenceCard(cardId, cardTitle) {
  if(!presenceChannel) return;
  const myName = localStorage.getItem('mc_current_member') || '';
  presenceChannel.track(cardId ? { name: myName, user_id: currentUser?.id, cardId, cardTitle } : { name: myName, user_id: currentUser?.id });
}

// ── Лента событий («Сегодня / Неделя / Всё время») для владельца групп ──
let eventsFeedFilter = 'today';
async function loadEventsFeed() {
  const box = document.getElementById('events-feed-list');
  if(!box) return;
  // 16 декабря: лента — все мои общие кабинеты (где я глава и где участник)
  const ownedIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.status!=='closed').map(s=>s.id);
  let since = null;
  const now = new Date();
  if(eventsFeedFilter==='today') since = new Date(now.getFullYear(),now.getMonth(),now.getDate()).toISOString();
  else if(eventsFeedFilter==='week') since = new Date(now.getTime()-7*24*60*60*1000).toISOString();
  try {
    const _shP = typeof mcShareLogEvents==='function' ? mcShareLogEvents(since) : Promise.resolve([]); // общий доступ к карточкам: пометки видят только владелец и получатель
    let data = [];
    if(ownedIds.length) {
      let q = sb.from('group_events').select('*').in('space_id', ownedIds).order('created_at',{ascending:false}).limit(100);
      if(since) q = q.gte('created_at', since);
      const r = await q;
      if(r.error) throw r.error;
      data = r.data || [];
    }
    const hid = mcEvHidden(); // участник очищал журнал «у себя»
    let _sh = await _shP;
    try { if(typeof mcMailFeedEvents==='function') _sh = _sh.concat(mcMailFeedEvents(since)); } catch(_) {} // 1 января: почта — обычными записями с «Посмотреть»
    if(!ownedIds.length && !_sh.length && !(typeof mcShareDueHTML==='function' && mcShareDueHTML())) { box.innerHTML = '<div style="color:var(--t3);font-size:12px">Событий нет</div>'; return; }
    renderEventsFeedList(data.filter(ev => !hid[ev.space_id] || String(ev.created_at) > hid[ev.space_id]).concat(_sh).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))));
  } catch(e) { box.innerHTML = '<div style="color:var(--t3);font-size:12px">Ошибка загрузки</div>'; }
}
// ── Панели лобби: для владельца — как раньше; для участника — свой урезанный набор ──
function renderLobbyPanels() {
  const ownerA = document.getElementById('lobby-panel-a-owner');
  const memberA = document.getElementById('lobby-panel-a-member');
  const ownerB = document.getElementById('lobby-panel-b-owner');
  const memberB = document.getElementById('lobby-panel-b-member');
  if(!ownerA || !memberA || !ownerB || !memberB) return;

  const ownedGroupIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.owner_id===currentUser?.id && s.status!=='closed').map(s=>s.id);
  const memberGroupIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.owner_id!==currentUser?.id && s.status!=='closed').map(s=>s.id);

  if(_lbLists) _lbLists.mine = null;
  // 16 декабря: один блок для всех — выбор кабинета (глава / участник / «Все кабинеты») и одна лента событий
  if(ownedGroupIds.length || memberGroupIds.length) {
    ownerA.style.display = 'flex'; memberA.style.display = 'none';
    ownerB.style.display = 'flex'; memberB.style.display = 'none';
    if(ownedGroupIds.length && typeof subscribeOwnerPresence === 'function') subscribeOwnerPresence();
    // «Онлайн сейчас» — только для главы кабинета
    const _pl = document.getElementById('lobby-presence-list');
    if(_pl) { _pl.style.display = ownedGroupIds.length ? '' : 'none'; const _blk = ownerB.firstElementChild; if(_blk && _blk.contains(_pl)) _blk.style.display = ownedGroupIds.length ? '' : 'none'; }
    if(typeof loadEventsFeed === 'function') loadEventsFeed();
    if(typeof renderLobbyPanelB === 'function') renderLobbyPanelB();
  } else {
    if(_lbLists) _lbLists.mine = null;
    if(typeof unsubscribeOwnerPresence === 'function') unsubscribeOwnerPresence();
    // 29 декабря: без общих кабинетов панель событий остаётся полной (фильтры, 🗑, события общего доступа к карточкам); «онлайн» не нужен
    ownerA.style.display = 'flex'; memberA.style.display = 'none';
    ownerB.style.display = 'none'; memberB.style.display = 'flex';
    if(typeof loadEventsFeed === 'function') loadEventsFeed();
      loadMyAssignedTasks(memberGroupIds);
  }
  if(lobbyBTab === 'personal' || lobbyBTab === 'all') renderPersonalTasks();
  if(typeof mcLbNowLoad === 'function') mcLbNowLoad(true); // 21 декабря (7а, 2.6): «⏰ Сейчас» во главе списка
}
let lobbyBTab = 'all'; // 15 декабря: при входе — «Все» (раньше «Чаты»)
function setLobbyBTab(tab) {
  lobbyBTab = tab;
  document.getElementById('lobby-panel-b')?.classList.toggle('tab-personal', tab === 'personal');
  document.getElementById('lobby-panel-b')?.classList.toggle('tab-all', tab === 'all');
  document.getElementById('lobby-tab-all')?.classList.toggle('active', tab === 'all');
  document.getElementById('lobby-tab-group')?.classList.toggle('active', tab === 'group');
  document.getElementById('lobby-tab-personal')?.classList.toggle('active', tab === 'personal');
  if(tab === 'personal' || tab === 'all') renderPersonalTasks();
  mcLbRefresh(); // ПК: плитки и список под новую вкладку
}
// ══ 21 декабря (7а, 2.6 / 2.10): «⏰ Сейчас» во главе списка задач лобби (на всех вкладках) ══
// Карточки личных кабинетов с идущим интервалом и записями ⭐. Мигающая кнопка «⏰ Сейчас · N» у вкладок сворачивает/разворачивает блок
// (запоминается); нет интервалов — нет ни блока, ни кнопки. На телефоне у вкладок ещё «🟢 N» — список «Онлайн» по нажатию.
window._lbNowCards = window._lbNowCards || [];
let _lbNowSrvAt = 0;
async function mcLbNowLoad(server) {
  if(!document.getElementById('lobby-panel-b')) return;
  const ids = (spaces||[]).filter(s=>s.type!=='family'&&s.type!=='group'&&s.status!=='closed').map(s=>s.id);
  const mem = new Map((cards||[]).map(c=>[c.id,c]));
  const pick = arr => arr.map(c => mem.get(c.id) || c).filter(c => ids.includes(c.space_id) && c.status!=='done' && typeof intervalRunActive==='function' && intervalRunActive(c) && (c.entries||[]).some(e=>e && e.inTasks && !e.done && e.text));
  let data = [];
  try { data = await local.getAll('cards'); } catch(_) {}
  (cards||[]).forEach(c => { if(!data.some(x=>x.id===c.id)) data.push(c); });
  window._lbNowCards = pick(data); mcLbNowPaint();
  if(server && navigator.onLine && ids.length && Date.now() - _lbNowSrvAt > 60000) {
    _lbNowSrvAt = Date.now();
    try { const r = await sb.from('cards').select('*').in('space_id', ids).not('reminder', 'is', null); if(!r.error) { window._lbNowCards = pick(r.data||[]); mcLbNowPaint(); } } catch(_) {}
  }
}
function mcLbNowToggle() { try { localStorage.setItem('mc_lb_now_hide', localStorage.getItem('mc_lb_now_hide') === '1' ? '0' : '1'); } catch(_) {} mcLbNowPaint(); }
function mcLbNowPaint() {
  const ownerB = document.getElementById('lobby-panel-b-owner'), tabs = document.getElementById('lobby-b-tabs');
  const list = window._lbNowCards || [];
  let btn = document.getElementById('lb-now-btn'), box = document.getElementById('lobby-now');
  if(!list.length || !ownerB) { btn?.remove(); box?.remove(); return; }
  let hidden = false; try { hidden = localStorage.getItem('mc_lb_now_hide') === '1'; } catch(_) {}
  if(!btn) { btn = document.createElement('button'); btn.id = 'lb-now-btn'; btn.type = 'button'; btn.onclick = mcLbNowToggle; }
  btn.className = 'lb-now-btn' + (hidden ? '' : ' blink');
  btn.title = hidden ? 'Показать «⏰ Сейчас»' : 'Спрятать «⏰ Сейчас»';
  btn.textContent = '⏰ Сейчас · ' + list.length;
  if(tabs) { if(mcLbPc()) { if(btn.previousElementSibling !== tabs) tabs.insertAdjacentElement('afterend', btn); } else { const ob = document.getElementById('lb-online-btn'); if(ob && ob.parentNode === tabs) { if(btn.nextElementSibling !== ob) tabs.insertBefore(btn, ob); } else if(btn.parentNode !== tabs) tabs.appendChild(btn); } }
  if(!box) { box = document.createElement('div'); box.id = 'lobby-now'; }
  if(box.nextElementSibling !== ownerB) ownerB.parentNode.insertBefore(box, ownerB);
  box.style.display = hidden ? 'none' : '';
  const every = c => { const m = c.reminder?.intervalRun?.everyMin; return m===60 ? 'каждый час' : m ? 'каждые '+m+' мин' : ''; };
  const spName = id => (spaces.find(s=>s.id===id)?.name) || '';
  const plain = t => String(typeof stripTags === 'function' ? stripTags(t||'') : (t||'')).replace(/\s+/g,' ').trim();
  box.innerHTML = list.map(c => {
    const st = (c.entries||[]).filter(e=>e && e.inTasks && !e.done && e.text);
    return `<div class="lb-now-card" onclick="openImportant('${c.id}')">
      <div class="lb-now-h"><span><b dir="auto">${esc(c.title||'Без названия')}</b><small>🗂️ ${esc(spName(c.space_id))}</small></span><em>⏱ ${esc(every(c))}</em></div>
      ${st.slice(0,2).map(e => `<div class="lb-now-r" dir="auto">⭐ ${esc(plain(e.text))}</div>`).join('')}
      ${st.length > 2 ? `<div class="lb-now-more">ещё ${st.length - 2} ›</div>` : ''}
    </div>`;
  }).join('');
}
setInterval(() => { if(document.body.classList.contains('in-lobby') && !document.hidden) mcLbNowLoad(false); }, 60000);
// телефон: «🟢 N» у вкладок — список «Онлайн» открывается по нажатию (людей может быть много)
function mcLbOnlinePill(people) {
  const tabs = document.getElementById('lobby-b-tabs'), pl = document.getElementById('lobby-presence-list');
  let btn = document.getElementById('lb-online-btn');
  const show = tabs && !mcLbPc() && pl && pl.style.display !== 'none';
  if(!show) { btn?.remove(); document.getElementById('lb-online-drop')?.remove(); return; }
  if(!btn) { btn = document.createElement('button'); btn.id = 'lb-online-btn'; btn.type = 'button'; btn.className = 'lb-online-btn'; btn.onclick = mcLbOnlineToggle; }
  if(btn.parentNode !== tabs) tabs.appendChild(btn);
  btn.textContent = '🟢 ' + people.length;
  btn.title = 'Онлайн сейчас: ' + people.length;
  const drop = document.getElementById('lb-online-drop'); if(drop) drop.innerHTML = pl.innerHTML;
}
function mcLbOnlineToggle(ev) {
  if(ev) ev.stopPropagation();
  const tabs = document.getElementById('lobby-b-tabs'); if(!tabs) return;
  let d = document.getElementById('lb-online-drop');
  if(d) { d.remove(); return; }
  d = document.createElement('div'); d.id = 'lb-online-drop';
  d.innerHTML = `<div style="font-size:11px;color:var(--t3);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">🟢 Онлайн сейчас</div>` + (document.getElementById('lobby-presence-list')?.innerHTML || '');
  tabs.appendChild(d);
  setTimeout(() => document.addEventListener('click', function off(e) { if(!d.contains(e.target)) { d.remove(); document.removeEventListener('click', off, true); } }, true), 0);
}
async function renderPersonalTasks() {
  const box = document.getElementById('personal-tasks-list');
  if(!box) return;
  let all = [];
  try { all = await local.getAll('cards'); } catch(e) {}
  const today = new Date().toLocaleDateString('sv');
  const tasks = [];
    const personalIds = (spaces || []).filter(s => s.type === 'personal').map(s => s.id);
  if(!personalIds.length) personalIds.push('personal');
  all.filter(c => personalIds.includes(c.space_id || 'personal')).forEach(c => {
    (c.entries || []).forEach(e => {
      if(e.inTasks && !e.done && e.text) tasks.push({ text: e.text, cardId: c.id, spaceId: c.space_id || 'personal', cardTitle: c.title, deadline: e.deadline || '' });
    });
  });
  // 16 декабря, «⭐ Фокус»: и карточки в фокусе (бывшее «На сегодня»)
  all.filter(c => personalIds.includes(c.space_id || 'personal') && c.today && c.status !== 'done').forEach(c => tasks.push({ text: c.title || 'Без названия', cardId: c.id, spaceId: c.space_id || 'personal', cardTitle: '🗂 карточка в фокусе', deadline: c.deadline || '' }));
  tasks.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  if(mcLbPc()) { mcLbSet('pers', tasks.map(t => ({ text: t.text, sub: t.cardTitle || '', deadline: t.deadline, names: [], go: `openPersonalTask('${t.cardId}','${t.spaceId}')` })), box); return; }
  box.innerHTML = tasks.length ? tasks.map(t => {
    const over = t.deadline && t.deadline < today;
    const dl = t.deadline ? ` · <span style="${over ? 'color:var(--red,#e86060);font-weight:600' : ''}">⏰ ${esc(t.deadline.split('-').reverse().slice(0, 2).join('.'))}${over ? ' просрочено' : ''}</span>` : '';
    return `<div onclick="openPersonalTask('${t.cardId}','${t.spaceId}')" style="cursor:pointer;padding:8px 6px;border-bottom:1px solid var(--b1)">
      <div style="font-size:13px;color:var(--t1)" dir="auto">${esc(t.text)}</div>
      <div style="font-size:11px;color:var(--t3);margin-top:2px">${esc(t.cardTitle || '')}${dl}</div>
    </div>`;
  }).join('') : '<div style="color:var(--t3);font-size:12px">В фокусе пусто. Отметьте запись ⭐ или карточку «☆ В фокус»</div>';
}
async function openPersonalTask(cardId, spaceId) {
  spaceId = spaceId || 'personal';
  if(currentSpaceId !== spaceId && typeof setCurrentSpace === 'function') {
    setCurrentSpace(spaceId, true);
    for(let i = 0; i < 25 && !(cards || []).find(c => c.id === cardId); i++) await new Promise(r => setTimeout(r, 150));
  }
  openView(cardId);
}
async function loadMemberEventsFeed(memberSpaceIds) {
  const box = document.getElementById('member-events-feed-list');
  if(!box) return;
  if(!memberSpaceIds.length) { box.innerHTML = '<div style="color:var(--t3);font-size:12px">Вы пока не состоите ни в одном общем кабинете</div>'; return; }
  const since = new Date(Date.now() - 7*24*60*60*1000).toISOString();
  try {
    const { data, error } = await sb.from('group_events').select('*')
      .in('space_id', memberSpaceIds)
      .in('type', ['member_joined','member_left','chat_closed','group_closed','chat_close_request','chat_close_rejected'])
      .gte('created_at', since)
      .order('created_at', {ascending:false})
      .limit(100);
    if(error) throw error;
    let _ml = []; try { if(typeof mcMailFeedEvents==='function') _ml = mcMailFeedEvents(since); } catch(_) {}
    if(mcLbPc()) { box.innerHTML = mcLbEvents((data || []).concat(_ml).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))), 'За неделю ничего не произошло'); return; }
    const nowMs = Date.now();
    box.innerHTML = (data||[]).length ? data.map(ev => {
      const isNew = (nowMs - new Date(ev.created_at).getTime()) < 60000;
      return `<div style="display:block;width:100%;box-sizing:border-box;font-size:13px;padding:8px 6px;border-bottom:1px solid var(--b1);${isNew?'background:rgba(232,197,106,.15);border-radius:6px':''}">
        <div style="display:flex;align-items:baseline;gap:4px;flex-wrap:wrap"><span>${eventIcon(ev.type)}</span> ${typeof mcAvatar==='function'&&ev.actor_name?mcAvatar({name:ev.actor_name,label:aliasedNameForSpace(ev.space_id,ev.actor_name),spaceId:ev.space_id,size:18,menu:true,style:'align-self:center'}):''}<strong>${esc(aliasedNameForSpace(ev.space_id, ev.actor_name||''))}</strong> <span>${esc(ev.description||'')}</span></div>
        <div style="color:var(--t3);font-size:11px;margin-top:2px">${esc(ev.space_name||'')} · ${new Date(ev.created_at).toLocaleString('ru',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</div>
      </div>`;
    }).join('') : '<div style="color:var(--t3);font-size:12px">За неделю ничего не произошло</div>';
  } catch(e) { box.innerHTML = '<div style="color:var(--t3);font-size:12px">Ошибка загрузки</div>'; }
}

async function loadMyAssignedTasks(memberSpaceIds, boxEl) {
  const box = boxEl || document.getElementById('my-tasks-list');
  if(!box) return;
  if(!memberSpaceIds.length) { box.innerHTML = '<div style="color:var(--t3);font-size:12px">Задач из общих кабинетов нет</div>'; return; }
  try {
    const { data, error } = await sb.from('cards').select('*').in('space_id', memberSpaceIds);
    if(error) throw error;
    const myName = (localStorage.getItem('mc_current_member')||currentUser?.display_name||'').toLowerCase();
    const tasks = [];
    (data||[]).forEach(card => {
      const space = spaces.find(s=>s.id===card.space_id);
      (card.entries||[]).forEach(e => {
        if(e.done) return;
        let mine = false;
        if(e.assigned_to && e.assigned_to!=='all' && e.assigned_to.toLowerCase()===myName) mine = true;
        if(e.assigned_to==='all' && (e.completions||[]).some(c=>c.name.toLowerCase()===myName && !c.done)) mine = true;
        if(mine) tasks.push({ text: e.text, entryId: e.id, cardId: card.id, cardTitle: card.title, spaceId: card.space_id, spaceName: space?.name||'', deadline: e.deadline || '' });
      });
    });
    if(mcLbPc()) {
      const me = localStorage.getItem('mc_current_member') || currentUser?.display_name || '';
      tasks.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
      mcLbSet('chat', tasks.map(t => ({ text: t.text, sub: t.cardTitle + ' · ' + t.spaceName, deadline: t.deadline, names: [me], people: [{ userId: currentUser?.id, name: me, label: 'Я', spaceId: t.spaceId }], go: `openTaskFromLobby('${t.spaceId}','${t.cardId}','${t.entryId}')` })), box);
      return;
    }
    box.innerHTML = tasks.length ? tasks.map(t => `
      <div onclick="openTaskFromLobby('${t.spaceId}','${t.cardId}','${t.entryId}')" style="cursor:pointer;padding:8px 6px;border-bottom:1px solid var(--b1)">
        <div style="font-size:13px;color:var(--t1)" dir="auto">${esc(t.text)}</div>
        <div style="font-size:11px;color:var(--t3);margin-top:2px">${esc(t.cardTitle)} · ${esc(t.spaceName)}</div>
      </div>`).join('') : '<div style="color:var(--t3);font-size:12px">Нет невыполненных задач</div>';
  } catch(e) { box.innerHTML = '<div style="color:var(--t3);font-size:12px">Ошибка загрузки</div>'; }
}
async function openTaskFromLobby(spaceId, cardId, entryId) {
  if(typeof goToMyTask === 'function') return goToMyTask(cardId, entryId || '', spaceId);
  if(currentSpaceId !== spaceId && typeof setCurrentSpace === 'function') setCurrentSpace(spaceId, true);
  openView(cardId);
}
// Alias по имени + пространству (для мест, где нет прямого user_id, только имя строкой)
function aliasedNameForSpace(spaceId, name) {
  if(!name || typeof getDisplayName !== 'function') return name;
  const space = (spaces||[]).find(s=>s.id===spaceId);
  const m = (space?.members||[]).find(mm=>mm.name===name);
  if(m?.user_id && m.user_id === currentUser?.id) return 'Я'; // этап 6 (10.6): себя пользователь видит как «Я»
  return m?.user_id ? getDisplayName(spaceId, m.user_id, name) : name;
}

// ══ 15 декабря: экран Б на ПК — вариант «Б» (плитки-счётчики, кружки исполнителей, лента событий). Телефон — по-старому ══
function mcLbPc() { return !!document.getElementById('lobby-panel-b')?.classList.contains('b-split'); }
let _lbLists = { chat: null, mine: null, pers: null }, _lbTile = null;
const MC_LB_COLORS = ['#b48ef0', '#7fc8a9', '#e8c56a', '#6fb3e8', '#e88f6f', '#e86fa8', '#9ccf6a', '#c9a27e'];
function mcLbColor(name) { let h = 2166136261; for(const ch of String(name || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return MC_LB_COLORS[((h ^ (h >>> 13)) >>> 0) % MC_LB_COLORS.length]; }
function mcLbInitial(name) { const s = String(name || '?').trim(); return (s.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase(); }
function mcLbDayInfo(dl) {
  if(!dl) return { cls: 'none', txt: '' };
  const d = String(dl).slice(0, 10), today = new Date().toLocaleDateString('sv');
  const tm = new Date(); tm.setDate(tm.getDate() + 1); const tomorrow = tm.toLocaleDateString('sv');
  const [y, m, dd] = d.split('-').map(Number);
  const txt = d === today ? 'сегодня' : d === tomorrow ? 'завтра' : (dd + ' ' + ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'][(m || 1) - 1] + (y !== new Date().getFullYear() ? ' ' + y : ''));
  return { cls: d < today ? 'over' : (d <= tomorrow ? 'soon' : 'later'), txt };
}
// список задач кладёт свой массив сюда: kind 'chat' (задачи чатов) или 'pers' (⭐ личные)
// элемент: { text, sub, deadline, names:[...], go:'js-код по нажатию' }
function mcLbSet(kind, tasks, box) { _lbLists[kind] = { tasks: tasks || [], box }; mcLbRefresh(); }
function mcLbTile(k) { _lbTile = _lbTile === k ? null : k; mcLbRefresh(); }
function mcLbRow(t) {
  const di = mcLbDayInfo(t.deadline), names = t.names || [];
  const ppl = t.people || names.map(n => ({ name: n, label: n }));
  const av = ppl.slice(0, 3).map((p, i) => typeof mcAvatar === 'function' ? mcAvatar({ name: p.name, label: p.label, userId: p.userId, spaceId: p.spaceId, size: 26, style: 'border:2px solid var(--s2);' + (i ? 'margin-left:-7px' : '') }) : `<span class="lb-av" style="background:${mcLbColor(p.label)};${i ? 'margin-left:-7px' : ''}">${esc(mcLbInitial(p.label))}</span>`).join('') + (names.length > 3 ? `<span class="lb-av lb-more" style="margin-left:-7px">+${names.length - 3}</span>` : '');
  return `<div class="lb-task lb-${di.cls}" onclick="${t.go}" title="${esc(names.join(', '))}">
    ${names.length ? `<span class="lb-avs">${av}</span>` : '<span class="lb-avs"><span class="lb-av lb-star">⭐</span></span>'}
    <span class="lb-tx"><b dir="auto">${esc(t.text || '')}</b><small>${esc(t.sub || '')}</small></span>
    ${di.txt ? `<span class="lb-dl">${esc(di.txt)}</span>` : ''}
  </div>`;
}
function mcLbRefresh() {
  if(!mcLbPc()) return;
  const B = document.getElementById('lobby-panel-b');
  const tab = typeof lobbyBTab !== 'undefined' ? lobbyBTab : 'group';
  const parts = [];
  if(tab !== 'personal' && _lbLists.chat) parts.push(['chat', _lbLists.chat]);
  if(tab !== 'personal' && _lbLists.mine) parts.push(['mine', _lbLists.mine]); // свои задачи в чужих кабинетах (если есть и свои кабинеты)
  if(tab !== 'group' && _lbLists.pers) parts.push(['pers', _lbLists.pers]);
  const all = parts.flatMap(p => p[1].tasks);
  const kind = t => { const c = mcLbDayInfo(t.deadline).cls; return c === 'over' ? 'over' : (c === 'none' ? 'none' : 'dl'); };
  const n = { over: 0, dl: 0, none: 0 }; all.forEach(t => n[kind(t)]++);
  const tiles = document.getElementById('lobby-b-tiles');
  if(tiles) tiles.innerHTML = [['over', 'просрочено'], ['dl', 'со сроком'], ['none', 'без срока']].map(([k, l]) =>
    `<button type="button" class="lb-tile lb-t-${k}${_lbTile === k ? ' on' : ''}" onclick="mcLbTile('${k}')"><b>${n[k]}</b><small>${l}</small></button>`).join('');
  const cnt = document.getElementById('lobby-b-count'); if(cnt) cnt.textContent = all.length;
  parts.forEach(([k, L]) => {
    if(!L.box) return;
    const list = _lbTile ? L.tasks.filter(t => kind(t) === _lbTile) : L.tasks;
    const head = (k === 'pers' && tab === 'all') ? '<div class="lb-sec">⭐ Фокус</div>' : (k === 'mine' ? '<div class="lb-sec">📋 Мои задачи в других кабинетах</div>' : '');
    const empty = k === 'pers' ? 'В фокусе пусто. Отметьте запись ⭐ или карточку «☆ В фокус»' : (L.tasks.length ? 'Таких задач нет' : 'Нет невыполненных задач 🎉');
    L.box.innerHTML = head + (list.length ? list.map(mcLbRow).join('') : `<div class="lb-empty">${empty}</div>`);
  });
}
// лента событий: дни («Сегодня», «Вчера», дата), время, цветная точка по типу
const MC_LB_EVC = { task_done: '#4caf6a', member_joined: '#6fb3e8', member_left: '#e88f6f', chat_created: '#e8c56a', chat_closed: '#e5736b', group_closed: '#e5736b', chat_close_request: '#b48ef0', chat_close_rejected: '#e5736b' };
function mcLbEvents(events, emptyTxt) {
  if(!events.length) return `<div class="lb-ev-empty"><span>🌙</span><div>${esc(emptyTxt)}</div><small>Здесь появится, кто что отметил, добавил или закрыл</small></div>`;
  const today = new Date().toLocaleDateString('sv'), yd = new Date(Date.now() - 864e5).toLocaleDateString('sv');
  let lastDay = '', nowMs = Date.now();
  return events.map(ev => {
    const dt = new Date(ev.created_at), day = dt.toLocaleDateString('sv');
    let sep = '';
    if(day !== lastDay) { lastDay = day; sep = `<div class="lb-ev-day">${day === today ? 'Сегодня' : day === yd ? 'Вчера' : dt.toLocaleDateString('ru', { day: 'numeric', month: 'long' })}</div>`; }
    const isNew = (nowMs - dt.getTime()) < 60000;
    return sep + `<div class="lb-ev${isNew ? ' new' : ''}">
      <span class="lb-ev-t">${dt.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</span>
      <span class="lb-ev-l"><i style="background:${ev.mail_color || MC_LB_EVC[ev.type] || '#8a8a8a'}"></i><em></em></span>
      <span class="lb-ev-b">${typeof mcAvatar === 'function' && ev.actor_name ? mcAvatar({ name: ev.actor_name, label: aliasedNameForSpace(ev.space_id, ev.actor_name), spaceId: ev.space_id, size: 18, menu: true, style: 'margin:-2px 5px 0 0' }) : ''}<b dir="auto">${esc(aliasedNameForSpace(ev.space_id, ev.actor_name || ''))}</b> <span dir="auto">${esc(ev.description || '')}</span><small>${eventIcon(ev.type)} ${esc(ev.space_name || '')}</small></span>${ev.mail_id ? `<button type="button" class="lb-ev-go" onclick="event.stopPropagation();mcMailFeedOpen('${esc(ev.mail_id)}')">Посмотреть</button>` : ''}
    </div>`;
  }).join('');
}
function eventIcon(type) {
  return {mail:'✉️', task_done:'✅', member_left:'🚪', member_joined:'👋', chat_created:'💬', chat_closed:'🔒', group_closed:'🔒', chat_close_request:'🔐', chat_close_rejected:'❌', share:'🤝'}[type] || '•';
}
function renderEventsFeedList(events) {
  const box = document.getElementById('events-feed-list'); if(!box) return;
  window._lbEvOwner = events;
  const _due = typeof mcShareDueHTML==='function' ? mcShareDueHTML() : ''; // общий доступ: «скрыта дольше срока» — висит вверху
  if(mcLbPc()) { box.innerHTML = _due + mcLbEvents(events, { today: 'Сегодня пока тихо', week: 'За неделю ничего не произошло' }[eventsFeedFilter] || 'Событий пока нет'); return; }
  const nowMs = Date.now();
  box.innerHTML = _due + (events.length ? events.map(ev => {
    const isNew = (nowMs - new Date(ev.created_at).getTime()) < 60000;
    return `<div style="display:block;width:100%;box-sizing:border-box;font-size:13px;padding:8px 6px;border-bottom:1px solid var(--b1);${isNew?'background:rgba(232,197,106,.15);border-radius:6px':''}">
      <div style="display:flex;align-items:baseline;gap:4px;flex-wrap:wrap"><span>${eventIcon(ev.type)}</span> ${typeof mcAvatar==='function'&&ev.actor_name?mcAvatar({name:ev.actor_name,label:aliasedNameForSpace(ev.space_id,ev.actor_name),spaceId:ev.space_id,size:18,menu:true,style:'align-self:center'}):''}<strong>${esc(aliasedNameForSpace(ev.space_id, ev.actor_name||''))}</strong> <span>${esc(ev.description||'')}</span></div>
      <div style="color:var(--t3);font-size:11px;margin-top:2px">${esc(ev.space_name||'')} · ${new Date(ev.created_at).toLocaleString('ru',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}${ev.mail_id ? ` <button type="button" class="lb-ev-go" onclick="event.stopPropagation();mcMailFeedOpen('${esc(ev.mail_id)}')">Посмотреть</button>` : ''}</div>
    </div>`;
  }).join('') : '<div style="color:var(--t3);font-size:12px">Пока ничего не произошло</div>');
}
function setEventsFeedFilter(filter, btn) {
  eventsFeedFilter = filter;
  document.querySelectorAll('.events-filter-btn').forEach(b=>{ b.style.background='transparent'; b.style.color='var(--t2)'; });
  if(btn) { btn.style.background='var(--accent)'; btn.style.color='#0f0f0f'; }
  document.querySelectorAll('.events-filter-btn').forEach(b => b.classList.toggle('on', b === btn)); // ПК: подсветка в шапке
  loadEventsFeed();
}

function toggleClearEventsMenu(e) {
  e.stopPropagation();
  const menu = document.getElementById('clear-events-menu');
  if(!menu) return;
  if(menu.style.display === 'block') { menu.style.display = 'none'; return; }
  const item = (label, onclick, danger) => `<div onclick="${onclick}" style="padding:9px 12px;font-size:13px;color:${danger?'var(--red)':'var(--t1)'};cursor:pointer;white-space:nowrap;border-radius:6px" onmouseover="this.style.background='var(--s1)'" onmouseout="this.style.background='transparent'">${label}</div>`;
  menu.innerHTML =
    item('За неделю', "clearEventsOlderThan(7)") +
    item('За месяц', "clearEventsOlderThan(30)") +
    item('За 3 месяца', "clearEventsOlderThan(90)") +
    item('За год', "clearEventsOlderThan(365)") +
    '<div style="height:1px;background:var(--b1);margin:4px 2px"></div>' +
    item('🗑 Очистить всё', "clearEventsOlderThan(0)", true);
  menu.style.display = 'block';
  setTimeout(()=>document.addEventListener('click', function handler(ev){
    if(!menu.contains(ev.target)) { menu.style.display='none'; document.removeEventListener('click', handler); }
  }), 0);
}

// участник: «очистить у себя» — запоминаем границу по каждому чужому кабинету (только на этом аккаунте и устройстве)
function mcEvHidden() { try { return JSON.parse(localStorage.getItem('mc_ev_hide_' + (currentUser?.id || '')) || '{}') || {}; } catch(e) { return {}; } }
async function clearEventsOlderThan(days) {
  const ownedIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.owner_id===currentUser?.id).map(s=>s.id);
  const memberIds = (spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.owner_id!==currentUser?.id).map(s=>s.id);
  if(!ownedIds.length && !memberIds.length) return;
  const label = days===0 ? 'ВСЕ события' : `события старше указанного периода`;
  const how = ownedIds.length && memberIds.length ? '\nВ кабинетах, где вы глава, — удалятся у всех. В остальных — скроются только у вас.' : ownedIds.length ? ' Удалятся у всех участников, восстановить нельзя.' : ' Скроются только у вас.';
  if(!(await mcAsk(`${ownedIds.length ? 'Удалить' : 'Скрыть'} ${label}?${how}`, ownedIds.length ? 'Удалить' : 'Скрыть', 'Отмена', true))) return;
  document.getElementById('clear-events-menu').style.display = 'none';
  if(memberIds.length) {
    const cut = new Date(Date.now() - days*24*60*60*1000).toISOString(), h = mcEvHidden();
    memberIds.forEach(id => { if(!h[id] || h[id] < cut) h[id] = cut; });
    try { localStorage.setItem('mc_ev_hide_' + (currentUser?.id || ''), JSON.stringify(h)); } catch(e) {}
    if(!ownedIds.length) { toast('✓ Скрыто у вас'); loadEventsFeed(); return; }
  }
  try {
    let q = sb.from('group_events').delete().in('space_id', ownedIds);
    if(days > 0) {
      const cutoff = new Date(Date.now() - days*24*60*60*1000).toISOString();
      q = q.lt('created_at', cutoff);
    }
    const { error } = await q;
    if(error) throw error;
    toast('✓ События удалены');
    loadEventsFeed();
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

// ── Presence «подглядыванием» для дашборда владельца — сразу по всем моим группам ──
let ownerPresenceChannels = new Map(); // spaceId -> channel

function subscribeOwnerPresence() {
  const ownedGroupIds = new Set((spaces||[]).filter(s =>
    (s.type==='family'||s.type==='group') && s.owner_id===currentUser?.id && s.status!=='closed'
  ).map(s=>s.id));
  // отписываемся от групп, которые больше не актуальны (закрыты/удалены/я больше не владелец)
  for(const [id, ch] of ownerPresenceChannels) {
    if(!ownedGroupIds.has(id)) {
      if(ch !== presenceChannel) sb.removeChannel(ch); // канал, которым управляет subscribePresence, не трогаем — это не наш
      ownerPresenceChannels.delete(id);
    }
  }
  ownedGroupIds.forEach(id => {
    if(ownerPresenceChannels.has(id)) return; // уже подписаны
    if(id === currentSpaceId && presenceChannel) {
      // Я как раз нахожусь в этом кабинете — переиспользуем канал, который уже подписан через subscribePresence
      ownerPresenceChannels.set(id, presenceChannel);
      return;
    }
    const ch = sb.channel('presence:' + id)
      .on('presence', { event: 'sync' }, () => { renderOwnerPresence(); if(id === currentSpaceId && presenceChannel === ch) updatePresenceUI(); }) // тест-драйв 2, п. 9.3: у владельца «+1» не обновлялся
      .subscribe();
    ownerPresenceChannels.set(id, ch);
  });
  renderOwnerPresence();
}
function unsubscribeOwnerPresence() {
  ownerPresenceChannels.forEach(ch => { if(ch !== presenceChannel) sb.removeChannel(ch); });
  ownerPresenceChannels.clear();
}
function renderOwnerPresence() {
  const box = document.getElementById('lobby-presence-list');
  if(!box) return;
  const people = [];
  ownerPresenceChannels.forEach((ch, spaceId) => {
    const space = spaces.find(s=>s.id===spaceId);
    const state = ch.presenceState();
    Object.values(state).flatMap(arr=>arr)
      .filter(p => p.user_id !== currentUser?.id) // себя в списке "кто ещё онлайн" видеть незачем
      .forEach(p => people.push({...p, spaceName: space?.name||'', spaceId}));
  });
  box.innerHTML = people.length
    ? people.map(p => {
        const shown = (p.user_id && typeof getDisplayName==='function') ? getDisplayName(p.spaceId, p.user_id, p.name) : p.name;
        return `<div style="font-size:13px;padding:4px 0;display:flex;align-items:center;gap:5px">🟢 ${typeof mcAvatar==='function'?mcAvatar({userId:p.user_id,name:p.name,label:shown,spaceId:p.spaceId,size:18,menu:true}):''}${esc(shown)} <span style="color:var(--t3)">· ${esc(p.spaceName)}</span>${p.cardTitle?` <span style="color:var(--t3)">— ${esc(p.cardTitle)}</span>`:''}</div>`;
      }).join('')
    : '<div style="color:var(--t3);font-size:12px">Никого нет онлайн</div>';
  if(typeof mcLbOnlinePill === 'function') mcLbOnlinePill(people); // 21 декабря (7а, 2.10): телефон — «🟢 N» у вкладок
}
async function unsubscribePresence() {
  if(presenceChannel) {
    const ch = presenceChannel;
    presenceChannel = null;
    let reownId = null;
    for(const [id, oc] of ownerPresenceChannels) {
      if(oc === ch) { reownId = id; ownerPresenceChannels.delete(id); break; }
    }
       await sb.removeChannel(ch);
    if(reownId && (spaces||[]).some(s=>s.id===reownId && s.owner_id===currentUser?.id && s.status!=='closed')) {
      const stillExists = sb.getChannels().find(c => c.topic === 'realtime:presence:' + reownId);
      if(stillExists) {
        ownerPresenceChannels.set(reownId, stillExists); // канал ещё не до конца снят — переиспользуем как есть, без повторного .on()
      } else {
        const freshCh = sb.channel('presence:' + reownId)
          .on('presence', { event: 'sync' }, () => { renderOwnerPresence(); if(reownId === currentSpaceId && presenceChannel === freshCh) updatePresenceUI(); })
          .subscribe();
        ownerPresenceChannels.set(reownId, freshCh);
      }
    }
    if(typeof renderOwnerPresence === 'function') renderOwnerPresence();
  }
}
function updatePresenceUI() {
  if(!presenceChannel) return;
  const myName = localStorage.getItem('mc_current_member') || '';
  const state = presenceChannel.presenceState();
  const allPeople = Object.values(state).flatMap(arr => arr.map(p => ({name:p.name, user_id:p.user_id})));
  const seen = new Set();
  const others = allPeople.filter(p => {
    if(p.name === myName || seen.has(p.name)) return false;
    seen.add(p.name); return true;
  });
  const lbl = document.getElementById('current-member-label');
  const countBtn = document.getElementById('presence-count-btn');
  if(lbl) lbl.textContent = 'Я онлайн'; // тест-драйв 2, п. 5.5(2): всегда «Я онлайн»
  if(countBtn) {
    if(others.length > 0) {
      countBtn.textContent = '+' + others.length;
      countBtn.style.display = 'block';
      countBtn._others = others;
    } else {
      countBtn.style.display = 'none';
    }
  }
}
function showOnlineList() {
  const btn = document.getElementById('presence-count-btn');
  const others = btn?._others || [];
  if(!others.length) return;
  const existing = document.getElementById('online-dropdown');
  if(existing) { existing.remove(); return; }
  const div = document.createElement('div');
  div.id = 'online-dropdown';
  div.style.cssText = 'position:fixed;top:52px;right:60px;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px;z-index:1000;min-width:140px;box-shadow:0 4px 20px rgba(0,0,0,.4)';
   div.innerHTML = '<div style="font-size:12px;color:var(--t3);margin-bottom:6px">Сейчас онлайн:</div>' +
    others.map(p => `<div style="font-size:14px;padding:4px 0">🟢 ${esc((p.user_id && typeof getDisplayName==='function') ? getDisplayName(currentSpaceId, p.user_id, p.name) : p.name)}</div>`).join('');
  document.body.appendChild(div);
  setTimeout(() => document.addEventListener('click', function handler() {
    div.remove(); document.removeEventListener('click', handler);
  }), 100);
}
function openEditSpace(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  const div = document.createElement('div');
  div.id = 'edit-space-dialog';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;width:100%;max-width:420px">
    <div style="font-size:16px;font-weight:700;margin-bottom:12px">Редактировать кабинет</div>
    <input id="edit-space-name-inp" value="${esc(space.name)}" dir="auto" style="width:100%;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px;font-size:15px;color:var(--t1);font-family:inherit;margin-bottom:12px">
    <div style="font-size:11px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px">Цвет значка</div>
    <div class="pal" id="edit-space-pal" style="margin-bottom:16px"></div>
    ${space.owner_id && space.owner_id!==currentUser?.id ? '' : `<button onclick="openSpaceCover('${id}')" style="width:100%;margin-bottom:12px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">🖼 Обложка${spCoverOf(space.cover) ? ' — изменить' : ' — добавить картинку'}</button>`}
    <div style="display:flex;gap:8px">
      <button onclick="saveSpaceName('${id}')" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer">Сохранить</button>
      <button onclick="document.getElementById('edit-space-dialog')?.remove()" style="background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px 16px;cursor:pointer">Отмена</button>
    </div>
    <div style="text-align:center;margin-top:16px;padding-top:12px;border-top:1px solid var(--b1)"><button onclick="deleteSpace('${id}')" style="background:none;border:none;color:var(--red);font-size:13px;cursor:pointer;padding:6px 10px;font-family:inherit;opacity:.85">🗑 Удалить кабинет</button></div>
  </div>`;
  document.body.appendChild(div);
  renderSpaceColorPal('edit-space-pal', space.color);
  setTimeout(()=>document.getElementById('edit-space-name-inp')?.focus(), 100);
}

async function saveSpaceName(id) {
  const space = spaces.find(s=>s.id===id); if(!space) return;
  const name = document.getElementById('edit-space-name-inp')?.value?.trim();
  if(!name) return;
  space.name = name;
  space.color = _spaceColorPick;
  document.getElementById('edit-space-dialog')?.remove();
  localStorage.setItem('mc_spaces', JSON.stringify(spaces));
  renderSpacesList();
  try {
    await sb.from('spaces').update({name, color:_spaceColorPick}).eq('id', id);
    toast('✓ Сохранено');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}

// ═══════════════════════════════════════════
//  СПИСОК КАБИНЕТОВ БЕЗ ПЕРЕЗАПУСКА (15 ноября)
//  Слушатель в app-db.js ловит только изменения кабинетов (UPDATE). Новый кабинет, созданный на другом
//  устройстве или куда добавили, раньше появлялся только после полного перезапуска.
//  Теперь: подписка на новые и удалённые кабинеты (INSERT/DELETE) + перечитывание списка при возврате в приложение и раз в минуту в лобби.
// ═══════════════════════════════════════════
let _mcSpRefT = 0, _mcSpRefBusy = false, _mcSpInsCh = null, _mcSpSeen = new Set(), _mcSpUpdT = 0;
async function mcRefreshSpaces(force) {
  if(_mcSpRefBusy || !navigator.onLine || typeof sb === 'undefined' || typeof currentUser === 'undefined' || !currentUser) return;
  if(!force && Date.now() - _mcSpRefT < 15000) return;
  _mcSpRefBusy = true; _mcSpRefT = Date.now();
  try {
    const joinedIds = JSON.parse(localStorage.getItem('mc_joined_spaces') || '[]');
    const q = withReq => sb.from('spaces').select('*').order('created_at').or(
      `owner_id.eq.${currentUser.id}${joinedIds.length ? ',id.in.(' + joinedIds.join(',') + ')' : ''},members_auth.cs.[{"user_id":"${currentUser.id}"}],pendingInvites.cs.[{"user_id":"${currentUser.id}"}]` +
      (withReq ? `,joinRequests.cs.[{"user_id":"${currentUser.id}"}]` : ''));
    let { data, error } = await q(true);
    if(error) ({ data, error } = await q(false)); // как в initSpaces: колонки joinRequests может не быть
    if(error || !Array.isArray(data)) return;
    let added = 0, changed = false;
    data.forEach(n => {
      const i = spaces.findIndex(s => s.id === n.id);
      if(i === -1) { spaces.push(n); added++; changed = true; }
      else if(JSON.stringify(spaces[i]) !== JSON.stringify({ ...spaces[i], ...n })) { Object.assign(spaces[i], n); changed = true; } // тот же объект: currentSpace остаётся живым
    });
    // удалённые: кабинет, который сервер раньше отдавал (или где я владелец/участник), а теперь не отдаёт — стёрли на другом устройстве
    const ids = new Set(data.map(n => n.id)), me = currentUser.id, goneNames = [];
    if(data.length) for(let i = spaces.length - 1; i >= 0; i--) {
      const s = spaces[i];
      if(!s || ids.has(s.id) || s.id === 'personal') continue;
      const mine = _mcSpSeen.has(s.id) || s.owner_id === me || (s.members_auth || []).some(m => m && m.user_id === me);
      if(!mine) continue; // например, кабинет по ссылке-приглашению, который ещё не подтвердили
      goneNames.push(s.name || 'кабинет'); spaces.splice(i, 1); changed = true;
      if(typeof currentSpaceId !== 'undefined' && currentSpaceId === s.id && typeof switchSpace === 'function') { try { switchSpace(); } catch(e) {} }
    }
    _mcSpSeen = ids;
    if(goneNames.length && typeof toast === 'function') setTimeout(() => toast(goneNames.length === 1 ? 'Кабинет «' + goneNames[0] + '» удалён' : 'Удалено кабинетов: ' + goneNames.length), 300);
    if(!changed) return;
    try { localStorage.setItem('mc_spaces', JSON.stringify(spaces)); } catch(e) {}
    const lobby = document.getElementById('space-selector');
    if(lobby && lobby.style.display !== 'none' && typeof renderSpacesList === 'function') renderSpacesList();
    if(document.getElementById('manage-members-ov')?.classList.contains('on') && typeof renderManageMembersList === 'function') renderManageMembersList(); // открытое окно участников — тоже свежее
    if(added && typeof toast === 'function') toast(added === 1 ? '✓ Появился новый кабинет' : '✓ Новых кабинетов: ' + added);
  } catch(e) {} finally { _mcSpRefBusy = false; }
}
function mcSpacesInsertWatch() {
  if(_mcSpInsCh || typeof sb === 'undefined' || typeof currentUser === 'undefined' || !currentUser) return;
  try {
    _mcSpInsCh = sb.channel('spaces:insert-watch')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'spaces' }, () => setTimeout(() => mcRefreshSpaces(true), 800))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'spaces' }, () => setTimeout(() => mcRefreshSpaces(true), 800)) // кабинет удалили на другом устройстве
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'spaces' }, () => { clearTimeout(_mcSpUpdT); _mcSpUpdT = setTimeout(() => mcRefreshSpaces(true), 1200); }) // запрос на вход, его отмена, участники (тест-драйв 2, п. 6.2)
      .subscribe();
  } catch(e) { _mcSpInsCh = null; }
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') mcRefreshSpaces(false); });
window.addEventListener('focus', () => mcRefreshSpaces(false));
document.addEventListener('resume', () => mcRefreshSpaces(true));
setInterval(() => {
  mcSpacesInsertWatch();
  const lobby = document.getElementById('space-selector');
  if(document.visibilityState === 'visible' && lobby && lobby.style.display !== 'none') mcRefreshSpaces(false);
}, 60000);
setTimeout(mcSpacesInsertWatch, 5000);

// ═══════════════════════════════════════════
//  КАРТОЧКА КАБИНЕТА В ЛОББИ: ЗНАЧОК, ОБЛОЖКА, ★ и ▾ (16 ноября)
//  Общий кабинет — пузырь с человечками (до 3, по числу участников), личный — квадрат с одним человечком.
//  Непрочитанные — красный кружок на значке. Обложка — картинка справа в верхней части карточки, растворяется к тексту.
//  Обложку ставит только владелец: «✏️ Изменить» → «🖼 Обложка». Хранится в колонке spaces.cover (jsonb):
//  {u: адрес картинки, x, y: точка кадра 0–100 %, z: масштаб 1–3, op: прозрачность 0.1–1, br: яркость 0.3–1.3}.
//  Сама картинка сжимается до 800 px и кладётся в облако attachments/covers/<кабинет>/.
// ═══════════════════════════════════════════
function spCardCss() {
  if(document.getElementById('sp-card-css')) return;
  const st = document.createElement('style'); st.id = 'sp-card-css';
  st.textContent = `
.sp-top{position:relative;margin:-16px -16px 0;padding:16px;border-radius:calc(var(--r) - 1px) calc(var(--r) - 1px) 0 0;overflow:hidden}
.sp-top.solo{border-radius:calc(var(--r) - 1px)}
.sp-cov{position:absolute;top:0;right:0;bottom:0;width:46%;pointer-events:none;-webkit-mask-image:linear-gradient(to left,#000 35%,transparent);mask-image:linear-gradient(to left,#000 35%,transparent)}
.sp-cov img{position:absolute;max-width:none;object-fit:cover;-webkit-user-drag:none;user-select:none}
.sp-ic{position:relative;flex:none;width:52px;height:52px;display:flex;align-items:center;justify-content:center}
.sp-ic svg{display:block}
.sp-unr{position:absolute;top:-4px;right:-6px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;background:var(--red);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid var(--s2);line-height:1}
.sp-btns{position:absolute;right:8px;bottom:4px;display:flex;align-items:center;gap:6px;filter:drop-shadow(0 0 2px #000) drop-shadow(0 0 4px #000) drop-shadow(0 1px 2px #000)}
.sp-btns .sp-star,.sp-btns .sp-chev{display:flex;padding:6px 4px;font-size:0;line-height:0}
.sp-btns .sp-star,.sp-btns .sp-star.on{color:var(--accent)}
.sp-btns .sp-chev{color:#fff}
.sp-btns .sp-chev.on{color:var(--accent)}
#spc-top{cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
#spc-top.drag,#spc-frame.drag{cursor:grabbing}
#spc-full{position:relative;overflow:hidden;border-radius:var(--rsm);margin-top:10px;touch-action:pan-y;user-select:none;-webkit-user-select:none;line-height:0}
#spc-full img{width:100%;display:block;-webkit-user-drag:none}
#spc-frame{position:absolute;touch-action:none;border:2px solid var(--accent);border-radius:4px;box-shadow:0 0 0 999px rgba(0,0,0,.55);cursor:grab;box-sizing:border-box}
#sp-cover-dialog label{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--t2);margin:10px 0}
#sp-cover-dialog label span{width:96px;flex:none}
#sp-cover-dialog label b{width:42px;text-align:right;font-weight:400;color:var(--accent);font-size:12px}
#sp-cover-dialog input[type=range]{flex:1;accent-color:var(--accent)}
.spc-bt{flex:1;padding:10px;border-radius:var(--rsm);font-size:13px;border:1px solid var(--b1);background:var(--s2);color:var(--t2);cursor:pointer;font-family:inherit}`;
  document.head.appendChild(st);
}
const SP_TRI_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 8.5h14l-7 8z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
function spStarSVG(on) { // 16 декабря: вместо звезды — булавка по диагонали, золотой контур; закреплён — закрашена
  return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style="filter:drop-shadow(0 0 3px rgba(0,0,0,.9)) drop-shadow(0 0 8px rgba(0,0,0,.65))"><g transform="rotate(45 12 12)"><path d="M9 2.5h6l-1.2 6.2L18 13H6l4.2-4.3z" fill="${on ? 'var(--accent)' : 'none'}" stroke="var(--accent)" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 13v8.5" stroke="var(--accent)" stroke-width="1.7" stroke-linecap="round"/></g></svg>`;
}
function spIconHTML(s, unreadN) {
  const col = spaceColor(s), tp = spaceTypeOf(s);
  const person = cx => `<circle cx="${cx}" cy="17" r="4.2"/><path d="M${cx - 7} 30a7 7 0 0 1 14 0z"/>`;
  let svg;
  if(tp && tp.id === 'group') {
    const n = Math.min(3, Math.max(1, (s.members || []).length || 1));
    const xs = n === 1 ? [26] : n === 2 ? [18, 34] : [13, 26, 39];
    svg = `<svg viewBox="0 0 52 48" width="52" height="48"><path d="M8 3h36a6 6 0 0 1 6 6v23a6 6 0 0 1-6 6H21l-11 9v-9H8a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6z" fill="${col}"/><g fill="#0f0f0f" opacity=".78">${xs.map(person).join('')}</g></svg>`;
  } else {
    svg = `<svg viewBox="0 0 52 52" width="50" height="50"><rect x="1" y="1" width="50" height="50" rx="14" fill="${col}"/><g fill="#0f0f0f" opacity=".78" transform="translate(0 5)"><circle cx="26" cy="15" r="6"/><path d="M15 34a11 11 0 0 1 22 0z"/></g></svg>`;
  }
  return `<div class="sp-ic">${svg}${unreadN ? `<span class="sp-unr">${unreadN > 99 ? '99+' : unreadN}</span>` : ''}</div>`;
}
function spCoverOf(c) { // приводит обложку из базы к проверенному виду (или null)
  if(!c) return null;
  if(typeof c === 'string') { try { c = JSON.parse(c); } catch(e) { return null; } }
  if(!c || typeof c.u !== 'string' || !c.u) return null;
  const n = (v, a, b, d) => { v = +v; return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  return { u: c.u, x: n(c.x, 0, 100, 50), y: n(c.y, 0, 100, 50), z: n(c.z, 1, 3, 1), op: n(c.op, .1, 1, .6), br: n(c.br, .3, 1.3, 1) };
}
function spCoverImgStyle(c) { // картинка в z раз больше рамки; x, y — какая часть видна (0 — левый/верхний край, 100 — правый/нижний)
  const z = c.z;
  return `width:${z * 100}%;height:${z * 100}%;left:${(1 - z) * c.x}%;top:${(1 - z) * c.y}%;object-position:${c.x}% ${c.y}%;filter:brightness(${c.br})`;
}
function spCoverHTML(cover, src) {
  const c = spCoverOf(cover); if(!c) return '';
  return `<div class="sp-cov" style="opacity:${c.op}"><img src="${esc(src || c.u)}" alt="" loading="lazy" draggable="false" style="${spCoverImgStyle(c)}"></div>`;
}

// ─── Окно «🖼 Обложка» ───
let _spCov = null; // {id, c:{u,x,y,z,op,br}, blob, obj, old}
function openSpaceCover(id) {
  const space = spaces.find(s => s.id === id); if(!space) return;
  if(space.owner_id && space.owner_id !== currentUser?.id) { toast('Обложку меняет только владелец', true); return; }
  spCardCss();
  const cur = spCoverOf(space.cover);
  _spCov = { id, c: cur ? { ...cur } : { u: '', x: 50, y: 50, z: 1, op: .6, br: 1 }, blob: null, obj: '', old: cur ? cur.u : '' };
  document.getElementById('sp-cover-dialog')?.remove();
  const div = document.createElement('div');
  div.id = 'sp-cover-dialog';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  const tp = spaceTypeOf(space), members = (space.members || []).length;
  const sub = tp ? (tp.icon + ' ' + t(tp.tag) + (tp.id === 'group' && members ? ' · ' + membersWord(members) : '')) : '';
  div.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:18px;width:100%;max-width:420px;max-height:100%;overflow:auto">
    <div style="font-size:16px;font-weight:700">🖼 Обложка</div>
    <div style="font-size:12px;color:var(--t3);margin:4px 0 12px">Двигайте картинку на карточке или рамку на всей картинке ниже</div>
    <div style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--r);padding:16px">
      <div class="sp-top solo" id="spc-top">
        <div id="spc-cov-wrap"></div>
        <div style="display:flex;align-items:center;gap:14px;position:relative;pointer-events:none;padding-right:62px">
          ${spIconHTML(space, 0)}
          <div style="flex:1;min-width:0"><div dir="auto" style="font-size:17px;font-weight:700;overflow-wrap:anywhere">${esc(space.name)}</div><div style="font-size:12px;color:var(--t3);margin-top:3px">${sub}</div></div>
        </div>
        <div class="sp-btns" style="pointer-events:none"><span class="sp-star" style="display:flex">${spStarSVG(true)}</span><span class="sp-chev" style="display:flex">${SP_TRI_SVG}</span></div>
      </div>
    </div>
    <div id="spc-full"></div>
    <div id="spc-empty" style="font-size:12px;color:var(--t3);text-align:center;margin-top:8px"></div>
    <label><span>Масштаб</span><input type="range" id="spc-z" min="100" max="300" step="5"><b id="spc-zv"></b></label>
    <label><span>Прозрачность</span><input type="range" id="spc-op" min="10" max="100" step="5"><b id="spc-opv"></b></label>
    <label><span>Яркость</span><input type="range" id="spc-br" min="30" max="130" step="5"><b id="spc-brv"></b></label>
    <div style="display:flex;gap:8px;margin-top:6px">
      <button class="spc-bt" onclick="document.getElementById('spc-file').click()">📷 Другая картинка</button>
      <button class="spc-bt" style="color:var(--red)" onclick="spCoverRemove()">Убрать</button>
    </div>
    <div style="display:flex;gap:8px;margin-top:8px">
      <button class="spc-bt" onclick="spCoverClose()">Отмена</button>
      <button class="spc-bt" id="spc-save" style="background:var(--accent);color:#0f0f0f;border:none;font-weight:700" onclick="spCoverSave()">Сохранить</button>
    </div>
    <input type="file" id="spc-file" accept="image/*" style="display:none" onchange="spCoverPick(this)">
  </div>`;
  document.body.appendChild(div);
  const c = _spCov.c;
  document.getElementById('spc-z').value = Math.round(c.z * 100);
  document.getElementById('spc-op').value = Math.round(c.op * 100);
  document.getElementById('spc-br').value = Math.round(c.br * 100);
  document.getElementById('spc-z').oninput = e => { _spCov.c.z = e.target.value / 100; spCoverApply(); };
  document.getElementById('spc-op').oninput = e => { _spCov.c.op = e.target.value / 100; spCoverApply(); };
  document.getElementById('spc-br').oninput = e => { _spCov.c.br = e.target.value / 100; spCoverApply(); };
  spCoverDraw();
  if(!c.u) document.getElementById('spc-file').click(); // картинки ещё нет — сразу предлагаем выбрать
}
function spCoverClose() {
  if(_spCov && _spCov.obj) { try { URL.revokeObjectURL(_spCov.obj); } catch(e) {} }
  _spCov = null;
  document.getElementById('sp-cover-dialog')?.remove();
}
function spCoverDraw() { // перерисовывает картинку в просмотре, всю картинку с рамкой и подключает перетаскивание
  const w = document.getElementById('spc-cov-wrap'), full = document.getElementById('spc-full'); if(!w || !_spCov) return;
  const c = _spCov.c, src = _spCov.obj || c.u;
  w.innerHTML = c.u ? spCoverHTML(c, src) : '';
  full.innerHTML = c.u ? `<img src="${esc(src)}" alt="" draggable="false"><div id="spc-frame"></div>` : '';
  document.getElementById('spc-empty').textContent = c.u ? '' : 'Картинки нет — нажмите «📷 Другая картинка»';
  ['spc-z', 'spc-op', 'spc-br'].forEach(i => { const el = document.getElementById(i); if(el) el.disabled = !c.u; });
  spCoverApply();
  if(!c.u) return;
  const img = w.querySelector('img'), fimg = full.querySelector('img');
  [img, fimg].forEach(im => im && im.addEventListener('load', spCoverApply));
  // перетаскивание: на карточке — как саму картинку (палец ведёт картинку), на всей картинке — рамку (наоборот)
  const bind = (el, frame) => {
    let d = null;
    el.addEventListener('pointerdown', e => {
      if(frame && e.target.id !== 'spc-frame') return; // тест-драйв 2, п. 4.3: рамку двигаем, только если тянуть её саму (нажатие мимо рамки ничего не делает)
      e.preventDefault();
      const g = spCoverGeom(); if(!g) return;
      // сколько процентов x/y на один пиксель движения пальца
      const kx = frame ? 100 / Math.max(g.vw * (1 - g.fw), 1) : -100 / Math.max(g.rw - g.W, 1);
      const ky = frame ? 100 / Math.max(g.vh * (1 - g.fh), 1) : -100 / Math.max(g.rh - g.H, 1);
      d = { x: e.clientX, y: e.clientY, cx: _spCov.c.x, cy: _spCov.c.y, kx, ky, el: frame ? document.getElementById('spc-frame') : el };
      d.el && d.el.classList.add('drag');
      try { el.setPointerCapture(e.pointerId); } catch(_) {}
    });
    el.addEventListener('pointermove', e => {
      if(!d) return;
      const cl = v => Math.min(100, Math.max(0, v));
      _spCov.c.x = cl(d.cx + (e.clientX - d.x) * d.kx);
      _spCov.c.y = cl(d.cy + (e.clientY - d.y) * d.ky);
      spCoverApply();
    });
    const up = () => { if(d && d.el) d.el.classList.remove('drag'); d = null; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  bind(document.getElementById('spc-top'), false);
  bind(full, true);
}
function spCoverGeom() { // размеры: рамка на карточке (W×H), картинка в ней (rw×rh), вся картинка снизу (vw×vh), доля видимого (fw, fh)
  const box = document.querySelector('#spc-cov-wrap .sp-cov'), img = box && box.querySelector('img'), fimg = document.querySelector('#spc-full img');
  if(!box || !img || !img.naturalWidth) return null;
  const W = box.clientWidth, H = box.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight;
  const s = Math.max(W / nw, H / nh) * _spCov.c.z, rw = nw * s, rh = nh * s;
  return { W, H, rw, rh, fw: Math.min(1, W / rw), fh: Math.min(1, H / rh), vw: fimg ? fimg.clientWidth : 0, vh: fimg ? fimg.clientHeight : 0 };
}
function spCoverApply() {
  if(!_spCov) return;
  const c = _spCov.c, box = document.querySelector('#spc-cov-wrap .sp-cov');
  if(box) { box.style.opacity = c.op; const img = box.querySelector('img'); if(img) img.style.cssText = spCoverImgStyle(c); }
  const fr = document.getElementById('spc-frame'), g = fr && spCoverGeom();
  if(fr && g) fr.style.cssText = `left:${(1 - g.fw) * c.x}%;top:${(1 - g.fh) * c.y}%;width:${g.fw * 100}%;height:${g.fh * 100}%`;
  const set = (i, v) => { const el = document.getElementById(i); if(el) el.textContent = v; };
  set('spc-zv', Math.round(c.z * 100) + '%'); set('spc-opv', Math.round(c.op * 100) + '%'); set('spc-brv', Math.round(c.br * 100) + '%');
}
async function spCoverShrink(file, max, q) { // уменьшает картинку до max px по длинной стороне → jpeg
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise(ok => cv.toBlob(ok, 'image/jpeg', q));
  } finally { URL.revokeObjectURL(url); }
}
async function spCoverPick(inp) {
  const f = inp.files && inp.files[0]; inp.value = '';
  if(!f || !_spCov) return;
  try {
    const blob = await spCoverShrink(f, 800, .82);
    if(!blob) throw new Error('не удалось прочитать картинку');
    if(_spCov.obj) { try { URL.revokeObjectURL(_spCov.obj); } catch(e) {} }
    _spCov.blob = blob; _spCov.obj = URL.createObjectURL(blob);
    Object.assign(_spCov.c, { u: 'new', x: 50, y: 50, z: 1 });
    const zr = document.getElementById('spc-z'); if(zr) zr.value = 100;
    spCoverDraw();
  } catch(e) { toast('Картинка не открылась: ' + (e.message || e), true); }
}
function spCoverRemove() {
  if(!_spCov) return;
  _spCov.blob = null; _spCov.c.u = '';
  spCoverDraw();
}
function spCoverPath(u) { // путь файла в attachments, если это наша обложка
  const m = String(u || '').match(/\/storage\/v1\/object\/public\/attachments\/(covers\/[^?#]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
async function spCoverSave() {
  if(!_spCov) return;
  const st = _spCov, space = spaces.find(s => s.id === st.id); if(!space) { spCoverClose(); return; }
  const btn = document.getElementById('spc-save'); if(btn) { btn.disabled = true; btn.textContent = '…'; }
  try {
    let cover = null;
    if(st.c.u) {
      let u = st.c.u;
      if(st.blob) {
        const path = 'covers/' + st.id + '/' + Date.now() + '.jpg';
        const { error } = await sb.storage.from('attachments').upload(path, st.blob, { contentType: 'image/jpeg', upsert: true });
        if(!error) u = sb.storage.from('attachments').getPublicUrl(path).data.publicUrl;
        else { // облако не приняло файл — храним маленькую копию прямо в кабинете
          const small = await spCoverShrink(st.blob, 480, .7);
          u = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(small); });
        }
      }
      const c = st.c;
      cover = { u, x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, z: Math.round(c.z * 100) / 100, op: Math.round(c.op * 100) / 100, br: Math.round(c.br * 100) / 100 };
    }
    const { error } = await sb.from('spaces').update({ cover }).eq('id', st.id);
    if(error) {
      if(/cover/i.test(error.message || '')) throw new Error('в базе нет поля cover — выполните SQL из файла sql-space-cover.sql');
      throw error;
    }
    const oldPath = spCoverPath(st.old);
    if(oldPath && (!cover || cover.u !== st.old)) { try { await sb.storage.from('attachments').remove([oldPath]); } catch(e) {} }
    space.cover = cover;
    try { localStorage.setItem('mc_spaces', JSON.stringify(spaces)); } catch(e) {}
    spCoverClose();
    const eb = document.querySelector('#edit-space-dialog button[onclick^="openSpaceCover"]');
    if(eb) eb.textContent = '🖼 Обложка' + (cover ? ' — изменить' : ' — добавить картинку');
    renderSpacesList();
    toast(cover ? '✓ Обложка сохранена' : '✓ Обложка убрана');
  } catch(e) {
    toast('Ошибка: ' + (e.message || e), true);
    if(btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
  }
}

async function spCoverRemoveAll(id, cover) { // удаляет из облака все картинки обложки кабинета (папка covers/<id>/)
  const paths = new Set();
  const c = spCoverOf(cover), p = c ? spCoverPath(c.u) : ''; if(p) paths.add(p);
  try {
    const { data } = await sb.storage.from('attachments').list('covers/' + id, { limit: 100 });
    (data || []).forEach(f => { if(f && f.name) paths.add('covers/' + id + '/' + f.name); });
  } catch(e) {}
  if(paths.size) await sb.storage.from('attachments').remove([...paths]);
}

// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 1 (27 ноября)
// ═══════════════════════════════════════════
// непрочитанные по кабинетам из запомненных чисел (без запроса к базе)
function mcChatUnreadPaint() {
  const groupIds = new Set((spaces||[]).filter(s=>(s.type==='family'||s.type==='group') && s.status!=='closed').map(s=>s.id));
  spacesUnreadCounts = {};
  Object.keys(_cwCards).forEach(id => {
    const c = _cwCards[id]; if(!groupIds.has(c.space)) return;
    const nNew = Math.max(0, c.total - (_cwMarks[id]||0));
    const unread = c.own ? c.own.slice(0, nNew).filter(x => !x).length : nNew; // свои сообщения не считаем (тест-драйв 3, п. 0.5)
    if(unread > 0) spacesUnreadCounts[c.space] = (spacesUnreadCounts[c.space]||0) + unread;
    else mcDropChatPopups(id); // тест-драйв 3, п. 0.5: чат прочитан (здесь или на другом устройстве) — всплывающее окно этого чата убираем
  });
  renderSpacesList();
}
// чат прочитан → сразу убираем красный кружок (раньше это делала полная перезагрузка)
(function() {
  let tries = 0;
  (function hook() {
    if(typeof markChatRead !== 'function') { if(++tries < 40) setTimeout(hook, 500); return; }
    if(markChatRead._cw) return;
    const orig = markChatRead;
    markChatRead = async function(cardId) {
      const r = await orig.apply(this, arguments);
      try { const c = (typeof cards !== 'undefined' ? cards : []).find(x => x.id === cardId); const tot = c ? (c.entries||[]).length : (_cwCards[cardId]?.total || 0); _cwMarks[cardId] = Math.max(_cwMarks[cardId]||0, tot); mcChatUnreadPaint(); } catch(e) {} // тест-драйв 2, п. 1.4: перерисовать сразу
      return r;
    };
    markChatRead._cw = true;
  })();
})();

// п. 6 — недействительная ссылка-приглашение
function mcLinkBadDialog() {
  document.getElementById('mc-link-bad')?.remove();
  const div = document.createElement('div');
  div.id = 'mc-link-bad';
  div.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2600;display:flex;align-items:center;justify-content:center;padding:20px';
  div.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:22px;max-width:360px;width:100%">
    <div style="font-size:32px;margin-bottom:8px">🔗</div>
    <div style="font-size:17px;font-weight:700;margin-bottom:8px">Ссылка не работает</div>
    <div style="font-size:14px;color:var(--t2);line-height:1.5;margin-bottom:16px">Ссылка неверная или устарела, или кабинет уже закрыт. Попросите владельца кабинета прислать новую ссылку.</div>
    <button onclick="document.getElementById('mc-link-bad').remove()" style="width:100%;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit">Понятно</button>
  </div>`;
  document.body.appendChild(div);
}

// п. 7 — вход в общий кабинет по паролю: человек становится новым участником под своим именем.
// Чужое имя из списка он занять не может; если такое имя уже есть — добавляем к нему логин.
async function mcJoinByPassword(space) {
  const me = currentUser.id, myName = String(currentUser.display_name || currentUser.login || 'Участник').trim();
  const members = space.members || [];
  // владелец старого кабинета, где его имя записано без аккаунта, — просто привязываем это имя к нему
  const own = space.owner_id === me && members.find(m => !m.user_id && String(m.name||'').trim().toLowerCase() === myName.toLowerCase());
  if(own) {
    const nm = members.map(m => m === own ? { ...m, user_id: me } : m);
    const { error } = await sb.from('spaces').update({ members: nm }).eq('id', space.id);
    if(error) { toast('Не удалось войти в кабинет: ' + (error.message || error.code), true); return; }
    space.members = nm; localStorage.setItem('mc_current_member', own.name); setCurrentSpace(space.id, true); return;
  }
  // 17 декабря (защита базы): вход по паролю — на сервере (пароль проверяется там, имя и цвет выбирает сервер)
  const pwd = _mcPwdTyped; _mcPwdTyped = '';
  if(!space.share_token) { toast('Откройте ссылку-приглашение ещё раз', true); return; }
  const { data: jr, error } = await sb.rpc('mc_join_by_password', { t: space.share_token, pwd });
  if(error) { toast('Не удалось войти в кабинет: ' + (error.message || error.code), true); return; }
  if(jr && jr.ok === false) { toast('❌ Неверный пароль', true); if(typeof onSpaceClick === 'function') onSpaceClick(space.id); return; }
  const name = (jr && jr.name) || myName;
  try { const { data: fresh } = await sb.from('spaces').select('*').eq('id', space.id).maybeSingle(); if(fresh) Object.assign(space, fresh); } catch(e) {}
  if(jr && jr.member) { localStorage.setItem('mc_current_member', name); setCurrentSpace(space.id, true); return; }
  try { localStorage.setItem('mc_spaces', JSON.stringify(spaces)); } catch(e) {}
  try { const j = JSON.parse(localStorage.getItem('mc_joined_spaces') || '[]'); if(!j.includes(space.id)) { j.push(space.id); localStorage.setItem('mc_joined_spaces', JSON.stringify(j)); } } catch(e) {}
  localStorage.setItem('mc_current_member', name);
  if(space.owner_id && space.owner_id !== me && typeof notifyUsers === 'function') { try { await notifyUsers([space.owner_id], '👋 Новый участник', `${name} вошёл(ла) в «${space.name}» по паролю`, me, name, `${_SITE_URL}?showReq=${space.id}`); } catch(e) {} }
  if(typeof logEvent === 'function') logEvent(space.id, space.name, 'member_joined', 'вошёл(ла) в общий кабинет по паролю', null, name);
  toast('✓ Вы в общем кабинете «' + space.name + '»');
  setCurrentSpace(space.id, true);
}


// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 2 (29 ноября)
// ═══════════════════════════════════════════
// п. 1.4: чат прочитан на другом устройстве (или в другом окне) — красный кружок гаснет и здесь.
// Канал изменений отметок «прочитано» (chat_read_marks) этого пользователя; если таблицы нет в Realtime — ничего не ломается,
// тогда кружки сверяются при возврате в приложение (не чаще раза в 15 секунд).
let _cwMarkCh = null;
function mcWatchReadMarks() {
  if(_cwMarkCh || typeof sb === 'undefined' || !currentUser?.id) return;
  try {
    _cwMarkCh = sb.channel('marks:' + currentUser.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_read_marks', filter: 'user_id=eq.' + currentUser.id }, p => {
        const n = p.new; if(!n || !n.card_id) return;
        _cwMarks[n.card_id] = Math.max(_cwMarks[n.card_id] || 0, n.last_read_count || 0);
        mcChatUnreadPaint();
        mcCabinetMarkSet(n.card_id, n.last_read_count || 0);
      })
      .subscribe();
  } catch(e) { _cwMarkCh = null; }
}
let _cwFocusT = 0;
function mcUnreadOnReturn() {
  if(document.visibilityState !== 'visible' || Date.now() - _cwFocusT < 15000) return;
  _cwFocusT = Date.now();
  if(document.getElementById('space-selector')?.style.display !== 'none') refreshChatWatchState(true);
  else mcCabinetMarksReload();
}
// тест-драйв 2, п. 1.4 (внутри кабинета): кружок на карточке чата (countUnreadEntries в app-render.js берёт chatReadMarks)
function mcCabinetMarkSet(cardId, count, quiet) {
  try {
    if(typeof chatReadMarks === 'undefined') return false;
    if((chatReadMarks[cardId] || 0) >= count) return false;
    chatReadMarks[cardId] = count;
    if(!quiet && currentSpace && (currentSpace.type === 'family' || currentSpace.type === 'group') && typeof render === 'function') render();
    return true;
  } catch(e) { return false; }
}
// вернулись в приложение внутри общего кабинета — один короткий запрос отметок «прочитано» (только свои строки)
function mcCabinetMarksReload() {
  try {
    if(!currentUser?.id || !currentSpace || !(currentSpace.type === 'family' || currentSpace.type === 'group')) return;
    if(typeof _readMarksLoaded === 'undefined' || typeof ensureChatReadMarksLoaded !== 'function') return;
    _readMarksLoaded = false;
    ensureChatReadMarksLoaded();
  } catch(e) {}
}
document.addEventListener('visibilitychange', mcUnreadOnReturn);
window.addEventListener('focus', mcUnreadOnReturn);
setInterval(mcWatchReadMarks, 5000);

// п. 5.8: владелец убрал человека из кабинета без пароля — кабинет пропадает из его списка, заново не входит
function mcRemovedFromSpace(space) {
  try { const j = JSON.parse(localStorage.getItem('mc_joined_spaces') || '[]').filter(x => x !== space.id); localStorage.setItem('mc_joined_spaces', JSON.stringify(j)); } catch(e) {}
  spaces = spaces.filter(s => s.id !== space.id);
  try { localStorage.setItem('mc_spaces', JSON.stringify(spaces)); } catch(e) {}
  renderSpacesList();
  const div = document.createElement('div');
  div.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px');
  div.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:22px;max-width:360px;width:100%">
    <div style="font-size:30px;margin-bottom:8px">🚪</div>
    <div style="font-size:16px;font-weight:700;margin-bottom:8px"></div>
    <div style="font-size:14px;color:var(--t2);line-height:1.5;margin-bottom:16px">Владелец убрал вас из этого общего кабинета. Чтобы вернуться, попросите у него новое приглашение.</div>
    <button style="width:100%;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit">Понятно</button></div>`;
  div.querySelector('div > div:nth-child(2)').textContent = '«' + (space.name || 'Кабинет') + '» недоступен';
  div.querySelector('button').onclick = () => div.remove();
  document.body.appendChild(div);
}


// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 2, п. 0.3 (30 ноября): пустое лобби, вариант Б «Три пути»
// ═══════════════════════════════════════════
const MC_EMPTY_PATHS = [
  { kind:'personal', type:'personal', icon:'👤', title:'Личный кабинет', sub:'Только мои дела и заметки', ph:'Например: Мои дела' },
  { kind:'family',   type:'family',   icon:'🏠', title:'Семья',          sub:'Чаты и задачи для своих',    ph:'Например: Наша семья' },
  { kind:'group',    type:'family',   icon:'👥', title:'Группа',         sub:'Работа, курс, проект',       ph:'Например: Рабочая группа' }
];
function mcEmptyLobbyHTML() {
  const tile = p => `<button type="button" onclick="mcEmptyCreate('${p.kind}')" style="display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:var(--s1);border:1px solid var(--b1);border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;font-family:inherit;color:var(--t1)">
      <span style="font-size:24px;width:32px;text-align:center;flex-shrink:0">${p.icon}</span>
      <span style="flex:1;min-width:0"><span style="display:block;font-size:15px;font-weight:600">${p.title}</span><span style="display:block;font-size:12px;color:var(--t3);margin-top:2px">${p.sub}</span></span>
      <span style="color:var(--accent);font-size:18px">›</span></button>`;
  return `<div id="mc-empty-lobby" style="max-width:420px;margin:0 auto;padding:12px 4px 24px">
    <svg viewBox="0 0 200 80" width="100%" style="max-height:120px;display:block;margin:6px auto 10px" aria-hidden="true">
      <path d="M100 40 L52 16 M100 40 L52 64 M100 40 L150 40" stroke="var(--accent)" stroke-opacity=".35" stroke-width="2"/>
      <circle cx="100" cy="40" r="28" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
      <circle cx="48" cy="14" r="8" fill="var(--s2)" stroke="var(--accent)"/><circle cx="48" cy="66" r="8" fill="var(--s2)" stroke="var(--accent)"/><circle cx="154" cy="40" r="8" fill="var(--s2)" stroke="var(--accent)"/>
      <circle cx="100" cy="40" r="7" fill="var(--accent)"/>
    </svg>
    <div style="text-align:center;font-size:19px;font-weight:700;margin-bottom:4px">С чего начнём?</div>
    <div style="text-align:center;font-size:13px;color:var(--t2);margin-bottom:16px">Кабинет — отдельное место для карточек. Выберите, какой создать первым.</div>
    ${MC_EMPTY_PATHS.map(tile).join('')}
    <button type="button" onclick="mcEmptyInvite()" style="display:block;width:100%;background:none;border:none;color:var(--accent);font-size:14px;padding:12px;cursor:pointer;font-family:inherit">У меня есть приглашение</button>
  </div>`;
}
function mcEmptyCreate(kind) {
  const p = MC_EMPTY_PATHS.find(x => x.kind === kind) || MC_EMPTY_PATHS[0];
  openCreateSpace();
  const sel = document.getElementById('new-space-type');
  if(sel) { sel.value = p.type; sel.dispatchEvent(new Event('change')); }
  const nm = document.getElementById('new-space-name');
  if(nm) nm.placeholder = p.ph;
}
// «У меня есть приглашение»: вставить ссылку из сообщения; приглашения по имени и так появляются в списке сами
function mcEmptyInvite() {
  const div = document.createElement('div');
  div.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px');
  div.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:22px;max-width:380px;width:100%">
    <div style="font-size:16px;font-weight:700;margin-bottom:8px">✉️ Приглашение в кабинет</div>
    <div style="font-size:13px;color:var(--t2);line-height:1.5;margin-bottom:12px">Откройте ссылку, которую вам прислали, или вставьте её сюда. Если вас пригласили по имени, приглашение само появится в этом списке.</div>
    <input id="mc-inv-link" dir="ltr" placeholder="https://…?space=…" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px;color:var(--t1);font-size:14px;font-family:inherit">
    <div id="mc-inv-err" style="font-size:12px;color:var(--red);min-height:16px;margin:6px 0 8px"></div>
    <div style="display:flex;gap:8px">
      <button data-a="x" style="flex:1;background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Отмена</button>
      <button data-a="go" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Открыть</button>
    </div></div>`;
  const inp = div.querySelector('#mc-inv-link'), err = div.querySelector('#mc-inv-err');
  inp.oninput = () => { err.textContent = ''; };
  div.querySelector('[data-a="x"]').onclick = () => div.remove();
  div.querySelector('[data-a="go"]').onclick = () => {
    const v = inp.value.trim();
    let tok = null;
    try { tok = new URL(v).searchParams.get('space'); } catch(e) { const m = v.match(/[?&]space=([^&\s]+)/); tok = m ? m[1] : null; }
    if(!tok) { err.textContent = 'В ссылке нет приглашения. Скопируйте её целиком из сообщения.'; return; }
    location.href = (typeof _SITE_URL !== 'undefined' ? _SITE_URL : location.pathname) + '?space=' + encodeURIComponent(tok);
  };
  document.body.appendChild(div);
  setTimeout(() => inp.focus(), 200);
}


// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 3, группа 0 (30 ноября)
// ═══════════════════════════════════════════
// п. 0.5: моё имя в кабинете (по аккаунту) и пометки «это моё сообщение» для записей чата (новые — в начале)
function mcMyNameIn(spaceId) {
  const s = (spaces||[]).find(x => x.id === spaceId), me = currentUser?.id;
  const m = s && me && ((s.members_auth||[]).find(a => a.user_id === me) || (s.members||[]).find(a => a.user_id === me));
  return String(m?.name || (s && s.owner_id === me ? localStorage.getItem('mc_current_member') : '') || currentUser?.display_name || '').trim().toLowerCase();
}
function mcOwnFlags(entries, spaceId) {
  const me = mcMyNameIn(spaceId);
  return (entries||[]).map(e => !!me && String(e.sessionCreator||'').trim().toLowerCase() === me);
}
// п. 0.5: чат открыт из пуша или всплывающего окна — сначала показываются данные с устройства (без новых сообщений).
// Запоминаем, сколько записей было в открытом чате; когда придут свежие данные с сервера и записей стало больше,
// открытый чат перерисовывается сам и отмечается прочитанным (mc-v478: сравниваем с тем, что показано, а не с тем, что было до синхронизации).
function mcDropChatPopups(cardId) {
  try { document.querySelectorAll('#notice-popups .rem-pop').forEach(p => { if(!p.dataset.keep && p.innerHTML.includes("'" + cardId + "'")) p.remove(); }); } catch(e) {} // окна о закрытии чата (data-keep) не трогаем — этап 5, п. 7.1
}
// чат открыт из пуша: до 16 секунд смотрим, не пришли ли с сервера новые сообщения этого чата; пришли — перерисовываем (и отмечаем прочитанным).
// Не зависит от того, успели ли подключиться обёртки ниже (в APK запуск быстрее, синхронизация могла пройти раньше них).
function mcWatchFreshChat(id) {
  try {
    const c0 = (cards||[]).find(x => x.id === id);
    const sig = c => c ? (c.entries||[]).length + '|' + (c.chatStatus || 'active') : -1; // этап 5, п. 7.1: и статус чата (кнопки «принять/отклонить» после пуша)
    let n = sig(c0), k = 0;
    const t = setInterval(() => {
      if(++k > 40 || window._openViewId !== id || !document.getElementById('view-ov')?.classList.contains('on')) { clearInterval(t); return; }
      const c = (cards||[]).find(x => x.id === id), m = sig(c);
      if(m !== -1 && m !== n) { n = m; if(typeof openView === 'function') openView(id); }
    }, 400);
  } catch(e) {}
}
function mcViewRefreshIfStale() {
  try {
    const v = window._mcViewN, now = window._openViewId;
    if(!v || !now || v.id !== now || !document.getElementById('view-ov')?.classList.contains('on')) return;
    const c = (cards||[]).find(x => x.id === now);
    if(c && ((c.entries||[]).length !== v.n || (c.chatStatus || 'active') !== (v.st || 'active')) && typeof openView === 'function') openView(now); // этап 5, п. 7.1: и смена статуса
  } catch(e) {}
}
(function() {
  let tries = 0;
  (function hook() {
    if(typeof syncFromServer !== 'function' || typeof openView !== 'function') { if(++tries < 40) setTimeout(hook, 500); return; }
    if(!openView._mcv) {
      const ov = openView;
      openView = function(id) {
        const r = ov.apply(this, arguments);
        try { const c = (cards||[]).find(x => x.id === id); window._mcViewN = { id, n: c ? (c.entries||[]).length : 0, st: c ? (c.chatStatus || 'active') : 'active' }; } catch(e) {}
        return r;
      };
      openView._mcv = true;
    }
    if(!syncFromServer._mcv) {
      const orig = syncFromServer;
      syncFromServer = async function() {
        const r = await orig.apply(this, arguments);
        mcViewRefreshIfStale();
        return r;
      };
      syncFromServer._mcv = true;
    }
  })();
  // подключаемся и сразу после загрузки всех файлов (не ждём 0,5 с), чтобы успеть до первой синхронизации
  document.addEventListener('DOMContentLoaded', () => { try { if(!(typeof openView === 'function' && openView._mcv && syncFromServer._mcv)) hook2(); } catch(e) {} });
  function hook2() {
    if(typeof syncFromServer !== 'function' || typeof openView !== 'function') return;
    if(!openView._mcv) { const ov = openView; openView = function(id) { const r = ov.apply(this, arguments); try { const c = (cards||[]).find(x => x.id === id); window._mcViewN = { id, n: c ? (c.entries||[]).length : 0 }; } catch(e) {} return r; }; openView._mcv = true; }
    if(!syncFromServer._mcv) { const orig = syncFromServer; syncFromServer = async function() { const r = await orig.apply(this, arguments); mcViewRefreshIfStale(); return r; }; syncFromServer._mcv = true; }
  }
})();
