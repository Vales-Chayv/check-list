// ═══════════════════════════════════════════
//  AUTH — АВТОРИЗАЦИЯ
// ═══════════════════════════════════════════
let currentUser = null;

// Нормализация номера: убирает +972 или ведущий 0, чтобы 0501234567 и +972501234567
// сравнивались как одно и то же значимое число ("501234567")
function normalizePhone(raw) {
  let p = (raw||'').replace(/[^\d+]/g,'');
  if(p.startsWith('+972')) p = p.slice(4);
  else if(p.startsWith('972')) p = p.slice(3);
  else if(p.startsWith('0')) p = p.slice(1);
  return p;
}

// ── Ссылка-приглашение: код запоминаем сразу, чтобы он пережил регистрацию, вход и перезагрузку ──
function capturePendingSpace() {
  try {
    const p = new URLSearchParams(window.location.search);
    const tok = p.get('space');
    if(!tok) return;
    localStorage.setItem('mc_pending_space', JSON.stringify({token: tok, as: p.get('as') || '', ts: Date.now()}));
    p.delete('space'); p.delete('as');
    const q = p.toString();
    history.replaceState({}, '', window.location.pathname + (q ? '?' + q : ''));
  } catch(e) {}
}
function getPendingSpace() {
  try {
    const v = JSON.parse(localStorage.getItem('mc_pending_space') || 'null');
    if(v && v.token && Date.now() - (v.ts||0) < 30*24*3600*1000) return v;
  } catch(e) {}
  return null;
}
function clearPendingSpace() { try { localStorage.removeItem('mc_pending_space'); } catch(e) {} }
// Плашка на экране входа/регистрации: человек понимает, зачем создавать аккаунт
async function showAuthInviteNote() {
  const pend = getPendingSpace();
  const box = document.querySelector('#auth-screen > div');
  if(!box) return;
  let note = document.getElementById('auth-invite-note');
  if(!pend) { note?.remove(); return; }
  if(!note) {
    note = document.createElement('div');
    note.id = 'auth-invite-note';
    note.style.cssText = 'background:rgba(232,197,106,.14);border:1px solid rgba(232,197,106,.4);border-radius:12px;padding:12px 14px;margin-bottom:16px;font-size:13px;line-height:1.5;color:var(--t1)';
    box.insertBefore(note, box.firstChild);
  }
  note.textContent = '🔗 Тебя пригласили в кабинет. Создай аккаунт или войди — и запрос на вход уйдёт владельцу.';
  try {
    const { data } = await sb.rpc('space_name_by_token', { t: pend.token });
    if(data) note.textContent = '🔗 Тебя пригласили в кабинет «' + data + '». Создай аккаунт или войди — и запрос на вход уйдёт владельцу.';
  } catch(e) {}
}
async function initAuth() {
  capturePendingSpace();
  // Офлайн режим — используем сохранённые данные
  if(!navigator.onLine) {
    const savedLogin = localStorage.getItem('mc_login');
    const savedName = localStorage.getItem('mc_display_name');
    if(savedLogin && savedName) {
      currentUser = { display_name: savedName, login: savedLogin, id: localStorage.getItem('mc_user_id')||'' };
      hideAuthScreen();
      initSpaces();
      return;
    }
    showLoginScreen(savedLogin);
    return;
  }
  // Check for existing Supabase session
  const {data:{session}} = await sb.auth.getSession();
  if(session) {
    currentUser = session.user;
    // Load display name from profiles
    try {
           const {data} = await sb.from('profiles').select('display_name,login,phone').eq('id', session.user.id).single();
      if(data) {
        currentUser.display_name = data.display_name;
        currentUser.login = data.login;
        currentUser.phone = data.phone;
      }
    } catch(e) {}
    if(!currentUser.display_name) currentUser.display_name = localStorage.getItem('mc_display_name') || '';
    await mcDeviceOwner(currentUser.id);
    hideAuthScreen();
    initSpaces();
    return;
  }

  // No session — show auth screen
  showAuthInviteNote();
  mcPwdHelpInit();
  const savedLogin = localStorage.getItem('mc_login');
  if(savedLogin) {
    showLoginScreen(savedLogin);
  } else {
    showRegisterScreen();
  }
}

// ─── SCREENS ────────────────────────────────
function showRegisterScreen() {
  document.getElementById('auth-screen').style.display = 'flex';
  document.getElementById('auth-reg').style.display = 'flex';
  document.getElementById('auth-log').style.display = 'none';
  setTimeout(()=>document.getElementById('auth-name').focus(), 300);
}

