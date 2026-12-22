/* Healthy Living - a personal, offline-first wellness tracker.
 * All data stays in this browser (localStorage). No server, no accounts.
 */
'use strict';

const APP_VERSION = '1.6'; // keep in step with VERSION in sw.js

// ---------- Storage ----------
const KEY_PROFILE = 'hl.profile';
const KEY_LOGS = 'hl.logs';

const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      toast('Could not save on this device. Is private browsing on?');
      return false;
    }
  }
};

const KEY_FOODS = 'hl.foods';
const KEY_META = 'hl.meta';

const KEY_DRAFT = 'hl.draft'; // a half-finished first questionnaire

// Never trust the shape of what is stored or restored: one bad value must not blank the app.
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const asObject = (v) => (isPlain(v) ? v : {});
const cleanLogs = (v) => Object.fromEntries(Object.entries(asObject(v)).filter(([k, L]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && isPlain(L)));
const validProfile = (p) => isPlain(p) && [p.age, p.heightCm, p.weightKg].every(n => Number(n) > 0);
const cleanProfile = (p) => (validProfile(p) ? Object.assign({}, p, { units: p.units === 'metric' ? 'metric' : 'us' }) : null);
const cleanFoods = (v) => (Array.isArray(v) ? v : []).filter(f => isPlain(f) && typeof f.name === 'string' && f.name.trim() && Number(f.kcal) > 0)
  .map(f => {
    // Foods saved before v1.5 could keep the amount in the name ("2 plates idiyappam").
    const name = cleanFoodName(f.name);
    return { name: name.length < f.name.trim().length ? name : f.name.trim(), kcal: Number(f.kcal) };
  });

let profile = cleanProfile(store.get(KEY_PROFILE, null));
let customFoods = cleanFoods(store.get(KEY_FOODS, []));
let meta = asObject(store.get(KEY_META, {}));
const saveFoods = () => store.set(KEY_FOODS, customFoods);
const saveMeta = () => store.set(KEY_META, meta);
let logs = {};
let logsRaw = null, logsUnsaved = false;
const saveProfile = () => store.set(KEY_PROFILE, profile);
function saveLogs() {
  logsUnsaved = !store.set(KEY_LOGS, logs);
  if (!logsUnsaved) logsRaw = localStorage.getItem(KEY_LOGS);
}
// The app can be open in two windows. Always start from what is stored, so one window never undoes the other.
function syncLogs() {
  if (logsUnsaved) return; // storage is full or blocked: what is in memory is newer
  let raw = null;
  try { raw = localStorage.getItem(KEY_LOGS); } catch (e) { return; }
  if (raw === logsRaw) return;
  logsRaw = raw;
  logs = cleanLogs(store.get(KEY_LOGS, {}));
}
syncLogs();

// ---------- Helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2600);
}

