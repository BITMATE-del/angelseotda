import {describe,it,expect} from "vitest";
import {update,view} from "./arena.server";

describe("web room seating",()=>{
 for(const [game,n,max] of [[0,2,5],[0,3,5],[1,5,4],[2,4,5]] as const){
  it("limits game "+game+" with "+n+" cards",()=>{
   const room:Parameters<typeof update>[0]={game,n,title:"test",phase:"wait",players:[],turn:"start",step:0,deck:[]};
   const user=(i:number)=>({id:String(i),nickname:"p"+i});
   const act=(i:number,action:string,extra={})=>update(room,user(i),{action,turn:room.turn,...extra});
   expect(()=>act(0,"join",{pos:max+1})).toThrow();
   for(let i=0;i<max;i++){
    act(i,"join");act(i,"ready");
    expect(view("test",room,user(i)).players.find(p=>p.me)?.pos).toBe(i+1);
   }
   expect(view("test",room,user(0)).max).toBe(max);
   expect(()=>act(max,"join")).toThrow();
   act(0,"start");
   if(game!==2)return;
   for(let step=0;step<3;step++){
    const before=new Set(room.players.flatMap(p=>p.hand));
    room.players.forEach((p,i)=>act(i,"pick",{pick:[...p.hand]}));
    const after=room.players.flatMap(p=>p.hand);
    expect(new Set(after).size).toBe(20);
    expect(after.every(c=>typeof c==="string"&&!before.has(c))).toBe(true);
   }
   expect(room.phase).toBe("end");
  });
 }
});
