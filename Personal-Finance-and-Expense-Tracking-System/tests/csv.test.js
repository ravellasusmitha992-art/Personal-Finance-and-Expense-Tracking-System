'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('CSV escapes commas, quotes, embedded lines and nulls',()=>{
 assert.equal(utils.csvText([['a,b','a\nb',null],['last']]),'"a,b","a\nb",""\r\n"last"');
});
test('protects formula strings even with whitespace',()=>{
 for(const x of ['=1+1','\t=SUM(A1)','  +2','\n@A1','-2']) assert.ok(utils.csvCell(x).startsWith('"'+String.fromCharCode(39)));
 assert.equal(utils.csvCell(-25),'"-25"');
 assert.equal(utils.csvCell('Grocery + milk'),'"Grocery + milk"');
});
