'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../finance-utils.js');

test('recognizes unchanged snapshots and new writes',()=>{
 assert.ok(utils.snapshotMatches(null,null));
 assert.ok(utils.snapshotMatches('{"rows":[]}','{"rows":[]}'));
 assert.equal(utils.snapshotMatches(null,'{"rows":[]}'),false);
});
test('detects changes and removal',()=>{
 assert.equal(utils.snapshotMatches('{"rows":[]}',null),false);
 assert.equal(utils.snapshotMatches('{"rows":[]}','{"rows":[1]}'),false);
 assert.equal(utils.snapshotMatches(undefined,undefined),false);
});
