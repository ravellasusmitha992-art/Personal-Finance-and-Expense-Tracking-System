'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('identifies generated occurrences and leaves manually copied entries separate',()=>{
 const rows=[{type:'Expense',value:150,occurrenceId:'a:2026-01-01',recurringTransactionId:'a'},{type:'Expense',value:200},{type:'Income',value:500,occurrenceId:'b:1',recurringTransactionId:'b'},{type:'Expense',value:50,occurrenceId:'incomplete'}];
 assert.deepEqual(utils.expenseOrigins(rows),[{label:'Scheduled occurrences',count:1,total:150},{label:'Other transactions',count:2,total:250}]);
});
test('represents zero volumes for an empty month',()=>assert.ok(utils.expenseOrigins([]).every(group=>group.count===0&&group.total===0)));
