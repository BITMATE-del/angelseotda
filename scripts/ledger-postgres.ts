// Isolated CI only. No user-configured database URL or live transfers.
import assert from "node:assert/strict";
import {randomUUID as uuid, randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import postgres from "postgres";
import {advanceRoom} from "../src/lib/railway/arena.server";
import {migrateReferrals,migrateFundingSplits} from "../src/lib/railway/referrals.server";
import {creditConfirmedDeposit} from "../src/lib/railway/funding.server";

assert(process.env.GITHUB_ACTIONS==="true"&&!process.env.DATABASE_URL&&!process.env.RAILWAY_PROJECT_ID);
const db=postgres("postgres://postgres:ci_local@127.0.0.1:5432/wallet_ci",{max:20,prepare:false});
const step=(room:string)=>db.begin(tx=>advanceRoom(tx,room));
const state=async(room:string)=>(await db`select state from arena_web_tables where id=${room}`)[0]!.state as any;
const expire=async(room:string)=>db`update arena_web_tables set state=jsonb_set(state,'{deadline}',to_jsonb(${Date.now()-1}::bigint)) where id=${room}`;
const race=(room:string)=>Promise.all(Array.from({length:16},()=>step(room)));
const mode=process.argv[2],target=process.argv[3]!;
if(mode==="kill"){
 await db.begin(async tx=>{
   await advanceRoom(tx,target);
   assert.equal((await tx`select count(*)::int n from arena_funding_splits`)[0]!.n,1);
   process.kill(process.pid,"SIGKILL");
   await new Promise(()=>{});
 });
 throw Error("child survived");
}
if(mode==="recover"){
 await race(target);
 await db.end();
 process.exit(0);
}
try{
 const ddl=readFileSync("scripts/prepare-production.ts","utf8");
 for(const name of ["angel_accounts","arena_web_tables","arena_funding_balances","arena_funding_deposits","arena_funding_game_holds","arena_funding_game_rounds","arena_funding_game_entries","arena_scores"]){
   const statement=ddl.split("\x60").find(s=>s.startsWith("create table if not exists "+(name==="arena_web_tables"?"public.":"")+name+"("));
   assert(statement&&!statement.includes("$"));
   await db.unsafe(statement);
 }
 await db`create table arena_people(id uuid primary key,restricted boolean)`;
 await db`create table arena_options(key text,value text)`;
 await migrateReferrals(db);await migrateFundingSplits(db);
 const ids=Array.from({length:5},()=>uuid());
 const [a,b,c,p,q]=ids as [string,string,string,string,string];
 for(const [i,id] of ids.entries()){
   await db`insert into angel_accounts(id,telegram_id,nickname) values(${id},${i+1},${"test"+i})`;
   if(i>=3)continue;
   const receipt={accountId:id,txHash:randomBytes(32).toString("hex"),amountUsdt:"20.0",points:20000,confirmed:true};
   const credits=await Promise.all(Array.from({length:8},()=>creditConfirmedDeposit(db,receipt)));
   assert.equal(credits.filter(r=>r.credited).length,1);
 }
 await db`insert into arena_partners(partner,code,rate,pot_milli) values(${p},'AAAA',0,1000),(${q},'BBBB',0,2200)`;
 await db`insert into arena_referrals(member,partner) values(${a},${p}),(${b},${q}),(${c},${q})`;
 const rooms=[uuid(),uuid()];
 for(const [i,id] of rooms.entries()){
   const t={game:2,n:4,step:0,turn:uuid(),phase:"wait",deadline:Date.now()-1,points:true,wagerVersion:1,players:[a,i?c:b].map((id,j)=>({id,name:"seat"+j,ready:true,pos:j+1,hand:[],pick:null,won:false,label:""}))};
   await db`insert into arena_web_tables(id,game,state) values(${id},2,${JSON.stringify(t)}::text::jsonb)`;
 }
 await Promise.all(rooms.map(race));
 const playing=await db`select id from arena_web_tables where state->>'phase'='play'`;
 assert.equal(playing.length,1);
 const room=String(playing[0]!.id);
 const checkHeld=async()=>{
   const [r]=await db`select count(*)::int n,sum(reserved)::int held,sum(points)::int points from arena_funding_balances`;
   assert.equal(r!.n,3);assert.equal(r!.held,2000);assert.equal(r!.points,60000);
   assert.equal((await db`select * from arena_funding_game_holds`).length,2);
   assert.equal((await db`select * from arena_funding_game_rounds`).length,0);
 };
 await checkHeld();
 console.log("PASS duplicate credits and concurrent rooms: 24 callbacks, 32 starts, one pair reserved");
 for(let n=1;n<=2;n++){await expire(room);await race(room);assert.equal((await state(room)).step,n)}
 // Fixed valid final hands, including the best four-suit low for seat one.
 const t=await state(room);t.players[0].hand=["0","14","28","42"];t.players[1].hand=["4","18","32","46"];
 t.deck=Array.from({length:52},(_,i)=>String(i)).filter(x=>!t.players.some((p:any)=>p.hand.includes(x)));
 t.deadline=1;
 await db`update arena_web_tables set state=${JSON.stringify(t)}::text::jsonb where id=${room}`;
 const child=(action:string)=>spawnSync(process.execPath,["scripts/ledger-postgres.ts",action,room],{timeout:30000,stdio:"inherit"});
 assert.equal(child("kill").signal,"SIGKILL");
 await checkHeld();assert.equal((await state(room)).phase,"play");
 assert.equal((await db`select * from arena_funding_splits`).length,0);
 assert.equal(child("recover").status,0);
 await race(room);
 assert.equal((await state(room)).phase,"end");
 const [r]=await db`select * from arena_funding_game_rounds`;
 assert.equal(Number(r!.pot),2000);assert.equal(Number(r!.fee),66);
 const splits=await db`select * from arena_funding_splits`;
 assert.equal(splits.length,1);assert.equal(splits[0]!.partner,p);assert.equal(Number(splits[0]!.cut),20);
 const balances=await db`select member,points,reserved from arena_funding_balances`;
 const amount=(id:string)=>Number(balances.find(x=>x.member===id)?.points??0);
 assert.equal(balances.reduce((sum,row)=>sum+Number(row.points),0)+46,60000);
 assert.equal((await db`select * from arena_scores`).length,2);
 assert.equal(amount(a),20934);assert.equal(amount(t.players[1].id),19000);assert.equal(amount(p),20);assert.equal(amount(q),0);
 assert(balances.every(x=>Number(x.reserved)===0));assert.equal((await db`select * from arena_funding_game_holds`).length,0);
 assert.equal((await db`select * from arena_funding_game_entries`).length,2);
 console.log("PASS SIGKILL rollback, fresh process replay, winner 20934 loser 19000 partner 20 other partner 0 house 46");
}finally{await db.end()}
