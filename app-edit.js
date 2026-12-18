// ═══════════════════════════════════════════
//  EDIT MODAL
// ═══════════════════════════════════════════
let tempEntryGroups = [];
let groupedMode = false;

function openEdit(id) {
  editId=id||null;
  const card=id?cards.find(c=>c.id===id):null;
  tempAtt=JSON.parse(JSON.stringify(card?.attachments||[]));
  tempEntries=JSON.parse(JSON.stringify(card?.entries||[])).map(e=>({...e,_saved:true}));
  tempHist=JSON.parse(JSON.stringify(card?.history||[]));
  tempRelIds=[...(card?.related_ids||[])];
  remOn=card?.reminder?.enabled||false;
  ballVal=card?.ball||'';
  const _bw=document.getElementById('e-ball-who'); if(_bw) _bw.value=card?.ballWho||'';
  freqVal=card?.reminder?.freq||'daily';
  customDays=[...(card?.reminder?.days||[])];
  remHour = Number.isInteger(card?.reminder?.hour) ? card.reminder.hour : 9;
  remMonthDay = Number.isInteger(card?.reminder?.monthDay) ? card.reminder.monthDay : 1;
  if(freqVal==='weekly') customDays=[Number.isInteger(customDays[0])?customDays[0]:0];

 const isFamily = currentSpace?.type === 'family';
  const isPersonal = currentSpace?.type === 'personal';
  tempEntryGroups = JSON.parse(JSON.stringify(card?.entryGroups||[]));
  groupedMode = !!(card?.entryGroups && card.entryGroups.length);
const deckBtn = document.getElementById('deck-btn');
  if(deckBtn) {
    deckBtn.style.display = (isPersonal && !card) ? 'flex' : 'none';
    deckBtn.style.color = groupedMode ? 'var(--accent)' : 'var(--t2)';
    deckBtn.style.borderColor = groupedMode ? 'var(--accent)' : 'var(--b1)';
  }
  const addBtn = document.querySelector('button[onclick="addEntry()"]');
  if(addBtn) addBtn.textContent = groupedMode ? '＋ Раздел' : '＋ Добавить запись';

  document.getElementById('edit-title').textContent=card?'Редактировать':'Новая карточка';
  document.getElementById('e-title').value=card?.title||'';
document.getElementById('e-body').closest('.fld').style.display = isFamily ? 'flex' : 'none';
  document.getElementById('e-body').value=card?.body||'';
  document.getElementById('e-priority').value=card?.priority||'normal';
  // новая карточка: рубрика по умолчанию — та, в которой мы сейчас (выбранный фильтр)
  const _defCat = card ? null : (filterCats.length===1 ? filterCats[0] : (filterCat!=='all' ? filterCat : null));
  populateCatSel(card?.category || ((_defCat && cats.some(c=>c.name===_defCat)) ? _defCat : undefined));

  // Family vs personal fields
  document.getElementById('status-fld').style.display   = isFamily ? 'none' : '';
 document.getElementById('assigned-fld').style.display = 'none';
  document.getElementById('ball-fld').style.display     = isFamily ? 'none' : '';

  if(isFamily) {
    const members = getSpaceMembers();
    const sel = document.getElementById('e-assigned');
    const defaultMember = card ? card.assigned_to : (localStorage.getItem('mc_current_member')||'');
    sel.innerHTML = '<option value="">👨‍👩‍👧 Для всех</option>' +
      members.map(m=>`<option value="${esc(m)}"${defaultMember===m?' selected':''}>${esc(m)}</option>`).join('');
  } else {
    { const _st = document.getElementById('e-status');
      if(card?.status==='waiting' && ![..._st.options].some(o=>o.value==='waiting')) _st.add(new Option('Ожидание','waiting')); // старые карточки со статусом «Ожидание»
      _st.value=card?.status||'new'; }
  }

  renderBall();
  renderAttPrev();
  renderEntriesEdit();
  renderHistList();
  renderRelatedList();
  updateRemUI();

  document.getElementById('del-btn').style.display=card?'block':'none';
  setSaveBtns(!!(card?.title));

  // Reset to first tab
  document.querySelectorAll('.mtab').forEach(t=>t.classList.remove('on'));
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));
  document.querySelector('.mtab').classList.add('on');
  document.getElementById('p-main').classList.add('on');

  document.getElementById('edit-ov').classList.add('on');
  setTimeout(()=>{document.getElementById('e-title').focus(); originalState=getState();},300);
}

function getState() {
  return JSON.stringify({
    title:document.getElementById('e-title')?.value||'',
    body:document.getElementById('e-body')?.value||'',
    entries:tempEntries
  });
}

function isDirty() { return originalState!==null && getState()!==originalState; }

// ═══════════════════════════════════════════
//  VOICE RECORDING
// ═══════════════════════════════════════════
let mediaRecorder=null, audioChunks=[], isRecording=false;

async function toggleVoice() {
  if(isRecording) {
    stopVoice();
  } else {
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      audioChunks=[];
      mediaRecorder=new MediaRecorder(stream);
      mediaRecorder.ondataavailable=e=>audioChunks.push(e.data);
     mediaRecorder.onstop=async()=>{
        const blob=new Blob(audioChunks,{type:'audio/webm'});
        stream.getTracks().forEach(t=>t.stop());
        try {
          const name=`Голосовое_${nowStr().replace(/[,:]/g,'-')}.webm`;
          const file=new File([blob],name,{type:'audio/webm'});
          const att=await (window.uploadDeferred||uploadToStorage)(file);
          tempAtt.push(att);
          renderAttPrev();
        } catch(e) { toast('Ошибка загрузки голоса: '+e.message,true); }
      };
      mediaRecorder.start();
      isRecording=true;
      const btn=document.getElementById('voice-btn');
      btn.classList.add('recording');
      btn.innerHTML='⏹ Стоп';
    } catch(e) { toast('Нет доступа к микрофону',true); }
  }
}

function stopVoice() {
  if(mediaRecorder&&mediaRecorder.state!=='inactive') mediaRecorder.stop();
  isRecording=false;
  const btn=document.getElementById('voice-btn');
  btn.classList.remove('recording');
  btn.innerHTML='🎙';
}

