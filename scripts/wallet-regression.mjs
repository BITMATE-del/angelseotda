// Node 24. Isolated SQLite ledger with mocked indexer responses. No application DB or network.
import {readFileSync,existsSync} from "node:fs"
import {registerHooks,stripTypeScriptTypes} from "node:module"
import {fileURLToPath,pathToFileURL} from "node:url"
import {resolve,basename} from "node:path"
const root=fileURLToPath(new URL("../src/",import.meta.url))
function file(path){
  const full=resolve(root,path+".ts")
  return existsSync(full)?full:resolve(basename(full))
}
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith("@/")||spec.startsWith(".")){
  const path=spec.startsWith("@/")?spec.slice(2):resolve(fileURLToPath(new URL(".",ctx.parentURL)),spec)
  return {url:pathToFileURL(file(path)).href,shortCircuit:true}
 }
 return next(spec,ctx)
}})
const {fundingAction}=await import("@/lib/railway/funding.server")
const {scanTronGridDeposits,TRON_USDT}=await import("@/lib/railway/trongrid.server")
const source=readFileSync(file("lib/railway/arena.server"),"utf8")
const names={}, deps=["game/pointTiers","game/arenaSeotda","game/arenaLow","game/dori/doriRules","game/dori/doriRooms","game/seatOrder","game/sutda2Rules"]
for(const path of deps) Object.assign(names,await import("@/lib/"+path))
const {randomInt}=await import("node:crypto")
Object.assign(names,{flowers:await import("@/lib/game/flower"),limits:names.ROOM_LIMITS,randomInt,randomUUID:uuid})
const script=source.slice(source.indexOf("type Player="),source.indexOf("export function startRoomClock")).replaceAll("export ","")
const {view,applyChange,settleFunding,reserveFunding,requireTier}=new Function(...Object.keys(names),stripTypeScriptTypes(script,{mode:"transform"})+";return {view,applyChange,settleFunding,reserveFunding,requireTier} ")(...Object.values(names))
const {info}=names
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {createHash,randomUUID as uuid} from 'node:crypto'
process.env.TRONGRID_API_KEY='test'
delete process.env.TRONGRID_POINTS_PER_USDT
const {parseQuote,currentQuote}=await import("@/lib/railway/usdt-rate.server")
const {expectedPoints,usdtMicro}=await import("@/lib/railway/trongrid.server")
const sample=(krw,age=0)=>({tether:{krw,last_updated_at:Math.floor(Date.now()/1000)-age}})
for(const x of [sample(0),sample(1410,301),sample(1450,-35),{},sample("1300")])assert.throws(()=>parseQuote(x))
assert.equal(expectedPoints(usdtMicro('2.345678'),parseQuote(sample(1400.56)).rate),3286)
let hits=0
global.fetch=async()=>{hits++;return {ok:true,json:async()=>sample(1000.04)}}
await Promise.all(Array.from({length:20},()=>currentQuote()))
assert.equal(hits,1)
console.log("PASS USDT/KRW stale, malformed, future, fractional and coalesced requests")
const db=new DatabaseSync(':memory:')
db.exec(`create table angel_accounts(id primary key,status);
create table arena_funding_addresses(member,address);
create table arena_funding_deposit_requests(id text default (lower(hex(randomblob(16)))),member,address,amount_usdt,expected_points,krw_rate,rate_at,rate_source,status default 'pending',created_at default current_timestamp,confirmed_at,tx_hash);
create table arena_funding_deposits(member,tx_hash primary key,amount_usdt,points);
create table arena_funding_balances(member primary key,points,reserved,frozen default 0);
create table arena_funding_game_holds(member primary key,room,units);
create table arena_funding_game_rounds(turn primary key,room,game,pot,fee);
create table arena_funding_game_entries(turn,member,spent,received,balance_after,primary key(turn,member));
create table arena_funding_splits(turn primary key,game,winner_id,partner,fee,pot_milli,cut,balance_after);
create table arena_partners(partner primary key,pot_milli,rate,enabled);
create table arena_referrals(member primary key,partner);
create table arena_people(id,restricted);
create table arena_scores(turn,member,game,won,label,details);
create table arena_web_tables(id,state,touched);`)
const tx=async(parts,...values)=>db.prepare(parts.join('?').replaceAll('public.','').replaceAll('::text::jsonb','').replaceAll('::uuid','').replaceAll(' for update','').replaceAll(' for share of p','').replaceAll('now()','current_timestamp')).all(...values.map(v=>typeof v==='boolean'?+v:v))
tx.begin=async f=>{db.exec('begin');try{const r=await f(tx);db.exec('commit');return r}catch(e){db.exec('rollback');throw e}}
const users=Array.from({length:5},(_,i)=>({id:uuid(),nickname:String(i)}))
for(const u of users){
 const bytes=Buffer.concat([Buffer.from([65]),Buffer.alloc(20,1+Number(u.nickname))])
 const sha=b=>createHash("sha256").update(b).digest()
 let addr=""
 for(let i=BigInt("0x"+Buffer.concat([bytes,sha(sha(bytes)).subarray(0,4)]).toString("hex"));i;i/=58n)
   addr="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"[Number(i%58n)]+addr
 await tx`insert into angel_accounts values(${u.id},'ACTIVE')`
 await tx`insert into arena_funding_addresses values(${u.id},${addr})`
 for(const action of ['fundingWithdrawal','fundingWithdrawalReview'])await assert.rejects(fundingAction(tx,u,{action}),/FORBIDDEN/)
 await assert.rejects(fundingAction(tx,u,{action:'fundingDepositRequest',gameOnly:true,rate:999,amountUsdt:'50000',expectedPoints:50000000}),/FX_CHANGED/)
 const req=await fundingAction(tx,u,{action:'fundingDepositRequest',gameOnly:true,rate:1000,amountUsdt:'50000',expectedPoints:50000000})
 await tx`update arena_funding_deposit_requests set id=${uuid()} where id=${req.id}`
 global.fetch=async url=>({ok:true,json:async()=>({success:true,data:[{to:addr,type:'Transfer',transaction_id:(Number(u.nickname)+1+'').repeat(64),token_info:{address:TRON_USDT,decimals:6},block_timestamp:Date.now(),value:'50000000000'}]})})
 assert.equal(await scanTronGridDeposits(tx),1)
 assert.equal(await scanTronGridDeposits(tx),0)
}
console.log('deposit + duplicate + withdrawal blocks OK')
const partners=[uuid(),uuid(),uuid()]
for(const [i,id] of partners.entries()){
 await tx`insert into angel_accounts values(${id},'ACTIVE')`
 await tx`insert into arena_partners values(${id},${[1000,3300,2200][i]},0,${i!==2})`
 await tx`insert into arena_referrals values(${users[i].id},${id})`
}
const {pointTier,floors,flowerCosts}=names
assert.throws(()=>pointTier(5,100000))
for(const invalid of [0,1,99999,"100000",null,Infinity])assert.throws(()=>pointTier(0,invalid))
for(const floor of floors){
 const shadow=async()=>[{points:floor,reserved:1}]
 await assert.rejects(requireTier(shadow,uuid(),floor),/INSUFFICIENT/)
 await requireTier(async()=>[{points:floor,reserved:0}],uuid(),floor)
 assert.deepEqual(flowerCosts(4,floor,[0,0,0],-1),[0,0,0])
 assert.deepEqual(flowerCosts(4,floor,[200,-200,0],0),[floor*6/1000,floor/10,floor*6/1000])
}
let rounds=0,fees=0,allocated=0
const total=()=>db.prepare('select sum(points) as n from arena_funding_balances').get().n
assert.equal(total(),250000000)
await tx`update arena_funding_balances set reserved=100 where member=${users[0].id}`
for(let k=0;k<40;k++)for(const [game,n,count] of [[0,2,5],[0,3,5],[1,5,4],[2,4,5],[0,2,2],[1,5,2],[2,4,2],[3,10,2],[4,7,3]]){
 const id=uuid(),t={game,n,tier:floors[k%4],grade:['beginner','normal','expert'][k%3],phase:'wait',points:true,wagerVersion:1,players:[],step:0,turn:uuid()}
 const change=(action,u=users[0],extra={})=>tx.begin(x=>applyChange(x,t,u,{id,action,turn:t.turn,...extra}))
 for(const u of users.slice(0,count)){await change('join',u);await change('ready',u)}
 await change('start')
 const spec=pointTier(game,t.tier)
 if(game<3)assert.equal(t.phase,'play')
 if(t.s)assert.equal(+t.s.sim.pot,spec.ante*count)
 if(t.phase==='play'){
 assert.equal(await reserveFunding(tx,{...t,players:t.players.map(p=>({...p,ready:true}))},uuid()),false)
 if(!k)await change('leave',users[1])
 }
 for(let i=0;t.phase==='play'&&i<200;i++){
  for(const observer of [users[0],{id:'outsider'}]){
   const panel=view(id,t,observer)
   for(const p of panel.players)if(!p.me)assert.equal(p.hand.length,0)
   if(panel.flower){assert(!('deck' in panel.flower));for(const [idx,p] of panel.flower.seats.entries())if(idx)assert.equal(p.hand.length,0)}
 }
 if(t.s&&info(t,users[0].id).turnSeat&&k%2){
   const p=t.players.find(x=>x.pos===t.s.sim.turnSeat)
   const acts=info(t,p.id).actions
   const move=(i<8?acts.find(x=>x.move==='quarter'):null)??acts.find(x=>['check','call'].includes(x.move))??acts[0]
   if(!move){console.log(game,n,t.s);throw Error("empty")}
   assert(Number.isInteger(move.cost))
   await change('bet',p,{move:move.move})
  }else{t.deadline=1;await change('tick')}
 }
 assert.equal(t.phase,'end');assert(view(id,t,{id:'outside'}).players.every(p=>!p.hand.length))
 if(game===2)assert.equal(t.trial.pot,spec.ante*count)
 if(game>=3)assert.deepEqual(t.players.map(x=>x.settled.spent),flowerCosts(game,t.tier,t.flower.results,t.flower.winner))
 assert(t.players.every(p=>p.settled.spent<=spec.limit))
 for(const p of t.players){
   assert.equal(p.settled.after,(await tx`select points from arena_funding_balances where member=${p.id}`)[0].points)
   if(!p.won)assert.equal(p.settled.received,0)
   if(p.won&&t.players.filter(v=>v.won).length===1)assert.equal(p.settled.received,t.trial.pot-Math.floor(t.trial.pot*33/1000))
 }
 await assert.rejects(tx.begin(x=>settleFunding(x,t,id,t.players)),/STALE/)
 assert.equal(db.prepare('select count(*) n from arena_funding_game_holds').get().n,0)
 assert.equal(db.prepare('select sum(reserved) n from arena_funding_balances').get().n,100)
 const [allocation]=await tx`select * from arena_funding_splits where turn=${t.turn}`
 if(t.trial.fee){
   const idx=t.players.findIndex(p=>p.won)
   assert.equal(allocation.partner,idx<2?partners[idx]:null)
   assert.equal(allocation.cut,idx===0?Math.floor(t.trial.pot/100):idx===1?t.trial.fee:0)
   allocated+=allocation.cut
 }else assert.equal(allocation,undefined)
 fees+=t.trial.fee;rounds++;assert.equal(total()+fees-allocated,250000000)
}
console.log({rounds,fees,allocated,conserved:true})


