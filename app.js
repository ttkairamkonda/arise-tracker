/* ARISE screens, saving, sign-in and AI. Game rules live in core.js. */
'use strict';
(() => {
const C = window.Core, I = window.ICONS, $ = q => document.querySelector(q);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || I.life}</svg>`;
const KEY = 'arise_v4', DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
const long = (k, o) => C.parse(k).toLocaleDateString('en-US', o || { weekday: 'long', month: 'long', day: 'numeric' });
const hrs = m => m >= 60 ? `${+(m / 60).toFixed(1)} h` : `${Math.round(m)} min`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const now = () => Date.now(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- state ---------- */
let today = C.key(new Date());
const planFile = window.ARISE_PLAN ? JSON.stringify(window.ARISE_PLAN) : '';
const OLD_REWARDS = { E: 'Favorite meal', D: 'A trip, solo or with friends', C: 'The watch', B: 'Something you have wanted for months', A: 'The motorbike', S: 'The international trip' };
const load = key => {
  const raw = store.get(key); let s = null;
  if (raw) { try { s = C.normalise(JSON.parse(raw)); } catch (e) { store.set(key + '_damaged', raw); } }
  if (!s && key === KEY) { try { const o = JSON.parse(store.get('arise_v3') || 'null'); if (o && (o.totalXP || (o.journal || []).length || (o.dailyQuests || []).length)) { s = C.migrate(o, today); s.profile.setup = true; } } catch (e) {} }
  s = s || C.fresh();
  if (s.profile.setup && !s.profile.ui) { s.rewards = Object.assign({}, OLD_REWARDS, s.rewards); s.profile.ui = 5; s.profile.tour = 'new'; }   // people from the first version keep their own rewards
  if (planFile && planFile !== s.plan.json) s.plan = { json: planFile, u: now() };
  return s;
};
let S = load(KEY);
const ui = { tab: 'today', day: today, jday: today, cal: '', week: null, find: '', coach: null, busy: false, err: '', review: '', open: {}, set: { step: 0, picks: [], min: 30, pace: 'normal', name: '' }, fr: { list: [], asks: [], err: '', at: 0 } };

let saveT;
const persist = () => { clearTimeout(saveT); if (!leaving && gateOpen() && !store.set(KEY, JSON.stringify(S))) toast('This browser refused to save. Export a backup.'); };
const touch = (...paths) => { paths.forEach(p => { const [a, b] = p.split('/'), r = b ? S[a][b] : S[a]; if (r) r.u = now(); Cloud.queue(p); }); Drive.queue(); Friends.queue(); clearTimeout(saveT); saveT = setTimeout(persist, 150); };
addEventListener('pagehide', persist);
addEventListener('storage', e => { if (e.key !== KEY || !e.newValue) return; try { S = C.merge(S, JSON.parse(e.newValue)); if (!typing() && !dlg.open) render(); } catch (x) {} });
document.addEventListener('visibilitychange', () => { if (document.hidden) { persist(); Cloud.flush(); Drive.now(); } else rollover(); });
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
const rollover = () => { const k = C.key(new Date()); if (k === today) return; if (ui.day === today) ui.day = k; if (ui.jday === today && !typing()) ui.jday = k; today = k; if (!typing()) render(); };
setInterval(rollover, 30000);

/* ---------- drawing: update what changed and keep the rest, so things can move smoothly ---------- */
const sync = (a, b) => {
  const keyed = {}; [...a.children].forEach(n => { if (n.dataset && n.dataset.k) keyed[n.dataset.k] = n; });
  let at = a.firstChild;
  [...b.childNodes].forEach(n => {
    const k = n.dataset && n.dataset.k; let m = k ? keyed[k] : at && !(at.dataset && at.dataset.k) && at.nodeName === n.nodeName ? at : null;
    if (m && m.nodeName !== n.nodeName) m = null;
    if (!m) { a.insertBefore(n, at); return; }
    if (m === at) at = at.nextSibling; else a.insertBefore(m, at);
    if (n.nodeType === 3) { if (m.nodeValue !== n.nodeValue) m.nodeValue = n.nodeValue; return; }
    if (n.nodeType !== 1) return;
    [...m.attributes].forEach(t => { if (!n.hasAttribute(t.name) && !(t.name === 'open' && m.nodeName === 'DETAILS')) m.removeAttribute(t.name); });
    [...n.attributes].forEach(t => { if (m.getAttribute(t.name) !== t.value) m.setAttribute(t.name, t.value); });
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(m.nodeName)) { if (m !== document.activeElement) { if (m.nodeName === 'SELECT') m.innerHTML = n.innerHTML; m.value = n.value; m.checked = n.checked; } } else sync(m, n);
  });
  while (at) { const x = at.nextSibling; at.remove(); at = x; }
};
const draw = (el, html) => { const t = document.createElement('div'); t.innerHTML = html; sync(el, t); };

let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); };
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
let spot = null;                                  // where the last tap was, so rewards fly from there
const fly = (text, big) => {
  if (calm || !spot) return; const { x, y } = spot, add = (cls, t) => { const n = document.createElement('i'); n.className = cls; n.textContent = t || ''; n.style.left = x + 'px'; n.style.top = y + 'px'; document.body.append(n); return n; };
  if (text) { const n = add('flyxp', text); n.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-130%) scale(1.15)', opacity: 1, offset: .25 }, { transform: 'translate(-50%,-330%) scale(1)', opacity: 0 }], { duration: 950, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => n.remove(); }
  const c = big ? 34 : 10; for (let i = 0; i < c; i++) { const n = add('spark'), a = i / c * 6.283 + Math.random() * .5, d = (big ? 150 : 46) * (.5 + Math.random() * .7); n.style.background = ['var(--glow)', 'var(--glow2)', 'var(--gold)'][i % 3]; n.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 }], { duration: big ? 1000 : 550, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => n.remove(); }
};

const change = (fn, ...days) => {
  const xp0 = C.totalXP(S), star0 = C.star(xp0), before = C.rankIdx(xp0), lvl = C.level(xp0).n, was = C.status(S, ui.day, today);
  const say = fn(), won = autoMs(days);
  days.filter(k => k && k <= today).forEach(k => { const d = S.days[k] = S.days[k] || { done: {} }; d.met = C.board(S, k).status; touch('days/' + k); });
  const fresh = C.earned(S, today).filter(id => !S.ach[id]); fresh.forEach(id => { S.ach[id] = { on: today }; touch('ach/' + id); });
  const xp = C.totalXP(S), r = C.rankIdx(xp), l = C.level(xp).n, cleared = was !== 'clear' && C.status(S, ui.day, today) === 'clear'; render();
  if (xp > xp0) { fly('+' + (xp - xp0), cleared); buzz(cleared ? [20, 40, 60] : 15); }
  if (r > before) return setTimeout(() => rankUp(r), 500);
  if (C.star(xp) > star0) return setTimeout(() => starUp(C.star(xp)), 500);
  if (won.length) return toast(`Goal step done: ${won[0]}`);
  if (cleared) return toast(`Day cleared, +${C.COIN.day} coins`);
  if (l > lvl) return toast(`Level ${l}`);
  if (fresh.length) return toast(C.ACH.find(a => a[0] === fresh[0])[1]);
  if (typeof say === 'string' && say) toast(say);
};
/* Goals tick themselves: anything the log now proves true is marked and paid once. */
const autoMs = days => {
  const out = []; for (let i = 0; i < 6; i++) { const l = C.reached(S, today); if (!l.length) break; l.forEach(({ g, id, text }) => { const m = S.goals[g].ms[id]; m.done = today; m.u = now(); const d = S.days[today] = S.days[today] || { done: {} }; d.done[`ms_${g}_${id}`] = { x: C.MILESTONE_XP, m: 0, ms: true, n: text, g, u: now() }; out.push(text); touch('goals/' + g, 'days/' + today); }); }
  if (out.length && days && !days.includes(today)) days.push(today); return out;
};
const clock = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
const qname = q => q.bed ? `In bed by ${clock(q.bed)}` : q.name;
const size = q => q.kind === 'time' ? `${q.min} min` : q.kind === 'num' ? `log ${C.unit(S, q.unit) || 'a number'}` : 'done or not';
const reward = i => S.rewards[C.RANKS[i].rank] || C.RANKS[i].reward;
const RC = ['#8d9bb8', '#3ddc97', '#5aa9ff', '#a98bff', '#ffc04d', '#ff6b6b'];
const rankUp = i => open(`<div class="mid"><p class="soft">Rank up</p><div class="bigrank" style="--c:${RC[i]}">${C.RANKS[i].rank}</div><h2>${esc(C.RANKS[i].title)}</h2><p class="prize">${ic('gift')} ${esc(reward(i))}</p><button class="btn go wide" data-a="close">Arise</button></div>`);

const starUp = n => open(`<div class="mid"><p class="soft">Beyond S</p><div class="bigrank" style="--c:var(--gold)">S${n}</div><h2>Star ${n}</h2><p class="soft">${Math.round(C.hours(S).reduce((t, h) => t + h.h, 0))} hours put into your own life. What comes next?</p><button class="btn go wide" data-a="prize" data-v="S${n}">Choose this star's reward</button></div>`);

/* ---------- sheets ---------- */
const dlg = $('#dlg');
let onSubmit = null, prevSubmit = null;
/* Sheets remember where they came from. The real page nodes are kept, so going back also keeps what was typed. */
let trail = [];
const title = () => (dlg.querySelector('h2') || {}).textContent || '';
const paint = () => { const b = dlg.querySelector(':scope > .bk'); if (b) b.hidden = !trail.length; };
const open = html => {
  const box = document.createElement('div'); box.innerHTML = html; const next = (box.querySelector('h2') || {}).textContent || '', at = trail.findIndex(x => x.title === next);
  if (dlg.open && at >= 0) trail.length = at; else if (dlg.open && title() !== next && !dlg.querySelector('[data-skip]')) trail.push({ title: title(), nodes: [...dlg.childNodes], submit: prevSubmit, top: dlg.scrollTop });
  prevSubmit = onSubmit; dlg.replaceChildren(); dlg.innerHTML = `<button class="bk" data-a="back" aria-label="Back">${ic('left')}</button><button class="x" data-a="close" aria-label="Close">×</button>${html}`; paint(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; arm();
};
const close = () => { trail = []; if (dlg.open) dlg.close(); };
const sheetBack = () => { const t = trail.pop(); if (!t) return close(); dlg.replaceChildren(...t.nodes); onSubmit = prevSubmit = t.submit; paint(); dlg.scrollTop = t.top; };
dlg.addEventListener('cancel', e => { if (trail.length) { e.preventDefault(); sheetBack(); } else trail = []; });
/* One idea of "back" for the arrow, the phone's back button and the swipe. */
const past = [];
const canBack = () => dlg.open || ((!S.profile.setup || ui.redo) && gateOpen() ? ui.set.step > 0 || !!ui.redo : past.length > 0);
const goBack = () => {
  if (dlg.open) return sheetBack();
  if (gateOpen() && (!S.profile.setup || ui.redo)) { ui.err = ''; if (ui.set.step) ui.set.step--; else ui.redo = false; return render(); }
  const t = past.pop(); if (t) { ui.tab = t.tab; ui.day = t.day; ui.jday = t.jday; render(); }
};
let armed = false; const arm = () => { if (!armed && canBack()) { armed = true; history.pushState({ arise: 1 }, ''); } };
addEventListener('popstate', () => { armed = false; if (canBack()) goBack(); setTimeout(arm, 0); });
const leaveTab = () => { past.push({ tab: ui.tab, day: ui.day, jday: ui.jday }); if (past.length > 20) past.shift(); };
dlg.addEventListener('click', e => { if (e.target === dlg) { const r = dlg.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) close(); } });
const form = (title, body, submit, extra, label) => { onSubmit = submit; open(`<form class="f" novalidate><h2>${title}</h2>${body}<p class="err" id="ferr"></p><div class="foot"><button class="btn go">${label || 'Save'}</button>${extra || ''}</div></form>`); };
dlg.addEventListener('submit', e => { e.preventDefault(); const bad = onSubmit && onSubmit(new FormData(e.target)); if (typeof bad === 'string') $('#ferr').textContent = bad; });
const sure = (msg, label, fn) => { onSubmit = () => { const sub = trail.length; if (sub) sheetBack(); else close(); fn(); }; open(`<form class="f"><h2>${esc(msg)}</h2><div class="foot"><button class="btn go">${label}</button><button type="button" class="btn" data-a="back">Cancel</button></div></form>`); };

/* ---------- frame ---------- */
const c = t => `style="--c:var(--${C.TRACKS[t] ? t : 'life'})"`;
const when = q => q.auto ? `${q.auto.n}× a week` : q.times ? `${q.times}× a week` : q.days.length === 7 ? 'every day' : q.days.join() === '0,1,2,3,4' ? 'weekdays' : q.days.map(d => DAYS[d]).join(', ');
const hasRun = () => !!(S.plan.json || S.marathon.start);
const tabs = () => [['today', 'Quests'], ['goals', 'Goals'], ['journal', 'Journal'], ...(Cloud.hosted ? [['friends', 'Friends']] : []), ['rewards', 'Rewards']];
const gateOpen = () => Cloud.gate === 'in';
let shown = '';
const render = () => {
  const inside = gateOpen() && S.profile.setup, view = !gateOpen() ? 'gate-' + Cloud.gate : !S.profile.setup || ui.redo ? 'setup' + ui.set.step : ui.tab;
  document.body.classList.toggle('out', !inside || !!ui.redo);
  if (inside && !ui.redo) {
    const xp = C.totalXP(S), l = C.level(xp), ri = C.rankIdx(xp), st = C.streak(S, today);
    draw($('#top'), `<button class="rank" data-a="tab" data-v="rewards" style="--c:${RC[ri]}" aria-label="Rank ${C.RANKS[ri].rank}, see rewards">${C.RANKS[ri].rank}${C.star(xp) ? `<sup>${C.star(xp)}</sup>` : ''}</button><div class="who"><div class="row between"><b>${esc(S.profile.name || 'Hunter')}</b><span class="soft num">Lv ${l.n}</span></div><div class="bar" role="img" aria-label="${l.into} of ${l.need} XP to level ${l.n + 1}"><i style="width:${l.into / l.need * 100}%"></i></div></div><button class="pill ${st.run ? 'hot' : ''}" data-a="streak" aria-label="${st.run} day streak">${ic('flame')}<b>${st.run}</b></button>${Drive.show() ? `<button class="icon ${Drive.busy ? 'busy' : 'warn'}" data-a="save" aria-label="Save to my Google Drive">${ic('up')}</button>` : ''}<button class="icon" data-a="settings" aria-label="Settings">${ic('gear')}${Cloud.waiting ? '<i class="dot"></i>' : ''}</button>`);
    const ts = tabs(), n = Math.max(0, ts.findIndex(t => t[0] === (ui.tab === 'marathon' ? 'goals' : ui.tab)));
    draw($('#nav'), `<div class="dock" style="--n:${ts.length};--i:${n}"><i class="glider"></i>${ts.map(([k, t]) => `<button data-a="tab" data-v="${k}" ${ui.tab === k || k === 'goals' && ui.tab === 'marathon' ? 'aria-current="page"' : ''}>${ic(k)}<span>${t}</span>${k === 'friends' && ui.fr.asks.length ? '<i class="dot"></i>' : ''}</button>`).join('')}</div>`);
  }
  const el = $('#view'), html = !gateOpen() ? G[Cloud.gate]() : view.startsWith('setup') ? setup() : V[ui.tab]();
  if (view !== shown) { el.innerHTML = html; shown = view; if (!calm) el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); scrollTo(0, 0); } else draw(el, html);
};

/* ---------- before you are in ---------- */
const G = {
  boot: () => '<div class="gatepage"><h1 class="logo">ARISE</h1><div class="spin" role="status" aria-label="Loading"></div></div>',
  landing: () => `<div class="gatepage"><h1 class="logo">ARISE</h1><p class="lead">Turn your goals into daily quests.</p>
    <div class="quest demo ${ui.demo ? 'done' : ''}" style="--c:var(--glow)"><button class="hit" data-a="demo" aria-pressed="${!!ui.demo}"><span class="orb">${ic(ui.demo ? 'check' : 'star')}</span><span class="t"><b>${ui.demo ? 'That is the whole idea' : 'Tap this quest'}</b><small>${ui.demo ? 'Small wins, every day' : '2 seconds'}</small></span><span class="xp">+10</span></button></div>
    <button class="btn go wide" data-a="signin" data-v="new" ${ui.wait ? 'disabled' : ''}>${ui.wait ? 'Opening Google' : 'Sign up with Google'}</button><button class="btn wide" data-a="signin" ${ui.wait ? 'disabled' : ''}>Sign in</button><p class="soft small">New here? Your request is approved by hand first.</p></div>`,
  drive: () => `<div class="gatepage"><div class="pulse">${ic('up')}</div><h1>Keep your progress</h1><p class="soft">Save it in your own Google Drive, in a private folder only this app can open. New phone or cleared browser? Sign in and it comes back.</p><button class="btn go wide" data-a="save" ${Drive.busy ? 'disabled' : ''}>${Drive.busy ? 'Connecting' : 'Connect my Google Drive'}</button><p class="soft small">Tick the Google Drive box when Google asks.</p><button class="link" data-a="skipdrive">Not now</button></div>`,
  request: () => `<form class="gatepage f" id="ask"><h1>Almost in</h1><p class="soft">${esc(Cloud.user && Cloud.user.email)} is new here. Say hello and you will be approved.</p><label for="q1">Your name</label><input id="q1" name="name" maxlength="60" required value="${esc(Cloud.user && Cloud.user.displayName)}"><label for="q2">How do we know each other, and what is your goal?</label><textarea id="q2" name="note" rows="3" maxlength="300"></textarea><p class="err" id="aerr"></p><button class="btn go wide">Send request</button><button type="button" class="link" data-a="signout">Use another account</button></form>`,
  pending: () => `<div class="gatepage"><div class="pulse">${ic('lock')}</div><h1>Request sent</h1><p class="soft">This opens by itself once you are approved. You can close it and come back.</p><button class="link" data-a="signout">Sign out</button></div>`,
  denied: () => `<div class="gatepage"><div class="pulse off">${ic('lock')}</div><h1>No access</h1><p class="soft">${esc(Cloud.user && Cloud.user.email)} is not approved for this app.</p>${S.profile.setup ? '<button class="btn" data-a="export">Download my data</button>' : ''}<button class="link" data-a="signout">Use another account</button></div>`,
  closed: () => `<div class="gatepage"><div class="pulse off">${ic('lock')}</div><h1>Not open yet</h1><p class="soft">The owner has not finished setting up invites. Try again later.</p><button class="link" data-a="signout">Sign out</button></div>`,
  offline: () => `<div class="gatepage"><h1>No connection</h1><p class="soft">Sign-in needs the internet.</p><button class="btn go" data-a="retry">Try again</button></div>`
};

