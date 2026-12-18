import {useState,useEffect,useRef} from "react";
import {names,stages,begin,play,info,visible} from "@/lib/game/arenaSeotda";
import {bestCombo} from "@/lib/game/sutda3Rules";
import {evaluateSutda2} from "@/lib/game/sutda2Rules";
import {DORI_DECK,doriShuffle,doriBestMake,validateDoriMake,doriMonthOf} from "@/lib/game/dori/doriRules";
import {DORI_GRADES} from "@/lib/game/dori/doriRooms";
import {Face} from "./Face";
import {DealerPortrait} from "./DealerPortrait";
import {recordPractice} from "./GuestHub";
import {Replay,sound} from "./PlayTools";
import "./felt.css";

const pts=(x:number)=>x.toLocaleString("ko-KR",{maximumFractionDigits:3})+"P";
export function Felt({room:r,game,dealer,seconds,move,busy,solo=false}:any){
 const me=r.players.find((p:any)=>p.me),f=r.flow,wait=r.phase==="wait",end=r.phase==="end";
 const slots=({6:[0,1,2,3,4,5],4:[0,1,3,5],3:[0,2,4],2:[0,3]} as any)[r.max];
 const turn=r.players.find((p:any)=>p.pos===f?.turnSeat);
 return <div className="felt" data-playing={!!(f&&!end)} aria-label="게임 테이블">
 {slots.map((slot:number,i:number)=>{
   const pos=((me?.pos??1)-1+i)%r.max+1,p=r.players.find((x:any)=>x.pos===pos);
   const cls="chair chair"+slot;
   if(!p)return wait?<button key={pos} className={cls+" vacant"} disabled={busy} onClick={()=>move(pos)}><b>＋</b>{pos}번 착석</button>:<div key={pos} className={cls+" empty"}>{pos}번</div>;
   const show=end&&p.hand.length&&!p.folded;
   return <div key={pos} className={cls+(p.me?" mine":"")+(turn===p||p.won?" lit":"")+(p.folded?" out":"")}>
    <strong>{p.pos} · {p.me?"나":p.name}{p.pos===f?.dealer?" 先":!solo&&r.players[0]===p?" ♛":""}</strong>
    {!wait&&<div className="handstrip">{Array.from({length:p.count??r.n},(_,k)=>{
      const card=show?p.hand[k]:k===0?p.open:null;
      return card?<Face id={card} key={k}/>:<i key={k}/>;
    })}</div>}
    <small>{end?(p.won?"승리 · ":"")+p.label:wait?p.idle?"접속 끊김":p.away?"자리 비움":p.ready||r.players[0]===p?"준비 완료":"대기 중":p.folded?"다이":turn===p?(p.me?"내 차례":"행동 중"):f?.turnSeat?p.last||"대기":p.done?"완료":"선택 중"}</small>
    {p.credit!=null&&!end&&<em>{pts(p.credit)}</em>}
   </div>
 })}
 <div className="felt-center">
  <div className="aa-dealer"><DealerPortrait game={game} custom={dealer}/></div>
  <b>{wait?"착석 "+r.players.length+" / "+r.max:end?"최종 팟":f?stages[f.stage as keyof typeof stages]:game===2?["아침","점심","저녁"][r.step]:"도리짓고땡"}</b>
  <strong>{wait?"ANGEL ARENA":pts(f?.pot??r.trial?.pot??r.players.length*1000)}</strong>
  {!wait&&!end&&<span>{f?.rematch?"재경기 "+f.rematch+" · ":""}{seconds}초</span>}
  {f?.turnSeat&&<span>현재 {pts(f.bet)}</span>}
 </div>
 </div>
}
export function Decision({room:r,send,busy}:any){
 const [picked,set]=useState<string[]>([]),me=r.players.find((p:any)=>p.me),f=r.flow;
 const open=f.stage==="open",pair=f.stage==="pair",squeeze=f.stage==="squeeze",bet=f.turnSeat!=null;
 const make=f.stage==="make",dori=r.n===5,combos=make?doriBestMake(me.hand):null;
 const select=open||pair||make,enabled=select&&!me.done&&!busy&&!me.folded;
 const mine=f.turnSeat===me.pos,limit=make?3:open?1:2;
 const title=me.folded?"다이 · 이번 판 관전 중":bet?mine?"내 차례":f.turnSeat+"번 자리 차례":me.done?"다른 자리 대기 중":open?"상대에게 보여줄 패 한 장을 고르세요":pair?"승부패 두 장을 고르세요":make?combos?.made?"세 장의 합을 10 · 20 · 30으로 맞추세요":"짓기 불가 · 황":"두 번째 패를 눌러 확인하세요";
 const match=dori&&me.hand.length===5?validateDoriMake(me.hand,me.selected??picked):null;
 const pairCards=pair?picked:me.hand;
 return <div className="decision">
 <div className="decision-title"><span>{me.pos}번 · 나 {pts(me.credit)}</span>　{title} {match?.ok&&<b>{match.hand?.label} · {match.makeTotal}짓기</b>} {pairCards.length===2&&!me.folded&&(!squeeze||me.done)&&<b>{evaluateSutda2(pairCards).name}</b>}</div>
 <div className="mycards" aria-label="내 자리의 패">{me.hand.map((id:string,i:number)=>{
   const back=squeeze&&!me.done&&i===1;
   return <button key={id} disabled={!!(make&&!combos?.made)||!enabled&&!(back&&!busy&&!me.folded)} aria-pressed={(me.selected??picked).includes(id)} aria-label={back?"두 번째 패 쪼기":undefined}
     onClick={()=>back?send("pick",{pick:[]}):set(picked.includes(id)?picked.filter(x=>x!==id):[...picked,id].slice(-limit))}>
     {back?<span className="squeeze">쪼기</span>:<Face id={id}/>}
     {dori&&<small>{doriMonthOf(id)}월</small>}{id===me.open&&<small>공개</small>}</button>
 })}</div>
 {make&&combos?.made&&!me.done&&!me.folded&&<div className="at-combos">{combos.combos.map((c,i)=><button key={i} onClick={()=>set(c.selected)}>{c.selected.map(doriMonthOf).join("+")} · {c.hand.label}</button>)}</div>}
 {select&&!me.done&&!me.folded&&<div className="at-tools">{pair&&<button onClick={()=>set(bestCombo(me.hand)??[])}>자동 선택</button>}
 <button className="aa-go" disabled={busy||(make?!!combos?.made&&!match?.ok:picked.length!==limit)} onClick={()=>send("pick",{pick:picked})}>{open?"공개패 확정":make?combos?.made?"짓기 확정":"황 확인":"승부패 확정"}</button></div>}
 {bet&&<div className="movebar">{Object.entries(names).map(([move,label])=>{
   const option=f.actions.find((x:any)=>x.move===move);
   return <button key={move} disabled={busy||!option} onClick={()=>{if(move!=="all_in"||confirm(pts(option.cost)+" 모의 올인을 할까요?"))send("bet",{move})}}>{label}<small>{option?.cost?pts(option.cost):" "}</small></button>
 })}</div>}
 </div>
}

