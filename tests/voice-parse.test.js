// Run with: node tests/voice-parse.test.js
const assert = require('assert');
const V = require('../voice-parse.js');
const F = require('../foods.js');
const isFood = (t) => F.estimateMeal(t, []).items.length > 0;
const parse = (t, units) => V.parse(t, { isFood, units: units || 'us' });
let n = 0;
const check = (t, want, units) => {
  const r = parse(t, units);
  for (const [k, v] of Object.entries(want.fields || {})) assert.deepStrictEqual(r.fields[k], v, t + ' -> ' + k);
  if (want.acts) assert.deepStrictEqual(r.activities, want.acts, t + ' -> activities');
  if (want.adds) assert.deepStrictEqual(r.adds, want.adds, t + ' -> adds');
  if (want.meals) assert.deepStrictEqual(r.meals, want.meals, t + ' -> meals');
  if (want.none) want.none.forEach(k => assert.ok(!(k in r.fields), t + ' -> should not set ' + k));
  n++;
  return r;
};

// The example on the voice screen
check('I slept 7 hours. For breakfast I had 2 idlis with sambar, walked 30 minutes and drank 8 glasses of water.', {
  fields: { sleepHours: 7, water: 8 }, acts: [{ type: 'walking', min: 30 }], adds: {},
  meals: [{ meal: 'breakfast', text: '2 idlis with sambar' }]
});
// No punctuation at all (Chrome on Android) and number words
check('today i slept about six and a half hours for breakfast i had oatmeal and a banana for lunch i had rice dal and salad and for dinner chicken curry with 2 chapatis i walked for 45 minutes and did 8000 steps i felt pretty good but a bit stressed at work', {
  fields: { sleepHours: 6.5, steps: 8000, mood: 4, stressLevel: 3 }, acts: [{ type: 'walking', min: 45 }],
  meals: [{ meal: 'breakfast', text: 'oatmeal and a banana' }, { meal: 'lunch', text: 'rice dal and salad' }, { meal: 'dinner', text: 'chicken curry with 2 chapatis' }]
});
// Bed and wake times, meal after the food, mindful, connection, weight, good thing
check('Went to bed at 11:30 and woke up at 6. Had eggs and toast for breakfast. Lunch was a turkey sandwich. Meditated for 10 minutes. Called my mom in the evening. Weighed 172 pounds. The best part of the day was playing with the kids.', {
  fields: { sleepHours: 6.5, mindfulMin: 10, connected: true, weightKg: 78, goodThing: 'playing with the kids' },
  meals: [{ meal: 'breakfast', text: 'eggs and toast' }, { meal: 'lunch', text: 'a turkey sandwich' }]
});
check('I went to bed around 12 and got up at 7:30 am', { fields: { sleepHours: 7.5 } });
check('slept from 10 to 6 slept great', { fields: { sleepHours: 8, sleepQuality: 5 } });
check("I didn't sleep well, maybe 5 hours. Felt tired all day. Went to the gym for an hour. Drank 2 liters of water.", {
  fields: { sleepHours: 5, sleepQuality: 2, energy: 2, water: 8 }, acts: [{ type: 'gym', min: 60 }]
});
check("I'm feeling okay, not great. Slept badly. 6 hours. Walked 10,000 steps.", { fields: { mood: 2, sleepQuality: 2, sleepHours: 6, steps: 10000 } });
check('Snacks were an apple and some almonds', { meals: [{ meal: 'snack', text: 'an apple and some almonds' }] });
check('I did yoga for 20 minutes and played badminton for an hour and a half', { acts: [{ type: 'yoga', min: 20 }, { type: 'sports', min: 90 }] });
check('I drank three bottles of water. My weight was 80 kg.', { fields: { water: 6, weightKg: 80 } });
check('weighed 80', { fields: { weightKg: 80 } }, 'metric');
check('2 cups of coffee', { none: ['water'] });
check('mood was 4. energy 3. stress 2', { fields: { mood: 4, energy: 3, stressLevel: 2 } });
check('Today was a good day', { fields: { mood: 4 } });
check('I was exhausted and very stressed. Didn\'t talk to anyone.', { fields: { energy: 1, stressLevel: 5, connected: false } });
check('I meditated for 15 minutes and prayed for 10', { fields: { mindfulMin: 15 }, acts: [] });
check('skipped breakfast, lunch was paneer butter masala with naan', {
  fields: { mealNote: 'skipped breakfast' }, meals: [{ meal: 'lunch', text: 'paneer butter masala with naan' }]
});
check('I had lunch with my friend at a restaurant, we had pizza', { fields: { connected: true }, meals: [{ meal: 'lunch', text: 'pizza' }] });
check('I had a light lunch of soup and salad', { meals: [{ meal: 'lunch', text: 'soup and salad' }] });
check('had poha and chai, then a walk with my wife for 40 minutes', {
  fields: { connected: true }, acts: [{ type: 'walking', min: 40 }], meals: [{ meal: '', text: 'poha and chai' }]
});
check('I had a headache', { meals: [] });
assert.strictEqual(parse('Yesterday I had dosa for breakfast').yesterday, true); n++;
assert.strictEqual(parse('I slept 7 hours last night').yesterday, false); n++;
assert.deepStrictEqual(parse('I went to the moon').unused, ['i went to the moon']); n++;