/* ---------- personal setup ---------- */
const newPick = v => ({ track: v, option: v === 'marathon' && !S.plan.json ? 1 : 0, words: '', bed: v === 'sleep' ? '23:00' : '', start: v === 'marathon' ? S.marathon.start || C.add(C.monday(today), 7) : '' });
/* Start from what the person already has, so changing the plan is not starting over. */
const fromGoals = () => { const seen = {}; return C.live(S.goals).filter(g => !g.archived && C.INTERESTS.some(i => i.track === g.track) && !seen[g.track] && (seen[g.track] = 1)).slice(0, C.MAX_PICKS).map(g => { const p = newPick(g.track), m = g.metric || {}, end = Object.values(g.ms || {}).find(x => !x.r && !x.del && x.n === 99); if (m.goal && m.k !== 'week') p.goal = String(m.goal); if (m.now) p.now = String(m.now); if (m.by) p.by = m.by; if (m.k === 'last' && g.track === 'muscle' && m.what !== 'Body weight') { p.option = 1; p.lift = m.what; } if (end) p.words = end.text; const a = C.autos(S).find(q => q.goalId === g.id && q.auto); if (a) p.days = a.auto.n; const bed = C.live(S.quests).find(q => q.goalId === g.id && q.bed); if (bed) p.bed = bed.bed; return p; }); };
const picked = t => ui.set.picks.findIndex(p => p.track === t);
const baseState = () => { const s = C.normalise(JSON.parse(JSON.stringify(S))); if (!ui.redo || ui.set.replace) { s.goals = {}; s.quests = {}; } return s; };
const draft = () => { const u = ui.set, off = new Set(u.plan ? Object.values(u.plan.quests).filter(q => q.off).map(q => (u.plan.goals[q.goalId] || {}).track + q.name) : []), p = C.buildPlan(u.picks, u.min, u.pace, today, now(), u.units || S.profile.units, baseState()); Object.values(p.quests).forEach(q => { if (off.has(p.goals[q.goalId].track + q.name)) q.off = true; }); return p; };
const planState = () => { const s = baseState(), p = ui.set.plan; Object.assign(s.goals, p.goals); Object.values(p.quests).filter(q => !q.off).forEach(q => { s.quests[q.id] = q; }); if (p.start) s.marathon.start = p.start; s.profile.units = ui.set.units || S.profile.units; return C.normalise(s); };
const SU = () => ({ profile: { units: ui.set.units || S.profile.units } });
const STEADY = 'Steady is 1 to 2 lb (about half to 1 kg) a week.';
const wCheck = p => C.weightCheck(parseFloat(p.now), parseFloat(p.goal), C.unit(SU(), 'w'));
const want = (p, i) => {
  const it = C.INTERESTS.find(x => x.track === p.track), t = it ? p.track : 'life', o = it && it.options[p.option], ask = o ? o.ask : ['words', 'measure'], un = SU(), W = C.unit(un, 'w'), D = C.unit(un, 'd'), M = C.unit(un, 'c');
  const f = (k, lab, x) => `<label class="fl">${lab}<input id="w-${p.track}-${k}" data-w="${i}" data-f="${k}" value="${esc(p[k])}" ${x}></label>`, num = 'type="text" inputmode="decimal" maxlength="9"', unit = (u, a, b) => `<button type="button" class="mini" data-a="unit" data-v="${u}" aria-label="Switch to ${b}">${a}</button>`;
  const F = {
    days: () => { const main = o.q.find(q => q.main), n = +p.days || main.n; return `<div class="fl wide">Days a week<div class="chips seg">${(main.role === 'flex' ? [1, 2, 3, 4] : main.role === 'run' ? [2, 3, 4, 5] : [2, 3, 4, 5, 6]).map(x => `<button type="button" class="chip" data-a="pdays" data-v="${i}" data-n="${x}" aria-pressed="${n === x}">${x}</button>`).join('')}</div></div>`; },
    start: () => f('start', 'First week starts', `type="date" min="${C.monday(today)}"`), long: () => `<div class="fl wide">10 minutes daily, plus a long one each week?<div class="chips"><button type="button" class="chip" data-a="plong" data-v="${i}" data-n="yes" aria-pressed="${p.long !== 'no'}">Yes, 30 min</button><button type="button" class="chip" data-a="plong" data-v="${i}" data-n="no" aria-pressed="${p.long === 'no'}">Just daily</button></div></div>`,
    lift: () => f('lift', 'Which lift?', 'maxlength="30" placeholder="Bench press"'), now: () => f('now', `Now, ${W}`, num + ' placeholder="Optional"'), goal: () => f('goal', `Target, ${W}`, num + ' placeholder="Optional"'),
    dist: () => f('goal', `Run how far, ${D}?`, num + ` placeholder="${D === 'mi' ? '3.1' : '5'}"`), amount: () => f('goal', `How much, ${esc(M)}?`, num + ' placeholder="2,000"'), by: () => f('by', 'By when?', `type="date" min="${today}"`),
    hours: () => f('goal', 'Hours a night', num + ' placeholder="8"'), bed: () => f('bed', 'In bed by', 'type="time"'), words: () => f('words', p.track === 'money' ? 'For what?' : 'In your words', `maxlength="80" placeholder="${esc(it ? it.example : 'Learn chess')}"`),
    measure: () => `<div class="chips">${[['done', 'Done or not'], ['time', 'Time'], ['num', 'A number']].map(([v, l]) => `<button type="button" class="chip" data-a="measure" data-v="${i}" data-n="${v}" aria-pressed="${(p.measure || 'done') === v}">${l}</button>`).join('')}</div>${p.measure === 'num' ? f('unit', 'Counted in', 'maxlength="12" placeholder="pages"') : ''}`
  };
  return `<div class="want f" data-k="${p.track}" ${c(t)}><div class="row between"><h2>${ic(t)}${it ? it.title : 'My own'}</h2>${ask.includes('now') ? unit('w', W, W === 'lb' ? 'kg' : 'lb') : ask.includes('dist') ? unit('d', D, D === 'mi' ? 'km' : 'mi') : ''}</div>${it && it.options.length > 1 && (p.track !== 'marathon' || S.plan.json) ? `<div class="chips">${it.options.map((x, m) => `<button type="button" class="chip" data-a="which" data-v="${i}" data-n="${m}" aria-pressed="${p.option === m}">${esc(x.name)}</button>`).join('')}</div>` : ''}<div class="fields">${ask.map(k => F[k]()).join('')}</div>${p.track === 'weight' ? `<p class="soft small" id="warn-weight">${wCheck(p) || STEADY}</p>` : ''}</div>`;
};
const setup = () => {
  const u = ui.set, n = u.picks.length, chips = (name, list, val) => `<div class="chips">${list.map(([v, t]) => `<button type="button" class="chip" data-a="opt" data-v="${name}" data-n="${v}" aria-pressed="${String(val) === String(v)}">${t}</button>`).join('')}</div>`;
  const tile = (t, title) => `<button type="button" class="tile" ${c(t === 'own' ? 'life' : t)} data-a="pick" data-v="${t}" aria-pressed="${picked(t) >= 0}">${ic(t === 'own' ? 'life' : t)}<b>${title}</b></button>`;
  const body = [
    () => `<h1>What matters to you now?</h1><p class="soft">Pick what you want to push. The rest shows up as small side quests.</p><div class="tiles">${C.INTERESTS.map(i => tile(i.track, i.title)).join('')}${tile('own', 'My own')}</div>`,
    () => `<h1>Set your targets</h1><p class="soft">The app checks these for you. Leave blank what you do not know yet.</p><div class="wants">${u.picks.map((p, i) => want(p, i)).join('')}</div>`,
    () => `<h1>On a normal day</h1><h2>Free time for this</h2>${chips('min', [[15, '15 min'], [30, '30 min'], [60, '1 hour'], [90, '1.5 h'], [120, '2 h']], u.min)}<h2>Pace</h2>${chips('pace', [['easy', 'Gentle'], ['normal', 'Steady'], ['push', 'Push me']], u.pace)}${ui.redo ? '' : `<div class="f"><label for="nm">Your name</label><input id="nm" maxlength="30" autocomplete="given-name" value="${esc(u.name)}"></div>`}`,
    () => {
      const p = u.plan, all = Object.values(p.quests).filter(q => !q.parent), daily = all.filter(q => !q.auto && q.days.length === 7), some = all.filter(q => !daily.includes(q)), s = planState(), tr = q => p.goals[q.goalId].track, pk = q => u.picks[Object.keys(p.goals).indexOf(q.goalId)], isMain = q => q.kind === 'time' && !u.ai && pk(q), lim = q => q.auto && q.auto.role === 'strength' ? 6 : q.auto && q.auto.role === 'run' ? 5 : 7;
      return `<h1>Your week</h1>${p.full.length ? `<p class="tip">${p.full.map(d => DAYS[d]).join(', ')} ${p.full.length > 1 ? 'go' : 'goes'} over ${hrs(u.min)}. I kept the days you asked for. Lower a number below, or go back and allow more time.</p>` : ''}
      ${daily.length ? `<h2>Every day</h2><div class="chips">${daily.map(q => `<button type="button" class="chip hab" data-k="${esc(q.goalId + q.name)}" data-a="drop" data-v="${q.id}" aria-pressed="${!q.off}">${ic(q.off ? 'plus' : 'check')} ${esc(qname(q))}${q.kind === 'time' ? `, ${q.min} min` : ''}</button>`).join('')}</div>` : ''}
      ${some.length ? `<h2>Each week</h2><div class="list">${some.map(q => `<div class="prow ${q.off ? 'off' : ''}" ${c(tr(q))} data-k="${esc(q.goalId + q.name)}"><span class="orb">${ic(tr(q))}</span><span class="t"><b>${esc(qname(q))}</b><small>${q.kind === 'time' ? q.min + ' min' : when(q)}${q.auto && q.auto.role === 'strength' ? q.auto.n >= 4 ? ', upper and legs split' : ', full body' : ''}</small></span>${isMain(q) && !q.off ? `<span class="cnt"><button type="button" data-a="ndays" data-v="${q.id}" data-n="-1" aria-label="Fewer days">−</button><b>${C.perWeek(q)}×</b><button type="button" data-a="ndays" data-v="${q.id}" data-n="1" aria-label="More days" ${C.perWeek(q) >= lim(q) ? 'disabled' : ''}>+</button></span>` : `<button type="button" class="swb" data-a="drop" data-v="${q.id}" aria-pressed="${!q.off}" aria-label="${esc(qname(q))}"><span class="sw"></span></button>`}</div>`).join('')}</div>` : ''}
      <h2>${p.mon > today ? 'First week, from ' + long(p.mon, { month: 'long', day: 'numeric' }) : 'How it fits together'}</h2>${weekGrid(s, p.mon)}
      ${ui.redo ? `<div class="f"><label class="chk"><input type="checkbox" id="repl" ${u.replace ? 'checked' : ''}><span>Replace my current goals. They move to Archived, your XP stays.</span></label></div>` : ''}
      <button type="button" class="link" data-a="aiplan" ${ui.busy ? 'disabled' : ''}>${ic('life')} ${ui.busy ? 'Reading your goals' : 'Fit these closer to my words with AI'}</button>${ui.err ? `<p class="err">${esc(ui.err)}</p>` : ''}`;
    }
  ][u.step]();
  const ok = u.step === 0 ? n : u.step === 1 ? wordsOk() : u.step === 3 ? !ui.busy && (Object.values(u.plan.quests).some(q => !q.off && !q.parent) || Object.values(u.plan.goals).some(g => g.metric && g.metric.k === 'plan')) : true;
  return `<div class="setup"><div class="steps" role="img" aria-label="Step ${u.step + 1} of 4">${[0, 1, 2, 3].map(i => `<i class="${i <= u.step ? 'on' : ''}"></i>`).join('')}</div>${body}<div class="foot stick">${u.step || ui.redo ? `<button type="button" class="btn" data-a="back">Back</button>` : ''}<button type="button" class="btn go" id="next" data-a="next" ${ok ? '' : 'disabled'}>${u.step === 3 ? ui.redo ? 'Add these' : 'Begin' : u.step === 0 && n ? `Next, ${plural(n, 'goal')}` : 'Next'}</button></div></div>`;
};
const wordsOk = () => ui.set.picks.every(p => p.track === 'own' ? (p.words || '').trim() : p.track !== 'weight' || !wCheck(p));
const addQuest = (into, id, goalId, q) => { const base = { goalId, times: 0, floor: 5, from: today, u: now() }; into[id] = Object.assign({}, base, { id, kind: q.kind || 'time', name: q.name, min: q.min, effort: q.effort, days: q.days, times: q.times, floor: q.floor, floorName: q.floorName, phys: q.phys }); (q.inside || []).forEach((name, i) => { into[id + 'i' + i] = Object.assign({}, base, { id: id + 'i' + i, parent: id, kind: 'check', name, min: 0, effort: 'steady', days: q.days, floorName: '' }); }); };
const aiPlan = async () => {
  if (!AI.key()) return aikey(); const u = ui.set, gs = Object.values(u.plan.goals).filter(g => (!g.metric || ['week', 'count'].includes(g.metric.k)) && !Object.values(u.plan.quests).some(q => q.goalId === g.id && q.auto)); if (!gs.length) return toast('These goals already have exact targets.'); ui.busy = true; ui.err = ''; render();
  try {
    const raw = await AI.ask(`Make daily quests for one person's goals. Goals, in their words:\n${gs.map((g, i) => `${i}. ${g.name} (${C.TRACKS[g.track]}${g.why ? ', ' + g.why : ''})`).join('\n')}\nThey have ${u.min} minutes on a normal day for ALL goals together. Pace: ${u.pace}.\nRules: 1 or 2 quests per goal, spread over the week so no day is over the limit. Use measure "time" only for sessions (study, practice, workouts) of 10 to 60 minutes, and "done" for things that are simply finished, with minutes 0. A time session may list 2 to 4 concrete tasks to finish inside it. Give each quest a tiny version for bad days. No diets, calorie or weight targets, fasting, medical or investment advice. Plain words.\nReply with JSON only: {"goals":[{"i":0,"missions":[{"name":"","measure":"time|done","minutes":30,"inside":[""],"effort":"light|steady|hard","days":[0,2,4],"minimum":"","physical":false}]}]}\ndays: 0 is Monday.`, true);
    const tmp = C.fresh(); tmp.profile.capWeek = tmp.profile.capEnd = u.min; let n = 0;
    (Array.isArray(raw.goals) ? raw.goals : []).forEach(x => { const g = gs[x && x.i]; if (!g || tmp.goals[g.id]) return; const v = C.vet(x, tmp), qs = v.quests.filter(q => !q.skip); if (!qs.length) return; tmp.goals[g.id] = g; qs.forEach(q => { const id = C.uid() + n++; addQuest(tmp.quests, id, g.id, q); }); });
    if (!n) throw new Error('No usable ideas came back. Try again.');
    Object.values(u.plan.quests).filter(q => !tmp.goals[q.goalId]).forEach(q => { tmp.quests[q.id] = q; }); u.plan.quests = tmp.quests; u.ai = true; u.plan.full = [];
  } catch (e) { ui.err = e.message; }
  ui.busy = false; render();
};

/* ---------- a week, day by day ---------- */
const short = n => n.replace(/^Strength: /, '').replace(/^./, x => x.toUpperCase());
const weekGrid = (s, mon, mark) => {
  const qs = C.live(s.quests).filter(q => !q.parent && !q.archived && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del), trk = q => { const t = (s.goals[q.goalId] || {}).track; return C.TRACKS[t] ? t : 'life'; }, load = C.weekLoad(s, mon);
  return `<div class="wk">${DAYS.map((d, i) => { const k = C.add(mon, i), runs = C.sessionsOn(s, k).map(x => ({ t: 'marathon', n: x.name.replace('Easy run with strides', 'Easy run + strides'), m: x.min })), own = qs.filter(q => !q.times && C.on(s, q, k) && (q.kind === 'time' ? !(q.days.length === 7 && !q.auto && C.variant(s, q, k).min === q.min) : q.days.length < 7)).map(q => { const v = C.variant(s, q, k); return { t: trk(q), n: short(v.name === q.name ? qname(q) : v.name), m: q.kind === 'time' ? v.min : 0 }; }).sort((a, b) => b.m - a.m), l = [...runs, ...own];
    return `<div class="wd ${k === mark ? 'now' : ''}"><b>${d}</b><div>${l.map(x => `<span class="wi" ${c(x.t)}>${esc(x.n)}${x.m ? ` <small>${x.m}</small>` : ''}</span>`).join('') || '<span class="soft">Rest</span>'}</div><small class="num">${load[i] ? hrs(load[i]) : ''}</small></div>`; }).join('')}</div>`;
};
const dailyLine = s => C.live(s.quests).filter(q => !q.parent && !q.archived && !q.auto && !q.times && q.days.length === 7 && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del);
const weekSheet = mon => { const w = C.planWeek(S, mon), dl = dailyLine(S); open(`<h2 data-skip>${mon === C.monday(today) ? 'This week' : 'Week of ' + long(mon, { month: 'short', day: 'numeric' })}</h2><div class="row between"><button class="icon" data-a="weekview" data-v="${C.add(mon, -7)}" aria-label="Previous week">${ic('left')}</button><span class="soft">${C.inPlan(S, mon) ? `Marathon week ${w + 1} of 18` : long(mon, { month: 'short', day: 'numeric' }) + ' to ' + long(C.add(mon, 6), { month: 'short', day: 'numeric' })}</span><button class="icon" data-a="weekview" data-v="${C.add(mon, 7)}" aria-label="Next week">${ic('right')}</button></div>${weekGrid(S, mon, today)}${dl.length ? `<p class="soft small">Every day: ${esc(dl.map(q => qname(q).toLowerCase()).join(', '))}.</p>` : ''}${C.autos(S).some(q => q.auto) ? '<p class="soft small">Training days are placed around your runs, so they can move from week to week.</p>' : ''}`); };

