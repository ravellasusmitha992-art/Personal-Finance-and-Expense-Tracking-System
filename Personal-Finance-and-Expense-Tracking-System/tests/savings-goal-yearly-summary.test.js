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

test('collects distinct valid calendar years in descending order and ignores invalid dates', () => {
  const goals = [
    makeGoal('g1', {
      targetDate: '2027-06-01',
      completedDate: '2026-02-31',
      contributions: [
        {date: '2024-03-10', amountPaise: 10000},
        {date: 'invalid', amountPaise: 5000},
        null
      ]
    }),
    makeGoal('g2', {
      targetDate: '2025-11-15',
      completedDate: '2025-10-01',
      contributions: [{date: '2025-05-01', amountPaise: 25000}]
    }),
    null
  ];
  assert.deepEqual(
    utils.savingsGoalYears(goals, '2026'),
    ['2027', '2026', '2025', '2024']
  );
  assert.deepEqual(utils.savingsGoalYears([], '2026'), ['2026']);
  assert.deepEqual(utils.savingsGoalYears(null, 'bad'), []);
});

test('calculates yearly contribution totals strictly from actual contribution history without double-counting', () => {
  const goals = [
    makeGoal('g1', {
      name: 'Emergency Fund',
      targetPaise: 100000,
      savedPaise: 100000,
      targetDate: '2026-12-01',
      completedDate: '2026-08-15',
      contributions: [
        {date: '2025-12-20', amountPaise: 30000},
        {date: '2026-02-10', amountPaise: 20000},
        {date: '2026-02-10', amountPaise: 15000},
        {date: '2026-08-15', amountPaise: 35000}
      ]
    }),
    makeGoal('g2', {
      name: 'Vacation',
      targetPaise: 200000,
      savedPaise: 80000,
      targetDate: '2027-06-01',
      contributions: [
        {date: '2026-05-01', amountPaise: 50000},
        {date: '2026-09-01', amountPaise: 30000}
      ]
    })
  ];
  const snapshot = JSON.stringify(goals);

  const y2026 = utils.yearlySavingsGoalSummary(goals, '2026');
  assert.equal(y2026.year, '2026');
  assert.equal(y2026.totalContributionsPaise, 150000);
  assert.equal(y2026.contributionCount, 5);
  assert.equal(y2026.completedInYearCount, 1);
  assert.equal(y2026.activeGoalsCount, 1);
  assert.equal(y2026.completedGoalsCount, 1);
  assert.equal(y2026.hasActivity, true);
  assert.deepEqual(y2026.goalTotals, [
    {id: 'g1', name: 'Emergency Fund', amountPaise: 70000, contributionCount: 3},
    {id: 'g2', name: 'Vacation', amountPaise: 80000, contributionCount: 2}
  ]);
  assert.deepEqual(y2026.completedGoals, [
    {id: 'g1', name: 'Emergency Fund', completedDate: '2026-08-15'}
  ]);

  const y2025 = utils.yearlySavingsGoalSummary(goals, 2025);
  assert.equal(y2025.totalContributionsPaise, 30000);
  assert.equal(y2025.contributionCount, 1);
  assert.equal(y2025.completedInYearCount, 0);
  assert.equal(y2025.activeGoalsCount, 0);
  assert.equal(y2025.completedGoalsCount, 1);
  assert.equal(y2025.hasActivity, true);

  // Original records and contributions are never mutated
  assert.equal(JSON.stringify(goals), snapshot);
});

