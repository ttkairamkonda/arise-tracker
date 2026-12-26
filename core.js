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
C.sessionsOn = (s, k) => s.marathon.start ? C.planned(s).filter(x => x.date === k) : [];
C.raceDate = start => C.add(start, 17 * 7 + 6);
C.planWeek = (s, k) => s.marathon.start ? Math.floor(C.diff(s.marathon.start, C.monday(k)) / 7) : -1;
C.inPlan = (s, k) => { const w = C.planWeek(s, k); return !!s.plan.json && w >= 0 && w < 18; };

/* ---------- the training week ----------
   Runs come first, from the marathon plan when there is one. Then strength, then flexibility, then cardio and the long meditation,
   each on the days where it disturbs the others least. Worked out fresh for every week, because the runs move. */
const five = x => Math.max(5, Math.round(x / 5) * 5);
const combos = (n, of) => { const out = [], go = (i, c) => { if (c.length === n) { out.push(c); return; } for (let j = i; j < of.length; j++) go(j + 1, c.concat(of[j])); }; go(0, []); return out; };
C.STRENGTH = {
  U: { name: 'Strength: upper body', tip: 'Press or push ups, rows, shoulder press, curls, triceps. 3 sets of 8 to 12 each, last two reps hard but clean.' },
  L: { name: 'Strength: legs and core', tip: 'Squats, lunges, hip hinge, calf raises, planks. 3 sets of 8 to 12 each. Leave two reps in the tank so your runs stay good.' },
  F: { name: 'Strength: full body', tip: 'Squat, push, hip hinge, pull, plank. 3 sets of 8 to 12 each, last two reps hard but clean.' }
};
const FLEX_TIP = 'Hips, hamstrings, calves and ankles, 45 seconds each side. Then balance on one leg, 3 times 30 seconds a side.';
const alive = (s, q) => !q.del && !q.archived && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del;
C.autos = s => Object.values(s.quests).filter(q => q && (q.auto || q.long) && alive(s, q));
C.ownStrength = s => C.autos(s).some(q => q.auto && q.auto.role === 'strength');
/* With your own strength days, the plan's weekly strength slot is one of them instead of an extra. */
C.planned = s => C.ownStrength(s) ? C.schedule(s).filter(x => x.type !== 'strength') : C.schedule(s);
let tmemo = new Map();
C.training = (s, mon) => {
  const qs = C.autos(s), on = C.inPlan(s, mon), all = on ? C.schedule(s).filter(x => x.date >= mon && x.date <= C.add(mon, 6)) : [];
  const key = mon + '|' + qs.map(q => [q.id, q.auto ? q.auto.role + q.auto.n : '', q.long ? q.long.min : '']).join() + '|' + all.map(x => x.key + x.date + x.load).join();
  if (tmemo.has(key)) return tmemo.get(key); if (tmemo.size > 400) tmemo = new Map();
  const out = {}, put = (q, d, v) => { (out[q.id] = out[q.id] || {})[d] = v || {}; }, role = r => qs.filter(q => q.auto && q.auto.role === r), run = {}, week = on ? C.planWeek(s, mon) : -1;
  all.filter(x => x.type !== 'strength').forEach(x => { const d = C.dow(x.date); run[d] = { long: x.type === 'long' || x.type === 'race', speed: x.type === 'speed' }; });
  const slot = all.filter(x => x.type === 'strength').map(x => C.dow(x.date));
  if (!on) role('run').forEach(q => ({ 1: [5], 2: [1, 5], 3: [1, 3, 5], 4: [0, 1, 3, 5], 5: [0, 1, 3, 4, 6] }[Math.min(5, q.auto.n)] || [5]).forEach((d, i, a) => { const long = i === a.length - 1 && a.length > 1; run[d] = { long, speed: false }; put(q, d, long ? { name: 'Long easy run', min: five(q.min * 1.6), long: true } : {}); }));
  const has = d => run[(d + 7) % 7], gym = {}, bend = {};
  role('strength').slice(0, 1).forEach(q => {
    let n = Math.min(6, q.auto.n); if (week === 15) n = Math.min(n, 3); if (week === 16) n = Math.min(n, 2); if (week === 17) n = Math.min(n, 1);     // taper: arrive fresh on race day
    let best = null; const kinds = n >= 4 ? combos(n >= 6 ? 3 : 2, [...Array(n).keys()]).map(l => [...Array(n).keys()].map(i => l.includes(i) ? 'L' : 'U')) : [Array(n).fill('F')];
    combos(n, week === 17 ? [0, 1, 2] : [0, 1, 2, 3, 4, 5, 6]).forEach(ds => kinds.forEach(ks => {
      let p = 0; const at = {}; ds.forEach((d, i) => { at[d] = ks[i]; });
      ds.forEach((d, i) => {
        const leg = ks[i] === 'L' ? 1 : ks[i] === 'F' ? 0.7 : 0, r = has(d), nx = d < 6 ? run[d + 1] : null, pv = d > 0 ? run[d - 1] : null;
        if (r) p += r.long ? 200 : r.speed ? 5 + 10 * leg : 1 + 3 * leg; else p += 2;
        if (nx && nx.long) p += 3 + 90 * leg; if (nx && nx.speed) p += 25 * leg; if (pv && pv.long) p += 2 + 22 * leg;
        if (d < 5 && run[d + 2] && run[d + 2].long) p += 5 * leg;
        const y = at[d - 1]; if (y) p += y === ks[i] ? (leg ? 45 : 30) : 5; if (at[d - 1] && at[d - 2]) p += 8;
        if (slot.includes(d)) p -= 3; if (d === 6) p += 4;
      });
      const free = [0, 1, 2, 3, 4, 5, 6].filter(d => !run[d] && !at[d]).length; if (!free) p += 60;                                      // one day with no run and no weights, whenever possible
      if (!best || p < best.p - 1e-9) best = { p, at };
    }));
    if (best) Object.entries(best.at).forEach(([d, k]) => { gym[d] = k; put(q, d, { name: C.STRENGTH[k].name, tip: C.STRENGTH[k].tip }); });
  });
  role('flex').slice(0, 1).forEach(q => {
    let best = null; combos(Math.min(7, q.auto.n), [0, 1, 2, 3, 4, 5, 6]).forEach(ds => { let p = 0; ds.forEach((d, i) => { const r = run[d]; if (r) p += r.long ? 12 : r.speed ? 6 : 1; if (week === 17 && d === 5) p += 9; if (gym[d]) p += 3; if (d > 0 && run[d - 1] && run[d - 1].long) p -= 1.5; if (i) p += Math.max(0, 3 - (d - ds[i - 1])) * 3; }); if (![0, 1, 2, 3, 4, 5, 6].some(d => !run[d] && !gym[d] && !ds.includes(d))) p += 2; if (!best || p < best.p - 1e-9) best = { p, ds }; });
    best.ds.forEach(d => { bend[d] = 1; put(q, d, { tip: FLEX_TIP }); });
  });
  role('cardio').slice(0, 1).forEach(q => { const ds = [0, 1, 2, 3, 4, 5, 6].filter(d => !run[d] && !gym[d]); const keep = Object.keys(run).length + Object.keys(gym).length ? ds.slice(1) : ds; const n = Math.min(q.auto.n, keep.length); const best = combos(n, keep).map(c => [c.reduce((t, d, i) => t + (i && d - c[i - 1] < 2 ? 1 : 0) + (d > 4 ? 0.5 : 0), 0), c]).sort((a, b) => a[0] - b[0])[0]; if (best) best[1].forEach(d => put(q, d)); });
  qs.filter(q => q.long).forEach(q => { const load = d => (run[d] ? run[d].long ? 6 : run[d].speed ? 4 : 2 : 0) + (gym[d] ? 3 : 0) + (bend[d] ? 1 : 0) - (d === 6 ? 0.6 : d === 5 ? 0.3 : 0), d = [0, 1, 2, 3, 4, 5, 6].filter(d => !q.days || q.days.includes(d)).sort((a, b) => load(a) - load(b))[0]; if (d != null) put(q, d, { name: q.long.name, min: q.long.min, tip: 'Sit comfortably, follow the breath, start again each time the mind wanders. No rush today.' }); });
  const v = { days: out, run, gym, bend, on }; tmemo.set(key, v); return v;
};
/* Is this quest on for this day, and in which form? */
C.on = (s, q, k) => q.auto ? !!(C.training(s, C.monday(k)).days[q.id] || {})[C.dow(k)] : (q.days || []).includes(C.dow(k));
C.variant = (s, q, k) => { const v = q.auto || q.long ? ((C.training(s, C.monday(k)).days[q.id] || {})[C.dow(k)] || {}) : {}; return { name: v.name || q.name, min: v.min || q.min, tip: v.tip || '' }; };
C.perWeek = q => q.times || (q.auto ? q.auto.n : (q.days || []).length);

