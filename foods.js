/* Healthy Living - food calorie estimator.
 * Type what you ate ("2 slices bread with omelette and guacamole", "rice and fish curry", "3 chapatis with dal")
 * and get a consistent estimate. Values are typical home portions, so expect roughly +/- 20%.
 * Each row: [display name, kcal per unit, unit, aliases separated by |, default quantity when none is typed]
 * Units "bowl", "cup", "plate", "glass" and "serving" scale with words like plate, cup or tbsp; "piece" and "slice" are counted.
 */
'use strict';

const FOOD_TABLE = [
  // Breads and grains
  ['french toast', 150, 'slice', 'french toast', 2],
  ['banana bread', 200, 'slice', 'banana bread', 1],
  ['bread', 80, 'slice', 'bread|toast|white bread|brown bread|wheat bread|multigrain bread|bread slice|sourdough', 2],
  ['chapati', 110, 'piece', 'chapati|chapathi|roti|phulka|fulka|rotli', 2],
  ['plain paratha', 200, 'piece', 'paratha|parotta|plain paratha', 1],
  ['aloo paratha', 290, 'piece', 'aloo paratha|potato paratha', 1],
  ['paneer paratha', 320, 'piece', 'paneer paratha', 1],
  ['gobi paratha', 260, 'piece', 'gobi paratha|methi paratha|mooli paratha', 1],
  ['naan', 260, 'piece', 'naan|nan', 1],
  ['butter naan', 320, 'piece', 'butter naan|garlic naan', 1],
  ['puri', 100, 'piece', 'puri|poori', 3],
  ['bhatura', 300, 'piece', 'bhatura|bhature', 1],
  ['plain dosa', 170, 'piece', 'dosa|plain dosa|dosai', 1],
  ['masala dosa', 350, 'piece', 'masala dosa', 1],
  ['onion dosa', 210, 'piece', 'onion dosa|rava dosa|set dosa', 1],
  ['idli', 40, 'piece', 'idli|idly', 3],
  ['medu vada', 140, 'piece', 'vada|medu vada|vadai|vadas', 2],
  ['uttapam', 220, 'piece', 'uttapam|uthappam', 1],
  ['appam', 120, 'piece', 'appam|hoppers', 2],
  ['upma', 250, 'bowl', 'upma|rava upma', 1],
  ['poha', 250, 'bowl', 'poha|aval', 1],
  ['pongal', 300, 'bowl', 'pongal|ven pongal', 1],
  ['rice', 200, 'cup', 'rice|white rice|steamed rice|plain rice|basmati rice|jeera rice', 1],
  ['brown rice', 215, 'cup', 'brown rice', 1],
  ['chicken biryani', 500, 'plate', 'biryani|chicken biryani', 1],
  ['mutton biryani', 560, 'plate', 'mutton biryani|lamb biryani|goat biryani', 1],
  ['veg biryani', 400, 'plate', 'veg biryani|vegetable biryani|pulao|pulav|veg pulao', 1],
  ['egg biryani', 450, 'plate', 'egg biryani', 1],
  ['fish biryani', 480, 'plate', 'fish biryani|prawn biryani', 1],
  ['fried rice', 450, 'plate', 'fried rice|chicken fried rice|egg fried rice|veg fried rice', 1],
  ['curd rice', 250, 'bowl', 'curd rice|thayir sadam|yogurt rice', 1],
  ['lemon rice', 280, 'bowl', 'lemon rice|tamarind rice|puliyogare|coconut rice|tomato rice', 1],
  ['sambar rice', 300, 'bowl', 'sambar rice|bisi bele bath', 1],
  ['khichdi', 280, 'bowl', 'khichdi|khichri', 1],
  ['chicken pasta', 500, 'plate', 'chicken pasta', 1],
  ['chicken noodles', 450, 'plate', 'chicken noodles|egg noodles|chicken chow mein|chicken ramen', 1],
  ['pasta', 350, 'plate', 'pasta|spaghetti|penne|macaroni|noodle pasta', 1],
  ['mac and cheese', 400, 'cup', 'mac n cheese', 1],
  ['noodles', 400, 'plate', 'noodles|hakka noodles|chow mein|ramen|lo mein|noodles soup|noodle soup|pho', 1],
  ['instant noodles', 350, 'serving', 'maggi|instant noodles|cup noodles|top ramen', 1],
  ['dal rice', 380, 'plate', 'dal chawal|dal bhat|dal bhaat', 1],
  ['oatmeal', 160, 'bowl', 'oats|oatmeal|porridge|masala oats', 1],
  ['cereal with milk', 220, 'bowl', 'cereal|cornflakes|corn flakes|muesli', 1],
  ['granola', 300, 'cup', 'granola', 0.5],
  ['quinoa', 220, 'cup', 'quinoa', 1],
  ['bagel', 280, 'piece', 'bagel', 1],
  ['croissant', 230, 'piece', 'croissant', 1],
  ['muffin', 400, 'piece', 'muffin', 1],
  ['pancake', 90, 'piece', 'pancake|hotcake', 2],
  ['waffle', 220, 'piece', 'waffle', 1],
  ['tortilla', 120, 'piece', 'tortilla', 1],
  ['pita bread', 170, 'piece', 'pita|pita bread', 1],
  ['bun', 150, 'piece', 'bun|pav|dinner roll|roll', 1],

  // Fast food and mixed dishes
  ['sandwich', 350, 'piece', 'sandwich|sub', 1],
  ['chicken sandwich', 400, 'piece', 'chicken sandwich|turkey sandwich|tuna sandwich|chicken sub|turkey sub', 1],
  ['egg sandwich', 350, 'piece', 'egg sandwich|omelette sandwich', 1],
  ['cheese sandwich', 400, 'piece', 'cheese sandwich|grilled cheese|grilled cheese sandwich', 1],
  ['veg sandwich', 280, 'piece', 'veg sandwich|vegetable sandwich|veggie sandwich', 1],
  ['paneer sandwich', 380, 'piece', 'paneer sandwich', 1],
  ['ham sandwich', 380, 'piece', 'ham sandwich', 1],
  ['peanut butter sandwich', 380, 'piece', 'peanut butter sandwich|peanut butter jelly sandwich|pbj|pbj sandwich', 1],
  ['burger', 500, 'piece', 'burger|hamburger|veggie burger|veg burger|chicken burger', 1],
  ['cheeseburger', 550, 'piece', 'cheeseburger|cheese burger', 1],
  ['double burger', 750, 'piece', 'double cheeseburger|double burger|double cheese burger', 1],
  ['pizza', 285, 'slice', 'pizza|pizza slice|cheese pizza|veg pizza|chicken pizza|pepperoni pizza|paneer pizza|margherita pizza|mushroom pizza', 2],
  ['burrito', 600, 'piece', 'burrito|chicken burrito|bean burrito|burrito bowl|chicken burrito bowl', 1],
  ['taco', 170, 'piece', 'taco|fish taco|chicken taco|beef taco|veg taco', 2],
  ['quesadilla', 500, 'piece', 'quesadilla|cheese quesadilla|chicken quesadilla', 1],
  ['wrap', 380, 'piece', 'wrap|kathi roll|frankie|shawarma|chicken wrap|chicken roll|paneer roll|paneer wrap|veg wrap|chicken shawarma', 1],
  ['spring roll', 100, 'piece', 'spring roll|veg spring roll|chicken spring roll', 2],
  ['egg roll', 220, 'piece', 'egg roll', 1],
  ['sushi', 45, 'piece', 'sushi', 6],
  ['sushi roll', 300, 'piece', 'sushi roll', 1],
  ['fish and chips', 800, 'serving', 'fishnchips', 1],
  ['thali', 800, 'plate', 'thali|veg thali', 1],
  ['non-veg thali', 1000, 'plate', 'non veg thali|chicken thali|nonveg thali', 1],
  ['puff', 300, 'piece', 'puff|veg puff|egg puff|chicken puff', 1],
  ['french fries', 365, 'serving', 'fries|french fries|chips portion', 1],
  ['momos', 35, 'piece', 'momo|momos|dumpling|dim sum', 6],

  // Eggs, meat, fish
  ['egg', 75, 'piece', 'egg|boiled egg|hard boiled egg|poached egg', 1],
  ['egg white', 17, 'piece', 'egg white|boiled egg white', 2],
  ['fried egg', 90, 'piece', 'fried egg|sunny side up|egg fry', 1],
  ['omelette', 95, 'egg', 'omelette|omelet|egg omelette|egg omelet|masala omelette', 2],
  ['scrambled eggs', 100, 'egg', 'scrambled egg|scrambled eggs|egg bhurji|anda bhurji', 2],
  ['egg curry', 300, 'bowl', 'egg curry|egg masala|anda curry', 1],
  ['chicken', 250, 'serving', 'chicken|grilled chicken|chicken breast|roast chicken', 1],
  ['chicken curry', 300, 'bowl', 'chicken curry|chicken masala|chettinad chicken|chicken gravy|kadai chicken', 1],
  ['butter chicken', 450, 'bowl', 'butter chicken|chicken makhani|chicken tikka masala', 1],
  ['tandoori chicken', 260, 'piece', 'tandoori chicken|chicken leg|chicken thigh', 1],
  ['chicken tikka', 300, 'serving', 'chicken tikka|chicken kebab|seekh kebab|kebab', 1],
  ['chicken 65', 350, 'serving', 'chicken 65|chilli chicken|chicken manchurian|chicken fry', 1],
  ['fried chicken', 300, 'piece', 'fried chicken|kfc', 2],
  ['chicken nuggets', 48, 'piece', 'chicken nugget|nugget', 6],
  ['chicken wings', 90, 'piece', 'chicken wing|wings|buffalo wing', 4],
  ['turkey', 200, 'serving', 'turkey|roast turkey|turkey breast', 1],
  ['fish', 200, 'piece', 'fish|fish piece|fish fillet', 1],
  ['fish curry', 250, 'bowl', 'fish curry|fish gravy|fish moilee|meen curry|fish kulambu', 1],
  ['fried fish', 230, 'piece', 'fried fish|fish fry|tawa fish|fish tawa fry', 1],
  ['grilled fish', 180, 'piece', 'grilled fish|baked fish|steamed fish', 1],
  ['salmon', 350, 'piece', 'salmon|salmon fillet', 1],
  ['tuna', 150, 'serving', 'tuna|canned tuna', 1],
  ['prawns', 200, 'serving', 'prawn|prawns|shrimp|prawn fry', 1],
  ['prawn curry', 250, 'bowl', 'prawn curry|shrimp curry|prawn masala', 1],
  ['mutton curry', 400, 'bowl', 'mutton|mutton curry|lamb curry|goat curry|rogan josh|mutton gravy', 1],
  ['keema', 350, 'bowl', 'keema|kheema|minced meat', 1],
  ['beef steak', 500, 'piece', 'steak|beef|beef steak', 1],
  ['pork', 300, 'serving', 'pork|pork chop|ham', 1],
  ['bacon', 45, 'slice', 'bacon', 3],
  ['sausage', 180, 'piece', 'sausage|hot dog', 1],

  // Vegetarian protein
  ['paneer', 265, 'serving', 'paneer|cottage cheese', 1],
  ['paneer butter masala', 400, 'bowl', 'paneer butter masala|shahi paneer|paneer makhani|kadai paneer|paneer masala', 1],
  ['palak paneer', 300, 'bowl', 'palak paneer|saag paneer', 1],
  ['paneer tikka', 300, 'serving', 'paneer tikka', 1],
  ['tofu', 145, 'serving', 'tofu', 1],
  ['dal', 180, 'bowl', 'dal|daal|dhal|lentils|lentil|moong dal|toor dal|masoor dal|dal fry|dal tadka', 1],
  ['dal makhani', 350, 'bowl', 'dal makhani|dal makhni', 1],
  ['sambar', 150, 'bowl', 'sambar|sambhar', 1],
  ['rasam', 60, 'bowl', 'rasam', 1],
  ['rajma rice', 450, 'plate', 'rajma chawal|rajma rice', 1],
  ['chole rice', 500, 'plate', 'chole chawal|chole rice|chana chawal', 1],
  ['rajma', 250, 'bowl', 'rajma|kidney beans|red beans', 1],
  ['chole', 300, 'bowl', 'chole|chana masala|chana|chickpeas|chickpea curry|kabuli chana', 1],
  ['kadhi', 200, 'bowl', 'kadhi|kadi|mor kuzhambu', 1],
  ['sprouts', 100, 'bowl', 'sprouts|sprout salad|moong sprouts', 1],
  ['beans', 230, 'cup', 'baked beans|black beans|pinto beans', 1],

  // Vegetables and sides
  ['vegetable curry', 150, 'bowl', 'sabzi|sabji|subzi|vegetable|vegetables|veg curry|vegetable curry|mixed veg|poriyal|thoran|avial|kootu|veggies', 1],
  ['sweet potato', 112, 'piece', 'sweet potato', 1],
  ['boiled potato', 130, 'piece', 'boiled potato|baked potato', 1],
  ['mashed potato', 210, 'cup', 'mashed potato', 1],
  ['tomato', 22, 'piece', 'tomato', 1],
  ['carrot', 25, 'piece', 'carrot', 1],
  ['mushroom', 25, 'cup', 'mushroom', 1],
  ['broccoli', 50, 'cup', 'broccoli', 1],
  ['corn', 130, 'cup', 'corn|sweet corn', 1],
  ['potato curry', 200, 'bowl', 'aloo|potato|aloo sabzi|potato curry|aloo fry|potato fry|jeera aloo', 1],
  ['aloo gobi', 180, 'bowl', 'aloo gobi|gobi|cauliflower', 1],
  ['bhindi', 150, 'bowl', 'bhindi|okra|lady finger|ladies finger', 1],
  ['baingan', 150, 'bowl', 'baingan|brinjal|eggplant|baingan bharta', 1],
  ['saag', 180, 'bowl', 'saag|sarson ka saag|spinach|palak', 1],
  ['salad', 80, 'bowl', 'salad|green salad|cucumber|kachumber|cucumber salad', 1],
  ['caesar salad', 350, 'bowl', 'caesar salad|chicken salad|chicken caesar salad', 1],
  ['soup', 120, 'bowl', 'soup|tomato soup|vegetable soup|veg soup|clear soup|mushroom soup|corn soup|sweet corn soup', 1],
  ['chicken soup', 150, 'bowl', 'chicken soup|chicken noodle soup|mutton soup|chicken corn soup|chicken sweet corn soup', 1],
  ['lentil soup', 180, 'bowl', 'lentil soup|dal soup', 1],
  ['raita', 100, 'bowl', 'raita', 1],
  ['curd', 150, 'cup', 'curd|yogurt|yoghurt|dahi|plain yogurt', 1],
  ['greek yogurt', 150, 'cup', 'greek yogurt', 1],
  ['avocado', 240, 'piece', 'avocado', 0.5],
  ['guacamole', 25, 'tbsp', 'guacamole|guac', 4],
  ['hummus', 35, 'tbsp', 'hummus', 2],
  ['papad', 40, 'piece', 'papad|papadum|appalam', 1],
  ['pickle', 20, 'tbsp', 'pickle|achar', 1],
  ['chutney', 30, 'tbsp', 'chutney|coconut chutney|mint chutney|tomato chutney|peanut chutney', 2],

  // Dairy, fats and drinks
  ['water', 0, 'glass', 'water|warm water|hot water|sparkling water|lemon water', 1],
  ['milk', 150, 'glass', 'milk|glass of milk|whole milk', 1],
  ['skim milk', 90, 'glass', 'skim milk|skimmed milk|nonfat milk|fat free milk', 1],
  ['almond milk', 40, 'glass', 'almond milk', 1],
  ['oat milk', 120, 'glass', 'oat milk', 1],
  ['soy milk', 100, 'glass', 'soy milk|soya milk', 1],
  ['chocolate milk', 210, 'glass', 'chocolate milk', 1],
  ['hot chocolate', 200, 'cup', 'hot chocolate', 1],
  ['lemon tea', 30, 'cup', 'lemon tea|ginger tea|herbal tea', 1],
  ['iced tea', 90, 'glass', 'iced tea|ice tea|sweet tea', 1],
  ['tea with milk', 80, 'cup', 'tea|chai|masala chai|milk tea', 1],
  ['black coffee', 5, 'cup', 'black coffee|coffee black|tea black|espresso|americano|black tea|green tea', 1],
  ['coffee with milk', 70, 'cup', 'coffee|filter coffee|coffee with milk|iced coffee|milk coffee', 1],
  ['latte', 190, 'cup', 'latte|cafe latte|mocha', 1],
  ['cappuccino', 120, 'cup', 'cappuccino|flat white', 1],
  ['cheese', 100, 'slice', 'cheese|cheese slice|cheddar', 1],
  ['butter', 100, 'tbsp', 'butter', 1],
  ['ghee', 40, 'tsp', 'ghee', 1],
  ['oil', 40, 'tsp', 'oil|olive oil|coconut oil', 1],
  ['sugar', 16, 'tsp', 'sugar|jaggery', 1],
  ['syrup', 52, 'tbsp', 'syrup|maple syrup|pancake syrup', 2],
  ['honey', 21, 'tsp', 'honey', 1],
  ['jam', 18, 'tsp', 'jam|jelly|marmalade', 2],
  ['buttermilk', 60, 'glass', 'buttermilk|butter milk|chaas|chaach|neer mor', 1],
  ['sweet lassi', 250, 'glass', 'lassi|sweet lassi|mango lassi', 1],
  ['fruit juice', 120, 'glass', 'juice|orange juice|apple juice|fruit juice|mango juice|carrot juice|watermelon juice|pomegranate juice|grape juice|pineapple juice|lemon juice|lemonade', 1],
  ['diet soda', 1, 'can', 'diet coke|diet soda|diet pepsi|coke zero|zero sugar coke|coke zero sugar|diet cola', 1],
  ['soda', 140, 'can', 'soda|coke|pepsi|soft drink|cola|sprite', 1],
  ['pint of beer', 200, 'glass', 'pint of beer|pint beer|beer pint', 1],
  ['beer', 150, 'bottle', 'beer|lager', 1],
  ['wine', 125, 'glass', 'wine|red wine|white wine', 1],
  ['spirits', 100, 'serving', 'whisky|whiskey|vodka|rum|gin|peg', 1],
  ['coconut water', 45, 'glass', 'coconut water|tender coconut', 1],
  ['smoothie', 250, 'glass', 'smoothie|milkshake|shake|mango milkshake|banana milkshake|chocolate milkshake|strawberry milkshake|mango shake|banana shake|chocolate shake|fruit smoothie|banana smoothie|mango smoothie|berry smoothie', 1],
  ['protein shake', 150, 'glass', 'protein shake|protein|whey protein|whey', 1],

  // Fruit
  ['apple', 95, 'piece', 'apple', 1],
  ['banana', 105, 'piece', 'banana', 1],
  ['orange', 60, 'piece', 'orange|mosambi|sweet lime|mandarin', 1],
  ['mango', 200, 'piece', 'mango', 1],
  ['grapes', 100, 'cup', 'grapes', 1],
  ['papaya', 60, 'cup', 'papaya', 1],
  ['watermelon', 45, 'cup', 'watermelon|melon|cantaloupe', 1],
  ['berries', 70, 'cup', 'berries|strawberries|blueberries', 1],
  ['pear', 100, 'piece', 'pear', 1],
  ['guava', 70, 'piece', 'guava', 1],
  ['pomegranate', 145, 'cup', 'pomegranate', 1],
  ['dates', 66, 'piece', 'dates|khajur', 2],
  ['fruit bowl', 120, 'bowl', 'fruit|fruits|fruit bowl|fruit salad|cut fruit', 1],

  // Snacks and sweets
  ['samosa', 260, 'piece', 'samosa', 1],
  ['pakora', 60, 'piece', 'pakora|pakoda|bhaji|bajji|bonda|fritters', 5],
  ['bhel puri', 250, 'plate', 'bhel|bhel puri|sev puri|chaat|papdi chaat', 1],
  ['pani puri', 200, 'plate', 'pani puri|golgappa|puchka', 1],
  ['vada pav', 300, 'piece', 'vada pav', 1],
  ['pav bhaji', 450, 'plate', 'pav bhaji', 1],
  ['dhokla', 80, 'piece', 'dhokla|khaman', 2],
  ['kachori', 190, 'piece', 'kachori', 1],
  ['murukku', 150, 'serving', 'murukku|chakli|namkeen|mixture|bhujia|sev', 1],
  ['biscuit', 50, 'piece', 'biscuit|cookie|cracker|rusk|butter cookie|chocolate chip cookie|chocolate cookie', 2],
  ['chips', 150, 'serving', 'chips|crisps|lays|potato chips|banana chips|tortilla chips|nachos', 1],
  ['nuts', 170, 'handful', 'nuts|almonds|peanuts|cashews|cashew nuts|walnuts|pistachios|mixed nuts|trail mix|badam|kaju', 1],
  ['peanut butter', 95, 'tbsp', 'peanut butter', 2],
  ['popcorn', 200, 'serving', 'popcorn', 1],
  ['chocolate', 230, 'piece', 'chocolate|chocolate bar|candy bar|dark chocolate|milk chocolate', 1],
  ['ice cream', 140, 'serving', 'ice cream|icecream|kulfi|chocolate ice cream|vanilla ice cream|mango ice cream', 1],
  ['cake', 350, 'slice', 'cake|pastry|brownie|chocolate cake|carrot cake|cheesecake|cheese cake', 1],
  ['donut', 250, 'piece', 'donut|doughnut', 1],
  ['gulab jamun', 150, 'piece', 'gulab jamun|rasgulla|rasagulla', 2],
  ['jalebi', 150, 'piece', 'jalebi', 2],
  ['ladoo', 180, 'piece', 'ladoo|laddu|laddoo|barfi|burfi|peda|mysore pak', 1],
  ['kheer', 250, 'bowl', 'kheer|payasam|payasa|rice pudding', 1],
  ['halwa', 300, 'bowl', 'halwa|kesari|sheera|gajar halwa', 1],
  ['pie', 300, 'slice', 'pie|apple pie|pumpkin pie', 1],
  ['energy bar', 200, 'piece', 'energy bar|protein bar|granola bar', 1]
];

