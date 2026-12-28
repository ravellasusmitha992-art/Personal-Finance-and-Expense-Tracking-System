'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('paginates without skipping and clamps removed last pages',()=>{
 const all=Array.from({length:56},(_,i)=>i);
 assert.deepEqual(utils.paginate(all,2,25).items,all.slice(25,50));
 assert.deepEqual(utils.paginate(all,3,25).items,all.slice(50));
 assert.equal(utils.paginate(all.slice(0,25),3).page,1);
});
test('handles empty, negative and invalid values',()=>{
 assert.deepEqual(utils.paginate([],4),{items:[],page:1,pages:1,total:0,start:0,end:0});
 assert.equal(utils.paginate([1,2],-3,0).page,1);
});
