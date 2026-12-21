import {pointTier,flowerCosts} from "../game/pointTiers";
import * as yut from "../game/yut";
import * as flowers from "../game/flower";
import {doriGrade} from "../game/dori/doriRooms";
import {begin,play,info,visible} from "../game/arenaSeotda";
import {emptySeatNumbers,ROOM_LIMITS as limits} from "../game/seatOrder";
import {split} from "./referrals.server";
import {lounge} from "./lounge.server";
import {startTronGridMonitor} from "./trongrid.server";
import {scrypt as derive,randomBytes} from "node:crypto";
import {promisify} from "node:util";
const hash=promisify(derive);
import postgres from "postgres";
import { randomInt,randomUUID } from "node:crypto";
import { low } from "../game/arenaLow";
import { compareHands,evaluateSutda2 } from "../game/sutda2Rules";
import { DORI_DECK,doriShuffle,doriWinners,doriBestMake } from "../game/dori/doriRules";

type Player={settled?:{spent:number,received:number,after:number},watching?:boolean,left?:boolean,pos?:number,ready?:boolean,away?:boolean,draws?:number[],portrait?:string,id:string,name:string,hand:string[],pick:string[]|null,label:string,won:boolean};
type Table={tier?:number,wagerVersion?:1,yut?:yut.State,flower?:flowers.Round,double?:boolean,points?:boolean,grade?:string,s?:any,dealer?:number,trialVersion?:1|2,trial?:ReturnType<typeof trialFee>,secret?:string,deadline?:number,privateRoom?:boolean,log?:string[],title:string,game:number,n:number,phase:"wait"|"play"|"end",step:number,turn:string,players:Player[],deck:string[]};
type User={id:string,nickname:string};
const seat=(u:User):Player=>({id:u.id,name:u.nickname,portrait:(u as any).portrait??"♠",hand:[],pick:null,label:"",won:false});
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
// Shared fixed-stake calculation. Wallet updates occur only in settleFunding.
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
 t.trial=trialFee(ps.length,ps.filter(p=>p.won).length,t.trialVersion??1,t.tier!=null?pointTier(t.game,t.tier).ante:1000);
 t.phase="end";t.deck=[];t.deadline=0;
}
const readySeats=(t:Table)=>t.players.filter(p=>p.ready&&!p.away&&!p.left);
function schedule(t:Table){
 if(t.phase!=="wait")return;
 if(readySeats(t).length<2||t.players.length>limits[t.game]!)t.deadline=0;
 else if(!t.deadline)t.deadline=Date.now()+4000;
}
export function update(t:Table,u:User,b:any,automatic=false){
 const was=t.phase;
 if(b.action==="ready"&&t.phase==="end"){
   const p=t.players.find(x=>x.id===u.id&&!x.left);
   check(p&&(!b.turn||b.turn===t.turn));p.ready=!p.ready;p.away=false;return;
 }
 if(b.action==="leave"&&t.phase!=="wait"){
   const p=t.players.find(x=>x.id===u.id&&!x.left);check(p);
   if(p.watching)t.players=t.players.filter(x=>x!==p);
   else {p.left=true;p.ready=false}
   if(t.phase==="end"&&t.players.every(x=>x.left))t.players=[];
   else if(t.phase==="end"&&!t.deadline)t.deadline=Date.now()+10000;
   return;
 }
 if(b.action==="start"){
   check(t.phase==="wait"&&t.players.length<=limits[t.game]!);
   if(readySeats(t).length<2)throw Error("NOT_READY");
   for(const x of t.players){x.watching=!x.ready||!!x.away;x.ready=false}
 }
 if(b.action==="reset"){
   check(t.phase==="end"&&b.turn===t.turn);
   const keep=t.players.filter(x=>!x.left);
   t.players=keep;reset(t);
   t.players.forEach((p,i)=>{p.ready=!!keep[i]?.ready;p.away=keep[i]?.away});
   schedule(t);return;
 }
 const all=t.players;
 const activeOnly=was==="play"||b.action==="start";
 if(activeOnly){
   if(!automatic&&b.action!=="start"&&b.action!=="tick")check(all.some(x=>x.id===u.id&&!x.left&&!x.watching));
   t.players=all.filter(p=>!p.watching);
 }
 try{step(t,u,b)}finally{if(activeOnly)t.players=all}
 if(t.phase==="end"&&was!=="end"){
   t.deadline=Date.now()+10000;
   for(const p of t.players)p.ready=false;
 }
 schedule(t);
}
function step(t:Table,u:User,b:any){
 const max=capacity(t);
 for(const x of t.players) x.pos??=emptySeatNumbers(t.players.map(y=>y.pos!),max)[0];
 const p=t.players.find(x=>x.id===u.id)??(b.action==="start"?t.players[0]:undefined);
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

   return;
 }
 if(b.action==="ready"||b.action==="away"){
   check(t.phase==="wait"&&(!b.turn||b.turn===t.turn));
   if(b.action==="ready"){p.ready=!p.ready;p.away=false}
   else {p.away=!p.away;p.ready=false}
   return;
 }
 check(b.turn===t.turn);
 if(b.action==="start"){
   check(t.players.length>=2&&t.phase==="wait");
   t.log=["게임 시작 · "+t.players.length+"인"];t.deadline=Date.now()+20000;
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
   t.step++;t.deadline=Date.now()+20000;
 }
 t.turn=randomUUID();
 if(t.game!==2||t.step===3)finish(t);
}
function shuffle(){return doriShuffle(DORI_DECK,()=>randomInt(2**32)/2**32)}
function reset(t:Table){
 if(t.game===0&&t.s?.originalN===3)t.n=3;
 delete t.s;
 t.turn=randomUUID();delete t.trialVersion;delete t.trial;t.phase="wait";t.step=0;t.deck=[];
 t.deadline=0;t.log=[];t.players=t.players.map(p=>({...seat({id:p.id,nickname:p.name}),portrait:p.portrait,pos:p.pos}));
}
export function view(id:string,t:Table,u:User){
 const mine=t.players.some(x=>x.id===u.id&&!x.left);
 const viewer=mine?u.id:"";
 const reveal=t.phase==="end"&&mine&&t.players.some(p=>p.id===viewer&&!p.watching);
 return {yut:mine?t.yut:undefined,flower:mine&&t.flower?flowers.publicRound(t.flower,t.players.findIndex(p=>p.id===viewer)):undefined,double:t.double,points:t.points,tier:t.tier,wagerVersion:t.tier!=null||t.phase==="play"?t.wagerVersion:undefined,limit:t.game>=3&&!t.points?0:limitUnits(t)/1000,grade:t.grade,flow:mine&&t.s?info(t as any,viewer):undefined,trial:reveal?t.trial:undefined,locked:!!t.secret,privateRoom:!!t.privateRoom,deadline:t.deadline,log:reveal?t.log:[],id,title:t.title,game:t.game,n:t.n,phase:t.phase,step:t.step,turn:t.turn,mine,
   max:capacity(t),players:t.players.map((p,i)=>({settled:reveal&&p.id===viewer?p.settled:undefined,payout:reveal&&p.won&&t.players.filter(x=>x.won).length===1?t.trial?.net:undefined,watching:p.watching,left:p.left,pos:p.pos??i+1,id:mine?p.id:undefined,portrait:p.portrait,ready:p.ready,away:p.away,draws:p.draws,selected:reveal?p.pick:null,name:p.name,me:p.id===viewer,done:p.pick!==null,
    label:reveal?p.label:"",won:reveal&&p.won,hand:(mine&&p.id===u.id)||reveal?p.hand:[],...(mine&&t.s&&!p.watching?visible(t as any,p as any,viewer,reveal):{})}))};
}
let pool:ReturnType<typeof postgres>|undefined;
function database(){
 if(process.env['BACKEND_MODE']!=="railway_postgres_production"||process.env['RAILWAY_ENVIRONMENT_NAME']!=="production"||!process.env['DATABASE_URL'])throw Error("DISABLED");
 return pool??=postgres(process.env['DATABASE_URL'],{max:5,prepare:false,connect_timeout:8});
}
export async function imageBytes(asset:string){
 const sql=database();
 const [row]=await sql`select value from arena_options where key=${"media:"+asset}`;
 return row?Buffer.from(String(row["value"]),"base64"):null;
}
export async function arena(u:User,b:any,sql=database()){
 if(sql===pool)startArenaWorkers()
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
 check(b.action!=="freeCredits"&&!(b.action==="create"&&b.points&&game>=5));
 check(Number.isInteger(game)&&game>=0&&game<limits.length);
 if(b.action==="list"){
   const invited=typeof b.invite==="string"&&/^[0-9a-f-]{36}$/.test(b.invite)?b.invite:"";
   const rows=await sql`select id,state from public.arena_web_tables where game=${game} and (touched>now()-interval '2 hours' or state->>'phase'='play')
     and (coalesce(state->>'privateRoom','false')<>'true' or id::text=${invited} or state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb)
     order by (state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb) desc,(id::text=${invited}) desc,touched desc limit 60`;
   const rooms=rows.map(r=>view(r['id'],r['state'],u)).filter(r=>!r.points||r.mine||r.wagerVersion===1);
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
   const [account]=await sql`select points,reserved,frozen from arena_funding_balances where member=${u.id}`;
   const balance=Number(account?.['points']??0),held=Number(account?.['reserved']??0);
   return {rooms,messages,now:Date.now(),credits:{balance,held,frozen:!!account?.['frozen'],available:account?.['frozen']?0:balance-held}};
 }
 if(["join","create"].includes(b.action)){
   const [paused]=await sql`select value from arena_options where key in ('emergency',${"pause"+game}) and value='1' limit 1`;
   if(paused?.['value']==="1")throw Error("MAINTENANCE");
 }
 return sql.begin(async tx=>{
   const [user]=await tx`select id from public.angel_accounts where id=${u.id} and status='ACTIVE' for update`;
   check(user);
   await tx`delete from public.arena_web_tables where touched<=now()-interval '2 hours' and state->>'phase'<>'play'`;
   if(b.action==="create"||b.action==="join"){
     const [other]=await tx`select id from public.arena_web_tables where game=${game} and state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb limit 1`;
     if(other&&(b.action==="create"||other['id']!==b.id))throw Error("SEATED");
   }
   if(b.action==="create"){
     check(typeof b.title==="string"&&b.title.trim().length>0&&b.title.length<=30);
     const t:Table={game,title:b.title.trim(),n:game===0?(b.n===2?2:3):game===1?5:4,phase:"wait",step:0,turn:randomUUID(),deck:[],players:[{...seat(u),pos:1}]};
     if(game===1)t.grade=doriGrade(b.grade)?.id??"beginner";
     if(game>=3){t.n=game===5?4:game===3?10:7}
     t.points=b.points===true;
     if(t.points){
       t.tier=pointTier(game,b.tier).minimum;
       t.wagerVersion=1;
       await requireTier(tx,u.id,t.tier);
     }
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
   check(!["start","reset","transfer"].includes(b.action));
   if(b.action==="practice"){
     check(t.points&&t.tier==null&&t.phase==="wait"&&t.turn===b.turn&&t.players.some(x=>x.id===u.id&&!x.left));
     t.points=false;delete t.wagerVersion;
     if(t.title==="엔젤 포인트전")t.title="엔젤 연습방";
     reset(t);
     await tx`update public.arena_web_tables set state=${JSON.stringify(t)}::text::jsonb,touched=now() where id=${b.id}`;
     return view(b.id,t,u)
   }
   if(t.points&&t.tier==null)check(!["ready","join","seat"].includes(b.action));
   if(t.points&&b.action==="join")await requireTier(tx,u.id,t.tier!);
   if(b.action!=="tick")check(!t.players.some(x=>x.id===u.id&&x.left));
   if(b.action==="join"&&t.secret&&!t.players.some(p=>p.id===u.id)){
     const [salt,digest]=t.secret.split(":");
     if(typeof b.password!=="string"||b.password.length>32||(await hash(b.password,salt!,32) as Buffer).toString("hex")!==digest)throw Error("PASSWORD");
   }
   if(b.action==="idle"){
     const [online]=await tx`select id from arena_people where id=${b.other} and seen>now()-interval '120 seconds'`;
     check(!online&&t.players.some(x=>x.id===u.id));
   }
   if(b.action==="tick")check(t.phase==="play"&&t.players.some(p=>p.id===u.id&&!p.left&&!p.watching));
   if(b.action==="ready"&&t.points&&t.wagerVersion===1){
     check(b.turn===t.turn&&(t.phase==="wait"||t.phase==="end"));
     const member=t.players.find(p=>p.id===u.id&&!p.left);
     check(member);
     // Funded readiness describes a desired state, so retries cannot reverse it.
     const consent=b.acceptLimit===limitUnits(t)/1000;
     check(consent||b.acceptLimit===undefined);
     if(!!member.ready===consent)return view(b.id,t,u);
   }
   if(b.action==="ready"&&!t.players.find(p=>p.id===u.id)?.ready){
     const [pause]=await tx`select key from arena_options where key in ('emergency',${"pause"+game}) and value='1' limit 1`;
     if(pause)throw Error("MAINTENANCE");
     if(t.points&&t.wagerVersion===1){
       const cap=limitUnits(t)/1000;
       check(b.turn===t.turn&&b.acceptLimit===cap);
       const [w]=await tx`select points,reserved,frozen from arena_funding_balances where member=${u.id}`;
       const [hold]=await tx`select member from arena_funding_game_holds where member=${u.id}`;
       if(w?.['frozen'])throw Error("FROZEN");
       if(hold)throw Error("ALREADY_PLAYING");
       if(!w||Number(w['points'])-Number(w['reserved'])<(t.tier??cap))throw Error("INSUFFICIENT");
     }
   }
   await applyChange(tx,t,u,b);
   return view(b.id,t,u);
 });
}

async function requireTier(tx:any,id:string,minimum:number){
 const [w]=await tx`select points,reserved,frozen from arena_funding_balances where member=${id}`;
 if(w?.frozen)throw Error("FROZEN");
 if(!w||Number(w.points)-Number(w.reserved)<minimum)throw Error("INSUFFICIENT");
}
function limitUnits(t:Table){
 if(t.tier!=null)return pointTier(t.game,t.tier).limit*1000;
 return 1000*(t.game===2?1000:t.game===1?doriGrade(t.grade)?.minPoints??100000:11000);
}
/** Reserve a fixed per-player maximum in the one funding wallet, transactionally. */
async function reserveFunding(tx:any,t:Table,room:string){
 const active=readySeats(t).sort((a,b)=>a.id.localeCompare(b.id));
 const cap=limitUnits(t)/1000;
 check(active.length>=2&&t.wagerVersion===1&&t.game<5&&Number.isSafeInteger(cap)&&cap>0);
 for(const p of active){
   const [w]=await tx`select points,reserved,frozen from arena_funding_balances where member=${p.id} for update`;
   const [hold]=await tx`select member from arena_funding_game_holds where member=${p.id}`;
   const [blocked]=await tx`select id from arena_people where id=${p.id} and restricted`;
   if(!w||w.frozen||blocked||hold||Number(w['points'])-Number(w['reserved'])<(t.tier??cap)){
     for(const q of t.players)q.ready=false;
     t.deadline=0;
     return false;
   }
 }
 for(const p of active){
   await tx`update arena_funding_balances set reserved=reserved+${cap} where member=${p.id}`;
   await tx`insert into arena_funding_game_holds(member,room,units) values(${p.id},${room},${cap})`;
 }
 return true;
}
/** Unique round and member entries make repeated settlement impossible. */
async function settleFunding(tx:any,t:Table,room:string,players:Player[]){
 check(t.wagerVersion===1&&t.trial&&players.length>=2);
 const cap=limitUnits(t)/1000;
 const {pot,fee,net}=t.trial;
 const winners=players.filter(p=>p.won);
 const costs=t.flower?flowerCosts(t.game,t.tier,t.flower.results,t.flower.winner):null;
 const draw=!!costs&&t.flower!.winner<0&&pot===0&&winners.length===0;
 check(Number.isSafeInteger(pot)&&Number.isSafeInteger(fee)&&Number.isSafeInteger(net)&&
       fee===(winners.length===1?Math.floor(pot*33/1000):0)&&net===pot-fee&&(winners.length>=1||draw));
 const sim=t.s?.sim?.players;
 let remainder=net;
 const orderedWinners=winners.sort((a,b)=>a.pos!-b.pos!);
 const entries=players.map((p,i)=>{
   const sample=sim?.find((x:any)=>x.seat===p.pos);
   const rank=orderedWinners.findIndex(x=>x.id===p.id);
   const received=rank<0?0:Math.floor(net/winners.length)+(rank<net%winners.length?1:0);
   remainder-=received;
   const spent=costs?costs[i]!:t.game===2?cap:cap+received-Number(sample?.credit);
   check(Number.isSafeInteger(spent)&&spent>=0&&spent<=cap);
   return {id:p.id,spent,received};
 });
 check(remainder===0&&entries.reduce((a,e)=>a+e.spent,0)===pot);
 const [row]=await tx`insert into arena_funding_game_rounds(turn,room,game,pot,fee) values(${t.turn},${room},${t.game},${pot},${fee}) on conflict do nothing returning turn`;
 check(row);
 // Resolve only the sole winner's permanent referral, locking its rate through commit.
 const winner=winners[0]!;
 const [partner]=fee?await tx`select p.partner,coalesce(p.pot_milli,p.rate*33) as milli
   from arena_referrals r join arena_partners p on p.partner=r.partner
   join angel_accounts a on a.id=p.partner left join arena_people m on m.id=p.partner
   where r.member=${winner.id} and p.enabled and a.status='ACTIVE'
   and not coalesce(m.restricted,false) for share of p`:[];
 const milli=Number(partner?.milli??0);
 check(Number.isInteger(milli)&&milli>=0&&milli<=3300&&(!partner||partner.partner!==winner.id));
 const cut=Math.min(fee,Math.floor(pot*milli/100000));
 // Acquire player and partner wallet locks in the same order as reservation, even across rooms.
 const ids=new Set(entries.map(e=>e.id));
 if(cut)ids.add(partner.partner);
 for(const id of [...ids].sort((a,b)=>a.localeCompare(b))){
   if(cut&&id===partner.partner)await tx`insert into arena_funding_balances(member,points,reserved) values(${id},0,0) on conflict do nothing`;
   const [wallet]=await tx`select member from arena_funding_balances where member=${id} for update`;
   check(wallet);
 }
 for(const e of entries.sort((a,b)=>a.id.localeCompare(b.id))){
   const [hold]=await tx`delete from arena_funding_game_holds where member=${e.id} and room=${room} and units=${cap} returning member`;
   check(hold);
   const [after]=await tx`update arena_funding_balances set reserved=reserved-${cap},points=points-${e.spent}+${e.received}
      where member=${e.id} and reserved>=${cap} and points>=${e.spent} returning points,reserved`;
   check(after&&Number.isSafeInteger(Number(after.points))&&Number(after.points)>=Number(after.reserved));
   players.find(p=>p.id===e.id)!.settled={spent:e.spent,received:e.received,after:Number(after.points)};
   await tx`insert into arena_funding_game_entries(turn,member,spent,received,balance_after)
      values(${t.turn},${e.id},${e.spent},${e.received},${after.points})`;
 }
 if(fee){
   let balance=null;
   if(cut){
     const [credited]=await tx`update arena_funding_balances set points=points+${cut} where member=${partner.partner} returning points`;
     check(credited&&Number.isSafeInteger(Number(credited.points)));
     balance=Number(credited.points);
     const seatedPartner=players.find(p=>p.id===partner.partner);
     if(seatedPartner?.settled)seatedPartner.settled.after=balance;
   }
   await tx`insert into arena_funding_splits(turn,game,winner_id,partner,fee,pot_milli,cut,balance_after)
     values(${t.turn},${t.game},${winner.id},${partner?.partner??null},${fee},${milli},${cut},${balance})`;
 }
}
// Only rounds started before retirement can settle into the archived ledger.
async function settlePlay(tx:any,t:Table,id:string,players:Player[]){
 const winners=players.filter(p=>p.won).sort((a,b)=>a.pos!-b.pos!);
 const pot=Math.round(t.trial!.pot*1000),fee=t.trial!.fee*1000,net=pot-fee;
 const cap=limitUnits(t);
 check(winners.length>0&&fee===(winners.length===1?Math.floor(pot*33/1000000)*1000:0));
 let total=0;
 for(const p of players){
   const i=winners.indexOf(p);
   const received=i<0?0:Math.floor(net/winners.length)+Number(i<net%winners.length);
   const spent=t.game===2?cap:cap+received-Math.round(Number(t.s.sim.players.find((x:any)=>x.seat===p.pos).credit)*1000);
   check(Number.isSafeInteger(spent)&&spent>=0&&spent<=cap);
   total+=spent;
   const [held]=await tx`delete from arena_play_holds where member=${p.id} and room=${id} and units=${cap} returning member`;
   check(held);
   const [after]=await tx`update arena_play_credits set units=units-${spent}+${received} where member=${p.id} and units>=${spent} returning units`;
   check(after);
   await tx`insert into arena_play_log(member,turn,game,spent,received,fee,remaining)
     values(${p.id},${t.turn},${t.game},${spent},${received},${p.won?fee:0},${after.units})`;
 }
 check(total===pot);
}
export function flowerChange(t:Table,u:User,b:any){
 const cap=limits[t.game]!;
 const i=t.players.findIndex(p=>p.id===u.id);
 const player=t.players[i];
 check(!t.points||(t.game!==5&&t.tier!=null&&t.wagerVersion===1));
 if(b.action==="reset"){
   check(t.phase==="end");
   t.players=t.players.filter(p=>!p.left);
   if(t.players.length)t.players.push(t.players.shift()!);
   t.players.forEach((p,j)=>{p.ready=false;p.pos=j+1;p.won=false;p.label=""});
   delete t.trial;for(const p of t.players)delete p.settled;
   t.phase="wait";t.deadline=0;t.yut=undefined;t.flower=undefined;t.turn=randomUUID();t.log=[];return
 }
 if(b.action==="join"){
   check(t.phase==="wait"&&!player&&t.players.length<cap);
   t.players.push({...seat(u),pos:t.players.length+1});t.deadline=0;return
 }
 check(player);
 if(b.action==="leave"){
   if(t.phase==="wait"){t.players.splice(i,1);t.players.forEach((p,j)=>p.pos=j+1);t.deadline=t.game===5&&t.players.length>=2&&t.players.every(x=>x.ready)?Date.now()+3000:0}
   else{player.left=true;if(t.phase==="play"&&(t.yut??t.flower)?.actor===i)t.deadline=Date.now()}
   return
 }
 if(t.phase==="wait"){
   if(b.action==="ready"){
     player.ready=!player.ready;
     t.deadline=(t.game===5?t.players.length>=2:t.players.length===cap)&&t.players.every(p=>p.ready)?Date.now()+3000:0;
     return
   }
   check(b.action==="start"&&(t.game===5?t.players.length>=2:t.players.length===cap)&&t.players.every(p=>p.ready));
   if(t.game===5)t.yut=yut.start(t.players.map(p=>p.name));
   else t.flower=flowers.start(t.players.map(p=>p.name),n=>randomInt(n),t.double?2:1);
   t.phase="play";t.turn=randomUUID()
 }else{
   const s=t.yut??t.flower;
   check(t.phase==="play"&&s&&b.turn===t.turn);
   if(b.action==="tick"){
     check(t.deadline&&t.deadline<=Date.now());if(t.yut)yut.move(t.yut,yut.auto(t.yut),n=>randomInt(n));else flowers.move(t.flower!,flowers.automatic(t.flower!))
   }else{
     check(b.action==="pick"&&i===s!.actor&&b.rev===s!.rev&&t.deadline!>Date.now()&&!player.left);
     if(t.yut)yut.move(t.yut,b,n=>randomInt(n));else flowers.move(t.flower!,b)
   }
 }
 if(t.yut){
   const r=t.yut;
   if(r.stage==="end"){
     t.phase="end";t.log=r.events;t.deadline=Date.now()+15000;
     t.players.forEach((p,j)=>{p.won=r.winner===j;p.label=yut.done(r.players[j]!)+"/4 완주 · "+r.players[j]!.captures+"개 잡기"})
   }else t.deadline=Date.now()+(t.players[r.actor]!.left?700:20000);
   return
 }
 const f=t.flower!;
 if(f.stage==="end"){
   t.phase="end";t.log=f.events;t.double=f.winner<0;
   if(t.points){
     const pot=flowerCosts(t.game,t.tier,f.results,f.winner).reduce((a,b)=>a+b,0);
     const fee=Math.floor(pot*33/1000);
     t.trial={version:2,pot,fee,net:pot-fee};
   }
   t.players.forEach((p,j)=>{p.won=f.winner===j;p.label=t.double?"나가리":(p.won?"+":"")+f.results[j]+"점"});
   t.deadline=Date.now()+15000
 }else t.deadline=Date.now()+(t.players[f.actor]!.left?700:20000)
}

async function applyChange(tx:any,t:Table,u:User,b:any){
   const was=t.phase;
   check(!(t.points&&!t.wagerVersion&&["start","ready","seat","join"].includes(b.action)));
   if(t.points&&t.wagerVersion===1&&b.action==="start"&&!await reserveFunding(tx,t,b.id)){
     await tx`update arena_web_tables set state=${JSON.stringify(t)}::text::jsonb where id=${b.id}`;
     return;
   }
   if(t.game>=3)flowerChange(t,u,b);
   else if(b.action==="tick" &&!t.s){
     check(t.phase==="play"&&t.deadline&&Date.now()>=t.deadline&&b.turn===t.turn&&t.players.some(p=>p.id===u.id));
     const turn=t.turn;
     for(const x of t.players.filter(x=>!x.watching&&!x.pick)){
       const pick=t.game===0?x.hand.slice(0,2):t.game===1?doriBestMake(x.hand).combo?.selected??[]:[];
       update(t,{id:x.id,nickname:x.name},{turn,action:"pick",pick},true);
       (t.log??=[]).push(x.name+" · 시간 초과");
     }
   }else{
     if(b.action==="pick"&&t.deadline&&Date.now()>=t.deadline)throw Error("STALE");
     update(t,u,b);
   }
   if((was==="play"||t.game>=3&&was==="wait")&&t.phase==="end"){
     const playing=t.players.filter(p=>!p.watching);
     if(t.points) {if(t.wagerVersion===1)await settleFunding(tx,t,b.id,playing);else await settlePlay(tx,t,b.id,playing);}
     else if(t.game<3)await split(tx,{...t,players:playing});
     const details={funded:t.wagerVersion===1,tier:t.tier,flower:t.flower?.seats.map(p=>p.pile),points:t.points,trial:t.trial,log:t.log??[],players:playing.map(p=>({name:p.name,payout:p.won&&playing.filter(x=>x.won).length===1?t.trial?.net:undefined,hand:t.s&&(p.label==="다이"||t.s.foldWin)?[]:p.hand,chosen:t.s&&(p.label==="다이"||t.s.foldWin)?null:p.pick,label:p.label,won:p.won,draws:p.draws??[]}))};
     for(const x of playing)await tx`insert into arena_scores(turn,member,game,won,label,details)
       values(${t.turn},${x.id},${t.game},${x.won},${x.label},${JSON.stringify(details)}::text::jsonb) on conflict do nothing`;
   }
   if(!t.players.length)await tx`delete from arena_messages where room=${b.id}`;
   if(t.players.length)await tx`update public.arena_web_tables set state=${JSON.stringify(t)}::text::jsonb,touched=now() where id=${b.id}`;
   else await tx`delete from public.arena_web_tables where id=${b.id}`;
}
export async function advanceRoom(tx:any,id:string){
 const [row]=await tx`select state from arena_web_tables where id=${id} for update skip locked`;
 if(!row)return;
 const t:Table=row.state;
 if(t.phase==="end"&&!t.deadline)t.deadline=1;
 if(!t.deadline||t.deadline>Date.now())return;
 if(t.phase==="wait"){
   const [paused]=await tx`select value from arena_options where key in ('emergency',${"pause"+t.game}) and value='1' limit 1`;
   if(t.points&&(t.tier==null||!t.wagerVersion||Date.now()-t.deadline>120000)||paused?.value==="1"||readySeats(t).length<(t.game===5?t.players.length:t.game>=3?limits[t.game]!:2)){
     t.deadline=0;for(const p of t.players)p.ready=false;
     await tx`update arena_web_tables set state=${JSON.stringify(t)}::text::jsonb where id=${id}`;
     return t.game;
   }
 }
 const actor=t.players.find(x=>!x.watching)??t.players[0]!;
 const action=t.phase==="wait"?"start":t.phase==="end"?"reset":"tick";
 await applyChange(tx,t,{id:actor.id,nickname:actor.name},{id,action,turn:t.turn});
 return t.game;
}
export function startArenaWorkers(){
 if(process.env.ARENA_SELFTEST==="1"||!process.env.DATABASE_URL)return;
 startRoomClock();
 startTronGridMonitor(database());
}
export function startRoomClock(){
 const state=globalThis as any;
 if(state.__arenaClock||process.env['ARENA_SELFTEST']==="1"||process.env['RAILWAY_ENVIRONMENT_NAME']!=="production"||process.env['BACKEND_MODE']!=="railway_postgres_production"||!process.env['DATABASE_URL'])return;
 let running=false;
 async function sweep(){
   if(running)return;
   running=true;
   try{
     const sql=database();
     const due=await sql`select id from arena_web_tables where (touched>now()-interval '2 hours' or state->>'phase'='play')
       and (case when state->>'phase'='end' then greatest(1,coalesce((state->>'deadline')::bigint,0))
          else (state->>'deadline')::bigint end) between 1 and ${Date.now()} order by touched limit 60`;
     const games=new Set<number>();
     await Promise.all(due.map(async row=>{
       try{
         const game=await sql.begin(tx=>advanceRoom(tx,row['id'] as string));
         if(typeof game==="number")games.add(game);
       }catch(e){state.__roomFailure=Date.now();console.error("ROOM_STEP_FAILED",(e as any)?.code??(e as Error).name)}
     }));
     const peers=state.__arenaPeers;
     if(peers&&games.size)for(const [peer,game] of peers)if(games.has(game)){
       try{peer.send("refresh")}catch{peers.delete(peer)}
     }
   }catch{state.__roomFailure=Date.now();console.error("ROOM_CLOCK_FAILED")}
   finally{running=false}
 }
 state.__arenaClock=setInterval(sweep,1000);state.__arenaClock.unref?.();
 void sweep();
}