/* ---------- quests ---------- */
const V = {};
const card = o => `<div class="quest ${o.done ? 'done' : ''} ${o.dim ? 'dim' : ''}" data-k="${esc(o.id)}" style="--c:var(--${o.track})"><button class="hit" data-a="${o.a}" data-v="${esc(o.v)}" ${o.off ? 'disabled' : ''} aria-pressed="${!!o.done}"><span class="orb">${ic(o.done ? 'check' : o.icon || o.track)}</span><span class="t"><b>${esc(o.name)}</b><small>${o.sub}</small></span><span class="xp">+${o.xp}</span></button>${o.side || ''}${o.more ? `<button class="icon" data-a="${o.more}" data-v="${esc(o.v)}" aria-label="${o.moreLabel || 'Options for ' + esc(o.name)}">${ic(o.moreIcon || 'more')}</button>` : ''}${o.under || ''}</div>`;
const qcard = (x, off) => {
  const q = x.q, t = (S.goals[q.goalId] || {}).track || 'life', d = x.done, nr = d && !off ? C.nextRound(S, q, ui.day) : null, run = timer && timer.q === q.id && ui.day === today, time = q.kind === 'time', val = d && d.v != null ? C.say(S, d.v, q.unit) : '';
  const inside = x.inside.length ? `<div class="inside">${x.inside.map(i => `<button class="sub ${i.done ? 'done' : ''}" data-k="${i.q.id}" data-a="tick" data-v="${i.q.id}" ${off ? 'disabled' : ''} aria-pressed="${!!i.done}"><i>${i.done ? ic('check') : ''}</i><span>${esc(i.q.name)}</span><b>+${C.questXP(i.q)}</b></button>`).join('')}</div>` : '';
  const pips = x.n != null ? `<span class="pips">${Array.from({ length: q.times }, (_, i) => `<i class="${i < x.n ? 'on' : ''}"></i>`).join('')}</span>` : '';
  return card({ id: q.id, v: q.id, a: q.kind === 'num' ? 'num' : run ? 'finish' : 'tick', more: 'qmore', track: C.TRACKS[t] ? t : 'life', name: x.v.name === q.name ? qname(q) : x.v.name, off, done: d, dim: x.optional, xp: d ? d.x : C.questXP(q, x.min),
    sub: d ? [val, time && d.m ? `${d.m} min` : '', d.l === 'min' ? 'Tiny version counts' : '', d.r ? plural(d.r, 'extra round') : ''].filter(Boolean).join(', ') || 'Done' : x.easy ? `<em>Easier today</em> ${time ? x.min + ' min' : esc(q.floorName)}` : x.optional ? 'Optional today' : q.kind === 'num' ? 'Tap to log' : pips + (time ? x.min + ' min' : esc((S.goals[q.goalId] || {}).name || '')),
    side: time && !d && !off && ui.day === today && !run && x.min >= 10 ? `<button class="icon" data-a="start" data-v="${q.id}" aria-label="Start a timer for ${esc(q.name)}">${ic('play')}</button>` : '',
    under: (run ? `<div class="run"><b class="num" id="clock">${ticking()}</b><span class="soft">of ${x.min} min</span><button class="chip" data-a="canceltimer">Cancel</button><button class="chip" data-a="finish" data-v="${q.id}" aria-pressed="true">Finish</button></div>` : '') + inside + (nr ? `<button class="again" data-a="again" data-v="${q.id}">${ic('again')}<span>${nr.wait ? `First, a little "${esc(qname(nr.wait))}"` : `Another ${nr.min} min`}</span>${nr.wait ? '' : `<b>+${nr.xp}</b>`}</button>` : '') });
};
/* one running timer, kept on this device so it survives closing the app */
let timer = (() => { try { const t = JSON.parse(store.get('arise_timer') || 'null'); return t && t.day === C.key(new Date()) && S.quests[t.q] && !S.quests[t.q].del ? t : null; } catch (e) { return null; } })();
const stopTimer = () => { timer = null; store.del('arise_timer'); };
const ticking = () => { const s = Math.max(0, Math.floor((now() - timer.at) / 1000)), h = Math.floor(s / 3600); return `${h ? h + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`; };
setInterval(() => { const el = timer && $('#clock'); if (el) el.textContent = ticking(); }, 1000);
const rcard = (x, off) => card({ id: x.r.key, v: x.r.key, a: 'run', track: 'marathon', icon: x.r.type === 'strength' ? 'fitness' : 'marathon', name: x.r.name, off, done: x.done, xp: x.done ? x.done.x : x.r.xp, sub: `${hrs(x.r.min)}${x.r.load === 'H' ? ', hard' : ''}` });
const ring = (b, st) => { const p = st === 'rest' && !b.got ? 1 : b.need ? Math.min(1, b.got / b.need) : b.got ? 1 : 0, L = 339.3, a = b.need ? b.target / b.need * 2 * Math.PI : 0; return `<div class="ring ${st}" role="img" aria-label="${b.got} of ${b.need} quests done"><svg viewBox="0 0 128 128"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--glow)"/><stop offset="1" stop-color="var(--glow2)"/></linearGradient></defs><circle cx="64" cy="64" r="54" class="trk"/><circle cx="64" cy="64" r="54" class="val" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - p)}"/>${b.need && st === 'open' && b.target < b.need ? `<circle cx="${64 + 54 * Math.sin(a)}" cy="${64 - 54 * Math.cos(a)}" r="4" class="goalpt"/>` : ''}</svg><div><b>${st === 'rest' && !b.got ? ic('sleep') : `${b.got}<span>/${b.need || b.got}</span>`}</b></div></div>`; };
V.today = () => {
  const k = ui.day, b = C.board(S, k), st = C.status(S, k, today), age = C.diff(k, today), off = age > C.EDIT_DAYS || age < 0, sk = C.streak(S, today), begun = C.allDates(S)[0];
  const one = ((S.journal[C.add(k, -1)] || {}).tomorrow || '').trim(), od = ((S.days[k] || {}).done || {}).one, on = od && !od.off, j = S.journal[k] || {}, side = age >= 0 && begun && k > begun ? C.side(S, k) : null;
  const tune = age === 0 ? C.tuning(S, today)[0] : null, left = b.target - b.got, first = C.allDates(S).length <= 1 && age === 0, easy = b.fixed.filter(x => x.easy).length;
  const line = (S.days[k] || {}).pause ? 'Paused' : st === 'clear' ? 'Day cleared' : st === 'rest' ? 'Rest day' : age < 0 ? 'Coming up' : age > 0 ? 'Not cleared' : `${left} more to clear`;
  const hint = first ? !b.got ? 'Done with one? Tap it.' : st !== 'clear' ? 'Fill the ring to the dot and today counts.' : !j.mood ? 'Last thing: how was today?' : '' : age === 0 && st === 'open' && easy ? `Missed a bit? No problem. ${easy > 1 ? 'Quests are' : 'One quest is'} smaller today.` : '';
  const isHab = x => x.q.kind !== 'time' && !x.q.times && x.q.days.length === 7, habits = b.fixed.filter(isHab), main = b.fixed.filter(x => !isHab(x)).sort((x, y) => (y.min || 0) - (x.min || 0));
  const strip = Array.from({ length: 7 }, (_, i) => C.add(today, i - 5)).map(d => { const s = d > today ? 'soon' : sk.saved.includes(d) ? 'saved' : begun && d >= begun || d === today ? C.status(S, d, today) : 'none'; return `<button class="d ${s}" data-a="goday" data-v="${d}" aria-pressed="${d === k}" aria-label="${long(d)}"><span>${d === today ? 'Today' : DAYS[C.dow(d)]}</span><i>${s === 'clear' ? ic('check') : s === 'saved' ? ic('shield') : +d.slice(8)}</i></button>`; }).join('');
  const resc = b.rescue, extra = (resc && !off ? card({ id: 'r' + resc.q.id, v: resc.q.id, a: 'rescue', track: (S.goals[resc.q.goalId] || {}).track || 'life', icon: 'sprout', name: resc.q.floorName || qname(resc.q), done: resc.done, xp: resc.done ? resc.done.x : 10, sub: `Second chance, ${resc.min} min` }) : '') + (side ? card({ id: 'side', v: 'side', a: 'side', track: side.track, name: side.name, off, done: side.done, xp: 10, sub: `${C.TRACKS[side.track]}, ${side.min} min`, more: side.done || off ? '' : 'swap', moreIcon: 'swap', moreLabel: 'Show another side quest' }) : '');
  return `<div class="split"><div class="col lead2"><div class="strip">${strip}</div><div class="hero">${ring(b, st)}<h1>${line}</h1>${hint ? `<p class="hint">${hint}</p>` : ''}</div>${Drive.offer()}${coachBanner()}</div><div class="col">
  ${one ? `<div class="list">${card({ id: 'one', v: 'one', a: 'one', track: 'gold', icon: 'star', name: one, off, done: on, xp: 20, sub: 'Your one thing' })}</div>` : ''}
  <div class="row between head"><h2>${age ? 'Quests' : 'Today\'s quests'}</h2><span class="row tight"><button class="icon" data-a="weekview" data-v="${C.monday(k)}" aria-label="See the week">${ic('cal')}</button><button class="icon" data-a="editq" aria-label="New quest">${ic('plus')}</button></span></div>
  <div class="list">${b.sessions.map(x => rcard(x, off)).join('')}${main.map(x => qcard(x, off)).join('') || (b.sessions.length ? '' : '<p class="soft">No training or sessions today.</p>')}</div>
  ${habits.length ? `<div class="head"><h2>Every day</h2></div><div class="habits">${habits.map(x => { const q = x.q, t = (S.goals[q.goalId] || {}).track; return `<button class="habit ${x.done ? 'done' : ''}" data-k="${q.id}" ${c(t)} data-a="${q.kind === 'num' ? 'num' : 'tick'}" data-v="${q.id}" ${off ? 'disabled' : ''} aria-pressed="${!!x.done}"><span class="orb">${ic(x.done ? 'check' : C.TRACKS[t] ? t : 'life')}</span><span>${esc(x.done && x.done.v != null ? C.say(S, x.done.v, q.unit) + ' ' + (q.sleep ? 'slept' : '') : x.easy ? q.floorName : qname(q))}</span></button>`; }).join('')}</div>` : ''}
  ${extra ? `<div class="head"><h2>Side quests</h2></div><div class="list">${extra}</div>` : ''}
  ${b.flex.length ? `<div class="head"><h2>Weekly gates</h2></div><div class="list">${b.flex.map(x => qcard(x, off)).join('')}</div>` : ''}
  ${tune ? `<div class="tip"><p>${tune.dir === 'down' ? `"${esc(tune.q.name)}" keeps slipping. Shrink it?` : tune.dir === 'love' ? `You keep doing extra "${esc(tune.q.name)}". Make it bigger?` : `"${esc(tune.q.name)}" is easy now. Level it up?`}</p><button class="chip" data-a="tune" data-v="${tune.q.id}" data-n="${tune.to}">${tune.to} min</button><button class="chip" data-a="tune" data-v="${tune.q.id}" data-n="0">Keep</button></div>` : ''}
  ${age >= 0 ? `<div class="head"><h2>How was ${age ? 'it' : 'today'}?</h2></div>${moods(j, k)}<button class="link" data-a="write" data-v="${k}">${C.wrote(j) ? 'Open journal' : 'Write a line'}</button>` : ''}</div></div>`;
};
const MOOD = [['💀', 'Defeated'], ['😤', 'Struggled'], ['😐', 'Average'], ['💪', 'Solid'], ['⚡', 'Powered up']];
const moods = (j, k) => `<div class="moods" role="group" aria-label="Mood">${MOOD.map(([e, t], i) => `<button type="button" data-a="mood" data-v="${k}" data-n="${i + 1}" aria-pressed="${+j.mood === i + 1}" aria-label="${t}" title="${t}">${e}</button>`).join('')}</div>`;

/* ---------- goals ---------- */
V.goals = () => {
  const gs = C.live(S.goals), on = gs.filter(g => !g.archived), off = gs.filter(g => g.archived), mon0 = C.monday(today), over = C.weekLoad(S, mon0).some((m, i) => m - C.sessionsOn(S, C.add(mon0, i)).reduce((t, x) => t + x.min, 0) > (i > 4 ? S.profile.capEnd : S.profile.capWeek));
  return `<div class="row between"><h1>Goals</h1><span class="row">${C.coach(S, today).length ? `<button class="icon" data-a="checkin" aria-label="Weekly check-in">${ic('coach')}</button>` : ''}<button class="icon" data-a="weekview" aria-label="See the week">${ic('cal')}</button><button class="btn go" data-a="addgoal">${ic('plus')} New</button></span></div>${over ? '<p class="tip">Your week holds more than the time you set. Trim a quest, or raise it in Settings.</p>' : ''}
  ${hasRun() && !on.some(g => g.metric && g.metric.k === 'plan') ? `<button class="banner" style="--c:var(--marathon)" data-a="tab" data-v="marathon"><span class="orb">${ic('marathon')}</span><span class="t"><b>Marathon plan</b><small>${S.marathon.start ? C.raceDate(S.marathon.start) >= today ? `${plural(C.diff(today, C.raceDate(S.marathon.start)), 'day')} to race day` : 'Finished' : 'Pick a start date'}</small></span>${ic('right')}</button>` : ''}
  <div class="list goals">${on.map(gcard).join('') || '<p class="soft">Start with one.</p>'}</div>${off.length ? `<details class="fold"><summary>Archived</summary>${off.map(g => `<div class="row between line"><span>${esc(g.name)}</span><button class="chip" data-a="archg" data-v="${g.id}">Bring back</button></div>`).join('')}</details>` : ''}`;
};
const spark = (vs, goal) => { const v = vs.slice(-14); if (v.length < 2) return ''; const all = v.map(x => x.v).concat(goal || []), lo = Math.min(...all), hi = Math.max(...all), y = n => hi === lo ? 20 : 36 - (n - lo) / (hi - lo) * 32, x = i => 4 + i / (v.length - 1) * 192; return `<svg class="trend" viewBox="0 0 200 40" preserveAspectRatio="none" role="img" aria-label="From ${v[0].v} to ${v[v.length - 1].v}">${goal ? `<line x1="0" x2="200" y1="${y(goal)}" y2="${y(goal)}"/>` : ''}<polyline points="${v.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/></svg>`; };
const kids = id => C.live(S.quests).filter(x => x.parent === id && !x.archived);
const gcard = g => {
  const ms = Object.entries(g.ms).filter(([, m]) => !m.del).sort((a, b) => (a[1].n || 0) - (b[1].n || 0)), qs = C.live(S.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent), op = !!ui.open[g.id], p = C.progress(S, g, today), m = g.metric, w = p.w, dn = ms.filter(([, x]) => x.done).length, by = m && m.by || g.due, left = by ? C.diff(today, by) : null, canLog = m && ['sum', 'last', 'best', 'avg'].includes(m.k), noTarget = !m || ['last', 'sum', 'best'].includes(m.k) && !m.goal || m.k === 'last' && !m.now;
  const plan = m && m.k === 'plan', step = ([id, x]) => x.r ? `<div class="ms ${x.done ? 'done' : ''}" data-k="${id}"><i>${x.done ? ic('check') : ''}</i><span>${esc(x.text)}</span></div>` : `<button class="ms own ${x.done ? 'done' : ''}" data-k="${id}" data-a="ms" data-v="${g.id}" data-n="${id}" aria-pressed="${!!x.done}"><i>${x.done ? ic('check') : ''}</i><span>${esc(x.text)}</span>${x.done ? '' : '<small>Tap when true</small>'}</button>`;
  return `<article class="goal ${op ? 'op' : ''}" data-k="${g.id}" ${c(g.track)}><button class="ghead" data-a="expand" data-v="${g.id}" aria-expanded="${op}"><span class="orb">${ic(g.track)}</span><span class="t"><b>${esc(g.name)}</b><small>${esc(p.text)}${left != null && left >= 0 ? `, ${plural(left, 'day')} left` : ''}</small><span class="bar"><i style="width:${(p.pct || 0) * 100}%"></i></span></span>${ic('down', 'chev')}</button>
  <div class="gbody"><div>${m && ['last', 'avg', 'best'].includes(m.k) ? spark(p.vs, m.goal) : ''}
  <div class="two7"><div><small>This week</small><b>${w.n}<span> of ${w.plan}</span></b></div><div><small>Last week</small><b>${p.prev.plan ? `${p.prev.n}<span> of ${p.prev.plan}</span>${p.prev.hit ? ic('check') : ''}` : '<span>Not started</span>'}</b></div></div>
  ${p.calm ? `<p class="soft small">Practice ${p.calm.practice} of 70, sleep ${p.calm.sleep} of 15, movement ${p.calm.move} of 15.</p>` : ''}
  <div class="row">${canLog ? `<button class="chip" data-a="logval" data-v="${g.id}">${ic('plus')} Log ${esc((m.what || 'progress').toLowerCase())}</button>` : ''}${plan ? `<button class="chip" data-a="tab" data-v="marathon">Open running plan</button>` : ''}<button class="chip" data-a="${plan ? 'msetup' : 'editg'}" data-v="${g.id}">${plan ? 'Dates and pace' : noTarget ? 'Set a target' : 'Change target'}</button></div>
  <h3>Steps, ${dn} of ${ms.length}</h3>${ms.map(step).join('')}${ms.some(([, x]) => x.r) ? '' : `<button class="link" data-a="automs" data-v="${g.id}">Add steps that check themselves</button>`}<button class="link" data-a="addms" data-v="${g.id}">Add my own step</button>
  ${plan && !qs.length ? `<button class="link bad" data-a="archg" data-v="${g.id}">Archive goal</button>` : `<h3>Quests</h3>${qs.map(q => `<button class="qline" data-k="${q.id}" data-a="editq" data-v="${q.id}"><span>${esc(qname(q))}</span><small>${q.kind === 'time' ? q.min + ' min, ' : ''}${when(q)}</small></button>${kids(q.id).map(x => `<button class="qline in" data-k="${x.id}" data-a="editq" data-v="${x.id}"><span>${esc(x.name)}</span></button>`).join('')}`).join('')}<button class="link" data-a="editq" data-g="${g.id}">Add quest</button>`}</div></div></article>`;
};

/* ---------- the weekly check-in ---------- */
const coachDue = () => S.profile.coached !== C.monday(today) && C.coach(S, today).length > 0;
const coachBanner = () => ui.day === today && coachDue() ? `<button class="banner" style="--c:var(--glow2)" data-a="checkin"><span class="orb">${ic('coach')}</span><span class="t"><b>Your weekly check-in</b><small>Last week is counted. See what changes.</small></span>${ic('right')}</button>` : '';
const actText = (a, q) => a.n ? `${q.auto.n} to ${a.n} days a week` : a.min ? `${q.min} to ${a.min} min` : a.days ? `${when(q)} to ${a.days.map(d => DAYS[d]).join(', ')}` : a.def ? `Set aside ${C.say(S, a.def, q.unit)} a week` : a.bed ? `Bedtime ${clock(a.bed)}` : '';
const checkin = () => {
  const l = C.coach(S, today), mon = C.monday(today), w = C.summary(S, C.add(mon, -7), C.add(mon, -1), today);
  form('Last week', `<div class="stats three"><div><b>${w.clear}</b><small>cleared</small></div><div><b>${w.done}</b><small>quests</small></div><div><b>${w.xp}</b><small>XP</small></div></div>${l.map((o, i) => `<div class="cline" ${c(o.g.track)}><span class="orb">${ic(o.g.track)}</span><div class="t"><b>${esc(o.g.name)}</b><small>${esc(o.line)}</small>${o.act ? `<label class="chk"><input type="checkbox" name="a" value="${i}" checked><span>${esc(actText(o.act, S.quests[o.act.q]))}</span></label>` : ''}</div></div>`).join('')}`, fd => {
    fd.getAll('a').forEach(i => { const a = l[i].act, q = S.quests[a.q]; ['min', 'days', 'def', 'bed'].forEach(k => { if (a[k] != null) q[k] = a[k]; }); if (a.n) q.auto = Object.assign({}, q.auto, { n: a.n }); if (a.min || a.days || a.n) q.tuned = today; touch('quests/' + a.q); });
    S.profile.coached = mon; touch('profile'); close(); render(); toast('This week is set');
  }, '', 'Start this week');
};

/* ---------- running plan ---------- */
V.marathon = () => {
  const m = S.marathon, p = C.planOf(S);
  if (!p) return `<h1>Run</h1><p class="soft">The plan is not on this device yet.</p><button class="btn go" data-a="import">Import plan file</button>`;
  if (!m.start) return `<div class="hero"><div class="pulse">${ic('marathon')}</div><h1>18 weeks to a marathon</h1><p class="soft">${p[m.unit].totals[0]} ${m.unit} in week 1. ${Math.max(...p[m.unit].totals.slice(0, 17))} at the peak.</p><button class="btn go" data-a="msetup">Pick a date</button></div>`;
  const cw = C.planWeek(S, today), w = ui.week == null ? Math.min(17, Math.max(0, cw)) : ui.week, all = C.planned(S), wk = all.filter(x => x.week === w).sort((a, b) => a.day - b.day), tot = p[m.unit].totals, max = Math.max(...tot), race = C.raceDate(m.start), left = C.diff(today, race), pc = p.paces[m.unit][m.goal];
  const ran = i => { const f = C.add(m.start, i * 7); return C.summary(S, f, C.add(f, 6), today).dist; }, miss = all.filter(x => x.date < today && C.diff(x.date, today) <= 14 && (!S.runs[x.key] || S.runs[x.key].del)).length;
  return `<button class="link" data-a="tab" data-v="goals">${ic('left')} Goals</button><div class="row between"><div><h1>${left > 0 ? plural(left, 'day') : left === 0 ? 'Race day' : 'Finished'}</h1><p class="soft">${left > 0 ? 'to race day, ' : ''}${long(race, { month: 'long', day: 'numeric', year: 'numeric' })}</p></div><button class="icon" data-a="msetup" aria-label="Change dates or pace">${ic('gear')}</button></div>
  <div class="weeks">${tot.map((t, i) => `<button data-a="week" data-v="${i}" aria-pressed="${i === w}" aria-label="Week ${i + 1}, ${t} ${m.unit} planned, ${ran(i).toFixed(1)} run"><span style="height:${t / max * 100}%"><i style="height:${Math.min(100, ran(i) / t * 100)}%"></i></span></button>`).join('')}</div>
  ${miss >= 4 ? `<p class="tip">You missed ${miss} sessions in two weeks. Do not catch up, just start from this week. If you were ill or hurt, move the start date back.</p>` : ''}
  <div class="row between head"><h2>Week ${w + 1}, ${p.phases[w].toLowerCase()}</h2><span class="soft">${ran(w).toFixed(1)} of ${tot[w]} ${m.unit}</span></div><p class="soft">${esc(p.tips[w])}</p>
  <div class="list">${wk.map(x => { const r = S.runs[x.key] && !S.runs[x.key].del ? S.runs[x.key] : null; return card({ id: x.key, v: x.key, a: 'run', more: r || x.type === 'race' ? '' : 'move', track: 'marathon', icon: x.type === 'strength' ? 'fitness' : 'marathon', name: `${DAYS[x.day]}: ${x.name}`, done: r, off: x.date > today && !r, xp: r ? r.x : x.xp, sub: r ? `${r.dist ? `${r.dist} ${r.unit}, ` : ''}${hrs(r.min)}` : esc(x.detail) }); }).join('')}</div>
  ${C.ownStrength(S) ? '<p class="soft small">Strength comes from your own strength days, placed around these runs.</p>' : ''}<button class="link" data-a="run" data-v="">Log another run</button>
  <details class="fold"><summary>Paces for ${m.goal}</summary><div class="line row between"><span>Easy</span><b>${pc[0]} per ${m.unit}</b></div><div class="line row between"><span>Marathon</span><b>${pc[1]} per ${m.unit}</b></div><div class="line row between"><span>Interval</span><b>${pc[2]} per ${m.unit}</b></div><p class="soft small">Sharp or growing pain means stop. See a professional if it lasts.</p></details>`;
};

