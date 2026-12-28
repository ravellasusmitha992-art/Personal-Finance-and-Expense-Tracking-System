'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../finance-utils.js');

const root = path.resolve(__dirname, '..');

function makeBill(id, overrides = {}) {
  return {
    id,
    name: 'Bill ' + id,
    category: 'Internet',
    amountPaise: 100000,
    dueDate: '2026-12-28',
    frequency: 'Monthly',
    anchorMonth: 12,
    anchorDay: 28,
    payments: [],
    ...overrides
  };
}

function addDaysUtc(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return [
    String(date.getUTCFullYear()).padStart(4, '0'),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0')
  ].join('-');
}

test('filters upcoming bills across 7, 15, 30 days and all upcoming across year boundary', () => {
  const today = '2026-12-28';
  const bills = [
    makeBill('overdue', {dueDate: '2026-12-27', status: 'Overdue'}),
    makeBill('today', {dueDate: '2026-12-28', status: 'Pending'}),
    makeBill('paidToday', {dueDate: '2026-12-28', status: 'Paid'}),
    makeBill('d7', {dueDate: '2027-01-04', status: 'Pending'}),
    makeBill('d8', {dueDate: '2027-01-05', status: 'Pending'}),
    makeBill('d15', {dueDate: '2027-01-12', status: 'Pending'}),
    makeBill('d16', {dueDate: '2027-01-13', status: 'Pending'}),
    makeBill('d30', {dueDate: '2027-01-27', status: 'Pending'}),
    makeBill('d31', {dueDate: '2027-01-28', status: 'Pending'}),
    makeBill('paidFuture', {dueDate: '2027-01-02', status: 'Paid'}),
    makeBill('d90', {dueDate: '2027-03-28', status: 'Pending'})
  ];
  const snapshot = JSON.stringify(bills);

  assert.deepEqual(
    utils.filterBills(bills, {upcoming: '7', today}).map(b => b.id),
    ['today', 'd7']
  );
  assert.deepEqual(
    utils.filterBills(bills, {upcoming: '15', today}).map(b => b.id),
    ['today', 'd7', 'd8', 'd15']
  );
  assert.deepEqual(
    utils.filterBills(bills, {upcoming: '30', today}).map(b => b.id),
    ['today', 'd7', 'd8', 'd15', 'd16', 'd30']
  );
  assert.deepEqual(
    utils.filterBills(bills, {upcoming: 'upcoming', today}).map(b => b.id),
    ['today', 'd7', 'd8', 'd15', 'd16', 'd30', 'd31', 'd90']
  );
  assert.equal(utils.filterBills(bills, {upcoming: 'all', today}).length, bills.length);
  assert.equal(utils.filterBills(bills, {upcoming: 'unknown', today}).length, bills.length);
  assert.equal(JSON.stringify(bills), snapshot);
});

test('excludes invalid or missing due dates and handles invalid today safely', () => {
  const today = '2026-12-28';
  const bills = [
    makeBill('valid', {dueDate: '2026-12-30', status: 'Pending'}),
    makeBill('missing', {dueDate: undefined, status: 'Pending'}),
    makeBill('empty', {dueDate: '', status: 'Pending'}),
    makeBill('impossible', {dueDate: '2026-02-31', status: 'Pending'}),
    makeBill('garbage', {dueDate: 'not-a-date', status: 'Pending'})
  ];

  for (const window of ['7', '15', '30', 'upcoming']) {
    assert.deepEqual(utils.filterBills(bills, {upcoming: window, today}).map(b => b.id), ['valid']);
    assert.deepEqual(utils.filterBills(bills, {upcoming: window, today: 'invalid'}), []);
  }
});

