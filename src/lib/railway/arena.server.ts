import postgres from "postgres";
import { randomInt,randomUUID } from "node:crypto";
import { low } from "../game/arenaLow";
import { compareHands,evaluateSutda2 } from "../game/sutda2Rules";
import { DORI_DECK,doriShuffle,doriWinners,doriBestMake } from "../game/dori/doriRules";

type Player={id:string,name:string,hand:string[],pick:string[]|null,label:string,won:boolean};
type Table={title:string,game:number,n:number,phase:"wait"|"play"|"end",step:number,turn:string,players:Player[],deck:string[]};
type User={id:string,nickname:string};
const seat=(u:User):Player=>({id:u.id,name:u.nickname,hand:[],pick:null,label:"",won:false});
const limits=[6,4,3];
function check(value:unknown):asserts value{
 if(!value)throw Error("STALE");
}
function finish(t:Table){
 const ps=t.players;
 let winners:number[];
 if(t.game===0){
   const hands=ps.map(p=>evaluateSutda2(p.pick!));
   winners=compareHands(hands);
   ps.forEach((p,i)=>p.label=hands[i]!.name);
 }else if(t.game===1){
   const hands=ps.map(p=>{
     const best=doriBestMake(p.hand);
     const combo=best.combos.find(c=>c.selected.every(id=>p.pick!.includes(id)));
     p.label=combo?combo.hand.label+" · "+combo.makeTotal+"짓기":"황";
     return {...(combo?.hand??best.hand),makeTotal:combo?.makeTotal??null};
   });
   winners=doriWinners(hands);
 }else{
   const scores=ps.map(p=>{const v=low(p.hand);p.label=v.label;return v.score});
   winners=ps.flatMap((_,i)=>scores[i]===Math.max(...scores)?[i]:[]);
 }
 ps.forEach((p,i)=>p.won=winners.includes(i));
 t.phase="end";t.deck=[];
}
function update(t:Table,u:User,b:any){
 const p=t.players.find(x=>x.id===u.id);
 if(b.action==="join"){
   if(!p){check(t.phase==="wait"&&t.players.length<limits[t.game]!);t.players.push(seat(u))}
   return;
 }
 check(p);
 if(b.action==="leave"){
   t.players=t.players.filter(x=>x!==p);
   if(t.phase!=="wait")reset(t);
   return;
 }
 check(b.turn===t.turn);
 if(b.action==="reset"){check(t.players[0]===p&&t.phase==="end");reset(t);return}
 if(b.action==="start"){
   check(t.players[0]===p&&t.players.length>=2&&t.phase==="wait");
   t.deck=doriShuffle(t.game===2?Array.from({length:52},(_,i)=>String(i)):DORI_DECK,()=>randomInt(2**32)/2**32);
   for(const x of t.players)x.hand=t.deck.splice(0,t.n);
   t.phase="play";t.turn=randomUUID();
   return;
 }
 check(b.action==="pick"&&t.phase==="play"&&p.pick===null);
 const ids=b.pick;
 check(Array.isArray(ids)&&ids.length<=4&&new Set(ids).size===ids.length&&ids.every(id=>p.hand.includes(id)));
 if(t.game===0)check(ids.length===2);
 if(t.game===1){
   const best=doriBestMake(p.hand);
   check(best.made?ids.length===3&&best.combos.some(c=>c.selected.every(id=>ids.includes(id))):ids.length===0);
 }
 p.pick=ids;
 if(t.players.some(x=>x.pick===null))return;
 if(t.game===2){
   for(const x of t.players){
     x.hand=x.hand.map(c=>x.pick!.includes(c)?t.deck.pop()!:c);x.pick=null;
   }
   t.step++;
 }
 t.turn=randomUUID();
 if(t.game!==2||t.step===3)finish(t);
}
function reset(t:Table){
 t.turn=randomUUID();t.phase="wait";t.step=0;t.deck=[];
 t.players=t.players.map(p=>seat({id:p.id,nickname:p.name}));
}
function view(id:string,t:Table,u:User){
 const mine=t.players.some(x=>x.id===u.id);
 return {id,title:t.title,game:t.game,n:t.n,phase:t.phase,step:t.step,turn:t.turn,mine,
   max:limits[t.game],players:t.players.map(p=>({name:p.name,me:p.id===u.id,done:p.pick!==null,
    label:p.label,won:p.won,hand:mine&&(p.id===u.id||t.phase==="end")?p.hand:[]}))};
}
let pool:ReturnType<typeof postgres>|undefined;
function database(){
 if(process.env['BACKEND_MODE']!=="railway_postgres_staging"||process.env['RAILWAY_ENVIRONMENT_NAME']!=="staging"||!process.env['DATABASE_URL'])throw Error("DISABLED");
 return pool??=postgres(process.env['DATABASE_URL'],{max:5,prepare:false,connect_timeout:8});
}
export async function arena(u:User,b:any,sql=database()){
 if(b.action==="overview"){
   const [op]=await sql`select account_id from public.arena_operators where account_id=${u.id}`;
   if(!op)throw Error("FORBIDDEN");
   const [summary]=await sql`select count(*)::int as total,count(web_login)::int as web from public.angel_accounts`;
   const tables=await sql`select game,state->>'title' as title,state->>'phase' as phase,jsonb_array_length(state->'players') as seats from public.arena_web_tables where touched>now()-interval '2 hours' order by touched desc limit 100`;
   return {summary,tables};
 }
 const game=b.game;
 check([0,1,2].includes(game));
 if(b.action==="list"){
   const rows=await sql`select id,state from public.arena_web_tables where game=${game} and touched>now()-interval '2 hours'
     and (state->>'phase'='wait' or state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb)
     order by (state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb) desc,touched desc limit 60`;
   return {rooms:rows.map(r=>view(r['id'],r['state'],u))};
 }
 return sql.begin(async tx=>{
   const [user]=await tx`select id from public.angel_accounts where id=${u.id} and status='ACTIVE' for update`;
   check(user);
   await tx`delete from public.arena_web_tables where touched<=now()-interval '2 hours'`;
   if(b.action==="create"||b.action==="join"){
     const [other]=await tx`select id from public.arena_web_tables where game=${game} and state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb limit 1`;
     if(other&&other['id']!==b.id)throw Error("SEATED");
   }
   if(b.action==="create"){
     check(typeof b.title==="string"&&b.title.trim().length>0&&b.title.length<=30);
     const t:Table={game,title:b.title.trim(),n:game===0?(b.n===2?2:3):game===1?5:4,phase:"wait",step:0,turn:randomUUID(),deck:[],players:[seat(u)]};
     const [r]=await tx`insert into public.arena_web_tables(game,state) values(${game},${JSON.stringify(t)}::text::jsonb) returning id`;
     return view(r!['id'],t,u);
   }
   check(typeof b.id==="string"&&/^[a-f0-9-]{36}$/.test(b.id));
   const [row]=await tx`select state from public.arena_web_tables where id=${b.id} and game=${game} for update`;
   check(row);
   const t:Table=row['state'];
   update(t,u,b);
   if(t.players.length)await tx`update public.arena_web_tables set state=${JSON.stringify(t)}::text::jsonb,touched=now() where id=${b.id}`;
   else await tx`delete from public.arena_web_tables where id=${b.id}`;
   return view(b.id,t,u);
 });
}
