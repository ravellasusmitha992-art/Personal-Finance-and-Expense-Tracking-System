'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('exports visible table rows and raw paise totals without mutating data',()=>{
 const model={title:'Expense summary',detail:'Recorded only',columns:['Category','Amount'],rows:[['Food','₹10']]};
 const activity={income:500,expenses:1000,net:-500,transactions:2};
 const result=utils.insightExportRows('2026-01',activity,[model]);
 assert.deepEqual(result.slice(0,6),[['Spending Insights'],['Month','2026-01'],['Recorded income (paise)',500],['Recorded expenses (paise)',1000],['Net cash flow (paise)',-500],['Transaction count',2]]);
 assert.deepEqual(result.slice(-3),[['Recorded only'],['Category','Amount'],['Food','₹10']]);
 result[result.length-1][0]='Changed';
 assert.equal(model.rows[0][0],'Food');
});
test('includes metadata and totals for a month with no tables',()=>{
 assert.equal(utils.insightExportRows('2026-01',{income:0,expenses:0,net:0,transactions:0},[]).length,6);
});