// Size of each unit in cups, so "a plate of rice" or "2 tbsp peanut butter" scale correctly.
const UNIT_CUPS = {
  bowl: 1, katori: 0.75, cup: 1, mug: 1, glass: 1, plate: 1.5, tbsp: 1 / 16, tablespoon: 1 / 16, spoon: 1 / 16,
  tsp: 1 / 48, teaspoon: 1 / 48, scoop: 0.5, ladle: 0.5, handful: 0.25
};
const UNIT_FACTORS = Object.assign({ serving: null, portion: null, helping: null, can: null, bottle: null }, UNIT_CUPS);
// Typed weights and volumes, in grams (1 ml of food or drink is counted as 1 g).
const WEIGHT_UNITS = {
  g: 1, gm: 1, gms: 1, gram: 1, gramme: 1, kg: 1000, kgs: 1000, kilo: 1000, kilogram: 1000,
  oz: 28.35, ounce: 28.35, lb: 453.6, lbs: 453.6, pound: 453.6,
  ml: 1, milliliter: 1, millilitre: 1, l: 1000, liter: 1000, litre: 1000
};
// About how many grams one unit in the food table weighs, so "200 g chicken" can be turned into servings.
const UNIT_GRAMS = {
  bowl: 240, cup: 240, plate: 350, glass: 250, piece: 100, slice: 80, serving: 150, tbsp: 16, tsp: 5, handful: 28,
  can: 355, bottle: 355, egg: 55
};
// Foods where the unit average above would be well off.
const FOOD_GRAMS = {
  'double burger': 280, quesadilla: 180, corn: 145, mushroom: 80, broccoli: 90, sugar: 4, syrup: 20, honey: 7, jam: 7,
  oil: 4.5, ghee: 4.5, 'banana bread': 60, 'french toast': 65, 'egg white': 33, 'chicken nuggets': 16, 'chicken wings': 35,
  'spring roll': 60, 'egg roll': 90, sushi: 30, 'sushi roll': 200, 'chicken sandwich': 180, 'egg sandwich': 150,
  'cheese sandwich': 130, 'veg sandwich': 150, 'paneer sandwich': 170, 'ham sandwich': 160, 'peanut butter sandwich': 100,
  'fish and chips': 400, thali: 600, 'non-veg thali': 650, 'mashed potato': 210, tomato: 123, carrot: 61, 'boiled potato': 150,
  'sweet potato': 130, pie: 125, puff: 90, turkey: 130,
  bread: 30, chapati: 40, 'plain paratha': 70, 'aloo paratha': 120, 'paneer paratha': 130, 'gobi paratha': 120, naan: 90, 'butter naan': 100,
  puri: 28, idli: 40, 'medu vada': 50, uttapam: 130, appam: 70, rice: 158, 'brown rice': 195, pasta: 220, noodles: 280,
  'instant noodles': 75, oatmeal: 42, 'cereal with milk': 180, granola: 64, quinoa: 185, croissant: 57, muffin: 110, pancake: 40,
  waffle: 75, tortilla: 40, 'pita bread': 60, bun: 55, sandwich: 150, burger: 215, cheeseburger: 215, pizza: 107, burrito: 280, wrap: 200,
  'french fries': 117, momos: 20, egg: 50, 'fried egg': 46, fish: 150, 'fried fish': 100, 'grilled fish': 150, salmon: 170, tuna: 130,
  prawns: 200, 'beef steak': 200, pork: 125, bacon: 8, sausage: 60, 'tandoori chicken': 130, 'fried chicken': 110,
  paneer: 90, 'paneer tikka': 130, tofu: 100, avocado: 150, papad: 12, cheese: 25, butter: 14, wine: 150, spirits: 45,
  'protein shake': 37, salad: 200, apple: 180, banana: 118, orange: 130, mango: 330, pear: 178, guava: 100, grapes: 150, papaya: 145,
  watermelon: 150, berries: 145, pomegranate: 170, dates: 24, pakora: 20, dhokla: 50, kachori: 50, murukku: 30, biscuit: 11, chips: 28,
  popcorn: 45, chocolate: 43, 'ice cream': 66, donut: 60, 'gulab jamun': 50, jalebi: 40, ladoo: 40, 'energy bar': 50
};
// Small things people count: kcal for one, used for "10 almonds" but not for "a handful of almonds" or plain "almonds".
const COUNT_KCAL = {
  almond: 7, badam: 7, cashew: 9, 'cashew nut': 9, kaju: 9, peanut: 6, walnut: 26, pistachio: 4, nut: 8, 'mixed nut': 8,
  grape: 3, strawberry: 5, blueberry: 1, berry: 3, chip: 10, 'potato chip': 10, 'tortilla chip': 10, nacho: 10, 'banana chip': 10,
  fry: 5, 'french fry': 5, prawn: 12, shrimp: 12, kebab: 110, 'chicken kebab': 110, 'seekh kebab': 110, 'chicken tikka': 50, 'paneer tikka': 50,
  potato: 130, aloo: 130, murukku: 70, chakli: 70, cucumber: 30, mushroom: 4
};
// "3 pieces of paneer": one piece as a share of the usual serving.
const PIECE_SHARE = { chicken: 0.45, paneer: 0.17, tofu: 0.17, watermelon: 0.5, papaya: 0.25, 'fish curry': 0.5 };
const FRUIT_SLICE = new Set(['apple', 'mango', 'orange', 'pear', 'guava', 'avocado', 'banana', 'tomato', 'carrot']);
const PIZZA_SLICES = 8;
const MAX_MEAL_KCAL = 3000; // above this, a typed amount is almost always a slip
const PIECE_UNITS = new Set(['slice', 'piece', 'pc', 'pcs', 'nos', 'no', 'each', 'whole']);
const SIZE_FACTORS = { mini: 0.5, personal: 0.35, small: 0.7, little: 0.6, medium: 1, regular: 1, large: 1.4, big: 1.4, huge: 1.8, extra: 1 };
const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, couple: 2, few: 3, several: 3, dozen: 12, half: 0.5, quarter: 0.25
};
const FILLER = new Set(['of', 'with', 'and', 'some', 'my', 'the', 'homemade', 'fresh', 'cooked', 'plain', 'side', 'hot',
  'cold', 'little', 'bit', 'spicy', 'home', 'made', 'leftover', 'veg', 'nonveg', 'non', 'had', 'ate', 'for', 'in', 'on',
  'at', 'more', 'less', 'like', 'about', 'around', 'approx', 'x', 'pieces', 'only', 'just', 'also', 'then', 'to']);

