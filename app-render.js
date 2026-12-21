// ═══════════════════════════════════════════
//  RENDER
// ═══════════════════════════════════════════
let memberFilterOn = false;
// Короткая подпись расписания напоминания: «пн 09:00», «ежедн. 09:00», «15 числа 09:00»
function remBadge(r) {
  if(!r) return '';
  const DN = ['пн','вт','ср','чт','пт','сб','вс'];
  const t = String(Number.isInteger(r.hour) ? r.hour : 9).padStart(2,'0') + ':00';
  const f = r.freq || 'daily';
  if(f === 'weekly') return `${DN[Number.isInteger(r.days?.[0]) ? r.days[0] : 0]} ${t}`;
  if(f === 'custom') { const d = [...(r.days||[])].sort((a,b)=>a-b).map(i=>DN[i]).filter(Boolean).join(','); return `${d||'—'} ${t}`; }
  if(f === 'monthly') return `${parseInt(r.monthDay,10)||1} числа ${t}`;
  if(f === 'interval') return `каждые ${r.intervalMin||''} мин`;
  return `ежедн. ${t}`;
}
// Кнопка 🔔 в строке вкладок: показывать только карточки с напоминанием
let filterBell = false;
function toggleBellFilter() {
  filterBell = !filterBell;
  document.getElementById('bell-tab')?.classList.toggle('on', filterBell);
  render();
}
function applyMemberFilter(arr) {
  if(filterBell) arr = arr.filter(c => c.reminder?.enabled);
  if(!memberFilterOn) return arr;
  const name = localStorage.getItem('mc_current_member')||'';
  return arr.filter(c => c.assigned_to === name);
}
function render() {
  // Inject pulse animation once
  if(!document.getElementById('dl-pulse-style')) {
    const s = document.createElement('style');
    s.id = 'dl-pulse-style';
    s.textContent = '@keyframes dl-pulse{0%,100%{opacity:1}50%{opacity:.35}} .dl-pulse{animation:dl-pulse 1.8s ease-in-out infinite}';
    document.head.appendChild(s);
  }
  renderCats(); renderMain();
  desktopCalSync();
}
let myTasksMode = 'mine';

function setMyTasksMode(mode){
  myTasksMode = mode;
  const mine = document.getElementById('mt-tab-mine'), all = document.getElementById('mt-tab-all');
  if(mine){ mine.style.background = mode==='mine' ? 'var(--accent)' : 'none'; mine.style.color = mode==='mine' ? '#0f0f0f' : 'var(--t2)'; }
  if(all){ all.style.background = mode==='all' ? 'var(--accent)' : 'none'; all.style.color = mode==='all' ? '#0f0f0f' : 'var(--t2)'; }
  const memberSel = document.getElementById('mt-member-filter');
  if(memberSel) memberSel.style.display = mode==='all' ? 'block' : 'none';
  loadMyTasksData();
}

async function openMyTasksPopup(){
  document.getElementById('my-tasks-ov').classList.add('on');
  const ownsGroup = (spaces||[]).some(s => (s.type==='family'||s.type==='group') && s.owner_id === currentUser?.id);
  const toggle = document.getElementById('my-tasks-toggle');
  if(toggle) toggle.style.display = ownsGroup ? 'block' : 'none';
  myTasksMode = 'mine';
  setMyTasksMode('mine');
}

