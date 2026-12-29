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
    note: 'Sample',
    group: 'Food',
    type: 'Expense',
    value: 10000,
    ...overrides
  };
}

test('generates accurate calendar grid alignment, trailing cells, and leap year day counts', () => {
  const leap2024 = utils.monthlyCashFlowCalendar([], '2024-02');
  assert.equal(leap2024.daysInMonth, 29);
  assert.equal(leap2024.firstWeekday, 4); // Thursday
  assert.equal((leap2024.firstWeekday + leap2024.daysInMonth + leap2024.trailingEmptyCells) % 7, 0);
  assert.equal(leap2024.days[28].date, '2024-02-29');
  assert.equal(leap2024.days[28].weekday, 4);

  const nonLeap2026 = utils.monthlyCashFlowCalendar([], '2026-02');
  assert.equal(nonLeap2026.daysInMonth, 28);
  assert.equal(nonLeap2026.firstWeekday, 0); // Sunday
  assert.equal(nonLeap2026.trailingEmptyCells, 0);

  const centuryLeap2000 = utils.monthlyCashFlowCalendar([], '2000-02');
  assert.equal(centuryLeap2000.daysInMonth, 29);
  assert.equal(centuryLeap2000.firstWeekday, 2); // Tuesday

  const centuryNonLeap1900 = utils.monthlyCashFlowCalendar([], '1900-02');
  assert.equal(centuryNonLeap1900.daysInMonth, 28);
  assert.equal(centuryNonLeap1900.firstWeekday, 4); // Thursday

  const saturdayStart = utils.monthlyCashFlowCalendar([], '2026-08');
  assert.equal(saturdayStart.daysInMonth, 31);
  assert.equal(saturdayStart.firstWeekday, 6); // Saturday
  assert.equal((saturdayStart.firstWeekday + saturdayStart.daysInMonth + saturdayStart.trailingEmptyCells) % 7, 0);
});