/* ---------- quests that bend instead of break ----------
   A missed quest comes back smaller next time and grows back as it gets done. Nothing is stored: it is read from the last two weeks. */
C.fit = (s, q, k) => {
  if (q.times || q.parent || q.kind === 'num' || q.kind !== 'check' && q.min <= 5) return 1;
  let f = 1;
  for (let i = 14; i >= 1; i--) {
    const d = C.add(k, -i), day = s.days[d] || {};
    if (d < (q.from || '') || (q.tuned && d < q.tuned) || day.pause || !C.on(s, q, d)) continue;
    const x = (day.done || {})[q.id];
    f = x && !x.off ? Math.min(1, f + (x.l === 'min' ? 0.15 : 0.4)) : Math.max(0.35, f * 0.65);
  }
  return f;
};
const five0 = x => Math.max(5, Math.round(x / 5) * 5);
C.minutes = (s, q, k) => { if (q.kind !== 'time') return 0; const min = C.variant(s, q, k).min, f = C.fit(s, q, k); return f < 1 ? Math.min(min, five(min * f)) : min; };

/* Yesterday's miss gets one small second chance today, unless it is on today's list anyway. */
C.rescue = (s, k) => {
  const y = C.add(k, -1), day = s.days[y] || {}; if (day.pause) return null;
  const dow = C.dow(y), today = C.dow(k), ok = q => !q.archived && !q.times && !q.parent && !q.auto && q.kind === 'time' && (q.from || '') <= y && q.days.includes(dow) && !q.days.includes(today) && !(s.goals[q.goalId] || {}).archived && !(s.goals[q.goalId] || {}).del;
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
    const row = { q, done: isDone(q) }; row.min = row.done ? row.done.m0 || row.done.m || 0 : C.minutes(s, q, k); row.easy = !row.done && (q.kind === 'check' ? !!q.floorName && C.fit(s, q, k) < 1 : row.min < C.variant(s, q, k).min); row.v = C.variant(s, q, k);
    row.inside = qs.filter(x => x.parent === q.id).map(x => ({ q: x, done: isDone(x) }));
    if (q.times) { row.n = C.weekCount(s, q.id, k); if (row.n < q.times || row.done) flex.push(row); return; }
    if (!C.on(s, q, k) && q.also !== k && !row.done) return;      // `also` = one extra date, used for someone's first day
    if (q.phys && !q.auto && (hard || rest)) { row.optional = true; row.why = rest ? 'Rest day in your marathon plan' : 'Hard run today, so this can wait'; }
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
    if (C.on(s, q, k)) due++; else if (!ok) continue;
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
/* Minutes a week really holds, day by day, runs included. */
C.weekLoad = (s, mon) => ALL7.map(d => { const k = C.add(mon, d); return C.live(s.quests).filter(q => !q.parent && q.kind === 'time' && alive(s, q)).reduce((t, q) => t + (q.times ? q.min * q.times / 7 : C.on(s, q, k) ? C.variant(s, q, k).min : 0), 0) + C.sessionsOn(s, k).reduce((t, x) => t + x.min, 0); }).map(Math.round);
const ALL7 = [0, 1, 2, 3, 4, 5, 6];
C.typicalLoad = (s, mon) => C.weekLoad(s, mon || C.monday(C.key(new Date())));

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
    ['By body weight', { k: 'last', u: 'w', what: 'Body weight' }, ['days', 'now', 'goal'], [T('Strength', 45, 'hard', null, 'One set of push ups and squats', { role: 'strength', n: 3, main: 1, floorMin: 30 }), K('Protein with every meal', 'steady', ALL, 'Protein with one meal'), N('Weigh in', [5], 'w', 'Body weight')]],
    ['By a lift', { k: 'last', u: 'w', what: 'Bench press' }, ['days', 'lift', 'now', 'goal'], [T('Strength', 45, 'hard', null, 'One set of push ups and squats', { role: 'strength', n: 3, main: 1, floorMin: 30 }), K('Protein with every meal', 'steady', ALL, 'Protein with one meal'), N('Test your lift', [4], 'w', 'Top set')]]]],
  ['marathon', 'Run', '', [
    ['My marathon plan', { k: 'plan' }, ['start'], []],
    ['Run farther', { k: 'best', u: 'd', what: 'Longest run' }, ['days', 'dist'], [T('Easy run', 25, 'hard', null, 'Walk 10 minutes', { role: 'run', n: 3, main: 1, floorMin: 15, unit: 'd', what: 'Distance' })]]]],
  ['fitness', 'Get fit', 'Climb the stairs without losing my breath', [
    ['Flexibility and balance', { k: 'count', what: 'Sessions' }, ['days', 'words'], [T('Flexibility and balance', 25, 'steady', null, 'Two stretches', { role: 'flex', n: 2, main: 1, floorMin: 10 })]],
    ['Stay active', { k: 'week', u: 'min', all: true }, ['days', 'words'], [T('Workout or fast walk', 30, 'steady', null, 'Dance to one song', { role: 'cardio', n: 4, main: 1, floorMin: 15 })]]]],
  ['weight', 'Lose weight', '', [
    ['Steady', { k: 'last', u: 'w', what: 'Body weight' }, ['days', 'now', 'goal'], [T('Brisk walk', 30, 'steady', null, 'Walk around the block', { role: 'cardio', n: 5, main: 1, floorMin: 15 }), K('Vegetables with two meals', 'steady', ALL, 'One vegetable today'), K('Cook at home', 'steady', [0, 2, 4, 6], 'Make something simple'), N('Weigh in', [5], 'w', 'Body weight')]]]],
  ['mind', 'Calm mind', 'Stop taking work stress home', [
    ['Meditate', { k: 'calm' }, ['long', 'words'], [T('Meditate', 10, 'steady', ALL, 'Three slow breaths', { long: { name: 'Long meditation', min: 30 } })]],
    ['Read and unwind', { k: 'calm' }, ['words'], [T('Read a book', 20, 'steady', ALL, 'Read two pages')]]]],
  ['sleep', 'Sleep', '', [
    ['Sleep enough', { k: 'avg', u: 'h', what: 'Hours slept' }, ['hours', 'bed'], [N('Log last night\'s sleep', ALL, 'h', 'Hours slept', { sleep: 1 }), K('Phone off before bed', 'steady', ALL, 'Phone face down'), K('In bed by', 'steady', ALL, 'Lights low', { bed: 1 })]]]],
  ['research', 'Research', 'Submit my paper to ACL', [
    ['A paper', { k: 'week', u: 'h' }, ['days', 'words', 'by'], [T('Deep work session', 60, 'hard', null, 'Open the draft and write one sentence', { role: 'work', n: 5, main: 1, floorMin: 25, inside: ['Read one paper, write 3 lines', 'Write 150 words', 'Fix one figure or table', 'Write down the next step'] })]],
    ['Experiments', { k: 'week', u: 'h' }, ['days', 'words'], [T('Deep work session', 60, 'hard', null, 'Write down the next step', { role: 'work', n: 5, main: 1, floorMin: 25, inside: ['Run one experiment', 'Log the result and what it means', 'Read one paper, write 3 lines', 'Plan the next run'] })]],
    ['A new topic', { k: 'week', u: 'h' }, ['days', 'words'], [T('Reading session', 45, 'hard', null, 'Read one abstract', { role: 'work', n: 5, main: 1, floorMin: 25, inside: ['Read one paper, write 3 lines', 'Add it to my comparison table', 'Write one open question'] })]]]],
  ['study', 'Study', 'Pass my statistics final', [
    ['An exam', { k: 'week', u: 'h' }, ['days', 'words', 'by'], [T('Study session', 45, 'hard', null, 'Answer one question', { role: 'work', n: 5, main: 1, floorMin: 20, inside: ['Do 10 practice questions', 'Recall yesterday from memory', 'Fix one mistake I made'] })]],
    ['My classes', { k: 'week', u: 'h' }, ['days', 'words'], [T('Study session', 45, 'hard', null, 'Read one page', { role: 'work', n: 5, main: 1, floorMin: 20, inside: ['Review today\'s notes', 'Finish one step of an assignment'] })]],
    ['A new skill', { k: 'week', u: 'h' }, ['days', 'words'], [T('Practice session', 30, 'hard', null, 'Practice for 5 minutes', { role: 'work', n: 5, main: 1, floorMin: 15, inside: ['Finish one lesson', 'Make something small with it'] })]]]],
  ['career', 'Career', 'Get a data analyst job', [
    ['Find a job', { k: 'count', what: 'Applications' }, ['days', 'words'], [T('Job search session', 45, 'hard', null, 'Save one job post', { role: 'work', n: 4, main: 1, floorMin: 20, inside: ['Send one tailored application', 'Message one person', 'Improve one line of my resume'] })]],
    ['Grow at work', { k: 'week', u: 'h' }, ['days', 'words'], [T('Focus session, no messages', 50, 'hard', null, 'Ten focused minutes', { role: 'work', n: 5, main: 1, floorMin: 25, inside: ['Finish the most important task', 'Clear one thing I avoided'] }), K('Write down one win', 'light', [4], 'One line')]],
    ['Side project', { k: 'week', u: 'h' }, ['days', 'words'], [T('Build session', 45, 'hard', null, 'Fix one tiny thing', { role: 'work', n: 3, main: 1, floorMin: 20, inside: ['Ship one small piece', 'Show it to one person'] })]]]],
  ['money', 'Save money', 'A trip', [
    ['Save an amount', { k: 'sum', u: 'c', what: 'Saved' }, ['amount', 'by', 'words'], [N('Move money to savings', [4], 'c', 'Amount', { save: 1 }), K('Note today\'s spending', 'light', ALL, 'Note one purchase'), K('One no-spend day', 'steady', [2], 'Skip one purchase')]]]],
  ['creative', 'Create', 'Record three songs', [
    ['Write', { k: 'week', u: 'h' }, ['days', 'words'], [T('Writing session', 30, 'hard', null, 'Write one sentence', { role: 'work', n: 5, main: 1, floorMin: 15, inside: ['Write 200 words', 'Edit one page'] })]],
    ['Music', { k: 'week', u: 'h' }, ['days', 'words'], [T('Practice session', 30, 'steady', null, 'Play one scale', { role: 'work', n: 5, main: 1, floorMin: 15, inside: ['Work on the hard part slowly', 'Record one take'] })]],
    ['Draw, photo, video', { k: 'week', u: 'h' }, ['days', 'words'], [T('Making session', 30, 'steady', null, 'One tiny sketch', { role: 'work', n: 4, main: 1, floorMin: 15, inside: ['Finish one small piece', 'Share it with someone'] })]]]],
  ['language', 'Language', 'Order food in Spanish', [
    ['Speak and understand', { k: 'week', u: 'h' }, ['days', 'words'], [T('Language session', 20, 'hard', null, 'Say three sentences', { role: 'work', n: 5, main: 1, floorMin: 10, inside: ['Speak out loud for 5 minutes', 'Review 10 words', 'Listen to something real'] })]]]],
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
  if (m.k === 'plan') return [wk[0], wk[1], { text: 'Halfway: 9 weeks on plan', r: { t: 'wk', v: 9 } }, { text: '14 weeks on plan', r: { t: 'wk', v: 14 } }, { text: 'Finish the marathon', r: { t: 'race' } }];
  if (m.k === 'avg') return [{ text: `Average ${m.goal} h for a week`, r: { t: 'val', v: m.goal } }, wk[0], wk[1], wk[2]];
  if (m.k === 'calm') return [wk[0], { text: 'Calm score 50', r: { t: 'val', v: 50 } }, { text: 'Calm score 75', r: { t: 'val', v: 75 } }, wk[1]];
  return [{ text: '10 times', r: { t: 'n', v: 10 } }, wk[0], { text: '50 times', r: { t: 'n', v: 50 } }, wk[1], { text: '100 times', r: { t: 'n', v: 100 } }];
};