/* ---------- journal ---------- */
const PROMPTS = ['What went better than you expected?', 'Where did your attention go today?', 'What did you avoid, and why?', 'What would make tomorrow easier?', 'What did you learn today?', 'Who helped you, or who did you help?', 'What was in your control today?', 'What are you proud of that nobody saw?'];
const VIRTUES = { courage: 'did something hard', justice: 'was kind', wisdom: 'thought before acting', temperance: 'resisted an urge' };
const facts = k => [...C.runsOn(S, k).map(x => x.name || 'Run'), ...C.doneOn(S, k).filter(x => !x.log).map(x => x.n)].filter(Boolean);
const results = () => { const f = ui.find.trim().toLowerCase(); if (f.length < 2) return ''; const hit = Object.entries(S.journal).filter(([, j]) => !j.del && ['text', 'win', 'lesson', 'tomorrow'].some(x => (j[x] || '').toLowerCase().includes(f))).sort((a, b) => a[0] < b[0] ? 1 : -1); return hit.length ? hit.slice(0, 20).map(([k, j]) => `<button class="qline" data-a="write" data-v="${k}"><span>${long(k, { month: 'short', day: 'numeric', year: 'numeric' })}</span><small>${esc([j.text, j.win, j.lesson, j.tomorrow].filter(Boolean).join(' ').slice(0, 80))}</small></button>`).join('') : '<p class="soft">Nothing found.</p>'; };
const cal = () => { const [y, mo] = ui.cal.split('-').map(Number), first = C.key(new Date(y, mo - 1, 1, 12)), n = new Date(y, mo, 0).getDate(); return `<div class="row between"><button class="icon" data-a="cal" data-v="-1" aria-label="Previous month">${ic('left')}</button><b>${C.parse(first).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b><button class="icon" data-a="cal" data-v="1" aria-label="Next month">${ic('right')}</button></div><div class="cal">${DAYS.map(d => `<span>${d[0]}</span>`).join('')}${'<span></span>'.repeat(C.dow(first))}${Array.from({ length: n }, (_, i) => { const k = C.add(first, i), j = S.journal[k] || {}; return `<button data-a="write" data-v="${k}" class="${C.wrote(j) || j.old || j.mood ? 'w' : ''}" aria-pressed="${k === ui.jday}" aria-label="${long(k)}" ${k > today ? 'disabled' : ''}>${j.mood && !j.del ? MOOD[j.mood - 1][0] : i + 1}</button>`; }).join('')}</div>`; };
V.journal = () => {
  const k = ui.jday, j = S.journal[k] || { virtues: {} }, f = facts(k), prompt = PROMPTS[Math.abs(C.diff('2026-01-01', k)) % PROMPTS.length], back = [365, 90, 30].map(n => C.add(k, -n)).find(d => C.wrote(S.journal[d]));
  const chips = (name, list) => `<div class="chips">${list.map((t, i) => `<button type="button" class="chip" data-a="scale" data-v="${name}" data-n="${i + 1}" aria-pressed="${+(j[name] || 0) === i + 1}">${t}</button>`).join('')}</div>`, area = (id, lab, ph, rows) => `<label for="j-${id}">${lab}</label><textarea id="j-${id}" data-j="${id}" rows="${rows}" placeholder="${esc(ph)}">${esc(j[id])}</textarea>`;
  return `${k === today ? '' : `<button class="link" data-a="write" data-v="${today}">${ic('left')} Today</button>`}<div class="row between"><h1>${k === today ? 'Today' : long(k, { month: 'long', day: 'numeric' })}</h1><button class="icon" data-a="showcal" aria-label="Calendar and search" aria-expanded="${!!ui.cal}">${ic('cal')}</button></div>
  <div class="split jr ${ui.cal ? 'withcal' : ''}">${ui.cal ? `<div class="col calcol" data-k="cal"><div class="panel">${cal()}<div class="f"><label for="find">Search</label><input id="find" type="search" value="${esc(ui.find)}"></div><div id="found">${results()}</div></div></div>` : ''}<div class="col" data-k="page">${moods(j, k)}<div class="f page" data-k="p${k}"><label>Today I...</label><div class="chips">${Object.entries(VIRTUES).map(([id, t]) => `<button type="button" class="chip" data-a="virtue" data-v="${id}" aria-pressed="${!!j.virtues[id]}">${t}</button>`).join('')}</div>${area('text', prompt, 'Write anything', 6)}${area('tomorrow', 'One thing for tomorrow', 'It becomes tomorrow\'s top quest', 1)}
  <details class="fold"><summary>More</summary>${area('win', 'A win', 'Small counts', 1)}${area('lesson', 'Do differently', 'Be kind and specific', 1)}<label>Energy</label>${chips('energy', ['1', '2', '3', '4', '5'])}<label for="j-sleep">Hours slept</label><input id="j-sleep" data-j="sleep" type="number" inputmode="decimal" min="0" max="16" step="0.5" value="${esc(j.sleep || '')}"></details></div>
  <p class="soft small" id="jstate">${C.wrote(j) || j.mood ? 'Saved' : 'Saves as you type'}</p>${f.length ? `<p class="soft">Done: ${esc(f.join(', '))}</p>` : ''}
  ${back ? `<button class="tip" data-a="write" data-v="${back}">${plural(C.diff(back, k), 'day')} ago: "${esc((S.journal[back].text || S.journal[back].win || '').slice(0, 120))}"</button>` : ''}${C.wrote(j) || j.mood ? '<button class="link bad" data-a="jdel">Delete entry</button>' : ''}</div></div>`;
};

/* ---------- rewards ---------- */
V.rewards = () => {
  const xp = C.totalXP(S), ri = C.rankIdx(xp), nx = C.RANKS[ri + 1], star = C.star(xp), w = C.summary(S, C.monday(today), today, today), got = C.ACH.filter(a => S.ach[a[0]]).length, hs = C.hours(S), total = hs.reduce((t, h) => t + h.h, 0), co = C.coins(S, today), bought = C.live(S.buys).sort((a, b) => a.on < b.on ? 1 : -1);
  const from = nx ? C.RANKS[ri].xp : C.RANKS[5].xp + star * C.STAR_XP, to = nx ? nx.xp : from + C.STAR_XP, stars = nx ? [] : [star, star + 1].filter(Boolean);
  const rung = (key, label, text, on, col) => `<button class="rung ${on ? 'on' : ''}" data-a="prize" data-v="${key}" style="--c:${col}"><b>${label}</b><span>${esc(text)}</span>${ic(on ? 'gift' : 'lock')}</button>`;
  return `<div class="split"><div class="col"><div class="hero"><div class="bigrank" style="--c:${RC[ri]}">${C.RANKS[ri].rank}${star ? `<sup>${star}</sup>` : ''}</div><h1>${esc(C.RANKS[ri].title)}</h1><div class="bar"><i style="width:${(xp - from) / (to - from) * 100}%"></i></div><p class="soft">${(to - xp).toLocaleString()} XP to ${nx ? 'rank ' + nx.rank : 'star ' + (star + 1)}</p></div>
  <div class="row between"><h2>Reward shop</h2><span class="coins">${ic('coin')}<b class="num">${co.have}</b></span></div><p class="soft small">Clear a day ${C.COIN.day}, 5 days in a week ${C.COIN.week}, a goal step ${C.COIN.ms}, a level ${C.COIN.level}, a rank ${C.COIN.rank}.</p><div class="ladder">${shop().map(x => `<div class="rung ${co.have >= x.c ? 'on' : ''}" data-k="${x.id}" style="--c:var(--gold)"><button class="t" data-a="editshop" data-v="${x.id}"><b>${esc(x.n)}</b></button><button class="chip" data-a="buy" data-v="${x.id}" ${co.have >= x.c ? 'aria-pressed="true"' : 'disabled'}>${ic('coin')} ${x.c}</button></div>`).join('')}</div><button class="link" data-a="editshop">Add a reward</button>${bought.length ? `<details class="fold"><summary>Enjoyed so far, ${bought.length}</summary>${bought.slice(0, 20).map(b => `<div class="line row between"><span>${esc(b.n)}</span><small class="soft">${long(b.on, { month: 'short', day: 'numeric' })}</small></div>`).join('')}</details>` : ''}
  <h2>Rank rewards</h2><div class="ladder">${C.RANKS.map((r, i) => rung(i, r.rank, reward(i), i <= ri, RC[i])).join('')}${stars.map(n => rung('S' + n, 'S' + n, S.rewards['S' + n] || 'Choose a reward', n <= star, 'var(--gold)')).join('')}</div>${nx ? '<p class="soft small">After S come stars. They never run out.</p>' : ''}</div>
  <div class="col"><h2>${total < 1 ? 'Time invested' : `${Math.round(total)} hours invested`}</h2>${hs.length ? `<div class="mastery">${hs.map(h => `<div class="mrow" ${c(h.track)}><span class="orb">${ic(h.track)}</span><span class="t"><span class="row between"><b>${C.TRACKS[h.track] || 'Life'}</b><small>${h.name}</small></span><span class="bar"><i style="width:${h.pct * 100}%"></i></span><small>${h.h < 1 ? Math.round(h.h * 60) + ' min' : +h.h.toFixed(1) + ' h'}${h.next ? `, ${+h.left.toFixed(1)} h to ${h.next}` : ''}</small></span></div>`).join('')}</div>` : '<p class="soft">Your first quest starts the clock.</p>'}
  <h2>This week</h2><div class="stats"><div><b>${w.xp}</b><small>XP</small></div><div><b>${w.clear}</b><small>cleared</small></div><div><b>${w.done}</b><small>quests</small></div><div><b>${w.mood ? MOOD[Math.round(w.mood) - 1][0] : '?'}</b><small>mood</small></div></div>
  <button class="btn wide" data-a="askreview" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Reading your week' : 'Review my week with AI'}</button>${ui.err ? `<p class="err">${esc(ui.err)}</p>` : ''}${ui.review ? `<div class="tip pre">${esc(ui.review)}</div>` : ''}
  <h2>Badges, ${got} of ${C.ACH.length}</h2><div class="badges">${C.ACH.map(a => `<button class="badge ${S.ach[a[0]] ? 'on' : ''}" data-a="badge" data-v="${a[0]}">${ic(S.ach[a[0]] ? 'medal' : 'lock')}<span>${a[1]}</span></button>`).join('')}</div></div></div>`;
};

const shop = () => C.SHOP.map(([n, c], i) => S.shop['d' + i] || { id: 'd' + i, n, c }).concat(Object.values(S.shop).filter(x => x && x.id && !/^d[0-9]$/.test(x.id))).filter(x => !x.del).sort((a, b) => a.c - b.c);

/* ---------- friends ---------- */
V.friends = () => {
  const f = ui.fr, me = C.card(S, today), all = [Object.assign({ id: 'me' }, me), ...f.list.filter(x => x.level)].sort((a, b) => b.days - a.days || b.xp - a.xp), wait = f.list.filter(x => !x.level), sum = all.reduce((t, x) => t + Math.min(7, x.days || 0), 0);
  if (f.err) return `<div class="hero"><div class="pulse off">${ic('friends')}</div><h1>Not ready yet</h1><p class="soft">${f.err === 'rules' ? Cloud.role === 'member' ? 'The owner needs to update the app first.' : 'Your database needs the newest rules.' : 'Could not load friends. Check your connection.'}</p>${f.err === 'rules' && Cloud.role !== 'member' ? '<button class="btn go" data-a="rules">Update rules</button>' : '<button class="btn" data-a="refriend">Try again</button>'}</div>`;
  if (!S.profile.code) return `<div class="hero"><div class="pulse">${ic('friends')}</div><h1>Better together</h1><p class="soft">Friends see your name, rank, streak and days cleared. Never your goals, quests or journal.</p><button class="btn go" data-a="joinfriends" ${f.busy ? 'disabled' : ''}>${f.busy ? 'One moment' : 'Start'}</button></div>`;
  return `<div class="row between"><h1>Friends</h1><button class="btn go" data-a="addfriend">${ic('add')} Add</button></div>
  ${f.asks.map(a => `<div class="tip" data-k="a${esc(a.id)}"><p><b>${esc(a.name)}</b> wants to connect</p><button class="chip" data-a="accept" data-v="${esc(a.id)}" aria-pressed="true">Accept</button><button class="chip" data-a="refuse" data-v="${esc(a.id)}">No</button></div>`).join('')}
  ${all.length > 1 ? `<div class="team"><div class="row between"><b>Together this week</b><span class="num">${sum} of ${all.length * 7} days</span></div><div class="bar"><i style="width:${sum / all.length / 7 * 100}%"></i></div></div>` : ''}
  <div class="list grid2">${all.map(x => { const i = Math.min(5, Math.max(0, x.rank | 0)); return `<div class="friend ${x.id === 'me' ? 'me' : ''}" data-k="${esc(x.id)}"><span class="rank" style="--c:${RC[i]}">${C.RANKS[i].rank}${x.star ? `<sup>${+x.star}</sup>` : ''}</span><span class="t"><b>${x.id === 'me' ? 'You' : esc(x.name)}</b><small>Lv ${+x.level || 1}, ${+x.streak || 0} day streak</small><span class="pips">${Array.from({ length: 7 }, (_, n) => `<i class="${n < x.days ? 'on' : ''}"></i>`).join('')}</span></span>${x.id === 'me' ? '' : `<button class="icon" data-a="cheer" data-v="${esc(x.id)}" aria-label="Cheer for ${esc(x.name)}">👏</button><button class="icon" data-a="fmore" data-v="${esc(x.id)}" aria-label="Options">${ic('more')}</button>`}</div>`; }).join('')}</div>
  ${wait.length ? `<p class="soft">${plural(wait.length, 'request')} waiting for an answer.</p>` : ''}${all.length < 2 && !wait.length ? '<p class="soft">Send your link to one person. It is easier with company.</p>' : ''}`;
};