const deck=()=>doriShuffle(DORI_DECK);
export function PracticeSeotda({guest,dealer,game}:{guest:boolean;dealer?:string;game:number}){
 const [grade,choose]=useState("beginner");
 const [n,size]=useState(game?5:3),[round,set]=useState<any>(),[time,tick]=useState(0);
 const previous=useRef<any>(null);
 function start(count:number){
   size(count);
   const t:any={grade,n:count,players:["나","연습 상대"].map((name,i)=>({id:String(i),pos:i+1,name})),log:[],dealer:round?.dealer};
   begin(t,deck());set(t);sound("deal");
 }
 function act(action:string,extra:any={},id="0"){
   const t=structuredClone(round);
   if(!t||t.phase!=="play")return;
   try{play(t,id,{turn:t.turn,action,...extra},deck)}catch{return}
   if(t.phase==="end"){
     const p=t.players[0];if(p.won)sound("win");
     if(guest)recordPractice(game,p.won?1:-1,p.label);
     previous.current=t;
   }
   set(t);
 }
 useEffect(()=>{
  if(round?.phase!=="play")return;
  const bot=round.players[1],f=info(round,"1"),v=visible(round,bot,"1",false);
  const update=()=>{const left=Math.max(0,Math.ceil((round.deadline-Date.now())/1000));tick(left);if(!left)act("tick")};
  const timer=setInterval(update,500);update();
  const ai=setTimeout(()=>{
    if(f.turnSeat===2){
      const moves=f.actions.map(x=>x.move);
      const move=moves.includes("check")?(Math.random()<.35&&moves.includes("ping")?"ping":"check"):"call";
      act("bet",{move},"1");
    }else if(!f.turnSeat&&!v.done)act("pick",{pick:f.stage==="make"?doriBestMake(bot.hand).combo?.selected??[]:f.stage==="pair"?bestCombo(bot.hand):[bot.hand[0]]},"1");
  },850);
  return()=>{clearInterval(timer);clearTimeout(ai)};
 },[round]);
 const r=round?{phase:round.phase,n:round.n,max:2,flow:info(round,"0"),players:round.players.map((p:any)=>({pos:p.pos,name:p.name,me:p.pos===1,label:p.label,won:p.won,...visible(round,p,"0",round.phase==="end")}))}:
 {max:2,phase:"wait",players:[{name:"나",me:true,pos:1,ready:true},{name:"연습 상대",pos:2,ready:true}]};
 return <div className="aa-box at-table seat-table">
 <div className="aa-tabs">{game?DORI_GRADES.map(g=><button key={g.id} disabled={r.phase==="play"} aria-pressed={grade===g.id} onClick={()=>choose(g.id)}>{g.name} · {pts(g.ante)}</button>):[2,3].map(x=><button key={x} disabled={r.phase==="play"} aria-pressed={x===n} onClick={()=>size(x)}>{x}장 섯다</button>)}</div>
 <Felt room={r} game={game} dealer={dealer} seconds={time} solo/>
 {r.phase==="play"?<Decision key={round.turn} room={r} send={act}/>:<>
 {r.phase==="end"&&<h3>{r.players[0].won?"승리":"패배"} · {r.players[0].label}</h3>}
 <button className="aa-go" onClick={()=>start(n)}>{round?"다음 판":"연습 시작"}</button></>}
 <p>모의 포인트 · 잔액 변동 없음</p>
 {previous.current&&<details><summary>직전 판 다시보기</summary><Replay players={previous.current.players.map((p:any)=>({...p,...visible(previous.current,p,"0",true)}))} log={previous.current.log}/></details>}
 </div>
}
