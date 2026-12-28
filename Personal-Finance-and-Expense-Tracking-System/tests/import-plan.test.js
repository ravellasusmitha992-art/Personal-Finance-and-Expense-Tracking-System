'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

const tea={date:'2026-02-01',note:'Tea',group:'Food',type:'Expense',value:500};
const lunch={...tea,date:'2026-03-01',note:'Lunch',value:2000};
test('skips exact existing and repeated incoming rows',()=>{
 const plan=utils.planTransactionImport([tea],[tea,lunch,lunch]);
 assert.equal(plan.skipped,2);
 assert.deepEqual(plan.added,[lunch]);
 assert.deepEqual(plan.rows,[lunch,tea]);
 assert.deepEqual(plan.months,['2026-03']);
});
test('allows intentionally identical entries and does not preserve untrusted extra properties',()=>{
 const plan=utils.planTransactionImport([tea],[{...tea,occurrenceId:'untrusted'},tea],false);
 assert.equal(plan.added.length,2);
 assert.equal(plan.skipped,0);
 assert.equal(plan.added[0].occurrenceId,undefined);
 assert.equal(plan.rows.length,3);
});
