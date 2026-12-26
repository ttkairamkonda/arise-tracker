/* ARISE engine. Pure logic, no page access, so it can be tested with `node test.js`. */
(function (root) {
'use strict';
const C = {};

/* ---------- dates: always the local calendar day ---------- */
const pad = n => String(n).padStart(2, '0');
C.key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
C.parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
C.add = (k, n) => { const d = C.parse(k); d.setDate(d.getDate() + n); return C.key(d); };
C.diff = (a, b) => Math.round((C.parse(b) - C.parse(a)) / 864e5);
C.dow = k => (C.parse(k).getDay() + 6) % 7;            // Monday = 0
C.monday = k => C.add(k, -C.dow(k));
C.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

C.TRACKS = {
  research: 'Research', study: 'Study', fitness: 'Fitness', marathon: 'Marathon', mind: 'Mind', life: 'Life'
};
C.EFFORT = { light: 0.6, steady: 1, hard: 1.4 };
C.RANKS = [
  { rank: 'E', title: 'The Weakest', xp: 0, old: 0, reward: 'Favorite meal' },
  { rank: 'D', title: 'Gate Raider', xp: 1500, old: 10000, reward: 'A trip, solo or with friends' },
  { rank: 'C', title: 'Dungeon Breaker', xp: 6000, old: 35000, reward: 'The watch' },
  { rank: 'B', title: 'Shadow Walker', xp: 15000, old: 90000, reward: 'Something you have wanted for months' },
  { rank: 'A', title: "Monarch's Blade", xp: 30000, old: 200000, reward: 'The motorbike' },
  { rank: 'S', title: 'Shadow Monarch', xp: 55000, old: 420000, reward: 'The international trip' }
];
C.CLEAR = 0.6; C.JOURNAL_XP = 10; C.MILESTONE_XP = 100; C.EDIT_DAYS = 7;

C.fresh = () => ({
  v: 4,
  profile: { name: '', capWeek: 90, capEnd: 120, virtues: true, setup: false, u: 0 },
  marathon: { start: '', unit: 'mi', goal: '5:00', moves: {}, u: 0 },
  legacy: { xp: 0, streak: 0, last: '', u: 0 },
  plan: { json: '', u: 0 },
  rewards: { u: 0 },
  goals: {}, quests: {}, days: {}, journal: {}, runs: {}, ach: {}
});
C.SINGLES = ['profile', 'marathon', 'legacy', 'plan', 'rewards'];
C.MAPS = ['goals', 'quests', 'days', 'journal', 'runs', 'ach'];

/* Cloud storage drops empty lists and objects, so every load goes through here. */
C.normalise = s => {
  const f = C.fresh(); s = s || {};
  C.SINGLES.forEach(k => Object.assign(f[k], s[k] || {}));
  C.MAPS.forEach(k => { f[k] = Object.assign({}, s[k] || {}); });
  f.marathon.moves = f.marathon.moves || {};
  Object.values(f.goals).forEach(g => { g.ms = g.ms || {}; });
  Object.values(f.quests).forEach(q => { q.days = Object.values(q.days || []).filter(n => n != null).map(Number); });
  Object.values(f.days).forEach(d => { d.done = d.done || {}; });
  Object.values(f.journal).forEach(j => { j.virtues = j.virtues || {}; });
  return f;
};

/* Newest edit wins per record; a day's ticks and a goal's milestones merge one by one. */
C.merge = (a, b) => {
  a = C.normalise(a); b = C.normalise(b);
  const out = C.fresh(), newer = (x, y) => (!x ? y : !y ? x : (y.u || 0) > (x.u || 0) ? y : x);
  C.SINGLES.forEach(k => { out[k] = newer(a[k], b[k]); });
  C.MAPS.forEach(k => {
    new Set([...Object.keys(a[k]), ...Object.keys(b[k])]).forEach(id => {
      const x = a[k][id], y = b[k][id]; let r = newer(x, y);
      const sub = k === 'days' ? 'done' : k === 'goals' ? 'ms' : null;
      if (sub && x && y) {
        const m = {};
        new Set([...Object.keys(x[sub]), ...Object.keys(y[sub])]).forEach(i => { m[i] = newer(x[sub][i], y[sub][i]); });
        r = Object.assign({}, r, { [sub]: m });
      }
      out[k][id] = r;
    });
  });
  return C.normalise(out);
};

/* ---------- XP and ranks: always recomputed from the record, so it cannot be farmed or drift ---------- */
C.xpFor = (min, effort) => Math.max(5, Math.round(min * (C.EFFORT[effort] || 1) / 5) * 5);
C.live = map => Object.values(map).filter(x => x && !x.del);
C.doneOn = (s, k) => Object.entries((s.days[k] || {}).done || {}).filter(([, d]) => !d.off).map(([id, d]) => Object.assign({ id }, d));
C.runsOn = (s, k) => Object.entries(s.runs).filter(([, r]) => !r.del && r.date === k).map(([id, r]) => Object.assign({ id }, r));
C.wrote = j => !!j && !j.del && ['text', 'win', 'lesson', 'tomorrow'].some(f => (j[f] || '').trim().length > 2);
C.dayXP = (s, k) => C.doneOn(s, k).reduce((t, d) => t + (d.x || 0), 0) + C.runsOn(s, k).reduce((t, r) => t + (r.x || 0), 0) + (C.wrote(s.journal[k]) ? C.JOURNAL_XP : 0);
C.allDates = s => [...new Set([...Object.keys(s.days), ...Object.keys(s.journal), ...Object.values(s.runs).filter(r => !r.del).map(r => r.date)])].sort();
C.totalXP = s => (s.legacy.xp || 0) + C.allDates(s).reduce((t, k) => t + C.dayXP(s, k), 0);
C.level = xp => { const n = Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2), at = i => 50 * i * (i - 1); return { n, into: xp - at(n), need: at(n + 1) - at(n) }; };
C.rankIdx = xp => { let i = 0; C.RANKS.forEach((r, n) => { if (xp >= r.xp) i = n; }); return i; };

/* ---------- marathon plan ---------- */
C.parsePlanFile = text => {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  const p = JSON.parse(text.slice(a, b + 1));
  if (!p.mi || !p.km || !Array.isArray(p.mi.weeks)) throw new Error('That file is not a marathon plan.');
  return p;
};
const secs = t => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
const mid = r => r.split('-').map(secs).reduce((a, b) => a + b) / 120;   // minutes per unit
C.parseSession = (code, unit, pace) => {
  const [easy, mp, fast] = pace ? pace.map(mid) : [12, 11.5, 10];
  const r5 = n => Math.round(n / 5) * 5;
  let m;
  if (code === 'S') return { type: 'strength', name: 'Strength training', detail: '30 minutes: squats, lunges, bridges, calf raises, planks', min: 30, dist: 0 };
  if ((m = code.match(/^E([\d.]+)$/))) return { type: 'easy', name: `Easy run, ${m[1]} ${unit}`, detail: 'You should be able to hold a conversation', min: r5(m[1] * easy), dist: +m[1] };
  if ((m = code.match(/^T([\d.]+)\+(\d+)$/))) return { type: 'strides', name: `Easy run with strides, ${m[1]} ${unit}`, detail: `Add ${m[2]} strides of 20 seconds in the second half`, min: r5(m[1] * easy + +m[2]), dist: +m[1] };
  if ((m = code.match(/^L([\d.]+)(?::(.+))?$/))) {
    let min = m[1] * easy;
    if (m[2]) min = m[2].split(',').reduce((t, p) => { const [n, k] = p.trim().split(' '); return t + n * (k === 'MP' ? mp : easy); }, 0);
    return { type: 'long', name: `Long run, ${m[1]} ${unit}`, detail: m[2] ? m[2].replace(/(\d+) (easy|MP)/g, `$1 ${unit} $2`) : 'All at easy pace', min: r5(min), dist: +m[1] };
  }
  if ((m = code.match(/^I(\d+)x(.+)$/))) {
    const w = m[2], isMP = / MP$/.test(w), what = w.replace(' MP', '');
    const perKm = unit === 'mi' ? fast / 1.609 : fast;
    const each = /min/.test(what) ? parseFloat(what) : /mile/.test(what) ? perKm * 1.609 : parseFloat(what) / 1000 * perKm;
    return { type: 'speed', name: `Speed session, ${m[1]} x ${what}`, detail: `10 min easy, then ${m[1]} x ${what} at ${isMP ? 'marathon' : 'interval'} pace with 2 min walks, then 10 min easy`, min: r5(20 + m[1] * (each + 2)), dist: 0 };
  }
  if ((m = code.match(/^R([\d.]+)$/))) return { type: 'race', name: 'Race day', detail: `The marathon, ${m[1]} ${unit}`, min: r5(m[1] * mp), dist: +m[1] };
  throw new Error('Unknown session ' + code);
};
C.planOf = s => { if (!s.plan.json) return null; try { return JSON.parse(s.plan.json); } catch (e) { return null; } };
let memo = {};
C.schedule = s => {
  const m = s.marathon, id = [s.plan.json.length, s.plan.u, m.unit, m.goal, m.start, JSON.stringify(m.moves)].join('|');
  if (memo.id === id) return memo.v;
  const p = C.planOf(s); let v = [];
  if (p) p[m.unit].weeks.forEach((row, w) => row.split('|').forEach((cell, d) => {
    cell = cell.trim(); if (cell === '-') return;
    cell.split('&').forEach((code, n) => {
      const key = `w${w + 1}d${d + 1}${n ? 'b' : ''}`, x = C.parseSession(code, m.unit, p.paces[m.unit][m.goal]);
      const day = m.moves[key] != null ? m.moves[key] : d;
      const L = code === 'S' ? 'M' : p[m.unit].loads[w][d];
      v.push(Object.assign(x, { key, week: w, day, planned: d, load: L, date: m.start ? C.add(m.start, w * 7 + day) : '', xp: x.type === 'race' ? 500 : C.xpFor(x.min, L === 'H' ? 'hard' : 'steady') }));
    });
  }));
  memo = { id, v }; return v;
};
C.sessionsOn = (s, k) => s.marathon.start ? C.schedule(s).filter(x => x.date === k) : [];
C.raceDate = start => C.add(start, 17 * 7 + 6);
C.planWeek = (s, k) => s.marathon.start ? Math.floor(C.diff(s.marathon.start, C.monday(k)) / 7) : -1;
C.inPlan = (s, k) => { const w = C.planWeek(s, k); return !!s.plan.json && w >= 0 && w < 18; };

/* ---------- missions for a day ---------- */
C.weekCount = (s, qid, k) => { const m = C.monday(k); let n = 0; for (let i = 0; i < 7; i++) { const d = ((s.days[C.add(m, i)] || {}).done || {})[qid]; if (d && !d.off) n++; } return n; };
C.board = (s, k) => {
  const dow = C.dow(k), runs = C.sessionsOn(s, k), inPlan = C.inPlan(s, k);
  const hard = runs.some(r => r.load === 'H'), rest = inPlan && !runs.length;
  const qs = C.live(s.quests).filter(q => !q.archived && (q.from || '') <= k && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del);
  const isDone = q => { const d = ((s.days[k] || {}).done || {})[q.id]; return d && !d.off ? d : null; };
  const fixed = [], flex = [];
  qs.forEach(q => {
    const row = { q, done: isDone(q) };
    if (q.times) { row.n = C.weekCount(s, q.id, k); if (row.n < q.times || row.done) flex.push(row); return; }
    if (!q.days.includes(dow) && !row.done) return;
    if (q.phys && (hard || rest)) { row.optional = true; row.why = rest ? 'Rest day in your marathon plan' : 'Hard run today, so this can wait'; }
    fixed.push(row);
  });
  const sessions = runs.map(r => ({ r, done: s.runs[r.key] && !s.runs[r.key].del ? s.runs[r.key] : null }));
  const required = fixed.filter(x => !x.optional), need = required.length + sessions.length;
  const extra = fixed.filter(x => x.optional && x.done).length + flex.filter(x => x.done).length + C.doneOn(s, k).filter(d => d.id === 'one').length + C.runsOn(s, k).filter(r => r.type === 'free').length;
  const got = required.filter(x => x.done).length + sessions.filter(x => x.done).length + extra;
  const minutes = required.reduce((t, x) => t + x.q.min, 0) + sessions.reduce((t, x) => t + x.r.min, 0);
  const target = Math.ceil(need * C.CLEAR);
  const pause = (s.days[k] || {}).pause;
  const status = pause || (!need && !got) ? 'rest' : got >= Math.max(1, target) ? 'clear' : 'open';
  return { fixed, flex, sessions, need, got, target, minutes, cap: dow > 4 ? s.profile.capEnd : s.profile.capWeek, status, hard, rest };
};
/* A past day keeps the result it was given at the time, so editing a mission later cannot rewrite history. */
C.status = (s, k, today) => { const d = s.days[k]; return k !== today && d && d.met ? d.met : C.board(s, k).status; };

C.streak = (s, today) => {
  const dates = C.allDates(s).filter(k => k <= today && (C.doneOn(s, k).length || C.runsOn(s, k).length || (s.days[k] || {}).pause));
  const first = dates[0] || today;
  let run = s.legacy.last && C.diff(s.legacy.last, first) <= 1 ? s.legacy.streak || 0 : 0;
  let best = run, shields = 1, cleared = 0, saved = [];
  for (let k = first; k <= today; k = C.add(k, 1)) {
    const st = C.status(s, k, today);
    if (st === 'clear') { run++; cleared++; if (run % 7 === 0 && shields < 2) shields++; }
    else if (st === 'open' && k !== today) { if (run && shields) { shields--; saved.push(k); } else run = 0; }
    best = Math.max(best, run);
  }
  return { run, best, shields, cleared, saved };
};

/* ---------- keeping missions realistic ---------- */
C.rate = (s, q, today, span) => {
  let due = 0, did = 0, full = 0;
  for (let i = 1; i <= (span || 21); i++) {
    const k = C.add(today, -i); if (k < (q.from || '') || (q.tuned && k < q.tuned) || (s.days[k] || {}).pause) continue;
    const d = ((s.days[k] || {}).done || {})[q.id], ok = d && !d.off;
    if (q.days.includes(C.dow(k))) due++; else if (!ok) continue;
    if (ok) { did++; if (d.l !== 'min') full++; }
  }
  return { due, did, full, pct: due ? Math.min(1, did / due) : 0 };
};
C.tuning = (s, today) => C.live(s.quests).filter(q => !q.archived && !q.times).map(q => {
  const r = C.rate(s, q, today), n5 = x => Math.max(5, Math.round(x / 5) * 5);
  if (r.due < 6) return null;
  if (r.pct < 0.45 && q.min > 5) return { q, r, to: Math.min(q.min - 5, n5(Math.max(q.floor || 5, q.min * 0.6))), dir: 'down' };
  if (r.pct >= 0.9 && r.full / r.did >= 0.8 && !q.phys && q.min < 90) return { q, r, to: Math.max(q.min + 5, n5(q.min * 1.15)), dir: 'up' };
  return null;
}).filter(Boolean);

/* Average planned minutes for one weekday/weekend day, without the marathon plan. */
C.typicalLoad = s => { const out = [0, 0, 0, 0, 0, 0, 0]; C.live(s.quests).filter(q => !q.archived && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del).forEach(q => { if (q.times) for (let i = 0; i < 7; i++) out[i] += q.min * q.times / 7; else q.days.forEach(d => { out[d] += q.min; }); }); return out.map(Math.round); };

/* Whatever an AI suggests is checked here before you see it. */
C.vet = (raw, s) => {
  const load = C.typicalLoad(s), caps = [0, 1, 2, 3, 4, 5, 6].map(d => d > 4 ? s.profile.capEnd : s.profile.capWeek);
  const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d; };
  const str = (v, len) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, len);
  const quests = (Array.isArray(raw && raw.missions) ? raw.missions : []).slice(0, 6).map(m => {
    const name = str(m && m.name, 60); if (!name) return null;
    let min = Math.max(5, Math.round(n(m.minutes, 5, 120, 25) / 5) * 5);
    const times = n(m.timesPerWeek, 0, 7, 0);
    let days = Array.isArray(m.days) ? [...new Set(m.days.map(Number).filter(d => d >= 0 && d < 7))].sort() : [];
    const flex = !days.length; let note = '';
    if (!flex) {
      const room = Math.min(...days.map(d => caps[d] - load[d]));
      if (room < 10) { const fit = days.filter(d => caps[d] - load[d] >= min); if (!fit.length) return { name, skip: true, note: 'Left out: those days are already full.' }; days = fit; note = 'Moved to the days that have room.'; }
      else if (min > room) { min = Math.floor(room / 5) * 5; note = `Shortened to ${min} min to fit your day.`; }
      days.forEach(d => { load[d] += min; });
    }
    return { name, min, effort: C.EFFORT[m.effort] ? m.effort : 'steady', days: flex ? [] : days, times: flex ? Math.max(1, times || 2) : 0, floor: Math.min(min, n(m.minimumMinutes, 5, 30, 5)), floorName: str(m.minimum, 80), phys: !!m.physical, why: str(m.why, 160), note };
  }).filter(Boolean);
  const milestones = (Array.isArray(raw && raw.milestones) ? raw.milestones : []).slice(0, 6).map(x => str(x && x.text || x, 100)).filter(Boolean);
  return { quests, milestones };
};

