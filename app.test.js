'use strict';

// Example unit test (Node built-in test runner; CI runs `node --test`).
// Loads the unmodified app.js with a minimal DOM stub and verifies that
// adding a food updates the daily total. No framework, no extra files.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ELEMENT_IDS = [
  'today', 'total', 'goal-display', 'remaining', 'remaining-label',
  'progress', 'progress-fill', 'goal-form', 'goal', 'add-form',
  'food-name', 'calories', 'meal', 'form-error', 'entries',
  'empty-state', 'reset-day', 'predefined', 'add-predefined',
  'calorie-needs', 'calorie-needs-form', 'needs-age', 'needs-sex',
  'needs-lifestyle', 'needs-weight', 'needs-height', 'calorie-needs-result'
];

function makeEl(id) {
  return {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
    open: false,      // for <details> sections
    style: {},
    _listeners: {},
    _attrs: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    focus() {},
    reset() {},
    closest() { return null; }
  };
}

function loadApp(existingStore) {
  const registry = Object.fromEntries(ELEMENT_IDS.map((id) => [id, makeEl(id)]));
  const store = existingStore || new Map();

  global.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    crypto: require('node:crypto').webcrypto,
    confirm: () => true
  };
  global.document = {
    readyState: 'complete',
    getElementById: (id) => registry[id] || null,
    addEventListener() {}
  };

  delete require.cache[require.resolve('./app.js')];
  require('./app.js'); // runs init() against the stub DOM

  return registry;
}

test('adding a food updates the daily calorie total', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];

  // starts empty
  assert.equal($('total').textContent, '0');

  // add 250 kcal
  $('food-name').value = 'Chicken salad';
  $('calories').value = '250';
  $('meal').value = 'Lunch';

  const onSubmit = ($('add-form')._listeners.submit || [])[0];
  assert.ok(onSubmit, 'add-form has a submit handler');
  onSubmit({ preventDefault() {} });

  assert.equal($('total').textContent, '250');
});


test('predefined products dropdown is populated', () => {
  const registry = loadApp();
  const html = registry['predefined'].innerHTML;

  assert.match(html, /Choose a product/);
  assert.match(html, /value="egg"/);
  assert.ok(html.includes('Egg'), 'Egg listed');
  assert.ok(html.includes('78 kcal'), 'exact calories shown for egg');
  assert.match(html, /value="chicken-breast"/);
});

test('adding a predefined product adds an entry with exact calories', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];

  $('meal').value = 'Breakfast';
  $('predefined').value = 'egg';

  const onClick = ($('add-predefined')._listeners.click || [])[0];
  assert.ok(onClick, 'add-predefined has a click handler');
  onClick();

  assert.equal($('total').textContent, '78');            // exact predefined calories
  assert.ok($('entries').innerHTML.includes('Egg'));     // entry rendered
  assert.ok($('entries').innerHTML.includes('Breakfast')); // chosen meal applied
  assert.equal($('predefined').value, '');               // dropdown reset
});

test('adding a predefined product uses the defined calories (not a typed amount)', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];

  // a stray value in the manual calories field must not affect predefined adds
  $('calories').value = '9999';
  $('predefined').value = 'chicken-breast';

  const onClick = ($('add-predefined')._listeners.click || [])[0];
  onClick();

  assert.equal($('total').textContent, '165'); // 100 g cooked chicken breast
});

test('unknown predefined value is ignored', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];

  $('predefined').value = 'not-a-real-product';
  const onClick = ($('add-predefined')._listeners.click || [])[0];
  onClick();

  assert.equal($('total').textContent, '0');
});


// --- Daily calorie needs (Mifflin-St Jeor + activity multiplier) ---

function submitNeeds(registry, fields) {
  const $ = (id) => registry[id];
  $('needs-age').value = fields.age;
  $('needs-sex').value = fields.sex;
  $('needs-lifestyle').value = fields.lifestyle;
  $('needs-weight').value = fields.weightKg;
  $('needs-height').value = fields.heightCm;
  const onSubmit = ($('calorie-needs-form')._listeners.submit || [])[0];
  assert.ok(onSubmit, 'calorie-needs-form has a submit handler');
  onSubmit({ preventDefault() {} });
}

const num = (s) => Number(String(s).replace(/,/g, ''));

test('calorie needs: male, moderate -> correct TDEE and sets goal', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];

  // Mifflin-St Jeor: (10*80 + 6.25*180 - 5*30 + 5) * 1.55 = 2759
  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });

  assert.equal(num($('goal-display').textContent), 2759); // goal updated
  assert.equal($('goal').value, '2759');                  // goal input synced
  assert.equal($('calorie-needs-result').hidden, false);  // result shown
  assert.match($('calorie-needs-result').textContent, /2,759 kcal/);
});

