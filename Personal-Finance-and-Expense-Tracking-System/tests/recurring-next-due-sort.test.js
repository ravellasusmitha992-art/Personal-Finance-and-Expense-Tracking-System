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
    startDate: '2026-06-01',
    nextOccurrenceIndex: 0,
    nextDueDate: '2026-06-01',
    endDate: null,
    status: 'Active',
    description: '',
    ...overrides
  };
}

function ids(list) {
  return list.map(item => (item ? item.id : null));
}

test('sorts recurring transactions earliest-first and latest-first by nextDueDate', () => {
  const schedules = [
    makeSchedule('mid', {title: 'Mid', nextDueDate: '2026-06-15'}),
    makeSchedule('late', {title: 'Late', nextDueDate: '2026-12-01'}),
    makeSchedule('early', {title: 'Early', nextDueDate: '2026-01-10'}),
    makeSchedule('far', {title: 'Far', nextDueDate: '9999-12-31'})
  ];
  assert.deepEqual(
    ids(utils.sortRecurringTransactions(schedules, 'next-due-asc')),
    ['early', 'mid', 'late', 'far']
  );
  assert.deepEqual(
    ids(utils.sortRecurringTransactions(schedules, 'next-due-desc')),
    ['far', 'late', 'mid', 'early']
  );
});

test('uses a stable sort so equal due dates retain original relative order in both directions', () => {
  const schedules = [
    makeSchedule('z', {title: 'Zebra', nextDueDate: '2026-08-15'}),
    makeSchedule('a', {title: 'Alpha', nextDueDate: '2026-08-15'}),
    makeSchedule('early', {title: 'Early', nextDueDate: '2026-05-01'}),
    makeSchedule('m', {title: 'Middle', nextDueDate: '2026-08-15'})
  ];
  assert.deepEqual(
    ids(utils.sortRecurringTransactions(schedules, 'next-due-asc')),
    ['early', 'z', 'a', 'm']
  );
  assert.deepEqual(
    ids(utils.sortRecurringTransactions(schedules, 'next-due-desc')),
    ['z', 'a', 'm', 'early']
  );
});

test('preserves existing default ordering and falls back to default for unknown sort options', () => {
  const schedules = [
    makeSchedule('z', {title: 'Zebra', nextDueDate: '2026-08-15'}),
    makeSchedule('a', {title: 'Alpha', nextDueDate: '2026-08-15'}),
    makeSchedule('ended-b', {title: 'Beta Ended', nextDueDate: null}),
    makeSchedule('early', {title: 'Early', nextDueDate: '2026-05-01'}),
    makeSchedule('ended-a', {title: 'Alpha Ended', nextDueDate: null}),
    makeSchedule('dup-1', {title: 'Same', nextDueDate: '2026-06-01'}),
    makeSchedule('dup-2', {title: 'Same', nextDueDate: '2026-06-01'})
  ];
  const expected = ['early', 'dup-1', 'dup-2', 'a', 'z', 'ended-a', 'ended-b'];
  assert.deepEqual(ids(utils.sortRecurringTransactions(schedules, 'default')), expected);
  assert.deepEqual(ids(utils.sortRecurringTransactions(schedules, 'unknown-mode')), expected);
  assert.deepEqual(ids(utils.sortRecurringTransactions(schedules)), expected);
});

test('keeps missing, invalid, and malformed due dates at the bottom in both directions and default', () => {
  const schedules = [
    makeSchedule('null-due', {title: 'Null Due', nextDueDate: null}),
    makeSchedule('late', {title: 'Late', nextDueDate: '2027-03-01'}),
    makeSchedule('invalid-cal', {title: 'Invalid Calendar', nextDueDate: '2026-02-31'}),
    makeSchedule('empty', {title: 'Empty', nextDueDate: ''}),
    makeSchedule('early', {title: 'Early', nextDueDate: '2026-01-10'}),
    makeSchedule('invalid-text', {title: 'Invalid Text', nextDueDate: 'not-a-date'}),
    makeSchedule('undef', {title: 'Undefined', nextDueDate: undefined}),
    null,
    makeSchedule('max-date', {title: 'Max Date', nextDueDate: '9999-12-31'})
  ];
  assert.deepEqual(
    ids(utils.sortRecurringTransactions(schedules, 'next-due-asc')),
    ['early', 'late', 'max-date', 'null-due', 'invalid-cal', 'empty', 'invalid-text', 'undef', null]
  );
  assert.deepEqual(
    ids(utils.sortRecurringTransactions(schedules, 'next-due-desc')),
    ['max-date', 'late', 'early', 'null-due', 'invalid-cal', 'empty', 'invalid-text', 'undef', null]
  );
  const def = ids(utils.sortRecurringTransactions(schedules, 'default'));
  assert.deepEqual(def.slice(0, 3), ['early', 'late', 'max-date']);
  assert.equal(def.length, 9);
});

