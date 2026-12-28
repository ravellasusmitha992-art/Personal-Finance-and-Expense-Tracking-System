'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../finance-utils.js');

const root = path.resolve(__dirname, '..');
const categories = {
  Expense: ['Food', 'Housing', 'Transport', 'Shopping', 'Bills', 'Health', 'Education', 'Entertainment', 'Other'],
  Income: ['Salary', 'Freelance', 'Interest', 'Gift', 'Other']
};

function createStorage() {
  const store = new Map();
  let throwOnSet = false;
  return {
    store,
    setThrowOnSet(value) { throwOnSet = value; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      if (throwOnSet) throw new Error('QuotaExceededError');
      store.set(k, String(v));
    },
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
    append(...nodes) { children.push(...nodes); },
    replaceChildren(...nodes) { children.length = 0; children.push(...nodes); },
    add(option) { element.options.push(option); children.push(option); },
    remove() {},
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

function collectText(el) {
  let text = el.textContent || '';
  for (const child of el.children || []) {
    text += ' ' + collectText(child);
  }
  return text;
}

function loadAppHarness({accounts, activeEmail, initialStorage = {}, confirmResult = true}) {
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

  const alerts = [];
  const confirms = [];
  const footer = createElement('footer', 'footer');
  const main = createElement('overview', 'main');
  const windowListeners = new Map();

  const document = {
    title: '',
    body: createElement('body', 'body'),
    getElementById: getEl,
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
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatchEvent(type, event) {
      for (const fn of windowListeners.get(type) || []) fn(event);
    }
  };
  function Option(text, value) { return {text, value: value ?? text}; }

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    RangeError,
    Promise,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    URL: {createObjectURL: () => 'blob:mock', revokeObjectURL: () => {}},
    Blob: class MockBlob {},
    Option,
    FinanceUtils: utils,
    renderSpendingInsights: () => createElement('insights', 'section'),
    localStorage,
    sessionStorage,
    document,
    window,
    alert: msg => alerts.push(String(msg)),
    confirm: msg => { confirms.push(String(msg)); return confirmResult; }
  };
  vm.createContext(sandbox);
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  vm.runInContext(appCode, sandbox, {filename: 'app.js'});

  return {
    sandbox,
    getEl,
    localStorage,
    sessionStorage,
    alerts,
    confirms,
    window,
    setConfirmResult(val) { confirmResult = val; }
  };
}

test('copies overall and category-wise budgets across year boundary without mutating source or transactions', () => {
  const rows = [
    {date: '2025-12-10', note: 'Groceries', group: 'Food', type: 'Expense', value: 250000}
  ];
  const finance = {
    rows,
    limits: {'2025-12': 4000000},
    categoryLimits: {'2025-12': {Food: 800000, Transport: 300000}}
  };
  const before = JSON.stringify(finance);
  const plan = utils.planPreviousBudgetCopy(finance, '2026-01', categories);

  assert.equal(plan.error, '');
  assert.equal(plan.sourceMonth, '2025-12');
  assert.equal(plan.destinationMonth, '2026-01');
  assert.equal(plan.hasSource, true);
  assert.equal(plan.hasChanges, true);
  assert.equal(plan.copied.length, 3);
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(plan.preserved, []);
  assert.deepEqual(plan.data.limits, {'2025-12': 4000000, '2026-01': 4000000});
  assert.deepEqual(plan.data.categoryLimits, {
    '2025-12': {Food: 800000, Transport: 300000},
    '2026-01': {Food: 800000, Transport: 300000}
  });
  assert.equal(plan.data.rows, rows);
  assert.equal(utils.validFinanceData(plan.data, categories), true);
  assert.equal(JSON.stringify(finance), before);
});

test('handles zero-cleared destination budgets as copyable and omits invalid/nonpositive source entries', () => {
  const finance = {
    rows: [],
    limits: {'2026-01': 2000000, '2026-02': 0},
    categoryLimits: {
      '2026-01': {Food: 500000, Bills: 0, Housing: -100, Salary: 900000},
      '2026-02': {Food: 0}
    }
  };
  const plan = utils.planPreviousBudgetCopy(finance, '2026-02', categories);
  assert.equal(plan.hasChanges, true);
  assert.deepEqual(plan.copied.map(i => i.label), ['Monthly budget', 'Food']);
  assert.deepEqual(plan.data.limits['2026-02'], 2000000);
  assert.deepEqual(plan.data.categoryLimits['2026-02'], {Food: 500000});
  assert.deepEqual(plan.data.categoryLimits['2026-01'], finance.categoryLimits['2026-01']);
  assert.equal(utils.validFinanceData({
    rows: [],
    limits: {'2026-02': plan.data.limits['2026-02']},
    categoryLimits: {'2026-02': plan.data.categoryLimits['2026-02']}
  }, categories), true);
});

test('preserves existing destination budgets and reports skipped and preserved values clearly', () => {
  const finance = {
    rows: [],
    limits: {'2026-01': 4000000, '2026-02': 3500000},
    categoryLimits: {
      '2026-01': {Food: 800000, Transport: 300000},
      '2026-02': {Food: 600000, Shopping: 400000}
    }
  };
  const plan = utils.planPreviousBudgetCopy(finance, '2026-02', categories);
  assert.equal(plan.hasSource, true);
  assert.equal(plan.hasChanges, true);
  assert.deepEqual(plan.copied, [{scope: 'category', label: 'Transport', category: 'Transport', amount: 300000}]);
  assert.deepEqual(plan.skipped, [
    {scope: 'overall', label: 'Monthly budget', category: null, sourceAmount: 4000000, existingAmount: 3500000},
    {scope: 'category', label: 'Food', category: 'Food', sourceAmount: 800000, existingAmount: 600000}
  ]);
  assert.deepEqual(plan.preserved, [{scope: 'category', label: 'Shopping', category: 'Shopping', amount: 400000}]);
  assert.equal(plan.data.limits['2026-02'], 3500000);
  assert.deepEqual(plan.data.categoryLimits['2026-02'], {Food: 600000, Shopping: 400000, Transport: 300000});
});

test('reports no changes when all previous month budgets already exist in destination month', () => {
  const finance = {
    rows: [],
    limits: {'2026-01': 3000000, '2026-02': 3200000},
    categoryLimits: {
      '2026-01': {Food: 500000},
      '2026-02': {Food: 700000}
    }
  };
  const plan = utils.planPreviousBudgetCopy(finance, '2026-02', categories);
  assert.equal(plan.hasSource, true);
  assert.equal(plan.hasChanges, false);
  assert.equal(plan.data, null);
  assert.equal(plan.skipped.length, 2);
});

test('handles missing source budgets gracefully while keeping destination budgets intact', () => {
  const finance = {
    rows: [],
    limits: {'2026-02': 2500000},
    categoryLimits: {'2026-02': {Bills: 150000}}
  };
  const plan = utils.planPreviousBudgetCopy(finance, '2026-02', categories);
  assert.equal(plan.error, '');
  assert.equal(plan.hasSource, false);
  assert.equal(plan.hasChanges, false);
  assert.equal(plan.data, null);
  assert.deepEqual(plan.preserved, [
    {scope: 'overall', label: 'Monthly budget', category: null, amount: 2500000},
    {scope: 'category', label: 'Bills', category: 'Bills', amount: 150000}
  ]);

  const emptyLegacy = {rows: [], limits: {}};
  const emptyPlan = utils.planPreviousBudgetCopy(emptyLegacy, '2026-02', categories);
  assert.equal(emptyPlan.error, '');
  assert.equal(emptyPlan.hasSource, false);
  assert.equal(emptyPlan.hasChanges, false);
  assert.equal(emptyPlan.data, null);
});

test('rejects invalid destination months and months with no previous month', () => {
  const finance = {rows: [], limits: {'2026-01': 100000}};
  for (const month of ['', null, undefined, '2026-13', '2026-00', '2026-1', '1900-01', 'invalid']) {
    const plan = utils.planPreviousBudgetCopy(finance, month, categories);
    assert.ok(plan.error, `expected error for ${String(month)}`);
    assert.equal(plan.hasChanges, false);
    assert.equal(plan.data, null);
  }
});

test('keeps legacy data without categoryLimits clean when copying overall budget only', () => {
  const finance = {rows: [], limits: {'2026-01': 5000000}};
  const plan = utils.planPreviousBudgetCopy(finance, '2026-02', categories);
  assert.equal(plan.hasChanges, true);
  assert.equal(plan.data.limits['2026-02'], 5000000);
  assert.equal(Object.hasOwn(plan.data, 'categoryLimits'), false);
  assert.equal(utils.validFinanceData(plan.data, categories), true);
});

test('app budget copy previews, copies, preserves existing values, isolates accounts, cancels, and handles errors', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-v1:' + encodeURIComponent('bob@example.com');

  const aliceInitial = {
    rows: [{date: '2026-02-05', note: 'Lunch', group: 'Food', type: 'Expense', value: 25000}],
    limits: {'2026-01': 5000000, '2026-02': 4500000},
    categoryLimits: {
      '2026-01': {Food: 900000, Transport: 400000},
      '2026-02': {Food: 600000, Shopping: 300000}
    }
  };
  const bobInitial = {
    rows: [{date: '2026-01-03', note: 'Rent', group: 'Housing', type: 'Expense', value: 1200000}],
    limits: {'2026-01': 9000000},
    categoryLimits: {'2026-01': {Housing: 1500000}}
  };

  const harness = loadAppHarness({
    accounts,
    activeEmail: 'alice@example.com',
    initialStorage: {
      'personal-finance-v1-owner': 'alice@example.com',
      [aliceKey]: JSON.stringify(aliceInitial),
      [bobKey]: JSON.stringify(bobInitial)
    }
  });
  const {getEl, localStorage, sessionStorage, confirms} = harness;
  const bobBefore = localStorage.getItem(bobKey);

  // Open dialog and inspect preview with partial destination overlap
  getEl('month').value = '2026-02';
  getEl('copy-budget-open').click();
  assert.equal(getEl('budget-copy-dialog').open, true);
  assert.equal(getEl('budget-copy-month').value, '2026-02');
  assert.equal(getEl('budget-copy-confirm').disabled, false);

  const previewText = collectText(getEl('budget-copy-preview'));
  assert.match(previewText, /Will be copied from 2026-01 to 2026-02/);
  assert.match(previewText, /Transport/);
  assert.match(previewText, /Skipped \(existing 2026-02 value preserved\)/);
  assert.match(previewText, /Monthly budget/);
  assert.match(previewText, /Food/);
  assert.match(previewText, /Existing 2026-02 budgets preserved/);
  assert.match(previewText, /Shopping/);

  // Invalid month disables confirm and shows error
  getEl('budget-copy-month').value = '1900-01';
  getEl('budget-copy-month').onchange();
  assert.equal(getEl('budget-copy-confirm').disabled, true);
  assert.match(getEl('budget-copy-status').textContent, /No previous month/);

  // Missing source month disables confirm and shows message
  getEl('budget-copy-month').value = '2026-05';
  getEl('budget-copy-month').onchange();
  assert.equal(getEl('budget-copy-confirm').disabled, true);
  assert.match(getEl('budget-copy-status').textContent, /No budgets found in 2026-04/);

  // Restore valid destination month and cancel confirmation prompt
  getEl('budget-copy-month').value = '2026-02';
  getEl('budget-copy-month').onchange();
  assert.equal(getEl('budget-copy-confirm').disabled, false);
  harness.setConfirmResult(false);
  getEl('budget-copy-confirm').click();
  assert.equal(confirms.length, 1);
  assert.equal(getEl('budget-copy-dialog').open, true);
  assert.deepEqual(JSON.parse(localStorage.getItem(aliceKey)), aliceInitial);

  // Closing dialog clears preview without modifying data
  getEl('budget-copy-dialog').close();
  assert.equal(getEl('budget-copy-dialog').open, false);
  assert.equal(getEl('budget-copy-confirm').disabled, true);
  assert.equal(getEl('budget-copy-preview').childElementCount, 0);

  // Storage failure preserves existing data
  getEl('copy-budget-open').click();
  harness.setConfirmResult(true);
  localStorage.setThrowOnSet(true);
  getEl('budget-copy-confirm').click();
  localStorage.setThrowOnSet(false);
  assert.equal(getEl('budget-copy-dialog').open, true);
  assert.match(getEl('budget-copy-status').textContent, /Unable to save/);
  assert.deepEqual(JSON.parse(localStorage.getItem(aliceKey)), aliceInitial);

  // Successful copy persists to Alice's key only and leaves Bob & transactions untouched
  getEl('budget-copy-confirm').click();
  assert.equal(getEl('budget-copy-dialog').open, false);
  assert.equal(getEl('budget-copy-feedback').hidden, false);
  assert.match(getEl('budget-copy-feedback').textContent, /Copied 1 budget from 2026-01 to 2026-02/);
  assert.match(getEl('budget-copy-feedback').textContent, /2 existing budgets were preserved/);

  const aliceAfter = JSON.parse(localStorage.getItem(aliceKey));
  assert.deepEqual(aliceAfter.rows, aliceInitial.rows);
  assert.deepEqual(aliceAfter.limits, aliceInitial.limits);
  assert.deepEqual(aliceAfter.categoryLimits['2026-02'], {
    Food: 600000,
    Shopping: 300000,
    Transport: 400000
  });
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Re-opening for 2026-02 reports everything already exists and disables copy
  getEl('copy-budget-open').click();
  assert.equal(getEl('budget-copy-confirm').disabled, true);
  assert.match(getEl('budget-copy-status').textContent, /already exist/);
  getEl('budget-copy-dialog').close();

  // Session switch guard blocks copying into wrong account
  getEl('copy-budget-open').click();
  getEl('budget-copy-month').value = '2026-03';
  getEl('budget-copy-month').onchange();
  assert.equal(getEl('budget-copy-confirm').disabled, false);
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  getEl('budget-copy-confirm').click();
  assert.match(getEl('budget-copy-status').textContent, /Active account changed/);
  assert.equal(localStorage.getItem(bobKey), bobBefore);
  assert.equal(JSON.parse(localStorage.getItem(aliceKey)).limits['2026-03'], undefined);

  // Demo mode disables Copy previous budget button
  sessionStorage.setItem('personal-finance-session-v1', 'alice@example.com');
  getEl('demo').click();
  assert.equal(getEl('copy-budget-open').disabled, true);
});
