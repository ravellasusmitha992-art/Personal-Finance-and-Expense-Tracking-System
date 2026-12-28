'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('exports currency units and approved transaction fields only',()=>{
 const finance={rows:[{date:'2026-01-01',note:'Tea',group:'Food',type:'Expense',value:2000,password:'secret',occurrenceId:'x'}],
 limits:{'2026-01':10000},categoryLimits:{'2026-01':{Food:4000}},accounts:['secret']};
 const result=utils.financeExport(finance,'2026-01-01T00:00:00Z');
 assert.equal(result.amountUnit,'paise');
 assert.equal(result.version,1);
 assert.equal(result.rows[0].occurrenceId,'x');
 assert.equal(result.rows[0].password,undefined);
 assert.equal(result.accounts,undefined);
 result.categoryLimits['2026-01'].Food=10;
 assert.equal(finance.categoryLimits['2026-01'].Food,4000);
});
test('exports a valid empty data copy',()=>{
 const result=utils.financeExport({rows:[],limits:{}},'date');
 assert.deepEqual(result.rows,[]);
 assert.deepEqual(result.categoryLimits,{});
});
