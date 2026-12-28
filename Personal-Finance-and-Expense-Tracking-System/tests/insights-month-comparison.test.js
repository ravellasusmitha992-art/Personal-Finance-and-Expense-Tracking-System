'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('calculates signed changes for each recorded metric',()=>{
 const comparison=utils.compareMonthActivity([{type:'Income',value:600},{type:'Expense',value:300}],
 [{type:'Income',value:500},{type:'Expense',value:200}]);
 assert.deepEqual(comparison[0],{metric:'income',current:600,previous:500,difference:100,percentage:20});
 assert.equal(comparison[1].percentage,50);
 assert.equal(comparison[2].difference,0);
 assert.equal(comparison[3].percentage,0);
});
test('does not invent a percentage when prior value is zero or negative',()=>{
 const result=utils.compareMonthActivity([{type:'Income',value:100}],[{type:'Expense',value:200}]);
 assert.equal(result[0].percentage,null);
 assert.equal(result[2].percentage,null);
 assert.equal(result[2].difference,300);
});