test('calorie needs: female, sedentary -> correct TDEE', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];

  // (10*60 + 6.25*165 - 5*25 - 161) * 1.2 = 1614.3 -> 1614
  submitNeeds(registry, { age: '25', sex: 'female', lifestyle: 'sedentary', weightKg: '60', heightCm: '165' });

  assert.equal(num($('goal-display').textContent), 1614);
  assert.equal($('goal').value, '1614');
});

test('calorie needs: lifestyle multiplier changes result', () => {
  const sedentary = loadApp();
  submitNeeds(sedentary, { age: '30', sex: 'male', lifestyle: 'sedentary', weightKg: '80', heightCm: '180' });
  const active = loadApp();
  submitNeeds(active, { age: '30', sex: 'male', lifestyle: 'very-active', weightKg: '80', heightCm: '180' });

  // BMR 1780; *1.2 = 2136 vs *1.9 = 3382
  assert.equal(num(sedentary['goal-display'].textContent), 2136);
  assert.equal(num(active['goal-display'].textContent), 3382);
});

test('calorie needs: invalid input is rejected and goal unchanged', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];
  const before = num($('goal-display').textContent);

  submitNeeds(registry, { age: '0', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });

  assert.equal(num($('goal-display').textContent), before);   // goal not changed
  assert.equal($('calorie-needs-result').hidden, false);      // message shown
  assert.match($('calorie-needs-result').textContent, /Please enter/);
});

// --- Calorie needs: first step + collapsible + recalculation ---

test('calorie needs section is moved first and is collapsible in index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

  const calorieIdx = html.indexOf('<section class="card calorie-needs"');
  assert.notEqual(calorieIdx, -1, 'calorie needs section exists');

  // first step of the app: first section rendered after the header
  const headerEnd = html.indexOf('</header>');
  assert.notEqual(headerEnd, -1, 'header exists');
  const firstSectionIdx = html.indexOf('<section', headerEnd);
  assert.equal(firstSectionIdx, calorieIdx, 'calorie needs is the first section after the header');

  // ...and comes before every other section
  const summaryIdx = html.indexOf('<section class="card summary"');
  const addIdx = html.indexOf('<section class="card" aria-label="Add food"');
  const todayIdx = html.indexOf('<section class="card" aria-label="Foods eaten today"');
  assert.ok(calorieIdx < summaryIdx, 'calorie needs comes before summary');
  assert.ok(calorieIdx < addIdx, 'calorie needs comes before add-food');
  assert.ok(calorieIdx < todayIdx, "calorie needs comes before today's foods");

  const sectionEnd = html.indexOf('</section>', calorieIdx);
  const section = html.slice(calorieIdx, sectionEnd);

  // title unchanged
  assert.match(section, /<h2>Calculate your daily calorie needs<\/h2>/);
  assert.match(section, /Calculate your daily calorie needs/);

  // collapsible: native <details>/<summary>, starts expanded
  assert.match(section, /<details[^>]*id="calorie-needs"/);
  assert.match(section, /<details[^>]*\bopen\b/);
  assert.match(section, /<summary[\s\S]*?Calculate your daily calorie needs[\s\S]*?<\/summary>/);

  // form fields still inside the foldable section
  for (const id of ['calorie-needs-form', 'needs-age', 'needs-sex', 'needs-lifestyle', 'needs-weight', 'needs-height']) {
    assert.ok(section.includes(`id="${id}"`), `${id} inside calorie needs section`);
  }
});

test('calorie needs starts expanded; folds once calculated + goal set', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];
  const needs = $('calorie-needs');

  assert.equal(needs.open, true, 'section starts unfolded for first-time users');

  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });

  // calculated + goal set
  assert.equal(num($('goal-display').textContent), 2759);
  assert.equal($('goal').value, '2759');
  assert.equal($('calorie-needs-result').hidden, false);
  assert.match($('calorie-needs-result').textContent, /2,759 kcal/);
  assert.match($('calorie-needs-result').textContent, /Daily goal set/);

  // section folded
  assert.equal(needs.open, false, 'section folded after calculation + goal set');
});

