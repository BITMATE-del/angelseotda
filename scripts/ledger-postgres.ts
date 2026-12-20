import {testWallet} from "./test-contact";
// Isolated CI only. No user-configured database URL or live transfers.
import assert from "node:assert/strict";
import {randomUUID as uuid, randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import postgres from "postgres";
import {webLogin,getRailwaySession} from "../src/lib/railway/session.server";
import {scryptSync} from "node:crypto";
import {installInsights,report} from "../src/lib/railway/insights.server";
import {operations,installOperations} from "../src/lib/railway/operations.server";
import {advanceRoom,arena} from "../src/lib/railway/arena.server";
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
 for(const name of ["angel_accounts","arena_web_tables","arena_funding_balances","arena_funding_deposits","arena_funding_game_holds","arena_funding_game_rounds","arena_funding_game_entries","arena_scores","arena_events","angel_auth_sessions","arena_people","arena_cases","arena_links","arena_funding_withdrawals","arena_security","angel_wallets"]){
   const statement=ddl.split("\x60").find(s=>s.startsWith("create table if not exists "+(name==="arena_web_tables"?"public.":"")+name+"("));
   assert(statement&&!statement.includes("$"));
   await db.unsafe(statement);
 }
 await db`alter table angel_accounts add column web_login text unique,add column web_wallet_address text,add column web_telegram_username text,add column web_digest text,alter column telegram_id drop not null`;
 await db`create table arena_operators(account_id uuid primary key,role text not null)`;
 await installOperations(db);
 await installInsights(db);await installInsights(db);
 await db`alter table arena_cases add column answered_at timestamptz, add column answered_by uuid`;
 await db`create table arena_options(key text,value text)`;
 await migrateReferrals(db);await migrateFundingSplits(db);
 const ids=Array.from({length:5},()=>uuid());
 const [a,b,c,p,q]=ids as [string,string,string,string,string];
 for(const [i,id] of ids.entries()){
   await db`insert into angel_accounts(id,telegram_id,nickname) values(${id},${i+1},${"test"+i})`;
   if(i>=3)continue;
   const receipt={accountId:id,txHash:randomBytes(32).toString("hex"),amountUsdt:"20.0",points:100000,confirmed:true};
   const credits=await Promise.all(Array.from({length:8},()=>creditConfirmedDeposit(db,receipt)));
   assert.equal(credits.filter(r=>r.credited).length,1);
 }
 await db`insert into arena_partners(partner,code,rate,pot_milli) values(${p},'AAAA',0,1000),(${q},'BBBB',0,2200)`;
 await db`insert into arena_referrals(member,partner) values(${a},${p}),(${b},${q}),(${c},${q})`;
 const owner=uuid(),moderator=uuid();
 await db`insert into angel_accounts(id,telegram_id,nickname) values(${owner},91,'owner'),(${moderator},92,'support')`;
 await db`insert into arena_operators(account_id,role) values(${owner},'owner'),(${moderator},'moderator')`;
 const change=(kind:string,amount:number,revision:number,before=100000,reserved=0,frozen=false)=>({
   action:"opsChange",member:a,kind,amount,revision,before,reserved,frozen,token:uuid(),reason:"QA check"
 });
 const run=(body:any)=>operations(db,owner,body);
 const gift=change("credit",500,0);
 await assert.rejects(operations(db,moderator,gift),/FORBIDDEN/);
 await assert.rejects(operations(db,a,{action:"opsLog"}),/FORBIDDEN/);
 await assert.rejects(run({...gift,member:owner}),/STALE/);
 await assert.rejects(run({...gift,reason:" "}),/STALE/);
 await assert.rejects(run({...gift,amount:0.5}),/STALE/);
 const dup=await Promise.all(Array.from({length:8},()=>run(gift)));
 assert.equal(dup.filter((r:any)=>r.duplicate).length,7);
 await assert.rejects(run({...gift,token:uuid()}),/WALLET_CHANGED/);
 await run(change("debit",500,1,100500));
 await run(change("freeze",0,2));
 await assert.rejects(run(change("debit",5,3,100000,0,true)),/FROZEN/);
 await assert.rejects(arena({id:a,nickname:"test"},{action:"create",title:"frozen",game:0,points:true,tier:100000},db),/FROZEN/);
 const directory:any=await run({action:"opsMembers",filter:"frozen"});
 assert.equal(directory.rows.length,1);assert.equal(directory.rows[0].id,a);
 await run(change("thaw",0,3,100000,0,true));
 await run(change("note",0,4));
 const snapshot:any=await run({action:"opsWallet",member:a});
 assert.equal(snapshot.rows.length,6);
 assert.equal((await run({action:"opsLog",query:"QA check"}) as any).rows.length,5);
 console.log("PASS owner access, duplicate grant x8, stale balance, debit, freeze, block, thaw, note, ledger search");
 // Exercise the server entry point, including attempts to supply an arbitrary tier or limit.
 const call=(id:string,action:string,body:object)=>arena({id,nickname:"test"},{action,game:4,...body},db) as Promise<any>;
 const create={points:true,title:"tier check",tier:100000};
 await assert.rejects(call(a,"create",{...create,tier:50000}),/STALE/);
 await assert.rejects(call(a,"create",{...create,tier:300000}),/INSUFFICIENT/);
 const first=await call(a,"create",create);
 assert.equal(first.limit,10000);
 await db`insert into arena_links values(${a},${b},'friend'),(${b},${a},'friend')`;
 await call(a,"inviteFriend",{other:b,room:first.id});
 assert.equal((await call(b,"inbox",{})).friends[0].room,first.id);
 await assert.rejects(call(c,"inviteFriend",{other:b,room:first.id}));
 await assert.rejects(call(moderator,"report",{}),/FORBIDDEN/);
 await call(owner,"manage",{key:"scope",value:"support",other:moderator});
 await assert.rejects(call(moderator,"manage",{key:"quiet",other:c,value:"1"}),/FORBIDDEN/);
 console.log("PASS invitation isolation and scoped staff");

 const ref={id:first.id,turn:first.turn};
 await assert.rejects(call(p,"join",{...ref,tier:0}),/INSUFFICIENT/);
 await call(b,"join",ref);
 await call(c,"join",ref);
 await assert.rejects(call(a,"ready",{...ref,acceptLimit:1}),/STALE/);
 await db`update arena_funding_balances set reserved=1 where member=${a}`;
 await assert.rejects(call(a,"ready",{...ref,acceptLimit:10000}),/INSUFFICIENT/);
 await db`update arena_funding_balances set reserved=0 where member=${a}`;
 for(const member of [a,b,c])await call(member,"ready",{...ref,acceptLimit:10000});
 await db`update arena_funding_balances set reserved=1 where member=${b}`;
 await expire(first.id);await step(first.id);
 assert.equal((await state(first.id)).phase,"wait");
 assert.equal((await db`select * from arena_funding_game_holds`).length,0);
 await db`update arena_funding_balances set reserved=0 where member=${b}`;
 await db`delete from arena_web_tables where id=${first.id}`;
 console.log("PASS tier validation at create, join, ready, clock start and stale balance");
 const rooms=[uuid(),uuid()];
 for(const [i,id] of rooms.entries()){
   const t={game:2,tier:100000,n:4,step:0,turn:uuid(),phase:"wait",deadline:Date.now()-1,points:true,wagerVersion:1,players:[a,i?c:b].map((id,j)=>({id,name:"seat"+j,ready:true,pos:j+1,hand:[],pick:null,won:false,label:""}))};
   await db`insert into arena_web_tables(id,game,state) values(${id},2,${JSON.stringify(t)}::text::jsonb)`;
 }
 await Promise.all(rooms.map(race));
 const playing=await db`select id from arena_web_tables where state->>'phase'='play'`;
 assert.equal(playing.length,1);
 const room=String(playing[0]!.id);
 const checkHeld=async()=>{
   const [r]=await db`select count(*)::int n,sum(reserved)::int held,sum(points)::int points from arena_funding_balances`;
   assert.equal(r!.n,3);assert.equal(r!.held,4000);assert.equal(r!.points,300000);
   assert.equal((await db`select * from arena_funding_game_holds`).length,2);
   assert.equal((await db`select * from arena_funding_game_rounds`).length,0);
 };
 await checkHeld();
 await assert.rejects(run(change("debit",98001,5,100000,2000)),/HELD_POINTS/);
 await run(change("freeze",0,5,100000,2000));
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
 assert.equal(Number(r!.pot),4000);assert.equal(Number(r!.fee),132);
 const splits=await db`select * from arena_funding_splits`;
 assert.equal(splits.length,1);assert.equal(splits[0]!.partner,p);assert.equal(Number(splits[0]!.cut),40);
 const balances=await db`select member,points,reserved from arena_funding_balances`;
 const amount=(id:string)=>Number(balances.find(x=>x.member===id)?.points??0);
 assert.equal(balances.reduce((sum,row)=>sum+Number(row.points),0)+92,300000);
 assert.equal((await db`select * from arena_scores`).length,2);
 assert.equal(amount(a),101868);assert.equal(amount(t.players[1].id),98000);assert.equal(amount(p),40);assert.equal(amount(q),0);
 assert(balances.every(x=>Number(x.reserved)===0));assert.equal((await db`select * from arena_funding_game_holds`).length,0);
 assert.equal((await db`select * from arena_funding_game_entries`).length,2);
 const result:any=await run({action:"opsWallet",member:a});
 assert.equal(result.account.frozen,true);assert.equal(Number(result.account.points),101868);
 await run(change("thaw",0,6,101868,0,true));
 console.log("PASS reserved funds protected, settlement preserved under freeze");
 console.log("PASS SIGKILL rollback, fresh process replay, winner 101868 loser 98000 partner 40 other partner 0 house 92");
 const ad={name:"QA",copy:"QA",link:"https://example.com",tone:0,logo:"",active:true};
 await db`insert into arena_options values('sponsor0',${JSON.stringify(ad)})`;
 for(const event of ["view","view","click"])await call(a,"adSignal",{slot:"sponsor0",brand:"QA",event});
 const daily=await report(db,owner);
 assert.equal(Number(daily.ads[0].views),1);assert.equal(Number(daily.ads[0].clicks),1);
 assert.equal(Number(daily.broken),0);assert.equal(daily.balances.length,0);
 await db`update arena_funding_balances set points=points+1 where member=${a}`;
 assert.equal((await report(db,owner)).balances.length,1);
 await db`update arena_funding_balances set points=points-1 where member=${a}`;
 const password=randomBytes(16).toString("hex"),salt=uuid();
 const digest=salt+":"+scryptSync(password,salt,64,{N:32768,r:8,p:3,maxmem:67108864}).toString("hex");
 await db`update angel_accounts set web_login='owner',telegram_id=null,web_digest=${digest} where id=${owner}`;
 await db`insert into angel_wallets(account_id) values(${owner})`;
 const payload={login:"owner",password,operatorLogin:true,action:"login"};
 const req=new Request("https://test.invalid");
 await db`insert into arena_security(member,secret) values(${owner},'legacy-enrollment')`;
 await assert.rejects(webLogin(req,{...payload,password:password+"!"},db),/DENIED/);
 const signup={action:"signup",login:"join01",password,confirm:password,wallet:"TA4Wt1DUCqz6YegbnsmqsWC5uUfbdBqPxm",telegram:"@Arena_QA",adult:true,terms:"web-20261219",referral:"AAAA"};
 for(const change of [{login:"short"},{confirm:"different"},{password:"1234567",confirm:"1234567"},{wallet:signup.wallet.slice(0,-1)+"a"},{telegram:"@"},{referral:"INVALID"}]){
   await assert.rejects(webLogin(req,{...signup,...change},db),/^(Error: )?(INPUT|WALLET|TELEGRAM|REFERRAL)$/);
 }
 const joined=await webLogin(req,signup,db);
 const [registered]=await db`select web_wallet_address,web_telegram_username,partner,w.balance from angel_accounts a join arena_referrals r on r.member=a.id join angel_wallets w on w.account_id=a.id where a.id=${joined.account.id}`;
 assert.equal(registered.web_wallet_address,signup.wallet);
 assert.equal(registered.web_telegram_username,"arena_qa");
 assert.equal(Number(registered.balance),0);
 assert.equal(registered.partner,p);
 assert(!JSON.stringify(joined.account).includes(signup.wallet));
 assert(!JSON.stringify(joined.account).includes("arena_qa"));
 await assert.rejects(webLogin(req,signup,db),/TAKEN/);
 const contact:any=await run({action:"opsWallet",member:joined.account.id});
 assert.equal(contact.account.web_wallet_address,signup.wallet);
 assert.equal(contact.account.web_telegram_username,"arena_qa");
 await assert.rejects(operations(db,moderator,{action:"opsWallet",member:joined.account.id}),/FORBIDDEN/);
 await assert.rejects(webLogin(req,{...signup,login:"join03",telegram:"unique03"},db),/CONTACT_USED/);
 await assert.rejects(webLogin(req,{...signup,login:"join04",wallet:testWallet("other"),telegram:"arena_QA"},db),/CONTACT_USED/);
 await webLogin(req,{...signup,login:"join02",wallet:testWallet("join02"),telegram:"second02",referral:""},db);
 for(const key of ["wallet","telegram"]){
   const pair=await Promise.allSettled([1,2].map(i=>webLogin(req,{...signup,login:key+"x"+i,wallet:testWallet(key==="wallet"?"shared":key+i),telegram:key==="telegram"?"sharedit":key+i},db)));
   assert.equal(pair.filter(r=>r.status==="fulfilled").length,1);
   assert(pair.some(r=>r.status==="rejected"&&r.reason.message==="CONTACT_USED"));
 }
 console.log("PASS owner profile, moderator denied, concurrent wallet and Telegram duplicates");
 console.log("PASS signup validation, private contacts, referral and direct signup");
 const ordinary=await webLogin(req,{...payload,operatorLogin:false},db);
 assert(!ordinary.account.verifiedStaff);
 const auth=await webLogin(req,payload,db);
 assert.equal(auth.account.role,"owner");
 assert((await getRailwaySession(auth.token,db))?.verifiedStaff);
 assert.equal(await getRailwaySession(ordinary.token,db),null);
 await db`update angel_accounts set web_login='regular',telegram_id=null,web_digest=${digest} where id=${a}`;
 await assert.rejects(webLogin(req,{...payload,login:"regular"},db),/DENIED/);
 console.log("PASS operator password only, legacy enrollment, password rejection, member isolation and session revocation");
 console.log("PASS report, ad deduplication, balance drift detected");
 const {securityAction,ANGEL_SESSION_COOKIE}=await import("../src/lib/railway/session.server");
 const signed=new Request("https://test.invalid",{headers:{cookie:ANGEL_SESSION_COOKIE+"="+joined.token}});
 const {code}=await securityAction(signed,{action:"recoveryCode",current:password},db);
 const next=randomBytes(16).toString("hex");
 const reset={action:"recover",login:signup.login,code,next};
 await assert.rejects(securityAction(req,{...reset,code:"invalid"},db),/DENIED/);
 await securityAction(req,reset,db);
 assert.equal(await getRailwaySession(joined.token,db),null);
 await assert.rejects(securityAction(req,reset,db),/DENIED/);
 const loginAgain=()=>webLogin(req,{action:"login",login:signup.login,password:next},db);
 const restored=await loginAgain();
 const other=joined.account.id;
 await call(owner,"manage",{key:"restricted",value:"1",other});
 assert.equal(await getRailwaySession(restored.token,db),null);
 await assert.rejects(loginAgain(),/DENIED/);
 await call(owner,"manage",{key:"restricted",value:"0",other});
 assert.equal((await loginAgain()).account.id,other);
 assert.equal((await db`select count(*)::int n from arena_events where actor=${owner} and action='restricted'`)[0].n,2);
 console.log("PASS recovery one use, revocation, restrict and restore, audit");
 const {createHash}=await import("node:crypto");
 const users=Array.from({length:500},(_,i)=>({id:uuid(),nickname:"sim"+i,telegram_id:5000+i}));
 const tokens=users.map(()=>randomBytes(32).toString("hex"));
 await db`insert into angel_accounts ${db(users)}`;
 await db`insert into angel_wallets ${db(users.map(u=>({account_id:u.id})))}`;
 await db`insert into angel_auth_sessions ${db(users.map((u,i)=>({account_id:u.id,token_sha256:createHash("sha256").update(tokens[i]).digest("hex"),expires_at:new Date(Date.now()+3600000)})))}`;
 const pool=postgres("postgres://postgres:ci_local@127.0.0.1:5432/wallet_ci",{max:5,prepare:false});
 const server=Bun.serve({hostname:"127.0.0.1",port:0,fetch(r,s){if(!s.upgrade(r))return new Response("no")},websocket:{async message(ws,msg){
  try{
   const i=Number(msg),user=await getRailwaySession(tokens[i],pool);
   assert.equal(user?.id,users[i].id);
   const result=await arena(user!,{action:"lobby",game:i%6},pool) as any;
   assert(result.authenticated&&Array.isArray(result.counts));ws.send("ok");
  }catch{ws.send("error")}
 }}});
 try{
 for(const size of [100,300,500]){
   const sockets=Array.from({length:size},()=>new WebSocket("ws://127.0.0.1:"+server.port));
   await Promise.all(sockets.map(ws=>new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})));
   const times:number[]=[];
   for(let j=0;j<3;j++)await Promise.all(sockets.map((ws,i)=>new Promise<void>((resolve,reject)=>{
     const start=performance.now(),timer=setTimeout(()=>reject(Error("timeout")),15000);
     ws.onmessage=e=>{clearTimeout(timer);if(e.data!=="ok")return reject(Error("lobby"));times.push(performance.now()-start);resolve()};ws.send(String(i));
   })));
   assert(sockets.every(s=>s.readyState===1));sockets.forEach(s=>s.close());times.sort((a,b)=>a-b);
   console.log("PASS BATCH",size,times.length,"p95ms",Math.ceil(times[Math.ceil(.95*times.length)-1]),"maxms",Math.ceil(times.at(-1)!));
 }
 const started=performance.now();let batches=0;
 const initial=process.memoryUsage().rss;
 do{
 const startGames=performance.now();
 const rooms=await Promise.all(Array.from({length:100},async(_,k)=>{
   const seats=users.slice(k*5,k*5+5);
   const send=(i:number,action:string,body:any={})=>arena(seats[i],{action,game:0,...body},pool) as Promise<any>;
   const room=await send(0,"create",{title:"QA "+k,n:k%2?2:3});
   for(let i=1;i<5;i++)await send(i,"join",{id:room.id});
   await Promise.all(seats.map((_,i)=>send(i,"ready",{id:room.id})));
   return room.id
 }));
 console.log("PASS 500 seated",Math.round(performance.now()-startGames));
 const complete=await Promise.all(rooms.map(async id=>{
   for(let i=0;i<150;i++){
     const phase=await pool.begin(async tx=>{
       await tx`update arena_web_tables set state=jsonb_set(state,'{deadline}','1') where id=${id}`;
       await advanceRoom(tx,id);
       const [row]=await tx`select state from arena_web_tables where id=${id}`;
       const t=row.state as any;
       assert.equal(t.players.length,5);
       if(!i)assert.equal(t.phase,"play");
       return t.phase
     });
     if(phase==="end")return i
   }
   throw Error("timeout in table")
 }));
 const [total]=await db`select count(*)::int n,count(distinct turn)::int games from arena_scores where member in ${db(users.map(x=>x.id))}`;
 batches++;
 assert.equal(total.n,500*batches);assert.equal(total.games,100*batches);
 await db`delete from arena_web_tables where id in ${db(rooms)}`;
 console.log("PASS TABLES",total.games,total.n,"maxTicks",Math.max(...complete),"elapsedMs",Math.round(performance.now()-startGames));
 }while(performance.now()-started<180000);
 console.log("PASS SOAK",batches,"batches",Math.round(performance.now()-started),"ms",initial,process.memoryUsage().rss);
 }finally{server.stop(true);await pool.end()}

}finally{await db.end()}



