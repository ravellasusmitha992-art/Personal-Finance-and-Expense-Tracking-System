'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('places exact boundary amounts in the next band',()=>{
 const amounts=[9999,10000,49999,50000,99999,100000,499999,500000];
 const bands=utils.expenseBands(amounts.map(value=>({type:'Expense',value})));
 assert.deepEqual(bands.map(band=>band.count),[1,2,2,2,1]);
 assert.equal(bands.reduce((s,b)=>s+b.total,0),amounts.reduce((s,n)=>s+n,0));
});
test('ignores income and returns empty bands',()=>assert.ok(utils.expenseBands([{type:'Income',value:1}]).every(band=>!band.count)));
