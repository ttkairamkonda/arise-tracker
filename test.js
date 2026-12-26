// Run with: node test.js
const C = require('./core.js'), fs = require('fs'), A = require('assert');
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ' + name); };
const T = '2026-12-26';
const base = () => { const s = C.fresh(); s.goals.g = { id: 'g', track: 'research', ms: {} }; return s; };
const q = (id, o) => Object.assign({ id, goalId: 'g', name: id, min: 30, effort: 'steady', days: [0, 1, 2, 3, 4, 5, 6], times: 0, floor: 5, from: '2026-01-01' }, o);
const tick = (s, k, id, x, l) => { s.days[k] = s.days[k] || { done: {} }; s.days[k].done[id] = { x: x || 30, m: 30, g: 'g', l: l || 'full', u: 1 }; s.days[k].met = C.board(s, k).status; };

ok('late evening is still today', () => A.equal(C.key(new Date(2026, 11, 26, 23, 30)), T));
ok('adding days survives clock changes', () => { A.equal(C.add('2026-03-07', 2), '2026-03-09'); A.equal(C.add('2026-10-31', 2), '2026-11-02'); });
ok('weeks start on Monday', () => { A.equal(C.dow(T), 5); A.equal(C.monday('2026-12-27'), '2026-12-21'); });
ok('XP cannot be farmed by re-ticking', () => { const s = base(); s.quests.a = q('a'); for (let i = 0; i < 9; i++) tick(s, T, 'a'); A.equal(C.totalXP(s), 30); });
ok('unticking takes the XP back', () => { const s = base(); s.quests.a = q('a'); tick(s, T, 'a'); s.days[T].done.a.off = true; A.equal(C.totalXP(s), 0); });
ok('60% of the day clears it', () => { const s = base(); 'abcde'.split('').forEach(x => { s.quests[x] = q(x); }); tick(s, T, 'a'); tick(s, T, 'b'); A.equal(C.board(s, T).status, 'open'); tick(s, T, 'c'); A.equal(C.board(s, T).status, 'clear'); });
ok('streak: shield covers one miss, second miss resets', () => {
  const s = base(); s.quests.a = q('a'); for (let i = 10; i >= 1; i--) if (i !== 9) tick(s, C.add(T, -i), 'a');
  let r = C.streak(s, T); A.equal(r.run, 9); A.equal(r.saved.length, 1);
  const z = base(); z.quests.a = q('a'); tick(z, C.add(T, -8), 'a'); A.equal(C.streak(z, T).run, 0);
});
ok('paused days do not break a streak', () => { const s = base(); s.quests.a = q('a'); tick(s, C.add(T, -4), 'a');[3, 2, 1].forEach(i => { s.days[C.add(T, -i)] = { done: {}, pause: true, met: 'rest' }; }); A.equal(C.streak(s, T).run, 1); });
ok('weekly missions count across the week and then leave the board', () => { const s = base(); s.quests.a = q('a', { times: 2, days: [] }); tick(s, '2026-12-22', 'a'); tick(s, '2026-12-24', 'a'); A.equal(C.weekCount(s, 'a', T), 2); A.equal(C.board(s, T).flex.length, 0); A.equal(C.board(s, '2026-12-28').flex.length, 1); });
ok('merge keeps ticks from two devices', () => { const a = base(), b = base(); tick(a, T, 'a'); tick(b, T, 'b'); const m = C.merge(a, b); A.equal(Object.keys(m.days[T].done).length, 2); });
ok('merge keeps deletions and the newest edit', () => { const a = base(), b = base(); a.quests.a = q('a', { u: 5, del: true }); b.quests.a = q('a', { u: 2 }); A.ok(C.merge(a, b).quests.a.del); A.ok(C.merge(b, a).quests.a.del); });
ok('normalise repairs what the cloud drops', () => { const s = C.normalise({ quests: { a: { id: 'a' } }, goals: { g: {} }, days: { [T]: {} } }); A.deepEqual(s.quests.a.days, []); A.deepEqual(s.days[T].done, {}); });
ok('old XP keeps its rank and progress', () => { const m = C.migrate({ totalXP: 62500, journal: [{ date: '2026-05-01', text: 'hi', mood: '⚡', habits: { sleep: true } }], dailyQuests: [{ name: 'Run', xp: 50 }] }, T); A.equal(m.legacy.xp, 10500); A.equal(C.rankIdx(m.legacy.xp), 2); A.equal(m.journal['2026-05-01'].mood, 5); A.equal(m.quests.old0.min, 40); });
ok('tuning: suggests less after misses, more after a strong run', () => { const s = base(); s.quests.a = q('a'); s.quests.b = q('b'); for (let i = 1; i <= 14; i++) tick(s, C.add(T, -i), 'b'); s.quests.a.from = s.quests.b.from = C.add(T, -14); const t = C.tuning(s, T); A.equal(t.find(x => x.q.id === 'a').dir, 'down'); A.equal(t.find(x => x.q.id === 'b').dir, 'up'); });
ok('AI output is clamped to your day and never crashes', () => {
  const s = base(); s.quests.a = q('a', { min: 60 });
  const v = C.vet({ missions: [{ name: 'Huge', minutes: 900, days: [0, 1] }, { name: 'More', minutes: 30, days: [0] }, { name: null }, null, { name: '<b>x</b>', minutes: 'abc' }] }, s);
  A.equal(v.quests[0].min, 30); A.ok(v.quests[1].skip); A.equal(v.quests.length, 3); A.deepEqual(C.vet(null, s).quests, []); A.deepEqual(C.vet({ missions: 'no' }, s).quests, []);
});
ok('every choice makes a plan that fits, at every time budget', () => {
  C.INTERESTS.forEach(it => it.options.forEach((o, option) => [15, 30, 60, 90].forEach(m => ['easy', 'normal', 'push'].forEach(p => { const s = C.fresh(); Object.assign(s, C.buildPlan([{ track: it.track, option }], m, p, T, 1)); A.ok(C.live(s.quests).length >= 1); A.ok(Math.max(...C.typicalLoad(s)) <= m, o.name + m); C.live(s.quests).forEach(q => A.ok(q.min >= 5 && q.min % 5 === 0 && q.days.length)); }))));
});
ok('ten goals still fit any day and every goal gets a turn', () => [15, 30, 60, 90].forEach(m => { const s = C.fresh(); Object.assign(s, C.buildPlan(C.INTERESTS.slice(0, 10).map(i => ({ track: i.track, option: 0 })), m, 'normal', T, 1)); A.ok(Math.max(...C.typicalLoad(s)) <= m); C.live(s.goals).forEach(g => A.ok(C.live(s.quests).some(q => q.goalId === g.id), g.name + m)); }));
ok('their own words shape the goal', () => { const p = C.buildPlan([{ track: 'money', option: 0, words: 'Save $2,000 for a trip' }, { track: 'own', words: 'Learn <b>chess</b>' }, { track: 'weight', option: 0, words: 'Lose 10 kg' }], 60, 'normal', T, 1), g = Object.values(p.goals); A.equal(g[0].name, 'Save $2,000 for a trip'); A.deepEqual(Object.values(g[0].ms).map(m => m.text), ['Reach $500', 'Reach $1,000', 'Reach $2,000']); A.equal(g[1].track, 'life'); A.ok(!Object.values(g[2].ms).some(m => /Reach/.test(m.text))); A.equal(C.steps('Graduate in 2027'), null); A.equal(C.steps('In bed by 11 pm'), null); A.equal(C.steps('Finish a 5K'), null); });
ok('a missed quest comes back smaller, then grows back', () => {
  const s = base(); s.quests.a = q('a', { min: 40, from: C.add(T, -6) }); for (let i = 6; i > 2; i--) tick(s, C.add(T, -i), 'a');
  A.equal(C.minutes(s, s.quests.a, C.add(T, -2)), 40); A.equal(C.minutes(s, s.quests.a, C.add(T, -1)), 25); A.equal(C.minutes(s, s.quests.a, T), 15);
  tick(s, T, 'a'); A.equal(C.minutes(s, s.quests.a, C.add(T, 1)), 35); tick(s, C.add(T, 1), 'a'); A.equal(C.minutes(s, s.quests.a, C.add(T, 2)), 40);
  s.days[C.add(T, 2)] = { done: {}, pause: true }; A.equal(C.minutes(s, s.quests.a, C.add(T, 3)), 40);
});
ok('yesterday\'s miss gets one small second chance', () => { const s = base(), y = C.add(T, -1); s.quests.a = q('a', { days: [C.dow(y)], from: y }); const b = C.board(s, T); A.equal(b.rescue.q.id, 'a'); A.ok(b.rescue.min <= 10); tick(s, T, 'a', 5, 'min'); const c = C.board(s, T); A.ok(c.rescue.done); A.equal(c.fixed.length, 0); A.equal(c.got, 1); tick(s, y, 'a'); delete s.days[T]; A.equal(C.board(s, T).rescue, null); });
ok('one more round: worth less each time, second waits for another goal, never a third', () => { const s = base(); s.goals.h = { id: 'h', track: 'study', ms: {} }; s.quests.a = q('a'); s.quests.b = q('b', { goalId: 'h' }); A.equal(C.nextRound(s, s.quests.a, T), null); tick(s, T, 'a'); const one = C.nextRound(s, s.quests.a, T); A.ok(one.min > 30 && !one.wait); s.days[T].done.a.r = 1; const two = C.nextRound(s, s.quests.a, T); A.equal(two.wait.id, 'b'); A.ok(two.xp < one.xp); tick(s, T, 'b'); A.equal(C.nextRound(s, s.quests.a, T).wait, null); s.quests.c = q('c', { min: 5 }); tick(s, T, 'c', 5); A.equal(C.nextRound(s, s.quests.c, T), null); s.days[T].done.a.r = 2; A.equal(C.nextRound(s, s.quests.a, T), null); });
ok('side quests come from areas you did not pick, a few days a week', () => { const s = base(); s.goals.g.track = 'home'; let n = 0; const seen = new Set(); for (let i = 0; i < 70; i++) { const x = C.side(s, C.add(T, i)); if (x) { n++; seen.add(x.track); A.notEqual(x.track, 'home'); } } A.ok(n > 28 && n < 55, n); A.ok(seen.size >= 6); });
ok('there is always a next star after rank S, and hours become mastery', () => { A.equal(C.star(54999), 0); A.equal(C.star(70000), 1); A.equal(C.star(1e6), 63); const s = base(); for (let i = 0; i < 20; i++) { tick(s, C.add(T, -i), 'a'); } const h = C.hours(s)[0]; A.equal(h.track, 'research'); A.equal(h.h, 10); A.equal(h.name, 'Regular'); });
ok('friends see seven numbers and a name, nothing else', () => { const s = base(); s.journal[T] = { text: 'secret', virtues: {} }; s.goals.g.name = 'secret goal'; A.deepEqual(Object.keys(C.card(s, T)).sort(), ['days', 'level', 'name', 'on', 'rank', 'star', 'streak', 'xp']); A.ok(!JSON.stringify(C.card(s, T)).includes('secret')); });
ok('nobody starts on an empty day, whichever day they join', () => { for (let i = 0; i < 7; i++) { const k = C.add('2026-12-21', i); C.INTERESTS.forEach(it => it.options.forEach((o, option) => { const s = C.fresh(); Object.assign(s, C.buildPlan([{ track: it.track, option }], 30, 'normal', k, 1)); C.firstDay(C.live(s.quests), k); const b = C.board(s, k); A.ok(b.need + b.flex.length > 0, it.title + ' ' + k); })); } });
ok('levels are continuous', () => { let p = 0; for (let x = 0; x < 60000; x += 7) { const l = C.level(x); A.ok(l.n >= p && l.into >= 0 && l.into < l.need); p = l.n; } });