async function loadMyTasksData(){
  const box = document.getElementById('my-tasks-pop-list');
  box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">Загрузка…</div>';
  const myName = localStorage.getItem('mc_current_member') || currentUser?.display_name || '';
  const famSpaces = myTasksMode === 'all'
    ? (spaces||[]).filter(s => (s.type==='family'||s.type==='group') && s.owner_id === currentUser?.id)
    : (spaces||[]).filter(s => s.type==='family' || s.type==='group');
  let allCards = [];
  try {
    const ids = famSpaces.map(s=>s.id);
    if(ids.length){
      const { data } = await sb.from('cards').select('*').in('space_id', ids);
      allCards = data||[];
    }
  } catch(e) {}
  const tasks = [];
  allCards.forEach(c => {
    (c.entries||[]).forEach(e => {
      if(!e.text) return;
      if(myTasksMode === 'all') {
        if(e.assigned_to === 'all') {
          (e.completions||[]).forEach(comp => {
            if(!comp.done) tasks.push({cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, deadline:e.deadline||'', member:comp.name, spaceId:c.space_id});
          });
        } else if(e.assigned_to && !e.done) {
          tasks.push({cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, deadline:e.deadline||'', member:e.assigned_to, spaceId:c.space_id});
        }
      } else {
        if(e.assigned_to === myName && !e.done) {
          tasks.push({cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, deadline:e.deadline||'', spaceId:c.space_id});
        } else if(e.assigned_to === 'all') {
          const comp = (e.completions||[]).find(x=>x.name===myName);
          if(comp && !comp.done) tasks.push({cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, deadline:e.deadline||'', spaceId:c.space_id});
        }
      }
    });
  });
  if(myTasksMode === 'all') { // этап 7, 3.1: задачи тех, кто вышел из кабинета, не показываем
    const _low = x => String(x||'').trim().toLowerCase();
    for(let i = tasks.length - 1; i >= 0; i--) { const sp = (spaces||[]).find(s=>s.id===tasks[i].spaceId); if(sp && !(sp.members||[]).some(m => _low(m.name) === _low(tasks[i].member))) tasks.splice(i, 1); }
  }
window._myTasksCache = tasks;
  if(myTasksMode === 'all') {
    const memberSel = document.getElementById('mt-member-filter');
    if(memberSel) {
      const names = [...new Set(tasks.map(t=>t.member).filter(Boolean))];
      const prevVal = memberSel.value;
      const _nm = n => { const t = tasks.find(x=>x.member===n); return t && typeof aliasedNameForSpace === 'function' ? aliasedNameForSpace(t.spaceId, n) : n; }; // этап 7, 3.4: «Я» и личные имена
      memberSel.innerHTML = '<option value="">Все участники</option>' + names.map(n=>`<option value="${esc(n)}">${esc(_nm(n))}</option>`).join('');
      memberSel.value = names.includes(prevVal) ? prevVal : '';
    }
  }
  renderMyTasks();
}
function renderMyTasks(){
  const box = document.getElementById('my-tasks-pop-list'); if(!box) return;
  let tasks = window._myTasksCache||[];
  if(myTasksMode === 'all') {
    const filterMember = document.getElementById('mt-member-filter')?.value || '';
    if(filterMember) tasks = tasks.filter(t=>t.member===filterMember);
  }
  if(!tasks.length){ box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">Нет невыполненных задач 🎉</div>'; return; }
  // 21 декабря (7а, 6.1): срок плашкой, просроченные — первыми
  const _td = new Date().toLocaleDateString('sv');
  tasks = [...tasks].sort((a, b) => (a.deadline ? String(a.deadline).slice(0,10) : '9999').localeCompare(b.deadline ? String(b.deadline).slice(0,10) : '9999'));
  const _dl = d => { if(!d) return ''; const k = String(d).slice(0,10), ov = k < _td, txt = (k === _td ? 'сегодня' : k.split('-').reverse().slice(0,2).join('.')); return `<span style="flex:none;font-size:11px;border-radius:8px;padding:2px 8px;white-space:nowrap;background:${ov?'rgba(229,115,107,.18)':'rgba(232,197,106,.14)'};color:${ov?'#f0938b':'var(--accent)'}">${ov ? '🔥 просрочено · ' : '⏰ '}${txt}</span>`; };
  box.innerHTML = tasks.map(t => {
    const spaceName = (spaces.find(s=>s.id===t.spaceId)?.name)||'';
    const memberLine = t.member ? `${(typeof mcAvatar==='function'?mcAvatar({name:t.member,spaceId:t.spaceId,size:16,style:'margin-right:3px'}):'👤 ')}${esc(typeof aliasedNameForSpace==='function'?aliasedNameForSpace(t.spaceId,t.member):t.member)} · ` : '';
    return `<div onclick="goToMyTask('${t.cardId}','${t.entryId}','${t.spaceId}')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:12px 14px;margin-bottom:8px;cursor:pointer">
      <div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1;font-size:14px;color:var(--t1)">${esc(t.entryText)}</div>${_dl(t.deadline)}</div>
      <div style="font-size:12px;color:var(--t3);margin-top:4px">${memberLine}📌 ${esc(t.cardTitle)} · 🗂️ ${esc(spaceName)}</div>
    </div>`;
  }).join('');
}
function closeMyTasksPopup(){ document.getElementById('my-tasks-ov').classList.remove('on'); }
// 🔔 в лобби (ПК): карточки с напоминанием из всех личных кабинетов
async function openLobbyReminders(){
  document.getElementById('rem-ov').classList.add('on');
  const list = document.getElementById('rem-list');
  list.innerHTML = '<div style="text-align:center;color:var(--t3);padding:24px">Загрузка…</div>';
  const ids = (spaces||[]).filter(s=>s.type!=='family'&&s.type!=='group'&&s.status!=='closed').map(s=>s.id);
  let data = [];
  try {
    if(!ids.length) throw 0;
    if(!navigator.onLine) throw 0;
    const r = await sb.from('cards').select('*').in('space_id', ids);
    if(r.error) throw r.error;
    data = r.data||[];
  } catch(e) {
    try { data = (await local.getAll('cards')).filter(c=>ids.includes(c.space_id)); } catch(_) { data = []; }
  }
  try {
    const { data: catData } = await sb.from('categories').select('name,color,space_id').in('space_id', ids);
    window._clCatColors = {};
    (catData||[]).forEach(c => { window._clCatColors[c.space_id + '||' + (c.name||'')] = c.color; });
  } catch(e) {}
  data = data.filter(c=>c.reminder?.enabled && c.status!=='done');
  window._clCache = data;
  if(!data.length){ list.innerHTML = '<div style="text-align:center;color:var(--t3);padding:24px">Нет карточек с напоминанием</div>'; return; }
  const bySpace = {};
  data.forEach(c => { (bySpace[c.space_id] = bySpace[c.space_id]||[]).push(c); });
  list.innerHTML = Object.keys(bySpace).map(sid => {
    const name = (spaces.find(s=>s.id===sid)?.name)||'Кабинет';
    return `<div style="font-size:12px;color:var(--t3);margin:10px 2px 6px">🗂️ ${esc(name)}</div>` + bySpace[sid].map(c => `
      <div onclick="closeLobbyReminders();window._backTo='openLobbyReminders';clOpenCard('${c.id}')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:11px 14px;margin-bottom:7px;cursor:pointer">
        <div style="font-size:14px;color:var(--t1)">🔔 ${esc(c.title||'Без названия')}</div>
        ${c.category?`<div style="font-size:12px;color:var(--t3);margin-top:3px">${esc(c.category)}</div>`:''}
      </div>`).join('');
  }).join('');
}
function closeLobbyReminders(){ document.getElementById('rem-ov').classList.remove('on'); }

// ⭐ «Сейчас важно»: карточки из всех кабинетов, где включён интервал и есть записи со звёздочкой
let _impFilter = 'all';
window._impExp = window._impExp || new Set(); // карточки, где раскрыты все ⭐-записи
async function openImportant(focusId){
  window._impFocus = focusId || null;
  document.getElementById('imp-ov').classList.add('on');
  const list = document.getElementById('imp-list');
  const ids = (spaces||[]).filter(s=>s.type!=='family'&&s.type!=='group'&&s.status!=='closed').map(s=>s.id);
  // 21 декабря (7а, 2.1): сразу показываем то, что уже есть на устройстве, а с сервера тихо обновляем
  let fast = false;
  try { const loc = (await local.getAll('cards')).filter(c=>ids.includes(c.space_id)); if(loc.length) { mcFocusApply(loc); fast = true; } } catch(_) {}
  if(!fast) list.innerHTML = '<div style="text-align:center;color:var(--t3);padding:24px">Загрузка…</div>';
  mcFocusCatColors(ids); // 7а, 2.5: цвета рубрик для карточек, открытых из «Фокуса»
  let data = null;
  try {
    if(!ids.length || !navigator.onLine) throw 0;
    const r = await sb.from('cards').select('*').in('space_id', ids);
    if(r.error) throw r.error;
    data = r.data||[];
  } catch(e) {}
  if(!document.getElementById('imp-ov').classList.contains('on')) return;
  if(data) mcFocusApply(data); else if(!fast) mcFocusApply([]);
}
async function mcFocusCatColors(ids){
  if(!ids.length || !navigator.onLine) return;
  try {
    const { data } = await sb.from('categories').select('name,color,space_id').in('space_id', ids);
    window._clCatColors = window._clCatColors || {};
    (data||[]).forEach(c => { window._clCatColors[c.space_id + '||' + (c.name||'')] = c.color; });
  } catch(_) {}
}
// 7а, 2.8: убрать карточку из фокуса прямо из окна (раньше — только кнопкой в самой карточке)
async function mcFocusOff(id){
  const mem = (cards||[]).find(c=>c.id===id);
  try {
    const { error } = await sb.from('cards').update({ today: false }).eq('id', id);
    if(error) throw error;
    if(mem) mem.today = false;
    try { const l = await local.get('cards', id); if(l) { l.today = false; await local.put('cards', l); } } catch(_) {}
    window._focCards = (window._focCards||[]).filter(c=>c.id!==id);
    renderImportant(); toast('Карточка убрана из фокуса');
  } catch(e) { toast(navigator.onLine ? 'Не получилось убрать из фокуса' : 'Нет связи — попробуйте позже', true); }
}
function mcFocusApply(data){
  // карточки текущего кабинета берём из памяти: там самое свежее
  const mem = new Map((cards||[]).map(c=>[c.id,c]));
  data = data.map(c => mem.get(c.id) || c);
  const hasStar = c => (c.entries||[]).some(e=>e.inTasks && !e.done && e.text);
  window._impCards = data.filter(c => c.status!=='done' && typeof intervalRunActive==='function' && intervalRunActive(c) && hasStar(c));
  // 16 декабря, «⭐ Фокус»: + просроченное, карточки в фокусе (бывшее «На сегодня»), остальные записи со ⭐
  const nowIds = new Set(window._impCards.map(c=>c.id)), td = new Date().toLocaleDateString('sv');
  const live = data.filter(c => c.status!=='done');
  const over = [];
  live.forEach(c => {
    if(c.deadline && String(c.deadline).slice(0,10) < td) over.push({ c, e: null, dl: c.deadline });
    (c.entries||[]).forEach(e => { if(e && !e.done && e.text && e.deadline && String(e.deadline).slice(0,10) < td) over.push({ c, e, dl: e.deadline }); });
  });
  over.sort((a,b) => String(a.dl).localeCompare(String(b.dl)));
  const overE = new Set(over.filter(x=>x.e).map(x=>x.e.id));
  window._focOver = over;
  window._focCards = live.filter(c => c.today && !nowIds.has(c.id));
  window._focStars = [];
  live.forEach(c => { if(nowIds.has(c.id)) return; (c.entries||[]).forEach(e => { if(e && e.inTasks && !e.done && e.text && !overE.has(e.id)) window._focStars.push({ c, e, dl: e.deadline || '' }); }); });
  window._focStars.sort((a,b) => (a.dl||'9999').localeCompare(b.dl||'9999'));
  window._clCache = live;
  if(_impFilter!=='all' && ![...window._impCards, ...window._focCards, ...window._focOver.map(x=>x.c), ...window._focStars.map(x=>x.c)].some(c=>c.space_id===_impFilter)) _impFilter = 'all';
  renderImportant();
}
// ── «⭐ Фокус»: разделы после «⏰ Сейчас» ──
function mcFocusFlt(c) { return _impFilter === 'all' || c.space_id === _impFilter; }
function mcFocusHas() { return (window._focOver||[]).some(x=>mcFocusFlt(x.c)) || (window._focCards||[]).some(mcFocusFlt) || (window._focStars||[]).some(x=>mcFocusFlt(x.c)); }
function mcFocusHtml(nowHtml) {
  const spName = id => { const s = spaces.find(x=>x.id===id); return s ? (s.type==='personal' ? (s.name||'Личный') : s.name) : ''; };
  const plain = t => String(typeof stripTags === 'function' ? stripTags(t||'') : (t||'')).replace(/\s+/g,' ').trim();
  const sec = (t, n) => `<div style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--t3);margin:14px 2px 7px;font-weight:700">${t} · ${n}</div>`;
  const dlTag = (dl, over) => { if(!dl) return ''; const di = typeof mcLbDayInfo === 'function' ? mcLbDayInfo(dl) : { txt: String(dl).slice(5,10) }; return `<span style="flex:none;font-size:11px;border-radius:8px;padding:2px 8px;background:${over?'rgba(229,115,107,.18)':'rgba(232,197,106,.14)'};color:${over?'#f0938b':'var(--accent)'}">${esc(di.txt)}</span>`; };
  // 21 декабря (7а, 2.3): слева значок — 🗂 вся карточка, ⭐ запись со звёздочкой, 📝 запись со сроком; у записи подпись «в «карточке» · кабинет»
  const row = (c, title, sub, dl, over, col, ico, off) => `<div onclick="impOpenCard('${c.id}')" style="display:flex;gap:10px;align-items:center;background:var(--s2);border:1px solid var(--b1);border-left:3px solid ${col};padding:9px 11px;margin-bottom:6px;cursor:pointer"><span style="flex:none;font-size:15px;width:20px;text-align:center">${ico||''}</span><div style="flex:1;min-width:0"><div dir="auto" style="font-size:14px;font-weight:600;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div><div dir="auto" style="font-size:11px;color:var(--t3);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div></div>${dlTag(dl, over)}${off ? `<button onclick="event.stopPropagation();mcFocusOff('${c.id}')" title="Убрать из фокуса" style="flex:none;background:none;border:1px solid var(--b1);color:var(--t3);border-radius:8px;padding:3px 8px;font-size:12px;cursor:pointer">☆ убрать</button>` : ''}</div>`;
  const inCard = c => 'в «' + (c.title||'Без названия') + '» · ' + spName(c.space_id);
  const prog = c => { const en = (c.entries||[]).filter(e=>e&&e.text); return en.length ? ` · ${en.filter(e=>e.done).length} из ${en.length}` : ''; };
  const over = (window._focOver||[]).filter(x=>mcFocusFlt(x.c)), fc = (window._focCards||[]).filter(mcFocusFlt), st = (window._focStars||[]).filter(x=>mcFocusFlt(x.c));
  let h = '';
  if(nowHtml) h += sec('⏰ Сейчас', (window._impCards||[]).filter(mcFocusFlt).length) + nowHtml;
  if(over.length) h += sec('🔥 Просрочено', over.length) + over.map(x => x.e ? row(x.c, plain(x.e.text), inCard(x.c), x.dl, true, '#e5736b', x.e.inTasks ? '⭐' : '📝') : row(x.c, x.c.title||'Без названия', spName(x.c.space_id) + prog(x.c), x.dl, true, '#e5736b', '🗂')).join('');
  if(fc.length) h += sec('🗂 Карточки в фокусе', fc.length) + fc.map(c => row(c, c.title||'Без названия', spName(c.space_id) + prog(c), c.deadline||'', false, 'var(--accent)', '🗂', true)).join('');
  if(st.length) h += sec('⭐ Записи', st.length) + st.map(x => row(x.c, plain(x.e.text), inCard(x.c), x.dl, false, 'var(--accent)', '⭐')).join('');
  return h;
}
function closeImportant(){ document.getElementById('imp-ov').classList.remove('on'); }
function setImpFilter(id){ _impFilter = id; renderImportant(); }
function renderImportant(){
  const list = document.getElementById('imp-list'), chipsEl = document.getElementById('imp-chips');
  const all = window._impCards||[];
  const spName = id => (spaces.find(s=>s.id===id)?.name)||'Кабинет';
  const spIds = [...new Set([...all, ...(window._focCards||[]), ...(window._focOver||[]).map(x=>x.c), ...(window._focStars||[]).map(x=>x.c)].map(c=>c.space_id))];
  chipsEl.innerHTML = spIds.length > 1 ? `<span onclick="setImpFilter('all')" style="cursor:pointer;font-size:12px;padding:3px 11px;border-radius:14px;border:1px solid ${_impFilter==='all'?'var(--accent)':'var(--b1)'};background:${_impFilter==='all'?'var(--accent)':'transparent'};color:${_impFilter==='all'?'#0f0f0f':'var(--t2)'}">Все кабинеты</span>` + spIds.map(id=>`<span onclick="setImpFilter('${id}')" style="cursor:pointer;font-size:12px;padding:3px 11px;border-radius:14px;border:1px solid ${_impFilter===id?'var(--accent)':'var(--b1)'};background:${_impFilter===id?'var(--accent)':'transparent'};color:${_impFilter===id?'#0f0f0f':'var(--t2)'}">${esc(spName(id))}</span>`).join('') : '';
  const shown = all.filter(c => _impFilter==='all' || c.space_id===_impFilter);
  if(!shown.length && !mcFocusHas()){ list.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">В фокусе пусто.<br><span style="font-size:12px">Отметьте запись ⭐ или карточку кнопкой «☆ В фокус»</span></div>'; return; }
  const every = c => { const m = c.reminder?.intervalRun?.everyMin; return m===60 ? 'каждый час' : m ? 'каждые '+m+' мин' : ''; };
  const _nowHtml = shown.map(c => {
    const groups = c.entryGroups||[];
    const gName = e => (groups.find(g=>g.id===e.groupId)?.name)||'';
    const _all = (c.entries||[]).filter(e=>e.inTasks && !e.done && e.text);
    const _exp = window._impExp.has(c.id);
    const rows = _all.map(e => `<div onclick="impOpenCard('${c.id}')" style="display:flex;gap:8px;align-items:flex-start;padding:8px 4px;border-bottom:1px solid rgba(255,255,255,.08);cursor:pointer;font-size:14px"><span style="font-size:13px;margin-top:1px">⭐</span><div style="flex:1" dir="auto">${esc(stripTags(e.text))}${groups.length && gName(e) ? ` <span style="font-size:10px;color:var(--accent);background:rgba(232,197,106,.15);border-radius:8px;padding:1px 7px;white-space:nowrap">${esc(gName(e))}</span>` : ''}</div></div>`).join('');
    const _foc = window._impFocus === c.id;
    return `<div data-cid="${c.id}" style="border:${_foc?'2px':'1px'} solid var(--accent);border-radius:12px;background:rgba(232,197,106,${_foc?'.16':'.07'});margin-bottom:12px;overflow:hidden;${_foc?'box-shadow:0 0 16px rgba(232,197,106,.55)':''}">${_foc?'<div style="font-size:11px;font-weight:700;color:#0f0f0f;background:var(--accent);padding:3px 12px">🔔 Напоминание из уведомления</div>':''}
      <div onclick="impOpenCard('${c.id}')" style="padding:9px 12px;background:rgba(232,197,106,.16);display:flex;justify-content:space-between;align-items:flex-start;gap:8px;cursor:pointer">
        <div style="min-width:0"><div style="font-size:14px;font-weight:700;color:var(--t1)" dir="auto">${esc(c.title||'Без названия')}</div><div style="font-size:11px;color:var(--t2);margin-top:2px">🗂️ ${esc(spName(c.space_id))}${groups.length?' · мультикарточка':''}</div></div>
        <span style="font-size:11px;color:var(--accent);white-space:nowrap">⏱ ${every(c)}</span>
      </div>
      <div style="padding:2px 10px 2px"><div class="imp-rows" data-cid="${c.id}" data-n="${_all.length}" style="overflow:hidden">${rows}</div></div>
      ${_all.length>2 ? `<div class="imp-more" data-cid="${c.id}" style="touch-action:none;text-align:center;font-size:12px;color:var(--accent);padding:7px 0 5px;cursor:pointer;user-select:none;border-top:1px dashed rgba(232,197,106,.3)">${_exp ? '⌃ свернуть' : `⌄ ещё ${_all.length-2} · потяни вниз`}</div>` : ''}
      <div onclick="impOpenCard('${c.id}')" style="font-size:11px;color:var(--t2);padding:6px 12px 9px;text-align:right;cursor:pointer">Открыть карточку ›</div>
    </div>`;
  }).join('');
  list.innerHTML = mcFocusHtml(_nowHtml);
  list.querySelectorAll('.imp-rows').forEach(el => {
    if(+el.dataset.n <= 2) return;
    const kids = el.children; let ch = 0; for(let i=0;i<2;i++) ch += kids[i].offsetHeight;
    el.dataset.ch = ch; el.dataset.fh = el.scrollHeight;
    if(!window._impExp.has(el.dataset.cid)) el.style.maxHeight = ch + 'px';
  });
  if(window._impFocus) setTimeout(()=>{ const el = list.querySelector('[data-cid="'+window._impFocus+'"]'); if(el) el.scrollIntoView({block:'center', behavior:'smooth'}); }, 80);
}
// в «Сейчас важно» показываем по 2 записи; остальные раскручиваются вслед за пальцем (потяни полоску «ещё N» вниз) или тапом
(function(){
  let g = null;
  const label = (id, open) => { const m = document.querySelector('.imp-more[data-cid="'+id+'"]'); const el = document.querySelector('.imp-rows[data-cid="'+id+'"]'); if(!m||!el) return; m.textContent = open ? '⌃ свернуть' : '⌄ ещё ' + (+el.dataset.n - 2) + ' · потяни вниз'; };
  const settle = (id, open) => {
    const el = document.querySelector('.imp-rows[data-cid="'+id+'"]'); if(!el) return;
    el.style.transition = 'max-height .22s ease';
    el.style.maxHeight = (open ? el.dataset.fh : el.dataset.ch) + 'px';
    if(open) window._impExp.add(id); else window._impExp.delete(id);
    label(id, open);
  };
  document.addEventListener('touchstart', e => {
    const m = e.target.closest && e.target.closest('.imp-more');
    if(!m){ g = null; return; }
    const el = document.querySelector('.imp-rows[data-cid="'+m.dataset.cid+'"]'); if(!el) { g = null; return; }
    g = { id: m.dataset.cid, el, y0: e.touches[0].clientY, ch: +el.dataset.ch, fh: +el.dataset.fh, open: window._impExp.has(m.dataset.cid), moved: false };
    g.h0 = g.open ? g.fh : g.ch;
  }, {passive:true});
  document.addEventListener('touchmove', e => {
    if(!g) return;
    const dy = e.touches[0].clientY - g.y0;
    if(Math.abs(dy) > 6) g.moved = true;
    if(!g.moved) return;
    e.preventDefault();
    const h = Math.max(g.ch, Math.min(g.fh, g.h0 + dy));
    g.el.style.transition = 'none';
    g.el.style.maxHeight = h + 'px';
    g.h = h;
  }, {passive:false});
  document.addEventListener('touchend', e => {
    if(!g) return;
    const x = g; g = null;
    window._impTouchedAt = Date.now();
    if(!x.moved) { settle(x.id, !x.open); e.preventDefault(); return; }
    const span = Math.max(1, x.fh - x.ch), frac = ((x.h == null ? x.h0 : x.h) - x.ch) / span;
    settle(x.id, x.open ? frac > 0.7 : frac > 0.3); // отпустил — доезжает до открытого/закрытого
    e.preventDefault();
  }, {passive:false});
  document.addEventListener('click', e => { // мышь на ПК
    const m = e.target.closest && e.target.closest('.imp-more'); if(!m) return;
    if(window._impTouchedAt && Date.now()-window._impTouchedAt < 600) return;
    settle(m.dataset.cid, !window._impExp.has(m.dataset.cid));
  });
})();
// ✅ Чек-лист и 🏁 Готово в лобби: общие окна по всем личным кабинетам
let _chkSel = new Set(), _dnSel = new Set(), _dnOpen = new Set();
async function _lobbyLoad(extra){ // карточки всех личных кабинетов + цвета рубрик
  const ids = (spaces||[]).filter(s=>s.type!=='family'&&s.type!=='group'&&s.status!=='closed').map(s=>s.id);
  let data = [];
  try {
    if(!ids.length || !navigator.onLine) throw 0;
    let q = sb.from('cards').select('*').in('space_id', ids);
    if(extra) q = extra(q);
    const r = await q; if(r.error) throw r.error; data = r.data||[];
  } catch(e) { try { data = (await local.getAll('cards')).filter(c=>ids.includes(c.space_id)); } catch(_) { data = []; } }
  const mem = new Map((cards||[]).map(c=>[c.id,c]));
  data = data.map(c => mem.get(c.id) || c);
  try {
    const { data: cd } = await sb.from('categories').select('name,color,space_id').in('space_id', ids);
    window._clCatColors = {}; (cd||[]).forEach(c => { window._clCatColors[c.space_id+'||'+(c.name||'')] = c.color; });
  } catch(e) {}
  return data;
}
const _spName = id => (spaces.find(s=>s.id===id)?.name)||'Кабинет';
const _chipH = (label, on, fn) => `<button onclick="${fn}" style="flex-shrink:0;background:${on?'rgba(232,197,106,.15)':'var(--s2)'};border:1px solid ${on?'var(--accent)':'var(--b1)'};border-radius:14px;padding:4px 12px;font-size:12px;color:${on?'var(--accent)':'var(--t2)'};cursor:pointer;font-family:inherit;white-space:nowrap">${label}</button>`;
const _colOf = c => (window._clCatColors && window._clCatColors[c.space_id+'||'+(c.category||'')]) || '#666666';

async function openLobbyChecklist(){
  document.getElementById('chk-ov').classList.add('on');
  document.getElementById('chk-list').innerHTML = '<div style="text-align:center;color:var(--t3);padding:24px">Загрузка…</div>';
  const data = await _lobbyLoad();
  window._chkCards = data.filter(c => c.reminder?.enabled && c.status!=='done');
  window._clCache = data;
  renderLobbyChecklist();
}
function closeLobbyChecklist(){ document.getElementById('chk-ov').classList.remove('on'); }
function chkToggleCab(id){ if(id==='all') _chkSel.clear(); else if(_chkSel.has(id)) _chkSel.delete(id); else _chkSel.add(id); renderLobbyChecklist(); }
function renderLobbyChecklist(){
  const all = window._chkCards||[];
  const ids = [...new Set(all.map(c=>c.space_id))];
  _chkSel = new Set([..._chkSel].filter(id=>ids.includes(id)));
  document.getElementById('chk-chips').innerHTML = ids.length>1 ? _chipH('🗂️ Все кабинеты', !_chkSel.size, "chkToggleCab('all')") + ids.map(id=>_chipH(esc(_spName(id))+' · '+all.filter(c=>c.space_id===id).length, _chkSel.has(id), `chkToggleCab('${id}')`)).join('') : '';
  const rem = all.filter(c => !_chkSel.size || _chkSel.has(c.space_id));
  const el = document.getElementById('chk-list');
  if(!rem.length){ el.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">Чек-лист пуст: нет карточек с напоминанием</div>'; return; }
  const PO = {urgent:0, high:1, normal:2};
  rem.sort((a,b) => { const pa = PO[a.priority||'normal'], pb = PO[b.priority||'normal']; if(pa!==pb) return pa-pb; return (a.deadline||'9999').localeCompare(b.deadline||'9999'); });
  const item = card => {
    const col = _colOf(card), dl = deadlineInfo(card.deadline);
    const pB = card.priority==='urgent'?';border-left:4px solid var(--red)':card.priority==='high'?';border-left:4px solid var(--accent)':'';
    return `<div class="cl-item" style="background:${hex2rgba(col,.12)};border-color:${hex2rgba(col,.3)}${pB}" onclick="chkOpenCard('${card.id}')">
      <div class="cl-cb" onclick="event.stopPropagation();chkDone('${card.id}')"></div>
      <div style="flex:1;min-width:0">
        <div class="cl-title" dir="auto" style="color:${col}">${card.priority==='urgent'?'🔥 ':card.priority==='high'?'⚡ ':''}${esc(card.title)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:3px">
          <span style="font-size:11px;opacity:.75;color:${col}">🗂️ ${esc(_spName(card.space_id))}</span>
          ${card.category?`<span style="font-size:11px;opacity:.6">${esc(card.category)}</span>`:''}
          ${dl?`<span class="dl-badge ${dl.cls}${dl.days<=3?' dl-pulse':''}" style="font-size:11px">${dl.text}</span>`:''}
        </div>
      </div>
      <span class="badge" style="color:${col}">${ST_LABELS[card.status]||''}</span>
    </div>`;
  };
  const pr = rem.filter(c=>c.priority==='urgent'||c.priority==='high'), nm = rem.filter(c=>!(c.priority==='urgent'||c.priority==='high'));
  el.innerHTML = (pr.length ? `<div class="date-lbl" style="color:var(--red)">🔥 Срочные и важные</div>${pr.map(item).join('')}${nm.length?'<div style="height:1px;background:var(--b1);margin:4px 0 8px"></div>':''}` : '') + nm.map(item).join('');
}
async function chkDone(id){
  const card = (window._chkCards||[]).find(c=>c.id===id); if(!card) return;
  const old = card.status; card.status = 'done';
  card.history = [...(card.history||[]), {date:nowStr(), text:`Статус: ${ST_LABELS[old]} → ${ST_LABELS.done}`, type:'status'}];
  window._chkCards = window._chkCards.filter(c=>c.id!==id);
  const inMem = (cards||[]).find(c=>c.id===id); if(inMem){ inMem.status='done'; inMem.history=card.history; }
  renderLobbyChecklist();
  try { await dbUpdate(card); } catch(e) { toast('Ошибка', true); }
}
function chkOpenCard(id){ closeLobbyChecklist(); window._backTo = 'openLobbyChecklist'; clOpenCard(id); }

async function openLobbyDone(){
  document.getElementById('dn-ov').classList.add('on');
  document.getElementById('dn-list').innerHTML = '<div style="text-align:center;color:var(--t3);padding:24px">Загрузка…</div>';
  const data = await _lobbyLoad(q => q.eq('status','done'));
  window._dnCards = data.filter(c => c.status==='done');
  window._clCache = window._dnCards;
  renderLobbyDone();
}
function closeLobbyDone(){ document.getElementById('dn-ov').classList.remove('on'); }
function dnToggleCab(id){ if(id==='all') _dnSel.clear(); else if(_dnSel.has(id)) _dnSel.delete(id); else _dnSel.add(id); renderLobbyDone(); }
function dnToggleMore(id){ if(_dnOpen.has(id)) _dnOpen.delete(id); else _dnOpen.add(id); renderLobbyDone(); }
function renderLobbyDone(){ // хранилище по всем личным кабинетам (как «Выполненные» в кабинете)
  const all = window._dnCards||[];
  const ids = [...new Set(all.map(c=>c.space_id))];
  _dnSel = new Set([..._dnSel].filter(id=>ids.includes(id)));
  document.getElementById('dn-chips').innerHTML = ids.length>1 ? _chipH('🗂️ Все кабинеты · '+all.length, !_dnSel.size, "dnToggleCab('all')") + ids.map(id=>_chipH(esc(_spName(id))+' · '+all.filter(c=>c.space_id===id).length, _dnSel.has(id), `dnToggleCab('${id}')`)).join('') : '';
  const el = document.getElementById('dn-list');
  if(!all.length){ el.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">Пока нет выполненных карточек</div>'; return; }
  const v = dnView();
  const sb2 = (k, t) => `<button type="button" onclick="dnSetView('${k}')" style="flex:1;padding:7px 6px;font-size:12.5px;cursor:pointer;font-family:inherit;border:1px solid ${v===k?'var(--accent)':'var(--b1)'};background:${v===k?'var(--accent)':'var(--s2)'};color:${v===k?'#0f0f0f':'var(--t2)'};font-weight:${v===k?700:400};border-radius:${k==='date'?'9px 0 0 9px':'0 9px 9px 0'}">${t}</button>`;
  const eb = 'background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:9px;padding:7px 10px;font-size:12.5px;cursor:pointer;font-family:inherit;white-space:nowrap';
  el.innerHTML = `<div style="display:flex;gap:6px;align-items:center;margin-bottom:10px"><div style="display:flex;flex:1;min-width:0">${sb2('date','📅 По датам')}${sb2('cab','🗂️ Кабинеты')}</div><button onclick="dnxOpen('zip')" title="Выгрузить в ZIP" style="${eb}">📦 ZIP</button><button onclick="dnxOpen('word')" title="Выгрузить в Word" style="${eb}">📄 Word</button></div>` + dnControls('l', dnAll('l'));
  dnPaint('l');
}
function dnOpenCard(id){ closeLobbyDone(); window._backTo = 'openLobbyDone'; clOpenCard(id); }
// ═══ 🖨 Список на печать: дела из всех личных кабинетов → PDF (через печать) или Word ═══
const PR_K = [['today', '⭐ В фокусе и просрочено'], ['dl', '⏰ Срок сегодня и просрочено'], ['rem', '🔔 С напоминанием'], ['star', '🌟 Записи со звёздочкой ⭐'], ['flag', '🚩 Отмеченные записи'], ['week', '📅 Сроки на 7 дней вперёд']];
const PR = { cats: new Set(['today', 'dl', 'flag']), cabs: new Set(), lay: 'cab', box: true, ents: true, data: [] };
try { const s = JSON.parse(localStorage.getItem('mc_pr') || 'null'); if(s) { PR.cats = new Set(s.cats || []); PR.lay = s.lay || 'cab'; PR.box = s.box !== false; PR.ents = s.ents !== false; } } catch(e) {}
function prSave() { try { localStorage.setItem('mc_pr', JSON.stringify({ cats: [...PR.cats], lay: PR.lay, box: PR.box, ents: PR.ents })); } catch(e) {} }
function prPlain(h) { const d = document.createElement('div'); d.innerHTML = (typeof sanitizeRich === 'function') ? sanitizeRich(h || '') : String(h || ''); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
function prEText(e) { return prPlain(e.text || e.sessionNote || ''); }
function prItems(k, list) { // пункты одной группы: {kind:'c'|'e', c, e, text, date, done, sub}
  const out = [], open = c => c.status !== 'done' && !(Array.isArray(c.chatParticipants) && c.chatParticipants.length);
  const openEnts = c => (c.entries || []).filter(e => e && !e.done && prEText(e));
  const card = c => ({ kind: 'c', c, text: c.title || 'Без названия', date: sfNearDl(c), done: false, sub: openEnts(c).map(prEText) });
  const ent = (c, e) => ({ kind: 'e', c, e, text: prEText(e), date: e.deadline ? String(e.deadline).slice(0, 10) : null, done: !!e.done, sub: [] });
  list.forEach(c => {
    if(!open(c) && k !== 'flag') return;
    if(k === 'today') { const d = sfNearDl(c); if(c.today || (d && sfDays(d) < 0)) out.push(card(c)); }
    else if(k === 'rem') { if(c.reminder && c.reminder.enabled) out.push(card(c)); }
    else if(k === 'star') (c.entries || []).forEach(e => { if(e && e.inTasks && !e.done && prEText(e)) out.push(ent(c, e)); });
    else if(k === 'flag') { if(Array.isArray(c.chatParticipants) && c.chatParticipants.length) return; (c.entries || []).forEach(e => { if(e && e.flag && prEText(e)) out.push(ent(c, e)); }); }
    else if(k === 'dl' || k === 'week') {
      const ok = d => { if(!d) return false; const n = sfDays(d); return k === 'dl' ? n <= 0 : n >= 1 && n <= 7; };
      const es = (c.entries || []).filter(e => e && !e.done && e.deadline && prEText(e));
      es.forEach(e => { if(ok(e.deadline)) out.push(ent(c, e)); });
      if(!es.length && ok(c.deadline)) out.push(card(c)); // срок у самой карточки (у записей сроков нет)
    }
  });
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || String(a.text).localeCompare(String(b.text), 'ru'));
}
function prCards() { return PR.data.filter(c => !PR.cabs.size || PR.cabs.has(c.space_id)); }
function prSections() { // [{name, items}]
  const list = prCards();
  if(PR.lay === 'one') { // одним списком: без повторов, у пункта значки групп
    const map = new Map();
    PR_K.filter(k => PR.cats.has(k[0])).forEach(k => prItems(k[0], list).forEach(it => {
      const key = it.kind + ':' + it.c.id + ':' + (it.e ? it.e.id : '');
      if(!map.has(key)) map.set(key, Object.assign({ tags: [] }, it));
      map.get(key).tags.push(k[1].split(' ')[0]);
    }));
    return [{ name: '', items: [...map.values()].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')) }];
  }
  return PR_K.filter(k => PR.cats.has(k[0])).map(k => ({ name: k[1], items: prItems(k[0], list) })).filter(s => s.items.length);
}
async function openPrintList() {
  let ov = document.getElementById('pr-ov'); if(ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'pr-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;font-family:inherit'); // строкой: так её находит общий «назад»
  ov.onclick = e => { if(e.target === ov) ov.remove(); };
  ov.innerHTML = '<div style="background:var(--s1);color:var(--t1);border:1px solid var(--b1);border-radius:14px;padding:30px;font-size:14px">Загрузка…</div>';
  document.body.appendChild(ov);
  PR.data = await _lobbyLoad();
  const ids = new Set(PR.data.map(c => c.space_id));
  PR.cabs = new Set([...PR.cabs].filter(id => ids.has(id)));
  prPaint();
}
function prSet(f, v) { PR[f] = v; prSave(); prPaint(); }
function prCat(k) { PR.cats.has(k) ? PR.cats.delete(k) : PR.cats.add(k); prSave(); prPaint(); }
function prCab(id) { if(id === 'all') PR.cabs.clear(); else PR.cabs.has(id) ? PR.cabs.delete(id) : PR.cabs.add(id); prPaint(); }
function prPaint() {
  const ov = document.getElementById('pr-ov'); if(!ov) return;
  const list = prCards(), secs = prSections(), n = secs.reduce((s, x) => s + x.items.length, 0);
  const ids = [...new Set(PR.data.map(c => c.space_id))].sort((a, b) => _spName(a).localeCompare(_spName(b), 'ru'));
  const lb = t => `<div style="font-size:11px;color:var(--t3);text-transform:uppercase;letter-spacing:.05em;margin:12px 0 6px">${t}</div>`;
  const row = (on, label, cnt, fn) => `<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;margin-bottom:5px;border-radius:9px;border:1px solid ${on ? 'var(--accent)' : 'var(--b1)'};background:${on ? 'rgba(232,197,106,.08)' : 'transparent'};cursor:pointer;font-size:13.5px"><input type="checkbox" ${on ? 'checked' : ''} onchange="${fn}" style="accent-color:var(--accent)">${label}${cnt != null ? `<span style="margin-left:auto;color:var(--t3);font-size:12px">${cnt}</span>` : ''}</label>`;
  const lays = [['cab', 'По кабинетам'], ['date', 'По сроку'], ['one', 'Одним списком']];
  const btn = 'border-radius:8px;padding:9px 14px;font-size:14px;cursor:pointer;font-family:inherit';
  ov.innerHTML = `<div style="background:var(--s1);color:var(--t1);border:1px solid var(--b1);border-radius:14px;width:min(460px,100%);max-height:92vh;display:flex;flex-direction:column;box-sizing:border-box">
    <div style="padding:16px 18px 6px;font-size:17px;font-weight:700">🖨 Список на печать</div>
    <div style="overflow:auto;min-height:0;padding:0 18px 4px">
      ${lb('Что включить')}${PR_K.map(k => row(PR.cats.has(k[0]), k[1], prItems(k[0], list).length, `prCat('${k[0]}')`)).join('')}
      ${ids.length > 1 ? lb('Кабинеты') + `<div style="display:flex;flex-wrap:wrap;gap:6px">${_chipH('🗂️ Все', !PR.cabs.size, "prCab('all')")}${ids.map(id => _chipH(esc(_spName(id)), PR.cabs.has(id), `prCab('${id}')`)).join('')}</div>` : ''}
      ${lb('Как разложить')}<div style="display:flex;flex-wrap:wrap;gap:6px">${lays.map(l => _chipH(l[1], PR.lay === l[0], `prSet('lay','${l[0]}')`)).join('')}</div>
      <div style="height:8px"></div>
      ${row(PR.box, 'Квадратик ☐ для отметки ручкой', null, 'prSet(\'box\',this.checked)')}
      ${row(PR.ents, 'Записи внутри карточки', null, 'prSet(\'ents\',this.checked)')}
    </div>
    <div style="padding:12px 18px 16px;display:flex;gap:8px;align-items:center;border-top:1px solid var(--b1)">
      <span style="flex:1;font-size:13px;color:${n ? 'var(--accent)' : 'var(--t3)'}">Пунктов: ${n}</span>
      <button onclick="document.getElementById('pr-ov').remove()" style="${btn};background:var(--s2);color:var(--t1);border:1px solid var(--b1)">Отмена</button>
      <button onclick="prWord()" ${n ? '' : 'disabled'} style="${btn};background:var(--s2);color:var(--t1);border:1px solid var(--b1);opacity:${n ? 1 : .4}">📄 Word</button>
      <button onclick="prPrint()" ${n ? '' : 'disabled'} style="${btn};background:var(--accent);color:#0f0f0f;border:none;font-weight:700;opacity:${n ? 1 : .4}">🖨 PDF</button>
    </div></div>`;
}
function prMeta(it, withCab) { return [it.kind === 'e' ? it.c.title || 'Без названия' : '', withCab ? _spName(it.c.space_id) : '', it.c.category || ''].filter(Boolean).join(' · '); }
function prDate(d) { if(!d) return ''; const n = sfDays(d); return (n < 0 ? 'просрочено · ' : n === 0 ? 'сегодня · ' : '') + d.slice(8, 10) + '.' + d.slice(5, 7); }
function prGroupsOf(sec) { // внутри раздела: по кабинетам или подряд
  if(PR.lay !== 'cab') return [{ name: '', items: sec.items }];
  const by = new Map(); sec.items.forEach(it => { if(!by.has(it.c.space_id)) by.set(it.c.space_id, []); by.get(it.c.space_id).push(it); });
  return [...by.keys()].sort((a, b) => _spName(a).localeCompare(_spName(b), 'ru')).map(id => ({ name: _spName(id), items: by.get(id) }));
}
function prHtml() {
  const secs = prSections(), d = new Date(), wd = ['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'][d.getDay()];
  const X = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const box = done => PR.box ? `<span class="bx">${done ? '✓' : ''}</span>` : '';
  let h = '';
  secs.forEach(s => {
    if(s.name) h += `<h2>${X(s.name)} <small>${s.items.length}</small></h2>`;
    prGroupsOf(s).forEach(g => {
      if(g.name) h += `<h3>🗂️ ${X(g.name)}</h3>`;
      g.items.forEach(it => {
        const dt = prDate(it.date), late = it.date && sfDays(it.date) < 0;
        h += `<div class="it">${box(it.done)}<div class="tx"><div class="t" dir="auto">${it.kind === 'c' ? '<b>' + X(it.text) + '</b>' : X(it.text)}${it.tags ? ' <span class="tg">' + it.tags.join(' ') + '</span>' : ''}</div><div class="m" dir="auto">${X(prMeta(it, PR.lay !== 'cab'))}</div>` +
          (PR.ents && it.sub && it.sub.length ? it.sub.map(t => `<div class="sb">${PR.box ? '<span class="bx s"></span>' : '• '}<span dir="auto">${X(t)}</span></div>`).join('') : '') +
          `</div>${dt ? `<div class="d${late ? ' late' : ''}">${X(dt)}</div>` : ''}</div>`;
      });
    });
  });
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Список дел ${d.toLocaleDateString('ru')}</title><style>
    @page{size:A4;margin:14mm 14mm 16mm}*{box-sizing:border-box}body{font-family:Arial,'Segoe UI',sans-serif;color:#222;font-size:11.5pt;margin:0}
    .hd{display:flex;align-items:baseline;border-bottom:2px solid #B8892B;padding-bottom:5px;margin-bottom:6px}.hd b{font-size:16pt}.hd span{margin-left:auto;color:#888;font-size:10pt}
    h2{font-size:12.5pt;color:#8A6A1F;background:#F6EFD9;border-left:4px solid #B8892B;padding:4px 8px;margin:14px 0 6px;break-after:avoid}h2 small{color:#a08850;font-weight:400;font-size:9.5pt}
    h3{font-size:10.5pt;color:#555;margin:9px 0 4px;break-after:avoid}
    .it{display:flex;gap:8px;align-items:flex-start;padding:5px 0;border-bottom:1px solid #eee;break-inside:avoid}.tx{flex:1;min-width:0}.m{color:#888;font-size:9pt;margin-top:1px}
    .bx{width:12px;height:12px;border:1.5px solid #444;display:inline-flex;align-items:center;justify-content:center;font-size:9pt;flex-shrink:0;margin-top:3px}.bx.s{width:10px;height:10px;margin:0 6px 0 0;vertical-align:-1px}
    .sb{font-size:10pt;color:#333;margin:3px 0 0 6px}.d{color:#666;font-size:9.5pt;white-space:nowrap}.d.late{color:#c0392b;font-weight:700}.tg{font-size:9pt}
    .ft{margin-top:14px;color:#aaa;font-size:8.5pt;border-top:1px solid #ddd;padding-top:4px}
  </style></head><body><div class="hd"><b>Список дел</b><span>${d.toLocaleDateString('ru')} · ${wd}</span></div>${h || '<p>Пусто</p>'}<div class="ft">Мои карточки · ${secs.reduce((s, x) => s + x.items.length, 0)} пунктов</div></body></html>`;
}
function prPrint() {
  if(typeof window.isNativeApp === 'function' && window.isNativeApp()) { // в APK печать страницы пока не работает: нужен плагин при пересборке
    toast('В приложении на телефоне печать появится после обновления APK. Сейчас сохраните список в Word', true); return;
  }
  const f = document.createElement('iframe');
  f.setAttribute('style', 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden');
  document.body.appendChild(f);
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch(e) { toast('Не удалось открыть печать', true); } setTimeout(() => f.remove(), 60000); };
  f.srcdoc = prHtml();
}
function prWord() {
  if(typeof mcExportCardWord !== 'function') { toast('Модуль Word не загрузился. Обновите страницу', true); return; }
  const X = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const groups = [], entries = []; let i = 0;
  prSections().forEach((s, si) => prGroupsOf(s).forEach((g, gi) => {
    const gid = 'pr' + si + '_' + gi, nm = [s.name, g.name].filter(Boolean).join(' · ');
    if(nm) groups.push({ id: gid, name: nm });
    g.items.forEach(it => {
      const dt = prDate(it.date), meta = prMeta(it, PR.lay !== 'cab');
      let t = (it.kind === 'c' ? '<b>' + X(it.text) + '</b>' : X(it.text)) + (it.tags ? ' ' + it.tags.join(' ') : '') + (meta || dt ? '<br><i>' + X([meta, dt].filter(Boolean).join(' · ')) + '</i>' : '');
      if(PR.ents && it.sub && it.sub.length) t += it.sub.map(x => '<br>☐ ' + X(x)).join('');
      entries.push({ id: 'pr' + String(++i).padStart(5, '0'), text: t, done: it.done, groupId: nm ? gid : undefined });
    });
  }));
  const d = new Date().toLocaleDateString('ru');
  document.getElementById('pr-ov')?.remove();
  mcExportCardWord(null, { id: 'pr-' + Date.now(), title: 'Список дел · ' + d, entries, entryGroups: groups, attachments: [], status: 'new', noProgress: true });
}
function impOpenCard(id){
  closeImportant();
  window._backTo = 'openImportant'; // из карточки вернёмся в это окно
  clOpenCard(id);
}
async function goToMyTask(cardId, entryId, spaceId){
  closeMyTasksPopup();
  if(spaceId !== currentSpaceId){
    setCurrentSpace(spaceId, true);
    // ждём, пока карточка появится в списке (до ~12 с); если за 2 с не пришла — подтягиваем её с сервера напрямую
    for(let i = 0; i < 100; i++){
      if(currentSpaceId !== spaceId) return;
      if((cards||[]).some(c => c.id === cardId)){ highlightTask(cardId, entryId); return; }
      if(i === 16){
        try {
          const { data } = await sb.from('cards').select('*').eq('id', cardId).maybeSingle();
          if(data && currentSpaceId === spaceId && !(cards||[]).some(c => c.id === cardId)) cards.unshift(data);
        } catch(e) {}
      }
      await new Promise(r => setTimeout(r, 120));
    }
  } else {
    highlightTask(cardId, entryId);
  }
}
function highlightTask(cardId, entryId){
  openView(cardId);
  if(!entryId) return;
  let tries = 0, firstSeen = 0;
  const paint = (el, on) => {
    el.style.transition = 'background .3s, outline-color .3s';
    el.style.background = on ? 'rgba(255,214,64,.75)' : '';
    el.style.outline = on ? '2px solid #e8c56a' : '';
    el.style.outlineOffset = on ? '2px' : '';
    el.style.borderRadius = on ? '6px' : '';
  };
  const timer = setInterval(() => {
    tries++;
    const el = document.querySelector(`[data-entryid="${entryId}"]`);
    if(el){
      if(!firstSeen){ firstSeen = Date.now(); el.scrollIntoView({behavior:'smooth', block:'center'}); }
      if(Date.now() - firstSeen > 3000){ paint(el, false); clearInterval(timer); return; }
      paint(el, true);
    }
    if(tries > 40) clearInterval(timer);
  }, 150);
}
function toggleDesktopCalendar(){
  document.body.classList.remove('calc-on');
  document.body.classList.toggle('cal-on');
  if(document.body.classList.contains('cal-on') && typeof desktopCalSync === 'function') desktopCalSync();
}
function renderLobbyPanelB() { // 16 декабря: один выбор для всех — «Все кабинеты», где я глава, где я участник
  const grp = s => (s.type==='family'||s.type==='group') && s.status!=='closed';
  const ownedGroups = (spaces||[]).filter(s => grp(s) && s.owner_id === currentUser?.id);
  const memberGroups = (spaces||[]).filter(s => grp(s) && s.owner_id !== currentUser?.id);
  const sel = document.getElementById('lobby-group-select');
  if(!sel || (!ownedGroups.length && !memberGroups.length)) return;
  const prevVal = sel.value;
  const all = ownedGroups.length + memberGroups.length > 1 || memberGroups.length;
  const opt = g => `<option value="${g.id}">${esc(g.name)}</option>`;
  sel.innerHTML = (all ? '<option value="*">Все кабинеты</option>' : '')
    + (ownedGroups.length ? (memberGroups.length ? '<optgroup label="Я глава">' + ownedGroups.map(opt).join('') + '</optgroup>' : ownedGroups.map(opt).join('')) : '')
    + (memberGroups.length ? '<optgroup label="Я участник">' + memberGroups.map(opt).join('') + '</optgroup>' : '');
  const vals = [...sel.options].map(o => o.value);
  sel.value = vals.includes(prevVal) ? prevVal : (ownedGroups[0]?.id || '*');
  loadLobbyGroupTasks(sel.value);
}
let lobbyGroupTasksCache = [];
async function loadLobbyGroupTasks(spaceId) {
  const box = document.getElementById('lobby-tasks-list');
  if(!box) return;
  // «Все кабинеты» или кабинет, где я участник, — только мои задачи, выбор участника не нужен
  const _sp = (spaces||[]).find(s => s.id === spaceId), _ms = document.getElementById('lobby-member-filter');
  if(spaceId === '*') { // 16 декабря: «Все кабинеты» — в своих кабинетах задачи всех участников, в чужих — только мои
    if(_ms) _ms.style.display = 'none';
    box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:20px">Загрузка…</div>';
    return loadLobbyAllCabinetsTasks(box);
  }
  if(_sp && _sp.owner_id !== currentUser?.id) {
    if(_ms) _ms.style.display = 'none';
    box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:20px">Загрузка…</div>';
    return loadMyAssignedTasks([spaceId], box);
  }
  if(_ms) _ms.style.display = '';
  if(typeof subscribeOwnerPresence === 'function') subscribeOwnerPresence(spaceId);
  box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:20px">Загрузка…</div>';
  const { data } = await sb.from('cards').select('*').eq('space_id', spaceId);
  const tasks = [];
  (data||[]).forEach(c => {
    (c.entries||[]).forEach(e => {
      if(!e.text) return;
      if(e.assigned_to === 'all') {
        (e.completions||[]).forEach(comp => {
          if(!comp.done) tasks.push({cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, member:comp.name, deadline:e.deadline, spaceId});
        });
      } else if(e.assigned_to && !e.done) {
        tasks.push({cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, member:e.assigned_to, deadline:e.deadline, spaceId});
      }
    });
  });
  const space = spaces.find(s=>s.id===spaceId);
  const members = (space?.members||[]).map(m=>m.name);
  const _low = x => String(x||'').trim().toLowerCase(), _mem = new Set(members.map(_low));
  lobbyGroupTasksCache = tasks.filter(t => _mem.has(_low(t.member))); // этап 7, 3.1: задачи тех, кто вышел из кабинета, не показываем
  const memberSel = document.getElementById('lobby-member-filter');
  if(memberSel) {
    const prev = memberSel.dataset.sp === spaceId ? memberSel.value : ''; // этап 7, 3.9: выбор участника не сбрасывается после возврата в лобби
    const _nm = n => typeof aliasedNameForSpace === 'function' ? aliasedNameForSpace(spaceId, n) : n;
    memberSel.innerHTML = '<option value="">Все участники</option>' + members.map(m=>`<option value="${esc(m)}">${esc(_nm(m))}</option>`).join('');
    memberSel.value = members.includes(prev) ? prev : '';
    memberSel.dataset.sp = spaceId;
  }
  renderLobbyTasksList();
}
async function loadLobbyAllCabinetsTasks(box) {
  const live = (spaces||[]).filter(s => (s.type==='family'||s.type==='group') && s.status!=='closed');
  if(!live.length) { lobbyGroupTasksCache = []; return renderLobbyTasksList(); }
  const _low = x => String(x||'').trim().toLowerCase();
  const myName = _low(localStorage.getItem('mc_current_member') || currentUser?.display_name || '');
  let data = [];
  try {
    const r = await sb.from('cards').select('*').in('space_id', live.map(s => s.id));
    if(r.error) throw r.error;
    data = r.data || [];
  } catch(e) { box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:20px">Ошибка загрузки</div>'; return; }
  if(document.getElementById('lobby-group-select')?.value !== '*') return; // пока грузилось, выбрали другой кабинет
  const tasks = [];
  data.forEach(c => {
    const sp = live.find(s => s.id === c.space_id); if(!sp) return;
    const own = sp.owner_id === currentUser?.id;
    const mem = new Set((sp.members||[]).map(m => _low(m.name)));
    const add = (e, who) => {
      if(own ? !mem.has(_low(who)) : _low(who) !== myName) return; // в своих — все нынешние участники, в чужих — только я
      tasks.push({ cardId:c.id, cardTitle:c.title, entryId:e.id, entryText:e.text, member:who, deadline:e.deadline, spaceId:sp.id, spaceName:sp.name });
    };
    (c.entries||[]).forEach(e => {
      if(!e.text) return;
      if(e.assigned_to === 'all') (e.completions||[]).forEach(comp => { if(!comp.done) add(e, comp.name); });
      else if(e.assigned_to && !e.done) add(e, e.assigned_to);
    });
  });
  lobbyGroupTasksCache = tasks;
  renderLobbyTasksList();
}
function renderLobbyTasksList(){
  const box = document.getElementById('lobby-tasks-list');
  if(!box) return;
  const filterMember = document.getElementById('lobby-group-select')?.value === '*' ? '' : (document.getElementById('lobby-member-filter')?.value || ''); // при «Все кабинеты» выбор участника скрыт и не действует
  const list = filterMember ? lobbyGroupTasksCache.filter(t=>t.member===filterMember) : lobbyGroupTasksCache;
  if(typeof mcLbPc === 'function' && mcLbPc()) { // ПК (15 декабря): одна задача — одна строка, исполнители кружками
    const map = new Map();
    list.forEach(t => {
      const k = t.cardId + '|' + t.entryId;
      if(!map.has(k)) map.set(k, { text: t.entryText, sub: t.cardTitle + (t.spaceName ? ' · ' + t.spaceName : ''), deadline: t.deadline || '', names: [], go: `goToMyTask('${t.cardId}','${t.entryId}','${t.spaceId}')` });
      const nm = typeof aliasedNameForSpace === 'function' ? aliasedNameForSpace(t.spaceId, t.member) : t.member;
      if(!map.get(k).names.includes(nm)) { map.get(k).names.push(nm); (map.get(k).people = map.get(k).people || []).push({ name: t.member, label: nm, spaceId: t.spaceId }); }
    });
    const rows = [...map.values()].sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    mcLbSet('chat', rows, box);
    return;
  }
  if(!list.length){ box.innerHTML = '<div style="text-align:center;color:var(--t3);padding:20px">Нет невыполненных задач 🎉</div>'; return; }
  box.innerHTML = list.map(t => `
    <div onclick="goToMyTask('${t.cardId}','${t.entryId}','${t.spaceId}')" style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 12px;margin-bottom:8px;cursor:pointer">
      <div style="font-size:13px;color:var(--t1)">${esc(t.entryText)}</div>
      <div style="font-size:11px;color:var(--t3);margin-top:4px;display:flex;align-items:center;gap:4px;flex-wrap:wrap">${(typeof mcAvatar==='function'?mcAvatar({name:t.member,spaceId:t.spaceId,size:16}):'👤')} ${esc(typeof aliasedNameForSpace==='function'?aliasedNameForSpace(t.spaceId,t.member):t.member)} · 📌 ${esc(t.cardTitle)}${t.spaceName?` · ${esc(t.spaceName)}`:''}${t.deadline?` · ⏰ ${esc(t.deadline)}`:''}</div>
    </div>
  `).join('');
}
function openPinStrip(){ document.getElementById('pin-strip-ov').classList.add('on'); document.getElementById('pin-tab')?.classList.add('shifted'); }
function closePinStrip(){ document.getElementById('pin-strip-ov').classList.remove('on'); document.getElementById('pin-tab')?.classList.remove('shifted'); if(typeof pinStripSetWidth === 'function') pinStripSetWidth(0); closePinPopup(); }
function togglePinStrip(){ const s=document.getElementById('pin-strip-ov'); if(s.classList.contains('on')) closePinStrip(); else { s.classList.add('on'); document.getElementById('pin-tab')?.classList.add('shifted'); } }
// Полоска «Закреплённые»: когда кнопки не помещаются в одну колонку, язычок можно тянуть вправо — полоска идёт за пальцем;
// отпустили дальше середины — раскрывается на всю ширину (те же кнопки сеткой), иначе возвращается к одной колонке. Обратно — тянуть влево.
const PIN_COL = 64, PIN_TAB = 14;
function pinStripFull(){ const st = document.getElementById('pin-strip'); return !!st && (st.classList.contains('wide') || st.scrollHeight > st.clientHeight + 2); }
function pinStripSetWidth(w, drag){ // w: 0 — сброс к обычной колонке, иначе ширина в пикселях
  const st = document.getElementById('pin-strip'), tab = document.getElementById('pin-tab');
  if(!st || !tab) return;
  st.classList.toggle('dragging', !!drag); tab.classList.toggle('dragging', !!drag);
  if(!w){ st.style.width = ''; st.classList.remove('wide'); tab.style.transform = ''; return; }
  st.style.width = w + 'px';
  st.classList.toggle('wide', w > PIN_COL + 20);
  tab.style.transform = 'translate(' + (w - PIN_TAB) + 'px,-50%) scaleX(-1)';
}
(function pinStripDrag(){
  const tab = document.getElementById('pin-tab');
  if(!tab) return;
  let x0 = null, w0 = 0, moved = false, eatClick = false;
  const maxW = () => { const ov = document.getElementById('pin-strip-ov'); return Math.round((ov ? ov.getBoundingClientRect().width : window.innerWidth) || window.innerWidth); };
  tab.addEventListener('pointerdown', e => {
    if(!document.getElementById('pin-strip-ov')?.classList.contains('on') || !pinStripFull()) return; // только у открытой и заполненной полоски
    x0 = e.clientX; w0 = document.getElementById('pin-strip').getBoundingClientRect().width; moved = false;
    try { tab.setPointerCapture(e.pointerId); } catch(_) {}
  });
  tab.addEventListener('pointermove', e => {
    if(x0 === null) return;
    const dx = e.clientX - x0;
    if(!moved && Math.abs(dx) < 6) return;
    moved = true;
    pinStripSetWidth(Math.max(PIN_COL, Math.min(maxW(), w0 + dx)), true);
  });
  const up = () => {
    if(x0 === null) return;
    x0 = null;
    if(!moved) return; // обычное нажатие — откроет/закроет как раньше
    eatClick = true; setTimeout(() => { eatClick = false; }, 350);
    const w = document.getElementById('pin-strip').getBoundingClientRect().width, W = maxW();
    if(w > W / 2) pinStripSetWidth(W); else pinStripSetWidth(0);
  };
  tab.addEventListener('pointerup', up);
  tab.addEventListener('pointercancel', up);
  tab.addEventListener('click', e => { if(eatClick){ e.stopImmediatePropagation(); e.preventDefault(); eatClick = false; } }, true); // после перетаскивания «щелчок» не закрывает полоску
})();
function closePinPopup(){ document.getElementById('pin-popup-ov').classList.remove('on'); }
async function openPinPopup(){
  document.getElementById('pin-popup-ov').classList.add('on');
  const deck = document.getElementById('pin-deck');
  deck.classList.remove('expanded');
  deck.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">Загрузка…</div>';
  let pinned = [];
  try {
    const ids = spaces.filter(s=>s.type!=='family'&&s.type!=='group').map(s=>s.id);
    const { data } = ids.length ? await sb.from('cards').select('*').in('space_id', ids).eq('pinned', true) : {data:[]};
    pinned = data||[];
 } catch(e) { pinned = (cards||[]).filter(c=>c.pinned && currentSpace?.type!=='family' && currentSpace?.type!=='group'); }
  window._pinnedCache = pinned;
  try {
    const ids = spaces.map(s=>s.id);
    const { data:catData } = await sb.from('categories').select('name,color,space_id').in('space_id', ids);
    window._pinCatColors = {};
    (catData||[]).forEach(c => { window._pinCatColors[c.space_id + '||' + (c.name||'')] = c.color; });
  } catch(e) { window._pinCatColors = {}; }
  renderPinDeck();
  if(typeof mcShareRefresh==='function') mcShareRefresh().then(()=>{ renderPinDeck(); if(typeof mcShareRenderPinSection==='function') mcShareRenderPinSection(); }); // общий доступ: значки 🤝 и раздел «Поделились со мной»
}
function renderPinDeck(){
  const deck = document.getElementById('pin-deck'); if(!deck) return;
  const pinned = window._pinnedCache||[];
  if(!pinned.length){ deck.innerHTML = '<div style="text-align:center;color:var(--t3);padding:30px">Нет закреплённых карточек</div>'; return; }
  const spaceName = id => (spaces.find(s=>s.id===id)?.name)||'';
const expanded = deck.classList.contains('expanded');
  const OFFSET = 13;
  deck.innerHTML = pinned.map((c,i)=>{
    const ents = c.entries||[];
    const doneN = ents.filter(e=>e.done).length;
const col = (window._pinCatColors && window._pinCatColors[c.space_id + '||' + (c.category||'')]) || '#666666';
    const bg = hex2rgba(col, .13), border = hex2rgba(col, .35);
    const pos = expanded ? 'position:relative;margin-bottom:10px' : `position:absolute;left:0;right:0;top:${i*OFFSET}px;z-index:${900-i}`;
    return `<div class="pin-tile" style="${pos};background:linear-gradient(${bg},${bg}),var(--bg);border-color:${border}" onclick="openPinnedCard('${c.id}')">
      <button onclick="unpinFromPopup('${c.id}',event)" title="Открепить" style="position:absolute;top:8px;right:10px;background:none;border:none;color:var(--t3);font-size:14px;cursor:pointer;padding:0;line-height:1">✕</button>
      <div style="font-size:14px;font-weight:700;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:22px">📌 ${esc(c.title)}${typeof mcShareTileBadge==='function'?mcShareTileBadge(c.id):''}</div>
      <div style="font-size:12px;color:var(--t3);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🗂️ ${esc(spaceName(c.space_id))}${c.category?` · <span style="color:${col}">● ${esc(c.category)}</span>`:''}${ents.length?` · записи ${doneN}/${ents.length}`:''}</div>
    </div>`;
  }).join('');
}
async function unpinFromPopup(id, ev){
  if(ev) ev.stopPropagation();
  const inCurrent = (cards||[]).find(c=>c.id===id);
  const card = inCurrent || (window._pinnedCache||[]).find(c=>c.id===id);
  if(!card) return;
  if(typeof mcShareConfirmUnpin==='function' && !(await mcShareConfirmUnpin(id))) return; // открыта другим — предупредить
  card.pinned = false;
  if((card.entries||[]).length>0 && (card.entries||[]).every(e=>e.done)) card.status='done';
  try { await dbUpdate(card); } catch(e) {}
  if(inCurrent) render();
  window._pinnedCache = (window._pinnedCache||[]).filter(c=>c.id!==id);
  renderPinDeck();
}
async function openPinnedCard(id){
  const cached = (window._pinnedCache||[]).find(c=>c.id===id);
  const card = cached || (cards||[]).find(c=>c.id===id);
  if(!card) return;
  const sel = document.getElementById('space-selector');
  const fromLobby = sel && sel.style.display !== 'none';
  const inCurrent = card.space_id === currentSpaceId;
  const sp = spaces.find(s=>s.id===card.space_id);
  const famLike = sp && (sp.type==='family' || sp.type==='group');
  if(inCurrent || !famLike){
    if(fromLobby){ window._pinFromLobby = true; sel.style.display = 'none'; } // из лобби — спрятать, вернём при закрытии
    if(!inCurrent){
      if(!cards.some(c=>c.id===id)){ window._foreignCardId = id; cards.push(card); }
      const col = window._pinCatColors && window._pinCatColors[card.space_id + '||' + (card.category||'')];
      if(card.category && col && !cats.some(k=>k.name===card.category)){ window._foreignCat = card.category; cats.push({name:card.category, color:col}); }
    }
    openView(id);
  } else {
    await setCurrentSpace(card.space_id, true);
    let tries=0;
    (function waitOpen(){ if((cards||[]).some(c=>c.id===id)){ openView(id); return; } if(++tries>25) return; setTimeout(waitOpen,120); })();
  }
}

// ── Жест колоды: веер под палец — карточки живо раздвигаются во время движения, свайп/колёсико вверх — собрать ──
(function initPinDeckGestures(){
  const deck = document.getElementById('pin-deck');
  if(!deck) return;
  const FAN_DIST = 130;        // px движения пальца = полный разворот веера
  const OFFSET_COLLAPSED = 13; // как в renderPinDeck
  const OFFSET_EXPANDED = 62;  // примерный шаг между карточками в развёрнутом виде
  let startY = 0, dragging = false, tiles = [];

  deck.addEventListener('touchstart', e=>{
    startY = e.touches[0].clientY;
    dragging = !deck.classList.contains('expanded');
    tiles = dragging ? Array.from(deck.querySelectorAll('.pin-tile')) : [];
  }, {passive:true});

  deck.addEventListener('touchmove', e=>{
    if(!dragging || !tiles.length) return;
    const dy = e.touches[0].clientY - startY;
    if(dy <= 0) return;
    e.preventDefault();
    const progress = Math.min(dy / FAN_DIST, 1);
    tiles.forEach((t,i)=>{
      t.style.top = (i*OFFSET_COLLAPSED + progress*i*(OFFSET_EXPANDED-OFFSET_COLLAPSED)) + 'px';
      t.style.transform = `rotate(${progress*Math.min(i*1.5,6)}deg)`;
      t.style.pointerEvents = progress > 0.15 ? 'auto' : 'none';
    });
  }, {passive:false});

  deck.addEventListener('touchend', e=>{
    if(dragging){
      const dy = e.changedTouches[0].clientY - startY;
      const progress = Math.min(Math.max(dy,0) / FAN_DIST, 1);
      if(progress > 0.4) deck.classList.add('expanded');
      renderPinDeck();
      dragging = false;
      return;
    }
    const dy = e.changedTouches[0].clientY - startY;
    const expanded = deck.classList.contains('expanded');
    if(expanded && dy < -40 && deck.scrollTop <= 2){ deck.classList.remove('expanded'); renderPinDeck(); e.preventDefault(); }
  }, {passive:false});

  deck.addEventListener('touchcancel', ()=>{ dragging = false; renderPinDeck(); });

  deck.addEventListener('wheel', e=>{
    const expanded = deck.classList.contains('expanded');
    if(!expanded && e.deltaY > 0){ deck.classList.add('expanded'); renderPinDeck(); e.preventDefault(); }
    else if(expanded && e.deltaY < 0 && deck.scrollTop <= 2){ deck.classList.remove('expanded'); renderPinDeck(); e.preventDefault(); }
  }, {passive:false});
})();
let filterNoDeadline = false; // «Без срока» теперь условие умного фильтра (sfS().dl); старое значение mc_no_dl переносится в фильтр
// Сворачиваемые группы в списках карточек (состояние помнится)
function grpOpen(key) { return localStorage.getItem('mc_grp_' + key) !== '1'; }
function toggleGrp(key) { localStorage.setItem('mc_grp_' + key, grpOpen(key) ? '1' : '0'); render(); }
function grpHeader(key, label, n, color) {
  return `<div class="date-lbl" onclick="toggleGrp('${key}')" style="color:${color};cursor:pointer;display:flex;align-items:center;gap:6px;user-select:none"><span style="font-size:11px;width:10px">${grpOpen(key)?'▾':'▸'}</span>${label}<span style="opacity:.6;font-weight:400">(${n})</span></div>`;
}
let filterClosed = false;
// Чат = карточка с непустым списком участников. Решение Натальи 13 декабря: чат не уходит в «Готово», когда отмечены все задачи, — остаётся активным, пока его не закроют
function mcIsChatCard(c) { return !!c && Array.isArray(c.chatParticipants) && c.chatParticipants.length > 0; }
function toggleClosedFilter(){ filterClosed=!filterClosed; render(); }
function updateTabsForSpaceType() {
  const isChat = currentSpace?.type==='family' || currentSpace?.type==='group';
  const todayTab = document.querySelector('.tab[data-view="today"]');
  const checklistTab = document.querySelector('.tab[data-view="checklist"]');
  const cardsTab = document.querySelector('.tab[data-view="cards"]');
  const doneTab = document.querySelector('.tab[data-view="done"]');
  const bellTab = document.getElementById('bell-tab');
  if(bellTab) bellTab.style.display = isChat ? 'none' : '';
  if(todayTab) todayTab.style.display = isChat ? 'none' : '';
  if(checklistTab) checklistTab.style.display = isChat ? 'none' : '';
  if(cardsTab) cardsTab.textContent = isChat ? 'Чаты' : 'Все карточки';
  if(doneTab) doneTab.textContent = isChat ? '🔒 Закрытые чаты' : '✅ Выполненные';
  const todayNav = document.querySelector('.nav-btn[data-view="today"]');
  const checklistNav = document.querySelector('.nav-btn[data-view="checklist"]');
  if(todayNav) todayNav.style.display = isChat ? 'none' : '';
  if(checklistNav) checklistNav.style.display = isChat ? 'none' : '';
}
function cardHasNoDeadline(c){ return !c.deadline && (c.entries||[]).every(e=>!e.deadline); }
function toggleNoDeadline(){ filterNoDeadline=!filterNoDeadline; localStorage.setItem('mc_no_dl', filterNoDeadline?'1':'0'); render(); }
// ═══ Умный фильтр «Все ▾» (личные кабинеты): группы условий, внутри группы «или», между группами «и» ═══
const SF_MAP = {};
const SF_GROUPS = [
  ['type', 'Тип карточки', [['plain', 'Обычные'], ['multi', '🗂 Мультикарточки']]],
  ['dl', 'Срок', [['none', 'Без срока'], ['over', '⚠ Просрочено'], ['today', 'Сегодня'], ['week', 'На неделе']]],
  ['inn', 'Внутри', [['files', '📷 С файлами'], ['voice', '🎙 С голосом'], ['flag', '🚩 Отмеченные']]],
  ['st', 'Состояние', [['new', 'Новые'], ['prog', 'В процессе'], ['rem', '🔔 С напоминанием'], ['urg', '⚡ Срочные']]]
];
function sfPersonal() { return !(currentSpace?.type === 'family' || currentSpace?.type === 'group'); }
function sfKey() { return currentSpaceId || 'personal'; }
function sfS() {
  const k = sfKey();
  if(!SF_MAP[k]) {
    let v = null; try { v = JSON.parse(localStorage.getItem('mc_sf_' + k) || 'null'); } catch(e) {}
    SF_MAP[k] = { type: [], dl: [], inn: [], st: [], ...(v || {}) };
    if(localStorage.getItem('mc_no_dl') === '1') { if(!SF_MAP[k].dl.includes('none')) SF_MAP[k].dl.push('none'); localStorage.setItem('mc_no_dl', '0'); sfSave(); } // перенос старой кнопки «Без срока»
  }
  return SF_MAP[k];
}
function sfSave() { try { localStorage.setItem('mc_sf_' + sfKey(), JSON.stringify(sfS())); } catch(e) {} }
function sfSets() { try { return JSON.parse(localStorage.getItem('mc_sf_sets_' + sfKey()) || '[]') || []; } catch(e) { return []; } }
function sfSetsSave(a) { try { localStorage.setItem('mc_sf_sets_' + sfKey(), JSON.stringify(a)); } catch(e) {} }
function sfCount() { const f = sfS(); return f.type.length + f.dl.length + f.inn.length + f.st.length + filterCats.length; }
function sfDays(d) { // сколько дней до даты (отрицательно — просрочено), по местному времени
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const x = new Date(String(d).slice(0, 10) + 'T00:00:00'); return Math.round((x - t) / 86400000);
}
function sfNearDl(c) { return [c.deadline, ...(c.entries || []).filter(e => e && !e.done).map(e => e.deadline)].filter(Boolean).map(d => String(d).slice(0, 10)).sort()[0] || null; }
function sfAtts(c) { return [...(c.attachments || []), ...(c.entries || []).flatMap(e => e ? [...(e.attachments || []), ...(e.sessionAtts || [])] : [])].filter(a => a && a.data); }
function sfTest(g, v, c) {
  if(g === 'type') return v === 'multi' ? !!(c.entryGroups || []).length : !(c.entryGroups || []).length;
  if(g === 'dl') {
    if(v === 'none') return cardHasNoDeadline(c);
    const d = sfNearDl(c); if(!d) return false; const n = sfDays(d);
    return v === 'over' ? n < 0 : v === 'today' ? n === 0 : (n >= 0 && n <= 7);
  }
  if(g === 'inn') {
    if(v === 'flag') return (c.entries || []).some(e => e && e.flag);
    const a = sfAtts(c);
    return v === 'voice' ? a.some(x => (x.type || '').startsWith('audio/')) : a.some(x => !(x.type || '').startsWith('audio/'));
  }
  if(g === 'st') return v === 'new' ? c.status === 'new' : v === 'prog' ? c.status === 'in_progress' : v === 'rem' ? !!c.reminder?.enabled : (c.priority === 'urgent' || c.priority === 'high');
  return true;
}
function sfMatch(c, skipGroup) {
  if(!sfPersonal()) return true;
  const f = sfS();
  return SF_GROUPS.every(([g]) => g === skipGroup || !f[g].length || f[g].some(v => sfTest(g, v, c)));
}
function sfBase() { return applyMemberFilter(cards.filter(c => c.status !== 'done' && c.chatStatus !== 'closed')); }
function sfLabel() { // «Мультикарточки · Без срока · Работа»
  const f = sfS(), parts = [];
  SF_GROUPS.forEach(([g, , items]) => items.forEach(([v, l]) => { if(f[g].includes(v)) parts.push(l.replace(/^\S+ (?=\S)/u, m => /[\p{L}]/u.test(m) ? m : '')); }));
  return [...parts, ...filterCats].join(' · ');
}
function sfToggle(g, v) {
  const f = sfS();
  if(g === 'cat') { filterCat = 'all'; filterCats = filterCats.includes(v) ? filterCats.filter(x => x !== v) : [...filterCats, v]; }
  else f[g] = f[g].includes(v) ? f[g].filter(x => x !== v) : [...f[g], v];
  sfSave(); render(); sfPaint();
}
function sfReset() { const f = sfS(); f.type = []; f.dl = []; f.inn = []; f.st = []; filterCats = []; filterCat = 'all'; sfSave(); render(); sfPaint(); }
async function sfSaveSet() {
  if(!sfCount()) { toast('Сначала выберите условия', true); return; }
  const name = ((await mcPrompt('Название набора:', sfLabel().slice(0, 40))) || '').trim(); if(!name) return;
  const f = sfS(), sets = sfSets().filter(x => x.name !== name);
  sets.push({ name, f: JSON.parse(JSON.stringify({ type: f.type, dl: f.dl, inn: f.inn, st: f.st })), cats: [...filterCats] });
  sfSetsSave(sets); toast('🔖 Набор «' + name + '» сохранён'); render(); sfPaint();
}
function sfSetOn(x) { const f = sfS(); return ['type', 'dl', 'inn', 'st'].every(g => JSON.stringify([...f[g]].sort()) === JSON.stringify([...(x.f[g] || [])].sort())) && JSON.stringify([...filterCats].sort()) === JSON.stringify([...(x.cats || [])].sort()); }
function sfApplySet(i) {
  const x = sfSets()[i]; if(!x) return;
  if(sfSetOn(x)) { sfReset(); return; } // повторное нажатие — снять набор
  const f = sfS(); ['type', 'dl', 'inn', 'st'].forEach(g => { f[g] = [...(x.f[g] || [])]; });
  filterCats = (x.cats || []).filter(n => cats.some(c => c.name === n)); filterCat = 'all';
  sfSave(); render(); sfPaint();
}
async function sfDelSet(i) { const a = sfSets(), x = a[i]; if(!x || !(await mcAsk('Удалить набор «' + x.name + '»?', 'Удалить', 'Отмена', true))) return; a.splice(i, 1); sfSetsSave(a); render(); sfPaint(); }
function sfClose() { document.getElementById('sf-panel')?.remove(); }
function sfOpen() {
  if(document.getElementById('sf-panel')) { sfClose(); return; }
  sfMulti = false;
  const p = document.createElement('div');
  p.id = 'sf-panel';
  p.style.cssText = 'position:fixed;z-index:2000;background:var(--s1);border:1px solid var(--b2);border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.55);padding:12px;overflow-y:auto;box-sizing:border-box';
  document.body.appendChild(p);
  sfPaint();
  setTimeout(() => document.addEventListener('click', function h(e) {
    const pp = document.getElementById('sf-panel');
    if(!pp) { document.removeEventListener('click', h, true); return; }
    if(!pp.contains(e.target) && !e.target.closest('.cat-all')) { sfClose(); document.removeEventListener('click', h, true); }
  }, true), 120);
}
function sfPaint() {
  const p = document.getElementById('sf-panel'); if(!p) return;
  const bar = document.getElementById('cats'), r = bar ? bar.getBoundingClientRect() : { left: 8, bottom: 120, width: innerWidth - 16 };
  const top = Math.min(r.bottom + 4, innerHeight - 200);
  p.style.top = top + 'px'; p.style.left = Math.max(8, r.left + 8) + 'px';
  p.style.width = Math.min(Math.max(r.width - 16, 280), 460) + 'px'; p.style.maxHeight = (innerHeight - top - 12) + 'px';
  const f = sfS(), base = sfBase();
  const catOk = c => !filterCats.length || filterCats.includes(c.category);
  const tab = sfTab();
  const tb = (k, t) => `<button type="button" onclick="sfSetTab('${k}')" style="flex:1;padding:8px 6px;font-size:13px;cursor:pointer;font-family:inherit;border:1px solid ${tab === k ? 'var(--accent)' : 'var(--b1)'};background:${tab === k ? 'var(--accent)' : 'var(--s2)'};color:${tab === k ? '#0f0f0f' : 'var(--t2)'};font-weight:${tab === k ? 700 : 400};border-radius:${k === 'cats' ? '9px 0 0 9px' : '0 9px 9px 0'}">${t}</button>`;
  const _fN = sfCount() - filterCats.length;
  const head = `<div style="display:flex;margin-bottom:10px">${tb('cats', '📂 Рубрики')}${tb('filter', '🎛 Фильтр' + (_fN ? ' · ' + _fN : ''))}</div>`;
  if(tab === 'cats') { p.innerHTML = head + sfCatsHtml(base); sfCatsSearch(); return; }
  const chip = (on, txt, n, fn) => `<button type="button" onclick="${fn}" style="display:inline-flex;align-items:center;gap:5px;margin:0 5px 6px 0;padding:5px 11px;border-radius:14px;font-size:12.5px;cursor:pointer;font-family:inherit;border:1px solid ${on ? 'var(--accent)' : 'var(--b1)'};background:${on ? 'rgba(232,197,106,.15)' : 'var(--s2)'};color:${on ? 'var(--accent)' : 'var(--t2)'};${!on && !n ? 'opacity:.45' : ''}">${txt} <span style="font-size:11px;opacity:.75">${n}</span></button>`;
  const grp = t => `<div style="font-size:10.5px;color:var(--t3);text-transform:uppercase;letter-spacing:.05em;margin:8px 0 5px">${t}</div>`;
  let h = '';
  SF_GROUPS.forEach(([g, title, items]) => {
    const others = base.filter(c => catOk(c) && sfMatch(c, g)); // счётчик: что получится с этой кнопкой при остальных условиях
    h += grp(title) + items.map(([v, l]) => chip(f[g].includes(v), l, others.filter(c => sfTest(g, v, c)).length, `sfToggle('${g}','${v}')`)).join('');
  });
  if(filterCats.length) h += grp('Рубрики') + `<div style="font-size:12.5px;color:var(--t2);margin-bottom:6px">${filterCats.map(esc).join(' · ')} <button type="button" onclick="sfSetTab('cats')" style="background:none;border:none;color:var(--accent);font-size:12px;cursor:pointer;font-family:inherit;padding:0 4px">изменить</button></div>`;
  const sets = sfSets();
  if(sets.length) h += grp('🔖 Мои наборы') + sets.map((x, i) => `<span style="display:inline-flex;align-items:center;margin:0 5px 6px 0;border:1px solid ${sfSetOn(x) ? 'var(--accent)' : 'var(--b1)'};border-radius:14px;overflow:hidden"><button type="button" onclick="sfApplySet(${i})" style="background:${sfSetOn(x) ? 'rgba(232,197,106,.15)' : 'var(--s2)'};border:none;color:${sfSetOn(x) ? 'var(--accent)' : 'var(--t1)'};padding:5px 9px 5px 11px;font-size:12.5px;cursor:pointer;font-family:inherit">⭐ ${esc(x.name)}</button><button type="button" title="Удалить набор" onclick="sfDelSet(${i})" style="background:var(--s2);border:none;border-left:1px solid var(--b1);color:var(--t3);padding:5px 8px;font-size:11px;cursor:pointer">✕</button></span>`).join('');
  const found = base.filter(c => catOk(c) && sfMatch(c)).length;
  h += `<div style="display:flex;gap:6px;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid var(--b1);flex-wrap:wrap">
    <span style="flex:1;font-size:13px;color:var(--accent);white-space:nowrap">Найдено: ${found}</span>
    <button type="button" onclick="sfSaveSet()" style="background:none;border:1px dashed var(--b2);color:var(--accent);border-radius:8px;padding:6px 9px;font-size:12px;cursor:pointer;font-family:inherit">🔖 Сохранить набор</button>
    <button type="button" onclick="sfReset()" style="background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:8px;padding:6px 9px;font-size:12px;cursor:pointer;font-family:inherit">Сброс</button>
    <button type="button" onclick="sfClose()" style="background:var(--accent);border:none;color:#0f0f0f;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit">Готово</button></div>`;
  p.innerHTML = head + h;
}
// Вкладка «Рубрики» в окне «Все ▾»: прежний список рубрик + поиск и счётчики
let sfMulti = false;
function sfTab() { try { return localStorage.getItem('mc_sf_tab') === 'filter' ? 'filter' : 'cats'; } catch(e) { return 'cats'; } }
function sfSetTab(k) { try { localStorage.setItem('mc_sf_tab', k); } catch(e) {} sfMulti = false; sfPaint(); }
function sfCatsHtml(base) {
  const shown = base.filter(c => sfMatch(c)); // счётчики — с учётом включённого фильтра
  const all = filterCat === 'all' && !filterCats.length;
  const row = (on, col, name, n, fn, extra) => `<button type="button" class="sf-cat-row" data-n="${esc(String(name).toLowerCase())}" onclick="${fn}" style="display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 10px;margin-bottom:4px;border-radius:9px;font-size:13px;cursor:pointer;font-family:inherit;color:var(--t1);border:1px solid ${on ? hex2rgba(col || '#5b9ee8', .5) : 'rgba(255,255,255,.08)'};background:${on ? hex2rgba(col || '#5b9ee8', .15) : 'transparent'}">${extra || ''}${col ? `<span style="width:8px;height:8px;border-radius:50%;background:${col};flex-shrink:0"></span>` : ''}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span><span style="font-size:11px;color:var(--t3)">${n}</span></button>`;
  let h = '';
  if(cats.length > 5) h += `<input id="sf-cat-q" type="search" placeholder="🔍 Найти рубрику…" oninput="sfCatsSearch()" style="width:100%;box-sizing:border-box;margin-bottom:8px;padding:8px 10px;border-radius:9px;border:1px solid var(--b1);background:var(--s2);color:var(--t1);font-size:13px;font-family:inherit">`;
  if(sfMulti) {
    h += cats.map(c => `<label class="sf-cat-row" data-n="${esc(c.name.toLowerCase())}" style="display:flex;align-items:center;gap:8px;padding:8px 10px;margin-bottom:4px;border-radius:9px;border:1px solid rgba(255,255,255,.08);cursor:pointer;font-size:13px"><input type="checkbox" class="sf-multi-cb" value="${esc(c.name)}" ${filterCats.includes(c.name) ? 'checked' : ''}><span style="width:8px;height:8px;border-radius:50%;background:${c.color || '#888'};flex-shrink:0"></span><span style="flex:1">${esc(c.name)}</span><span style="font-size:11px;color:var(--t3)">${shown.filter(x => x.category === c.name).length}</span></label>`).join('');
    h += `<div style="display:flex;gap:6px;margin-top:8px"><button type="button" onclick="sfMultiApply()" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:8px;font-weight:700;cursor:pointer;font-family:inherit">Применить</button><button type="button" onclick="sfMultiSet(false)" style="background:var(--s2);color:var(--t2);border:1px solid var(--b1);border-radius:8px;padding:8px 12px;cursor:pointer;font-family:inherit">Отмена</button></div>`;
    return h;
  }
  h += row(all, '', 'Все рубрики', shown.length, 'sfPickCat(-1)').replace('class="sf-cat-row"', 'class="sf-cat-row" data-all="1"');
  h += cats.map((c, i) => row(filterCat === c.name || filterCats.includes(c.name), c.color || '#888', c.name, shown.filter(x => x.category === c.name).length, `sfPickCat(${i})`)).join('');
  h += `<div id="sf-cat-none" style="display:none;font-size:12.5px;color:var(--t3);padding:6px 10px">Ничего не найдено</div>`;
  h += `<button type="button" onclick="sfMultiSet(true)" style="display:block;width:100%;text-align:left;margin-top:6px;padding:9px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.08);background:transparent;color:var(--accent);font-size:13px;cursor:pointer;font-family:inherit">☑ Несколько рубрик…</button>`;
  return h;
}
function sfCatsSearch() {
  const q = (document.getElementById('sf-cat-q')?.value || '').trim().toLowerCase();
  let vis = 0;
  document.querySelectorAll('#sf-panel .sf-cat-row').forEach(r => {
    const show = !q || (!r.dataset.all && r.dataset.n.includes(q)); // при поиске «Все рубрики» прячем
    r.style.display = show ? 'flex' : 'none'; if(show) vis++;
  });
  const none = document.getElementById('sf-cat-none'); if(none) none.style.display = q && !vis ? '' : 'none';
}
function sfMultiSet(v) { sfMulti = v; sfPaint(); }
function sfPickCat(i) { sfClose(); App.setCat(i); }
function sfMultiApply() {
  filterCats = [...document.querySelectorAll('#sf-panel .sf-multi-cb:checked')].map(x => x.value);
  filterCat = 'all'; sfMulti = false; sfClose(); render();
}

// Выбор нескольких рубрик сразу (личные кабинеты)
let filterCats = [];
function catMatch(c) { return filterCats.length ? filterCats.includes(c.category) : (filterCat === 'all' || c.category === filterCat); }
function catMultiOpen() {
  const dd = document.getElementById('cats-dropdown'); if(!dd) return;
  dd.innerHTML = `<div style="font-size:12px;color:var(--t3);padding:2px 6px 6px">Отметь рубрики</div>` +
    cats.map(c => `<label style="display:flex;align-items:center;gap:8px;padding:7px 6px;cursor:pointer;font-size:13px"><input type="checkbox" class="cat-multi-cb" value="${esc(c.name)}" ${filterCats.includes(c.name) ? 'checked' : ''}><span class="cat-dot" style="background:${c.color || '#888'}"></span>${esc(c.name)}</label>`).join('') +
    `<div style="display:flex;gap:6px;padding:8px 4px 2px"><button onclick="event.stopPropagation();catMultiApply()" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:8px;font-weight:700;cursor:pointer;font-family:inherit">Применить</button><button onclick="event.stopPropagation();document.getElementById('cats-dropdown').style.display='none'" style="background:var(--s1);color:var(--t2);border:1px solid var(--b1);border-radius:var(--rsm);padding:8px 12px;cursor:pointer;font-family:inherit">Отмена</button></div>`;
}
function catMultiApply() {
  const names = [...document.querySelectorAll('#cats-dropdown .cat-multi-cb:checked')].map(i => i.value);
  filterCats = names;
  if(names.length) filterCat = 'all';
  document.getElementById('cats-dropdown').style.display = 'none';
  render();
}
function catMultiClear() { filterCats = []; render(); }
// ── Изменить цвет рубрики (долгое нажатие / правая кнопка мыши) ──
function openCatEdit(idx) {
  const cat = cats[idx]; if(!cat) return;
  document.getElementById('cat-edit-ov')?.remove();
  const pal = (typeof COLORS !== 'undefined' && COLORS.length) ? COLORS : ['#e8c56a','#e8a63a','#e86060','#e85bb0','#c05be8','#a07de8','#5b9ee8','#5bc8e8','#5be8d0','#5bb87a','#8ee85b','#c8e85b'];
  window._catEditColor = cat.color || pal[0];
  const ov = document.createElement('div');
  ov.id = 'cat-edit-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2600;display:flex;align-items:center;justify-content:center;padding:20px';
  const sw = c => `<div onclick="catEditPick('${c}',this)" style="width:30px;height:30px;border-radius:50%;background:${c};cursor:pointer;${c === window._catEditColor ? 'outline:3px solid #fff;outline-offset:1px' : ''}"></div>`;
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:2px">Рубрика</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:12px" dir="auto">${esc(cat.name)}</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:6px">Цвет</div>
    <div id="cat-edit-pal" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px">${pal.map(sw).join('')}</div>
    <div style="display:flex;gap:8px;margin-bottom:8px">
      <button onclick="document.getElementById('cat-edit-ov').remove()" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer;font-family:inherit">Отмена</button>
      <button onclick="catSaveColor(${idx})" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-weight:700;cursor:pointer;font-family:inherit">Сохранить</button>
    </div>
    <button onclick="document.getElementById('cat-edit-ov').remove();App.deleteCat(${idx})" style="width:100%;background:none;border:1px solid var(--b1);color:var(--red);border-radius:var(--rsm);padding:9px;cursor:pointer;font-family:inherit;font-size:13px">Удалить рубрику</button>
  </div>`;
  document.body.appendChild(ov);
}
function catEditPick(c, el) {
  window._catEditColor = c;
  document.querySelectorAll('#cat-edit-pal div').forEach(d => { d.style.outline = ''; });
  el.style.outline = '3px solid #fff'; el.style.outlineOffset = '1px';
}
async function catSaveColor(idx) {
  const cat = cats[idx], color = window._catEditColor; if(!cat || !color) return;
  cat.color = color;
  document.getElementById('cat-edit-ov')?.remove();
  render();
  const sid = currentSpaceId || 'personal';
  try { await local.put('categories', { ...cat, space_id: sid, catKey: catKey(sid, cat.name) }); } catch(e) {}
  try {
    const q = sb.from('categories').update({ color }).eq('name', cat.name);
    const { error } = await (currentSpaceId ? q.eq('space_id', currentSpaceId) : q.is('space_id', null));
    if(error) throw error;
    toast('✓ Цвет изменён');
  } catch(e) { toast('Цвет изменён только на этом устройстве', true); }
}
function renderCats() {
  filterCats = filterCats.filter(n => cats.some(c => c.name === n));
  const bar = document.getElementById('cats');
  const all = filterCat==='all' && !filterCats.length;
  if(!document.getElementById('cat-all-css')) { // «Все» стоит на месте, остальные рубрики уходят под неё при прокрутке
    const st = document.createElement('style'); st.id = 'cat-all-css';
    st.textContent = '#cats .cat-btn,#cats-dropdown .cat-btn{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#cats .cat-all{position:sticky;left:0;z-index:3;background:var(--bg);flex-shrink:0;box-shadow:0 0 0 6px var(--bg)}#cats.cats-fade{-webkit-mask-image:linear-gradient(90deg,transparent 0,transparent calc(var(--all-l,16px) - 1px),#000 var(--all-l,16px),#000 var(--all-r,80px),transparent var(--all-r,80px),#000 calc(var(--all-r,80px) + 30px));mask-image:linear-gradient(90deg,transparent 0,transparent calc(var(--all-l,16px) - 1px),#000 var(--all-l,16px),#000 var(--all-r,80px),transparent var(--all-r,80px),#000 calc(var(--all-r,80px) + 30px))}';
    document.head.appendChild(st);
  }
  const _sfN = sfPersonal() ? sfCount() : 0;
  let html = _sfN
    ? `<button class="cat-btn cat-all on" style="background:var(--accent);border-color:var(--accent);color:#0f0f0f;font-weight:700" onclick="handleAllCatClick()">Фильтр · ${_sfN} ▾</button>`
    : `<button class="cat-btn cat-all${all?' on':''}" style="${all?'border-color:rgba(255,255,255,.25)':''}" onclick="handleAllCatClick()">Все ▾</button>`;
  if(sfPersonal()) sfSets().forEach((x, i) => { const on = sfSetOn(x); html += `<button class="cat-btn${on?' on':''}" style="${on?'background:rgba(232,197,106,.15);border-color:var(--accent);color:var(--accent)':''}" onclick="sfApplySet(${i})">🔖 ${esc(x.name)}</button>`; });
  cats.forEach((c,i) => {
    const col = c.color||'#888';
    const active = filterCat===c.name;
    const bg = active ? hex2rgba(col,.15) : 'transparent';
    const border = active ? hex2rgba(col,.5) : 'rgba(255,255,255,.08)';
    const _canDrag = (currentSpace?.type==='family'||currentSpace?.type==='group'); // в личном кабинете рубрики не перетаскиваются (долгое нажатие — цвет/удаление — остаётся)
    html += _canDrag ? `<button class="cat-btn${active?' on':''}" style="background:${bg};border-color:${border}" draggable="true"
      onclick="App.setCat(${i})"
      oncontextmenu="event.preventDefault();event.stopPropagation();openCatEdit(${i});return false"
      ondragstart="App.startCatDrag(${i})"
      ondragover="event.preventDefault();App.dragCatOver(${i})"
      ondrop="event.preventDefault();App.dropCat(${i})"
      ontouchstart="App.startCatHold(${i},this);App.touchStartCat(${i},event)"
      ontouchend="App.cancelCatHold();App.touchEndCat(event)"
      ontouchmove="App.cancelCatHold();App.touchMoveCat(event)">` : `<button class="cat-btn${active?' on':''}" style="background:${bg};border-color:${border}"
      onclick="App.setCat(${i})"
      oncontextmenu="event.preventDefault();event.stopPropagation();openCatEdit(${i});return false"
      ontouchstart="App.startCatHold(${i},this)"
      ontouchend="App.cancelCatHold()"
      ontouchmove="App.cancelCatHold()">`;
    html += `
    <span class="cat-dot" style="background:${col}"></span>${esc(c.name)}</button>`;
  });
  bar.innerHTML = html;
  // мягкое затухание: при прокрутке рубрики растворяются, не доходя до «Все» (в начале ленты маски нет)
  // правый край «Все» считаем по экрану (offsetLeft у закреплённой кнопки растёт вместе с прокруткой — из-за этого затухание уезжало вправо)
  const _catsFade = () => { const ab = bar.querySelector('.cat-all'); if(ab) { const L = bar.getBoundingClientRect().left, q = ab.getBoundingClientRect(); bar.style.setProperty('--all-l', Math.round(q.left - L) + 'px'); bar.style.setProperty('--all-r', Math.round(q.right - L) + 'px'); } bar.classList.toggle('cats-fade', bar.scrollLeft > 2); };
  if(!bar._fadeBound) { bar._fadeBound = true; bar.addEventListener('scroll', () => { if(bar._fadeFn) bar._fadeFn(); }, { passive: true }); }
  bar._fadeFn = _catsFade; _catsFade();
  const strip = document.getElementById('cats-strip');
  if(strip) {
    if(_sfN && (sfS().type.length||sfS().dl.length||sfS().inn.length||sfS().st.length)) { strip.style.display = 'flex'; strip.innerHTML = `<span dir="auto" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Фильтр: ${esc(sfLabel())}</span><button onclick="sfReset()" style="flex-shrink:0;background:none;border:1px solid rgba(232,197,106,.4);color:var(--accent);border-radius:12px;padding:3px 10px;font-size:12px;cursor:pointer;font-family:inherit">Сбросить</button>`; }
    else if(filterCats.length) { strip.style.display = 'flex'; strip.innerHTML = `<span dir="auto" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Рубрики: ${filterCats.map(esc).join(', ')}</span><button onclick="catMultiClear()" style="flex-shrink:0;background:none;border:1px solid var(--accent);color:var(--accent);border-radius:14px;padding:3px 10px;font-size:12px;cursor:pointer;font-family:inherit">Отменить выбор</button>`; }
    else { strip.style.display = 'none'; strip.innerHTML = ''; }
  }
}

function renderMain() {
  const isChatSpace = currentSpace?.type==='family' || currentSpace?.type==='group';
  if(view!=='done' || isChatSpace) { const _cb = document.getElementById('cats'); if(_cb && _cb.style.display==='none') _cb.style.display = ''; } // лента рубрик скрыта только в хранилище «Выполненных»
  if(!isChatSpace) filterClosed = false; // этап 6 (3.1): фильтр «закрытые чаты» из общего кабинета не переносится в личный
  if(view==='cards') { if(isChatSpace) filterClosed = false; renderCards(); }
  else if(view==='today') renderToday();
  else if(view==='checklist') renderChecklist();
  else if(view==='done' && isChatSpace) { filterClosed = true; renderCards(); }
  else renderDone();
}

function renderCards() {
  const el=document.getElementById('scroll');
  const PO={urgent:0,high:1,normal:2};
 const filtered=applyMemberFilter(cards.filter(c=>(c.status!=='done'||mcIsChatCard(c))&&catMatch(c)&&sfMatch(c)&&(filterClosed ? c.chatStatus==='closed' : c.chatStatus!=='closed')&&(typeof mcChatCanSee!=='function'||mcChatCanSee(c)))); // этап 5, п. 1.5: чужие чаты не показываем
  const isChatSpace = currentSpace?.type==='family' || currentSpace?.type==='group';
  if(!filtered.length){el.innerHTML=emptyHTML(filterClosed?'Нет закрытых чатов':(sfPersonal()&&sfCount())?'Нет карточек по фильтру':isChatSpace?'Нет чатов':'Нет карточек', filterClosed?'Закрытые чаты появятся здесь':(sfPersonal()&&sfCount())?'Измените условия в «Фильтр ▾» или нажмите «Сбросить»':isChatSpace?'Создать первый чат':'Создай первую карточку');return;}

  // Separate urgent/high from normal
  const priority=filtered.filter(c=>c.priority==='urgent'||c.priority==='high')
    .sort((a,b)=>{
      const pd=PO[a.priority]-PO[b.priority];
      if(pd!==0) return pd;
      const da=a.deadline||'9999', db=b.deadline||'9999';
      return da.localeCompare(db);
    });
  const normal=filtered.filter(c=>!c.priority||c.priority==='normal');

  let html='';

  // Priority section always on top
  if(priority.length){
    html+=grpHeader('urgent','🔥 Срочные и важные',priority.length,'var(--red)');
    if(grpOpen('urgent')) html+=priority.map(c=>cardHTML(c)).join('');
  }

  // Normal cards grouped by date
  const grouped={};
  normal.forEach(c=>{const d=(c.created_at||today()).slice(0,10);(grouped[d]=grouped[d]||[]).push(c);});
  const dates=Object.keys(grouped).sort((a,b)=>a.localeCompare(b));
  if(normal.length){
    html+=grpHeader('other','📋 Остальные',normal.length,'var(--t2)');
    if(grpOpen('other')) html+=dates.map(d=>grouped[d].map(c=>cardHTML(c)).join('')).join('');
  }

  el.innerHTML=html;
}
function renderToday() {
	function isCardOverdue(c) {
  const ent = c.entries || [];
  const dls = [c.deadline, ...ent.filter(e=>!e.done).map(e=>e.deadline)].filter(Boolean).sort();
  const info = dls.length ? deadlineInfo(dls[0]) : null;
  return !!(info && info.days < 0);
}
  const el = document.getElementById('scroll');
  // 16 декабря: вкладка «⭐ Фокус» — просроченные + карточки в фокусе и с записями ⭐
  const hasStar = c => (c.entries||[]).some(e=>e && e.inTasks && !e.done && e.text);
  const todayCards = applyMemberFilter(cards.filter(c=>(c.today || hasStar(c) || isCardOverdue(c)) && c.status!=='done'));
  if(!todayCards.length) { el.innerHTML = emptyHTML('В фокусе пусто', 'Добавь карточку кнопкой ☆ В фокус или отметь запись ⭐'); return; }
  const PO = {urgent:0, high:1, normal:2};
  const bySort = (a,b)=>{ const pd=(PO[a.priority]??2)-(PO[b.priority]??2); if(pd!==0) return pd; return (a.deadline||'9999').localeCompare(b.deadline||'9999'); };
  const priority = todayCards.filter(isCardOverdue).sort(bySort);
  const normal = todayCards.filter(c=>!isCardOverdue(c)).sort(bySort);
  let html = '';
  if(priority.length) { html += grpHeader('urgent','🔥 Просрочено',priority.length,'var(--red)'); if(grpOpen('urgent')) html += priority.map(c=>cardHTML(c)).join(''); }
  if(normal.length) { html += grpHeader('other','⭐ В фокусе',normal.length,'var(--accent)'); if(grpOpen('other')) html += normal.map(c=>cardHTML(c)).join(''); }
  el.innerHTML = html;
}

let clSelectedCabs = null; // null = только текущий кабинет; Set(ids) = агрегировать несколько
window._clCache = []; window._clCatColors = {};
async function loadChecklistCards(){
  if(!clSelectedCabs){ render(); return; }
  const ids = [...clSelectedCabs];
  try { const { data } = await sb.from('cards').select('*').in('space_id', ids); window._clCache = data||[]; } catch(e){ window._clCache = []; }
  try { const { data:cat } = await sb.from('categories').select('name,color,space_id').in('space_id', ids); window._clCatColors = {}; (cat||[]).forEach(c=>{ window._clCatColors[c.space_id+'||'+(c.name||'')]=c.color; }); } catch(e){ window._clCatColors = {}; }
  render();
}
function clSelectAll(){ clSelectedCabs = new Set(spaces.map(s=>s.id)); loadChecklistCards(); }
function clToggleCab(id){
  if(!clSelectedCabs) clSelectedCabs = new Set([currentSpaceId]);
  if(clSelectedCabs.has(id)) clSelectedCabs.delete(id); else clSelectedCabs.add(id);
  if(clSelectedCabs.size===0 || (clSelectedCabs.size===1 && clSelectedCabs.has(currentSpaceId))) clSelectedCabs = null;
  loadChecklistCards();
}
async function clOpenCard(id){
  const card = (window._clCache||[]).find(c=>c.id===id) || (cards||[]).find(c=>c.id===id);
  if(!card) return;
  const sel = document.getElementById('space-selector');
  const fromLobby = sel && sel.style.display !== 'none';
  const inCurrent = card.space_id === currentSpaceId;
  const sp = spaces.find(s=>s.id===card.space_id);
  const famLike = sp && (sp.type==='family'||sp.type==='group');
  if(inCurrent || !famLike){
    if(fromLobby){ window._pinFromLobby = true; sel.style.display='none'; }
    if(!inCurrent){
      if(!cards.some(c=>c.id===id)){ window._foreignCardId=id; cards.push(card); }
      const col = window._clCatColors && window._clCatColors[card.space_id+'||'+(card.category||'')];
      if(card.category && col && !cats.some(k=>k.name===card.category)){ window._foreignCat=card.category; cats.push({name:card.category,color:col}); }
    }
    openView(id);
  } else {
    await setCurrentSpace(card.space_id, true);
    let tries=0;(function w(){ if((cards||[]).some(c=>c.id===id)){openView(id);return;} if(++tries>25)return; setTimeout(w,120); })();
  }
}
function renderChecklist() {
 const el = document.getElementById('scroll');
  const PO = {urgent:0, high:1, normal:2};
  const agg = !!clSelectedCabs;
  const src = agg ? (window._clCache||[]) : cards;
  let rem = src.filter(c=>c.reminder?.enabled && c.status!=='done' && (agg || catMatch(c)));
  if(!agg) rem = applyMemberFilter(rem);

  const chip = (label, on, onclick) => `<button onclick="${onclick}" style="background:${on?'rgba(232,197,106,.15)':'var(--s2)'};border:1px solid ${on?'var(--accent)':'var(--b1)'};border-radius:14px;padding:4px 12px;font-size:12px;color:${on?'var(--accent)':'var(--t2)'};cursor:pointer;white-space:nowrap;flex-shrink:0">${label}</button>`;
  const allIds = spaces.map(s=>s.id);
  const allOn = agg && allIds.length>0 && allIds.every(id=>clSelectedCabs.has(id));
  let chips = `<div style="display:flex;gap:6px;overflow-x:auto;padding:2px 0 10px">`;
  chips += chip('🗂️ Все кабинеты', allOn, 'clSelectAll()');
  spaces.forEach(s=>{ const on = agg ? clSelectedCabs.has(s.id) : (s.id===currentSpaceId); chips += chip(esc(s.name), on, `clToggleCab('${s.id}')`); });
  chips += `</div>`;

  if(!rem.length){ el.innerHTML = chips + emptyHTML('Чек-лист пуст', agg?'Нет задач с напоминанием в выбранных кабинетах':'Включи напоминание в карточке'); return; }

  rem.sort((a,b) => {
    const pa = PO[a.priority||'normal'], pb = PO[b.priority||'normal'];
    if(pa !== pb) return pa - pb;
    const da = a.deadline||'9999', db = b.deadline||'9999';
    return da.localeCompare(db);
  });
  const priority = rem.filter(c=>c.priority==='urgent'||c.priority==='high');
  const normal = rem.filter(c=>!c.priority||c.priority==='normal');
  const colOf = card => agg ? ((window._clCatColors && window._clCatColors[card.space_id+'||'+(card.category||'')])||'#666666') : catColor(card.category);
  const cabName = id => (spaces.find(s=>s.id===id)||{}).name||'';

  function clItemHTML(card) {
    const col = colOf(card);
    const bg = hex2rgba(col,.12), border = hex2rgba(col,.3);
    const done = card.status==='done';
    const dl = deadlineInfo(card.deadline);
    const pBorder = card.priority==='urgent'?';border-left:4px solid var(--red)':card.priority==='high'?';border-left:4px solid var(--accent)':'';
    const open = agg ? `clOpenCard('${card.id}')` : `App.openView('${card.id}')`;
    return `<div class="cl-item" style="background:${bg};border-color:${border}${pBorder}" onclick="${open}">
      <div class="cl-cb${done?' on':''}" onclick="event.stopPropagation();App.toggleDone('${card.id}')">${done?checkSVG():''}</div>
      <div style="flex:1">
        <div class="cl-title${done?' done':''}" style="color:${col}">${card.priority==='urgent'?'🔥 ':card.priority==='high'?'⚡ ':''}${esc(card.title)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:3px">
          ${agg?`<span style="font-size:11px;opacity:.75;color:${col}">🗂️ ${esc(cabName(card.space_id))}</span>`:''}
          ${card.category?`<span style="font-size:11px;opacity:.6">${esc(card.category)}</span>`:''}
          ${dl?`<span class="dl-badge ${dl.cls}${dl.days<=3?' dl-pulse':''}" style="font-size:11px">${dl.text}</span>`:''}
        </div>
      </div>
      <span class="badge" style="color:${col}">${ST_LABELS[card.status]||''}</span>
    </div>`;
  }

  let html = chips;
  if(priority.length) {
    html += `<div class="date-lbl" style="color:var(--red)">🔥 Срочные и важные</div>`;
    html += priority.map(clItemHTML).join('');
    if(normal.length) html += `<div style="height:1px;background:var(--b1);margin:4px 0 8px"></div>`;
  }
  html += normal.map(clItemHTML).join('');
  el.innerHTML = html;
}

// ═══ «Выполненные» → хранилище: Год → Месяц → День, тепловая карта, поиск, период, рубрика, тип ═══
// Два места: 'c' — вкладка «Выполненные» в кабинете (#scroll), 'l' — окно «🏁 Готово» в лобби (#dn-list, все личные кабинеты)
const DN = { q: '', period: 'all', cat: '', type: '', year: null, open: null, pre: 'dn' };
const DNL = { q: '', period: 'all', cat: '', type: '', year: null, open: null, openC: null, pre: 'dnl', view: null };
const DN_MON = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const DN_MON_G = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const DN_WD = ['вс','пн','вт','ср','чт','пт','сб'];
function dnS(x) { return x === 'l' ? DNL : DN; }
function dnPad(n) { return String(n).padStart(2, '0'); }
function dnToday() { const d = new Date(); return d.getFullYear() + '-' + dnPad(d.getMonth() + 1) + '-' + dnPad(d.getDate()); }
function dnParseHist(s) { // «12 нояб., 14:30» (без года) или ISO → {m, d} / {y, m, d}
  s = String(s || '');
  let x = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if(x) return { y: +x[1], m: +x[2], d: +x[3] };
  x = /(\d{1,2})\s+([а-яё]+)/i.exec(s); if(!x) return null;
  const k = ['янв','фев','мар','апр','ма','июн','июл','авг','сен','окт','ноя','дек'].findIndex(p => x[2].toLowerCase().startsWith(p));
  return k < 0 ? null : { m: k + 1, d: +x[1] };
}
const _dnMemo = new WeakMap();
function dnDoneDate(c) { // день перехода в «Готово»: последняя такая запись в истории; иначе дата создания
  const _mk = (c.history || []).length + '|' + c.created_at, _mm = _dnMemo.get(c); // 15 декабря: память в WeakMap — раньше поля _dnK/_dnD прилипали к карточке и ломали сохранение (этап 7, 4.4)
  if(_mm && _mm.k === _mk) return _mm.d;
  const h = c.history || [], lbl = (typeof ST_LABELS !== 'undefined' && ST_LABELS.done) || 'Готово';
  let idx = -1;
  h.forEach((r, i) => { if(r && (r.type === 'status' || !r.type) && (String(r.text || '').includes('→ ' + lbl) || String(r.text || '').includes('→ Готово'))) idx = i; });
  const cr = String(c.created_at || dnToday()).slice(0, 10);
  let res = cr;
  if(idx >= 0) {
    let y = +cr.slice(0, 4), pm = +cr.slice(5, 7), pd = +cr.slice(8, 10), got = null;
    for(let i = 0; i <= idx; i++) {
      const v = dnParseHist(h[i] && h[i].date); if(!v) continue;
      if(v.y) y = v.y; else if(v.m < pm || (v.m === pm && v.d < pd)) y++; // месяц «откатился» — значит, начался новый год
      pm = v.m; pd = v.d; if(i === idx) got = { y, m: v.m, d: v.d };
    }
    if(got) {
      const t = dnToday(); let ds = got.y + '-' + dnPad(got.m) + '-' + dnPad(got.d);
      while(ds > t && got.y > 2000) { got.y--; ds = got.y + '-' + dnPad(got.m) + '-' + dnPad(got.d); }
      if(ds >= cr || ds.slice(0, 4) === cr.slice(0, 4)) res = ds; else res = cr;
    }
  }
  _dnMemo.set(c, { k: _mk, d: res });
  return res;
}
function dnLobbyBase() { return (window._dnCards || []).filter(c => c.status === 'done'); }
function dnAll(x) {
  if(x === 'l') return dnLobbyBase().filter(c => !_dnSel.size || _dnSel.has(c.space_id));
  return applyMemberFilter(cards.filter(c => c.status === 'done'));
}
function dnText(c) { return [c.title, c.body, c.category, ...(c.entries || []).map(e => e ? (e.text || '') + ' ' + (e.sessionNote || '') : '')].join(' ').toLowerCase(); }
function dnPeriodOk(d, S) {
  S = S || DN; const t = dnToday();
  if(S.period === 'year') return d.slice(0, 4) === t.slice(0, 4);
  if(S.period === 'month') return d.slice(0, 7) === t.slice(0, 7);
  if(S.period === 'last') return d.slice(0, 4) === String(+t.slice(0, 4) - 1);
  if(S.period === '30') { const x = new Date(); x.setDate(x.getDate() - 30); return d >= x.getFullYear() + '-' + dnPad(x.getMonth() + 1) + '-' + dnPad(x.getDate()); }
  return true;
}
function dnCatTypeOk(c, S) { return (!S.cat || (c.category || '') === S.cat) && (!S.type || (S.type === 'multi' ? !!(c.entryGroups || []).length : !(c.entryGroups || []).length)); }
function dnFiltered(skipPeriod, x) {
  const S = dnS(x), q = S.q.trim().toLowerCase();
  return dnAll(x).filter(c => dnCatTypeOk(c, S) && (!q || dnText(c).includes(q)) && (skipPeriod || dnPeriodOk(dnDoneDate(c), S)));
}
function dnFiltersOn(x) { const S = dnS(x); return !!(S.q.trim() || S.cat || S.type || S.period !== 'all'); }
function dnControls(x, all) { // поиск, период, рубрика, тип + места для карты и списка
  const S = dnS(x), P = S.pre;
  const sel = 'background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:9px;padding:7px 8px;font-size:13px;font-family:inherit;min-width:0;flex:1';
  const catNames = [...new Set(all.map(c => c.category || ''))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ru'));
  if(S.cat && !catNames.includes(S.cat)) S.cat = '';
  const o = (v, t, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`;
  return `<input id="${P}-q" type="search" value="${esc(S.q)}" placeholder="🔍 Поиск по названию и записям" oninput="dnS('${x}').q=this.value;dnPaint('${x}')" style="width:100%;box-sizing:border-box;margin-bottom:8px;padding:9px 12px;border-radius:10px;border:1px solid var(--b1);background:var(--s2);color:var(--t1);font-size:14px;font-family:inherit">
    <div style="display:flex;gap:6px;margin-bottom:10px">
      <select onchange="dnS('${x}').period=this.value;dnPaint('${x}')" style="${sel}" title="Период">${o('all','Всё время',S.period)}${o('30','30 дней',S.period)}${o('month','Этот месяц',S.period)}${o('year','Этот год',S.period)}${o('last','Прошлый год',S.period)}</select>
      <select onchange="dnS('${x}').cat=this.value;dnPaint('${x}')" style="${sel}" title="Рубрика">${o('','Все рубрики',S.cat)}${catNames.map(n => o(n, n, S.cat)).join('')}</select>
      <select onchange="dnS('${x}').type=this.value;dnPaint('${x}')" style="${sel}" title="Тип">${o('','Любой тип',S.type)}${o('plain','Обычные',S.type)}${o('multi','Мультикарточки',S.type)}</select>
    </div>
    <div id="${P}-heat"></div><div id="${P}-body"></div>`;
}
function renderDone() {
  const el = document.getElementById('scroll');
  const bar = document.getElementById('cats'), strip = document.getElementById('cats-strip');
  if(bar) bar.style.display = 'none'; if(strip) strip.style.display = 'none'; // в хранилище лента рубрик не нужна
  const all = dnAll('c');
  if(!all.length) { el.innerHTML = emptyHTML('Нет выполненных', 'Карточки со статусом «Готово» появятся здесь'); return; }
  if(!DN.year) DN.year = +dnToday().slice(0, 4);
  el.innerHTML = `<div id="dn-wrap" style="padding:2px 0 10px">${dnControls('c', all)}</div>`;
  dnPaint('c');
}
function dnGroups(list) { // {год: {месяц: {день: [карточки]}}}
  const g = {};
  list.forEach(c => { const d = dnDoneDate(c), y = d.slice(0, 4), m = d.slice(5, 7); ((g[y] = g[y] || {})[m] = g[y][m] || {}); (g[y][m][d] = g[y][m][d] || []).push(c); });
  return g;
}
function dnCardH(x, c, showCab) {
  if(x !== 'l') return cardHTML(c, true);
  const col = _colOf(c);
  return `<div onclick="dnOpenCard('${c.id}')" style="background:${hex2rgba(col,.09)};border:1px solid ${hex2rgba(col,.2)};border-radius:var(--rsm);padding:9px 12px;margin:0 0 6px 14px;cursor:pointer"><div dir="auto" style="font-size:14px;color:${col}">✓ ${esc(c.title||'Без названия')}${(c.entryGroups||[]).length ? ' <span style="font-size:11px;color:var(--accent)">· мульти</span>' : ''}</div><div style="font-size:11px;color:var(--t3);margin-top:2px">${showCab ? '🗂️ ' + esc(_spName(c.space_id)) + (c.category ? ' · ' : '') : ''}${c.category ? esc(c.category) : ''}</div></div>`;
}
function dnDaysH(x, days, showCab) {
  return Object.keys(days).sort((a, b) => b.localeCompare(a)).map(d => {
    const dt = new Date(d + 'T12:00:00'), m = +d.slice(5, 7);
    return `<div id="${dnS(x).pre}-d-${d}" class="date-lbl" style="margin:10px 0 6px 14px">${+d.slice(8)} ${DN_MON_G[m - 1]}, ${DN_WD[dt.getDay()]}</div>` +
      days[d].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).map(c => dnCardH(x, c, showCab)).join('');
  }).join('');
}
function dnPaint(x) {
  x = x || 'c';
  const S = dnS(x), P = S.pre, body = document.getElementById(P + '-body'); if(!body) return;
  const list = dnFiltered(false, x);
  const force = dnFiltersOn(x); // при поиске и фильтрах всё найденное раскрыто
  const cnt = o => Object.values(o).reduce((s, v) => s + (Array.isArray(v) ? v.length : cnt(v)), 0);
  const btn = 'background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:4px 9px;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap';
  const mBox = (id, onTog, open, label, n, extra, color) => `<div id="${id}" style="display:flex;align-items:center;gap:6px;margin:4px 0 4px 10px;padding:8px 10px;border-radius:10px;background:var(--s1);border:1px solid var(--b1)">
    <div onclick="${onTog}" style="flex:1;cursor:pointer;font-size:14.5px;font-weight:600;min-width:0${color ? ';color:' + color : ''}"><span style="display:inline-block;width:14px;color:var(--t3);font-size:11px">${open ? '▾' : '▸'}</span>${label} <span style="font-weight:400;color:var(--t3);font-size:12.5px">· ${n}</span></div>${extra || ''}</div>`;
  let h = '';
  if(!list.length) h = `<div style="text-align:center;color:var(--t3);font-size:14px;padding:30px 10px">Ничего не найдено${force ? `<br><button onclick="dnReset('${x}')" style="${btn};margin-top:10px">Сбросить фильтры</button>` : ''}</div>`;
  else if(x === 'l' && dnView() === 'cab') { // По кабинетам: Кабинет → Месяц → День
    const by = {}; list.forEach(c => (by[c.space_id] = by[c.space_id] || []).push(c));
    const ids = Object.keys(by).sort((a, b) => _spName(a).localeCompare(_spName(b), 'ru'));
    if(!S.openC) { S.openC = new Set(); if(ids[0]) { S.openC.add('C:' + ids[0]); const last = by[ids[0]].map(dnDoneDate).sort().pop(); S.openC.add('C:' + ids[0] + '|' + last.slice(0, 7)); } }
    const isO = k => force || S.openC.has(k);
    ids.forEach(sid => {
      const k = 'C:' + sid, op = isO(k), sp = (spaces || []).find(s => s.id === sid);
      h += mBox(P + '-c-' + sid, `dnToggle('l','${k}')`, op, '🗂️ ' + esc(_spName(sid)), by[sid].length, '', sp && sp.color ? sp.color : '').replace('margin:4px 0 4px 10px', 'margin:6px 0 4px 0');
      if(!op) return;
      const ms = {}; by[sid].forEach(c => { const d = dnDoneDate(c); ((ms[d.slice(0, 7)] = ms[d.slice(0, 7)] || {})[d] = ms[d.slice(0, 7)][d] || []).push(c); });
      Object.keys(ms).sort((a, b) => b.localeCompare(a)).forEach(ym => {
        const k2 = k + '|' + ym, o2 = isO(k2);
        h += `<div onclick="dnToggle('l','${k2}')" style="margin:6px 0 2px 12px;cursor:pointer;font-size:13.5px;font-weight:600"><span style="display:inline-block;width:14px;color:var(--t3);font-size:11px">${o2 ? '▾' : '▸'}</span>${DN_MON[+ym.slice(5) - 1]} ${ym.slice(0, 4)} <span style="font-weight:400;color:var(--t3);font-size:12px">· ${cnt(ms[ym])}</span></div>`;
        if(o2) h += dnDaysH(x, ms[ym], false);
      });
    });
  } else { // По датам: Год → Месяц → День
    const g = dnGroups(list), years = Object.keys(g).sort((a, b) => b.localeCompare(a));
    if(!S.open) { S.open = new Set(); if(years[0]) { S.open.add(years[0]); const m = Object.keys(g[years[0]]).sort().pop(); S.open.add(years[0] + '-' + m); } }
    const isOpen = k => force || S.open.has(k);
    years.forEach(y => {
      const yo = isOpen(y);
      h += `<div onclick="dnToggle('${x}','${y}')" style="display:flex;align-items:center;gap:8px;padding:10px 4px 6px;cursor:pointer;font-size:17px;font-weight:700"><span style="width:14px;color:var(--t3);font-size:12px">${yo ? '▾' : '▸'}</span>${y}<span style="font-size:13px;font-weight:400;color:var(--t3)">· ${cnt(g[y])}</span></div>`;
      if(!yo) return;
      Object.keys(g[y]).sort((a, b) => b.localeCompare(a)).forEach(m => {
        const k = y + '-' + m, mo = isOpen(k);
        const extra = x === 'c' ? `<button onclick="dnZip('${k}')" title="Карточки месяца в ZIP" style="${btn}">📦 ZIP</button><button onclick="dnWord('${k}')" title="Месяц одним документом Word" style="${btn}">📄 Word</button>` : '';
        h += mBox(P + '-m-' + k, `dnToggle('${x}','${k}')`, mo, DN_MON[+m - 1], cnt(g[y][m]), extra);
        if(mo) h += dnDaysH(x, g[y][m], x === 'l');
      });
    });
  }
  body.innerHTML = h;
  dnHeat(x);
}
function dnHeat(x) { // тепловая карта года: строки — месяцы, клетки — дни
  x = x || 'c';
  const S = dnS(x), el = document.getElementById(S.pre + '-heat'); if(!el) return;
  if(!S.year) S.year = +dnToday().slice(0, 4);
  const y = S.year, per = {};
  dnFiltered(true, x).forEach(c => { const d = dnDoneDate(c); if(+d.slice(0, 4) === y) per[d] = (per[d] || 0) + 1; });
  const total = Object.values(per).reduce((a, b) => a + b, 0), mx = Math.max(1, ...Object.values(per));
  const years = [...new Set(dnAll(x).map(c => +dnDoneDate(c).slice(0, 4)))];
  const minY = Math.min(y, ...years), maxY = Math.max(+dnToday().slice(0, 4), ...years);
  const nav = (dy, on) => `<button ${on ? `onclick="dnS('${x}').year+=${dy};dnHeat('${x}')"` : 'disabled'} style="background:none;border:1px solid var(--b1);color:${on ? 'var(--t1)' : 'var(--b2)'};border-radius:7px;padding:2px 9px;cursor:${on ? 'pointer' : 'default'};font-family:inherit">${dy < 0 ? '◀' : '▶'}</button>`;
  let h = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:12px;padding:10px 10px 8px;margin-bottom:6px">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">${nav(-1, y > minY)}<b style="font-size:14px">${y}</b>${nav(1, y < maxY)}<span style="margin-left:auto;font-size:12.5px;color:var(--t3)">выполнено: <b style="color:var(--accent)">${total}</b></span></div>`;
  for(let m = 1; m <= 12; m++) {
    const days = new Date(y, m, 0).getDate();
    let cells = '';
    for(let d = 1; d <= 31; d++) {
      if(d > days) { cells += '<i></i>'; continue; }
      const ds = y + '-' + dnPad(m) + '-' + dnPad(d), n = per[ds] || 0;
      cells += n ? `<i title="${d} ${DN_MON_G[m - 1]}: ${n}" onclick="dnGoDay('${ds}','${x}')" style="background:rgba(232,197,106,${(.3 + .7 * n / mx).toFixed(2)});cursor:pointer"></i>` : '<i style="background:var(--s2)"></i>';
    }
    h += `<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px"><span onclick="dnGoMonth('${y}-${dnPad(m)}','${x}')" style="width:26px;font-size:10px;color:var(--t3);cursor:pointer;flex-shrink:0">${DN_MON[m - 1].slice(0, 3).toLowerCase()}</span><div class="dn-row" style="flex:1;display:grid;grid-template-columns:repeat(31,1fr);gap:2px">${cells}</div></div>`;
  }
  h += `<style>.dn-row i{display:block;aspect-ratio:1;border-radius:2px;max-height:12px}</style></div>`;
  el.innerHTML = h;
}
function dnToggle(x, k) { // dnToggle('2026-11') — старый вызов (кабинет)
  if(k === undefined) { k = x; x = 'c'; }
  const S = dnS(x), cab = String(k).startsWith('C:'), key = cab ? 'openC' : 'open';
  if(!S[key]) S[key] = new Set();
  S[key].has(k) ? S[key].delete(k) : S[key].add(k); dnPaint(x);
}
function dnGoMonth(k, x) {
  x = x || 'c'; const S = dnS(x);
  if(x === 'l' && dnView() === 'cab') dnSetView('date');
  if(!S.open) S.open = new Set();
  S.open.add(k.slice(0, 4)); S.open.add(k); dnPaint(x);
  const el = document.getElementById(S.pre + '-m-' + k);
  if(el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else toast('В этом месяце ничего нет');
}
function dnGoDay(ds, x) {
  x = x || 'c'; const S = dnS(x);
  if(x === 'l' && dnView() === 'cab') dnView('date', true);
  if(S.period !== 'all' && !dnPeriodOk(ds, S)) S.period = 'all';
  if(!S.open) S.open = new Set();
  S.open.add(ds.slice(0, 4)); S.open.add(ds.slice(0, 7));
  if(x === 'l') renderLobbyDone(); else if(document.getElementById('dn-wrap')) renderDone(); // перерисовать вместе со списками (период мог смениться)
  const el = document.getElementById(S.pre + '-d-' + ds); if(el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function dnReset(x) { const S = dnS(x); S.q = ''; S.period = 'all'; S.cat = ''; S.type = ''; if(x === 'l') renderLobbyDone(); else renderDone(); }
function dnMonthCards(k) { return dnFiltered(false, 'c').filter(c => dnDoneDate(c).slice(0, 7) === k).sort((a, b) => dnDoneDate(a).localeCompare(dnDoneDate(b))); }
function dnZip(k) {
  const ids = dnMonthCards(k).map(c => c.id); if(!ids.length) return;
  if(!window.mcArchive || !window.mcArchive.exportDialog) { toast('Модуль ZIP не загрузился. Обновите страницу', true); return; }
  window.mcArchive.exportDialog(ids);
}
function dnWord(k) { // месяц одним документом: каждая карточка — раздел
  dnWordList(dnMonthCards(k), 'Выполненные · ' + DN_MON[+k.slice(5) - 1] + ' ' + k.slice(0, 4), false);
}
function dnWordList(list, title, withCab) {
  if(!list.length) return;
  if(typeof mcExportCardWord !== 'function') { toast('Модуль Word не загрузился. Обновите страницу', true); return; }
  const groups = [], entries = [];
  list.forEach(c => {
    const d = dnDoneDate(c), gid = 'dn_' + c.id;
    groups.push({ id: gid, name: (c.title || '(без названия)') + ' · ' + (+d.slice(8)) + ' ' + DN_MON_G[+d.slice(5, 7) - 1] + (withCab && d.slice(0, 4) !== dnToday().slice(0, 4) ? ' ' + d.slice(0, 4) : '') + (withCab ? ' · ' + _spName(c.space_id) : '') + (c.category ? ' · ' + c.category : '') });
    const ca = (c.attachments || []).filter(a => a && a.data);
    if(ca.length || c.body) entries.push({ id: c.id, text: c.body ? String(c.body) : '📎 Вложения карточки', attachments: ca, groupId: gid, done: true });
    (c.entries || []).forEach(e => { if(e) entries.push(Object.assign({}, e, { groupId: gid })); });
  });
  mcExportCardWord(null, { id: 'dn-' + Date.now(), title, entries, entryGroups: groups, attachments: [], status: 'done' });
}

// ── Лобби «🏁 Готово»: вид «По датам / По кабинетам» (запоминается) ──
function dnView(v, quiet) {
  if(v) { DNL.view = v; try { localStorage.setItem('mc_dn_view', v); } catch(e) {} return v; }
  if(!DNL.view) { try { DNL.view = localStorage.getItem('mc_dn_view') === 'cab' ? 'cab' : 'date'; } catch(e) { DNL.view = 'date'; } }
  return DNL.view;
}
function dnSetView(v) { dnView(v); renderLobbyDone(); }

// ── Окно «⬇ Выгрузка» из лобби: формат, что выгрузить, кабинеты ──
const DNX = { fmt: 'zip', k: 'all', y: '', m: '', d: '', p1: '', p2: '', cabs: null, useF: true };
function dnxBase() { return dnLobbyBase().filter(c => !DNX.cabs.size || DNX.cabs.has(c.space_id)); }
function dnxList() {
  let l;
  if(DNX.k === 's') { const scr = new Set(dnFiltered(false, 'l').map(c => c.id)); l = dnxBase().filter(c => scr.has(c.id)); }
  else {
    l = dnxBase().filter(c => {
      const d = dnDoneDate(c);
      if(DNX.k === 'y') return d.slice(0, 4) === DNX.y;
      if(DNX.k === 'm') return d.slice(0, 7) === DNX.m;
      if(DNX.k === 'd') return d === DNX.d;
      if(DNX.k === 'p') return (!DNX.p1 || d >= DNX.p1) && (!DNX.p2 || d <= DNX.p2);
      return true;
    });
    if(DNX.useF) l = l.filter(c => dnCatTypeOk(c, DNL));
  }
  return l.sort((a, b) => dnDoneDate(a).localeCompare(dnDoneDate(b)) || String(a.title || '').localeCompare(String(b.title || ''), 'ru'));
}
function dnxOpen(fmt) {
  const base = dnLobbyBase(); if(!base.length) { toast('Нет выполненных карточек', true); return; }
  const dates = base.map(dnDoneDate).sort();
  DNX.fmt = fmt; DNX.cabs = new Set(_dnSel);
  if(!DNX.y) DNX.y = dates[dates.length - 1].slice(0, 4);
  if(!DNX.m) DNX.m = dates[dates.length - 1].slice(0, 7);
  if(!DNX.d) DNX.d = dates[dates.length - 1];
  if(!DNX.p1) { DNX.p1 = dnToday().slice(0, 8) + '01'; DNX.p2 = dnToday(); }
  let ov = document.getElementById('dnx-ov'); if(ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'dnx-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;font-family:inherit'); // строкой: так её находит общий «назад»
  ov.onclick = e => { if(e.target === ov) dnxClose(); };
  document.body.appendChild(ov);
  dnxPaint();
}
function dnxClose() { const ov = document.getElementById('dnx-ov'); if(ov) ov.remove(); }
function dnxSet(f, v) { DNX[f] = v; dnxPaint(); }
function dnxCab(id) { if(id === 'all') DNX.cabs.clear(); else DNX.cabs.has(id) ? DNX.cabs.delete(id) : DNX.cabs.add(id); dnxPaint(); }
function dnxPaint() {
  const ov = document.getElementById('dnx-ov'); if(!ov) return;
  const base = dnLobbyBase(), dates = base.map(dnDoneDate);
  const years = [...new Set(dates.map(d => d.slice(0, 4)))].sort().reverse(), months = [...new Set(dates.map(d => d.slice(0, 7)))].sort().reverse();
  const list = dnxList(), ncab = new Set(list.map(c => c.space_id)).size;
  const inp = 'margin-left:auto;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:7px;padding:4px 6px;font-size:12.5px;font-family:inherit;max-width:58%';
  const opt = (k, label, ctl) => `<div onclick="if(event.target.tagName!=='SELECT'&&event.target.tagName!=='INPUT')dnxSet('k','${k}')" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:9px 10px;margin-bottom:5px;border-radius:9px;cursor:pointer;border:1px solid ${DNX.k === k ? 'var(--accent)' : 'var(--b1)'};background:${DNX.k === k ? 'rgba(232,197,106,.08)' : 'transparent'};font-size:13.5px"><span style="width:13px;height:13px;border-radius:50%;flex-shrink:0;border:2px solid ${DNX.k === k ? 'var(--accent)' : 'var(--b2)'};background:${DNX.k === k ? 'radial-gradient(var(--accent) 45%,transparent 50%)' : 'none'}"></span>${label}${ctl || ''}</div>`;
  const seg = (f, t) => `<button type="button" onclick="dnxSet('fmt','${f}')" style="flex:1;padding:8px;font-size:13.5px;cursor:pointer;font-family:inherit;border:1px solid ${DNX.fmt === f ? 'var(--accent)' : 'var(--b1)'};background:${DNX.fmt === f ? 'var(--accent)' : 'var(--s2)'};color:${DNX.fmt === f ? '#0f0f0f' : 'var(--t2)'};font-weight:${DNX.fmt === f ? 700 : 400};border-radius:${f === 'zip' ? '9px 0 0 9px' : '0 9px 9px 0'}">${t}</button>`;
  const ids = [...new Set(base.map(c => c.space_id))].sort((a, b) => _spName(a).localeCompare(_spName(b), 'ru'));
  const lb = t => `<div style="font-size:11px;color:var(--t3);text-transform:uppercase;letter-spacing:.05em;margin:10px 0 6px">${t}</div>`;
  ov.innerHTML = `<div style="background:var(--s1);color:var(--t1);border:1px solid var(--b1);border-radius:14px;width:min(460px,100%);max-height:92vh;display:flex;flex-direction:column;box-sizing:border-box">
    <div style="padding:16px 18px 8px;font-size:17px;font-weight:700">⬇ Выгрузка</div>
    <div style="overflow:auto;min-height:0;padding:0 18px 4px">
      <div style="display:flex">${seg('zip', '📦 ZIP')}${seg('word', '📄 Word')}</div>
      ${lb('Что выгрузить')}
      ${opt('all', 'Весь срок')}
      ${opt('y', 'Год', `<select onchange="DNX.y=this.value;DNX.k='y';dnxPaint()" style="${inp}">${years.map(v => `<option${v === DNX.y ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${opt('m', 'Месяц', `<select onchange="DNX.m=this.value;DNX.k='m';dnxPaint()" style="${inp}">${months.map(v => `<option value="${v}"${v === DNX.m ? ' selected' : ''}>${DN_MON[+v.slice(5) - 1]} ${v.slice(0, 4)}</option>`).join('')}</select>`)}
      ${opt('d', 'День', `<input type="date" value="${DNX.d}" onchange="DNX.d=this.value;DNX.k='d';dnxPaint()" style="${inp}">`)}
      ${opt('p', 'Период', `<span style="flex-basis:100%;display:flex;gap:6px;align-items:center;padding-left:21px;box-sizing:border-box"><span style="font-size:12px;color:var(--t3)">с</span><input type="date" value="${DNX.p1}" onchange="DNX.p1=this.value;DNX.k='p';dnxPaint()" style="${inp};margin-left:0;max-width:none;flex:1;min-width:0"><span style="font-size:12px;color:var(--t3)">по</span><input type="date" value="${DNX.p2}" onchange="DNX.p2=this.value;DNX.k='p';dnxPaint()" style="${inp};margin-left:0;max-width:none;flex:1;min-width:0"></span>`)}
      ${opt('s', 'Что сейчас на экране <span style="font-size:11px;color:var(--t3)">(поиск и фильтры)</span>')}
      ${ids.length > 1 ? lb('Кабинеты') + `<div style="display:flex;flex-wrap:wrap;gap:6px">${_chipH('🗂️ Все', !DNX.cabs.size, "dnxCab('all')")}${ids.map(id => _chipH(esc(_spName(id)), DNX.cabs.has(id), `dnxCab('${id}')`)).join('')}</div>` : ''}
      ${DNX.k !== 's' ? `<label style="display:flex;gap:8px;align-items:center;margin:10px 0 4px;font-size:13px;cursor:pointer"><input type="checkbox" ${DNX.useF ? 'checked' : ''} onchange="dnxSet('useF',this.checked)"> Учитывать рубрику и тип из фильтров${DNL.cat || DNL.type ? ` <span style="color:var(--t3);font-size:12px">(${esc([DNL.cat, DNL.type === 'multi' ? 'мульти' : DNL.type === 'plain' ? 'обычные' : ''].filter(Boolean).join(', '))})</span>` : ' <span style="color:var(--t3);font-size:12px">(сейчас не выбраны)</span>'}</label>` : ''}
      <div style="font-size:12px;color:var(--t3);margin:8px 0 6px;line-height:1.5">${DNX.fmt === 'zip' ? 'Дальше откроется список карточек с галочками. В архиве — папка на каждый кабинет.' : 'Дальше откроется обычное окно Word: записи и оформление. Каждая карточка — раздел.'}</div>
    </div>
    <div style="padding:12px 18px 16px;display:flex;gap:8px;align-items:center;border-top:1px solid var(--b1)">
      <span style="flex:1;font-size:13px;color:${list.length ? 'var(--accent)' : 'var(--t3)'}">Карточек: ${list.length}${ncab > 1 ? ' · кабинетов: ' + ncab : ''}</span>
      <button onclick="dnxClose()" style="background:var(--s2);color:var(--t1);border:1px solid var(--b1);border-radius:8px;padding:9px 14px;font-size:14px;cursor:pointer;font-family:inherit">Отмена</button>
      <button onclick="dnxGo()" ${list.length ? '' : 'disabled'} style="background:var(--accent);color:#0f0f0f;border:none;border-radius:8px;padding:10px 18px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;opacity:${list.length ? 1 : .4}">Дальше</button>
    </div></div>`;
}
function dnxTitle() {
  const t = DNX.k === 'y' ? DNX.y : DNX.k === 'm' ? DN_MON[+DNX.m.slice(5) - 1] + ' ' + DNX.m.slice(0, 4) : DNX.k === 'd' ? DNX.d.split('-').reverse().join('.') :
    DNX.k === 'p' ? (DNX.p1 || '…').split('-').reverse().join('.') + '–' + (DNX.p2 || '…').split('-').reverse().join('.') : DNX.k === 's' ? 'выборка' : 'весь срок';
  return 'Выполненные · ' + t;
}
function dnxGo() {
  const list = dnxList(); if(!list.length) return;
  const title = dnxTitle(), fmt = DNX.fmt;
  dnxClose();
  if(fmt === 'word') { dnWordList(list, title, true); return; }
  if(!window.mcArchive || !window.mcArchive.exportDialog) { toast('Модуль ZIP не загрузился. Обновите страницу', true); return; }
  const cc = window._clCatColors || {}, seen = new Set(), catList = [];
  list.forEach(c => { const k = c.space_id + '||' + (c.category || ''); if(c.category && !seen.has(k)) { seen.add(k); catList.push({ name: c.category, color: cc[k] || '#e8c56a', cabinet: _spName(c.space_id) }); } });
  window.mcArchive.exportDialog(list.map(c => c.id), { list, cabName: c => _spName(c.space_id), catList, title, many: true });
}

function emptyHTML(h,p) {
  const isChat = currentSpace?.type==='family' || currentSpace?.type==='group';
  const isSpaceClosed = currentSpace?.status==='closed';
  return`<div class="empty"><div class="empty-icon">🗂️</div><h3>${h}</h3><p>${p}</p>${isSpaceClosed?'':`<button onclick="handleNewCardClick()" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:11px;padding:11px 26px;font-size:15px;font-weight:700;cursor:pointer">${isChat?'＋ Создать чат':'＋ Создать'}</button>`}</div>`;
}

function checkSVG() { return'<svg width="11" height="9" viewBox="0 0 11 9"><path d="M1 4l3 3 6-6" stroke="white" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
let chatReadMarks = {}; // cardId -> last_read_at (ISO строка) — когда я последний раз открывал этот чат
let _readMarksLoaded = false;
async function ensureChatReadMarksLoaded() {
  if(_readMarksLoaded || !currentUser?.id) return;
  _readMarksLoaded = true;
  try {
    const { data } = await sb.from('chat_read_marks').select('card_id,last_read_count').eq('user_id', currentUser.id);
    chatReadMarks = {};
    (data||[]).forEach(r => { chatReadMarks[r.card_id] = r.last_read_count||0; });
    render();
  } catch(e) { console.log('loadChatReadMarks error:', e.message); }
}
async function markChatRead(cardId) {
  if(!currentUser?.id) return;
  const count = (cards.find(c=>c.id===cardId)?.entries||[]).length;
  chatReadMarks[cardId] = count;
  render(); // сразу перерисовать список карточек, чтобы значок обновился визуально
  try {
    await sb.from('chat_read_marks').upsert({card_id: cardId, user_id: currentUser.id, last_read_count: count, last_read_at: new Date().toISOString()}, {onConflict: 'card_id,user_id'});
    if(typeof refreshChatWatchState === 'function') refreshChatWatchState();
  } catch(e) { console.log('markChatRead error:', e.message); }
}
function countUnreadEntries(card) {
  const lastReadCount = chatReadMarks[card.id] ?? 0;
  const all = card.entries||[];
  const n = Math.max(0, all.length - lastReadCount);
  if(!n) return 0;
  // тест-драйв 3, п. 0.5: свои сообщения (отправленные с другого устройства) непрочитанными не считаем; новые записи — в начале
  const me = String(localStorage.getItem('mc_current_member')||currentUser?.display_name||'').trim().toLowerCase();
  return all.slice(0, n).filter(e => !me || String(e.sessionCreator||'').trim().toLowerCase() !== me).length;
}

function cardHTML(card, isDone=false) {
  const col = catColor(card.category);
  const bg = hex2rgba(col, isDone?.09:.13);
  const border = hex2rgba(col, isDone?.2:.35);
  const _isChatSp = currentSpace?.type==='family'||currentSpace?.type==='group';
  const entries = _isChatSp ? [...(card.entries||[])] : [...(card.entries||[])].sort((a,b)=>(a.done===b.done)?0:a.done?1:-1);
  const doneEntries = entries.filter(e=>e.done).length;
  // Find nearest deadline among card and all undone entries
  const allDeadlines = [mcNearestDeadline(card)].filter(Boolean); // этап 5: у чата срок — только по открытым задачам
  const dl = allDeadlines.length ? deadlineInfo(allDeadlines[0]) : null;
  const pcls = card.priority==='urgent'?'p-urgent':card.priority==='high'?'p-high':'';
  const pBadge = card.priority==='urgent'?'🔥':card.priority==='high'?'⚡':'';
  const isExp = expandedCards.has(card.id);
  const body = card.body||'';
  const bodyHTML = body ? `<div class="card-body${isExp?' exp':''}">${esc(body)}</div>${body.length>120?`<button class="read-more" onclick="event.stopPropagation();App.toggleExpand('${card.id}')">${isExp?'Свернуть ▲':'Читать далее ▼'}</button>`:''}` : '';
  const imgs = (card.attachments||[]).filter(a=>a.type?.startsWith('image/'));
  const files = (card.attachments||[]).filter(a=>!a.type?.startsWith('image/'));
  const imgsHTML = imgs.length?`<div class="imgs">${imgs.slice(0,4).map((a,i)=>`<img class="img-t" src="${a.data}" onclick="event.stopPropagation();App.viewImg('${card.id}',${i})">`).join('')}${imgs.length>4?`<div style="width:52px;height:52px;border-radius:7px;background:rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0">+${imgs.length-4}</div>`:''}</div>`:'';
  const filesHTML = files.length?`<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">${files.map(f=>`<span class="file-chip">📎${esc(f.name.length>18?f.name.slice(0,16)+'…':f.name)}</span>`).join('')}</div>`:'';
    const isChatCard = (currentSpace?.type==='family'||currentSpace?.type==='group') && Array.isArray(card.chatParticipants);
  if(isChatCard) ensureChatReadMarksLoaded();
  const unreadCount = isChatCard ? countUnreadEntries(card) : 0;
  // В чате «невыполненные» — только реально назначенные задачи, а не любое сообщение
  const undoneCount = isChatCard
    ? entries.filter(e => e.assigned_to && (e.assigned_to==='all' ? !(e.completions||[]).every(c=>c.done) : !e.done)).length
    : entries.length - doneEntries;
  const rawEntries = card.entries||[]; // сырой порядок (новые — в начале), без пересортировки по статусу done
  const lastEntry = rawEntries.length ? rawEntries[0] : null;
  const _lpMe = lastEntry && String(lastEntry.sessionCreator||'').trim().toLowerCase() === String(localStorage.getItem('mc_current_member')||currentUser?.display_name||'').trim().toLowerCase(); // этап 5, п. 4.9: своё — «Я»
  const lastPreview = lastEntry ? `${_lpMe ? 'Я' : esc(typeof aliasedName==='function' ? aliasedName(lastEntry.sessionCreator||'') : (lastEntry.sessionCreator||''))}: ${esc((t=>t.length>50?t.slice(0,48)+'…':t)(stripTags(lastEntry.text||lastEntry.sessionNote||'📎 Вложение')))}` : '';
  const entriesHTML = isChatCard
    ? (entries.length ? `<div class="entries-mini" style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
        <div style="flex:1;min-width:0;font-size:12px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${lastPreview}</div>
        <div style="display:flex;gap:6px;flex-shrink:0;align-items:center">
          ${undoneCount>0?`<span style="font-size:10px;background:rgba(232,197,106,.15);color:var(--accent);padding:2px 7px;border-radius:9px;white-space:nowrap">☑ ${undoneCount}</span>`:''}
          ${unreadCount>0?`<span style="font-size:10px;background:var(--red);color:#fff;padding:2px 7px;border-radius:9px;font-weight:700">${unreadCount}</span>`:''}
        </div>
      </div>` : '')
    : (entries.length?`<div class="entries-mini"><div style="font-size:11px;opacity:.55;margin-bottom:2px">Записи: ${doneEntries}/${entries.length}</div>${entries.slice(0,3).map(e=>`<div class="em-row"><div class="em-cb${e.done?' on':''}" onclick="event.stopPropagation();App.toggleEntry('${card.id}','${e.id}')">${e.done?checkSVG():''}</div><span class="em-text${e.done?' done':''}">${esc((t=>t.length>40?t.slice(0,38)+'…':t)(stripTags(e.text)))}</span></div>`).join('')}${entries.length>3?`<div style="font-size:11px;opacity:.4;padding-left:20px">...+${entries.length-3}</div>`:''}</div>`:'');
  // обложка мультикарточки: каждый заголовок (раздел) с двумя невыполненными заданиями; нажатие на заголовок раскрывает/сворачивает его список
  const _isMulti = !_isChatSp && (card.entryGroups||[]).length > 0;
  let _entriesHTML = entriesHTML;
  if(_isMulti) {
    const _rowH = e => `<div class="em-row"><div class="em-cb" onclick="event.stopPropagation();App.toggleEntry('${card.id}','${e.id}')"></div><span class="em-text">${esc((t=>t.length>40?t.slice(0,38)+'…':t)(stripTags(e.text)))}</span></div>`;
    const secs = card.entryGroups.map(g => {
      const und = entries.filter(e => e.groupId===g.id && !e.done && e.text);
      if(!und.length) return '';
      const exp = window._multiExp.has(g.id);
      const shown = exp ? und : und.slice(0,2);
      const lab = und.length>2 ? `<span style="font-size:11px;font-weight:400;opacity:.6;white-space:nowrap">${exp?'свернуть ▴':`ещё (${und.length-2}) · нажми заголовок ▾`}</span>` : '';
      return `<div style="margin-bottom:6px"><div onclick="event.stopPropagation();App.toggleMultiGroup('${g.id}')" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 8px;background:${exp?'rgba(232,197,106,.18)':'rgba(255,255,255,.07)'};border-radius:7px;font-size:12px;font-weight:700;color:var(--accent);cursor:pointer"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(g.name||'Без названия')}</span>${lab}</div>${shown.map(_rowH).join('')}</div>`;
    }).join('');
    _entriesHTML = secs ? `<div class="entries-mini">${secs}</div>` : (entries.length ? `<div class="entries-mini"><div style="font-size:11px;opacity:.55">✓ Все записи выполнены</div></div>` : '');
  }
  const hist=card.history||[];
  const lastChg=hist.length?`<span style="font-size:10px;opacity:.45;margin-left:auto">${hist[hist.length-1].date}</span>`:'';

  return`<div class="card ${pcls}" style="background:${bg};border-color:${border}${isDone?';opacity:.75':''}" onclick="App.openView('${card.id}')">
<div style="display:flex;justify-content:space-between;gap:7px;align-items:flex-start">
      ${(currentSpace?.type==='family'||currentSpace?.type==='group')?'':`<button onclick="event.stopPropagation();App.togglePin('${card.id}')" title="${card.pinned?'Открепить':'Закрепить'}" style="background:none;border:none;cursor:pointer;font-size:16px;padding:0;line-height:1;flex-shrink:0;margin-top:1px;${card.pinned?'':'opacity:.28;filter:grayscale(1)'}">📌</button>`}
      <div style="flex:1;min-width:0">
        <div class="card-title" style="color:${col};${isDone?'text-decoration:line-through;opacity:.7':''}">${card.reminder?.enabled?`<span onclick="event.stopPropagation();openRemPopup('${card.id}')" style="cursor:pointer;font-size:11px;font-weight:600;color:var(--accent);margin-right:5px">🔔 ${remBadge(card.reminder)}</span>`:''}${pBadge}${esc(card.title)}</div>
        ${bodyHTML}${_entriesHTML}${imgsHTML}${filesHTML}
        <div class="card-meta">
          ${card.category?`<span class="cat-tag">${esc(card.category)}</span>`:''}
          ${typeof mcBigBadge==='function'?mcBigBadge(card):''}
          ${currentSpace?.type==='family'
            ? (card.assigned_to?`<span style="font-size:11px;background:rgba(232,197,106,.15);color:var(--accent);padding:2px 8px;border-radius:10px;display:inline-flex;align-items:center;gap:4px">${(typeof mcAvatar==='function'?mcAvatar({name:card.assigned_to,spaceId:currentSpaceId,size:15}):'👤')} ${esc(typeof aliasedName==='function'?aliasedName(card.assigned_to):card.assigned_to)}</span>`:'<span style="font-size:11px;opacity:.5">👨‍👩‍👧 Для всех</span>')
            : (card.ball==='mine'?'<span style="font-size:11px;opacity:.7">⚽ У меня</span>':card.ball==='theirs'?'<span style="font-size:11px;opacity:.7">⚽ У них'+(card.ballWho?': '+esc(card.ballWho):'')+'</span>':'')}
          ${lastChg}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0">
        <span class="badge" style="color:${col}">${ST_LABELS[card.status]||''}</span>
        ${dl&&!isDone?`<span class="dl-badge ${dl.cls}${dl.days<=3?' dl-pulse':''}" style="font-size:11px">${dl.text}</span>`:''}
        ${(currentSpace?.type!=='family'||(card.created_by&&card.created_by===localStorage.getItem('mc_current_member')))?`<button class="edit-btn" onclick="event.stopPropagation();openEdit('${card.id}')">✏️</button><button class="edit-btn" onclick="event.stopPropagation();moveCardToSpace('${card.id}')" title="Переместить в кабинет">↪️</button>`:''}
      </div>
    </div>
  </div>`;
}


// ═══════════════════════════════════════════
//  APP ACTIONS (called from inline HTML via App.*)
// ═══════════════════════════════════════════
window._multiExp = window._multiExp || new Set(); // разделы мультикарточек с раскрытым списком на обложке
const App = {
  toggleMultiGroup(gid) { if(window._multiExp.has(gid)) window._multiExp.delete(gid); else window._multiExp.add(gid); render(); },
  setCat(idx) { filterCats = []; filterCat = idx===-1 ? 'all' : cats[idx].name; render(); },
  _catHoldTimer: null,
  _dragIdx: null,
  _touchDragIdx: null, _touchStartX: 0, _touchStartY: 0, _touchDragging: false, _touchOverIdx: undefined,
  startCatDrag(idx) { App._dragIdx = idx; },
  dragCatOver(idx) { App._dragOverIdx = idx; },
  dropCat(idx) {
    if(App._dragIdx === null || App._dragIdx === idx) { App._dragIdx = null; return; }
    const moved = cats.splice(App._dragIdx, 1)[0];
    cats.splice(idx, 0, moved);
    App._dragIdx = null;
    render(); saveCatsOrder();
  },
  touchStartCat(idx, e) {
    App._touchDragIdx = idx;
    App._touchStartX = e.touches[0].clientX;
    App._touchStartY = e.touches[0].clientY;
    App._touchDragging = false;
  },
  touchMoveCat(e) {
    if(App._touchDragIdx === null) return;
    const dx = e.touches[0].clientX - App._touchStartX;
    const dy = e.touches[0].clientY - App._touchStartY;
    if(Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      App._touchDragging = true;
      const el = document.elementFromPoint(e.touches[0].clientX, e.touches[0].clientY);
      const btn = el?.closest('.cat-btn');
      if(btn) {
        const btns = [...document.querySelectorAll('#cats .cat-btn')].slice(1);
        App._touchOverIdx = btns.indexOf(btn);
      }
    }
  },
  touchEndCat(e) {
    if(App._touchDragging && App._touchDragIdx !== null && App._touchOverIdx !== undefined && App._touchOverIdx !== -1 && App._touchDragIdx !== App._touchOverIdx) {
      const moved = cats.splice(App._touchDragIdx, 1)[0];
      cats.splice(App._touchOverIdx, 0, moved);
      render(); saveCatsOrder();
    }
    App._touchDragIdx = null; App._touchDragging = false; App._touchOverIdx = undefined;
  },
  startCatHold(idx, el) {
    App._catHoldTimer = setTimeout(() => { App._catHoldTimer=null; openCatEdit(idx); }, 1200);
  },
  cancelCatHold() {
    if(App._catHoldTimer) { clearTimeout(App._catHoldTimer); App._catHoldTimer=null; }
  },
  async deleteCat(idx) {
    const cat = cats[idx]; if(!cat) return;
    const active = cards.filter(c=>c.category===cat.name && c.status!=='done');
    if(active.length) { toast('Нельзя удалить — есть ' + active.length + ' активных карточек', true); return; }
    if(!(await mcAsk('Удалить рубрику «' + cat.name + '»?', 'Удалить', 'Отмена', true))) return;
    cats.splice(idx, 1);
    if(filterCat === cat.name) filterCat = 'all';
    render();
    // Remove from DB
    const delCat = sb.from('categories').delete().eq('name', cat.name);
    (currentSpaceId ? delCat.eq('space_id', currentSpaceId) : delCat.is('space_id', null)).then(()=>{});
    local.delete('categories', cat.name);
    toast('Рубрика удалена');
  },
  toggleExpand(id) { expandedCards.has(id)?expandedCards.delete(id):expandedCards.add(id); render(); },
  viewImg(cardId,i) {
    const card=cards.find(c=>c.id===cardId); if(!card)return;
    const imgs=(card.attachments||[]).filter(a=>a.type?.startsWith('image/'));
    if(!imgs[i])return;
    const img=document.getElementById('viewer-img');
    img.src=imgs[i].data;
    img.style.transform='scale(1)';
    imgScale=1;
    document.getElementById('img-viewer').style.display='flex';
    history.pushState({app:true,viewer:true},'');
  },
  openView(id) { openView(id); },
  toggleDone(id) { toggleDone(id); },
 async togglePin(id) {
    const card = cards.find(c=>c.id===id); if(!card) return;
    if(card.pinned && typeof mcShareConfirmUnpin==='function' && !(await mcShareConfirmUnpin(id))) return; // открыта другим — предупредить
    card.pinned = !card.pinned;
    if(!card.pinned && (card.entries||[]).length>0 && (card.entries||[]).every(e=>e.done)) card.status='done';
    render(); dbUpdate(card);
    toast(card.pinned?'📌 Закреплено':'Откреплено');
  },
  toggleEntry(cardId,entryId) {
    if(currentSpace?.type==='family') {
      const card = cards.find(c=>c.id===cardId);
      if(card?.assigned_to) {
        const myName = currentUser?.display_name||'';
        if(myName.toLowerCase() !== card.assigned_to.toLowerCase()) {
          toast('Эта задача для ' + card.assigned_to, true); return;
        }
      }
    }
    toggleEntry(cardId,entryId);
  },
};

function closeImgViewer() { document.getElementById('img-viewer').style.display='none'; imgScale=1; imgTransX=0; imgTransY=0; }

function saveCatsOrder() {
  const key = 'mc_cats_order_' + (currentSpaceId||'personal');
  localStorage.setItem(key, JSON.stringify(cats.map(c=>c.name)));
}

function applyCatsOrder() {
  const key = 'mc_cats_order_' + (currentSpaceId||'personal');
  const order = JSON.parse(localStorage.getItem(key)||'[]');
  if(!order.length) return;
  cats.sort((a,b) => {
    const ia = order.indexOf(a.name), ib = order.indexOf(b.name);
    if(ia===-1&&ib===-1) return 0;
    if(ia===-1) return 1;
    if(ib===-1) return -1;
    return ia-ib;
  });
}

// Pinch zoom for image viewer
let imgScale=1, imgLastDist=0;
(function setupImgZoom(){
  const viewer=document.getElementById('img-viewer');
  const img=document.getElementById('viewer-img');
  viewer.addEventListener('touchstart',e=>{
    if(e.touches.length===2)
      imgLastDist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  },{passive:true});
  viewer.addEventListener('touchmove',e=>{
    if(e.touches.length===2){
      e.preventDefault();
      const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
      imgScale=Math.min(Math.max(0.5,imgScale*(d/imgLastDist)),6);
      imgLastDist=d;
      img.style.transform=`scale(${imgScale})`;
    }
  },{passive:false});
  viewer.addEventListener('click',e=>{if(e.target===viewer)closeImgViewer();});
})();
function handleAllCatClick() {
  if(sfPersonal()) { if(filterCat !== 'all') { App.setCat(-1); return; } sfOpen(); return; } // личный кабинет: окно «Рубрики | Фильтр»
  if(filterCat === 'all') {
    toggleCatsDropdown();
  } else {
    App.setCat(-1);
  }
}
function toggleCatsDropdown() {
  const dropdown = document.getElementById('cats-dropdown');
  const catsBar = document.getElementById('cats');
  if(!dropdown) return;
  if(dropdown.style.display !== 'none') { dropdown.style.display = 'none'; return; }
  dropdown.dir = currentLang === 'he' ? 'rtl' : 'ltr'; // кружок сам встанет с нужной стороны
  // Fill with categories
  const all = filterCat==='all' && !filterCats.length;
  let html = `<button class="cat-btn${all?' on':''}" style="display:block;width:100%;text-align:left;${all?'border-color:rgba(255,255,255,.25)':''}" onclick="App.setCat(-1);document.getElementById('cats-dropdown').style.display='none'">Все</button>`;
  cats.forEach((c,i) => {
    const col = c.color||'#888';
    const active = filterCat===c.name;
   html += `<button class="cat-btn${active?' on':''}" style="display:block;width:100%;text-align:left;background:${active?hex2rgba(col,.15):'transparent'};border-color:${active?hex2rgba(col,.5):'rgba(255,255,255,.08)'}" onclick="App.setCat(${i});document.getElementById('cats-dropdown').style.display='none'"><span class="cat-dot" style="display:inline-block;vertical-align:middle;margin-inline-end:6px;background:${col}"></span>${esc(c.name)}</button>`;
  });
  if(!(currentSpace?.type==='family'||currentSpace?.type==='group')) html += `<button class="cat-btn" style="display:block;width:100%;text-align:left;margin-top:4px;color:var(--accent)" onclick="event.stopPropagation();catMultiOpen()">☑ Выбрать несколько…</button>`;
  dropdown.innerHTML = html;
  // Position below cats bar
  const rect = catsBar.getBoundingClientRect();
  dropdown.style.top = (rect.bottom + window.scrollY) + 'px';
  dropdown.style.left = rect.left + 'px';
  dropdown.style.display = 'block';
  // Close on outside click
  setTimeout(()=>document.addEventListener('click', function h(e){
    if(!dropdown.contains(e.target)){dropdown.style.display='none';document.removeEventListener('click',h);}
  }), 150);
}
// ── Окно «Напоминание» по нажатию на 🔔 в плитке карточки ──
function openRemPopup(cardId) {
  const card = (cards||[]).find(c => c.id === cardId); if(!card) return;
  const r = card.reminder || {};
  let freq = ['daily','weekly','custom','monthly'].includes(r.freq) ? r.freq : 'daily';
  let days = Array.isArray(r.days) ? [...r.days] : [];
  let hour = Number.isInteger(r.hour) ? r.hour : 9;
  let monthDay = Number.isInteger(r.monthDay) ? r.monthDay : 1;
  if(freq === 'weekly') days = [Number.isInteger(days[0]) ? days[0] : 0];
  document.getElementById('rem-pop-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'rem-pop-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.addEventListener('click', e => { if(e.target === ov) ov.remove(); });
  const FREQS = [['daily','Каждый день'],['weekly','Раз в неделю'],['custom','Свои дни'],['monthly','Раз в месяц']];
  const DAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const selStyle = 'background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:7px 10px;font-size:14px;color:var(--t1);font-family:inherit';
  const hours = Array.from({length:24}, (_, h) => `<option value="${h}">${String(h).padStart(2,'0')}:00</option>`).join('');
  const mdays = Array.from({length:31}, (_, i) => `<option value="${i+1}">${i+1}</option>`).join('');
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:360px;width:100%;max-height:calc(100vh - 40px);overflow-y:auto;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:4px">🔔 Напоминание</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:14px;word-break:break-word" dir="auto">${esc(card.title)}</div>
    <div class="seg" id="rp-freq" style="flex-wrap:wrap">${FREQS.map(f => `<button type="button" class="seg-btn" data-f="${f[0]}" style="flex:1 1 45%">${f[1]}</button>`).join('')}</div>
    <div id="rp-days" class="days" style="margin-top:10px">${DAYS.map((d, i) => `<button type="button" class="day-btn" data-d="${i}">${d}</button>`).join('')}</div>
    <div id="rp-md" style="display:none;align-items:center;gap:8px;margin-top:10px"><span style="font-size:13px;color:var(--t2)">Число месяца</span><select id="rp-md-sel" style="${selStyle}">${mdays}</select></div>
    <div style="display:flex;align-items:center;gap:8px;margin-top:10px"><span style="font-size:13px;color:var(--t2)">Время напоминания</span><select id="rp-hour" style="${selStyle}">${hours}</select></div>
    <div style="display:flex;gap:8px;margin-top:18px">
      <button type="button" id="rp-cancel" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;font-size:13px;cursor:pointer;font-family:inherit">Отмена</button>
      <button type="button" id="rp-save" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">Сохранить</button>
    </div>
    <button type="button" id="rp-off" style="width:100%;margin-top:10px;background:none;border:1px solid rgba(232,96,96,.3);color:var(--red);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Выключить напоминание</button>
  </div>`;
  document.body.appendChild(ov);
  const q = s => ov.querySelector(s);
  const paint = () => {
    ov.querySelectorAll('#rp-freq .seg-btn').forEach(b => b.classList.toggle('on', b.dataset.f === freq));
    q('#rp-days').style.display = (freq === 'custom' || freq === 'weekly') ? 'flex' : 'none';
    ov.querySelectorAll('#rp-days .day-btn').forEach(b => b.classList.toggle('on', days.includes(+b.dataset.d)));
    q('#rp-md').style.display = freq === 'monthly' ? 'flex' : 'none';
  };
  q('#rp-md-sel').value = String(monthDay);
  q('#rp-hour').value = String(hour);
  q('#rp-freq').addEventListener('click', e => {
    const b = e.target.closest('.seg-btn'); if(!b) return;
    freq = b.dataset.f;
    if(freq === 'weekly') days = [Number.isInteger(days[0]) ? days[0] : 0];
    paint();
  });
  q('#rp-days').addEventListener('click', e => {
    const b = e.target.closest('.day-btn'); if(!b) return;
    const d = +b.dataset.d;
    if(freq === 'weekly') days = [d];
    else { const i = days.indexOf(d); if(i >= 0) days.splice(i, 1); else { days.push(d); days.sort(); } }
    paint();
  });
  q('#rp-md-sel').addEventListener('change', e => { monthDay = parseInt(e.target.value, 10) || 1; });
  q('#rp-hour').addEventListener('change', e => { hour = parseInt(e.target.value, 10); });
  q('#rp-cancel').addEventListener('click', () => ov.remove());
  q('#rp-save').addEventListener('click', async () => {
    if(freq === 'custom' && !days.length) { toast('Выбери хотя бы один день', true); return; }
    card.reminder = { ...(card.reminder||{}), enabled: true, freq, days, hour, monthDay };
    ov.remove(); render();
    try { await dbUpdate(card); toast('✓ Напоминание сохранено'); } catch(e) { toast('Ошибка синхронизации', true); }
  });
  q('#rp-off').addEventListener('click', async () => {
    card.reminder = { ...(card.reminder||{}), enabled: false };
    ov.remove(); render();
    try { await dbUpdate(card); toast('Напоминание выключено'); } catch(e) { toast('Ошибка синхронизации', true); }
  });
  paint();
}