function showLoginScreen(login) {
  document.getElementById('auth-screen').style.display = 'flex';
  document.getElementById('auth-reg').style.display = 'none';
  document.getElementById('auth-log').style.display = 'flex';
  if(login) document.getElementById('auth-log-login').value = login;
  setTimeout(()=>document.getElementById('auth-log-pwd').focus(), 300);
}

function hideAuthScreen() {
  document.getElementById('auth-screen').style.display = 'none';
}

function authShowErr(id, msg) {
  document.getElementById(id).textContent = msg;
}

// ─── REGISTER ───────────────────────────────
async function doRegister() {
  const firstName = document.getElementById('auth-name').value.trim();
  const surname    = document.getElementById('auth-surname').value.trim();
  const name       = surname ? `${firstName} ${surname}` : firstName;
  const phone      = normalizePhone(document.getElementById('auth-phone').value.trim());
  const login    = document.getElementById('auth-login').value.trim().toLowerCase().replace(/\s+/g,'_');
  const cemail   = ((document.getElementById('auth-email') || {}).value || '').trim().toLowerCase(); // 29 декабря: настоящая почта, по желанию
  const pwd      = document.getElementById('auth-pwd').value;
  const pwd2     = document.getElementById('auth-pwd2').value;
  const remember = document.getElementById('auth-remember').checked;

  if(!firstName) { authShowErr('auth-reg-err','Введи имя'); return; }
  if(!surname)   { authShowErr('auth-reg-err','Введи фамилию'); return; }
  if(!login) { authShowErr('auth-reg-err','Введи логин'); return; }
  if(pwd.length < MC_PWD_MIN) { authShowErr('auth-reg-err','Пароль минимум ' + MC_PWD_MIN + ' символов'); return; }
  if(pwd !== pwd2)   { authShowErr('auth-reg-err','Пароли не совпадают'); return; }
  if(cemail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cemail)) { authShowErr('auth-reg-err','Почта указана неверно — например: имя@фирма.org (или оставь поле пустым)'); return; }

  const btn = document.getElementById('auth-reg-btn');
  btn.disabled = true; btn.textContent = 'Создаём...';

  // Check login uniqueness
  try {
    let {data:existing, error:_te} = await sb.rpc('mc_login_taken', { lg: login }); // 17 декабря: профили до входа не читаются
    if(_te) ({data:existing} = await sb.from('profiles').select('id').eq('login', login).maybeSingle()); // база ещё без security-step2.sql
    if(existing) { authShowErr('auth-reg-err','Логин занят — придумай другой'); btn.disabled=false; btn.textContent='Создать аккаунт'; return; }
  } catch(e) {}

  // Generate hidden email
  const email = `user_${uid().slice(0,10)}@mycards.app`;

  try {
    const {data, error} = await sb.auth.signUp({email, password:pwd});
    if(error) throw error;

    // Save profile with login and email (email — служебный адрес входа; contact_email — настоящая почта, по желанию)
    const _prof = { id: data.user.id, display_name: name, login: login, email: email, phone: phone || null };
    let { error: _pe } = await sb.from('profiles').insert(cemail ? { ..._prof, contact_email: cemail } : _prof);
    if(_pe && cemail && /contact_email/.test(_pe.message || '')) { // база ещё без mail-box-4.sql — почту сохраним позже
      ({ error: _pe } = await sb.from('profiles').insert(_prof));
      try { localStorage.setItem('mc_cemail_pending', cemail); } catch(_) {}
    }

    currentUser = data.user;
    currentUser.display_name = name;
    currentUser.login = login;
    await mcDeviceOwner(data.user.id);

    if(remember) {
      localStorage.setItem('mc_login',        login);
      localStorage.setItem('mc_display_name', name);
    }

    hideAuthScreen();
    initSpaces();
  } catch(e) {
    authShowErr('auth-reg-err', mcAuthErrRu(e));
    btn.disabled = false; btn.textContent = 'Создать аккаунт';
  }
}