test('folded calorie needs section can be reopened + recalculated at any time', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];
  const needs = $('calorie-needs');

  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });
  assert.equal(needs.open, false);

  // entered values are retained inside the folded section for recalculation
  assert.equal($('needs-age').value, '30');
  assert.equal($('needs-sex').value, 'male');
  assert.equal($('needs-lifestyle').value, 'moderate');
  assert.equal($('needs-weight').value, '80');
  assert.equal($('needs-height').value, '180');

  // reopen (summary stays clickable at any time) + recalculate with a change
  needs.open = true;
  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '90', heightCm: '180' });

  // BMR 1880 * 1.55 = 2914
  assert.equal(num($('goal-display').textContent), 2914, 'goal recalculated');
  assert.equal($('goal').value, '2914', 'goal input synced');
  assert.equal(needs.open, false, 'section re-folds after recalculation');
  assert.match($('calorie-needs-result').textContent, /2,914 kcal/);

  // reopening does not trigger any reset; unrelated renders don't re-fold it
  needs.open = true;
  $('food-name').value = 'Apple';
  $('calories').value = '95';
  $('meal').value = 'Snack';
  const onAdd = ($('add-form')._listeners.submit || [])[0];
  onAdd({ preventDefault() {} });
  assert.equal(needs.open, true, 'unrelated renders leave user-expanded section open');
});

test('calorie needs recalculation with invalid input keeps section open + goal unchanged + error', () => {
  const registry = loadApp();
  const $ = (id) => registry[id];
  const needs = $('calorie-needs');

  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });
  assert.equal(needs.open, false);
  assert.equal(num($('goal-display').textContent), 2759);

  // reopen to recalculate, then submit invalid data
  needs.open = true;
  submitNeeds(registry, { age: '0', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });

  assert.equal(needs.open, true, 'section stays expanded to fix invalid input');
  assert.equal(num($('goal-display').textContent), 2759, 'goal unchanged');
  assert.equal($('goal').value, '2759', 'goal input unchanged');
  assert.equal($('calorie-needs-result').hidden, false, 'error shown');
  assert.match($('calorie-needs-result').textContent, /Please enter/);

  // recovering with valid input folds it again
  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });
  assert.equal(needs.open, false);
  assert.equal($('calorie-needs-result').textContent.includes('Please enter'), false);
});

test('calorie needs completed + fields persist across reload; stays folded; can recalculate', () => {
  const store = new Map();

  let registry = loadApp(store);
  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180' });
  assert.equal(registry['calorie-needs'].open, false);

  // what was saved
  const saved = JSON.parse(store.get('calorie-intake-v1'));
  assert.equal(saved.calorieNeeds.completed, true);
  assert.equal(saved.calorieNeeds.result, 2759);
  assert.deepEqual(saved.calorieNeeds.fields, {
    age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '80', heightCm: '180'
  });

  // reload with the same localStorage
  registry = loadApp(store);
  const $ = (id) => registry[id];

  assert.equal($('calorie-needs').open, false, 'stays folded once calculated + goal set');
  assert.equal($('goal').value, '2759');
  assert.equal(num($('goal-display').textContent), 2759);
  assert.equal($('calorie-needs-result').hidden, false);
  assert.match($('calorie-needs-result').textContent, /2,759 kcal/);

  // fields prefilled
  assert.equal($('needs-age').value, '30');
  assert.equal($('needs-sex').value, 'male');
  assert.equal($('needs-lifestyle').value, 'moderate');
  assert.equal($('needs-weight').value, '80');
  assert.equal($('needs-height').value, '180');

  // recalculate any time
  $('calorie-needs').open = true;
  submitNeeds(registry, { age: '30', sex: 'male', lifestyle: 'moderate', weightKg: '90', heightCm: '180' });
  assert.equal(num($('goal-display').textContent), 2914);
  assert.equal($('calorie-needs').open, false);
});

test('calorie needs: saved invalid/legacy state falls back safely; starts expanded', () => {
  const store = new Map();
  store.set('calorie-intake-v1', JSON.stringify({ goal: 1800, days: {}, calorieNeeds: { completed: 'yes', result: 'nope', fields: { sex: 'alien', lifestyle: 'nope', age: 30 } } }));

  const registry = loadApp(store);
  const $ = (id) => registry[id];

  assert.equal($('calorie-needs').open, true);          // completed flag not truthy 'true'
  assert.equal($('goal').value, '1800');                // existing goal preserved
  assert.equal($('needs-sex').value, 'female');         // invalid sex falls back
  assert.equal($('needs-lifestyle').value, 'moderate'); // invalid lifestyle falls back
  assert.equal($('needs-age').value, '30');             // number prefilled as string
  assert.equal($('needs-weight').value, '');
  assert.equal($('needs-height').value, '');
});
