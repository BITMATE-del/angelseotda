import {testWallet} from "./test-contact";
import {community,migrateCommunity} from "../src/lib/railway/community.server";
import {webLogin} from "../src/lib/railway/session.server";
import {migrateReferrals,attach,split,referrals} from "../src/lib/railway/referrals.server";
import postgres from "postgres";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
export async function verifyPartners(){
 if(process.env.RAILWAY_ENVIRONMENT_NAME!=="staging"||!process.env.DATABASE_URL)return;
 const db=postgres(process.env.DATABASE_URL,{max:1,prepare:false,onnotice:()=>{}});
 try{
  await migrateReferrals(db);await migrateCommunity(db);
  const rollback=new Error("test completed");
  try{await db.begin(async(t:any)=>{
   const sql=Object.assign((...args:any[])=>t(...args),{begin:(fn:any)=>fn(t)});
   async function account(referral?:string){
    const login="qa"+randomUUID().slice(0,8);
    const password=randomUUID();
    const result=await webLogin(new Request("https://example.invalid"),{action:"signup",confirm:password,wallet:testWallet(login),telegram:"qa"+login,adult:true,terms:"web-20261219",login,password,referral},sql as any);
    return {id:result.account.id,web_login:login};
   }
   const [owner]=await t`select account_id as id from arena_operators where role='owner' limit 1`;
   assert(owner);
   const p=await account(),other=await account();
   const edit={action:"partners",edit:true,login:p.web_login,code:p.web_login,potMilli:825,enabled:true,revision:0};
   await assert.rejects(referrals(sql,other.id,edit),/FORBIDDEN/);
   await referrals(sql,owner.id,edit);
   await assert.rejects(attach(t,p.id,p.web_login),/REFERRAL/);
   const m=await account(p.web_login);
   const hand={phase:"end",turn:randomUUID(),game:2,players:[{id:m.id,won:true},{id:other.id,won:false}],trial:{version:2,fee:99}};
   await split(t,hand);await split(t,hand);
   const mine=(id:string)=>referrals(sql,id,{action:"myPartner"});
   assert.equal((await mine(p.id)).summary.cuts,"2475");
   assert.equal((await mine(m.id)).links[0].code,p.web_login.toUpperCase());
   assert.equal((await mine(other.id)).entries.length,0);
   await referrals(sql,owner.id,{...edit,potMilli:990,revision:1});
   await split(t,{...hand,game:0,turn:randomUUID(),trial:{version:2,fee:66}});
   await split(t,{...hand,turn:randomUUID(),trial:{version:2,fee:0}});
   await referrals(sql,owner.id,{...edit,enabled:false,revision:2});
   await assert.rejects(attach(t,other.id,p.web_login),/REFERRAL/);
   await split(t,{...hand,game:1,turn:randomUUID()});
   const result=await mine(p.id);
   assert.equal(result.summary.cuts,"4455");assert.equal(result.summary.n,2);
   assert.equal(result.partners[0].members,1);
   const q=await account();
   const second={...edit,code:q.web_login,login:q.web_login,potMilli:561};
   await referrals(sql,owner.id,second);
   const n=await account(q.web_login);
   await assert.rejects(attach(t,m.id,q.web_login),/REFERRAL/);
   await assert.rejects(referrals(sql,q.id,{...edit,revision:3}),/FORBIDDEN/);
   await referrals(sql,owner.id,{...edit,revision:3,enabled:true,potMilli:825});
   const cross=(game:number,a:boolean)=>({...hand,turn:randomUUID(),game,trial:{version:2,fee:66},players:[{id:m.id,won:a},{id:n.id,won:!a}]});
   for(const game of [0,1,2]){
    const h=cross(game,true);
    await split(t,h);await split(t,h);
    const b=cross(game,false);
    await split(t,b);
   }
   const check=async(id:string,code:string,cuts:string,count:number)=>{
     const r=await mine(id);
     assert.equal(r.partners.length,1);
     assert.equal(r.partners[0].members,1);
     assert.equal(r.summary.cuts,cuts);assert.equal(r.summary.n,count);
     assert(r.entries.every((x:any)=>x.code===code.toUpperCase()));
   };
   await check(p.id,p.web_login,"9405",5);
   await check(q.id,q.web_login,"3366",3);
   await referrals(sql,owner.id,{...second,revision:1,potMilli:1320});
   await split(t,cross(2,true));await split(t,cross(2,false));
   await check(p.id,p.web_login,"11055",6);
   await check(q.id,q.web_login,"6006",4);
   await referrals(sql,owner.id,{...second,revision:2,enabled:false});
   await split(t,cross(0,false));
   await check(p.id,p.web_login,"11055",6);
   await check(q.id,q.web_login,"6006",4);
   assert.equal((await mine(n.id)).links[0].code,q.web_login.toUpperCase());
   await assert.rejects(t.savepoint(async(s:any)=>{
    await s`insert into arena_trial_splits(turn,game,partner,fee,rate,winner_id) values(${randomUUID()},0,${p.id},66,25,${n.id})`;
   }),/REFERRAL_MISMATCH/);
   await assert.rejects(t.savepoint(async(s:any)=>{
    await s`insert into arena_trial_splits(turn,game,partner,fee,rate,winner_id) values(${randomUUID()},0,${p.id},66,17,${m.id})`;
   }),/REFERRAL_MISMATCH/);
   for(const potMilli of [-1,3301,1.5,null,"1000"]){
     await assert.rejects(referrals(sql,owner.id,{...edit,revision:4,potMilli}),/STALE/);
   }
   // Simulate an existing 25% fee share and confirm its historical allocation.
   await t`update arena_partners set pot_milli=null,rate=25 where partner=${p.id}`;
   assert.equal((await mine(p.id)).partners[0].milli,825);
   await split(t,cross(0,true));
   await check(p.id,p.web_login,"12705",7);
   let revision=4;
   for(const [potMilli,total] of [[1000,"14705"],[3300,"21305"],[0,"21305"],[1234,"23773"]] as const){
     await referrals(sql,owner.id,{...edit,revision:revision++,potMilli});
     await split(t,cross(1,true));
     await check(p.id,p.web_login,total,revision+3);
     await check(q.id,q.web_login,"6006",4);
   }
   console.log("ARENA_POT_RATE_OK");
   console.log("ARENA_CROSS_PARTNER_ISOLATION_OK");
   const write=(who:any,op:string,args:any={})=>community(sql,who,{kind:"board",action:"communityWrite",op,...args});
   const read=(args:any={})=>community(sql,null,{kind:"board",action:"communityRead",...args});
   const form={category:"자유",title:randomUUID(),body:"검증"};
   await assert.rejects(write(null,"create",form),/FORBIDDEN/);
   await assert.rejects(write(p,"create",{...form,kind:"events",category:"투표"}),/FORBIDDEN/);
   const post=await write(m,"create",form);
   assert.equal((await read({query:form.title})).rows[0].id,post.id);
   await assert.rejects(write(p,"remove",post),/FORBIDDEN/);
   await write(m,"edit",{...form,...post,revision:1,title:"수정"});
   await write(p,"reply",{...post,body:"댓글"});
   const detail=await read(post);
   assert.equal(detail.rows[0].title,"수정");assert.equal(detail.comments.length,1);
   await write(owner,"removeReply",{...post,reply:detail.comments[0].id});
   await write(m,"remove",post);assert.equal((await read(post)).rows.length,0);
   const event={kind:"events",category:"투표",title:"QA",body:"투표",starts:"2020-01-01T00:00:00Z"};
   const e=await write(owner,"create",event);
   for(const choice of [1,2])await write(m,"vote",{...e,kind:"events",choice});
   const results=await read({...e,kind:"events"});
   assert.equal(results.poll[0].choice,2);assert.equal(results.rows[0].votes,1);
   await write(owner,"edit",{...event,...e,revision:1,ends:"2021-01-01T00:00:00Z"});
   await assert.rejects(write(m,"vote",{kind:"events",...e,choice:1}),/STALE/);
   const daily=await write(owner,"create",{...event,category:"일일 달성",goal:1,seq:1});
   const cup=await write(owner,"create",{...event,category:"토너먼트",goal:2,seq:4});
   const progress=(a:any,x:any)=>community(sql,a,{action:"communityRead",kind:"events",id:x.id});
   for(const day of [0,1])await t`insert into arena_scores(turn,member,game,won,label,details,at) values(${randomUUID()},${m.id},1,false,'QA','{}'::jsonb,now()-${day}::int*interval '24 hours')`;
   assert.equal((await progress(m,daily)).rows[0].completed,1);
   assert.equal((await progress(m,cup)).rows[0].completed,2);
   assert.equal((await progress(p,cup)).rows[0].completed,0);
   assert.equal((await progress(null,cup)).qualified,undefined);
   assert((await progress(owner,cup)).qualified.some((x:any)=>x.login===m.web_login));
   const cancel={...cup,kind:"events",revision:1};
   await assert.rejects(write(m,"cancel",cancel),/FORBIDDEN/);
   await write(owner,"cancel",cancel);
   assert.equal((await progress(null,cup)).rows.length,0);
   assert.equal((await community(sql,m,{action:"communityRead",...cancel,admin:true})).rows.length,0);
   const hidden=await community(sql,owner,{action:"communityRead",kind:"events",admin:true,filter:"취소"});
   assert(hidden.rows.some((x:any)=>x.id===cup.id&&x.status==="취소"));
   await assert.rejects(write(m,"reply",{...cancel,body:"test"}),/STALE/);
   await assert.rejects(write(owner,"restore",cancel),/STALE/);
   await write(owner,"edit",{...event,...cup,category:"토너먼트",revision:2,goal:3,seq:7});
   await write(owner,"restore",{...cancel,revision:3});
   const restored=(await progress(m,cup)).rows[0];
   assert.equal(restored.completed,2);assert.equal(restored.goal,3);assert.equal(restored.seq,7);
   console.log("ARENA_EVENT_CANCEL_RESTORE_OK");
   console.log("ARENA_GOALS_AND_BOARD_OK");
   console.log("ARENA_COMMUNITY_OK");
   throw rollback;
  })}catch(e){if(e!==rollback)throw e}
  console.log("ARENA_PARTNER_TEST_ROLLBACK_OK");
 }finally{await db.end()}
}
