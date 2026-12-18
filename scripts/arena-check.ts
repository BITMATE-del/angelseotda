import postgres from 'postgres';
import {randomBytes} from "node:crypto";
import {webLogin,getRailwaySession,revokeRailwaySession} from "../src/lib/railway/session.server";
import {getOwnRailwayWallet} from "../src/lib/railway/wallet.server";
import {arena} from "../src/lib/railway/arena.server";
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
   const members=[];
   for(let i=0;i<2;i++){
     const login="qa"+randomBytes(6).toString("hex"),password=randomBytes(16).toString("hex");
     stage="signup";
     const first=await webLogin(request,{login,password,action:"signup"},db);
     stage="logout";
     await revokeRailwaySession(first.token,db);
     check(!await getRailwaySession(first.token,db));
     stage="login";
     const next=await webLogin(request,{login,password,action:"login"},db);
     check(next.account.id===first.account.id);
     await webLogin(request,{login,password,action:"signup"},db).then(()=>{throw Error("DUPLICATE")},e=>check(e.message==="TAKEN"));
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
   await tx`insert into public.arena_operators(account_id) values(${a.id})`;
   check((await arena(a,{action:"overview"},db)).summary.web>=2);
   for(const [game,n] of [[0,2],[0,3],[1,5],[2,4]]){
     let id,turn;
     async function run(u,action,extra={}){
       stage=game+"_"+n+"_"+action;
       const r=await arena(u,{action,game,id,turn,n,title:"QA",...extra},db);
       if(r.turn)turn=r.turn;
       return r;
     }
     id=(await run(a,"create")).id;
     check((await run(b,"list")).rooms.some(r=>r.id===id));
     await run(b,"join");
     let r=await run(a,"start");
     for(let j=0;j<(game===2?3:1);j++){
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
     await run(a,"reset");
     await run(a,"start");
     check((await run(a,"leave")).players[0].name===b.nickname);
     await run(b,"leave");
   }
   for(const u of members)check(Number((await getOwnRailwayWallet(u.id,db)).balance)===0);
   throw done;
 });
}catch(e){
 if(e!==done){console.error("ARENA_CHECK_FAILED",stage,e.code??e.name);process.exitCode=1}
 else console.log("ARENA_CHECK_PASSED_ROLLED_BACK");
}finally{await sql.end()}
