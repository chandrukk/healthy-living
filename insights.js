/* Weekly insights: turns the log into a short summary of one week (Sunday to Saturday).
 * Works only from the person's own entries, on this device. Two rules keep it honest:
 *  - nothing is said about a measure logged on too few days, and
 *  - a link between two things is only shown when it is unlikely to be chance.
 */
'use strict';

(function (root) {
  const MIN_DAYS = 3;       // logged days a week needs before it gets a summary
  const MIN_VALUES = 4;     // days with a value before a weekly average is quoted
  const MIN_GROUP = 5;      // days on each side of a comparison
  const PATTERN_DAYS = 84;  // patterns look back over 12 weeks
  const WEIGHT_DAYS = 28;
  const KG_PER_LB = 0.45359237;

  // ---------- Dates ('2026-12-22' keys, calendar days only) ----------
  const toUTC = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (k, n) => new Date(toUTC(k) + n * 86400000).toISOString().slice(0, 10);
  const weekStart = (k) => addDays(k, -new Date(toUTC(k)).getUTCDay());
  const lastFullWeek = (today) => addDays(weekStart(today), -7);
  const daysFrom = (start, n) => Array.from({ length: n }, (_, i) => addDays(start, i));

  // ---------- Reading a day ----------
  const RANGE = { sleepHours: [0.5, 24], water: [0, 40], steps: [0, 100000], mindfulMin: [0, 600], mood: [1, 5], energy: [1, 5], stressLevel: [1, 5], weightKg: [30, 300] };
  const logged = (L) => !!L && Object.keys(L).length > 0;
  function val(L, f) {
    if (!L || L[f] == null || L[f] === '') return null;
    const n = Number(L[f]);
    return n >= RANGE[f][0] && n <= RANGE[f][1] ? n : null;
  }
  const isActive = (L) => Number(L.activityMin) > 0 || (Array.isArray(L.activities) && L.activities.length > 0) || !!L.activityType;
  // Calories only count for a day whose main meals are all there; a half-logged day would look like eating less.
  function fullKcal(L, profile) {
    const c = (L && L.kcal) || {};
    const main = profile.mealsPerDay === '2' ? ['m1', 'm2'] : ['m1', 'm2', 'm3'];
    if (!main.every(s => Number(c[s]) > 0)) return null;
    return Object.values(c).reduce((a, b) => a + (Number(b) || 0), 0);
  }

  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const variance = (a) => { const m = mean(a); return a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1); };
  const r1 = (n) => Math.round(n * 10) / 10;
  const days = (n) => `${n} day${n === 1 ? '' : 's'}`;

  // ---------- Patterns ----------
  // Each compares days with and without something. next: the outcome is read from the following day's entry,
  // because sleep is logged on the morning after.
  const PATTERNS = [
    { test: (L) => bySleep(L), out: 'mood', min: 0.4, a: 'after 7 or more hours of sleep', b: 'after shorter nights' },
    { test: (L) => bySleep(L), out: 'energy', min: 0.4, a: 'after 7 or more hours of sleep', b: 'after shorter nights' },
    { test: (L) => bySleep(L), out: 'stressLevel', min: 0.4, a: 'after 7 or more hours of sleep', b: 'after shorter nights' },
    { test: isActive, out: 'mood', min: 0.4, a: 'on days you were active', b: 'on other days' },
    { test: isActive, out: 'energy', min: 0.4, a: 'on days you were active', b: 'on other days' },
    { test: isActive, out: 'sleepHours', min: 0.4, next: true, a: 'the night after you were active', b: 'after other days' },
    { test: (L) => (val(L, 'mindfulMin') || 0) > 0, out: 'stressLevel', min: 0.4, a: 'on days with mindful minutes', b: 'on days without' },
    { test: (L) => (typeof L.connected === 'boolean' ? L.connected : null), out: 'mood', min: 0.4, a: 'on days you connected with someone', b: "on days you didn't" }
  ];
  const OUT = { mood: ['mood', ' out of 5'], energy: ['energy', ' out of 5'], stressLevel: ['stress', ' out of 5'], sleepHours: ['sleep', ' hours'] };
  function bySleep(L) { const h = val(L, 'sleepHours'); return h == null ? null : h >= 7; }

  // Welch's t-test at the 1% level: with eight comparisons, a looser bar would turn up a "finding" by luck most months.
  function clearDifference(a, b) {
    const FLOOR = 0.1; // identical answers every day are not perfect certainty
    const va = Math.max(FLOOR, variance(a)) / a.length, vb = Math.max(FLOOR, variance(b)) / b.length;
    const t = Math.abs(mean(a) - mean(b)) / Math.sqrt(va + vb);
    const df = Math.pow(va + vb, 2) / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    const needed = 2.576 + 4.95 / df + 9 / (df * df); // two-sided 1% point of the t distribution
    return { strength: t / needed, clear: t >= needed };
  }

  function findPatterns(logs, end) {
    const keys = daysFrom(addDays(end, 1 - PATTERN_DAYS), PATTERN_DAYS).filter(k => logged(logs[k]));
    const found = [];
    let testable = 0;
    PATTERNS.forEach(p => {
      const yes = [], no = [];
      keys.forEach(k => {
        const outDay = p.next ? addDays(k, 1) : k;
        const side = p.test(logs[k]), v = outDay <= end ? val(logs[outDay], p.out) : null;
        if (side == null || v == null) return;
        (side ? yes : no).push(v);
      });
      if (yes.length < MIN_GROUP || no.length < MIN_GROUP) return;
      testable++;
      const { strength, clear } = clearDifference(yes, no);
      if (!clear || Math.abs(mean(yes) - mean(no)) < p.min) return;
      const [name, unit] = OUT[p.out];
      found.push({
        strength, test: p.test,
        text: `Your ${name} averaged ${r1(mean(yes))}${unit} ${p.a}, and ${r1(mean(no))} ${p.b}.`,
        basis: `${days(yes.length)} against ${days(no.length)}`
      });
    });
    // Mood and energy usually move together: tell the strongest story for each cause, at most two.
    const out = [];
    found.sort((x, y) => y.strength - x.strength).forEach(f => {
      if (out.length < 2 && !out.some(o => o.test === f.test || String(o.test) === String(f.test))) out.push(f);
    });
    return { patterns: out.map(({ text, basis }) => ({ text, basis })), testable };
  }

  // ---------- Weight ----------
  function weightLine(logs, profile, plan, end) {
    if (plan.minor) return null;
    const pts = daysFrom(addDays(end, 1 - WEIGHT_DAYS), WEIGHT_DAYS).map((k, i) => ({ x: i, y: val(logs[k], 'weightKg') })).filter(p => p.y != null);
    if (pts.length < 4 || pts[pts.length - 1].x - pts[0].x < 14) return null;
    const mx = mean(pts.map(p => p.x)), my = mean(pts.map(p => p.y));
    const slope = 7 * pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / pts.reduce((s, p) => s + (p.x - mx) * (p.x - mx), 0); // kg a week
    const us = profile.units === 'us', shown = r1(Math.abs(us ? slope / KG_PER_LB : slope)), unit = us ? 'lb' : 'kg';
    const basis = `${pts.length} weigh-ins in 4 weeks`;
    if (shown < (us ? 0.3 : 0.1)) return { text: 'Your weight is holding steady.', basis };
    let text = `Your weight is trending ${slope < 0 ? 'down' : 'up'} by about ${shown} ${unit} a week.`;
    let care = false;
    if (slope < 0 && plan.underweight) { care = true; text += ' You are already below the usual healthy range, so please talk with your doctor.'; }
    else if (slope < -0.01 * my) { care = true; text += ' That is faster than usually advised. Make sure you eat enough, and check with your doctor if it goes on.'; }
    return { text, basis, care };
  }

  // ---------- The week ----------
  function weekInsights(logs, profile, plan, start) {
    logs = logs || {};
    const end = addDays(start, 6);
    const week = daysFrom(start, 7).map(k => logs[k]).filter(logged);
    const before = daysFrom(addDays(start, -7), 7).map(k => logs[k]).filter(logged);
    const res = { start, end, logged: week.length, enough: week.length >= MIN_DAYS, good: [], look: null, patterns: [], testable: 0, weight: null, support: false };
    if (!res.enough) return res;

    const goals = profile.goals || [];
    const stat = (f) => {
      const a = week.map(L => val(L, f)).filter(v => v != null), b = before.map(L => val(L, f)).filter(v => v != null);
      if (a.length < MIN_VALUES) return null;
      const avg = r1(mean(a));
      return { avg, n: a.length, change: b.length >= MIN_VALUES ? r1(avg - r1(mean(b))) : null };
    };
    const versus = (s, unit, least) => (s.change != null && Math.abs(s.change) >= least ? `, ${s.change > 0 ? 'up' : 'down'} ${Math.abs(s.change)}${unit} from the week before` : '');
    const good = [], look = [];
    const say = (list, score, text, tip) => list.push({ score, text, tip });

    const sleep = stat('sleepHours');
    if (sleep) {
      const text = `You slept ${sleep.avg} hours a night on average${versus(sleep, ' h', 0.5)}.`;
      if (sleep.avg >= 7 && sleep.avg <= 9.5) say(good, 6, text);
      else if (sleep.avg < 7) {
        if (sleep.change >= 0.5) say(good, 5, text);
        say(look, (sleep.avg < 6 ? 9 : 6) + (goals.includes('sleep') ? 2 : 0),
          sleep.change >= 0.5 ? 'Sleep is improving but still under 7 hours a night.' : text.replace(/\.$/, '') + '. The goal is 7 or more.', 'Try going to bed 15 minutes earlier this week.');
      }
    }

    const active = week.filter(isActive), minutes = active.reduce((s, L) => s + (Number(L.activityMin) || 0), 0);
    const minutesBefore = before.filter(isActive).reduce((s, L) => s + (Number(L.activityMin) || 0), 0);
    const inAll = minutes ? `, ${minutes.toLocaleString('en-US')} minutes in all` : '';
    if (active.length >= plan.workoutDays) say(good, 7, `You were active on ${days(active.length)}${inAll}. Your goal is ${plan.workoutDays}.`);
    else if (week.length >= 5) {
      if (active.length && before.length >= 5 && minutes >= minutesBefore + 30) say(good, 5, `You did ${minutes - minutesBefore} more active minutes than the week before.`);
      say(look, 5 + (plan.workoutDays - active.length) / 2 + (goals.includes('strength') || goals.includes('energy') || goals.includes('lose') ? 1 : 0),
        `You logged activity on ${active.length ? days(active.length) : 'no days'}${inAll}. Your goal is ${plan.workoutDays}.`, `Try adding one ${Math.min(plan.sessionMin, 20)}-minute walk on a day you usually rest.`);
    }

    const water = stat('water');
    if (water) {
      const text = `You drank ${water.avg} glasses of water a day on average. Your goal is ${plan.waterGlasses}.`;
      if (water.avg >= plan.waterGlasses) say(good, 3, text);
      else if (water.avg < plan.waterGlasses * 0.75) say(look, 4, text, 'Try a full glass with every meal.');
    }
    const steps = stat('steps');
    if (steps && steps.avg >= plan.steps) say(good, 4, `You averaged ${Math.round(steps.avg).toLocaleString('en-US')} steps a day. Your goal is ${plan.steps.toLocaleString('en-US')}.`);

    const mindDays = week.filter(L => (val(L, 'mindfulMin') || 0) > 0);
    if (mindDays.length >= 4) say(good, 3, `You took mindful time on ${days(mindDays.length)}.`);
    const habit = week.filter(L => L.habit).length;
    if (habit >= 5) say(good, 5, `You kept your weekly habit on ${days(habit)}.`);
    if (week.length === 7) say(good, 2, 'You logged every day of the week.');

    const mood = stat('mood'), stress = stat('stressLevel');
    if (mood && mood.change >= 0.5) say(good, 6, `Your mood averaged ${mood.avg} out of 5${versus(mood, '', 0.5)}.`);
    else if (mood && mood.change <= -0.5) say(look, 7, `Your mood averaged ${mood.avg} out of 5${versus(mood, '', 0.5)}.`, 'Try planning one thing you enjoy, or a chat with someone you like.');
    if (stress && stress.avg >= 4) say(look, 8, `Your stress averaged ${stress.avg} out of 5.`, 'Try 5 minutes of slow breathing or a short walk at the same time each day.');
    else if (stress && stress.change <= -0.5) say(good, 5, `Your stress averaged ${stress.avg} out of 5${versus(stress, '', 0.5)}.`);

    const kcal = week.map(L => fullKcal(L, profile)).filter(v => v != null);
    if (kcal.length >= MIN_VALUES) {
      const avg = Math.round(mean(kcal) / 10) * 10, on = `on the ${kcal.length} days with all main meals logged`;
      const text = `You averaged ${avg.toLocaleString('en-US')} kcal ${on}. Your target is ${plan.calories.toLocaleString('en-US')}.`;
      if (avg < plan.calories * 0.75) say(look, 7, text, 'Check that snacks and drinks are logged. If they are, you may be eating too little.');
      else if (avg > plan.calories * 1.1 && goals.includes('lose') && !plan.minor && !plan.underweight) say(look, 6, text, 'Try a smaller portion at the biggest meal of the day.');
    }

    const top = (list) => list.sort((a, b) => b.score - a.score);
    res.good = top(good).slice(0, 3).map(g => g.text);
    const l = top(look)[0];
    res.look = l ? { text: l.text, tip: l.tip } : null;
    res.support = !!mood && mood.avg <= 2;
    res.weight = weightLine(logs, profile, plan, end);
    Object.assign(res, findPatterns(logs, end));
    return res;
  }

  const api = { weekInsights, lastFullWeek, weekStart, addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HLInsights = api;
})(typeof window !== 'undefined' ? window : globalThis);