function singularWord(w) {
  if (w.length < 4) return w;
  if (/^(cookies|brownies|smoothies|veggies|pies|movies)$/.test(w)) return w.slice(0, -1);
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(ches|shes|xes|oes|sses)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w) && !/(ss|us)$/.test(w)) return w.slice(0, -1);
  return w;
}

// Tidy the ways people write amounts and joined names before splitting a meal into foods.
function normalizeMeal(text) {
  const num = (w) => (/^\d/.test(w) ? Number(w) : NUMBER_WORDS[w]);
  const ONES = 'one|two|three|four|five|six|seven|eight|nine';
  return String(text || '').toLowerCase()
    .replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ')
    .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2')
    .replace(/\b(\d+) (?:and )?(\d)\/(\d)\b/g, (m, a, b, c) => (Number(c) ? String(Number(a) + b / c) : m))
    .replace(/\b\d+(?:\.\d+)?\s*(?:%|percent\b)/g, ' ')
    .replace(new RegExp('\\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](' + ONES + ')\\b', 'g'), (m, a, b) => String(num(a) + num(b)))
    .replace(new RegExp('\\b(a|\\d+|' + ONES + ') hundred(?: and)?(?: (fifty|\\d{2})\\b)?', 'g'), (m, a, b) => String(num(a) * 100 + (b ? num(b) : 0)))
    .replace(new RegExp('\\b(\\d+|' + ONES + ') and (?:a )?half\\b', 'g'), (m, a) => String(num(a) + 0.5))
    .replace(/\bmac(?:aroni)? (?:and|n|&) cheese\b/g, 'mac n cheese')
    .replace(/\bfish (?:and|n|&) chips\b/g, 'fishnchips')
    .replace(/\b(?:peanut butter|pb) (?:and|n|&) (?:jelly|jam|j)\b/g, 'pbj')
    .replace(/\b(?:zero|no) sugar (coke|cola|soda|pepsi)\b/g, 'diet $1')
    // These already count the milk.
    .replace(/\b(coffee|tea|chai|cereal|corn ?flakes) with (?:(?:a|little|some|bit|of|hot|cold|whole|skim|almond|oat|soy) )*milk\b/g, '$1')
    // "no sugar tea", "rice without ghee"
    .replace(/\b(?:no|without)\s+(?:any |the |much |added )?[a-z]+/g, ' ');
}

