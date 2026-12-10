// ═══════════════════════════════════════════
//  INDEXEDDB — LOCAL STORAGE
// ═══════════════════════════════════════════
const DB_NAME = 'mycards-db', DB_VER = 4;
let db = null;

function catKey(spaceId, name) { return (spaceId || 'personal') + '||' + name; }

function openDB() {
  return new Promise((resolve, reject) => {
    if (db) { resolve(db); return; }
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      const d = e.target.result;
     if (!d.objectStoreNames.contains('cards')) d.createObjectStore('cards', {keyPath:'id'});
      if (d.objectStoreNames.contains('categories')) d.deleteObjectStore('categories');
      d.createObjectStore('categories', {keyPath:'catKey'});
     if (!d.objectStoreNames.contains('queue')) d.createObjectStore('queue', {keyPath:'id', autoIncrement:true});
if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', {keyPath:'key'});
if (!d.objectStoreNames.contains('offline_files')) d.createObjectStore('offline_files', {keyPath:'tempId'});
if (!d.objectStoreNames.contains('events')) d.createObjectStore('events', {keyPath:'id'});
    };
    req.onsuccess = e => { db = e.target.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}

async function dbLocal(store, mode, fn) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const s = tx.objectStore(store);
    const req = fn(s);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const local = {
  getAll: store => dbLocal(store, 'readonly', s => s.getAll()),
  put: (store, val) => dbLocal(store, 'readwrite', s => s.put(val)),
  delete: (store, key) => dbLocal(store, 'readwrite', s => s.delete(key)),
  clear: store => dbLocal(store, 'readwrite', s => s.clear()),
  putAll: async (store, items) => {
    const d = await openDB();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(store, 'readwrite');
      const s = tx.objectStore(store);
      items.forEach(item => s.put(item));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  },
  getMeta: key => dbLocal('meta', 'readonly', s => s.get(key)).then(r => r?.value),
  setMeta: (key, value) => dbLocal('meta', 'readwrite', s => s.put({key, value})),
};

// ═══════════════════════════════════════════
//  SYNC QUEUE
// ═══════════════════════════════════════════
async function queueOp(op) {
  // op = {type:'insert'|'update'|'delete', data, timestamp}
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('queue', 'readwrite');
    const s = tx.objectStore('queue');
    const req = s.add({...op, timestamp: Date.now()});
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getQueue() {
  return dbLocal('queue', 'readonly', s => s.getAll());
}

async function clearQueueItem(id) {
  return dbLocal('queue', 'readwrite', s => s.delete(id));
}

let _queuePromise = null;
function processSyncQueue() {
  if (!navigator.onLine) return Promise.resolve();
  if (!_queuePromise) _queuePromise = _processSyncQueueInner().finally(() => { _queuePromise = null; });
  return _queuePromise;
}
async function _processSyncQueueInner() {
  const queue = await getQueue();
  if (!queue.length) return;
  console.log(`Syncing ${queue.length} pending operations...`);
  // каждая правка карточки хранит её целиком — достаточно отправить последнюю для каждой карточки
  const lastUpdate = {};
  queue.forEach((o, i) => { if (o.type === 'update' && o.data) lastUpdate[o.data.id] = i; });
  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    try {
      if (op.type === 'update' && lastUpdate[op.data.id] !== i) { await clearQueueItem(op.id); continue; }
      if (op.type === 'insert') {
        const {error} = await sb.from('cards').insert(op.data);
        if (error && error.code !== '23505') throw error; // ignore duplicate
        await clearQueueItem(op.id); saveCardBase(op.data);
        continue;
      } else if (op.type === 'update') {
        const merged = await mergeCardEntries(op.data);
        if (merged) op.data.entries = merged;
        const {id, ...data} = op.data;
        const {error} = await sb.from('cards').update(data).eq('id', id);
        if (error) throw error;
        await clearQueueItem(op.id); saveCardBase(op.data);
        continue;
      } else if (op.type === 'delete') {
        const {error} = await sb.from('cards').delete().eq('id', op.data.id);
        if (error) throw error;
      } else if (op.type === 'insert_cat') {
        const {catKey: _ck, ...catSrv} = op.data; // catKey — только локальный ключ, на сервере такого столбца нет
        const {error} = await sb.from('categories').insert(catSrv);
        if (error && error.code !== '23505') throw error;
      } else if (op.type === 'insert_event') {
        const {error} = await sb.from('events').insert(op.data);
        if (error && error.code !== '23505') throw error;
      } else if (op.type === 'update_event') {
        const {id, ...data} = op.data;
        const {error} = await sb.from('events').update(data).eq('id', id);
        if (error) throw error;
      } else if (op.type === 'delete_event') {
        const {error} = await sb.from('events').delete().eq('id', op.data.id);
        if (error) throw error;
      }
      await clearQueueItem(op.id);
    } catch(e) {
      console.log('Sync error for op', op.type, e.message);
    }
  }
  setSyncDot('ok');
}

// ═══════════════════════════════════════════
//  ONLINE/OFFLINE EVENTS
// ═══════════════════════════════════════════
window.addEventListener('online', async () => {
  setSyncDot('sync');
  await processSyncQueue();
  await syncOfflineFiles();
  await syncFromServer();
  setSyncDot('ok');
});
window.addEventListener('offline', () => setSyncDot('err'));
async function loadData() {
  setSyncDot('sync');
  // 1. Show local data immediately
  try {
 const [_allLocalCards, _allLocalCats] = await Promise.all([local.getAll('cards'), local.getAll('categories')]);
    const localCards = _allLocalCards.filter(c => c.space_id === (currentSpaceId||'personal'));
    const localCats = _allLocalCats.filter(c => (c.space_id||'personal') === (currentSpaceId||'personal'));
    if (localCards.length || localCats.length) {
      cards = localCards.sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||''));
      cats = localCats || [];
      render();
    } else {
      document.getElementById('scroll').innerHTML='<div class="loading"><div class="spinner"></div><span>Загрузка...</span></div>';
    }
  } catch(e) {
    document.getElementById('scroll').innerHTML='<div class="loading"><div class="spinner"></div><span>Загрузка...</span></div>';
  }
 // 2. Sync from server
  await syncFromServer();
  // 3. Фоновая предзагрузка карточек всех кабинетов в кэш (для мгновенного переключения)
  prefetchAllSpaces();
}