test('combines upcoming filter cleanly with category, search, status, and sort', () => {
  const today = '2026-12-28';
  const bills = [
    makeBill('netToday', {name: 'Fiber Net', category: 'Internet', dueDate: '2026-12-28', status: 'Pending'}),
    makeBill('netLater', {name: 'Backup Net', category: 'Internet', dueDate: '2027-01-10', status: 'Pending'}),
    makeBill('powerSoon', {name: 'City Power', category: 'Electricity', dueDate: '2027-01-01', status: 'Pending'}),
    makeBill('netPaid', {name: 'Paid Net', category: 'Internet', dueDate: '2026-12-29', status: 'Paid'}),
    makeBill('netOverdue', {name: 'Late Net', category: 'Internet', dueDate: '2026-12-20', status: 'Overdue'})
  ];

  assert.deepEqual(
    utils.filterBills(bills, {upcoming: '15', category: 'Internet', query: 'net', sort: 'descending', today}).map(b => b.id),
    ['netLater', 'netToday']
  );
  assert.deepEqual(
    utils.filterBills(bills, {upcoming: '7', status: 'Paid', today}),
    []
  );
  assert.deepEqual(
    utils.filterBills(bills, {upcoming: 'upcoming', status: 'Overdue', today}),
    []
  );
  assert.deepEqual(
    utils.filterBills(bills, {upcoming: '7', status: 'Pending', category: 'Internet', today}).map(b => b.id),
    ['netToday']
  );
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
    add(option) {
      element.options.push(option);
      if (element.options.length === 1) element.value = option.value;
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

test('app bills dashboard filters upcoming bills, resets with Clear filters, preserves storage, and isolates accounts', () => {
  const now = new Date();
  const todayIso = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-bills-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-bills-v1:' + encodeURIComponent('bob@example.com');
  const aliceBills = [
    makeBill('overdue', {name: 'Late Power', category: 'Electricity', dueDate: addDaysUtc(todayIso, -2)}),
    makeBill('today', {name: 'Today Internet', category: 'Internet', dueDate: todayIso}),
    makeBill('paidToday', {
      name: 'Paid Water',
      category: 'Water',
      dueDate: todayIso,
      frequency: 'One-time',
      payments: [{id: 'p1', dueDate: todayIso, paidDate: todayIso, amountPaise: 100000}]
    }),
    makeBill('d7', {name: 'Week EMI', category: 'EMI', dueDate: addDaysUtc(todayIso, 7)}),
    makeBill('d15', {name: 'Half Month Rent', category: 'Rent', dueDate: addDaysUtc(todayIso, 15)}),
    makeBill('d30', {name: 'Month Insurance', category: 'Insurance', dueDate: addDaysUtc(todayIso, 30)}),
    makeBill('d45', {name: 'Later Other', category: 'Other', dueDate: addDaysUtc(todayIso, 45)})
  ];
  const bobBills = [
    makeBill('bob1', {name: 'Bob Internet', category: 'Internet', dueDate: addDaysUtc(todayIso, 3)})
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
  localStorage.setItem(aliceKey, JSON.stringify(aliceBills));
  localStorage.setItem(bobKey, JSON.stringify(bobBills));
  const aliceBefore = localStorage.getItem(aliceKey);
  const bobBefore = localStorage.getItem(bobKey);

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
  const window = {location: {hash: '#bills'}, addEventListener() {}, dispatchEvent() {}};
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

  const search = findById(main, 'bill-search');
  const statusFilter = findById(main, 'bill-status-filter');
  const categoryFilter = findById(main, 'bill-category-filter');
  const upcomingFilter = findById(main, 'bill-upcoming-filter');
  const sort = findById(main, 'bill-sort');
  const clearFilters = findById(main, 'bill-clear-filters');
  const list = findById(main, 'bill-list');

  assert.ok(upcomingFilter);
  assert.equal(upcomingFilter.value, 'all');
  assert.deepEqual(upcomingFilter.options.map(o => [o.text, o.value]), [
    ['All bills', 'all'],
    ['Due within 7 days', '7'],
    ['Due within 15 days', '15'],
    ['Due within 30 days', '30'],
    ['All upcoming bills', 'upcoming']
  ]);

  const ids = () => list.children.map(card => card.getAttribute('aria-labelledby'));

  upcomingFilter.value = '7';
  upcomingFilter.dispatchEvent('change');
  assert.deepEqual(ids(), ['bill-title-today', 'bill-title-d7']);

  upcomingFilter.value = '15';
  upcomingFilter.dispatchEvent('change');
  assert.deepEqual(ids(), ['bill-title-today', 'bill-title-d7', 'bill-title-d15']);

  upcomingFilter.value = '30';
  upcomingFilter.dispatchEvent('change');
  assert.deepEqual(ids(), ['bill-title-today', 'bill-title-d7', 'bill-title-d15', 'bill-title-d30']);

  upcomingFilter.value = 'upcoming';
  upcomingFilter.dispatchEvent('change');
  assert.deepEqual(ids(), ['bill-title-today', 'bill-title-d7', 'bill-title-d15', 'bill-title-d30', 'bill-title-d45']);

  // Combined with category filter
  categoryFilter.value = 'Internet';
  search.value = 'today';
  statusFilter.value = 'Pending';
  sort.value = 'descending';
  categoryFilter.dispatchEvent('change');
  assert.deepEqual(ids(), ['bill-title-today']);

  // Clear filters resets upcoming filter and all other controls
  clearFilters.click();
  assert.equal(upcomingFilter.value, 'all');
  assert.equal(categoryFilter.value, 'All');
  assert.equal(statusFilter.value, 'All');
  assert.equal(search.value, '');
  assert.equal(sort.value, 'ascending');
  assert.equal(ids().length, aliceBills.length);

  // Storage untouched
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Account isolation
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#bills');
  const bobUpcoming = findById(main, 'bill-upcoming-filter');
  bobUpcoming.value = '7';
  bobUpcoming.dispatchEvent('change');
  assert.deepEqual(
    findById(main, 'bill-list').children.map(card => card.getAttribute('aria-labelledby')),
    ['bill-title-bob1']
  );
  assert.doesNotMatch(collectText(findById(main, 'bill-list')), /Today Internet/);
});
