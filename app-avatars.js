// ═══════════════════════════════════════════
//  КРУЖКИ С ФОТО У ИМЁН (15 декабря 2026, вариант «В»)
//  • своё фото — в профиле (profiles.avatar), его видят все участники;
//  • «картинка для себя» — в member_aliases.avatar, видна только мне и заменяет его фото у меня;
//  • без фото — цветной кружок с буквой, цвет по имени (как в экране Б на ПК).
//  Одна функция mcAvatar() рисует кружок во всех местах рядом с именем.
// ═══════════════════════════════════════════
let mcAvProf = {};   // userId -> своё фото человека (data:image/jpeg;base64,…)
let mcAvOwn = {};    // userId -> моя картинка для него
const MC_AV_CACHE = 'mc_av_v1';
try { const c = JSON.parse(localStorage.getItem(MC_AV_CACHE) || '{}'); mcAvProf = c.p || {}; mcAvOwn = c.o || {}; } catch(e) {}

(function mcAvStyle() {
  const st = document.createElement('style');
  st.textContent = `
  .mc-av { display:inline-flex; align-items:center; justify-content:center; flex:none; border-radius:50%; box-sizing:border-box;
    background-size:cover; background-position:center; color:#1a1400; font-weight:700; line-height:1; vertical-align:middle;
    border:1.5px solid rgba(255,255,255,.75); overflow:hidden; user-select:none; }
  .mc-av.mc-av-img { color:transparent; }
  .mc-av.mc-av-off { filter:grayscale(1); opacity:.45; border-style:dashed; }
  .mc-av.mc-av-tap { cursor:pointer; }
  #mc-av-menu { position:fixed; z-index:2100; background:var(--s1); border:1px solid var(--b1); border-radius:12px; padding:4px; box-shadow:0 8px 28px rgba(0,0,0,.5); min-width:210px; }
  #mc-av-menu button { display:flex; width:100%; gap:8px; align-items:center; background:none; border:none; color:var(--t1); font-family:inherit; font-size:14px; padding:10px 12px; border-radius:8px; cursor:pointer; text-align:left; }
  #mc-av-menu button:hover { background:var(--s2); }
  #mc-av-menu .mc-av-mh { font-size:12px; color:var(--t3); padding:6px 12px 4px; }`;
  document.head.appendChild(st);
})();