test('counts active, completed, and completed-in-year goals accurately including older records', () => {
  const goals = [
    makeGoal('active-2026', {
      targetPaise: 100000,
      savedPaise: 40000,
      targetDate: '2026-11-01'
    }),
    makeGoal('legacy-done-2026', {
      targetPaise: 100000,
      savedPaise: 100000,
      targetDate: '2026-04-01'
    }),
    makeGoal('done-2025', {
      targetPaise: 100000,
      savedPaise: 100000,
      targetDate: '2026-05-01',
      completedDate: '2025-12-30'
    }),
    makeGoal('done-2026', {
      targetPaise: 100000,
      savedPaise: 100000,
      targetDate: '2026-09-01',
      completedDate: '2026-07-04'
    }),
    makeGoal('stale-date', {
      targetPaise: 100000,
      savedPaise: 50000,
      targetDate: '2027-01-01',
      completedDate: '2026-03-01'
    })
  ];

  const y2026 = utils.yearlySavingsGoalSummary(goals, '2026');
  assert.equal(y2026.totalContributionsPaise, 0);
  assert.equal(y2026.completedInYearCount, 1);
  assert.equal(y2026.activeGoalsCount, 1);
  assert.equal(y2026.completedGoalsCount, 2);
  assert.equal(y2026.hasActivity, true);

  const y2025 = utils.yearlySavingsGoalSummary(goals, '2025');
  assert.equal(y2025.completedInYearCount, 1);
  assert.equal(y2025.activeGoalsCount, 0);
  assert.equal(y2025.completedGoalsCount, 1);
  assert.equal(y2025.hasActivity, true);
});

