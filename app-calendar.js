// ═══════════════════════════════════════════
//  CALENDAR
// ═══════════════════════════════════════════
let calView = 'month'; // 'month' | 'week' | 'day'
let calDate = new Date();
let calFilterCat = 'all';
let calFilterMember = 'all';
let calFilterPriority = 'all';
let calSpaceId = 'current';
let calAllCards = [];
let calAllEvents = [];
let calShowHols = localStorage.getItem('mc_show_hols') !== '0';   // показывать праздники
let calShowEvents = localStorage.getItem('mc_show_events') !== '0'; // показывать события
function calToggleHols() { calShowHols = !calShowHols; localStorage.setItem('mc_show_hols', calShowHols?'1':'0'); calRefreshFilters(); }
function calToggleEvents() { calShowEvents = !calShowEvents; localStorage.setItem('mc_show_events', calShowEvents?'1':'0'); calRefreshFilters(); }
let calEnabledCats = new Set(); // включённые пары «кабинет‖рубрика» (множественный выбор)
let calCatColors = {}; // цвета рубрик всех кабинетов: ключ «кабинет‖рубрика» → цвет
let calOpenCab = null; // какой кабинет развёрнут в панели (аккордеон)
let calShownCabs = new Set(); // кабинеты, вынесенные чипсами в верхнюю строку
let calRubPanelSp = ''; // кабинет, чьё окошко рубрик открыто (16 ноября)
let calRegion = localStorage.getItem('mc_region') || 'IL'; // регион: часовой пояс + праздники (пока только Израиль)
const CAL_REGIONS = { IL: { tz: 'Asia/Jerusalem' } }; // позже добавим другие страны
function calTZ() { return (CAL_REGIONS[calRegion] || CAL_REGIONS.IL).tz; }
function calTodayStr() { // «сегодня» как 'YYYY-MM-DD' в часовом поясе региона
  return new Intl.DateTimeFormat('en-CA', { timeZone: calTZ(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
let calPrioOpen = false; // развёрнуты ли кнопки приоритетов (🔥/⚡)
let calFromLobby = false; // календарь открыт с экрана кабинетов → вернуться туда при закрытии

const CAL_DAYS_RU = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
// ── Выходные дни и начало недели: в облаке (вместе с настройками Word), без сети — на устройстве ──
function calWeekCfg() {
  let c = null;
  try { if(typeof mcWordLocal === 'function') c = mcWordLocal().data.cal; } catch(e) {}
  if(!c) { try { c = JSON.parse(localStorage.getItem('mc_cal_week') || 'null'); } catch(e) {} }
  c = c || {};
  return { we: Array.isArray(c.we) ? c.we.filter(d => d >= 0 && d <= 6) : [5, 6], start: c.start === 1 ? 1 : 0 }; // заводские: пятница и суббота, неделя с воскресенья
}
function calWeekSave(c) {
  try { localStorage.setItem('mc_cal_week', JSON.stringify(c)); } catch(e) {}
  try { if(typeof mcWordSave === 'function') mcWordSave(d => { d.cal = { we: c.we.slice(), start: c.start }; }); } catch(e) {}
}
const calIsWeekend = dow => calWeekCfg().we.includes(dow);
const calDowOrder = () => { const s = calWeekCfg().start; return [0,1,2,3,4,5,6].map(i => (i + s) % 7); };
const calYmd = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); // дата по местному времени
function calOpenWeekSettings() {
  document.getElementById('cal-week-ov')?.remove();
  const ov = document.createElement('div');
  ov.id = 'cal-week-ov';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px');
  const chip = (on, extra) => `border-radius:14px;padding:7px 0;font-size:13px;cursor:pointer;font-family:inherit;border:1px solid ${on?'var(--accent)':'var(--b1)'};background:${on?'var(--accent)':'var(--s1)'};color:${on?'#0f0f0f':'var(--t2)'};font-weight:${on?700:400};${extra||''}`;
  const paint = () => {
    const c = calWeekCfg();
    const order = calDowOrder();
    ov.innerHTML = `<div style="background:var(--s2);border:1px solid var(--b1);border-radius:var(--r);padding:18px;width:100%;max-width:380px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><span style="font-size:16px;font-weight:700">⚙ ${t('Настройки календаря')}</span><button data-x="1" style="background:var(--s1);border:none;color:var(--t2);width:30px;height:30px;border-radius:50%;cursor:pointer;font-size:15px">✕</button></div>
      <div style="font-size:12px;color:var(--t3);margin-bottom:6px">${t('Выходные дни (подсвечиваются в календаре)')}</div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:8px">${order.map(d => `<button data-d="${d}" style="${chip(c.we.includes(d))}">${t(CAL_DAYS_RU[d])}</button>`).join('')}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">
        <button data-p="5,6" style="${chip(false,'padding:6px 10px')}">${t('Пт и Сб (заводские)')}</button>
        <button data-p="6,0" style="${chip(false,'padding:6px 10px')}">${t('Сб и Вс')}</button>
        <button data-p="" style="${chip(false,'padding:6px 10px')}">${t('Без выходных')}</button>
      </div>
      <div style="font-size:12px;color:var(--t3);margin-bottom:6px">${t('Неделя начинается с')}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><button data-s="0" style="${chip(c.start===0)}">${t('Воскресенья')}</button><button data-s="1" style="${chip(c.start===1)}">${t('Понедельника')}</button></div>
    </div>`;
  };
  const apply = c => { calWeekSave(c); paint(); renderCalendar(); };
  ov.onclick = e => {
    if(e.target === ov || e.target.closest('[data-x]')) { ov.remove(); return; }
    const b = e.target.closest('button'); if(!b) return;
    const c = calWeekCfg();
    if(b.dataset.d != null) { const d = +b.dataset.d; c.we = c.we.includes(d) ? c.we.filter(x => x !== d) : c.we.concat(d).sort(); apply(c); }
    else if(b.dataset.p != null) { c.we = b.dataset.p ? b.dataset.p.split(',').map(Number) : []; apply(c); }
    else if(b.dataset.s != null) { c.start = +b.dataset.s; apply(c); }
  };
  paint();
  document.body.appendChild(ov);
}
const CAL_MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const CAL_MONTHS_RU = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const CAL_HOLIDAYS_IL = {
  '2026-03-03': [{ ru:"Пурим", he:"פורים", en:"Purim", type:"major" }],
  '2026-04-02': [{ ru:"Песах (1-й день)", he:"פסח א׳", en:"Pesach I", type:"major" }],
  '2026-04-08': [{ ru:"Песах (7-й день)", he:"פסח ז׳", en:"Pesach VII", type:"major" }],
  '2026-04-14': [{ ru:"Йом ха-Шоа (День Катастрофы)", he:"יום השואה", en:"Yom HaShoah", type:"modern" }],
  '2026-04-21': [{ ru:"Йом ха-Зикарон (День памяти)", he:"יום הזכרון", en:"Yom HaZikaron", type:"modern" }],
  '2026-04-22': [{ ru:"Йом ха-Ацмаут (День независимости)", he:"יום העצמאות", en:"Yom HaAtzmaut", type:"modern" }],
  '2026-05-15': [{ ru:"Йом Йерушалаим (День Иерусалима)", he:"יום ירושלים", en:"Yom Yerushalayim", type:"modern" }],
  '2026-05-22': [{ ru:"Шавуот", he:"שבועות", en:"Shavuot", type:"major" }],
  '2026-07-23': [{ ru:"Тиша бе-Ав", he:"תשעה באב", en:"Tisha B'Av", type:"major" }],
  '2026-09-12': [{ ru:"Рош ха-Шана", he:"ראש השנה", en:"Rosh Hashana", type:"major" }],
  '2026-09-13': [{ ru:"Рош ха-Шана (2-й день)", he:"ראש השנה ב׳", en:"Rosh Hashana II", type:"major" }],
  '2026-09-21': [{ ru:"Йом Кипур", he:"יום כיפור", en:"Yom Kippur", type:"major" }],
  '2026-09-26': [{ ru:"Суккот", he:"סוכות א׳", en:"Sukkot", type:"major" }],
  '2026-10-03': [{ ru:"Шмини Ацерет / Симхат Тора", he:"שמיני עצרת", en:"Shmini Atzeret", type:"major" }],
  '2026-12-04': [{ ru:"Ханука", he:"חנוכה", en:"Hanukkah", type:"major" }],
  '2027-03-23': [{ ru:"Пурим", he:"פורים", en:"Purim", type:"major" }],
  '2027-04-22': [{ ru:"Песах (1-й день)", he:"פסח א׳", en:"Pesach I", type:"major" }],
  '2027-04-28': [{ ru:"Песах (7-й день)", he:"פסח ז׳", en:"Pesach VII", type:"major" }],
  '2027-05-04': [{ ru:"Йом ха-Шоа (День Катастрофы)", he:"יום השואה", en:"Yom HaShoah", type:"modern" }],
  '2027-05-11': [{ ru:"Йом ха-Зикарон (День памяти)", he:"יום הזכרון", en:"Yom HaZikaron", type:"modern" }],
  '2027-05-12': [{ ru:"Йом ха-Ацмаут (День независимости)", he:"יום העצמאות", en:"Yom HaAtzmaut", type:"modern" }],
  '2027-06-04': [{ ru:"Йом Йерушалаим (День Иерусалима)", he:"יום ירושלים", en:"Yom Yerushalayim", type:"modern" }],
  '2027-06-11': [{ ru:"Шавуот", he:"שבועות", en:"Shavuot", type:"major" }],
  '2027-08-12': [{ ru:"Тиша бе-Ав", he:"תשעה באב", en:"Tisha B'Av", type:"major" }],
  '2027-10-02': [{ ru:"Рош ха-Шана", he:"ראש השנה", en:"Rosh Hashana", type:"major" }],
  '2027-10-03': [{ ru:"Рош ха-Шана (2-й день)", he:"ראש השנה ב׳", en:"Rosh Hashana II", type:"major" }],
  '2027-10-11': [{ ru:"Йом Кипур", he:"יום כיפור", en:"Yom Kippur", type:"major" }],
  '2027-10-16': [{ ru:"Суккот", he:"סוכות א׳", en:"Sukkot", type:"major" }],
  '2027-10-23': [{ ru:"Шмини Ацерет / Симхат Тора", he:"שמיני עצרת", en:"Shmini Atzeret", type:"major" }],
  '2027-12-24': [{ ru:"Ханука", he:"חנוכה", en:"Hanukkah", type:"major" }],
  '2028-03-12': [{ ru:"Пурим", he:"פורים", en:"Purim", type:"major" }],
  '2028-04-11': [{ ru:"Песах (1-й день)", he:"פסח א׳", en:"Pesach I", type:"major" }],
  '2028-04-17': [{ ru:"Песах (7-й день)", he:"פסח ז׳", en:"Pesach VII", type:"major" }],
  '2028-04-24': [{ ru:"Йом ха-Шоа (День Катастрофы)", he:"יום השואה", en:"Yom HaShoah", type:"modern" }],
  '2028-05-01': [{ ru:"Йом ха-Зикарон (День памяти)", he:"יום הזכרון", en:"Yom HaZikaron", type:"modern" }],
  '2028-05-02': [{ ru:"Йом ха-Ацмаут (День независимости)", he:"יום העצמאות", en:"Yom HaAtzmaut", type:"modern" }],
  '2028-05-24': [{ ru:"Йом Йерушалаим (День Иерусалима)", he:"יום ירושלים", en:"Yom Yerushalayim", type:"modern" }],
  '2028-05-31': [{ ru:"Шавуот", he:"שבועות", en:"Shavuot", type:"major" }],
  '2028-08-01': [{ ru:"Тиша бе-Ав", he:"תשעה באב", en:"Tisha B'Av", type:"major" }],
  '2028-09-21': [{ ru:"Рош ха-Шана", he:"ראש השנה", en:"Rosh Hashana", type:"major" }],
  '2028-09-22': [{ ru:"Рош ха-Шана (2-й день)", he:"ראש השנה ב׳", en:"Rosh Hashana II", type:"major" }],
  '2028-09-30': [{ ru:"Йом Кипур", he:"יום כיפור", en:"Yom Kippur", type:"major" }],
  '2028-10-05': [{ ru:"Суккот", he:"סוכות א׳", en:"Sukkot", type:"major" }],
  '2028-10-12': [{ ru:"Шмини Ацерет / Симхат Тора", he:"שמיני עצרת", en:"Shmini Atzeret", type:"major" }],
  '2028-12-12': [{ ru:"Ханука", he:"חנוכה", en:"Hanukkah", type:"major" }],
};
const CAL_HOLIDAYS = { IL: CAL_HOLIDAYS_IL }; // регион → таблица праздников (позже добавим другие страны)
function calHolidays(dateStr) { // праздники на дату (массив, или []) по текущему региону
  const src = CAL_HOLIDAYS[calRegion];
  return (src && src[dateStr]) || [];
}
function calHolHtml(dateStr, size) { // size: 'sm' месяц | 'md' неделя | 'lg' день
  if(!calShowHols) return '';
  const hols = calHolidays(dateStr);
  if(!hols.length) return '';
  return hols.map(h => {
    const col = h.type === 'modern' ? '#5fb98e' : '#7aa2f7'; // современные — зелёный, крупные — синий
    const icon = h.type === 'modern' ? '🇮🇱' : '✡️';
    if(size === 'lg') {
      return `<div style="display:flex;align-items:center;gap:8px;background:${hex2rgba(col,.15)};border-left:4px solid ${col};border-radius:0 8px 8px 0;padding:10px 14px;margin-bottom:8px"><span style="font-size:16px">${icon}</span><span style="font-size:14px;font-weight:700;color:${col}">${esc(h.ru)}</span></div>`;
    }
    const fs = size === 'md' ? '11px' : '9px';
 return `<div title="${esc(h.ru)}" style="font-size:${fs};line-height:1.25;color:${col};background:${hex2rgba(col,.14)};border-radius:3px;padding:1px 4px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${icon} ${esc(h.ru)}</div>`;
  }).join('');
}
function calEventOccursOn(ev, dateStr) { // выпадает ли событие (с учётом повтора) на дату
  if(!ev.event_date || ev.event_date > dateStr) return false;
  if(ev.repeat_until && dateStr > ev.repeat_until) return false;
  const rep = ev.repeat || 'none';
  if(rep === 'none') return ev.event_date === dateStr;
  const [ey,em,ed] = ev.event_date.split('-').map(Number);
  const [yy,mm,dd] = dateStr.split('-').map(Number);
  if(rep === 'daily') return true;
  if(rep === 'weekly') return ((Date.UTC(yy,mm-1,dd) - Date.UTC(ey,em-1,ed)) / 86400000) % 7 === 0;
  if(rep === 'monthly') return dd === Math.min(ed, new Date(Date.UTC(yy, mm, 0)).getUTCDate()); // этап 6 (8.3): 31-го → в коротком месяце последний день
  if(rep === 'yearly') return dd === ed && mm === em;
  return false;
}
function calEventsOnDate(dateStr) { return calAllEvents.filter(ev => calEvVisible(ev) && calEventOccursOn(ev, dateStr)); } // «Скрыть у меня» — не показываем
const calLnk = h => (typeof window.mcLinkifyHtml === 'function' ? window.mcLinkifyHtml(h) : h); // 31 дек.: ссылки, почта, телефоны — кликабельны (app-linkify.js), только при чтении
function calEvtHtml(dateStr, size) { // size: 'sm' месяц | 'md' неделя | 'lg' день
  if(!calShowEvents) return '';
  const evs = calEventsOnDate(dateStr);
  if(!evs.length) return '';
  const col = '#b48ef0'; // события — фиолетовый
  return evs.map(ev => {
    const rep = (ev.repeat && ev.repeat !== 'none') ? '🔁 ' : '';
    const shared = calEvIsShared(ev), mark = shared ? '👥' : '🔒'; // этап 6: личное или общее
    const tm = ev.event_time ? esc(String(ev.event_time).slice(0,5)) + ' ' : ''; // без секунд
    if(size === 'lg') {
      const sp = shared ? (spaces || []).find(s => s.id === ev.space_id) : null, who = shared ? calUserName(ev.space_id, ev.created_by) : '';
      return `<div onclick="openEventModal('${dateStr}','${esc(ev.id)}')" style="background:${hex2rgba(col,.15)};border-left:4px solid ${col};border-radius:0 8px 8px 0;padding:12px 14px;margin-bottom:8px;cursor:pointer"><div dir="auto" style="font-size:15px;font-weight:700;color:var(--t1);margin-bottom:2px">${mark} ${rep}${tm}${calLnk(esc(ev.title))}</div>${ev.note?`<div dir="auto" style="font-size:12px;color:var(--t3);white-space:pre-wrap;word-break:break-word">${calLnk(esc(ev.note))}</div>`:''}${shared?`<div style="font-size:11px;color:var(--t3);margin-top:3px">${esc(sp?.name||'')}${who?' · '+esc(t('создал(а)'))+': '+esc(who):''}</div>`:''}</div>`;
    }
    const fs = size === 'md' ? '11px' : '10px';
    return `<div onclick="event.stopPropagation();openEventModal('${dateStr}','${esc(ev.id)}')" title="${esc(ev.title)}" dir="auto" style="font-size:${fs};background:${hex2rgba(col,.2)};border-inline-start:2px solid ${col};border-radius:3px;padding:2px 4px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--t1);cursor:pointer">${mark} ${rep}${tm}${esc(ev.title)}</div>`;
  }).join('');
}

// ─── OPEN / CLOSE ────────────────────────────
async function openCalendar() {
  calDate = new Date();
  calSpaceId = 'current';
  calAllCards = [];
  calAllEvents = [];
  document.getElementById('cal-ov').classList.add('on');
  document.getElementById('cal-body').innerHTML = '<div style="text-align:center;padding:40px;color:var(--t3)">⏳ Загрузка...</div>';
  const ids = spaces.map(s=>s.id);
  // этап 6 (11.2): без сети (и когда сеть «есть», но запрос падает) — из памяти устройства, без ошибок
  try {
    let data = await calNet(sb.from('cards').select('*').in('space_id', ids));
    if(data) data = data.filter(calHasDl); // этап 6: и карточки, где срок есть только у записей (чаты)
    else data = (await local.getAll('cards')).filter(c => calHasDl(c) && ids.includes(c.space_id));
    calAllCards = data || [];
  } catch(e) {
    try { calAllCards = (await local.getAll('cards')).filter(calHasDl); } catch(_) { calAllCards = [...cards]; }
  }
  await calReloadEvents();
  try {
    let catData = await calNet(sb.from('categories').select('name,color,space_id').in('space_id', ids));
    if(!catData) catData = (await local.getAll('categories')).filter(c => ids.includes(c.space_id)); // офлайн — из кэша
    calCatColors = {};
    (catData||[]).forEach(c => { calCatColors[calCatKey(c.space_id, c.name)] = c.color; });
  } catch(e) { calCatColors = {}; }
  calEnableAll();
  renderCalFilters();
  renderCalendar();
  calEvWatch(); // этап 6: события обновляются сами
}

// ✕ в шапке календаря: на ПК — убрать календарь из экрана А (как кнопка «📅 Календарь»), на телефоне — закрыть окно
function calHeadClose() {
  if(window.innerWidth >= 900) { document.body.classList.remove('cal-on'); document.getElementById('cal-popup').style.display = 'none'; return; }
  closeCalendar();
}
function closeCalendar() {
  document.getElementById('cal-ov').classList.remove('on');
  document.getElementById('cal-popup').style.display = 'none';
  if(calFromLobby) { calFromLobby = false; showSpaceSelector(); }
}
let evEditId = null;
// ── Напоминания события: [{d:N}] за N дней, [{m:N}] за N минут до времени события ──
let evRem = []; // ключи: 'd0','d1','m15'…
const EV_REM_PRESETS = ['d0','d1','d3','d7','m0','m15','m60','m120'];
function evRemLabel(k) {
  const t = k[0], n = +k.slice(1);
  if(t === 'd') return n === 0 ? 'В тот же день' : n === 1 ? 'За 1 день' : n === 7 ? 'За неделю' : 'За ' + n + ' дн.';
  if(n === 0) return 'В момент события';
  if(n >= 60 && n % 60 === 0) return 'За ' + (n/60) + ' ' + (n === 60 ? 'час' : (n/60) < 5 ? 'часа' : 'часов');
  return 'За ' + n + ' мин';
}
function evRemRender() {
  if(typeof evForRender === 'function' && document.getElementById('ev-sum')) setTimeout(evForRender, 0);
  const rows = document.getElementById('ev-rem-rows'), chips = document.getElementById('ev-rem-chips');
  if(!rows || !chips) return;
  const hasTime = !!document.getElementById('ev-time')?.value;
  const keys = [...EV_REM_PRESETS, ...evRem.filter(k => !EV_REM_PRESETS.includes(k))];
  rows.innerHTML = keys.map((k, i) => {
    const on = evRem.includes(k), off = k[0] === 'm' && !hasTime;
    return `<div onclick="evRemToggle('${k}')" style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;font-size:14px;cursor:pointer;${i ? 'border-top:1px solid var(--b1);' : ''}${off ? 'opacity:.4;' : ''}"><span>${evRemLabel(k)}</span><span style="color:var(--accent);font-weight:700">${on ? '✓' : ''}</span></div>`;
  }).join('');
  chips.innerHTML = evRem.map(k => `<span onclick="evRemToggle('${k}')" style="background:rgba(232,197,106,.18);color:var(--accent);border-radius:14px;padding:3px 10px;font-size:12px;cursor:pointer">${evRemLabel(k)} ✕</span>`).join('');
}
function evRemTogglePanel() {
  const p = document.getElementById('ev-rem-panel'); if(!p) return;
  const open = p.style.display === 'none';
  p.style.display = open ? 'block' : 'none';
  document.getElementById('ev-rem-arrow').textContent = open ? '▴' : '▾';
}
function evRemToggle(k) {
  if(k[0] === 'm' && !evRem.includes(k) && !document.getElementById('ev-time').value) { toast('Сначала укажи время события', true); return; }
  const _add = !evRem.includes(k);
  evRem = evRem.includes(k) ? evRem.filter(x => x !== k) : [...evRem, k];
  evRemRender();
  if(_add && typeof mcPushNudge === 'function') mcPushNudge(window._mcEvSess); // тест-драйв 3, п. 10.1
}
function evRemAddCustom() {
  const n = parseInt(document.getElementById('ev-rem-n').value, 10), u = document.getElementById('ev-rem-u').value;
  if(!n || n < 1) { toast('Введи число', true); return false; }
  if(u !== 'd' && !document.getElementById('ev-time').value) { toast('Минуты и часы — только если указано время', true); return false; }
  const err = document.getElementById('ev-rem-err');
  if((u === 'd' && n > 14) || (u === 'h' && n > 14 * 24) || (u === 'm' && n > 20160)) { // этап 6 (9.3): предел — 14 дней
    if(err) { err.textContent = t('Не больше 14 дней'); err.style.display = 'block'; }
    return false;
  }
  if(err) err.style.display = 'none';
  const k = u === 'd' ? 'd' + n : 'm' + (u === 'h' ? n * 60 : n);
  if(!evRem.includes(k)) evRem.push(k);
  document.getElementById('ev-rem-n').value = '';
  evRemRender();
  if(typeof mcPushNudge === 'function') mcPushNudge(window._mcEvSess); // тест-драйв 3, п. 10.1
  return true;
}
function evRemToArray() {
  const hasTime = !!document.getElementById('ev-time').value;
  const arr = evRem.filter(k => hasTime || k[0] === 'd').map(k => k[0] === 'd' ? { d: +k.slice(1) } : { m: +k.slice(1) });
  return arr.length ? arr : null;
}
function evRepeatChanged() {
  const rep = document.getElementById('ev-repeat').value;
  document.getElementById('ev-until-wrap').style.display = (rep === 'none') ? 'none' : 'flex';
}
function openEventModal(dateStr, eventId) {
  if(typeof window._calHoverClose === 'function') window._calHoverClose();
  evEditId = eventId || null;
  window._mcEvSess = 'ev:' + uid(); // окно «Уведомления выключены» — не больше одного раза за это окно
  const sel = document.getElementById('ev-space');
  const ev = evEditId ? calAllEvents.find(e => e.id === evEditId) : null;
  const note = document.getElementById('ev-space-note');
  { const er = document.getElementById('ev-until-err'); if(er) er.style.display = 'none'; const e2 = document.getElementById('ev-rem-err'); if(e2) e2.style.display = 'none'; }
  // этап 6: «Для кого» — 🔒 только я (личный кабинет) или 👥 общий кабинет; «Кому напомнить» — у общих
  evNotify = 'all'; evNotifyIds = []; evCab = null; evFor = 'me'; evExcl = new Set(); evLock = false;
  if(ev) {
    const sp = spaces.find(s => s.id === ev.space_id);
    const shared = !!sp && sp.type !== 'personal';
    document.getElementById('ev-modal-title').textContent = calEvCanEdit(ev) ? 'Редактировать событие' : 'Событие';
    sel.value = ev.space_id || (spaces[0] && spaces[0].id) || '';
    if(shared) {
      evCab = sp; evFor = 'cab'; evLock = true; // кабинет у созданного общего события не меняется
      if(Array.isArray(ev.visible_to)) { const vis = ev.visible_to.map(String); calEvPeople(sp).forEach(pp => { if(!vis.includes(String(pp.id))) evExcl.add(String(pp.id)); }); }
      if(Array.isArray(ev.notify_to)) {
        const me = String(currentUser?.id || '');
        if(ev.notify_to.length === 1 && String(ev.notify_to[0]) === me) evNotify = 'me';
        else { evNotify = 'pick'; evNotifyIds = ev.notify_to.map(String); }
      }
    } else {
      const inCab = document.body.classList.contains('in-cabinet') && spaces.some(s => s.id === currentSpaceId && s.type !== 'personal');
      if(inCab && calEvCanEdit(ev)) evCab = spaces.find(s => s.id === currentSpaceId); // личное можно сделать общим этого кабинета
    }
    if(note) {
      const who = shared ? calUserName(ev.space_id, ev.created_by) : '';
      note.textContent = shared ? ((sp.name || '') + (who ? ' · ' + t('создал(а)') + ': ' + who : '')) : t('Личное событие — видно только вам');
    }
    document.getElementById('ev-title').value = ev.title || '';
    document.getElementById('ev-date').value = ev.event_date || '';
    document.getElementById('ev-time').value = ev.event_time ? String(ev.event_time).slice(0,5) : '';
    document.getElementById('ev-repeat').value = ev.repeat || 'none';
    document.getElementById('ev-until').value = ev.repeat_until || '';
    document.getElementById('ev-note').value = ev.note || '';
    evRem = (Array.isArray(ev.reminders) ? ev.reminders : []).map(r => r && Number.isFinite(r.d) ? 'd' + r.d : r && Number.isFinite(r.m) ? 'm' + r.m : null).filter(Boolean);
    document.getElementById('ev-delete-btn').style.display = calEvCanEdit(ev) ? 'block' : 'none';
    evSetReadOnly(!calEvCanEdit(ev), ev);
  } else {
    if(!dateStr) {
      if(calView === 'day') { const d = calDate; dateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
      else dateStr = calTodayStr();
    }
    document.getElementById('ev-modal-title').textContent = 'Новое событие';
    { // внутри общего кабинета — можно выбрать «для кого»; по умолчанию — только я
      const inCab = document.body.classList.contains('in-cabinet') && spaces.some(s => s.id === currentSpaceId);
      const cur = inCab ? spaces.find(s => s.id === currentSpaceId) : null;
      if(cur && cur.type !== 'personal') evCab = cur;
      const sp = (cur && cur.type === 'personal') ? cur : (calMyPersonalSpace() || cur || spaces[0]);
      sel.value = sp ? sp.id : '';
      if(note) note.textContent = (t('Создаёт') + ': ' + (calMyName(evCab ? evCab.id : (sp && sp.id)) || currentUser?.display_name || t('Я')));
    }
    document.getElementById('ev-title').value = '';
    document.getElementById('ev-date').value = dateStr;
    document.getElementById('ev-time').value = '';
    document.getElementById('ev-repeat').value = 'none';
    document.getElementById('ev-until').value = '';
    document.getElementById('ev-note').value = '';
    evRem = [];
    document.getElementById('ev-delete-btn').style.display = 'none';
    evSetReadOnly(false, null);
  }
  evForRender();
  evRepeatChanged();
  evRemRender();
  { const p = document.getElementById('ev-rem-panel'); if(p) { p.style.display = 'none'; document.getElementById('ev-rem-arrow').textContent = '▾'; } }
  document.getElementById('event-ov').classList.add('on');
}
function closeEventModal() {
  document.getElementById('event-ov').classList.remove('on');
}
async function calReloadEvents() {
  const ids = spaces.map(s=>s.id);
  try {
    const data = await calNet(sb.from('events').select('*').in('space_id', ids));
    if(data) { calAllEvents = data; calCacheEvents(data); }
    else calAllEvents = (await local.getAll('events')).filter(ev => ids.includes(ev.space_id));
  } catch(e) {}
}
async function calRefreshData() { // лёгкое обновление колонки: данные + перерисовка, без сброса вида/фильтров
  if(!spaces || !spaces.length) return;
  const ids = spaces.map(s=>s.id);
  try {
    const data = await calNet(sb.from('cards').select('*').in('space_id', ids));
    calAllCards = data ? data.filter(calHasDl) : (await local.getAll('cards')).filter(c => calHasDl(c) && ids.includes(c.space_id));
  } catch(e) {}
  await calReloadEvents();
  try {
    let catData = await calNet(sb.from('categories').select('name,color,space_id').in('space_id', ids));
    if(!catData) catData = (await local.getAll('categories')).filter(c => ids.includes(c.space_id));
    calCatColors = {};
    (catData||[]).forEach(c => { calCatColors[calCatKey(c.space_id, c.name)] = c.color; });
  } catch(e) {}
  calEnableAll(); // новые рубрики включаются сами, выключенные остаются выключенными
  renderCalFilters();
  renderCalendar();
}
async function saveEvent() {
  if(document.getElementById('ev-rem-n')?.value && !evRemAddCustom()) { // число набрано, но не добавилось (больше 14 дней и т. п.) — не сохраняем молча (9.3)
    const p = document.getElementById('ev-rem-panel'); if(p && p.style.display === 'none') evRemTogglePanel();
    const n = document.getElementById('ev-rem-n'); if(n) { n.focus(); n.style.outline = '2px solid var(--red)'; setTimeout(() => { n.style.outline = ''; }, 2500); }
    toast(t('Напоминание не добавлено: не больше 14 дней. Исправьте число или очистите поле'), true);
    return;
  }
  const old = evEditId ? calAllEvents.find(e => e.id === evEditId) : null;
  if(old && !calEvCanEdit(old)) { toast(t('Менять событие может автор или владелец кабинета'), true); return; }
  // этап 6: 🔒 только я → личный кабинет; 👥 → общий кабинет
  let space_id = document.getElementById('ev-space').value;
  if(evFor === 'cab' && evCab) space_id = evCab.id; // этап 6: общий кабинет — выбранный в окне (и из лобби)
  else if(evFor === 'me' && (evCab || calSharedCabs().length)) space_id = ((old && (spaces.find(s => s.id === old.space_id) || {}).type === 'personal') ? old.space_id : (calMyPersonalSpace() || {}).id || space_id);
  const title = document.getElementById('ev-title').value.trim();
  const event_date = document.getElementById('ev-date').value;
  const repeat = document.getElementById('ev-repeat').value;
  if(!title) { toast('Введите название', true); return; }
  if(!event_date) { toast('Укажите дату', true); return; }
  if(!space_id) { toast('Выберите кабинет', true); return; }
  const until = repeat !== 'none' ? (document.getElementById('ev-until').value || '') : '';
  if(until && until < event_date) { // этап 6 (8.5): иначе событие сохраняется и нигде не видно
    const er = document.getElementById('ev-until-err'); if(er) { er.textContent = t('«Повтор до» раньше даты события'); er.style.display = 'block'; }
    return;
  }
  const shared = (spaces.find(s => s.id === space_id) || {}).type !== 'personal';
  let notify_to = null; // null — всем участникам
  if(shared && evNotify === 'me') notify_to = [currentUser?.id].filter(Boolean);
  else if(shared && evNotify === 'pick') notify_to = evNotifyIds.slice();
  // «Кто увидит»: весь кабинет, кроме исключённых (visible_to: null — все участники)
  let visible_to = null;
  if(shared && evExcl.size) { visible_to = calEvPeople(spaces.find(s => s.id === space_id)).map(pp => String(pp.id)).filter(id => !evExcl.has(id)); if(currentUser?.id && !visible_to.includes(String(currentUser.id))) visible_to.push(String(currentUser.id)); }
  if(visible_to && notify_to) notify_to = notify_to.filter(id => visible_to.includes(String(id)));
  if(shared && evNotify === 'pick' && !(notify_to || []).length) { toast(t('Выберите, кому напомнить'), true); return; }
  const isNew = !evEditId;
  const obj = {
    id: isNew ? uid() : evEditId,
    space_id, title, event_date,
    created_by: isNew ? (currentUser?.id || null) : (old && old.created_by) || null,
    notify_to,
    visible_to,
    hidden_for: (old && Array.isArray(old.hidden_for)) ? old.hidden_for : [],
    event_time: document.getElementById('ev-time').value || null,
    repeat,
    repeat_until: (repeat !== 'none' ? (document.getElementById('ev-until').value || null) : null),
    note: document.getElementById('ev-note').value.trim() || null,
    reminders: evRemToArray()
  };
  await local.put('events', obj);
  if(navigator.onLine) {
    try {
      const send = async o => {
        if(isNew) { const {error} = await sb.from('events').insert(o); if(error && error.code!=='23505') throw error; }
        else { const {id, ...data} = o; const {error} = await sb.from('events').update(data).eq('id', id); if(error) throw error; }
      };
      try { await send(obj); }
      catch(e1) { // SQL этапа 6 ещё не выполнен (нет новых колонок) — сохраняем как раньше
        if(!/created_by|notify_to|hidden_for|visible_to|column/i.test(String(e1 && (e1.message || e1.details) || ''))) throw e1;
        if(obj.visible_to) { toast(t('Сначала выполните SQL events-v3 — иначе событие увидят все участники'), true); return; }
        const { created_by, notify_to, hidden_for, visible_to, ...o2 } = obj; await send(o2);
      }
      if(isNew && shared) calEvNewPush(obj); // этап 6: пуш «Новое событие» тем, кто увидит (кроме меня)
    } catch(e) {
      if(e && /автор|владел|author/i.test(String(e.message || ''))) { toast(t('Менять событие может автор или владелец кабинета'), true); return; }
      await queueOp({type: isNew ? 'insert_event' : 'update_event', data: obj});
    }
  } else {
    await queueOp({type: isNew ? 'insert_event' : 'update_event', data: obj});
  }
  await calReloadEvents();
  renderCalendar();
  closeEventModal();
  toast('✓ Сохранено');
}
// ── Всплывающее окно напоминаний о событиях (при открытии приложения) ──
function evPopDismissed() { try { return JSON.parse(localStorage.getItem('mc_ev_dismissed') || '{}'); } catch(e) { return {}; } }
async function evPopupCheck(force) {
  if(!currentUser || document.getElementById('ev-pop-ov')) return;
  if(!force && Date.now() - (window._evPopLast || 0) < 5 * 60000) return;
  window._evPopLast = Date.now();
  const ids = spaces.map(s => s.id);
  if(!ids.length) return;
  let evs = [];
  try {
    const { data, error } = await sb.from('events').select('*').in('space_id', ids).not('reminders','is',null);
    if(error) throw error;
    evs = data || [];
  } catch(e) {
    try { evs = (await local.getAll('events')).filter(ev => ids.includes(ev.space_id) && Array.isArray(ev.reminders)); } catch(_) { evs = []; }
  }
  evs = evs.filter(ev => Array.isArray(ev.reminders) && ev.reminders.length && calEvVisible(ev) && (!Array.isArray(ev.notify_to) || ev.notify_to.map(String).includes(String(currentUser?.id)))); // этап 6: скрытые и «не мне» — не показываем
  if(!evs.length) return;
  const now = new Date(), todayS = calTodayStr();
  const base = new Date(todayS + 'T00:00:00');
  const dis = evPopDismissed();
  const rows = [];
  for(let i = 0; i <= 15; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    evs.forEach(ev => {
      if(!calEventOccursOn(ev, ds)) return;
      const time = ev.event_time ? String(ev.event_time).slice(0,5) : '';
      const fired = ev.reminders.filter(r => {
        if(r && Number.isFinite(r.d)) return new Date(d.getFullYear(), d.getMonth(), d.getDate() - r.d) <= now;
        if(r && Number.isFinite(r.m) && time) { const [hh, mm] = time.split(':').map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm - r.m) <= now; }
        return false;
      }).map(r => Number.isFinite(r.d) ? 'd' + r.d : 'm' + r.m).sort().join(',');
      const key = ev.id + '|' + ds + '|' + fired; // новое сработавшее напоминание снова показывает окно
      if(fired && !dis[key]) rows.push({ ev, ds, i, time, key });
    });
  }
  if(!rows.length) return;
  rows.sort((a,b) => a.ds.localeCompare(b.ds) || a.time.localeCompare(b.time));
  window._evPopRows = rows;
  const ov = document.createElement('div');
  ov.id = 'ev-pop-ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:2400;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = `<div style="background:var(--s1);border-radius:var(--r);padding:20px;width:100%;max-width:380px;max-height:80vh;overflow-y:auto;box-sizing:border-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:2px">🔔 Напоминания</div>
    <div style="font-size:12px;color:var(--t3);margin-bottom:10px">Сегодня и скоро</div>
    ${rows.map(r => `<div style="padding:9px 0;border-top:1px solid var(--b1);display:flex;justify-content:space-between;gap:10px;font-size:13px">
      <span style="word-break:break-word" dir="auto">${calLnk(esc(r.ev.title || ''))}${r.ev.note ? `<span style="display:block;font-size:11px;color:var(--t3)">${calLnk(esc(r.ev.note))}</span>` : ''}</span>
      <span style="white-space:nowrap;color:${r.i === 0 ? 'var(--accent)' : 'var(--t3)'}">${r.i === 0 ? 'сегодня' : r.i === 1 ? 'завтра' : 'через ' + r.i + ' дн.'}${r.time ? ' · ' + r.time : ''}</span>
    </div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:14px">
      <button onclick="document.getElementById('ev-pop-ov').remove()" style="flex:1;background:var(--s2);border:1px solid var(--b1);color:var(--t2);border-radius:var(--rsm);padding:11px;cursor:pointer;font-family:inherit">Позже</button>
      <button onclick="evPopOk()" style="flex:1;background:var(--accent);border:none;color:#0f0f0f;font-weight:700;border-radius:var(--rsm);padding:11px;cursor:pointer;font-family:inherit">Понятно</button>
    </div></div>`;
  document.body.appendChild(ov);
}
function evPopOk() {
  const dis = evPopDismissed(), t = Date.now();
  (window._evPopRows || []).forEach(r => { dis[r.key] = t; });
  Object.keys(dis).forEach(k => { if(t - dis[k] > 60 * 86400000) delete dis[k]; });
  try { localStorage.setItem('mc_ev_dismissed', JSON.stringify(dis)); } catch(e) {}
  document.getElementById('ev-pop-ov')?.remove();
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && typeof evPopupCheck === 'function') evPopupCheck(); });
async function deleteEvent() {
  if(!evEditId) return;
  { const ev0 = calAllEvents.find(e => e.id === evEditId); if(ev0 && !calEvCanEdit(ev0)) { toast(t('Удалить событие может автор или владелец кабинета'), true); return; } }
  if(!(await mcAsk('Удалить событие?', 'Удалить', 'Отмена', true))) return;
  const id = evEditId;
  await local.delete('events', id);
  if(navigator.onLine) {
    try {
      const {error} = await sb.from('events').delete().eq('id', id);
      if(error) throw error;
    } catch(e) {
      await queueOp({type:'delete_event', data:{id}});
    }
  } else {
    await queueOp({type:'delete_event', data:{id}});
  }
  await calReloadEvents();
  renderCalendar();
  closeEventModal();
  toast('✓ Удалено');
}

// ─── VIEW SWITCHER ───────────────────────────
function setCalView(v) {
  calView = v;
  document.querySelectorAll('.cal-view-btn').forEach(b => {
    const on = b.dataset.calview === v;
    b.style.background = on ? 'var(--s2)' : 'transparent';
    b.style.color = on ? 'var(--t1)' : 'var(--t2)';
    b.classList.toggle('on', on);
  });
  renderCalendar();
}

function calPrev() {
  if(calView === 'month') calDate.setMonth(calDate.getMonth() - 1);
  else if(calView === 'week') calDate.setDate(calDate.getDate() - 7);
  else calDate.setDate(calDate.getDate() - 1);
  calDate = new Date(calDate);
  renderCalendar();
}

function calNext() {
  if(calView === 'month') calDate.setMonth(calDate.getMonth() + 1);
  else if(calView === 'week') calDate.setDate(calDate.getDate() + 7);
  else calDate.setDate(calDate.getDate() + 1);
  calDate = new Date(calDate);
  renderCalendar();
}

function calToday() {
  calDate = new Date();
  renderCalendar();
}

function calPrevYear() {
  calDate.setFullYear(calDate.getFullYear() - 1);
  calDate = new Date(calDate);
  renderCalendar();
}

function calNextYear() {
  calDate.setFullYear(calDate.getFullYear() + 1);
  calDate = new Date(calDate);
  renderCalendar();
}

// ─── FILTERS ─────────────────────────────────
// Этап 6 (13 декабря): вместо строки кнопок — одна кнопка «⚲ Фильтр» (число ограничений + строка «Скрыто: …»).
// Нажатие раскрывает всё сразу: на ПК — окошко под кнопкой, на телефоне — панель снизу.
// Выбор запоминается (localStorage 'mc_cal_flt'): сроки, приоритет, «Только мои», выключенные рубрики.
let calShowDl = true;          // показывать сроки карточек и записей
let calOnlyMine = false;       // «👤 Только мои» — вместо списка участников (решение Натальи, 5.1)
let calOffKeys = new Set();    // выключенные пары «кабинет‖рубрика» (новые рубрики включены сами)
let calFpOpenCabs = new Set(); // какие кабинеты раскрыты в панели (▶)
(function calFltLoad() {
  try {
    const o = JSON.parse(localStorage.getItem('mc_cal_flt') || '{}');
    calShowDl = o.dl !== false;
    calOnlyMine = !!o.mine;
    calFilterPriority = (o.prio === 'urgent' || o.prio === 'high') ? o.prio : 'all';
    calOffKeys = new Set(Array.isArray(o.off) ? o.off : []);
  } catch(e) {}
})();
function calFltSave() {
  try { localStorage.setItem('mc_cal_flt', JSON.stringify({ dl: calShowDl, mine: calOnlyMine, prio: calFilterPriority, off: [...calOffKeys] })); } catch(e) {}
}
// мелкий стиль «кнопки-чипа»
function calChip(on, col) {
  const c = col || 'var(--accent)';
  return `background:${on ? (col ? hex2rgba(col,.16) : 'rgba(232,197,106,.15)') : 'var(--s2)'};border:1px solid ${on ? c : 'var(--b1)'};border-radius:14px;padding:5px 11px;font-size:12.5px;color:${on ? (col || 'var(--t1)') : 'var(--t3)'};cursor:pointer;white-space:nowrap;font-family:inherit`;
}
// что сейчас скрыто: [{text}] — для строки рядом с кнопкой и числа на ней
function calFltHidden() {
  const out = [];
  if(!calShowDl) out.push('сроки');
  if(!calShowHols) out.push('праздники');
  if(!calShowEvents) out.push('события');
  if(calFilterPriority === 'urgent') out.push('только 🔥');
  if(calFilterPriority === 'high') out.push('только ⚡');
  if(calOnlyMine) out.push('только мои');
  calCabinetRubrics().forEach(cab => {
    const on = cab.rubrics.filter(r => calEnabledCats.has(r.key)).length;
    if(on === cab.rubrics.length) return;
    out.push(on ? `${cab.spaceName} ${on} из ${cab.rubrics.length} рубрик` : `${cab.spaceName} выключен`);
  });
  return out;
}
function renderCalFilters() {
  const el = document.getElementById('cal-filters');
  if(!el) return;
  const hid = calFltHidden(), act = hid.length > 0;
  el.style.overflowX = 'hidden';
  el.style.alignItems = 'center';
  el.innerHTML = `<button id="cal-fbtn" onclick="calFpToggle()" style="position:relative;flex-shrink:0;background:${act?'rgba(232,197,106,.12)':'var(--s2)'};border:1px solid ${act?'var(--accent)':'var(--b1)'};border-radius:16px;padding:5px 13px;font-size:12.5px;font-weight:600;color:${act?'var(--accent)':'var(--t1)'};cursor:pointer;white-space:nowrap;font-family:inherit">⚲ ${t('Фильтр')}${act?`<span style="position:absolute;top:-6px;right:-6px;background:var(--accent);color:#111;border-radius:9px;min-width:17px;height:17px;font-size:10.5px;line-height:17px;text-align:center;font-weight:800;padding:0 4px;box-sizing:border-box">${hid.length}</span>`:''}</button>
    <span style="flex:1;min-width:0;font-size:11.5px;color:var(--t3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-left:6px">${act ? esc('Скрыто: ' + hid.join(' · ')) : ''}</span>`;
}
function calFpToggle() { if(document.getElementById('cal-fp-ov')) calFpClose(); else calFpOpen(); }
function calFpClose() { document.getElementById('cal-fp-ov')?.remove(); }
function calFpOpen() {
  calFpClose();
  const ph = calIsPhone();
  const ov = document.createElement('div');
  ov.id = 'cal-fp-ov';
  ov.setAttribute('style', `position:fixed;inset:0;z-index:2000;background:${ph ? 'rgba(0,0,0,.55)' : 'transparent'}`); // строкой: «Назад» закрывает окно
  ov.onclick = e => { if(e.target === ov) calFpClose(); };
  const p = document.createElement('div');
  p.id = 'cal-fp';
  if(ph) {
    p.style.cssText = 'position:absolute;left:0;right:0;bottom:0;max-height:80vh;overflow-y:auto;background:#1d1d1d;border-top:1px solid rgba(255,255,255,.22);border-radius:18px 18px 0 0;padding:10px 16px calc(16px + var(--safe,0px));box-sizing:border-box;color:var(--t1)';
  } else {
    const r = document.getElementById('cal-fbtn')?.getBoundingClientRect() || { left: 20, bottom: 140 };
    const w = 400;
    p.style.cssText = `position:absolute;left:${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px;top:${r.bottom + 6}px;width:${w}px;max-height:${Math.max(240, window.innerHeight - r.bottom - 20)}px;overflow-y:auto;background:#1d1d1d;border:1px solid rgba(255,255,255,.22);border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.6);padding:12px 14px;box-sizing:border-box;color:var(--t1)`;
  }
  ov.appendChild(p);
  document.body.appendChild(ov);
  calFpRender();
}
function calFpRender() {
  const p = document.getElementById('cal-fp'); if(!p) return;
  const ph = calIsPhone();
  const gl = 'font-size:10.5px;color:var(--t3);text-transform:uppercase;letter-spacing:.05em;margin:0 0 6px';
  let h = ph ? '<div style="width:40px;height:4px;border-radius:2px;background:#555;margin:0 auto 10px"></div>' : '';
  h += `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><span style="font-size:15px;font-weight:700">${t('Фильтр')}</span><button onclick="calFltReset()" style="background:none;border:none;color:var(--accent);font-size:12.5px;cursor:pointer;font-family:inherit">${t('Сбросить всё')}</button></div>`;
  h += `<div style="${gl}">${t('Показывать')}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
    <button onclick="calFltSet('dl')" style="${calChip(calShowDl)}">📌 ${t('Сроки карточек')}</button>
    <button onclick="calToggleHols()" style="${calChip(calShowHols,'#7aa2f7')}">✡️ ${t('Праздники')}</button>
    <button onclick="calToggleEvents()" style="${calChip(calShowEvents,'#b48ef0')}">🗓️ ${t('События')}</button></div>`;
  h += `<div style="${gl}">${t('Приоритет')}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
    <button onclick="calSetFilter('priority','all')" style="${calChip(calFilterPriority==='all')}">${t('Все')}</button>
    <button onclick="calSetFilter('priority','urgent')" style="${calChip(calFilterPriority==='urgent','#e86060')}">🔥 ${t('Срочные')}</button>
    <button onclick="calSetFilter('priority','high')" style="${calChip(calFilterPriority==='high')}">⚡ ${t('Важные')}</button></div>`;
  h += `<div style="${gl}">${t('Задачи')}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
    <button onclick="calFltSet('mine',false)" style="${calChip(!calOnlyMine)}">${t('Все')}</button>
    <button onclick="calFltSet('mine',true)" style="${calChip(calOnlyMine)}">👤 ${t('Только мои')}</button></div>`;
  const cabs = calCabinetRubrics();
  h += `<div style="${gl}">${t('Кабинеты и рубрики')}</div>`;
  if(!cabs.length) h += `<div style="font-size:12px;color:var(--t3);margin-bottom:10px">${t('Нет карточек со сроками')}</div>`;
  cabs.forEach(cab => {
    const sp = spaces.find(s => s.id === cab.spaceId);
    const icon = sp && (sp.type === 'family' || sp.type === 'group') ? '👨‍👩‍👧' : '🗂️';
    const on = cab.rubrics.filter(r => calEnabledCats.has(r.key)).length, open = calFpOpenCabs.has(cab.spaceId);
    h += `<div style="background:var(--s2);border:1px solid var(--b1);border-radius:10px;margin-bottom:6px">
      <div data-sp="${esc(cab.spaceId)}" onclick="calFpCabOpen(this.dataset.sp)" style="display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:pointer">
        <span style="color:var(--t3);font-size:10px;display:inline-block;transition:transform .15s;transform:rotate(${open?90:0}deg)">▶</span>
        <span style="flex:1;min-width:0;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${on?'':'color:var(--t3)'}">${icon} ${esc(cab.spaceName)}</span>
        <span style="font-size:11px;color:var(--t3);white-space:nowrap">${on ? on + ' ' + t('из') + ' ' + cab.rubrics.length : t('выключен')}</span>
        <span data-sp="${esc(cab.spaceId)}" onclick="event.stopPropagation();calToggleCabinet(this.dataset.sp)" style="width:32px;height:18px;border-radius:9px;background:${on?'var(--accent)':'#555'};position:relative;flex-shrink:0;cursor:pointer"><span style="position:absolute;top:2px;left:${on?16:2}px;width:14px;height:14px;border-radius:50%;background:${on?'#222':'#ddd'};transition:left .15s"></span></span>
      </div>
      ${open ? `<div style="display:flex;flex-wrap:wrap;gap:6px;padding:0 10px 10px">${cab.rubrics.map(r => {
        const k = calEnabledCats.has(r.key);
        return `<button data-key="${esc(r.key)}" onclick="calToggleRubric(this.dataset.key)" style="background:${k?hex2rgba(r.color,.16):'transparent'};border:1px solid ${k?r.color:'var(--b1)'};border-radius:12px;padding:3px 10px;font-size:12px;color:${k?r.color:'var(--t3)'};opacity:${k?1:.6};cursor:pointer;white-space:nowrap;font-family:inherit">${esc(r.name || '—')}</button>`;
      }).join('')}</div>` : ''}
    </div>`;
  });
  h += `<div onclick="calFpClose();calOpenWeekSettings()" style="display:flex;align-items:center;gap:6px;color:var(--t2);font-size:12.5px;padding-top:10px;margin-top:6px;border-top:1px solid var(--b1);cursor:pointer">⚙ ${t('Выходные дни и начало недели')} ›</div>`;
  if(ph) h += `<button onclick="calFpClose()" style="width:100%;margin-top:12px;background:var(--accent);color:#111;border:none;border-radius:10px;height:40px;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit">${t('Готово')}</button>`;
  p.innerHTML = h;
}
function calFpCabOpen(spaceId) {
  if(calFpOpenCabs.has(spaceId)) calFpOpenCabs.delete(spaceId); else calFpOpenCabs.add(spaceId);
  calFpRender();
}
function calFltSet(what, val) {
  if(what === 'dl') calShowDl = !calShowDl;
  else if(what === 'mine') calOnlyMine = !!val;
  calFltSave();
  calRefreshFilters();
}
function calFltReset() {
  calShowDl = true; calOnlyMine = false; calFilterPriority = 'all'; calOffKeys = new Set();
  calShowHols = true; calShowEvents = true;
  localStorage.setItem('mc_show_hols', '1'); localStorage.setItem('mc_show_events', '1');
  calFltSave();
  calEnableAll();
  calRefreshFilters();
}

function calSetFilter(type, value) {
  if(type === 'member') calFilterMember = value;
  else if(type === 'priority') { calFilterPriority = value; calFltSave(); }
  calRefreshFilters();
}

function calRefreshFilters() {
  renderCalFilters();
  renderCalendar();
  calFpRender();
}

// включить/выключить рубрики: помним выключенные (calOffKeys), включённые пересчитываем
function calSetOff(keys, off) {
  keys.forEach(k => { if(off) calOffKeys.add(k); else calOffKeys.delete(k); });
  calFltSave();
  calEnableAll();
}
function calToggleRubric(key) {
  calSetOff([key], calEnabledCats.has(key));
  calRefreshFilters();
}

function calToggleCabinet(spaceId) {
  const cab = calCabinetRubrics().find(c => c.spaceId === spaceId);
  if(!cab) return;
  const allOn = cab.rubrics.every(r => calEnabledCats.has(r.key));
  calSetOff(cab.rubrics.map(r => r.key), allOn);
  calRefreshFilters();
}

function calSetAllCats(on) {
  calSetOff(calCabinetRubrics().flatMap(c => c.rubrics.map(r => r.key)), !on);
  calRefreshFilters();
}

// ─── CARD FILTERING ──────────────────────────
// Ключ пары «кабинет‖рубрика» — различает одинаковые имена рубрик в разных кабинетах
function calCatKey(spaceId, cat) { return spaceId + '||' + (cat || ''); }
function calColor(card) { return (card && calCatColors[calCatKey(card.space_id, card.category)]) || '#666666'; }

// По умолчанию включаем все кабинеты и все рубрики, что встречаются в карточках
function calEnableAll() { // этап 6: кроме выключенных пользователем (запоминаются)
  calEnabledCats = new Set(calAllCards.map(c => calCatKey(c.space_id, c.category)).filter(k => !calOffKeys.has(k)));
}
// Структура для фильтра: список кабинетов, у каждого — его рубрики (из реальных карточек)
function calCabinetRubrics() {
  const map = {};
  calAllCards.forEach(c => {
    if(!map[c.space_id]) map[c.space_id] = new Set();
    map[c.space_id].add(c.category || '');
  });
  return Object.keys(map).map(spaceId => {
    const sp = spaces.find(s => s.id === spaceId);
    const rubrics = [...map[spaceId]].sort().map(name => ({
      name,
      key: calCatKey(spaceId, name),
      color: calCatColors[calCatKey(spaceId, name)] || '#888'
    }));
    return { spaceId, spaceName: sp ? sp.name : 'Кабинет', rubrics };
  });
}

function calPlain(h) { // текст записи без форматирования
  const d = document.createElement('div'); d.innerHTML = h || '';
  return (d.textContent || '').replace(/\s+/g,' ').trim();
}
// этап 6: есть ли у карточки срок — у самой карточки или хотя бы у одной записи
function calHasDl(c) { return !!(c && (c.deadline || (c.entries || []).some(e => e && e.deadline))); }
// этап 6: видит ли пользователь чат (участник, создатель или владелец кабинета); имя берём своё в этом кабинете
function calChatVisible(c) {
  if(!c || !Array.isArray(c.chatParticipants) || !c.chatParticipants.length) return true; // чат = непустой список участников
  const sp = (spaces || []).find(s => s.id === c.space_id);
  if(sp && currentUser?.id && sp.owner_id === currentUser.id) return true;
  const low = x => String(x || '').trim().toLowerCase();
  const mine = (sp?.members || []).find(m => m && m.user_id && m.user_id === currentUser?.id);
  const names = [mine && mine.name, c.space_id === currentSpaceId ? localStorage.getItem('mc_current_member') : ''].filter(Boolean).map(low);
  if(!names.length) return true; // своё имя неизвестно — не прячем
  return c.chatParticipants.some(x => names.includes(low(x))) || names.includes(low(c.created_by));
}
// Список «событий календаря»: каждая запись со сроком — отдельный пункт на своей дате;
// карточка со своим сроком (не совпадающим с записями) — пункт без записи. Выполненные остаются (_done).
function getCalCards() {
  const out = [];
  if(!calShowDl) return out; // «📌 Сроки карточек» выключены
  const low = x => String(x || '').trim().toLowerCase();
  calAllCards.forEach(c => {
    if(!calEnabledCats.has(calCatKey(c.space_id, c.category))) return;
    if(calFilterPriority !== 'all' && c.priority !== calFilterPriority) return;
    // «👤 Только мои»: в личном кабинете — всё; в общем — назначенное мне (задача, задача «всем» с моим именем, карточка)
    const sp0 = (spaces || []).find(s => s.id === c.space_id), personal = !sp0 || sp0.type === 'personal';
    const me = calOnlyMine && !personal ? low(calMyName(c.space_id)) : '';
    const mineE = e => !calOnlyMine || personal || (!!me && (low(e.assigned_to) === me || (e.assigned_to === 'all' && (e.completions || []).some(x => low(x && x.name) === me)) || (!e.assigned_to && low(c.assigned_to) === me)));
    const isChat = Array.isArray(c.chatParticipants) && c.chatParticipants.length > 0; // у обычных карточек бывает пустой []
    if(isChat && !calChatVisible(c)) return; // этап 6: задачи чата — только его участникам и владельцу кабинета
    const cardDone = c.status === 'done';
    const ents = (c.entries || []).filter(e => e && e.deadline && mineE(e));
    const eDone = e => typeof mcEntryOpen === 'function' ? !mcEntryOpen(e) : !!e.done; // задача «всем» выполнена, когда отметили все
    ents.forEach(e => out.push({ ...c, deadline: e.deadline, _eid: e.id, _etext: calPlain(e.text), _done: eDone(e) || (cardDone && !isChat) })); // у чата статус карточки не значит «всё сделано»
    if(!isChat && c.deadline && !(c.entries || []).some(e => e && e.deadline === c.deadline) && (!calOnlyMine || personal || (!!me && low(c.assigned_to) === me))) out.push({ ...c, _eid: '', _etext: '', _done: cardDone }); // у чата свой срок карточки устаревает — не показываем
  });
  return out;
}

// ─── RENDER ──────────────────────────────────
function renderCalendar() {
  if(calView === 'month') renderCalMonth();
  else if(calView === 'week') renderCalWeek();
  else renderCalDay();
}

function renderCalMonth() {
  const y = calDate.getFullYear(), m = calDate.getMonth();
  document.getElementById('cal-title').textContent = CAL_MONTHS_RU[m] + ' ' + y;

const firstDay = new Date(y, m, 1);
  const lastDay = new Date(y, m + 1, 0);
  const order = calDowOrder();
  const startDow = (firstDay.getDay() - order[0] + 7) % 7; // сколько пустых клеток до 1-го числа (неделя — с выбранного дня)

  const todayStr = calTodayStr();
  const filtered = getCalCards();

  // Build card map by date
  const cardMap = {};
  filtered.forEach(c => {
    const d = c.deadline;
    if(!cardMap[d]) cardMap[d] = [];
    cardMap[d].push(c);
  });

  const _ph = calIsPhone(), _mkey = y + '-' + m, _rows = Math.ceil((startDow + lastDay.getDate()) / 7);
  if(_calExp.key !== _mkey) _calExp = { key: _mkey, row: -1, rowH: 0, col: -1, colW: 0 }; // другой месяц — всё свёрнуто
  let html = `<div id="cal-mhead" style="display:grid;grid-template-columns:repeat(7,1fr);gap:1px;margin-bottom:4px">`;
  order.forEach(dw => {
    html += `<div style="text-align:center;font-size:11px;color:${calIsWeekend(dw)?'var(--t2)':'var(--t3)'};font-weight:${calIsWeekend(dw)?700:400};padding:4px 0">${CAL_DAYS_RU[dw]}</div>`;
  });
  html += '</div>';

  html += `<div id="cal-mgrid" data-rows="${_rows}" style="display:grid;grid-template-columns:repeat(7,1fr);gap:1px;${_ph ? '' : 'grid-auto-rows:minmax(92px,1fr);flex:1 0 auto;'}">`; // этап 6 (2.2): на ПК 3 пункта и «+N» помещаются, клетки не налезают

  // Empty cells before first day
  for(let i = 0; i < startDow; i++) {
    html += `<div class="cal-mc" data-r="0" data-c="${i}" style="min-height:72px;background:var(--s2);border-radius:4px;opacity:.3"></div>`;
  }

 for(let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday = dateStr === todayStr;
    const isSat = calIsWeekend(new Date(y, m, d).getDay()); // выходной по настройке
    const dayCards = calSortDay(cardMap[dateStr] || []);
    const hasUrgent = dayCards.some(c=>c.priority==='urgent' && !c._done);
    const hasHigh = dayCards.some(c=>c.priority==='high');

    let bg = isToday ? 'rgba(232,197,106,.1)' : (isSat ? 'rgba(255,255,255,.14)' : 'var(--s2)');
    let border = isToday ? '1px solid var(--accent)' : '1px solid transparent';
    if(hasUrgent) border = '1px solid var(--red)';

    const _ix = startDow + d - 1;
    html += `<div class="cal-mc" data-r="${Math.floor(_ix / 7)}" data-c="${_ix % 7}" data-date="${dateStr}" style="min-height:${_ph?72:92}px;background:${bg};border-radius:6px;border:${border};padding:4px;box-sizing:border-box;min-width:0;overflow:hidden">
      <div class="cal-dn" title="Открыть день" style="font-size:12px;font-weight:${isToday?'700':'400'};color:${isToday?'var(--accent)':hasUrgent?'var(--red)':'var(--t2)'};margin-bottom:3px;cursor:pointer;display:inline-block;min-width:18px">${d}</div><div class="cal-mi">`;
    html += calHolHtml(dateStr, 'sm');
    html += calEvtHtml(dateStr, 'sm');

    html += dayCards.map(c => calCardChip(c, 'sm')).join(''); // все пункты; свёрнутая клетка покажет первые и «+N» (calMonthLayout)

    html += '</div>'; // .cal-mi
    html += '</div>';
  }

  html += '</div>';
  document.getElementById('cal-body').innerHTML = html;
  calMonthLayout();
}

// ═══════════════════════════════════════════
//  МЕСЯЦ НА ТЕЛЕФОНЕ (15 ноября, вариант 2): клетки одной высоты, в свёрнутой — число, первое событие и «+N».
//  Нажать на день и подержать 0,3 с (вибрация), затем тянуть: вниз — раскрывается неделя, вбок — столбец
//  этого дня недели (Вс–Ср — вправо, Чт–Сб — влево). Неделя и столбец раскрываются независимо.
//  Соседние клетки не сжимаются, а сдвигаются: месяц становится больше экрана и прокручивается.
//  Свернуть: протянуть обратно или нажать на строку дней недели. Быстрый взмах вбок листает месяц, как раньше
//  (при раскрытом столбце взмах прокручивает месяц вбок). На ПК (≥900 px) всё как раньше.
// ═══════════════════════════════════════════
const CAL_ROW = 64, CAL_HOLD = 300;
let _calExp = { key: '', row: -1, rowH: 0, col: -1, colW: 0 };
let _calLastDrag = 0;
const calIsPhone = () => window.innerWidth < 900;
(function () {
  if(document.getElementById('cal-mc-css')) return;
  const st = document.createElement('style'); st.id = 'cal-mc-css';
  st.textContent = '@media (max-width:899px){#cal-body{overflow-x:auto}#cal-mgrid,#cal-mhead{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}' +
    '#cal-mgrid .cal-mc{min-height:0 !important;overflow:hidden;box-sizing:border-box;transition:box-shadow .15s}#cal-mgrid .cal-mc.cal-hold{box-shadow:0 0 0 2px var(--accent) inset}#cal-mhead{cursor:pointer}' +
    '.cal-more{font-size:10px;color:var(--t3);text-align:center;line-height:1.2}#cal-mgrid .cal-mi>*{max-width:100%;box-sizing:border-box}#cal-mgrid .cal-mc:not(.cal-open) .cal-mi>*{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}';
  document.head.appendChild(st);
})();
function calMonthLayout() {
  const g = document.getElementById('cal-mgrid'), h = document.getElementById('cal-mhead'), body = document.getElementById('cal-body');
  if(!g) return;
  if(!calIsPhone()) { // ПК: как было
    [g, h].forEach(x => { if(x) { x.style.gridTemplateRows = ''; x.style.gridTemplateColumns = 'repeat(7,1fr)'; x.style.width = ''; } }); // 7 столбцов, как в разметке (пустая строка стирала их — 16 ноября)
    g.querySelectorAll('.cal-mc').forEach(c => { // этап 6 (3.3): 3 пункта и «+N», как на телефоне; всё — при наведении мышки
      c.classList.remove('cal-open');
      const items = [...c.querySelectorAll('.cal-mi>*')];
      items.forEach((x, i) => { x.style.display = i < 3 ? '' : 'none'; });
      let mo = c.querySelector('.cal-more'); const n = items.length - 3;
      if(n > 0) { if(!mo) { mo = document.createElement('div'); mo.className = 'cal-more'; mo.style.cssText = 'font-size:10px;color:var(--t3);text-align:center;line-height:1.2'; c.appendChild(mo); } mo.textContent = '+' + n; }
      else if(mo) mo.remove();
    });
    return;
  }
  const R = +g.dataset.rows || 5, E = _calExp;
  const avail = Math.max(240, ((body && body.clientWidth) || window.innerWidth) - 16), cw = (avail - 6) / 7; // 6 промежутков по 1 px
  const cols = [...Array(7)].map((_, c) => cw + (c === E.col ? E.colW : 0));
  const tpl = cols.map(x => x.toFixed(1) + 'px').join(' '), wid = cols.reduce((a, b) => a + b, 0) + 6;
  [g, h].forEach(x => { if(x) { x.style.gridTemplateColumns = tpl; x.style.width = wid.toFixed(1) + 'px'; } });
  g.style.gridTemplateRows = [...Array(R)].map((_, r) => (CAL_ROW + (r === E.row ? E.rowH : 0)) + 'px').join(' ');
  g.querySelectorAll('.cal-mc').forEach(c => {
    const open = (+c.dataset.r === E.row && E.rowH > 0) || (+c.dataset.c === E.col && E.colW > 0);
    c.classList.toggle('cal-open', open);
    const items = [...c.querySelectorAll('.cal-mi>*')], vis = open ? items.length : 1;
    items.forEach((x, i) => { x.style.display = i < vis ? '' : 'none'; });
    let m = c.querySelector('.cal-more'); const n = items.length - vis;
    if(n > 0) { if(!m) { m = document.createElement('div'); m.className = 'cal-more'; c.appendChild(m); } m.textContent = '+' + n; }
    else if(m) m.remove();
  });
}
function calMonthCollapse() { Object.assign(_calExp, { row: -1, rowH: 0, col: -1, colW: 0 }); Object.assign(_calExpW, { col: -1, colW: 0 }); calMonthLayout(); calWeekLayout(); const b = document.getElementById('cal-body'); if(b) b.scrollLeft = 0; }
// перелистывать ли месяц взмахом (initCalSwipe): нет — сразу после раскрытия и когда раскрыт столбец (взмах прокручивает месяц вбок)
window._calSwipeOff = () => Date.now() - _calLastDrag < 600 || (calIsPhone() && ((_calExp.col >= 0 && _calExp.colW > 0 && calView === 'month') || (_calExpW.col >= 0 && _calExpW.colW > 0 && calView === 'week')));
// Этап 6 (13 декабря): одно нажатие раскрывает и неделю (вниз), и столбец (вбок) — тянуть по диагонали;
// Чт–Сб тянут влево: столбец растёт влево, дни левее уезжают за левый край, правый край стоит на месте.
// Неделя (вид «Неделя») — то же, только столбцы. На ПК растягивания нет: там список дня при наведении.
(function () {
  let d = null, eat = false;
  const cellAt = t => t && t.closest && t.closest('#cal-mgrid .cal-mc, #cal-wgrid .cal-mc');
  const DZ = 12; // «мёртвая зона»: случайное дрожание пальца не раскрывает вторую сторону
  const start = (x, y, cell) => {
    if(!calIsPhone() || !cell || !cell.querySelector('.cal-mi')) return;
    d = { x, y, cell, r: +cell.dataset.r, c: +cell.dataset.c, w: !!cell.closest('#cal-wgrid'), mode: '' };
    d.t = setTimeout(() => { if(d && !d.mode) { d.mode = 'hold'; cell.classList.add('cal-hold'); try { navigator.vibrate && navigator.vibrate(15); } catch(e) {} } }, CAL_HOLD);
  };
  const move = (x, y) => { // true — событие наше (прокрутку надо остановить)
    if(!d) return false;
    const dx = x - d.x, dy = y - d.y;
    if(!d.mode) { if(Math.abs(dx) > 8 || Math.abs(dy) > 8) { clearTimeout(d.t); d = null; } return false; } // двинули раньше 0,3 с — обычная прокрутка/взмах
    const E = d.w ? _calExpW : _calExp;
    if(d.mode === 'hold') {
      if(Math.abs(dx) < 8 && Math.abs(dy) < 8) return true;
      d.mode = 'drag';
      d.br = (!d.w && E.row === d.r) ? E.rowH : 0;
      d.bc = E.col === d.c ? E.colW : 0;
    }
    if(!d.w && (d.rowT || Math.abs(dy) > DZ)) {
      if(E.row !== d.r) { E.row = d.r; E.rowH = 0; d.br = 0; }
      E.rowH = Math.max(0, Math.min(600, d.br + dy)); d.rowT = true;
    }
    let shift = 0;
    if(d.colT || Math.abs(dx) > DZ) {
      if(E.col !== d.c) { E.col = d.c; E.colW = 0; d.bc = 0; }
      const prev = E.colW, left = d.c >= 4;
      E.colW = Math.max(0, Math.min(400, d.bc + dx * (left ? -1 : 1))); d.colT = true;
      if(left) shift = E.colW - prev; // правая часть стоит на месте: прокручиваем на прирост
    }
    if(d.w) calWeekLayout(); else calMonthLayout();
    if(shift) { const b = document.getElementById('cal-body'); if(b) b.scrollLeft += shift; }
    return true;
  };
  const end = () => {
    if(!d) return;
    clearTimeout(d.t); d.cell.classList.remove('cal-hold');
    const m = d.mode, w = d.w, rowT = d.rowT, colT = d.colT; d = null;
    if(!m) return; // обычное нажатие — ничего (пункт откроет своё окошко сам)
    eat = true; setTimeout(() => { eat = false; }, 400); _calLastDrag = Date.now();
    const E = w ? _calExpW : _calExp;
    if(rowT && E.rowH < 30) { E.row = -1; E.rowH = 0; }
    if(colT && E.colW < 30) { E.col = -1; E.colW = 0; }
    if(w) calWeekLayout(); else calMonthLayout();
  };
  // касание (телефон): после удержания прокрутку останавливаем только на время перетаскивания
  document.addEventListener('touchstart', e => { if(e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, cellAt(e.target)); }, { passive: true, capture: true });
  document.addEventListener('touchmove', e => { if(d && e.touches.length === 1 && move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); }, { passive: false, capture: true });
  document.addEventListener('touchend', end, { capture: true });
  document.addEventListener('touchcancel', end, { capture: true });
  // мышь (узкое окно на ПК) — то же самое
  document.addEventListener('mousedown', e => { if(e.button === 0) start(e.clientX, e.clientY, cellAt(e.target)); }, true);
  document.addEventListener('mousemove', e => { if(d && move(e.clientX, e.clientY)) e.preventDefault(); }, true);
  document.addEventListener('mouseup', end, true);
  document.addEventListener('contextmenu', e => { if(cellAt(e.target) && calIsPhone()) e.preventDefault(); }, true); // долгое нажатие на Android — не меню
  document.addEventListener('click', e => {
    const inCal = e.target.closest && e.target.closest('#cal-body');
    // после удержания/перетаскивания и сразу после взмаха (1.4) «щелчок» ничего не открывает
    if(inCal && (eat || Date.now() - (window._calSwipedAt || 0) < 500)) { eat = false; e.stopPropagation(); e.preventDefault(); return; }
    eat = false;
    if(calIsPhone() && e.target.closest && e.target.closest('#cal-mhead') && (_calExp.row >= 0 || _calExp.col >= 0)) calMonthCollapse();
    if(calIsPhone() && e.target.closest && e.target.closest('#cal-wgrid .cal-wc > div:first-child') && _calExpW.col >= 0) { calMonthCollapse(); return; } // неделя: нажать на дату столбца — свернуть
    // вход в «День» (замечание 2.2): на ПК — нажатие на свободное место клетки, на телефоне — на число дня
    const cell = e.target.closest && e.target.closest('#cal-mgrid .cal-mc[data-date], #cal-wgrid .cal-mc[data-date]');
    if(cell && !e.target.closest('[onclick]') && (!calIsPhone() || e.target.closest('.cal-dn, .cal-wc > div:first-child'))) {
      if(typeof window._calHoverClose === 'function') window._calHoverClose();
      calDate = new Date(cell.dataset.date + 'T12:00:00');
      setCalView('day');
    }
  }, true);
  window.addEventListener('resize', () => { if(document.getElementById('cal-mgrid')) calMonthLayout(); if(document.getElementById('cal-wgrid')) calWeekLayout(); });
})();

function renderCalWeek() {
  const dow = calDate.getDay();
  const sundayOffset = -((dow - calWeekCfg().start + 7) % 7); // к первому дню недели (Вс или Пн)
  const sunday = new Date(calDate);
  sunday.setDate(calDate.getDate() + sundayOffset);

  const days = [];
  for(let i = 0; i < 7; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    days.push(d);
  }
  const m0 = days[0].getMonth(), m6 = days[6].getMonth();
  document.getElementById('cal-title').textContent = m0 === m6
    ? `${days[0].getDate()} — ${days[6].getDate()} ${CAL_MONTHS_GEN[m6].slice(0,3)}`
    : `${days[0].getDate()} ${CAL_MONTHS_GEN[m0].slice(0,3)} — ${days[6].getDate()} ${CAL_MONTHS_GEN[m6].slice(0,3)}`;

  const todayStr = calTodayStr();
  const cardMap = {};
  getCalCards().forEach(c => { (cardMap[c.deadline] = cardMap[c.deadline] || []).push(c); });

  // Этап 6 (1.5): неделя — 7 столбцов, пункты в одну строку с троеточием; на телефоне столбец раскрывается,
  // как в месяце (удержать 0,3 с и потянуть вбок), на ПК — список дня при наведении мышки
  const wkey = calYmd(days[0]);
  if(_calExpW.key !== wkey) _calExpW = { key: wkey, col: -1, colW: 0 };
  let html = `<div id="cal-wgrid" style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;min-height:100%;box-sizing:border-box">`;
  days.forEach((d, i) => {
    const dateStr = calYmd(d);
    const isToday = dateStr === todayStr;
    const isSat = calIsWeekend(d.getDay());
    const dayCards = calSortDay(cardMap[dateStr] || []);
    const hasUrgent = dayCards.some(c=>c.priority==='urgent' && !c._done);
    const items = calHolHtml(dateStr, 'md') + calEvtHtml(dateStr, 'md') + dayCards.map(c => calCardChip(c, 'md')).join('');
    html += `<div class="cal-mc cal-wc" data-r="0" data-c="${i}" data-date="${dateStr}" style="background:${isToday?'rgba(232,197,106,.1)':isSat?'rgba(255,255,255,.14)':'var(--s2)'};border-radius:6px;border:${isToday?'1px solid var(--accent)':hasUrgent?'1px solid var(--red)':'1px solid transparent'};padding:4px 3px;min-width:0;overflow:hidden;box-sizing:border-box">
      <div style="text-align:center;margin-bottom:4px;white-space:nowrap"><div style="font-size:10px;color:var(--t3)">${CAL_DAYS_RU[d.getDay()]}</div><div style="font-size:15px;font-weight:700;color:${isToday?'var(--accent)':hasUrgent?'var(--red)':'var(--t1)'}">${d.getDate()}</div></div>
      <div class="cal-mi">${items || '<div style="font-size:10px;color:var(--t3);text-align:center">—</div>'}</div></div>`;
  });
  html += '</div>';
  document.getElementById('cal-body').innerHTML = html;
  calWeekLayout();
}
// раскладка недели на телефоне: раскрытый столбец шире, остальные — как были (сдвигаются, не сжимаются)
function calWeekLayout() {
  const g = document.getElementById('cal-wgrid'), body = document.getElementById('cal-body');
  if(!g) return;
  const E = _calExpW;
  if(!calIsPhone()) { g.style.gridTemplateColumns = 'repeat(7,1fr)'; g.style.width = ''; g.querySelectorAll('.cal-mc').forEach(c => c.classList.remove('cal-open')); return; }
  const avail = Math.max(240, ((body && body.clientWidth) || window.innerWidth) - 16), cw = (avail - 18) / 7;
  const cols = [...Array(7)].map((_, c) => cw + (c === E.col ? E.colW : 0));
  g.style.gridTemplateColumns = cols.map(x => x.toFixed(1) + 'px').join(' ');
  g.style.width = (cols.reduce((a, b) => a + b, 0) + 18).toFixed(1) + 'px';
  g.querySelectorAll('.cal-mc').forEach(c => c.classList.toggle('cal-open', +c.dataset.c === E.col && E.colW > 0));
}

function renderCalDay() {
  const d = calDate.getDate();
  const m = calDate.getMonth();
  const y = calDate.getFullYear();
  const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  document.getElementById('cal-title').textContent = `${d} ${CAL_MONTHS_GEN[m]} ${y}`; // этап 6, 1.6: «11 декабря 2026»

  const todayStr = calTodayStr();
  const isToday = dateStr === todayStr;
  const filtered = getCalCards().filter(c => c.deadline === dateStr);

  let html = '';
  html += calHolHtml(dateStr, 'lg');
  html += calEvtHtml(dateStr, 'lg');
  if(!filtered.length) {
    html += `<div style="text-align:center;padding:${html ? 20 : 40}px;color:var(--t3)">
      ${html ? '' : '<div style="font-size:40px;margin-bottom:12px">📅</div>'}
      <div>${html ? 'Карточек на этот день нет' : 'Нет карточек на этот день'}</div>
    </div>`;
  } else {
    const sorted = calSortDay(filtered); // этап 6 (3.10): срочные первыми (раньше 🔥 считался как обычный), выполненные — в конце
    sorted.forEach(c => {
      const col = calColor(c);
      const isUrgent = c.priority==='urgent';
      const isHigh = c.priority==='high';
      html += `<div onclick="showCalPopup('${c.id}',event,'${c._eid||''}')" style="${c._done?'opacity:.55;':''}background:${hex2rgba(col,.15)};border-left:4px solid ${isUrgent?'var(--red)':isHigh?'var(--accent)':col};border-radius:0 8px 8px 0;padding:12px 14px;margin-bottom:8px;cursor:pointer">
        <div dir="auto" style="font-size:15px;font-weight:700;color:var(--t1);margin-bottom:4px">${isUrgent?'🔥 ':isHigh?'⚡ ':''}${esc(c.title)}</div>
        ${c._etext?`<div dir="auto" style="font-size:13px;color:var(--t2);margin-bottom:4px;word-break:break-word;${c._done?'text-decoration:line-through':''}">${c._done?'☑':'☐'} ${calLnk(esc(c._etext))}</div>`:''}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span style="font-size:12px;color:${col}">${esc(c.category||'')}</span>
          ${c.assigned_to?`<span style="font-size:12px;color:var(--accent);display:inline-flex;align-items:center;gap:4px">${(typeof mcAvatar==='function'?mcAvatar({name:c.assigned_to,spaceId:c.space_id,size:16}):'👤')} ${esc(typeof aliasedNameForSpace==='function'?aliasedNameForSpace(c.space_id,c.assigned_to):c.assigned_to)}</span>`:''}
          <span style="font-size:12px;color:var(--t3)">${c.status==='in_progress'?'В процессе':c.status==='waiting'?'Ожидание':'Новая'}</span>
        </div>
        ${c.entries?.length?`<div style="font-size:11px;color:var(--t3);margin-top:4px">Записи: ${c.entries.filter(e=>e.done).length}/${c.entries.length}</div>`:''}
      </div>`;
    });
  }

  document.getElementById('cal-body').innerHTML = html;
}

// ─── DAY CLICK (month view) ──────────────────
function calDayClick(dateStr, event) {
  calDate = new Date(dateStr + 'T12:00:00');
  setCalView('day');
}

// ─── MINI POPUP ──────────────────────────────
function showCalPopup(cardId, event, eid) {
  event.stopPropagation();
  if(typeof window._calHoverClose === 'function' && !(event.target && event.target.closest && event.target.closest('#cal-hv'))) window._calHoverClose();
  const card = calAllCards.find(c=>c.id===cardId) || cards.find(c=>c.id===cardId); if(!card) return;
  const popup = document.getElementById('cal-popup');
  const col = calColor(card);
  const ent = eid ? (card.entries||[]).find(e=>e.id===eid) : null;
  const dlDate = ent ? ent.deadline : card.deadline;
  const dl = (dlDate && !(ent && ent.done) && card.status!=='done') ? deadlineInfo(dlDate) : null;

  popup.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
      <div dir="auto" style="font-size:14px;font-weight:700;color:${col};flex:1;padding:0 8px 0 0">${card.priority==='urgent'?'🔥 ':card.priority==='high'?'⚡ ':''}${esc(card.title)}</div>
      <button onclick="document.getElementById('cal-popup').style.display='none'" style="background:none;border:none;color:var(--t3);cursor:pointer;font-size:16px;flex-shrink:0">✕</button>
    </div>
    ${ent?`<div dir="auto" style="font-size:13px;color:var(--t1);background:var(--s2);border-radius:8px;padding:8px 10px;margin-bottom:8px;word-break:break-word;${ent.done?'text-decoration:line-through;opacity:.6':''}">${ent.done?'☑':'☐'} ${calLnk(esc(calPlain(ent.text)||'(без текста)'))}</div>`:''}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
      ${card.category?`<span style="font-size:11px;background:${hex2rgba(col,.15)};color:${col};padding:2px 8px;border-radius:10px">${esc(card.category)}</span>`:''}
      ${dl?`<span style="font-size:11px;color:${dl.cls==='dl-now'?'var(--red)':'var(--accent)'}">${dl.text}</span>`:''}
      ${card.assigned_to?`<span style="font-size:11px;color:var(--accent);display:inline-flex;align-items:center;gap:4px">${(typeof mcAvatar==='function'?mcAvatar({name:card.assigned_to,spaceId:card.space_id,size:15}):'👤')} ${esc(typeof aliasedNameForSpace==='function'?aliasedNameForSpace(card.space_id,card.assigned_to):card.assigned_to)}</span>`:''}
    </div>
    <div style="display:flex;gap:6px">
       <button onclick="calOpenCard('${cardId}')" style="flex:1;background:var(--accent);color:#0f0f0f;border:none;border-radius:6px;padding:8px;font-size:13px;font-weight:700;cursor:pointer">Открыть</button>
      <button onclick="calChangeDeadline('${cardId}','${eid||''}')" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:6px;padding:8px 10px;font-size:13px;cursor:pointer">📅</button>
      <button onclick="calToggleDone('${cardId}','${eid||''}')" style="background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:6px;padding:8px 10px;font-size:13px;cursor:pointer">✓</button>
    </div>
  `;

  // Position popup
  const x = event.clientX, y = event.clientY;
  const pw = 280, ph = 200;
  const left = Math.min(x, window.innerWidth - pw - 10);
  const top = Math.min(y + 10, window.innerHeight - ph - 10);
  popup.style.left = left + 'px';
  popup.style.top = top + 'px';
  popup.style.display = 'block';

  setTimeout(() => document.addEventListener('click', function h(e) {
    if(!popup.contains(e.target)) { popup.style.display='none'; document.removeEventListener('click',h); }
  }), 100);
}

function calFindCard(cardId) {
  return calAllCards.find(c=>c.id===cardId) || cards.find(c=>c.id===cardId);
}
function calSyncCardEverywhere(card) {
  const i1 = calAllCards.findIndex(c=>c.id===card.id); if(i1!==-1) calAllCards[i1] = card;
  const i2 = cards.findIndex(c=>c.id===card.id); if(i2!==-1) cards[i2] = card;
}

async function calChangeDeadline(cardId, eid) {
  const card = calFindCard(cardId); if(!card) return;
  const ent = eid ? (card.entries||[]).find(e=>e.id===eid) : null;
  document.getElementById('cal-popup').style.display='none';
  const newDate = await calOpenPicker({ mode: 'pick', date: (ent ? ent.deadline : card.deadline) || '', title: ent ? t('Новый срок записи') : t('Новый срок'), sub: card.title + (ent ? ' › ' + calPlain(ent.text) : '') }); // этап 6 (3.6): без ввода руками
  if(!newDate) return;
  if(ent) {
    ent.deadline = newDate;
    const act = (card.entries||[]).filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort();
    if(act.length) card.deadline = act[0];
  } else card.deadline = newDate;
  calSyncCardEverywhere(card);
  document.getElementById('cal-popup').style.display='none';
  renderCalendar();
  try { await dbUpdate(card); toast('✓ Срок изменён'); } catch(e) { toast('Ошибка', true); }
}

async function calToggleDone(cardId, eid) {
  const card = calFindCard(cardId); if(!card) return;
  const ent = eid ? (card.entries||[]).find(e=>e.id===eid) : null;
  if(ent) {
    if(ent.completions && ent.completions.length) { toast('Эту запись отмечают участники — открой карточку', true); return; }
    ent.done = !ent.done;
    const act = (card.entries||[]).filter(x=>!x.done&&x.deadline).map(x=>x.deadline).sort();
    if(act.length) card.deadline = act[0];
    if(!card.pinned && !(typeof mcIsChatCard==='function' && mcIsChatCard(card)) && (card.entries||[]).length>0 && (card.entries||[]).every(x=>x.done)) card.status = 'done'; // чат остаётся активным
    else if(!ent.done && card.status === 'done') card.status = 'in_progress';
  } else {
    card.status = card.status === 'done' ? 'in_progress' : 'done';
  }
  calSyncCardEverywhere(card);
  document.getElementById('cal-popup').style.display='none';
  renderCalendar();
  try { await dbUpdate(card); toast((ent ? ent.done : card.status==='done') ? '✓ Выполнено' : '↩ Возвращено'); } catch(e) { toast('Ошибка', true); }
}

function calSetSpace(spaceId, btn) {
  calSpaceId = spaceId;
  document.querySelectorAll('.cal-filter-space').forEach(b => {
    b.style.borderColor = 'var(--b1)';
    b.style.color = 'var(--t2)';
  });
  btn.style.borderColor = 'var(--accent)';
  btn.style.color = 'var(--accent)';
  renderCalendar();
}
async function calOpenCard(cardId) {
  const card = calAllCards.find(c=>c.id===cardId); if(!card) return;
  calFromLobby = false; // уходим в карточку, не возвращаемся на лобби
  // If card is in different space - switch to it first
  if(card.space_id !== currentSpaceId) {
    closeCalendar();
    await setCurrentSpace(card.space_id, true);
    setTimeout(()=>openView(cardId), 800);
  } else {
    closeCalendar();
    openView(cardId);
  }
}
(function updateCalBtn() {
  const now = new Date();
  const months = ['ЯНВ','ФЕВ','МАР','АПР','МАЙ','ИЮН','ИЮЛ','АВГ','СЕН','ОКТ','НОЯ','ДЕК'];
  const dayEl = document.getElementById('cal-day-num');
  const monEl = document.getElementById('cal-month-txt');
  if(dayEl) dayEl.textContent = now.getDate();
  if(monEl) {
    monEl.textContent = '';
    const tMonth = document.createElementNS('http://www.w3.org/2000/svg','tspan');
    tMonth.textContent = months[now.getMonth()] + ' ';
    monEl.appendChild(tMonth);
    const tYear = document.createElementNS('http://www.w3.org/2000/svg','tspan');
    tYear.setAttribute('font-size', '10');
    tYear.textContent = now.getFullYear();
    monEl.appendChild(tYear);
  }
  setTimeout(updateCalBtn, 60000);
})();

// ── Свайп по календарю: влево = следующий период, вправо = предыдущий ──
(function initCalSwipe() {
  const el = document.getElementById('cal-body');
  if(!el) return;
  let sx = 0, sy = 0, st = 0;
  el.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    sx = t.clientX; sy = t.clientY; st = Date.now();
  }, { passive: true });
  el.addEventListener('touchend', e => {
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy, dt = Date.now() - st;
    if(dt > 800) return;                       // слишком долго — не свайп
    if(window._calSwipeOff && window._calSwipeOff()) return; // только что раскрывали день / раскрыт столбец — это не перелистывание
    if(Math.abs(dx) < 55) return;              // слишком короткий
    if(Math.abs(dx) < Math.abs(dy) * 1.6) return; // это вертикальная прокрутка
    window._calSwipedAt = Date.now(); // этап 6 (1.4): «щелчок» после взмаха не открывает окошко
    if(dx < 0) calNext(); else calPrev();
  }, { passive: true });
})();


// ═══════════════════════════════════════════
//  ЭТАП 6 (13 декабря): общие помощники
// ═══════════════════════════════════════════
const CAL_MONTHS_SH = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
let _calExpW = { key: '', col: -1, colW: 0 }; // раскрытый столбец недели (телефон)
// пункты дня: невыполненные первыми, среди них 🔥, потом ⚡ (3.10)
function calSortDay(arr) {
  const po = { urgent: 0, high: 1, normal: 2 };
  return [...arr].sort((a, b) => ((a._done ? 1 : 0) - (b._done ? 1 : 0)) || ((po[a.priority] ?? 2) - (po[b.priority] ?? 2)));
}
// плашка срока в месяце ('sm') и неделе ('md'); иврит — справа налево (dir="auto")
function calCardChip(c, size) {
  const col = calColor(c), u = c.priority === 'urgent', hi = c.priority === 'high';
  const txt = size === 'md' && c._etext ? c.title + ' · ' + c._etext : c.title;
  return `<div class="cal-it" onclick="event.stopPropagation();showCalPopup('${c.id}',event,'${c._eid||''}')" dir="auto" style="${c._done?'opacity:.45;text-decoration:line-through;':''}font-size:${size==='md'?'10.5px':'10px'};background:${hex2rgba(col,.2)};border-${'inline-start'}:2px solid ${u?'var(--red)':hi?'var(--accent)':col};border-radius:3px;padding:2px 4px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--t1);cursor:pointer">${u?'🔥':hi?'⚡':''}${esc(txt)}</div>`;
}
// своё имя в кабинете (для «Только мои» и «Я»)
function calMyName(spaceId) {
  const sp = (spaces || []).find(s => s.id === spaceId);
  const m = (sp?.members || []).find(x => x && x.user_id && x.user_id === currentUser?.id);
  return (m && m.name) || (spaceId === currentSpaceId ? (localStorage.getItem('mc_current_member') || '') : '') || '';
}
// стили: стрелка у заголовка, раскрытые клетки, ПК — 3 пункта и «+N»
(function () {
  if(document.getElementById('cal-s6-css')) return;
  const st = document.createElement('style'); st.id = 'cal-s6-css';
  st.textContent = '#cal-title{background:none;border:none;color:var(--t1);font-size:16px;font-weight:700;cursor:pointer;padding:4px 8px;border-radius:8px;font-family:inherit;white-space:nowrap}#cal-title:hover{background:var(--s2)}#cal-title::after{content:" ▾";font-size:11px;color:var(--accent)}' +
    '#cal-mgrid .cal-mc.cal-open .cal-mi>*,#cal-wgrid .cal-mc.cal-open .cal-mi>*{white-space:normal!important}#cal-wgrid .cal-mc{transition:box-shadow .15s}#cal-wgrid .cal-mc.cal-hold{box-shadow:0 0 0 2px var(--accent) inset}' +
    '#cal-wgrid .cal-mc.cal-open{box-shadow:0 0 0 1px rgba(232,197,106,.6) inset}@media (max-width:899px){#cal-wgrid{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}}' +
    '.cal-mc.cal-hv{box-shadow:0 0 0 1px rgba(232,197,106,.8) inset!important}';
  document.head.appendChild(st);
})();

// ═══════════════════════════════════════════
//  ВЫБОР ДАТЫ (1.3, 3.6): год → месяц → день
// ═══════════════════════════════════════════
// mode 'nav' — по нажатию на заголовок: выбор дня открывает вид «День» (решение Натальи);
// mode 'pick' — новый срок записи: быстрые кнопки + календарик, «Сохранить» → дата 'YYYY-MM-DD'.
function calPickClose(val) {
  const ov = document.getElementById('cal-pk-ov'); if(!ov) return;
  const cb = ov._done; ov.remove();
  if(cb) cb(val === undefined ? null : val);
}
function calOpenPicker(o) {
  o = o || {};
  return new Promise(resolve => {
    document.getElementById('cal-pk-ov')?.remove();
    const nav = o.mode !== 'pick', ph = calIsPhone();
    const base = o.date ? new Date(o.date + 'T12:00:00') : new Date(calDate);
    const S = { step: nav ? 'month' : 'day', y: base.getFullYear(), m: base.getMonth(), y0: base.getFullYear() - 1, sel: o.date || '' };
    const ov = document.createElement('div');
    ov.id = 'cal-pk-ov';
    ov.setAttribute('style', `position:fixed;inset:0;z-index:2000;background:${nav && !ph ? 'transparent' : 'rgba(0,0,0,.55)'}`); // строкой: «Назад» закрывает окно
    ov._done = resolve;
    const p = document.createElement('div');
    p.id = 'cal-pk';
    const box = 'background:#1d1d1d;border:1px solid rgba(255,255,255,.22);border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.6);padding:12px;box-sizing:border-box;color:var(--t1);position:absolute;';
    if(nav) {
      const r = document.getElementById('cal-title')?.getBoundingClientRect() || { left: 10, right: 330, bottom: 80 };
      if(ph) p.style.cssText = box + `left:10px;right:10px;top:${r.bottom + 6}px`;
      else { const w = 320, cx = (r.left + r.right) / 2; p.style.cssText = box + `width:${w}px;left:${Math.max(8, Math.min(cx - w / 2, window.innerWidth - w - 8))}px;top:${r.bottom + 6}px`; }
    } else {
      p.style.cssText = box + `left:50%;top:50%;transform:translate(-50%,-50%);width:${Math.min(340, window.innerWidth - 24)}px`;
    }
    ov.appendChild(p);
    ov.onclick = e => { if(e.target === ov) calPickClose(null); };
    // точки: в дне есть сроки, события или праздники
    const busy = new Set();
    try { getCalCards().forEach(c => busy.add(c.deadline)); } catch(e) {}
    const cellB = 'border-radius:8px;cursor:pointer;text-align:center;font-family:inherit;border:none';
    const ib = 'background:var(--s2);border:1px solid var(--b1);color:var(--t1);border-radius:8px;min-width:30px;height:30px;cursor:pointer;font-size:15px;font-family:inherit';
    const fmt = ds => { const [yy, mm, dd] = ds.split('-').map(Number); return dd + ' ' + CAL_MONTHS_GEN[mm - 1].slice(0, 3); };
    const addDays = n => { const t0 = new Date(calTodayStr() + 'T12:00:00'); t0.setDate(t0.getDate() + n); return calYmd(t0); };
    const addMonth = () => { const t0 = new Date(calTodayStr() + 'T12:00:00'); t0.setMonth(t0.getMonth() + 1); return calYmd(t0); };
    const paint = () => {
      let h = '';
      if(!nav) {
        h += `<div style="font-weight:700;font-size:14px;margin-bottom:2px">${esc(o.title || t('Новый срок'))}</div>`;
        if(o.sub) h += `<div dir="auto" style="font-size:12px;color:var(--t3);margin-bottom:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(o.sub)}</div>`;
        const qk = [[t('Сегодня'), addDays(0)], [t('Завтра'), addDays(1)], [t('Через неделю'), addDays(7)], [t('Через месяц'), addMonth()]];
        h += `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${qk.map(([l, v]) => `<button data-q="${v}" style="${calChip(S.sel === v)}">${l}</button>`).join('')}</div>`;
      }
      if(S.step === 'month') {
        h += `<div style="font-size:11px;color:var(--t3);margin-bottom:8px"><b style="color:var(--accent)">${t('Год')}</b> › ${t('Месяц')} › ${t('День')}</div>`;
        h += `<div style="display:flex;align-items:center;gap:6px;margin-bottom:10px"><button data-yy="-1" style="${ib}">‹</button>`;
        for(let i = 0; i < 4; i++) { const yy = S.y0 + i; h += `<button data-y="${yy}" style="${cellB};flex:1;padding:7px 0;font-size:13px;background:${yy===S.y?'rgba(232,197,106,.14)':'var(--s2)'};border:1px solid ${yy===S.y?'var(--accent)':'var(--b1)'};color:${yy===S.y?'var(--accent)':'var(--t2)'};font-weight:${yy===S.y?700:400}">${yy}</button>`; }
        h += `<button data-yy="1" style="${ib}">›</button></div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">`;
        const now = new Date();
        CAL_MONTHS_SH.forEach((mn, i) => { const on = i === S.m; const cur = i === now.getMonth() && S.y === now.getFullYear();
          h += `<button data-m="${i}" style="${cellB};padding:9px 0;font-size:12.5px;background:${on?'var(--accent)':'var(--s2)'};color:${on?'#111':'var(--t2)'};font-weight:${on?700:400};${cur&&!on?'outline:1px solid var(--accent);':''}">${t(mn)}</button>`; });
        h += `</div><div style="font-size:11px;color:var(--t3);text-align:center;margin-top:8px">${t('Нажатие на месяц → выбор дня')}</div>`;
        if(nav) h += `<button data-open="1" style="width:100%;margin-top:10px;height:36px;border-radius:9px;border:1px solid var(--accent);background:rgba(232,197,106,.12);color:var(--accent);font-weight:700;font-size:13px;cursor:pointer;font-family:inherit">${t('Открыть')} ${CAL_MONTHS_RU[S.m]} ${S.y}</button>`; // 1.3: выбрать только год или месяц
      } else {
        h += `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px"><button data-mm="-1" style="${ib}">‹</button><button data-up="1" style="background:none;border:none;color:var(--accent);font-weight:700;font-size:13px;cursor:pointer;font-family:inherit">${CAL_MONTHS_RU[S.m]} ${S.y} ▾</button><button data-mm="1" style="${ib}">›</button></div>`;
        const order = calDowOrder(), first = new Date(S.y, S.m, 1), nd = new Date(S.y, S.m + 1, 0).getDate();
        const lead = (first.getDay() - order[0] + 7) % 7, todayS = calTodayStr();
        h += `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center;font-size:12px">`;
        order.forEach(dw => { h += `<div style="color:var(--t3);font-size:10.5px;padding:2px 0">${CAL_DAYS_RU[dw]}</div>`; });
        for(let i = 0; i < lead; i++) h += '<div></div>';
        for(let dd = 1; dd <= nd; dd++) {
          const ds = `${S.y}-${String(S.m + 1).padStart(2,'0')}-${String(dd).padStart(2,'0')}`, on = ds === S.sel;
          const we = calIsWeekend(new Date(S.y, S.m, dd).getDay());
          h += `<button data-d="${ds}" style="${cellB};padding:6px 0 ${busy.has(ds)?2:6}px;background:${on?'var(--accent)':we?'rgba(255,255,255,.12)':'var(--s2)'};color:${on?'#111':'var(--t1)'};font-weight:${on?700:400};${ds===todayS&&!on?'outline:1px solid var(--accent);':''}">${dd}${busy.has(ds)?`<div style="line-height:4px;font-size:13px;color:${on?'#111':'var(--accent)'}">•</div>`:''}</button>`;
        }
        h += '</div>';
        if(nav) h += `<div style="font-size:11px;color:var(--t3);text-align:center;margin-top:8px">${t('Нажатие на день откроет вид «День»')}</div><button data-open="1" style="width:100%;margin-top:10px;height:36px;border-radius:9px;border:1px solid var(--b1);background:var(--s2);color:var(--t1);font-size:13px;cursor:pointer;font-family:inherit">${t('Открыть весь месяц')}</button>`;
      }
      if(!nav) h += `<div style="display:flex;gap:8px;margin-top:12px"><button data-cancel="1" style="flex:1;height:38px;border-radius:9px;border:1px solid var(--b1);background:var(--s2);color:var(--t1);font-size:13px;cursor:pointer;font-family:inherit">${t('Отмена')}</button><button data-save="1" ${S.sel?'':'disabled'} style="flex:1;height:38px;border-radius:9px;border:none;background:var(--accent);color:#111;font-weight:700;font-size:13px;cursor:pointer;font-family:inherit;opacity:${S.sel?1:.5}">${S.sel ? t('Сохранить') + ' ' + fmt(S.sel) : t('Сохранить')}</button></div>`;
      p.innerHTML = h;
    };
    p.onclick = e => {
      e.stopPropagation();
      const b = e.target.closest('button'); if(!b) return;
      const ds = b.dataset;
      if(ds.yy) { S.y0 += 4 * +ds.yy; paint(); return; }
      if(ds.y) { S.y = +ds.y; paint(); return; }
      if(ds.m !== undefined) { S.m = +ds.m; S.step = 'day'; paint(); return; }
      if(ds.mm) { const x = new Date(S.y, S.m + +ds.mm, 1); S.y = x.getFullYear(); S.m = x.getMonth(); paint(); return; }
      if(ds.up) { S.step = 'month'; S.y0 = S.y - 1; paint(); return; }
      if(ds.q) { S.sel = ds.q; const x = new Date(ds.q + 'T12:00:00'); S.y = x.getFullYear(); S.m = x.getMonth(); S.step = 'day'; paint(); return; }
      if(ds.d) {
        if(nav) { calPickClose(ds.d); return; }
        S.sel = ds.d; paint(); return;
      }
      if(ds.open) { calPickClose('M:' + S.y + '-' + String(S.m + 1).padStart(2, '0')); return; }
      if(ds.cancel) { calPickClose(null); return; }
      if(ds.save && S.sel) { calPickClose(S.sel); return; }
    };
    paint();
    document.body.appendChild(ov);
  });
}
// заголовок календаря: год → месяц → день → вид «День»
async function calTitlePick() {
  if(document.getElementById('cal-pk-ov')) { calPickClose(null); return; }
  const ds = await calOpenPicker({ mode: 'nav' });
  if(!ds) return;
  if(ds.startsWith('M:')) { const [yy, mm] = ds.slice(2).split('-').map(Number); calDate = new Date(yy, mm - 1, 1, 12); setCalView('month'); return; } // выбран только год/месяц
  calDate = new Date(ds + 'T12:00:00');
  setCalView('day');
}