function foodTokens(text) {
  return String(text).toLowerCase()
    .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/[^a-z0-9./\s]/g, ' ')
    .split(/\s+/).filter(Boolean).map(singularWord);
}

let FOOD_INDEX = null;
function buildFoodIndex(custom) {
  const entries = [];
  FOOD_TABLE.forEach(([name, kcal, unit, aliases, def]) => {
    aliases.split('|').forEach(a => { const toks = foodTokens(a); entries.push({ toks, food: { name, kcal, unit, def: def || 1, one: COUNT_KCAL[toks.join(' ')] } }); });
  });
  (custom || []).forEach(c => {
    entries.push({ toks: foodTokens(c.name), food: { name: c.name, kcal: Number(c.kcal) || 0, unit: 'serving', def: 1, custom: true }, custom: true });
  });
  // Longest alias first; your own foods win a tie.
  entries.sort((x, y) => (y.toks.length - x.toks.length) || ((y.custom ? 1 : 0) - (x.custom ? 1 : 0)));
  FOOD_INDEX = entries;
  return entries;
}

function parseNumberToken(t) {
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  if (/^\d+\/\d+$/.test(t)) { const [a, b] = t.split('/').map(Number); return b ? a / b : null; }
  return Object.prototype.hasOwnProperty.call(NUMBER_WORDS, t) ? NUMBER_WORDS[t] : null;
}

