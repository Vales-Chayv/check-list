// ═══════════════════════════════════════════
//  SETTINGS
// ═══════════════════════════════════════════
async function openSettings() {
  // 21 декабря (7а, 4.1): окно открывается сразу; телефон подтягивается следом (без сети раньше ждали ответа несколько секунд)
  if(navigator.onLine) (async () => {
    try {
      let {data:prof, error:_pe} = await sb.from('profiles').select('phone,contact_email').eq('id', currentUser?.id).single();
      if(_pe) ({data:prof} = await sb.from('profiles').select('phone').eq('id', currentUser?.id).single()); // база ещё без mail-box-4.sql
      const phoneInp = document.getElementById('set-phone');
      if(phoneInp && document.activeElement !== phoneInp) phoneInp.value = prof?.phone || '';
      const em = document.getElementById('set-cemail');
      if(em && document.activeElement !== em) em.value = prof?.contact_email || localStorage.getItem('mc_cemail_pending') || '';
    } catch(e) {}
  })();
  checkPushStatus();
  updatePwdUI();
  mcWifiRow();
  mcFolderRow();
  document.getElementById('set-ov').classList.add('on');
}
async function savePhone() {
  const phone = document.getElementById('set-phone').value.trim();
  try {
    const {error} = await sb.from('profiles').update({phone: phone||null}).eq('id', currentUser.id);
    if(error) throw error;
    toast('✓ Телефон сохранён');
  } catch(e) { toast('Ошибка: '+e.message, true); }
}
// 29 декабря: настоящая почта (для работы с письмами; видят участники общих кабинетов). Вход — по-прежнему по логину.
async function saveContactEmail() {
  const inp = document.getElementById('set-cemail'); if(!inp) return;
  const v = inp.value.trim().toLowerCase();
  if(v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast('Почта указана неверно — например: имя@фирма.org', true); inp.focus(); return; }
  try {
    const {error} = await sb.from('profiles').update({contact_email: v || null}).eq('id', currentUser.id);
    if(error) { if(/contact_email/.test(error.message || '')) { toast('Сначала выполните SQL mail-box-4.sql в Supabase', true); return; } throw error; }
    try { localStorage.removeItem('mc_cemail_pending'); } catch(_) {}
    window._mcMyCEmail = v || '';
    toast(v ? '✓ Почта сохранена' : '✓ Почта убрана');
  } catch(e) { toast('Ошибка: ' + e.message, true); }
}
function closeSettings() { document.getElementById('set-ov').classList.remove('on'); }
async function saveSettings() { closeSettings(); }
// 21 декабря (этап 9, 8.2): «Сменить пароль» меняет пароль АККАУНТА (раньше писал mc_pwd старого экрана блокировки,
// который давно скрыт, — кнопка ничего не меняла). Текущий пароль проверяется, новый — дважды, минимум MC_PWD_MIN.
async function changePwd() {
  const $ = id => document.getElementById(id);
  const cur = $('set-pwd-cur'), inp = $('set-pwd'), rep = $('set-pwd2'), err = $('set-pwd-err');
  const say = t => { if(err) { err.textContent = t; err.style.display = t ? 'block' : 'none'; } };
  say('');
  const c = cur ? cur.value : '', v = inp ? inp.value : '', r = rep ? rep.value : '';
  const min = typeof MC_PWD_MIN === 'number' ? MC_PWD_MIN : 6;
  if(!c) { say('Введи текущий пароль'); cur && cur.focus(); return; }
  if(v.length < min) { say('Новый пароль — минимум ' + min + ' символов'); inp && inp.focus(); return; }
  if(typeof mcPwdScore === 'function' && mcPwdScore(v) === 0) { say('Пароль слишком простой — добавь буквы, цифры или знаки'); return; }
  if(v !== r) { say('Пароли не совпадают'); rep && rep.focus(); return; }
  if(v === c) { say('Новый пароль совпадает с текущим'); return; }
  if(!navigator.onLine) { say('Нет интернета — пароль меняется только при связи'); return; }
  const btn = $('set-pwd-btn'); if(btn) { btn.disabled = true; btn.textContent = 'Меняю…'; }
  const ru = e => typeof mcAuthErrRu === 'function' ? mcAuthErrRu(e) : String(e && e.message || e);
  try {
    const { data: ud } = await sb.auth.getUser();
    const email = ud && ud.user && ud.user.email;
    if(!email) throw new Error('no user');
    const chk = await sb.auth.signInWithPassword({ email, password: c });
    if(chk.error) { say(/invalid/i.test(chk.error.message || '') ? 'Текущий пароль неверный' : ru(chk.error)); return; }
    const { error } = await sb.auth.updateUser({ password: v });
    if(error) { say(ru(error)); return; }
    [cur, inp, rep].forEach(x => { if(x) x.value = ''; });
    try { localStorage.removeItem('mc_pwd'); } catch(_) {}
    updatePwdUI();
    toast('✓ Пароль изменён. На других устройствах входи с новым паролем');
  } catch(e) { say(ru(e)); }
  finally { if(btn) { btn.disabled = false; btn.textContent = 'Сменить пароль'; } }
}

