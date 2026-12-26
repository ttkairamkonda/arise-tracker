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
  profile: { name: '', capWeek: 90, capEnd: 120, setup: false, units: { w: 'lb', d: 'mi', c: '$' }, u: 0 },
  marathon: { start: '', unit: 'mi', goal: '5:00', moves: {}, u: 0 },
  legacy: { xp: 0, streak: 0, last: '', u: 0 },
  plan: { json: '', u: 0 },
  rewards: { u: 0 },
  goals: {}, quests: {}, days: {}, journal: {}, runs: {}, ach: {}, shop: {}, buys: {}
});
C.SINGLES = ['profile', 'marathon', 'legacy', 'plan', 'rewards'];
C.MAPS = ['goals', 'quests', 'days', 'journal', 'runs', 'ach', 'shop', 'buys'];

/* Quests from before quests had a measure: these are done or not done, time does not matter. */
const OLD_CHECK = new Set(['Protein with a meal', 'Protein at every meal', 'Lights out by my bedtime', 'Screens off before bed', 'Daylight in the morning', 'No coffee after 2 pm', 'Vegetables with a meal', 'Cook at home', 'Note today\'s spending', 'Move money to savings', 'Write down one win', 'Log what I learned', 'One tailored application', 'Message one person', 'Call or see someone', 'Reset one area', 'Write 150 words of the paper', 'Write 200 words', 'Read one paper, write 3 lines', 'Read one paper, write 3 lines on it', 'Next assignment', 'Work on the next assignment', 'Drink water']);

/* Cloud storage drops empty lists and objects, so every load goes through here. */
C.normalise = s => {
  const f = C.fresh(); s = s || {};
  C.SINGLES.forEach(k => Object.assign(f[k], s[k] || {}));
  C.MAPS.forEach(k => { f[k] = Object.assign({}, s[k] || {}); });
  f.marathon.moves = f.marathon.moves || {};
  Object.values(f.goals).forEach(g => { g.ms = g.ms || {}; });
  Object.values(f.quests).forEach(q => { q.days = Object.values(q.days || []).filter(n => n != null).map(Number); if (!q.kind) { q.kind = OLD_CHECK.has(q.name) ? 'check' : 'time'; if (q.kind === 'check') q.min = 0; } });
  f.profile.units = Object.assign({ w: 'lb', d: 'mi', c: '$' }, f.profile.units);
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
C.CHECK_XP = { light: 5, steady: 10, hard: 20 };
C.questXP = (q, min) => q.kind === 'check' ? C.CHECK_XP[q.effort] || 10 : q.kind === 'num' ? 10 : C.xpFor(min == null ? q.min : min, q.effort);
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
  if (q.times || q.parent || q.kind === 'num' || q.kind !== 'check' && q.min <= 5) return 1;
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
C.minutes = (s, q, k) => { if (q.kind !== 'time') return 0; const f = C.fit(s, q, k); return f < 1 ? Math.min(q.min, five(q.min * f)) : q.min; };

/* Yesterday's miss gets one small second chance today, unless it is on today's list anyway. */
C.rescue = (s, k) => {
  const y = C.add(k, -1), day = s.days[y] || {}; if (day.pause || C.inPlan(s, k) && !C.sessionsOn(s, k).length) return null;
  const dow = C.dow(y), today = C.dow(k), ok = q => !q.archived && !q.times && !q.parent && q.kind === 'time' && (q.from || '') <= y && q.days.includes(dow) && !q.days.includes(today) && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del;
  const did = q => { const d = (day.done || {})[q.id]; return !!d && !d.off; }, miss = C.live(s.quests).filter(q => ok(q) && !did(q));
  return miss.sort((a, b) => a.min - b.min)[0] || null;
};

/* Doing more of what you like: up to two extra rounds, but the second waits for a neglected goal. */
C.nextRound = (s, q, k) => {
  const d = ((s.days[k] || {}).done || {})[q.id]; if (!d || d.off || d.l === 'min' || q.kind !== 'time' || q.min < 10) return null;    // no second helping of tiny habits
  const n = d.r || 0; if (n >= 2) return null;
  const min = five((d.m0 || d.m || q.min) * (n ? 1.2 : 1.1) + 2), xp = Math.max(5, Math.round(C.xpFor(min, q.effort) * (n ? 0.5 : 0.8) / 5) * 5);
  const wait = n ? C.board(s, k).fixed.find(x => !x.done && !x.optional && x.q.kind !== 'num' && x.q.goalId !== q.goalId) : null;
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
    if (q.parent && s.quests[q.parent] && !s.quests[q.parent].del && !s.quests[q.parent].archived) return;      // lives inside a session
    const row = { q, done: isDone(q) }; row.min = row.done ? row.done.m0 || row.done.m || 0 : C.minutes(s, q, k); row.easy = !row.done && (q.kind === 'check' ? !!q.floorName && C.fit(s, q, k) < 1 : row.min < q.min);
    row.inside = qs.filter(x => x.parent === q.id).map(x => ({ q: x, done: isDone(x) }));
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
C.tuning = (s, today) => C.live(s.quests).filter(q => !q.archived && !q.times && !q.parent && q.kind === 'time').map(q => {
  const r = C.rate(s, q, today), n5 = x => Math.max(5, Math.round(x / 5) * 5);
  let more = 0; for (let i = 0; i < 14; i++) { const d = ((s.days[C.add(today, -i)] || {}).done || {})[q.id]; if (d && !d.off && d.r) more++; }
  if (more >= 3 && !(q.tuned && C.diff(q.tuned, today) < 7) && q.min < 90) return { q, r, to: Math.max(q.min + 5, n5(q.min * 1.15)), dir: 'love' };
  if (r.due < 6) return null;
  if (r.pct < 0.45 && q.min > 5) return { q, r, to: Math.min(q.min - 5, n5(Math.max(q.floor || 5, q.min * 0.6))), dir: 'down' };
  if (r.pct >= 0.9 && r.full / r.did >= 0.8 && !q.phys && q.min < 90) return { q, r, to: Math.max(q.min + 5, n5(q.min * 1.15)), dir: 'up' };
  return null;
}).filter(Boolean);

/* Average planned minutes for one weekday/weekend day, without the marathon plan. */
C.typicalLoad = s => { const out = [0, 0, 0, 0, 0, 0, 0]; C.live(s.quests).filter(q => !q.archived && !q.parent && q.kind !== 'check' && q.kind !== 'num' && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del).forEach(q => { if (q.times) for (let i = 0; i < 7; i++) out[i] += q.min * q.times / 7; else q.days.forEach(d => { out[d] += q.min; }); }); return out.map(Math.round); };

/* Whatever an AI suggests is checked here before you see it. */
C.vet = (raw, s) => {
  const load = C.typicalLoad(s), caps = [0, 1, 2, 3, 4, 5, 6].map(d => d > 4 ? s.profile.capEnd : s.profile.capWeek);
  const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d; };
  const str = (v, len) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, len);
  const quests = (Array.isArray(raw && raw.missions) ? raw.missions : []).slice(0, 6).map(m => {
    const name = str(m && m.name, 60); if (!name) return null;
    const kind = m.measure === 'done' ? 'check' : 'time'; let min = kind === 'check' ? 0 : Math.max(5, Math.round(n(m.minutes, 5, 120, 25) / 5) * 5);
    const times = n(m.timesPerWeek, 0, 7, 0);
    let days = Array.isArray(m.days) ? [...new Set(m.days.map(Number).filter(d => d >= 0 && d < 7))].sort() : [];
    const flex = !days.length; let note = '';
    if (!flex && kind === 'time') {
      const room = Math.min(...days.map(d => caps[d] - load[d]));
      if (room < 10) { const fit = days.filter(d => caps[d] - load[d] >= min); if (!fit.length) return { name, skip: true, note: 'Left out: those days are already full.' }; days = fit; note = 'Moved to the days that have room.'; }
      else if (min > room) { min = Math.floor(room / 5) * 5; note = `Shortened to ${min} min to fit your day.`; }
      days.forEach(d => { load[d] += min; });
    }
    return { name, kind, min, effort: C.EFFORT[m.effort] ? m.effort : 'steady', days: flex ? [] : days, times: flex ? Math.max(1, times || 2) : 0, floor: Math.min(min || 5, n(m.minimumMinutes, 5, 30, 5)), floorName: str(m.minimum, 80), phys: !!m.physical, why: str(m.why, 160), note };
  }).filter(Boolean);
  const milestones = (Array.isArray(raw && raw.milestones) ? raw.milestones : []).slice(0, 6).map(x => str(x && x.text || x, 100)).filter(Boolean);
  return { quests, milestones };
};

