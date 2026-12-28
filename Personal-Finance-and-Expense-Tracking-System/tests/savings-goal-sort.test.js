'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../finance-utils.js');

const root = path.resolve(__dirname, '..');

function makeGoal(id, overrides = {}) {
  return {
    id,
    name: 'Goal ' + id,
    targetPaise: 100000,
    savedPaise: 0,
    targetDate: '2026-06-01',
    description: '',
    ...overrides
  };
}

function ids(list) {
  return list.map(g => g.id);
}

test('preserves original order for default and unknown sort options without mutating input', () => {
  const goals = [
    makeGoal('a', {targetPaise: 500000, savedPaise: 100000, targetDate: '2027-01-01'}),
    makeGoal('b', {targetPaise: 200000, savedPaise: 200000, targetDate: '2026-03-01'}),
    makeGoal('c', {targetPaise: 300000, savedPaise: 150000, targetDate: '2026-09-01'})
  ];
  const snapshot = JSON.stringify(goals);
  const def = utils.sortSavingsGoals(goals, 'default');
  const unknown = utils.sortSavingsGoals(goals, 'nonexistent');
  assert.deepEqual(ids(def), ['a', 'b', 'c']);
  assert.deepEqual(ids(unknown), ['a', 'b', 'c']);
  assert.notEqual(def, goals);
  assert.equal(JSON.stringify(goals), snapshot);
  assert.deepEqual(utils.sortSavingsGoals(null, 'progress-desc'), []);
});

test('sorts by progress highest/lowest first and keeps completed goals strictly ahead of near-complete active goals', () => {
  const goals = [
    makeGoal('zero', {targetPaise: 100000, savedPaise: 0}),
    makeGoal('near', {targetPaise: 100000, savedPaise: 99900}),
    makeGoal('half', {targetPaise: 200000, savedPaise: 100000}),
    makeGoal('done', {targetPaise: 50000, savedPaise: 50000}),
    makeGoal('over', {targetPaise: 40000, savedPaise: 45000})
  ];
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'progress-desc')), ['done', 'over', 'near', 'half', 'zero']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'progress-asc')), ['zero', 'half', 'near', 'done', 'over']);
});

test('sorts by target amount and remaining amount accurately', () => {
  const goals = [
    makeGoal('a', {targetPaise: 500000, savedPaise: 100000}), // remaining 400000
    makeGoal('b', {targetPaise: 200000, savedPaise: 200000}), // remaining 0
    makeGoal('c', {targetPaise: 800000, savedPaise: 700000}), // remaining 100000
    makeGoal('d', {targetPaise: 300000, savedPaise: 50000})   // remaining 250000
  ];
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'target-desc')), ['c', 'a', 'd', 'b']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'target-asc')), ['b', 'd', 'a', 'c']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'remaining-asc')), ['b', 'c', 'd', 'a']);
});

test('sorts stably when values are equal', () => {
  const goals = [
    makeGoal('first', {targetPaise: 100000, savedPaise: 50000, targetDate: '2026-08-15'}),
    makeGoal('second', {targetPaise: 100000, savedPaise: 50000, targetDate: '2026-08-15'}),
    makeGoal('third', {targetPaise: 200000, savedPaise: 100000, targetDate: '2026-08-15'})
  ];
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'progress-desc')), ['first', 'second', 'third']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'progress-asc')), ['first', 'second', 'third']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'target-desc')), ['third', 'first', 'second']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'target-asc')), ['first', 'second', 'third']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'date-asc')), ['first', 'second', 'third']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'date-desc')), ['first', 'second', 'third']);
});

test('handles missing and invalid target dates safely by placing them last in stable order', () => {
  const goals = [
    makeGoal('missing', {targetDate: ''}),
    makeGoal('late', {targetDate: '2028-12-31'}),
    makeGoal('invalid', {targetDate: '2026-02-31'}),
    makeGoal('early', {targetDate: '2026-01-10'}),
    makeGoal('absent', {targetDate: undefined})
  ];
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'date-asc')), ['early', 'late', 'missing', 'invalid', 'absent']);
  assert.deepEqual(ids(utils.sortSavingsGoals(goals, 'date-desc')), ['late', 'early', 'missing', 'invalid', 'absent']);
});

