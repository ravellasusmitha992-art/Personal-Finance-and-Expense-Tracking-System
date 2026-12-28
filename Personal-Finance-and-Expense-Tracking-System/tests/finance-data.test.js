'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

const categories={Expense:['Food','Bills'],Income:['Salary']};
const row={note:'Lunch',value:9000,date:'2026-01-02',type:'Expense',group:'Food'};
test('accepts legacy rows and optional category budgets',()=>{
 assert.ok(utils.validFinanceData({rows:[row],limits:{}},categories));
 assert.ok(utils.validFinanceData({rows:[row],limits:{'2026-01':100},categoryLimits:{'2026-01':{Food:500}}},categories));
});
test('rejects corrupted rows and budgets',()=>{
 for(const value of [{rows:[null],limits:{}},{rows:[{...row,value:Infinity}],limits:{}},
 {rows:[{...row,group:'Unknown'}],limits:{}},{rows:[],limits:{'2026-13':1}},
 {rows:[],limits:{'2026-01':-1}},{rows:[],limits:{},categoryLimits:{'2026-01':{Salary:2}}},{rows:[],limits:[]}])
 assert.equal(utils.validFinanceData(value,categories),false);
});
