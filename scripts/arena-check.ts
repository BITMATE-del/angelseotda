import postgres from 'postgres';
import {randomBytes} from "node:crypto";
import {securityAction,otpValue,webLogin,getRailwaySession,revokeRailwaySession} from "../src/lib/railway/session.server";
import {getOwnRailwayWallet} from "../src/lib/railway/wallet.server";
import {arena,advanceRoom} from "../src/lib/railway/arena.server";
import {creditConfirmedDeposit,creditTronGridRequest} from "../src/lib/railway/funding.server";
import {confirmedUsdtTransfer,TRON_USDT,usdtMicro,expectedPoints} from "../src/lib/railway/trongrid.server";
import {doriBestMake} from "../src/lib/game/dori/doriRules";
if(process.env.RAILWAY_ENVIRONMENT_NAME!=="staging"||process.env.BACKEND_MODE!=="railway_postgres_staging"||!process.env.DATABASE_URL||process.env.ANGEL_AUTH_PREVIEW_ENABLED!=="true")throw Error("DISABLED");
const sql=postgres(process.env.DATABASE_URL,{max:1,prepare:false,connect_timeout:10});
const done=new Error("rollback");
let stage="connect";
function check(value){if(!value)throw Error("ASSERT")}
try{
 await sql.begin(async tx=>{
   const db=new Proxy(tx,{get(o,k){return k==="begin"?fn=>fn(tx):o[k]}});
   const request=new Request("https://localhost/");
   async function due(id){
     await tx`update arena_web_tables set state=jsonb_set(state,'{deadline}','1') where id=${id}`;
     await advanceRoom(tx,id);
   }
   const walletShape=await tx`select column_name,data_type,numeric_scale from information_schema.columns where table_schema='public' and table_name='angel_wallets' and column_name in ('balance','locked_balance')`;
   check(walletShape.length===2);
   console.log("ARENA_POINT_UNITS",JSON.stringify(walletShape));
   const members=[];
   for(let i=0;i<2;i++){
     const login="qa"+randomBytes(6).toString("hex"),password=randomBytes(16).toString("hex");
     stage="signup";
     await webLogin(request,{login,password,action:"signup",adult:false,terms:"preview-20261219"},db).then(()=>{throw Error("AGE")},e=>check(e.message==="INPUT"));
     await webLogin(request,{login,password,action:"signup",adult:true},db).then(()=>{throw Error("TERMS")},e=>check(e.message==="INPUT"));
     const first=await webLogin(request,{login,password,action:"signup",adult:true,terms:"preview-20261219"},db);
     stage="logout";
     await revokeRailwaySession(first.token,db);
     check(!await getRailwaySession(first.token,db));
     stage="login";
     const next=await webLogin(request,{login,password,action:"login"},db);
     check(next.account.id===first.account.id);
     await webLogin(request,{login,password,action:"signup",adult:true,terms:"preview-20261219"},db).then(()=>{throw Error("DUPLICATE")},e=>check(e.message==="TAKEN"));
     await webLogin(request,{login,password:password+"X",action:"login"},db).then(()=>{throw Error("PASSWORD")},e=>check(e.message==="DENIED"));
     members.push(next.account);
     stage="wallet";
     check(Number((await getOwnRailwayWallet(first.account.id,db)).balance)===0);
   }
   const [a,b]=members;
   stage="operator";
   const [operator]=await tx`select a.id from public.angel_accounts a join public.arena_operators o on o.account_id=a.id where a.web_login='admin' and a.status='ACTIVE'`;
   check(operator);
   const snapshot=await arena({id:operator.id,nickname:"admin"},{action:"overview"},db);
   check(snapshot.summary.web>=3);
   await arena(a,{action:"overview"},db).then(()=>{throw Error("ADMIN")},e=>check(e.message==="FORBIDDEN"));
   await tx`insert into public.arena_operators(account_id,role) values(${a.id},'moderator')`;
   check((await arena(a,{action:"overview"},db)).summary.web>=2);
   stage="social";
   await arena(a,{action:"lobby",game:0},db);
   await arena(a,{action:"profile",alias:a.nickname,portrait:"♥"},db);
   await arena(a,{action:"link",other:b.id,kind:"friend"},db);
   check((await arena(b,{action:"people"},db)).rows.some(x=>x.id===a.id));
   await arena(b,{action:"link",other:a.id,kind:"friend"},db);
   await arena(a,{action:"ticket",kind:"문의",body:"QA"},db);
   await arena(a,{action:"ticket",kind:"문의",body:"QA"},db).then(()=>{throw Error("DUPLICATE_TICKET")},e=>check(e.message==="RATE"));
   await arena(a,{action:"manage",key:"moderator",other:b.id,value:"1"},db).then(()=>{throw Error("ROLE")},e=>check(e.message==="FORBIDDEN"));
   const staff=await arena(a,{action:"staff"},db);
   check(staff.members.length&&staff.tickets.length);
   await arena(a,{action:"manage",key:"reply",other:staff.tickets.find(x=>x.member===a.id).id,value:"QA"},db);
   await arena(b,{action:"staff"},db).then(()=>{throw Error("ADMIN")},e=>check(e.message==="FORBIDDEN"));
   await tx`delete from arena_options where key in ('pause0','pause1','pause2','emergency')`;
   const caseId=staff.tickets.find(x=>x.member===a.id).id;
   check((await arena(a,{action:"history"},db)).issues.some(x=>x.id===caseId&&x.answer==="QA"));
   await arena(a,{action:"manage",key:"reply",other:caseId,value:"QA2"},db).then(()=>{throw Error("DOUBLE_REPLY")},e=>check(e.message==="STALE"));
   await arena(a,{action:"manage",key:"quiet",other:b.id,value:"1"},db);
   await arena(a,{action:"manage",key:"quiet",other:b.id,value:"0"},db);
   const [audit]=await tx`select detail from arena_events where actor=${a.id} and action='quiet' order by id desc limit 1`;
   check(audit.detail===b.id+' {"from":"1","to":"0"}');
   console.log("CONSENT_TICKET_ROLE_AUDIT_OK");
   stage="funding";
   const dummyHash=randomBytes(32).toString("hex");
   const deposit={accountId:a.id,txHash:dummyHash,amountUsdt:"10.000000",points:10000,confirmed:true};
   check((await creditConfirmedDeposit(db,deposit)).credited);
   check((await creditConfirmedDeposit(db,deposit)).duplicate);
   check((await arena(a,{action:"fundingStatus"},db)).available===10000);
   const withdrawal=await arena(a,{action:"fundingWithdrawal",points:4000},db);
   check((await arena(a,{action:"fundingStatus"},db)).available===6000);
   await arena(b,{action:"fundingWithdrawalReview",withdrawalId:withdrawal.id,decision:"approve"},db)
     .then(()=>{throw Error("FORBIDDEN_FUNDING")},e=>check(e.message==="FORBIDDEN"));
   check((await arena({id:operator.id,nickname:"admin"},{action:"fundingWithdrawalsQueue"},db)).rows.some(x=>x.id===withdrawal.id));
   const approved=await arena({id:operator.id,nickname:"admin"},{action:"fundingWithdrawalReview",withdrawalId:withdrawal.id,decision:"approve"},db);
   check(approved.status==="approved");
   check((await arena(a,{action:"fundingStatus"},db)).balance===6000);
   const second=await arena(a,{action:"fundingWithdrawal",points:3000},db);
   check((await arena({id:operator.id,nickname:"admin"},{action:"fundingWithdrawalReview",withdrawalId:second.id,decision:"reject"},db)).status==="rejected");
   check((await arena(a,{action:"fundingStatus"},db)).available===6000);
   check((await arena(a,{action:"fundingStatus"},db)).withdrawals.length===2);
   console.log("FUNDING_LEDGER_APPROVAL_ROLLBACK_OK");
   stage="trongrid";
   const oldKey=process.env.TRONGRID_API_KEY,oldRate=process.env.TRONGRID_POINTS_PER_USDT;
   process.env.TRONGRID_API_KEY="qa-test-only";
   process.env.TRONGRID_POINTS_PER_USDT="1000";
   try{
     const sampleAddress="TJmmqjb1DK9TTZbQXzRQ2AuA94z4gKAPFh";
     const owner={id:operator.id,nickname:"admin"};
     check((await arena(owner,{action:"fundingAssignAddress",memberId:a.id,address:sampleAddress},db)).address===sampleAddress);
     await arena(b,{action:"fundingAssignAddress",memberId:b.id,address:"TEST"},db)
       .then(()=>{throw Error("FUNDING_ADMIN")},e=>check(e.message==="FORBIDDEN"));
     const req=await arena(a,{action:"fundingDepositRequest",amountUsdt:"12.500000"},db);
     const [pending]=await tx`select * from arena_funding_deposit_requests where id=${req.id}`;
     check(Number(pending.expected_points)===12500 && pending.status==="pending");
     const timestamp=new Date(pending.created_at).getTime()+1000;
     const hash2=randomBytes(32).toString("hex");
     const transfer={transaction_id:hash2,type:"Transfer",token_info:{address:TRON_USDT,decimals:6},
       to:sampleAddress,block_timestamp:timestamp,value:"12500000"};
     check(confirmedUsdtTransfer(transfer,sampleAddress,usdtMicro("12.5"),new Date(pending.created_at).getTime()));
     check(!confirmedUsdtTransfer({...transfer,type:"Approval"},sampleAddress,usdtMicro("12.5"),0));
     check(!confirmedUsdtTransfer({...transfer,token_info:{address:"WRONG",decimals:6}},sampleAddress,usdtMicro("12.5"),0));
     check(expectedPoints(usdtMicro("12.5"))===12500);
     const info={requestId:req.id,accountId:a.id,txHash:hash2,amountUsdt:"12.500000",points:12500,blockTimestamp:timestamp};
     check((await creditTronGridRequest(db,info)).credited);
     check((await creditTronGridRequest(db,info)).duplicate);
     const after=await arena(a,{action:"fundingStatus"},db);
     check(after.balance===18500&&after.depositRequests.some(x=>x.id===req.id&&x.status==="confirmed"));
     const cancelled=await arena(a,{action:"fundingDepositRequest",amountUsdt:"2.000000"},db);
     check((await arena(a,{action:"fundingDepositCancel",requestId:cancelled.id},db)).status==="cancelled");
     console.log("TRONGRID_CONFIRMED_IDEMPOTENT_ROLLBACK_OK");
   }finally{
     if(oldKey===undefined)delete process.env.TRONGRID_API_KEY;else process.env.TRONGRID_API_KEY=oldKey;
     if(oldRate===undefined)delete process.env.TRONGRID_POINTS_PER_USDT;else process.env.TRONGRID_POINTS_PER_USDT=oldRate;
   }

   for(const member of members){
     check((await arena(member,{action:"freeCredits",game:0},db)).claimed);
     check(!(await arena(member,{action:"freeCredits",game:0},db)).claimed);
   }
   for(const points of [false,true])for(const [game,n] of [[0,2],[0,3],[1,5],[2,4]]){
     let id,turn;
     async function run(u,action,extra={}){
       stage=(points?"points_":"practice_")+game+"_"+n+"_"+action;
       const r=await arena(u,{action,game,id,turn,n,title:"QA",points,acceptLimit:game===0?11000:game===1?100000:1000,...extra},db);
       if(r.turn)turn=r.turn;
       return r;
     }
     id=(await run(a,"create")).id;
     check((await run(b,"list")).rooms.some(r=>r.id===id));
     await run(b,"join");
     await run(a,"start").then(()=>{throw Error("READY")},e=>check(e.message==="STALE"));
     if(points)await run(b,"ready",{acceptLimit:0}).then(()=>{throw Error("LIMIT")},e=>check(e.message==="STALE"));
     await run(b,"ready");
     if(!points&&game===0&&n===2){
       await run(a,"say",{body:"hello"});check((await run(b,"list")).messages.length===1);
       await arena(b,{action:"link",other:a.id,kind:"block"},db);
       check((await run(b,"list")).messages.length===0);
       await arena(b,{action:"link",other:a.id,kind:"friend"},db).then(()=>{throw Error("BLOCK")},e=>check(e.message==="FORBIDDEN"));
     }
     check((await run(a,"ready")).deadline>Date.now());
     await due(id);
     let r=(await run(a,"list")).rooms.find(x=>x.id===id);turn=r.turn;
     check(r.phase==="play");
     await arena(a,{action:"manage",key:"close",other:id},db).then(()=>{throw Error("ACTIVE_CLOSE")},e=>check(e.message==="STALE"));
     check((await run(a,"list")).credits.held===(points?r.limit:0));
     if(game<=1){
       for(let i=0;r.phase==="play"&&i<80;i++){
         if(r.flow.stage==="gusa"){
           await due(id);r=(await run(a,"list")).rooms.find(x=>x.id===id);turn=r.turn;continue;
         }
         if(r.flow.turnSeat)r=await run(r.flow.turnSeat===1?a:b,"bet",{move:"check"});
         else{
           const stage=r.flow.stage;
           for(const u of [a,b]){
             const v=(await run(u,"list")).rooms.find(x=>x.id===id);
             check(!v.players.find(x=>!x.me).hand.length);
             r=await run(u,"pick",{pick:game===1?doriBestMake(v.players.find(x=>x.me).hand).combo?.selected??[]:v.players.find(x=>x.me).hand.slice(0,stage==="open"?1:2)});
           }
         }
       }
     }else for(let j=0;j<(game===2?3:1);j++){
       for(const u of [a,b]){
         const current=(await run(u,"list")).rooms.find(x=>x.id===id);
         const mine=current.players.find(x=>x.me).hand;
         check(mine.length===n&&current.players.find(x=>!x.me).hand.length===0);
         const pick=game===1?doriBestMake(mine).combo?.selected??[]:mine.slice(0,2);
         r=await run(u,"pick",{pick});
         if(u===a)await run(u,"pick",{pick}).then(()=>{throw Error("DOUBLE")},e=>check(e.message==="STALE"));
       }
     }
     check(r.phase==="end"&&r.players.some(x=>x.won)&&r.players.every(x=>x.label));
     stage="play_settle";
     await run(a,"bet",{move:"check"}).then(()=>{throw Error("REPLAY")},e=>check(e.message==="STALE"));
     await advanceRoom(tx,id);
     check((await run(b,"list")).rooms.find(x=>x.id===id).phase==="end");
     const logs=await tx`select * from arena_play_log where turn=${r.turn}`;
     check(logs.length===(points?2:0));
     if(points){
       check(logs.reduce((s,x)=>s+Number(x.spent),0)===r.trial.pot*1000);
       check(logs.reduce((s,x)=>s+Number(x.received),0)===r.trial.net*1000);
       check(logs.reduce((s,x)=>s+Number(x.fee),0)===r.trial.fee*1000);
       for(const member of members){
         const credits=(await run(member,"list")).credits;
         check(!credits.held&&credits.balance===Number(logs.find(x=>x.member===member.id).remaining)/1000);
         check(Number((await getOwnRailwayWallet(member.id,db)).balance)===0);
       }
     }
     await due(id);
     check((await run(a,"list")).rooms.find(x=>x.id===id).phase==="wait");
     check((await run(a,"leave")).players[0].name===b.nickname);
     await run(b,"leave");
   }
   console.log("PLAY_CREDITS_SETTLED_ALL_GAMES");
   stage="history";
   check((await arena(a,{action:"history"},db)).matches.length===8);
   check((await arena(b,{action:"rank",period:"month",game:-1},db)).rows.length>0);
   stage="extra";
   check((await arena(a,{action:"history"},db)).active===1);
   check((await arena(a,{action:"signals"},db)).calls>=0);
   const temp=await arena(a,{action:"create",title:"idle",game:1},db);
   await arena(b,{action:"join",game:1,id:temp.id},db);
   await arena(b,{action:"away",game:1,id:temp.id},db);

   await tx`update arena_people set seen=now()-interval '3 minutes' where id=${b.id}`;
   check((await arena(a,{action:"idle",game:1,id:temp.id,other:b.id},db)).players.length===1);
   await arena(a,{action:"leave",game:1,id:temp.id},db);
   stage="locked";
   const room=await arena(a,{action:"create",title:"QA",game:0,n:2,privateRoom:true,password:"QA123"},db);
   check(!(await arena(b,{action:"list",game:0},db)).rooms.some(r=>r.id===room.id));
   await arena(b,{action:"join",game:0,id:room.id,password:"wrong"},db).then(()=>{throw Error("LOCK")},e=>check(e.message==="PASSWORD"));
   await arena(b,{action:"join",game:0,id:room.id,password:"QA123"},db);
   await arena(b,{action:"ready",game:0,id:room.id},db);
   await arena(a,{action:"ready",game:0,id:room.id,turn:room.turn},db);
   await due(room.id);
   const started=(await arena(a,{action:"list",game:0},db)).rooms.find(x=>x.id===room.id);
   stage="isolated restore";
   // These rows belong only to this uncommitted rehearsal. No member rows enter the snapshot.
   await tx`create temporary table restore_qa (like public.arena_web_tables including constraints) on commit drop`;
   const [dump]=await tx`select row_to_json(t)::text as payload from public.arena_web_tables t where id=${room.id}`;
   await tx`insert into restore_qa select * from json_populate_record(null::public.arena_web_tables,${dump.payload}::text::json)`;
   const [restored]=await tx`select q.state,q.id from restore_qa q join public.arena_web_tables a on a.id=q.id
     where a.state=q.state and a.game=q.game and a.touched=q.touched`;
   check(restored.id===room.id&&restored.state.turn===started.turn);
   await tx`delete from public.arena_web_tables where id=${room.id}`;
   await tx`insert into public.arena_web_tables select * from restore_qa`;
   console.log("ISOLATED_GAME_DB_RESTORE_OK");
   stage="resume after restore";
   await tx`update arena_web_tables set state=jsonb_set(state,'{deadline}','1') where id=${room.id}`;
   await advanceRoom(tx,room.id);
   const checked=(await arena(b,{action:"list",game:0},db)).rooms.find(x=>x.id===room.id);
   check(checked.phase==="play"&&checked.flow.turnSeat===2&&checked.players[0].last==="체크");
   const raised=await arena(b,{action:"bet",game:0,id:room.id,turn:checked.turn,move:"ping"},db);
   await tx`update arena_web_tables set state=jsonb_set(state,'{deadline}','1') where id=${room.id}`;
   await arena(a,{action:"leave",game:0,id:room.id},db);
   await advanceRoom(tx,room.id);
   const folded=(await arena(b,{action:"list",game:0},db)).rooms.find(x=>x.id===room.id);
   check(folded.phase==="end"&&folded.players[0].folded&&folded.players[1].won);
   check(folded.players[1].credit===11901&&folded.players[1].payout===2901&&folded.trial.fee===99);
   check(folded.players[0].hand.length===0&&folded.trial.pot===3000);
   for(const u of members)check(Number((await getOwnRailwayWallet(u.id,db)).balance)===0);
   stage="safety checks";
   const ownerQA={id:operator.id,nickname:"admin"};
   await arena(ownerQA,{action:"manage",key:"emergency",value:"1"},db);
   await arena(b,{action:"create",game:2,title:"QA"},db).then(()=>{throw Error("PAUSE")},e=>check(e.message==="MAINTENANCE"));
   await arena(ownerQA,{action:"scheduleNotice",notice:"QA",starts:"2099-01-01T00:00:00Z"},db);
   check(!(await arena(b,{action:"lobby"},db)).options.notice);
   await arena(ownerQA,{action:"scheduleNotice",notice:"QA",starts:""},db);
   check((await arena(b,{action:"lobby"},db)).options.notice==="QA");
   check((await arena(a,{action:"staff",audit:"quiet"},db)).logs.every(x=>x.action==="quiet"));
   check((await arena(a,{action:"staff"},db)).members.every(x=>x.web_login===undefined));
   stage="auth scenarios";
   const login="qa"+randomBytes(6).toString("hex"),password=randomBytes(16).toString("hex");
   const first=await webLogin(request,{login,password,action:"signup",adult:true,terms:"preview-20261219"},db);
   for(let i=0;i<5;i++)await webLogin(request,{login,password:password+"-",action:"login"},db)
     .then(()=>{throw Error("BAD")},e=>check(e.message==="DENIED"));
   check((await tx`select id from arena_events where actor=${first.account.id} and action='login_alert'`).length===1);
   const again=await webLogin(request,{login,password,action:"login"},db);
   check(!await getRailwaySession(first.token,db));
   const req=(token:string)=>new Request("https://localhost/",{headers:{cookie:"__Host-angel_session="+token}});
   const recovery=await securityAction(req(again.token),{action:"recoveryCode",current:password},db);
   const next=randomBytes(16).toString("hex");
   await securityAction(request,{action:"recover",login,next,code:recovery.code},db);
   check(!await getRailwaySession(again.token,db));
   await securityAction(request,{action:"recover",login,next,code:recovery.code},db).then(()=>{throw Error("REUSE")},e=>check(e.message==="DENIED"));
   const fresh=await webLogin(request,{login,password:next,action:"login"},db);
   const uid=fresh.account.id;
   await tx`insert into arena_operators(account_id,role) values(${uid},'moderator')`;
   stage="otp";
   check(otpValue(Buffer.from("12345678901234567890").toString("hex"),1)==="287082");
   await securityAction(req(fresh.token),{action:"otpStart",current:next},db);
   const [seed]=await tx`select enrolling from arena_security where member=${uid}`;
   const otp=otpValue(seed.enrolling,Math.floor(Date.now()/30000));
   const backup=await securityAction(req(fresh.token),{action:"otpConfirm",current:next,otp},db);
   await webLogin(request,{login,password:next,action:"login",otp},db).then(()=>{throw Error("REPLAY")},e=>check(e.message==="OTP"));
   const final=await webLogin(request,{login,password:next,action:"login",otp:backup.code},db);
   await tx`delete from arena_operators where account_id=${uid}`;
   stage="closure";
   await securityAction(req(final.token),{action:"closeAccount",current:next,confirm:"회원탈퇴"},db);
   check(!await getRailwaySession(final.token,db));
   check(!(await tx`select id from angel_accounts where web_login=${login}`).length);
   console.log("SECURITY_RECOVERY_OTP_CLOSURE_PAUSE_OK");
   throw done;
 });
}catch(e){
 if(e!==done){console.error("ARENA_CHECK_FAILED",stage,e.code??e.name,e.stack?.split("\n").filter(line=>line.includes("arena-check.ts:")).slice(0,2));process.exitCode=1}
 else console.log("ARENA_CHECK_PASSED_ROLLED_BACK");
}finally{await sql.end()}