test('handles missing/invalid dates, bad amounts, empty data, and invalid year safely', () => {
  const goals = [
    null,
    undefined,
    'malformed',
    makeGoal('bad-entries', {
      targetPaise: 100000,
      savedPaise: 50000,
      targetDate: '2026-02-31',
      completedDate: 'bad-date',
      contributions: [
        null,
        {date: '2026-02-31', amountPaise: 10000},
        {date: '2026-13-01', amountPaise: 10000},
        {date: '2026-05-01', amountPaise: 0},
        {date: '2026-05-01', amountPaise: -500},
        {date: '2026-05-01', amountPaise: 12.5},
        {date: '2026-05-01', amountPaise: '10000'},
        {date: '2026-05-01', amountPaise: 25000}
      ]
    })
  ];
  const snapshot = JSON.stringify(goals);

  const summary = utils.yearlySavingsGoalSummary(goals, '2026');
  assert.equal(summary.totalContributionsPaise, 25000);
  assert.equal(summary.contributionCount, 1);
  assert.equal(summary.completedInYearCount, 0);
  assert.equal(summary.activeGoalsCount, 1);
  assert.equal(summary.completedGoalsCount, 0);
  assert.equal(summary.hasActivity, true);

  const emptyYear = utils.yearlySavingsGoalSummary([], '2026');
  assert.equal(emptyYear.totalContributionsPaise, 0);
  assert.equal(emptyYear.completedInYearCount, 0);
  assert.equal(emptyYear.activeGoalsCount, 0);
  assert.equal(emptyYear.completedGoalsCount, 0);
  assert.equal(emptyYear.hasActivity, false);

  const invalidYear = utils.yearlySavingsGoalSummary(goals, 'abcd');
  assert.equal(invalidYear.year, '');
  assert.equal(invalidYear.totalContributionsPaise, 0);
  assert.equal(invalidYear.hasActivity, false);

  assert.equal(utils.yearlySavingsGoalSummary(null, '2026').hasActivity, false);
  assert.equal(JSON.stringify(goals), snapshot);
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

function metricValue(metricsEl, metricName) {
  const card = metricsEl.children.find(child => child.dataset && child.dataset.metric === metricName);
  return card ? card.children[1].textContent : null;
}

test('app savings dashboard renders yearly summary, switches years, displays empty state, avoids mutation, and isolates accounts', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-savings-goals-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-savings-goals-v1:' + encodeURIComponent('bob@example.com');
  const now = new Date();
  const currentYear = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 4);
  const prevYear = String(Number(currentYear) - 1);
  const earlierYear = String(Number(currentYear) - 2);

  const aliceGoals = [
    makeGoal('a1', {
      name: 'House Downpayment',
      targetPaise: 500000,
      savedPaise: 500000,
      targetDate: currentYear + '-12-01',
      completedDate: currentYear + '-06-15',
      contributions: [
        {date: prevYear + '-11-01', amountPaise: 200000},
        {date: currentYear + '-03-01', amountPaise: 300000}
      ]
    }),
    makeGoal('a2', {
      name: 'Laptop',
      targetPaise: 200000,
      savedPaise: 50000,
      targetDate: currentYear + '-10-01',
      contributions: [
        {date: currentYear + '-04-10', amountPaise: 50000}
      ]
    }),
    makeGoal('a3', {
      name: 'Archive Target',
      targetPaise: 100000,
      savedPaise: 20000,
      targetDate: earlierYear + '-08-01'
    })
  ];
  const bobGoals = [
    makeGoal('b1', {
      name: 'Bike',
      targetPaise: 150000,
      savedPaise: 150000,
      targetDate: currentYear + '-09-01',
      completedDate: currentYear + '-05-05',
      contributions: [
        {date: currentYear + '-05-05', amountPaise: 150000}
      ]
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
  localStorage.setItem(aliceKey, JSON.stringify(aliceGoals));
  localStorage.setItem(bobKey, JSON.stringify(bobGoals));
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
    location: {hash: '#savings'},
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

  const yearSelect = findById(main, 'goal-summary-year');
  assert.ok(yearSelect);
  assert.equal(yearSelect.value, currentYear);
  assert.deepEqual(yearSelect.options.map(o => o.value), [currentYear, prevYear, earlierYear]);

  // Current year summary
  let metrics = findById(main, 'goal-yearly-metrics');
  assert.match(metricValue(metrics, 'contributions'), /3,500/);
  assert.equal(metricValue(metrics, 'completed-in-year'), '1');
  assert.equal(metricValue(metrics, 'active-goals'), '1');
  assert.equal(metricValue(metrics, 'completed-goals'), '1');
  const breakdown = findById(main, 'goal-yearly-breakdown');
  assert.ok(breakdown);
  assert.equal(breakdown.children.length, 2);
  assert.match(collectText(breakdown), /House Downpayment/);
  assert.match(collectText(breakdown), /Laptop/);

  // Switch to previous year
  yearSelect.value = prevYear;
  yearSelect.dispatchEvent('change', {});
  metrics = findById(main, 'goal-yearly-metrics');
  assert.match(metricValue(metrics, 'contributions'), /2,000/);
  assert.equal(metricValue(metrics, 'completed-in-year'), '0');
  assert.equal(metricValue(metrics, 'active-goals'), '0');
  assert.equal(metricValue(metrics, 'completed-goals'), '1');

  // Switch to earlier year with no contributions or completions -> empty state
  yearSelect.value = earlierYear;
  yearSelect.dispatchEvent('change', {});
  metrics = findById(main, 'goal-yearly-metrics');
  assert.match(metricValue(metrics, 'contributions'), /0/);
  assert.equal(metricValue(metrics, 'completed-in-year'), '0');
  assert.equal(metricValue(metrics, 'active-goals'), '1');
  assert.equal(metricValue(metrics, 'completed-goals'), '0');
  const emptyState = findById(main, 'goal-yearly-empty');
  assert.ok(emptyState);
  assert.match(collectText(emptyState), new RegExp('recorded in ' + earlierYear));

  // Storage is never mutated
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Account switch resets selected year to current year and isolates goals
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#savings');
  const bobYearSelect = findById(main, 'goal-summary-year');
  const bobMetrics = findById(main, 'goal-yearly-metrics');
  const bobBreakdown = findById(main, 'goal-yearly-breakdown');
  assert.equal(bobYearSelect.value, currentYear);
  assert.deepEqual(bobYearSelect.options.map(o => o.value), [currentYear]);
  assert.match(metricValue(bobMetrics, 'contributions'), /1,500/);
  assert.equal(metricValue(bobMetrics, 'completed-in-year'), '1');
  assert.equal(metricValue(bobMetrics, 'active-goals'), '0');
  assert.equal(metricValue(bobMetrics, 'completed-goals'), '1');
  assert.match(collectText(bobBreakdown), /Bike/);

  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);
});