test('does not mutate original records and handles non-array inputs safely', () => {
  const schedules = [
    makeSchedule('b', {title: 'Beta', nextDueDate: '2026-09-01'}),
    makeSchedule('a', {title: 'Alpha', nextDueDate: '2026-04-01'}),
    makeSchedule('c', {title: 'Gamma', nextDueDate: null})
  ];
  const snapshot = JSON.stringify(schedules);
  for (const mode of ['default', 'next-due-asc', 'next-due-desc']) {
    const result = utils.sortRecurringTransactions(schedules, mode);
    assert.notEqual(result, schedules);
    assert.equal(JSON.stringify(schedules), snapshot);
  }
  assert.deepEqual(utils.sortRecurringTransactions(null, 'next-due-asc'), []);
  assert.deepEqual(utils.sortRecurringTransactions(undefined, 'next-due-desc'), []);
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

test('app recurring dashboard renders sort dropdown, combines sorting with filters, avoids storage mutation, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-recurring-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-recurring-v1:' + encodeURIComponent('bob@example.com');

  const aliceSchedules = [
    makeSchedule('r1', {
      title: 'Zebra Streaming',
      category: 'Bills',
      startDate: '2027-06-15',
      nextDueDate: '2027-06-15',
      description: 'monthly plan'
    }),
    makeSchedule('r2', {
      title: 'Alpha Utility',
      category: 'Bills',
      startDate: '2027-06-15',
      nextDueDate: '2027-06-15',
      description: 'monthly plan'
    }),
    makeSchedule('r3', {
      title: 'Internet',
      category: 'Bills',
      startDate: '2027-02-01',
      nextDueDate: '2027-02-01',
      status: 'Paused',
      description: 'monthly plan'
    }),
    makeSchedule('r4', {
      title: 'Rent',
      category: 'Housing',
      startDate: '2027-04-01',
      nextDueDate: '2027-04-01',
      description: 'apartment rent'
    }),
    makeSchedule('r5', {
      title: 'Old Plan',
      category: 'Bills',
      startDate: '2020-01-01',
      endDate: '2020-01-01',
      nextOccurrenceIndex: 1,
      nextDueDate: null,
      description: 'monthly plan'
    })
  ];
  const bobSchedules = [
    makeSchedule('b1', {
      title: 'Bob Gym',
      category: 'Health',
      startDate: '2027-05-10',
      nextDueDate: '2027-05-10',
      description: 'fitness'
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

  const sortSelect = findById(main, 'recurring-sort');
  const searchInput = findById(main, 'recurring-search');
  const categoryFilter = findById(main, 'recurring-category-filter');
  const statusFilter = findById(main, 'recurring-status-filter');
  const list = findById(main, 'recurring-list');
  assert.ok(sortSelect);
  assert.equal(sortSelect.value, 'default');
  assert.deepEqual(sortSelect.options.map(o => o.text), [
    'Default',
    'Next Due: Earliest First',
    'Next Due: Latest First'
  ]);

  const cardOrder = (el = list) => el.children.map(card => card.getAttribute('aria-labelledby'));

  // Default ordering preserves nextDueDate asc (null last) then title asc
  assert.deepEqual(cardOrder(), [
    'recurring-title-r3',
    'recurring-title-r4',
    'recurring-title-r2',
    'recurring-title-r1',
    'recurring-title-r5'
  ]);

  // Earliest first preserves original relative order for equal dates (r1 before r2) and keeps null last
  sortSelect.value = 'next-due-asc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(), [
    'recurring-title-r3',
    'recurring-title-r4',
    'recurring-title-r1',
    'recurring-title-r2',
    'recurring-title-r5'
  ]);

  // Latest first preserves original relative order for equal dates (r1 before r2) and keeps null last
  sortSelect.value = 'next-due-desc';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(), [
    'recurring-title-r1',
    'recurring-title-r2',
    'recurring-title-r4',
    'recurring-title-r3',
    'recurring-title-r5'
  ]);

  // Combine with search, category, and status filters
  searchInput.value = 'monthly plan';
  searchInput.dispatchEvent('input', {});
  assert.deepEqual(cardOrder(), [
    'recurring-title-r1',
    'recurring-title-r2',
    'recurring-title-r3',
    'recurring-title-r5'
  ]);

  categoryFilter.value = 'Bills';
  categoryFilter.dispatchEvent('change', {});
  statusFilter.value = 'Active';
  statusFilter.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(), [
    'recurring-title-r1',
    'recurring-title-r2'
  ]);

  // Back to default switches tie-break to title ascending while keeping filters applied
  sortSelect.value = 'default';
  sortSelect.dispatchEvent('change', {});
  assert.deepEqual(cardOrder(), [
    'recurring-title-r2',
    'recurring-title-r1'
  ]);

  // Re-switch to latest first before account switch to verify reset
  sortSelect.value = 'next-due-desc';
  sortSelect.dispatchEvent('change', {});

  // Sorting and filtering never mutate stored recurring schedules
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Account switch resets sort selection to default and isolates schedules
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#recurring');
  const bobSortSelect = findById(main, 'recurring-sort');
  const bobList = findById(main, 'recurring-list');
  assert.equal(bobSortSelect.value, 'default');
  assert.deepEqual(cardOrder(bobList), ['recurring-title-b1']);

  // Storage remains untouched
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);
});
