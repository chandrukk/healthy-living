// Run with: node tests/foods.test.js
const assert = require('assert');
const F = require('../foods.js');
let n = 0;
const total = (t, lo, hi, custom) => {
  const r = F.estimateMeal(t, custom || []);
  assert.ok(r.total >= lo && r.total <= hi, `${t} -> ${r.total}, expected ${lo} to ${hi}`);
  assert.deepStrictEqual(r.unknown, [], t + ' -> unknown');
  n++;
  return r;
};

// Counts and household units
total('2 slices bread with egg and guacamole', 340, 340);
total('3 chapatis with dal', 510, 510);
total('idli 4 with coconut chutney', 220, 220);
total('chicken 65', 350, 350);
total('half pizza', 140, 140);
// Weights and volumes (compare with usual nutrition tables)
total('200 g chicken', 300, 360);
total('chicken 200g', 300, 360);
total('200 grams of grilled chicken', 300, 360);
total('100 grams rice', 120, 135);
total('chicken 200 g rice 150 g', 480, 540);
total('200 g chicken and 150 g rice', 480, 540);
total('chicken 65 g', 100, 120);
total('half kg chicken', 780, 880);
total('4 oz salmon', 210, 250);
total('0.25 lb paneer', 300, 350);
total('100 g paneer with 2 chapatis', 480, 540);
total('50 g oats with 200 ml milk', 280, 330);
total('30g almonds', 165, 195);
total('500 ml milk', 280, 320);
total('12 oz coke', 125, 145);
total('1 bowl (200 g) rice', 230, 270);
// Your own foods: no known weight, so one serving
total('200 g sushi', 300, 300, [{ name: 'sushi', kcal: 300 }]);
// A slip in the amount is flagged
assert.strictEqual(F.estimateMeal('200 chicken', []).tooHigh, true); n++;
assert.strictEqual(F.estimateMeal('200 g chicken', []).tooHigh, false); n++;
assert.strictEqual(F.describeItem(F.estimateMeal('200 g chicken', []).items[0]), '200 g chicken (333)'); n++;
assert.deepStrictEqual(F.estimateMeal('200 g sushi', []).unknown, ['200 g sushi']); n++;

console.log(n + ' food checks passed');
