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

function makeBackup(overrides = {}) {
  const base = utils.financeExport({
    rows: [
      {date: '2026-01-10', note: 'Groceries', group: 'Food', type: 'Expense', value: 150050},
      {date: '2026-01-01', note: 'Rent', group: 'Housing', type: 'Expense', value: 1200000,
        occurrenceId: 'rec-1:2026-01-01', recurringTransactionId: 'rec-1', description: 'Monthly rent'}
    ],
    limits: {'2026-01': 2500000},
    categoryLimits: {'2026-01': {Food: 500000}}
  }, '2026-01-15T10:00:00.000Z');
  return {...base, ...overrides};
}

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

  return {sandbox, getEl, localStorage, sessionStorage, alerts, confirms, window};
}

function makeFile(text, name = 'backup.json', size = Buffer.byteLength(text, 'utf8')) {
  return {name, size, text: async () => text};
}

test('parses valid exported JSON backup including BOM and strips untrusted fields', () => {
  const exported = makeBackup({accounts: ['secret'], password: 'nope'});
  exported.rows[0].password = 'hidden';
  const parsed = utils.parseFinanceJson('\ufeff' + JSON.stringify(exported), categories);
  assert.equal(parsed.format, 'personal-finance-transactions-budgets');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.currency, 'INR');
  assert.equal(parsed.amountUnit, 'paise');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].password, undefined);
  assert.equal(parsed.rows[1].occurrenceId, 'rec-1:2026-01-01');
  assert.equal(parsed.rows[1].recurringTransactionId, 'rec-1');
  assert.equal(parsed.rows[1].description, 'Monthly rent');
  assert.equal(parsed.accounts, undefined);
  assert.equal(parsed.password, undefined);
  assert.deepEqual(parsed.limits, {'2026-01': 2500000});
  assert.deepEqual(parsed.categoryLimits, {'2026-01': {Food: 500000}});
});

test('accepts a valid empty exported backup and reports no changes', () => {
  const empty = utils.financeExport({rows: [], limits: {}}, '2026-02-01T00:00:00.000Z');
  const parsed = utils.parseFinanceJson(JSON.stringify(empty), categories);
  const plan = utils.planFinanceJsonImport({rows: [], limits: {}}, parsed);
  assert.equal(plan.hasChanges, false);
  assert.equal(plan.addedRows.length, 0);
  assert.equal(plan.addedLimits.length, 0);
  assert.equal(plan.addedCategoryLimits.length, 0);
});

test('rejects invalid JSON syntax, empty input, and oversized backups', () => {
  assert.throws(() => utils.parseFinanceJson('{not valid json', categories), /Invalid JSON syntax/);
  assert.throws(() => utils.parseFinanceJson('   ', categories), /empty/);
  assert.throws(() => utils.parseFinanceJson('x'.repeat(5000001), categories), /smaller than 5 MB/);
});

test('rejects backups missing any required field', () => {
  for (const field of ['format', 'version', 'currency', 'amountUnit', 'exportedAt', 'rows', 'limits', 'categoryLimits']) {
    const backup = makeBackup();
    delete backup[field];
    assert.throws(
      () => utils.parseFinanceJson(JSON.stringify(backup), categories),
      new RegExp('Missing required backup field: ' + field),
      'should reject missing ' + field
    );
  }
});

test('rejects incompatible backup structures and invalid records', () => {
  for (const bad of ['[]', 'null', '"hello"', '123']) {
    assert.throws(() => utils.parseFinanceJson(bad, categories), /expected a JSON object/);
  }
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({format: 'other-app'})), categories), /Incompatible backup format/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({version: 2})), categories), /Unsupported backup version/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({currency: 'USD'})), categories), /currency/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({amountUnit: 'rupees'})), categories), /amount unit/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({exportedAt: '   '})), categories), /exportedAt/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({rows: {}})), categories), /rows must be an array/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({limits: []})), categories), /limits must be an object/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({categoryLimits: null})), categories), /categoryLimits must be an object/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({rows: [null]})), categories), /Transaction 1 must be an object/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({
    rows: [{date: '2026-02-30', note: 'Bad date', group: 'Food', type: 'Expense', value: 100}]
  })), categories), /Transaction 1/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({
    rows: [{date: '2026-01-01', note: 'Bad\nline', group: 'Food', type: 'Expense', value: 100}]
  })), categories), /control characters/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({
    rows: [{date: '2026-01-01', note: 'Tea', group: 'Food', type: 'Expense', value: 100, occurrenceId: 42}]
  })), categories), /occurrenceId must be a string/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({limits: {'2026-13': 100}})), categories), /monthly budget/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({limits: {'2026-01': -5}})), categories), /monthly budget/);
  assert.throws(() => utils.parseFinanceJson(JSON.stringify(makeBackup({categoryLimits: {'2026-01': {Salary: 500}}})), categories), /category budget/);
});

