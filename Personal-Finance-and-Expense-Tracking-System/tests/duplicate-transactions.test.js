'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../finance-utils.js');

const root = path.resolve(__dirname, '..');

function makeRow(overrides = {}) {
  return {
    date: '2026-12-10',
    note: 'Coffee Shop',
    group: 'Food',
    type: 'Expense',
    value: 25000,
    ...overrides
  };
}

test('identifies potential duplicates using date, amount, category, and normalized description', () => {
  const rows = [
    makeRow({date: '2026-12-10', note: '  Coffee   Shop  ', group: 'Food', value: 25000}),
    makeRow({date: '2026-12-10', note: 'coffee shop', group: 'Food', value: 25000}),
    makeRow({date: '2026-12-10', note: 'COFFEE   shop', group: 'Food', value: 25000}),
    makeRow({date: '2026-12-15', note: 'Metro Pass', group: 'Transport', value: 120000}),
    makeRow({date: '2026-12-15', note: 'metro pass', group: 'Transport', value: 120000}),
    makeRow({date: '2026-12-12', note: 'Unique Meal', group: 'Food', value: 50000})
  ];
  const snapshot = JSON.stringify(rows);

  const groups = utils.findDuplicateTransactions(rows);
  assert.equal(groups.length, 2);
  // Sorted newest date first
  assert.equal(groups[0].date, '2026-12-15');
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[0].items[0].row, rows[3]);
  assert.equal(groups[0].items[1].row, rows[4]);

  assert.equal(groups[1].date, '2026-12-10');
  assert.equal(groups[1].items.length, 3);
  assert.deepEqual(groups[1].items.map(item => item.index), [0, 1, 2]);

  // Dismissed groups are omitted without mutating source rows
  const filtered = utils.findDuplicateTransactions(rows, new Set([groups[0].key]));
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].date, '2026-12-10');

  assert.equal(JSON.stringify(rows), snapshot);
});

test('does not flag legitimate repeated transactions across different dates, amounts, categories, or descriptions', () => {
  const rows = [
    makeRow({date: '2026-12-01', note: 'Coffee Shop', group: 'Food', value: 25000}),
    makeRow({date: '2026-12-02', note: 'Coffee Shop', group: 'Food', value: 25000}),
    makeRow({date: '2026-12-01', note: 'Coffee Shop', group: 'Food', value: 30000}),
    makeRow({date: '2026-12-01', note: 'Coffee Shop', group: 'Shopping', value: 25000}),
    makeRow({date: '2026-12-01', note: 'Tea Shop', group: 'Food', value: 25000})
  ];
  const snapshot = JSON.stringify(rows);
  assert.deepEqual(utils.findDuplicateTransactions(rows), []);
  assert.equal(JSON.stringify(rows), snapshot);
});

test('safely skips missing fields and malformed records without throwing or mutating', () => {
  const rows = [
    null,
    undefined,
    'bad',
    [],
    {date: '2026-02-31', note: 'Coffee', group: 'Food', value: 1000},
    {date: '2026-12-01', note: '   ', group: 'Food', value: 1000},
    {date: '2026-12-01', note: 'Coffee', group: '', value: 1000},
    {date: '2026-12-01', note: 'Coffee', group: 'Food', value: 0},
    {date: '2026-12-01', note: 'Coffee', group: 'Food', value: -500},
    {date: '2026-12-01', note: 'Coffee', group: 'Food', value: 12.5},
    {date: '2026-12-01', note: 123, group: 'Food', value: 1000},
    makeRow({date: '2026-12-05', note: 'Snack', group: 'Food', value: 5000}),
    makeRow({date: '2026-12-05', note: 'snack', group: 'Food', value: 5000})
  ];
  const snapshot = JSON.stringify(rows);
  const groups = utils.findDuplicateTransactions(rows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].date, '2026-12-05');
  assert.deepEqual(utils.findDuplicateTransactions(null), []);
  assert.deepEqual(utils.findDuplicateTransactions('invalid'), []);
  assert.equal(JSON.stringify(rows), snapshot);
});

function createStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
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
    add(option) {
      if (!element.options.length) element.value = option.value;
      element.options.push(option);
      children.push(option);
    },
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

function findAll(node, predicate, out = []) {
  if (!node) return out;
  if (predicate(node)) out.push(node);
  for (const child of node.children || []) findAll(child, predicate, out);
  return out;
}

function collectText(el) {
  let text = el.textContent || '';
  for (const child of el.children || []) text += ' ' + collectText(child);
  return text;
}