// ═══════════════════════════════════════════
//  EXIT WARNING (system language)
// ═══════════════════════════════════════════
const EXIT_MSGS = {
  ru:'Вы действительно хотите выйти?',
  he:'האם אתה בטוח שברצונך לצאת?',
  en:'Are you sure you want to exit?',
  ar:'هل أنت متأكد أنك تريد الخروج؟',
};
function getExitMsg() {
  const lang=(navigator.language||'en').slice(0,2);
  return EXIT_MSGS[lang]||EXIT_MSGS.en;
}
window.addEventListener('beforeunload',e=>{
  if(isDirty()){e.preventDefault();e.returnValue=getExitMsg();}
});

// тест-драйв 3, п. 1.4: своё окно вопроса вместо confirm() — у confirm() кнопки на языке браузера («Cancel»)
function mcAsk(text, okLabel, cancelLabel, danger) {
  return new Promise(res => {
    const ov = document.createElement('div');
    ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px');
    ov.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:20px;max-width:340px;width:100%;box-sizing:border-box">
      <div style="font-size:15px;line-height:1.5;margin-bottom:16px" dir="auto">${esc(text)}</div>
      <div style="display:flex;gap:8px">
        <button type="button" data-a="no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">${esc(cancelLabel || 'Отмена')}</button>
        <button type="button" data-a="ok" style="flex:1;background:${danger ? 'var(--red)' : 'var(--accent)'};color:${danger ? '#fff' : '#0f0f0f'};border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">${esc(okLabel || 'Да')}</button>
      </div></div>`;
    const done = v => { ov.remove(); res(v); };
    ov.querySelector('[data-a="ok"]').onclick = () => done(true);
    ov.querySelector('[data-a="no"]').onclick = () => done(false);
    ov.onclick = e => { if(e.target === ov) done(false); };
    document.body.appendChild(ov);
  });
}
// 18 декабря: окно ввода (mcPrompt) вызывают 14 мест (＋ Новая рубрика, переименование, перенос, скетч и др.), но в файлах его не оказалось —
// без него эти кнопки молча ничего не делают. Если где-то уже есть своё — оно остаётся.
if(typeof window.mcPrompt !== 'function') window.mcPrompt = function(text, def) {
  return new Promise(res => {
    const ov = document.createElement('div');
    ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px');
    ov.innerHTML = `<div style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--r);padding:20px;max-width:360px;width:100%;box-sizing:border-box">
      <div style="font-size:15px;line-height:1.5;margin-bottom:10px" dir="auto">${esc(text||'')}</div>
      <input type="text" dir="auto" style="width:100%;box-sizing:border-box;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:10px;font-size:15px;font-family:inherit;margin-bottom:14px">
      <div style="display:flex;gap:8px">
        <button type="button" data-a="no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Отмена</button>
        <button type="button" data-a="ok" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">OK</button>
      </div></div>`;
    const inp = ov.querySelector('input'); inp.value = def == null ? '' : String(def);
    const done = v => { ov.remove(); res(v); };
    ov.querySelector('[data-a="ok"]').onclick = () => done(inp.value);
    ov.querySelector('[data-a="no"]').onclick = () => done(null);
    ov.onclick = e => { if(e.target === ov) done(null); };
    inp.addEventListener('keydown', e => { if(e.key === 'Enter') { e.preventDefault(); done(inp.value); } else if(e.key === 'Escape') done(null); });
    document.body.appendChild(ov);
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
  });
};
function tryClose(force) {
  if(force !== true && isDirty()) { mcAsk('Есть несохранённые изменения. Выйти без сохранения?', 'Выйти', 'Остаться').then(ok => { if(ok) tryClose(true); }); return; }
  originalState=null;
  document.getElementById('edit-ov').classList.remove('on');
  document.getElementById('new-cat-box').style.display='none';
}

function checkDirty() { setSaveBtns(!!(document.getElementById('e-title').value.trim())); }
function setSaveBtns(en) { ['save-btn','save-btn2','save-btn3'].forEach(id=>{const b=document.getElementById(id);if(b)b.disabled=!en;}); }

// ── Похожие рубрики: «Дом» / «дом» / «Дома» / «Работа» и «Робота» не создаём дважды ──
function catNorm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ''); }
function catLev(a, b) { // расстояние правки (сколько букв поменять/добавить/убрать)
  if(Math.abs(a.length - b.length) > 2) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for(let i = 1; i <= a.length; i++) { const c = [i]; for(let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[b.length];
}
function catFindSimilar(name, names) {
  const n = catNorm(name); if(!n) return null;
  let best = null, bestD = 99;
  (names || []).forEach(x => {
    const m = catNorm(x); if(!m) return;
    let d = 99;
    if(m === n) d = 0;
    else if(Math.min(m.length, n.length) >= 3 && (m.startsWith(n) || n.startsWith(m)) && Math.abs(m.length - n.length) <= 3) d = 1; // «Дом» / «Дома», «Работа» / «Работа 2»
    else if(Math.min(m.length, n.length) >= 4) { const l = catLev(m, n); if(l <= (Math.min(m.length, n.length) >= 7 ? 2 : 1)) d = 1 + l; } // опечатки
    if(d < bestD) { bestD = d; best = x; }
  });
  return bestD < 99 ? best : null;
}
// окно «Похожая рубрика уже есть»: onUse — выбрать существующую, onCreate — всё равно создать новую
function catSimilarAsk(newName, existing, onUse, onCreate) {
  document.getElementById('cat-sim-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'cat-sim-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2000;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:8px">Похожая рубрика уже есть</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:12px;line-height:1.5">Вы вводите «<span dir="auto">${esc(newName)}</span>», а в кабинете уже есть:</div>
    <div style="display:flex;align-items:center;gap:8px;background:var(--s2);border-radius:var(--rsm);padding:10px 12px;margin-bottom:16px;font-size:15px;font-weight:600" dir="auto">${esc(existing)}</div>
    <button type="button" id="cs-use" style="width:100%;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:12px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;margin-bottom:8px">Выбрать «${esc(existing)}»</button>
    <div style="display:flex;gap:8px"><button type="button" id="cs-no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Отмена</button>
    <button type="button" id="cs-new" style="flex:1;background:none;border:1px solid var(--b1);color:var(--t1);border-radius:var(--rsm);padding:10px;font-size:13px;cursor:pointer;font-family:inherit">Всё равно создать</button></div>
  </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#cs-use').onclick = () => { ov.remove(); onUse && onUse(existing); };
  ov.querySelector('#cs-new').onclick = () => { ov.remove(); onCreate && onCreate(); };
  ov.querySelector('#cs-no').onclick = () => ov.remove();
}

// Cat select
function populateCatSel(sel) {
  const s=document.getElementById('e-cat');
  // Личный кабинет: подсказки готовых рубрик (создаются только если выбрать и сохранить)
  const sug = (currentSpace?.type==='personal' ? ['Работа','Семья','Дом','Проекты'] : []).filter(n=>!catFindSimilar(n, cats.map(c=>c.name)));
  s.innerHTML=cats.map(c=>`<option value="${c.name}"${c.name===sel?' selected':''}>${esc(c.name)}</option>`).join('')+sug.map(n=>`<option value="__sug:${n}">${n} (новая)</option>`).join('')+'<option value="__new">+ Новая рубрика</option>';
}
function onCatChange() { if(document.getElementById('e-cat').value==='__new'){document.getElementById('new-cat-box').style.display='flex';initPalette(); setTimeout(()=>{ const i=document.getElementById('e-new-cat'); if(i){ i.scrollIntoView({block:'center',behavior:'smooth'}); i.focus(); } }, 80);} }
function initPalette() {
  const usedColors = new Set(cats.map(c=>c.color));
  document.getElementById('cat-pal').innerHTML = COLORS.map(c => {
    const used = usedColors.has(c);
    return `<div class="swatch${c===newCatColor?' on':''}" style="background:${c};${used?'box-shadow:inset 0 0 0 2px rgba(255,255,255,.5);':''}" onclick="pickColor('${c}',this)" title="${used?'Уже используется':''}">
      ${used?'<div style="position:absolute;bottom:1px;right:1px;width:6px;height:6px;background:white;border-radius:50%;opacity:.8"></div>':''}
    </div>`;
  }).join('');
}
function pickColor(c,el) { newCatColor=c; document.querySelectorAll('.swatch').forEach(s=>s.classList.remove('on')); el.classList.add('on'); }
async function addCat(force) {
  const nm=document.getElementById('e-new-cat').value.trim(); if(!nm)return;
  const _useCat = name => { populateCatSel(name); document.getElementById('e-cat').value=name; document.getElementById('new-cat-box').style.display='none'; document.getElementById('e-new-cat').value=''; };
  if(cats.find(c=>c.name===nm)) { _useCat(nm); toast('Такая рубрика уже есть — выбрана она'); return; }
  const _sim = force ? null : catFindSimilar(nm, cats.map(c=>c.name));
  if(_sim) { catSimilarAsk(nm, _sim, _useCat, () => addCat(true)); return; }
  const cat={name:nm,color:newCatColor};
  cats.push(cat); await dbAddCat(cat);
  populateCatSel(nm); document.getElementById('e-cat').value=nm;
  document.getElementById('new-cat-box').style.display='none';
  document.getElementById('e-new-cat').value='';
  renderCats();
}

// Ball
function renderBall() {
  document.querySelectorAll('#seg-ball .seg-btn').forEach(b=>{ b.classList.toggle('on', b.dataset.ball===ballVal); });
  const _bw=document.getElementById('e-ball-who'); if(_bw) _bw.style.display = ballVal==='theirs' ? 'block' : 'none';
}
(function(){
  const seg=document.getElementById('seg-ball');
  if(!seg || document.getElementById('e-ball-who')) return;
  const i=document.createElement('input');
  i.id='e-ball-who'; i.placeholder='У кого мяч? (имя)'; i.setAttribute('dir','auto'); i.style.cssText='display:none;margin-top:8px';
  i.addEventListener('input', ()=>{ if(typeof checkDirty==='function') checkDirty(); });
  seg.insertAdjacentElement('afterend', i);
})();
document.getElementById('seg-ball').addEventListener('click',e=>{
  const btn=e.target.closest('.seg-btn'); if(!btn)return;
  ballVal=btn.dataset.ball; renderBall();
});

// Reminder
function toggleRem() { remOn=!remOn; updateRemUI(); }
var remHour = 9, remMonthDay = 1;
(function(){
  const picker = document.getElementById('day-picker');
  if(!picker || document.getElementById('rem-monthday-row')) return;
  const row = document.createElement('div');
  row.id = 'rem-monthday-row'; row.style.cssText = 'display:none;align-items:center;gap:8px';
  row.innerHTML = '<span style="font-size:13px;color:var(--t2)">Число месяца</span><select id="rem-monthday" style="background:var(--s1);border:1px solid var(--b1);border-radius:var(--rsm);padding:7px 10px;font-size:14px;color:var(--t1);font-family:inherit"></select>';
  const sel = row.querySelector('select');
  for(let d = 1; d <= 31; d++) { const o = document.createElement('option'); o.value = d; o.textContent = d; sel.appendChild(o); }
  sel.addEventListener('change', () => { remMonthDay = parseInt(sel.value, 10) || 1; });
  picker.insertAdjacentElement('afterend', row);
})();
function syncRemHour() {
  const sel = document.getElementById('rem-hour'); if(!sel) return;
  if(!sel.options.length) {
    for(let h = 0; h < 24; h++) {
      const o = document.createElement('option');
      o.value = h; o.textContent = String(h).padStart(2,'0') + ':00';
      sel.appendChild(o);
    }
  }
  sel.value = String(remHour);
  document.getElementById('rem-hour-row').style.display = 'flex';
  const _mdSel = document.getElementById('rem-monthday'); if(_mdSel) _mdSel.value = String(remMonthDay);
  const _mdRow = document.getElementById('rem-monthday-row'); if(_mdRow) _mdRow.style.display = freqVal==='monthly' ? 'flex' : 'none';
}
document.getElementById('seg-freq').addEventListener('click', () => setTimeout(syncRemHour, 0));
function updateRemUI() {
  syncRemHour();
  const track=document.getElementById('rem-track');
  track.querySelector('.tog-knob').style.left=remOn?'23px':'3px';
  track.style.background=remOn?'var(--accent)':'var(--s1)';
  document.getElementById('rem-opts').style.display=remOn?'flex':'none';
  if(remOn){
    document.querySelectorAll('#seg-freq .seg-btn').forEach(b=>b.classList.toggle('on',b.dataset.freq===freqVal));
    document.getElementById('day-picker').style.display=freqVal==='custom'?'flex':'none';
    document.querySelectorAll('.day-btn').forEach(b=>b.classList.toggle('on',customDays.includes(+b.dataset.d)));
    document.getElementById('day-picker').style.display=(freqVal==='custom'||freqVal==='weekly')?'flex':'none';
  }
}
document.getElementById('seg-freq').addEventListener('click',e=>{
  const btn=e.target.closest('.seg-btn'); if(!btn)return;
  freqVal=btn.dataset.freq;
  if(freqVal==='weekly') customDays=[Number.isInteger(customDays[0])?customDays[0]:0];
  setTimeout(()=>{ document.getElementById('day-picker').style.display=(freqVal==='custom'||freqVal==='weekly')?'flex':'none'; document.querySelectorAll('.day-btn').forEach(b=>b.classList.toggle('on',customDays.includes(+b.dataset.d))); }, 0);
  document.querySelectorAll('#seg-freq .seg-btn').forEach(b=>b.classList.toggle('on',b===btn));
  document.getElementById('day-picker').style.display=freqVal==='custom'?'flex':'none';
});
document.getElementById('days-row').addEventListener('click',e=>{
  const btn=e.target.closest('.day-btn'); if(!btn)return;
  const d=+btn.dataset.d; const i=customDays.indexOf(d);
  if(freqVal==='weekly') { customDays=[d]; document.querySelectorAll('.day-btn').forEach(b=>b.classList.toggle('on',+b.dataset.d===d)); return; }
  if(i>=0)customDays.splice(i,1); else{customDays.push(d);customDays.sort();}
  btn.classList.toggle('on',customDays.includes(d));
});

// Files
async function handleFiles(inp) {
  const files = Array.from(inp.files);
  inp.value = '';
  for(const f of files) {
    try {
      toast('⏳ Загрузка ' + f.name + '...');
      const att = await (window.uploadDeferred || uploadToStorage)(f);
      tempAtt.push(att);
      renderAttPrev();
    } catch(e) {
      toast('Ошибка загрузки: ' + e.message, true);
    }
  }
}
 
async function deleteCardById(id) {
  const _gone=cards.find(c=>c.id===id);
  cards=cards.filter(c=>c.id!==id);
  render(); toast('Карточка удалена');
  await dbDelete(id, _gone);
}

function renderAttPrev() {
  document.getElementById('att-prev').innerHTML=tempAtt.map(a=>{
    if(a.type?.startsWith('image/'))
      return`<div class="att-img"><img src="${a.data}"><button class="att-del" onclick="rmAtt('${a.id}')">✕</button></div>`;
    if(a.type?.startsWith('audio/'))
      return`<div class="att-file" style="position:relative;margin:4px 6px 0 0"><span class="audio-chip">🎙 ${esc(a.name)}</span><button type="button" class="att-del" onclick="rmAtt('${a.id}')" title="Убрать">✕</button></div>`;
    // тест-драйв 3, п. 6.5: у файлов такой же заметный красный ✕, как у фото
    return`<div class="att-file" style="position:relative;margin:4px 6px 0 0" title="${esc(a.name)}">${a.type?.startsWith('video/')?'🎥':'📎'}${esc(a.name.length>20?a.name.slice(0,18)+'…':a.name)}<button type="button" class="att-del" onclick="rmAtt('${a.id}')" title="Убрать">✕</button></div>`;
  }).join('');
}
function rmAtt(id) { tempAtt=tempAtt.filter(a=>a.id!==id); renderAttPrev(); }

// Entries
function autoResize(el) {
  if(!el) return;
  el.style.height='auto';
  el.style.height=el.scrollHeight+'px';
}

function renderEntriesEdit() {
  const wrap = document.getElementById('e-entries-wrap');
  const el = document.getElementById('e-entries');
  const newArea = document.getElementById('e-new-entry-area');
  if(!wrap || !el || !newArea) return;

  const existing = tempEntries.filter(e => e._saved);
  const newEntries = tempEntries.filter(e => !e._saved);

  const entryRowHTML = (e) => `<div class="entry-row">
    <div class="entry-cb${e.done?' on':''}" onclick="toggleEditEntry('${e.id}')">${e.done?checkSVG():''}</div>
    <div style="flex:1">
      <div class="entry-textarea" contenteditable="true" oninput="updateEntry('${e.id}',this.innerHTML)" dir="auto">${sanitizeRich(e.text)}</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:3px">
        <div class="entry-date" style="flex:1">${e.date}</div>
        <input type="date" value="${e.deadline||''}" onchange="updateEntryDeadline('${e.id}',this.value)"
          style="background:transparent;border:none;border-bottom:1px solid var(--b1);color:var(--t1);font-size:11px;font-family:inherit;padding:1px 2px;width:130px">
      </div>
      ${currentSpace?.type==='family'?`<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">
  <button type="button" class="ae-assign-btn${!e.assigned_to?' on':''}" data-entryid="${e.id}" data-val="" onclick="editToggleAssign(this,'${e.id}','')" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:${!e.assigned_to?'var(--accent)':'transparent'};color:${!e.assigned_to?'#0f0f0f':'var(--t2)'};cursor:pointer">👤 Никому</button>
  <button type="button" class="ae-assign-btn${e.assigned_to==='all'?' on':''}" data-entryid="${e.id}" data-val="all" onclick="editToggleAssign(this,'${e.id}','all')" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:${e.assigned_to==='all'?'var(--accent)':'transparent'};color:${e.assigned_to==='all'?'#0f0f0f':'var(--t2)'};cursor:pointer">👥 Все</button>
  ${(typeof mcAssignPool==='function' ? mcAssignPool(cards.find(c=>c.id===editId)) : (currentSpace?.members||[])).map(m=>`<button type="button" class="ae-assign-btn${e.assigned_to===m.name?' on':''}" data-entryid="${e.id}" data-val="${esc(m.name)}" onclick="editToggleAssign(this,'${e.id}','${esc(m.name)}')" style="font-size:11px;padding:3px 8px;border-radius:12px;border:1px solid var(--b1);background:${e.assigned_to===m.name?'var(--accent)':'transparent'};color:${e.assigned_to===m.name?'#0f0f0f':'var(--t2)'};cursor:pointer">${(typeof mcAvatar==='function'?mcAvatar({name:m.name,spaceId:currentSpaceId,size:15,style:'margin-right:4px'}):'')}${esc(m.name)}</button>`).join('')}
</div>`:''}
    </div>
    <button class="entry-del" onclick="rmEntry('${e.id}')">✕</button>
  </div>`;

  const fmtBar = `<div style="display:flex;gap:6px;margin:2px 0 6px;flex-wrap:wrap;align-items:center">
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('bold')" title="Жирный" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px"><b>Ж</b></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('underline')" title="Подчеркнуть" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px"><u>Ч</u></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('fontSize','5')" title="Крупнее" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t1);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px">A↑</button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#e8c56a')" title="Жёлтый" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#e8c56a"></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#e86060')" title="Красный" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#e86060"></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#5bb87a')" title="Зелёный" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#5bb87a"></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#5b9ee8')" title="Синий" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#5b9ee8"></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('foreColor','#a07de8')" title="Фиолетовый" style="width:20px;height:20px;border-radius:50%;border:1px solid var(--b1);cursor:pointer;padding:0;background:#a07de8"></button>
    <button type="button" onmousedown="event.preventDefault()" onclick="applyFmt('removeFormat')" title="Убрать оформление" style="background:var(--s2);border:1px solid var(--b1);border-radius:6px;padding:5px 9px;color:var(--t2);cursor:pointer;font-family:inherit;font-size:13px;min-width:30px">⌫</button>
  </div>`;

 function groupsBlockHTML(list) {
    const ungrouped = list.filter(e => !e.groupId);
    let out = '';
    tempEntryGroups.forEach(g => {
      const gEntries = list.filter(e => e.groupId === g.id);
      const expanded = g._expanded !== false;
      out += `<div class="group-block" data-groupid="${g.id}" style="border:1px solid var(--b1);border-radius:var(--rsm);margin-bottom:8px;overflow:hidden">
        ${g._naming ? `
          <input class="group-name-inp" data-groupid="${g.id}" value="${esc(g.name)}" placeholder="Название раздела" onblur="finishGroupName('${g.id}',this.value)" onkeydown="if(event.key==='Enter')this.blur()" style="width:100%;background:var(--bg);border:none;padding:10px 12px;color:var(--accent);font-size:13px;font-weight:700;font-family:inherit">
        ` : `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;background:var(--bg)">
            <span onclick="toggleGroupExpand('${g.id}')" style="flex:1;cursor:pointer;font-size:13px;font-weight:700;color:var(--accent)">${esc(g.name)||'Без названия'} <span style="color:var(--t3);font-weight:400">(${gEntries.length}) ${expanded?'▲':'▼'}</span></span>
            <button type="button" onclick="startRenameGroup('${g.id}')" style="background:none;border:none;color:var(--t3);font-size:12px;cursor:pointer;padding:2px 6px">✎</button>
          </div>
        `}
        ${expanded ? `<div style="padding:2px 12px">${gEntries.map(entryRowHTML).join('')}
          <button type="button" onclick="addEntryToGroup('${g.id}')" style="width:100%;background:none;border:none;color:var(--blue);font-size:12px;cursor:pointer;text-align:left;padding:8px 0;font-family:inherit">+ запись в раздел</button>
        </div>` : ''}
      </div>`;
    });
    if(ungrouped.length) out += ungrouped.map(entryRowHTML).join('');
    return out;
  }

 if(groupedMode) {
    wrap.style.display='none';
    el.innerHTML='';
    newArea.innerHTML = tempEntryGroups.length
      ? `<div style="background:var(--s2);border-radius:var(--rsm);padding:8px 12px;margin-bottom:4px">${fmtBar}${groupsBlockHTML(tempEntries)}</div>`
      : '';
    return;
  }

  if(existing.length) {
    wrap.style.display='block';
    el.innerHTML = existing.map(entryRowHTML).join('');
  } else {
    wrap.style.display='none';
    el.innerHTML='';
  }

  if(newEntries.length) {
    newArea.innerHTML=`<div style="background:var(--s2);border-radius:var(--rsm);padding:8px 12px;margin-bottom:4px">${fmtBar}${newEntries.map(entryRowHTML).join('')}</div>`;
  } else {
    newArea.innerHTML='';
  }
}
function toggleDeckMode() {
  groupedMode = true;
  const btn = document.getElementById('deck-btn');
  if(btn) { btn.style.color = 'var(--accent)'; btn.style.borderColor = 'var(--accent)'; }
  const addBtn = document.querySelector('button[onclick="addEntry()"]');
  if(addBtn) addBtn.textContent = '＋ Раздел';
  addEntryGroup();
}
function addEntry() {
  if(groupedMode) { addEntryGroup(); return; }
  tempEntries.unshift({id:uid(),text:'',date:nowStr(),done:false,_saved:false,deadline:null});
  renderEntriesEdit();
  setTimeout(()=>{const ta=document.querySelector('#e-new-entry-area .entry-textarea');if(ta)ta.focus();},50);
}
function addEntryGroup() {
  tempEntryGroups.unshift({id:uid(), name:'', _naming:true});
  renderEntriesEdit();
  setTimeout(()=>{const inp=document.querySelector('#e-new-entry-area .group-name-inp');if(inp)inp.focus();},50);
}
function addEntryToGroup(groupId) {
  tempEntries.unshift({id:uid(),text:'',date:nowStr(),done:false,_saved:false,deadline:null,groupId});
  renderEntriesEdit();
  setTimeout(()=>{const ta=document.querySelector(`.group-block[data-groupid="${groupId}"] .entry-textarea`);if(ta)ta.focus();},50);
}
function finishGroupName(groupId, val) {
  const g = tempEntryGroups.find(x=>x.id===groupId);
  if(g) { g.name = val.trim(); g._naming = false; }
  renderEntriesEdit();
}
function startRenameGroup(groupId) {
  const g = tempEntryGroups.find(x=>x.id===groupId);
  if(!g) return;
  g._naming = true;
  renderEntriesEdit();
  setTimeout(()=>{const inp=document.querySelector(`.group-name-inp[data-groupid="${groupId}"]`);if(inp){inp.focus();inp.select();}},50);
}
function toggleGroupExpand(groupId) {
  const g = tempEntryGroups.find(x=>x.id===groupId);
  if(g) { g._expanded = g._expanded===false ? true : false; renderEntriesEdit(); }
}
function updateEntryAssignee(entryId, val) {
  const e = tempEntries.find(x=>x.id===entryId);
  if(!e) return;
  if(!val) { e.assigned_to = null; e._selectedMembers = null; }
  else if(val === 'all') { e.assigned_to = 'all'; e._selectedMembers = null; }
  else {
    try {
      const arr = JSON.parse(val);
      if(Array.isArray(arr)) { e.assigned_to = 'all'; e._selectedMembers = arr; return; }
    } catch(_) {}
    e.assigned_to = val; e._selectedMembers = null;
  }
}
function toggleEditEntry(id) { const e=tempEntries.find(x=>x.id===id);if(e){e.done=!e.done;renderEntriesEdit();} }
function updateEntry(id,val) { const e=tempEntries.find(x=>x.id===id);if(e)e.text=val; }
function updateEntryDeadline(id,val) { const e=tempEntries.find(x=>x.id===id);if(e)e.deadline=val||null; }
function rmEntry(id) { tempEntries=tempEntries.filter(e=>e.id!==id); renderEntriesEdit(); }

// History
function renderHistList() {
  const el=document.getElementById('hist-list');
  if(!tempHist.length){el.innerHTML='<p style="color:var(--t3);font-size:13px;padding:10px 0">Появится после первого сохранения.</p>';return;}
  el.innerHTML=tempHist.slice().reverse().map(h=>`<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px solid var(--b1)"><div style="width:6px;height:6px;border-radius:50%;background:var(--accent);flex-shrink:0;margin-top:5px"></div><div><div style="font-size:13px">${esc(h.text)}</div><div style="font-size:11px;color:var(--t3)">${h.date}</div></div></div>`).join('');
}
function addHistNote() {
  const v=document.getElementById('e-note').value.trim(); if(!v)return;
  tempHist.push({date:nowStr(),text:v,type:'note'});
  document.getElementById('e-note').value=''; renderHistList();
}

// Related
function searchRelated(q) {
  const el=document.getElementById('rel-results');
  if(!q.trim()){el.style.display='none';return;}
  const res=cards.filter(c=>c.id!==editId&&!tempRelIds.includes(c.id)&&c.title.toLowerCase().includes(q.toLowerCase())).slice(0,6);
  if(!res.length){el.style.display='none';return;}
  el.innerHTML=res.map(c=>`<div onclick="addRelated('${c.id}')" style="padding:9px 13px;cursor:pointer;font-size:14px;border-bottom:1px solid var(--b1)">${esc(c.title)}<span style="font-size:11px;color:var(--t3);margin-left:5px">${c.category||''}</span></div>`).join('');
  el.style.display='block';
}
function addRelated(id) { if(!tempRelIds.includes(id))tempRelIds.push(id); document.getElementById('rel-search').value=''; document.getElementById('rel-results').style.display='none'; renderRelatedList(); }
function rmRelated(id) { tempRelIds=tempRelIds.filter(x=>x!==id); renderRelatedList(); }
function renderRelatedList() {
  const el=document.getElementById('rel-list');
  if(!tempRelIds.length){el.innerHTML='<span style="font-size:13px;color:var(--t3)">Нет связанных карточек</span>';return;}
  el.innerHTML=tempRelIds.map(id=>{const c=cards.find(x=>x.id===id);if(!c)return'';const col=catColor(c.category);return`<div style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:18px;border:1px solid ${hex2rgba(col,.4)};margin:3px;font-size:13px"><span style="color:${col}">🔗</span>${esc(c.title.length>24?c.title.slice(0,22)+'…':c.title)}<button onclick="rmRelated('${id}')" style="background:none;border:none;cursor:pointer;color:var(--t3);font-size:12px;padding:0;margin-left:2px">✕</button></div>`;}).join('');
}

// Подтверждение рубрики перед созданием новой карточки
function confirmRubricThen(name, onYes) {
  document.getElementById('cat-confirm-ov')?.remove();
  const col = (typeof catColor === 'function' ? catColor(name) : '') || '#888';
  const ov = document.createElement('div');
  ov.id = 'cat-confirm-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:2100;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;max-width:340px;width:100%;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:10px">Выбранная рубрика верна?</div>
    <div style="display:flex;align-items:center;gap:8px;background:var(--s2);border-radius:var(--rsm);padding:10px 12px;margin-bottom:16px;font-size:15px;word-break:break-word"><span style="width:10px;height:10px;border-radius:50%;background:${col};flex-shrink:0"></span><span dir="auto">${esc(name)}</span></div>
    <div style="display:flex;gap:8px">
      <button type="button" id="cc-no" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;font-size:14px;cursor:pointer;font-family:inherit">Нет, изменить</button>
      <button type="button" id="cc-yes" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:var(--rsm);padding:11px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit">Да, создать</button>
    </div>
  </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#cc-yes').onclick = () => { ov.remove(); onYes(); };
  ov.querySelector('#cc-no').onclick = () => {
    ov.remove();
    document.querySelectorAll('.mtab').forEach(t=>t.classList.remove('on'));
    document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));
    document.querySelector('.mtab')?.classList.add('on');
    document.getElementById('p-main')?.classList.add('on');
    const sel = document.getElementById('e-cat');
    if(sel) { sel.scrollIntoView({block:'center'}); sel.focus(); try { sel.showPicker && sel.showPicker(); } catch(_) {} }
  };
}

