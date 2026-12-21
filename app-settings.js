// ═══════════════════════════════════════════
//  SETTINGS
// ═══════════════════════════════════════════
async function openSettings() {
  // 21 декабря (7а, 4.1): окно открывается сразу; телефон подтягивается следом (без сети раньше ждали ответа несколько секунд)
  if(navigator.onLine) (async () => {
    try {
      const {data:prof} = await sb.from('profiles').select('phone').eq('id', currentUser?.id).single();
      const phoneInp = document.getElementById('set-phone');
      if(phoneInp && document.activeElement !== phoneInp) phoneInp.value = prof?.phone || '';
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
function closeSettings() { document.getElementById('set-ov').classList.remove('on'); }
async function saveSettings() { closeSettings(); }
function changePwd() {
  const v=document.getElementById('set-pwd').value.trim(); if(!v)return;
  localStorage.setItem('mc_pwd',v); document.getElementById('set-pwd').value='';
  updatePwdUI();
  toast('✓ Пароль сохранён');
}

async function removePwd() {
  if(!(await mcAsk('Убрать пароль? Приложение будет открываться без пароля.', 'Убрать', 'Отмена'))) return;
  localStorage.removeItem('mc_pwd');
  updatePwdUI();
  toast('✓ Пароль убран');
}

function updatePwdUI() {
  const hasPwd = !!localStorage.getItem('mc_pwd');
  document.getElementById('pwd-label').textContent = hasPwd ? 'Сменить пароль' : 'Добавить пароль';
  const removeBtn = document.getElementById('pwd-remove-btn');
  if(removeBtn) removeBtn.style.display = hasPwd ? 'block' : 'none';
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