// Adding to what is already logged
check('I drank 2 more glasses of water', { fields: { water: 2 }, adds: { water: true } });
check('I drank another glass of water', { fields: { water: 1 }, adds: { water: true } });
check('had another 2 glasses of water', { fields: { water: 2 }, adds: { water: true } });
check('I drank 6 glasses of water, then I drank 2 more glasses of water', { fields: { water: 8 }, adds: {} });
check('meditated for 10 more minutes', { fields: { mindfulMin: 10 }, adds: { mindfulMin: true } });
check('walked another 20 minutes', { acts: [{ type: 'walking', min: 20, more: true }] });
// Several activities, and minutes from a distance
check('did 20 minutes yoga and walked 30 minutes', { acts: [{ type: 'yoga', min: 20 }, { type: 'walking', min: 30 }] });
check('walked 3 miles', { acts: [{ type: 'walking', min: 60, distance: '3 miles' }] });
check('I walked 5 km', { acts: [{ type: 'walking', min: 65, distance: '5 km' }] });
check('I ran 5k in 28 minutes', { acts: [{ type: 'running', min: 28 }] });
check('I ran half a mile', { acts: [{ type: 'running', min: 5, distance: '0.5 miles' }] });
check('I went for a walk, 30 minutes', { acts: [{ type: 'walking', min: 30 }] });
check('I worked out for 30 minutes. I did yoga', { acts: [{ type: 'yoga', min: 30 }] });
check('I walked 20 minutes in the morning and I walked 30 minutes at night', { acts: [{ type: 'walking', min: 20 }, { type: 'walking', min: 30 }] });

// Meal boxes
// v1.5: phrases found in the QA round
const one = (list, make) => list.forEach(([t, v]) => check(t, make(v)));
one([['not feeling great', 2], ["I wasn't very happy today", 2], ["I didn't feel well", 2], ['not bad', 3], ['I was tired but happy', 4], ['felt good but a bit tired', 4],
  ['feeling 4 out of 5', 4], ['mood 8 out of 10', 4]], v => ({ fields: { mood: v } }));
one([["I'm not tired", 4], ['I was tired but happy', 2], ['energy 7 out of 10', 4]], v => ({ fields: { energy: v } }));
one([['I am not stressed', 1], ['I was not very stressed', 2], ['less stressed today', 2], ['stress was high', 4], ['not relaxed at all', 4]], v => ({ fields: { stressLevel: v } }));
one([['slept 6 hours 30 minutes', 6.5], ['I slept 7 hours and a half', 7.5], ['7-hour sleep', 7], ['went to bed at eleven thirty and woke up at six thirty', 7],
  ['slept seven eight hours', 8]], v => ({ fields: { sleepHours: v } }));
check("I didn't sleep very well", { fields: { sleepQuality: 2 }, none: ['mood'] });
one([['8 thousand steps', 8000], ['8 thousand 500 steps', 8500], ['my step count was 9200', 9200], ['steps 8500', 8500]], v => ({ fields: { steps: v } }));
one([['drank 2 bottles of water and 3 glasses of water', 7], ['had 3 glasses in the morning and 4 in the evening of water', 7],
  ['drank half a litre of water', 4 * 0.5], ['two cups of coffee and five glasses of water', 5], ['had 6 glasses of water in total', 6]], v => ({ fields: { water: v } }));
one([['my weight is one eighty', 81.6], ['my weight went from 182 to 180', 81.6]], v => ({ fields: { weightKg: v } }));
check('weight training for 60 minutes', { acts: [{ type: 'gym', min: 60 }], none: ['weightKg'] });
one([['a 45-minute walk', [{ type: 'walking', min: 45 }]], ['walked for 1 hour and 20 minutes', [{ type: 'walking', min: 80 }]],
  ['walked twenty minutes in the morning and thirty minutes in the evening', [{ type: 'walking', min: 50 }]],
  ["I didn't go to the gym today", []], ["couldn't work out", []], ['I ran errands for 2 hours', []], ['I ran out of milk', []]], v => ({ acts: v }));
check('did yoga for 30 minutes then meditation 10 minutes', { fields: { mindfulMin: 10 }, acts: [{ type: 'yoga', min: 30 }] });
['called the bank', 'called off the meeting', 'called an uber'].forEach(t => check(t, { none: ['connected'] }));
check('had coffee with a friend', { fields: { connected: true } });
one([['I had idli for breakfast at 8:30 am', [{ meal: 'breakfast', text: 'idli' }]], ['for dinner at 7 I had rice and dal', [{ meal: 'dinner', text: 'rice and dal' }]],
  ['I had chicken biryani for lunch and gulab jamun for dessert', [{ meal: 'lunch', text: 'chicken biryani and gulab jamun' }]],
  ['I had a great breakfast', []], ['drank 3 cups of tea', [{ meal: '', text: '3 cups of tea' }]], ['I drank water', []]], v => ({ meals: v }));
check('I had a great breakfast', { none: ['mood'] });

const three = ['m1', 'm2', 'm3'], four = ['m1', 'm2', 'm3', 'm4'], two = ['m1', 'm2'];
assert.deepStrictEqual([V.slotFor('breakfast', three), V.slotFor('lunch', three), V.slotFor('dinner', three), V.slotFor('snack', three)], ['m1', 'm2', 'm3', null]); n++;
assert.strictEqual(V.slotFor('snack', four), 'm4'); n++;
assert.deepStrictEqual([V.slotFor('breakfast', two), V.slotFor('lunch', two), V.slotFor('dinner', two)], ['m1', 'm1', 'm2']); n++;
assert.strictEqual(V.slotFor('', three, { m1: 'eggs' }), 'm2'); n++;
assert.strictEqual(V.slotFor('', two, { m1: 'x', m2: 'y' }), null); n++;

console.log(n + ' voice parser checks passed');
