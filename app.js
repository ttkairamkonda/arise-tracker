/* ARISE screens, saving, sync and AI coach. Game rules live in core.js. */
'use strict';
(() => {
const C = window.Core, $ = q => document.querySelector(q);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'arise_v4', DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
const long = (k, o) => C.parse(k).toLocaleDateString('en-US', o || { weekday: 'long', month: 'long', day: 'numeric' });
const hrs = m => m >= 60 ? `${(m / 60).toFixed(m % 60 ? 1 : 0)} h` : `${Math.round(m)} min`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const now = () => Date.now();

/* ---------- state ---------- */
let today = C.key(new Date()), migrated = null;
let S = (() => {
  const raw = store.get(KEY);
  if (raw) { try { return C.normalise(JSON.parse(raw)); } catch (e) { store.set(KEY + '_damaged', raw); } }
  const old = store.get('arise_v3');
  if (old) { try { const o = JSON.parse(old); if (o.totalXP || (o.journal || []).length || (o.dailyQuests || []).length) { migrated = o; return C.migrate(o, today); } } catch (e) {} }
  return C.fresh();
})();
const ui = { tab: 'today', day: today, jday: today, cal: today.slice(0, 7), week: null, find: '', coach: null, busy: false, err: '', review: '' };

const planFile = window.ARISE_PLAN ? JSON.stringify(window.ARISE_PLAN) : '';
if (planFile && planFile !== S.plan.json) S.plan = { json: planFile, u: now() };

let saveT;
const persist = () => { clearTimeout(saveT); if (!store.set(KEY, JSON.stringify(S))) toast('This browser refused to save. Export a backup from Settings.'); };
const touch = (...paths) => {         // paths like 'quests/abc' or 'profile'
  paths.forEach(p => { const [a, b] = p.split('/'), r = b ? S[a][b] : S[a]; if (r) r.u = now(); Cloud.queue(p); });
  clearTimeout(saveT); saveT = setTimeout(persist, 150);
};
addEventListener('pagehide', persist);
addEventListener('storage', e => { if (e.key !== KEY || !e.newValue) return; try { S = C.merge(S, JSON.parse(e.newValue)); if (!typing() && !dlg.open) render(); } catch (x) {} });   // two open tabs stay in step
document.addEventListener('visibilitychange', () => { if (document.hidden) { persist(); Cloud.flush(); } else rollover(); });
const rollover = () => { const k = C.key(new Date()); if (k === today) return; if (ui.day === today) ui.day = k; if (ui.jday === today && !typing()) ui.jday = k; today = k; if (!typing()) render(); };
setInterval(rollover, 30000);
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); };

/* Run a change that can earn XP, then announce whatever it unlocked. */
const change = (fn, ...days) => {
  const before = C.rankIdx(C.totalXP(S)), lvl = C.level(C.totalXP(S)).n, was = C.status(S, ui.day, today);
  const say = fn(); 
  days.filter(k => k && k <= today).forEach(k => { const d = S.days[k] = S.days[k] || { done: {} }; d.met = C.board(S, k).status; touch('days/' + k); });
  const fresh = C.earned(S, today).filter(id => !S.ach[id]); fresh.forEach(id => { S.ach[id] = { on: today }; touch('ach/' + id); });
  const xp = C.totalXP(S), r = C.rankIdx(xp), l = C.level(xp).n; render();
  if (r > before) return rankUp(r);
  if (fresh.length) return toast('Achievement: ' + C.ACH.find(a => a[0] === fresh[0])[1]);
  if (l > lvl) return toast(`Level ${l}`);
  if (was !== 'clear' && C.status(S, ui.day, today) === 'clear') return toast('Gate cleared. The rest is a bonus.');
  if (typeof say === 'string') toast(say);
};
const reward = i => S.rewards[C.RANKS[i].rank] || C.RANKS[i].reward;
const rankUp = i => open(`<div class="rankup"><h2>Rank up</h2><div class="rank">${C.RANKS[i].rank}</div><h3>${esc(C.RANKS[i].title)}</h3><p>Your reward: ${esc(reward(i))}</p><div class="foot" style="justify-content:center"><button class="btn go" data-a="close">Claim it</button></div></div>`);

/* ---------- dialog ---------- */
const dlg = $('#dlg');
const open = html => { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); };
const close = () => { if (dlg.open) dlg.close(); };
let onSubmit = null;
const form = (title, body, submit, extra, label) => { onSubmit = submit; open(`<form class="f" novalidate><h2>${title}</h2>${body}<p class="err" id="ferr"></p><div class="foot"><button class="btn go">${label || 'Save'}</button><button type="button" class="btn" data-a="close">Cancel</button>${extra || ''}</div></form>`); };
dlg.addEventListener('submit', e => { e.preventDefault(); const bad = onSubmit && onSubmit(new FormData(e.target)); if (typeof bad === 'string') $('#ferr').textContent = bad; });
const sure = (msg, label, fn) => { onSubmit = () => { close(); fn(); }; open(`<form class="f"><h2>${esc(msg)}</h2><div class="foot"><button class="btn go">${label}</button><button type="button" class="btn" data-a="close">Cancel</button></div></form>`); };

/* ---------- shared pieces ---------- */
const c = t => `style="--c:var(--${C.TRACKS[t] ? t : 'life'})"`;
const when = q => q.times ? `${plural(q.times, 'time')} a week` : q.days.length === 7 ? 'every day' : q.days.map(d => DAYS[d]).join(', ');
const top = () => {
  const xp = C.totalXP(S), l = C.level(xp), r = C.RANKS[C.rankIdx(xp)], st = C.streak(S, today);
  $('#top').innerHTML = `<div class="rank" title="Rank ${r.rank}">${r.rank}</div><div class="who"><b>${esc(S.profile.name || 'Hunter')}</b> <span class="soft">${esc(r.title)}</span><div class="bar" role="img" aria-label="${l.into} of ${l.need} XP to level ${l.n + 1}"><i style="width:${l.into / l.need * 100}%"></i></div><span class="small soft">Level ${l.n}, ${l.need - l.into} XP to go</span></div><div class="top-right"><div class="num">${st.run} day streak</div><button class="link" data-a="settings">Settings</button></div>`;
  $('#nav').innerHTML = `<div>${[['today', 'Today'], ['goals', 'Goals'], ['marathon', 'Marathon'], ['journal', 'Journal'], ['progress', 'Progress']].map(([k, t]) => `<button data-a="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</div>`;
};
const render = () => { top(); const y = scrollY; $('#view').innerHTML = S.profile.setup ? V[ui.tab]() : V.welcome(); scrollTo(0, y); };

/* ---------- screens ---------- */
const V = {};
V.welcome = () => {
  const next = C.add(C.monday(today), 7);
  return `<form class="f" id="setup" style="max-width:620px"><h1>Set up your system</h1>
  <p class="soft" style="margin-top:8px">${migrated ? `Your old progress is here: ${(migrated.totalXP || 0).toLocaleString()} XP and ${plural(Object.keys(S.journal).length, 'journal entry').replace('entrys', 'entries')}. Your rank carries over.` : 'Three answers and your first missions are ready.'}</p>
  <label for="nm">What should the system call you?</label><input id="nm" name="name" maxlength="30" value="${esc(S.profile.name)}" autocomplete="given-name">
  <div class="two"><div><label for="cw">Minutes you truly have on a weekday</label><input id="cw" name="capWeek" type="number" inputmode="numeric" min="15" max="600" value="${S.profile.capWeek}"></div><div><label for="ce">And on a weekend day</label><input id="ce" name="capEnd" type="number" inputmode="numeric" min="15" max="600" value="${S.profile.capEnd}"></div></div>
  <p class="small soft" style="margin-top:6px">Outside work, classes and meals. Missions are kept inside this, so be honest rather than ambitious.</p>
  <label>Goals to start with</label>${C.STARTERS.map(t => `<label class="chk"><input type="checkbox" name="track" value="${t.track}" checked><span>${C.TRACKS[t.track]}: ${esc(t.name.toLowerCase())}</span></label>`).join('')}
  <label for="ms">Marathon plan starts on (Monday), optional</label><input id="ms" name="start" type="date"><p class="small soft" style="margin-top:6px">Starting ${long(next, { month: 'long', day: 'numeric' })} puts race day on ${long(C.raceDate(next), { month: 'long', day: 'numeric', year: 'numeric' })}. You can set this later.</p>
  <p class="err" id="serr"></p><div class="foot row" style="margin-top:18px"><button class="btn go">Start</button>${Cloud.can ? '<button type="button" class="btn" data-a="signin">I already use ARISE, sign in</button>' : ''}</div></form>`;
};

