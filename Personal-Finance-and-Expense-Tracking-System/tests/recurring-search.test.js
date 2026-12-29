'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../finance-utils.js');

const root = path.resolve(__dirname, '..');

function makeSchedule(id, overrides = {}) {
  return {
    id,
    title: 'Schedule ' + id,
    amountPaise: 100000,
    type: 'Expense',
    category: 'Bills',
    frequency: 'Monthly',
    startDate: '2027-06-01',
    nextOccurrenceIndex: 0,
    nextDueDate: '2027-06-01',
    endDate: null,
    status: 'Active',
    description: '',
    ...overrides
  };
}

function ids(list) {
  return list.map(item => (item ? item.id : null));
}

test('supports case-insensitive partial matching against title, category, description, type, and frequency', () => {
  const schedules = [
    makeSchedule('rent', {
      title: 'Apartment Rent',
      category: 'Housing',
      type: 'Expense',
      frequency: 'Monthly',
      description: 'Paid to landlord'
    }),
    makeSchedule('salary', {
      title: 'Primary Paycheck',
      category: 'Salary',
      type: 'Income',
      frequency: 'Monthly',
      description: 'Acme Corp payroll'
    }),
    makeSchedule('commute', {
      title: 'Metro Pass',
      category: 'Transport',
      type: 'Expense',
      frequency: 'Weekly',
      description: 'Subway refill'
    }),
    makeSchedule('insurance', {
      title: 'Car Policy',
      category: 'Health',
      type: 'Expense',
      frequency: 'Yearly',
      description: 'Annual renewal'
    })
  ];

  // Partial & case-insensitive title match with surrounding spaces
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: '  paY  '})), ['salary']);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'PART'})), ['rent']);

  // Category match
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'hous'})), ['rent']);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'TRANSPORT'})), ['commute']);

  // Description, type, and frequency match
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'landlord'})), ['rent']);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'incom'})), ['salary']);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'week'})), ['commute']);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'YEARLY'})), ['insurance']);
});

test('handles empty, whitespace, and nullish queries by returning all matching schedules', () => {
  const schedules = [
    makeSchedule('b', {title: 'Beta', nextDueDate: '2027-07-01'}),
    makeSchedule('a', {title: 'Alpha', nextDueDate: '2027-03-01'})
  ];
  for (const query of ['', '   ', null, undefined]) {
    assert.deepEqual(
      ids(utils.filterRecurringTransactions(schedules, {query})),
      ['a', 'b']
    );
  }
});

test('safely handles missing fields, malformed records, and non-array inputs without mutating originals', () => {
  const schedules = [
    null,
    undefined,
    'bad-record',
    {id: 'sparse', status: 'Active', nextDueDate: '2027-04-01'},
    {id: 'nonstring', title: 123, category: null, description: undefined, type: {}, frequency: [], status: 'Active', nextDueDate: '2027-02-01'},
    makeSchedule('valid', {title: 'Electric Bill', category: 'Bills', description: 'Utility'})
  ];
  const snapshot = JSON.stringify(schedules);

  // Should not match stringified undefined/null/object tokens
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'undefined'})), []);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'null'})), []);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'object'})), []);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: '123'})), []);

  // Valid record still matches; malformed non-object records are dropped on empty query
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: 'electr'})), ['valid']);
  assert.deepEqual(ids(utils.filterRecurringTransactions(schedules, {query: ''})), ['nonstring', 'sparse', 'valid']);

  // Non-array inputs return empty array
  assert.deepEqual(utils.filterRecurringTransactions(null, {query: 'rent'}), []);
  assert.deepEqual(utils.filterRecurringTransactions({}, {query: 'rent'}), []);

  // Original array and records are never mutated
  assert.equal(JSON.stringify(schedules), snapshot);
});

