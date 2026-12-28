'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('groups multiple expenses by date and excludes income',()=>{
 const rows=[{date:'2026-01-02',type:'Expense',value:500},{date:'2026-01-01',type:'Expense',value:100},{date:'2026-01-02',type:'Expense',value:200},{date:'2026-01-02',type:'Income',value:900}];
 assert.deepEqual(utils.dailyExpenses(rows),[{date:'2026-01-01',total:100,count:1},{date:'2026-01-02',total:700,count:2}]);
});
test('returns no spending days without expenses',()=>assert.deepEqual(utils.dailyExpenses([{date:'2026-01-01',type:'Income',value:2}]),[]));