test('app overview reviews potential duplicates side by side, supports keep both, requires delete confirmation, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-v1:' + encodeURIComponent('bob@example.com');

  const aliceData = {
    rows: [
      makeRow({date: '2026-12-10', note: 'Lunch  Cafe', group: 'Food', value: 45000, recurringTransactionId: 'rec-1', occurrenceId: 'rec-1:2026-12-10'}),
      makeRow({date: '2026-12-10', note: 'lunch cafe', group: 'Food', value: 45000}),
      makeRow({date: '2026-12-01', note: 'Bus', group: 'Transport', value: 5000}),
      makeRow({date: '2026-12-02', note: 'Bus', group: 'Transport', value: 5000})
    ],
    limits: {}
  };
  const bobData = {
    rows: [
      makeRow({date: '2026-12-08', note: 'Bob Coffee', group: 'Food', value: 20000}),
      makeRow({date: '2026-12-08', note: 'bob coffee', group: 'Food', value: 20000})
    ],
    limits: {}
  };

  const elements = new Map();
  const getEl = id => {
    if (!elements.has(id)) elements.set(id, createElement(id));
    return elements.get(id);
  };
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) getEl(match[1]);

  const localStorage = createStorage({
    'personal-finance-accounts-v1': JSON.stringify(accounts),
    [aliceKey]: JSON.stringify(aliceData),
    [bobKey]: JSON.stringify(bobData)
  });
  const sessionStorage = createStorage({
    'personal-finance-session-v1': 'alice@example.com'
  });

  const confirmCalls = [];
  let confirmResult = false;
  const footer = createElement('footer', 'footer');
  const main = createElement('overview', 'main');
  const document = {
    title: '',
    body: createElement('body', 'body'),
    getElementById(id) { return getEl(id); },
    createElement(tag) { return createElement('', tag); },
    querySelector(selector) {
      if (selector === 'footer') return footer;
      if (selector === '.app-layout main') return main;
      return null;
    },
    querySelectorAll() { return []; }
  };
  const window = {
    location: {hash: '#overview'},
    addEventListener() {},
    dispatchEvent() {}
  };
  function Option(text, value) { return {text, value: value ?? text}; }

  const sandbox = {
    console, Date, Math, JSON, Map, Set, Array, Object, String, Number, Boolean, RegExp, Error, RangeError, Promise,
    TextEncoder, encodeURIComponent, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    URL: {createObjectURL: () => 'blob:mock', revokeObjectURL: () => {}},
    Blob: class MockBlob {},
    Option,
    FinanceUtils: utils,
    renderSpendingInsights: () => createElement('insights', 'section'),
    localStorage, sessionStorage, document, window,
    alert() {},
    confirm(msg) {
      confirmCalls.push(msg);
      return confirmResult;
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sandbox, {filename: 'app.js'});

  const countEl = getEl('duplicate-count');
  const groupsEl = getEl('duplicate-groups');
  const feedbackEl = getEl('duplicate-feedback');
  const aliceBefore = localStorage.getItem(aliceKey);
  const bobBefore = localStorage.getItem(bobKey);

  // Side-by-side potential duplicate group rendered clearly; Bus on different dates is NOT flagged
  assert.equal(countEl.textContent, '1 group');
  assert.equal(groupsEl.children.length, 1);
  const groupText = collectText(groupsEl.children[0]);
  assert.match(groupText, /Potential duplicate/i);
  assert.match(groupText, /Recurring/);
  assert.match(groupText, /Lunch  Cafe/);
  assert.match(groupText, /lunch cafe/);

  // Cancelling delete leaves storage untouched
  let deleteButtons = findAll(groupsEl, el => el.dataset && el.dataset.action === 'delete-duplicate');
  assert.equal(deleteButtons.length, 2);
  confirmResult = false;
  deleteButtons[1].click();
  assert.equal(confirmCalls.length, 1);
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(countEl.textContent, '1 group');

  // Keep both dismisses group without modifying stored transactions
  const keepButtons = findAll(groupsEl, el => el.dataset && el.dataset.action === 'keep-both');
  assert.equal(keepButtons.length, 1);
  keepButtons[0].click();
  assert.equal(countEl.textContent, '0 groups');
  assert.equal(feedbackEl.hidden, false);
  assert.match(feedbackEl.textContent, /Kept both/i);
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);

  // Switch to Bob: dismissed state is isolated, only Bob's duplicate group is shown
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#overview');
  assert.equal(countEl.textContent, '1 group');
  assert.match(collectText(groupsEl), /Bob Coffee/);
  assert.doesNotMatch(collectText(groupsEl), /Lunch/);

  // Confirming delete removes ONLY the selected duplicate from Bob's account
  deleteButtons = findAll(groupsEl, el => el.dataset && el.dataset.action === 'delete-duplicate');
  confirmResult = true;
  deleteButtons[1].click();
  const updatedBob = JSON.parse(localStorage.getItem(bobKey));
  assert.equal(updatedBob.rows.length, 1);
  assert.equal(updatedBob.rows[0].note, 'Bob Coffee');
  assert.equal(countEl.textContent, '0 groups');
  // Alice's data remains completely untouched
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.notEqual(localStorage.getItem(bobKey), bobBefore);
});