// ─── LOGIN ───────────────────────────────────
async function doLoginAuth() {
  const login    = document.getElementById('auth-log-login').value.trim().toLowerCase();
  const pwd      = document.getElementById('auth-log-pwd').value;
  const remember = document.getElementById('auth-log-remember').checked;

  if(!login) { authShowErr('auth-log-err','Введи логин'); return; }
  if(!pwd)   { authShowErr('auth-log-err','Введи пароль'); return; }

  const btn = document.getElementById('auth-log-btn');
  btn.disabled = true; btn.textContent = 'Входим...';

  try {
    // Find email by login
    // 17 декабря (защита базы): до входа — только служебный email по логину; имя и телефон — после входа
    let {data:_email, error:pe} = await sb.rpc('mc_login_email', { lg: login });
    let profile = _email ? { email: _email, display_name: '', phone: null } : null;
    if(pe) ({data:profile, error:pe} = await sb.from('profiles').select('email,display_name,phone').eq('login', login).maybeSingle()); // база ещё без security-step2.sql
    if(pe || !profile) { authShowErr('auth-log-err','❌ Логин не найден'); btn.disabled=false; btn.textContent='Войти'; return; }

    const {data, error} = await sb.auth.signInWithPassword({email: profile.email, password: pwd});
    if(error) throw error;
    try { const { data: _p } = await sb.from('profiles').select('display_name,phone').eq('id', data.user.id).maybeSingle(); if(_p) { profile.display_name = _p.display_name || ''; profile.phone = _p.phone; } } catch(e) {}

    currentUser = data.user;
    currentUser.display_name = profile.display_name;
    currentUser.login = login;
    currentUser.phone = profile.phone;
    await mcDeviceOwner(data.user.id);

    if(remember) {
      localStorage.setItem('mc_login',        login);
	  localStorage.setItem('mc_user_id', data.user.id);
      localStorage.setItem('mc_display_name', profile.display_name);
    } else {
      localStorage.removeItem('mc_login');
      localStorage.removeItem('mc_display_name');
    }

       hideAuthScreen();
    initSpaces();
    try { if(typeof mcPushStartup === 'function') mcPushStartup(); else if(typeof subscribeToPush === 'function') subscribeToPush(); } catch(e) {} // тест-драйв 3, п. 10.1: подписка — только если этот аккаунт её включал
  } catch(e) {
    authShowErr('auth-log-err','❌ Неверный пароль');
    btn.disabled = false; btn.textContent = 'Войти';
  }
}

// ─── LOGOUT ─────────────────────────────────
async function logoutUser() {
  if(!(await mcAsk('Выйти из аккаунта?', 'Выйти', 'Отмена'))) return;
  if(typeof unsubscribeOwnerPresence === 'function') unsubscribeOwnerPresence();
  // удаляем подписку этого устройства на пуши, чтобы они не шли после выхода
  try {
    const _unsub = { unsubscribe: true };
    if(window.isNativeApp && window.isNativeApp()) {
      const _tk = localStorage.getItem('mc_fcm_token');
      if(_tk) _unsub.fcmToken = _tk;
    } else if('serviceWorker' in navigator) {
      const _reg = await navigator.serviceWorker.getRegistration();
      const _sub = _reg && await _reg.pushManager.getSubscription();
      if(_sub) _unsub.endpoint = _sub.endpoint;
    }
    if(_unsub.fcmToken || _unsub.endpoint) {
      await Promise.race([
        fetch(FUNC_URL, { method:'POST', headers: await mcFuncHeaders(), body:JSON.stringify(_unsub) }),
        new Promise(r => setTimeout(r, 3000))
      ]);
    }
  } catch(e) {}
  document.getElementById('set-ov')?.classList.remove('on');
  await sb.auth.signOut();
  currentUser = null;
  currentSpaceId = null; currentSpace = null;
  cards = []; cats = [];
  localStorage.removeItem('mc_current_space');
  await mcWipeDevice(); // данные этого аккаунта на устройстве больше не нужны (тест-драйв 1, п. 5)
  location.reload();   // чистая память: в открытой странице не остаётся карточек прежнего аккаунта
}

// ─── SWITCH ──────────────────────────────────
function switchToRegister() {
  document.getElementById('auth-reg').style.display = 'flex';
  document.getElementById('auth-log').style.display = 'none';
  setTimeout(()=>document.getElementById('auth-name').focus(), 100);
}

function switchToLogin() {
  document.getElementById('auth-reg').style.display = 'none';
  document.getElementById('auth-log').style.display = 'flex';
  setTimeout(()=>document.getElementById('auth-log-login').focus(), 100);
}

