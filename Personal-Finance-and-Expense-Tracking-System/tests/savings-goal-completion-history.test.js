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
    targetDate: '2026-12-01',
    description: '',
    ...overrides
  };
}

test('records completedDate when a goal first becomes complete and preserves extra fields', () => {
  const contributions = [{date: '2026-10-01', amountPaise: 50000}];
  const completed = utils.applyGoalCompletionDate(
    makeGoal('g1', {targetPaise: 100000, savedPaise: 100000, contributions}),
    false,
    '2026-11-15'
  );
  assert.equal(completed.completedDate, '2026-11-15');
  assert.equal(completed.contributions, contributions);
});

test('preserves existing completedDate and does not fabricate one for older completed records', () => {
  const existing = makeGoal('done', {
    targetPaise: 100000,
    savedPaise: 100000,
    completedDate: '2025-08-20'
  });
  const preserved = utils.applyGoalCompletionDate(existing, true, '2026-12-28');
  assert.equal(preserved.completedDate, '2025-08-20');

  const legacy = makeGoal('legacy', {targetPaise: 100000, savedPaise: 100000});
  const unchanged = utils.applyGoalCompletionDate(legacy, true, '2026-12-28');
  assert.equal(Object.hasOwn(unchanged, 'completedDate'), false);
});

test('clears stale completedDate when a goal becomes active again', () => {
  const reopened = utils.applyGoalCompletionDate(
    makeGoal('g1', {targetPaise: 200000, savedPaise: 100000, completedDate: '2026-01-10'}),
    true,
    '2026-12-28'
  );
  assert.equal(Object.hasOwn(reopened, 'completedDate'), false);
});

