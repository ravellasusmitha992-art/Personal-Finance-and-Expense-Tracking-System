'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('parses exact rupees to paise',()=>{
 assert.equal(utils.parsePaise('12.05'),1205);
 assert.equal(utils.parsePaise('.01'),1);
 assert.equal(utils.parsePaise('0',true),0);
 for(const x of ['0','-1','1e3','1.005','999999999.01','NaN','']) assert.equal(utils.parsePaise(x),null);
});
test('validates dates and categories',()=>{
 assert.ok(utils.isDate('2024-02-29'));
 for(const x of ['2025-02-29','2026-04-31','1899-01-01','2026-13-01']) assert.equal(utils.isDate(x),false);
 const row={note:'Tea',value:1500,date:'2026-01-01',type:'Expense',group:'Food'};
 const categories={Expense:['Food'],Income:['Salary']};
 assert.equal(utils.validateTransaction(row,categories),'');
 assert.notEqual(utils.validateTransaction({...row,group:'Salary'},categories),'');
 assert.notEqual(utils.validateTransaction({...row,note:' '},categories),'');
});