/* ---------- forms ---------- */
const uKey = t => { const u = S.profile.units; return t === u.w ? 'w' : t === u.d ? 'd' : t === u.c ? 'c' : t; };
const pnum = v => { v = parseFloat(String(v == null ? '' : v).replace(/[, ]/g, '')); return v > 0 && v < 1e9 ? v : null; };
const goalForm = id => {
  const g = id ? S.goals[id] : { name: '', track: 'research', why: '', due: '' }, m = g.metric || {}, k = m.k || 'week', opt = (v, t, on) => `<option value="${v}" ${on ? 'selected' : ''}>${t}</option>`;
  const kinds = [['week', 'Hours each week'], ['count', 'Times each week'], ['sum', 'A total that adds up, like money or pages'], ['last', 'A value that changes, like weight or a lift'], ['best', 'A best, like a longest run'], ['avg', 'Hours of sleep'], ['calm', 'A calm score']];
  form(id ? 'Edit goal' : 'New goal', `<label for="a1">What do you want?</label><input id="a1" name="name" maxlength="80" value="${esc(g.name)}"><div class="two"><div><label for="a2">Area</label><select id="a2" name="track">${Object.entries(C.TRACKS).map(([v, t]) => opt(v, t, v === g.track)).join('')}</select></div><div><label for="a4">By, optional</label><input id="a4" name="due" type="date" value="${esc(m.by || g.due)}"></div></div>
  <label for="a5">Measured by</label><select id="a5" name="k">${kinds.map(([v, t]) => opt(v, t, v === k)).join('')}</select>
  <div class="two"><div><label for="a6">Starting value</label><input id="a6" name="now" inputmode="decimal" placeholder="If it has one" value="${esc(m.now)}"></div><div><label for="a7">Target</label><input id="a7" name="goal" inputmode="decimal" placeholder="Optional" value="${esc(m.goal)}"></div></div><div class="two"><div><label for="a8">Unit</label><input id="a8" name="u" maxlength="12" value="${esc(m.k ? C.unit(S, m.u) : 'h')}"></div><div><label for="a9">Called</label><input id="a9" name="what" maxlength="30" value="${esc(m.what)}" placeholder="Body weight"></div></div>`, fd => {
    const name = fd.get('name').trim(); if (!name) return 'Give the goal a name.';
    const kind = fd.get('k'), ut = fd.get('u').trim(), M = { k: kind }, a = pnum(fd.get('now')), b = pnum(fd.get('goal')), what = fd.get('what').trim();
    if (kind === 'week') M.u = ut === 'min' ? 'min' : 'h'; else if (kind === 'avg') M.u = 'h'; else if (!['count', 'calm'].includes(kind)) M.u = uKey(ut);
    if (a) M.now = a; if (b || kind === 'avg') M.goal = b || 8; if (fd.get('due')) M.by = fd.get('due'); if (what) M.what = what;
    if (fd.get('track') === 'weight' && kind === 'last') { const bad = C.weightCheck(a, b, S.profile.units.w); if (bad) return bad; }
    const key = id || C.uid(), str = x => x ? ['k', 'u', 'now', 'goal'].map(f => x[f]).join('|') : '', changed = str(M) !== str(g.metric); S.goals[key] = Object.assign({ id: key, ms: {} }, S.goals[key], { name, track: fd.get('track'), due: fd.get('due'), metric: M }); if (changed) ladder(key); touch('goals/' + key); close(); change(() => {}, today);
  }, id ? `<button type="button" class="btn" data-a="archg" data-v="${id}">Archive</button><button type="button" class="link bad" data-a="delg" data-v="${id}">Delete</button>` : '');
};
/* New target, new steps. Steps already earned and steps you wrote stay. */
const ladder = id => { const g = S.goals[id]; Object.values(g.ms).forEach(m => { if (m.r && !m.done) { m.del = true; m.u = now(); } }); const have = new Set(Object.values(g.ms).filter(m => m.done).map(m => m.text)); C.ladder(S, g.metric).filter(x => !have.has(x.text)).forEach((x, n) => { g.ms[C.uid() + n] = Object.assign({ n: 10 + n, u: now() }, x); }); touch('goals/' + id); };
/* Log a number, for a quest or straight on a goal. */
const numSheet = o => {
  const u = C.unit(S, o.unit), st = o.unit === 'c' ? 10 : o.unit === 'h' || o.unit === 'd' ? 0.5 : 1;
  form(esc(o.title), `<label for="nv">${esc(o.what || 'How much?')}${u ? `, ${esc(u)}` : ''}</label><div class="stepper"><button type="button" class="btn" data-a="step" data-n="${-st}" aria-label="Less">−</button><input id="nv" name="v" inputmode="decimal" autocomplete="off" value="${esc(o.val == null ? '' : o.val)}"><button type="button" class="btn" data-a="step" data-n="${st}" aria-label="More">+</button></div>`, fd => { const v = pnum(fd.get('v')); if (!v || o.unit === 'h' && v > 16) return 'Enter a number.'; close(); o.save(Math.round(v * 100) / 100); }, o.extra || '', 'Log it');
};
const questForm = (id, gid) => {
  const gs = C.live(S.goals).filter(g => !g.archived); if (!gs.length) return goalForm();
  const q = id ? S.quests[id] : { name: '', goalId: gid || gs[0].id, kind: 'check', min: 25, effort: 'steady', days: [0, 1, 2, 3, 4], times: 0, floor: 5, floorName: '' }, ses = C.live(S.quests).filter(x => x.kind === 'time' && !x.parent && !x.archived && x.id !== id), hid = k => q.kind === k ? '' : 'hidden', sel = k => q.kind === k ? 'selected' : '';
  form(id ? 'Edit quest' : 'New quest', `<label for="b1">Quest</label><input id="b1" name="name" maxlength="80" value="${esc(q.name)}" placeholder="Something you can see is done"><label for="b2">Goal</label><select id="b2" name="goalId">${gs.map(g => `<option value="${g.id}" ${g.id === q.goalId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
  <label for="b7">Finished when</label><select id="b7" name="kind" data-kind="1"><option value="check" ${sel('check')}>It is done</option><option value="time" ${sel('time')}>Time is spent</option><option value="num" ${sel('num')}>A number is logged</option></select>
  <div class="two"><div data-for="time" ${hid('time')}><label for="b3">Minutes</label><input id="b3" name="min" type="number" inputmode="numeric" min="5" max="240" value="${q.min || 25}"></div><div data-for="num" ${hid('num')}><label for="b8">Unit</label><input id="b8" name="unit" maxlength="12" value="${esc(C.unit(S, q.unit))}" placeholder="pages"></div><div><label for="b4">Effort</label><select id="b4" name="effort">${Object.keys(C.EFFORT).map(e => `<option ${e === q.effort ? 'selected' : ''}>${e}</option>`).join('')}</select></div></div>
  ${q.bed ? `<label for="b9">Bedtime</label><input id="b9" name="bed" type="time" value="${esc(q.bed)}">` : ''}
  <div data-for="check" ${hid('check')}>${ses.length && !q.bed ? `<label for="b10">Happens inside a session?</label><select id="b10" name="parent"><option value="">No, on its own</option>${ses.map(x => `<option value="${x.id}" ${x.id === q.parent ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}</div>
  ${q.auto ? `<label for="b11">Days a week, placed around your training</label><input id="b11" name="auto" type="number" inputmode="numeric" min="1" max="${q.auto.role === 'strength' ? 6 : 7}" value="${q.auto.n}"><details class="fold"><summary>Pick fixed days instead</summary><label class="chk"><input type="checkbox" name="noauto"><span>Use the days below. They will not move around your runs.</span></label>` : ''}${q.long ? `<label class="chk"><input type="checkbox" name="long" checked><span>${esc(q.long.name)}, ${q.long.min} min, once a week</span></label>` : ''}
  <label>On these days</label><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" ${!q.times && q.days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>
  <label for="b5">Or, times a week on any day</label><input id="b5" name="times" type="number" inputmode="numeric" min="0" max="7" value="${q.times || ''}" placeholder="Empty = use the days above">${q.auto ? '</details>' : ''}
  <label for="b6">Tiny version for bad days</label><input id="b6" name="floorName" maxlength="80" value="${esc(q.floorName)}" placeholder="So small you cannot say no">
  <label class="chk"><input type="checkbox" name="phys" ${q.phys ? 'checked' : ''}><span>Tires the body</span></label>`, fd => {
    const name = fd.get('name').trim(), kind = fd.get('kind'), min = kind === 'time' ? Math.round(+fd.get('min')) : 0, parent = kind === 'check' && fd.get('parent') || '', times = parent ? 0 : Math.min(7, Math.max(0, Math.round(+fd.get('times') || 0))), days = times ? [] : fd.getAll('days').map(Number);
    if (!name) return 'Give the quest a name.'; if (kind === 'time' && !(min >= 5 && min <= 240)) return 'Minutes must be between 5 and 240.'; const auto = q.auto && !fd.get('noauto') ? Object.assign({}, q.auto, { n: Math.min(7, Math.max(1, Math.round(+fd.get('auto') || q.auto.n))) }) : null; if (!auto && !times && !days.length && !parent) return 'Pick at least one day, or a number of times a week.';
    const k = id || C.uid(), rec = { name, goalId: parent ? S.quests[parent].goalId : fd.get('goalId'), kind, min, effort: fd.get('effort'), times, days: parent ? S.quests[parent].days.slice() : days, parent, floorName: fd.get('floorName').trim(), phys: !!fd.get('phys') };
    if (q.auto) rec.auto = auto; if (q.long && !fd.get('long')) rec.long = null; if (kind === 'num') rec.unit = uKey((fd.get('unit') || '').trim()); if (fd.get('bed')) rec.bed = fd.get('bed');
    S.quests[k] = Object.assign({ id: k, from: today, floor: 5 }, S.quests[k], rec); touch('quests/' + k); close(); render();
    const over = C.typicalLoad(S).findIndex((m, i) => m > (i > 4 ? S.profile.capEnd : S.profile.capWeek)); if (kind === 'time' && over >= 0) toast(`${DAYS[over]} is now over the time you set.`);
  }, id ? `<button type="button" class="link bad" data-a="delq" data-v="${id}">Remove quest</button>` : '');
};
const runForm = key => {
  const x = key ? C.schedule(S).find(s => s.key === key) : null, old = key && S.runs[key] && !S.runs[key].del ? S.runs[key] : null, free = !x, m = S.marathon, strength = x && x.type === 'strength', r = old || { date: x && x.date && x.date <= today ? x.date : today, dist: x ? x.dist || '' : '', min: x ? x.min : '', rpe: '', note: '', unit: m.unit };
  form(x ? esc(x.name) : 'Log a run', `${x ? `<p class="soft">${esc(x.detail)}</p>` : ''}<label for="r1">Date</label><input id="r1" name="date" type="date" max="${today}" value="${r.date}"><div class="two">${strength ? '' : `<div><label for="r2">Distance (${r.unit})</label><input id="r2" name="dist" type="number" inputmode="decimal" step="0.01" min="0" value="${r.dist}"></div>`}<div><label for="r3">Minutes</label><input id="r3" name="min" type="number" inputmode="numeric" min="1" value="${r.min}"></div></div><label for="r4">How hard was it, 1 to 10? Optional</label><input id="r4" name="rpe" type="number" inputmode="numeric" min="1" max="10" value="${r.rpe || ''}"><label for="r5">Note, optional</label><input id="r5" name="note" maxlength="160" value="${esc(r.note)}">`, fd => {
    const date = fd.get('date'), min = Math.round(+fd.get('min')), dist = strength ? 0 : +fd.get('dist') || 0;
    if (!date || date > today) return 'Pick today or an earlier date.'; if (!(min > 0 && min < 1000)) return 'Enter how many minutes it took.'; if (free && !dist) return 'Enter the distance.';
    const share = x && x.dist ? Math.min(1, Math.max(.3, dist / x.dist)) : 1, xp = x ? Math.round(x.xp * share / 5) * 5 : Math.min(150, C.xpFor(min, 'steady')), id = key || C.uid();
    close(); change(() => { S.runs[id] = { date, min, dist, rpe: Math.min(10, Math.max(0, +fd.get('rpe') || 0)), note: fd.get('note').trim(), unit: r.unit, x: xp, type: x ? x.type : 'free', name: x ? x.name : `${dist} ${r.unit} run` }; touch('runs/' + id); return `${xp} XP`; }, date, x && x.date, old && old.date);
  }, old ? `<button type="button" class="link bad" data-a="delrun" data-v="${key}">Remove log</button>` : '', old ? 'Save' : 'Log it');
};
const marathonForm = () => {
  const m = S.marathon, next = m.start || C.add(C.monday(today), 7);
  form('Marathon dates and pace', `<label for="m0">I know my</label><select id="m0" name="mode"><option value="start">start date</option><option value="race">race date</option></select><label for="m1">Date</label><input id="m1" name="date" type="date" value="${next}"><p class="small soft" style="margin-top:6px">18 weeks, Monday to Sunday. Race day is the last Sunday.</p><div class="two"><div><label for="m2">Units</label><select id="m2" name="unit"><option value="mi" ${m.unit === 'mi' ? 'selected' : ''}>miles</option><option value="km" ${m.unit === 'km' ? 'selected' : ''}>km</option></select></div><div><label for="m3">Goal time</label><select id="m3" name="goal">${['4:30', '4:45', '5:00', '5:30', '6:00'].map(g => `<option ${g === m.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></div></div>`, fd => {
    const d = fd.get('date'); if (!d) return 'Pick a date.'; const start = fd.get('mode') === 'race' ? C.add(C.monday(d), -17 * 7) : C.monday(d);
    Object.assign(m, { start, unit: fd.get('unit'), goal: fd.get('goal') }); touch('marathon'); ui.week = null; close(); render(); toast(`Race day: ${long(C.raceDate(start), { month: 'long', day: 'numeric', year: 'numeric' })}`);
  }, m.start ? '<button type="button" class="link bad" data-a="mclear">Take plan off calendar</button>' : '');
};

/* ---------- AI coach ---------- */
const AI = {
  list: { gemini: { name: 'Google Gemini', link: 'https://aistudio.google.com/apikey', models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'] }, groq: { name: 'Groq', link: 'https://console.groq.com/keys', models: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'] } },
  get who() { const w = store.get('arise_ai'); return this.list[w] ? w : 'gemini'; },
  key(w) { return store.get('arise_key_' + (w || this.who)) || (w === 'groq' ? store.get('arise_groq_key') : '') || ''; },
  async ask(prompt, json) {
    const who = this.who, key = this.key(who); if (!key) throw new Error('Add a free AI key first.');
    const custom = (store.get('arise_model_' + who) || '').trim(), models = [...new Set([custom, ...this.list[who].models].filter(Boolean))]; let last = '';
    for (const model of models) {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 90000); let res, data;
      try {
        res = who === 'gemini'
          ? await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: json ? { responseMimeType: 'application/json' } : {} }) })
          : await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(Object.assign({ model, messages: [{ role: 'user', content: prompt }], max_completion_tokens: 4000 }, json ? { response_format: { type: 'json_object' } } : {})) });
        data = await res.json().catch(() => ({}));
      } catch (e) { throw new Error(e.name === 'AbortError' ? 'The coach took too long. Try again.' : 'Could not reach the coach. Check your connection.'); } finally { clearTimeout(t); }
      const msg = (data.error && data.error.message) || '';
      if (res.status === 401 || res.status === 403 || /api key not valid/i.test(msg)) throw new Error(`${this.list[who].name} did not accept that API key. Check it in Settings.`);
      if (!res.ok) { last = res.status === 429 ? 'Free limit reached for now. Wait a minute, or switch service in Settings.' : `${model}: ${msg || 'error ' + res.status}`; continue; }   // retired or busy model: try the next one
      const text = who === 'gemini' ? (((data.candidates || [])[0] || {}).content || { parts: [] }).parts.filter(p => !p.thought).map(p => p.text || '').join('') : (((data.choices || [])[0] || {}).message || {}).content || '';
      if (!text.trim()) { last = 'The coach sent an empty answer. Try again.'; continue; }
      if (!json) return text.trim();
      try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { last = 'The coach sent something unreadable. Try again.'; }
    }
    throw new Error(last || 'The coach is unavailable.');
  }
};
const context = () => {
  const load = C.typicalLoad(S), m = S.marathon, w = C.planWeek(S, today), two = C.summary(S, C.add(today, -14), C.add(today, -1), today);
  return `Free minutes: ${S.profile.capWeek} on weekdays, ${S.profile.capEnd} on weekend days.\nAlready planned minutes Mon to Sun: ${load.join(', ')}.\nLast 14 days: ${two.clear} days cleared, ${two.open} missed, ${two.done} missions done.\nActive missions:\n${C.live(S.quests).filter(q => !q.archived).map(q => { const r = q.times ? null : C.rate(S, q, today); return `- ${q.name}, ${q.parent ? 'task inside a session' : size(q)}, ${when(q)}${r && r.due ? `, done ${r.did} of ${r.due}` : ''}`; }).join('\n') || '- none'}\n${C.inPlan(S, today) ? `Marathon training week ${w + 1} of 18: ${C.schedule(S).filter(x => x.week === w || x.week === w + 1).map(x => `${DAYS[x.day]} ${x.name}`).join('; ')}.` : m.start > today ? `An 18 week beginner marathon plan starts ${m.start}.` : 'No running plan.'}`;
};
const coachPrompt = (goal, track, note) => `You plan realistic habits for one busy adult. Today is ${long(today)}.
${context()}

Goal: ${goal} (track: ${track}).
${note ? 'What they added: ' + note : ''}

Suggest 2 to 4 missions and 3 to 5 milestones for this goal.
Rules:
- Each mission is one concrete action with a visible finish. Not "work on thesis" but "write 150 words of the methods section".
- Fit inside the free minutes that remain. Prefer 15 to 45 minutes. Fewer, smaller missions beat ambitious ones.
- measure "time" is for sessions; it may list 2 to 4 tasks to finish inside. measure "done" is for things that are simply finished, with minutes 0.
- Use exact days for habits, or timesPerWeek for things that can float. Leave at least one day a week free of this goal.
- Give each a minimum version that takes 5 to 10 minutes on a bad day.
- If recent completion is low, start smaller than they ask for.
- No extra running and no hard leg work near long runs or speed sessions. No diets, calorie targets, fasting, or medical advice.
- Milestones are outcomes they can check off, in order, the first reachable within two weeks.
- Plain words. No hype.

Reply with JSON only:
{"missions":[{"name":"","measure":"time|done","inside":[""],"minutes":25,"effort":"light|steady|hard","days":[0,2,4],"timesPerWeek":0,"minimum":"","minimumMinutes":5,"physical":false,"why":""}],"milestones":[""]}
days: 0 is Monday, 6 is Sunday. Use an empty days list when timesPerWeek is set.`;
const coachForm = () => {
  const gs = C.live(S.goals).filter(g => !g.archived);
  form('AI Scout', `<p class="soft">Fits quests to your free time. It never sees your journal here.</p>${AI.key() ? '' : '<div class="note warn" style="margin-top:12px">Needs a free key. <button type="button" class="link" data-a="aikey">Add it</button></div>'}<label for="c1">For which goal?</label><select id="c1" name="g"><option value="">A new goal</option>${gs.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select><label for="c2">What do you want?</label><textarea id="c2" name="t" rows="3" maxlength="600" placeholder="For example: finish the related work section by the end of January"></textarea><label for="c3">Type</label><select id="c3" name="track">${Object.entries(C.TRACKS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>`, fd => {
    const g = S.goals[fd.get('g')], t = fd.get('t').trim(); if (!g && !t) return 'Describe the new goal.'; if (!AI.key()) return 'Add a free AI key first.';
    const track = g ? g.track : fd.get('track'); open('<h2 data-skip>Scouting quests</h2><p class="soft" style="margin-top:8px">This can take up to a minute.</p><div class="foot"><button class="btn" data-a="close">Cancel</button></div>');
    const job = ui.job = C.uid();
    AI.ask(coachPrompt(g ? g.name : t, C.TRACKS[track], g ? t : ''), true).then(raw => { if (ui.job !== job || !dlg.open) return; const v = C.vet(raw, S); if (!v.quests.length && !v.milestones.length) throw new Error('The coach had no usable suggestions. Add more detail and try again.'); ui.coach = Object.assign(v, { gid: g && g.id, name: t.slice(0, 80), track }); coachResult(); }).catch(e => { if (ui.job === job && dlg.open) open(`<h2>No plan this time</h2><p class="err" style="margin-top:8px">${esc(e.message)}</p><div class="foot"><button class="btn go" data-a="coach">Try again</button><button class="btn" data-a="close">Close</button></div>`); });
  }, '', 'Get suggestions');
};
const coachResult = () => {
  const v = ui.coach;
  form('Suggested plan', `<p class="soft">Keep what you would do on an average day.</p>${v.quests.map((q, i) => q.skip ? `<p class="small soft" style="margin-top:12px">${esc(q.name)}. ${esc(q.note)}</p>` : `<label class="chk"><input type="checkbox" name="q" value="${i}" checked><span><b>${esc(q.name)}</b><br><span class="small soft">${q.kind === 'check' ? '' : q.min + ' min, '}${when(q)}. ${esc(q.why)}${q.floorName ? ` Minimum: ${esc(q.floorName)}.` : ''} ${esc(q.note)}</span></span></label>`).join('')}${v.milestones.length ? `<h3 style="margin-top:20px">Milestones</h3>${v.milestones.map((m, i) => `<label class="chk"><input type="checkbox" name="m" value="${i}" checked><span>${esc(m)}</span></label>`).join('')}` : ''}`, fd => {
    let gid = v.gid; if (!gid) { gid = C.uid(); S.goals[gid] = { id: gid, name: v.name, track: v.track, why: '', due: '', ms: {} }; }
    fd.getAll('m').forEach((i, n) => { S.goals[gid].ms[C.uid() + n] = { text: v.milestones[i], n: Object.keys(S.goals[gid].ms).length, u: now() }; }); touch('goals/' + gid);
    fd.getAll('q').forEach(i => { const q = v.quests[i], id = C.uid() + i; addQuest(S.quests, id, gid, q); C.live(S.quests).filter(x => x.id === id || x.parent === id).forEach(x => touch('quests/' + x.id)); });
    ui.tab = 'goals'; render(); toast('Added to your goals');
  }, '', 'Add selected');
};
const review = async withText => {
  const mon = C.monday(today), from = C.dow(today) < 2 ? C.add(mon, -7) : mon, w = C.summary(S, from, today, today);
  ui.busy = true; ui.err = ui.review = ''; close(); render();
  let text = ''; if (withText) for (let k = from; k <= today; k = C.add(k, 1)) { const j = S.journal[k]; if (C.wrote(j)) text += `\n${long(k)}: ${[j.text, j.win && 'Win: ' + j.win, j.lesson && 'Change: ' + j.lesson].filter(Boolean).join(' ')}`; }
  try {
    ui.review = await AI.ask(`You are a calm, honest coach. Review this person's week from ${from} to ${today}.\n${context()}\nThis period: ${w.clear} days cleared, ${w.open} missed, ${w.done} missions, minutes by track ${JSON.stringify(w.min)}, distance ${w.dist.toFixed(1)} ${S.marathon.unit}, average mood ${w.mood ? w.mood.toFixed(1) : 'not logged'} of 5, sleep ${w.sleep ? w.sleep.toFixed(1) : 'not logged'} hours.\n${text ? 'Their journal:' + text.slice(0, 8000) : ''}\n\nWrite under 130 words, plain text, no markdown. Say what worked, name one honest pattern in the data, and give one small change for next week. If there is little data, say so and do not guess. Do not diagnose or give medical advice. If the journal shows serious distress, drop the review and gently encourage them to talk to someone they trust or a professional.`);
  } catch (e) { ui.err = e.message; }
  ui.busy = false; render();
};