test('combines search with category, status, and next-due sorting without mutating input', () => {
  const schedules = [
    makeSchedule('z-bill', {title: 'Zeta Cloud', category: 'Bills', status: 'Active', startDate: '2027-08-01', nextDueDate: '2027-08-01', description: 'plan'}),
    makeSchedule('a-bill', {title: 'Alpha Cloud', category: 'Bills', status: 'Active', startDate: '2027-08-01', nextDueDate: '2027-08-01', description: 'plan'}),
    makeSchedule('early-bill', {title: 'Cloud Backup', category: 'Bills', status: 'Active', startDate: '2027-02-01', nextDueDate: '2027-02-01', description: 'plan'}),
    makeSchedule('paused-bill', {title: 'Cloud Music', category: 'Bills', status: 'Paused', startDate: '2027-01-01', nextDueDate: '2027-01-01', description: 'plan'}),
    makeSchedule('ended-bill', {title: 'Old Cloud', category: 'Bills', startDate: '2020-01-01', endDate: '2020-01-01', nextOccurrenceIndex: 1, nextDueDate: null, description: 'plan'}),
    makeSchedule('other-cat', {title: 'Cloud Storage', category: 'Education', status: 'Active', startDate: '2027-05-01', nextDueDate: '2027-05-01', description: 'plan'})
  ];
  const snapshot = JSON.stringify(schedules);

  assert.deepEqual(
    ids(utils.filterRecurringTransactions(schedules, {
      query: 'cloud',
      category: 'Bills',
      status: 'Active',
      sort: 'next-due-asc'
    })),
    ['early-bill', 'z-bill', 'a-bill']
  );

  assert.deepEqual(
    ids(utils.filterRecurringTransactions(schedules, {
      query: 'cloud',
      category: 'Bills',
      status: 'Active',
      sort: 'next-due-desc'
    })),
    ['z-bill', 'a-bill', 'early-bill']
  );

  assert.deepEqual(
    ids(utils.filterRecurringTransactions(schedules, {
      query: 'cloud',
      category: 'Bills',
      status: 'Active',
      sort: 'default'
    })),
    ['early-bill', 'a-bill', 'z-bill']
  );

  assert.deepEqual(
    ids(utils.filterRecurringTransactions(schedules, {
      query: 'cloud',
      category: 'Bills',
      status: 'Paused'
    })),
    ['paused-bill']
  );

  assert.deepEqual(
    ids(utils.filterRecurringTransactions(schedules, {
      query: 'cloud',
      category: 'Bills',
      status: 'Ended'
    })),
    ['ended-bill']
  );

  assert.equal(JSON.stringify(schedules), snapshot);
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

test('app recurring dashboard searches across fields, shows contextual empty state, clears filters, avoids mutation, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-recurring-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-recurring-v1:' + encodeURIComponent('bob@example.com');

  const aliceSchedules = [
    makeSchedule('r1', {
      title: 'Home Rent',
      category: 'Housing',
      type: 'Expense',
      frequency: 'Monthly',
      startDate: '2027-04-01',
      nextDueDate: '2027-04-01',
      description: 'Apartment lease'
    }),
    makeSchedule('r2', {
      title: 'Payday',
      category: 'Salary',
      type: 'Income',
      frequency: 'Monthly',
      startDate: '2027-05-01',
      nextDueDate: '2027-05-01',
      description: 'Employer deposit'
    }),
    makeSchedule('r3', {
      title: 'Transit Card',
      category: 'Transport',
      type: 'Expense',
      frequency: 'Weekly',
      startDate: '2027-02-01',
      nextDueDate: '2027-02-01',
      status: 'Paused',
      description: 'Commute pass'
    })
  ];
  const bobSchedules = [
    makeSchedule('b1', {
      title: 'Bob Rent',
      category: 'Housing',
      type: 'Expense',
      frequency: 'Monthly',
      startDate: '2027-03-01',
      nextDueDate: '2027-03-01',
      description: 'Private lease'
    })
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
  localStorage.setItem(aliceKey, JSON.stringify(aliceSchedules));
  localStorage.setItem(bobKey, JSON.stringify(bobSchedules));
  const aliceBefore = localStorage.getItem(aliceKey);
  const bobBefore = localStorage.getItem(bobKey);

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
    location: {hash: '#recurring'},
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

  const search = findById(main, 'recurring-search');
  const categoryFilter = findById(main, 'recurring-category-filter');
  const statusFilter = findById(main, 'recurring-status-filter');
  const sortSelect = findById(main, 'recurring-sort');
  const clearFilters = findById(main, 'recurring-clear-filters');
  const list = findById(main, 'recurring-list');
  assert.ok(search);
  assert.ok(clearFilters);

  const cardOrder = (el = list) => el.children.map(card => card.getAttribute('aria-labelledby'));

  // Search by category (case-insensitive partial)
  search.value = 'HOUS';
  search.dispatchEvent('input', {});
  assert.deepEqual(cardOrder(), ['recurring-title-r1']);

  // Search by type
  search.value = 'income';
  search.dispatchEvent('input', {});
  assert.deepEqual(cardOrder(), ['recurring-title-r2']);

  // Search by frequency combined with latest-first sort
  search.value = 'monthly';
  sortSelect.value = 'next-due-desc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(), ['recurring-title-r2', 'recurring-title-r1']);

  // Helpful empty state when no schedule matches search
  search.value = 'nonexistent-xyz';
  search.dispatchEvent('input', {});
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].className, 'recurring-empty');
  assert.match(collectText(list.children[0]), /nonexistent-xyz/);
  assert.match(collectText(list.children[0]), /clear filters/i);

  // Helpful empty state when search + filter yield no results
  categoryFilter.value = 'Housing';
  categoryFilter.dispatchEvent('change', {});
  assert.match(collectText(list.children[0]), /nonexistent-xyz/);
  assert.match(collectText(list.children[0]), /selected filters/i);

  // Clear filters resets search, category, status, and sort
  statusFilter.value = 'Active';
  clearFilters.click();
  assert.equal(search.value, '');
  assert.equal(categoryFilter.value, 'All');
  assert.equal(statusFilter.value, 'All');
  assert.equal(sortSelect.value, 'default');
  assert.deepEqual(cardOrder(), [
    'recurring-title-r3',
    'recurring-title-r1',
    'recurring-title-r2'
  ]);

  // Empty state for filters only
  categoryFilter.value = 'Education';
  categoryFilter.dispatchEvent('change', {});
  assert.equal(list.children[0].className, 'recurring-empty');
  assert.match(collectText(list.children[0]), /selected filters/i);

  // Storage is never mutated
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Account switch isolates search results (Alice's schedules never leak into Bob's view)
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#recurring');
  const bobSearch = findById(main, 'recurring-search');
  const bobList = findById(main, 'recurring-list');
  bobSearch.value = 'rent';
  bobSearch.dispatchEvent('input', {});
  assert.deepEqual(cardOrder(bobList), ['recurring-title-b1']);

  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);
});
