'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../spending-insights.js');

test('uses UTC calendar weekday regardless of host timezone',()=>{
 const days=utils.weekdayExpenses([{date:'2026-12-28',type:'Expense',value:200},{date:'2026-12-27',type:'Expense',value:300},{date:'2026-12-28',type:'Income',value:1000}]);
 assert.deepEqual(days[0],{name:'Monday',total:200,count:1});
 assert.deepEqual(days[6],{name:'Sunday',total:300,count:1});
 assert.equal(days.reduce((sum,day)=>sum+day.total,0),500);
});
test('represents missing weekdays with zero',()=>assert.ok(utils.weekdayExpenses([]).every(day=>day.count===0&&day.total===0)));
