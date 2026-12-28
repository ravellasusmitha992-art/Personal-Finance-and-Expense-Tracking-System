'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('accepts optional inclusive bounds with exact paise conversion',()=>{
 const rows=[{value:100},{value:101},{value:200},{value:201}];
 assert.deepEqual(utils.withinAmount(rows,utils.amountRange('1.01','2')),rows.slice(1,3));
 assert.deepEqual(utils.withinAmount(rows,utils.amountRange('','')),rows);
});
test('rejects reversed or invalid bounds without showing unfiltered data',()=>{
 for(const pair of [['10','5'],['-1',''],['2.005',''],['','1e3']]){
   const range=utils.amountRange(...pair);
   assert.ok(range.error);
   assert.deepEqual(utils.withinAmount([{value:100}],range),[]);
 }
});