const gate = (b, st) => {
  const pct = b.need ? Math.min(1, b.got / b.need) : b.got ? 1 : 0, h = 204 * pct, line = b.need ? 212 - 204 * (b.target / b.need) : 0, clear = st === 'clear';
  return `<svg class="gate" viewBox="0 0 180 226" role="img" aria-label="${b.got} of ${b.need} done"><defs><clipPath id="arch"><path d="M18 212V90a72 72 0 0 1 144 0v122z"/></clipPath></defs>
  <path d="M6 220V90a84 84 0 0 1 168 0v130" fill="none" stroke="${clear ? 'var(--xp)' : 'var(--line)'}" stroke-width="6"/><g clip-path="url(#arch)"><rect x="18" y="8" width="144" height="204" fill="var(--deep)"/><rect class="level" x="18" y="${212 - h}" width="144" height="${h}" fill="${clear ? 'var(--xp)' : 'var(--sys)'}"/>${b.need && !clear ? `<line x1="18" x2="162" y1="${line}" y2="${line}" stroke="var(--xp)" stroke-width="2" stroke-dasharray="5 5"/>` : ''}</g>
  <text x="90" y="128" text-anchor="middle" font-family="Chakra Petch, sans-serif" font-weight="700" font-size="44" fill="${pct > .5 ? 'var(--deep)' : 'var(--text)'}">${b.need ? `${b.got}/${b.need}` : st === 'rest' ? 'Rest' : b.got}</text></svg>`;
};
const mission = (x, k, locked) => {
  const q = x.q, g = S.goals[q.goalId] || {}, d = x.done, xp = C.xpFor(q.min, q.effort), low = Math.max(5, Math.round(xp / 10) * 5);
  return `<li class="mission ${d ? 'done' : ''} ${x.optional ? 'opt' : ''}" ${c(g.track)}><button class="tick" data-a="tick" data-v="${q.id}" ${locked ? 'disabled' : ''} aria-pressed="${!!d}" aria-label="${esc(q.name)}">${d ? '✓' : ''}</button>
  <div class="what"><b>${esc(q.name)}</b><span class="small soft"><span class="tag">${C.TRACKS[g.track] || 'Life'}</span>, ${q.min} min${x.n != null ? `, ${x.n} of ${q.times} this week` : ''}${x.optional ? `. ${x.why}` : ''}${d && d.l === 'min' ? '. Minimum version done' : q.floorName && !d ? `. Minimum: ${esc(q.floorName)}` : ''}</span></div>
  ${!locked && !d && q.min > 5 ? `<button class="mini" data-a="floor" data-v="${q.id}" title="Count the minimum version">Do minimum</button>` : ''}<span class="xp">${d ? d.x : xp} XP${!d && q.min > 5 ? `<span class="small soft" style="display:block;font-weight:500">or ${low}</span>` : ''}</span></li>`;
};
const session = (x, locked) => `<li class="mission ${x.done ? 'done' : ''}" style="--c:var(--marathon)"><button class="tick" data-a="run" data-v="${x.r.key}" ${locked ? 'disabled' : ''} aria-label="${esc(x.r.name)}, log it">${x.done ? '✓' : ''}</button><div class="what"><b>${esc(x.r.name)}</b><span class="small soft"><span class="tag">Marathon</span>, about ${hrs(x.r.min)}. ${esc(x.r.detail)}</span></div><span class="xp">${x.done ? x.done.x : x.r.xp} XP</span></li>`;

V.today = () => {
  const k = ui.day, b = C.board(S, k), st = C.status(S, k, today), sk = C.streak(S, today), age = C.diff(k, today), locked = age > C.EDIT_DAYS || age < 0;
  const one = ((S.journal[C.add(k, -1)] || {}).tomorrow || '').trim(), oneDone = ((S.days[k] || {}).done || {}).one, oneOn = oneDone && !oneDone.off;
  const tune = age === 0 ? C.tuning(S, today)[0] : null, tips = C.inPlan(S, k) ? C.planOf(S).tips[C.planWeek(S, k)] : '';
  const wait = S.marathon.start && S.marathon.start > k && C.diff(k, S.marathon.start) <= 21 ? C.diff(k, S.marathon.start) : 0;
  const msg = st === 'clear' ? 'Gate cleared.' : st === 'rest' ? 'Rest day. Your streak is safe.' : `Finish ${b.target - b.got} more to clear the gate.`;
  return `<div class="today"><div class="gatebox"><div class="daynav"><button data-a="day" data-v="-1" aria-label="Previous day">‹</button><h1 style="font-size:1.15rem;text-align:center">${age === 0 ? 'Today' : age === 1 ? 'Yesterday' : long(k, { weekday: 'long' })}<br><span class="small soft">${long(k, { month: 'long', day: 'numeric' })}</span></h1><button data-a="day" data-v="1" aria-label="Next day" ${age <= -7 ? 'disabled' : ''}>›</button></div>
  ${gate(b, st)}<div><p>${age < 0 ? 'A look ahead.' : msg}</p><p class="small soft">${plural(sk.shields, 'shield')} left. A shield covers one missed day; earn one every 7 cleared days.</p></div>
  ${age >= 0 && !locked ? `<button class="link wide" data-a="pause">${(S.days[k] || {}).pause ? 'Resume this day' : 'Ill or traveling? Pause this day'}</button>` : ''}</div>
  <div class="stack">
  ${b.minutes > b.cap && st === 'open' ? `<div class="note warn">This day has ${hrs(b.minutes)} planned and you set ${hrs(b.cap)}. Pick what matters${b.fixed.length ? ' and use minimums for the rest' : ''}.</div>` : ''}
  ${wait ? `<div class="note">Marathon training starts in ${plural(wait, 'day')}. Until then, easy walks are enough.</div>` : ''}
  ${b.rest && b.need === 0 ? '<div class="note">Rest day in your marathon plan. Recovery is the training.</div>' : ''}
  ${one ? `<section><h2>Your one thing</h2><ul class="missions" style="margin-top:10px"><li class="mission ${oneOn ? 'done' : ''}" style="--c:var(--xp)"><button class="tick" data-a="one" ${locked ? 'disabled' : ''} aria-pressed="${!!oneOn}" aria-label="${esc(one)}">${oneOn ? '✓' : ''}</button><div class="what"><b>${esc(one)}</b><span class="small soft">You wrote this in your journal the evening before</span></div><span class="xp">20 XP</span></li></ul></section>` : ''}
  <section><div class="row between"><h2>Missions</h2><button class="mini" data-a="editq">Add mission</button></div>
  ${b.fixed.length || b.sessions.length ? `<ul class="missions" style="margin-top:10px">${b.sessions.map(x => session(x, locked)).join('')}${b.fixed.map(x => mission(x, k, locked)).join('')}</ul>` : '<p class="soft" style="margin-top:10px">Nothing scheduled. Add a mission, or enjoy the day.</p>'}</section>
  ${b.flex.length ? `<section><h2>Any day this week</h2><ul class="missions" style="margin-top:10px">${b.flex.map(x => mission(x, k, locked)).join('')}</ul></section>` : ''}
  ${tune ? `<div class="note"><p>${tune.dir === 'down' ? `You finished "${esc(tune.q.name)}" on ${tune.r.did} of ${tune.r.due} days. That says the mission is too big, not that you are weak. Try ${tune.to} minutes?` : `"${esc(tune.q.name)}" is nearly automatic (${tune.r.did} of ${tune.r.due} days). Ready for ${tune.to} minutes?`}</p><div class="row" style="margin-top:10px"><button class="mini" data-a="tune" data-v="${tune.q.id}" data-n="${tune.to}">Change to ${tune.to} min</button><button class="mini" data-a="tune" data-v="${tune.q.id}" data-n="0">Keep it</button></div></div>` : ''}
  ${tips ? `<p class="small soft">Plan week ${C.planWeek(S, k) + 1}: ${esc(tips)}</p>` : ''}
  ${age >= 0 ? `<section class="row between"><div><h2>Journal</h2><p class="soft">${C.wrote(S.journal[k]) ? 'Written. Add to it any time.' : 'Two lines are enough.'}</p></div><button class="btn ${C.wrote(S.journal[k]) ? '' : 'go'}" data-a="write" data-v="${k}">${C.wrote(S.journal[k]) ? 'Open entry' : 'Write entry'}</button></section>` : ''}
  </div></div>`;
};

