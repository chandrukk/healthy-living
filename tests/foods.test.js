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
total('half pizza', 1140, 1140); // 4 of 8 slices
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
total('200 g idiyappam', 300, 300, [{ name: 'idiyappam', kcal: 300 }]);
// A slip in the amount is flagged
assert.strictEqual(F.estimateMeal('200 chicken', []).tooHigh, true); n++;
assert.strictEqual(F.estimateMeal('200 g chicken', []).tooHigh, false); n++;
assert.strictEqual(F.describeItem(F.estimateMeal('200 g chicken', []).items[0]), '200 g chicken (333)'); n++;
assert.deepStrictEqual(F.estimateMeal('200 g idiyappam', []).unknown, ['200 g idiyappam']); n++;

// v1.5: amounts written in other ways
for (const [t, k] of [['1 1/2 cups rice', 300], ['1½ cups rice', 300], ['½ cup rice', 100], ['one and a half cups rice', 300], ['two hundred grams chicken', 330],
  ['twenty five almonds', 180], ['2% milk', 150], ['coffee without sugar', 70], ['tea with 2 spoons of sugar', 110], ['no rice', 0],
  // things you count, and pieces of a dish
  ['10 almonds', 70], ['a handful of almonds', 170], ['almonds', 170], ['20 grapes', 60], ['4 pieces of paneer', 180], ['1 plate momos', 210], ['2 slices of apple', 30],
  // pizza
  ['pizza', 570], ['1 pizza', 2280], ['cheese pizza 2 slices', 570], ['pizza 2', 570], ['a slice of pizza', 290],
  // dishes that used to be read as two foods or not at all
  ['chicken soup', 150], ['peanut butter and jelly sandwich', 380], ['mac and cheese', 400], ['cereal with milk', 220], ['3 egg whites', 50], ['diet coke', 0],
  ['3 cookies', 150], ['rajma chawal', 450], ['sweet potato', 110], ['fish tacos', 340], ['water', 0]]) total(t, k, k);
assert.deepStrictEqual(['2 plates idiyappam', '200 g of puttu', 'small bowl ragi mudde', '7up'].map(F.cleanFoodName), ['idiyappam', 'puttu', 'ragi mudde', '7up']); n++;
// Every name in the table finds its own food
F.FOOD_TABLE.forEach(([name, , , aliases]) => aliases.split('|').forEach(a => {
  const r = F.estimateMeal(a, []);
  assert.ok(r.items.length === 1 && r.items[0].name === name && !r.unknown.length, a + ' should be read as ' + name);
}));
n++;

console.log(n + ' food checks passed');
