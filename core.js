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
  research: 'Research', study: 'Study', muscle: 'Muscle', weight: 'Weight', fitness: 'Fitness', marathon: 'Running', career: 'Career', creative: 'Creative', language: 'Language', mind: 'Mind', sleep: 'Sleep', people: 'Friends and family', home: 'Chores', money: 'Money', life: 'Life'
};
C.EFFORT = { light: 0.6, steady: 1, hard: 1.4 };
C.RANKS = [
  { rank: 'E', title: 'The Weakest', xp: 0, old: 0, reward: 'Favorite meal' },
  { rank: 'D', title: 'Gate Raider', xp: 1500, old: 10000, reward: 'A day trip' },
  { rank: 'C', title: 'Dungeon Breaker', xp: 6000, old: 35000, reward: 'A gift for yourself' },
  { rank: 'B', title: 'Shadow Walker', xp: 15000, old: 90000, reward: 'Something you have wanted for months' },
  { rank: 'A', title: "Monarch's Blade", xp: 30000, old: 200000, reward: 'A weekend away' },
  { rank: 'S', title: 'Shadow Monarch', xp: 55000, old: 420000, reward: 'The big one. You choose' }
];
C.STAR_XP = 15000;   // after rank S, every star costs this much, forever
C.star = xp => Math.max(0, Math.floor((xp - C.RANKS[5].xp) / C.STAR_XP));
C.CLEAR = 0.6; C.JOURNAL_XP = 10; C.MILESTONE_XP = 100; C.EDIT_DAYS = 7;

C.fresh = () => ({
  v: 4,
  profile: { name: '', capWeek: 90, capEnd: 120, setup: false, u: 0 },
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

/* ---------- quests that bend instead of break ----------
   A missed quest comes back smaller next time and grows back as it gets done. Nothing is stored: it is read from the last two weeks. */
C.fit = (s, q, k) => {
  if (q.times || q.min <= 5) return 1;
  let f = 1;
  for (let i = 14; i >= 1; i--) {
    const d = C.add(k, -i), day = s.days[d] || {};
    if (d < (q.from || '') || (q.tuned && d < q.tuned) || day.pause || !q.days.includes(C.dow(d))) continue;
    const x = (day.done || {})[q.id];
    f = x && !x.off ? Math.min(1, f + (x.l === 'min' ? 0.15 : 0.4)) : Math.max(0.35, f * 0.65);
  }
  return f;
};
const five = x => Math.max(5, Math.round(x / 5) * 5);
C.minutes = (s, q, k) => { const f = C.fit(s, q, k); return f < 1 ? Math.min(q.min, five(q.min * f)) : q.min; };

/* Yesterday's miss gets one small second chance today, unless it is on today's list anyway. */
C.rescue = (s, k) => {
  const y = C.add(k, -1), day = s.days[y] || {}; if (day.pause || C.inPlan(s, k) && !C.sessionsOn(s, k).length) return null;
  const dow = C.dow(y), today = C.dow(k), ok = q => !q.archived && !q.times && (q.from || '') <= y && q.days.includes(dow) && !q.days.includes(today) && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del;
  const did = q => { const d = (day.done || {})[q.id]; return !!d && !d.off; }, miss = C.live(s.quests).filter(q => ok(q) && !did(q));
  return miss.sort((a, b) => a.min - b.min)[0] || null;
};

/* Doing more of what you like: up to two extra rounds, but the second waits for a neglected goal. */
C.nextRound = (s, q, k) => {
  const d = ((s.days[k] || {}).done || {})[q.id]; if (!d || d.off || d.l === 'min' || q.min < 10) return null;    // no second helping of tiny habits
  const n = d.r || 0; if (n >= 2) return null;
  const min = five((d.m0 || d.m || q.min) * (n ? 1.2 : 1.1) + 2), xp = Math.max(5, Math.round(C.xpFor(min, q.effort) * (n ? 0.5 : 0.8) / 5) * 5);
  const wait = n ? C.board(s, k).fixed.find(x => !x.done && !x.optional && x.q.goalId !== q.goalId) : null;
  return { n: n + 1, min, xp, wait: wait ? wait.q : null };
};

/* Side quests: small things from the parts of life you did not pick, about four days a week. */
C.SIDE = [
  ['home', 'Make your bed', 5], ['home', 'Do the dishes right away', 10], ['home', 'Clear one surface', 10], ['home', 'Start one load of laundry', 10], ['home', 'Take out the trash', 5],
  ['people', 'Text someone you miss', 5], ['people', 'Call a family member', 10], ['people', 'Thank someone', 5], ['people', 'Ask a friend how they really are', 5],
  ['money', 'Check your bank balance', 5], ['money', 'Cancel one thing you do not use', 10], ['mind', 'Sit quietly for 5 minutes', 5], ['mind', 'Go outside without your phone', 10],
  ['fitness', 'Take a 10 minute walk', 10], ['fitness', 'Stretch before bed', 5], ['sleep', 'Phone away 30 minutes before bed', 5], ['study', 'Learn one new thing and tell someone', 10], ['creative', 'Draw, write or play for 10 minutes', 10], ['career', 'Tidy your inbox', 10], ['language', 'Learn five words in any language', 5]
];
const hash = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ h >>> 15) >>> 0; };
C.side = (s, k) => {
  const day = s.days[k] || {}, d = (day.done || {}).side; if (d && !d.off) return { track: d.t, name: d.n, min: d.m, done: d };
  const gs = C.live(s.goals).filter(g => !g.archived); if (!gs.length || hash('day' + k) % 7 > 3 || day.pause) return null;
  const mine = new Set(gs.map(g => g.track)); if (mine.has('muscle') || mine.has('weight') || mine.has('marathon')) mine.add('fitness');
  const pool = C.SIDE.filter(x => !mine.has(x[0])); if (!pool.length) return null;
  const [track, name, min] = pool[(hash('pick' + k) + (day.swap || 0)) % pool.length]; return { track, name, min, done: null };
};

