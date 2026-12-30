'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../finance-utils.js');

const root = path.resolve(__dirname, '..');

function utf8Bytes(text) {
  return Buffer.byteLength(text, 'utf8');
}

function createStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const writes = [];
  const reads = [];
  return {
    writes,
    reads,
    getItem(k) {
      reads.push(k);
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      writes.push(['set', k]);
      store.set(k, String(v));
    },
    removeItem(k) {
      writes.push(['remove', k]);
      store.delete(k);
    },
    clear() {
      writes.push(['clear']);
      store.clear();
    },
    snapshot() {
      return Object.fromEntries([...store.entries()].sort(([a], [b]) => a.localeCompare(b)));
    }
  };
}

function accountKeys(email) {
  const encoded = encodeURIComponent(email);
  return {
    finance: 'personal-finance-v1:' + encoded,
    savingsGoals: 'personal-finance-savings-goals-v1:' + encoded,
    bills: 'personal-finance-bills-v1:' + encoded,
    recurring: 'personal-finance-recurring-v1:' + encoded,
    notifications: 'personal-finance-notifications-v1:' + encoded
  };
}

test('formats storage sizes in KB and MB safely', () => {
  assert.equal(utils.formatStorageSize(0), '0 KB');
  assert.equal(utils.formatStorageSize(-10), '0 KB');
  assert.equal(utils.formatStorageSize(Number.NaN), '0 KB');
  assert.equal(utils.formatStorageSize(512), '0.50 KB');
  assert.equal(utils.formatStorageSize(1024), '1.00 KB');
  assert.equal(utils.formatStorageSize(15360), '15.0 KB');
  assert.equal(utils.formatStorageSize(1024 * 1024), '1.00 MB');
  assert.equal(utils.formatStorageSize(2.5 * 1024 * 1024), '2.50 MB');
});

test('handles empty storage and missing keys cleanly without mutating storage', () => {
  const storage = createStorage();
  const keys = accountKeys('alice@example.com');
  const usage = utils.estimateAccountStorage(storage, keys);
  assert.equal(usage.available, true);
  assert.equal(usage.empty, true);
  assert.equal(usage.totalBytes, 0);
  assert.equal(usage.totalFormatted, '0 KB');
  assert.equal(usage.storedKeyCount, 0);
  assert.equal(usage.error, '');
  assert.deepEqual(
    usage.categories.map(c => c.id),
    ['transactions', 'budgets', 'savingsGoals', 'bills', 'recurring', 'notifications']
  );
  assert.ok(usage.categories.every(c => c.bytes === 0 && c.present === false));
  assert.equal(storage.writes.length, 0);
});

test('estimates serialized UTF-8 byte sizes across multiple categories accurately including non-ASCII characters', () => {
  const rows = [{note: 'Groceries ₹', value: 125000, type: 'Expense', date: '2026-12-01', group: 'Food'}];
  const limits = {'2026-12': 5000000};
  const categoryLimits = {'2026-12': {Food: 1500000}};
  const financeRaw = JSON.stringify({rows, limits, categoryLimits, customNote: 'extra'});
  const goalsRaw = JSON.stringify([{id: 'g1', name: 'Trip ₹', targetPaise: 500000, savedPaise: 100000}]);
  const billsRaw = JSON.stringify([{id: 'b1', name: 'Power', amountPaise: 180000}]);
  const recurringRaw = JSON.stringify([{id: 'r1', title: 'Rent', amountPaise: 1500000}]);
  const notificationsRaw = JSON.stringify({notifications: [{id: 'n1', title: 'Alert'}], preferences: {}});

  const aliceKeys = accountKeys('alice@example.com');
  const bobKeys = accountKeys('bob@example.com');
  const storage = createStorage({
    'personal-finance-accounts-v1': JSON.stringify([{email: 'alice@example.com'}, {email: 'bob@example.com'}]),
    [aliceKeys.finance]: financeRaw,
    [aliceKeys.savingsGoals]: goalsRaw,
    [aliceKeys.bills]: billsRaw,
    [aliceKeys.recurring]: recurringRaw,
    [aliceKeys.notifications]: notificationsRaw,
    [bobKeys.savingsGoals]: JSON.stringify([{id: 'secret', name: 'Bob Secret Goal'}])
  });
  const before = storage.snapshot();

  const usage = utils.estimateAccountStorage(storage, aliceKeys);
  const expectedTotal = utf8Bytes(financeRaw) + utf8Bytes(goalsRaw) + utf8Bytes(billsRaw) +
    utf8Bytes(recurringRaw) + utf8Bytes(notificationsRaw);
  assert.equal(usage.available, true);
  assert.equal(usage.empty, false);
  assert.equal(usage.storedKeyCount, 5);
  assert.equal(usage.totalBytes, expectedTotal);
  assert.equal(usage.totalFormatted, utils.formatStorageSize(expectedTotal));

  const byId = id => usage.categories.find(c => c.id === id);
  assert.equal(byId('transactions').bytes, utf8Bytes(JSON.stringify(rows)));
  assert.equal(byId('budgets').bytes, utf8Bytes(JSON.stringify({limits, categoryLimits})));
  assert.equal(byId('savingsGoals').bytes, utf8Bytes(goalsRaw));
  assert.equal(byId('bills').bytes, utf8Bytes(billsRaw));
  assert.equal(byId('recurring').bytes, utf8Bytes(recurringRaw));
  assert.equal(byId('notifications').bytes, utf8Bytes(notificationsRaw));
  assert.equal(byId('other').bytes, utf8Bytes(JSON.stringify({customNote: 'extra'})));

  // Only Alice's 5 keys are read; Bob's and accounts keys are never touched
  assert.deepEqual(storage.reads.sort(), Object.values(aliceKeys).sort());
  assert.equal(storage.writes.length, 0);
  assert.deepEqual(storage.snapshot(), before);
});

