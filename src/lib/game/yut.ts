// 1..20 perimeter, 23 centre, 0 reserve and 30 home. A stack keeps the route of its arriving piece.
export const names=["빽도","도","개","걸","윷","모"];
export const label=(r:number)=>names[r<0?0:r]!;
export type Player={name:string;p:number[][];captures:number}
export type State={players:Player[];actor:number;rev:number;stage:"roll"|"choose"|"end";pending:number[];mask:number;notice:string;winner:number;events:string[];last:number;throws:number};
export type Action={op:string;piece?:number;roll?:number};
function check(v:unknown):asserts v{if(!v)throw Error("STALE")}
export function start(users:string[]):State{
 check(users.length>=2&&users.length<=4);
 return {players:users.map(name=>({name,p:[[0],[0],[0],[0]],captures:0})),actor:0,rev:0,stage:"roll",pending:[],mask:-1,notice:"윷을 던져 주세요",winner:-1,events:[],last:-1,throws:0}
}
export const pos=(path:number[])=>path[path.length-1]!;
export const done=(p:Player)=>p.p.filter(x=>pos(x)===30).length;
export function route(path:number[],roll:number){
 const a=path.slice();
 if(roll<0){if(pos(a)===1)return Array.from({length:21},(_,i)=>i);a.pop();return a}
 for(let i=0;i<roll&&pos(a)!==30;i++){
  const x=pos(a);
  const y=x===20?30:x===5&&!i?21:x===10&&!i?26:x===23?(!i||a[a.length-2]===27?28:24):x===25?15:x===27?23:x===29?20:x+1;
  a.push(y)
 }
 return a
}
export function options(s:State){
 const p=s.players[s.actor]!;
 return p.p.flatMap((path,piece)=>{
 const from=pos(path);
 if(from===30||p.p.findIndex(x=>pos(x)===from)!==piece)return [];
 return Array.from(new Set(s.pending)).filter(r=>from||r>0).map(roll=>{
 const next=route(path,roll),to=pos(next);
 const hit=to===30?0:s.players.reduce((n,q)=>q===p?n:n+q.p.filter(x=>pos(x)===to).length,0);
 return {op:"move",from,piece,roll,next,to,hit,join:to!==30&&p.p.some(x=>pos(x)===to)}
 })
 })
}
function note(s:State,msg:string){s.notice=msg;s.events.push(s.players[s.actor]!.name+" · "+msg);if(s.events.length>150)s.events.shift()}
export function move(s:State,a:Action,random:(n:number)=>number){
 check(s.stage!=="end");
 const p=s.players[s.actor]!;
 if(s.stage==="roll"){
  check(a.op==="roll");
  const m=random(16);s.mask=m;s.throws++;
  const r=m===1?-1:m===0?5:[1,2,4,8].filter(x=>x&m).length;
  s.pending.push(r);note(s,label(r)+(r>=4?" · 한 번 더!":""));
  if(r>=4){s.rev++;return}
 }else{
  const v=options(s).find(x=>x.piece===a.piece&&x.roll===a.roll);
  check(a.op==="move"&&v);
  const {from,to,hit,roll,next,join}=v;
  s.pending.splice(s.pending.indexOf(roll),1);
  p.p=p.p.map((path,i)=>(from===0?i===v.piece:pos(path)===from)?next.slice():path);
  s.last=to;
  if(hit){
   for(const q of s.players)if(q!==p)q.p=q.p.map(x=>pos(x)===to?[0]:x);
   p.captures+=hit
  }
  note(s,label(roll)+" · "+(to===30?"완주!":hit?hit+"개 잡기!"+(roll<4?" 한 번 더":""):join?"업기!":to+"번 칸"));
  if(done(p)===4){s.winner=s.actor;s.stage="end";s.rev++;note(s,"네 말 모두 완주 · 승리!");return}
  if(hit&&roll<4){s.stage="roll";s.rev++;return}
 }
 if(options(s).length)s.stage="choose";
 else{
  if(s.pending.length)note(s,"빽도 · 이동할 말이 없어 차례를 넘겨요");
  s.pending=[];s.stage="roll";s.actor=(s.actor+1)%s.players.length
 }
 s.rev++
}
export function auto(s:State):Action{
 if(s.stage==="roll")return {op:"roll"};
 const value=(x:ReturnType<typeof options>[number])=>x.hit*100+Number(x.to===30)*80+Number([5,10,23].includes(x.to))*22+Number(x.join)*12+x.roll;
 return options(s).sort((x,y)=>value(y)-value(x))[0]!
}