// Save
async function saveCard() {
  const title=document.getElementById('e-title').value.trim(); if(!title)return;
  const _rawCat=document.getElementById('e-cat').value;
  const catVal=_rawCat==='__new'?(cats[0]?.name||''):_rawCat.startsWith('__sug:')?_rawCat.slice(6):_rawCat;
  const isFamily = currentSpace?.type === 'family';
  if(!editId && !isFamily && currentSpace?.type !== 'group' && catVal && !window._catOk) { confirmRubricThen(catVal, () => { window._catOk = true; saveCard(); }); return; }
  window._catOk = false;
  if(_rawCat.startsWith('__sug:') && !cats.some(c=>c.name===catVal)) {
    const pal = (typeof COLORS !== 'undefined' && COLORS.length) ? COLORS : ['#e8c56a','#e8a63a','#e86060','#e85bb0','#c05be8','#a07de8','#5b9ee8','#5bc8e8','#5be8d0','#5bb87a','#8ee85b','#c8e85b'];
    const used = new Set(cats.map(c=>c.color));
    const nc = {name:catVal, color:(pal.find(c=>!used.has(c))||pal[0])};
    cats.push(nc); await dbAddCat(nc); renderCats();
  }
  const newStatus = isFamily ? (document.getElementById('e-status')?.value||'new') : document.getElementById('e-status').value;
  const assignedTo = isFamily ? (document.getElementById('e-assigned').value||null) : null;
  const oldCard=editId?cards.find(c=>c.id===editId):null;
  const oldStatus=oldCard?.status;
  const hist=[...tempHist];
  if(!editId) hist.push({date:nowStr(),text:'Карточка создана',type:'created'});
  else if(oldStatus&&oldStatus!==newStatus) hist.push({date:nowStr(),text:`Статус: ${ST_LABELS[oldStatus]} → ${ST_LABELS[newStatus]}`,type:'status'});
  else hist.push({date:nowStr(),text:'Обновлено',type:'note'});
  const _oldEnt = new Map(((oldCard&&oldCard.entries)||[]).map(x=>[x.id,x]));
  const _personal = !isFamily && currentSpace?.type!=='group';
  // этап 6 (3.1): запись без текста, но со сроком — не теряем (раньше срок мелькал на карточке и пропадал);
  // срок, поставленный здесь, зажигает ⭐ «в списке задач» — так же, как через «＋ запись»
  const cleanEntries=tempEntries.map(({_saved,...e})=>({...e,text:sanitizeRich(e.text)})).filter(e=>stripTags(e.text).trim()||e.deadline)
    .map(e=>(_personal && e.deadline && !(_oldEnt.get(e.id)||{}).deadline) ? {...e, inTasks:true} : e);
  let finalStatus=isFamily ? 'new' : newStatus;
  if(cleanEntries.length>0&&cleanEntries.every(e=>e.done)&&!oldCard?.pinned&&!(typeof mcIsChatCard==='function'&&mcIsChatCard(oldCard))) finalStatus='done'; // чат не уходит в «Готово»
  else if(editId && !isFamily && currentSpace?.type!=='group' && finalStatus===oldStatus && (oldStatus==='new' || (oldStatus==='done' && cleanEntries.some(e=>!e.done)))) {
    finalStatus='in_progress'; // любое изменение карточки → «В процессе»
    hist.push({date:nowStr(),text:`Статус: ${ST_LABELS[oldStatus]} → ${ST_LABELS.in_progress}`,type:'status'});
  }

  // Family space: wrap body+entries into session
  let sessionEntries = cleanEntries;
  const bodyVal = document.getElementById('e-body').value.trim();
  if(isFamily && !editId) {
    const sessionId = uid();
    const sessionCreator = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
    if(cleanEntries.length > 0) {
      sessionEntries = cleanEntries.map((e,i) => ({
        ...e, sessionId,
        sessionNote: i===0 ? (bodyVal||null) : null,
        sessionAtts: i===0 ? [...tempAtt] : [],
        sessionCreator,
        completions: e.assigned_to==='all'
  ? (e._selectedMembers||[]).length > 0
    ? e._selectedMembers.map(n=>({name:n,done:false}))
    : (currentSpace?.members||[]).map(m=>({name:m.name,done:false}))
  : null
      }));
    } else if(bodyVal) {
      sessionEntries = [{
        id:uid(), text:'', date:nowStr(), done:false, attachments:[],
        sessionId, sessionNote:bodyVal, sessionAtts:[...tempAtt],
        sessionCreator, completions:null, assigned_to:null, deadline:null
      }];
    }
  }

  // личный кабинет: голос, записанный в окне карточки (🎙), сохраняем отдельной записью с галочкой, а не просто файлом
  let _atts = tempAtt;
  if(!isFamily && currentSpace?.type!=='group') {
    const _oldIds = new Set((oldCard?.attachments||[]).map(x=>x.id));
    const _voice = tempAtt.filter(x => x.type?.startsWith('audio/') && !_oldIds.has(x.id));
    if(_voice.length) {
      _atts = tempAtt.filter(x => !_voice.includes(x));
      const _me = localStorage.getItem('mc_current_member')||currentUser?.display_name||'';
      sessionEntries = [..._voice.map(x => ({id:uid(), text:'', date:nowStr(), done:false, attachments:[], sessionId:uid(), sessionCreator:_me, sessionNote:null, sessionAtts:[x], assigned_to:null, completions:null, deadline:null})), ...sessionEntries];
    }
  }

  const data={
    title, body: isFamily&&!editId ? '' : bodyVal, category:catVal,
    status:finalStatus, priority:document.getElementById('e-priority').value||'normal',
    deadline:([...cleanEntries].filter(e=>!e.done&&e.deadline).map(e=>e.deadline).sort()[0])||null,
    ball:isFamily?'':ballVal,
    ballWho:(!isFamily&&ballVal==='theirs')?(document.getElementById('e-ball-who')?.value||'').trim():'',
    assigned_to:assignedTo,
    attachments: isFamily&&!editId ? [] : _atts,
   entries:sessionEntries,
    entryGroups: groupedMode ? tempEntryGroups.filter(g=>g.name||!g._naming).map(({_naming,_expanded,...g})=>g) : [],
    reminder:{enabled:remOn,freq:freqVal,days:customDays,hour:remHour,monthDay:remMonthDay,intervalMin:oldCard?.reminder?.intervalMin||null,intervalRun:oldCard?.reminder?.intervalRun||null},
    history:hist, related_ids:tempRelIds
  };
  setSaveBtns(false);
  if(editId){
    const card={...oldCard,...data};
    cards=cards.map(c=>c.id===editId?card:c);
    originalState=null;
    document.getElementById('edit-ov').classList.remove('on');
    render();
    toast('✓ Сохранено');
    await dbUpdate(card);
    try { const _na = cardAttsOf(card); storageRemoveAtts(cardAttsOf(oldCard).filter(a => !_na.some(n => n.data === a.data))); } catch(err) {} // убранные из карточки файлы — и из хранилища
  } else {
    const card={id:uid(),created_at:today(),space_id:currentSpaceId||'personal',created_by:localStorage.getItem('mc_current_member')||currentUser?.display_name||'',...data};
    cards.unshift(card);
    originalState=null;
    document.getElementById('edit-ov').classList.remove('on');
    render();
    toast('✓ Карточка создана');
    if(!isFamily && currentSpace?.type!=='group') setTimeout(()=>{ try{ openView(card.id); }catch(_){} }, 50); // открываем созданную карточку
	// Push уведомления при первой карточке
if(!localStorage.getItem('mc_push_asked')) {
  localStorage.setItem('mc_push_asked', '1');
  setTimeout(() => askPushPermission(), 500);
}
    await dbInsert(card);
  }
  setSaveBtns(true);
}