function mcAvMe() { return currentUser?.id || ''; }
function mcAvSave() { try { localStorage.setItem(MC_AV_CACHE, JSON.stringify({ p: mcAvProf, o: mcAvOwn })); } catch(e) {} }
// найти user_id по имени: сначала в этом кабинете, потом во всех
function mcAvUid(spaceId, name) {
  if(!name) return '';
  if(name === 'Я') return mcAvMe();
  const me = (localStorage.getItem('mc_current_member') || '').toLowerCase();
  if(me && String(name).toLowerCase() === me) return mcAvMe();
  const look = sp => ((sp?.members) || []).find(m => m.name === name)?.user_id;
  const sp = (spaces || []).find(s => s.id === spaceId);
  return look(sp) || (spaces || []).map(look).find(Boolean) || '';
}
function mcAvSrc(uid) { return (uid && (mcAvOwn[uid] || mcAvProf[uid])) || ''; }
function mcAvColor(label) {
  if(typeof mcLbColor === 'function') return mcLbColor(label);
  const C = ['#b48ef0','#7fc8a9','#e8c56a','#6fb3e8','#e88f6f','#e86fa8','#9ccf6a','#c9a27e'];
  let h = 2166136261; for(const ch of String(label || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return C[((h ^ (h >>> 13)) >>> 0) % C.length];
}
function mcAvLetter(label) { const s = String(label || '?').trim(); return (s.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase(); }
// o: { name, label, userId, spaceId, size, faded, menu, title }
function mcAvatar(o) {
  o = o || {};
  const uid = o.userId || mcAvUid(o.spaceId, o.name);
  let label = o.label;
  if(!label) label = uid === mcAvMe() && uid ? 'Я' : (uid && typeof getDisplayName === 'function' ? getDisplayName(o.spaceId, uid, o.name) : o.name);
  const size = o.size || 22, src = mcAvSrc(uid);
  const tap = o.menu && uid;
  const cls = 'mc-av' + (src ? ' mc-av-img' : '') + (o.faded ? ' mc-av-off' : '') + (tap ? ' mc-av-tap' : '');
  const style = `width:${size}px;height:${size}px;font-size:${Math.max(8, Math.round(size * .46))}px;background-color:${mcAvColor(label)};${src ? `background-image:url('${src}');` : ''}${o.style || ''}`;
  return `<span class="${cls}" data-uid="${esc(uid || '')}" data-lbl="${esc(label || '')}" data-sp="${esc(o.spaceId || '')}" data-nm="${esc(o.name || '')}" title="${esc(o.title || label || '')}" style="${style}"${tap ? ' onclick="mcAvMenu(event,this)"' : ''}>${src ? '' : esc(mcAvLetter(label))}</span>`;
}
// после загрузки фото — обновить уже нарисованные кружки, не перерисовывая экраны
function mcAvPaint() {
  document.querySelectorAll('.mc-av[data-uid]').forEach(el => {
    const uid = el.dataset.uid; if(!uid) return;
    const src = mcAvSrc(uid);
    el.classList.toggle('mc-av-img', !!src);
    el.style.backgroundImage = src ? `url('${src}')` : '';
    el.textContent = src ? '' : mcAvLetter(el.dataset.lbl);
  });
}

let _mcAvLoadedAt = 0, _mcAvColsMissing = false;
async function mcAvLoad(force) {
  if(!currentUser?.id || typeof sb === 'undefined') return;
  if(!force && Date.now() - _mcAvLoadedAt < 60000) return;
  _mcAvLoadedAt = Date.now();
  const ids = new Set([currentUser.id]);
  (spaces || []).forEach(s => (s.members || []).forEach(m => { if(m.user_id) ids.add(m.user_id); }));
  try {
    const { data, error } = await sb.from('profiles').select('id,avatar').in('id', [...ids]);
    if(error) throw error;
    const p = {}; (data || []).forEach(r => { if(r.avatar) p[r.id] = r.avatar; });
    mcAvProf = p; _mcAvColsMissing = false;
  } catch(e) { if(/avatar/i.test(String(e?.message || ''))) _mcAvColsMissing = true; }
  try {
    const { data, error } = await sb.from('member_aliases').select('target_user_id,avatar').eq('viewer_user_id', currentUser.id);
    if(error) throw error;
    const o = {}; (data || []).forEach(r => { if(r.avatar) o[r.target_user_id] = r.avatar; });
    mcAvOwn = o;
  } catch(e) {}
  mcAvSave(); mcAvPaint(); mcAvMineBits();
}
// первая загрузка — как только есть пользователь и кабинеты; дальше раз в 10 минут и при возвращении в приложение
(function mcAvBoot() {
  let tries = 0;
  const t = setInterval(() => {
    tries++;
    if(typeof currentUser !== 'undefined' && currentUser?.id && (spaces || []).length) { clearInterval(t); mcAvLoad(true); mcAvMineBits(); }
    else if(tries > 120) clearInterval(t);
  }, 1000);
  setInterval(() => { if(document.visibilityState === 'visible') mcAvLoad(true); }, 600000);
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') mcAvLoad(); });
})();

// ── Свой кружок в ⚙️ Настройках и у своего имени в лобби ──
function mcAvMineBits() {
  const me = mcAvMe(); if(!me) return;
  const body = document.querySelector('#set-ov .sheet > div[style*="padding:16px 20px"]');
  if(body && !document.getElementById('mc-av-setrow')) {
    const row = document.createElement('div');
    row.id = 'mc-av-setrow';
    row.setAttribute('style', 'display:flex;align-items:center;gap:12px;cursor:pointer');
    row.setAttribute('onclick', "mcAvOpen('me')");
    body.insertBefore(row, body.firstChild);
  }
  const row = document.getElementById('mc-av-setrow');
  if(row) row.innerHTML = mcAvatar({ userId: me, label: currentUser?.display_name || 'Я', size: 46 }) +
    `<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600">Мой кружок</div><div style="font-size:12px;color:var(--t2);margin-top:2px">${mcAvProf[me] ? 'Фото видят все участники' : 'Добавьте фото — его увидят все участники'}</div></div>` +
    `<span style="background:var(--s2);border:1px solid var(--b1);border-radius:8px;padding:7px 12px;font-size:13px;color:var(--t1)">Изменить</span>`;
  const greet = document.getElementById('lobby-greet'), user = document.getElementById('lobby-user');
  if(greet && user && !document.getElementById('mc-av-lobby')) {
    const box = greet.parentNode, wrap = document.createElement('div');
    wrap.setAttribute('style', 'min-width:0');
    box.insertBefore(wrap, greet); wrap.appendChild(greet); wrap.appendChild(user);
    box.style.display = 'flex'; box.style.alignItems = 'center'; box.style.gap = '12px';
    const a = document.createElement('span'); a.id = 'mc-av-lobby'; a.title = 'Мой кружок';
    a.setAttribute('onclick', "mcAvOpen('me')"); a.style.cursor = 'pointer'; a.style.flex = 'none';
    box.insertBefore(a, wrap);
  }
  const la = document.getElementById('mc-av-lobby');
  if(la) la.innerHTML = mcAvatar({ userId: me, label: currentUser?.display_name || 'Я', size: 44 });
}

// ── Меню у чужого кружка: переименовать / картинка для себя / вернуть его фото ──
function mcAvMenu(ev, el) {
  ev.stopPropagation(); ev.preventDefault();
  document.getElementById('mc-av-menu')?.remove();
  const uid = el.dataset.uid, me = mcAvMe();
  if(!uid) return;
  if(uid === me) { mcAvOpen('me'); return; }
  let spaceId = el.dataset.sp, official = el.dataset.nm;
  const sp = (spaces || []).find(s => s.id === spaceId && (s.members || []).some(m => m.user_id === uid)) || (spaces || []).find(s => (s.members || []).some(m => m.user_id === uid));
  if(sp) { spaceId = sp.id; official = (sp.members || []).find(m => m.user_id === uid)?.name || official; }
  const m = document.createElement('div'); m.id = 'mc-av-menu';
  m.innerHTML = `<div class="mc-av-mh">${esc(el.dataset.lbl || official || '')}</div>
    <button onclick="document.getElementById('mc-av-menu').remove();openEditMemberAlias('${esc(spaceId)}','${esc(uid)}','${esc(official)}')">✏️ Переименовать для себя</button>
    <button onclick="document.getElementById('mc-av-menu').remove();mcAvOpen({uid:'${esc(uid)}',spaceId:'${esc(spaceId)}',name:'${esc(official)}'})">🖼 Картинка для себя</button>
    ${mcAvOwn[uid] ? `<button onclick="document.getElementById('mc-av-menu').remove();mcAvClearOwn('${esc(uid)}','${esc(spaceId)}')">↺ Вернуть его фото</button>` : ''}`;
  document.body.appendChild(m);
  const r = el.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - mw - 8)) + 'px';
  m.style.top = (r.bottom + 6 + mh > innerHeight ? Math.max(8, r.top - mh - 6) : r.bottom + 6) + 'px';
  setTimeout(() => document.addEventListener('click', function h(e) { if(!m.contains(e.target)) { m.remove(); document.removeEventListener('click', h, true); } }, true), 0);
}

// ── Окно выбора фото: двигать пальцем/мышью, увеличивать ползунком ──
const MC_AV_V = 220, MC_AV_OUT = 192;
let _mcAv = null; // { mode:'me'|{uid,spaceId,name}, img, w, h, z, ox, oy }
function mcAvOpen(mode) {
  document.getElementById('mc-av-ov')?.remove();
  const me = mode === 'me', uid = me ? mcAvMe() : mode.uid;
  const name = me ? (currentUser?.display_name || 'Я') : (typeof getDisplayName === 'function' ? getDisplayName(mode.spaceId, uid, mode.name) : mode.name);
  const cur = me ? mcAvProf[uid] : mcAvOwn[uid];
  _mcAv = { mode, uid, img: null, w: 0, h: 0, z: 1, ox: 0, oy: 0, changed: false };
  const ov = document.createElement('div'); ov.id = 'mc-av-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2000;display:flex;align-items:center;justify-content:center;padding:16px');
  const btn = 'flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:18px;max-width:340px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700">${me ? 'Мой кружок' : 'Картинка для «' + esc(name) + '»'}</div>
    <div style="font-size:12px;color:var(--t3);margin:3px 0 12px">${me ? 'Фото видят все участники ваших кабинетов' : 'Видно только вам и заменяет его фото у вас везде'}</div>
    <div id="mc-av-vp" style="width:${MC_AV_V}px;height:${MC_AV_V}px;border-radius:50%;margin:0 auto;position:relative;overflow:hidden;border:2px solid var(--accent);background:var(--s2);touch-action:none;cursor:grab">
      <img id="mc-av-img" alt="" draggable="false" style="position:absolute;left:50%;top:50%;transform-origin:center;display:none;max-width:none;pointer-events:none">
      <div id="mc-av-ph" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${mcAvatar({ userId: uid, label: me ? (currentUser?.display_name || 'Я') : name, size: 120 })}</div>
    </div>
    <div style="display:flex;align-items:center;gap:10px;margin:12px 2px 4px"><span style="color:var(--t3)">−</span>
      <input id="mc-av-zoom" type="range" min="1" max="4" step="0.01" value="1" style="flex:1;accent-color:var(--accent)" oninput="mcAvZoom(this.value)"><span style="color:var(--t3)">+</span></div>
    <div style="font-size:11px;color:var(--t3);text-align:center;margin-bottom:12px">Двигайте фото пальцем или мышью, ползунок — увеличение</div>
    <div style="display:flex;gap:8px;margin-bottom:8px">
      <button style="${btn}" onclick="mcAvPick(false)">🖼 Из галереи</button>
      <button style="${btn}" onclick="mcAvPick(true)">📷 Камера</button>
    </div>
    <div style="display:flex;gap:8px">
      ${cur ? `<button style="${btn};color:var(--red);border-color:var(--red)" onclick="${me ? 'mcAvRemoveMine()' : `mcAvClearOwn('${esc(uid)}','${esc(mode.spaceId || '')}')`}">${me ? 'Убрать фото' : 'Вернуть его фото'}</button>` : ''}
      <button style="${btn}" onclick="mcAvClose()">Отмена</button>
      <button id="mc-av-save" style="${btn};background:var(--accent);color:#0f0f0f;border:none;font-weight:700" onclick="mcAvSaveImg()">Сохранить</button>
    </div>
    <input id="mc-av-file" type="file" accept="image/*" style="display:none" onchange="mcAvFile(this)">
  </div>`;
  ov.addEventListener('click', e => { if(e.target === ov) mcAvClose(); });
  document.body.appendChild(ov);
  if(cur) mcAvLoadImg(cur, false);
  mcAvDrag();
}
function mcAvClose() { document.getElementById('mc-av-ov')?.remove(); _mcAv = null; }
function mcAvPick(camera) {
  const f = document.getElementById('mc-av-file'); if(!f) return;
  if(camera) f.setAttribute('capture', 'user'); else f.removeAttribute('capture');
  f.value = ''; f.click();
}
function mcAvFile(inp) {
  const file = inp.files && inp.files[0]; if(!file) return;
  if(!/^image\//.test(file.type || 'image/')) { toast('Выберите фото', true); return; }
  const url = URL.createObjectURL(file);
  mcAvLoadImg(url, true);
}
function mcAvLoadImg(src, changed) {
  const img = new Image();
  img.onload = () => {
    if(!_mcAv) return;
    _mcAv.img = img; _mcAv.w = img.naturalWidth; _mcAv.h = img.naturalHeight; _mcAv.z = 1; _mcAv.ox = 0; _mcAv.oy = 0; _mcAv.changed = changed;
    const el = document.getElementById('mc-av-img'); if(!el) return;
    el.src = src; el.style.display = 'block';
    document.getElementById('mc-av-ph').style.display = 'none';
    document.getElementById('mc-av-zoom').value = 1;
    mcAvApply();
  };
  img.onerror = () => toast('Не удалось открыть фото', true);
  img.src = src;
}
function mcAvBase() { return _mcAv && _mcAv.w ? Math.max(MC_AV_V / _mcAv.w, MC_AV_V / _mcAv.h) : 1; }
function mcAvApply() {
  if(!_mcAv || !_mcAv.img) return;
  const s = mcAvBase() * _mcAv.z;
  const mx = Math.max(0, (_mcAv.w * s - MC_AV_V) / 2), my = Math.max(0, (_mcAv.h * s - MC_AV_V) / 2);
  _mcAv.ox = Math.max(-mx, Math.min(mx, _mcAv.ox)); _mcAv.oy = Math.max(-my, Math.min(my, _mcAv.oy));
  const el = document.getElementById('mc-av-img'); if(!el) return;
  el.style.width = _mcAv.w + 'px'; el.style.height = _mcAv.h + 'px';
  el.style.transform = `translate(-50%,-50%) translate(${_mcAv.ox}px,${_mcAv.oy}px) scale(${s})`;
}
function mcAvZoom(v) { if(!_mcAv) return; _mcAv.z = +v; _mcAv.changed = true; mcAvApply(); }
function mcAvDrag() {
  const vp = document.getElementById('mc-av-vp'); if(!vp) return;
  let p = null;
  vp.addEventListener('pointerdown', e => { if(!_mcAv?.img) return; p = { x: e.clientX, y: e.clientY, ox: _mcAv.ox, oy: _mcAv.oy }; try { vp.setPointerCapture(e.pointerId); } catch(_) {} vp.style.cursor = 'grabbing'; });
  vp.addEventListener('pointermove', e => { if(!p || !_mcAv) return; _mcAv.ox = p.ox + e.clientX - p.x; _mcAv.oy = p.oy + e.clientY - p.y; _mcAv.changed = true; mcAvApply(); });
  const up = () => { p = null; vp.style.cursor = 'grab'; };
  vp.addEventListener('pointerup', up); vp.addEventListener('pointercancel', up);
  vp.addEventListener('wheel', e => { if(!_mcAv?.img) return; e.preventDefault(); const z = Math.max(1, Math.min(4, _mcAv.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); document.getElementById('mc-av-zoom').value = z; mcAvZoom(z); }, { passive: false });
}
function mcAvRender() {
  const c = document.createElement('canvas'); c.width = c.height = MC_AV_OUT;
  const x = c.getContext('2d'), k = MC_AV_OUT / MC_AV_V, s = mcAvBase() * _mcAv.z;
  x.fillStyle = '#222'; x.fillRect(0, 0, MC_AV_OUT, MC_AV_OUT);
  x.imageSmoothingQuality = 'high';
  x.scale(k, k); x.translate(MC_AV_V / 2 + _mcAv.ox, MC_AV_V / 2 + _mcAv.oy); x.scale(s, s);
  x.drawImage(_mcAv.img, -_mcAv.w / 2, -_mcAv.h / 2);
  return c.toDataURL('image/jpeg', 0.82);
}
async function mcAvSaveImg() {
  if(!_mcAv) return;
  if(!_mcAv.img) { toast('Сначала выберите фото', true); return; }
  if(!_mcAv.changed) { mcAvClose(); return; }
  const url = mcAvRender(), mode = _mcAv.mode, uid = _mcAv.uid;
  const b = document.getElementById('mc-av-save'); if(b) { b.disabled = true; b.textContent = 'Сохраняю…'; }
  try {
    if(mode === 'me') {
      const { error } = await sb.from('profiles').update({ avatar: url }).eq('id', uid);
      if(error) throw error;
      mcAvProf[uid] = url;
    } else {
      const { error } = await sb.from('member_aliases').upsert({ space_id: mode.spaceId || null, viewer_user_id: mcAvMe(), target_user_id: uid, alias: (typeof memberAliases !== 'undefined' && memberAliases[uid]) || null, avatar: url, updated_at: new Date().toISOString() }, { onConflict: 'viewer_user_id,target_user_id' });
      if(error) throw error;
      mcAvOwn[uid] = url;
    }
    mcAvSave(); mcAvPaint(); mcAvMineBits(); mcAvClose();
    toast(mode === 'me' ? '✓ Фото сохранено — его увидят все' : '✓ Картинка сохранена — видна только вам');
  } catch(e) {
    if(b) { b.disabled = false; b.textContent = 'Сохранить'; }
    toast(/avatar|alias|null/i.test(String(e?.message || '')) ? 'Сначала выполните SQL avatars.sql в Supabase' : 'Не сохранилось: ' + (e?.message || 'нет сети'), true);
  }
}
async function mcAvRemoveMine() {
  const uid = mcAvMe();
  try {
    const { error } = await sb.from('profiles').update({ avatar: null }).eq('id', uid);
    if(error) throw error;
    delete mcAvProf[uid]; mcAvSave(); mcAvPaint(); mcAvMineBits(); mcAvClose(); toast('Фото убрано');
  } catch(e) { toast('Не получилось: ' + (e?.message || 'нет сети'), true); }
}
async function mcAvClearOwn(uid, spaceId) {
  try {
    const hasAlias = typeof memberAliases !== 'undefined' && memberAliases[uid];
    const q = sb.from('member_aliases');
    const { error } = hasAlias
      ? await q.update({ avatar: null }).eq('viewer_user_id', mcAvMe()).eq('target_user_id', uid)
      : await q.delete().eq('viewer_user_id', mcAvMe()).eq('target_user_id', uid);
    if(error) throw error;
    delete mcAvOwn[uid]; mcAvSave(); mcAvPaint(); mcAvClose(); toast('Вернули его фото');
  } catch(e) { toast('Не получилось: ' + (e?.message || 'нет сети'), true); }
}
