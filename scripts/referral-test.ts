import {webLogin} from "../src/lib/railway/session.server";
import {migrateReferrals,attach,split,referrals} from "../src/lib/railway/referrals.server";
import postgres from "postgres";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
export async function verifyPartners(){
 if(process.env.RAILWAY_ENVIRONMENT_NAME!=="staging"||!process.env.DATABASE_URL)return;
 const db=postgres(process.env.DATABASE_URL,{max:1,prepare:false,onnotice:()=>{}});
 try{
  await migrateReferrals(db);
  const rollback=new Error("test completed");
  try{await db.begin(async(t:any)=>{
   const sql=Object.assign((...args:any[])=>t(...args),{begin:(fn:any)=>fn(t)});
   async function account(referral?:string){
    const login="qa"+randomUUID().slice(0,8);
    const result=await webLogin(new Request("https://example.invalid"),{action:"signup",login,password:randomUUID(),referral},sql as any);
    return {id:result.account.id,web_login:login};
   }
   const [owner]=await t`select account_id as id from arena_operators where role='owner' limit 1`;
   assert(owner);
   const p=await account(),other=await account();
   const edit={action:"partners",edit:true,login:p.web_login,code:p.web_login,rate:25,enabled:true,revision:0};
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
   await referrals(sql,owner.id,{...edit,rate:30,revision:1});
   await split(t,{...hand,game:0,turn:randomUUID(),trial:{version:2,fee:66}});
   await split(t,{...hand,turn:randomUUID(),trial:{version:2,fee:0}});
   await referrals(sql,owner.id,{...edit,enabled:false,revision:2});
   await assert.rejects(attach(t,other.id,p.web_login),/REFERRAL/);
   await split(t,{...hand,game:1,turn:randomUUID()});
   const result=await mine(p.id);
   assert.equal(result.summary.cuts,"4455");assert.equal(result.summary.n,2);
   assert.equal(result.partners[0].members,1);
   const q=await account();
   const second={...edit,code:q.web_login,login:q.web_login,rate:17};
   await referrals(sql,owner.id,second);
   const n=await account(q.web_login);
   await assert.rejects(attach(t,m.id,q.web_login),/REFERRAL/);
   await assert.rejects(referrals(sql,q.id,{...edit,revision:3}),/FORBIDDEN/);
   await referrals(sql,owner.id,{...edit,revision:3,enabled:true,rate:25});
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
   await referrals(sql,owner.id,{...second,revision:1,rate:40});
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
   console.log("ARENA_CROSS_PARTNER_ISOLATION_OK");
   throw rollback;
  })}catch(e){if(e!==rollback)throw e}
  console.log("ARENA_PARTNER_TEST_ROLLBACK_OK");
 }finally{await db.end()}
}