test('handles zero, negative, NaN, and malformed amounts safely without throwing', () => {
  const goals = [
    makeGoal('zeroTarget', {targetPaise: 0, savedPaise: 0}),
    makeGoal('validLow', {targetPaise: 100000, savedPaise: 25000}),
    makeGoal('negTarget', {targetPaise: -5000, savedPaise: 1000}),
    makeGoal('nanTarget', {targetPaise: Number.NaN, savedPaise: 0}),
    makeGoal('validDone', {targetPaise: 50000, savedPaise: 50000}),
    makeGoal('negSaved', {targetPaise: 200000, savedPaise: -100}),
    null
  ];
  const byProgressDesc = utils.sortSavingsGoals(goals, 'progress-desc');
  assert.equal(byProgressDesc[0].id, 'validDone');
  assert.equal(byProgressDesc[1].id, 'validLow');
  assert.deepEqual(
    byProgressDesc.slice(2).map(g => (g ? g.id : null)),
    ['zeroTarget', 'negTarget', 'nanTarget', 'negSaved', null]
  );

  const byProgressAsc = utils.sortSavingsGoals(goals, 'progress-asc');
  assert.equal(byProgressAsc[0].id, 'validLow');
  assert.equal(byProgressAsc[1].id, 'validDone');

  const byTargetDesc = utils.sortSavingsGoals(goals, 'target-desc');
  assert.deepEqual(byTargetDesc.slice(0, 3).map(g => g.id), ['negSaved', 'validLow', 'validDone']);

  const byRemainingAsc = utils.sortSavingsGoals(goals, 'remaining-asc');
  assert.deepEqual(byRemainingAsc.slice(0, 2).map(g => g.id), ['validDone', 'validLow']);
});

function createStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
}