V.goals = () => {
  const gs = C.live(S.goals), on = gs.filter(g => !g.archived), off = gs.filter(g => g.archived), load = C.typicalLoad(S), max = Math.max(S.profile.capEnd, S.profile.capWeek, ...load);
  return `<div class="row between"><h1>Goals</h1><div class="row"><button class="btn" data-a="coach">Ask the coach</button><button class="btn go" data-a="editg">Add goal</button></div></div>
  <section style="margin-top:24px"><h2>Your typical week</h2><p class="soft">Planned minutes per day, not counting marathon sessions. Yellow means more than you said you have.</p><div class="load" style="margin-top:12px">${load.map((m, i) => `<div class="${m > (i > 4 ? S.profile.capEnd : S.profile.capWeek) ? 'over' : ''}"><span class="num">${m}</span><i style="height:${m / max * 70}%"></i>${DAYS[i]}</div>`).join('')}</div></section>
  <section>${on.map(goalCard).join('') || '<p class="soft">No goals yet. Add one, or ask the coach to help you shape it.</p>'}</section>
  ${off.length ? `<section><h2>Archived</h2>${off.map(g => `<div class="row between" style="padding:8px 0"><span>${esc(g.name)}</span><button class="mini" data-a="archg" data-v="${g.id}">Bring back</button></div>`).join('')}</section>` : ''}`;
};
const goalCard = g => {
  const ms = Object.entries(g.ms).filter(([, m]) => !m.del).sort((a, b) => (a[1].n || 0) - (b[1].n || 0)), dn = ms.filter(([, m]) => m.done).length, qs = C.live(S.quests).filter(q => q.goalId === g.id && !q.archived), left = g.due ? C.diff(today, g.due) : null;
  return `<article class="goal" ${c(g.track)}><div class="row between"><div><h2>${esc(g.name)}</h2><span class="small soft">${C.TRACKS[g.track]}${left != null ? left >= 0 ? `, ${plural(left, 'day')} left` : `, due ${long(g.due, { month: 'short', day: 'numeric' })}` : ''}</span></div><button class="mini" data-a="editg" data-v="${g.id}">Edit goal</button></div>${g.why ? `<p class="soft" style="margin-top:8px">${esc(g.why)}</p>` : ''}
  <div class="cols"><div><h3>Milestones${ms.length ? `, ${dn} of ${ms.length}` : ''}</h3><ul>${ms.map(([id, m]) => `<li class="${m.done ? 'done' : ''}"><button class="tick" data-a="ms" data-v="${g.id}" data-n="${id}" aria-pressed="${!!m.done}" aria-label="${esc(m.text)}">${m.done ? '✓' : ''}</button><span class="what">${esc(m.text)}</span></li>`).join('')}</ul><button class="link" data-a="addms" data-v="${g.id}">Add milestone</button></div>
  <div><h3>Missions</h3><ul>${qs.map(q => { const r = q.times ? null : C.rate(S, q, today); return `<li><span>${esc(q.name)}<br><span class="small soft">${q.min} min, ${when(q)}${r && r.due > 2 ? `, done ${r.did} of ${r.due}` : ''}</span></span><button class="mini" data-a="editq" data-v="${q.id}" aria-label="Edit ${esc(q.name)}">Edit</button></li>`; }).join('')}</ul><button class="link" data-a="editq" data-g="${g.id}">Add mission</button></div></div></article>`;
};

V.marathon = () => {
  const m = S.marathon, p = C.planOf(S);
  if (!p) return `<div class="stack"><h1>Marathon</h1><p>Your 18 week plan is a paid document, so it is not stored in the public code. Import it once and it stays with your data${Cloud.can ? ', and reaches your phone when you sign in' : ''}.</p><p class="soft">The file is called marathon-plan.local.js and sits in your arise-tracker folder.</p><button class="btn go" data-a="import">Import plan file</button></div>`;
  if (!m.start) return `<div class="stack"><h1>Marathon</h1><p>Your plan is loaded: ${plural(18, 'week')}, from ${p[m.unit].totals[0]} to ${Math.max(...p[m.unit].totals.slice(0, 17))} ${m.unit} a week. Pick a race or a start date to put it on your calendar.</p><button class="btn go" data-a="msetup">Set dates</button></div>`;
  const cw = C.planWeek(S, today), w = ui.week == null ? Math.min(17, Math.max(0, cw)) : ui.week, all = C.schedule(S), wk = all.filter(x => x.week === w).sort((a, b) => a.day - b.day);
  const logged = i => { const f = C.add(m.start, i * 7); return C.summary(S, f, C.add(f, 6), today).dist; }, tot = p[m.unit].totals, max = Math.max(...tot), race = C.raceDate(m.start), left = C.diff(today, race);
  const pc = p.paces[m.unit][m.goal], due = all.filter(x => x.date < today && C.diff(x.date, today) <= 14), miss = due.filter(x => !S.runs[x.key] || S.runs[x.key].del).length;
  const free = C.live(S.runs).filter(r => r.type === 'free').sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 5);
  return `<div class="row between"><div><h1>Marathon</h1><p class="soft">${left > 0 ? `${plural(left, 'day')} to race day, ${long(race, { month: 'long', day: 'numeric', year: 'numeric' })}` : left === 0 ? 'Race day is today' : `Race day was ${long(race)}`}</p></div><div class="row"><button class="btn" data-a="run" data-v="">Log another run</button><button class="btn" data-a="msetup">Change dates or pace</button></div></div>
  ${miss >= 4 ? `<div class="note warn" style="margin-top:18px">${miss} sessions missed in the last two weeks. Do not squeeze them in. Pick up with this week, keep it easy, and if you were ill or hurt, move the start date back.</div>` : ''}
  <section style="margin-top:24px"><h2>Weekly distance</h2><p class="soft small">Dim bars are the plan, yellow is what you ran. Choose a week to see it.</p><div class="weeks" style="margin-top:10px">${tot.map((t, i) => { const d = logged(i); return `<button data-a="week" data-v="${i}" aria-pressed="${i === w}" aria-label="Week ${i + 1}, ${t} ${m.unit} planned, ${d.toFixed(1)} run"><span class="plan" style="height:${t / max * 115}px"><i style="height:${Math.min(100, d / t * 100)}%"></i></span>${i + 1}</button>`; }).join('')}</div></section>
  <section><h2>Week ${w + 1}, ${p.phases[w].toLowerCase()}</h2><p class="soft">${long(C.add(m.start, w * 7), { month: 'long', day: 'numeric' })} to ${long(C.add(m.start, w * 7 + 6), { month: 'long', day: 'numeric' })}. ${tot[w]} ${m.unit} planned. ${esc(p.tips[w])}</p>
  <ul class="missions" style="margin-top:12px">${wk.map(x => { const r = S.runs[x.key] && !S.runs[x.key].del ? S.runs[x.key] : null; return `<li class="mission ${r ? 'done' : ''}" style="--c:var(--marathon)"><button class="tick" data-a="run" data-v="${x.key}" ${x.date > today && !r ? 'disabled' : ''} aria-label="Log ${esc(x.name)}">${r ? '✓' : ''}</button><div class="what"><b>${DAYS[x.day]}: ${esc(x.name)}</b><span class="small soft">${r ? `${r.dist ? `${r.dist} ${r.unit}, ` : ''}${r.min ? hrs(r.min) : ''}${r.rpe ? `, effort ${r.rpe} of 10` : ''}${r.note ? `. ${esc(r.note)}` : ''}` : `${esc(x.detail)}. About ${hrs(x.min)}, ${{ L: 'low', M: 'medium', H: 'high' }[x.load]} load`}</span></div>${r || x.type === 'race' ? '' : `<button class="mini" data-a="move" data-v="${x.key}">Move</button>`}</li>`; }).join('')}</ul></section>
  <section><h2>Your paces for ${m.goal}</h2><table style="margin-top:8px"><tr><th>Easy</th><td class="num">${pc[0]} per ${m.unit}</td></tr><tr><th>Marathon</th><td class="num">${pc[1]} per ${m.unit}</td></tr><tr><th>Interval</th><td class="num">${pc[2]} per ${m.unit}</td></tr></table><p class="small soft" style="margin-top:10px">Sharp or worsening pain means stop, not push. See a professional if it lasts more than a few days.</p></section>
  ${free.length ? `<section><h2>Other runs</h2><ul class="missions" style="margin-top:10px">${free.map(r => `<li class="mission done" style="--c:var(--marathon)"><button class="tick" data-a="run" data-v="${r.id}" aria-label="Edit run">✓</button><div class="what">${long(r.date, { month: 'short', day: 'numeric' })}: ${r.dist} ${r.unit}, ${hrs(r.min)}</div></li>`).join('')}</ul></section>` : ''}`;
};

