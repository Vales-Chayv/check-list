// ═══════════════════════════════════════════
//  HELPERS
// ═══════════════════════════════════════════
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0,10);
const nowStr = () => new Date().toLocaleString(langLocale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const esc = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const hex2rgba = (h,a) => {
  let s = String(h||'').trim().replace(/^#/,'');
  if(s.length === 3) s = s[0]+s[0]+s[1]+s[1]+s[2]+s[2]; // #abc → #aabbcc
  if(!/^[0-9a-f]{6}$/i.test(s)) s = '666666';           // мусор → серый
  const r=parseInt(s.slice(0,2),16), g=parseInt(s.slice(2,4),16), b=parseInt(s.slice(4,6),16);
  return `rgba(${r},${g},${b},${a})`;
};
const catColor = name => (cats.find(c=>c.name===name)||{}).color || '#666666';

// ─── Оформление текста записей: разрешаем только жирный/подчёркивание/цвет/размер ───
// stripTags — убрать все теги, вернуть чистый текст (для превью карточки)
function stripTags(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  return doc.body.textContent || '';
}
// sanitizeRich — оставить только разрешённое оформление, вырезать всё опасное (защита от XSS)
function sanitizeRich(html) {
  const okColor = v => /^(#[0-9a-f]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|[a-z]+)$/i.test(v);
  const okSize  = v => /^[\d.]+(px|em|rem|%|pt)$/i.test(v);
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  function walk(node) {
    let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { out += esc(n.nodeValue); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === 'BR') { out += '<br>'; return; }
      if (tag === 'B' || tag === 'STRONG') { out += '<b>' + walk(n) + '</b>'; return; }
      if (tag === 'U') { out += '<u>' + walk(n) + '</u>'; return; }
      if (tag === 'SPAN') {
        let st = '';
        const c  = n.style.getPropertyValue('color');
        const fs = n.style.getPropertyValue('font-size');
        const fw = n.style.getPropertyValue('font-weight');
        const td = n.style.getPropertyValue('text-decoration');
        if (c  && okColor(c))  st += 'color:' + c + ';';
        if (fs && okSize(fs))  st += 'font-size:' + fs + ';';
        if (fw && /^(bold|[6-9]00)$/i.test(fw)) st += 'font-weight:bold;';
        if (td && /underline/i.test(td))        st += 'text-decoration:underline;';
        out += st ? '<span style="' + st + '">' + walk(n) + '</span>' : walk(n);
        return;
      }
      if (tag === 'FONT') {
        let st = '';
        const c  = n.getAttribute('color');
        const sz = n.getAttribute('size');
        if (c && okColor(c)) st += 'color:' + c + ';';
        if (sz)              st += 'font-size:1.3em;';
        out += st ? '<span style="' + st + '">' + walk(n) + '</span>' : walk(n);
        return;
      }
      out += walk(n); // неразрешённый тег → оставляем только его текст
    });
    return out;
  }
  return walk(doc.body);
}
// applyFmt — применить оформление к выделению в contenteditable (встроенный движок браузера)
function applyFmt(cmd, value) {
  document.execCommand(cmd, false, value || null);
}

function fmtDate(s) {
  const d=new Date(s+'T12:00:00'),t=today(),y=new Date(Date.now()-86400000).toISOString().slice(0,10);
  if(s===t)return'Сегодня'; if(s===y)return'Вчера';
  return d.toLocaleDateString(langLocale(),{day:'numeric',month:'long'});
}

function deadlineInfo(dl) {
  if(!dl) return null;
  const t=new Date(); t.setHours(0,0,0,0);
  const d=new Date(dl+'T00:00:00'), diff=Math.round((d-t)/86400000);
  if(diff<0) return {text:`⏰ Просрочено ${Math.abs(diff)}д.`,cls:'dl-now',days:diff};
  if(diff===0) return {text:'⏰ Сегодня!',cls:'dl-now',days:0};
  if(diff===1) return {text:'⏰ Завтра',cls:'dl-soon',days:1};
  if(diff<=3) return {text:`⏰ Через ${diff}д.`,cls:'dl-soon',days:diff};
  if(diff<=7) return {text:`⏰ ${diff}дн.`,cls:'dl-week',days:diff};
  return {text:`📅 ${d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}`,cls:'dl-ok',days:diff};
}

function setSyncDot(s) {
  const d=document.getElementById('sdot');
  d.className='sdot'+(s==='sync'?' sync':s==='err'?' err':'');
  d.title = s==='ok'?'Синхронизировано':s==='sync'?'Синхронизация...':'Офлайн — изменения сохранены локально';
}

function toast(msg, err=false, ms) {
  const t=document.getElementById('toast');
  t.textContent=msg; t.className='toast'+(err?' err':'');
  t.style.zIndex='300000'; // этап 5, п. 1.2 и 7.1: подсказка всегда поверх открытых окон (их тёмный фон её закрывал)
  clearTimeout(t._mcT); // новая подсказка не гаснет из-за таймера предыдущей
  t.classList.add('on'); t._mcT = setTimeout(()=>t.classList.remove('on'), ms || 2500);
}
// этап 5: задача в записи ещё открыта? («для всех» — пока не отметились все)
function mcEntryOpen(e) {
  if(!e || e.done) return false;
  if(e.assigned_to === 'all' && Array.isArray(e.completions) && e.completions.length && e.completions.every(c => c && c.done)) return false;
  return true;
}
// ближайший срок карточки: у чата — только по открытым задачам (свой срок карточки у чата устаревал и «Сегодня» висело после выполнения всего)
function mcNearestDeadline(card) {
  const isChat = Array.isArray(card?.chatParticipants);
  return [isChat ? null : card?.deadline, ...(card?.entries||[]).filter(e => mcEntryOpen(e) && e.deadline).map(e => e.deadline)].filter(Boolean).sort()[0] || null;
}


// 17 декабря (защита базы, шаг 2): запросы к функции пушей идут с ключом вошедшего пользователя —
// сервер проверяет, кто прислал (раньше любой с публичным ключом мог слать пуши от имени приложения)
async function mcFuncHeaders() {
  let tok = (typeof SB_ANON !== 'undefined') ? SB_ANON : '';
  try { const { data } = await sb.auth.getSession(); if(data && data.session && data.session.access_token) tok = data.session.access_token; } catch(e) {}
  return { 'Content-Type': 'application/json', 'apikey': (typeof SB_ANON !== 'undefined') ? SB_ANON : '', 'Authorization': 'Bearer ' + tok };
}
