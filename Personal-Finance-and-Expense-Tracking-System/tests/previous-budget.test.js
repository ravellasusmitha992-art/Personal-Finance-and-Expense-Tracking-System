'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('offers a positive previous month budget only into an empty month',()=>{
 assert.deepEqual(utils.previousBudgetOffer({'2025-12':350000},'2026-01'),{fromMonth:'2025-12',toMonth:'2026-01',amount:350000});
 assert.ok(utils.previousBudgetOffer({'2026-01':500,'2026-02':0},'2026-02'));
 assert.equal(utils.previousBudgetOffer({'2026-01':500,'2026-02':200},'2026-02'),null);
});
test('rejects invalid months and unusable prior limits',()=>{
 assert.equal(utils.previousBudgetOffer({},'1900-01'),null);
 assert.equal(utils.previousBudgetOffer({'2026-01':-1},'2026-02'),null);
 assert.equal(utils.previousBudgetOffer({'2026-01':'100'},'2026-02'),null);
 assert.equal(utils.previousBudgetOffer({},'2026-13'),null);
});