/* ---------- sign-in, access and sync ---------- */
const Cloud = {
  hosted: /^https?:$/.test(location.protocol), gate: 'in', role: '', user: null, state: 'off', store: false, waiting: 0, people: {}, notify: '', dirty: new Set(), ready: false, offs: [],
  cfg: { apiKey: 'AIzaSyDzvQ0wLtKtRpuo52wAskXql6l2euhyOSY', authDomain: 'arise-458dd.firebaseapp.com', databaseURL: 'https://arise-458dd-default-rtdb.firebaseio.com/', projectId: 'arise-458dd', storageBucket: 'arise-458dd.firebasestorage.app', messagingSenderId: '127998350027', appId: '1:127998350027:web:408ec32bf4c655ab19014e' },
  start() {
    if (!this.hosted) return;                                        // your own copy on disk: no sign-in
    const known = store.get('arise_ok'), signed = store.get('arise_sync');
    this.gate = known && known === store.get('arise_uid') && S.profile.setup ? 'in' : signed ? 'boot' : 'landing';
    this.load().catch(() => { if (this.gate === 'boot') { this.gate = 'offline'; render(); } });
  },
  load() {
    return this.mods = this.mods || Promise.all(['app', 'auth', 'database'].map(m => import(`https://www.gstatic.com/firebasejs/10.12.0/firebase-${m}.js`))).then(([a, b, d]) => {
      const app = a.initializeApp(this.cfg); this.a = b; this.d = d; this.auth = b.getAuth(app); this.db = d.getDatabase(app);
      b.onAuthStateChanged(this.auth, u => { this.offs.forEach(f => f()); this.offs = []; this.ready = false; this.user = u; this.role = ''; if (u) this.enter(u); else if (this.gate !== 'landing') { this.gate = 'landing'; render(); } });
    }).catch(e => { this.mods = null; throw new Error('Could not load sign-in. Check your connection.'); });
  },
  at(p) { return this.d.ref(this.db, p); },
  async signIn() {
    if (ui.wait) return; ui.wait = true; render();
    try { await this.load(); await this.a.signInWithPopup(this.auth, new this.a.GoogleAuthProvider()); }
    catch (e) { toast({ 'auth/operation-not-allowed': 'Google sign-in is off in Firebase.', 'auth/configuration-not-found': 'Google sign-in is off in Firebase.', 'auth/unauthorized-domain': 'This web address is not allowed in Firebase.', 'auth/popup-closed-by-user': 'Sign-in cancelled.', 'auth/cancelled-popup-request': 'Sign-in cancelled.', 'auth/popup-blocked': 'Allow pop-ups for this site, then try again.' }[e.code] || e.message); }
    ui.wait = false; render();
  },
  async signOut() { persist(); await this.flush(); if (Drive.on() && Drive.live() && store.get('arise_unsaved')) await Drive.sync().catch(() => {}); Drive.forget(); Friends.last = ''; store.del('arise_sync'); store.del('arise_ok'); close(); if (this.auth) await this.a.signOut(this.auth); this.gate = 'landing'; ui.demo = false; render(); },
  /* Each account gets its own space in this browser. */
  swap(uid) {
    const last = store.get('arise_uid'); if (last === uid) return;
    if (last) { ['arise_drive', 'arise_unsaved', 'arise_saved'].forEach(store.del); Drive.forget(); if (store.get(KEY)) store.set(`${KEY}_${last}`, store.get(KEY)); store.del('arise_v3'); const mine = store.get(`${KEY}_${uid}`); if (mine) store.set(KEY, mine); else store.del(KEY); S = load(KEY); Object.assign(ui, { tab: 'today', open: {}, review: '', redo: false }); ui.set = { step: 0, picks: [], min: 30, pace: 'normal', name: '' }; ui.fr = { list: [], asks: [], err: '', at: 0 }; }
    store.set('arise_uid', uid);
  },
  async enter(u) {
    store.set('arise_sync', '1'); this.swap(u.uid); if (!ui.set.name) ui.set.name = (u.displayName || '').split(' ')[0];
    const read = async p => (await this.d.get(this.at(p))).val(), refused = e => /permission|denied/i.test((e && (e.code || '') + e.message) || '');
    try { this.people = (await read('access')) || {}; this.role = 'owner'; }
    catch (e) { if (!refused(e)) { if (this.gate !== 'in') { this.gate = 'offline'; render(); } return; } }
    if (this.role === 'owner') { this.watchPeople(); read('config/notify').then(v => { this.notify = v || ''; }).catch(() => {}); this.let(true); return; }
    this.offs.push(this.d.onValue(this.at('access/' + u.uid), s => {
      const r = s.val(); this.role = 'member';
      if (r && r.status === 'approved') { const fresh = this.gate === 'pending'; this.let(r.cloud === true); if (fresh) { toast('You are in'); } return; }
      store.del('arise_ok'); this.stopSync(); this.gate = !r ? 'request' : r.status === 'pending' ? 'pending' : 'denied'; close(); render();
    }, async () => {                                                  // invite rules are not published yet
      let mine = S.profile.setup; if (!mine) { try { mine = !!(await read('users/' + u.uid + '/profile')); } catch (e) {} }
      if (mine) { this.role = 'early'; this.let(true); } else { store.del('arise_ok'); this.gate = 'closed'; render(); }
    }));
  },
  let(cloud) { const isNew = this.role === 'member' && !cloud && !S.profile.setup && !this.skip && store.get('arise_drive') !== this.user.uid; this.gate = isNew ? 'drive' : cloud && !S.profile.setup ? 'boot' : 'in'; store.set('arise_ok', this.user.uid); this.store = cloud; Drive.init(); setTimeout(() => { Friends.load(); Friends.link(); }, 600); if (cloud && !this.ready) this.join(this.user); if (!cloud) { this.stopSync(); this.state = 'local'; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } render(); if (this.role === 'owner' && location.hash === '#people') { history.replaceState(null, '', location.pathname); close(); people(); } else tour(); },
  stopSync() { if (this.stop) { this.stop(); this.stop = null; } this.ready = false; this.store = false; this.dirty.clear(); },
  watchPeople() { this.offs.push(this.d.onValue(this.at('access'), s => { this.people = s.val() || {}; const n = Object.values(this.people).filter(p => p.status === 'pending').length; if (n > this.waiting) toast('Someone asked to join'); this.waiting = n; render(); if (dlg.open && $('#people')) people(); }, () => {})); },
  join(u) {
    if (this.stop) this.stop(); this.state = 'saving'; const ref = this.at('users/' + u.uid);
    this.stop = this.d.onValue(ref, async snap => {
      const first = !this.ready, remote = snap.val(); if (remote) S = load2(C.merge(S, remote)); if (this.gate === 'boot') this.gate = 'in'; persist(); this.ready = true;
      if (first) { try { await this.d.set(ref, JSON.parse(JSON.stringify(S))); this.state = 'on'; } catch (e) { this.state = 'error'; } } else if (!this.dirty.size) this.state = 'on';
      if (!typing() && !dlg.open) render();
    }, () => { this.state = 'error'; if (this.gate === 'boot') { this.gate = 'in'; render(); } });
    this.offs.push(() => this.stopSync());
  },
  queue(p) { if (!this.user || !this.store) return; this.dirty.add(p); this.state = 'saving'; clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 1200); },
  async flush() {
    if (!this.ready || !this.dirty.size) return; const ps = [...this.dirty], up = {}; this.dirty.clear();
    ps.forEach(p => { const [a, b] = p.split('/'), r = b ? S[a][b] : S[a]; if (r) up[p] = JSON.parse(JSON.stringify(r)); });
    try { await this.d.update(this.at('users/' + this.user.uid), up); if (!this.dirty.size) this.state = 'on'; } catch (e) { ps.forEach(p => this.dirty.add(p)); this.state = 'error'; }
  },
  pushAll() { C.SINGLES.forEach(k => this.queue(k)); C.MAPS.forEach(k => Object.keys(S[k]).forEach(id => this.queue(k + '/' + id))); },
  async ask(name, note) {
    const u = this.user; await this.d.set(this.at('access/' + u.uid), { email: u.email, name, note, at: now(), status: 'pending' });
    try { await this.post({ name, note }); } catch (e) {}   // the request is saved even if the email fails
  },
  async post(body) { const u = this.user; { const url = (await this.d.get(this.at('config/notify'))).val(); if (url && /^https:\/\/script\.google\.com\//.test(url)) await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign({ token: await u.getIdToken() }, body)) }); }
  }
};
const load2 = s => { if (s.profile.setup && !s.profile.ui) { s.rewards = Object.assign({}, OLD_REWARDS, s.rewards, { u: now() }); s.profile.ui = 5; s.profile.tour = 'new'; } return s; };

/* ---------- progress in the person's own Google Drive ----------
   It lives in a hidden app folder that only this app can open. Google gives a browser about an hour of access per tap,
   so everything is saved here at once and goes to Drive while access lasts, or on the next tap of the cloud. */
const Drive = {
  tok: '', exp: 0, busy: false, file: '',
  on() { return !!Cloud.user && !Cloud.store && store.get('arise_drive') === Cloud.user.uid; },
  live() { return !!this.tok && now() < this.exp; },
  show() { return Cloud.hosted && !!Cloud.user && !Cloud.store && Cloud.role === 'member' && (this.busy || !this.on() || !this.live() && !!store.get('arise_unsaved')); },
  offer() { return Cloud.role === 'member' && !Cloud.store && !this.on() ? `<button class="banner" style="--c:var(--gold)" data-a="save"><span class="orb">${ic('up')}</span><span class="t"><b>Keep your progress safe</b><small>Connect your Google Drive</small></span>${ic('right')}</button>` : ''; },
  init() { try { const t = JSON.parse(sessionStorage.getItem('arise_tok') || 'null'); if (t && t.uid === Cloud.user.uid && t.e > now()) { this.tok = t.t; this.exp = t.e; if (this.on()) this.sync().catch(() => {}); } } catch (e) {} },
  forget() { this.tok = ''; this.exp = 0; this.file = ''; clearTimeout(this.t); try { sessionStorage.removeItem('arise_tok'); } catch (e) {} },
  async connect() {
    if (this.busy) return; this.busy = true; render();
    try {
      if (!this.live()) await this.token();
      const had = S.profile.setup; await this.sync(); store.set('arise_drive', Cloud.user.uid);
      if (Cloud.gate === 'drive') Cloud.gate = 'in'; persist(); toast(!had && S.profile.setup ? 'Welcome back' : 'Saved to your Google Drive');
    } catch (e) { toast({ 'auth/popup-closed-by-user': 'Not connected.', 'auth/cancelled-popup-request': 'Not connected.', 'auth/popup-blocked': 'Allow pop-ups for this site, then try again.', 'auth/user-mismatch': 'Pick the same Google account.' }[e.code] || e.message); }
    this.busy = false; render();
  },
  async token() {
    const P = Cloud.a.GoogleAuthProvider, p = new P(); p.addScope('https://www.googleapis.com/auth/drive.appdata'); p.setCustomParameters({ login_hint: Cloud.user.email });
    const cr = P.credentialFromResult(await Cloud.a.reauthenticateWithPopup(Cloud.user, p)); if (!cr || !cr.accessToken) throw new Error('Google did not give access. Try again.');
    this.tok = cr.accessToken; this.exp = now() + 55 * 60000; try { sessionStorage.setItem('arise_tok', JSON.stringify({ uid: Cloud.user.uid, t: this.tok, e: this.exp })); } catch (e) {}
  },
  async erase() { clearTimeout(this.t); const l = await (await this.call('drive/v3/files?spaces=appDataFolder&pageSize=100&fields=files(id)')).json(); for (const f of l.files || []) await this.call('drive/v3/files/' + encodeURIComponent(f.id), { method: 'DELETE' }); this.forget(); },
  async call(url, opt) {
    const res = await fetch('https://www.googleapis.com/' + url, Object.assign({ signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined }, opt, { headers: Object.assign({ Authorization: 'Bearer ' + this.tok }, opt && opt.headers) })).catch(() => { throw new Error('Could not reach Google Drive. Your progress is still on this device.'); });
    if (res.ok) return res; const t = await res.text().catch(() => ''); if (res.status === 401) this.forget();
    if (/accessNotConfigured|SERVICE_DISABLED/.test(t)) throw new Error('Google Drive is not switched on for this app yet. Tell the owner.');
    if (res.status === 403 && /insufficient|SCOPE/i.test(t)) { this.forget(); throw new Error('Tick the Google Drive box when Google asks, then it works.'); }
    throw new Error('Google Drive did not save this time. Your progress is still on this device.');
  },
  /* Always reads first and merges, so a second device never overwrites the first. */
  async sync() {
    const uid = Cloud.user.uid, mark = store.get('arise_unsaved');
    if (!this.file) { const l = await (await this.call("drive/v3/files?spaces=appDataFolder&orderBy=createdTime&fields=files(id)&q=" + encodeURIComponent("name='arise.json'"))).json(); this.file = ((l.files || [])[0] || {}).id || ''; }
    if (this.file) { const there = await (await this.call(`drive/v3/files/${encodeURIComponent(this.file)}?alt=media`, { cache: 'no-store' })).json(); if (!Cloud.user || Cloud.user.uid !== uid) return; S = load2(C.merge(S, there)); }
    const body = JSON.stringify(S);
    if (this.file) await this.call(`upload/drive/v3/files/${encodeURIComponent(this.file)}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    else { const b = 'arise' + C.uid(); this.file = (await (await this.call('upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: `--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ name: 'arise.json', parents: ['appDataFolder'] })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` })).json()).id; }
    if (store.get('arise_unsaved') === mark) store.del('arise_unsaved'); store.set('arise_saved', String(now())); clearTimeout(saveT); if (gateOpen()) store.set(KEY, JSON.stringify(S)); if (!typing() && !dlg.open) render();
  },
  queue() { if (!Cloud.user || Cloud.store) return; store.set('arise_unsaved', String(now())); if (!this.on() || !this.live()) return; clearTimeout(this.t); this.t = setTimeout(() => this.sync().catch(() => render()), 4000); },
  now() { if (this.on() && this.live() && store.get('arise_unsaved')) { clearTimeout(this.t); this.sync().catch(() => {}); } }
};

/* ---------- friends: a small card each, readable only by people you accepted ---------- */
const Friends = {
  ok() { return Cloud.hosted && Cloud.user && gateOpen() && S.profile.setup && !!S.profile.code; }, me: () => Cloud.user.uid,
  get: async p => (await Cloud.d.get(Cloud.at(p))).val(), set: (p, v) => Cloud.d.set(Cloud.at(p), v),
  fail(e) { ui.fr.err = /permission|denied/i.test((e.code || '') + e.message) ? 'rules' : 'net'; ui.fr.busy = false; render(); },
  publish() { const id = JSON.stringify(C.card(S, today)); if (id === this.last) return Promise.resolve(); return this.set('profiles/' + this.me(), Object.assign(C.card(S, today), { code: S.profile.code })).then(() => { this.last = id; }); },
  queue() { if (!this.ok()) return; clearTimeout(this.t); this.t = setTimeout(() => { if (this.ok()) this.publish().catch(() => {}); }, 8000); },
  async start() {
    ui.fr.busy = true; ui.fr.err = ''; render(); const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8)), code = [...r].map(x => abc[x % 32]).join('');
    try { await this.set('codes/' + code, this.me()); S.profile.code = code; touch('profile'); await this.publish(); ui.fr.busy = false; await this.load(); this.link(); } catch (e) { this.fail(e); }
  },
  async load() {
    if (!this.ok()) return;
    try {
      await this.publish(); const [fr, asks, ch] = await Promise.all(['friends', 'asks', 'cheers'].map(p => this.get(p + '/' + this.me())));
      ui.fr.list = await Promise.all(Object.keys(fr || {}).map(id => this.get('profiles/' + id).then(v => Object.assign({}, v, { id })).catch(() => ({ id }))));
      ui.fr.asks = Object.entries(asks || {}).filter(([id]) => !(fr || {})[id]).map(([id, name]) => ({ id, name })); ui.fr.err = ''; ui.fr.at = now();
      const from = Object.keys(ch || {}); if (from.length) { const n = from.map(id => (ui.fr.list.find(x => x.id === id) || {}).name).filter(Boolean); if (n.length) { toast(`👏 ${n.join(', ')} cheered for you`); } from.forEach(id => this.set(`cheers/${this.me()}/${id}`, null).catch(() => {})); }
      if (!typing()) render();
    } catch (e) { this.fail(e); }
  },
  async add(code) {
    const id = await this.get('codes/' + code); if (!id) throw new Error('No one has that code.'); if (id === this.me()) throw new Error('That is your own code.');
    const known = await this.get('profiles/' + id).then(() => true).catch(() => false);
    await this.set(`friends/${this.me()}/${id}`, true); if (known) await this.set(`asks/${this.me()}/${id}`, null).catch(() => {}); else await this.set(`asks/${id}/${this.me()}`, (S.profile.name || 'Hunter').slice(0, 30));
    await this.load(); return known ? 'You are connected' : 'Request sent';
  },
  link() { const code = store.get('arise_add'); if (!code || !gateOpen() || !S.profile.setup) return; if (!S.profile.code) { ui.tab = 'friends'; return render(); } store.del('arise_add'); ui.tab = 'friends'; render(); friendForm(code); }
};
const friendUrl = () => `${location.origin}${location.pathname}#add=${S.profile.code}`;
const friendForm = code => form('Add a friend', `${code ? '' : `<p class="soft">Send them your link</p><div class="row"><button type="button" class="btn go" data-a="sharelink">${ic('share')} Share my link</button><b class="code">${esc(S.profile.code)}</b></div>`}<label for="fc">${code ? 'Connect with this code?' : 'Or type their code'}</label><input id="fc" name="c" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(code || '')}">`, fd => {
  const v = fd.get('c').trim().toUpperCase(); if (!/^[A-Z2-9]{8}$/.test(v)) return 'A code has 8 letters and numbers.'; const b = dlg.querySelector('.go:not([type])'); if (b) b.disabled = true;
  Friends.add(v).then(m => { close(); toast(m); }).catch(e => { const x = $('#ferr'); if (x) x.textContent = /permission/i.test(e.message) ? 'That did not work. The app may need an update from the owner.' : e.message; if (b) b.disabled = false; });
}, '', 'Connect');
const hashAdd = () => { const m = location.hash.match(/^#add=([A-Za-z2-9]{8})$/); if (m) { store.set('arise_add', m[1].toUpperCase()); history.replaceState(null, '', location.pathname); return true; } };
addEventListener('hashchange', () => { if (hashAdd()) Friends.link(); });

/* ---------- people: only the owner can open this, and the database checks it too ---------- */
const people = () => {
  const all = Object.entries(Cloud.people).filter(([id]) => id !== (Cloud.user || {}).uid).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)), of = s => all.filter(([, p]) => p.status === s), day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const row = ([id, p]) => `<div class="person"><div><b>${esc(p.name || p.email)}</b><small>${esc(p.email)}, ${day(p.at)}</small>${p.note ? `<p>${esc(p.note)}</p>` : ''}</div><div class="row">${p.status === 'approved' ? `<label class="chk"><input type="checkbox" data-cloud="${esc(id)}" ${p.cloud ? 'checked' : ''}><span>Automatic sync, uses your Firebase</span></label><a class="link" href="mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent('You are in: ARISE')}&body=${encodeURIComponent('Your access is ready: ' + location.origin + location.pathname)}">Email them</a><button class="link bad" data-a="deny" data-v="${esc(id)}">Remove access</button><button class="link bad" data-a="erase" data-v="${esc(id)}">Delete</button>` : `<button class="btn go" data-a="approve" data-v="${esc(id)}">Approve</button>${p.status === 'pending' ? `<button class="btn" data-a="deny" data-v="${esc(id)}">Decline</button>` : `<button class="link bad" data-a="erase" data-v="${esc(id)}">Delete</button>`}`}</div></div>`;
  open(`<div id="people"><h2>People</h2>${Cloud.notify ? '' : '<button class="banner" style="--c:var(--bad)" data-a="invites"><span class="t"><b>Email alerts are off</b><small>New requests only show here until you turn them on.</small></span></button>'}${all.length ? '' : `<p class="soft">Nobody has asked yet. Share this link:</p><p>${esc(location.origin + location.pathname)}</p>`}${of('pending').length ? `<h3>Waiting</h3>${of('pending').map(row).join('')}` : ''}${of('approved').length ? `<h3>Approved</h3>${of('approved').map(row).join('')}` : ''}${of('denied').length ? `<details class="fold"><summary>Declined</summary>${of('denied').map(row).join('')}</details>` : ''}<div class="foot"><button class="btn" data-a="invites">${Cloud.notify ? 'Email alert setup' : 'Turn on email alerts'}</button>${Cloud.notify ? '<button class="btn" data-a="testmail">Send me a test email</button>' : ''}<button class="btn" data-a="drivehelp">Google Drive saving</button><button class="btn" data-a="rules">Database rules</button></div></div>`);
};
const tour = () => { if (S.profile.tour === 'new' && gateOpen() && S.profile.setup && !dlg.open) { S.profile.tour = 'seen'; touch('profile', 'rewards'); help('new'); } };
const rulesSheet = () => open(`<h2>Database rules</h2><p class="soft">Paste these again whenever an update adds a feature, like Friends.</p><ol class="how"><li><button class="chip" data-a="copyrules">Copy my rules</button></li><li><a class="link" href="https://console.firebase.google.com/project/arise-458dd/database/arise-458dd-default-rtdb/rules" target="_blank" rel="noopener">Open Firebase rules</a>, replace everything, press Publish.</li><li>Reload this page.</li></ol>`);
const driveHelp = () => open(`<h2>Google Drive saving</h2><p class="soft">Do this once, so everyone can save in their own Drive. It is free and uses their storage, not yours.</p><ol class="how"><li><a class="link" href="https://console.cloud.google.com/apis/library/drive.googleapis.com?project=arise-458dd" target="_blank" rel="noopener">Open the Google Drive API</a> and press Enable.</li><li><a class="link" href="https://console.cloud.google.com/auth/audience?project=arise-458dd" target="_blank" rel="noopener">Open Audience</a>. If it says Testing, press Publish app.</li></ol>`);
let script = '';
const invites = () => {
  fetch('notify.gs').then(r => r.ok ? r.text() : '').then(t => { script = t; }).catch(() => {});
  const early = Cloud.role === 'early', proj = 'https://console.firebase.google.com/project/arise-458dd/database/arise-458dd-default-rtdb/rules';
  form(early ? 'Open it to others, safely' : 'Email alerts', early ? `<p class="soft">Do this once. After it, nobody gets in without your yes.</p><ol class="how"><li><button type="button" class="chip" data-a="copyrules">Copy my rules</button></li><li><a class="link" href="${proj}" target="_blank" rel="noopener">Open Firebase rules</a>, replace everything, press Publish.</li><li>Reload this page. You will see People in Settings.</li></ol>` : `<ol class="how"><li><button type="button" class="chip" data-a="copyscript">Copy the script</button></li><li><a class="link" href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">Open Google Apps Script</a>, replace everything, save.</li><li>Pick <b>testEmail</b> at the top, press <b>Run</b> and allow it. A test email should reach you.</li><li><b>Deploy</b>, New deployment, type <b>Web app</b>. Execute as <b>Me</b>, access <b>Anyone</b>. Copy the link it gives.</li></ol><label for="nu">Paste the link</label><input id="nu" name="url" type="url" value="${esc(Cloud.notify)}" placeholder="https://script.google.com/macros/s/">`, fd => {
    if (early) return location.reload(); const v = fd.get('url').trim(); if (v && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) return 'The link should start with https://script.google.com/macros/s/ and end with /exec';
    Cloud.d.set(Cloud.at('config/notify'), v || null).then(() => { Cloud.notify = v; people(); if (v) A.testmail(); else toast('Email alerts are off'); }).catch(() => toast('Could not save that.'));
  }, '', early ? 'I published them, reload' : 'Save');
};
const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok); } catch (e) { open(`<h2>Copy this</h2><div class="f"><textarea rows="12" readonly>${esc(t)}</textarea></div>`); } };

