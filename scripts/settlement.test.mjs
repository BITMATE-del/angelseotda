import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateSettlement } from '../src/lib/game/settlement.ts';

test('3.3% is charged once on the full pot', () => {
  const s = calculateSettlement([{member:'A',contributed:50000,winner:true},{member:'B',contributed:50000,winner:false}]);
  assert.equal(s.pot,100000); assert.equal(s.fee,3300); assert.equal(s.distributable,96700);
  assert.deepEqual(s.entries.map(x=>x.net),[46700,-50000]);
});
test('fee uses integer points and rounds down', () => {
  assert.equal(calculateSettlement([{member:'A',contributed:10,winner:true},{member:'B',contributed:10,winner:false}]).fee,0);
  assert.equal(calculateSettlement([{member:'A',contributed:100,winner:true},{member:'B',contributed:100,winner:false}]).fee,6);
});
test('tie refunds stake without charge', () => {
  const s=calculateSettlement([{member:'A',contributed:200,winner:true},{member:'B',contributed:500,winner:true}]);
  assert.equal(s.fee,0); assert.deepEqual(s.entries.map(x=>x.net),[0,0]);
});
test('three-person pot calculates from total stakes',()=> {
  const s=calculateSettlement([{member:'A',contributed:1000,winner:false},{member:'B',contributed:2000,winner:true},{member:'C',contributed:3000,winner:false}]);
  assert.equal(s.fee,198);assert.equal(s.distributable,5802);
});
test('unsafe inputs are rejected',()=> {
  assert.throws(()=>calculateSettlement([{member:'A',contributed:1,winner:true},{member:'A',contributed:1,winner:false}]));
  assert.throws(()=>calculateSettlement([{member:'A',contributed:-1,winner:true},{member:'B',contributed:1,winner:false}]));
  assert.throws(()=>calculateSettlement([{member:'A',contributed:1,winner:false},{member:'B',contributed:1,winner:false}]));
});