async function removePwd() { // старый экран блокировки: кнопка скрыта (21 декабря), функция оставлена
  if(!(await mcAsk('Убрать пароль? Приложение будет открываться без пароля.', 'Убрать', 'Отмена'))) return;
  localStorage.removeItem('mc_pwd');
  updatePwdUI();
  toast('✓ Пароль убран');
}

function updatePwdUI() {
  const $ = id => document.getElementById(id);
  const lab = $('pwd-label'), inp = $('set-pwd'); if(!lab || !inp) return;
  lab.textContent = 'Пароль для входа в аккаунт';
  const removeBtn = $('pwd-remove-btn'); if(removeBtn) removeBtn.style.display = 'none';
  if(!$('set-pwd-cur')) { // поля строятся один раз поверх старой разметки index.html
    const box = inp.parentNode, min = typeof MC_PWD_MIN === 'number' ? MC_PWD_MIN : 6;
    const mk = (id, ph, ac) => { const e = document.createElement('input'); e.id = id; e.type = 'password'; e.placeholder = ph; e.setAttribute('autocomplete', ac); return e; };
    const cur = mk('set-pwd-cur', 'Текущий пароль', 'current-password');
    box.insertBefore(cur, inp);
    inp.placeholder = 'Новый пароль (минимум ' + min + ' символов)'; inp.setAttribute('autocomplete', 'new-password');
    const meter = document.createElement('div');
    meter.id = 'set-pwd-meter';
    meter.setAttribute('style', 'display:none;align-items:center;gap:8px;font-size:12px');
    meter.innerHTML = '<div style="flex:1;height:5px;border-radius:3px;background:var(--s2);overflow:hidden"><div id="set-pwd-bar" style="height:100%;width:0;transition:width .2s,background .2s"></div></div><span id="set-pwd-lbl" style="min-width:150px;text-align:right"></span>';
    inp.insertAdjacentElement('afterend', meter);
    const rep = mk('set-pwd2', 'Повтори новый пароль', 'new-password');
    meter.insertAdjacentElement('afterend', rep);
    const err = document.createElement('div');
    err.id = 'set-pwd-err'; err.setAttribute('style', 'display:none;font-size:12px;color:var(--red)');
    rep.insertAdjacentElement('afterend', err);
    const btn = Array.from(box.querySelectorAll('button')).find(b => /changePwd/.test(b.getAttribute('onclick') || ''));
    if(btn) { btn.id = 'set-pwd-btn'; btn.textContent = 'Сменить пароль'; }
    inp.addEventListener('input', () => {
      const v = inp.value, sc = typeof mcPwdScore === 'function' ? mcPwdScore(v) : (v.length >= min ? 2 : 0);
      meter.style.display = v ? 'flex' : 'none';
      const L = [['Ещё ' + Math.max(0, min - v.length) + ' симв. до минимума', 'var(--t3)', 15], ['Слабый пароль', 'var(--red)', 34], ['Средний пароль', 'var(--orange)', 67], ['Надёжный пароль', 'var(--green)', 100]][sc];
      const bar = $('set-pwd-bar'), lbl = $('set-pwd-lbl');
      bar.style.width = L[2] + '%'; bar.style.background = L[1]; lbl.textContent = L[0]; lbl.style.color = L[1];
    });
    [cur, inp, rep].forEach(e => e.addEventListener('input', () => { const er = $('set-pwd-err'); if(er) er.style.display = 'none'; }));
    rep.addEventListener('keydown', e => { if(e.key === 'Enter') { e.preventDefault(); changePwd(); } });
  }
  const m = $('set-pwd-meter'); if(m && !inp.value) m.style.display = 'none';
}

// ═══════════════════════════════════════════
//  PUSH NOTIFICATIONS
// ═══════════════════════════════════════════
function b64toUint8(b64){const p='='.repeat((4-b64.length%4)%4),b=(b64+p).replace(/-/g,'+').replace(/_/g,'/'),r=atob(b);return Uint8Array.from([...r].map(c=>c.charCodeAt(0)));}

async function checkPushStatus() {
  const txt=document.getElementById('push-txt'),on=document.getElementById('push-on-btn'),off=document.getElementById('push-off-btn');
  if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){txt.textContent='Не поддерживается этим браузером';return;}
  if(Notification.permission==='denied'){txt.textContent='⛔ Заблокировано в настройках браузера';return;}
  const reg=await navigator.serviceWorker.ready;
  const sub=await reg.pushManager.getSubscription();
  if(sub && (typeof mcPushChosenOn !== 'function' || mcPushChosenOn())){txt.textContent='✅ Включены на этом устройстве';on.style.display='none';off.style.display='block';} // тест-драйв 3, п. 10.1: включены — только если этот аккаунт сам их включил
  else{txt.textContent='⭕ Не включены';on.style.display='block';off.style.display='none';}
}