/* ---------- summary for any span ---------- */
C.summary = (s, from, to, today) => {
  const o = { xp: 0, clear: 0, open: 0, rest: 0, done: 0, dist: 0, runs: 0, min: {}, mood: [], energy: [], sleep: [], entries: 0 };
  for (let k = from; k <= to && k <= today; k = C.add(k, 1)) {
    o.xp += C.dayXP(s, k); const st = C.status(s, k, today); if (!(k === today && st === 'open')) o[st]++;
    C.doneOn(s, k).forEach(d => { if (d.ms) return; o.done++; const t = (s.goals[d.g] || {}).track || 'life'; o.min[t] = (o.min[t] || 0) + (d.m || 0); });
    C.runsOn(s, k).forEach(r => { o.done++; o.min.marathon = (o.min.marathon || 0) + (r.min || 0); if (r.dist) { o.runs++; o.dist += r.unit === s.marathon.unit ? +r.dist : r.dist * (s.marathon.unit === 'mi' ? 0.6214 : 1.609); } });
    const j = s.journal[k]; if (j && !j.del) { if (C.wrote(j)) o.entries++;['mood', 'energy', 'sleep'].forEach(f => { if (j[f]) o[f].push(+j[f]); }); }
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y) / a.length : null;
  return Object.assign(o, { mood: avg(o.mood), energy: avg(o.energy), sleep: avg(o.sleep) });
};