const PROMPTS = ['What went better than you expected?', 'Where did your attention actually go today?', 'What did you avoid, and what was the real reason?', 'What would make tomorrow 10% easier?', 'What did you learn that you want to keep?', 'Who helped you, or who did you help?', 'What was in your control today, and what was not?', 'What are you proud of that nobody saw?'];
const VIRTUES = { wisdom: 'Wisdom', courage: 'Courage', justice: 'Justice', temperance: 'Temperance' };
const cal = () => {
  const [y, mo] = ui.cal.split('-').map(Number), first = C.key(new Date(y, mo - 1, 1, 12)), n = new Date(y, mo, 0).getDate();
  return `<div class="row between"><button class="mini" data-a="cal" data-v="-1" aria-label="Previous month">‹</button><b class="num">${C.parse(first).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b><button class="mini" data-a="cal" data-v="1" aria-label="Next month">›</button></div><div class="cal" style="margin-top:10px">${DAYS.map(d => `<span>${d[0]}</span>`).join('')}${'<i></i>'.repeat(C.dow(first))}${Array.from({ length: n }, (_, i) => { const k = C.add(first, i); return `<button data-a="write" data-v="${k}" class="${C.wrote(S.journal[k]) || (S.journal[k] || {}).old ? 'w' : ''} ${k === today ? 'now' : ''}" aria-pressed="${k === ui.jday}" aria-label="${long(k)}" ${k > today ? 'disabled' : ''}>${i + 1}</button>`; }).join('')}</div>`;
};
const facts = k => { const d = C.doneOn(S, k).filter(x => x.id !== 'one').map(x => x.n), r = C.runsOn(S, k).map(x => x.name || 'Run'); return [...r, ...d]; };
const results = () => { const f = ui.find.trim().toLowerCase(); if (f.length < 2) return ''; const hit = Object.entries(S.journal).filter(([, j]) => !j.del && ['text', 'win', 'lesson', 'tomorrow'].some(x => (j[x] || '').toLowerCase().includes(f))).sort((a, b) => a[0] < b[0] ? 1 : -1); return hit.length ? hit.slice(0, 20).map(([k, j]) => `<button class="found" data-a="write" data-v="${k}"><b>${long(k, { month: 'short', day: 'numeric', year: 'numeric' })}</b><br><span class="small soft">${esc([j.text, j.win, j.lesson, j.tomorrow].filter(Boolean).join(' ').slice(0, 90))}</span></button>`).join('') : '<p class="soft">No entries match.</p>'; };
V.journal = () => {
  const k = ui.jday, j = S.journal[k] || { virtues: {} }, f = facts(k), prompt = PROMPTS[Math.abs(C.diff('2026-01-01', k)) % PROMPTS.length], back = [365, 90, 30].map(n => C.add(k, -n)).find(d => C.wrote(S.journal[d]));
  const scale = (name, labels) => `<div class="scale" role="group" aria-label="${name}">${labels.map((t, i) => `<button type="button" data-a="scale" data-v="${name}" data-n="${i + 1}" aria-pressed="${+j[name] === i + 1}">${t}</button>`).join('')}</div>`;
  const area = (id, lab, ph, rows) => `<label for="j-${id}">${lab}</label><textarea id="j-${id}" data-j="${id}" rows="${rows}" placeholder="${ph}">${esc(j[id])}</textarea>`;
  return `<div class="jgrid"><div class="paper"><h2>${long(k, { weekday: 'long', month: 'long', day: 'numeric' })}</h2><p class="soft small" id="jstate">${C.wrote(j) ? 'Saved' : 'Saves as you type'}</p>
  ${f.length ? `<p style="margin-top:14px">What you did: ${esc(f.join(', '))}.</p>` : ''}
  <div class="lab">How was the day?</div>${scale('mood', ['Rough', 'Low', 'Okay', 'Good', 'Great'])}
  <div class="lab">Energy</div>${scale('energy', ['1', '2', '3', '4', '5'])}
  <label for="j-sleep">Hours slept last night</label><input id="j-sleep" data-j="sleep" type="number" inputmode="decimal" min="0" max="16" step="0.5" value="${esc(j.sleep)}" style="max-width:120px">
  ${area('text', 'Today', esc(prompt), 7)}${area('win', 'One win', 'Small counts', 1)}${area('lesson', 'One thing to do differently', 'Be specific and kind', 1)}
  ${S.profile.virtues ? `<div class="lab">Which virtues did you practice?</div><div class="scale">${Object.entries(VIRTUES).map(([id, t]) => `<button type="button" data-a="virtue" data-v="${id}" aria-pressed="${!!j.virtues[id]}">${t}</button>`).join('')}</div>` : ''}
  ${area('tomorrow', 'The one thing that matters tomorrow', 'It will be waiting at the top of tomorrow\'s missions', 1)}
  ${back ? `<p style="margin-top:22px" class="soft">${plural(C.diff(back, k), 'day')} earlier you wrote: "${esc((S.journal[back].text || S.journal[back].win || '').slice(0, 180))}" <button class="link" data-a="write" data-v="${back}">Read it</button></p>` : ''}
  ${C.wrote(j) || j.mood ? '<button class="link" style="margin-top:20px" data-a="jdel">Delete entry</button>' : ''}</div>
  <aside class="stack">${cal()}<div class="f"><label for="find">Search entries</label><input id="find" type="search" value="${esc(ui.find)}"></div><div id="found">${results()}</div><button class="link" data-a="exportmd">Export journal as text</button></aside></div>`;
};

