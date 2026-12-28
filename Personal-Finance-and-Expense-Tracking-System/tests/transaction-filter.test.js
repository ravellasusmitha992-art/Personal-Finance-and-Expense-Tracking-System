'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

const rows=[
 {note:'Coffee',group:'Food',date:'2026-01-02',value:5000,type:'Expense'},
 {note:'Pay',group:'Salary',date:'2026-01-01',value:90000,type:'Income'},
 {note:'Tea',group:'Food',date:'2026-01-03',value:1000,type:'Expense'}
];
test('combines type, category and search',()=>{
 assert.deepEqual(utils.filterTransactions(rows,{query:' COF ',type:'Expense',category:'Food'}),[rows[0]]);
 assert.deepEqual(utils.filterTransactions(rows,{type:'Income',category:'Food'}),[]);
});
test('sorts without mutating rows',()=>{
 assert.deepEqual(utils.filterTransactions(rows,{sort:'amount-desc'}),[rows[1],rows[0],rows[2]]);
 assert.deepEqual(utils.filterTransactions(rows,{sort:'date-asc'}),[rows[1],rows[0],rows[2]]);
 assert.equal(rows[0].note,'Coffee');
});