const isWeightUnit = (w) => Object.prototype.hasOwnProperty.call(WEIGHT_UNITS, w);

// Look at the words just before a matched food for a quantity, a unit and a size.
function readQuantity(words, food, after) {
  let nums = [], unit = null, size = 1, grams = null;
  words.forEach(w => {
    const n = parseNumberToken(w);
    if (n != null) nums.push({ w, n });
    else if (isWeightUnit(w)) grams = WEIGHT_UNITS[w];
    else if (w in UNIT_FACTORS || PIECE_UNITS.has(w)) unit = w;
    else if (SIZE_FACTORS[w] != null) size *= SIZE_FACTORS[w];
  });
  // "a" and "an" only count when no other number is given ("half a bowl" = 0.5, "a bowl" = 1).
  // "chapatis (3)" or "dosa x2": a number right after the food counts when none comes before it.
  if (!nums.length && after) {
    const n = after.map(parseNumberToken).find(v => v != null);
    if (n != null) nums.push({ w: String(n), n });
    const w = after.find(isWeightUnit);
    if (n != null && w) grams = WEIGHT_UNITS[w];
    else if (n != null) unit = after.find(x => x in UNIT_FACTORS || PIECE_UNITS.has(x)) || (food.name === 'pizza' ? 'slice' : unit);
  }
  const real = nums.filter(x => x.w !== 'a' && x.w !== 'an');
  const used = real.length ? real : nums;
  let qty = used.length ? used.reduce((p, x) => p * x.n, 1) : null;
  if (grams && qty != null) {
    const total = qty * grams;
    // Your own foods have no known weight, so a weight counts as one serving.
    return { qty: food.custom ? 1 : total / (FOOD_GRAMS[food.name] || UNIT_GRAMS[food.unit] || 150), grams: food.custom ? null : total };
  }
  // "10 almonds": count them one by one.
  if (food.one && qty != null && nums.some(x => x.n >= 1) && (!unit || /^(piece|pc|pcs|nos|no|each)$/.test(unit)) && !(nums.length === 1 && nums[0].w === 'a')) {
    return { qty: qty * size, one: food.one };
  }
  // "1 pizza" is a whole one; "pizza" alone or "2 slices" is not.
  if (food.name === 'pizza' && (!unit || unit === 'whole') && (qty != null || size !== 1 || unit)) {
    return { qty: (qty == null ? 1 : qty) * PIZZA_SLICES * size };
  }
  let factor = 1;
  const isPiece = /^(piece|pc|pcs|nos)$/.test(unit || ''), loose = ['bowl', 'cup', 'serving', 'plate'].includes(food.unit) && !food.custom;
  if (unit === 'slice' && (loose || FRUIT_SLICE.has(food.name))) factor = PIECE_SHARE[food.name] || 0.15;
  else if (isPiece && loose) factor = PIECE_SHARE[food.name] || 0.4;
  else if (unit === 'spoon' && food.unit === 'tsp') factor = 1; // "2 spoons of sugar" means teaspoons
  else if (unit && UNIT_CUPS[unit] != null && UNIT_CUPS[food.unit] != null) factor = UNIT_CUPS[unit] / UNIT_CUPS[food.unit];
  else if (unit === 'plate' && food.unit === 'serving' && !food.custom) factor = 1.5;
  // "a plate of momos" is a usual helping, not one momo
  else if (/^(plate|bowl|serving|portion|box|pack|packet)$/.test(unit || '') && food.unit === 'piece') factor = food.def;
  if (qty == null) qty = unit ? 1 : food.def;
  return { qty: qty * factor * size, shownQty: qty, unit, factor, size };
}