/* ---------- missions for a day ---------- */
C.weekCount = (s, qid, k) => { const m = C.monday(k); let n = 0; for (let i = 0; i < 7; i++) { const d = ((s.days[C.add(m, i)] || {}).done || {})[qid]; if (d && !d.off) n++; } return n; };
C.board = (s, k) => {
  const dow = C.dow(k), runs = C.sessionsOn(s, k), inPlan = C.inPlan(s, k);
  const hard = runs.some(r => r.load === 'H'), rest = inPlan && !runs.length;
  const qs = C.live(s.quests).filter(q => !q.archived && (q.from || '') <= k && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del);
  const isDone = q => { const d = ((s.days[k] || {}).done || {})[q.id]; return d && !d.off ? d : null; };
  const fixed = [], flex = [];
  qs.forEach(q => {
    const row = { q, done: isDone(q) }; row.min = row.done ? row.done.m0 || row.done.m || q.min : C.minutes(s, q, k); row.easy = !row.done && row.min < q.min;
    if (q.times) { row.n = C.weekCount(s, q.id, k); if (row.n < q.times || row.done) flex.push(row); return; }
    if (!q.days.includes(dow) && q.also !== k && !row.done) return;      // `also` = one extra date, used for someone's first day
    if (q.phys && (hard || rest)) { row.optional = true; row.why = rest ? 'Rest day in your marathon plan' : 'Hard run today, so this can wait'; }
    fixed.push(row);
  });
  const sessions = runs.map(r => ({ r, done: s.runs[r.key] && !s.runs[r.key].del ? s.runs[r.key] : null }));
  const back = C.rescue(s, k), saved = back && isDone(back); if (saved) { const i = fixed.findIndex(x => x.q.id === back.id); if (i >= 0) fixed.splice(i, 1); }
  const required = fixed.filter(x => !x.optional), need = required.length + sessions.length;
  const extra = fixed.filter(x => x.optional && x.done).length + flex.filter(x => x.done).length + (saved ? 1 : 0) + C.doneOn(s, k).filter(d => d.id === 'one' || d.id === 'side').length + C.runsOn(s, k).filter(r => r.type === 'free').length;
  const got = required.filter(x => x.done).length + sessions.filter(x => x.done).length + extra;
  const minutes = required.reduce((t, x) => t + x.min, 0) + sessions.reduce((t, x) => t + x.r.min, 0);
  const target = Math.ceil(need * C.CLEAR);
  const pause = (s.days[k] || {}).pause;
  const status = pause || (!need && !got) ? 'rest' : got >= Math.max(1, target) ? 'clear' : 'open';
  return { fixed, flex, sessions, rescue: back ? { q: back, done: saved, min: Math.min(10, C.minutes(s, back, k)) } : null, need, got, target, minutes, cap: dow > 4 ? s.profile.capEnd : s.profile.capWeek, status, hard, rest };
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
  let more = 0; for (let i = 0; i < 14; i++) { const d = ((s.days[C.add(today, -i)] || {}).done || {})[q.id]; if (d && !d.off && d.r) more++; }
  if (more >= 3 && !(q.tuned && C.diff(q.tuned, today) < 7) && q.min < 90) return { q, r, to: Math.max(q.min + 5, n5(q.min * 1.15)), dir: 'love' };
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
    C.doneOn(s, k).forEach(d => { if (d.ms) return; o.done++; const t = d.t || (s.goals[d.g] || {}).track || 'life'; o.min[t] = (o.min[t] || 0) + (d.m || 0); });
    C.runsOn(s, k).forEach(r => { o.done++; o.min.marathon = (o.min.marathon || 0) + (r.min || 0); if (r.dist) { o.runs++; o.dist += r.unit === s.marathon.unit ? +r.dist : r.dist * (s.marathon.unit === 'mi' ? 0.6214 : 1.609); } });
    const j = s.journal[k]; if (j && !j.del) { if (C.wrote(j)) o.entries++;['mood', 'energy', 'sleep'].forEach(f => { if (j[f]) o[f].push(+j[f]); }); }
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y) / a.length : null;
  return Object.assign(o, { mood: avg(o.mood), energy: avg(o.energy), sleep: avg(o.sleep) });
};

