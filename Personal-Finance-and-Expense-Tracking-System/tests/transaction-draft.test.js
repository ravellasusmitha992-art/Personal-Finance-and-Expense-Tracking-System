'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('copies only editable data and leaves the source unchanged',()=>{
 const original={note:'Rent',value:150000,type:'Expense',group:'Housing',date:'2026-01-01',occurrenceId:'rent:1',recurringTransactionId:'rent'};
 assert.deepEqual(utils.transactionDraft(original,'2026-02-01'),{note:'Rent',value:150000,type:'Expense',group:'Housing',date:'2026-02-01'});
 assert.equal(original.date,'2026-01-01');
 assert.equal(original.occurrenceId,'rent:1');
});
test('rejects impossible dates',()=>assert.throws(()=>utils.transactionDraft({},'2026-02-30'),RangeError));