const PREFETCH_ALL_SPACES_ENABLED = false; // временно выключено — экономим egress-трафик Supabase, вернуть true когда лимит снимется

async function prefetchAllSpaces() {
  if (!PREFETCH_ALL_SPACES_ENABLED) return;
  if (!navigator.onLine) return;
  if (typeof spaces === 'undefined' || !spaces || !spaces.length) return;
  setSyncDot('sync'); // держим индикатор «синим», пока не закэшируем все кабинеты
  try {
   const ids = spaces.map(s => s.id);
    const { data, error } = await sb.from('cards').select('*').in('space_id', ids);
    if (!error && data) {
      const others = data.filter(c => c.space_id !== (currentSpaceId||'personal'));
      if (others.length) await local.putAll('cards', others);
    }
    const { data: catsData, error: catsErr } = await sb.from('categories').select('*').in('space_id', ids);
    if (!catsErr && catsData?.length) {
      await local.putAll('categories', catsData.map(c => ({...c, catKey: catKey(c.space_id, c.name)})));
    }
    const { data: evData, error: evErr } = await sb.from('events').select('*').in('space_id', ids);
    if (!evErr && evData?.length) {
      await local.putAll('events', evData);
    }
  } catch (e) { /* тихо */ }
  setSyncDot('ok'); // теперь все кабинеты в кэше — можно уходить в офлайн
}

