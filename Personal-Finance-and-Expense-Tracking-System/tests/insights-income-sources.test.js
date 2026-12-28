'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('aggregates multiple income rows independently of expenses',()=>{
 const rows=[{type:'Income',group:'Salary',value:500},{type:'Income',group:'Salary',value:100},{type:'Income',group:'Gift',value:200},{type:'Expense',group:'Food',value:900}];
 assert.deepEqual(utils.incomeSources(rows),[{category:'Salary',total:600,count:2,share:0.75},{category:'Gift',total:200,count:1,share:0.25}]);
});
test('handles no recorded income',()=>assert.deepEqual(utils.incomeSources([{type:'Expense',value:99,group:'Food'}]),[]));