function createElement(id, tag = 'div') {
  const listeners = new Map();
  const children = [];
  const classSet = new Set();
  const attrs = new Map();
  const element = {
    id,
    tagName: tag.toUpperCase(),
    value: '',
    textContent: '',
    hidden: false,
    disabled: false,
    checked: false,
    open: false,
    selectedIndex: 0,
    style: {},
    dataset: {},
    files: [],
    options: [],
    onclick: null,
    onchange: null,
    onsubmit: null,
    oninput: null,
    get childElementCount() { return children.length; },
    get children() { return children; },
    get className() { return [...classSet].join(' '); },
    set className(value) {
      classSet.clear();
      String(value || '').split(/\s+/).filter(Boolean).forEach(c => classSet.add(c));
    },
    classList: {
      add(...names) { names.forEach(n => classSet.add(n)); },
      remove(...names) { names.forEach(n => classSet.delete(n)); },
      toggle(name, force) {
        const next = force === undefined ? !classSet.has(name) : Boolean(force);
        if (next) classSet.add(name); else classSet.delete(name);
        return next;
      },
      contains(name) { return classSet.has(name); }
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
    append(...nodes) {
      for (const child of nodes) {
        if (child && typeof child === 'object') child.parentNode = element;
        children.push(child);
      }
    },
    replaceChildren(...nodes) {
      children.length = 0;
      element.append(...nodes);
    },
    add(option) { element.options.push(option); children.push(option); },
    remove() {
      if (!element.parentNode) return;
      const idx = element.parentNode.children.indexOf(element);
      if (idx >= 0) element.parentNode.children.splice(idx, 1);
      element.parentNode = null;
    },
    reset() {},
    focus() {},
    click() {
      if (element.onclick) element.onclick({preventDefault() {}, currentTarget: element});
      element.dispatchEvent('click', {preventDefault() {}, target: element, currentTarget: element});
    },
    showModal() { element.open = true; },
    close() {
      if (!element.open) return;
      element.open = false;
      element.dispatchEvent('close', {});
    },
    setAttribute(name, val) { attrs.set(name, String(val)); },
    getAttribute(name) { return attrs.get(name) ?? null; },
    removeAttribute(name) { attrs.delete(name); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; }
  };
  return element;
}

function findById(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children || []) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

function collectText(el) {
  let text = el.textContent || '';
  for (const child of el.children || []) text += ' ' + collectText(child);
  return text;
}

test('app savings dashboard renders sort options, reorders cards without modifying storage, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceGoalsKey = 'personal-finance-savings-goals-v1:' + encodeURIComponent('alice@example.com');
  const bobGoalsKey = 'personal-finance-savings-goals-v1:' + encodeURIComponent('bob@example.com');
  const aliceGoals = [
    makeGoal('g1', {name: 'Car', targetPaise: 500000, savedPaise: 100000, targetDate: '2027-05-01'}),
    makeGoal('g2', {name: 'Emergency', targetPaise: 200000, savedPaise: 200000, targetDate: '2026-04-01'}),
    makeGoal('g3', {name: 'Trip', targetPaise: 300000, savedPaise: 150000, targetDate: '2026-09-01'})
  ];
  const bobGoals = [
    makeGoal('b1', {name: 'Laptop', targetPaise: 400000, savedPaise: 50000, targetDate: '2026-12-01'})
  ];

  const elements = new Map();
  const getEl = id => {
    if (!elements.has(id)) elements.set(id, createElement(id));
    return elements.get(id);
  };
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) getEl(match[1]);

  const localStorage = createStorage();
  const sessionStorage = createStorage();
  localStorage.setItem('personal-finance-accounts-v1', JSON.stringify(accounts));
  sessionStorage.setItem('personal-finance-session-v1', 'alice@example.com');
  localStorage.setItem(aliceGoalsKey, JSON.stringify(aliceGoals));
  localStorage.setItem(bobGoalsKey, JSON.stringify(bobGoals));
  const aliceBefore = localStorage.getItem(aliceGoalsKey);
  const bobBefore = localStorage.getItem(bobGoalsKey);

  const footer = createElement('footer', 'footer');
  const main = createElement('overview', 'main');
  const document = {
    title: '',
    body: createElement('body', 'body'),
    getElementById(id) {
      return findById(main, id) || getEl(id);
    },
    createElement(tag) { return createElement('', tag); },
    querySelector(selector) {
      if (selector === 'footer') return footer;
      if (selector === '.app-layout main') return main;
      return null;
    },
    querySelectorAll() { return []; }
  };
  const window = {
    location: {hash: '#savings'},
    addEventListener() {},
    dispatchEvent() {}
  };
  function Option(text, value) { return {text, value: value ?? text}; }

  const sandbox = {
    console, Date, Math, JSON, Map, Set, Array, Object, String, Number, Boolean, RegExp, Error, RangeError, Promise,
    encodeURIComponent, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    URL: {createObjectURL: () => 'blob:mock', revokeObjectURL: () => {}},
    Blob: class MockBlob {},
    Option,
    FinanceUtils: utils,
    renderSpendingInsights: () => createElement('insights', 'section'),
    localStorage, sessionStorage, document, window,
    alert() {}, confirm: () => true
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sandbox, {filename: 'app.js'});

  const sortSelect = findById(main, 'goal-sort');
  const list = findById(main, 'goal-list');
  const completedList = findById(main, 'completed-goal-list');
  assert.ok(sortSelect);
  assert.ok(completedList);
  assert.equal(sortSelect.value, 'default');
  assert.deepEqual(sortSelect.options.map(o => o.text), [
    'Default order',
    'Progress: Highest First',
    'Progress: Lowest First',
    'Target Amount: Highest First',
    'Target Amount: Lowest First',
    'Remaining Amount: Lowest First',
    'Target Date: Earliest First',
    'Target Date: Latest First'
  ]);

  const cardOrder = (el = list) => el.children.map(card => card.getAttribute('aria-labelledby'));
  assert.deepEqual(cardOrder(list), ['goal-title-g1', 'goal-title-g3']);
  assert.deepEqual(cardOrder(completedList), ['goal-title-g2']);

  sortSelect.value = 'progress-desc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(list), ['goal-title-g3', 'goal-title-g1']);
  assert.deepEqual(cardOrder(completedList), ['goal-title-g2']);
  assert.match(collectText(completedList.children[0]), /Completed/);
  assert.match(collectText(list.children[0]), /In progress/);

  sortSelect.value = 'target-desc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(list), ['goal-title-g1', 'goal-title-g3']);
  assert.deepEqual(cardOrder(completedList), ['goal-title-g2']);

  sortSelect.value = 'remaining-asc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(list), ['goal-title-g3', 'goal-title-g1']);
  assert.deepEqual(cardOrder(completedList), ['goal-title-g2']);

  sortSelect.value = 'date-asc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(list), ['goal-title-g3', 'goal-title-g1']);
  assert.deepEqual(cardOrder(completedList), ['goal-title-g2']);

  sortSelect.value = 'date-desc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(list), ['goal-title-g1', 'goal-title-g3']);
  assert.deepEqual(cardOrder(completedList), ['goal-title-g2']);

  // Sorting never mutates stored data
  assert.equal(localStorage.getItem(aliceGoalsKey), aliceBefore);
  assert.equal(localStorage.getItem(bobGoalsKey), bobBefore);

  // Account switch resets sort selection to default and isolates goals
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#savings');
  const bobSortSelect = findById(main, 'goal-sort');
  const bobList = findById(main, 'goal-list');
  assert.equal(bobSortSelect.value, 'default');
  assert.deepEqual(bobList.children.map(card => card.getAttribute('aria-labelledby')), ['goal-title-b1']);
});
