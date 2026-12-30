'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../workspace-model');
const empty=()=>({accounts:[],transfers:[]});
const sample=()=>({accounts:[{id:'a',name:'Bank',type:'Bank',balance:10000},{id:'b',name:'Cash',type:'Cash',balance:2000}],transfers:[]});
test('adds and updates manual balances without mutation',()=>{
 const state=empty();const next=m.upsert(state,{id:'a',name:'  Main  ',type:'Bank',balance:5000});
 assert.equal(state.accounts.length,0);assert.equal(next.accounts[0].name,'Main');
 assert.equal(m.upsert(next,{id:'a',name:'Main',type:'Bank',balance:6000}).accounts[0].balance,6000);
});
test('rejects duplicate names, invalid balances and types',()=>{
 for(const entry of [{id:'c',name:' bank ',type:'Bank',balance:1},{id:'c',name:'New',type:'Bank',balance:-1},{id:'c',name:'New',type:'Card',balance:1}]) assert.throws(()=>m.upsert(sample(),entry));
});
test('transfers conserve total and keep source data immutable',()=>{
 const state=sample();const next=m.transfer(state,'a','b',1500,'2026-12-19T00:00:00Z');
 assert.deepEqual(next.accounts.map(a=>a.balance),[8500,3500]);assert.equal(state.accounts[0].balance,10000);
 assert.equal(next.transfers[0].from,'Bank');assert.equal(next.accounts.reduce((s,a)=>s+a.balance,0),12000);
});
test('rejects same-account, missing, insufficient, zero and fractional transfers',()=>{
 for(const [from,to,amount] of [['a','a',5],['a','z',5],['a','b',10001],['a','b',0],['a','b',2.2]]) assert.throws(()=>m.transfer(sample(),from,to,amount));
});
test('validates stored balances and duplicate IDs',()=>{
 assert.ok(m.validWallet(sample()));assert.equal(m.validWallet({accounts:[...sample().accounts,sample().accounts[0]],transfers:[]}),false);
 assert.equal(m.validWallet({accounts:[],transfers:[{from:'Bank',to:'Cash',amount:5,date:'bad'}]}),false);
});
test('budget summary counts only selected month and expenses',()=>{
 const rows=[{type:'Expense',group:'Food',date:'2026-12-01',value:300},{type:'Income',group:'Food',date:'2026-12-01',value:90},{type:'Expense',group:'Food',date:'2026-11-01',value:20}];
 assert.deepEqual(m.budgetSummary(rows,'2026-12',['Food','Bills'],{Food:200}),[{name:'Food',spent:300,limit:200,remaining:-100},{name:'Bills',spent:0,limit:0,remaining:0}]);
});
