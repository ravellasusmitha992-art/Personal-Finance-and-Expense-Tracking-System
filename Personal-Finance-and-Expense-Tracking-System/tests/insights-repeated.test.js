'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('matches normalized descriptions in the same category only',()=>{
 const rows=[{type:'Expense',group:'Food',note:' Coffee ',value:20},{type:'Expense',group:'Food',note:'coffee',value:30},{type:'Expense',group:'Other',note:'coffee',value:90},{type:'Income',group:'Food',note:'Coffee',value:50}];
 assert.deepEqual(utils.repeatExpenses(rows),[{note:'Coffee',category:'Food',count:2,total:50}]);
});
test('excludes unique descriptions without altering source',()=>{
 const row={type:'Expense',group:'Food',note:' Tea ',value:5};
 assert.deepEqual(utils.repeatExpenses([row]),[]);
 assert.equal(row.note,' Tea ');
});
