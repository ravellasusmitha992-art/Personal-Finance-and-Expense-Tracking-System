'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('compares actual expense categories against limits without counting income',()=>{
 const rows=[{type:'Expense',group:'Food',value:150},{type:'Income',group:'Food',value:900},{type:'Expense',group:'Housing',value:80}];
 const result=utils.categoryBudgetUsage(rows,{Food:100,Housing:200,Transport:50});
 assert.deepEqual(result,[{category:'Food',limit:100,spent:150,remaining:-50,ratio:1.5},
 {category:'Housing',limit:200,spent:80,remaining:120,ratio:0.4},
 {category:'Transport',limit:50,spent:0,remaining:50,ratio:0}]);
});
test('omits nonpositive or malformed limits',()=>{
 assert.deepEqual(utils.categoryBudgetUsage([],{Food:0,Other:-1,Bills:'100'}),[]);
 assert.deepEqual(utils.categoryBudgetUsage([]),[]);
});
