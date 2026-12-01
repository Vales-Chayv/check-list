// ═══════════════════════════════════════════
//  PWA
// ═══════════════════════════════════════════
const mf={name:'Мои карточки',short_name:'Карточки',start_url:'./',display:'standalone',background_color:'#0f0f0f',theme_color:'#0f0f0f',orientation:'portrait',icons:[{src:"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='20' fill='%230f0f0f'/><text y='.9em' font-size='80' x='10'>🗂</text></svg>",sizes:'192x192',type:'image/svg+xml',purpose:'any maskable'}]};
document.getElementById('manifest-link').href=URL.createObjectURL(new Blob([JSON.stringify(mf)],{type:'application/json'}));
let _swReg = null;
function showUpdateBar() {
  if(document.getElementById('update-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'update-bar';
  bar.style.cssText = 'position:fixed;left:50%;bottom:calc(20px + var(--safe,0px));transform:translateX(-50%);z-index:2000;background:var(--s2);border:1px solid var(--accent);border-radius:var(--r);padding:10px 14px;display:flex;align-items:center;gap:12px;box-shadow:0 6px 24px rgba(0,0,0,.5);max-width:92vw';
  bar.innerHTML = '<span style="font-size:14px;color:var(--t1)">🔄 Доступна новая версия</span><button onclick="applyUpdate()" style="background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:8px 14px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Обновить</button>';
  document.body.appendChild(bar);
}
function applyUpdate() {
  if(_swReg && _swReg.waiting) {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    _swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
  } else {
    location.reload();
  }
}
async function checkForUpdate(manual) {
  try {
    if(!_swReg) _swReg = await navigator.serviceWorker.getRegistration();
    if(_swReg) await _swReg.update();
    if(_swReg && _swReg.waiting) showUpdateBar();
    else if(manual) toast('Обновлений нет');
  } catch(e) {}
}
// В APK сайт лежит внутри приложения и обновляется отдельно: там работает только облегчённый воркер для вложений (sw-native.js), без кэша файлов сайта
const _mcNativeApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
if('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL(_mcNativeApp ? 'sw-native.js' : 'sw.js', location.href).pathname).then(reg => {
    _swReg = reg;
    if(reg.waiting && navigator.serviceWorker.controller) showUpdateBar();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing; if(!nw) return;
      nw.addEventListener('statechange', () => {
        if(nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar();
      });
    });
  }).catch(()=>{});
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type === 'OPEN_CHECKLIST') switchToChecklist();
  });
  document.addEventListener('visibilitychange', () => { if(!document.hidden) checkForUpdate(false); });
}

// Check URL param on load
function checkURLParams() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('view') === 'checklist') switchToChecklist();
}

function switchToChecklist() {
  // «Чек-лист» теперь живёт в лобби: открываем общее окно по всем кабинетам, когда кабинеты загрузились
  let tries = 0;
  (function w(){
    if(typeof spaces !== 'undefined' && spaces.length && typeof openLobbyChecklist === 'function') { openLobbyChecklist(); return; }
    if(++tries < 40) setTimeout(w, 250);
  })();
}