/* ---------- hours are the honest number: they turn into mastery in each part of life ---------- */
C.MASTERY = [[0, 'New'], [2, 'Starter'], [8, 'Regular'], [25, 'Skilled'], [60, 'Strong'], [120, 'Expert'], [250, 'Master'], [500, 'Legend']];
C.hours = s => {
  const m = {}; C.allDates(s).forEach(k => { C.doneOn(s, k).forEach(d => { if (d.ms || !d.m) return; const t = d.t || (s.goals[d.g] || {}).track || 'life'; m[t] = (m[t] || 0) + d.m; }); C.runsOn(s, k).forEach(r => { m.marathon = (m.marathon || 0) + (r.min || 0); }); });
  return Object.entries(m).map(([track, min]) => { const h = min / 60; let i = 0; C.MASTERY.forEach((x, n) => { if (h >= x[0]) i = n; }); const nx = C.MASTERY[i + 1]; return { track, h, name: C.MASTERY[i][1], next: nx ? nx[1] : '', pct: nx ? (h - C.MASTERY[i][0]) / (nx[0] - C.MASTERY[i][0]) : 1, left: nx ? nx[0] - h : 0 }; }).sort((a, b) => b.h - a.h);
};
/* The only thing friends can see. No quests, no goals, no journal. */
C.card = (s, today) => { const xp = C.totalXP(s), w = C.summary(s, C.add(today, -6), today, today); return { name: (s.profile.name || 'Hunter').slice(0, 30), level: C.level(xp).n, rank: C.rankIdx(xp), star: C.star(xp), streak: C.streak(s, today).run, days: w.clear, xp: w.xp, on: today }; };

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
  ['again', 'One more', 'Do 10 extra rounds', c => c.more >= 10],
  ['side10', 'Whole person', 'Finish 10 side quests', c => c.side >= 10],
  ['race', 'Marathoner', 'Finish race day', c => c.race]
];
C.earned = (s, today) => {
  const c = { done: 0, floors: 0, ms: 0, entries: 0, low: 0, runs: 0, far: 0, race: false, more: 0, side: 0, min: {}, st: C.streak(s, today) };
  C.allDates(s).forEach(k => {
    C.doneOn(s, k).forEach(d => { if (d.ms) { c.ms++; return; } c.done++; c.more += d.r || 0; if (d.id === 'side') c.side++; if (d.l === 'min') c.floors++; const t = d.t || (s.goals[d.g] || {}).track; if (t) c.min[t] = (c.min[t] || 0) + d.m; });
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

/* ---------- interests: what a new person can pick, and the quests each choice starts with ----------
   quest: [name, minutes, effort, days or times a week, tiny version, tires the body] */
const ALL = [0, 1, 2, 3, 4, 5, 6], WK = [0, 1, 2, 3, 4], MWF = [0, 2, 4];
C.INTERESTS = [
  ['muscle', 'Build muscle', 'Bench my body weight by June', [
    ['Full body', ['Train 6 times', 'Add weight or reps to every lift', 'Train 24 times'], [['Strength session', 35, 'hard', [0, 2, 4], 'One set of push ups and squats', 1], ['Protein with a meal', 5, 'light', ALL, 'Protein once today']]],
    ['At home, no gear', ['Train 6 times', '10 clean push ups', 'Train 24 times'], [['Push ups, squats, planks', 25, 'hard', [0, 2, 4], 'One set of each', 1]]]]],
  ['weight', 'Lose weight', 'Fit my old jeans again', [
    ['Move more', ['Walk 7 days', 'Walk 5 km in one go', 'Walk 30 days'], [['Brisk walk', 25, 'steady', ALL, 'Walk around the block'], ['Strength at home', 20, 'hard', [1, 4], 'Ten squats', 1]]],
    ['Eat better', ['Cook 5 meals', 'Vegetables 14 days', 'A month of home lunches'], [['Vegetables with a meal', 5, 'light', ALL, 'One vegetable today'], ['Cook at home', 30, 'steady', WK, 'Make something simple'], ['Brisk walk', 20, 'steady', MWF, 'Walk around the block']]]]],
  ['fitness', 'Get fit', 'Climb the stairs without losing my breath', [
    ['More energy', ['Move 7 days', 'Move 30 days'], [['Move until you sweat a little', 20, 'steady', ALL, 'Dance to one song']]],
    ['Less stiff', ['Stretch 7 days', 'Touch your toes'], [['Mobility routine', 15, 'steady', WK, 'Two stretches']]]]],
  ['marathon', 'Run', 'Finish a 5K in spring', [
    ['Start running', ['Run 5 minutes without stopping', 'Run 20 minutes without stopping', 'Finish 5 km'], [['Easy run with walk breaks', 25, 'hard', [1, 3, 5], 'Walk 10 minutes', 1]]],
    ['Run farther', ['Run 3 times in one week', 'Run 10 km', 'Finish a half marathon'], [['Easy run', 30, 'hard', [1, 3], 'Run one slow kilometer', 1], ['Long easy run', 50, 'hard', [5], 'Half the distance', 1]]]]],
  ['money', 'Save money', 'Save $2,000 for a trip', [
    ['Save for something', ['Open a separate savings pot', 'First transfer', 'Four weeks in a row'], [['Note today\'s spending', 5, 'light', ALL, 'Note one purchase'], ['Move money to savings', 5, 'steady', [4], 'Move any amount']]],
    ['Know where it goes', ['Track one full week', 'Write a simple monthly plan'], [['Note today\'s spending', 5, 'light', ALL, 'Note one purchase'], ['Weekly money check', 20, 'steady', [6], 'Look at one account']]]]],
  ['career', 'Career', 'Get a data analyst job', [
    ['Find a job', ['Update your resume', 'Send 5 applications', 'Get an interview'], [['One tailored application', 40, 'hard', MWF, 'Save one job post'], ['Message one person', 10, 'steady', [1, 3], 'Find one person to message']]],
    ['Grow at work', ['Ask for feedback', 'Finish one visible project'], [['Focus block, no messages', 40, 'hard', WK, 'Ten focused minutes'], ['Write down one win', 5, 'light', [4], 'One line']]],
    ['Side project', ['Describe it in one sentence', 'Show a rough version to one person', 'Launch it'], [['Build one small piece', 40, 'hard', [1, 3, 5], 'Fix one tiny thing']]]]],
  ['study', 'Study', 'Pass my statistics final', [
    ['Pass an exam', ['List every topic', 'Finish one past paper', 'Score your target on a past paper'], [['Practice questions', 30, 'hard', WK, 'Answer one question'], ['Recall yesterday from memory', 10, 'steady', WK, 'Write three facts']]],
    ['Keep up with classes', ['Clear one overdue task', 'A full week with nothing late'], [['Review today\'s notes', 20, 'steady', WK, 'Read one page'], ['Next assignment', 40, 'hard', [1, 3], 'Open it and do one step']]],
    ['New skill', ['Pick one course or book', 'Finish the first module', 'Make something with it'], [['Practice the skill', 25, 'hard', WK, 'Practice for 5 minutes']]]]],
  ['research', 'Research', 'Submit my paper to ACL', [
    ['Finish a paper', ['Write the claim in one sentence', 'Finish the results section', 'Send a full draft for feedback'], [['Write 150 words of the paper', 40, 'hard', WK, 'Write one sentence'], ['Read one paper, write 3 lines', 30, 'steady', [1, 5], 'Read one abstract']]],
    ['Run experiments', ['Write down the hypothesis', 'Get one baseline running', 'Finish the main result'], [['One experiment step', 45, 'hard', WK, 'Write down the next step'], ['Log what I learned', 5, 'light', WK, 'One line']]],
    ['Explore a topic', ['Pick five key papers', 'Finish a comparison table', 'Pitch an idea to someone'], [['Read one paper, write 3 lines', 30, 'steady', MWF, 'Read one abstract']]]]],
  ['creative', 'Create', 'Record three songs', [
    ['Write', ['Write 7 days', 'Finish one piece', 'Share it'], [['Write 200 words', 25, 'hard', WK, 'Write one sentence']]],
    ['Music', ['Learn one song', 'Play it for someone'], [['Play or practice', 20, 'steady', WK, 'Play one scale']]],
    ['Draw or design', ['Fill 5 pages', 'Finish one piece you like'], [['Sketch', 20, 'steady', WK, 'One tiny sketch']]],
    ['Video or photo', ['Shoot 5 short clips', 'Edit one video', 'Share it'], [['Shoot or edit', 25, 'steady', WK, 'Take one photo you like']]]]],
  ['language', 'Language', 'Order food in Spanish', [
    ['Speak', ['Learn 100 words', 'Talk for 5 minutes', 'Talk for 20 minutes'], [['Speak out loud', 15, 'hard', WK, 'Say three sentences'], ['Review words', 10, 'steady', ALL, 'Five words']]],
    ['Understand', ['Finish a short story', 'Watch an episode without subtitles'], [['Read or listen', 20, 'steady', WK, 'One paragraph']]]]],
  ['mind', 'Calm mind', 'Stop taking work stress home', [
    ['Less stress', ['Pause 7 days', 'Take one screen free evening'], [['Quiet breathing', 10, 'light', ALL, 'Three slow breaths'], ['Time outside', 15, 'light', [2, 5, 6], 'Step outside for a minute']]],
    ['Read more', ['Finish one book', 'Finish three books'], [['Read a book', 20, 'steady', ALL, 'Read two pages']]],
    ['Focus better', ['A full week of focus blocks'], [['Phone in another room, one task', 25, 'hard', WK, 'Ten focused minutes']]]]],
  ['sleep', 'Sleep', 'In bed by 11 on weekdays', [
    ['On time', ['On time 5 nights', 'On time for two weeks'], [['Screens off before bed', 10, 'steady', [0, 1, 2, 3, 6], 'Phone out of reach'], ['Daylight in the morning', 5, 'light', ALL, 'Open the curtains']]],
    ['Sleep deeper', ['A calm evening 5 times', 'Same wake time for a week'], [['Slow last half hour', 15, 'light', ALL, 'Dim the lights'], ['No coffee after 2 pm', 5, 'steady', WK, 'Skip one cup']]]]],
  ['people', 'Friends and family', 'Call my parents every week', [
    ['Stay in touch', ['Call three people you miss', 'Plan one get together'], [['Call or see someone', 20, 'light', [2, 6], 'Send one message']]]]],
  ['home', 'Chores', 'Keep the kitchen clean', [
    ['Clean home', ['Clear one drawer', 'Finish one room'], [['Reset one area', 10, 'steady', ALL, 'Put away five things']]],
    ['Cook more', ['Cook 5 meals', 'Learn 3 go to recipes'], [['Cook at home', 35, 'steady', [1, 3, 6], 'Make something simple']]]]]
].map(([track, title, example, options]) => ({ track, title, example, options: options.map(([name, ms, q]) => ({ name, ms, q })) }));
C.MAX_PICKS = 10;

/* "Save $2,000 for a trip" becomes 500, 1,000 and 2,000. Not used for body weight. */
C.steps = text => {
  const m = String(text).match(/([$€£₹]?)\s?(\d[\d,]*(?:\.\d+)?)\s?([a-zA-Z%]*)/); if (!m) return null;
  const n = Number(m[2].replace(/,/g, '')); if (!(n >= 8 && n <= 1e8) || (n >= 1900 && n <= 2100 && !m[1]) || /^(k|am|pm|st|nd|rd|th|min|mins|minutes|hours?|days?|weeks?|months?|years?)$/i.test(m[3])) return null;
  const nice = v => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.round(v / p) * p; }, unit = m[1] || /^(for|to|in|by|a|an|the|and|or|on|of|per|with|at|from|before|every|each|times?)$/i.test(m[3]) ? '' : m[3], f = v => m[1] + v.toLocaleString('en-US') + (unit ? (unit === '%' ? '' : ' ') + unit : '');
  return [nice(n / 4), nice(n / 2), n].map(v => 'Reach ' + f(v));
};

/* picks: [{track, option, words}]. Spreads every goal over the week so no day goes past `minutes`.
   With many goals they take turns: each gets at least one day before any gets a second. */
C.buildPlan = (picks, minutes, pace, today, u) => {
  const k = { easy: 0.7, normal: 1, push: 1.25 }[pace] || 1, goals = {}, quests = {}, load = ALL.map(() => 0), items = [];
  picks.slice(0, C.MAX_PICKS).forEach((p, pi) => {
    const it = C.INTERESTS.find(i => i.track === p.track), o = it && it.options[p.option], id = C.uid() + pi, ms = {}, words = String(p.words || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const name = words || (o && (it.options.length > 1 ? `${it.title}: ${o.name.toLowerCase()}` : it.title)); if (!name) return;
    const st = p.track !== 'weight' && C.steps(words);
    (st || (o ? o.ms : ['Take the first small step', 'Two weeks in a row', 'Show someone'])).forEach((text, n) => { ms['m' + n] = { text, n, u }; });
    goals[id] = { id, name, track: it ? p.track : 'life', why: words && o ? o.name : '', due: '', ms, u };
    (o ? o.q : [[words, 20, 'steady', WK, 'Two minutes counts']]).forEach(([qn, min, effort, d, floorName, phys], n) => items.push({ id: C.uid() + pi + n, goalId: id, name: qn, min: Math.min(five(min * k), Math.max(5, Math.floor(minutes * (picks.length > 1 ? 0.6 : 1) / 5) * 5)), effort, want: d, days: [], floorName, phys: !!phys, n }));
  });
  const place = (x, min) => { const free = x.want.filter(d => !x.days.includes(d) && load[d] + min <= minutes); if (!free.length) return false; const gap = d => Math.min(7, ...x.days.map(e => Math.min(Math.abs(d - e), 7 - Math.abs(d - e)))); free.sort((a, b) => load[a] - load[b] || gap(b) - gap(a) || a - b); x.days.push(free[0]); load[free[0]] += min; return true; };
  [items.filter(x => !x.n), items.filter(x => x.n)].forEach(list => {
    list.forEach(x => { while (!place(x, x.min) && x.min > 5) x.min -= 5; if (!x.days.length && !x.n) { const d = load.indexOf(Math.min(...load)); if (load[d] + 5 <= minutes) { x.days.push(d); load[d] += 5; } } });
    for (let round = 0, moved = true; round < 6 && moved; round++) { moved = false; list.forEach(x => { if (x.days.length && x.days.length < x.want.length && place(x, x.min)) moved = true; }); }
  });
  items.filter(x => x.days.length).forEach(x => { quests[x.id] = { id: x.id, goalId: x.goalId, name: x.name, min: x.min, effort: x.effort, days: x.days.sort(), times: 0, floor: 5, floorName: x.floorName, phys: x.phys, from: today, u }; });
  return { goals, quests };
};

/* Joining on a day with nothing planned would be an empty start, so the first quest of each goal also runs today. */
C.firstDay = (quests, today) => {
  if (quests.some(q => q.days.includes(C.dow(today)))) return;
  const seen = {}; quests.forEach(q => { if (!q.times && !seen[q.goalId] && Object.keys(seen).length < 3) { seen[q.goalId] = 1; q.also = today; } });
};

/* ---------- who may use the shared app: these rules run inside the database, not in the page ---------- */
C.rules = owner => {
  const own = `auth != null && auth.uid === '${owner}'`, me = 'auth != null && auth.uid === $uid', access = "root.child('access').child(auth.uid)";
  const keep = `auth.uid === '${owner}'`, member = `(${keep} || ${access}.child('status').val() === 'approved')`;
  return { rules: {
    '.read': false, '.write': false,
    config: { '.read': 'auth != null', '.write': own },
    access: { '.read': own, $uid: {
      '.read': me, '.write': `(${own}) || (${me} && !data.exists() && newData.exists())`, '.validate': "newData.hasChildren(['email', 'status', 'at'])",
      email: { '.validate': `${keep} || newData.val() === auth.token.email` },
      name: { '.validate': 'newData.isString() && newData.val().length <= 60' },
      note: { '.validate': 'newData.isString() && newData.val().length <= 300' },
      at: { '.validate': 'newData.isNumber()' },
      status: { '.validate': `${keep} || newData.val() === 'pending'` },
      cloud: { '.validate': `${keep} && newData.isBoolean()` },
      $other: { '.validate': false }
    } },
    profiles: { $uid: { '.read': `(${me}) || (auth != null && root.child('friends').child($uid).child(auth.uid).val() === true)`, '.write': `${me} && ${member}`, '.validate': "newData.hasChildren(['name', 'level'])",
      name: { '.validate': 'newData.isString() && newData.val().length <= 30' }, on: { '.validate': 'newData.isString() && newData.val().length === 10' }, code: { '.validate': 'newData.isString() && newData.val().length === 8' },
      ...Object.fromEntries(['level', 'rank', 'star', 'streak', 'days', 'xp'].map(f => [f, { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() < 10000000' }])), $other: { '.validate': false } } },
    codes: { $code: { '.read': `auth != null && ${member}`, '.write': `auth != null && ${member} && !data.exists() && newData.val() === auth.uid`, '.validate': '$code.matches(/^[A-Z2-9]{8}$/)' } },
    friends: { $uid: { '.read': me, $fid: { '.write': `auth != null && ${member} && (auth.uid === $uid || (auth.uid === $fid && !newData.exists()))`, '.validate': "newData.val() === true && $uid !== $fid" } } },
    asks: { $uid: { '.read': me, $fid: { '.write': `auth != null && ${member} && ((auth.uid === $fid && $uid !== $fid) || (auth.uid === $uid && !newData.exists()))`, '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 30' } } },
    cheers: { $uid: { '.read': me, $fid: { '.write': `auth != null && ${member} && ((auth.uid === $fid && root.child('friends').child($uid).child(auth.uid).val() === true) || (auth.uid === $uid && !newData.exists()))`, '.validate': 'newData.isNumber() && newData.val() <= now' } } },
    users: { $uid: (x => ({ '.read': x, '.write': x }))(`${me} && (${keep} || (${access}.child('status').val() === 'approved' && ${access}.child('cloud').val() === true))`) }
  } };
};

if (typeof module !== 'undefined') module.exports = C; else root.Core = C;
})(this);