async function deleteCard() {
  if(!(await mcAsk('Удалить карточку?', 'Удалить', 'Отмена', true))) return; // тест-драйв 3, п. 1.4: кнопки по-русски
  const id = editId;
  const _gone=cards.find(c=>c.id===id);
  cards=cards.filter(c=>c.id!==id);
  originalState=null;
  document.getElementById('edit-ov').classList.remove('on');
  render(); toast('Карточка удалена');
  await dbDelete(id, _gone);
}

async function toggleDone(id) {
  const card=cards.find(c=>c.id===id); if(!card)return;
  const old=card.status; card.status=card.status==='done'?'in_progress':'done';
  card.history=[...(card.history||[]),{date:nowStr(),text:`Статус: ${ST_LABELS[old]} → ${ST_LABELS[card.status]}`,type:'status'}];
  render(); try{await dbUpdate(card);}catch(e){toast('Ошибка',true);}
}

async function toggleEntry(cardId,entryId) {
  const card=cards.find(c=>c.id===cardId); if(!card)return;
  const e=(card.entries||[]).find(x=>x.id===entryId); if(!e)return;
 e.done=!e.done;
  card.deadline = ([...(card.entries||[])].filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort()[0]) || null; // срок обложки = ближайший у невыполненных
  if(!card.pinned && !(typeof mcIsChatCard==='function' && mcIsChatCard(card)) && (card.entries||[]).length>0&&(card.entries||[]).every(x=>x.done)){
    card.status='done';
    card.history=[...(card.history||[]),{date:nowStr(),text:'Все записи выполнены → Готово',type:'status'}];
  } else if(typeof markInProgress==='function') markInProgress(card);
  render(); try{await dbUpdate(card);}catch(e){toast('Ошибка',true);}
  if(typeof maybeOfferReset==='function') maybeOfferReset(cardId, e.done);
}

