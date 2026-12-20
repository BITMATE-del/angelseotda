import * as y from "../src/lib/game/yut.ts"
import assert from "node:assert/strict"
import {randomInt} from "node:crypto"
const players=["A","B","C","D"]
for(const [path,n,target] of [[[0,5],3,23],[[0,5],5,25],[[0,10],4,28],[[0,22,23],3,20],[[0,19],2,30],[[0,1],-1,20],[[0,4],2,6],[[0,22,23],-1,22]])assert.equal(y.pos(y.route(path,n)),target)
const s=y.start(players)
y.move(s,{op:"roll"},()=>1)
assert.equal(s.actor,1)
y.move(s,{op:"roll"},()=>0)
y.move(s,{op:"roll"},()=>15)
y.move(s,{op:"roll"},()=>2)
assert.deepEqual(s.pending,[5,4,1])
assert.throws(()=>y.move(s,{op:"move",roll:2,piece:0},randomInt))
y.move(s,{op:"move",roll:4,piece:0},randomInt)
y.move(s,{op:"move",roll:1,piece:0},randomInt)
y.move(s,{op:"move",roll:5,piece:1},randomInt)
assert.deepEqual(s.players[1].p[0],s.players[1].p[1])
s.players[2].p[0]=[0,1,2,3,4]
y.move(s,{op:"roll"},()=>2)
y.move(s,{op:"move",roll:1,piece:0},randomInt)
assert.equal(s.actor,2);assert.equal(s.players[2].captures,2)
for(const count of [2,3,4]){
 let turns=0
 for(let i=0;i<500;i++){
 const r=y.start(players.slice(0,count))
 while(r.stage!=="end"){
 assert(r.rev<3000)
 const moves=y.options(r)
 y.move(r,r.stage==="choose"&&i%2?moves[randomInt(moves.length)]:y.auto(r),randomInt)
 const visited=new Map()
 for(const p of r.players){
 assert.equal(p.p.length,4)
 for(const path of p.p){
 const k=y.pos(path)
 assert(k>=0&&k<=30)
 if(k===0||k===30)continue
 assert(!visited.has(k)||visited.get(k)===p)
 visited.set(k,p)
 }
 }
 }
 assert.equal(y.done(r.players[r.winner]),4)
 turns+=r.rev
 }
 console.log(count,500,turns)
}