/* ---------- achievements: once earned, kept ---------- */
C.ACH = [
  ['first', 'First blood', 'Finish one mission', c => c.done >= 1],
  ['clear1', 'Gate cleared', 'Clear a full day', c => c.st.cleared >= 1],
  ['s7', 'One week', 'Reach a 7 day streak', c => c.st.best >= 7],
  ['s21', 'Three weeks', 'Reach a 21 day streak', c => c.st.best >= 21],
  ['s60', 'Sixty days', 'Reach a 60 day streak', c => c.st.best >= 60],
  ['s100', 'Century', 'Reach a 100 day streak', c => c.st.best >= 100],
  ['floor', 'Showed up anyway', 'Use the minimum version 10 times', c => c.floors >= 10],
  ['deep10', 'Deep work', '10 hours on research', c => (c.min.research || 0) >= 600],
  ['deep100', 'Hundred hours', '100 hours on research', c => (c.min.research || 0) >= 6000],
  ['study25', 'Scholar', '25 hours of study', c => (c.min.study || 0) >= 1500],
  ['ms1', 'Milestone', 'Complete a goal milestone', c => c.ms >= 1],
  ['ms10', 'Ten milestones', 'Complete 10 goal milestones', c => c.ms >= 10],
  ['j7', 'Chronicler', 'Write 7 journal entries', c => c.entries >= 7],
  ['j50', 'Fifty pages', 'Write 50 journal entries', c => c.entries >= 50],
  ['honest', 'Dark dungeon', 'Write on a day you rated 1 or 2', c => c.low >= 1],
  ['run1', 'First run', 'Log a run', c => c.runs >= 1],
  ['run10', 'Double digits', 'Run 10 miles or 16 km in one go', c => c.far >= 9.9],
  ['run20', 'The wall', 'Run 20 miles or 32 km in one go', c => c.far >= 19.8],
  ['race', 'Marathoner', 'Finish race day', c => c.race]
];
C.earned = (s, today) => {
  const c = { done: 0, floors: 0, ms: 0, entries: 0, low: 0, runs: 0, far: 0, race: false, min: {}, st: C.streak(s, today) };
  C.allDates(s).forEach(k => {
    C.doneOn(s, k).forEach(d => { if (d.ms) { c.ms++; return; } c.done++; if (d.l === 'min') c.floors++; const t = (s.goals[d.g] || {}).track; if (t) c.min[t] = (c.min[t] || 0) + d.m; });
    const j = s.journal[k]; if (C.wrote(j)) { c.entries++; if (j.mood && j.mood <= 2) c.low++; }
  });
  C.live(s.runs).forEach(r => { c.done++; if (r.dist) { c.runs++; c.far = Math.max(c.far, r.unit === 'km' ? r.dist * 0.6214 : +r.dist); } if (r.type === 'race') c.race = true; });
  return C.ACH.filter(a => a[3](c)).map(a => a[0]);
};