/* ---------- settings ---------- */
const settings = () => {
  const p = S.profile, m = Cloud.user, where = !Cloud.hosted ? 'Saved in this browser.' : Cloud.store ? { on: 'Synced to your private space.', saving: 'Saving.', error: 'Not syncing. Your data is still safe in this browser.' }[Cloud.state] || 'Connecting.' : Drive.on() ? `Saved to your Google Drive${store.get('arise_saved') ? ' ' + new Date(+store.get('arise_saved')).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}.${store.get('arise_unsaved') ? ' Newer changes are waiting: tap the cloud.' : ''}` : 'Saved only on this device so far.';
  form('Settings', `<div class="menu">${Cloud.role === 'owner' ? `<button type="button" data-a="people">${ic('people')}<span>People</span>${Cloud.waiting ? `<b class="count">${Cloud.waiting}</b>` : ic('right')}</button>` : ''}${Cloud.role === 'early' ? `<button type="button" data-a="invites">${ic('people')}<span>Let others join</span>${ic('right')}</button>` : ''}<button type="button" data-a="redo">${ic('life')}<span>Pick new goals</span>${ic('right')}</button><button type="button" data-a="help">${ic('help')}<span>How it works</span>${ic('right')}</button><button type="button" data-a="aikey">${ic('research')}<span>AI Scout key</span>${ic('right')}</button><button type="button" data-a="data">${ic('shield')}<span>My data</span>${ic('right')}</button></div>
  <label for="s1">Name</label><input id="s1" name="name" maxlength="30" value="${esc(p.name)}"><div class="two"><div><label for="s2">Weekday minutes</label><input id="s2" name="capWeek" type="number" inputmode="numeric" min="10" max="600" value="${p.capWeek}"></div><div><label for="s3">Weekend minutes</label><input id="s3" name="capEnd" type="number" inputmode="numeric" min="10" max="600" value="${p.capEnd}"></div></div><div class="two"><div><label for="s6">Weight in</label><select id="s6" name="w">${['lb', 'kg'].map(x => `<option ${x === p.units.w ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div><label for="s7">Distance in</label><select id="s7" name="d">${['mi', 'km'].map(x => `<option ${x === p.units.d ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div><label for="s8">Currency sign</label><input id="s8" name="cur" maxlength="3" value="${esc(p.units.c)}"><p class="soft small">${m ? esc(m.email) + '. ' : ''}${where}</p>`, fd => {
    const cw = +fd.get('capWeek'), ce = +fd.get('capEnd'); if (!(cw >= 10 && cw <= 600 && ce >= 10 && ce <= 600)) return 'Minutes must be between 10 and 600.';
    Object.assign(p, { name: fd.get('name').trim(), capWeek: cw, capEnd: ce, units: { w: fd.get('w'), d: fd.get('d'), c: fd.get('cur').trim() || '$' } }); touch('profile'); close(); render(); toast('Saved');
  }, m ? '<button type="button" class="link" data-a="signout">Sign out</button>' : '');
};
const aikey = () => { const w = AI.who; form('AI Scout key', `<p class="soft">Free. It stays in this browser and is never synced. The free tier may use what you send to improve Google's or Groq's products.</p><label for="s4">Service</label><select id="s4" name="who">${Object.entries(AI.list).map(([k, v]) => `<option value="${k}" ${k === w ? 'selected' : ''}>${v.name}, ${v.models[0]}</option>`).join('')}</select>${Object.entries(AI.list).map(([k, v]) => `<label for="k-${k}">${v.name} key, <a class="link" href="${v.link}" target="_blank" rel="noopener">get one</a></label><input id="k-${k}" name="key_${k}" type="password" autocomplete="off" value="${esc(AI.key(k))}">`).join('')}<details class="fold"><summary>Use another model</summary><label for="s5">Model ID</label><input id="s5" name="model" value="${esc(store.get('arise_model_' + w))}"></details>`, fd => { store.set('arise_ai', fd.get('who')); Object.keys(AI.list).forEach(k => { const v = fd.get('key_' + k).trim(); v ? store.set('arise_key_' + k, v) : store.del('arise_key_' + k); if (k === 'groq') store.del('arise_groq_key'); }); if (fd.get('who') === w) store.set('arise_model_' + w, fd.get('model').trim()); if (trail.length) sheetBack(); else close(); toast('Saved'); }); };
const dataSheet = () => open(`<h2>My data</h2><p>${!Cloud.hosted || !Cloud.store ? Drive.on() ? 'Your quests and journal are on this device and in a hidden folder of your own Google Drive. Only this app, signed in as you, can open it. If you remove ARISE from your Drive settings, Google deletes that folder.' : 'Your quests and journal live only in this browser for now. Clearing it erases them, so connect your Google Drive or keep a backup.' : 'Your quests and journal are in this browser and in a private space tied to your Google account. Other users cannot open it. The owner of the Firebase project could, technically.'}</p><p class="soft">The coach only gets quest names and numbers. Journal text is sent only when you tick the box.</p><div class="menu">${Cloud.role === 'member' && !Cloud.store ? `<button data-a="save"><span>${Drive.on() ? 'Save to Google Drive now' : 'Connect my Google Drive'}</span></button>` : ''}<button data-a="export"><span>Download backup</span></button><button data-a="import"><span>Restore backup or plan</span></button><button data-a="exportmd"><span>Download journal as text</span></button><button class="bad" data-a="reset"><span>Erase this device only</span></button>${Cloud.user && Cloud.role !== 'early' ? '<button class="bad" data-a="deleteme"><span>Delete my account</span></button>' : ''}</div>`);
const help = first => open(`<h2>${first === 'new' ? 'What is new' : 'How it works'}</h2><ul class="howto"><li>${ic('today')}<span><b>Tap a quest</b> when it is done.</span></li><li>${ic('target' in I ? 'target' : 'goals')}<span><b>Fill the ring to the dot.</b> That clears the day.</span></li><li>${ic('more')}<span><b>Bad day?</b> Open the dots and do the tiny version.</span></li><li>${ic('sprout')}<span><b>Missed one?</b> It comes back smaller, then grows with you.</span></li><li>${ic('again')}<span><b>In the mood?</b> Do another round for more XP.</span></li><li>${ic('coach')}<span><b>Goals tick themselves.</b> Every week the coach checks and adjusts your plan.</span></li><li>${ic('coin')}<span><b>Coins</b> buy treats you choose in Rewards.</span></li></ul><button class="btn go wide" data-a="back">Got it</button>`);

const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const importFile = () => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.js,application/json,text/javascript';
  i.onchange = async () => { try {
    const t = await i.files[0].text(); let o = null; try { o = JSON.parse(t); } catch (e) {}
    if (o && o.v === 4) { S = load2(C.merge(S, o)); Cloud.pushAll(); toast('Backup restored'); }
    else if (o && o.totalXP != null) { S = C.merge(S, C.migrate(o, today)); Cloud.pushAll(); toast('Old data brought in'); }
    else { S.plan = { json: JSON.stringify(C.parsePlanFile(t)), u: now() }; touch('plan'); toast('Plan ready'); }
    persist(); close(); render();
  } catch (e) { toast('That file is not an ARISE backup or plan.'); } };
  i.click();
};

/* ---------- actions ---------- */
const putDone = (id, rec) => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }, q = S.quests[id]; d.done[id] = Object.assign({ l: 'full', m: 0, n: ((v => v.name === q.name ? qname(q) : v.name)(C.variant(S, q, ui.day))), g: q.goalId, u: now() }, rec); };
const isOn = (id, k) => { const d = ((S.days[k || ui.day] || {}).done || {})[id]; return !!d && !d.off; };
const setDone = (id, level) => {
  const q = S.quests[id], undo = isOn(id) && !level;
  change(() => {
    if (undo) { const d = S.days[ui.day].done; d[id] = Object.assign({}, d[id], { off: true, u: now() }); return; }
    const min = C.minutes(S, q, ui.day), xp = C.questXP(q, min), m = q.kind !== 'time' ? 0 : level ? Math.min(q.floor || 5, min) : min;
    putDone(id, { x: level ? Math.max(5, Math.round(xp / 10) * 5) : xp, m, m0: m, l: level || 'full' });
  }, ui.day);
  if (!undo && !level && q.kind === 'time' && q.unit) askValue(id);
};
const askValue = id => { const q = S.quests[id], k = ui.day, d = S.days[k].done[id]; numSheet({ title: qname(q), what: q.what, unit: q.unit, val: d.v, save: v => change(() => { S.days[k].done[id].v = v; S.days[k].done[id].u = now(); }, k), extra: '<button type="button" class="link" data-a="close">Skip</button>' }); };
const logNum = id => {
  const q = S.quests[id], k = ui.day, on = isOn(id), g = S.goals[q.goalId] || {}, vs = C.values(S, g), last = vs.length ? vs[vs.length - 1].v : (g.metric || {}).now;
  numSheet({ title: qname(q), what: q.what, unit: q.unit, val: on ? S.days[k].done[id].v : q.def || (q.unit === 'w' || q.unit === 'h' ? last : ''), save: v => change(() => { putDone(id, { x: C.questXP(q), v }); if (q.sleep) { entry(k).sleep = v; touch('journal/' + k); } }, k), extra: on ? `<button type="button" class="link bad" data-a="tick" data-v="${id}">Remove</button>` : '' });
};
const finishTimer = v => {
  if (!timer) return; const q = S.quests[v], goal = C.minutes(S, q, today), min = Math.min(480, Math.round((now() - timer.at) / 60000)); if (min < 1) return toast('Give it at least a minute.');
  stopTimer(); ui.day = today; change(() => { putDone(v, { x: C.questXP(q, Math.min(min, goal * 1.5)), m: min, m0: goal, l: min < goal * 0.5 ? 'min' : 'full' }); return `${min} min logged`; }, today); if (q.unit) askValue(v);
};
const editShop = v => {
  const x = v ? shop().find(i => i.id === v) : { n: '', c: 100 };
  form(v ? 'Edit reward' : 'New reward', `<label for="h1">What is the treat?</label><input id="h1" name="n" maxlength="60" value="${esc(x.n)}"><label for="h2">Price in coins</label><input id="h2" name="c" type="number" inputmode="numeric" min="10" max="100000" value="${x.c}">`, fd => { const n = fd.get('n').trim(), c = Math.round(+fd.get('c')); if (!n) return 'Name the treat.'; if (!(c >= 10 && c <= 100000)) return 'Pick a price of 10 or more.'; const id = v || 's' + C.uid(); S.shop[id] = { id, n, c }; touch('shop/' + id); close(); render(); }, v ? `<button type="button" class="link bad" data-a="delshop" data-v="${v}">Remove</button>` : '');
};
const buy = v => { const x = shop().find(i => i.id === v); if (!x || C.coins(S, today).have < x.c) return; sure(`Treat yourself to "${x.n}" for ${x.c} coins?`, 'Yes, I earned it', () => { const id = C.uid(); S.buys[id] = { n: x.n, c: x.c, on: today }; touch('buys/' + id); render(); fly('', true); toast('Enjoy it. You earned it.'); }); };
const logVal = v => { const g = S.goals[v], m = g.metric, vs = C.values(S, g), last = vs.length ? vs[vs.length - 1].v : m.now; numSheet({ title: g.name, what: m.what, unit: m.u, val: m.k === 'last' || m.k === 'avg' ? last : '', save: x => change(() => { if (m.k === 'avg') { entry(today).sleep = x; touch('journal/' + today); return 'Logged'; } const d = S.days[today] = S.days[today] || { done: {} }; d.done['v_' + C.uid()] = { x: 0, m: 0, v: x, log: true, g: v, n: m.what || 'Logged', u: now() }; return 'Logged'; }, today) }); };
const tickTask = v => { close(); const q = S.quests[v], was = isOn(v); if (timer && timer.q === v) stopTimer(); setDone(v); if (q.parent && !was && !isOn(q.parent) && !ui.told) { ui.told = true; toast(`Counted. Tick "${(S.quests[q.parent] || {}).name}" when the session is over.`); } };