// ═══════════════════════════════════════════
//  ANDROID BACK BUTTON
// ═══════════════════════════════════════════
// Телефон: «Назад» = шаг назад (закрыть верхний слой → вкладка → «Все карточки» → лобби → свернуть).
// ПК (ширина ≥900): всё как раньше, ничего не меняется.
window.mcBackStepCore = function () {
  const $ = id => document.getElementById(id);
  const on = id => !!$(id) && $(id).classList.contains('on');
  // 1. диалоги и просмотрщики поверх всего
  if (window.mcExitBack && window.mcExitBack()) return true; // окно «Загрузка ещё идёт»: «назад» = «Остаться»
  if (window.mcJournalBack && window.mcJournalBack()) return true; // журнал загрузок
  if (window.mcEdBack && window.mcEdBack()) return true; // редактор фото
  if ($('edit-entry-dialog')) { closeEditEntry(true); return true; }
  if (window.mvBack && window.mvBack()) return true;
  const iv = $('img-viewer');
  if (iv && iv.style.display === 'flex') { closeImgViewer(); return true; }
  const vis = el => !!el && (el.offsetParent !== null || getComputedStyle(el).position === 'fixed') && getComputedStyle(el).display !== 'none';
  const dyn = Array.from(document.querySelectorAll('body > div[style*="z-index:2000"]')).filter(vis).pop();
  if (dyn) { dyn.remove(); return true; }
  // галерея: аудио-плеер → настройки хранения → режим выбора → само окно
  const gAud = $('gal-audio-ov'); if (gAud) { gAud.remove(); return true; }
  if ($('gal-set') && $('gal-set').classList.contains('show')) { $('gal-set').classList.remove('show'); return true; }
  if ($('gal-sheet') && $('gal-sheet').classList.contains('selmode') && on('gal-ov')) { $('gal-cancel').click(); return true; }
  if (on('gal-ov')) { closeGallery(); return true; }
  const mgo = $('media-group-ov'); if (mgo) { mgo.remove(); return true; }
  if (on('rem-ov')) { closeLobbyReminders(); return true; }
  if (on('imp-ov')) { closeImportant(); return true; }
  if (on('chk-ov')) { closeLobbyChecklist(); return true; }
  if (on('dn-ov')) { closeLobbyDone(); return true; }
  if (on('event-ov')) { closeEventModal(); return true; }
  if (on('pin-popup-ov')) { closePinPopup(); return true; }
  if (on('pin-strip-ov')) { closePinStrip(); return true; }
  if (on('ae-ov')) { closeAddEntry(); return true; }
  // 2. карточка / чат, редактирование
  if (on('view-ov')) { closeView(); return true; }
  if (on('edit-ov')) { tryClose(); return true; }
  // 3. экраны поверх кабинета
  if (on('cal-ov')) { closeCalendar(); return true; }
  if (on('calc-ov')) { closeCalcMobile(); return true; }
  if (on('my-tasks-ov')) { closeMyTasksPopup(); return true; }
  if (on('arch-ov')) { closeArchive(); return true; }
  if (on('set-ov')) { closeSettings(); return true; }
  if (on('create-space-ov')) { closeCreateSpace(); return true; }
  if (on('manage-members-ov')) { $('manage-members-ov').classList.remove('on'); return true; }
  if (on('space-member-ov')) { $('space-member-ov').classList.remove('on'); return true; }
  if (on('space-pwd-ov')) { $('space-pwd-ov').classList.remove('on'); return true; }
  // любое другое окно (поиск, галерея и т.п.): нажимаем его кнопку закрытия
  const other = Array.from(document.querySelectorAll('.overlay.on')).filter(vis).pop();
  if (other) {
    const x = Array.from(other.querySelectorAll('button')).find(b => /close|закры|cancel/i.test((b.getAttribute('onclick') || '') + ' ' + (b.title || '')) || /^[✕×]$/.test((b.textContent || '').trim()));
    if (x) x.click(); else other.classList.remove('on');
    return true;
  }
  // 4. панели А/Б в лобби и кабинете
  if (document.body.classList.contains('lobby-panels-open')) { closeLobbyPanelsSwipe(); return true; }
  // 5. кабинет: вкладка → «Все карточки» → лобби
  if (typeof currentSpaceId !== 'undefined' && currentSpaceId) {
    if (view !== 'cards') {
      view = 'cards';
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === 'cards'));
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('on', b.dataset.view === 'cards'));
      render();
      return true;
    }
    switchSpace();
    return true;
  }
  return false; // мы в лобби — дальше выход
};
// ── Обёртка: любая ошибка внутри шага не должна «убивать» кнопку назад ──
window.mcBackStep = function () {
  try { return window.mcBackStepCore(); }
  catch (e) {
    try { console.warn('[back] ошибка шага:', e); } catch (_) {}
    // аварийно закрываем всё видимое сверху
    let any = false;
    try {
      const d = Array.from(document.querySelectorAll('body > div[style*="z-index:2000"]')).pop();
      if (d) { d.remove(); any = true; }
      else {
        const o = Array.from(document.querySelectorAll('.overlay.on')).pop();
        if (o) { o.classList.remove('on'); any = true; }
      }
    } catch (_) {}
    return any;
  }
};
// «Отпечаток» экрана: если нажали «назад», а на экране ничего не изменилось — это зависший шаг
const mcBackSig = () => [
  document.querySelectorAll('.overlay.on').length, document.body.childElementCount,
  typeof currentSpaceId !== 'undefined' ? currentSpaceId : '', typeof view !== 'undefined' ? view : '',
  document.body.classList.contains('lobby-panels-open') ? 1 : 0,
  (document.getElementById('img-viewer') || {style:{}}).style.display || ''
].join('|');
let _bkLast = { sig: '', t: 0 };
const mcPush = () => { try { history.pushState({app:true}, ''); } catch (e) {} };
// Push a history state so back button can be intercepted
mcPush();
// Chrome пропускает записи истории, добавленные без касания пользователя. Поэтому после первого касания добавляем ещё одну «настоящую».
(function () {
  let armed = false;
  const arm = () => { if (armed) return; armed = true; document.removeEventListener('click', arm, true); document.removeEventListener('touchend', arm, true); mcPush(); };
  document.addEventListener('click', arm, true);
  document.addEventListener('touchend', arm, true);
})();
// после «Выйти» любое касание возвращает защиту: приложение снова не закроется случайно
document.addEventListener('click', () => { if (window._mcExitOK) { window._mcExitOK = false; mcPush(); } }, true);
window.addEventListener('popstate', e => {
  if (window.innerWidth < 900) {
    // телефон в браузере/PWA: один шаг назад; в лобби — выходим как обычно
    const before = mcBackSig(), now = Date.now();
    let handled = false;
    try { handled = window.mcBackStep(); } catch (err) { handled = false; }
    if (handled) {
      const after = mcBackSig();
      const stuck = after === before && _bkLast.sig === after && now - _bkLast.t < 3000;
      _bkLast = { sig: after, t: now };
      if (stuck) return;       // дважды подряд «назад» и ничего не изменилось — не держим, даём выйти
      mcPush();
    } else {
      // лобби: если загрузка не закончена, спрашиваем, выходить ли
      if (window.mcPendBusy && window.mcPendBusy() && !window._mcExitOK) { mcPush(); if (window.mcExitAsk) window.mcExitAsk(); return; }
      // иначе сворачиваем накопленные записи, следующее «назад» закроет приложение
      setTimeout(() => { try { if (history.state && history.state.app) history.back(); } catch (_) {} }, 0);
    }
    return;
  }
  // ПК: прежнее поведение
  if(document.getElementById('ae-ov').classList.contains('on')) { closeAddEntry(); history.pushState({app:true},''); return; }
  if(document.getElementById('view-ov').classList.contains('on')) { closeView(); history.pushState({app:true},''); return; }
  if(document.getElementById('edit-ov').classList.contains('on')) { tryClose(); history.pushState({app:true},''); return; }
  if(document.getElementById('arch-ov').classList.contains('on')) { closeArchive(); history.pushState({app:true},''); return; }
  if(document.getElementById('set-ov').classList.contains('on')) { closeSettings(); history.pushState({app:true},''); return; }
  if(document.getElementById('img-viewer').style.display==='flex') { closeImgViewer(); history.pushState({app:true},''); return; }
  // Nothing open — push state again to prevent exit
  history.pushState({app:true}, '');
});