// ═══════════════════════════════════════════
//  ПК (3.3): 3 пункта и «+N»; мышка на клетке 1,5 с — список всех пунктов дня
// ═══════════════════════════════════════════
const CAL_HOVER_MS = 1500;
(function () {
  let tm = null, out = null, cur = null;
  const hover = () => !calIsPhone() && (!window.matchMedia || matchMedia('(hover: hover)').matches);
  const close = () => { document.getElementById('cal-hv')?.remove(); cur && cur.classList.remove('cal-hv'); cur = null; };
  const show = cell => {
    close();
    const ds = cell.dataset.date; if(!ds) return;
    const cardsD = calSortDay(getCalCards().filter(c => c.deadline === ds));
    const items = calHolHtml(ds, 'md') + calEvtHtml(ds, 'md') + cardsD.map(c => calCardChip(c, 'md')).join('');
    if(!items) return;
    cur = cell; cell.classList.add('cal-hv');
    const dt = new Date(ds + 'T12:00:00');
    const n = cardsD.length + (calShowEvents ? calEventsOnDate(ds).filter(calEvVisible).length : 0) + (calShowHols ? calHolidays(ds).length : 0);
    const box = document.createElement('div');
    box.id = 'cal-hv';
    box.style.cssText = 'position:fixed;z-index:250;width:280px;display:flex;flex-direction:column;max-height:min(70vh,390px);background:#1d1d1d;border:1px solid rgba(255,255,255,.25);border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.65);padding:10px 12px;box-sizing:border-box;color:var(--t1)';
    box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px"><b style="font-size:13px">${CAL_DAYS_RU[dt.getDay()]}, ${dt.getDate()} ${CAL_MONTHS_GEN[dt.getMonth()]}</b><span style="font-size:11px;color:var(--t3)">${n}</span></div><div class="cal-hv-list" style="flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding-right:2px">${items}</div>
      <div style="display:flex;gap:6px;margin-top:8px;flex:none"><button data-hv="day" style="flex:1;height:32px;border-radius:8px;border:1px solid var(--b1);background:var(--s2);color:var(--t1);font-size:12.5px;cursor:pointer;font-family:inherit">${t('Открыть день')} ›</button><button data-hv="ev" style="flex:1;height:32px;border-radius:8px;border:1px solid var(--accent);background:rgba(232,197,106,.1);color:var(--accent);font-size:12.5px;cursor:pointer;font-family:inherit">＋ ${t('Событие')}</button></div>`; // до ~10 пунктов видно сразу, дальше — прокрутка колёсиком
    box.querySelectorAll('.cal-hv-list > div').forEach(x => { x.style.whiteSpace = 'normal'; x.style.fontSize = '12px'; x.style.padding = '5px 7px'; x.style.marginBottom = '4px'; });
    box.addEventListener('mouseenter', () => clearTimeout(out));
    box.addEventListener('mouseleave', () => { out = setTimeout(close, 500); });
    box.addEventListener('click', e => {
      const hb = e.target.closest('button[data-hv]');
      if(hb) { e.stopPropagation(); close(); if(hb.dataset.hv === 'day') { calDate = new Date(ds + 'T12:00:00'); setCalView('day'); } else openEventModal(ds); return; }
      setTimeout(close, 50);
    });
    document.body.appendChild(box);
    const r = cell.getBoundingClientRect(), W = 280, H = box.offsetHeight;
    let l = r.right + 6; if(l + W > window.innerWidth - 6) l = r.left - W - 6; l = Math.max(6, Math.min(l, window.innerWidth - W - 6));
    const tp = Math.max(6, Math.min(r.top, window.innerHeight - H - 6));
    box.style.left = l + 'px'; box.style.top = tp + 'px';
  };
  document.addEventListener('mouseover', e => {
    if(!hover()) return;
    if(e.target.closest && e.target.closest('#cal-hv')) { clearTimeout(out); return; }
    const cell = e.target.closest && e.target.closest('#cal-mgrid .cal-mc[data-date], #cal-wgrid .cal-mc[data-date]');
    if(cell && cell === cur) { clearTimeout(out); return; }
    clearTimeout(tm);
    if(!cell) { if(cur) { clearTimeout(out); out = setTimeout(close, 500); } return; }
    if(cur) { clearTimeout(out); out = setTimeout(close, 500); }
    if(!cell.querySelector('.cal-mi > *')) return; // пустая клетка — ничего
    tm = setTimeout(() => show(cell), CAL_HOVER_MS);
  }, true);
  document.addEventListener('mousedown', e => { if(!(e.target.closest && e.target.closest('#cal-hv'))) { clearTimeout(tm); } }, true);
  document.addEventListener('scroll', e => { if(e.target && e.target.closest && e.target.closest('#cal-hv')) return; clearTimeout(tm); close(); }, true); // прокрутка внутри списка его не закрывает
  window._calHoverClose = () => { clearTimeout(tm); close(); };
})();

// ═══════════════════════════════════════════
//  СОБЫТИЯ (этап 6): личные и общие, автор, кому напомнить, скрыть у себя, реальное время
// ═══════════════════════════════════════════
// личный кабинет пользователя — туда попадает событие «🔒 Только я»
function calMyPersonalSpace() {
  return (spaces || []).find(s => s.type === 'personal' && s.owner_id === currentUser?.id) || (spaces || []).find(s => s.type === 'personal') || null;
}
function calEvIsShared(ev) { const sp = (spaces || []).find(s => s.id === ev.space_id); return !!sp && sp.type !== 'personal'; }
// видно ли событие мне: «Скрыть у меня» убирает его из моего календаря
function calEvVisible(ev) {
  const me = String(currentUser?.id || '');
  if(Array.isArray(ev.hidden_for) && me && ev.hidden_for.map(String).includes(me)) return false;
  if(Array.isArray(ev.visible_to) && me && String(ev.created_by || '') !== me && !ev.visible_to.map(String).includes(me)) return false; // «Кто увидит»: меня исключили
  return true;
}
// менять и удалять: автор, владелец кабинета; старые события без автора — как раньше, все участники
function calEvCanEdit(ev) {
  if(!ev) return true;
  const sp = (spaces || []).find(s => s.id === ev.space_id);
  if(!sp || sp.type === 'personal') return true;
  if(!ev.created_by) return true;
  return String(ev.created_by) === String(currentUser?.id) || sp.owner_id === currentUser?.id;
}
function calUserName(spaceId, uid) {
  if(!uid) return '';
  if(String(uid) === String(currentUser?.id)) return t('Я');
  const sp = (spaces || []).find(s => s.id === spaceId);
  const m = [...(sp?.members || []), ...(sp?.members_auth || [])].find(x => x && String(x.user_id) === String(uid));
  const n = m && m.name ? m.name : '';
  return n && typeof getDisplayName === 'function' ? getDisplayName(spaceId, uid, n) : n;
}
// участники общего кабинета с аккаунтом — для «Кому напомнить → Выбрать…»
function calEvPeople(sp) {
  const seen = new Set(), out = [];
  [...(sp?.members || []), ...(sp?.members_auth || [])].forEach(m => {
    if(!m || !m.user_id || seen.has(m.user_id)) return;
    seen.add(m.user_id); out.push({ id: m.user_id, name: String(m.user_id) === String(currentUser?.id) ? (m.name || currentUser?.display_name || t('Я')) : (calUserName(sp.id, m.user_id) || m.name || '') }); // себя — по имени, рядом «(я)»
  });
  if(sp?.owner_id && !seen.has(sp.owner_id)) out.unshift({ id: sp.owner_id, name: calUserName(sp.id, sp.owner_id) || t('Владелец') });
  return out;
}
let evFor = 'me', evCab = null, evNotify = 'all', evNotifyIds = [], evRO = false, evExcl = new Set(), evLock = false;
// общие кабинеты пользователя (не закрытые) — для «👥 Общий кабинет» и из лобби
function calSharedCabs() { return (spaces || []).filter(s => s && s.type !== 'personal' && s.status !== 'closed'); }
function evSegBtn(fn, k, cur, txt) { return `<button type="button" onclick="${fn}('${k}')" style="flex:1;padding:8px 4px;border-radius:8px;border:none;font-size:12.5px;cursor:pointer;font-family:inherit;background:${cur===k?'var(--s3, #303030)':'transparent'};color:${cur===k?'var(--t1)':'var(--t2)'};box-shadow:${cur===k?'0 0 0 1px var(--accent) inset':'none'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${txt}</button>`; }
function evChip(on, txt, attrs, fixed) { return `<button type="button" ${attrs || ''} style="font-size:12.5px;padding:5px 11px;border-radius:14px;cursor:${fixed?'default':'pointer'};font-family:inherit;background:var(--s2);border:1px solid ${on?'var(--accent)':'var(--b1)'};color:${on?'var(--t1)':'var(--t3)'}${on?'':';text-decoration:line-through'}">${on?'✓ ':''}${txt}</button>`; }
function evVisPeople() { return evCab ? calEvPeople(evCab).filter(pp => !evExcl.has(String(pp.id)) || String(pp.id) === String(currentUser?.id)) : []; }
function evForRender() {
  const wrap = document.getElementById('ev-for-wrap'), seg = document.getElementById('ev-for');
  const nw = document.getElementById('ev-notify-wrap');
  if(!wrap || !seg) return;
  // доп. блоки создаём один раз: выбор кабинета + «Кто увидит» под «Для кого», итог — над кнопками
  let ex = document.getElementById('ev-cab-extra');
  if(!ex) { ex = document.createElement('div'); ex.id = 'ev-cab-extra'; wrap.insertAdjacentElement('afterend', ex); }
  let sum = document.getElementById('ev-sum');
  if(!sum) { sum = document.createElement('div'); sum.id = 'ev-sum'; const ro = document.getElementById('ev-ro-note'); if(ro) ro.insertAdjacentElement('beforebegin', sum); }
  const cabs = evLock ? [evCab] : calSharedCabs();
  if(evRO || !cabs.length || !cabs[0]) { wrap.style.display = 'none'; ex.innerHTML = ''; if(nw) nw.style.display = 'none'; if(sum) sum.innerHTML = ''; return; }
  wrap.style.display = 'block';
  if(!calMyPersonalSpace()) evFor = 'cab'; // нет личного кабинета — «только я» положить некуда
  seg.innerHTML = (calMyPersonalSpace() && !evLock ? evSegBtn('evForSet', 'me', evFor, '🔒 ' + t('Только я')) : '') + evSegBtn('evForSet', 'cab', evFor, '👥 ' + t('Общий кабинет'));
  const lbl = 'display:block;font-size:11px;color:var(--t3);margin:10px 0 6px;text-transform:uppercase;letter-spacing:.04em';
  if(evFor === 'cab') {
    if(!evCab || !cabs.some(c => c.id === evCab.id)) evCab = cabs[0];
    let h = '';
    if(!evLock) h += `<label style="${lbl}">${t('Кабинет')}</label><div style="display:grid;gap:6px">` + cabs.map(c => {
      const on = c.id === evCab.id, n = calEvPeople(c).length;
      return `<button type="button" data-cab="${esc(c.id)}" onclick="evCabSet(this.dataset.cab)" style="display:flex;align-items:center;gap:9px;text-align:left;background:${on?'rgba(232,197,106,.1)':'var(--s2)'};border:1px solid ${on?'var(--accent)':'var(--b1)'};border-radius:10px;padding:8px 10px;cursor:pointer;color:var(--t1);font-family:inherit"><span style="width:16px;height:16px;border-radius:50%;flex:none;border:2px solid ${on?'var(--accent)':'#666'};background:${on?'radial-gradient(var(--accent) 45%,transparent 50%)':'none'}"></span><span style="flex:1;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">👥 ${esc(c.name || '')}</span><span style="font-size:11px;color:var(--t3)">${n} ${t('участн.')}</span></button>`;
    }).join('') + '</div>';
    const ppl = calEvPeople(evCab), me = String(currentUser?.id || '');
    h += `<label style="${lbl}">${t('Кто увидит')} <span style="text-transform:none;letter-spacing:0">— ${evExcl.size ? t('нажмите на имя, чтобы вернуть') : t('весь кабинет; нажмите на имя, чтобы исключить')}</span></label><div style="display:flex;flex-wrap:wrap;gap:6px">` +
      ppl.map(pp => { const mine = String(pp.id) === me, on = mine || !evExcl.has(String(pp.id));
        return evChip(on, esc(pp.name || '') + (mine ? ' (' + t('я') + ')' : ''), mine ? '' : `data-u="${esc(pp.id)}" onclick="evExclToggle(this.dataset.u)"`, mine); }).join('') + '</div>';
    ex.innerHTML = h;
  } else ex.innerHTML = '';
  if(nw) {
    nw.style.display = evFor === 'cab' ? 'block' : 'none';
    document.getElementById('ev-notify').innerHTML = evSegBtn('evNotifySet', 'all', evNotify, t('Тем, кто увидит')) + evSegBtn('evNotifySet', 'me', evNotify, t('Только мне')) + evSegBtn('evNotifySet', 'pick', evNotify, t('Выбрать…'));
    const pp2 = document.getElementById('ev-notify-people');
    pp2.style.display = evNotify === 'pick' && evFor === 'cab' ? 'flex' : 'none';
    pp2.innerHTML = evVisPeople().map(pp => evChip(evNotifyIds.includes(String(pp.id)), esc(pp.name || '') + (String(pp.id) === String(currentUser?.id) ? ' (' + t('я') + ')' : ''), `data-u="${esc(pp.id)}" onclick="evNotifyToggle(this.dataset.u)"`)).join('');
  }
  // итог: кому уйдёт событие
  if(sum) {
    if(evFor !== 'cab') sum.innerHTML = `<div style="background:var(--s2);border-radius:10px;padding:8px 11px;font-size:12.5px;color:var(--t2)">🔒 ${t('Личное событие — увидите только вы.')}</div>`;
    else {
      const vis = evVisPeople(), nm = pp => esc(pp.name || '') + (String(pp.id) === String(currentUser?.id) ? ' (' + t('я') + ')' : '');
      const rem = evNotify === 'me' ? vis.filter(pp => String(pp.id) === String(currentUser?.id)) : evNotify === 'pick' ? vis.filter(pp => evNotifyIds.includes(String(pp.id))) : vis;
      const hasRem = evRem.length > 0;
      sum.innerHTML = `<div style="background:rgba(180,142,240,.12);border:1px solid rgba(180,142,240,.4);border-radius:10px;padding:9px 11px;font-size:12.5px;line-height:1.5">👥 <b>${esc(evCab.name || '')}</b> · ${t('увидят')}: <b>${vis.map(nm).join(', ')}</b>${evEditId ? '' : `<br>📨 ${t('сразу придёт уведомление о новом событии')}`}<br>🔔 ${hasRem ? t('напомнить') + ': ' + (rem.length ? rem.map(nm).join(', ') : t('никому')) : t('напоминание не выбрано')}</div>`;
    }
  }
}
function evForSet(k) { evFor = k; evForRender(); }
function evCabSet(id) { const c = calSharedCabs().find(x => x.id === id); if(!c) return; evCab = c; evExcl = new Set(); evNotifyIds = []; evForRender(); }
function evExclToggle(id) { id = String(id); if(evExcl.has(id)) evExcl.delete(id); else evExcl.add(id); evNotifyIds = evNotifyIds.filter(x => !evExcl.has(String(x))); evForRender(); }
function evNotifySet(k) { evNotify = k; if(k === 'pick' && !evNotifyIds.length) evNotifyIds = evVisPeople().map(x => String(x.id)); evForRender(); }
function evNotifyToggle(id) { id = String(id); evNotifyIds = evNotifyIds.includes(id) ? evNotifyIds.filter(x => x !== id) : [...evNotifyIds, id]; evForRender(); }
// пуш «Новое событие» сразу при создании — тем, кто увидит, кроме меня (решение Натальи 13 декабря)
function calEvNewPush(ev) {
  try {
    if(typeof notifyUsers !== 'function') return;
    const sp = spaces.find(s => s.id === ev.space_id); if(!sp) return;
    const me = String(currentUser?.id || '');
    const ids = (Array.isArray(ev.visible_to) ? ev.visible_to.map(String) : calEvPeople(sp).map(pp => String(pp.id))).filter(id => id && id !== me);
    if(!ids.length) return;
    const [yy, mm, dd] = String(ev.event_date).split('-').map(Number);
    const when = dd + ' ' + CAL_MONTHS_GEN[mm - 1] + (ev.event_time ? ', ' + String(ev.event_time).slice(0, 5) : '');
    const url = location.origin + location.pathname + `?showEv=1&evId=${encodeURIComponent(ev.id)}&evDate=${ev.event_date}`;
    notifyUsers(ids, '🗓️ ' + t('Новое событие') + ' · ' + (sp.name || ''), `{{name}}: «${ev.title}» — ${when}`, me, calMyName(sp.id) || currentUser?.display_name || '', url);
  } catch(e) {}
}
// поля окна только для чтения (общее событие глазами участника)
function evSetReadOnly(ro, ev) {
  evRO = !!ro;
  ['ev-title','ev-date','ev-time','ev-repeat','ev-until','ev-note'].forEach(id => { const x = document.getElementById(id); if(x) x.disabled = ro; });
  const save = document.querySelector('#event-ov .btn-p');
  if(save) save.style.display = ro ? 'none' : '';
  const rem = document.getElementById('ev-rem-fld'); if(rem) rem.style.display = ro ? 'none' : '';
  const ro1 = document.getElementById('ev-ro-note'); if(ro1) ro1.style.display = ro ? 'block' : 'none';
  const hide = document.getElementById('ev-hide-btn');
  if(hide) hide.style.display = (ev && calEvIsShared(ev) && String(ev.created_by || '') !== String(currentUser?.id)) ? 'block' : 'none';
  { // 31 дек.: только чтение — заметка текстом, ссылки/почта/телефоны в ней кликабельны; при правке — обычное поле
    const ta = document.getElementById('ev-note'); let nv = document.getElementById('ev-note-ro');
    const txt = (ro && ev && ev.note) ? String(ev.note) : '';
    if(ta && txt && typeof window.mcLinkifyHtml === 'function') {
      if(!nv) { nv = document.createElement('div'); nv.id = 'ev-note-ro'; nv.setAttribute('dir', 'auto'); nv.setAttribute('style', 'background:var(--s2);border:1px solid var(--b1);border-radius:var(--rsm);padding:10px 12px;font-size:14px;color:var(--t1);line-height:1.45;white-space:pre-wrap;word-break:break-word;min-height:44px'); ta.after(nv); }
      nv.innerHTML = window.mcLinkifyHtml(esc(txt)); nv.style.display = ''; ta.style.display = 'none';
    } else { if(nv) nv.style.display = 'none'; if(ta) ta.style.display = ''; }
  }
}
// «Скрыть у меня»: событие пропадает из моего календаря и напоминаний, у остальных остаётся
async function evHideForMe() {
  const ev = calAllEvents.find(e => e.id === evEditId); if(!ev || !currentUser?.id) return;
  const hf = Array.isArray(ev.hidden_for) ? ev.hidden_for.slice() : [];
  if(!hf.includes(currentUser.id)) hf.push(currentUser.id);
  ev.hidden_for = hf;
  try { await local.put('events', ev); } catch(e) {}
  try {
    if(!navigator.onLine) throw new Error('offline');
    const { error } = await sb.from('events').update({ hidden_for: hf }).eq('id', ev.id);
    if(error) throw error;
  } catch(e) { try { await queueOp({ type: 'update_event', data: ev }); } catch(_) {} }
  closeEventModal();
  renderCalendar();
  toast('✓ ' + t('Скрыто у вас'));
}
// реальное время: новое, изменённое или удалённое событие появляется/пропадает само (11.1, 11.4)
let _calEvCh = null, _calEvT = null;
function calEvWatch() {
  if(_calEvCh || typeof sb === 'undefined' || !sb.channel || !currentUser?.id) return;
  try {
    _calEvCh = sb.channel('mc-cal-events-' + currentUser.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, () => {
        clearTimeout(_calEvT);
        _calEvT = setTimeout(async () => {
          const open = document.getElementById('cal-ov')?.classList.contains('on') || document.body.classList.contains('cal-on');
          if(!open) return;
          await calReloadEvents();
          renderCalendar();
        }, 400);
      })
      .subscribe(st => { if(st === 'CHANNEL_ERROR' || st === 'CLOSED') { try { sb.removeChannel(_calEvCh); } catch(e) {} _calEvCh = null; } });
  } catch(e) { _calEvCh = null; }
}
window.addEventListener('online', () => { if(document.getElementById('cal-ov')?.classList.contains('on')) { calEvWatch(); calRefreshData(); } });
// сеть: запрос с ограничением по времени (без сети в APK fetch может долго висеть или падать «Failed to fetch»)
async function calNet(q, ms) {
  if(!navigator.onLine) return null;
  try {
    const r = await Promise.race([q, new Promise(res => setTimeout(() => res({ data: null, error: { message: 'timeout' } }), ms || 7000))]);
    return r && !r.error && r.data ? r.data : null;
  } catch(e) { return null; }
}
// запомнить события на устройстве — чтобы календарь открывался без сети (11.2)
async function calCacheEvents(list) {
  try { for(const ev of list || []) await local.put('events', ev); } catch(e) {}
}