test('computes daily and monthly cash flow totals, day kinds, and ignores out-of-month or malformed records without mutating', () => {
  const rows = [
    makeRow({date: '2026-12-01', note: 'Salary', group: 'Salary', type: 'Income', value: 500000}),
    makeRow({date: '2026-12-01', note: 'Rent', group: 'Housing', type: 'Expense', value: 150000}),
    makeRow({date: '2026-12-05', note: 'Bonus', group: 'Other', type: 'Income', value: 50000}),
    makeRow({date: '2026-12-10', note: 'Groceries', group: 'Food', type: 'Expense', value: 80000}),
    makeRow({date: '2026-12-10', note: 'Coffee', group: 'Food', type: 'Expense', value: 20000}),
    makeRow({date: '2026-11-30', note: 'Prev Month', group: 'Food', type: 'Expense', value: 99999}),
    makeRow({date: '2027-01-01', note: 'Next Year', group: 'Salary', type: 'Income', value: 99999}),
    null,
    'bad',
    {date: '2026-12-32', type: 'Expense', value: 5000},
    {date: '2026-12-15', type: 'Transfer', value: 5000},
    {date: '2026-12-15', type: 'Expense', value: -500}
  ];
  const snapshot = JSON.stringify(rows);

  const cal = utils.monthlyCashFlowCalendar(rows, '2026-12');
  assert.equal(cal.hasTransactions, true);
  assert.deepEqual(cal.totals, {income: 550000, expenses: 250000, net: 300000, count: 5});

  const day1 = cal.days[0];
  assert.equal(day1.kind, 'both');
  assert.equal(day1.income, 500000);
  assert.equal(day1.expenses, 150000);
  assert.equal(day1.net, 350000);
  assert.equal(day1.transactions.length, 2);

  const day5 = cal.days[4];
  assert.equal(day5.kind, 'income');
  assert.equal(day5.income, 50000);
  assert.equal(day5.expenses, 0);

  const day10 = cal.days[9];
  assert.equal(day10.kind, 'expense');
  assert.equal(day10.income, 0);
  assert.equal(day10.expenses, 100000);
  assert.equal(day10.transactions.length, 2);

  const day2 = cal.days[1];
  assert.equal(day2.kind, 'none');
  assert.equal(day2.count, 0);

  // Empty month & invalid month
  const empty = utils.monthlyCashFlowCalendar(rows, '2025-07');
  assert.equal(empty.hasTransactions, false);
  assert.equal(empty.daysInMonth, 31);
  assert.deepEqual(empty.totals, {income: 0, expenses: 0, net: 0, count: 0});

  const invalid = utils.monthlyCashFlowCalendar(rows, '2026-13');
  assert.equal(invalid.month, '');
  assert.equal(invalid.daysInMonth, 0);
  assert.equal(invalid.hasTransactions, false);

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

function collectText(el) {
  let text = el.textContent || '';
  for (const child of el.children || []) text += ' ' + collectText(child);
  return text;
}

test('app overview calendar renders grid, navigates months, shows day details and empty months, isolates accounts, and avoids mutation', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-v1:' + encodeURIComponent('bob@example.com');

  const now = new Date();
  const currentMonth = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 7);
  const prevMonth = utils.shiftMonth(currentMonth, -1);
  const nextMonth = utils.shiftMonth(currentMonth, 1);

  const aliceData = {
    rows: [
      makeRow({date: currentMonth + '-05', note: 'Salary', group: 'Salary', type: 'Income', value: 400000}),
      makeRow({date: currentMonth + '-05', note: 'Groceries', group: 'Food', type: 'Expense', value: 120000}),
      makeRow({date: currentMonth + '-12', note: 'Utilities', group: 'Bills', type: 'Expense', value: 80000}),
      makeRow({date: prevMonth + '-15', note: 'Prior Rent', group: 'Housing', type: 'Expense', value: 150000})
    ],
    limits: {}
  };
  const bobData = {
    rows: [
      makeRow({date: currentMonth + '-03', note: 'Bob Freelance', group: 'Salary', type: 'Income', value: 90000})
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
    alert() {}, confirm: () => true
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sandbox, {filename: 'app.js'});

  const grid = getEl('calendar-grid');
  const incomeEl = getEl('calendar-income');
  const expensesEl = getEl('calendar-expenses');
  const netEl = getEl('calendar-net');
  const emptyEl = getEl('calendar-empty');
  const detailsEl = getEl('calendar-day-details');
  const dayHeading = getEl('calendar-day-heading');
  const dayList = getEl('calendar-day-transactions');
  const prevBtn = getEl('calendar-prev-month');
  const nextBtn = getEl('calendar-next-month');
  const aliceBefore = localStorage.getItem(aliceKey);
  const bobBefore = localStorage.getItem(bobKey);

  // Current month totals and grid alignment (total cells divisible by 7)
  assert.equal(grid.children.length % 7, 0);
  assert.match(incomeEl.textContent, /4,000/);
  assert.match(expensesEl.textContent, /2,000/);
  assert.match(netEl.textContent, /\+.*2,000/);
  assert.equal(emptyEl.hidden, true);
  assert.equal(detailsEl.hidden, true);

  // Day 5 has both income and expenses
  const day5 = grid.children.find(cell => cell.dataset && cell.dataset.date === currentMonth + '-05');
  assert.ok(day5);
  assert.equal(day5.classList.contains('kind-both'), true);
  day5.click();
  assert.equal(detailsEl.hidden, false);
  assert.equal(dayHeading.textContent, currentMonth + '-05');
  assert.equal(dayList.children.length, 2);
  assert.match(collectText(dayList), /Salary/);
  assert.match(collectText(dayList), /Groceries/);

  // Navigate to previous month: clears stale selected day, updates totals
  prevBtn.click();
  assert.equal(getEl('month').value, prevMonth);
  assert.equal(detailsEl.hidden, true);
  assert.match(incomeEl.textContent, /0/);
  assert.match(expensesEl.textContent, /1,500/);
  assert.match(netEl.textContent, /−.*1,500/);

  // Navigate two months forward to nextMonth (empty month)
  nextBtn.click();
  nextBtn.click();
  assert.equal(getEl('month').value, nextMonth);
  assert.equal(emptyEl.hidden, false);
  assert.match(incomeEl.textContent, /0/);
  assert.match(expensesEl.textContent, /0/);
  assert.match(netEl.textContent, /0/);

  // Navigate back to current month and switch to Bob
  prevBtn.click();
  const aliceDay5 = grid.children.find(cell => cell.dataset && cell.dataset.date === currentMonth + '-05');
  aliceDay5.click();
  assert.equal(detailsEl.hidden, false);

  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#overview');
  assert.equal(detailsEl.hidden, true);
  assert.match(incomeEl.textContent, /900/);
  assert.match(expensesEl.textContent, /0/);
  assert.doesNotMatch(collectText(grid), /4,000/);

  // Select Bob's day 3
  const bobDay3 = grid.children.find(cell => cell.dataset && cell.dataset.date === currentMonth + '-03');
  assert.equal(bobDay3.classList.contains('kind-income'), true);
  bobDay3.click();
  assert.match(collectText(dayList), /Bob Freelance/);

  // Stored records never mutated
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);
});
