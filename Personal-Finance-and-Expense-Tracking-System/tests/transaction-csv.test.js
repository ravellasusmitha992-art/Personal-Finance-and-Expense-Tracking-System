'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

const categories={Expense:['Food','Bills'],Income:['Salary']};
const header='Date,Description,Category,Type,Amount (INR)\r\n';
test('parses BOM, quoted commas, escaped quotes and exact currency',()=>{
 const rows=utils.parseTransactionCsv('\ufeff'+header+'2026-02-01,"Lunch, ""tea""",Food,Expense,12.05\r\n',categories);
 assert.deepEqual(rows,[{date:'2026-02-01',note:'Lunch, "tea"',group:'Food',type:'Expense',value:1205}]);
});
test('rejects malformed quotes, headers and rows instead of returning partial records',()=>{
 for(const text of [header+'2026-02-01,"oops,Food,Expense,10',
  header+'2026-02-01,Tea,Food,Expense,10\n2026-02-30,Bad,Food,Expense,20',
  header+'2026-02-01,Tea,Salary,Expense,1',header+'2026-02-01,Tea,Food,Expense,1.001',
  'date,amount\n2026-01-01,10',header]) assert.throws(()=>utils.parseTransactionCsv(text,categories));
});
test('supports quoted newlines in generic CSV but rejects them in descriptions',()=>{
 assert.deepEqual(utils.parseCsvRows('a,"b\nc"'),[['a','b\nc']]);
 assert.throws(()=>utils.parseTransactionCsv(header+'2026-01-01,"Tea\nCoffee",Food,Expense,1',categories));
 assert.throws(()=>utils.parseCsvRows('a,b\nc,d',1));
 assert.throws(()=>utils.parseCsvRows('"a"x,b'));
});
