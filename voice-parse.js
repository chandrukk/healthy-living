/* Healthy Living - voice entry.
 * Turns a spoken recap of the day into draft log fields, using simple rules (no AI, nothing leaves the phone).
 * Same approach as Kids Planner's voice-parse.js: the browser's speech recognition writes the words,
 * these rules read them, and the person checks everything before it is saved.
 *
 * parse(text, { isFood, units }) returns
 *   { fields: { sleepHours, sleepQuality, water, steps, mindfulMin,
 *               mood, energy, stressLevel, connected, weightKg, goodThing },
 *     activities: [{ type, min, distance?, more? }]  (distance: minutes were estimated from it),
 *     adds: { water, mindfulMin }  true when the person said "more" or "another",
 *     meals: [{ meal: 'breakfast'|'lunch'|'dinner'|'snack'|'', text }],
 *     unused: [clauses nothing was read from], yesterday: true when the recap is about yesterday }
 * Example: "I slept 7 hours. For breakfast I had 2 idlis with sambar, walked 30 minutes and drank 8 glasses of water."
 */
(function (root) {
  'use strict';
  const KG_PER_LB = 0.45359237;
  const GLASS_ML = 250;

  const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const NUMW = Object.keys(ONES).concat(Object.keys(TENS), ['hundred', 'thousand']);

  // "twenty five" -> 25, "ten thousand" -> 10000, "seven" -> 7
  function wordsToDigits(s) {
    s = s.replace(new RegExp('\\b(' + Object.keys(TENS).join('|') + ')-(' + Object.keys(ONES).join('|') + ')\\b', 'g'), '$1 $2');
    const toks = s.split(' ');
    const out = [];
    let run = null;
    const flush = () => {
      if (run) { out.push(run.clock ? run.cur + ':' + String(run.mins).padStart(2, '0') : String(run.total + run.cur)); run = null; }
    };
    toks.forEach(t => {
      if (NUMW.includes(t)) {
        const small = run && !run.total && run.cur >= 1 && run.cur <= 12 && !run.tens;
        if (small && ((t in TENS && TENS[t] < 60) || (t in ONES && ONES[t] >= 10)) && /^(at|around|by|to|till|until|from|about)$/.test(out[out.length - 1] || '')) {
          run.clock = true; run.mins = t in TENS ? TENS[t] : ONES[t]; return; // "at eleven thirty"
        }
        if (run && run.clock) {
          if (t in ONES && ONES[t] < 10 && run.mins % 10 === 0) { run.mins += ONES[t]; return; }
          flush();
        }
        if (small && t in TENS) { run.cur = run.cur * 100; } // "one eighty" pounds
        else if (run && t in ONES && run.cur % 100 && !(run.cur % 10 === 0 && run.cur % 100 >= 20 && ONES[t] < 10)) flush(); // "seven eight hours"
        run = run || { total: 0, cur: 0 };
        if (t in TENS) run.tens = true;
        if (t in ONES) run.cur += ONES[t];
        else if (t in TENS) run.cur += TENS[t];
        else if (t === 'hundred') run.cur = (run.cur || 1) * 100;
        else if (t === 'thousand') { run.total += (run.cur || 1) * 1000; run.cur = 0; }
      } else { flush(); out.push(t); }
    });
    flush();
    return out.join(' ');
  }

  function normalize(t) {
    let s = ' ' + String(t || '').toLowerCase() + ' ';
    s = s.replace(/[’‘]/g, "'").replace(/[“”"]/g, ' ');
    s = s.replace(/\bp\.\s?m\.?/g, 'pm').replace(/\ba\.\s?m\.?/g, 'am');
    s = s.replace(/(\d),(\d{3})\b/g, '$1$2');
    s = s.replace(/\bno one\b/g, 'nobody').replace(/\bsome one\b/g, 'someone');
    s = s.replace(/\b(\d+)\s*k\b(?=\s*steps)/g, (m, n) => String(n * 1000));
    // "45-minute walk", "7-hour sleep"
    s = s.replace(/([a-z0-9])-(?=(?:minutes?|mins?|hours?|hrs?|miles?|kms?|steps?|glass)\b)/g, '$1 ');
    s = s.replace(/\s+/g, ' ');
    // "8 thousand 500 steps", "2 hundred grams"
    s = s.replace(/\b(\d+(?:\.\d+)?) thousand(?: (\d{3})\b)?/g, (m, n, r) => String(Math.round(n * 1000) + Number(r || 0)));
    s = s.replace(/\b(\d+) hundred\b/g, (m, n) => String(n * 100));
    s = wordsToDigits(s);
    s = s.replace(/\b(\d+) ?(?:out of|\/) ?10\b/g, (m, n) => Math.min(5, Math.max(1, Math.round(n / 2))) + ' out of 5');
    s = s.replace(/\b(an?|1) hours? and a half\b/g, '90 minutes');
    s = s.replace(/\bhalf (an )?hour\b/g, '30 minutes');
    s = s.replace(/\b(\d+) and (a )?half\b/g, '$1.5');
    s = s.replace(/\b(\d+) (and )?(a )?quarter\b/g, '$1.25');
    s = s.replace(/\b(\d+)\.5 (an )?hours?\b/g, '$1.5 hours');
    s = s.replace(/\b(an|a) (hour|glass|bottle|liter|litre|cup)\b/g, '1 $2');
    s = s.replace(/\bhalf (?:an? |1 )?(mile|km|kilometer|kilometre|liter|litre|glass|bottle|cup)\b/g, '0.5 $1');
    s = s.replace(/\b(?:an|a) (mile|km|kilometer|kilometre)\b/g, '1 $1');
    s = s.replace(/\ba couple (of )?/g, '2 ');
    // "another glass", "another 2 glasses" -> "1 more glass", "2 more glasses"
    s = s.replace(/\banother (?:(\d+(?:\.\d+)?) )?(?=(?:glass|bottle|cup|tumbler|liter|litre|ml|ounce|oz)(?:e?s)?\b)/g, (m, n) => (n || 1) + ' more ');
    s = s.replace(/\b(\d+)\s*(hrs?|h)\b/g, '$1 hours').replace(/\b(\d+)\s*(mins?|m)\b/g, '$1 minutes');
    s = s.replace(/\b(\d+) hours? and (?:a )?half\b/g, '$1.5 hours');
    // "breakfast at 8:30 am": the time is not needed
    s = s.replace(/\b(breakfast|brunch|lunch|dinner|supper|snacks?|tiffin) (?:at|around) (?:around |about )?\d{1,2}(?::\d{2})?(?: ?(?:am|pm)\b)?(?![\d:])/g, '$1');
    // "6 hours 30 minutes" is one length of time, unless the minutes belong to the next thing ("7 hours 30 minutes walk")
    s = s.replace(/\b(\d+) hours?,? (?:and )?(\d+) minutes?\b(?! ?(?:of |a )?(?:walk|run|jog|yoga|work|gym|swim|medit|exerc|cycl|bik|stretch|pray|cardio|strength|badminton|tennis|home|session|brisk|nap|breath|dance|zumba))/g,
      (m, h, min) => (h * 60 + Number(min)) + ' minutes');
    s = s.replace(/\b(\d+(?:\.\d+)?) (hour|minute)\b/g, '$1 $2s');
    s = s.replace(/\bo'?\s?clock\b/g, '');
    s = s.replace(/(\d)\s*(pm|am)\b/g, '$1 $2');
    s = s.replace(/\b(\d{1,2})\.(\d{2})\b(?= ?(am|pm))/g, '$1:$2');
    return s.replace(/\s+/g, ' ');
  }

  const MEAL_RE = /\b(breakfast|brunch|lunch|dinner|supper|snacks?|morning meal|evening snacks?|tiffin)\b/;
  const mealName = (w) => /breakfast|brunch|morning meal|tiffin/.test(w) ? 'breakfast' : /lunch/.test(w) ? 'lunch'
    : /dinner|supper/.test(w) ? 'dinner' : 'snack';
  const CUE = 'slept|sleep|went|woke|got up|drank|drink|had to|walked|walk|ran|run|jogged|did|worked out|exercised|played|swam|' +
    'cycled|biked|felt|feel|feeling|was|am|meditated|prayed|called|talked|spoke|chatted|met|visited|weighed|weigh|my weight|' +
    'stressed|tired|exhausted|steps|today|yesterday|overall|mood|energy|the good thing|best part|highlight|grateful|thankful|' +
    'had|ate|eaten|have|got|i|we|my|it|skipped|missed|a walk|a run|a jog|a swim|a workout|a nap|water|yoga|gym|\\d+ hours|\\d+ minutes';
  const DRINK_START = '\\d+ (?:cups?|glass(?:es)?|mugs?|cans?|bottles?) (?:of )?(?:hot |cold |iced |black |green |masala |filter |orange |apple |fresh )?(?:coffee|tea|chai|juice|milk|wine|beer|soda|coke|lassi|buttermilk|smoothie)';
  const STARTER = new RegExp('^(?:(?:and|then|also|but|so|after that|later|plus)\\s+)*(?:' + CUE + '|' + DRINK_START + '|for|at|in|during)\\b');
  const MEAL_PRE = '(?:(?:i|we) )?(?:(?:a (?:good|great|nice|healthy|huge|delicious|proper|decent)|just|also|then|had|ate|have|eat|eating|having|skipped|missed|skip|no|for|at|during|my|the|a|light|late|heavy|big|quick|small|early) )*';
  const STARTER_MEAL = new RegExp('^(?:(?:and|then|also|but|so|after that|later|plus)\\s+)*' + MEAL_PRE + MEAL_RE.source);
  const MEAL_ONLY = new RegExp('^(?:(?:and|then|also|but|so|after that|later|plus)\\s+)*(?:for |at |during |in |my )?(?:the )?' + MEAL_RE.source + '(?: time)?$');

  const FILLER_ONLY = /^(?:(?:and|then|but|also|so|after that|later|plus|today|yesterday|this morning|this evening|tonight|in the (?:morning|evening|afternoon)|so far|um|uh|okay|ok|well)\s*)+$/;
  // Break the recap into clauses: one thing per clause ("for lunch I had rice and dal", "I walked 30 minutes").
  function clauses(text) {
    const s = normalize(text);
    const pieces = [];
    s.split(/[!?;\n]+|\.(?!\d)/).forEach(sentence => {
      const raw = (' ' + sentence + ' ')
        .replace(/,/g, ' ,, ')
        .replace(/\s(?=(?:and|then|but|also|so|after that|later|plus) )/g, ' ,, ')
        .replace(/\s(?=(?:i|we) )/g, ' ,, ')
        .replace(new RegExp('\\s(' + MEAL_PRE + MEAL_RE.source + ')', 'g'), ' ,, $1')
        .split(' ,, ').map(x => x.trim().replace(/^,+|,+$/g, '').trim()).filter(Boolean);
      // A lone "and" or "today" joins the piece after it.
      const parts = [];
      let carry = '';
      raw.forEach(p => {
        if (FILLER_ONLY.test(p)) { carry += p + ' '; return; }
        parts.push(carry + p); carry = '';
      });
      if (carry && parts.length) parts[parts.length - 1] += ' ' + carry.trim();
      const out = [];
      parts.forEach(p => {
        const prev = out[out.length - 1];
        if (prev && prev.wantsMore) { prev.text += ' ' + p; prev.wantsMore = false; return; }
        if (MEAL_ONLY.test(p)) {
          // "I had eggs for breakfast": join back onto a food clause that has no meal yet; else onto the next piece.
          if (prev && !MEAL_RE.test(prev.text) && /\b(had|ate|eaten|have)\b/.test(prev.text)) { prev.text += ' ' + p; return; }
          out.push({ text: p, wantsMore: true });
          return;
        }
        const mind = /^(?:(?:and|then|also|plus)\s+)*(?:meditation|breathing|prayer|journaling) (?:for )?\d+ (?:hours|minutes)\b/.test(p) && / minutes?\b/.test(prev ? prev.text : '');
        if (!prev || mind || STARTER.test(p) || STARTER_MEAL.test(p)) out.push({ text: p, wantsMore: false });
        else prev.text += ' ' + p;
      });
      out.forEach(o => pieces.push(o.text.trim()));
    });
    return pieces.filter(Boolean);
  }

  const num = (x) => Number(x);
  function minutesIn(c) {
    let total = 0, found = false;
    c.replace(/\b(\d+(?:\.\d+)?) ?(?:more |extra |additional )?(hours?|minutes?)\b/g, (m, n, u) => { total += /hour/.test(u) ? num(n) * 60 : num(n); found = true; return m; });
    return found ? Math.round(total) : null;
  }

  function clockMin(h, mi, ap, isBed) {
    h = +h; mi = +(mi || 0);
    if (h > 23 || mi > 59) return null;
    if (ap === 'pm' && h < 12) h += 12;
    else if (ap === 'am' && h === 12) h = 0;
    else if (!ap && isBed && h >= 6 && h < 12) h += 12; // "went to bed at 11" means 11 pm
    else if (!ap && isBed && h === 12) h = 0;
    return h * 60 + mi;
  }
  const T = '(\\d{1,2})(?::(\\d{2}))? ?(am|pm)?';

  function readSleep(c, f) {
    if (!/\b(slept|sleep|asleep|bed|woke|wake|got up|nap|rested)\b/.test(c)) return false;
    let hit = false;
    let m = c.match(new RegExp('\\b(?:from|between)? ?' + T + ' ?(?:to|till|until|and|-|2) ?' + T + '\\b'));
    const bed = c.match(new RegExp('\\b(?:bed|slept|sleep|asleep)\\b(?: \\w+){0,3}? (?:at|around|by|about) ' + T));
    const wake = c.match(new RegExp('\\b(?:woke|got up|wake)\\b(?: \\w+){0,2}? (?:at|around|by|about) ' + T));
    let hours = null;
    const dur = c.match(/\b(\d+(?:\.\d+)?) ?(hours?|minutes?)\b/);
    const bare = c.match(/\bslept (?:for |about |around |like |only |just |nearly |almost )*(\d+(?:\.\d+)?)\b(?! ?(?:am|pm|:))/);
    if (dur && !/\bnap\b/.test(c)) hours = /hour/.test(dur[2]) ? num(dur[1]) : num(dur[1]) / 60;
    else if (bed && wake) {
      const a = clockMin(bed[1], bed[2], bed[3], true), b = clockMin(wake[1], wake[2], wake[3], false);
      if (a != null && b != null) hours = ((b - a + 1440) % 1440) / 60;
    } else if (m && /\b(slept|sleep|bed)\b/.test(c)) {
      const a = clockMin(m[1], m[2], m[3], true), b = clockMin(m[4], m[5], m[6], false);
      if (a != null && b != null) hours = ((b - a + 1440) % 1440) / 60;
    } else if (bare) hours = num(bare[1]);
    if (hours == null) {
      if (bed) { f._bed = clockMin(bed[1], bed[2], bed[3], true); hit = f._bed != null; }
      if (wake) { f._wake = clockMin(wake[1], wake[2], wake[3], false); hit = hit || f._wake != null; }
    }
    if (hours != null && hours > 0 && hours <= 16) { f.sleepHours = Math.round(hours * 4) / 4; hit = true; }
    if (/\b(?:not|never|didn't|did not|couldn't|could not|wasn't|don't)\b(?: \w+){0,3}? (?:well|good|great|deeply|soundly)\b/.test(c) || /\b(didn't|did not|couldn't|could not|not) (sleep|slept) (well|good|great)|\b(slept|sleep|sleeping) (badly|poorly|bad|terribly|horribly|not well|not so well|so so)\b|\b(bad|poor|broken|restless|disturbed) (sleep|night)\b|\btossed\b|\bkept waking\b/.test(c)) {
      f.sleepQuality = /terribl|horribl|awful/.test(c) ? 1 : 2; hit = true;
    } else if (/\bslept (ok|okay|alright|fine|average)\b|\b(ok|okay) (sleep|night)\b/.test(c)) { f.sleepQuality = 3; hit = true; }
    else if (/\b(slept|sleep) (really |very |so )?(well|good|great|soundly|deeply|like a baby|amazing)\b|\b(good|great|deep|sound|solid|restful) (sleep|night)\b/.test(c)) {
      f.sleepQuality = /great|amazing|really|very|so |like a baby|deep|soundly/.test(c) ? 5 : 4; hit = true;
    }
    return hit;
  }

  const OTHER_DRINKS = /\b(coffee|tea|chai|juice|milk|wine|beer|soda|coke|lassi|buttermilk|smoothie|shake|beers|whiskey|alcohol)\b/;
  const MORE = /\b(more|another|extra|additional)\b/;
  function readWater(c, f, adds) {
    let more = false;
    c = c.replace(/(\d) (?:more|extra|additional) (?=[a-z])/g, (m, d) => { more = true; return d + ' '; });
    const waterSaid = /\bwater\b/.test(c);
    if (!waterSaid && !/\b(glass|glasses)\b/.test(c)) return false;
    if (!waterSaid && OTHER_DRINKS.test(c)) return false;
    // Add up every amount in the sentence, leaving out other drinks ("2 cups of tea and 3 glasses of water").
    const perUnit = (u) => /^(glass|cup|tumbler)/.test(u) ? 1 : /^bottle/.test(u) ? 2 : /^(ml|mill)/.test(u) ? 1 / GLASS_ML
      : /^o/.test(u) ? 29.5735 / GLASS_ML : 1000 / GLASS_ML;
    let g = null;
    c.replace(/\b(\d+(?:\.\d+)?) ?(glass(?:es)?|cups?|tumblers?|bottles?|lit(?:er|re)s?|l|ml|millilit(?:er|re)s?|ounces?|oz)\b(?! (?:glass|cup|bottle))(?: of)?(?: (\w+))?/g, (m, n, u, what) => {
      if (what && OTHER_DRINKS.test(what)) return m;
      g = (g || 0) + num(n) * perUnit(u);
      // "3 glasses in the morning and 4 in the evening"
      const rest = c.slice(c.indexOf(m) + m.length).match(/\band (\d+)(?= (?:in|at|during|after|before|with)\b)/);
      if (rest) g += num(rest[1]) * perUnit(u);
      return m;
    });
    if (g == null || !waterSaid && !/glass/.test(c)) return false;
    g = Math.round(g);
    if (g < 0 || (f.water || 0) + g > 40) return false;
    if (more) {
      // "6 glasses, then 2 more" is a total of 8; "2 more" alone adds to what is already logged.
      if (f.water == null) adds.water = true;
      f.water = (f.water || 0) + g;
    } else if (f.water != null && !adds.water && !/\b(total|altogether|in all|overall)\b/.test(c)) f.water += g; // said in parts
    else { f.water = g; delete adds.water; }
    return true;
  }

  const ACTS = [
    ['yoga', /\b(yoga|surya namaskar|sun salutations?|stretch(ed|ing)?)\b/],
    ['swimming', /\b(swim|swam|swimming|laps in the pool)\b/],
    ['cycling', /\b(cycl\w*|bike|biked|biking|bicycle|spin class|peloton)\b/],
    ['running', /\b(ran|run|running|jog|jogged|jogging|treadmill run)\b/],
    ['sports', /\b(tennis|badminton|cricket|football|soccer|basketball|pickleball|volleyball|squash|golf|table tennis|hockey)\b/],
    ['gym', /\b(gym|weights|weight training|lifted|lifting|strength training)\b/],
    ['home', /\b(home workout|workout at home|exercised at home|push ?ups|sit ?ups|squats|planks?)\b/],
    ['walking', /\b(walk|walked|walking|stroll|strolled|hike|hiked|hiking)\b/],
    ['other', /\b(worked out|work out|workout|exercised|exercise|dance|danced|dancing|zumba|aerobics|pilates|cardio)\b/]
  ];
  // Minutes per km, for when only a distance is given (easy pace).
  const MIN_PER_KM = { walking: 12.5, running: 7, cycling: 3 };
  function distanceIn(c) {
    const m = c.match(/\b(\d+(?:\.\d+)?) ?(?:more )?(k|kms?|kilomet(?:er|re)s?|miles?|mi)\b/);
    if (!m) return null;
    const mile = /^mi/.test(m[2]);
    return { km: num(m[1]) * (mile ? 1.609 : 1), text: m[1] + (mile ? (m[1] === '1' ? ' mile' : ' miles') : ' km') };
  }
  function addActivity(acts, a) {
    const last = acts[acts.length - 1];
    // "I worked out, did yoga for 20 minutes": one activity told in two parts.
    if (last && !a.more && (last.type === a.type || last.type === 'other' || a.type === 'other') && (last.min == null || a.min == null)) {
      if (last.type === 'other') last.type = a.type;
      if (last.min == null) { last.min = a.min; if (a.distance) last.distance = a.distance; }
      return;
    }
    acts.push(a);
  }
  function readActivity(c, acts) {
    if (/\b(meditat\w*|pray\w*|breathing|pranayama)\b/.test(c) && !/\byoga\b/.test(c)) return false;
    if (/\b(slept|sleep|nap)\b/.test(c)) return false;
    if (/\b(didn't|did not|couldn't|could not|wasn't able|haven't|no|skipped|missed)\b(?: \w+){0,4}? (walk|work ?out|exercise|gym|run|jog|yoga|swim|cycle|bike|play)/.test(c)) return false;
    // "ran out of milk", "ran errands", "running late": not exercise
    c = c.replace(/\b(ran|run|running) (?:some |a few |an? |the |my )?(out|errands?|into|late|low|away|fever|temperature|bath|meeting|dishwasher|laundry|behind)\b/g, ' ');
    const a = ACTS.find(([, re]) => re.test(c));
    if (!a) return false;
    if (a[0] === 'walking' && /\bwalked (to|into|over|in|out|around the (office|house|kitchen))\b/.test(c) && minutesIn(c) == null && !distanceIn(c) && !/steps/.test(c)) return false;
    const act = { type: a[0], min: null };
    const min = minutesIn(c);
    if (min != null && min > 0 && min <= 600) act.min = min;
    else {
      const d = distanceIn(c), pace = MIN_PER_KM[a[0]];
      const est = d && pace ? Math.max(5, Math.round(d.km * pace / 5) * 5) : 0;
      if (est && est <= 600) { act.min = est; act.distance = d.text; }
    }
    if (MORE.test(c)) act.more = true;
    addActivity(acts, act);
    return true;
  }

  function readSteps(c, f) {
    const m = c.match(/\b(\d{3,6}) ?steps\b/) || c.match(/\bsteps?(?: count)?(?: (?:was|were|is|are|today|of|about|around|total|at))* (\d{3,6})\b/);
    if (!m) return false;
    f.steps = num(m[1]);
    return true;
  }

  function readMindful(c, f, adds) {
    if (!/\b(meditat\w*|pray\w*|puja|pooja|breathing|pranayama|mindful\w*|journal\w*)\b/.test(c)) return false;
    const min = minutesIn(c);
    if (min != null && min > 0 && min <= 300) {
      if (f.mindfulMin == null && MORE.test(c)) adds.mindfulMin = true;
      f.mindfulMin = (f.mindfulMin || 0) + min;
    }
    return min != null;
  }

  function readWeight(c, f, units) {
    if (/\bweight ?(training|lifting|session|machine)/.test(c)) return false;
    // "my weight went from 182 to 180": the last one is today's
    c = c.replace(/\bfrom \d{2,3}(?:\.\d)?(?: ?(?:pounds?|lbs?|kilos?|kgs?))? to (?=\d)/, '');
    const m = c.match(/\b(?:weigh(?:ed|t|ing|s)?|scale (?:said|showed|says)|i'm|i am)\b(?: \w+){0,3}? (\d{2,3}(?:\.\d)?) ?(pounds?|lbs?|kilos?|kilograms?|kgs?)?\b/);
    if (!m || (!/weigh|scale/.test(c) && !m[2])) return false;
    const n = num(m[1]);
    const lb = m[2] ? /^(pound|lb)/.test(m[2]) : units === 'us';
    const kg = lb ? n * KG_PER_LB : n;
    if (kg < 25 || kg > 300) return false;
    f.weightKg = Math.round(kg * 10) / 10;
    return true;
  }

  function readGood(c, f) {
    const m = c.match(/\b(?:the )?(?:1 )?(?:good|best|nicest|happiest|great) (?:thing|part|moment)(?: about| of)?(?: (?:the|my) day| today)? (?:was|is) (?:that )?(.+)$/) ||
      c.match(/\b(?:highlight)(?: of (?:the|my) day)? (?:was|is) (?:that )?(.+)$/) ||
      c.match(/\b(?:grateful|thankful) (?:for|that) (.+)$/);
    if (!m) return false;
    f.goodThing = m[1].replace(/\s+(today)$/, '').trim();
    return !!f.goodThing;
  }

  const PEOPLE = '(?:my |a |an |the |our |some |with |to )?(?:mom|mum|mother|amma|dad|father|appa|parents|wife|husband|son|daughter|kids|children|brother|sister|' +
    'friends?|family|cousins?|uncle|aunt|aunty|grand\\w*|neighbou?rs?|colleagues?|coworkers?|team|someone|him|her|them|boss|partner|in-?laws)';
  function readConnected(c, f) {
    if (/\b(didn't|did not|haven't|have not|no time to) (talk|speak|call|meet|see|connect)\w*\b|\b(talked|spoke) to nobody\b|\bdidn't see anyone\b|\bfelt (lonely|isolated|alone)\b/.test(c)) { f.connected = false; return true; }
    if (new RegExp('\\b(called|phoned|facetimed|video called|visited|texted|messaged|saw|met|met up with|hung out with|caught up with|spent time with|played with|talked (?:to|with)|spoke (?:to|with)|chatted (?:to|with)|had (?:lunch|dinner|coffee|breakfast) with|(?:walk|walked|went out|out|dinner|lunch|breakfast|coffee|tea|chai|drinks|time|movie|game) with) ' + PEOPLE + '\\b').test(c) ||
        /\b(family time|time with family|video call|phone call) with\b|\bcalled (my |a )?\w+/.test(c) && /\bcalled\b/.test(c) && !/\bcalled (?:my |a |the )?(it|the|an?|off|out|for|back|up|in|customer|tech|support|bank|doctor|doctors|dentist|office|insurance|plumber|electrician|landlord|uber|taxi|cab|company|store|school|clinic|hospital|work)\b/.test(c)) {
      f.connected = true; return true;
    }
    return false;
  }

  const NOT = "\\b(?:not|never|hardly|wasn't|isn't|weren't|don't|didn't|doesn't|haven't|hasn't)\\b(?: (?!but|just|only)\\w+){0,3}? ";
  const NOT_GOOD = new RegExp(NOT + '(?:good|great|well|happy|nice|best|amazing|fantastic|wonderful|excellent|awesome|positive|productive|cheerful|super)\\b');
  const NOT_BAD = new RegExp(NOT + '(?:bad|sad|down|low|upset|terrible|awful|horrible|unhappy|depressed|lonely|angry)\\b');
  const NOT_TIRED = new RegExp(NOT + '(?:tired|exhausted|sleepy|drained|sluggish)\\b');
  const NOT_FRESH = new RegExp(NOT + '(?:energetic|energized|energised|refreshed|active|fresh|(?:any |much |a lot of |lots of )?energy)\\b');
  const NOT_CALM = new RegExp(NOT + '(?:relaxed|calm|peaceful)\\b');
  const NOT_STRESSED = new RegExp(NOT + '(?:stressed|stressful|anxious|tense|worried)\\b');
  function scaleFromWords(c) {
    if (NOT_GOOD.test(c)) return 2;
    if (NOT_BAD.test(c)) return 3;
    if (/\bnot (bad|too bad)\b/.test(c)) return 3;
    if (/\bnot (good|great|well|happy|so good|that good|so great)\b/.test(c)) return 2;
    if (/\b(terrible|awful|horrible|miserable|depressed|hopeless|worst)\b/.test(c)) return 1;
    if (/\b(great|amazing|fantastic|wonderful|excellent|awesome|super|brilliant|very happy|really good|very good|best)\b/.test(c)) return 5;
    if (/\b(good|happy|nice|positive|cheerful|pleasant|productive|content|well)\b/.test(c)) return 4;
    if (/\b(ok|okay|fine|alright|all right|average|so so|meh|normal|decent)\b/.test(c)) return 3;
    if (/\b(low|sad|down|bad|upset|unhappy|irritated|frustrated|lonely|angry|grumpy|blue|rough|tough|hard)\b/.test(c)) return 2;
    return null;
  }
  function readMood(c, f) {
    let hit = false, m;
    if ((m = c.match(/\bmood (?:was |is |of |at )?(?:a )?([1-5])\b/))) { f.mood = num(m[1]); hit = true; }
    else if ((m = c.match(/\b(?:feel|felt|feeling|day was|day is)(?: \w+){0,2}? ([1-5]) (?:out of|on) 5\b/))) { f.mood = num(m[1]); hit = true; }
    else if (/\b(felt|feel|feeling|mood|day|today|it was a|had a|i was|i am|i'm|overall)\b|^(?:it was )?not (?:too |so |that )?bad$/.test(c) && !/\b(slept|sleep)\b/.test(c) && !MEAL_RE.test(c)) {
      // Leave out the words about energy and stress, so "tired but happy" still reads as happy.
      const words = c
        .replace(/\b(?:(?:not|no|low|high|good|great|bad|little|full of|lots of|much|any) )*energy(?: level)?(?: (?:was|is|were))?(?: (?:very|really|pretty|so|a bit))?(?: (?:low|high|good|great|bad|ok|okay|fine|\d))?\b/g, ' ')
        .replace(/\b(?:(?:low|high|no|less|more) )?stress(?: level)?(?: (?:was|is))?(?: (?:low|high|bad|\d))?\b/g, ' ')
        .replace(/\b(?:not (?:\w+ )?)?(?:energetic|tired|exhausted|stress(?:ed|ful)|relaxed|calm)\b/g, ' ');
      const v = scaleFromWords(words);
      if (v != null && !/\b(lunch|dinner|breakfast|food|meal) was\b/.test(c)) { f.mood = v; hit = true; }
    }
    if (NOT_TIRED.test(c)) { f.energy = 4; hit = true; }
    else if (NOT_FRESH.test(c)) { f.energy = 2; hit = true; }
    else if ((m = c.match(/\benergy (?:was |is |level (?:was |is )?)?(?:a )?([1-5])\b/))) { f.energy = num(m[1]); hit = true; }
    else if (/\b(exhausted|drained|wiped out|burnt out|burned out|no energy|dead tired|very tired|really tired|so tired)\b/.test(c)) { f.energy = 1; hit = true; }
    else if (/\b(tired|sleepy|sluggish|low energy|lethargic|fatigued|energy was low)\b/.test(c)) { f.energy = 2; hit = true; }
    else if (/\b(full of energy|very energetic|super energetic|lots of energy|high energy|energy was high)\b/.test(c)) { f.energy = 5; hit = true; }
    else if (/\b(energetic|energized|energised|refreshed|active|fresh)\b/.test(c) && !/\b(fresh (juice|fruit|salad|bread))\b/.test(c)) { f.energy = 4; hit = true; }
    if (NOT_CALM.test(c)) { f.stressLevel = 4; hit = true; }
    else if ((m = c.match(/\bstress (?:was |is |level (?:was |is )?)?(?:a )?([1-5])\b/))) { f.stressLevel = num(m[1]); hit = true; }
    else if (/\b(no stress|stress free|stress-free|not stressed|very relaxed|very calm|totally relaxed)\b/.test(c)) { f.stressLevel = 1; hit = true; }
    else if (NOT_STRESSED.test(c) || /\b(less stressed|low stress|stress (?:level )?(?:was|is) low)\b/.test(c)) { f.stressLevel = 2; hit = true; }
    else if (/\b(very|really|super|so|extremely|too) (stressed|stressful|anxious|tense)\b|\b(overwhelmed|panicked|lot of stress|lot of pressure)\b/.test(c)) { f.stressLevel = 5; hit = true; }
    else if (/\b(a bit|a little|little|slightly|somewhat|kind of|bit) (stressed|stressful|anxious|tense|worried)\b/.test(c)) { f.stressLevel = 3; hit = true; }
    else if (/\b(stressed|stressful|anxious|tense|worried|pressure|hectic|high stress|stress (?:level )?(?:was|is) high)\b/.test(c)) { f.stressLevel = 4; hit = true; }
    else if (/\b(relaxed|calm|peaceful|chill|chilled|relaxing)\b/.test(c)) { f.stressLevel = 2; hit = true; }
    return hit;
  }

  // What was eaten, with the meal words and "I had" taken out.
  function foodText(c) {
    return c
      .replace(/\bat (?:around |about )?\d{1,2}(?::\d{2})?(?: ?(?:am|pm))?\b|\b\d{1,2}(?::\d{2})? ?(?:am|pm)\b/g, ' ')
      .replace(/\bfor (?:dessert|starters?)\b/g, ' ')
      .replace(/\b(today|this morning|tonight|this evening|this afternoon|yesterday|in the (?:morning|evening|afternoon))\b/g, ' ')
      .replace(new RegExp('\\b(?:for |at |during |in |my )?(?:the |a |an )?(?:light |late |heavy |big |quick |small |early |simple |good |great |nice |healthy |huge |delicious |proper |decent )?' + MEAL_RE.source + '(?: time)?(?: of)?\\b', 'g'), ' ')
      .replace(/^\s*(?:(?:and|then|also|but|so|after that|later|plus)\s+)*/, '')
      .replace(/^\s*(?:i|we)?\s*(?:just |only |also |then )?(?:had|ate|have|eaten|drank|drink|got|grabbed|made|cooked|was|were|is|consisted of|included)\b/, '')
      .replace(/^\s*(?:i|we)\s+(?:just |only |also )?(?:had|ate|have|eaten|got|grabbed)\b/, '')
      .replace(/^\s*(?:was|is|:)\s*/, '')
      .replace(/\b(today|this morning|tonight|this evening|this afternoon|yesterday)\b/g, ' ')
      .replace(/\s+/g, ' ').replace(/^[\s,:-]+|[\s,:-]+$/g, '')
      .replace(/(?:\s+(?:and|then|also|but|so|plus))+$/, '').trim();
  }

  // "Breakfast was good" says nothing about the food.
  const ADJ_ONLY = /^(?:(?:really|very|pretty|so|quite|too|a|an|the|was|is|and|bit) )*(?:good|great|nice|healthy|ok|okay|fine|heavy|light|big|small|huge|delicious|tasty|yummy|late|early|bad|decent|simple|quick)$/;
  const JUST_WATER = /^(?:some |more |enough |plenty of |a lot of |lots of |the |my )*water$/; // no amount, so nothing to log
  const DRINK_ONLY = /^(?:(?:and|then|also|plus)\s+)*(?:\d+(?:\.\d+)? )?(?:cups?|glass(?:es)?|mugs?|cans?|bottles?|pegs?)(?: of)? (.+)$/;

  function parse(text, ctx) {
    ctx = ctx || {};
    const isFood = ctx.isFood || (() => false);
    const f = {};
    const meals = [];
    const activities = [];
    const adds = {};
    const unused = [];
    let lastFood = null;
    let prev = '', prevSleep = false, prevAct = false;
    clauses(text).forEach(c0 => {
      let c = c0;
      // "Slept badly. 6 hours." - a bare number of hours right after a sleep clause belongs to it.
      if (prevSleep && /^(?:(?:and|for|about|around|maybe|like|only|just|probably|roughly)\s+)*\d+(?:\.\d+)? hours?$/.test(c)) c = prev + ' ' + c;
      // "I went for a walk, 30 minutes"
      const lastAct = activities[activities.length - 1];
      if (prevAct && lastAct && lastAct.min == null && /^(?:(?:and|for|about|around|maybe|like|only|just|probably|roughly)\s+)*\d+(?:\.\d+)? (?:hours?|minutes?)$/.test(c)) {
        const min = minutesIn(c);
        if (min > 0 && min <= 600) { lastAct.min = min; prevAct = false; return; }
      }
      // "walked 20 minutes in the morning and 30 minutes in the evening"
      if (prevAct && lastAct && lastAct.min != null && /^(?:and|then|plus) (?:another )?\d+(?:\.\d+)? (?:hours?|minutes?) (?:more|again|in|at|after|before|during)\b/.test(c)) {
        const min = lastAct.min + minutesIn(c);
        if (min <= 600) { lastAct.min = min; return; }
      }
      prev = c; prevSleep = false; prevAct = false;
      const mm = c.match(MEAL_RE);
      if (mm && /\b(skipped|no|missed|didn't have|did not have|didn't eat|did not eat)\b(?: \w+)? (breakfast|lunch|dinner)\b/.test(c)) {
        f.mealNote = (f.mealNote ? f.mealNote + ', ' : '') + 'skipped ' + mealName(mm[1]);
        lastFood = null;
        return;
      }
      if (mm && !/\b(water)\b/.test(c.replace(MEAL_RE, ''))) {
        let t = foodText(c);
        // "had lunch with my friend": that is time with someone, not food.
        const withWho = t.match(new RegExp('^(.*?)\\s*\\bwith ' + PEOPLE.replace(/^\(\?:my \|a \|an \|the \|our \|some \|with \|to \)\?/, '(?:my |a |an |the |our |some )?') + '\\b.*$'));
        if (withWho) { f.connected = true; t = withWho[1].trim(); }
        if (ADJ_ONLY.test(t) || JUST_WATER.test(t)) t = '';
        if (t) {
          const meal = mealName(mm[1]);
          const prev = meals.find(x => x.meal === meal);
          if (prev) prev.text += ', ' + t; else meals.push({ meal, text: t });
          lastFood = meals.find(x => x.meal === meal);
          return;
        }
        // Remember the meal so "we had pizza" right after goes into it.
        if (withWho) { lastFood = { meal: mealName(mm[1]), text: '', pending: true }; return; }
      }
      let hit = false;
      prevSleep = readSleep(c, f);
      hit = prevSleep || hit;
      hit = readWater(c, f, adds) || hit;
      hit = readSteps(c, f) || hit;
      hit = readWeight(c, f, ctx.units) || hit;
      hit = readMindful(c, f, adds) || hit;
      prevAct = readActivity(c, activities);
      hit = prevAct || hit;
      hit = readGood(c, f) || hit;
      hit = readConnected(c, f) || hit;
      if (!hit || !('goodThing' in f && c.includes(f.goodThing))) hit = readMood(c, f) || hit;
      if (!hit) {
        const fm = c.match(/^(?:(?:and|then|also|plus)\s+)*(?:(?:i|we)\s+)?(?:just |also |then )?(?:had|ate|eaten|grabbed|have|drank|drink)\s+(.+)$/) || c.match(DRINK_ONLY);
        if (fm) {
          const t = foodText(c);
          if (t && !JUST_WATER.test(t) && isFood(t)) {
            if (lastFood && lastFood.pending) {
              const same = meals.find(x => x.meal === lastFood.meal);
              if (same) { same.text += ', ' + t; lastFood = same; } else { lastFood = { meal: lastFood.meal, text: t }; meals.push(lastFood); }
            }
            else if (lastFood) lastFood.text += ', ' + t; else { lastFood = { meal: '', text: t }; meals.push(lastFood); }
            return;
          }
        }
      }
      if (!hit) unused.push(c);
      if (hit) lastFood = null;
    });
    if (f.sleepHours == null && f._bed != null && f._wake != null) {
      const h = ((f._wake - f._bed + 1440) % 1440) / 60;
      if (h > 0 && h <= 16) f.sleepHours = Math.round(h * 4) / 4;
    }
    delete f._bed; delete f._wake;
    const yesterday = /\byesterday\b/i.test(text) && !/\btoday\b/i.test(text);
    return { fields: f, activities, adds, meals, unused, yesterday };
  }

  // Which meal box a spoken meal goes in. slotIds is the app's list (m1..m4); null means "food note".
  function slotFor(meal, slotIds, filled) {
    const has = (s) => slotIds.includes(s);
    if (slotIds.length === 2) {
      if (meal === 'breakfast' || meal === 'lunch') return 'm1';
      if (meal === 'dinner') return 'm2';
    } else {
      if (meal === 'breakfast') return 'm1';
      if (meal === 'lunch') return 'm2';
      if (meal === 'dinner') return 'm3';
      if (meal === 'snack') return has('m4') ? 'm4' : null;
    }
    if (meal === '') return slotIds.find(s => !(filled || {})[s]) || null;
    return null;
  }

  const api = { parse, slotFor, clauses, normalize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HLVoice = api;
})(this);