function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function addDays(k, n) {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
const todayKey = () => dateKey(new Date());
function prettyDate(k) {
  const t = todayKey();
  if (k === t) return 'Today';
  if (k === addDays(t, -1)) return 'Yesterday';
  return parseKey(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function daysBetween(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

function timeToMin(t) {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}
function minToTime(min) {
  min = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(min / 60), m = min % 60;
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
function sleepHours(bed, wake) {
  const b = timeToMin(bed), w = timeToMin(wake);
  if (b == null || w == null) return null;
  let diff = w - b;
  if (diff <= 0) diff += 1440;
  return diff / 60;
}
// What each number may be. Anything else is a typing slip and is not saved.
const LIMITS = {
  sleepHours: [0, 24, 'Hours slept'], steps: [0, 100000, 'Steps'], water: [0, 40, 'Glasses of water'],
  mindfulMin: [0, 600, 'Mindful minutes'], activityMin: [0, 600, 'Activity minutes'], kcal: [0, 5000, 'Calories'], weightKg: [30, 300, 'Weight']
};
const inLimits = (id, n) => !LIMITS[id] || (Number.isFinite(n) && n >= LIMITS[id][0] && n <= LIMITS[id][1]);
function limitMsg(id) {
  const [lo, hi, name] = LIMITS[id];
  if (id === 'weightKg') return profile.units === 'us' ? 'Weight should be between 67 and 661 lb. Not saved.' : 'Weight should be between 30 and 300 kg. Not saved.';
  return `${name} should be between ${lo} and ${hi.toLocaleString()}. Not saved.`;
}

// Draw a screen again without losing the scroll position or the button that keyboard focus was on.
function redraw(render) {
  const el = document.activeElement, y = window.scrollY;
  let sel = '', i = 0;
  if (el && el.tagName === 'BUTTON' && app.contains(el)) {
    sel = 'button' + (el.id ? '#' + el.id : '') + [...el.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
    i = [...app.querySelectorAll(sel)].indexOf(el);
  }
  render();
  window.scrollTo(0, y);
  if (!sel) return;
  const all = app.querySelectorAll(sel), next = all[i] || all[0];
  (next && !next.disabled ? next : $('#title')).focus({ preventScroll: true });
}

const round1 = (n) => Math.round(n * 10) / 10;

// ---------- Units ----------
const KG_PER_LB = 0.45359237;
const ML_PER_OZ = 29.5735;
const GLASS_ML = 250;

const isUS = () => (profile ? profile.units : draft.units) === 'us';
function fmtWeight(kg, units) {
  if (kg == null || kg === '') return '-';
  return units === 'us' ? `${Math.round(kg / KG_PER_LB)} lb` : `${round1(kg)} kg`;
}
function fmtWater(ml, units) {
  return units === 'us' ? `${Math.round(ml / ML_PER_OZ)} oz` : `${(ml / 1000).toFixed(1)} L`;
}
function fmtHeight(cm, units) {
  if (!cm) return '-';
  if (units === 'us') {
    const inches = Math.round(cm / 2.54);
    return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
  }
  return `${Math.round(cm)} cm`;
}

// ---------- Questionnaire definition ----------
const OPT = {
  sex: [['female', 'Female'], ['male', 'Male'], ['unspecified', 'Prefer not to say']],
  goals: [['lose', 'Lose weight'], ['strength', 'Gain strength'], ['energy', 'More energy'], ['sleep', 'Sleep better'],
    ['eat', 'Eat healthier'], ['stress', 'Reduce stress'], ['condition', 'Manage a condition']],
  pace: [['gentle', 'Gentle'], ['steady', 'Steady'], ['ambitious', 'Ambitious']],
  typicalDay: [['sitting', 'Mostly sitting'], ['walking', 'Some walking'], ['feet', 'On my feet'], ['physical', 'Physical work']],
  exerciseDays: [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n, String(n)]),
  exerciseTypes: [['walking', 'Walking'], ['running', 'Running'], ['gym', 'Gym'], ['yoga', 'Yoga'], ['cycling', 'Cycling'],
    ['swimming', 'Swimming'], ['sports', 'Sports'], ['home', 'Home workouts']],
  spareMinutes: [[10, '10'], [20, '20'], [30, '30'], [45, '45'], [60, '60+']],
  eatingStyle: [['any', 'No restriction'], ['mixed', 'Veg some days, non-veg others'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'],
    ['eggetarian', 'Eggetarian'], ['pescatarian', 'Pescatarian'], ['other', 'Other']],
  weekdays: [['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['0', 'Sun']],
  freq: [[0, 'Not at all'], [1, 'Several days'], [2, 'More than half the days'], [3, 'Nearly every day']],
  relaxTime: [['none', 'None'], ['lt30', 'Under 30 min'], ['30-60', '30 to 60 min'], ['60+', 'Over an hour']],
  mindfulness: [['never', 'Never'], ['sometimes', 'Sometimes'], ['most', 'Most days']],
  screenTime: [['lt1', 'Under 1 hour'], ['1-2', '1 to 2 hours'], ['2-4', '2 to 4 hours'], ['4+', 'Over 4 hours']],
  mealsPerDay: [['2', '2'], ['3', '3'], ['3s', '3 + snacks']],
  waterGlasses: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => [n, n === 12 ? '12+' : String(n)]),
  sugary: [['0', 'None'], ['1-3', '1 to 3'], ['4-7', '4 to 7'], ['daily', 'Daily']],
  scale: [1, 2, 3, 4, 5].map(n => [n, String(n)]),
  conditions: [['none', 'None'], ['diabetes', 'Diabetes / pre-diabetes'], ['bp', 'High blood pressure'], ['cholesterol', 'High cholesterol'],
    ['heart', 'Heart condition'], ['joint', 'Back or joint pain'], ['other', 'Other']]
};

const SCREENS = [
  {
    title: 'About you', intro: 'A few basics so your targets fit you.',
    fields: [
      { id: 'name', label: 'Name or nickname', type: 'text', optional: true },
      { id: 'units', label: 'Units', type: 'chips', options: [['us', 'US (lb, ft, oz)'], ['metric', 'Metric (kg, cm, L)']] },
      { id: 'age', label: 'Age (years)', type: 'number', min: 13, max: 100 },
      { id: 'sex', label: 'Sex (used only for calorie and water estimates)', type: 'chips', options: OPT.sex },
      { id: 'height', label: 'Height', type: 'height' },
      { id: 'weight', label: 'Current weight', type: 'weight', key: 'weightKg' }
    ]
  },
  {
    title: 'Your goals', intro: 'Pick what matters most right now.',
    fields: [
      { id: 'goals', label: 'Top goals (pick up to 3)', type: 'multi', options: OPT.goals, max: 3 },
      { id: 'targetWeight', label: 'Target weight (optional)', type: 'weight', key: 'targetKg', optional: true, showIf: d => !isMinor(d) },
      { id: 'pace', label: 'How fast do you want to change?', type: 'chips', options: OPT.pace }
    ]
  },
  {
    title: 'Activity', intro: 'Where you are today, not where you want to be.',
    fields: [
      { id: 'typicalDay', label: 'Your typical day', type: 'chips', options: OPT.typicalDay },
      { id: 'exerciseDays', label: 'Exercise days per week right now', type: 'chips', options: OPT.exerciseDays },
      { id: 'exerciseTypes', label: 'Exercise you enjoy (any)', type: 'multi', options: OPT.exerciseTypes, optional: true },
      { id: 'spareMinutes', label: 'Minutes you can spare on a workout day', type: 'chips', options: OPT.spareMinutes }
    ]
  },
  {
    title: 'Food and drink', intro: 'No calorie counting needed.',
    fields: [
      { id: 'eatingStyle', label: 'Eating style', type: 'chips', options: OPT.eatingStyle },
      { id: 'vegDays', label: 'Which days are vegetarian?', type: 'multi', options: OPT.weekdays, showIf: d => d.eatingStyle === 'mixed' },
      { id: 'avoid', label: 'Allergies or foods to avoid (optional)', type: 'text', optional: true },
      { id: 'mealsPerDay', label: 'Meals per day', type: 'chips', options: OPT.mealsPerDay },
      { id: 'waterGlasses', label: 'Glasses of water per day now (250 ml / 8 oz)', type: 'chips', options: OPT.waterGlasses },
      { id: 'sugary', label: 'Sugary drinks or desserts per week', type: 'chips', options: OPT.sugary }
    ]
  },
  {
    title: 'Sleep', intro: 'Your usual weekday pattern.',
    fields: [
      { id: 'bedtime', label: 'Usual bedtime', type: 'time' },
      { id: 'waketime', label: 'Usual wake time', type: 'time' },
      { id: 'sleepQuality', label: 'Sleep quality (1 = poor, 5 = great)', type: 'chips', options: OPT.scale }
    ]
  },
  {
    title: 'Mind and well-being', intro: 'How you have been feeling over the last 2 weeks. There are no wrong answers.',
    fields: [
      { id: 'moodOverall', label: 'My mood has mostly been (1 = low, 5 = great)', type: 'chips', options: OPT.scale },
      { id: 'stress', label: 'Stress most days (1 = calm, 5 = very stressed)', type: 'chips', options: OPT.scale },
      { id: 'downFreq', label: 'How often have you felt down, low or hopeless?', type: 'chips', options: OPT.freq },
      { id: 'interestFreq', label: 'How often have you had little interest or pleasure in doing things?', type: 'chips', options: OPT.freq },
      { id: 'worryFreq', label: 'How often have you felt nervous, anxious or unable to stop worrying?', type: 'chips', options: OPT.freq },
      { id: 'connection', label: 'How connected do you feel to friends and family? (1 = isolated, 5 = very)', type: 'chips', options: OPT.scale },
      { id: 'relaxTime', label: 'Time for hobbies or relaxing on a typical day', type: 'chips', options: OPT.relaxTime },
      { id: 'mindfulness', label: 'Do you practice meditation, prayer or breathing exercises?', type: 'chips', options: OPT.mindfulness },
      { id: 'screenTime', label: 'Leisure screen time per day (phone, TV, social media)', type: 'chips', options: OPT.screenTime }
    ]
  },
  {
    title: 'Health notes', intro: 'Optional. This helps the app keep targets gentle where needed.',
    fields: [
      { id: 'conditions', label: 'Conditions to work around', type: 'multi', options: OPT.conditions, optional: true, exclusive: 'none' },
      { id: 'conditionsNote', label: 'Anything else to note (optional)', type: 'text', optional: true },
      { id: 'reminderTime', label: 'Daily reminder to log (optional)', type: 'time', optional: true }
    ]
  }
];

let draft = null;
let qStep = 0;
let qError = '';

function newDraft() {
  return {
    units: 'us', name: '', age: '', sex: '', heightCm: '', weightKg: '', targetKg: '',
    goals: [], pace: 'steady', typicalDay: '', exerciseDays: '', exerciseTypes: [], spareMinutes: '',
    eatingStyle: '', vegDays: [], avoid: '', mealsPerDay: '3', waterGlasses: '', sugary: '',
    bedtime: '23:00', waketime: '06:30', sleepQuality: '', stress: '',
    moodOverall: '', downFreq: '', interestFreq: '', worryFreq: '', connection: '', relaxTime: '', mindfulness: '', screenTime: '',
    conditions: [], conditionsNote: '', reminderTime: ''
  };
}

function isEmpty(v) {
  return v === '' || v == null || (Array.isArray(v) && v.length === 0);
}

function fieldValue(f) {
  if (f.type === 'height') return draft.heightCm;
  if (f.type === 'weight') return draft[f.key];
  return draft[f.id];
}

function validateScreen(i) {
  for (const f of SCREENS[i].fields) {
    if (f.showIf && !f.showIf(draft)) continue;
    const v = fieldValue(f);
    if (!f.optional && isEmpty(v)) return `Please answer: ${f.label}`;
    if (f.type === 'number' && !isEmpty(v)) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < f.min || n > f.max) return `${f.label} should be between ${f.min} and ${f.max}, in whole years.`;
    }
    if (f.type === 'height' && !isEmpty(v) && (v < 100 || v > 250)) return 'Please check your height.';
    if (f.type === 'weight' && !isEmpty(v) && (v < 30 || v > 300)) return `Please check: ${f.label}`;
    if (f.key === 'targetKg' && !isEmpty(v) && !safeTargetKg(draft)) {
      return `That target is below the usual healthy range for your height. Please choose ${fmtWeight(Math.ceil(lowestHealthyKg(draft.heightCm)), draft.units)} or more, or leave it blank.`;
    }
  }
  return '';
}

function renderField(f) {
  if (f.showIf && !f.showIf(draft)) return '';
  const v = fieldValue(f);
  const us = draft.units === 'us';
  let inner = '';
  switch (f.type) {
    case 'text':
      inner = `<input type="text" data-f="${f.id}" value="${esc(v)}" maxlength="120">`;
      break;
    case 'number':
      inner = `<input type="number" inputmode="numeric" data-f="${f.id}" value="${esc(v)}" min="${f.min}" max="${f.max}">`;
      break;
    case 'time':
      inner = `<input type="time" data-f="${f.id}" value="${esc(v)}">`;
      break;
    case 'height':
      if (us) {
        const inches = v ? Math.round(v / 2.54) : '';
        const ft = inches === '' ? '' : Math.floor(inches / 12);
        const inch = inches === '' ? '' : inches % 12;
        inner = `<div class="grid2">
          <input type="number" inputmode="numeric" data-h="ft" value="${ft}" placeholder="ft" aria-label="Feet">
          <input type="number" inputmode="numeric" data-h="in" value="${inch}" placeholder="in" aria-label="Inches"></div>`;
      } else {
        inner = `<input type="number" inputmode="numeric" data-h="cm" value="${v ? Math.round(v) : ''}" placeholder="cm">`;
      }
      break;
    case 'weight': {
      const shown = v === '' || v == null ? '' : (us ? Math.round(v / KG_PER_LB) : round1(v));
      inner = `<input type="number" inputmode="decimal" step="0.1" data-w="${f.key}" value="${shown}" placeholder="${us ? 'lb' : 'kg'}">`;
      break;
    }
    case 'chips':
      inner = `<div class="chips">${f.options.map(([val, lbl]) =>
        `<button type="button" class="chip ${String(v) === String(val) ? 'on' : ''}" data-chip="${f.id}" data-val="${esc(val)}" aria-pressed="${String(v) === String(val)}">${esc(lbl)}</button>`).join('')}</div>`;
      break;
    case 'multi':
      inner = `<div class="chips">${f.options.map(([val, lbl]) =>
        `<button type="button" class="chip ${(v || []).includes(val) ? 'on' : ''}" data-multi="${f.id}" data-val="${esc(val)}" aria-pressed="${(v || []).includes(val)}">${esc(lbl)}</button>`).join('')}</div>`;
      break;
  }
  if (['text', 'number', 'time', 'weight'].includes(f.type) || (f.type === 'height' && !us)) {
    return `<label class="field"><span>${esc(f.label)}</span>${inner}</label>`;
  }
  // Groups of buttons or several inputs: a <label> here would make a tap on the question text press the first button.
  return `<div class="field" role="group" aria-label="${esc(f.label)}"><span>${esc(f.label)}</span>${inner}</div>`;
}

function renderQuestionnaire() {
  $('#tabbar').hidden = true;
  $('#title').textContent = profile ? 'Update my answers' : 'Welcome';
  const s = SCREENS[qStep];
  const steps = SCREENS.map((_, i) => `<i class="${i <= qStep ? 'done' : ''}"></i>`).join('');
  app.innerHTML = `
    ${!profile && qStep === 0 ? `<div class="banner">Answer ${SCREENS.length} short screens (about 6 minutes) and the app builds a plan around you. Your answers stay on this device.</div>` : ''}
    <div class="card">
      <div class="progress-steps" aria-label="Step ${qStep + 1} of ${SCREENS.length}">${steps}</div>
      <div class="muted small">Step ${qStep + 1} of ${SCREENS.length}</div>
      <h2 id="qtitle" tabindex="-1">${esc(s.title)}</h2>
      <p class="muted">${esc(s.intro)}</p>
      <form id="qform" novalidate>
        ${s.fields.map(renderField).join('')}
        ${qError ? `<div class="error" role="alert">${esc(qError)}</div>` : ''}
        <div class="row between" style="margin-top:16px">
          ${qStep > 0 ? '<button type="button" class="btn secondary" id="qback">Back</button>' : (profile ? '<button type="button" class="btn secondary" id="qcancel">Cancel</button>' : '<span></span>')}
          <button type="submit" class="btn">${qStep === SCREENS.length - 1 ? 'See my plan' : 'Next'}</button>
        </div>
      </form>
    </div>`;
}
// A new step starts at the top; a tap or an error on the same step stays where you are.
function showStep() {
  renderQuestionnaire();
  window.scrollTo(0, 0);
  $('#qtitle').focus({ preventScroll: true });
}
function redrawStep() {
  redraw(renderQuestionnaire);
  const err = $('#qform .error');
  if (err) err.scrollIntoView({ block: 'nearest' });
}
// Keep a half-finished first questionnaire, so closing the app doesn't lose it.
function saveDraft() {
  if (!profile && draft) store.set(KEY_DRAFT, { draft, step: qStep });
}

function onQuestionnaireInput(e) {
  const t = e.target;
  if (t.dataset.f) {
    const f = SCREENS[qStep].fields.find(x => x.id === t.dataset.f);
    draft[t.dataset.f] = f && f.type === 'number' ? (t.value === '' ? '' : Number(t.value)) : t.value;
  } else if (t.dataset.h) {
    if (t.dataset.h === 'cm') {
      draft.heightCm = t.value === '' ? '' : Number(t.value);
    } else {
      const form = t.form;
      const ft = Number($('[data-h=ft]', form).value || 0);
      const inch = Number($('[data-h=in]', form).value || 0);
      draft.heightCm = ft || inch ? (ft * 12 + inch) * 2.54 : '';
    }
  } else if (t.dataset.w) {
    const n = t.value === '' ? '' : Number(t.value);
    draft[t.dataset.w] = n === '' ? '' : (draft.units === 'us' ? n * KG_PER_LB : n);
  }
  saveDraft();
}

function onQuestionnaireClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.chip) {
    const f = SCREENS[qStep].fields.find(x => x.id === b.dataset.chip);
    let val = b.dataset.val;
    if (f.options.length && typeof f.options[0][0] === 'number') val = Number(val);
    draft[f.id] = val;
    qError = '';
    saveDraft();
    redrawStep();
  } else if (b.dataset.multi) {
    const f = SCREENS[qStep].fields.find(x => x.id === b.dataset.multi);
    const val = b.dataset.val;
    let arr = draft[f.id] || [];
    if (arr.includes(val)) {
      arr = arr.filter(x => x !== val);
    } else {
      if (f.exclusive && val === f.exclusive) arr = [];
      else if (f.exclusive) arr = arr.filter(x => x !== f.exclusive);
      if (f.max && arr.length >= f.max) {
        qError = `Pick up to ${f.max}. Tap one to remove it first.`;
        redrawStep();
        return;
      }
      arr.push(val);
    }
    draft[f.id] = arr;
    qError = '';
    saveDraft();
    redrawStep();
  } else if (b.id === 'qback') {
    qError = '';
    qStep--;
    saveDraft();
    showStep();
  } else if (b.id === 'qcancel') {
    draft = null;
    qError = '';
    showTab('settings');
  }
}

function onQuestionnaireSubmit(e) {
  e.preventDefault();
  qError = validateScreen(qStep);
  if (qError) { redrawStep(); return; }
  if (qStep < SCREENS.length - 1) {
    qStep++;
    saveDraft();
    showStep();
    return;
  }
  // A new weight typed here is today's weight; without this an older logged one would still win.
  if (profile && Math.abs(Number(draft.weightKg) - currentWeightKg(profile)) > 0.05) setLog(todayKey(), { weightKg: Number(draft.weightKg) });
  if (isMinor(draft)) draft.targetKg = '';
  const startDate = profile && profile.startDate ? profile.startDate : todayKey();
  profile = Object.assign({}, draft, { startDate, updatedAt: new Date().toISOString() });
  profile.name = String(profile.name || '').trim();
  saveProfile();
  localStorage.removeItem(KEY_DRAFT);
  draft = null;
  qStep = 0;
  toast('Your plan is ready');
  showTab('plan');
}

function startQuestionnaire() {
  draft = profile ? JSON.parse(JSON.stringify(profile)) : newDraft();
  if (profile) draft.weightKg = currentWeightKg(profile);
  qStep = 0;
  if (!profile) {
    const saved = asObject(store.get(KEY_DRAFT, {}));
    if (isPlain(saved.draft)) {
      Object.keys(draft).forEach(k => { if (typeof saved.draft[k] === typeof draft[k] || typeof saved.draft[k] === 'number') draft[k] = saved.draft[k]; });
      qStep = Math.min(SCREENS.length - 1, Math.max(0, Math.floor(Number(saved.step)) || 0));
    }
  }
  qError = '';
  currentTab = null;
  showStep();
}

// ---------- Plan engine ----------
const HABITS = {
  sugar: 'Swap sugary drinks and desserts for fruit, water or tea',
  water: 'Drink a full glass of water with every meal',
  screens: 'Screens off 30 minutes before bed',
  breathe: '5 minutes of slow breathing or a short walk to unwind each day',
  walk: 'A 10-minute walk after lunch or dinner',
  veg: 'Add one serving of vegetables to lunch and dinner',
  protein: 'Include a protein source in every meal',
  gratitude: 'Write down one good thing about your day',
  connect: 'Reach out to a friend or family member (call, text or visit)',
  unplug: 'One screen-free hour in the evening',
  hobby: '15 minutes on something you enjoy, just for you',
  log: 'Log your day, every day this week'
};
const FREQ_HIGH = 2; // "More than half the days" or more

function latestWeightKg() {
  const keys = Object.keys(logs).filter(k => inLimits('weightKg', Number(logs[k].weightKg)) && logs[k].weightKg != null && k <= todayKey()).sort();
  return keys.length ? Number(logs[keys[keys.length - 1]].weightKg) : null;
}

const HEALTHY_BMI_MIN = 18.5;
const currentWeightKg = (p) => latestWeightKg() || Number(p.weightKg);
const isMinor = (p) => !isEmpty(p.age) && Number(p.age) < 18;
const lowestHealthyKg = (cm) => HEALTHY_BMI_MIN * Math.pow(cm / 100, 2);
// The target weight, or null when none is set or it would not be a healthy one to aim for.
function safeTargetKg(p) {
  const t = Number(p.targetKg);
  return t && !isMinor(p) && t >= lowestHealthyKg(Number(p.heightCm)) - 0.5 ? t : null;
}

function computePlan(p) {
  const kg = currentWeightKg(p), cm = Number(p.heightCm), age = Number(p.age);
  const sexAdj = p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78;
  const bmr = 10 * kg + 6.25 * cm - 5 * age + sexAdj; // Mifflin-St Jeor
  const factor = { sitting: 1.2, walking: 1.375, feet: 1.55, physical: 1.725 }[p.typicalDay] || 1.2;
  const maintenance = bmr * factor;
  const hasCondition = (p.conditions || []).some(c => c !== 'none');
  const pace = hasCondition ? 'gentle' : p.pace;
  const goals = p.goals || [];

  // HL-30: never cut calories for someone under 18 or already underweight.
  const minor = isMinor(p);
  const underweight = !minor && kg < lowestHealthyKg(cm);

  let calories = maintenance;
  let calNote = 'to maintain your weight';
  if (goals.includes('lose') && !minor && !underweight) {
    calories = maintenance - { gentle: 250, steady: 400, ambitious: 500 }[pace];
    calNote = `for ${pace} weight loss`;
  } else if (goals.includes('strength')) {
    calories = maintenance + 200;
    calNote = 'to support building strength';
  }
  const floor = p.sex === 'male' ? 1500 : 1200;
  calories = Math.max(floor, Math.round(calories / 10) * 10);

  const waterMl = Math.round((kg * 33) / 50) * 50;
  const waterGlasses = Math.max(6, Math.round(waterMl / GLASS_ML));

  const curDays = Number(p.exerciseDays) || 0;
  const workoutDays = Math.min(7, Math.max(2, curDays + 1));
  const sessionMin = Number(p.spareMinutes) || 20;
  const weeklyMin = workoutDays * sessionMin;

  const baseSteps = { sitting: 3000, walking: 5000, feet: 7000, physical: 9000 }[p.typicalDay] || 4000;
  const steps = Math.min(10000, baseSteps + 1000);

  const curSleep = sleepHours(p.bedtime, p.waketime);
  const week = Math.max(0, Math.floor(daysBetween(p.startDate || todayKey(), todayKey()) / 7));
  let bedtimeTarget = null;
  if (curSleep != null && curSleep < 7) {
    const needed = Math.round((7.5 - curSleep) * 60);
    const shift = Math.min(needed, 15 * (week + 1));
    bedtimeTarget = timeToMin(p.bedtime) - shift;
  }

  // Weekly focus: rotate through habits that match the answers, most relevant first.
  const habits = [];
  if (p.sugary === '4-7' || p.sugary === 'daily') habits.push('sugar');
  if (Number(p.waterGlasses) < waterGlasses - 1) habits.push('water');
  if ((curSleep != null && curSleep < 7) || Number(p.sleepQuality) <= 2 || goals.includes('sleep')) habits.push('screens');
  if (Number(p.stress) >= 4 || Number(p.worryFreq) >= FREQ_HIGH || goals.includes('stress')) habits.push('breathe');
  if (Number(p.moodOverall) <= 2 || Number(p.downFreq) >= 1) habits.push('gratitude');
  if (p.connection !== '' && Number(p.connection) <= 2) habits.push('connect');
  if (p.relaxTime === 'none' || p.relaxTime === 'lt30' || Number(p.interestFreq) >= 1) habits.push('hobby');
  if (p.screenTime === '2-4' || p.screenTime === '4+') habits.push('unplug');
  if (curDays < 3 || goals.includes('energy')) habits.push('walk');
  if (goals.includes('eat') || goals.includes('lose') || goals.includes('condition')) habits.push('veg');
  if (goals.includes('strength')) habits.push('protein');
  if (!habits.length) habits.push('log');
  const habitKey = habits[week % habits.length];

  const mindfulMin = { never: 5, sometimes: 10, most: 15 }[p.mindfulness] || 5;
  const needsSupport = Number(p.downFreq) >= FREQ_HIGH || Number(p.interestFreq) >= FREQ_HIGH;

  return {
    mindfulMin, needsSupport,
    calories, calNote, maintenance: Math.round(maintenance), pace, hasCondition, minor, underweight,
    waterMl, waterGlasses, workoutDays, sessionMin, weeklyMin, steps,
    curSleep, bedtimeTarget, week, habitKey, habit: HABITS[habitKey], habits
  };
}

function isVegDay(p, k) {
  if (p.eatingStyle !== 'mixed') return null;
  return (p.vegDays || []).includes(String(parseKey(k).getDay()));
}

const SUPPORT_MSG = 'You mentioned feeling down or losing interest on most days. That is worth talking about with your doctor or a counselor. ' +
  'If you ever feel you might harm yourself, in the US you can call or text 988 any time.';

// With a day's log, also list any other meal that holds something, so nothing counts without being visible.
function mealSlots(p, L) {
  const slots = p.mealsPerDay === '2' ? [['m1', 'First meal'], ['m2', 'Second meal']] : [['m1', 'Breakfast'], ['m2', 'Lunch'], ['m3', 'Dinner']];
  if (p.mealsPerDay === '3s') slots.push(['m4', 'Snacks']);
  if (L) {
    [['m3', 'Third meal'], ['m4', 'Snacks']].forEach(s => {
      if (!slots.some(x => x[0] === s[0]) && ['food', 'kcal', 'meals'].some(f => L[f] && L[f][s[0]] != null)) slots.push(s);
    });
  }
  return slots;
}

// ---------- Tabs ----------
let currentTab = null;
let viewDate = todayKey();
let lastSeenToday = viewDate;
let swReg = null, updateReady = false, touched = false, holdUntil = 0; // see Updates, at the end
let catchUp = false;
let progressRange = 7;

function showTab(tab) {
  currentTab = tab;
  $('#tabbar').hidden = false;
  document.querySelectorAll('#tabbar button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  renderTab();
  window.scrollTo(0, 0);
}
function renderTab() {
  ({ today: renderToday, progress: renderProgress, plan: renderPlan, settings: renderSettings })[currentTab]();
}

function getLog(k) {
  return logs[k] || {};
}
function setLog(k, patch) {
  syncLogs();
  const cur = Object.assign({}, logs[k] || {}, patch);
  Object.keys(cur).forEach(key => { if (cur[key] == null || (typeof cur[key] === 'string' && !cur[key].trim())) delete cur[key]; });
  if (cur.meals && Object.keys(cur.meals).length === 0) delete cur.meals;
  ['kcal', 'food', 'kcalSrc'].forEach(f => { if (cur[f] && typeof cur[f] === 'object' && Object.keys(cur[f]).length === 0) delete cur[f]; });
  if (Object.keys(cur).length) logs[k] = cur; else delete logs[k];
  saveLogs();
}
// HL-16: a day can hold several activities. activityMin (the total) and activityType (the longest one)
// are kept beside the list, so charts, CSV and older backups keep working.
function getActs(L) {
  if (Array.isArray(L.activities)) return L.activities;
  return L.activityType || L.activityMin ? [{ type: L.activityType || '', min: L.activityMin ?? null }] : [];
}
function actsPatch(list) {
  const acts = list.filter(a => a.type || a.min);
  const main = acts.reduce((best, a) => (!best || (a.min || 0) > (best.min || 0) ? a : best), null);
  return {
    activities: acts.length ? acts : '',
    activityType: main ? main.type : '',
    activityMin: acts.reduce((s, a) => s + (a.min || 0), 0) || ''
  };
}
const actName = (type) => (OPT.exerciseTypes.concat([['other', 'Other']]).find(o => o[0] === type) || ['', 'Activity'])[1];
const actText = (a) => actName(a.type) + (a.min ? ` ${a.min} min` : '');

const hasEntry = (k) => !!logs[k] && Object.keys(logs[k]).length > 0;

// ---------- Today ----------
function ring(value, target, label, numText, color) {
  const pct = target > 0 ? Math.min(1, (value || 0) / target) : 0;
  const r = 30, c = 2 * Math.PI * r;
  return `<div class="ring">
    <svg viewBox="0 0 80 80" role="img" aria-label="${esc(label)} ${Math.round(pct * 100)} percent">
      <circle cx="40" cy="40" r="${r}" fill="none" stroke="var(--line)" stroke-width="8"/>
      <circle cx="40" cy="40" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}" transform="rotate(-90 40 40)"/>
      <text x="40" y="45" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${Math.round(pct * 100)}%</text>
    </svg>
    <div class="num">${esc(numText)}</div><div class="lbl">${esc(label)}</div></div>`;
}

function scaleInput(id, value, low, high) {
  return `<div class="chips scale">${[1, 2, 3, 4, 5].map(n =>
      `<button class="chip ${value === n ? 'on' : ''}" data-scale="${id}" data-val="${n}" aria-pressed="${value === n}">${n}</button>`).join('')}</div>
    <div class="scale-labels"><span>1 ${esc(low)}</span><span>5 ${esc(high)}</span></div>`;
}

function scaleField(id, label, value, low, high) {
  return `<div class="field" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span>${scaleInput(id, value, low, high)}</div>`;
}

function ringsHTML(plan, L) {
  const kcalTotal = Object.values(L.kcal || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  return `
    ${ring(kcalTotal, plan.calories, 'Calories', `${kcalTotal.toLocaleString()}/${plan.calories.toLocaleString()}`, '#dd6b20')}
    ${ring(L.water, plan.waterGlasses, 'Water', `${L.water || 0}/${plan.waterGlasses} glasses`, 'var(--accent)')}
    ${ring(L.activityMin, plan.sessionMin, 'Activity', `${L.activityMin || 0}/${plan.sessionMin} min`, 'var(--brand)')}
    ${ring(L.sleepHours, 7, 'Sleep', `${L.sleepHours || 0}/7+ h`, '#805ad5')}
    ${ring(L.mindfulMin, plan.mindfulMin, 'Mind', `${L.mindfulMin || 0}/${plan.mindfulMin} min`, '#319795')}
    ${ring(L.habit ? 1 : 0, 1, 'Weekly habit', L.habit ? 'Done' : 'Not yet', '#d69e2e')}`;
}

// Update the rings and calorie total in place, without re-rendering the page (keeps keyboard focus on phones).
function refreshSummary() {
  const plan = computePlan(profile), L = getLog(viewDate);
  const r = $('#rings');
  if (r) r.innerHTML = ringsHTML(plan, L);
  const q = $('#quickbar');
  if (q) q.innerHTML = quickBarHTML(plan, L);
  const kt = $('#kcalTotal');
  if (kt) kt.textContent = Object.values(L.kcal || {}).reduce((a, b) => a + (Number(b) || 0), 0).toLocaleString();
}

const MEAL_EXAMPLES = ['e.g. 2 slices bread with omelette', 'e.g. 3 chapatis with dal and bhindi', 'e.g. rice with fish curry and salad', 'e.g. banana and a handful of almonds'];

const TOO_HIGH_MSG = (n) => `That comes to ${n.toLocaleString()} kcal, which looks too high, so it isn't counted. Please check the amounts.`;

function estimateHTML(slot, text, src) {
  if (!text || !text.trim()) return '';
  const r = estimateMeal(text, customFoods);
  let html = '';
  if (r.tooHigh) {
    html += `<div class="small unknown">${esc(TOO_HIGH_MSG(r.total))} If it's right, type the calories below.</div>
      <div class="muted small">${r.items.map(it => esc(describeItem(it))).join(' &middot; ')}</div>`;
  } else if (r.items.length) {
    html += `<div><b>&asymp; ${r.total.toLocaleString()} kcal</b>${src === 'manual' ? ' <span class="muted">(you typed your own number below)</span>' : ''}</div>
      <div class="muted small">${r.items.map(it => esc(describeItem(it))).join(' &middot; ')}</div>`;
  }
  r.unknown.forEach(u => {
    html += `<div class="small unknown">Not recognised: &ldquo;${esc(u)}&rdquo; <button class="chip" data-addfood="${esc(u)}" data-slot="${slot}">Add calories</button></div>`;
  });
  return html;
}

// Put the estimate into the meal's calorie box unless the person typed their own number there.
function applyEstimate(k, slot) {
  const L = getLog(k);
  const text = (L.food || {})[slot];
  const src = (L.kcalSrc || {})[slot];
  const kc = Object.assign({}, L.kcal || {});
  if (src !== 'manual') {
    const r = text ? estimateMeal(text, customFoods) : { total: 0 };
    if (r.total > 0 && !r.tooHigh) kc[slot] = r.total; else delete kc[slot];
    setLog(k, { kcal: Object.keys(kc).length ? kc : '' });
    const box = $(`[data-kcal="${slot}"]`);
    if (box && document.activeElement !== box) box.value = kc[slot] ?? '';
  }
  const est = $(`#est-${slot}`);
  if (est) est.innerHTML = estimateHTML(slot, text, src);
  refreshSummary();
}

function addCustomFood(name) {
  const clean = cleanFoodName(name);
  const ans = prompt(`About how many calories in one serving of "${clean}"?\nThe app will remember it for next time.`, '');
  if (ans == null) return;
  const n = Number(String(ans).replace(/[^0-9.]/g, ''));
  if (!n || n <= 0 || n > 5000) { toast('Please enter a number of calories, like 250.'); return; }
  customFoods = customFoods.filter(f => f.name.toLowerCase() !== clean.toLowerCase()).concat([{ name: clean, kcal: Math.round(n) }]);
  saveFoods();
  mealSlots(profile, getLog(viewDate)).forEach(([s]) => applyEstimate(viewDate, s));
  toast(`Saved "${clean}" at ${Math.round(n)} kcal per serving`);
}

function quickBarHTML(plan, L) {
  return `
    <button class="qbtn" data-act="waterPlus"><i class="sr-only">Add a glass of water</i><span><b aria-hidden="true">&#128167;</b> +1</span><small>${L.water || 0}/${plan.waterGlasses} water</small></button>
    <button class="qbtn" data-act="quickMeal"><i class="sr-only">Log a</i><span><b aria-hidden="true">&#127869;</b> Meal</span><small>${Object.keys(L.food || {}).length} logged</small></button>
    <button class="qbtn" data-act="mindPlus"><i class="sr-only">Add mindful minutes</i><span><b aria-hidden="true">&#129496;</b> +5</span><small>${L.mindfulMin || 0}/${plan.mindfulMin} min</small></button>
    <button class="qbtn ${L.habit ? 'on' : ''}" data-act="habit" aria-pressed="${!!L.habit}"><span><b aria-hidden="true">${L.habit ? '&#10003;' : '&#9744;'}</b> Habit</span><small>${L.habit ? 'done' : 'not yet'}</small></button>`;
}

function backupDue() {
  const days = Object.keys(logs).length;
  if (days < 3) return false;
  if (!meta.lastBackup) return true;
  return daysBetween(dateKey(new Date(meta.lastBackup)), todayKey()) >= 7;
}

function backupJSON() {
  return JSON.stringify({ app: 'healthy-living', version: 2, exportedAt: new Date().toISOString(), profile, logs, foods: customFoods }, null, 2);
}

// On phones, the share sheet lets you save the file to Files, iCloud or Google Drive, or email it to yourself.
async function saveBackup() {
  holdUpdate();
  const name = `healthy-living-backup-${todayKey()}.json`;
  const text = backupJSON();
  let done = false;
  try {
    const file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: 'Healthy Living backup' });
      done = true;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return; // closed the share sheet
  }
  if (!done) download(name, text, 'application/json');
  meta.lastBackup = new Date().toISOString();
  saveMeta();
  toast('Backup saved');
  if (currentTab === 'today' || currentTab === 'settings') redraw(renderTab);
}

function renderToday() {
  const p = profile, plan = computePlan(p);
  const k = viewDate, L = getLog(k), t = todayKey();
  $('#title').textContent = p.name ? `Hi, ${p.name}` : 'Today';
  const units = p.units;
  const meals = L.meals || {};
  const kcal = L.kcal || {};
  const food = L.food || {};
  const kcalSrc = L.kcalSrc || {};
  const kcalTotal = Object.values(kcal).reduce((a, b) => a + (Number(b) || 0), 0);
  const veg = isVegDay(p, k);
  const recentMoods = [0, 1, 2].map(i => getLog(addDays(k, -i)).mood);
  const lowMoodRun = recentMoods.every(m => m === 1);
  const showReminder = k === t && p.reminderTime && !hasEntry(t) &&
    (new Date().getHours() * 60 + new Date().getMinutes()) >= timeToMin(p.reminderTime);
  // HL-27: offer a quick catch-up when yesterday was missed (only once you've started logging).
  const yk = addDays(t, -1);
  const showCatchUp = k === t && !hasEntry(yk) && meta.skipCatchUp !== yk && Object.keys(logs).some(d => d < yk);
  const inCatchUp = catchUp && k === yk;
  if (k !== yk) catchUp = false;
  const logStreak = streak(hasEntry);
  const actRows = getActs(L).slice();
  if (!actRows.length || actBlank === k) actRows.push({ type: '', min: null });

  app.innerHTML = `
    ${showCatchUp ? `<div class="banner warn row between"><span>You didn't log yesterday. Fill in sleep, mood and water in about 30 seconds?</span>
      <span class="row"><button class="btn" data-act="catchUp">Fill in yesterday</button><button class="btn secondary" data-act="skipCatchUp">Skip</button></span></div>` : ''}
    ${showReminder ? '<div class="banner warn">Reminder: you haven\'t logged today yet. It takes under 2 minutes.</div>' : ''}
    ${k === t && weekReady() ? `<div class="banner row between"><span>Your summary for ${esc(weekLabel(latestWeek()))} is ready.</span>
      <span class="row"><button class="btn" data-act="seeWeek">See my week</button><button class="btn secondary" data-act="skipWeek">Not now</button></span></div>` : ''}
    ${backupDue() ? `<div class="banner warn row between"><span>Your entries live only on this phone. Save a backup so you can't lose them${meta.lastBackup ? ` (last one ${daysBetween(dateKey(new Date(meta.lastBackup)), t)} days ago)` : ''}.</span>
      <button class="btn" data-act="backupNow">Save backup</button></div>` : ''}
    ${lowMoodRun ? `<div class="banner warn">Your mood has been at 1 for three days. Be kind to yourself, and consider talking with someone you trust or your doctor. In the US you can call or text 988 any time.</div>` : ''}
    <div class="card">
      <div class="row between">
        <button class="iconbtn" data-act="prevDay" aria-label="Previous day">&#8249;</button>
        <h2 style="margin:0">${esc(prettyDate(k))}</h2>
        <button class="iconbtn" data-act="nextDay" aria-label="Next day" ${k >= t ? 'disabled' : ''}>&#8250;</button>
      </div>
      ${k === t && logStreak > 0 ? `<p class="streak">&#128293; ${logStreak}-day logging streak${hasEntry(t) ? '' : '. Log today to keep it going.'}</p>` : ''}
    </div>
    ${inCatchUp ? '' : voiceCardHTML()}
    ${inCatchUp ? `
    <div class="card catchup">
      <h2>Quick fill for yesterday</h2>
      <p class="muted small">Just the basics. Add more below if you remember.</p>
      <div class="grid2">
        <label class="field"><span>Hours slept</span>
          <input type="number" inputmode="decimal" step="0.25" min="0" max="24" data-log="sleepHours" value="${L.sleepHours ?? ''}"></label>
        <div class="field"><span>Glasses of water</span>
          <div class="counter">
            <button class="iconbtn" data-act="waterMinus" aria-label="Remove a glass">&minus;</button>
            <span class="val">${L.water || 0}</span>
            <button class="iconbtn" data-act="waterPlus" aria-label="Add a glass">+</button>
          </div></div>
      </div>
      ${scaleField('mood', 'Mood', L.mood, 'low', 'great')}
      <button class="btn" data-act="catchUpDone">Done, back to today</button>
    </div>` : ''}

    <div class="quickbar" id="quickbar">${quickBarHTML(plan, L)}</div>

    <div class="card">
      <div class="rings" id="rings">${ringsHTML(plan, L)}</div>
    </div>

    <div class="card">
      <h2>Weekly habit</h2>
      <p style="margin:0 0 10px">${esc(plan.habit)}</p>
      <button class="chip ${L.habit ? 'on' : ''}" data-act="habit" aria-pressed="${!!L.habit}">${L.habit ? '&#10003; Done today' : 'Mark as done'}</button>
    </div>

    <div class="card">
      <h2>Water</h2>
      <div class="counter">
        <button class="iconbtn" data-act="waterMinus" aria-label="Remove a glass">&minus;</button>
        <span class="val">${L.water || 0}</span>
        <button class="iconbtn" data-act="waterPlus" aria-label="Add a glass">+</button>
        <span class="muted">of ${plan.waterGlasses} glasses (${fmtWater((L.water || 0) * GLASS_ML, units)})</span>
      </div>
    </div>

    <div class="card">
      <div class="row between"><h2 style="margin:0">Meals</h2>
        ${veg === null ? '' : `<span class="pill ${veg ? 'veg' : 'nonveg'}">${veg ? 'Veg day' : 'Non-veg day'}</span>`}</div>
      <p class="muted small">Type what you ate and the app estimates the calories (about &plusmn;20%). <b><span id="kcalTotal">${kcalTotal.toLocaleString()}</span> of ${plan.calories.toLocaleString()} kcal</b> so far.</p>
      ${mealSlots(p, L).map(([id, lbl], i) => `
        <div class="meal" id="meal-${id}">
          <h3>${esc(lbl)}</h3>
          <textarea class="food" rows="2" data-food="${id}" placeholder="${esc(MEAL_EXAMPLES[i] || MEAL_EXAMPLES[0])}" aria-label="What you ate for ${esc(lbl)}" autocomplete="off">${esc(food[id] || '')}</textarea>
          <div class="estimate" id="est-${id}">${estimateHTML(id, food[id], kcalSrc[id])}</div>
          <div class="row">
            <div class="chips">
              ${[['good', 'Healthy'], ['ok', 'Okay'], ['heavy', 'Heavy']].map(([v, l]) =>
                `<button class="chip ${v} ${meals[id] === v ? 'on' : ''}" data-meal="${id}" data-val="${v}" aria-pressed="${meals[id] === v}">${l}</button>`).join('')}
            </div>
            <input class="kcal" type="number" inputmode="numeric" min="0" max="5000" step="10" data-kcal="${id}" value="${kcal[id] ?? ''}" placeholder="kcal" aria-label="${esc(lbl)} calories"><span class="muted small">kcal</span>
          </div>
        </div>`).join('')}
      <label class="field"><span>Food note (optional)</span>
        <input type="text" data-log="mealNote" value="${esc(L.mealNote || '')}" placeholder="e.g. skipped breakfast, big lunch out"></label>
    </div>

    <div class="card">
      <h2>Activity</h2>
      ${actRows.map((a, i) => `
      <div class="actrow">
        <label class="field"><span>Type</span>
          <select data-acttype>
            <option value="">None</option>
            ${OPT.exerciseTypes.concat([['other', 'Other']]).map(([v, l]) =>
              `<option value="${v}" ${a.type === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select></label>
        <label class="field"><span>Minutes</span>
          <input type="number" inputmode="numeric" min="0" max="600" data-actmin value="${a.min ?? ''}"></label>
        ${actRows.length > 1 ? `<button class="iconbtn" data-act="actRemove" data-i="${i}" aria-label="Remove ${esc(actText(a))}">&times;</button>` : ''}
      </div>`).join('')}
      <button class="chip" data-act="actAdd" style="margin-bottom:12px">+ Add another activity</button>
      <label class="field"><span>Steps (optional, target ${plan.steps.toLocaleString()})</span>
        <input type="number" inputmode="numeric" min="0" max="100000" data-log="steps" value="${L.steps ?? ''}"></label>
    </div>

    <div class="card">
      <h2>Sleep (last night)</h2>
      <div class="grid2">
        <label class="field"><span>Hours slept</span>
          <input type="number" inputmode="decimal" step="0.25" min="0" max="24" data-log="sleepHours" value="${L.sleepHours ?? ''}"></label>
        <div></div>
      </div>
      ${scaleField('sleepQuality', 'Sleep quality', L.sleepQuality, 'poor', 'great')}
    </div>

    <div class="card">
      <h2>Mind and mood</h2>
      ${scaleField('mood', 'Mood', L.mood, 'low', 'great')}
      ${scaleField('energy', 'Energy', L.energy, 'drained', 'full')}
      ${scaleField('stressLevel', 'Stress', L.stressLevel, 'calm', 'very stressed')}
      <div class="field"><span>Mindful minutes (meditation, prayer, breathing, quiet walk). Target ${plan.mindfulMin}</span>
        <div class="counter">
          <button class="iconbtn" data-act="mindMinus" aria-label="Remove 5 minutes">&minus;</button>
          <span class="val">${L.mindfulMin || 0}</span>
          <button class="iconbtn" data-act="mindPlus" aria-label="Add 5 minutes">+</button>
          <span class="muted">minutes</span>
        </div></div>
      <div class="field"><span>Did you connect with someone today?</span>
        <div class="chips" role="group" aria-label="Did you connect with someone today?">
          <button class="chip ${L.connected === true ? 'on' : ''}" data-connected="yes" aria-pressed="${L.connected === true}">${L.connected === true ? '&#10003; ' : ''}Yes</button>
          <button class="chip ${L.connected === false ? 'on' : ''}" data-connected="no" aria-pressed="${L.connected === false}">Not yet</button>
        </div>
        <p class="muted small hint">A call, text, video chat or visit with a friend or family member counts.</p></div>
      <label class="field"><span>One good thing about today</span>
        <input type="text" data-log="goodThing" value="${esc(L.goodThing || '')}" placeholder="Big or small"></label>
    </div>

    <div class="card">
      <h2>Weight (optional)</h2>
      <p class="muted small">2 to 3 times a week is plenty, ideally in the morning.</p>
      <input type="number" inputmode="decimal" step="0.1" data-log="weight" value="${L.weightKg != null ? (units === 'us' ? Math.round(L.weightKg / KG_PER_LB * 10) / 10 : round1(L.weightKg)) : ''}" placeholder="${units === 'us' ? 'lb' : 'kg'}" aria-label="Weight">
    </div>

    <div class="card">
      <h2>Notes</h2>
      <textarea data-log="notes" placeholder="Anything worth remembering about today">${esc(L.notes || '')}</textarea>
    </div>
    <p class="muted small" style="text-align:center">Entries save automatically.</p>`;
}

let actBlank = null; // the day that has an empty extra activity row open
function readActRows() {
  return [...document.querySelectorAll('.actrow')].map(r => {
    const min = $('[data-actmin]', r).value;
    return { type: $('[data-acttype]', r).value, min: min === '' || !inLimits('activityMin', Number(min)) ? null : Number(min) };
  });
}

function onTodayChange(e) {
  const t = e.target;
  const id = t.dataset.log;
  const k = viewDate;
  syncLogs();
  const limit = 'actmin' in t.dataset ? 'activityMin' : t.dataset.kcal ? 'kcal' : id === 'weight' ? 'weightKg' : LIMITS[id] ? id : '';
  const num = limit === 'weightKg' && profile.units === 'us' ? Number(t.value) * KG_PER_LB : Number(t.value);
  const bad = !!limit && ((t.validity && t.validity.badInput) || (t.value !== '' && !inLimits(limit, num)));
  // Typing already saved it. Re-drawing the quick-add bar on blur would swallow the tap that caused the blur.
  if (e.type === 'change' && t.tagName !== 'SELECT') {
    if (bad) { t.setAttribute('aria-invalid', 'true'); toast(limitMsg(limit)); }
    else if (t.dataset.kcal && t.value === '') t.value = (getLog(k).kcal || {})[t.dataset.kcal] ?? '';
    return;
  }
  if (!bad) t.removeAttribute('aria-invalid');
  if ('acttype' in t.dataset || 'actmin' in t.dataset) {
    const rows = readActRows(), last = rows[rows.length - 1];
    if (last.type || last.min) actBlank = null;
    setLog(k, actsPatch(rows));
    refreshSummary();
    return;
  }
  if (!id && !t.dataset.kcal && !t.dataset.food) return;
  const v = bad ? '' : t.value;
  if (t.dataset.food) {
    const slot = t.dataset.food;
    const f = Object.assign({}, getLog(k).food || {});
    if (v.trim()) f[slot] = v; else delete f[slot];
    setLog(k, { food: Object.keys(f).length ? f : '' });
    applyEstimate(k, slot);
    return;
  }
  if (t.dataset.kcal) {
    const slot = t.dataset.kcal;
    const L = getLog(k);
    const kc = Object.assign({}, L.kcal || {});
    const src = Object.assign({}, L.kcalSrc || {});
    if (v === '') { delete kc[slot]; delete src[slot]; } else { kc[slot] = Number(v); src[slot] = 'manual'; }
    setLog(k, { kcal: Object.keys(kc).length ? kc : '', kcalSrc: Object.keys(src).length ? src : '' });
    if (v === '') applyEstimate(k, slot); // back to the app's own estimate
    else { const est = $(`#est-${slot}`); if (est) est.innerHTML = estimateHTML(slot, (getLog(k).food || {})[slot], src[slot]); refreshSummary(); }
    return;
  }
  if (!id) return;
  if (id === 'weight') {
    setLog(k, { weightKg: v === '' ? '' : num });
  } else if (['steps', 'sleepHours', 'sleepQuality', 'mood', 'energy', 'stressLevel'].includes(id)) {
    setLog(k, { [id]: v === '' ? '' : Number(v) });
  } else {
    setLog(k, { [id]: v });
  }
  refreshSummary();
}

function onTodayClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  syncLogs();
  // Past midnight with the page still showing the old day: adding water means today; anything else needs a fresh look.
  if (rollDay() && !['waterPlus', 'mindPlus', 'voice'].includes(b.dataset.act)) {
    redraw(renderToday);
    toast("It's a new day, so this page now shows today.");
    return;
  }
  const k = viewDate, L = getLog(k);
  if (b.dataset.addfood) {
    const slot = b.dataset.slot;
    addCustomFood(b.dataset.addfood);
    if (e.detail === 0 && !document.contains(b)) $(`[data-food="${slot}"]`).focus();
    return;
  }
  if (b.dataset.act === 'backupNow') { saveBackup(); return; }
  if (b.dataset.act === 'voice') { openVoice(); return; }
  if (b.dataset.act === 'seeWeek') { insightWeek = null; showTab('progress'); return; }
  if (b.dataset.act === 'skipWeek') { markWeekSeen(); redraw(renderToday); return; }
  if (b.dataset.act === 'catchUp') { catchUp = true; viewDate = addDays(todayKey(), -1); renderToday(); window.scrollTo(0, 0); return; }
  if (b.dataset.act === 'skipCatchUp') { meta.skipCatchUp = addDays(todayKey(), -1); saveMeta(); redraw(renderToday); return; }
  if (b.dataset.act === 'catchUpDone') {
    catchUp = false; viewDate = todayKey(); renderToday(); window.scrollTo(0, 0);
    toast(hasEntry(addDays(todayKey(), -1)) ? 'Yesterday saved' : 'Nothing entered for yesterday');
    return;
  }
  if (b.dataset.act === 'quickMeal') {
    const slots = mealSlots(profile, L).map(s => s[0]);
    const next = slots.find(s => !(L.food || {})[s] && !(L.kcal || {})[s]) || slots[slots.length - 1];
    const box = $(`[data-food="${next}"]`);
    if (box) { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); box.focus({ preventScroll: true }); }
    return;
  }
  if (b.dataset.scale) {
    const n = Number(b.dataset.val);
    setLog(k, { [b.dataset.scale]: L[b.dataset.scale] === n ? '' : n });
  } else if (b.dataset.connected) {
    // true = yes, false = not yet; tapping the picked one again clears it
    const v = b.dataset.connected === 'yes';
    setLog(k, { connected: L.connected === v ? '' : v });
  } else if (b.dataset.meal) {
    const meals = Object.assign({}, L.meals || {});
    if (meals[b.dataset.meal] === b.dataset.val) delete meals[b.dataset.meal];
    else meals[b.dataset.meal] = b.dataset.val;
    setLog(k, { meals });
  } else {
    switch (b.dataset.act) {
      case 'prevDay': viewDate = addDays(k, -1); break;
      case 'nextDay': if (k < todayKey()) viewDate = addDays(k, 1); break;
      case 'waterPlus': setLog(k, { water: Math.min(LIMITS.water[1], (L.water || 0) + 1) }); break;
      case 'waterMinus': setLog(k, { water: Math.max(0, (L.water || 0) - 1) || '' }); break;
      case 'actAdd': actBlank = k; break;
      case 'actRemove': {
        const rows = readActRows(), i = Number(b.dataset.i);
        if (i === rows.length - 1) actBlank = null;
        rows.splice(i, 1);
        setLog(k, actsPatch(rows));
        break;
      }
      case 'habit': setLog(k, { habit: L.habit ? '' : true }); break;
      case 'mindPlus': setLog(k, { mindfulMin: Math.min(LIMITS.mindfulMin[1], (L.mindfulMin || 0) + 5) }); break;
      case 'mindMinus': setLog(k, { mindfulMin: Math.max(0, (L.mindfulMin || 0) - 5) || '' }); break;
      default: return;
    }
  }
  redraw(renderToday);
}

// ---------- Voice: tell the app about your day ----------
// Same approach as Kids Planner and Daily Voice: the phone's own speech recognition writes the words,
// voice-parse.js reads them with simple rules on this device, and nothing is saved until you check it.
const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 1 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.5a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.59a6 6 0 0 0 5-5.91Z"/></svg>';
const VOICE_EXAMPLE = 'I slept 7 hours. For breakfast I had 2 idlis with sambar, lunch was rice and dal. I walked 30 minutes, drank 8 glasses of water and felt good.';
// Things you do in bits through the day: what you say can add to the log or set a new total.
const ADDABLE = ['water', 'mindfulMin'];
let rec = null, recOn = false, recErr = false, voiceDraft = null;

const VFIELDS = [
  ['sleepHours', 'Hours slept', 'num', { step: 0.25, min: 0, max: 24 }],
  ['sleepQuality', 'Sleep quality', 'scale', ['poor', 'great']],
  ['water', 'Glasses of water', 'num', { step: 1, min: 0, max: 40 }],
  ['steps', 'Steps', 'num', { step: 100, min: 0, max: 100000 }],
  ['mindfulMin', 'Mindful minutes', 'num', { step: 5, min: 0, max: 600 }],
  ['mood', 'Mood', 'scale', ['low', 'great']],
  ['energy', 'Energy', 'scale', ['drained', 'full']],
  ['stressLevel', 'Stress', 'scale', ['calm', 'very stressed']],
  ['connected', 'Connected with someone', 'yesno'],
  ['weightKg', 'Weight', 'weight'],
  ['goodThing', 'One good thing', 'text'],
  ['mealNote', 'Food note', 'text']
];

function voiceCardHTML() {
  return `<div class="card voicecard">
      <div><h2>Tell me about your day</h2>
        <p class="muted small">Tap and talk: what you ate, how long you slept, water, exercise, how you feel. You check everything before it's saved.</p></div>
      <button class="btn" data-act="voice">${MIC} Say it</button>
    </div>`;
}

function openVoice() {
  closeVoice();
  const d = document.createElement('div');
  d.className = 'modal';
  d.id = 'voiceDlg';
  d.setAttribute('role', 'dialog');
  d.setAttribute('aria-modal', 'true');
  d.setAttribute('aria-labelledby', 'vtitle');
  d.innerHTML = '<div class="sheet" id="vsheet"></div>';
  document.body.appendChild(d);
  document.body.classList.add('modal-open');
  behindVoice().forEach(el => { el.inert = true; });
  d.addEventListener('click', onVoiceClick);
  d.addEventListener('input', onVoiceInput);
  d.addEventListener('change', onVoiceInput);
  voiceListenView('');
  startRec();
}

// Everything behind the voice window: out of reach for the keyboard and screen readers while it is open.
const behindVoice = () => ['.topbar', '#app', '#tabbar'].map(s => $(s));
const focusVoiceTitle = () => $('#vtitle').focus({ preventScroll: true }); // not the text box: that would pop up the phone keyboard

function closeVoice() {
  stopRec(true);
  const d = $('#voiceDlg');
  document.body.classList.remove('modal-open');
  behindVoice().forEach(el => { el.inert = false; });
  if (d) {
    d.remove();
    const b = $('[data-act="voice"]');
    if (b) b.focus({ preventScroll: true });
  }
  voiceDraft = null;
}

function voiceListenView(text) {
  $('#vsheet').innerHTML = `
    <h2 id="vtitle" tabindex="-1">Tell me about your day</h2>
    <p class="muted small">For example: &ldquo;${esc(VOICE_EXAMPLE)}&rdquo;</p>
    <div class="vstat" id="vstat" role="status" aria-live="polite"></div>
    <textarea id="vtext" class="vtext" rows="5" aria-label="What you said" placeholder="Your words show up here. You can also type, or tap the mic on your keyboard.">${esc(text)}</textarea>
    <div class="row wrap">
      <button class="btn secondary" id="vbtn" data-act="vlisten">${MIC} Listen</button>
      <button class="btn" data-act="vread">Next: check it</button>
      <button class="btn secondary" data-act="vclose">Cancel</button>
    </div>`;
  setVoiceUI();
  focusVoiceTitle();
}

function vStatus(t, warn) {
  const s = $('#vstat');
  if (s) { s.textContent = t; s.classList.toggle('warn', !!warn); }
}
function setVoiceUI() {
  const b = $('#vbtn');
  if (!b) return;
  b.dataset.act = recOn ? 'vstop' : 'vlisten';
  b.innerHTML = recOn ? '<span class="recdot"></span> Stop' : `${MIC} ${($('#vtext') || {}).value ? 'Listen again' : 'Listen'}`;
  b.classList.toggle('live', recOn);
}

function startRec() {
  const ta = $('#vtext');
  if (!ta) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { vStatus('Voice is not built into this browser. Tap the box, then tap the mic on your keyboard and talk.', true); ta.focus(); return; }
  stopRec(true);
  const r = new SR();
  rec = r; recErr = false;
  r.lang = navigator.language || 'en-US';
  r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
  const before = ta.value.trim();
  r.onresult = (ev) => {
    const parts = [];
    for (let i = 0; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript.trim();
      if (!t) continue;
      // Safari can repeat the words so far in each new result: keep the longer one.
      const last = parts[parts.length - 1];
      if (last && t.toLowerCase().startsWith(last.toLowerCase())) parts[parts.length - 1] = t; else parts.push(t);
    }
    if (rec === r) ta.value = (before ? before + ' ' : '') + parts.join(' ');
  };
  r.onerror = (ev) => {
    if (rec !== r) return;
    recErr = true;
    const c = ev.error;
    vStatus(c === 'not-allowed' || c === 'service-not-allowed'
      ? 'The microphone is blocked for this app. Tap the box and use the mic on your keyboard instead, or allow the microphone in your browser settings.'
      : c === 'no-speech' ? 'I didn\'t hear anything. Tap Listen again.'
        : c === 'aborted' ? '' : `Voice stopped (${c}). Tap Listen again, or type.`, c !== 'aborted');
  };
  r.onend = () => {
    if (rec !== r) return;
    rec = null; recOn = false; setVoiceUI();
    if (recErr) return;
    const v = ta.value.trim();
    if (v && v !== before) readVoice();
    else if (!v) vStatus('I didn\'t hear anything. Tap Listen again.', true);
    else vStatus('');
  };
  try {
    r.start(); recOn = true;
    vStatus('Listening… talk about your day. Tap Stop when you\'re done.');
    setVoiceUI();
  } catch (e) {
    rec = null; recOn = false;
    vStatus('Voice could not start. Tap the box and use the mic on your keyboard.', true);
    ta.focus();
  }
}

// stop() lets the last words arrive (then onend shows the check screen); abort() throws them away.
function stopRec(abort) {
  if (!rec) return;
  const r = rec;
  if (abort) { rec = null; recOn = false; }
  try { abort ? r.abort() : r.stop(); } catch (e) { /* already stopped */ }
}

function readVoice() {
  const ta = $('#vtext');
  const txt = ta ? ta.value.trim() : '';
  if (!txt) { vStatus('Say or type something first.', true); return; }
  stopRec(true);
  const r = HLVoice.parse(txt, { isFood: (t) => estimateMeal(t, customFoods).items.length > 0, units: profile.units });
  const t = todayKey();
  const day = r.yesterday && viewDate === t ? addDays(t, -1) : viewDate;
  const slotIds = mealSlots(profile).map(s => s[0]);
  const existing = getLog(day).food || {};
  const food = {};
  const fields = Object.assign({}, r.fields);
  const notes = [];
  r.meals.forEach(m => {
    const slot = HLVoice.slotFor(m.meal, slotIds, Object.assign({}, existing, food));
    if (slot) food[slot] = food[slot] ? food[slot] + ', ' + m.text : m.text;
    else notes.push((m.meal ? m.meal[0].toUpperCase() + m.meal.slice(1) + ': ' : '') + m.text);
  });
  if (notes.length) fields.mealNote = [fields.mealNote].concat(notes).filter(Boolean).join('; ');
  if (fields.weightKg != null && profile.units === 'us') fields.weightKg = Math.round(fields.weightKg / KG_PER_LB * 10) / 10;
  voiceDraft = { heard: txt, day, fields, food, acts: r.activities, adds: r.adds, mode: {}, unused: r.unused, use: {}, keepNotes: true, yesterday: r.yesterday };
  voiceDefaults();
  Object.keys(fields).forEach(k => { voiceDraft.use[k] = true; });
  Object.keys(food).forEach(s => { voiceDraft.use['food.' + s] = true; });
  voiceReviewView();
}

// What starts out as "add" or ticked depends on what the chosen day already holds.
function voiceDefaults() {
  const d = voiceDraft, L = getLog(d.day), logged = getActs(L);
  ADDABLE.forEach(k => {
    if (!(k in d.fields)) return;
    // A day's total can't go down, so a smaller number must be on top of what is there.
    d.mode[k] = L[k] && (d.adds[k] || d.fields[k] < L[k]) ? 'add' : 'set';
  });
  d.acts.forEach((a, i) => {
    a.already = !a.more && logged.some(x => x.type === a.type && (a.min == null || x.min === a.min));
    d.use['act.' + i] = !a.already;
  });
}

function nowText(key, L) {
  const v = L[key];
  if (v == null || v === '') return '';
  if (key === 'connected') return v ? 'Yes' : 'Not yet';
  if (key === 'weightKg') return profile.units === 'us' ? round1(v / KG_PER_LB) + ' lb' : round1(v) + ' kg';
  return String(v);
}

function voiceInput(key, kind, opts, v) {
  const val = v == null ? '' : v;
  const name = esc(VFIELDS.find(f => f[0] === key)[1]);
  if (kind === 'num') return `<input type="number" inputmode="decimal" data-vf="${key}" aria-label="${name}" value="${esc(val)}" step="${opts.step}" min="${opts.min}" max="${opts.max}">`;
  if (kind === 'weight') return `<input type="number" inputmode="decimal" step="0.1" data-vf="${key}" aria-label="${name}" value="${esc(val)}" placeholder="${profile.units === 'us' ? 'lb' : 'kg'}">`;
  if (kind === 'text') return `<input type="text" data-vf="${key}" aria-label="${name}" value="${esc(val)}">`;
  if (kind === 'scale') return `<select data-vf="${key}" aria-label="${name}">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${val === n ? 'selected' : ''}>${n}${n === 1 ? ' ' + opts[0] : n === 5 ? ' ' + opts[1] : ''}</option>`).join('')}</select>`;
  if (kind === 'yesno') return `<select data-vf="${key}" aria-label="${name}"><option value="yes" ${val === true ? 'selected' : ''}>Yes</option><option value="no" ${val === false ? 'selected' : ''}>Not yet</option></select>`;
  return '';
}

const voiceEstText = (est) => est.tooHigh ? esc(TOO_HIGH_MSG(est.total))
  : est.total ? `&asymp; ${est.total.toLocaleString()} kcal` : 'No calorie estimate yet. You can add it on Today.';

function voiceReviewView() {
  const d = voiceDraft, L = getLog(d.day), t = todayKey();
  const slots = mealSlots(profile);
  const days = [viewDate, addDays(viewDate, -1)];
  if (!days.includes(d.day)) days.unshift(d.day);
  const rows = [];
  slots.forEach(([s, lbl]) => {
    if (!(s in d.food)) return;
    const key = 'food.' + s, cur = (L.food || {})[s];
    const est = estimateMeal(d.food[s], customFoods);
    rows.push(`<div class="vrow">
        <label class="vuse"><input type="checkbox" data-vuse="${key}" ${d.use[key] ? 'checked' : ''}> ${esc(lbl)}</label>
        <textarea rows="2" data-vf="${key}" aria-label="${esc(lbl)}">${esc(d.food[s])}</textarea>
        <div class="muted small" id="vest-${s}">${voiceEstText(est)}${cur ? ` &middot; adds to &ldquo;${esc(cur)}&rdquo;` : ''}</div>
      </div>`);
  });
  const logged = getActs(L);
  d.acts.forEach((a, i) => {
    const key = 'act.' + i;
    const hints = [];
    if (a.distance) hints.push(`Minutes estimated from ${esc(a.distance)}`);
    if (a.already) hints.push('Already logged. Tick it if this was another one');
    else if (logged.length) hints.push(`Adds to ${esc(logged.map(actText).join(', '))}`);
    rows.push(`<div class="vrow">
        <label class="vuse"><input type="checkbox" data-vuse="${key}" ${d.use[key] ? 'checked' : ''}> Activity</label>
        <div class="grid2">
          <select data-va="${i}" data-k="type" aria-label="Activity type">${OPT.exerciseTypes.concat([['other', 'Other']]).map(([o, l]) => `<option value="${o}" ${a.type === o ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <input type="number" inputmode="numeric" min="0" max="600" step="5" data-va="${i}" data-k="min" value="${a.min ?? ''}" placeholder="minutes" aria-label="Activity minutes">
        </div>
        ${hints.length ? `<div class="muted small">${hints.join('. ')}</div>` : ''}
      </div>`);
  });
  VFIELDS.forEach(([key, lbl, kind, opts]) => {
    if (!(key in d.fields)) return;
    const now = key === 'mealNote' ? '' : nowText(key, L);
    const shown = d.fields[key];
    if (ADDABLE.includes(key) && L[key]) {
      rows.push(`<div class="vrow">
        <label class="vuse"><input type="checkbox" data-vuse="${key}" ${d.use[key] ? 'checked' : ''}> ${esc(lbl)}</label>
        <div class="grid2">
          ${voiceInput(key, kind, opts, shown)}
          <select data-vmode="${key}" aria-label="${esc(lbl)}: add or set the total">
            <option value="add" ${d.mode[key] === 'add' ? 'selected' : ''}>Add to ${L[key]}</option>
            <option value="set" ${d.mode[key] === 'set' ? 'selected' : ''}>New total</option>
          </select>
        </div></div>`);
      return;
    }
    const replaces = now && nowText(key, Object.assign({}, L, { [key]: key === 'weightKg' && profile.units === 'us' ? shown * KG_PER_LB : shown })) !== now
      ? `<div class="muted small">Replaces ${esc(now)}</div>` : '';
    const adds = key === 'mealNote' && L.mealNote ? `<div class="muted small">Adds to &ldquo;${esc(L.mealNote)}&rdquo;</div>` : '';
    rows.push(`<div class="vrow ${kind === 'text' ? '' : 'inline'}">
        <div><label class="vuse"><input type="checkbox" data-vuse="${key}" ${d.use[key] ? 'checked' : ''}> ${esc(lbl)}${key === 'weightKg' ? ` (${profile.units === 'us' ? 'lb' : 'kg'})` : ''}</label>${kind === 'text' ? '' : replaces}</div>
        ${voiceInput(key, kind, opts, shown)}
        ${kind === 'text' ? replaces + adds : ''}
      </div>`);
  });
  $('#vsheet').innerHTML = `
    <h2 id="vtitle" tabindex="-1">Check and save</h2>
    <p class="muted small heard">Heard: &ldquo;${esc(d.heard)}&rdquo;</p>
    <label class="field"><span>Save to</span>
      <select id="vday">${days.map(k => `<option value="${k}" ${k === d.day ? 'selected' : ''}>${esc(prettyDate(k))}${k >= addDays(t, -1) ? ', ' + esc(parseKey(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })) : ''}</option>`).join('')}</select></label>
    ${d.yesterday && d.day !== viewDate ? '<p class="muted small">You said &ldquo;yesterday&rdquo;, so this goes to yesterday. Change it above if that\'s wrong.</p>' : ''}
    ${rows.length ? `<p class="muted small">Untick anything that's wrong, or fix it here.</p>${rows.join('')}`
      : `<div class="banner warn">I couldn't pick out meals, sleep, water or exercise in that. Try something like &ldquo;${esc(VOICE_EXAMPLE)}&rdquo;</div>`}
    ${d.unused.length && rows.length ? `<p class="muted small">Not used: ${d.unused.map(u => `&ldquo;${esc(u)}&rdquo;`).join(', ')}</p>` : ''}
    <label class="vuse keep"><input type="checkbox" id="vkeep" ${d.keepNotes ? 'checked' : ''}> Also keep what I said in Notes</label>
    <div class="row wrap">
      <button class="btn" data-act="vsave">Save to log</button>
      <button class="btn secondary" data-act="vback">Back: add more</button>
      <button class="btn secondary" data-act="vclose">Cancel</button>
    </div>`;
  if (document.activeElement === document.body) focusVoiceTitle();
}

// Read the check screen back into the draft.
function collectVoice() {
  const d = voiceDraft;
  if (!d) return;
  document.querySelectorAll('#vsheet [data-vuse]').forEach(c => { d.use[c.dataset.vuse] = c.checked; });
  document.querySelectorAll('#vsheet [data-vf]').forEach(el => {
    const key = el.dataset.vf;
    if (key.startsWith('food.')) { d.food[key.slice(5)] = el.value; return; }
    const kind = (VFIELDS.find(f => f[0] === key) || [])[2];
    let v = el.value;
    if (kind === 'yesno') v = v === 'yes';
    else if (kind === 'num' || kind === 'scale' || kind === 'weight') v = v === '' ? '' : Number(v);
    d.fields[key] = v;
  });
  document.querySelectorAll('#vsheet [data-va]').forEach(el => {
    d.acts[Number(el.dataset.va)][el.dataset.k] = el.dataset.k === 'min' ? (el.value === '' ? null : Number(el.value)) : el.value;
  });
  document.querySelectorAll('#vsheet [data-vmode]').forEach(el => { d.mode[el.dataset.vmode] = el.value; });
  const keep = $('#vkeep');
  if (keep) d.keepNotes = keep.checked;
  const day = $('#vday');
  if (day) d.day = day.value;
}

// Is this already one of the entries? ("rice" is not already in "fried rice")
const listHas = (list, item, sep) => (sep + list.trim() + sep).includes(sep + item + sep);

function saveVoice() {
  collectVoice();
  syncLogs();
  const d = voiceDraft, k = d.day, L = getLog(k);
  // Same limits as typing on Today.
  const tooFar = (sel, id, n) => {
    const el = $(sel, $('#vsheet'));
    if (!(el && el.validity && el.validity.badInput) && (n === '' || n == null || inLimits(id, n))) return false;
    if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); }
    toast(limitMsg(id));
    return true;
  };
  for (const [key, v] of Object.entries(d.fields)) {
    if (!d.use[key] || !LIMITS[key]) continue;
    const n = v === '' ? '' : key === 'weightKg' && profile.units === 'us' ? v * KG_PER_LB : ADDABLE.includes(key) && d.mode[key] === 'add' ? (L[key] || 0) + v : v;
    if (tooFar(`[data-vf="${key}"]`, key, n)) return;
  }
  for (let i = 0; i < d.acts.length; i++) {
    if (d.use['act.' + i] && tooFar(`[data-va="${i}"][data-k="min"]`, 'activityMin', d.acts[i].min)) return;
  }
  const patch = {};
  let count = 0;
  Object.entries(d.fields).forEach(([key, v]) => {
    if (!d.use[key] || v === '' || v == null) return;
    count++;
    if (key === 'weightKg') patch.weightKg = profile.units === 'us' ? v * KG_PER_LB : v;
    else if (key === 'mealNote') patch.mealNote = !L.mealNote ? v : listHas(L.mealNote, v, '; ') ? L.mealNote : L.mealNote + '; ' + v;
    else if (key === 'goodThing') patch.goodThing = String(v).trim();
    else if (ADDABLE.includes(key) && d.mode[key] === 'add') patch[key] = (L[key] || 0) + v;
    else patch[key] = v;
  });
  const newActs = d.acts.filter((a, i) => d.use['act.' + i]).map(a => ({ type: a.type, min: a.min }));
  if (newActs.length) { count += newActs.length; Object.assign(patch, actsPatch(getActs(L).concat(newActs))); }
  const food = Object.assign({}, L.food || {});
  const slotsUsed = [];
  Object.entries(d.food).forEach(([s, text]) => {
    text = String(text || '').trim();
    if (!d.use['food.' + s] || !text) return;
    count++;
    food[s] = food[s] && food[s].trim() ? (listHas(food[s], text, ', ') ? food[s] : food[s].trim() + ', ' + text) : text;
    slotsUsed.push(s);
  });
  if (slotsUsed.length) patch.food = food;
  if (d.keepNotes) patch.notes = L.notes ? L.notes + '\n' + d.heard : d.heard;
  if (!count && !d.keepNotes) { toast('Nothing ticked to save'); return; }
  setLog(k, patch);
  viewDate = k;
  slotsUsed.forEach(s => applyEstimate(k, s));
  closeVoice();
  if (currentTab === 'today') redraw(renderToday); else showTab('today');
  window.scrollTo(0, 0);
  toast(count ? `Saved ${count} ${count === 1 ? 'item' : 'items'} from what you said` : 'Saved your words in Notes');
}

function onVoiceClick(e) {
  if (e.target.id === 'voiceDlg') { closeVoice(); return; }
  const b = e.target.closest('button');
  if (!b) return;
  switch (b.dataset.act) {
    case 'vlisten': startRec(); break;
    case 'vstop': stopRec(false); break;
    case 'vread': readVoice(); break;
    case 'vback': collectVoice(); { const txt = voiceDraft.heard; voiceDraft = null; voiceListenView(txt); startRec(); } break;
    case 'vsave': saveVoice(); break;
    case 'vclose': closeVoice(); break;
  }
}

function onVoiceInput(e) {
  const el = e.target;
  if (el.id === 'vday' && e.type === 'change') { collectVoice(); voiceDefaults(); voiceReviewView(); return; }
  if (el.id === 'vtext') { setVoiceUI(); return; }
  if (e.type === 'input') el.removeAttribute('aria-invalid');
  const key = el.dataset && el.dataset.vf;
  if (key && key.startsWith('food.')) {
    const s = key.slice(5), box = $('#vest-' + s);
    const est = estimateMeal(el.value, customFoods);
    if (box) box.innerHTML = voiceEstText(est);
  }
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#voiceDlg')) closeVoice(); });

// ---------- Progress ----------
function series(field, days, transform) {
  const end = todayKey();
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = addDays(end, -i);
    const L = logs[k];
    let v = L ? L[field] : undefined;
    if (v != null && transform) v = transform(v);
    out.push({ k, v: v == null || v === '' ? null : Number(v) });
  }
  return out;
}

function lineChart(data, opts) {
  const W = 340, H = 150, pl = 34, pr = 10, pt = 12, pb = 22;
  const pts = data.filter(d => d.v != null);
  if (pts.length === 0) {
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title)}: no data yet">
      <text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">No entries yet in this period</text></svg>`;
  }
  const vals = pts.map(d => d.v).concat(opts.target != null ? [opts.target] : []);
  let min = opts.min != null ? opts.min : Math.min(...vals);
  let max = opts.max != null ? opts.max : Math.max(...vals);
  if (max === min) { max += 1; min -= 1; }
  const pad = (max - min) * 0.1;
  if (opts.min == null) min -= pad;
  if (opts.max == null) max += pad;
  const x = (i) => pl + (i * (W - pl - pr)) / Math.max(1, data.length - 1);
  const y = (v) => pt + (H - pt - pb) * (1 - (v - min) / (max - min));

  // Path with gaps for missing days, unless opts.join (weight is only logged a few times a week)
  let path = '', pen = false;
  data.forEach((d, i) => {
    if (d.v == null) { if (!opts.join) pen = false; return; }
    path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.v).toFixed(1)} `;
    pen = true;
  });
  const dots = data.map((d, i) => d.v == null ? '' :
    `<circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(d.v).toFixed(1)}" r="${data.length > 14 ? 2 : 3}"><title>${esc(prettyDate(d.k))}: ${esc(opts.fmt ? opts.fmt(d.v) : d.v)}</title></circle>`).join('');
  const yTicks = [min, (min + max) / 2, max].map(v =>
    `<text class="tick" x="${pl - 4}" y="${y(v) + 3}" text-anchor="end">${esc(opts.tick ? opts.tick(v) : Math.round(v))}</text>`).join('');
  const xIdx = data.length <= 7 ? data.map((_, i) => i) : [0, Math.floor((data.length - 1) / 2), data.length - 1];
  const xTicks = xIdx.map(i => {
    const d = parseKey(data[i].k);
    const lbl = data.length <= 7 ? d.toLocaleDateString(undefined, { weekday: 'narrow' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `<text class="tick" x="${x(i)}" y="${H - 6}" text-anchor="${data.length > 7 && i === data.length - 1 ? 'end' : 'middle'}">${esc(lbl)}</text>`;
  }).join('');
  const target = opts.target != null ? `
    <line class="target" x1="${pl}" x2="${W - pr}" y1="${y(opts.target)}" y2="${y(opts.target)}"/>
    <text class="targetlbl" x="${W - pr}" y="${y(opts.target) - 4}" text-anchor="end">${esc(opts.targetLabel || 'target')}</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title)} chart">
    <line class="axis" x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}"/>
    ${yTicks}${xTicks}${target}
    <path class="line" d="${path}"/>${dots}</svg>`;
}

function streak(test) {
  let k = todayKey();
  if (!test(k)) k = addDays(k, -1);
  let n = 0;
  while (test(k)) { n++; k = addDays(k, -1); }
  return n;
}

function avg(arr) {
  const v = arr.filter(x => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// For things that add up through the day, today is unfinished: leave it out once there is another day to go by.
function avgFullDays(data) {
  const past = data.slice(0, -1).map(d => d.v);
  return past.some(v => v != null) ? avg(past) : avg(data.map(d => d.v));
}

// ---------- Your week (HL-11) ----------
let insightWeek = null; // first day of the week being shown; null = the latest finished one
const latestWeek = () => HLInsights.lastFullWeek(todayKey());
const firstLogKey = () => Object.keys(logs).filter(hasEntry).sort()[0];
function weekLabel(start) {
  const f = (k) => parseKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${f(start)} to ${f(addDays(start, 6))}`;
}
// On Today: a finished week that hasn't been looked at yet.
function weekReady() {
  const w = latestWeek();
  return meta.seenWeek !== w && HLInsights.weekInsights(logs, profile, computePlan(profile), w).enough;
}
function markWeekSeen() {
  if (meta.seenWeek === latestWeek()) return;
  meta.seenWeek = latestWeek();
  saveMeta();
}

function weekCardHTML(plan) {
  const last = latestWeek(), first = firstLogKey();
  if (!first || HLInsights.weekStart(first) > last) {
    const ready = parseKey(addDays(last, 14)).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    return `<div class="card week"><h2>Your week</h2>
      <p class="muted" style="margin:0">Your first weekly summary will be here on ${esc(ready)}. Log at least 3 days before then.</p></div>`;
  }
  const w = insightWeek && insightWeek <= last ? insightWeek : last;
  const r = HLInsights.weekInsights(logs, profile, plan, w);
  const note = (t) => `<span class="muted small basis">${esc(t)}</span>`;
  let body;
  if (!r.enough) {
    body = `<p class="muted">${r.logged ? `Only ${r.logged} day${r.logged === 1 ? '' : 's'} logged` : 'Nothing logged'} this week. A summary needs at least 3.</p>`;
  } else {
    body = `<p class="muted small">Based on ${r.logged} of 7 days logged.</p>
      ${r.support ? '<div class="banner warn">Your mood was low this week. Please be kind to yourself, and consider talking with someone you trust or your doctor. In the US you can call or text 988 any time.</div>' : ''}
      ${r.good.length ? `<h3>Going well</h3><ul class="insights">${r.good.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${r.look ? `<h3>Worth a look</h3><p>${esc(r.look.text)} <b>${esc(r.look.tip)}</b></p>` : ''}
      ${r.weight ? `<h3>Weight</h3><p>${esc(r.weight.text)} ${note(r.weight.basis)}</p>` : ''}
      <h3>Patterns in your data</h3>
      ${r.patterns.length ? `<ul class="insights">${r.patterns.map(p => `<li>${esc(p.text)} ${note(p.basis)}</li>`).join('')}</ul>
        <p class="muted small">From up to 12 weeks of entries. These go together, but one may not cause the other.</p>`
        : `<p class="muted">${r.testable ? 'Nothing stands out clearly yet. The app only shows a link when it is unlikely to be chance.'
          : 'Not enough days to compare yet. Logging sleep, mood, energy and activity most days helps the app find what goes together for you.'}</p>`}`;
  }
  return `<div class="card week">
      <div class="row between">
        <button class="iconbtn" data-week="${addDays(w, -7)}" aria-label="Week before" ${w <= HLInsights.weekStart(first) ? 'disabled' : ''}>&#8249;</button>
        <h2 style="margin:0;text-align:center">Your week<br><span class="muted small">${esc(weekLabel(w))}</span></h2>
        <button class="iconbtn" data-week="${addDays(w, 7)}" aria-label="Week after" ${w >= last ? 'disabled' : ''}>&#8250;</button>
      </div>
      ${body}
    </div>`;
}

function renderProgress() {
  $('#title').textContent = 'Progress';
  const p = profile, plan = computePlan(p), units = p.units, n = progressRange;
  const toLb = (kg) => units === 'us' ? kg / KG_PER_LB : kg;
  const weight = series('weightKg', n, toLb);
  const sleep = series('sleepHours', n);
  const mood = series('mood', n);
  const energy = series('energy', n);
  const water = series('water', n);
  const act = series('activityMin', n);
  const steps = series('steps', n);
  const stress = series('stressLevel', n);
  const mind = series('mindfulMin', n);
  const cal = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = addDays(todayKey(), -i), L = logs[k];
    const tot = L && L.kcal ? Object.values(L.kcal).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
    cal.push({ k, v: tot > 0 ? tot : null });
  }
  const mealScore = [];
  for (let i = n - 1; i >= 0; i--) {
    const L = logs[addDays(todayKey(), -i)];
    if (L && L.meals) {
      const vals = Object.values(L.meals).map(v => ({ good: 2, ok: 1, heavy: 0 })[v]);
      if (vals.length) mealScore.push(avg(vals) / 2 * 100);
    }
  }
  const logged = series('_', n).filter(d => hasEntry(d.k)).length;
  const activeDays = act.filter(d => d.v > 0).length;
  const w = weight.filter(d => d.v != null);
  const wChange = w.length >= 2 ? w[w.length - 1].v - w[0].v : null;
  const wUnit = units === 'us' ? 'lb' : 'kg';
  const fmt1 = (v) => v == null ? '-' : round1(v);
  markWeekSeen();

  app.innerHTML = `
    ${weekCardHTML(plan)}
    <div class="card">
      <div class="row between">
        <h2 style="margin:0">Last ${n} days</h2>
        <div class="chips">
          <button class="chip ${n === 7 ? 'on' : ''}" data-range="7" aria-pressed="${n === 7}">7 days</button>
          <button class="chip ${n === 30 ? 'on' : ''}" data-range="30" aria-pressed="${n === 30}">30 days</button>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="grid4">
        <div class="stat"><div class="v">${streak(hasEntry)}</div><div class="k">day logging streak</div></div>
        <div class="stat"><div class="v">${streak(k => !!(logs[k] && logs[k].habit))}</div><div class="k">day habit streak</div></div>
        <div class="stat"><div class="v">${logged}/${n}</div><div class="k">days logged</div></div>
        <div class="stat"><div class="v">${activeDays}</div><div class="k">active days (goal ${Math.round(plan.workoutDays * n / 7)})</div></div>
        <div class="stat"><div class="v">${fmt1(avgFullDays(water))}</div><div class="k">avg glasses of water (goal ${plan.waterGlasses})</div></div>
        <div class="stat"><div class="v">${fmt1(avg(sleep.map(d => d.v)))}</div><div class="k">avg hours of sleep</div></div>
        <div class="stat"><div class="v">${mealScore.length ? Math.round(avg(mealScore)) + '%' : '-'}</div><div class="k">healthy meal score</div></div>
        <div class="stat"><div class="v">${avgFullDays(cal) == null ? '-' : Math.round(avgFullDays(cal)).toLocaleString()}</div><div class="k">avg kcal on logged days (goal ${plan.calories.toLocaleString()})</div></div>
        <div class="stat"><div class="v">${fmt1(avgFullDays(mind))}</div><div class="k">avg mindful minutes (goal ${plan.mindfulMin})</div></div>
        <div class="stat"><div class="v">${fmt1(avg(stress.map(d => d.v)))}</div><div class="k">avg stress (1 to 5)</div></div>
        <div class="stat"><div class="v">${series('_', n).filter(d => logs[d.k] && logs[d.k].connected).length}</div><div class="k">days you connected with someone</div></div>
        <div class="stat"><div class="v">${wChange == null ? '-' : (wChange > 0 ? '+' : '') + round1(wChange) + ' ' + wUnit}</div><div class="k">weight change</div></div>
      </div>
      <p class="muted small" style="margin:10px 0 0">Water, calorie and mindful averages leave out today until it's over.</p>
    </div>
    <div class="card chart"><h2>Weight (${wUnit})</h2>
      ${lineChart(weight, { title: 'Weight', join: true, target: safeTargetKg(p) ? toLb(safeTargetKg(p)) : null, targetLabel: 'target', fmt: v => `${round1(v)} ${wUnit}`, tick: v => round1(v) })}</div>
    <div class="card chart"><h2>Sleep (hours)</h2>
      ${lineChart(sleep, { title: 'Sleep', target: 7, targetLabel: '7 h', min: 0, fmt: v => `${v} h` })}</div>
    <div class="card chart"><h2>Mood (1 to 5)</h2>
      ${lineChart(mood, { title: 'Mood', min: 1, max: 5 })}</div>
    <div class="card chart"><h2>Energy (1 to 5)</h2>
      ${lineChart(energy, { title: 'Energy', min: 1, max: 5 })}</div>
    <div class="card chart"><h2>Stress (1 to 5)</h2>
      ${lineChart(stress, { title: 'Stress', min: 1, max: 5 })}</div>
    <div class="card chart"><h2>Calories (kcal)</h2>
      ${lineChart(cal, { title: 'Calories', min: 0, target: plan.calories, targetLabel: `${plan.calories.toLocaleString()} kcal`, fmt: v => `${v} kcal` })}</div>
    <div class="card chart"><h2>Activity (minutes)</h2>
      ${lineChart(act, { title: 'Activity', min: 0, target: plan.sessionMin, targetLabel: `${plan.sessionMin} min`, fmt: v => `${v} min` })}</div>
    <div class="card chart"><h2>Steps</h2>
      ${lineChart(steps, { title: 'Steps', min: 0, target: plan.steps, targetLabel: plan.steps.toLocaleString(), fmt: v => `${v.toLocaleString()} steps`, tick: v => v >= 1000 ? round1(v / 1000) + 'k' : Math.round(v) })}</div>`;
}

// ---------- Plan ----------
function renderPlan() {
  $('#title').textContent = 'My plan';
  const p = profile, plan = computePlan(p), units = p.units;
  const kg = currentWeightKg(p);
  const bmi = kg / Math.pow(p.heightCm / 100, 2);
  const goalNames = (p.goals || []).map(g => (OPT.goals.find(o => o[0] === g) || [g, g])[1]).join(', ');
  const types = (p.exerciseTypes || []).map(t => (OPT.exerciseTypes.find(o => o[0] === t) || [t, t])[1]);
  app.innerHTML = `
    ${plan.needsSupport ? `<div class="banner warn">${esc(SUPPORT_MSG)}</div>` : ''}
    ${plan.minor ? '<div class="banner warn">You\'re under 18, so the app doesn\'t set weight-loss calories or a target weight. Growing bodies need enough food. These numbers are rough guides, so please talk with a parent and your doctor about what\'s right for you.</div>' : ''}
    ${plan.underweight ? '<div class="banner warn">Your weight is below the usual healthy range for your height, so your calories are set to at least maintain it, not lose. Please talk with your doctor before trying to lose weight.</div>' : ''}
    ${!plan.minor && p.targetKg && !safeTargetKg(p) ? `<div class="banner warn">Your target weight is below the usual healthy range for your height (about ${esc(fmtWeight(lowestHealthyKg(p.heightCm), units))} or more), so the app isn\'t using it. You can change it in Update my answers.</div>` : ''}
    ${plan.hasCondition ? '<div class="banner warn">You noted a health condition, so your pace is set to gentle. Please confirm these targets with your doctor.</div>' : ''}
    <div class="card">
      <h2>Your daily targets</h2>
      <p class="muted small">Week ${plan.week + 1} of your plan. Goals: ${esc(goalNames)}.</p>
      <ul class="plan-list">
        <li><b>${plan.calories.toLocaleString()} kcal a day</b><span class="muted">${esc(plan.calNote)} (maintenance is about ${plan.maintenance.toLocaleString()} kcal). Roughly ${Math.round(plan.calories * 0.25 / 10) * 10} breakfast, ${Math.round(plan.calories * 0.35 / 10) * 10} lunch, ${Math.round(plan.calories * 0.3 / 10) * 10} dinner, ${Math.round(plan.calories * 0.1 / 10) * 10} snacks.</span></li>
        <li><b>${plan.waterGlasses} glasses of water (${fmtWater(plan.waterMl, units)})</b><span class="muted">Add about 2 more glasses on workout days.</span></li>
        <li><b>${plan.workoutDays} workout days a week, ${plan.sessionMin} minutes each</b><span class="muted">${plan.weeklyMin} minutes a week. ${plan.weeklyMin < 150 ? 'Build up toward 150 minutes a week over time.' : 'That meets the 150 minutes a week guideline.'}${types.length ? ' Try: ' + esc(types.join(', ')) + '.' : ''}</span></li>
        <li><b>${plan.steps.toLocaleString()} steps a day</b><span class="muted">About 1,000 more than your typical day.</span></li>
        <li><b>${plan.mindfulMin} mindful minutes a day</b><span class="muted">Meditation, prayer, slow breathing or a quiet walk. Log them on the Today tab.</span></li>
        <li><b>7 to 9 hours of sleep</b><span class="muted">${plan.curSleep != null ? `You currently sleep about ${round1(plan.curSleep)} hours.` : ''} ${plan.bedtimeTarget != null ? `This week, aim to be in bed by ${minToTime(plan.bedtimeTarget)} (15 minutes earlier each week).` : 'Keep your current schedule steady, even on weekends.'}</span></li>
      </ul>
    </div>
    <div class="card" id="reminderCard">
      <h2>Daily reminder to log</h2>
      <p class="muted small">Add a repeating reminder to your phone's calendar so you get an alert even when the app is closed. Tapping the link in the event opens the app.</p>
      <label class="field"><span>Remind me at</span>
        <input type="time" id="reminderTime" value="${esc(p.reminderTime || DEFAULT_REMINDER)}"></label>
      <div class="row">
        <button class="btn" data-act="calIcs">Add to calendar</button>
        <button class="btn secondary" data-act="calGoogle">Google Calendar</button>
      </div>
      <p class="muted small" style="margin-bottom:0">iPhone and Outlook: use <b>Add to calendar</b>, then tap <b>Add All</b>. Android: use <b>Google Calendar</b>, then <b>Save</b>. To change the time later, delete the old event and add a new one. If nothing happens on iPhone, open the app in Safari and try again.</p>
    </div>
    <div class="card">
      <h2>This week's habit</h2>
      <p style="margin:0">${esc(plan.habit)}</p>
      <p class="muted small">A new habit is picked each week from your answers. Coming up: ${esc(plan.habits.filter(h => h !== plan.habitKey).map(h => HABITS[h]).slice(0, 2).join('; ') || 'more as you go')}.</p>
    </div>
    <div class="card">
      <h2>Your profile</h2>
      <ul class="plan-list">
        <li><b>${esc(fmtHeight(p.heightCm, units))}, ${esc(fmtWeight(kg, units))}</b><span class="muted">${plan.minor ? 'Latest weight' : `BMI ${round1(bmi)}, from your latest weight`}${safeTargetKg(p) ? `. Target weight ${esc(fmtWeight(p.targetKg, units))}` : ''}</span></li>
        <li><b>Eating style</b><span class="muted">${esc((OPT.eatingStyle.find(o => o[0] === p.eatingStyle) || ['', '-'])[1])}${p.eatingStyle === 'mixed' ? `. Veg days: ${esc(OPT.weekdays.filter(o => (p.vegDays || []).includes(o[0])).map(o => o[1]).join(', ') || 'none')}` : ''}${p.avoid ? `. Avoid: ${esc(p.avoid)}` : ''}</span></li>
      </ul>
      <button class="btn secondary" data-act="editAnswers" style="margin-top:10px">Update my answers</button>
    </div>
    <p class="muted small">These are general wellness targets from standard formulas (Mifflin-St Jeor for energy needs), not medical advice.</p>`;
}

// ---------- Calendar reminder (HL-26) ----------
// A repeating calendar event gives a real phone alert without a push server.
const DEFAULT_REMINDER = '20:00';
const appURL = () => location.href.split('#')[0].split('?')[0];

function reminderStart(time) {
  // First event: today at that time if still ahead, otherwise tomorrow.
  const [h, m] = (time || DEFAULT_REMINDER).split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  return d;
}
function icsStamp(d) {
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}T${p2(d.getHours())}${p2(d.getMinutes())}00`;
}
function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
function reminderICS(time) {
  const start = reminderStart(time), end = new Date(start.getTime() + 5 * 60000);
  const url = appURL();
  const desc = `Open Healthy Living and log today. It takes under 2 minutes.\n${url}`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Healthy Living//Daily reminder//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:healthy-living-daily-${Date.now()}@healthy-living`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
    // No time zone suffix = "floating" local time, so it stays at the same clock time when you travel.
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    'RRULE:FREQ=DAILY',
    'SUMMARY:Log your day in Healthy Living',
    `DESCRIPTION:${icsEscape(desc)}`,
    `URL:${url}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Log your day in Healthy Living', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n') + '\r\n';
}
function googleCalendarURL(time) {
  const start = reminderStart(time), end = new Date(start.getTime() + 5 * 60000);
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Log your day in Healthy Living',
    details: `Open Healthy Living and log today. It takes under 2 minutes.\n${appURL()}`,
    dates: `${icsStamp(start)}/${icsStamp(end)}`,
    recur: 'RRULE:FREQ=DAILY'
  });
  try { q.set('ctz', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { /* floating time */ }
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
function onPlanClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const time = ($('#reminderTime') || {}).value || profile.reminderTime || DEFAULT_REMINDER;
  if (b.dataset.act === 'calIcs') {
    download('healthy-living-reminder.ics', reminderICS(time), 'text/calendar');
    meta.calendarReminder = time; saveMeta();
    toast(`Daily reminder at ${minToTime(timeToMin(time))} ready to add`);
  } else if (b.dataset.act === 'calGoogle') {
    window.open(googleCalendarURL(time), '_blank', 'noopener');
    meta.calendarReminder = time; saveMeta();
  }
}
function onPlanChange(e) {
  if (e.target.id !== 'reminderTime' || !e.target.value) return;
  // Also drives the in-app "you haven't logged today" banner.
  profile.reminderTime = e.target.value;
  saveProfile();
  toast(`Reminder time set to ${minToTime(timeToMin(e.target.value))}`);
}

// ---------- Settings, export, import ----------
const CSV_COLS = ['date', 'weight_kg', 'water_glasses', 'activity_type', 'activity_minutes', 'steps', 'sleep_hours',
  'sleep_quality', 'mood', 'energy', 'stress', 'mindful_minutes', 'connected', 'good_thing', 'habit_done', 'veg_day',
  'calories_total', 'meal1', 'meal2', 'meal3', 'meal4', 'meal1_kcal', 'meal2_kcal', 'meal3_kcal', 'meal4_kcal',
  'meal1_food', 'meal2_food', 'meal3_food', 'meal4_food', 'meal_note', 'notes', 'activities'];

function csvCell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCSV() {
  const rows = [CSV_COLS.join(',')];
  Object.keys(logs).sort().forEach(k => {
    const L = logs[k], m = L.meals || {}, c = L.kcal || {}, fd = L.food || {};
    const total = Object.values(c).reduce((a, b) => a + (Number(b) || 0), 0);
    const veg = isVegDay(profile, k);
    rows.push([k, L.weightKg != null ? round1(L.weightKg) : '', L.water, L.activityType, L.activityMin, L.steps, L.sleepHours,
      L.sleepQuality, L.mood, L.energy, L.stressLevel, L.mindfulMin, L.connected === true ? 1 : (L.connected === false ? 0 : ''), L.goodThing, L.habit ? 1 : 0,
      veg === null ? '' : (veg ? 1 : 0), total || '', m.m1, m.m2, m.m3, m.m4, c.m1, c.m2, c.m3, c.m4, fd.m1, fd.m2, fd.m3, fd.m4, L.mealNote, L.notes, getActs(L).map(actText).join('; ')].map(csvCell).join(','));
  });
  return rows.join('\n');
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function renderSettings() {
  $('#title').textContent = 'Settings';
  const count = Object.keys(logs).length;
  app.innerHTML = `
    <div class="card">
      <h2>Your answers</h2>
      <p class="muted">Changed your routine or goals? Update your answers and your plan recalculates.</p>
      <button class="btn secondary" data-act="editAnswers">Update my answers</button>
    </div>
    <div class="card">
      <h2>Units</h2>
      <div class="chips">
        <button class="chip ${profile.units === 'us' ? 'on' : ''}" data-units="us" aria-pressed="${profile.units === 'us'}">US (lb, ft, oz)</button>
        <button class="chip ${profile.units === 'metric' ? 'on' : ''}" data-units="metric" aria-pressed="${profile.units === 'metric'}">Metric (kg, cm, L)</button>
      </div>
    </div>
    <div class="card">
      <h2>Your data</h2>
      <p class="muted">${count} day${count === 1 ? '' : 's'} logged. Everything is stored only in this browser on this device.</p>
      <div class="row">
        <button class="btn" data-act="exportCsv">Export CSV</button>
        <button class="btn secondary" data-act="backup">Save backup</button>
        <button class="btn secondary" data-act="restore">Restore backup</button>
      </div>
      <p class="muted small">CSV is for Excel or Python analysis. A backup file holds your answers, entries and saved foods, so you can move to another device.
        ${meta.lastBackup ? `Last backup: ${esc(new Date(meta.lastBackup).toLocaleDateString())}.` : 'No backup saved yet.'}</p>
      <input type="file" id="restoreFile" accept="application/json,.json" hidden>
    </div>
    <div class="card">
      <h2>My foods</h2>
      <p class="muted small">Foods you added when the app didn't recognise them. Calories are per serving.</p>
      ${customFoods.length ? `<ul class="plan-list">${customFoods.map(f => `<li class="row between"><span>${esc(f.name)}: <b>${f.kcal} kcal</b></span>
        <button class="chip" data-act="delFood" data-name="${esc(f.name)}">Remove</button></li>`).join('')}</ul>` : '<p class="muted small" style="margin:0">None yet.</p>'}
    </div>
    <div class="card">
      <h2>Install on your phone</h2>
      <p class="muted small" style="margin:0">iPhone: open this page in Safari, tap Share, then <b>Add to Home Screen</b>.<br>
      Android: open in Chrome, tap the menu, then <b>Install app</b> or <b>Add to Home screen</b>.</p>
    </div>
    <div class="card">
      <h2>Start over</h2>
      <p class="muted small">Deletes your answers and every entry on this device. Download a backup first if you might want it.</p>
      <button class="btn danger" data-act="reset">Delete all my data</button>
    </div>
    <p class="muted small" style="text-align:center">Healthy Living v${APP_VERSION}. Not medical advice.</p>`;
}

function onSettingsClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.units) {
    profile.units = b.dataset.units;
    saveProfile();
    redraw(renderSettings);
    toast('Units updated');
    return;
  }
  switch (b.dataset.act) {
    case 'exportCsv':
      download(`healthy-living-${todayKey()}.csv`, toCSV(), 'text/csv');
      break;
    case 'backup':
      saveBackup();
      break;
    case 'delFood':
      customFoods = customFoods.filter(f => f.name !== b.dataset.name);
      saveFoods();
      redraw(renderSettings);
      break;
    case 'restore':
      holdUpdate();
      $('#restoreFile').click();
      break;
    case 'reset':
      if (confirm('Delete your answers and all entries on this device? This cannot be undone.')) {
        localStorage.removeItem(KEY_PROFILE);
        localStorage.removeItem(KEY_LOGS);
        localStorage.removeItem(KEY_FOODS);
        localStorage.removeItem(KEY_META);
        localStorage.removeItem(KEY_DRAFT);
        customFoods = [];
        meta = {};
        profile = null;
        logs = {};
        logsRaw = null;
        logsUnsaved = false;
        startQuestionnaire();
      }
      break;
  }
}

function onRestoreFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!isPlain(data) || data.app !== 'healthy-living' || !validProfile(data.profile) || !isPlain(data.logs)) throw new Error('bad file');
      if (!confirm('Replace the data on this device with this backup?')) return;
      profile = cleanProfile(data.profile);
      logs = cleanLogs(data.logs);
      if (Array.isArray(data.foods)) { customFoods = cleanFoods(data.foods); saveFoods(); }
      meta.lastBackup = new Date().toISOString(); // this file is the backup
      refreshEstimates();
      localStorage.removeItem(KEY_DRAFT);
      saveProfile();
      saveLogs();
      toast('Backup restored');
      showTab('today');
    } catch (err) {
      toast('That file is not a Healthy Living backup.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

// ---------- Event wiring ----------
app.addEventListener('submit', (e) => { if (e.target.id === 'qform') onQuestionnaireSubmit(e); });
app.addEventListener('input', (e) => {
  if (!currentTab) onQuestionnaireInput(e);
  else if (currentTab === 'today' && (e.target.dataset.log || e.target.dataset.kcal || e.target.dataset.food || 'actmin' in e.target.dataset)) onTodayChange(e);
});
app.addEventListener('change', (e) => {
  if (e.target.id === 'restoreFile') return onRestoreFile(e);
  if (currentTab === 'today') onTodayChange(e);
  else if (currentTab === 'plan') onPlanChange(e);
});
app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && b.dataset.act === 'editAnswers') return startQuestionnaire();
  if (!currentTab) return onQuestionnaireClick(e);
  if (currentTab === 'today') return onTodayClick(e);
  if (currentTab === 'settings') return onSettingsClick(e);
  if (currentTab === 'plan') return onPlanClick(e);
  if (currentTab === 'progress' && b && b.dataset.week) {
    insightWeek = b.dataset.week;
    redraw(renderProgress);
  }
  if (currentTab === 'progress' && b && b.dataset.range) {
    progressRange = Number(b.dataset.range);
    redraw(renderProgress);
  }
});
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  rollDay();
  if (b.dataset.tab === 'today') viewDate = todayKey();
  insightWeek = null;
  showTab(b.dataset.tab);
});

// Did the date change since the page was drawn? Moves on to the new day if "today" was showing.
function rollDay() {
  const t = todayKey(), was = lastSeenToday;
  if (t === was) return false;
  lastSeenToday = t;
  if (viewDate !== was) return false;
  viewDate = t;
  return true;
}
const isTyping = () => !!document.activeElement && document.activeElement.matches('#app input, #app textarea, #app select');

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { applyUpdate(); return; }
  if (swReg) swReg.update().catch(() => {});
  if (profile && todayKey() !== lastSeenToday) {
    rollDay();
    if (currentTab) redraw(renderTab);
  }
});
// Left open past midnight. While someone is typing or talking, the page waits for them to finish.
setInterval(() => {
  if (!profile || !currentTab || todayKey() === lastSeenToday || isTyping() || $('#voiceDlg')) return;
  rollDay();
  redraw(renderTab);
}, 30000);

// Another window of the app saved something: show it here too.
window.addEventListener('storage', (e) => {
  if (e.key && !e.key.startsWith('hl.')) return;
  const had = !!profile;
  syncLogs();
  profile = cleanProfile(store.get(KEY_PROFILE, null));
  customFoods = cleanFoods(store.get(KEY_FOODS, []));
  meta = asObject(store.get(KEY_META, {}));
  if (!profile) {
    if (had) { closeVoice(); startQuestionnaire(); }
    return;
  }
  if (!had) { draft = null; showTab('today'); return; }
  if (currentTab && !(document.hasFocus() && isTyping())) redraw(renderTab);
});

// ---------- Start ----------
// When the food table improves, work out saved estimates again once. Numbers the person typed stay.
const ESTIMATES = 2;
function refreshEstimates() {
  Object.values(logs).forEach(L => {
    Object.entries(asObject(L.food)).forEach(([slot, text]) => {
      if (typeof text !== 'string' || (L.kcalSrc || {})[slot] === 'manual') return;
      const r = estimateMeal(text, customFoods), old = (L.kcal || {})[slot];
      if (r.total > 0 && !r.tooHigh) L.kcal = Object.assign({}, L.kcal, { [slot]: r.total });
      else if (old > MAX_MEAL_KCAL) delete L.kcal[slot];
    });
  });
  meta.estimates = ESTIMATES;
  saveLogs();
  saveMeta();
}
if (Object.keys(logs).length && meta.estimates !== ESTIMATES) refreshEstimates();
if (profile) showTab('today');
else startQuestionnaire();

// ---------- Updates ----------
// sw.js downloads a new version in full before switching to it. The page then reloads itself when that can't interrupt anyone.
// The file picker and share sheet also hide the page; a reload then would lose what they return.
function holdUpdate() { holdUntil = Date.now() + 5 * 60000; }
function applyUpdate() {
  const editingAnswers = profile && !currentTab;
  if (!updateReady || editingAnswers || logsUnsaved || $('#voiceDlg') || Date.now() < holdUntil) return;
  if (document.visibilityState === 'hidden' || !touched) location.reload();
}
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { touched = true; }, { once: true, capture: true }));

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => { updateReady = true; applyUpdate(); });
  }
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(r => { swReg = r; return r.update(); }).catch(() => {}));
}