function estimateMeal(text, custom) {
  const index = buildFoodIndex(custom);
  const segments = normalizeMeal(text).replace(/\b7[ -]?up\b/g, 'coke').split(/,|;|\+|&|\n|\bwith\b|\band\b|\bplus\b/i).map(s => s.trim()).filter(Boolean);
  const items = [], unknown = [];
  segments.forEach(seg => {
    const toks = foodTokens(seg);
    if (!toks.length) return;
    const used = new Array(toks.length).fill(false);
    const found = [];
    index.forEach(entry => {
      const L = entry.toks.length;
      if (!L) return;
      for (let i = 0; i + L <= toks.length; i++) {
        let ok = true;
        for (let j = 0; j < L; j++) if (used[i + j] || toks[i + j] !== entry.toks[j]) { ok = false; break; }
        // "chicken 65 g" is a weight, not the dish Chicken 65.
        if (ok && L > 1 && /^\d+$/.test(entry.toks[L - 1]) && isWeightUnit(toks[i + L] || '')) ok = false;
        if (ok) {
          for (let j = 0; j < L; j++) used[i + j] = true;
          found.push({ start: i, end: i + L, food: entry.food });
        }
      }
    });
    if (!found.length) {
      const meaningful = toks.filter(t => !FILLER.has(t) && parseNumberToken(t) == null && !isWeightUnit(t) && !(t in UNIT_FACTORS) && !PIECE_UNITS.has(t) && SIZE_FACTORS[t] == null);
      if (meaningful.length) unknown.push(seg);
      return;
    }
    found.sort((a, b) => a.start - b.start);
    let prevEnd = 0;
    // "chicken 200 g rice 100 g": every amount comes after its food.
    const weightAt = (i) => parseNumberToken(toks[i] || '') != null && isWeightUnit(toks[i + 1] || '');
    const amountsAfter = found[0].start === 0 && found.every(f => weightAt(f.end));
    found.forEach((f, i) => {
      const before = toks.slice(prevEnd, f.start);
      const next = found[i + 1] ? found[i + 1].start : toks.length;
      const after = toks.slice(f.end, Math.min(next, f.end + 2)).filter(t => t !== 'a' && t !== 'an');
      const q = readQuantity(before, f.food, amountsAfter || i === found.length - 1 ? after : null);
      prevEnd = amountsAfter ? f.end + 2 : f.end;
      items.push({ name: f.food.name, qty: q.qty, kcal: Math.round((q.one || f.food.kcal) * q.qty), unit: q.one ? 'piece' : f.food.unit, grams: q.grams || null, custom: !!f.food.custom });
    });
  });
  const total = Math.round(items.reduce((s, x) => s + x.kcal, 0) / 10) * 10;
  return { total, items, unknown, tooHigh: total > MAX_MEAL_KCAL };
}