async function syncFromServer() {
  if (!navigator.onLine) { setSyncDot('err'); render(); return; }
  try {
  await processSyncQueue();
  const spaceIdForQuery = currentSpaceId || 'personal';
    let cardsQuery = sb.from('cards').select('*').order('created_at',{ascending:false}).eq('space_id', spaceIdForQuery);
    let catsQuery = sb.from('categories').select('*').eq('space_id', spaceIdForQuery);
    const [cr,kr] = await Promise.all([cardsQuery, catsQuery]);
    if(cr.error) throw cr.error;
    if(kr.error) throw kr.error;
    // обновляем в кэше только текущий кабинет; карточки других кабинетов оставляем
    const _allLocal = await local.getAll('cards');
    const _keep = _allLocal.filter(c => c.space_id !== spaceIdForQuery);
    await local.clear('cards');
    if(_keep.length) await local.putAll('cards', _keep);
    if(cr.data?.length) await local.putAll('cards', cr.data);
    await saveCardBases(cr.data);
  const _allLocalCats = await local.getAll('categories');
    const _keepCats = _allLocalCats.filter(c => c.space_id !== currentSpaceId);
    await local.clear('categories');
    if(_keepCats.length) await local.putAll('categories', _keepCats);
    if(kr.data?.length) await local.putAll('categories', kr.data.map(c => ({...c, catKey: catKey(c.space_id, c.name)})));
    cards = cr.data||[];
    cats = kr.data || [];
    // рубрики, которые не дошли до сервера: у невыполненных карточек есть рубрика, а в списке её нет → создаём заново
    try {
      const _fam = currentSpace?.type === 'family' || currentSpace?.type === 'group'; // только личные кабинеты
      const _isChat = c => Array.isArray(c.chatParticipants) && c.chatParticipants.length > 0;
      const _have = new Set(cats.map(c => c.name));
      const _miss = _fam ? [] : [...new Set(cards.filter(c => c.status !== 'done' && c.category && !_isChat(c)).map(c => c.category))].filter(n => !_have.has(n));
      if(_miss.length) {
        const _pal = (typeof COLORS !== 'undefined' && COLORS.length) ? COLORS : ['#e8c56a','#5b9ee8','#5bb87a','#a07de8','#e88a3a','#e85bb0','#5bc8e8'];
        const _used = new Set(cats.map(c => c.color));
        for(const n of _miss) { const col = _pal.find(c => !_used.has(c)) || _pal[cats.length % _pal.length]; _used.add(col); const nc = {name: n, color: col}; cats.push(nc); await dbAddCat(nc); }
        console.log('Восстановлены рубрики:', _miss);
      }
    } catch(_e) {}
    const todayStr = new Date().toISOString().slice(0,10);
cards.forEach(c => { if(c.deadline===todayStr && !c.today) c.today = true; });
applyCatsOrder(); setSyncDot('ok'); render(); startIntervalReminders();
  } catch(e) {
    console.log('Server sync error:', e.message);
    setSyncDot('err');
    // Still render what we have (even if empty)
    if (!cats.length) cats = [{name:'Работа',color:'#e8c56a'},{name:'Личное',color:'#5b9ee8'},{name:'Проекты',color:'#5bb87a'}];
    render();
  }
}
// ═══════════════════════════════════════════
//  СЛИЯНИЕ ЗАПИСЕЙ (защита от потери данных при правках с двух устройств)
// ═══════════════════════════════════════════
function stableStr(v) {
  if(v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if(Array.isArray(v)) return '[' + v.map(stableStr).join(',') + ']';
  return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableStr(v[k])).join(',') + '}';
}
function entryHash(e) {
  const s = stableStr(e); let h = 5381;
  for(let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h + ':' + s.length;
}
function cardBaseMap(card) {
  const m = {};
  (card.entries || []).forEach(e => { if(e && e.id) m[e.id] = entryHash(e); });
  return m;
}
async function pendingCardIds() {
  try {
    const q = await getQueue();
    return new Set(q.filter(o => (o.type === 'update' || o.type === 'insert') && o.data && o.data.id).map(o => o.data.id));
  } catch(e) { return new Set(); }
}
async function saveCardBase(card) {
  try {
    if((await pendingCardIds()).has(card.id)) return;
    await local.setMeta('base:' + card.id, cardBaseMap(card));
  } catch(e) {}
}
async function saveCardBases(list) {
  try {
    if(!list || !list.length) return;
    const pend = await pendingCardIds();
    const items = list.filter(c => !pend.has(c.id)).map(c => ({ key: 'base:' + c.id, value: cardBaseMap(c) }));
    if(items.length) await local.putAll('meta', items);
  } catch(e) {}
}

async function mergeCardEntries(card) {
   try {
    const { data: srv, error } = await sb.from('cards').select('entries').eq('id', card.id).maybeSingle();
    if(error || !srv) return null;
    const base = (await local.getMeta('base:' + card.id)) || null;
    const L = card.entries || [], S = srv.entries || [];
    const lm = new Map(L.filter(e => e && e.id).map(e => [e.id, e]));
    const sm = new Map(S.filter(e => e && e.id).map(e => [e.id, e]));
    const front = [], rest = [];
    L.forEach(l => {
      if(!l || !l.id || sm.has(l.id)) return;
      const b = base ? base[l.id] : undefined;
      if(b === undefined || entryHash(l) !== b) front.push(l);   // новая или изменённая у меня; иначе её удалили на другом устройстве
    });
    S.forEach(s => {
      if(!s || !s.id) { rest.push(s); return; }
      const l = lm.get(s.id), b = base ? base[s.id] : undefined;
      if(!l) {
        if(b === undefined || entryHash(s) !== b) rest.push(s);  // новая на сервере или изменена там; иначе я её удалила
      } else {
        const hl = entryHash(l), hs = entryHash(s);
        if(hl === hs) rest.push(l);
        else if(b !== undefined && hs === b) rest.push(l);       // менялась только у меня
        else if(b !== undefined && hl === b) rest.push(s);       // менялась только на другом устройстве
        else rest.push(l);                                       // менялась на обоих — побеждает это устройство
      }
    });
    const out = [...front, ...rest];
        return out;
  } catch(e) { return null; }
}
async function dbInsert(card) {
  await local.put('cards', card);
  const rc = window.mcPendStrip ? window.mcPendStrip(card) : card; // файлы, что ещё грузятся, на сервер не уходят
  if (navigator.onLine) {
    setSyncDot('sync');
    const {error}=await sb.from('cards').insert(rc);
    if(!error) saveCardBase(rc);
    if(error){ if(error.code!=='23505') await queueOp({type:'insert',data:rc}); setSyncDot('err'); }
    else setSyncDot('ok');
  } else { await queueOp({type:'insert',data:rc}); setSyncDot('err'); }
}

async function dbUpdate(card) {
  await local.put('cards', card);
  if (navigator.onLine) {
    setSyncDot('sync');
    const merged = await mergeCardEntries(card);
    if(merged && stableStr(merged) !== stableStr(card.entries || [])) {
      card.entries = merged;
      await local.put('cards', card);
      if(typeof render === 'function') render();
    }
    const rc = window.mcPendStrip ? window.mcPendStrip(card) : card; // файлы, что ещё грузятся, на сервер не уходят
    const {id,...d}=rc; const {error}=await sb.from('cards').update(d).eq('id',id);
    if(error){ await queueOp({type:'update',data:rc}); setSyncDot('err'); }
    else { saveCardBase(rc); setSyncDot('ok'); }
  } else { await queueOp({type:'update',data:window.mcPendStrip ? window.mcPendStrip(card) : card}); setSyncDot('err'); }
}

async function dbDelete(id) {
  // Удаляем файлы из Storage
  const card = cards.find(c=>c.id===id);
  if(card && navigator.onLine) {
    const allAtts = [
      ...(card.attachments||[]),
      ...(card.entries||[]).flatMap(e=>[...(e.attachments||[]),...(e.sessionAtts||[])])
    ].filter(a=>a.data);
    for(const att of allAtts) {
      try {
      if(att.data.includes('supabase')) {
  const path = att.data.split('/attachments/')[1];
  if(path) await sb.storage.from('attachments').remove([path]);
}
// base64 файлы просто не сохраняем — они исчезнут вместе с карточкой
      } catch(e) {}
    }
  }
  await local.delete('cards', id);
  if (navigator.onLine) {
    setSyncDot('sync');
    const {error}=await sb.from('cards').delete().eq('id',id);
    if(error){ await queueOp({type:'delete',data:{id}}); setSyncDot('err'); }
    else setSyncDot('ok');
  } else { await queueOp({type:'delete',data:{id}}); setSyncDot('err'); }
}

async function dbAddCat(cat) {
  const catWithSpace = {...cat, space_id: currentSpaceId||'personal'};
  catWithSpace.catKey = catKey(catWithSpace.space_id, catWithSpace.name);
  await local.put('categories', catWithSpace);
  if (navigator.onLine) {
    const {catKey: _ck, ...catSrv} = catWithSpace; // catKey — только локальный ключ, на сервере такого столбца нет (иначе рубрика не сохраняется и пропадает)
    const {error}=await sb.from('categories').insert(catSrv);
    if(error && error.code!=='23505') {
      console.log('dbAddCat error:', error.code, error.message);
      if(typeof toast === 'function') toast('Рубрика «' + cat.name + '» не сохранилась на сервере: ' + (error.message || error.code), true);
      await queueOp({type:'insert_cat',data:catWithSpace});
    }
  } else { await queueOp({type:'insert_cat',data:catWithSpace}); }
}

// ═══════════════════════════════════════════
//  REALTIME — AUTO SYNC CARDS
// ═══════════════════════════════════════════
let realtimeCardChannel = null;

function subscribeRealtimeCards(spaceId) {
  unsubscribeRealtimeCards();
  realtimeCardChannel = sb.channel('cards:' + spaceId)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'cards',
      filter: `space_id=eq.${spaceId}`
    }, payload => handleRealtimeCard(payload))
    .subscribe();
}

