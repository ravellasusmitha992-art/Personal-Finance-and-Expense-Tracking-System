'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('adds integer amounts and preserves negative net',()=>{
 assert.deepEqual(utils.transactionTotals([{type:'Income',value:20},{type:'Expense',value:25},{type:'Expense',value:1}]),{income:20,expenses:26,net:-6,count:3});
});
test('summaries reflect all matches, not a single page',()=>{
 const rows=Array.from({length:51},()=>({type:'Expense',value:101}));
 assert.equal(utils.transactionTotals(rows).expenses,5151);
 assert.equal(utils.paginate(rows).items.length,25);
 assert.deepEqual(utils.transactionTotals([]),{income:0,expenses:0,net:0,count:0});
});