// The food's own name, without the amount in front: "2 plates idiyappam" -> "idiyappam".
function cleanFoodName(name) {
  const words = String(name || '').replace(/[½¼¾]/g, ' 1/2 ').trim().split(/\s+/).filter(Boolean);
  const isAmount = (w) => {
    const t = singularWord(w.toLowerCase().replace(/^\d+(?:\.\d+)?(?=[a-z])/, ''));
    return parseNumberToken(t) != null || isWeightUnit(t) || t in UNIT_FACTORS || PIECE_UNITS.has(t) || SIZE_FACTORS[t] != null || /^(of|some|and|hundred|dozen)$/.test(t);
  };
  while (words.length > 1 && isAmount(words[0])) words.shift();
  return words.join(' ');
}

function describeItem(it) {
  if (it.grams) return `${Math.round(it.grams)} g ${it.name} (${it.kcal})`;
  const q = Math.round(it.qty * 100) / 100;
  if (it.unit === 'egg') return `${q}-egg ${it.name} (${it.kcal})`;
  const plural = { glass: 'glasses', tsp: 'tsp', tbsp: 'tbsp', half: 'halves', handful: 'handfuls' };
  const unit = it.unit === 'piece' ? '' : ` ${q === 1 ? it.unit : (plural[it.unit] || it.unit + 's')}`;
  return `${q}${unit} ${it.name} (${it.kcal})`;
}

if (typeof module !== 'undefined') module.exports = { estimateMeal, cleanFoodName, FOOD_TABLE, MAX_MEAL_KCAL, describeItem, FOOD_TABLE };