if (fs.existsSync(__dirname + '/marathon-plan.local.js')) {
  const text = fs.readFileSync(__dirname + '/marathon-plan.local.js', 'utf8'), body = text.slice(text.indexOf('window.ARISE_PLAN'));
  const plan = C.parsePlanFile(body), mk = u => { const s = base(); s.plan = { json: JSON.stringify(plan), u: Math.random() }; s.marathon.start = '2026-12-28'; s.marathon.unit = u; return s; };
  ['mi', 'km'].forEach(u => ok(`plan ${u}: 18 weeks, weekly totals match the PDF`, () => {
    const s = mk(u), all = C.schedule(s); A.equal(plan[u].weeks.length, 18);
    plan[u].weeks.forEach((row, w) => {
      A.equal(row.split('|').length, 7, 'week ' + (w + 1)); const ses = all.filter(x => x.week === w), sum = Math.round(ses.reduce((t, x) => t + x.dist, 0)), gap = plan[u].totals[w] - sum;
      if (ses.some(x => x.type === 'speed')) A.ok(gap >= (u === 'mi' ? 3 : 4) && gap <= (u === 'mi' ? 7 : 11), `week ${w + 1} gap ${gap}`); else A.ok(Math.abs(gap) < 0.6, `week ${w + 1} gap ${gap}`);
      row.split('|').forEach((c, d) => A.equal(c.trim() === '-', plan[u].loads[w][d] === 'R', `week ${w + 1} day ${d + 1} load`));
      const parts = row.match(/L([\d.]+):([^|]+)/); if (parts) A.equal(parts[2].match(/\d+/g).reduce((a, b) => a + +b, 0), +parts[1], 'long run parts week ' + (w + 1));
    });
  }));
  ok('race lands on the Sunday of week 18', () => { const s = mk('mi'), r = C.schedule(s).find(x => x.type === 'race'); A.equal(r.date, C.raceDate('2026-12-28')); A.equal(C.dow(r.date), 6); });
  ok('strength steps aside on rest days and hard run days', () => { const s = mk('mi'); s.quests.a = q('a', { phys: true }); A.ok(C.board(s, '2026-12-29').fixed[0].optional); A.ok(!C.board(s, '2026-12-28').fixed[0].optional); A.ok(C.board(s, '2027-01-26').fixed[0].optional); });
}
console.log(`\n${n} checks passed`);
