import {doriGrade} from "../game/dori/doriRooms";
import {begin,play,info,visible} from "../game/arenaSeotda";
import {emptySeatNumbers} from "../game/seatOrder";
import {split} from "./referrals.server";
import {lounge} from "./lounge.server";
import {scrypt as derive,randomBytes} from "node:crypto";
import {promisify} from "node:util";
const hash=promisify(derive);
import postgres from "postgres";
import { randomInt,randomUUID } from "node:crypto";
import { low } from "../game/arenaLow";
import { compareHands,evaluateSutda2 } from "../game/sutda2Rules";
import { DORI_DECK,doriShuffle,doriWinners,doriBestMake } from "../game/dori/doriRules";

type Player={pos?:number,ready?:boolean,away?:boolean,draws?:number[],portrait?:string,id:string,name:string,hand:string[],pick:string[]|null,label:string,won:boolean};
type Table={grade?:string,s?:any,dealer?:number,trialVersion?:1|2,trial?:ReturnType<typeof trialFee>,secret?:string,deadline?:number,privateRoom?:boolean,log?:string[],title:string,game:number,n:number,phase:"wait"|"play"|"end",step:number,turn:string,players:Player[],deck:string[]};
type User={id:string,nickname:string};
const seat=(u:User):Player=>({id:u.id,name:u.nickname,portrait:(u as any).portrait??"♠",hand:[],pick:null,label:"",won:false});
const limits=[5,4,5];
// Preserve occupied legacy seats until the hand ends, then move seat 6 into a vacancy.
function capacity(t:Table){
 const limit=limits[t.game]!;
 if(t.phase==="wait"&&t.players.length<=limit){
   for(const p of t.players)if(!p.pos||p.pos>limit)
     p.pos=emptySeatNumbers(t.players.map(x=>x.pos!),limit)[0]!;
 }
 return Math.max(limit,...t.players.map(x=>x.pos??0));
}
function check(value:unknown):asserts value{
 if(!value)throw Error("STALE");
}
// Isolated staging model. Never reads or writes a wallet.
export function trialFee(seats:number,winners:number,version:1|2=2,stake=1000){
 const pot=seats*stake;
 const fee=winners===1&&seats>=2?(version===1?Math.min(60,Math.floor(pot/100)):Math.floor(pot*33/1000)):0;
 return {version,pot,fee,net:pot-fee};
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
 t.trial=trialFee(ps.length,ps.filter(p=>p.won).length,t.trialVersion??1);
 t.phase="end";t.deck=[];t.deadline=0;
}
export function update(t:Table,u:User,b:any){
 const max=capacity(t);
 for(const x of t.players) x.pos??=emptySeatNumbers(t.players.map(y=>y.pos!),max)[0];
 const p=t.players.find(x=>x.id===u.id);
 const vacant=emptySeatNumbers(t.players.map(y=>y.pos!),max);
 if(b.action==="seat"){
   check(p&&t.phase==="wait"&&vacant.includes(b.pos));p.pos=b.pos;p.ready=false;return;
 }
 if(b.action==="join"){
   if(!p){check(t.phase==="wait"&&t.players.length<limits[t.game]!);const pos=b.pos??vacant[0];check(vacant.includes(pos));t.players.push({...seat(u),pos})}
   return;
 }
 check(p);
 if(b.action==="idle"){
   const target=t.players.find(x=>x.id===b.other);
   check(target&&target!==p&&t.phase==="wait");
   t.players=t.players.filter(x=>x!==target);
   return;
 }
 if(b.action==="leave"){
   t.players=t.players.filter(x=>x!==p);
   if(t.phase!=="wait")reset(t);
   return;
 }
 if(b.action==="ready"||b.action==="away"){
   check(t.phase==="wait");
   if(b.action==="ready"){p.ready=!p.ready;p.away=false}
   else {p.away=!p.away;p.ready=false}
   return;
 }
 if(b.action==="transfer"){
   check(t.phase==="wait"&&t.players[0]===p);
   const next=t.players.find(x=>x.id===b.other);
   check(next&&next!==p);t.players=[next,...t.players.filter(x=>x!==next)];return;
 }
 check(b.turn===t.turn);
 if(b.action==="reset"){check(t.players[0]===p&&t.phase==="end");reset(t);return}
 if(b.action==="start"){
   check(t.players[0]===p&&t.players.length>=2&&t.players.length<=limits[t.game]!&&t.phase==="wait");
   if(t.players.some((x,i)=>x.away||i>0&&!x.ready))throw Error("NOT_READY");
   t.log=["게임 시작 · "+t.players.length+"인"];t.deadline=Date.now()+60000;
   if(t.game<=1){t.trialVersion=2;begin(t as any,shuffle());return}
   t.deck=doriShuffle(t.game===2?Array.from({length:52},(_,i)=>String(i)):DORI_DECK,()=>randomInt(2**32)/2**32);
   for(const x of t.players)x.hand=t.deck.splice(0,t.n);
   t.trialVersion=2;t.phase="play";t.turn=randomUUID();
   return;
 }
 if(t.s){play(t as any,u.id,b,shuffle);return}
 check(b.action==="pick"&&t.phase==="play"&&p.pick===null);
 const ids=b.pick;
 check(Array.isArray(ids)&&ids.length<=4&&new Set(ids).size===ids.length&&ids.every(id=>p.hand.includes(id)));
 if(t.game===0)check(ids.length===2);
 if(t.game===1){
   const best=doriBestMake(p.hand);
   check(best.made?ids.length===3&&best.combos.some(c=>c.selected.every(id=>ids.includes(id))):ids.length===0);
 }
 p.pick=ids;
 (t.log??=[]).push(p.name+(t.game===2?" · "+ids.length+"장 교환":" · 패 확정"));
 if(t.players.some(x=>x.pick===null))return;
 if(t.game===2){
   const needed=t.players.reduce((n,x)=>n+x.pick!.length,0);
   if(needed>t.deck.length){
     // Recycle only prior streets' discards, never a card still held or just selected.
     const live=new Set([...t.deck,...t.players.flatMap(x=>x.hand)]);
     const prior=Array.from({length:52},(_,i)=>String(i)).filter(c=>!live.has(c));
     t.deck.unshift(...doriShuffle(prior,()=>randomInt(2**32)/2**32));
   }
   check(t.deck.length>=needed);
   for(const x of t.players){
     (x.draws??=[]).push(x.pick!.length);x.hand=x.hand.map(c=>x.pick!.includes(c)?t.deck.pop()!:c);x.pick=null;
   }
   t.step++;t.deadline=Date.now()+60000;
 }
 t.turn=randomUUID();
 if(t.game!==2||t.step===3)finish(t);
}
function shuffle(){return doriShuffle(DORI_DECK,()=>randomInt(2**32)/2**32)}
function reset(t:Table){
 delete t.s;
 t.turn=randomUUID();delete t.trialVersion;delete t.trial;t.phase="wait";t.step=0;t.deck=[];
 t.deadline=0;t.log=[];t.players=t.players.map(p=>({...seat({id:p.id,nickname:p.name}),portrait:p.portrait,pos:p.pos}));
}
export function view(id:string,t:Table,u:User){
 const mine=t.players.some(x=>x.id===u.id);
 const reveal=t.phase==="end"&&(mine||!t.secret&&!t.privateRoom);
 return {grade:t.grade,flow:t.s?info(t as any,u.id):undefined,trial:reveal?t.trial:undefined,locked:!!t.secret,privateRoom:!!t.privateRoom,deadline:t.deadline,log:reveal?t.log:[],id,title:t.title,game:t.game,n:t.n,phase:t.phase,step:t.step,turn:t.turn,mine,
   max:capacity(t),players:t.players.map((p,i)=>({pos:p.pos??i+1,id:mine?p.id:undefined,portrait:p.portrait,ready:p.ready,away:p.away,draws:p.draws,selected:reveal?p.pick:null,name:p.name,me:p.id===u.id,done:p.pick!==null,
    label:reveal?p.label:"",won:reveal&&p.won,hand:(mine&&p.id===u.id)||reveal?p.hand:[],...(t.s?visible(t as any,p as any,u.id,reveal):{})}))};
}
let pool:ReturnType<typeof postgres>|undefined;
function database(){
 if(process.env['BACKEND_MODE']!=="railway_postgres_staging"||process.env['RAILWAY_ENVIRONMENT_NAME']!=="staging"||!process.env['DATABASE_URL'])throw Error("DISABLED");
 return pool??=postgres(process.env['DATABASE_URL'],{max:5,prepare:false,connect_timeout:8});
}
export async function arena(u:User,b:any,sql=database()){
 const extra=await lounge(sql,u,b);
 if(extra)return extra;
 if(b.action==="overview"){
   const [op]=await sql`select account_id from public.arena_operators where account_id=${u.id}`;
   if(!op)throw Error("FORBIDDEN");
   const [summary]=await sql`select count(*)::int as total,count(web_login)::int as web from public.angel_accounts`;
   const tables=await sql`select id,game,state->'players' as seated,state->>'title' as title,state->>'phase' as phase,jsonb_array_length(state->'players') as seats from public.arena_web_tables where touched>now()-interval '2 hours' order by touched desc limit 100`;
   return {summary,tables:tables.map(({seated,...row})=>({...row,names:seated.map((p:Player)=>p.name)}))};
 }
 const game=b.game;
 check([0,1,2].includes(game));
 if(b.action==="list"){
   const invited=typeof b.invite==="string"&&/^[0-9a-f-]{36}$/.test(b.invite)?b.invite:"";
   const rows=await sql`select id,state from public.arena_web_tables where game=${game} and touched>now()-interval '2 hours'
     and (coalesce(state->>'privateRoom','false')<>'true' or id::text=${invited} or state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb)
     order by (state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb) desc,(id::text=${invited}) desc,touched desc limit 60`;
   const rooms=rows.map(r=>view(r['id'],r['state'],u));
   const mine=rooms.find(r=>r.mine);
   if(mine){
     const seats=await sql`select id,seen>now()-interval '120 seconds' as present from arena_people
       where id::text in (select jsonb_array_elements_text(${JSON.stringify(mine.players.map(x=>x.id))}::text::jsonb))`;
     for(const x of mine.players)(x as any).idle=!seats.some(a=>a['id']===x.id&&a['present']);
   }
   const messages=mine?(await sql`select m.id,m.body,m.at,coalesce(p.alias,a.nickname) as name,m.actor
    from arena_messages m join angel_accounts a on a.id=m.actor left join arena_people p on p.id=m.actor
    where m.room=${mine.id} and not exists(select 1 from arena_links where kind='block' and ((a=${u.id} and b=m.actor) or (b=${u.id} and a=m.actor)))
    order by m.id desc limit 40`).reverse():[];
   return {rooms,messages,now:Date.now()};
 }
 if(["start","join","create"].includes(b.action)){
   const [paused]=await sql`select value from arena_options where key=${"pause"+game}`;
   if(paused?.['value']==="1")throw Error("MAINTENANCE");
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
     const t:Table={game,title:b.title.trim(),n:game===0?(b.n===2?2:3):game===1?5:4,phase:"wait",step:0,turn:randomUUID(),deck:[],players:[{...seat(u),pos:1}]};
     if(game===1)t.grade=doriGrade(b.grade)?.id??"beginner";
     t.privateRoom=b.privateRoom===true;
     if(b.password){check(typeof b.password==="string"&&b.password.length>=4&&b.password.length<=32);
       const salt=randomBytes(16).toString("hex");t.secret=salt+":"+(await hash(b.password,salt,32) as Buffer).toString("hex");
     }
     const [r]=await tx`insert into public.arena_web_tables(game,state) values(${game},${JSON.stringify(t)}::text::jsonb) returning id`;
     return view(r!['id'],t,u);
   }
   check(typeof b.id==="string"&&/^[a-f0-9-]{36}$/.test(b.id));
   const [row]=await tx`select state from public.arena_web_tables where id=${b.id} and game=${game} for update`;
   check(row);
   const t:Table=row['state'];
   if(b.action==="join"&&t.secret&&!t.players.some(p=>p.id===u.id)){
     const [salt,digest]=t.secret.split(":");
     if(typeof b.password!=="string"||b.password.length>32||(await hash(b.password,salt!,32) as Buffer).toString("hex")!==digest)throw Error("PASSWORD");
   }
   if(b.action==="idle"){
     const [online]=await tx`select id from arena_people where id=${b.other} and seen>now()-interval '120 seconds'`;
     check(!online&&t.players.some(x=>x.id===u.id)&&(t.players[0]?.id===u.id||t.players[0]?.id===b.other));
   }
   const was=t.phase;
   if(b.action==="tick"&&!t.s){
     check(t.phase==="play"&&t.deadline&&Date.now()>=t.deadline&&b.turn===t.turn&&t.players.some(p=>p.id===u.id));
     const turn=t.turn;
     for(const x of t.players.filter(x=>!x.pick)){
       const pick=t.game===0?x.hand.slice(0,2):t.game===1?doriBestMake(x.hand).combo?.selected??[]:[];
       update(t,{id:x.id,nickname:x.name},{turn,action:"pick",pick});
       (t.log??=[]).push(x.name+" · 시간 초과");
     }
   }else{
     if(b.action==="pick"&&t.deadline&&Date.now()>=t.deadline)throw Error("STALE");
     update(t,u,b);
   }
   if(was==="play"&&t.phase==="end"){
     await split(tx,t);
     const details={trial:t.trial,log:t.log??[],players:t.players.map(p=>({name:p.name,hand:t.s&&(p.label==="다이"||t.s.foldWin)?[]:p.hand,chosen:t.s&&(p.label==="다이"||t.s.foldWin)?null:p.pick,label:p.label,won:p.won,draws:p.draws??[]}))};
     for(const x of t.players)await tx`insert into arena_scores(turn,member,game,won,label,details)
       values(${t.turn},${x.id},${game},${x.won},${x.label},${JSON.stringify(details)}::text::jsonb) on conflict do nothing`;
   }
   if(b.action==="leave"&&!t.players.length)await tx`delete from arena_messages where room=${b.id}`;
   if(t.players.length)await tx`update public.arena_web_tables set state=${JSON.stringify(t)}::text::jsonb,touched=now() where id=${b.id}`;
   else await tx`delete from public.arena_web_tables where id=${b.id}`;
   return view(b.id,t,u);
 });
}