/* ---------- summary for any span ---------- */
C.summary = (s, from, to, today) => {
  const o = { xp: 0, clear: 0, open: 0, rest: 0, done: 0, dist: 0, runs: 0, min: {}, mood: [], energy: [], sleep: [], entries: 0 };
  for (let k = from; k <= to && k <= today; k = C.add(k, 1)) {
    o.xp += C.dayXP(s, k); const st = C.status(s, k, today); if (!(k === today && st === 'open')) o[st]++;
    C.doneOn(s, k).forEach(d => { if (d.ms || d.log) return; o.done++; const t = d.t || (s.goals[d.g] || {}).track || 'life'; o.min[t] = (o.min[t] || 0) + (d.m || 0); });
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
    C.doneOn(s, k).forEach(d => { if (d.ms) { c.ms++; return; } if (d.log) return; c.done++; c.more += d.r || 0; if (d.id === 'side') c.side++; if (d.l === 'min') c.floors++; const t = d.t || (s.goals[d.g] || {}).track; if (t) c.min[t] = (c.min[t] || 0) + d.m; });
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
/* How a quest is measured decides how it is ticked off:
   T = time (a session), with tasks that happen inside it. K = done or not done. N = a number you log. */
const T = (name, min, effort, days, tiny, x) => Object.assign({ kind: 'time', name, min, effort, days, tiny }, x), K = (name, effort, days, tiny, x) => Object.assign({ kind: 'check', name, min: 0, effort, days, tiny }, x), N = (name, days, u, what, x) => Object.assign({ kind: 'num', name, min: 0, effort: 'steady', days, unit: u, what }, x);
/* Goal measures. sum: adds up. last: newest value. best: highest. avg: last 7 days. week: hours or minutes this week. count: times this week. calm: a score from practice, sleep and movement. */
C.INTERESTS = [
  ['muscle', 'Build muscle', '', [
    ['By body weight', { k: 'last', u: 'w', what: 'Body weight' }, ['now', 'goal'], [T('Strength session', 40, 'hard', [0, 2, 4], 'One set of push ups and squats', { phys: 1 }), K('Protein with every meal', 'steady', ALL, 'Protein once today'), N('Weigh in', [5], 'w', 'Body weight')]],
    ['By a lift', { k: 'last', u: 'w', what: 'Bench press' }, ['lift', 'now', 'goal'], [T('Strength session', 40, 'hard', [0, 2, 4], 'One set of push ups and squats', { phys: 1 }), K('Protein with every meal', 'steady', ALL, 'Protein once today'), N('Test your lift', [4], 'w', 'Top set')]]]],
  ['weight', 'Lose weight', '', [
    ['Steady', { k: 'last', u: 'w', what: 'Body weight' }, ['now', 'goal'], [T('Brisk walk', 30, 'steady', ALL, 'Walk around the block'), K('Vegetables with two meals', 'steady', ALL, 'One vegetable today'), K('Cook at home', 'steady', [0, 2, 4, 6], 'Make something simple'), N('Weigh in', [5], 'w', 'Body weight')]]]],
  ['fitness', 'Get fit', 'Climb the stairs without losing my breath', [
    ['Move more', { k: 'week', u: 'min' }, ['words'], [T('Workout or fast walk', 30, 'steady', WK, 'Dance to one song'), K('Take the stairs', 'light', ALL, 'Stairs once')]],
    ['Get flexible', { k: 'week', u: 'min' }, ['words'], [T('Mobility routine', 15, 'steady', WK, 'Two stretches')]]]],
  ['marathon', 'Run', '', [
    ['Go farther', { k: 'best', u: 'd', what: 'Longest run' }, ['dist'], [T('Easy run', 25, 'hard', [1, 3], 'Walk 10 minutes', { phys: 1, unit: 'd', what: 'Distance' }), T('Long easy run', 40, 'hard', [5], 'Half the distance', { phys: 1, unit: 'd', what: 'Distance' })]]]],
  ['money', 'Save money', 'A trip', [
    ['Save an amount', { k: 'sum', u: 'c', what: 'Saved' }, ['amount', 'by', 'words'], [N('Move money to savings', [4], 'c', 'Amount', { main: 1 }), K('Note today\'s spending', 'light', ALL, 'Note one purchase'), K('One no-spend day', 'steady', [2], 'Skip one purchase')]]]],
  ['career', 'Career', 'Get a data analyst job', [
    ['Find a job', { k: 'count', what: 'Applications' }, ['words'], [T('Job search session', 45, 'hard', [0, 2, 4], 'Save one job post', { inside: ['Send one tailored application', 'Message one person', 'Improve one line of my resume'] })]],
    ['Grow at work', { k: 'week', u: 'h' }, ['words'], [T('Focus session, no messages', 50, 'hard', WK, 'Ten focused minutes', { inside: ['Finish the most important task', 'Clear one thing I avoided'] }), K('Write down one win', 'light', [4], 'One line')]],
    ['Side project', { k: 'week', u: 'h' }, ['words'], [T('Build session', 45, 'hard', [1, 3, 5], 'Fix one tiny thing', { inside: ['Ship one small piece', 'Show it to one person'] })]]]],
  ['study', 'Study', 'Pass my statistics final', [
    ['An exam', { k: 'week', u: 'h' }, ['words', 'by'], [T('Study session', 45, 'hard', WK, 'Answer one question', { inside: ['Do 10 practice questions', 'Recall yesterday from memory', 'Fix one mistake I made'] })]],
    ['My classes', { k: 'week', u: 'h' }, ['words'], [T('Study session', 45, 'hard', WK, 'Read one page', { inside: ['Review today\'s notes', 'Finish one step of an assignment'] })]],
    ['A new skill', { k: 'week', u: 'h' }, ['words'], [T('Practice session', 30, 'hard', WK, 'Practice for 5 minutes', { inside: ['Finish one lesson', 'Make something small with it'] })]]]],
  ['research', 'Research', 'Submit my paper to ACL', [
    ['A paper', { k: 'week', u: 'h' }, ['words', 'by'], [T('Deep work session', 60, 'hard', WK, 'Open the draft and write one sentence', { inside: ['Read one paper, write 3 lines', 'Write 150 words', 'Fix one figure or table', 'Write down the next step'] })]],
    ['Experiments', { k: 'week', u: 'h' }, ['words'], [T('Deep work session', 60, 'hard', WK, 'Write down the next step', { inside: ['Run one experiment', 'Log the result and what it means', 'Read one paper, write 3 lines', 'Plan the next run'] })]],
    ['A new topic', { k: 'week', u: 'h' }, ['words'], [T('Reading session', 45, 'hard', WK, 'Read one abstract', { inside: ['Read one paper, write 3 lines', 'Add it to my comparison table', 'Write one open question'] })]]]],
  ['creative', 'Create', 'Record three songs', [
    ['Write', { k: 'week', u: 'h' }, ['words'], [T('Writing session', 30, 'hard', WK, 'Write one sentence', { inside: ['Write 200 words', 'Edit one page'] })]],
    ['Music', { k: 'week', u: 'h' }, ['words'], [T('Practice session', 30, 'steady', WK, 'Play one scale', { inside: ['Work on the hard part slowly', 'Record one take'] })]],
    ['Draw, photo, video', { k: 'week', u: 'h' }, ['words'], [T('Making session', 30, 'steady', WK, 'One tiny sketch', { inside: ['Finish one small piece', 'Share it with someone'] })]]]],
  ['language', 'Language', 'Order food in Spanish', [
    ['Speak and understand', { k: 'week', u: 'h' }, ['words'], [T('Language session', 20, 'hard', WK, 'Say three sentences', { inside: ['Speak out loud for 5 minutes', 'Review 10 words', 'Listen to something real'] })]]]],
  ['mind', 'Calm mind', 'Stop taking work stress home', [
    ['Meditate', { k: 'calm' }, ['words'], [T('Meditate', 10, 'steady', ALL, 'Three slow breaths'), K('Go outside without my phone', 'light', [2, 5, 6], 'Step outside for a minute')]],
    ['Read and unwind', { k: 'calm' }, ['words'], [T('Read a book', 20, 'steady', ALL, 'Read two pages'), K('One screen free hour', 'steady', [4, 6], 'Ten screen free minutes')]]]],
  ['sleep', 'Sleep', '', [
    ['Sleep enough', { k: 'avg', u: 'h', what: 'Hours slept' }, ['hours', 'bed'], [N('Log last night\'s sleep', ALL, 'h', 'Hours slept', { sleep: 1 }), K('In bed by', 'steady', ALL, 'Phone out of reach', { bed: 1 }), K('Phone off before bed', 'steady', ALL, 'Phone face down')]]]],
  ['people', 'Friends and family', 'Call my parents every week', [
    ['Stay in touch', { k: 'count', what: 'Moments' }, ['words'], [K('Call or see someone', 'steady', [2, 6], 'Send one message'), K('Message someone first', 'light', [0, 4], 'Reply to one message')]]]],
  ['home', 'Chores', 'Keep the kitchen clean', [
    ['Clean home', { k: 'count', what: 'Chores' }, ['words'], [K('Reset one room', 'steady', ALL, 'Put away five things'), K('Laundry', 'steady', [5], 'Start one load')]]]]
].map(([track, title, example, options]) => ({ track, title, example, options: options.map(([name, metric, ask, q]) => ({ name, metric, ask, q })) }));
C.unit = (s, u) => u === 'w' ? s.profile.units.w : u === 'd' ? s.profile.units.d : u === 'c' ? s.profile.units.c : u || '';
C.say = (s, v, u) => { if (v == null) return ''; const n = (+v).toLocaleString('en-US', { maximumFractionDigits: 1 }), x = C.unit(s, u); return u === 'c' ? x + n : x ? `${n} ${x}` : n; };
/* A safe pace for body weight: the CDC advises about 1 to 2 lb a week. */
C.weightCheck = (now, goal, unit) => { const kg = unit === 'kg' ? 1 : 0.4536; if (!(now > 0 && goal > 0)) return ''; if (goal * kg < 45) return 'That target is very low. Please choose it with a doctor.'; if (now > goal && (now - goal) / now > 0.2) return `Start with a nearer target, like ${Math.round(now * 0.9)} ${unit}. You can move it later.`; return ''; };

/* The ladder every goal climbs by itself. Rules are checked against what was logged. */
C.ladder = (s, m) => {
  const wk = [{ text: 'First full week on plan', r: { t: 'wk', v: 1 } }, { text: '4 weeks on plan', r: { t: 'wk', v: 4 } }, { text: '12 weeks on plan', r: { t: 'wk', v: 12 } }];
  if (!m) return wk; const part = p => { const v = m.k === 'last' ? m.now + (m.goal - m.now) * p : m.goal * p, nice = m.u === 'c' ? Math.round(v / 5) * 5 : Math.round(v * 10) / 10; return { text: `Reach ${C.say(s, p === 1 ? m.goal : nice, m.u)}`, r: { t: 'val', v: p === 1 ? m.goal : nice } }; };
  if (['sum', 'last', 'best'].includes(m.k)) return m.goal && (m.k !== 'last' || m.now) ? [wk[0], part(0.25), part(0.5), part(0.75), part(1)] : wk;
  if (m.k === 'week') return [wk[0], { text: '10 hours in total', r: { t: 'h', v: 10 } }, wk[1], { text: '25 hours in total', r: { t: 'h', v: 25 } }, { text: '50 hours in total', r: { t: 'h', v: 50 } }, { text: '100 hours in total', r: { t: 'h', v: 100 } }];
  if (m.k === 'avg') return [{ text: `Average ${m.goal} h for a week`, r: { t: 'val', v: m.goal } }, wk[0], wk[1], wk[2]];
  if (m.k === 'calm') return [wk[0], { text: 'Calm score 50', r: { t: 'val', v: 50 } }, { text: 'Calm score 75', r: { t: 'val', v: 75 } }, wk[1]];
  return [{ text: '10 times', r: { t: 'n', v: 10 } }, wk[0], { text: '50 times', r: { t: 'n', v: 50 } }, wk[1], { text: '100 times', r: { t: 'n', v: 100 } }];
};

/* Everything logged for a goal, oldest first. */
C.logs = (s, gid) => C.allDates(s).flatMap(k => C.doneOn(s, k).filter(d => d.g === gid && !d.ms).map(d => Object.assign({ k }, d)));
const MOVE = ['muscle', 'weight', 'fitness', 'marathon'];
C.week = (s, g, mon) => {
  const end = C.add(mon, 6), qs = C.live(s.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent), ls = C.logs(s, g.id).filter(l => l.k >= mon && l.k <= end && !l.log && !(s.quests[l.id] || {}).parent);
  const plan = qs.reduce((t, q) => { if (q.times) return t + q.times; let n = 0; for (let i = 0; i < 7; i++) { const d = C.add(mon, i); if (q.days.includes(i) && d >= (q.from || '') && !(s.days[d] || {}).pause) n++; } return t + n; }, 0);
  let min = ls.reduce((t, l) => t + (l.m || 0), 0); if (g.track === 'marathon' && qs.length) for (let i = 0; i < 7; i++) min += C.runsOn(s, C.add(mon, i)).reduce((t, r) => t + (r.min || 0), 0);
  return { plan, did: Math.min(ls.length, plan || ls.length), n: ls.length, min, hit: plan > 0 && ls.length >= plan * 0.8 };
};
C.values = (s, g) => { const m = g.metric; if (!m) return []; if (m.k === 'avg') return Object.entries(s.journal).filter(([, j]) => !j.del && +j.sleep > 0).map(([k, j]) => ({ k, v: +j.sleep })).sort((a, b) => a.k < b.k ? -1 : 1); return C.logs(s, g.id).filter(l => l.v != null).map(l => ({ k: l.k, v: +l.v })); };
C.calm = (s, g, today) => {
  let due = 0, did = 0, move = 0; const sl = [];
  for (let i = 0; i < 14; i++) { const k = C.add(today, -i), done = C.doneOn(s, k); C.live(s.quests).forEach(q => { if (q.goalId === g.id && !q.archived && q.days.includes(C.dow(k)) && k >= (q.from || '')) { const d = done.some(x => x.id === q.id); if (i || d) due++; if (d) did++; } }); if (C.runsOn(s, k).length || done.some(d => !d.ms && d.m > 0 && MOVE.includes(d.t || (s.goals[d.g] || {}).track))) move++; const h = +(s.journal[k] || {}).sleep; if (h) sl.push(h); }
  const sleep = sl.length ? Math.max(0, Math.min(1, (sl.reduce((a, b) => a + b, 0) / sl.length - 4) / 3)) : 0, long = Math.min(1, due / 10);
  return { score: Math.round(due ? did / due * long * 70 + sleep * 15 + Math.min(1, move / 6) * 15 : sleep * 15 + Math.min(1, move / 6) * 15), practice: Math.round(due ? did / due * long * 70 : 0), sleep: Math.round(sleep * 15), move: Math.round(Math.min(1, move / 6) * 15) };
};
/* Where a goal stands right now. */
C.progress = (s, g, today) => {
  const m = g.metric, mon = C.monday(today), w = C.week(s, g, mon), prev = C.week(s, g, C.add(mon, -7)), vs = C.values(s, g), o = { w, prev, vs, now: null, goal: m && m.goal, pct: null, text: '' };
  if (!m) { o.pct = w.plan ? Math.min(1, w.n / w.plan) : 0; o.text = `${w.n} of ${w.plan} this week`; return o; }
  if (m.k === 'sum') { o.now = (m.now || 0) + vs.reduce((t, x) => t + x.v, 0); o.pct = m.goal ? o.now / m.goal : null; }
  else if (m.k === 'last') { o.now = vs.length ? vs[vs.length - 1].v : m.now; o.pct = m.goal && m.now && m.goal !== m.now ? (o.now - m.now) / (m.goal - m.now) : null; }
  else if (m.k === 'best') { const r = g.track === 'marathon' ? C.live(s.runs).map(x => x.dist ? (x.unit === s.profile.units.d ? +x.dist : x.dist * (x.unit === 'km' ? 0.6214 : 1.609)) : 0) : []; o.now = Math.max(m.now || 0, 0, ...vs.map(x => x.v), ...r); o.pct = m.goal ? o.now / m.goal : null; }
  else if (m.k === 'avg') { const l = vs.filter(x => x.k > C.add(today, -7) && x.k <= today); o.nLogs = l.length; o.now = l.length ? l.reduce((t, x) => t + x.v, 0) / l.length : null; o.pct = o.now == null ? 0 : o.now / m.goal; }
  else if (m.k === 'week') { const qs = C.live(s.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent && q.kind === 'time'), plan = qs.reduce((t, q) => t + q.min * (q.times || q.days.length), 0), d = m.u === 'h' ? 60 : 1; o.goal = m.goal || Math.round(plan / d * 10) / 10; o.now = Math.round(w.min / d * 10) / 10; o.pct = o.goal ? o.now / o.goal : 0; }
  else if (m.k === 'calm') { o.calm = C.calm(s, g, today); o.now = o.calm.score; o.goal = m.goal || 75; o.pct = o.now / 100; }
  else { o.goal = m.goal || w.plan; o.now = w.n; o.pct = o.goal ? w.n / o.goal : 0; }
  o.pct = o.pct == null ? null : Math.max(0, Math.min(1, o.pct));
  o.text = m.k === 'calm' ? `Calm score ${o.now}` : o.now == null ? 'Nothing logged yet' : m.k === 'count' ? `${o.now} of ${o.goal} this week` : m.k === 'week' ? `${o.now} of ${C.say(s, o.goal, m.u)} this week` : m.k === 'avg' ? `${C.say(s, Math.round(o.now * 10) / 10, 'h')} average, aiming for ${m.goal}` : o.goal ? `${C.say(s, o.now, m.u)} of ${C.say(s, o.goal, m.u)}` : C.say(s, o.now, m.u);
  if (m.k === 'last' && o.goal) o.text = `${C.say(s, o.now, m.u)}, aiming for ${C.say(s, o.goal, m.u)}`;
  return o;
};
/* Milestones that have become true. The page marks them; nobody has to tick them. */
C.reached = (s, today) => C.live(s.goals).filter(g => !g.archived).flatMap(g => {
  const open = Object.entries(g.ms || {}).filter(([, m]) => !m.del && !m.done && m.r); if (!open.length) return [];
  const ls = C.logs(s, g.id).filter(l => !l.log), p = C.progress(s, g, today), hours = ls.reduce((t, l) => t + (l.m || 0), 0) / 60; let weeks = 0;
  if (ls.length && open.some(([, m]) => m.r.t === 'wk')) for (let k = C.monday(ls[0].k); k <= today; k = C.add(k, 7)) if (C.week(s, g, k).hit) weeks++;
  return open.filter(([, m]) => { const r = m.r; if (r.t === 'wk') return weeks >= r.v; if (r.t === 'h') return hours >= r.v; if (r.t === 'n') return ls.length >= r.v; if (r.t !== 'val' || p.now == null || !g.metric) return false; if (g.metric.k === 'avg') return p.nLogs >= 5 && p.now >= r.v - 0.05; return g.metric.k === 'last' && g.metric.goal < g.metric.now ? p.vs.length > 0 && p.now <= r.v : (g.metric.k !== 'last' || p.vs.length > 0) && p.now >= r.v; }).map(([id, m]) => ({ g: g.id, id, text: m.text }));
});

/* ---------- the weekly coach: looks at last week, says one honest thing per goal and changes the plan by one small step ---------- */
C.coach = (s, today) => {
  const mon = C.monday(today), last = C.add(mon, -7), load = C.typicalLoad(s), cap = d => d > 4 ? s.profile.capEnd : s.profile.capWeek;
  return C.live(s.goals).filter(g => !g.archived).map(g => {
    const w = C.week(s, g, last), qs = C.live(s.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent), main = qs.find(q => q.kind === 'time' && !q.times), p = C.progress(s, g, today), m = g.metric; if (!w.plan) return null;
    const rate = w.n / w.plan, o = { g, w, line: '', act: null };
    if (m && m.k === 'sum' && m.goal) { const q = qs.find(x => x.kind === 'num'), left = Math.max(0, m.goal - p.now), weeks = m.by && m.by > today ? Math.max(1, Math.ceil(C.diff(today, m.by) / 7)) : 0, each = weeks ? Math.ceil(left / weeks / 5) * 5 : 0; if (!left) o.line = 'Goal reached. Pick the next one.'; else if (each && q && each !== q.def) { o.line = `${C.say(s, left, m.u)} to go. ${C.say(s, each, m.u)} a week gets you there on time.`; o.act = { q: q.id, def: each }; } else o.line = `${C.say(s, left, m.u)} to go.`; return o; }
    if (m && m.k === 'avg') { const l = C.values(s, g).filter(x => x.k >= last && x.k < mon), a = l.length ? l.reduce((t, x) => t + x.v, 0) / l.length : 0, q = qs.find(x => x.bed); o.line = !a ? 'Log your sleep and I can help more.' : a >= m.goal - 0.25 ? `${a.toFixed(1)} h a night. Keep this bedtime.` : `${a.toFixed(1)} h a night, aiming for ${m.goal}. Try bed 15 minutes earlier.`; if (a && a < m.goal - 0.25 && q) { const [h, n] = q.bed.split(':').map(Number), t = (h * 60 + n - 15 + 1440) % 1440; o.act = { q: q.id, bed: `${pad(Math.floor(t / 60))}:${pad(t % 60)}` }; } return o; }
    if (m && m.k === 'last' && g.track === 'weight') { const v = C.values(s, g).filter(x => x.k < mon), a = v[v.length - 1], b = [...v].reverse().find(x => a && C.diff(x.k, a.k) >= 5), per = a && b ? (b.v - a.v) / C.diff(b.k, a.k) * 7 : null; if (per != null && per > a.v * 0.01) { o.line = 'That is dropping fast. Eat enough, and slow is what lasts. Check with a doctor if you did not plan it.'; return o; } }
    if (rate >= 0.9 && main) { const to = main.min + 5, room = main.days.every(d => load[d] + 5 <= cap(d)); o.line = `${w.n} of ${w.plan} done. Strong week.`; if (room && to <= 120) { o.line += ` Add 5 minutes to "${main.name}"?`; o.act = { q: main.id, min: to }; } }
    else if (rate >= 0.9) o.line = `${w.n} of ${w.plan} done. Strong week, keep it.`;
    else if (rate >= 0.5) o.line = `${w.n} of ${w.plan} done. Same plan, this week we finish it.`;
    else if (main && main.days.length > 2) { o.line = `${w.n} of ${w.plan} done. One day less, so it fits your life.`; const miss = main.days.map(d => { let n = 0; for (let i = 1; i < 4; i++) { const x = ((s.days[C.add(C.add(mon, -7 * i), d)] || {}).done || {})[main.id]; if (x && !x.off) n++; } return [n, d]; }).sort((a, b) => a[0] - b[0] || b[1] - a[1])[0][1]; o.act = { q: main.id, days: main.days.filter(d => d !== miss) }; }
    else if (main && main.min > 10) { o.line = `${w.n} of ${w.plan} done. Shorter sessions this week.`; o.act = { q: main.id, min: Math.max(10, five(main.min * 0.7)) }; }
    else o.line = `${w.n} of ${w.plan} done. A fresh week starts now.`;
    if (m && m.k === 'last' && p.now != null && p.vs.length > 1) o.line += ` ${m.what}: ${C.say(s, p.now, m.u)}.`;
    return o;
  }).filter(Boolean);
};

/* ---------- coins: small rewards along the way, spent in a shop you fill yourself ---------- */
C.COIN = { day: 10, week: 40, ms: 30, level: 20, rank: 150 };
C.SHOP = [['A fancy coffee', 60], ['Movie night', 120], ['A new book', 200], ['A guilt free lazy day', 300], ['Dinner somewhere nice', 450]];
C.coins = (s, today) => {
  const xp = C.totalXP(s); let days = 0, weeks = 0, ms = 0; const wk = {};
  C.allDates(s).forEach(k => { if (k > today) return; if ((C.doneOn(s, k).length || C.runsOn(s, k).length) && C.status(s, k, today) === 'clear') { days++; const m = C.monday(k); wk[m] = (wk[m] || 0) + 1; } ms += C.doneOn(s, k).filter(d => d.ms).length; });
  weeks = Object.values(wk).filter(n => n >= 5).length;
  const got = days * C.COIN.day + weeks * C.COIN.week + ms * C.COIN.ms + (C.level(xp).n - 1) * C.COIN.level + (C.rankIdx(xp) + C.star(xp)) * C.COIN.rank, spent = C.live(s.buys).reduce((t, b) => t + b.c, 0);
  return { got, spent, have: Math.max(0, got - spent), days, weeks };
};
C.MAX_PICKS = 10;

/* picks: [{track, option, words, now, goal, by, bed, lift, measure, unit}]
   Sessions are spread so no day goes past `minutes`. With many goals they take turns: each gets a day before any gets a second.
   Things that are just done take no time budget, but no day gets more than four, or three with many goals. */
C.buildPlan = (picks, minutes, pace, today, u, units) => {
  const k = { easy: 0.7, normal: 1, push: 1.25 }[pace] || 1, S = { profile: { units: Object.assign({ w: 'lb', d: 'mi', c: '$' }, units) } }, goals = {}, quests = {}, load = ALL.map(() => 0), items = [], num = v => { v = parseFloat(String(v == null ? '' : v).replace(/[, ]/g, '')); return v > 0 && v < 1e9 ? v : null; };
  picks.slice(0, C.MAX_PICKS).forEach((p, pi) => {
    const it = C.INTERESTS.find(i => i.track === p.track); let o = it && it.options[p.option || 0]; const id = C.uid() + pi, words = String(p.words || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!it) { if (!words) return; o = { name: '', metric: p.measure === 'num' ? { k: 'sum', u: String(p.unit || '').trim().slice(0, 12), what: 'Total' } : p.measure === 'time' ? { k: 'week', u: 'h' } : { k: 'count', what: 'Times' }, q: [p.measure === 'num' ? N(words, ALL, String(p.unit || '').trim().slice(0, 12), 'How many') : p.measure === 'time' ? T(words, 25, 'steady', WK, 'Two minutes counts') : K(words, 'steady', ALL, 'The smallest step')] }; }
    const m = o.metric ? Object.assign({}, o.metric) : null; if (m) { if (['last', 'sum', 'best'].includes(m.k)) { const a = num(p.now), b = num(p.goal); if (b) m.goal = b; if (a) m.now = a; if (p.by) m.by = p.by; if (p.lift) m.what = String(p.lift).slice(0, 30); } if (m.k === 'avg') m.goal = Math.min(10, Math.max(6, num(p.goal) || 8)); }
    const goalText = m && m.goal && ['sum', 'best'].includes(m.k) ? C.say(S, m.goal, m.u) : '';
    const name = !it ? words : p.track === 'money' && goalText ? `Save ${goalText}${words ? ' for ' + words.replace(/^for /i, '').replace(/^A /, 'a ') : ''}`.slice(0, 80) : p.track === 'marathon' && goalText ? `Run ${goalText} in one go` : m && m.k === 'last' && m.goal ? (p.lift ? `${m.what} ${C.say(S, m.goal, m.u)}` : `${it.title}: ${C.say(S, m.goal, m.u)}`) : p.track === 'sleep' ? `Sleep ${m.goal} hours` : words || (it.options.length > 1 ? `${it.title}: ${o.name.toLowerCase()}` : it.title);
    const ms = {}; C.ladder(S, m).forEach((x, n) => { ms['m' + n] = Object.assign({ n, u }, x); }); if (it && words && p.track !== 'money') ms.end = { text: words, n: 99, u };
    goals[id] = { id, name, track: it ? p.track : 'life', why: '', due: p.by || '', metric: m, ms, u };
    o.q.forEach((q, n) => {
      const x = { id: C.uid() + pi + n, goalId: id, kind: q.kind, name: q.name, min: 0, effort: q.effort, want: q.days, days: [], floorName: q.tiny || '', phys: !!q.phys, n, inside: q.inside || [] };
      if (q.kind === 'time') x.min = Math.min(five(q.min * k), Math.max(5, Math.floor(minutes * (picks.length > 1 ? 0.6 : 1) / 5) * 5));
      if (q.unit != null) { x.unit = q.unit; x.what = q.what; } if (q.sleep) { x.sleep = true; x.def = 7.5; } if (q.bed) { x.bed = /^\d\d:\d\d$/.test(p.bed || '') ? p.bed : '23:00'; }
      if (q.main && m.goal) { const weeks = p.by && p.by > today ? Math.max(1, Math.ceil(C.diff(today, p.by) / 7)) : 26; x.def = Math.ceil(Math.max(0, m.goal - (m.now || 0)) / weeks / 5) * 5; } if (q.name === 'Test your lift' && p.lift) x.name = `Log your top ${m.what.toLowerCase()}`;
      items.push(x);
    });
  });
  const cap = picks.length > 3 ? 3 : 4, cnt = ALL.map(() => 0), place = (x, min) => { const timed = x.kind === 'time', free = x.want.filter(d => !x.days.includes(d) && (timed ? load[d] + min <= minutes : cnt[d] < cap)); if (!free.length) return false; const gap = d => Math.min(7, ...x.days.map(e => Math.min(Math.abs(d - e), 7 - Math.abs(d - e)))), l = timed ? load : cnt; free.sort((a, b) => l[a] - l[b] || gap(b) - gap(a) || a - b); x.days.push(free[0]); if (timed) load[free[0]] += min; else cnt[free[0]]++; return true; };
  const timed = items.filter(x => x.kind === 'time'), rest = items.filter(x => x.kind !== 'time').sort((a, b) => (a.kind === 'num' ? 0 : 1) - (b.kind === 'num' ? 0 : 1) || a.n - b.n);
  [timed.filter(x => !x.n), timed.filter(x => x.n), rest].forEach(list => {
    list.forEach(x => { while (!place(x, x.min) && x.min > 5) x.min -= 5; if (!x.days.length && x.kind === 'time' && !x.n) { const d = load.indexOf(Math.min(...load)); if (load[d] + 5 <= minutes) { x.days.push(d); load[d] += 5; } } });
    for (let round = 0, moved = true; round < 6 && moved; round++) { moved = false; list.forEach(x => { if (x.days.length && x.days.length < x.want.length && place(x, x.min)) moved = true; }); }
  });
  items.filter(x => x.days.length).forEach(x => {
    const { want, n, inside, ...q } = x; quests[x.id] = Object.assign(q, { days: x.days.sort(), times: 0, floor: 5, from: today, u });
    inside.forEach((name, i) => { const id = x.id + 'i' + i; quests[id] = { id, goalId: x.goalId, parent: x.id, kind: 'check', name, min: 0, effort: 'steady', days: quests[x.id].days.slice(), times: 0, floor: 5, floorName: '', from: today, u }; });
  });
  return { goals, quests };
};

/* Joining on a day with nothing planned would be an empty start, so the first quest of each goal also runs today. */
C.firstDay = (quests, today) => {
  quests = quests.filter(q => !q.parent && q.kind !== 'num'); if (quests.some(q => q.days.includes(C.dow(today)))) return;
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
      '.read': me, '.write': `(${own}) || (${me} && !data.exists() && newData.exists()) || (${me} && !newData.exists() && data.child('status').val() !== 'denied')`, '.validate': "newData.hasChildren(['email', 'status', 'at'])",
      email: { '.validate': `${keep} || newData.val() === auth.token.email` },
      name: { '.validate': 'newData.isString() && newData.val().length <= 60' },
      note: { '.validate': 'newData.isString() && newData.val().length <= 300' },
      at: { '.validate': 'newData.isNumber()' },
      status: { '.validate': `${keep} || newData.val() === 'pending'` },
      cloud: { '.validate': `${keep} && newData.isBoolean()` },
      $other: { '.validate': false }
    } },
    profiles: { $uid: { '.read': `(${me}) || (auth != null && root.child('friends').child($uid).child(auth.uid).val() === true)`, '.write': `(${me} && ${member}) || (${own} && !newData.exists())`, '.validate': "newData.hasChildren(['name', 'level'])",
      name: { '.validate': 'newData.isString() && newData.val().length <= 30' }, on: { '.validate': 'newData.isString() && newData.val().length === 10' }, code: { '.validate': 'newData.isString() && newData.val().length === 8' },
      ...Object.fromEntries(['level', 'rank', 'star', 'streak', 'days', 'xp'].map(f => [f, { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() < 10000000' }])), $other: { '.validate': false } } },
    codes: { $code: { '.read': `auth != null && ${member}`, '.write': `auth != null && ${member} && ((!data.exists() && newData.val() === auth.uid) || (data.val() === auth.uid && !newData.exists()))`, '.validate': '$code.matches(/^[A-Z2-9]{8}$/)' } },
    friends: { $uid: { '.read': me, $fid: { '.write': `auth != null && ${member} && (auth.uid === $uid || (auth.uid === $fid && !newData.exists()))`, '.validate': "newData.val() === true && $uid !== $fid" } } },
    asks: { $uid: { '.read': me, $fid: { '.write': `auth != null && ${member} && ((auth.uid === $fid && $uid !== $fid) || (auth.uid === $uid && !newData.exists()))`, '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 30' } } },
    cheers: { $uid: { '.read': me, $fid: { '.write': `auth != null && ${member} && ((auth.uid === $fid && root.child('friends').child($uid).child(auth.uid).val() === true) || (auth.uid === $uid && !newData.exists()))`, '.validate': 'newData.isNumber() && newData.val() <= now' } } },
    users: { $uid: (x => ({ '.read': x, '.write': `(${x}) || (${me} && !newData.exists()) || (${own} && !newData.exists())` }))(`${me} && (${keep} || (${access}.child('status').val() === 'approved' && ${access}.child('cloud').val() === true))`) }
  } };
};

if (typeof module !== 'undefined') module.exports = C; else root.Core = C;
})(this);
