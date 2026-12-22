// Run with: node tests/insights.test.js
const assert = require('assert');
const I = require('../insights.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const plan = { workoutDays: 3, sessionMin: 30, waterGlasses: 10, steps: 6000, calories: 2000, minor: false, underweight: false };
const prof = { units: 'us', goals: ['lose'], mealsPerDay: '3' };
const S = '2026-12-13';
const make = (start, count, f) => { const o = {}; for (let i = 0; i < count; i++) { const L = f(i); if (L) o[I.addDays(start, i)] = L; } return o; };
const run = (logs, p, pl, s) => I.weekInsights(logs, Object.assign({}, prof, p), Object.assign({}, plan, pl), s || S);
const all = (r) => JSON.stringify(r);

// Weeks run Sunday to Saturday, across months, years and clock changes
assert.deepStrictEqual(['2026-12-22', '2026-12-20', '2026-12-19', '2027-01-02', '2026-03-10'].map(I.lastFullWeek),
  ['2026-12-13', '2026-12-13', '2026-12-06', '2026-12-20', '2026-03-01']); n++;

// Too little data says nothing
ok(!run({}).enough);
ok(!run(make(S, 2, () => ({ mood: 1 }))).enough);
let r = run(make(S, 3, () => ({ sleepHours: 5, mood: 1 })));
ok(r.enough && !r.look && !r.support && !r.patterns.length, 'three days do not give averages');

// A good week and a short-sleep week
r = run(make(S, 7, i => ({ sleepHours: 7.5, water: 10, steps: 7000, activityMin: i % 2 ? 40 : undefined, activities: i % 2 ? [{ type: 'gym', min: 40 }] : undefined, habit: true })));
ok(r.good.length === 3 && r.good.some(t => /active on 3 days, 120 minutes in all/.test(t)) && !r.look, all(r));
r = run(make(S, 6, () => ({ sleepHours: 5.5, activityMin: 30 })));
ok(/5\.5 hours.*goal is 7/.test(r.look.text) && /15 minutes earlier/.test(r.look.tip), all(r));
// Compared with the week before
r = run(Object.assign(make('2026-12-06', 7, () => ({ mood: 3 })), make(S, 7, () => ({ mood: 4 }))));
ok(r.good.some(t => t.includes('mood averaged 4 out of 5, up 1 from the week before')), all(r));
// Few logged days are never read as few active days
r = run(make(S, 4, () => ({ water: 10 })));
ok(!r.look, all(r));
// An activity without minutes still counts
r = run(make(S, 5, () => ({ activities: [{ type: 'yoga', min: null }], activityType: 'yoga' })));
ok(r.good[0].startsWith('You were active on 5 days.'), all(r));

// Calories: half-logged days are left out, eating less is never praised
r = run(make(S, 7, () => ({ kcal: { m1: 300 }, activityMin: 30 })));
ok(!all(r).includes('kcal'), all(r));
r = run(make(S, 7, () => ({ kcal: { m1: 300, m2: 400, m3: 400 }, activityMin: 30 })));
ok(/may be eating too little/.test(r.look.tip), all(r));
const over = make(S, 7, () => ({ kcal: { m1: 900, m2: 900, m3: 900 }, activityMin: 30 }));
ok(/2,700 kcal/.test(run(over).look.text));
ok(!run(over, {}, { minor: true }).look && !run(over, {}, { underweight: true }).look && !run(over, { goals: ['sleep'] }).look);

// Low mood shows support
ok(run(make(S, 5, () => ({ mood: 2 }))).support);

// Weight: needs 4 weigh-ins over 2 weeks
const w = (perDay, every) => make('2026-11-22', 28, i => (i % (every || 3) ? { water: 10 } : { weightKg: 80 + perDay * i }));
ok(/down by about 1\.1 lb a week/.test(run(w(-0.07)).weight.text), all(run(w(-0.07)).weight));
ok(/down by about 0\.5 kg a week/.test(run(w(-0.07), { units: 'metric' }).weight.text));
ok(/holding steady/.test(run(w(0)).weight.text));
ok(/faster than usually advised/.test(run(w(-0.2)).weight.text));
ok(/talk with your doctor/.test(run(w(-0.07), {}, { underweight: true }).weight.text));
ok(run(w(-0.07), {}, { minor: true }).weight === null && run(w(-0.07, 14)).weight === null);

// Patterns: a real one is found, with both sides counted
const from = '2026-10-25';
r = run(make(from, 56, i => ({ sleepHours: i % 2 ? 8 : 6, mood: (i % 2 ? 4 : 3) + (i % 5 === 0 ? 1 : 0) - (i % 7 === 0 ? 1 : 0) })));
ok(r.patterns.length === 1 && /mood averaged 4(\.\d)? out of 5 after 7 or more hours/.test(r.patterns[0].text) && r.patterns[0].basis === '28 days against 28 days', all(r));
// Activity is matched with the next morning's sleep entry
r = run(make(from, 56, i => ({ activityMin: i % 2 ? 30 : 0, sleepHours: i % 2 ? 6 : 8 })));
ok(r.patterns.some(p => /sleep averaged 8 hours the night after you were active, and 6 after other days/.test(p.text)), all(r));
// Four days on one side is not enough
r = run(make('2026-12-06', 14, i => ({ sleepHours: i < 4 ? 8 : 6, mood: i < 4 ? 5 : 2 })));
ok(!r.patterns.length && !r.testable, all(r));
// Later days never leak into an older week
const later = Object.assign(make(S, 7, () => ({ mood: 3, sleepHours: 7 })), make('2026-12-20', 40, i => ({ mood: i % 2 ? 5 : 1, sleepHours: i % 2 ? 8 : 5 })));
ok(!run(later).patterns.length);

// Random entries must rarely produce a pattern
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
let hits = 0;
for (let t = 0; t < 1000; t++) {
  const len = 14 + Math.floor(rnd() * 70), sc = () => Math.min(5, Math.max(1, Math.round(3 + (rnd() + rnd() + rnd() - 1.5) * 1.8)));
  const logs = make(I.addDays('2026-12-19', 1 - len), len, () => ({ sleepHours: 5.5 + Math.round(rnd() * 12) / 4, mood: sc(), energy: sc(), stressLevel: sc(),
    activityMin: rnd() < 0.5 ? 30 : 0, mindfulMin: rnd() < 0.5 ? 10 : 0, connected: rnd() < 0.5 }));
  if (run(logs).patterns.length) hits++;
}
ok(hits < 100, `chance patterns in ${hits} of 1000 random logs`);

// Old or broken values do not break it
r = run(make(S, 7, i => [{ sleepHours: 100, mood: 9 }, { kcal: null, activities: 'x' }, { water: 'abc' }, { mood: '' }, { connected: 'yes' }, { weightKg: 5 }, { notes: 'x' }][i]));
ok(r.enough && !/NaN|undefined|Infinity/.test(all(r)), all(r));

console.log(`${n} insight checks passed (chance patterns: ${hits} in 1000)`);
