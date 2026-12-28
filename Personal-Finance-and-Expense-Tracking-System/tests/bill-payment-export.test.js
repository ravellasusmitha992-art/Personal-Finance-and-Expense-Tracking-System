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

test('exports recorded payment history across multiple bills sorted newest payment first without mutating input', () => {
  const bills = [
    makeBill('b1', {
      name: 'Fiber Net',
      category: 'Internet',
      frequency: 'Monthly',
      payments: [
        {dueDate: '2026-10-05', paidDate: '2026-10-04', amountPaise: 89950},
        {dueDate: '2026-12-05', paidDate: '2026-12-03', amountPaise: 89950}
      ]
    }),
    makeBill('b2', {
      name: 'City Power',
      category: 'Electricity',
      frequency: 'Monthly',
      payments: [
        {dueDate: '2026-11-10', paidDate: '2026-11-12', amountPaise: 145000}
      ]
    }),
    makeBill('b3', {
      name: 'Unpaid Rent',
      category: 'Rent',
      frequency: 'Monthly',
      payments: []
    })
  ];
  const snapshot = JSON.stringify(bills);
  const rows = utils.billPaymentsCsvRows(bills);

  assert.deepEqual(rows, [
    ['Payment Date', 'Bill Name', 'Category', 'Frequency', 'Bill Due Date', 'Payment Amount (INR)'],
    ['2026-12-03', 'Fiber Net', 'Internet', 'Monthly', '2026-12-05', '899.50'],
    ['2026-11-12', 'City Power', 'Electricity', 'Monthly', '2026-11-10', '1450.00'],
    ['2026-10-04', 'Fiber Net', 'Internet', 'Monthly', '2026-10-05', '899.50']
  ]);
  assert.equal(JSON.stringify(bills), snapshot);
});

test('escapes commas, quotes, multiline values, and formula prefixes via csvText', () => {
  const bills = [
    makeBill('special', {
      name: '=SUM("Rent, Flat 2")\nNote',
      category: 'Rent',
      frequency: 'Monthly',
      payments: [
        {dueDate: '2026-12-01', paidDate: '2026-12-01', amountPaise: 1250075}
      ]
    })
  ];
  const csv = utils.csvText(utils.billPaymentsCsvRows(bills));
  assert.equal(
    csv,
    '"Payment Date","Bill Name","Category","Frequency","Bill Due Date","Payment Amount (INR)"\r\n' +
    '"2026-12-01","\'=SUM(""Rent, Flat 2"")\nNote","Rent","Monthly","2026-12-01","12500.75"'
  );
  const parsed = utils.parseCsvRows(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1][1], '\'=SUM("Rent, Flat 2")\nNote');
  assert.equal(parsed[1][5], '12500.75');
});

test('handles empty payment histories and malformed records gracefully', () => {
  const header = ['Payment Date', 'Bill Name', 'Category', 'Frequency', 'Bill Due Date', 'Payment Amount (INR)'];
  assert.deepEqual(utils.billPaymentsCsvRows([]), [header]);
  assert.deepEqual(utils.billPaymentsCsvRows(null), [header]);
  assert.deepEqual(utils.billPaymentsCsvRows([
    makeBill('empty', {payments: []}),
    makeBill('badPayments', {payments: [null]}),
    null
  ]), [header]);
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
    download: '',
    href: '',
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

test('app bills dashboard exports only current account payment history and handles empty state gracefully', () => {
  const accounts = [
    {name: 'Alice', email: 'alice@example.com', password: 'pw1'},
    {name: 'Bob', email: 'bob@example.com', password: 'pw2'}
  ];
  const aliceKey = 'personal-finance-bills-v1:' + encodeURIComponent('alice@example.com');
  const bobKey = 'personal-finance-bills-v1:' + encodeURIComponent('bob@example.com');
  const aliceBills = [
    makeBill('a1', {
      name: 'Alice "Fiber", Net',
      category: 'Internet',
      frequency: 'Monthly',
      payments: [
        {dueDate: '2026-11-01', paidDate: '2026-11-02', amountPaise: 99950},
        {dueDate: '2026-12-01', paidDate: '2026-12-01', amountPaise: 99950}
      ]
    }),
    makeBill('a2', {
      name: 'Alice Unpaid',
      category: 'Water',
      payments: []
    })
  ];
  const bobBills = [
    makeBill('b1', {
      name: 'Bob Secret Rent',
      category: 'Rent',
      frequency: 'Monthly',
      payments: []
    })
  ];

  const downloads = [];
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
    createElement(tag) {
      const el = createElement('', tag);
      if (tag === 'a') {
        el.click = () => downloads.push({filename: el.download, blob: lastBlob});
      }
      return el;
    },
    querySelector(selector) {
      if (selector === 'footer') return footer;
      if (selector === '.app-layout main') return main;
      return null;
    },
    querySelectorAll() { return []; }
  };
  let lastBlob = null;
  class MockBlob {
    constructor(parts, options) {
      this.content = parts.join('');
      this.type = options && options.type;
      lastBlob = this;
    }
  }
  const window = {location: {hash: '#bills'}, addEventListener() {}, dispatchEvent() {}};
  function Option(text, value) { return {text, value: value ?? text}; }

  const sandbox = {
    console, Date, Math, JSON, Map, Set, Array, Object, String, Number, Boolean, RegExp, Error, RangeError, Promise,
    encodeURIComponent, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    URL: {createObjectURL: () => 'blob:mock', revokeObjectURL: () => {}},
    Blob: MockBlob,
    Option,
    FinanceUtils: utils,
    renderSpendingInsights: () => createElement('insights', 'section'),
    localStorage, sessionStorage, document, window,
    alert() {}, confirm: () => true
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sandbox, {filename: 'app.js'});

  const exportBtn = findById(main, 'export-bill-payments-csv');
  assert.ok(exportBtn);
  assert.equal(exportBtn.disabled, false);

  exportBtn.click();
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].filename, /^bill-payments-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(downloads[0].blob.type, 'text/csv;charset=utf-8');
  assert.ok(downloads[0].blob.content.startsWith('\ufeff'));
  assert.match(downloads[0].blob.content, /"Alice ""Fiber"", Net"/);
  assert.match(downloads[0].blob.content, /"999\.50"/);
  assert.doesNotMatch(downloads[0].blob.content, /Alice Unpaid/);
  assert.doesNotMatch(downloads[0].blob.content, /Bob Secret Rent/);

  // Storage untouched
  assert.equal(localStorage.getItem(aliceKey), aliceBefore);
  assert.equal(localStorage.getItem(bobKey), bobBefore);

  // Account with empty payment history disables export and avoids downloading
  sessionStorage.setItem('personal-finance-session-v1', 'bob@example.com');
  sandbox.activateFinanceUser({email: 'bob@example.com', name: 'Bob'});
  sandbox.showDashboard('#bills');
  const bobExportBtn = findById(main, 'export-bill-payments-csv');
  assert.equal(bobExportBtn.disabled, true);
  bobExportBtn.click();
  assert.equal(downloads.length, 1);
  assert.match(findById(main, 'bills-feedback').textContent, /No bill payment history to export yet\./);
});