// ── Приложение (APK): системная кнопка/жест «назад» приходит сюда напрямую, без истории браузера ──
(function () {
  const cp = window.Capacitor;
  let native = false;
  try { native = !!(cp && typeof cp.isNativePlatform === 'function' && cp.isNativePlatform()); } catch (e) {}
  const App = native && cp.Plugins && cp.Plugins.App;
  if (!App || typeof App.addListener !== 'function') return; // старое приложение или браузер — работает прежний способ
  window.mcAppMinimize = () => { try { App.minimizeApp(); } catch (e) { try { App.exitApp(); } catch (_) {} } };
  window.mcAppExit = async () => {
    try { if (window.mcKeepOff) await window.mcKeepOff(); } catch (e) {}
    try { App.exitApp(); } catch (e) {}
  };
  try {
    App.addListener('backButton', () => {
      let handled = false;
      const before = mcBackSig(), now = Date.now();
      try { handled = window.mcBackStep(); } catch (e) { handled = false; }
      if (handled) {
        const after = mcBackSig();
        const stuck = after === before && _bkLast.sig === after && now - _bkLast.t < 3000;
        _bkLast = { sig: after, t: now };
        if (!stuck) return;            // шаг назад выполнен
      }
      // мы в лобби (или «назад» завис)
      if (window.mcPendBusy && window.mcPendBusy() && window.mcExitAsk) { window.mcExitAsk(); return; }
      window.mcAppMinimize();
    });
  } catch (e) { console.warn('[back] слушатель не установлен', e); }
})();

// ═══════════════════════════════════════════
//  LOCK (personal space password — handled by spaces)
// ═══════════════════════════════════════════
const PWD='mc_pwd';
function onLockInput(){document.getElementById('lock-btn').disabled=!document.getElementById('lock-inp').value;document.getElementById('lock-err').textContent='';document.getElementById('lock-inp').classList.remove('err');}
function toggleLockEye(){const i=document.getElementById('lock-inp'),h=i.type==='password';i.type=h?'text':'password';document.getElementById('lock-eye').textContent=h?'🙈':'👁';}
function doLogin(){
  const v=document.getElementById('lock-inp').value; if(!v)return;
  const s=localStorage.getItem(PWD);
  if(!s){localStorage.setItem(PWD,v);unlock();}
  else if(v===s){unlock();}
  else{const i=document.getElementById('lock-inp');i.classList.add('err');document.getElementById('lock-err').textContent='❌ Неверный пароль';i.value='';document.getElementById('lock-btn').disabled=true;setTimeout(()=>i.classList.remove('err'),600);}
}
function unlock(){const l=document.getElementById('lock');l.style.transition='opacity .25s';l.style.opacity='0';setTimeout(()=>{l.style.display='none';},250);}

// Hide lock screen — auth handles login now
document.getElementById('lock').style.display='none';

// Start with auth check
initAuth();
checkURLParams();
// ═══════════════════════════════════════════
//  INTERVAL REMINDERS
// ═══════════════════════════════════════════
let _intervalRemTimer = null;

let remQueue = [];
let remCurrentId = null;
let remCards = [];

async function loadReminderCards() {
  try {
    if(!spaces || !spaces.length) return;
    const { data } = await sb.from('cards').select('*').in('space_id', spaces.map(s=>s.id));
    remCards = (data||[]).filter(c => c.reminder && c.reminder.enabled);
  } catch(e) {}
}

function showReminderPopup(card) {
  const wrap = document.getElementById('rem-popups'); if(!wrap) return;
  if(remCurrentId) { // уже висит попап — ставим в очередь
    if(remCurrentId !== card.id && !remQueue.some(c => c.id === card.id)) remQueue.push(card);
    return;
  }
  remCurrentId = card.id;
  wrap.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'rem-pop';
  el.style.cssText = 'background:var(--s2);border:1px solid var(--accent);border-radius:var(--r);padding:14px;box-shadow:0 6px 24px rgba(0,0,0,.5)';
  const more = remQueue.length;
  el.innerHTML = `
    <div style="display:flex;align-items:flex-start;gap:8px;margin-bottom:10px">
      <span style="font-size:18px">🔔</span>
      <div style="flex:1;font-size:14px;font-weight:700;color:var(--t1);line-height:1.3">${esc(card.title)}</div>
      <button onclick="remDismiss()" style="background:none;border:none;color:var(--t3);font-size:18px;cursor:pointer;line-height:1;padding:0">✕</button>
    </div>
    ${more ? `<div style="font-size:11px;color:var(--t3);margin-bottom:8px">Ещё напоминаний: ${more}</div>` : ''}
    <div style="display:flex;gap:6px">
      <button onclick="remPopupOpen('${esc(card.id)}')" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:8px;font-size:13px;font-weight:700;cursor:pointer">Открыть</button>
      <button onclick="remPopupSnooze('${esc(card.id)}',${(card.reminder&&card.reminder.intervalMin)||30})" style="background:var(--s1);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:8px 10px;font-size:13px;cursor:pointer;white-space:nowrap">Отложить 10 мин</button>
    </div>`;
  wrap.appendChild(el);
}

