'use strict';

// Example unit test (Node built-in test runner; CI runs `node --test`).
// Loads the unmodified app.js with a minimal DOM stub and verifies that
// adding a food updates the daily total. No framework, no extra files.

const test = require('node:test');
const assert = require('node:assert/strict');

const ELEMENT_IDS = [
  'today', 'total', 'goal-display', 'remaining', 'remaining-label',
  'progress', 'progress-fill', 'goal-form', 'goal', 'add-form',
  'food-name', 'calories', 'meal', 'form-error', 'entries',
  'empty-state', 'reset-day', 'predefined', 'add-predefined'
];

function makeEl(id) {
  return {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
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

function loadApp() {
  const registry = Object.fromEntries(ELEMENT_IDS.map((id) => [id, makeEl(id)]));
  const store = new Map();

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