test('ignores invalid currentDate values when marking complete', () => {
  const result = utils.applyGoalCompletionDate(
    makeGoal('g1', {targetPaise: 100000, savedPaise: 100000}),
    false,
    '2026-02-31'
  );
  assert.equal(Object.hasOwn(result, 'completedDate'), false);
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
  const messageEl = {id: id + '-msg', textContent: ''};
  const element = {
    id,
    tagName: tag.toUpperCase(),
    value: '',
    valueAsNumber: NaN,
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
    validity: {stepMismatch: false},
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
      const fullEvent = {preventDefault() {}, currentTarget: element, target: element, ...event};
      for (const fn of listeners.get(type) || []) fn(fullEvent);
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
    querySelector(selector) {
      if (selector === '.form-message') return messageEl;
      return null;
    },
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

function loadApp({accounts, activeEmail, initialStorage = {}}) {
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
  if (activeEmail) sessionStorage.setItem('personal-finance-session-v1', activeEmail);
  for (const [k, v] of Object.entries(initialStorage)) localStorage.setItem(k, v);

  const footer = createElement('footer', 'footer');
  const main = createElement('overview', 'main');
  const document = {
    title: '',
    body: createElement('body', 'body'),
    getElementById(id) { return findById(main, id) || getEl(id); },
    createElement(tag) { return createElement('', tag); },
    querySelector(selector) {
      if (selector === 'footer') return footer;
      if (selector === '.app-layout main') return main;
      return null;
    },
    querySelectorAll() { return []; }
  };
  const window = {location: {hash: '#savings'}, addEventListener() {}, dispatchEvent() {}};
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
  return {sandbox, getEl, localStorage, sessionStorage, main};
}

test('separates active and completed goals, handles legacy records, records completion dates on contribution/edit, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-savings-goals-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-savings-goals-v1:' + encodeURIComponent('bob@example.com');
  const aliceGoals = [
    makeGoal('active-1', {name: 'Bike', targetPaise: 100000, savedPaise: 60000, targetDate: '2027-06-01'}),
    makeGoal('done-dated', {name: 'Phone', targetPaise: 500000, savedPaise: 500000, targetDate: '2026-03-01', completedDate: '2026-02-14'}),
    makeGoal('done-legacy', {name: 'Headphones', targetPaise: 150000, savedPaise: 150000, targetDate: '2025-11-01'})
  ];
  const bobGoals = [
    makeGoal('bob-done', {name: 'Laptop', targetPaise: 800000, savedPaise: 800000, targetDate: '2026-05-01', completedDate: '2026-04-20'})
  ];

  const app = loadApp({
    accounts,
    activeEmail: 'alice@example.com',
    initialStorage: {
      [aliceKey]: JSON.stringify(aliceGoals),
      [bobKey]: JSON.stringify(bobGoals)
    }
  });
  const {sandbox, getEl, localStorage, sessionStorage, main} = app;

  const activeList = findById(main, 'goal-list');
  const completedList = findById(main, 'completed-goal-list');
  assert.ok(findById(main, 'completed-goals-section'));
  assert.deepEqual(activeList.children.map(c => c.getAttribute('aria-labelledby')), ['goal-title-active-1']);
  assert.deepEqual(completedList.children.map(c => c.getAttribute('aria-labelledby')), ['goal-title-done-dated', 'goal-title-done-legacy']);

  const datedText = collectText(completedList.children[0]);
  assert.match(datedText, /Phone/);
  assert.match(datedText, /5,000/);
  assert.match(datedText, /Completed on: 14 Feb 2026/);

  const legacyText = collectText(completedList.children[1]);
  assert.match(legacyText, /Headphones/);
  assert.match(legacyText, /1,500/);
  assert.match(legacyText, /Completed on: Not recorded/);

  // Complete active goal via contribution form and verify completionDate is recorded
  const todayIso = sandbox.localIsoDate();
  sandbox.openContributionDialog(aliceGoals[0]);
  getEl('contribution-amount').value = '400';
  getEl('contribution-amount').valueAsNumber = 400;
  getEl('contribution-form').dispatchEvent('submit');

  const afterContribution = JSON.parse(localStorage.getItem(aliceKey));
  const bike = afterContribution.find(g => g.id === 'active-1');
  assert.equal(bike.savedPaise, 100000);
  assert.equal(bike.completedDate, todayIso);
  assert.equal(findById(main, 'completed-goal-list').children.length, 3);
  assert.match(collectText(findById(main, 'goal-list')), /No active savings goals\./);

  // Editing an already-completed goal preserves its original completedDate
  const phone = afterContribution.find(g => g.id === 'done-dated');
  sandbox.openGoalEditor(phone);
  getEl('goal-name').value = 'Phone Pro';
  getEl('goal-target').value = '5000';
  getEl('goal-target').valueAsNumber = 5000;
  getEl('goal-saved').value = '5000';
  getEl('goal-saved').valueAsNumber = 5000;
  getEl('goal-date').value = '2026-03-01';
  getEl('goal-description').value = 'Updated description';
  getEl('goal-form').dispatchEvent('submit');

  const afterEdit = JSON.parse(localStorage.getItem(aliceKey));
  assert.equal(afterEdit.find(g => g.id === 'done-dated').completedDate, '2026-02-14');
  assert.equal(afterEdit.find(g => g.id === 'done-dated').name, 'Phone Pro');

  // Invalid completedDate in storage is rejected by readSavingsGoals
  localStorage.setItem(aliceKey, JSON.stringify([makeGoal('bad', {completedDate: '2026-02-31'})]));
  assert.throws(() => sandbox.readSavingsGoals({email: 'alice@example.com'}));

  // Account isolation: Bob sees only Bob's completed goal
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#savings');
  assert.deepEqual(
    findById(main, 'completed-goal-list').children.map(c => c.getAttribute('aria-labelledby')),
    ['goal-title-bob-done']
  );
  assert.match(collectText(findById(main, 'completed-goal-list')), /Laptop/);
  assert.doesNotMatch(collectText(findById(main, 'completed-goal-list')), /Phone Pro/);
});
