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
for(const [game,n,max] of [[0,2,5],[0,3,5],[1,5,4],[2,4,5]])for(let round=0;round<250;round++){
 const users=Array.from({length:max},(_,i)=>({id:String(i),nickname:"user"+i}));
 const state={title:"QA",game,n,phase:"wait",players:[],turn:"first",step:0,deck:[]};
 const call=(who,action,extra={})=>update(state,who,{action,turn:state.turn,...extra});
 assert.throws(()=>call(users[0],"join",{pos:max+1}));
 for(const u of users){call(u,"join");call(u,"ready")}
 const host=users[0];
 assert.equal(view("test",state,host).max,max);
 const out={nickname:"spectator",id:"outsider"};
 assert.throws(()=>call(out,"join"));
 if(game===0){
   assert.throws(()=>call(host,"seat",{pos:2}));
   assert.throws(()=>call(host,"seat",{pos:0}));
 }
 call(host,"start");
 if(game<=1){
   let steps=0;
   while(state.phase==="play"){
     assert(++steps<200);
     const flow=view("test",state,host).flow!;
     assert(view("test",state,out).players.every(x=>!x.hand.length));
     if(flow.turnSeat){
       if(game===1)assert.equal(state.players[0].hand.length,flow.stage==="first"?3:flow.stage==="second"?4:5);
       const who=users[flow.turnSeat-1];
       const prev=state.turn;
       assert.throws(()=>call(users[flow.turnSeat%max],"bet",{move:"check"}));
       call(who,"bet",{move:"check"});
       assert.throws(()=>call(who,"bet",{move:"check",turn:prev}));
     }else{
       for(const u of users){
         const v=view("test",state,u),mine=v.players.find(x=>x.me)!;
         assert(v.players.every(x=>x.me||!x.hand.length));
         if(flow.stage==="open")assert(v.players.every(x=>x.me||!x.open));
         if(flow.stage==="pair")assert(v.players.every(x=>x.open));
         if(game===1)assert.equal(mine.hand.length,5);
         call(u,"pick",{pick:game===1?doriBestMake(mine.hand).combo?.selected??[]:mine.hand.slice(0,flow.stage==="open"?1:2)});
       }
     }
   }
 }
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
 if(game===2)assert.equal(new Set(state.players.flatMap(x=>x.hand).filter(Boolean)).size,4*max);
 const result=view("test",state,host).trial!;
 assert.equal(result.version,2);
 assert(result.pot>=max*1000);
 assert.equal(result.fee,state.players.filter(x=>x.won).length===1?Math.floor(result.pot*33/1000):0);
 assert.equal(result.fee+result.net,result.pot);
 sums[game]+=result.fee;if(!result.fee)free[game]++;
 assert(state.players.some(x=>x.won));
 assert(state.players.every(x=>x.label));
 call(host,"reset");assert(!view("test",state,host).trial);assert(state.players.every(x=>x.hand.length===0&&!x.ready));
}
{
 const a={id:"a",nickname:"A"},b={id:"b",nickname:"B"};
 const t:any={title:"QA",game:0,n:2,phase:"wait",players:[],turn:"1",step:0,deck:[]};
 const go=(u:any,action:string,extra={})=>update(t,u,{action,turn:t.turn,...extra});
 go(a,"join");go(b,"join",{pos:5});go(a,"seat",{pos:3});go(b,"ready");go(a,"ready");go(a,"start");
 assert.equal(t.s.sim.turnSeat,3);assert.equal(t.players[0].hand.length,1);
 go(a,"bet",{move:"ping"});t.deadline=1;go(b,"tick");
 assert.equal(t.phase,"end");assert.equal(t.trial.pot,3000);
 assert.equal(view("qa",t,b).players[0].hand.length,0);
 go(a,"reset");go(b,"ready");go(a,"ready");go(a,"start");assert.equal(t.s.sim.turnSeat,5);
 console.log("SEOTDA_SEATS_TURNS_OK");
}
{
 const a={id:"a",nickname:"A"},b={id:"b",nickname:"B"},c={id:"c",nickname:"C"};
 const t:any={title:"DORI",game:1,n:5,grade:"normal",phase:"wait",players:[],turn:"1",step:0,deck:[]};
 const go=(u:any,action:string,extra={})=>update(t,u,{action,turn:t.turn,...extra});
 for(const u of [a,b,c]){go(u,"join");go(u,"ready")}
 go(a,"start");assert.equal(+t.s.sim.pot,6000);
 go(a,"bet",{move:"die"});go(b,"bet",{move:"ping"});go(c,"bet",{move:"call"});
 assert.equal(t.s.stage,"second");assert.equal(t.players[0].hand.length,3);
 for(const u of [b,c])go(u,"bet",{move:"check"});
 assert.equal(t.s.stage,"make");
 assert.throws(()=>go(b,"pick",{pick:["invalid"]}));
 go(b,"pick",{pick:doriBestMake(t.players[1].hand).combo?.selected??[]});
 assert.equal(view("qa",t,c).players[1].done,false);
 t.deadline=1;go(c,"tick");assert.equal(t.s.stage,"final");
 go(b,"bet",{move:"die"});assert.equal(t.trial.pot,10000);
 assert(view("qa",t,a).players.filter(x=>!x.me).every(x=>!x.hand.length));
 console.log("DORI_STAGES_PRIVATE_MAKE_OK");
}
console.log("ARENA_FEE_MODEL",JSON.stringify({sums,free}));
console.log("ARENA_FULL_1000_OK");
for(const [game,n] of [[0,2],[0,3],[1,5],[2,4]]){
 const t:any={game,n,title:"mix",turn:"a",phase:"wait",players:[],deck:[],step:0};
 const [a,b,c,d]=["a","b","c","d"].map(id=>({id,nickname:id}));
 const act=(u,action,extra={})=>update(t,u,{action,turn:t.turn,...extra});
 for(const u of [a,b,c,d])act(u,"join");
 act(b,"ready");assert(!t.deadline);
 act(d,"ready");assert(t.deadline>Date.now());
 act(d,"ready");assert(!t.deadline);
 act(d,"ready");act(a,"start");
 if(game!==2)assert.equal(Number(t.s.sim.pot),2000);
 assert.equal(t.players[0].hand.length,0);
 assert.equal(t.players[2].hand.length,0);
 assert.equal(view("t",t,a).players.every(x=>!x.hand.length),true);
 assert.throws(()=>act(a,"pick",{pick:[]}));
 act(b,"leave");assert.equal(t.phase,"play");
 let count=0;
 while(t.phase==="play"&&count++<100){
  t.deadline=1;
  if(game!==2)act(b,"tick");
  else for(const u of [b,d])update(t,u,{action:"pick",turn:t.turn,pick:[]},true);
 }
 assert.equal(t.phase,"end");assert.equal(t.trial.pot,2000*Math.min(11,1+(t.s?.rematch??0)));
 act(a,"ready");act(c,"ready");act(a,"reset");
 assert.equal(t.players.length,3);assert(t.deadline>Date.now());
 assert(t.players.every(x=>x.hand.length===0));
}
console.log("AUTO_MIXED_PASS");
import {verifyPartners} from "./referral-test";
verifyPartners().catch(e=>{console.error("ARENA_PARTNER_FAILED",e.code??e.name,e.constraint_name??"",e.column_name??"",String(e.message).slice(0,100));process.exitCode=1});
