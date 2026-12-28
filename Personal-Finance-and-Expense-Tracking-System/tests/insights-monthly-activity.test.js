'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

const rows=[{type:'Expense',value:150,date:'2026-01-03'},{type:'Income',value:900,date:'2026-01-02'},{type:'Expense',value:250,date:'2026-02-01'}];
test('scopes monthly records and calculates cash flow',()=>{
 assert.deepEqual(utils.monthRows(rows,'2026-01'),rows.slice(0,2));
 assert.deepEqual(utils.monthlyActivity(utils.monthRows(rows,'2026-01')),{income:900,expenses:150,transactions:2,incomeCount:1,expenseCount:1,net:750});
});
test('empty and malformed months have no records',()=>{
 assert.deepEqual(utils.monthRows(rows,'2026-13'),[]);
 assert.equal(utils.monthlyActivity([]).net,0);
});