async function subscribePush() {
  try {
    const perm = await Notification.requestPermission();
    if(perm !== 'granted') { toast('Разрешение не дано', true); return; }
    const ok = await subscribeToPush();
    if(!ok) { toast('Не удалось включить уведомления. Проверь, что ты вошла в аккаунт', true); return; }
    if(typeof mcPushSetChoice === 'function') mcPushSetChoice(true); // выбор этого аккаунта на этом устройстве
    toast('✅ Уведомления включены!'); checkPushStatus();
  } catch(e) { toast('Ошибка: ' + (e.message || String(e)), true); }
}

async function unsubscribePush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if(sub) {
      try {
        await fetch(FUNC_URL, {
          method: 'POST',
          headers: await mcFuncHeaders(),
          body: JSON.stringify({ unsubscribe: true, endpoint: sub.endpoint })
        });
      } catch(e) {}
      await sub.unsubscribe();
    }
    if(typeof mcPushSetChoice === 'function') mcPushSetChoice(false);
    toast('Уведомления отключены'); checkPushStatus();
  } catch(e) { toast('Ошибка', true); }
}


// ═══════════════════════════════════════════
//  БОЛЬШИЕ ФАЙЛЫ ТОЛЬКО ПО WI-FI (строка появляется только в приложении для телефона)
// ═══════════════════════════════════════════
function mcWifiRow() {
  try {
    const w = window.mcWifiOnly;
    if (!w || !w.available) return;
    let row = document.getElementById('wifi-row');
    if (!row) {
      const ph = document.getElementById('set-phone');
      const anchor = ph && ph.closest('.fld');
      if (!anchor || !anchor.parentNode) return;
      row = document.createElement('div');
      row.id = 'wifi-row';
      row.style.cssText = 'background:var(--s2);border-radius:var(--rsm);padding:13px 14px';
      row.innerHTML = '<div class="toggle-row"><span style="font-size:15px;font-weight:600">📶 Большие файлы — только по Wi-Fi</span><div class="tog-track" id="wifi-track" onclick="toggleWifiBig()"><div class="tog-knob" id="wifi-knob"></div></div></div>' +
        '<div style="font-size:12px;color:var(--t2);margin-top:6px;line-height:1.5">Файлы больше 50 МБ ждут Wi-Fi и не тратят мобильный интернет. В журнале загрузок такой файл можно отправить сразу кнопкой «Загрузить сейчас».</div>';
      anchor.parentNode.insertBefore(row, anchor);
    }
    mcWifiPaint();
  } catch (e) {}
}
function mcWifiPaint() {
  const on = !!(window.mcWifiOnly && window.mcWifiOnly.get());
  const t = document.getElementById('wifi-track'), k = document.getElementById('wifi-knob');
  if (t) t.style.background = on ? 'var(--accent)' : '#555';
  if (k) k.style.left = on ? '23px' : '3px';
}
function toggleWifiBig() {
  const w = window.mcWifiOnly; if (!w) return;
  w.set(!w.get());
  mcWifiPaint();
  toast(w.get() ? '📶 Большие файлы — только по Wi-Fi' : 'Большие файлы грузятся по любой сети');
}

// ═══════════════════════════════════════════
//  ПАПКА НА ТЕЛЕФОНЕ ДЛЯ «В ПАПКУ» (строка появляется только в приложении для телефона)
// ═══════════════════════════════════════════
function mcFolderRow() {
  try {
    const f = window.mcSysFolder;
    if (!f || !f.available) return;
    let row = document.getElementById('folder-row');
    if (!row) {
      const ph = document.getElementById('set-phone');
      const anchor = ph && ph.closest('.fld');
      if (!anchor || !anchor.parentNode) return;
      row = document.createElement('div');
      row.id = 'folder-row';
      row.style.cssText = 'background:var(--s2);border-radius:var(--rsm);padding:13px 14px';
      row.innerHTML = '<div style="font-size:15px;font-weight:600">📁 Папка для сохранения файлов</div>' +
        '<div id="folder-name" style="font-size:12.5px;color:var(--t2);margin-top:4px"></div>' +
        '<button onclick="mcFolderPick()" style="margin-top:9px;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:9px 14px;font-size:14px;cursor:pointer;font-family:inherit">Выбрать папку</button>';
      anchor.parentNode.insertBefore(row, anchor);
    }
    mcFolderPaint();
  } catch (e) {}
}
function mcFolderPaint() {
  const f = window.mcSysFolder && window.mcSysFolder.get();
  const el = document.getElementById('folder-name');
  if (el) el.textContent = f ? 'Сейчас: «' + f.name + '»' : 'Не выбрана. Её спросят при первом сохранении «В папку».';
}
async function mcFolderPick() {
  const f = window.mcSysFolder; if (!f) return;
  const r = await f.pick();
  mcFolderPaint();
  if (r) toast('✓ Папка: «' + r.name + '»');
}