function showNextReminder() {
  remCurrentId = null;
  const wrap = document.getElementById('rem-popups'); if(wrap) wrap.innerHTML = '';
  const next = remQueue.shift();
  if(next) showReminderPopup(next);
}

function remDismiss() { showNextReminder(); }

async function remPopupOpen(id) {
  const card = remCards.find(c => c.id === id) || (cards||[]).find(c => c.id === id);
  showNextReminder();
  if(card && card.space_id && typeof currentSpaceId !== 'undefined' && card.space_id !== currentSpaceId && typeof setCurrentSpace === 'function') {
    await setCurrentSpace(card.space_id, true);
    setTimeout(() => { if(typeof openView === 'function') openView(id); }, 600);
  } else if(typeof openView === 'function') {
    openView(id);
  }
}

function remPopupSnooze(id, mins) {
  localStorage.setItem('rem_last_' + id, Date.now() + 10*60000 - (mins||30)*60000);
  toast('Отложено на 10 минут');
  showNextReminder();
}

// Старый «Интервал» убран: теперь интервальные напоминания — кнопка ⏱ в карточке + сервер (и будильники на APK).
// Функция оставлена пустой, потому что её вызывают другие места.
function startIntervalReminders() {}

function askPushPermission() {
  if(typeof Notification === 'undefined') return;
  if(Notification.permission === 'granted') { startIntervalReminders(); return; }
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;bottom:80px;left:16px;right:16px;background:var(--s2);border:1px solid var(--b1);border-radius:var(--r);padding:16px;z-index:1000;box-shadow:0 4px 20px rgba(0,0,0,.4)';
  div.innerHTML = `<div style="font-size:15px;font-weight:700;margin-bottom:6px">🔔 Включить уведомления?</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:12px">Получай напоминания о важных карточках</div>
    <div style="display:flex;gap:8px">
      <button onclick="enableReminders();this.closest('div[style*=fixed]').remove()" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:10px;font-size:14px;font-weight:700;cursor:pointer">Включить</button>
      <button onclick="toast('Можно включить в настройках ⚙️');this.closest('div[style*=fixed]').remove()" style="background:var(--s1);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px 14px;font-size:14px;cursor:pointer">Не сейчас</button>
    </div>`;
document.body.appendChild(div);
}
function enableReminders() {
  if(typeof Notification === 'undefined') { toast('Уведомления не поддерживаются', true); return; }
  Notification.requestPermission().then(p => {
    if(p === 'granted') { mcPushSetChoice(true); startIntervalReminders(); subscribeToPush(); toast('🔔 Напоминания включены'); }
    else toast('Уведомления заблокированы', true);
  });
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

async function subscribeToPush() {
  if(!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    // ждём, пока приложение узнает, кто вошёл (иначе подписка сохранится без владельца)
    for(let i = 0; i < 600 && !currentUser?.id; i++) await new Promise(r => setTimeout(r, 500));
    if(!currentUser?.id) return false;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if(!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUB)
      });
    }
     const _r = await fetch(FUNC_URL, {
      method: 'POST',
      headers: {
        'Content-Type':'application/json',
        'apikey': SB_ANON,
        'Authorization': 'Bearer ' + SB_ANON
      },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        deviceName: navigator.userAgent.slice(0,60),
        userId: currentUser?.id || null,
        timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || null)
      })
    });
    return !!(_r && _r.ok);
  } catch(e) { console.log('Push subscribe error:', e.message); return false; }
}

