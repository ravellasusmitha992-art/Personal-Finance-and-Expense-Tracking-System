'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('sorts largest category first and computes normalized shares',()=>{
 const rows=[{type:'Expense',value:10,group:'Food'},{type:'Expense',value:30,group:'Housing'},{type:'Expense',value:10,group:'Food'},{type:'Income',value:100,group:'Salary'}];
 const result=utils.categoryConcentration(rows);
 assert.deepEqual(result,[{category:'Housing',total:30,count:1,share:0.6},{category:'Food',total:20,count:2,share:0.4}]);
});
test('empty and income-only months have no expense shares',()=>assert.deepEqual(utils.categoryConcentration([{type:'Income',value:100,group:'Salary'}]),[]));
