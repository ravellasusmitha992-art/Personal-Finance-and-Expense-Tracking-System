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
    dueDate: '2026-12-30',
    frequency: 'Monthly',
    anchorMonth: 12,
    anchorDay: 30,
    payments: [],
    ...overrides
  };
}

test('filters bills by category, search, status, and due date sort without mutating input', () => {
  const bills = [
    makeBill('a', {name: 'Fiber Net', category: 'Internet', dueDate: '2026-12-20', status: 'Pending'}),
    makeBill('b', {name: 'Home Power', category: 'Electricity', dueDate: '2026-12-10', status: 'Overdue'}),
    makeBill('c', {name: 'Mobile Net', category: 'Internet', dueDate: '2026-12-15', status: 'Paid'}),
    makeBill('d', {name: 'House Rent', category: 'Rent', dueDate: '2026-12-05', status: 'Pending'})
  ];
  const snapshot = JSON.stringify(bills);

  assert.deepEqual(
    utils.filterBills(bills, {category: 'Internet'}).map(b => b.id),
    ['c', 'a']
  );
  assert.deepEqual(
    utils.filterBills(bills, {category: 'Internet', sort: 'descending'}).map(b => b.id),
    ['a', 'c']
  );
  assert.deepEqual(
    utils.filterBills(bills, {category: 'Internet', status: 'Pending', query: 'fiber'}).map(b => b.id),
    ['a']
  );
  assert.deepEqual(
    utils.filterBills(bills, {category: 'Insurance'}),
    []
  );
  assert.deepEqual(
    utils.filterBills(bills, {category: 'All'}).map(b => b.id),
    ['d', 'b', 'c', 'a']
  );
  assert.equal(JSON.stringify(bills), snapshot);
});

test('handles missing, legacy, and malformed bill records safely', () => {
  const bills = [
    makeBill('missing', {category: undefined, dueDate: '2026-12-01'}),
    makeBill('empty', {category: '', dueDate: '2026-12-02'}),
    makeBill('legacy', {category: 'Cable', dueDate: '2026-12-03'}),
    makeBill('valid', {category: 'Water', dueDate: '2026-12-04'}),
    null
  ];
  assert.deepEqual(
    utils.filterBills(bills, {category: 'All'}).map(b => b.id),
    ['missing', 'empty', 'legacy', 'valid']
  );
  assert.deepEqual(
    utils.filterBills(bills, {category: 'Water'}).map(b => b.id),
    ['valid']
  );
  assert.deepEqual(
    utils.filterBills(bills, {category: 'Cable'}).map(b => b.id),
    ['legacy']
  );
  assert.deepEqual(utils.filterBills(null, {category: 'Water'}), []);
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

test('app bills dashboard filters by category, combines filters, clears filters, shows empty message, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-bills-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-bills-v1:' + encodeURIComponent('bob@example.com');
  const aliceBills = [
    makeBill('b1', {name: 'Fiber Internet', category: 'Internet', dueDate: '2026-12-30'}),
    makeBill('b2', {name: 'City Power', category: 'Electricity', dueDate: '2020-01-10'}),
    makeBill('b3', {
      name: 'Health Cover',
      category: 'Insurance',
      dueDate: '2026-12-15',
      frequency: 'One-time',
      payments: [{id: 'p1', dueDate: '2026-12-15', paidDate: '2026-12-10', amountPaise: 100000}]
    })
  ];
  const bobBills = [
    makeBill('bob1', {name: 'Bob Rent', category: 'Rent', dueDate: '2026-12-25'})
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
  const sort = findById(main, 'bill-sort');
  const clearFilters = findById(main, 'bill-clear-filters');
  const list = findById(main, 'bill-list');

  assert.ok(categoryFilter);
  assert.ok(clearFilters);
  assert.deepEqual(categoryFilter.options.map(o => o.value), [
    'All', 'Rent', 'Electricity', 'Internet', 'Water', 'EMI', 'Insurance', 'Other'
  ]);
  assert.equal(categoryFilter.options[0].text, 'All categories');

  const ids = () => list.children.map(card => card.getAttribute('aria-labelledby'));
  assert.deepEqual(ids(), ['bill-title-b2', 'bill-title-b3', 'bill-title-b1']);

  // Single category filter
  categoryFilter.value = 'Internet';
  categoryFilter.dispatchEvent('change');
  assert.deepEqual(ids(), ['bill-title-b1']);

  // Combined filter producing empty result
  statusFilter.value = 'Overdue';
  statusFilter.dispatchEvent('change');
  assert.match(collectText(list), /No bills match your search or filters\./);

  // Matching combined filter
  categoryFilter.value = 'Electricity';
  search.value = 'power';
  sort.value = 'descending';
  search.dispatchEvent('input');
  assert.deepEqual(ids(), ['bill-title-b2']);

  // Clear filters restores all controls and bills
  clearFilters.click();
  assert.equal(search.value, '');
  assert.equal(statusFilter.value, 'All');
  assert.equal(categoryFilter.value, 'All');
  assert.equal(sort.value, 'ascending');
  assert.deepEqual(ids(), ['bill-title-b2', 'bill-title-b3', 'bill-title-b1']);

  // Filtering never mutates stored bills or payment history
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Account isolation: Bob sees only Bob's bills
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#bills');
  assert.deepEqual(
    findById(main, 'bill-list').children.map(card => card.getAttribute('aria-labelledby')),
    ['bill-title-bob1']
  );
  assert.doesNotMatch(collectText(findById(main, 'bill-list')), /Fiber Internet/);
});