// ═══════════════════════════════════════════
//  ТЕСТ-ДРАЙВ 1 (27 ноября)
//  п. 2 — пароль: минимум 6 символов (столько требует Supabase), подсказка «слабый / средний / надёжный»,
//         ошибки сервера по-русски.
//  п. 5 — смена аккаунта на одном устройстве: карточки, рубрики и события прежнего аккаунта стираются
//         из памяти устройства (иначе галерея и другие окна показывали чужие файлы).
//         Файлы, которые есть только на устройстве (большие ролики, оригиналы 💎), не трогаем.
// ═══════════════════════════════════════════
const MC_PWD_MIN = 6;
function mcAuthErrRu(e) {
  const m = String((e && (e.message || e.error_description)) || e || '');
  if(/at least \d+ char/i.test(m)) return 'Пароль минимум ' + MC_PWD_MIN + ' символов';
  if(/weak|known to be|pwned/i.test(m)) return 'Пароль слишком простой — добавьте буквы, цифры или знаки';
  if(/already registered|already exists/i.test(m)) return 'Такой пользователь уже есть — войдите';
  if(/security purposes|rate limit|too many/i.test(m)) return 'Слишком много попыток — подождите минуту';
  if(/failed to fetch|network|load failed/i.test(m)) return 'Нет связи с сервером — проверьте интернет';
  if(/invalid login|invalid credentials/i.test(m)) return 'Неверный логин или пароль';
  return 'Не получилось: ' + m;
}
// оценка пароля: 0 — пусто/короткий, 1 — слабый, 2 — средний, 3 — надёжный
function mcPwdScore(p) {
  p = String(p || '');
  if(p.length < MC_PWD_MIN) return 0;
  let n = 0;
  if(p.length >= 8) n++;
  if(p.length >= 12) n++;
  if(/[a-zа-я]/.test(p) && /[A-ZА-Я]/.test(p)) n++;
  if(/\d/.test(p) && /\D/.test(p)) n++;
  if(/[^A-Za-zА-Яа-я0-9]/.test(p)) n++;
  if(/^(.)\1+$/.test(p) || /^(?:0?123456|1234567|12345678|qwerty|password|111111)/i.test(p)) n = 0;
  return n >= 4 ? 3 : n >= 2 ? 2 : 1;
}
function mcPwdHelpInit() {
  const inp = document.getElementById('auth-pwd'); if(!inp || inp._mcPwd) return;
  inp._mcPwd = true;
  inp.placeholder = 'Минимум ' + MC_PWD_MIN + ' символов';
  const box = document.createElement('div');
  box.id = 'auth-pwd-meter';
  box.style.cssText = 'display:none;align-items:center;gap:8px;font-size:12px;margin-top:2px';
  box.innerHTML = '<div style="flex:1;height:5px;border-radius:3px;background:var(--s2);overflow:hidden"><div id="auth-pwd-bar" style="height:100%;width:0;transition:width .2s,background .2s"></div></div><span id="auth-pwd-lbl" style="min-width:150px;text-align:right"></span>';
  inp.insertAdjacentElement('afterend', box);
  const hint = document.createElement('span');
  hint.style.cssText = 'font-size:11px;color:var(--t3)';
  hint.textContent = 'Надёжнее: 8+ символов, большие и маленькие буквы, цифры, знаки';
  box.insertAdjacentElement('afterend', hint);
  inp.addEventListener('input', () => {
    const v = inp.value, sc = mcPwdScore(v);
    box.style.display = v ? 'flex' : 'none';
    const L = [['Ещё ' + Math.max(0, MC_PWD_MIN - v.length) + ' симв. до минимума', 'var(--t3)', 15],
               ['Слабый пароль', 'var(--red)', 34], ['Средний пароль', 'var(--orange)', 67], ['Надёжный пароль', 'var(--green)', 100]][sc];
    const bar = document.getElementById('auth-pwd-bar'), lbl = document.getElementById('auth-pwd-lbl');
    bar.style.width = L[2] + '%'; bar.style.background = L[1]; lbl.textContent = L[0]; lbl.style.color = L[1];
  });
}
// какие ключи на устройстве принадлежат аккаунту (не настройки устройства)
const MC_USER_KEYS = ['mc_spaces', 'mc_current_space', 'mc_joined_spaces', 'mc_current_member', 'mc_gal_synced', 'mc_quiet_days', 'mc_paused_until', 'mc_entry_hour', 'mc_day_digest', 'mc_ev_dismissed', 'mc_media_remote_t'];
async function mcWipeDevice() {
  try { MC_USER_KEYS.forEach(k => localStorage.removeItem(k)); } catch(e) {}
  try { if(typeof local !== 'undefined') for(const st of ['cards', 'categories', 'events']) await local.clear(st); } catch(e) {}
  try { if(typeof mcShareWipe === 'function') await mcShareWipe(); } catch(e) {} // копии чужих карточек (общий доступ)
}
// вход на устройстве, где до этого был другой аккаунт → стираем его данные до загрузки кабинетов
async function mcDeviceOwner(uid) {
  if(!uid) return;
  try {
    const last = localStorage.getItem('mc_last_uid');
    if(last && last !== uid) {
      await mcWipeDevice();
      localStorage.setItem('mc_prev_uid', last); // для скетч-листа: чьи листы лежат на устройстве без пометки
    }
    localStorage.setItem('mc_last_uid', uid);
  } catch(e) {}
}