function unsubscribeRealtimeCards() {
  if(realtimeCardChannel) { sb.removeChannel(realtimeCardChannel); realtimeCardChannel = null; }
}

let realtimeSpacesChannel = null;
function subscribeRealtimeSpaces() {
  if(realtimeSpacesChannel) return; // уже подписаны, повторно не нужно
  realtimeSpacesChannel = sb.channel('spaces:all')
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'spaces'
    }, payload => handleRealtimeSpace(payload))
    .subscribe();
}
function unsubscribeRealtimeSpaces() {
  if(realtimeSpacesChannel) { sb.removeChannel(realtimeSpacesChannel); realtimeSpacesChannel = null; }
}

function handleRealtimeSpace(payload) {
  const { new: n, old: o } = payload;
  if(!n || !spaces) return;
  const myId = currentUser?.id;
  const wasInvited = (o?.pendingInvites||[]).some(p=>p.user_id===myId);
  const isInvited = (n.pendingInvites||[]).some(p=>p.user_id===myId);
  if(myId && isInvited && !wasInvited) {
    const idxNew = spaces.findIndex(s=>s.id===n.id);
    if(idxNew===-1) spaces.push(n); else spaces[idxNew]=n;
    localStorage.setItem('mc_spaces', JSON.stringify(spaces));
    if(typeof renderSpacesList === 'function' && document.getElementById('space-selector')?.style.display !== 'none') renderSpacesList();
    const invite = n.pendingInvites.find(p=>p.user_id===myId);
    if(typeof showChatNotice === 'function') showChatNotice('👋 Приглашение в общий кабинет', `${invite.invitedBy} зовёт тебя в «${n.name}»`, null);
  }
  const idx = spaces.findIndex(s => s.id === n.id);
  if(idx === -1) return; // кабинет не в моём списке — не моё дело
  const wasClosed = spaces[idx].status === 'closed';
  const previousMembers = spaces[idx].members; // кэш клиента ДО обновления — payload.old от Supabase может не содержать старых значений
  spaces[idx] = { ...spaces[idx], ...n };
  localStorage.setItem('mc_spaces', JSON.stringify(spaces));
  if(n.status === 'closed' && !wasClosed) {
    if(currentSpaceId === n.id) { currentSpace = spaces[idx]; render(); }
    if(typeof renderSpacesList === 'function' && document.getElementById('space-selector')?.style.display !== 'none') renderSpacesList();
    if(typeof showChatNotice === 'function') showChatNotice('🔒 Общий кабинет закрыт', `«${n.name}» закрыт и перемещён в архив`, null);
  }
  // Участник вышел из группы — живой попап владельцу
  if(n.owner_id === myId && Array.isArray(previousMembers) && Array.isArray(n.members) && n.members.length < previousMembers.length) {
    const leftMember = previousMembers.find(om => !n.members.some(nm=>nm.user_id===om.user_id));
    if(typeof showChatNotice === 'function') showChatNotice('🚪 Участник вышел', `${leftMember?.name||'Участник'} покинул(а) «${n.name}»`, null);
  }
}

