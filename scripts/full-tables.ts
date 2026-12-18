import {trialFee,update,view} from "../src/lib/railway/arena.server";
import {doriBestMake} from "../src/lib/game/dori/doriRules";
import assert from "node:assert/strict";
assert.equal(trialFee(2,2).fee,0);
assert.equal(trialFee(4,0).fee,0);
assert.equal(trialFee(2,1).net,1934);
assert.deepEqual(trialFee(5,1,2,20000),{version:2,pot:100000,fee:3300,net:96700});
assert.equal(trialFee(6,1,1).fee,60);
assert.equal(trialFee(6,1).fee,198);
const sums=[0,0,0],free=[0,0,0];
for(const [game,n,max] of [[0,2,6],[0,3,6],[1,5,4],[2,4,3]])for(let round=0;round<250;round++){
 const users=Array.from({length:max},(_,i)=>({id:String(i),nickname:"user"+i}));
 const state={title:"QA",game,n,phase:"wait",players:[],turn:"first",step:0,deck:[]};
 const call=(who,action,extra={})=>update(state,who,{action,turn:state.turn,...extra});
 for(const u of users){call(u,"join");call(u,"ready")}
 const host=users[0];
 const out={nickname:"spectator",id:"outsider"};
 assert.throws(()=>call(out,"join"));
 call(host,"start");
 while(state.phase==="play"){
  const dealt=state.players.flatMap(x=>x.hand);
  assert.equal(new Set(dealt).size,n*max);
  assert(view("test",state,out).players.every(x=>x.hand.length===0));
  for(let i=0;i<max;i++){
   const u=users[i],mine=state.players[i].hand;
   assert(view("test",state,u).players.every(x=>x.me||!x.hand.length));
   const pick=game===1?doriBestMake(mine).combo?.selected??[]:game===2?mine:mine.slice(0,2);
   const turn=state.turn;
   call(u,"pick",{pick});assert.throws(()=>call(u,"pick",{pick,turn}));
  }
 }
 const result=view("test",state,host).trial!;
 assert.equal(result.version,2);
 assert.equal(result.pot,max*1000);
 assert.equal(result.fee,state.players.filter(x=>x.won).length===1?max*33:0);
 assert.equal(result.fee+result.net,result.pot);
 sums[game]+=result.fee;if(!result.fee)free[game]++;
 assert(state.players.some(x=>x.won));
 assert(state.players.every(x=>x.label));
 call(host,"reset");assert(!view("test",state,host).trial);assert(state.players.every(x=>x.hand.length===0&&!x.ready));
}
console.log("ARENA_FEE_MODEL",JSON.stringify({sums,free}));
console.log("ARENA_FULL_1000_OK");
import {verifyPartners} from "./referral-test";
verifyPartners().catch(e=>{console.error("ARENA_PARTNER_FAILED",e.code??e.name,e.constraint_name??"",e.column_name??"",String(e.message).slice(0,100));process.exitCode=1});