// ═══════════════════════════════════════════
//  УВЕДОМЛЕНИЯ: ВКЛЮЧАЕТ САМ ЧЕЛОВЕК, ДЛЯ КАЖДОГО АККАУНТА НА КАЖДОМ УСТРОЙСТВЕ (тест-драйв 3, п. 10.1, 1 декабря)
//  По умолчанию выключены. Включаются в ⚙️ или из окна «Уведомления выключены» (оно появляется,
//  когда ставят напоминание или срок, а уведомления на этом устройстве выключены).
//  Если на устройство вошёл аккаунт, который уведомления не включал, подписка устройства снимается:
//  пуши прежнего аккаунта сюда больше не приходят. В APK то же самое делает app-native.js.
// ═══════════════════════════════════════════
function mcPushKey(p) { return 'mc_push_' + p + ':' + ((typeof currentUser !== 'undefined' && currentUser && currentUser.id) || ''); }
function mcPushChosenOn() { try { return !!(currentUser && currentUser.id) && localStorage.getItem(mcPushKey('on')) === '1'; } catch(e) { return false; } }
function mcPushSetChoice(v) { try { if(currentUser && currentUser.id) localStorage.setItem(mcPushKey('on'), v ? '1' : '0'); } catch(e) {} }
// снять подписку этого браузера (на сервере и в браузере)
async function mcPushDropDevice() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if(!sub) return;
    try { await fetch(FUNC_URL, { method:'POST', headers:{'Content-Type':'application/json','apikey':SB_ANON,'Authorization':'Bearer '+SB_ANON}, body: JSON.stringify({ unsubscribe: true, endpoint: sub.endpoint }) }); } catch(e) {}
    await sub.unsubscribe();
  } catch(e) {}
}
// при запуске и после входа: подписка остаётся, только если этот аккаунт сам включил уведомления на этом устройстве
let _mcPushRun = null;
function mcPushStartup() {
  if(_mcNativeApp) { if(typeof subscribeToPush === 'function') subscribeToPush(); return; } // APK: своё (app-native.js)
  if(_mcPushRun) return _mcPushRun;
  _mcPushRun = (async () => {
    if(!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return;
    for(let i = 0; i < 600 && !(currentUser && currentUser.id); i++) await new Promise(r => setTimeout(r, 500));
    if(!(currentUser && currentUser.id)) return;
    // первый запуск этой версии: у кого уведомления уже работают — так и остаётся
    if(!localStorage.getItem('mc_push_mig1')) {
      localStorage.setItem('mc_push_mig1', '1');
      if(localStorage.getItem(mcPushKey('on')) === null && Notification.permission === 'granted') {
        try { const reg = await navigator.serviceWorker.ready; if(await reg.pushManager.getSubscription()) mcPushSetChoice(true); } catch(e) {}
      }
    }
    if(mcPushChosenOn() && Notification.permission === 'granted') { startIntervalReminders(); await subscribeToPush(); }
    else await mcPushDropDevice();
  })().finally(() => { _mcPushRun = null; });
  return _mcPushRun;
}
// включены ли уведомления на этом устройстве для этого аккаунта
async function mcPushIsOnHere() {
  if(_mcNativeApp) { try { return window.mcNativePushOn ? await window.mcNativePushOn() : true; } catch(e) { return true; } }
  if(typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return true; // браузер не умеет — не спрашиваем
  return mcPushChosenOn() && Notification.permission === 'granted';
}
// окно «Уведомления выключены — напоминание не придёт». session: в одном окне редактирования — не больше одного раза
async function mcPushNudge(session) {
  try {
    if(!(currentUser && currentUser.id)) return;
    if(localStorage.getItem(mcPushKey('noask')) === '1') return;
    if(session && window._mcNudgeSess === session) return;
    if(await mcPushIsOnHere()) return;
    if(document.getElementById('mc-push-nudge')) return;
    if(session) window._mcNudgeSess = session;
    const denied = !_mcNativeApp && typeof Notification !== 'undefined' && Notification.permission === 'denied';
    const ov = document.createElement('div');
    ov.id = 'mc-push-nudge';
    ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px');
    ov.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:20px;max-width:360px;width:100%;box-sizing:border-box">
      <div style="font-size:16px;font-weight:700;margin-bottom:8px">🔔 Уведомления выключены</div>
      <div style="font-size:13px;color:var(--t2);line-height:1.5;margin-bottom:12px">Напоминание сохранится, но на это устройство оно не придёт.${denied ? ' Уведомления запрещены в настройках браузера — сначала разрешите их там (значок слева от адреса сайта).' : ''}</div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--t2);margin-bottom:14px;cursor:pointer"><input type="checkbox" data-a="noask"> Больше не спрашивать</label>
      <div style="display:flex;gap:8px">
        <button type="button" data-a="no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Не сейчас</button>
        <button type="button" data-a="ok" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Включить</button>
      </div></div>`;
    const close = () => {
      try { if(ov.querySelector('[data-a="noask"]').checked) localStorage.setItem(mcPushKey('noask'), '1'); } catch(e) {}
      ov.remove();
    };
    ov.querySelector('[data-a="ok"]').onclick = () => { ov.remove(); if(typeof subscribePush === 'function') subscribePush(); };
    ov.querySelector('[data-a="no"]').onclick = close;
    ov.onclick = e => { if(e.target === ov) close(); };
    document.body.appendChild(ov);
  } catch(e) {}
}
// при запуске: браузер / PWA (в APK это делает app-native.js)
if(!_mcNativeApp) mcPushStartup();

// ── ПК: календарь как правая колонка (авто-открытие ≥900px) ──
let _deskCalOpened = false;
function desktopCalSync() {
if(window.innerWidth >= 900) {
    if(_deskCalOpened) { desktopCalRefresh(); return; }
    if(typeof spaces === 'undefined' || !spaces || !spaces.length) return;
    _deskCalOpened = true;
     document.body.classList.add('cal-on');
    if(typeof openCalendar === 'function') openCalendar();
    document.body.classList.remove('cal-on');
  } else {
    if(_deskCalOpened) { _deskCalOpened = false; document.body.classList.remove('cal-on'); if(typeof closeCalendar === 'function') closeCalendar(); }
  }
}
window.addEventListener('resize', desktopCalSync);
let _deskCalRefreshT = null;
function desktopCalRefresh() {
  if(_deskCalRefreshT) clearTimeout(_deskCalRefreshT);
 _deskCalRefreshT = setTimeout(() => { if(typeof calRefreshData === 'function') calRefreshData(); }, 1000);
}
// ── Кнопка «События» (ПК): исключает календарь и калькулятор, и наоборот ──
function toggleDesktopEvents() {
  const b = document.body.classList;
  b.remove('cal-on', 'calc-on');
  b.toggle('events-on');
}
new MutationObserver(() => {
  const b = document.body.classList;
  if(b.contains('events-on') && (b.contains('cal-on') || b.contains('calc-on'))) b.remove('events-on');
}).observe(document.body, { attributes: true, attributeFilter: ['class'] });
// ── Ручка-разделитель панелей A/Б в лобби (ПК) ──
(function initLobbySplitHandle() {
  const saved = localStorage.getItem('mc_lobby_split_v');
  if(saved) document.documentElement.style.setProperty('--lobby-split-v', saved);
  const h = document.getElementById('lobby-h-handle');
  if(!h) return;
  let dragging = false;
  h.addEventListener('mousedown', () => dragging = true);
  window.addEventListener('mousemove', e => {
    if(!dragging) return;
    const panels = document.getElementById('lobby-panels');
    if(!panels) return;
    const rect = panels.getBoundingClientRect();
    let ratio = (e.clientY - rect.top) / rect.height;
    ratio = Math.max(0.15, Math.min(ratio, 0.85));
    document.documentElement.style.setProperty('--lobby-split-v', ratio);
  });
  window.addEventListener('mouseup', () => {
    if(!dragging) return;
    dragging = false;
    localStorage.setItem('mc_lobby_split_v', getComputedStyle(document.documentElement).getPropertyValue('--lobby-split-v').trim());
  });
})();

// ── Ручка-разделитель пропорций (ПК) ──
(function initSplitHandle() {
  const saved = localStorage.getItem('mc_split');
  if(saved) document.documentElement.style.setProperty('--split-left', saved);
  const h = document.getElementById('split-handle');
  if(!h) return;
  let dragging = false;
  const onMove = e => {
    if(!dragging) return;
    const x = e.touches ? e.touches[0].clientX : e.clientX;
    let pct = (document.documentElement.classList.contains('mc-swap') ? window.innerWidth - x : x) / window.innerWidth * 100; // колонка карточек может стоять справа
    pct = Math.max(25, Math.min(70, pct)); // границы 25%–70%
    document.documentElement.style.setProperty('--split-left', pct.toFixed(1) + '%');
    if(e.cancelable) e.preventDefault();
  };
  const onUp = () => {
    if(!dragging) return;
    dragging = false;
    document.body.style.userSelect = '';
    localStorage.setItem('mc_split', getComputedStyle(document.documentElement).getPropertyValue('--split-left').trim());
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    window.removeEventListener('touchmove', onMove);
    window.removeEventListener('touchend', onUp);
    if(typeof renderCalendar === 'function') renderCalendar();
  };
  const onDown = e => {
    if(window.innerWidth < 900) return;
    if(e.target.closest && e.target.closest('#split-swap')) return; // кнопка ⇄ — не перетаскивание
    dragging = true;
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    e.preventDefault();
  };
  h.addEventListener('mousedown', onDown);
  h.addEventListener('touchstart', onDown, { passive: false });
  // ⇄ на разделителе: кабинеты и карточки ↔ экраны А/Б (запоминается на этом устройстве)
  if(localStorage.getItem('mc_swap') === '1') document.documentElement.classList.add('mc-swap');
  const sw = document.createElement('button');
  sw.id = 'split-swap'; sw.type = 'button'; sw.textContent = '⇄';
  sw.title = 'Поменять местами: карточки ↔ экраны А/Б';
  sw.onclick = e => {
    e.stopPropagation();
    const on = document.documentElement.classList.toggle('mc-swap');
    try { localStorage.setItem('mc_swap', on ? '1' : '0'); } catch(_) {}
    if(typeof renderCalendar === 'function') setTimeout(renderCalendar, 50);
  };
  h.appendChild(sw);
})();

// ── ПК: календарь, калькулятор и галерея «Во весь экран» (кнопка в верхней панели справа, Esc — обратно) ──
(function initPaneFull() {
  const bar = document.getElementById('desktop-cal-toolbar');
  if(!bar) return;
  const b = document.createElement('button');
  b.id = 'pane-full-btn'; b.type = 'button';
  const paint = () => { b.textContent = document.body.classList.contains('pane-full') ? '⤡ Свернуть' : '⤢ Во весь экран'; };
  const set = on => {
    document.body.classList.toggle('pane-full', on); paint();
    if(typeof renderCalendar === 'function' && document.body.classList.contains('cal-on')) setTimeout(renderCalendar, 50);
  };
  b.onclick = () => set(!document.body.classList.contains('pane-full'));
  paint(); bar.appendChild(b);
  // закрыли календарь, калькулятор и галерею — режим «во весь экран» снимается
  new MutationObserver(() => {
    const c = document.body.classList;
    if(c.contains('pane-full') && !c.contains('cal-on') && !c.contains('calc-on') && !c.contains('gal-on')) set(false);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', e => {
    if(e.key !== 'Escape' || !document.body.classList.contains('pane-full')) return;
    if(document.querySelector('body > div[style*="z-index:2000"]') || document.querySelector('.overlay.on:not(#cal-ov):not(#calc-ov):not(#gal-ov)')) return; // сначала закрываются окна поверх
    set(false);
  });
})();

// Телефон: «＋» и календарь прячутся во время прокрутки карточек, возвращаются через 0.7 с после остановки
(function(){
  let t = null;
  document.addEventListener('scroll', function(e){
    if(!e.target || e.target.id !== 'scroll' || window.innerWidth > 600) return;
    document.body.classList.add('fab-hide');
    clearTimeout(t);
    t = setTimeout(()=>document.body.classList.remove('fab-hide'), 700);
  }, true);
})();

// Окна (.sheet): липкие кнопки «Отмена / Сохранить» исчезают при прокрутке и возвращаются, когда прокрутка остановилась
(function(){
  let t = null;
  document.addEventListener('scroll', function(e){
    if(!e.target || !e.target.classList || !e.target.classList.contains('sheet')) return;
    if(Date.now() < (window._mcAutoScroll||0)) return;
    if(window.innerWidth >= 900 && !window.matchMedia('(pointer:coarse)').matches) return; // ПК с мышью: кнопки не прячутся; телефон — как раньше
    document.body.classList.add('sheet-scrolling');
    clearTimeout(t);
    t = setTimeout(()=>document.body.classList.remove('sheet-scrolling'), 600);
  }, true);
})();

// Любое окно с липкой кнопкой внизу («Сохранить» / «Сохранить запись»): строка с курсором не заходит под кнопку
function keepCaretAboveSticky(){
  const el = document.activeElement;
  if(!el || !(el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable)) return;
  const sheet = el.closest('.sheet');
  if(!sheet) return;
  const btn = sheet.querySelector('.sticky-act');
  if(!btn) return;
  let bottom = el.getBoundingClientRect().bottom;
  if(el.isContentEditable) {
    const sel = window.getSelection();
    if(sel && sel.rangeCount) {
      const r = sel.getRangeAt(0).getClientRects();
      if(r.length) bottom = r[r.length-1].bottom;
    }
  }
  // строка записи целиком (вместе с датой под текстом), если она не огромная
  let p = el.parentElement;
  while(p && p !== sheet && !p.querySelector('input[type="date"]')) p = p.parentElement;
  if(p && p !== sheet) { const pr = p.getBoundingClientRect(); if(pr.height < 400) bottom = Math.max(bottom, pr.bottom); }
  const over = bottom - (btn.getBoundingClientRect().top - 16);
  if(over > 0) { window._mcAutoScroll = Date.now() + 600; sheet.scrollTop += over; }
}
document.addEventListener('input', function(){ setTimeout(keepCaretAboveSticky, 0); });
document.addEventListener('focusin', function(){ setTimeout(keepCaretAboveSticky, 350); });
document.addEventListener('click', function(){ setTimeout(keepCaretAboveSticky, 350); });

// ── Настройка: во сколько напоминать о сроках записей (личные кабинеты). Хранится на сервере; -1 = выключено ──
async function _entryHourCall(payload) {
  const r = await fetch(FUNC_URL, { method:'POST', headers:{'Content-Type':'application/json','apikey':SB_ANON,'Authorization':'Bearer '+SB_ANON}, body: JSON.stringify(payload) });
  if(!r.ok) throw new Error(r.status);
  return r.json();
}
async function loadEntryPushHour() {
  const sel = document.getElementById('set-entry-hour');
  if(!sel || !currentUser?.id) return;
  const cached = localStorage.getItem('mc_entry_hour');
  sel.value = cached !== null ? cached : '9';
  try { _quietDays = JSON.parse(localStorage.getItem('mc_quiet_days') || '[]') || []; } catch(_) { _quietDays = []; }
  paintQuietDays();
  _pausedUntil = localStorage.getItem('mc_paused_until') || null; paintPause();
  _dayDigest = localStorage.getItem('mc_day_digest') !== '0'; paintDayDigest();
  const _t0 = Date.now();
  try {
    const j = await _entryHourCall({ getEntryHour: true, userId: currentUser.id });
    if(j && Number.isInteger(j.hour)) { sel.value = String(j.hour); localStorage.setItem('mc_entry_hour', String(j.hour)); }
    if(j && 'paused' in j && _pauseTouched < _t0 && Date.now() - _pauseTouched > 15000) { _pausedUntil = j.paused || null; try { localStorage.setItem('mc_paused_until', j.paused || ''); } catch(_) {} paintPause(); }
    if(j && typeof j.digest === 'boolean' && _digestTouched < _t0 && Date.now() - _digestTouched > 15000) { _dayDigest = j.digest; try { localStorage.setItem('mc_day_digest', j.digest ? '1' : '0'); } catch(_) {} paintDayDigest(); }
    if(j && Array.isArray(j.quiet) && _quietTouched < _t0 && Date.now() - _quietTouched > 15000) { _quietDays = j.quiet; try { localStorage.setItem('mc_quiet_days', JSON.stringify(j.quiet)); } catch(_) {} paintQuietDays(); }
  } catch(e) {}
}
async function saveEntryPushHour() {
  const sel = document.getElementById('set-entry-hour');
  if(!sel || !currentUser?.id) return;
  try {
    await _entryHourCall({ setEntryHour: parseInt(sel.value, 10), userId: currentUser.id });
    localStorage.setItem('mc_entry_hour', sel.value);
    toast(sel.value === '-1' ? '✓ Напоминания о сроках записей выключены' : '✓ Напомню о сроках записей в ' + String(sel.value).padStart(2,'0') + ':00');
  } catch(e) { toast('Не удалось сохранить', true); }
}
// ── Тихие дни: в отмеченные дни недели напоминания не приходят, а копятся и приходят одной сводкой утром первого рабочего дня. Чаты не затрагиваются ──
let _quietDays = [];
let _dayDigest = true, _digestTouched = 0;
function paintDayDigest() {
  const t = document.getElementById('digest-track'), k = document.getElementById('digest-knob');
  if(t) t.style.background = _dayDigest ? 'var(--accent)' : '#555';
  if(k) k.style.left = _dayDigest ? '23px' : '3px';
}
async function toggleDayDigest() {
  if(!currentUser?.id) return;
  const prev = _dayDigest;
  _digestTouched = Date.now();
  _dayDigest = !prev; paintDayDigest();
  try {
    await _entryHourCall({ setDayDigest: _dayDigest, userId: currentUser.id });
    try { localStorage.setItem('mc_day_digest', _dayDigest ? '1' : '0'); } catch(_) {}
    toast(_dayDigest ? '☀️ Утренняя сводка включена' : 'Утренняя сводка выключена: напоминания придут отдельно');
  } catch(e) { _dayDigest = prev; paintDayDigest(); toast('Не удалось сохранить', true); }
}
// ── Пауза «Не беспокоить до даты»: до этого дня никакие напоминания не приходят (чаты — как обычно); в день возвращения придёт список просроченных записей ──
let _pausedUntil = null, _pauseTouched = 0;
function paintPause() {
  const inp = document.getElementById('pause-date'), clr = document.getElementById('pause-clear'), t = document.getElementById('pause-txt');
  if(!inp) return;
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  inp.min = tm.getFullYear() + '-' + String(tm.getMonth() + 1).padStart(2, '0') + '-' + String(tm.getDate()).padStart(2, '0');
  inp.value = _pausedUntil || '';
  if(clr) clr.style.display = _pausedUntil ? '' : 'none';
  if(t) t.textContent = _pausedUntil
    ? 'Напоминания не приходят до ' + _pausedUntil.split('-').reverse().join('.') + '. В этот день утром придёт список просроченных записей. Чаты работают как обычно.'
    : 'Выберите день возвращения: до него напоминания, события и сводки приходить не будут. Сообщения чатов приходят как обычно.';
}
async function _savePause(v) {
  if(!currentUser?.id) return;
  const prev = _pausedUntil;
  _pauseTouched = Date.now();
  _pausedUntil = v; paintPause();
  try {
    await _entryHourCall({ setPausedUntil: v, userId: currentUser.id });
    try { localStorage.setItem('mc_paused_until', v || ''); } catch(_) {}
    toast(v ? '🏖 Не беспокою до ' + v.split('-').reverse().join('.') : 'Пауза снята: напоминания снова приходят');
  } catch(e) { _pausedUntil = prev; paintPause(); toast('Не удалось сохранить', true); }
}
function savePauseDate() { const v = document.getElementById('pause-date').value; if(v) _savePause(v); }
function clearPause() { _savePause(null); }
let _quietTouched = 0; // когда дни меняли руками: более старый ответ сервера их не затирает
function paintQuietDays() {
  document.querySelectorAll('#quiet-days [data-d]').forEach(b => b.classList.toggle('on', _quietDays.includes(+b.dataset.d)));
  const t = document.getElementById('quiet-txt');
  if(t) t.textContent = _quietDays.length ? 'Напоминания в эти дни не приходят: утром первого рабочего дня придёт одна сводка. Сообщения чатов приходят как обычно.' : 'Сейчас напоминания приходят каждый день. Отметьте дни, когда вас не беспокоить.';
}
async function toggleQuietDay(d) {
  if(!currentUser?.id) return;
  const _now = Date.now();
  if(window._qdLast && window._qdLast.d === d && _now - window._qdLast.t < 450) return; // двойное срабатывание касания
  window._qdLast = { d, t: _now };
  const next = _quietDays.includes(d) ? _quietDays.filter(x => x !== d) : [..._quietDays, d].sort();
  if(next.length >= 7) { toast('Нельзя отметить все семь дней', true); return; }
  const prev = _quietDays;
  _quietTouched = Date.now();
  _quietDays = next; paintQuietDays();
  try {
    await _entryHourCall({ setQuietDays: next, userId: currentUser.id });
    try { localStorage.setItem('mc_quiet_days', JSON.stringify(next)); } catch(_) {}
    toast(next.includes(d) ? '🌙 ' + ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][d] + ' — тихий день' : ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][d] + ' — обычный день');
  } catch(e) { _quietDays = prev; paintQuietDays(); toast('Не удалось сохранить', true); }
}
document.addEventListener('click', function(e){
  if(e.target.closest && e.target.closest('[onclick^="openSettings"]')) setTimeout(loadEntryPushHour, 80);
});

// ПК: рубрики прокручиваются колёсиком мыши
(function(){
  const bar = document.getElementById('cats');
  if(!bar) return;
  bar.addEventListener('wheel', function(e){
    if(bar.scrollWidth <= bar.clientWidth) return;
    if(Math.abs(e.deltaY) > Math.abs(e.deltaX)) { bar.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
})();