/* ---------- bringing in data from the old version ---------- */
C.migrate = (old, today) => {
  const s = C.fresh(), xp = Math.max(0, +old.totalXP || 0), R = C.RANKS, list = x => Object.values(x || {}).filter(Boolean);
  let i = 0; R.forEach((r, n) => { if (xp >= r.old) i = n; });
  s.legacy.xp = i === R.length - 1 ? R[i].xp : Math.round(R[i].xp + (xp - R[i].old) / (R[i + 1].old - R[i].old) * (R[i + 1].xp - R[i].xp));
  s.legacy.streak = +old.streak || 0; s.legacy.last = old.lastDate || ''; s.legacy.u = 1;
  const labels = { protein: 'protein goal', workout: 'workout', sleep: '8 hours sleep', reading: 'reading', deepwork: 'deep work', meditation: 'meditation', noJunk: 'clean eating', hydration: 'water' };
  const mood = { '⚡': 5, '💪': 4, '😐': 3, '😤': 2, '💀': 1 };
  list(old.journal).forEach(e => {
    if (!/^\d{4}-\d\d-\d\d$/.test(e.date || '')) return;
    const h = Object.keys(labels).filter(x => e.habits && e.habits[x]).map(x => labels[x]);
    s.journal[e.date] = { text: [e.text || '', h.length ? 'Habits done: ' + h.join(', ') + '.' : ''].filter(Boolean).join('\n\n'), mood: mood[e.mood] || 3, virtues: {}, old: true, u: 1 };
  });
  const dq = list(old.dailyQuests), wq = list(old.weeklyQuests);
  if (dq.length || wq.length) {
    s.goals.old = { id: 'old', name: 'Carried over', track: 'life', why: 'Missions from the old version. Edit or archive what no longer fits.', due: '', ms: {}, u: 1 };
    dq.forEach((q, n) => { const min = q.xp >= 100 ? 60 : q.xp >= 50 ? 40 : q.xp >= 25 ? 20 : 10; s.quests['old' + n] = { id: 'old' + n, goalId: 'old', name: String(q.name || 'Mission'), min, effort: 'steady', days: [0, 1, 2, 3, 4, 5, 6], times: 0, floor: 5, floorName: '', from: today, u: 1 }; });
    wq.forEach((q, n) => { s.quests['oldw' + n] = { id: 'oldw' + n, goalId: 'old', name: String(q.name || 'Mission'), min: 45, effort: 'steady', days: [], times: 1, floor: 10, floorName: '', from: today, u: 1 }; });
  }
  return s;
};