test('prevents duplicate transactions, duplicate occurrenceIds, and preserves existing budgets without mutation', () => {
  const existing = {
    rows: [
      {date: '2026-01-10', note: 'Groceries', group: 'Food', type: 'Expense', value: 150050},
      {date: '2026-01-01', note: 'Edited Rent', group: 'Housing', type: 'Expense', value: 1300000,
        occurrenceId: 'rec-1:2026-01-01', recurringTransactionId: 'rec-1', description: 'Monthly rent'}
    ],
    limits: {'2026-01': 2000000, '2026-03': 0},
    categoryLimits: {'2026-01': {Food: 400000}}
  };
  const incoming = makeBackup({
    rows: [
      {date: '2026-01-10', note: 'Groceries', group: 'Food', type: 'Expense', value: 150050},
      {date: '2026-01-01', note: 'Rent', group: 'Housing', type: 'Expense', value: 1200000,
        occurrenceId: 'rec-1:2026-01-01', recurringTransactionId: 'rec-1', description: 'Monthly rent'},
      {date: '2026-02-05', note: 'Metro pass', group: 'Transport', type: 'Expense', value: 120000},
      {date: '2026-02-05', note: 'Metro pass', group: 'Transport', type: 'Expense', value: 120000}
    ],
    limits: {'2026-01': 9999999, '2026-02': 1800000, '2026-03': 1000000, '2026-04': 0},
    categoryLimits: {'2026-01': {Food: 999999, Bills: 300000}, '2026-02': {Transport: 200000, Food: 0}}
  });
  const existingSnapshot = JSON.stringify(existing);
  const plan = utils.planFinanceJsonImport(existing, incoming);

  assert.equal(JSON.stringify(existing), existingSnapshot);
  assert.equal(plan.hasChanges, true);
  assert.equal(plan.addedRows.length, 1);
  assert.equal(plan.addedRows[0].note, 'Metro pass');
  assert.equal(plan.skippedRows, 3);
  assert.deepEqual(plan.addedLimits, [
    {month: '2026-02', amount: 1800000},
    {month: '2026-03', amount: 1000000}
  ]);
  assert.equal(plan.skippedLimits, 1);
  assert.equal(plan.data.limits['2026-01'], 2000000);
  assert.deepEqual(plan.addedCategoryLimits, [
    {month: '2026-01', category: 'Bills', amount: 300000},
    {month: '2026-02', category: 'Transport', amount: 200000}
  ]);
  assert.equal(plan.skippedCategoryLimits, 1);
  assert.equal(plan.data.categoryLimits['2026-01'].Food, 400000);
  assert.deepEqual(plan.months.sort(), ['2026-01', '2026-02', '2026-03']);

  const repeatPlan = utils.planFinanceJsonImport(plan.data, incoming);
  assert.equal(repeatPlan.hasChanges, false);
  assert.equal(repeatPlan.addedRows.length, 0);
  assert.equal(repeatPlan.addedLimits.length, 0);
  assert.equal(repeatPlan.addedCategoryLimits.length, 0);
});