/* ---------- leaving: removes the person everywhere they were stored ---------- */
const wipeHere = uid => { clearTimeout(saveT); [KEY, `${KEY}_${uid}`, 'arise_v3', 'arise_uid', 'arise_ok', 'arise_sync', 'arise_drive', 'arise_unsaved', 'arise_saved', 'arise_timer', 'arise_key_gemini', 'arise_key_groq', 'arise_groq_key'].forEach(store.del); };
const deleteAccount = () => {
  const drive = Drive.on(), owner = Cloud.role === 'owner';
  form('Delete my account', `<p>This removes your quests, goals, journal, friends and progress ${drive ? 'from this device, your Google Drive folder and' : 'from this device and'} the ARISE database. It cannot be undone.</p><p class="soft">Other phones or computers keep their copy until you erase it there.${owner ? ' You own this app, so the list of people and your access stay.' : ' To come back later you would ask to join again.'}</p><button type="button" class="chip" data-a="export">Download a backup first</button><label for="dz">Type DELETE to confirm</label><input id="dz" name="z" autocomplete="off" autocapitalize="characters">`, fd => {
    if (fd.get('z').trim().toUpperCase() !== 'DELETE') return 'Type DELETE to confirm.'; const b = dlg.querySelector('.go'); b.disabled = true; b.textContent = 'Deleting';
    leave(drive).then(() => { S = C.fresh(); close(); toast('Everything is deleted.'); setTimeout(() => location.reload(), 1200); }).catch(e => { b.disabled = false; b.textContent = 'Delete everything'; const x = $('#ferr'); if (x) x.textContent = e.message; });
  }, '', 'Delete everything');
};
const leave = async drive => {
  const u = Cloud.user, D = Cloud.d, me = u.uid, gone = p => D.set(Cloud.at(p), null), soft = p => gone(p).catch(() => {});
  if (drive) { if (!Drive.live()) await Drive.token(); await Drive.erase(); }                       // Drive first: if the person cancels there, nothing else is touched
  const code = S.profile.code, synced = Cloud.store || Cloud.role !== 'member', no = () => { throw new Error('The database did not allow it. The owner needs to publish the newest rules.'); };
  const each = async p => Object.keys((await D.get(Cloud.at(`${p}/${me}`)).catch(() => ({ val: () => null }))).val() || {}), fr = await each('friends'), asks = await each('asks'), ch = await each('cheers');
  Cloud.stopSync(); Cloud.offs.forEach(f => f()); Cloud.offs = []; clearTimeout(Friends.t);
  if (synced) await gone('users/' + me).catch(no);
  await Promise.all([...fr.flatMap(f => [soft(`friends/${f}/${me}`), soft(`friends/${me}/${f}`), soft(`asks/${f}/${me}`)]), ...asks.map(f => soft(`asks/${me}/${f}`)), ...ch.map(f => soft(`cheers/${me}/${f}`)), soft('profiles/' + me), code ? soft('codes/' + code) : null]);
  if (Cloud.role !== 'owner') await gone('access/' + me).catch(no);
  leaving = true; wipeHere(me); if (Cloud.role !== 'owner') await u.delete().catch(() => {}); await Cloud.a.signOut(Cloud.auth).catch(() => {}); wipeHere(me);
};
let leaving = false;
const entry = k => { k = k || ui.jday; let j = S.journal[k]; if (!j || j.del) j = S.journal[k] = { virtues: {} }; return j; };
const freshSet = () => ({ step: 0, picks: [], min: Math.min(90, S.profile.capWeek || 30), pace: 'normal', name: S.profile.name || '' });
const mark = (key, rec) => change(() => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }, on = d.done[key] && !d.done[key].off; d.done[key] = Object.assign({ l: 'full', m: 0, u: now() }, rec, { off: !!on }); }, ui.day);
const A = {
  save: () => Drive.connect(), skipdrive: () => { Cloud.skip = true; Cloud.gate = 'in'; render(); }, rules: rulesSheet, drivehelp: driveHelp, aiplan: aiPlan,
  num: v => logNum(v), step: (v, b) => { const i = $('#nv'); i.value = Math.max(0, Math.round(((pnum(i.value) || 0) + +b.dataset.n) * 100) / 100); }, logval: v => logVal(v), checkin, finish: v => finishTimer(v), buy: v => buy(v), editshop: v => editShop(v), deleteme: deleteAccount,
  automs: v => { ladder(v); change(() => {}, today); }, measure: (v, b) => { ui.set.picks[+v].measure = b.dataset.n; render(); }, unit: v => { const u = ui.set.units = Object.assign({}, ui.set.units || S.profile.units), f = { lb: 'kg', kg: 'lb', mi: 'km', km: 'mi' }; u[v] = f[u[v]] || u[v]; render(); },
  start: v => { timer = { q: v, day: today, at: now() }; store.set('arise_timer', JSON.stringify(timer)); buzz(15); render(); }, canceltimer: () => { stopTimer(); render(); },
  delshop: v => { S.shop[v] = Object.assign({}, shop().find(i => i.id === v), { del: true }); touch('shop/' + v); close(); render(); },
  erase: v => { const n = (Cloud.people[v] || {}).name || 'this person'; sure(`Delete ${n}? Their access, friend card and anything synced to your Firebase are removed. Their own device and Google Drive are theirs to clear.`, 'Delete', () => { const g = q => Cloud.d.set(Cloud.at(q + v), null); Promise.all([g('users/'), g('profiles/')]).then(() => g('access/')).then(() => { toast('Deleted'); people(); }).catch(() => toast('Publish the newest database rules first.')); }); },
  testmail: () => Cloud.post({ test: true }).then(() => toast('Sent. Check your inbox and spam folder.')).catch(() => toast('Could not reach the script.')),
  again: v => { const q = S.quests[v], n = C.nextRound(S, q, ui.day); if (!n) return; if (n.wait) { const el = document.querySelector(`[data-k="${n.wait.id}"]`); if (el) { el.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); if (!calm) el.animate([{ transform: 'none' }, { transform: 'scale(1.04)' }, { transform: 'none' }], { duration: 500, delay: 250 }); } return toast('Balance first. The tiny version is enough.'); } change(() => { const d = S.days[ui.day].done[v]; Object.assign(d, { x: d.x + n.xp, m: d.m + n.min, r: n.n, u: now() }); return n.n === 1 ? 'One more done' : 'Great run. That is plenty for today.'; }, ui.day); },
  rescue: v => { const b = C.board(S, ui.day).rescue, q = S.quests[v]; mark(v, { x: 10, m: b ? b.min : 5, m0: b ? b.min : 5, l: 'min', n: q.name, g: q.goalId }); },
  side: () => { const s = C.side(S, ui.day); if (s) mark('side', { x: 10, m: s.min, n: s.name, t: s.track }); }, swap: () => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }; d.swap = (d.swap || 0) + 1; touch('days/' + ui.day); render(); },
  joinfriends: () => Friends.start(), refriend: () => { ui.fr.err = ''; render(); Friends.load(); }, addfriend: () => friendForm(), sharelink: () => { const url = friendUrl(); if (navigator.share) navigator.share({ title: 'ARISE', text: 'Do daily quests with me', url }).catch(() => {}); else copy(url, 'Link copied'); },
  accept: v => Friends.set(`friends/${Friends.me()}/${v}`, true).then(() => Friends.set(`asks/${Friends.me()}/${v}`, null)).then(() => Friends.load()).then(() => { fly('', true); toast('You are connected'); }).catch(e => Friends.fail(e)), refuse: v => Friends.set(`asks/${Friends.me()}/${v}`, null).then(() => Friends.load()).catch(e => Friends.fail(e)),
  cheer: v => { fly('👏'); buzz(15); Friends.set(`cheers/${v}/${Friends.me()}`, now() - 5000).then(() => toast('Cheer sent')).catch(() => toast('They need to accept you first.')); },
  fmore: v => { const f = ui.fr.list.find(x => x.id === v) || {}; sure(`Remove ${f.name || 'this friend'}? You will stop seeing each other.`, 'Remove', () => { Promise.all([Friends.set(`friends/${Friends.me()}/${v}`, null), Friends.set(`friends/${v}/${Friends.me()}`, null).catch(() => {})]).then(() => Friends.load()); }); },
  close, coach: coachForm, settings, aikey: () => aikey(), data: dataSheet, import: importFile, msetup: marathonForm, people, invites, help: () => help(),
  signin: () => Cloud.signIn(), signout: () => Cloud.signOut(), retry: () => location.reload(),
  demo: () => { ui.demo = !ui.demo; render(); if (ui.demo) { fly('+10', true); buzz(20); } },
  copyrules: () => copy(JSON.stringify(C.rules(Cloud.user.uid), null, 2), 'Rules copied'), copyscript: () => script ? copy(script, 'Script copied') : toast('Still loading. Try again.'),
  approve: v => Cloud.d.update(Cloud.at('access/' + v), { status: 'approved' }).then(() => toast('Approved')).catch(() => toast('Could not save that.')),
  deny: v => Cloud.d.update(Cloud.at('access/' + v), { status: 'denied', cloud: false }).then(() => toast('Access is off')).catch(() => toast('Could not save that.')),
  /* setup */
  pick: v => { const i = picked(v), p = ui.set.picks; if (i >= 0) p.splice(i, 1); else if (p.length < C.MAX_PICKS) { p.push(newPick(v)); buzz(10); } else return toast('Ten is the most at once'); render(); },
  pdays: (v, b) => { ui.set.picks[+v].days = +b.dataset.n; render(); }, plong: (v, b) => { ui.set.picks[+v].long = b.dataset.n; render(); }, weekview: v => weekSheet(v || C.monday(today)),
  ndays: (v, b) => { const u = ui.set, q = u.plan.quests[v], i = Object.keys(u.plan.goals).indexOf(q.goalId), n = C.perWeek(q) + +b.dataset.n; if (n < 1) { q.off = true; } else { u.picks[i].days = n; u.plan = draft(); } render(); },
  which: (v, b) => { ui.set.picks[+v].option = +b.dataset.n; render(); }, opt: (v, b) => { ui.set[v] = v === 'min' ? +b.dataset.n : b.dataset.n; render(); },
  drop: v => { const q = ui.set.plan.quests[v]; q.off = !q.off; Object.values(ui.set.plan.quests).forEach(x => { if (x.parent === v) x.off = q.off; }); render(); }, back: goBack, redo: () => { ui.set = freshSet(); ui.set.picks = fromGoals(); ui.set.replace = true; ui.redo = true; close(); render(); },
  next: () => {
    const u = ui.set; if (u.step === 2) { u.ai = false; u.plan = draft(); } ui.err = ''; if (u.step < 3) { u.step++; return render(); }
    const keep = Object.values(u.plan.quests).filter(q => !q.off); if (ui.redo && u.replace) { C.live(S.goals).filter(g => !g.archived).forEach(g => { g.archived = true; touch('goals/' + g.id); }); } if (u.plan.start && u.plan.start !== S.marathon.start) { S.marathon.start = u.plan.start; touch('marathon'); } keep.forEach(q => { delete q.off; S.quests[q.id] = q; touch('quests/' + q.id); }); Object.values(u.plan.goals).forEach(g => { if (keep.some(q => q.goalId === g.id) || g.metric && g.metric.k === 'plan') { S.goals[g.id] = g; touch('goals/' + g.id); } }); if (!ui.redo || u.replace) { C.firstDay(S, today); keep.filter(q => q.also).forEach(q => touch('quests/' + q.id)); }
    if (ui.redo) { Object.assign(S.profile, { units: u.units || S.profile.units, capWeek: u.replace ? u.min : Math.max(S.profile.capWeek, u.min), capEnd: Math.max(S.profile.capEnd, Math.round(u.min * 1.3 / 5) * 5), coached: C.monday(today) }); touch('profile'); ui.redo = false; ui.tab = 'goals'; toast('Your new week is ready'); } else { Object.assign(S.profile, { name: u.name.trim(), capWeek: u.min, capEnd: Math.round(u.min * 1.3 / 5) * 5, setup: true, ui: 5, units: u.units || S.profile.units, coached: C.monday(today) }); touch('profile'); ui.tab = 'today'; }
    persist(); render(); fly('', true); Drive.queue(); Friends.link();
  },
  /* main */
  tab: v => { const again = ui.tab === v; if (!again) leaveTab(); ui.tab = v; ui.err = ''; if (v === 'today') ui.day = today; if (v === 'journal') { ui.jday = today; ui.cal = innerWidth >= 900 ? today.slice(0, 7) : ''; } if (v === 'friends' && now() - ui.fr.at > 20000) Friends.load(); render(); if (again) scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); },
  goday: v => { ui.day = v; render(); }, tick: v => tickTask(v), floor: v => { close(); setDone(v, 'min'); },
  qmore: v => { const q = S.quests[v], d = ((S.days[ui.day] || {}).done || {})[v], done = d && !d.off, g = S.goals[q.goalId] || {}, r = q.times ? null : C.rate(S, q, today), off = C.diff(ui.day, today) > C.EDIT_DAYS || ui.day > today; const m = C.minutes(S, q, ui.day), vr = C.variant(S, q, ui.day); open(`<h2>${esc(vr.name === q.name ? qname(q) : vr.name)}</h2><p class="soft">${esc(g.name || '')}. ${q.kind !== 'time' ? '' : m < vr.min ? `${m} min today, normally ${vr.min}, ` : `${vr.min} min, `}${when(q)}${r && r.due > 2 ? `. Done ${r.did} of the last ${r.due}` : ''}.</p>${vr.tip ? `<p>${esc(vr.tip)}</p>` : ''}<div class="menu">${done || off || q.kind === 'num' || !q.floorName && q.min <= 5 ? '' : `<button data-a="floor" data-v="${v}">${ic('check')}<span>Do the tiny version<small>${esc(q.floorName || '5 minutes')}</small></span></button>`}<button data-a="editq" data-v="${v}">${ic('gear')}<span>Edit</span></button></div>`); },
  streak: () => { const s = C.streak(S, today), pd = (S.days[ui.day] || {}).pause; open(`<div class="mid"><div class="flame ${s.run ? 'hot' : ''}">${ic('flame')}</div><h2>${s.run} day streak</h2><p class="soft">Best: ${s.best}</p><div class="shields">${[0, 1].map(i => `<span class="${i < s.shields ? 'on' : ''}">${ic('shield')}</span>`).join('')}</div><p class="soft">Each shield saves one missed day. Earn one every 7 cleared days.</p><button class="btn wide" data-a="pause">${pd ? 'Resume this day' : 'Ill or traveling? Pause this day'}</button></div>`); },
  one: () => change(() => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }, on = d.done.one && !d.done.one.off; d.done.one = { x: 20, m: 0, l: 'full', n: (S.journal[C.add(ui.day, -1)] || {}).tomorrow || '', off: !!on, u: now() }; }, ui.day),
  pause: () => { close(); if (ui.day > today) return; change(() => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }; d.pause = !d.pause; return d.pause ? 'Paused. Streak is safe.' : 'Resumed'; }, ui.day); },
  tune: (v, b) => { const q = S.quests[v], n = +b.dataset.n; if (n) q.min = n; q.tuned = today; touch('quests/' + v); render(); toast(n ? `Now ${n} minutes` : 'Kept'); },
  addgoal: () => open(`<h2>New goal</h2><div class="menu"><button data-a="redo">${ic('life')}<span>Pick from ideas<small>Quests included</small></span></button><button data-a="coach">${ic('research')}<span>Plan it with AI Scout<small>Any goal, fits your week</small></span></button><button data-a="editg">${ic('plus')}<span>Write my own</span></button></div>`),
  expand: v => { ui.open[v] = !ui.open[v]; render(); }, editq: (v, b) => questForm(v, b.dataset.g), editg: v => goalForm(v),
  delq: v => { C.live(S.quests).filter(q => q.id === v || q.parent === v).forEach(q => { q.del = true; touch('quests/' + q.id); }); close(); render(); toast('Removed. Your XP stays.'); },
  archg: v => { S.goals[v].archived = !S.goals[v].archived; touch('goals/' + v); close(); render(); },
  delg: v => sure('Delete this goal and its quests? Your XP stays.', 'Delete', () => { close(); S.goals[v].del = true; touch('goals/' + v); C.live(S.quests).filter(q => q.goalId === v).forEach(q => { q.del = true; touch('quests/' + q.id); }); render(); }),
  addms: v => form('New milestone', '<label for="x1">What will be true when it is done?</label><input id="x1" name="t" maxlength="100">', fd => { const t = fd.get('t').trim(); if (!t) return 'Describe the milestone.'; const g = S.goals[v]; g.ms[C.uid()] = { text: t, n: Object.keys(g.ms).length, u: now() }; touch('goals/' + v); close(); render(); }),
  ms: (v, b) => { const id = b.dataset.n, m = S.goals[v].ms[id], key = `ms_${v}_${id}`, was = m.done; change(() => { const k = was || today, d = S.days[k] = S.days[k] || { done: {} }; m.done = was ? '' : today; m.u = now(); d.done[key] = { x: C.MILESTONE_XP, m: 0, ms: true, n: m.text, g: v, off: !!was, u: now() }; touch('goals/' + v); }, was || today); },
  week: v => { ui.week = +v; render(); }, run: v => runForm(v),
  delrun: v => { const r = S.runs[v]; close(); change(() => { r.del = true; touch('runs/' + v); }, r.date, (C.schedule(S).find(x => x.key === v) || {}).date); },
  move: v => { const x = C.schedule(S).find(s => s.key === v), busy = d => C.schedule(S).filter(s => s.week === x.week && s.day === d && s.key !== v).map(s => s.name).join(', '); form('Move session', `<label for="v1">${esc(x.name)}</label><select id="v1" name="d">${DAYS.map((d, i) => `<option value="${i}" ${i === x.day ? 'selected' : ''}>${d}${busy(i) ? ` (has ${esc(busy(i))})` : ''}</option>`).join('')}</select>`, fd => { S.marathon.moves[v] = +fd.get('d'); touch('marathon'); close(); render(); const near = C.schedule(S).some(s => s.key !== v && s.load === 'H' && x.load === 'H' && Math.abs(C.diff(s.date, C.add(S.marathon.start, x.week * 7 + +fd.get('d')))) === 1); toast(near ? 'Moved. That is two hard days in a row.' : 'Moved'); }, '', 'Move'); },
  mclear: () => sure('Take the plan off your calendar? Logged runs stay.', 'Take it off', () => { close(); S.marathon.start = ''; touch('marathon'); render(); }),
  write: v => { if (ui.tab !== 'journal') leaveTab(); ui.tab = 'journal'; ui.jday = v; if (ui.cal) ui.cal = v.slice(0, 7); render(); scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); },
  showcal: () => { ui.cal = ui.cal ? '' : ui.jday.slice(0, 7); ui.find = ''; render(); }, cal: v => { const d = C.parse(ui.cal + '-01'); d.setMonth(d.getMonth() + +v); ui.cal = C.key(d).slice(0, 7); render(); },
  mood: (v, b) => { const j = entry(v), n = +b.dataset.n; j.mood = +j.mood === n ? 0 : n; touch('journal/' + v); buzz(10); badges(); render(); },
  scale: (v, b) => { const j = entry(); j[v] = +j[v] === +b.dataset.n ? 0 : +b.dataset.n; touch('journal/' + ui.jday); render(); }, virtue: v => { const j = entry(); j.virtues[v] = !j.virtues[v]; touch('journal/' + ui.jday); render(); },
  jdel: () => sure('Delete this entry?', 'Delete', () => { S.journal[ui.jday] = { del: true, virtues: {} }; touch('journal/' + ui.jday); render(); }),
  prize: v => { const star = v[0] === 'S', key = star ? v : C.RANKS[v].rank; form(star ? `Star ${v.slice(1)}` : `Rank ${key}`, `<label for="p1">What will you give yourself?</label><input id="p1" name="t" maxlength="80" value="${esc(star ? S.rewards[key] || '' : reward(v))}">`, fd => { S.rewards[key] = fd.get('t').trim(); touch('rewards'); close(); render(); }); },
  badge: v => { const a = C.ACH.find(x => x[0] === v); toast(`${a[1]}: ${a[2]}`); },
  askreview: () => AI.key() ? form('Review my week', '<label class="chk"><input type="checkbox" name="t"><span>Include my journal text. Free AI services may use it to improve their products.</span></label>', fd => { review(!!fd.get('t')); }, '', 'Review') : aikey(),
  export: () => { persist(); download(`arise-backup-${today}.json`, JSON.stringify(S, null, 1), 'application/json'); },
  exportmd: () => download('arise-journal.md', Object.keys(S.journal).filter(k => !S.journal[k].del).sort().map(k => { const j = S.journal[k]; return `## ${long(k, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}\n\n${j.mood ? `Mood ${j.mood}/5\n\n` : ''}${[j.text, j.win && 'Win: ' + j.win, j.lesson && 'Do differently: ' + j.lesson, j.tomorrow && 'Tomorrow: ' + j.tomorrow].filter(Boolean).join('\n\n')}\n`; }).join('\n'), 'text/markdown'),
  reset: () => sure(Cloud.store ? 'Erase this browser and sign out? Your synced copy stays.' : Drive.on() ? 'Erase this browser and sign out? The copy in your Google Drive stays.' : 'Erase everything? There is no other copy unless you downloaded a backup.', 'Erase', async () => { close(); Cloud.dirty.clear(); if (Cloud.user) await Cloud.signOut().catch(() => {}); clearTimeout(saveT); [KEY, 'arise_v3', 'arise_uid', 'arise_drive', 'arise_unsaved', 'arise_saved'].forEach(store.del); S = load(KEY); ui.tab = 'today'; ui.set = freshSet(); render(); })
};
const badges = () => { const n = C.earned(S, today).filter(id => !S.ach[id]); n.forEach(id => { S.ach[id] = { on: today }; touch('ach/' + id); }); if (n.length) toast(C.ACH.find(a => a[0] === n[0])[1]); };
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled || !A[b.dataset.a]) return; const r = (b.querySelector('.orb') || b).getBoundingClientRect(); spot = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; A[b.dataset.a](b.dataset.v, b); arm(); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.j) { const j = entry(); j[t.dataset.j] = t.dataset.j === 'sleep' ? Math.min(16, Math.max(0, +t.value || 0)) : t.value; touch('journal/' + ui.jday); $('#jstate').textContent = 'Saved'; }
  else if (t.id === 'find') { ui.find = t.value; $('#found').innerHTML = results(); }
  else if (t.dataset.w) { const p = ui.set.picks[+t.dataset.w]; p[t.dataset.f] = t.value; $('#next').disabled = !wordsOk(); if (p.track === 'weight') $('#warn-weight').textContent = wCheck(p) || STEADY; }
  else if (t.dataset.kind) dlg.querySelectorAll('[data-for]').forEach(n => { n.hidden = n.dataset.for !== t.value; });
  else if (t.id === 'nm') ui.set.name = t.value; else if (t.id === 'repl') { ui.set.replace = t.checked; ui.set.plan = draft(); render(); }
});
document.addEventListener('change', e => { const t = e.target; if (t.dataset.j) badges(); if (t.dataset.cloud) Cloud.d.update(Cloud.at('access/' + t.dataset.cloud), { cloud: t.checked }).catch(() => { t.checked = !t.checked; toast('Could not save that.'); }); });
document.addEventListener('submit', e => {
  if (e.target.id !== 'ask') return; e.preventDefault(); const fd = new FormData(e.target), name = fd.get('name').trim(), note = fd.get('note').trim(), b = e.target.querySelector('.go');
  if (!name || note.length < 5) { $('#aerr').textContent = 'Add your name and a short note so you can be recognized.'; return; }
  b.disabled = true; b.textContent = 'Sending'; Cloud.ask(name, note).catch(() => { b.disabled = false; b.textContent = 'Send request'; $('#aerr').textContent = 'That did not send. Try again.'; });
});

hashAdd(); Cloud.start(); if (gateOpen() && S.profile.setup) autoMs(); render();
tour();
if (Cloud.hosted && 'serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || typing() || dlg.open || ui.redo || !S.profile.setup) return; persist(); location.reload(); });   // an update arrived: show it
}
})();