/* ---------- starter goals ---------- */
C.STARTERS = [
  { track: 'research', name: 'Move my research forward', why: 'Small, steady blocks beat deadline panic.', ms: ['Write the one sentence claim', 'Finish the literature table', 'Run the first full experiment', 'Send a complete draft for feedback'],
    q: [['Deep work block on research', 30, 'hard', [0, 1, 2, 3, 4], 0, 10, 'Open the project and do one small step'], ['Read one paper, write 3 lines on it', 30, 'steady', [], 1, 10, 'Read the abstract and figures']] },
  { track: 'study', name: 'Learn something properly', why: 'Recall sticks better than rereading.', ms: ['Pick the topic and one main source', 'Finish the first chapter or module', 'Explain it to someone without notes'],
    q: [['Study, then write what I remember', 15, 'steady', [1, 5], 0, 10, 'Review yesterday\'s notes']] },
  { track: 'fitness', name: 'Get stronger', why: 'Strength also protects your running.', ms: ['Train 8 times', 'Add weight or reps on every main lift', 'Train 24 times'],
    q: [['Dumbbell or bodyweight session', 30, 'steady', [], 2, 10, 'Two sets of push ups and squats', true], ['Protein at every meal', 5, 'light', [0, 1, 2, 3, 4, 5, 6], 0, 5, 'Protein at one meal']] },
  { track: 'mind', name: 'Keep a clear head', why: 'You cannot steer what you do not notice.', ms: ['Write 7 entries', 'Write 30 entries'],
    q: [['Lights out by my bedtime', 5, 'steady', [0, 1, 2, 3, 6], 0, 5, 'Phone out of reach by bedtime'], ['Read a book', 10, 'light', [2, 4, 6], 0, 5, 'Read two pages']] }
];
C.addStarter = (s, track, today, u) => {
  const t = C.STARTERS.find(x => x.track === track); if (!t) return;
  const gid = C.uid(), ms = {}; t.ms.forEach((x, i) => { ms['m' + i] = { text: x, n: i, u }; });
  s.goals[gid] = { id: gid, name: t.name, track, why: t.why, due: '', ms, u };
  t.q.forEach(([name, min, effort, days, times, floor, floorName, phys]) => { const id = C.uid(); s.quests[id] = { id, goalId: gid, name, min, effort, days, times: times && s.marathon.start ? 1 : times, floor, floorName, phys: !!phys, from: today, u }; });
  return gid;
};

if (typeof module !== 'undefined') module.exports = C; else root.Core = C;
})(this);