V.progress = () => {
  const mon = C.monday(today), w = C.summary(S, mon, today, today), lw = C.summary(S, C.add(mon, -7), C.add(mon, -1), today), xp = C.totalXP(S), ri = C.rankIdx(xp), st = C.streak(S, today), mins = Object.entries(w.min).sort((a, b) => b[1] - a[1]), mx = Math.max(1, ...mins.map(x => x[1])), f1 = v => v == null ? 'None yet' : v.toFixed(1), nx = C.RANKS[ri + 1];
  return `<h1>Progress</h1><section style="margin-top:20px"><h2>This week</h2><div class="stats" style="margin-top:12px"><div><b>${w.xp}</b><span class="soft">XP, ${lw.xp} last week</span></div><div><b>${w.clear}</b><span class="soft">cleared days</span></div><div><b>${w.done}</b><span class="soft">missions done</span></div><div><b>${w.dist.toFixed(1)}</b><span class="soft">${S.marathon.unit} run</span></div><div><b>${f1(w.mood)}</b><span class="soft">average mood of 5</span></div><div><b>${f1(w.sleep)}</b><span class="soft">hours of sleep</span></div></div>
  ${mins.length ? `<h3 style="margin-top:22px">Where your time went</h3><div style="max-width:600px;margin-top:6px">${mins.map(([t, m]) => `<div class="hbar" ${c(t)}><span>${C.TRACKS[t]}</span><i style="width:${m / mx * 100}%"></i><span class="num">${hrs(m)}</span></div>`).join('')}</div>` : '<p class="soft" style="margin-top:14px">Finish a mission and your week shows up here.</p>'}</section>
  <section><h2>Weekly review</h2><p class="soft">The coach reads your numbers and suggests one change. Journal text stays private unless you tick the box.</p><label class="chk" style="margin-top:10px;display:flex;gap:10px;max-width:68ch"><input type="checkbox" id="incl" style="width:22px;height:22px;flex:none"> Include this week's journal text. Free AI services may use what you send to improve their products.</label><button class="btn go" style="margin-top:12px" data-a="review" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Reviewing your week' : 'Review my week'}</button>${ui.err ? `<p class="err" style="margin-top:12px">${esc(ui.err)}</p>` : ''}${ui.review ? `<div class="note" style="margin-top:16px;white-space:pre-wrap">${esc(ui.review)}</div>` : ''}</section>
  <section><h2>Ranks and rewards</h2><p class="soft">${xp.toLocaleString()} XP in total${nx ? `, ${(nx.xp - xp).toLocaleString()} to rank ${nx.rank}` : ''}. Rewards are yours to rewrite.</p><ul class="ranks" style="margin-top:10px">${C.RANKS.map((r, i) => `<li class="f ${i > ri ? 'lock' : ''}"><span class="num">${r.rank}</span><span>${esc(r.title)}<br><span class="small soft">${i <= ri ? 'Reached' : r.xp.toLocaleString() + ' XP'}</span></span><input data-r="${r.rank}" maxlength="80" aria-label="Reward for rank ${r.rank}" value="${esc(reward(i))}"></li>`).join('')}</ul></section>
  <section><h2>Achievements</h2><p class="soft">Best streak ${plural(st.best, 'day')}, ${plural(st.cleared, 'gate')} cleared.</p><ul class="ach" style="margin-top:8px">${C.ACH.map(a => `<li class="${S.ach[a[0]] ? 'on' : ''}"><b>${a[1]}</b><span class="small">${a[2]}</span></li>`).join('')}</ul></section>`;
};

