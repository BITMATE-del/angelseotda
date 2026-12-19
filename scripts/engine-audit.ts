import assert from "node:assert/strict";
import {DORI_DECK,doriMakeCombos,doriMonthOf,validateDoriMake,doriWinners} from "../src/lib/game/dori/doriRules";
import {evaluateSutda2} from "../src/lib/game/sutda2Rules";
import {comboOptions} from "../src/lib/game/sutda3Rules";
import {low} from "../src/lib/game/arenaLow";
import {gusaQualifies} from "../src/lib/game/gusaRematch";
function each(deck:string[],n:number,fn:(x:string[])=>void,p:string[]=[],start=0){
 if(!n){fn(p);return}
 for(let i=start;i<=deck.length-n;i++)each(deck,n-1,fn,[...p,deck[i]!],i+1)
}
const months:any={"1,2":806,"1,4":805,"1,9":804,"1,10":803,"4,10":802,"4,6":801,"4,9":850};
const bright:any={"1,3":980,"1,8":990,"3,8":1000};
let pairs=0,triples=0,dori=0,badugi=0,ties=0;
assert.equal(new Set(DORI_DECK).size,20);
each(DORI_DECK,2,c=>{
 const [a,b]=c.map(doriMonthOf).sort((x,y)=>x-y),key=[a,b].join(),ids=[...c].sort().join();
 const score=a===b?900+a!:c.every(x=>x.includes("gwang"))?bright[key]:ids==="04-a,07-a"?101:ids==="03-gwang,07-a"?100:months[key]??100+(a!+b!)%10;
 assert.equal(evaluateSutda2(c).score,score,ids);assert.deepEqual(evaluateSutda2(c),evaluateSutda2([...c].reverse()));pairs++;
});
each(DORI_DECK,3,c=>{const o=comboOptions(c);assert.equal(new Set(o.map(x=>x.cards.join())).size,3);triples++});
for(const [code,max] of [["gusa",806],["gusa_meongteong",909]] as const){
 assert(gusaQualifies(code,max));assert(!gusaQualifies(code,max+1))
}
each(DORI_DECK,5,c=>{
 let count=0;each(c,3,s=>{if(s.reduce((n,x)=>n+doriMonthOf(x),0)%10===0)count++});
 const results=doriMakeCombos(c);assert.equal(results.length,count);
 for(const r of results){
   assert(validateDoriMake(c,r.selected).ok);
   assert.equal(new Set([...r.selected,...r.remaining]).size,5);
   if(r.hand.code===results[0]!.hand.code&&r.makeTotal!==results[0]!.makeTotal){assert(results[0]!.makeTotal>r.makeTotal);ties++}
   assert.deepEqual(doriWinners([{...r.hand,makeTotal:10},{...r.hand,makeTotal:20}]),[1])
   assert.deepEqual(doriWinners([r.hand,r.hand]),[0,1])
 }
 dori++
});
each(Array.from({length:52},(_,i)=>String(i)),4,c=>{
 const candidates:number[][]=[];
 function visit(i:number,ranks:number[],suits:number[]){
   if(i===4){candidates.push(ranks.sort((a,b)=>b-a));return}
   const suit=Math.floor(+c[i]!/13),rank=+c[i]!%13+1;
   visit(i+1,[...ranks],suits);
   if(!ranks.includes(rank)&&!suits.includes(suit))visit(i+1,[...ranks,rank],[...suits,suit])
 }
 visit(0,[],[]);
 candidates.sort((a,b)=>b.length-a.length||a[0]!-b[0]!||a[1]!-b[1]!||a[2]!-b[2]!||a[3]!-b[3]!);
 assert.deepEqual(low(c).keep.map(x=>+x%13+1).sort((a,b)=>b-a),candidates[0]);badugi++
});
console.log("EXHAUSTIVE",JSON.stringify({pairs,triples,dori,badugi,ties}));