test('app JSON import validates, previews, confirms, isolates accounts, and preserves data on cancel or failure', async () => {
  const aliceKey = 'personal-finance-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-v1:' + encodeURIComponent('bob@example.com');
  const aliceInitial = JSON.stringify({
    rows: [{date: '2026-01-02', note: 'Existing coffee', group: 'Food', type: 'Expense', value: 15000}],
    limits: {'2026-01': 1000000}
  });
  const bobInitial = JSON.stringify({
    rows: [{date: '2026-01-03', note: 'Bob secret', group: 'Salary', type: 'Income', value: 9000000}],
    limits: {'2026-01': 500000}
  });
  const accounts = [
    {fullName: 'Alice', email: 'alice@example.com'},
    {fullName: 'Bob', email: 'bob@example.com'}
  ];

  const harness = loadAppHarness({
    accounts,
    activeEmail: 'alice@example.com',
    initialStorage: {
      'personal-finance-v1-owner': 'alice@example.com',
      [aliceKey]: aliceInitial,
      [bobKey]: bobInitial
    },
    confirmResult: true
  });
  const {getEl, localStorage, sessionStorage, alerts, confirms} = harness;

  // Rejects invalid JSON without changing saved data
  getEl('import-finance-json').click();
  assert.equal(getEl('json-import-dialog').open, true);
  getEl('json-import-file').files = [makeFile('{broken')];
  await getEl('json-import-file').onchange();
  assert.match(getEl('json-import-status').textContent, /Invalid JSON syntax/);
  assert.equal(getEl('json-import-confirm').disabled, true);
  assert.equal(localStorage.getItem(aliceKey), aliceInitial);
  assert.equal(localStorage.getItem(bobKey), bobInitial);

  // Previews valid backup and does not write before confirmation
  const backup = makeBackup();
  getEl('json-import-file').files = [makeFile(JSON.stringify(backup))];
  await getEl('json-import-file').onchange();
  assert.match(getEl('json-import-status').textContent, /Ready to import: 2 new transactions/);
  assert.equal(getEl('json-import-confirm').disabled, false);
  assert.equal(localStorage.getItem(aliceKey), aliceInitial);

  // Storage failure preserves existing data and keeps dialog open
  localStorage.setThrowOnSet(true);
  getEl('json-import-confirm').click();
  assert.equal(getEl('json-import-dialog').open, true);
  assert.match(getEl('json-import-status').textContent, /Import failed\. Your existing data has not been changed\./);
  assert.equal(localStorage.getItem(aliceKey), aliceInitial);
  assert.equal(localStorage.getItem(bobKey), bobInitial);
  assert.ok(alerts.length >= 1);
  localStorage.setThrowOnSet(false);

  // Successful import updates only Alice, shows success message, and leaves Bob untouched
  getEl('json-import-confirm').click();
  assert.equal(getEl('json-import-dialog').open, false);
  assert.equal(getEl('finance-import-status').hidden, false);
  assert.match(getEl('finance-import-status').textContent, /Imported 2 transactions.*successfully/);
  assert.equal(localStorage.getItem(bobKey), bobInitial);
  const aliceAfter = JSON.parse(localStorage.getItem(aliceKey));
  assert.equal(aliceAfter.rows.length, 3);
  assert.equal(aliceAfter.limits['2026-01'], 1000000);
  assert.equal(aliceAfter.categoryLimits['2026-01'].Food, 500000);
  assert.ok(confirms.length >= 2);

  // Re-importing same backup skips duplicates and disables confirm
  getEl('import-finance-json').click();
  getEl('json-import-file').files = [makeFile(JSON.stringify(backup))];
  await getEl('json-import-file').onchange();
  assert.match(getEl('json-import-status').textContent, /Nothing new to import/);
  assert.equal(getEl('json-import-confirm').disabled, true);
  getEl('json-import-dialog').close();

  // Switching to Bob clears import status and isolates Bob's data
  getEl('logout').click();
  assert.equal(getEl('finance-import-status').hidden, true);
  assert.equal(sessionStorage.getItem('personal-finance-session-v1'), null);
  assert.equal(localStorage.getItem(bobKey), bobInitial);
});

test('cancelling confirmation leaves existing data untouched', async () => {
  const aliceKey = 'personal-finance-v1:' + encodeURIComponent('alice@example.com');
  const initial = JSON.stringify({rows: [], limits: {}});
  const harness = loadAppHarness({
    accounts: [{fullName: 'Alice', email: 'alice@example.com'}],
    activeEmail: 'alice@example.com',
    initialStorage: {
      'personal-finance-v1-owner': 'alice@example.com',
      [aliceKey]: initial
    },
    confirmResult: false
  });
  const {getEl, localStorage} = harness;
  getEl('import-finance-json').click();
  getEl('json-import-file').files = [makeFile(JSON.stringify(makeBackup()))];
  await getEl('json-import-file').onchange();
  assert.equal(getEl('json-import-confirm').disabled, false);
  getEl('json-import-confirm').click();
  assert.equal(getEl('json-import-dialog').open, true);
  assert.equal(localStorage.getItem(aliceKey), initial);
});
