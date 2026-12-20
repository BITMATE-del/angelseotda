// Arena house rules. Card IDs 0..47 are grouped by month, 48 and 49 are bonus doubles.
export const month=(x:number)=>Math.floor(x/4)+1;
const faces=["광홍피피","새홍피피","광홍피피","새초피피","열초피피","열청피피","열초피피","광새피피","열청피피","열청피피","광쌍피피","광열띠쌍"].join("");
export const kind=(x:number)=>faces[x]??"쌍";
const pi=(x:number)=>kind(x)==="쌍"?2:kind(x)==="피"?1:0;
export const cardName=(x:number)=>x>=48?"보너스 쌍피":month(x)+"월 "+({광:"광",피:"피",띠:"띠",홍:"홍단",청:"청단",초:"초단",새:"고도리",열:"열끗",쌍:"쌍피"} as any)[kind(x)]||"";
export function score(cards:number[]){
 const n=(letters:string)=>cards.filter(x=>letters.includes(kind(x))).length;
 const lights=n("광"),animals=n("새열"),strips=n("홍청초띠"),junk=cards.reduce((s,c)=>s+pi(c),0);
 const sets=["홍","청","초"].filter(c=>n(c)===3).map(c=>c+"단");
 const birds=n("새")===3;
 const lightPts=lights===5?15:lights===4?4:lights===3?(cards.includes(44)?2:3):0;
 const total=lightPts+Math.max(0,animals-4)+Math.max(0,strips-4)+Math.max(0,junk-9)+sets.length*3+(birds?5:0);
 return {total,lights,animals,strips,junk,sets,birds}
}
export type Seat={name:string,hand:number[],pile:number[],go:number,declared:number[],skip:number,threshold:number};
export type Round={seats:Seat[],floor:number[],deck:number[],actor:number,stage:"card"|"target"|"go"|"end",rev:number,events:string[],winner:number,results:number[],lastGo:number,chosen:number,first:number,hit:number[],choices:number[],drawn:boolean,steals:number,notice:string,bonus:number};
export type Move={op:string,card?:number};
function check(b:unknown):asserts b{if(!b)throw Error("STALE")}
const same=(cards:number[],c:number)=>cards.filter(v=>month(v)===month(c));
function take(cards:number[],v:number){const i=cards.indexOf(v);check(i>=0);cards.splice(i,1)}
function note(s:Round,msg:string){s.notice=msg;s.events.push(s.seats[s.actor]!.name+" · "+msg)}
export function start(names:string[],rand:(max:number)=>number,bonus=1):Round{
 check(names.length===2||names.length===3);
 const two=names.length===2;
 for(;;){
 const deck=Array.from({length:50},(_,i)=>i);
 for(let i=49;i;i--){const j=rand(i+1);[deck[i],deck[j]]=[deck[j]!,deck[i]!]}
 const gifts:number[]=[];
 function deal(n:number){
 const cards:number[]=[];
 while(cards.length<n){const c=deck.pop()!;if(c>=48)gifts.push(c);else cards.push(c)}
 return cards.sort((a,b)=>a-b)
 }
 const seats=names.map(name=>({name,hand:deal(two?10:7),pile:[] as number[],go:0,declared:[],skip:0,threshold:two?7:3}));
 const floor=deal(two?8:6);
 if(floor.some(c=>same(floor,c).length===4))continue;
 seats[0]!.pile.push(...gifts);
 const s:Round={seats,deck,floor,actor:0,stage:"card",rev:0,events:[],winner:-1,results:names.map(()=>0),lastGo:-1,chosen:-1,first:-1,hit:[],choices:[],drawn:false,steals:0,notice:"패를 선택하세요",bonus};
 if(gifts.length)note(s,"선 보너스 "+gifts.length+"장");
 const gun=seats.findIndex(p=>p.hand.some(c=>same(p.hand,c).length===4));
 if(gun>=0){s.actor=gun;finish(s,gun,10)}
 return s
 }
}
function finish(s:Round,w:number,gun=0){
 s.stage="end";s.winner=w;
 if(w<0){note(s,"나가리 · 다음 판 두 배");return}
 const p=s.seats[w]!,a=score(p.pile);
 const base=gun||((a.total+Math.min(2,p.go))*2**(Math.max(0,p.go-2)+p.declared.length+Number(a.animals>=7)));
 const goBak=s.lastGo>=0&&s.lastGo!==w;
 s.seats.forEach((q,i)=>{
 if(i===w)return;
 const b=score(q.pile),tags:string[]=[];
 if(!gun){
 if(a.lights>=3&&!b.lights)tags.push("광박");
 if(a.junk>=10&&b.junk>0&&b.junk<=(s.seats.length===2?7:5))tags.push("피박");
 if(a.animals>=5&&!b.animals)tags.push("멍박");
 }
 const delta=base*s.bonus*2**tags.length;
 s.results[goBak?s.lastGo:i]!-=delta;s.results[w]!+=delta;
 s.events.push(q.name+" · "+(tags.join(" / ")||"기본")+" "+delta+"점");
 });
 if(goBak)s.events.push(s.seats[s.lastGo]!.name+" 고박 · 전액 부담");
 note(s,(gun?"총통":goBak?"고박":"스톱")+" · "+s.results[w]+"점")
}
function next(s:Round){
 if(s.seats.every(p=>!p.hand.length&&!p.skip)){finish(s,-1);return}
 do{s.actor=(s.actor+1)%s.seats.length}while(!s.seats[s.actor]!.hand.length&&!s.seats[s.actor]!.skip);
 s.stage="card";s.hit=[];s.first=-1;s.chosen=-1;s.drawn=false;s.steals=0
}
function settle(s:Round){
 const p=s.seats[s.actor]!;
 if(!s.floor.length&&s.seats.some(q=>q.hand.length||q.skip)){s.steals++;note(s,"쓸")}
 for(let i=0;i<s.steals;i++)for(const q of s.seats)if(q!==p){
 const v=q.pile.find(c=>pi(c)===1)??q.pile.find(c=>pi(c)===2);
 if(v!==undefined){take(q.pile,v);p.pile.push(v)}
 }
 const a=score(p.pile);
 if(a.birds||a.sets.length)s.events.push([a.birds?"고도리":"",...a.sets].filter(Boolean).join(" · "));
 if(a.total>=p.threshold){
 if(!p.hand.length&&!p.skip){finish(s,s.actor);return}
 s.stage="go";note(s,a.total+"점 · 고 또는 스톱");return
 }
 next(s)
}
function flip(s:Round){
 s.drawn=true;
 while(s.deck.length){
 const c=s.deck.pop()!;
 if(c>=48){s.seats[s.actor]!.pile.push(c);s.steals++;note(s,"보너스 쌍피");continue}
 resolve(s,c);return
 }
 throw Error("STALE")
}
function resolve(s:Round,c:number,target?:number){
 const p=s.seats[s.actor]!,match=same(s.floor,c);
 if(match.length===2&&target===undefined){
 s.chosen=c;s.choices=match;s.stage="target";note(s,month(c)+"월 · 가져올 패 선택");return
 }
 const hits=match.length===2?[target!]:match;
 if(!s.drawn){
 s.first=c;s.hit=hits;
 for(const v of hits)take(s.floor,v);
 if(!hits.length)s.floor.push(c);
 flip(s);return
 }
 s.events.push("뒤집기 · "+cardName(c));
 const pair=s.first>=0&&month(c)===month(s.first);
 if(pair&&s.hit.length===1&&!hits.length){
 s.floor.push(s.first,...s.hit,c);note(s,"뻑")
 }else{
 if(s.hit.length)p.pile.push(s.first,...s.hit);
 if(s.hit.length===3||hits.length===3){s.steals++;note(s,"뻑 먹기")}
 if(!hits.length)s.floor.push(c);
 else{
 for(const v of hits)take(s.floor,v);
 p.pile.push(c,...hits);
 if(pair){s.steals++;note(s,s.hit.length?"따닥":"쪽")}
 }
 }
 s.hit=[];s.chosen=-1;s.choices=[];settle(s)
}
export function move(s:Round,m:Move){
 const p=s.seats[s.actor]!,c=m.card!;
 check(s.stage!=="end");
 if(s.stage==="go"){
 check(m.op==="go"||m.op==="stop");
 if(m.op==="stop")finish(s,s.actor);
 else{p.threshold=score(p.pile).total+1;s.lastGo=s.actor;note(s,++p.go+"고");next(s)}
 }else if(s.stage==="target"){
 check(m.op==="target"&&s.choices.includes(c));s.choices=[];resolve(s,s.chosen,c)
 }else if(m.op==="skip"){
 check(p.skip>0);p.skip--;note(s,"폭탄 추가 뒤집기");flip(s)
 }else{
 check(p.hand.includes(c));
 const trip=same(p.hand,c),mat=same(s.floor,c);
 if(m.op==="bomb"||m.op==="shake"){
 check(trip.length===3&&mat.length===(m.op==="bomb"?1:0)&&!p.declared.includes(month(c)));
 p.declared.push(month(c))
 }else check(m.op==="play");
 if(m.op==="bomb"){
 for(const v of trip)take(p.hand,v);
 take(s.floor,mat[0]!);p.pile.push(...trip,...mat);p.skip+=2;s.steals++;note(s,month(c)+"월 폭탄");flip(s)
 }else{
 take(p.hand,c);note(s,cardName(c)+(m.op==="shake"?" 흔들기":""));resolve(s,c)
 }
 }
 s.rev++;
}
export function automatic(s:Round):Move{
 if(s.stage==="go")return {op:"stop"};
 if(s.stage==="target")return {op:"target",card:s.choices[0]};
 const p=s.seats[s.actor]!;
 if(!p.hand.length)return {op:"skip"};
 return {op:"play",card:p.hand.find(x=>same(s.floor,x).length)||p.hand[0]}
}
export function publicRound(s:Round,index:number){
 const {deck,seats,...rest}=s;
 return {...rest,remaining:deck.filter(c=>c<48).length,seats:seats.map((p,i)=>({...p,count:p.hand.length,hand:i===index?p.hand:[]}))}
}
