'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('sorts dates and tracks daily and cumulative net amounts',()=>{
 const rows=[{date:'2026-01-03',type:'Expense',value:900},{date:'2026-01-01',type:'Income',value:800},{date:'2026-01-01',type:'Expense',value:100}];
 assert.deepEqual(utils.cashFlowTimeline(rows),[{date:'2026-01-01',income:800,expenses:100,net:700,cumulative:700},{date:'2026-01-03',income:0,expenses:900,net:-900,cumulative:-200}]);
});
test('does not invent opening balances or missing days',()=>{
 assert.deepEqual(utils.cashFlowTimeline([]),[]);
 assert.equal(utils.cashFlowTimeline([{date:'2026-01-01',type:'Expense',value:50}])[0].cumulative,-50);
});
