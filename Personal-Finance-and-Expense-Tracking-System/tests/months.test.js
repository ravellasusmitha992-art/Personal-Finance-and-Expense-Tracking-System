'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('shifts across year boundaries and multiple months',()=>{
 assert.equal(utils.shiftMonth('2026-12',1),'2027-01');
 assert.equal(utils.shiftMonth('2026-01',-1),'2025-12');
 assert.equal(utils.shiftMonth('2026-03',-14),'2025-01');
});
test('rejects invalid months and offsets',()=>{
 assert.equal(utils.shiftMonth('1900-01',-1),null);
 assert.equal(utils.shiftMonth('9999-12',1),null);
 assert.equal(utils.shiftMonth('2026-00',1),null);
 assert.equal(utils.shiftMonth('2026-01',1.5),null);
});
