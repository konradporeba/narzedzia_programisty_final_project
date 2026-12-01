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
  'empty-state', 'reset-day'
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
