import * as flowers from "../src/lib/game/flower.ts"
import {ROOM_LIMITS as limits} from "../src/lib/game/seatOrder.ts"
import {randomUUID,randomInt} from "node:crypto"
import {stripTypeScriptTypes} from "node:module"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"
const src=readFileSync(new URL("../src/lib/railway/arena.server.ts",import.meta.url),"utf8")
const change=new Function('flowers','limits','randomUUID','randomInt',stripTypeScriptTypes(src.slice(src.indexOf('const seat='),src.indexOf('// Preserve'))+src.slice(src.indexOf('function check('),src.indexOf('\n}',src.indexOf('function check('))+2)+src.slice(src.indexOf('export function flowerChange'),src.indexOf('async function applyChange')).replace('export ',''),{mode:'transform'})+';return flowerChange')(flowers,limits,randomUUID,randomInt)
for(const [pile,total] of [[[0,8,28],3],[[0,8,44],2],[[0,8,28,40,44],15],[[1,5,9],3],[[4,12,29],5],[[13,17,25],3],[[21,33,37],3]])assert.equal(flowers.score(pile).total,total)
for(const game of [3,4]){
 const cap=limits[game],users=Array.from({length:cap},(_,i)=>({id:String(i),nickname:'user'+i}))
 const ops={}
 for(let j=0;j<1000;j++){
 const t={game,players:[],phase:'wait'}
 const call=(i,action,m)=>change(t,users[i]||{id:'new'},{action,turn:t.turn,rev:t.flower?.rev,...m})
 for(let i=0;i<cap;i++){call(i,'join');call(i,'ready');if(i<cap-1)assert.throws(()=>call(0,'start'))}
 assert.throws(()=>call(cap,'join'))
 call(0,'start')
 const s=t.flower
 assert.equal(s.seats[0].hand.length,game===3?10:7)
 assert.equal(s.floor.length,game===3?8:6)
 if(t.phase==='play'&&j%3===0)call(1,'leave')
 function check(){
 const all=[...s.seats.flatMap(p=>[...p.hand,...p.pile]),...s.floor,...s.deck]
 if(s.stage==='target'){all.push(s.chosen);if(s.hit.length)all.push(s.first,...s.hit)}
 assert.equal(all.length,50)
 assert.equal(new Set(all).size,50)
 }
 while(t.phase==='play'){
 check()
 assert(s.rev<90)
 const i=s.actor,p=s.seats[i],pub=flowers.publicRound(s,i)
 assert(!pub.deck&&pub.seats.every((q,k)=>k===i||!q.hand.length))
 let m=flowers.automatic(s)
 if(s.stage==='go'&&j%2)m={op:'go'}
 if(s.stage==='card'){
 const c=p.hand.find(c=>p.hand.filter(v=>flowers.month(c)===flowers.month(v)).length===3)
 if(c!==undefined)m={op:s.floor.some(v=>flowers.month(c)===flowers.month(v))?'bomb':'shake',card:c}
 }
 ops[m.op]=(ops[m.op]||0)+1
 if(!s.rev){assert.throws(()=>call((i+1)%cap,'pick',m));assert.throws(()=>call(i,'pick',{...m,rev:999}))}
 if(t.players[i].left||j%5===0){t.deadline=1;call(0,'tick')}else call(i,'pick',m)
 }
 check()
 assert.equal(s.results.reduce((a,b)=>a+b),0)
 call(0,'reset');assert.equal(t.phase,'wait');assert(!t.players.some(p=>p.ready||p.left))
 }
 console.log(game,ops)
}