async function logEvent(spaceId, spaceName, type, description, cardId, actorNameOverride) {
  try {
    const actor_name = actorNameOverride || localStorage.getItem('mc_current_member') || currentUser?.display_name || '';
    await sb.from('group_events').insert({ space_id: spaceId, space_name: spaceName, type, actor_name, description, card_id: cardId || null });
  } catch(e) { console.log('logEvent error:', e.message); }
}

function handleRealtimeCard(payload) {
  const { eventType, new: n, old: o } = payload;
  if(eventType === 'INSERT') {
    if(!cards.find(c => c.id === n.id)) { cards.unshift(n); local.put('cards', n); }
    saveCardBase(n);
} else if(eventType === 'UPDATE') {
    // статус чата ДО обновления берём из своего кэша: payload.old от Supabase приходит без полей (этап 5, п. 7.3–7.4)
    const _prevCard = cards.find(c => c.id === n.id);
    const _prevStatus = _prevCard ? (_prevCard.chatStatus || 'active') : (o && o.chatStatus);
    if(n.space_id && currentSpaceId && n.space_id !== currentSpaceId) {
      cards = cards.filter(c => c.id !== n.id); local.delete('cards', n.id); // карточку перенесли в другой кабинет
    } else {
      saveCardBase(n);
      const idx = cards.findIndex(c => c.id === n.id);
      const previousEntries = idx !== -1 ? cards[idx].entries : null; // кэш ДО обновления — payload.old может быть неполным
      if(idx !== -1) { cards[idx] = n; local.put('cards', n); }
      else { cards.unshift(n); local.put('cards', n); }
      // этап 5, п. 3.8: перерисовываем открытую карточку/чат при ЛЮБОЙ правке записей (галочка, отметка задачи), а не только при новой записи
      if(previousEntries && stableStr(n.entries||[]) !== stableStr(previousEntries) && window._openViewId === n.id && document.getElementById('view-ov')?.classList.contains('on')) {
        const _sh = document.querySelector('#view-ov .sheet'); const _st = _sh ? _sh.scrollTop : 0;
        const _drafts = [...document.querySelectorAll('#view-ov textarea, #view-ov input[type=text]')].map(x=>x.value);
        openView(n.id);
        setTimeout(()=>{
          const s2 = document.querySelector('#view-ov .sheet'); if(s2) s2.scrollTop = _st;
          [...document.querySelectorAll('#view-ov textarea, #view-ov input[type=text]')].forEach((x,i)=>{ if(_drafts[i]) x.value = _drafts[i]; });
        }, 80);
        if(typeof markChatRead === 'function') markChatRead(n.id);
      } else if(_prevCard && (n.chatStatus || 'active') !== _prevStatus && window._openViewId === n.id && document.getElementById('view-ov')?.classList.contains('on')) {
        openView(n.id); // чат закрыли/открыли, пока он открыт — сразу убираем или возвращаем строку ввода и кнопки
      }
    }
    if(_prevStatus !== undefined && (n.chatStatus || 'active') !== _prevStatus && typeof showChatNotice === 'function') {
      const myName = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
      if(n.chatStatus === 'pending_close' && isGroupOwner()) {
        showChatNotice('🔒 Запрос на закрытие чата', `«${n.title}» — просит закрыть ${n.created_by||''}`, n.id);
      } else if(n.chatStatus === 'closed') {
        showChatNotice('🔒 Чат закрыт', `«${n.title}» закрыт и перемещён в архив`, n.id);
      } else if((n.chatStatus || 'active') === 'active' && _prevStatus === 'pending_close' && isChatCreator(n)) {
        showChatNotice('❌ Запрос отклонён', `Закрытие «${n.title}» отклонено`, n.id);
      }
    }
  } else if(eventType === 'DELETE') {
    cards = cards.filter(c => c.id !== o.id);
    local.delete('cards', o.id);
  }
  render();
}
// ═══════════════════════════════════════════
//  OFFLINE FILES
// ═══════════════════════════════════════════
async function saveOfflineFile(tempId, cardId, entryId, file, base64) {
  const d = await openDB();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('offline_files', 'readwrite');
    const s = tx.objectStore('offline_files');
    const req = s.put({tempId, cardId, entryId, name:file.name, type:file.type, base64});
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function getOfflineFiles() {
  return dbLocal('offline_files', 'readonly', s => s.getAll());
}

async function deleteOfflineFile(tempId) {
  return dbLocal('offline_files', 'readwrite', s => s.delete(tempId));
}

async function syncOfflineFiles() {
  if(!navigator.onLine) return;
  const files = await getOfflineFiles();
  if(!files.length) return;
  for(const f of files) {
    try {
      const blob = await fetch(f.base64).then(r=>r.blob());
      const file = new File([blob], f.name, {type:f.type});
      const att = await uploadToStorage(file);
      // Update card entry with real URL
      const card = cards.find(c=>c.id===f.cardId);
      if(card) {
        const entries = card.entries||[];
        const entry = entries.find(e=>e.id===f.entryId);
        if(entry) {
          entry.sessionAtts = (entry.sessionAtts||[]).map(a=>a.data===f.base64?att:a);
        } else {
          card.attachments = (card.attachments||[]).map(a=>a.data===f.base64?att:a);
        }
        await dbUpdate(card);
      }
      await deleteOfflineFile(f.tempId);
    } catch(e) {
      console.log('Offline file sync error:', e.message);
    }
  }
}