/* Everything logged for a goal, oldest first. */
C.logs = (s, gid) => C.allDates(s).flatMap(k => C.doneOn(s, k).filter(d => d.g === gid && !d.ms).map(d => Object.assign({ k }, d)));
const MOVE = ['muscle', 'weight', 'fitness', 'marathon'];
C.week = (s, g, mon) => {
  if (g.metric && g.metric.k === 'plan') { const l = C.planned(s).filter(x => x.date >= mon && x.date <= C.add(mon, 6) && !(s.days[x.date] || {}).pause), d = l.filter(x => s.runs[x.key] && !s.runs[x.key].del); return { plan: l.length, did: d.length, n: d.length, min: d.reduce((t, x) => t + (s.runs[x.key].min || 0), 0), hit: l.length > 0 && d.length >= l.length * 0.8 }; }
  const end = C.add(mon, 6), qs = C.live(s.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent), ls = C.logs(s, g.id).filter(l => l.k >= mon && l.k <= end && !l.log && !(s.quests[l.id] || {}).parent);
  const plan = qs.reduce((t, q) => { if (q.times) return t + q.times; let n = 0; for (let i = 0; i < 7; i++) { const d = C.add(mon, i); if (C.on(s, q, d) && d >= (q.from || '') && !(s.days[d] || {}).pause) n++; } return t + n; }, 0);
  let min = ls.reduce((t, l) => t + (l.m || 0), 0); if (g.track === 'marathon' && qs.length) for (let i = 0; i < 7; i++) min += C.runsOn(s, C.add(mon, i)).reduce((t, r) => t + (r.min || 0), 0);
  return { plan, did: Math.min(ls.length, plan || ls.length), n: ls.length, min, hit: plan > 0 && ls.length >= plan * 0.8 };
};
C.values = (s, g) => { const m = g.metric; if (!m) return []; if (m.k === 'avg') return Object.entries(s.journal).filter(([, j]) => !j.del && +j.sleep > 0).map(([k, j]) => ({ k, v: +j.sleep })).sort((a, b) => a.k < b.k ? -1 : 1); return C.logs(s, g.id).filter(l => l.v != null).map(l => ({ k: l.k, v: +l.v })); };
C.calm = (s, g, today) => {
  let due = 0, did = 0, move = 0; const sl = [];
  for (let i = 0; i < 14; i++) { const k = C.add(today, -i), done = C.doneOn(s, k); C.live(s.quests).forEach(q => { if (q.goalId === g.id && !q.archived && C.on(s, q, k) && k >= (q.from || '')) { const d = done.some(x => x.id === q.id); if (i || d) due++; if (d) did++; } }); if (C.runsOn(s, k).length || done.some(d => !d.ms && d.m > 0 && MOVE.includes(d.t || (s.goals[d.g] || {}).track))) move++; const h = +(s.journal[k] || {}).sleep; if (h) sl.push(h); }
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
  else if (m.k === 'week') { const qs = C.live(s.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent && q.kind === 'time'), plan = qs.reduce((t, q) => t + q.min * C.perWeek(q), 0), d = m.u === 'h' ? 60 : 1; if (m.all) { w.min = 0; for (let i = 0; i < 7; i++) { const k = C.add(mon, i); w.min += C.runsOn(s, k).reduce((t, r) => t + (r.min || 0), 0) + C.doneOn(s, k).filter(x => !x.ms && MOVE.includes(x.t || (s.goals[x.g] || {}).track)).reduce((t, x) => t + (x.m || 0), 0); } } o.goal = m.goal || (m.all ? 150 : Math.round(plan / d * 10) / 10); o.now = Math.round(w.min / d * 10) / 10; o.pct = o.goal ? o.now / o.goal : 0; }
  else if (m.k === 'plan') { const wk = C.planWeek(s, today); o.goal = 18; o.now = Math.max(0, Math.min(18, wk + 1)); o.pct = o.now / 18; }
  else if (m.k === 'calm') { o.calm = C.calm(s, g, today); o.now = o.calm.score; o.goal = m.goal || 75; o.pct = o.now / 100; }
  else { o.goal = m.goal || w.plan; o.now = w.n; o.pct = o.goal ? w.n / o.goal : 0; }
  o.pct = o.pct == null ? null : Math.max(0, Math.min(1, o.pct));
  o.text = m.k === 'plan' ? (!s.marathon.start ? 'Pick a start date' : o.now < 1 ? `Starts in ${C.diff(today, s.marathon.start)} days` : `Week ${o.now} of 18, ${w.n} of ${w.plan} sessions done`) : m.k === 'calm' ? `Calm score ${o.now}` : o.now == null ? 'Nothing logged yet' : m.k === 'count' ? `${o.now} of ${o.goal} this week` : m.k === 'week' ? `${o.now} of ${C.say(s, o.goal, m.u)} this week` : m.k === 'avg' ? `${C.say(s, Math.round(o.now * 10) / 10, 'h')} average, aiming for ${m.goal}` : o.goal ? `${C.say(s, o.now, m.u)} of ${C.say(s, o.goal, m.u)}` : C.say(s, o.now, m.u);
  if (m.k === 'last' && o.goal) o.text = `${C.say(s, o.now, m.u)}, aiming for ${C.say(s, o.goal, m.u)}`;
  return o;
};
/* Milestones that have become true. The page marks them; nobody has to tick them. */
C.reached = (s, today) => C.live(s.goals).filter(g => !g.archived).flatMap(g => {
  const open = Object.entries(g.ms || {}).filter(([, m]) => !m.del && !m.done && m.r); if (!open.length) return []; const isPlan = g.metric && g.metric.k === 'plan';
  const ls = C.logs(s, g.id).filter(l => !l.log), p = C.progress(s, g, today), hours = ls.reduce((t, l) => t + (l.m || 0), 0) / 60; let weeks = 0;
  const since = isPlan ? s.marathon.start : ls.length ? ls[0].k : ''; if (since && open.some(([, m]) => m.r.t === 'wk')) for (let k = C.monday(since); k <= today; k = C.add(k, 7)) if (C.week(s, g, k).hit) weeks++;
  return open.filter(([, m]) => { const r = m.r; if (r.t === 'race') return C.live(s.runs).some(x => x.type === 'race'); if (r.t === 'wk') return weeks >= r.v; if (r.t === 'h') return hours >= r.v; if (r.t === 'n') return ls.length >= r.v; if (r.t !== 'val' || p.now == null || !g.metric) return false; if (g.metric.k === 'avg') return p.nLogs >= 5 && p.now >= r.v - 0.05; return g.metric.k === 'last' && g.metric.goal < g.metric.now ? p.vs.length > 0 && p.now <= r.v : (g.metric.k !== 'last' || p.vs.length > 0) && p.now >= r.v; }).map(([id, m]) => ({ g: g.id, id, text: m.text }));
});

