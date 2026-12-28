'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('loads utilities before app and defines unique control IDs',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(html.indexOf('src="finance-utils.js"')<html.indexOf('src="app.js"'));
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const id of ['transaction-category','transaction-sort','filtered-net','transaction-page','previous-month']) assert.ok(ids.includes(id),id);
});
test('contains syntax and unit test scripts',()=>{
 const pkg=require('../package.json');
 assert.ok(pkg.scripts.check.includes('node --check'));
 assert.ok(pkg.scripts.test.includes('node --test'));
});
