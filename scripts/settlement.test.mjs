import { test } from 'vitest';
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

test('large sample conserves points and charges no more than the whole-pot fee', () => {
  for (let n = 2; n <= 5; n++) {
    for (let j = 0; j < 25000; j++) {
      const contributions = Array.from({length:n},(_,i)=>((i+17)*(j+31)*137)%100001);
      const winner = j % n;
      const sample = contributions.map((contributed,i)=>({member:'member-'+i,contributed,winner:i===winner}));
      const result = calculateSettlement(sample);
      assert.equal(result.pot,contributions.reduce((sum,value)=>sum+value,0));
      assert.equal(result.fee,Math.floor(result.pot*330/10000));
      assert.equal(result.distributable,result.pot-result.fee);
      assert.equal(result.entries.reduce((sum,e)=>sum+e.spent,0),result.pot);
      assert.equal(result.entries.reduce((sum,e)=>sum+e.received,0),result.distributable);
      assert.equal(result.entries.reduce((sum,e)=>sum+e.net,0),-result.fee);
    }
  }
});