test('handles unavailable localStorage, throwing getItem, and corrupted JSON safely', () => {
  const keys = accountKeys('alice@example.com');
  const missing = utils.estimateAccountStorage(null, keys);
  assert.equal(missing.available, false);
  assert.equal(missing.totalBytes, 0);
  assert.equal(missing.totalFormatted, '0 KB');
  assert.match(missing.error, /unavailable/i);

  const throwingStorage = {
    getItem() { throw new Error('SecurityError'); }
  };
  const denied = utils.estimateAccountStorage(throwingStorage, keys);
  assert.equal(denied.available, false);
  assert.equal(denied.totalBytes, 0);
  assert.match(denied.error, /unavailable/i);

  const corruptRaw = '{not valid json';
  const corruptStorage = createStorage({[keys.finance]: corruptRaw});
  const corrupt = utils.estimateAccountStorage(corruptStorage, keys);
  assert.equal(corrupt.available, true);
  assert.equal(corrupt.empty, false);
  assert.equal(corrupt.totalBytes, utf8Bytes(corruptRaw));
  assert.equal(corrupt.categories.find(c => c.id === 'other').bytes, utf8Bytes(corruptRaw));
});

function createDomElement(id, tag = 'div') {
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

function collectText(el) {
  let text = el.textContent || '';
  for (const child of el.children || []) text += ' ' + collectText(child);
  return text;
}

test('app overview displays account-scoped storage usage, refreshes on demand, isolates accounts, and never mutates data', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKeys = accountKeys('alice@example.com');
  const bobKeys = accountKeys('bob@example.com');

  const aliceFinance = JSON.stringify({
    rows: [{note: 'Rent', value: 1500000, type: 'Expense', date: '2026-12-01', group: 'Housing'}],
    limits: {'2026-12': 3000000}
  });
  const aliceGoals = JSON.stringify([
    {id: 'g1', name: 'Emergency', targetPaise: 500000, savedPaise: 100000, targetDate: '2027-06-01', description: ''}
  ]);
  const bobFinance = JSON.stringify({
    rows: [
      {note: 'Bob Big Record'.repeat(40), value: 999900, type: 'Income', date: '2026-12-01', group: 'Salary'}
    ],
    limits: {}
  });

  const elements = new Map();
  const getEl = id => {
    if (!elements.has(id)) elements.set(id, createDomElement(id));
    return elements.get(id);
  };
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) getEl(match[1]);

  const localStorage = createStorage({
    'personal-finance-accounts-v1': JSON.stringify(accounts),
    [aliceKeys.finance]: aliceFinance,
    [aliceKeys.savingsGoals]: aliceGoals,
    [bobKeys.finance]: bobFinance
  });
  const sessionStorage = createStorage({
    'personal-finance-session-v1': 'alice@example.com'
  });

  const footer = createDomElement('footer', 'footer');
  const main = createDomElement('overview', 'main');
  const document = {
    title: '',
    body: createDomElement('body', 'body'),
    getElementById(id) { return getEl(id); },
    createElement(tag) { return createDomElement('', tag); },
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
    renderSpendingInsights: () => createDomElement('insights', 'section'),
    localStorage, sessionStorage, document, window,
    alert() {}, confirm: () => true
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sandbox, {filename: 'app.js'});

  const totalEl = getEl('storage-usage-total');
  const statusEl = getEl('storage-usage-status');
  const breakdownEl = getEl('storage-usage-breakdown');
  const refreshButton = getEl('refresh-storage-usage');

  const sumAccountBytes = keys => Object.values(keys)
    .reduce((sum, k) => sum + utf8Bytes(localStorage.getItem(k) || ''), 0);

  const aliceExpected = sumAccountBytes(aliceKeys);
  assert.ok(aliceExpected >= utf8Bytes(aliceFinance) + utf8Bytes(aliceGoals));
  assert.equal(totalEl.textContent, utils.formatStorageSize(aliceExpected));
  assert.equal(statusEl.hidden, true);
  assert.equal(breakdownEl.children.length, 7);
  const breakdownText = collectText(breakdownEl);
  assert.match(breakdownText, /Transactions/);
  assert.match(breakdownText, /Budgets/);
  assert.match(breakdownText, /Savings goals/);
  assert.match(breakdownText, /Bills & subscriptions/);
  assert.match(breakdownText, /not stored/);

  // Refresh Usage recalculates from updated localStorage with zero writes
  const snapshotBeforeRefresh = localStorage.snapshot();
  const aliceBills = JSON.stringify([
    {id: 'b1', name: 'Internet', category: 'Utilities', amountPaise: 99900, dueDate: '2026-12-20', frequency: 'Monthly', payments: []}
  ]);
  localStorage.setItem(aliceKeys.bills, aliceBills);
  localStorage.writes.length = 0;
  refreshButton.click();
  assert.equal(totalEl.textContent, utils.formatStorageSize(aliceExpected + utf8Bytes(aliceBills)));
  assert.equal(localStorage.writes.length, 0);
  assert.equal(localStorage.getItem(bobKeys.finance), bobFinance);
  assert.equal(localStorage.getItem(aliceKeys.finance), snapshotBeforeRefresh[aliceKeys.finance]);

  // Switch to Bob: only Bob's usage is shown
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#overview');
  assert.equal(totalEl.textContent, utils.formatStorageSize(sumAccountBytes(bobKeys)));

  // Logout clears displayed usage
  sandbox.logout();
  assert.equal(totalEl.textContent, '0 KB');
  assert.equal(breakdownEl.children.length, 0);
});