/* ---------- the weekly coach: looks at last week, says one honest thing per goal and changes the plan by one small step ---------- */
C.coach = (s, today) => {
  const mon = C.monday(today), last = C.add(mon, -7), load = C.typicalLoad(s), cap = d => d > 4 ? s.profile.capEnd : s.profile.capWeek;
  return C.live(s.goals).filter(g => !g.archived).map(g => {
    const w = C.week(s, g, last), qs = C.live(s.quests).filter(q => q.goalId === g.id && !q.archived && !q.parent), main = qs.find(q => q.kind === 'time' && !q.times), p = C.progress(s, g, today), m = g.metric; if (!w.plan) return null; if (m && m.k === 'plan') return { g, w, act: null, line: w.hit ? `${w.n} of ${w.plan} sessions done. Right on plan.` : `${w.n} of ${w.plan} sessions done. Do not catch up, just start this week.` };
    const rate = w.n / w.plan, o = { g, w, line: '', act: null };
    if (m && m.k === 'sum' && m.goal) { const q = qs.find(x => x.kind === 'num'), left = Math.max(0, m.goal - p.now), weeks = m.by && m.by > today ? Math.max(1, Math.ceil(C.diff(today, m.by) / 7)) : 0, each = weeks ? Math.ceil(left / weeks / 5) * 5 : 0; if (!left) o.line = 'Goal reached. Pick the next one.'; else if (each && q && each !== q.def) { o.line = `${C.say(s, left, m.u)} to go. ${C.say(s, each, m.u)} a week gets you there on time.`; o.act = { q: q.id, def: each }; } else o.line = `${C.say(s, left, m.u)} to go.`; return o; }
    if (m && m.k === 'avg') { const l = C.values(s, g).filter(x => x.k >= last && x.k < mon), a = l.length ? l.reduce((t, x) => t + x.v, 0) / l.length : 0, q = qs.find(x => x.bed); o.line = !a ? 'Log your sleep and I can help more.' : a >= m.goal - 0.25 ? `${a.toFixed(1)} h a night. Keep this bedtime.` : `${a.toFixed(1)} h a night, aiming for ${m.goal}. Try bed 15 minutes earlier.`; if (a && a < m.goal - 0.25 && q) { const [h, n] = q.bed.split(':').map(Number), t = (h * 60 + n - 15 + 1440) % 1440; o.act = { q: q.id, bed: `${pad(Math.floor(t / 60))}:${pad(t % 60)}` }; } return o; }
    if (m && m.k === 'last' && g.track === 'weight') { const v = C.values(s, g).filter(x => x.k < mon), a = v[v.length - 1], b = [...v].reverse().find(x => a && C.diff(x.k, a.k) >= 5), per = a && b ? (b.v - a.v) / C.diff(b.k, a.k) * 7 : null; if (per != null && per > a.v * 0.01) { o.line = 'That is dropping fast. Eat enough, and slow is what lasts. Check with a doctor if you did not plan it.'; return o; } }
    if (rate >= 0.9 && main) { const to = main.min + 5, room = ALL7.filter(d => C.on(s, main, C.add(mon, d))).every(d => load[d] + 5 <= cap(d)); o.line = `${w.n} of ${w.plan} done. Strong week.`; if (room && to <= 120) { o.line += ` Add 5 minutes to "${main.name}"?`; o.act = { q: main.id, min: to }; } }
    else if (rate >= 0.9) o.line = `${w.n} of ${w.plan} done. Strong week, keep it.`;
    else if (rate >= 0.5) o.line = `${w.n} of ${w.plan} done. Same plan, this week we finish it.`;
    else if (main && main.auto && main.auto.n > 2) { o.line = `${w.n} of ${w.plan} done. One day less, so it fits your life.`; o.act = { q: main.id, n: main.auto.n - 1 }; }
    else if (main && !main.auto && main.days.length > 2 && main.days.length < 7) { o.line = `${w.n} of ${w.plan} done. One day less, so it fits your life.`; const miss = main.days.map(d => { let n = 0; for (let i = 1; i < 4; i++) { const x = ((s.days[C.add(C.add(mon, -7 * i), d)] || {}).done || {})[main.id]; if (x && !x.off) n++; } return [n, d]; }).sort((a, b) => a[0] - b[0] || b[1] - a[1])[0][1]; o.act = { q: main.id, days: main.days.filter(d => d !== miss) }; }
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

/* picks: [{track, option, words, days, now, goal, by, bed, lift, long, start, measure, unit}]
   Daily habits are daily, always. The days per week a person chose are kept, always. What bends is session length first,
   then the number of sessions nobody chose. If a day is still over the free time, that is said instead of hidden.
   base: the current data, so the marathon plan and anything already running are planned around. */
C.buildPlan = (picks, minutes, pace, today, u, units, base) => {
  const k = { easy: 0.8, normal: 1, push: 1.2 }[pace] || 1, S = C.normalise(JSON.parse(JSON.stringify(Object.assign(C.fresh(), base ? { goals: base.goals, quests: base.quests, plan: base.plan, marathon: base.marathon, days: {} } : {})))), goals = {}, quests = {}, num = v => { v = parseFloat(String(v == null ? '' : v).replace(/[, ]/g, '')); return v > 0 && v < 1e9 ? v : null; };
  S.profile.units = Object.assign({ w: 'lb', d: 'mi', c: '$' }, units); const list = picks.slice(0, C.MAX_PICKS), opt = p => { const it = C.INTERESTS.find(i => i.track === p.track); return it && it.options[p.option || 0]; };
  const works = list.filter(p => { const o = opt(p); return o ? o.q.some(q => q.role === 'work') : p.measure === 'time'; }).length, share = n => works > 3 ? Math.min(n, 2) : works === 3 ? Math.min(n, 2) : works === 2 ? Math.min(n, 3) : n;
  const run = list.find(p => p.track === 'marathon' && opt(p) && opt(p).metric.k === 'plan'); if (run && run.start) S.marathon.start = C.monday(run.start);
  list.forEach((p, pi) => {
    const it = C.INTERESTS.find(i => i.track === p.track); let o = opt(p); const id = C.uid() + pi, words = String(p.words || '').replace(/\s+/g, ' ').trim().slice(0, 80), unit = String(p.unit || '').trim().slice(0, 12);
    if (!it) { if (!words) return; o = { name: '', metric: p.measure === 'num' ? { k: 'sum', u: unit, what: 'Total' } : p.measure === 'time' ? { k: 'week', u: 'h' } : { k: 'count', what: 'Times' }, q: [p.measure === 'num' ? N(words, ALL, unit, 'How many') : p.measure === 'time' ? T(words, 25, 'steady', null, 'Two minutes counts', { role: 'work', n: 5, main: 1, floorMin: 10 }) : K(words, 'steady', ALL, 'The smallest step')] }; }
    const m = Object.assign({}, o.metric); if (['last', 'sum', 'best'].includes(m.k)) { const a = num(p.now), b = num(p.goal); if (b) m.goal = b; if (a) m.now = a; if (p.by) m.by = p.by; if (p.lift) m.what = String(p.lift).slice(0, 30); } if (m.k === 'avg') m.goal = Math.min(10, Math.max(6, num(p.goal) || 8));
    const amount = m.goal && ['sum', 'best'].includes(m.k) ? C.say(S, m.goal, m.u) : '';
    const name = !it ? words : m.k === 'plan' ? 'Marathon' : p.track === 'money' && amount ? `Save ${amount}${words ? ' for ' + words.replace(/^for /i, '').replace(/^A /, 'a ') : ''}`.slice(0, 80) : p.track === 'marathon' && amount ? `Run ${amount} in one go` : m.k === 'last' && m.goal ? (p.lift ? `${m.what} ${C.say(S, m.goal, m.u)}` : `${it.title}: ${C.say(S, m.goal, m.u)}`) : p.track === 'sleep' ? `Sleep ${m.goal} hours` : words || (it.options.length > 1 && !['muscle'].includes(p.track) ? (p.track === 'fitness' ? o.name : `${it.title}: ${o.name.toLowerCase()}`) : it.title);
    const ms = {}; C.ladder(S, m).forEach((x, n) => { ms['m' + n] = Object.assign({ n, u }, x); }); if (it && words && p.track !== 'money') ms.end = { text: words, n: 99, u };
    goals[id] = S.goals[id] = { id, name, track: it ? p.track : 'life', why: '', due: p.by || '', metric: m, ms, u };
    o.q.forEach((q, n) => {
      const x = { id: C.uid() + pi + n, goalId: id, kind: q.kind, name: q.name, min: q.kind === 'time' ? five(q.min * (q.role ? k : 1)) : 0, effort: q.effort, days: q.days ? q.days.slice() : [], times: 0, floor: 5, floorName: q.tiny || '', from: today, u };
      if (q.role) { const said = num(p.days), want = said ? Math.max(1, Math.min(7, Math.round(said))) : q.role === 'work' ? share(q.n) : q.n; x.pick = { role: q.role, n: want, said: !!said, low: q.floorMin || 10 }; if (q.role !== 'work') { x.auto = { role: q.role, n: Math.min(want, q.role === 'strength' ? 6 : q.role === 'run' ? 5 : 7) }; x.phys = q.role !== 'flex'; } }
      if (q.long && p.long !== 'no') x.long = Object.assign({}, q.long);
      if (q.unit != null) { x.unit = q.unit; x.what = q.what; } if (q.sleep) { x.sleep = true; x.def = 7.5; } if (q.bed) x.bed = /^\d\d:\d\d$/.test(p.bed || '') ? p.bed : '23:00';
      if (q.save && m.goal) { const weeks = p.by && p.by > today ? Math.max(1, Math.ceil(C.diff(today, p.by) / 7)) : 26; x.def = Math.ceil(Math.max(0, m.goal - (m.now || 0)) / weeks / 5) * 5; } if (q.name === 'Test your lift' && p.lift) x.name = `Log your top ${m.what.toLowerCase()}`;
      quests[x.id] = S.quests[x.id] = x; (q.inside || []).forEach((t, i) => { const iid = x.id + 'i' + i; quests[iid] = S.quests[iid] = { id: iid, goalId: id, parent: x.id, kind: 'check', name: t, min: 0, effort: 'steady', days: [], times: 0, floor: 5, floorName: '', from: today, u }; });
    });
  });
  /* place the work sessions around training, on the lightest days, weekdays first */
  const mon = S.marathon.start && S.marathon.start > today && C.diff(today, S.marathon.start) < 28 ? S.marathon.start : C.monday(today), mine = Object.values(quests).filter(q => !q.parent), work = mine.filter(q => q.pick && q.pick.role === 'work');
  const place = () => { work.forEach(q => { q.days = []; }); work.forEach(q => { const load = C.weekLoad(S, mon), best = combos(q.pick.n, ALL).map(c => [c.reduce((t, d, i) => t + Math.pow(load[d] + q.min, 2) + (d > 4 ? 12000 : 0) + (i && d - c[i - 1] < 2 ? 200 : 0), 0), c]).sort((a, b) => a[0] - b[0])[0]; q.days = best[1]; }); };
  place(); const over = () => C.weekLoad(S, mon).map(x => x - minutes);
  for (let i = 0; i < 200 && Math.max(...over()) > 0; i++) {
    const o = over(), d = o.indexOf(Math.max(...o)), day = C.add(mon, d), here = mine.filter(q => q.pick && C.on(S, q, day)), long = here.filter(q => q.min > q.pick.low).sort((a, b) => b.min - a.min)[0];
    if (long) { long.min -= 5; continue; }
    const less = work.filter(q => !q.pick.said && q.pick.n > 1 && q.days.includes(d)).sort((a, b) => b.pick.n - a.pick.n)[0]; if (!less) break; less.pick.n--; place();
  }
  const load = C.weekLoad(S, mon), full = over().map((x, d) => x > 0 ? d : -1).filter(d => d >= 0); mine.forEach(q => { delete q.pick; }); Object.values(quests).filter(q => q.parent).forEach(q => { q.days = quests[q.parent].days.slice(); });
  return { goals, quests, mon, load, full, start: run ? S.marathon.start : '' };
};

/* Joining on a day with nothing planned would be an empty start, so the first quest of each goal also runs today. */
C.firstDay = (s, today) => {
  const qs = C.live(s.quests).filter(q => !q.parent && q.kind !== 'num'); if (qs.some(q => q.kind === 'time' && C.on(s, q, today)) || C.sessionsOn(s, today).length || qs.filter(q => C.on(s, q, today)).length > 2) return;
  const seen = {}; qs.forEach(q => { if (!q.times && !q.auto && !C.on(s, q, today) && !seen[q.goalId] && Object.keys(seen).length < 3) { seen[q.goalId] = 1; q.also = today; } });
  if (!Object.keys(seen).length && !qs.some(q => C.on(s, q, today)) && qs[0]) qs[0].also = today;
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