/* ---------- forms ---------- */
const goalForm = id => {
  const g = id ? S.goals[id] : { name: '', track: 'research', why: '', due: '' };
  form(id ? 'Edit goal' : 'Add goal', `<label for="a1">What do you want?</label><input id="a1" name="name" maxlength="80" value="${esc(g.name)}"><label for="a2">Track</label><select id="a2" name="track">${Object.entries(C.TRACKS).map(([k, t]) => `<option value="${k}" ${k === g.track ? 'selected' : ''}>${t}</option>`).join('')}</select><label for="a3">Why it matters</label><textarea id="a3" name="why" rows="2" maxlength="240">${esc(g.why)}</textarea><label for="a4">Target date, optional</label><input id="a4" name="due" type="date" value="${esc(g.due)}">`, fd => {
    const name = fd.get('name').trim(); if (!name) return 'Give the goal a name.';
    const k = id || C.uid(); S.goals[k] = Object.assign({ id: k, ms: {} }, S.goals[k], { name, track: fd.get('track'), why: fd.get('why').trim(), due: fd.get('due') }); touch('goals/' + k); close(); render();
  }, id ? `<button type="button" class="btn" data-a="archg" data-v="${id}">Archive</button><button type="button" class="link bad" data-a="delg" data-v="${id}">Delete</button>` : '');
};
const questForm = (id, gid) => {
  const gs = C.live(S.goals).filter(g => !g.archived); if (!gs.length) return goalForm();
  const q = id ? S.quests[id] : { name: '', goalId: gid || gs[0].id, min: 25, effort: 'steady', days: [0, 1, 2, 3, 4], times: 0, floor: 5, floorName: '' };
  form(id ? 'Edit mission' : 'Add mission', `<label for="b1">Mission</label><input id="b1" name="name" maxlength="80" value="${esc(q.name)}" placeholder="Something you can see is done"><label for="b2">Goal</label><select id="b2" name="goalId">${gs.map(g => `<option value="${g.id}" ${g.id === q.goalId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
  <div class="two"><div><label for="b3">Minutes</label><input id="b3" name="min" type="number" inputmode="numeric" min="5" max="240" value="${q.min}"></div><div><label for="b4">Effort</label><select id="b4" name="effort">${Object.keys(C.EFFORT).map(e => `<option ${e === q.effort ? 'selected' : ''}>${e}</option>`).join('')}</select></div></div>
  <label>On these days</label><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" ${!q.times && q.days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>
  <label for="b5">Or any day, this many times a week</label><input id="b5" name="times" type="number" inputmode="numeric" min="0" max="7" value="${q.times || ''}" placeholder="Leave empty to use the days above">
  <label for="b6">Minimum version for bad days</label><input id="b6" name="floorName" maxlength="80" value="${esc(q.floorName)}" placeholder="So small you cannot say no">
  <label class="chk"><input type="checkbox" name="phys" ${q.phys ? 'checked' : ''}><span>Tires the body. Becomes optional on marathon rest days and hard runs.</span></label>`, fd => {
    const name = fd.get('name').trim(), min = Math.round(+fd.get('min')), times = Math.min(7, Math.max(0, Math.round(+fd.get('times') || 0))), days = times ? [] : fd.getAll('days').map(Number);
    if (!name) return 'Give the mission a name.'; if (!(min >= 5 && min <= 240)) return 'Minutes must be between 5 and 240.'; if (!times && !days.length) return 'Pick at least one day, or a number of times a week.';
    const k = id || C.uid(); S.quests[k] = Object.assign({ id: k, from: today, floor: 5 }, S.quests[k], { name, goalId: fd.get('goalId'), min, effort: fd.get('effort'), times, days, floorName: fd.get('floorName').trim(), phys: !!fd.get('phys') });
    touch('quests/' + k); close(); render();
    const over = C.typicalLoad(S).findIndex((m, i) => m > (i > 4 ? S.profile.capEnd : S.profile.capWeek)); if (over >= 0) toast(`${DAYS[over]} is now over the time you set.`);
  }, id ? `<button type="button" class="link bad" data-a="delq" data-v="${id}">Remove mission</button>` : '');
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
  form('Marathon dates and pace', `<label for="m0">I know my</label><select id="m0" name="mode"><option value="start">start date</option><option value="race">race date</option></select><label for="m1">Date</label><input id="m1" name="date" type="date" value="${next}"><p class="small soft" style="margin-top:6px">The plan runs 18 weeks, Monday to Sunday, and race day is the final Sunday. Other dates move to the matching week.</p><div class="two"><div><label for="m2">Units</label><select id="m2" name="unit"><option value="mi" ${m.unit === 'mi' ? 'selected' : ''}>miles</option><option value="km" ${m.unit === 'km' ? 'selected' : ''}>km</option></select></div><div><label for="m3">Goal time</label><select id="m3" name="goal">${['4:30', '4:45', '5:00', '5:30', '6:00'].map(g => `<option ${g === m.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></div></div>`, fd => {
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
    const who = this.who, key = this.key(who); if (!key) throw new Error('Add a free API key in Settings first.');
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
  return `Free minutes: ${S.profile.capWeek} on weekdays, ${S.profile.capEnd} on weekend days.\nAlready planned minutes Mon to Sun: ${load.join(', ')}.\nLast 14 days: ${two.clear} days cleared, ${two.open} missed, ${two.done} missions done.\nActive missions:\n${C.live(S.quests).filter(q => !q.archived).map(q => { const r = q.times ? null : C.rate(S, q, today); return `- ${q.name}, ${q.min} min, ${when(q)}${r && r.due ? `, done ${r.did} of ${r.due}` : ''}`; }).join('\n') || '- none'}\n${C.inPlan(S, today) ? `Marathon training week ${w + 1} of 18: ${C.schedule(S).filter(x => x.week === w || x.week === w + 1).map(x => `${DAYS[x.day]} ${x.name}`).join('; ')}.` : m.start > today ? `An 18 week beginner marathon plan starts ${m.start}.` : 'No marathon plan running.'}`;
};
const coachPrompt = (goal, track, note) => `You plan realistic habits for one busy adult. Today is ${long(today)}.
${context()}

Goal: ${goal} (track: ${track}).
${note ? 'What they added: ' + note : ''}

Suggest 2 to 4 missions and 3 to 5 milestones for this goal.
Rules:
- Each mission is one concrete action with a visible finish. Not "work on thesis" but "write 150 words of the methods section".
- Fit inside the free minutes that remain. Prefer 15 to 45 minutes. Fewer, smaller missions beat ambitious ones.
- Use exact days for habits, or timesPerWeek for things that can float. Leave at least one day a week free of this goal.
- Give each a minimum version that takes 5 to 10 minutes on a bad day.
- If recent completion is low, start smaller than they ask for.
- No extra running and no hard leg work near long runs or speed sessions. No diets, calorie targets, fasting, or medical advice.
- Milestones are outcomes they can check off, in order, the first reachable within two weeks.
- Plain words. No hype.

Reply with JSON only:
{"missions":[{"name":"","minutes":25,"effort":"light|steady|hard","days":[0,2,4],"timesPerWeek":0,"minimum":"","minimumMinutes":5,"physical":false,"why":""}],"milestones":[""]}
days: 0 is Monday, 6 is Sunday. Use an empty days list when timesPerWeek is set.`;
const coachForm = () => {
  const gs = C.live(S.goals).filter(g => !g.archived);
  form('Ask the coach', `<p class="soft">It sees your free time, current missions, recent completion and marathon week. It never sees your journal from here.</p>${AI.key() ? '' : '<div class="note warn" style="margin-top:12px">You need a free API key first. <button type="button" class="link" data-a="settings">Open settings</button></div>'}<label for="c1">For which goal?</label><select id="c1" name="g"><option value="">A new goal</option>${gs.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select><label for="c2">Name the new goal, or say what you need</label><textarea id="c2" name="t" rows="3" maxlength="600" placeholder="For example: finish the related work section by the end of January"></textarea><label for="c3">Track, for a new goal</label><select id="c3" name="track">${Object.entries(C.TRACKS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>`, fd => {
    const g = S.goals[fd.get('g')], t = fd.get('t').trim(); if (!g && !t) return 'Describe the new goal.'; if (!AI.key()) return 'Add a free API key in Settings first.';
    const track = g ? g.track : fd.get('track'); open('<h2>Planning around your week</h2><p class="soft" style="margin-top:8px">This can take up to a minute.</p><div class="foot"><button class="btn" data-a="close">Cancel</button></div>');
    const job = ui.job = C.uid();
    AI.ask(coachPrompt(g ? g.name : t, C.TRACKS[track], g ? t : ''), true).then(raw => { if (ui.job !== job || !dlg.open) return; const v = C.vet(raw, S); if (!v.quests.length && !v.milestones.length) throw new Error('The coach had no usable suggestions. Add more detail and try again.'); ui.coach = Object.assign(v, { gid: g && g.id, name: t.slice(0, 80), track }); coachResult(); }).catch(e => { if (ui.job === job && dlg.open) open(`<h2>No plan this time</h2><p class="err" style="margin-top:8px">${esc(e.message)}</p><div class="foot"><button class="btn go" data-a="coach">Try again</button><button class="btn" data-a="close">Close</button></div>`); });
  }, '', 'Get suggestions');
};
const coachResult = () => {
  const v = ui.coach;
  form('Suggested plan', `<p class="soft">Keep only what you would do on an average day.</p>${v.quests.map((q, i) => q.skip ? `<p class="small soft" style="margin-top:12px">${esc(q.name)}. ${esc(q.note)}</p>` : `<label class="chk"><input type="checkbox" name="q" value="${i}" checked><span><b>${esc(q.name)}</b><br><span class="small soft">${q.min} min, ${when(q)}. ${esc(q.why)}${q.floorName ? ` Minimum: ${esc(q.floorName)}.` : ''} ${esc(q.note)}</span></span></label>`).join('')}${v.milestones.length ? `<h3 style="margin-top:20px">Milestones</h3>${v.milestones.map((m, i) => `<label class="chk"><input type="checkbox" name="m" value="${i}" checked><span>${esc(m)}</span></label>`).join('')}` : ''}`, fd => {
    let gid = v.gid; if (!gid) { gid = C.uid(); S.goals[gid] = { id: gid, name: v.name, track: v.track, why: '', due: '', ms: {} }; }
    fd.getAll('m').forEach((i, n) => { S.goals[gid].ms[C.uid() + n] = { text: v.milestones[i], n: Object.keys(S.goals[gid].ms).length, u: now() }; }); touch('goals/' + gid);
    fd.getAll('q').forEach(i => { const q = v.quests[i], id = C.uid() + i; S.quests[id] = { id, goalId: gid, from: today, name: q.name, min: q.min, effort: q.effort, days: q.days, times: q.times, floor: q.floor, floorName: q.floorName, phys: q.phys }; touch('quests/' + id); });
    close(); ui.tab = 'goals'; render(); toast('Added to your goals');
  }, '', 'Add selected');
};
const review = async withText => {
  const mon = C.monday(today), from = C.dow(today) < 2 ? C.add(mon, -7) : mon, w = C.summary(S, from, today, today);
  ui.busy = true; ui.err = ui.review = ''; render();
  let text = ''; if (withText) for (let k = from; k <= today; k = C.add(k, 1)) { const j = S.journal[k]; if (C.wrote(j)) text += `\n${long(k)}: ${[j.text, j.win && 'Win: ' + j.win, j.lesson && 'Change: ' + j.lesson].filter(Boolean).join(' ')}`; }
  try {
    ui.review = await AI.ask(`You are a calm, honest coach. Review this person's week from ${from} to ${today}.\n${context()}\nThis period: ${w.clear} days cleared, ${w.open} missed, ${w.done} missions, minutes by track ${JSON.stringify(w.min)}, distance ${w.dist.toFixed(1)} ${S.marathon.unit}, average mood ${w.mood ? w.mood.toFixed(1) : 'not logged'} of 5, sleep ${w.sleep ? w.sleep.toFixed(1) : 'not logged'} hours.\n${text ? 'Their journal:' + text.slice(0, 8000) : ''}\n\nWrite under 130 words, plain text, no markdown. Say what worked, name one honest pattern in the data, and give one small change for next week. If there is little data, say so and do not guess. Do not diagnose or give medical advice. If the journal shows serious distress, drop the review and gently encourage them to talk to someone they trust or a professional.`);
  } catch (e) { ui.err = e.message; }
  ui.busy = false; render();
};

/* ---------- cloud sync: private to your Google account ---------- */
const Cloud = {
  can: /^https?:$/.test(location.protocol), state: 'off', user: null, dirty: new Set(), ready: false,
  cfg: { apiKey: 'AIzaSyDzvQ0wLtKtRpuo52wAskXql6l2euhyOSY', authDomain: 'arise-458dd.firebaseapp.com', databaseURL: 'https://arise-458dd-default-rtdb.firebaseio.com/', projectId: 'arise-458dd', storageBucket: 'arise-458dd.firebasestorage.app', messagingSenderId: '127998350027', appId: '1:127998350027:web:408ec32bf4c655ab19014e' },
  load() {
    if (!this.can) return Promise.reject(new Error('Sync works on the web address, not on a file opened from disk.'));
    return this.mods = this.mods || Promise.all(['app', 'auth', 'database'].map(m => import(`https://www.gstatic.com/firebasejs/10.12.0/firebase-${m}.js`))).then(([a, b, d]) => {
      const app = a.initializeApp(this.cfg); this.a = b; this.d = d; this.auth = b.getAuth(app); this.db = d.getDatabase(app);
      b.onAuthStateChanged(this.auth, u => { this.user = u; if (this.stop) { this.stop(); this.stop = null; } this.ready = false; if (u) this.join(u); else { this.state = 'off'; } });
    }).catch(e => { this.mods = null; throw new Error('Could not load sync. Check your connection.'); });
  },
  async signIn() { try { await this.load(); await this.a.signInWithPopup(this.auth, new this.a.GoogleAuthProvider()); } catch (e) { toast(e.code === 'auth/operation-not-allowed' || e.code === 'auth/configuration-not-found' ? 'Turn on Google sign-in in Firebase first. See README.' : e.code === 'auth/unauthorized-domain' ? 'Add this web address in Firebase first. See README.' : e.code === 'auth/popup-closed-by-user' ? 'Sign-in cancelled.' : e.message); } },
  async signOut() { store.del('arise_sync'); if (this.auth) await this.a.signOut(this.auth); this.state = 'off'; },
  async join(u) {
    const last = store.get('arise_uid');
    if (last && last !== u.uid) { await this.signOut(); return toast('This browser holds another account\'s data. Export it and reset before switching.'); }
    store.set('arise_uid', u.uid); store.set('arise_sync', '1'); this.state = 'saving';
    const ref = this.d.ref(this.db, 'users/' + u.uid);
    this.stop = this.d.onValue(ref, async snap => {
      const first = !this.ready, remote = snap.val();
      if (first && !remote && !S.legacy.u) { try { const o = (await this.d.get(this.d.ref(this.db, 'arise/state'))).val(); if (o) { const setup = S.profile.setup; migrated = o; S = C.merge(C.migrate(o, today), S); S.profile.setup = setup; } } catch (e) {} }
      if (remote) S = C.merge(S, remote);
      persist(); this.ready = true;
      if (first) { try { await this.d.set(ref, JSON.parse(JSON.stringify(S))); this.state = 'on'; } catch (e) { this.state = 'error'; } } else if (!this.dirty.size) this.state = 'on';
      if (!typing() && !dlg.open) render();
    }, () => { this.state = 'error'; toast('The cloud refused access. Check the database rules in README.'); });
  },
  queue(p) { if (!this.user) return; this.dirty.add(p); this.state = 'saving'; clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 1200); },
  async flush() {
    if (!this.ready || !this.dirty.size) return; const ps = [...this.dirty], up = {}; this.dirty.clear();
    ps.forEach(p => { const [a, b] = p.split('/'), r = b ? S[a][b] : S[a]; if (r) up[p] = JSON.parse(JSON.stringify(r)); });
    try { await this.d.update(this.d.ref(this.db, 'users/' + this.user.uid), up); if (!this.dirty.size) this.state = 'on'; } catch (e) { ps.forEach(p => this.dirty.add(p)); this.state = 'error'; }
  }
};
if (Cloud.can && store.get('arise_sync')) Cloud.load().catch(() => {});

const settings = () => {
  if (Cloud.can) Cloud.load().catch(() => {});
  const w = AI.who, p = S.profile;
  form('Settings', `<label for="s1">Name</label><input id="s1" name="name" maxlength="30" value="${esc(p.name)}"><div class="two"><div><label for="s2">Weekday minutes</label><input id="s2" name="capWeek" type="number" min="15" max="600" value="${p.capWeek}"></div><div><label for="s3">Weekend minutes</label><input id="s3" name="capEnd" type="number" min="15" max="600" value="${p.capEnd}"></div></div><label class="chk"><input type="checkbox" name="virtues" ${p.virtues ? 'checked' : ''}><span>Ask about the four Stoic virtues in the journal</span></label>
  <h3 style="margin-top:26px">AI coach</h3><label for="s4">Service</label><select id="s4" name="who">${Object.entries(AI.list).map(([k, v]) => `<option value="${k}" ${k === w ? 'selected' : ''}>${v.name}, ${v.models[0]}</option>`).join('')}</select>
  ${Object.entries(AI.list).map(([k, v]) => `<label for="k-${k}">${v.name} key (<a href="${v.link}" target="_blank" rel="noopener" style="color:var(--sys)">get one free</a>)</label><input id="k-${k}" name="key_${k}" type="password" autocomplete="off" value="${esc(AI.key(k))}">`).join('')}
  <label for="s5">Use a different model, optional</label><input id="s5" name="model" value="${esc(store.get('arise_model_' + w))}" placeholder="Model ID"><p class="small soft" style="margin-top:6px">Keys stay in this browser. They are never synced or included in backups. If a model is retired, the coach tries the next one by itself.</p>
  <h3 style="margin-top:26px">Sync</h3><p class="soft">${!Cloud.can ? 'Open the app from its web address to sync. Opened from disk, it saves in this browser only.' : Cloud.user ? `Signed in as ${esc(Cloud.user.email)}. ${{ on: 'Up to date.', saving: 'Saving.', error: 'Not saving to the cloud. Check the database rules in README.' }[Cloud.state] || ''}` : 'Sign in to use the same data on your phone and laptop.'}</p>${Cloud.can ? `<button type="button" class="btn" style="margin-top:8px" data-a="${Cloud.user ? 'signout' : 'signin'}">${Cloud.user ? 'Sign out' : 'Sign in with Google'}</button>` : ''}
  <h3 style="margin-top:26px">Your data</h3><div class="row" style="margin-top:8px"><button type="button" class="mini" data-a="export">Export backup</button><button type="button" class="mini" data-a="import">Import backup or plan</button><button type="button" class="link bad" data-a="reset">Erase this browser</button></div>`, fd => {
    const cw = +fd.get('capWeek'), ce = +fd.get('capEnd'); if (!(cw >= 15 && cw <= 600 && ce >= 15 && ce <= 600)) return 'Minutes must be between 15 and 600.';
    Object.assign(p, { name: fd.get('name').trim(), capWeek: cw, capEnd: ce, virtues: !!fd.get('virtues') }); touch('profile');
    store.set('arise_ai', fd.get('who')); Object.keys(AI.list).forEach(k => { const v = fd.get('key_' + k).trim(); v ? store.set('arise_key_' + k, v) : store.del('arise_key_' + k); if (k === 'groq') store.del('arise_groq_key'); }); if (fd.get('who') === w) store.set('arise_model_' + w, fd.get('model').trim());
    close(); render(); toast('Saved');
  });
};
const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const importFile = () => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.js,application/json,text/javascript';
  i.onchange = async () => { try {
    const t = await i.files[0].text(); let o = null; try { o = JSON.parse(t); } catch (e) {}
    if (o && o.v === 4) { S = C.merge(S, o); Cloud.pushAll(); toast('Backup merged'); }
    else if (o && o.totalXP != null) { S = C.merge(S, C.migrate(o, today)); Cloud.pushAll(); toast('Old data brought in'); }
    else { S.plan = { json: JSON.stringify(C.parsePlanFile(t)), u: now() }; touch('plan'); toast('Marathon plan ready'); }
    persist(); close(); render();
  } catch (e) { toast('That file is not an ARISE backup or marathon plan.'); } };
  i.click();
};
Cloud.pushAll = () => { C.SINGLES.forEach(k => Cloud.queue(k)); C.MAPS.forEach(k => Object.keys(S[k]).forEach(id => Cloud.queue(k + '/' + id))); };

/* ---------- actions ---------- */
const setDone = (id, level) => change(() => {
  const k = ui.day, q = S.quests[id], d = S.days[k] = S.days[k] || { done: {} }, cur = d.done[id];
  if (cur && !cur.off && !level) { d.done[id] = Object.assign({}, cur, { off: true, u: now() }); return; }
  const xp = C.xpFor(q.min, q.effort), x = level ? Math.max(5, Math.round(xp / 10) * 5) : xp;
  d.done[id] = { x, m: level ? Math.min(q.floor || 5, q.min) : q.min, l: level || 'full', n: q.name, g: q.goalId, u: now() }; return `${x} XP`;
}, ui.day);
const A = {
  close, coach: coachForm, settings, import: importFile, msetup: marathonForm,
  tab: v => { ui.tab = v; ui.err = ''; if (v === 'today') ui.day = today; if (v === 'journal') { ui.jday = today; ui.cal = today.slice(0, 7); } render(); scrollTo(0, 0); },
  day: v => { ui.day = C.add(ui.day, +v); render(); },
  tick: v => setDone(v), floor: v => setDone(v, 'min'),
  one: () => change(() => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }, on = d.done.one && !d.done.one.off; d.done.one = { x: 20, m: 0, l: 'full', n: (S.journal[C.add(ui.day, -1)] || {}).tomorrow || '', off: !!on, u: now() }; return on ? '' : '20 XP'; }, ui.day),
  pause: () => change(() => { const d = S.days[ui.day] = S.days[ui.day] || { done: {} }; d.pause = !d.pause; return d.pause ? 'Paused. Your streak is safe.' : 'Resumed'; }, ui.day),
  tune: (v, b) => { const q = S.quests[v], n = +b.dataset.n; if (n) q.min = n; q.tuned = today; touch('quests/' + v); render(); toast(n ? `Now ${n} minutes` : 'Kept as it is'); },
  editq: (v, b) => questForm(v, b.dataset.g), editg: v => goalForm(v),
  delq: v => { S.quests[v].del = true; touch('quests/' + v); close(); render(); toast('Mission removed. Past XP stays.'); },
  archg: v => { S.goals[v].archived = !S.goals[v].archived; touch('goals/' + v); close(); render(); },
  delg: v => sure('Delete this goal and its missions? Past XP stays.', 'Delete goal', () => { S.goals[v].del = true; touch('goals/' + v); C.live(S.quests).filter(q => q.goalId === v).forEach(q => { q.del = true; touch('quests/' + q.id); }); render(); }),
  addms: v => form('Add milestone', '<label for="x1">What will be true when it is done?</label><input id="x1" name="t" maxlength="100">', fd => { const t = fd.get('t').trim(); if (!t) return 'Describe the milestone.'; const g = S.goals[v]; g.ms[C.uid()] = { text: t, n: Object.keys(g.ms).length, u: now() }; touch('goals/' + v); close(); render(); }),
  ms: (v, b) => { const id = b.dataset.n, m = S.goals[v].ms[id], key = `ms_${v}_${id}`, was = m.done; change(() => { const k = was || today, d = S.days[k] = S.days[k] || { done: {} }; m.done = was ? '' : today; m.u = now(); d.done[key] = { x: C.MILESTONE_XP, m: 0, ms: true, n: m.text, g: v, off: !!was, u: now() }; touch('goals/' + v); return was ? '' : `Milestone done. ${C.MILESTONE_XP} XP`; }, was || today); },
  week: v => { ui.week = +v; render(); }, run: v => runForm(v),
  delrun: v => { const r = S.runs[v]; close(); change(() => { r.del = true; touch('runs/' + v); }, r.date, (C.schedule(S).find(x => x.key === v) || {}).date); },
  move: v => { const x = C.schedule(S).find(s => s.key === v), busy = d => C.schedule(S).filter(s => s.week === x.week && s.day === d && s.key !== v).map(s => s.name).join(', '); form('Move session', `<p class="soft">${esc(x.name)}. Avoid putting two hard days side by side.</p><label for="v1">To</label><select id="v1" name="d">${DAYS.map((d, i) => `<option value="${i}" ${i === x.day ? 'selected' : ''}>${d}${busy(i) ? ` (has ${esc(busy(i))})` : ''}</option>`).join('')}</select>`, fd => { S.marathon.moves[v] = +fd.get('d'); touch('marathon'); close(); render(); const near = C.schedule(S).some(s => s.key !== v && s.load === 'H' && x.load === 'H' && Math.abs(C.diff(s.date, C.add(S.marathon.start, x.week * 7 + +fd.get('d')))) === 1); toast(near ? 'Moved, but that makes two hard days in a row.' : 'Session moved'); }, '', 'Move'); },
  mclear: () => sure('Take the plan off your calendar? Logged runs stay.', 'Take it off', () => { S.marathon.start = ''; touch('marathon'); render(); }),
  write: v => { ui.tab = 'journal'; ui.jday = v; ui.cal = v.slice(0, 7); render(); scrollTo(0, 0); },
  cal: v => { const d = C.parse(ui.cal + '-01'); d.setMonth(d.getMonth() + +v); ui.cal = C.key(d).slice(0, 7); render(); },
  scale: (v, b) => { const j = entry(); j[v] = +j[v] === +b.dataset.n ? 0 : +b.dataset.n; touch('journal/' + ui.jday); render(); },
  virtue: v => { const j = entry(); j.virtues[v] = !j.virtues[v]; touch('journal/' + ui.jday); render(); },
  jdel: () => sure('Delete this entry?', 'Delete entry', () => { S.journal[ui.jday] = { del: true, virtues: {} }; touch('journal/' + ui.jday); render(); }),
  review: () => review($('#incl') && $('#incl').checked),
  signin: () => Cloud.signIn(), signout: () => Cloud.signOut().then(() => { close(); render(); }),
  export: () => { persist(); download(`arise-backup-${today}.json`, JSON.stringify(S, null, 1), 'application/json'); },
  exportmd: () => download('arise-journal.md', Object.keys(S.journal).filter(k => !S.journal[k].del).sort().map(k => { const j = S.journal[k]; return `## ${long(k, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}\n\n${j.mood ? `Mood ${j.mood}/5\n\n` : ''}${[j.text, j.win && 'Win: ' + j.win, j.lesson && 'Do differently: ' + j.lesson, j.tomorrow && 'Tomorrow: ' + j.tomorrow].filter(Boolean).join('\n\n')}\n`; }).join('\n'), 'text/markdown'),
  reset: () => sure('Erase everything saved in this browser? Export a backup first. Cloud data is not touched.', 'Erase', async () => { await Cloud.signOut().catch(() => {}); clearTimeout(saveT); [KEY, 'arise_v3', 'arise_uid'].forEach(store.del); S = C.fresh(); migrated = null; if (planFile) S.plan = { json: planFile, u: now() }; ui.tab = 'today'; render(); })
};
const entry = () => { let j = S.journal[ui.jday]; if (!j || j.del) j = S.journal[ui.jday] = { virtues: {} }; return j; };
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && A[b.dataset.a]) A[b.dataset.a](b.dataset.v, b); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.j) { const j = entry(), had = C.wrote(j); j[t.dataset.j] = t.dataset.j === 'sleep' ? Math.min(16, Math.max(0, +t.value || 0)) : t.value; touch('journal/' + ui.jday); $('#jstate').textContent = 'Saved'; if (had !== C.wrote(j)) top(); }
  else if (t.dataset.r) { S.rewards[t.dataset.r] = t.value; touch('rewards'); }
  else if (t.id === 'find') { ui.find = t.value; $('#found').innerHTML = results(); }
});
document.addEventListener('change', e => { if (e.target.dataset.j) { const n = C.earned(S, today).filter(id => !S.ach[id]); n.forEach(id => { S.ach[id] = { on: today }; touch('ach/' + id); }); if (n.length) toast('Achievement: ' + C.ACH.find(a => a[0] === n[0])[1]); } });
document.addEventListener('submit', e => {
  if (e.target.id !== 'setup') return; e.preventDefault(); const fd = new FormData(e.target), cw = +fd.get('capWeek'), ce = +fd.get('capEnd');
  if (!(cw >= 15 && cw <= 600 && ce >= 15 && ce <= 600)) { $('#serr').textContent = 'Minutes must be between 15 and 600.'; return; }
  Object.assign(S.profile, { name: fd.get('name').trim(), capWeek: cw, capEnd: ce, setup: true }); if (fd.get('start')) { S.marathon.start = C.monday(fd.get('start')); touch('marathon'); } fd.getAll('track').forEach(t => C.addStarter(S, t, today, now()));
  touch('profile'); Cloud.pushAll(); persist(); ui.tab = 'today'; render(); scrollTo(0, 0);
});

render();
if (Cloud.can && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