// Tabs
document.getElementById('tabs').addEventListener('click',e=>{
  const btn=e.target.closest('.tab'); if(!btn)return;
  view=btn.dataset.view;
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('on')); btn.classList.add('on');
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('on',b.dataset.view===view));
  render();
});
document.getElementById('bnav').addEventListener('click',e=>{
  const btn=e.target.closest('.nav-btn'); if(!btn)return;
  view=btn.dataset.view;
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('on')); btn.classList.add('on');
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.view===view));
  render();
});
document.querySelectorAll('.mtab').forEach(btn=>btn.addEventListener('click',()=>{
  document.querySelectorAll('.mtab').forEach(t=>t.classList.remove('on'));
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));
  btn.classList.add('on');
  document.getElementById(btn.dataset.panel).classList.add('on');
  if(btn.dataset.panel==='p-history') renderHistList();
  if(btn.dataset.panel==='p-related') renderRelatedList();
}));
function editToggleAssign(btn, entryId, val) {
  const wrap = btn.closest('div[style*="margin-top:6px"]');
  if(!wrap) return;
  const allBtns = wrap.querySelectorAll('.ae-assign-btn');
  if(val === '' || val === 'all') {
    allBtns.forEach(b => { b.style.background='transparent'; b.style.color='var(--t2)'; b.classList.remove('on'); });
    btn.style.background = 'var(--accent)'; btn.style.color = '#0f0f0f'; btn.classList.add('on');
    updateEntryAssignee(entryId, val);
  } else {
    const noneBtns = wrap.querySelectorAll('[data-val=""], [data-val="all"]');
    noneBtns.forEach(b => { b.style.background='transparent'; b.style.color='var(--t2)'; b.classList.remove('on'); });
    btn.classList.toggle('on');
    btn.style.background = btn.classList.contains('on') ? 'var(--accent)' : 'transparent';
    btn.style.color = btn.classList.contains('on') ? '#0f0f0f' : 'var(--t2)';
    const selected = [...wrap.querySelectorAll('.ae-assign-btn.on')].map(b=>b.dataset.val).filter(v=>v);
    updateEntryAssignee(entryId, selected.length === 1 ? selected[0] : selected.length > 1 ? JSON.stringify(selected) : null);
  }
}
