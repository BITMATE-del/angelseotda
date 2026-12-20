import {pointTier} from "@/lib/game/pointTiers";
import {useTableMotion} from "./useTableMotion";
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
 const slots=({5:[0,2,3,4,5],6:[0,1,2,3,4,5],4:[0,2,3,4],3:[0,3,4],2:[0,3]} as any)[r.max];
 const turn=r.players.find((p:any)=>p.pos===f?.turnSeat);
 const call=f?.actions?.find((x:any)=>x.move==="call");
 const mine=me&&turn===me;
 const title=game===0?r.n+"장 섯다":game===1?"도리짓고땡":"바둑이";
 const stage=wait?"대기 중":end?"게임 결과":f?stages[f.stage as keyof typeof stages]:game===2?["아침","점심","저녁"][r.step]:"패 선택";
 const pot=f?.pot??r.trial?.pot??r.players.filter((x:any)=>!x.watching).length*(r.tier?pointTier(game,r.tier).ante:1000);
 const feed=r.log?.length?r.log:r.players.filter((x:any)=>x.last).map((x:any)=>(x.me?"나":x.name)+" · "+x.last);
 const winner=r.players.filter((x:any)=>x.won).map((x:any)=>x.me?"나":x.name).join(", ");
 const winners=r.players.filter((p:any)=>p.won);
 const result=!end?"":!me||me.watching?"show":!me.won?"loss":winners.length===1?"win":winners.length===r.players.filter((p:any)=>!p.watching).length?"tie":"shared";
 const verdict=({show:"결과 공개",win:"승리",loss:"패배",tie:"무승부",shared:"공동 승리"} as Record<string,string>)[result];
 const spotlight=result==="win"||result==="shared";
 const cue=wait?(r.deadline?"잠시 후 시작":""):end?verdict:f?.rematch&&f.stage==="first"?"재경기":mine?"내 차례":stage;
 const pause=f?.stage==="gusa";
 const paid=end&&winners.length===1&&r.trial!=null;
 const urgent=!pause&&!end&&!wait&&seconds!=null&&seconds<=5&&seconds>0&&me&&!me.watching&&!me.folded&&(mine||(!turn&&!me.done));
 const duration=pause?5:wait?4:f?.stage==="squeeze"?8:["open","pair"].includes(f?.stage)?15:20;
 const tableRef=useTableMotion(r,pot);
 const ready=r.players.filter((p:any)=>p.ready&&!p.away).length;
 return <div ref={tableRef} className="felt" data-outcome={result} data-urgent={!!urgent} data-state={r.phase} data-seats={r.max} data-solo={solo} aria-label="게임 테이블">
 <div className="table-particles" aria-hidden="true"/>
 <div className="engrave" aria-hidden="true"><i/><i/><i/><i/></div>
 <div className="table-brand" aria-live="polite">
 {end?<div className="round-seal" data-special={spotlight&&/광땡|장땡|메이드/.test(winners[0]?.label??"")}>
 {spotlight&&<div className="victory-rays" aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i} style={{transform:"rotate("+i*20+"deg)"}}/>)}</div>}
 <svg viewBox="0 0 180 34" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
 <path d="M3 6l52 5 15 13-23-6m-31-5 24 6 15 9m122-22-52 5-15 13 23-6m31-5-24 6-15 9"/>
 {spotlight?<path d="M76 26l-5-19 12 9 7-13 7 13 12-9-5 19zM77 31h26" fill="#ffda75"/>:<path d="M90 3l14 14-14 14-14-14zM82 17h16"/>}</svg>
 <b>{verdict}</b><span>{result==="loss"?"승자 · ":""}{winners[0]?.label||title}</span>
 </div>:<>
 <svg viewBox="0 0 220 42" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 18h45l26 9h15M218 18h-45l-26 9h-15M29 25h19l19 7h23M191 25h-19l-19 7h-23M81 8l19 6-3 6-12-5 14 16M139 8l-19 6 3 6 12-5-14 16M98 35l12-32 12 32-12-8z"/><path d="M110 16l-3 7h6z" fill="currentColor"/></svg>
 <b>{title}</b><span>ANGEL ARENA</span>
 {cue&&!pause&&<div aria-hidden="true" className="round-cue" key={[f?.rematch,stage,cue].join("-")}>{cue}</div>}
 </>}</div>
 {slots.map((slot:number,i:number)=>{
   const pos=((me?.pos??1)-1+i)%r.max+1,p=r.players.find((x:any)=>x.pos===pos);
   const cls="chair chair"+slot;
   if(!p)return wait?<button key={pos} className={cls+" vacant"} disabled={busy} onClick={()=>move(pos)}><b>＋</b>{pos}번 착석</button>:<div key={pos} className={cls+" empty"}>{pos}번 · 빈자리</div>;
   const show=end&&p.hand.length&&!p.folded;
   const status=p.left?"퇴장":p.watching?"관전 중":pause?"재경기 대기":end?(p.won?"승리 · ":"")+p.label:wait?p.idle?"접속 끊김":p.away?"자리 비움":p.ready?"준비 완료":"대기 중":p.folded?"다이":turn===p?(p.me?"내 차례":"행동 중"):f?.turnSeat?p.last||"대기":p.done?"완료":"선택 중";
   return <div key={pos} data-pos={pos} data-ready={!!(wait&&p.ready)} className={cls+(p.me?" mine":"")+(turn===p||p.won?" lit":"")+(p.folded?" out":"")}>
    <div className="identity">
    <div className="bust">{p.me||solo?<DealerPortrait game={p.me?game:(game+1)%3} custom={p.me?dealer:undefined}/>:<span>{p.portrait||p.name.slice(0,1)}</span>}
    <b>{p.pos===f?.dealer?"선":p.pos+"번"}</b></div>
    <strong>{p.me?"나":p.name}</strong>
    {p.credit!=null&&<em>{pts(p.credit)}</em>}
    </div>
    {(!p.me||end||wait||p.watching)&&<div className="held">
    {!wait&&!p.watching&&<div className="handstrip" key={end?"reveal":"deal"}>{Array.from({length:p.count??r.n},(_,k)=>{
      const card=show?p.hand[k]:k===0?p.open:null;
      return card?<Face id={card} key={k}/>:<i key={k}/>;
    })}</div>}
    <small key={status} className="seat-action" data-move={p.last?.split(" ")[0]}>{status}</small></div>}
   </div>
 })}
 <div className="bank" data-pause={pause}>
 {pause?<div className="gusa-banner">
  <div role="alert"><b>94 구사 발동</b><span>{game===1?"도리짓고땡":"2장 섯다"} 재경기</span></div>
  <strong className="pot-amount">이월 {pts(pot)}</strong>
  <time>{Math.min(5,seconds??5)}초 후 시작</time>
 </div>:<>
 {seconds!=null&&!end&&(!wait||!!r.deadline)&&<div className="turn-track" aria-hidden="true"><i style={{transform:"scaleX("+Math.max(0,Math.min(1,seconds/duration))+")"}}/></div>}
 <div className="stage"><i/>{f?.rematch?"재경기 "+f.rematch+" · ":""}{wait&&r.deadline?"시작까지":stage}{(!wait&&!end||!!(wait&&r.deadline))&&seconds!=null&&<time key={seconds}>{seconds}초</time>}</div>
 <div className="pot"><span>{paid?"승자 지급":wait?"착석":solo&&game===2?"교환":"총 팟"}</span><strong key={pot} className="pot-amount">{paid?pts(r.trial.net):wait?r.players.length+" / "+r.max:solo&&game===2?Math.min(3,r.step+1)+" / 3":pts(pot)}</strong></div>
 <div className="owe"><span>{paid?"수수료":wait&&!solo?"준비":wait?"방식":end?"승자":mine?"콜 비용":f?.turnSeat?"현재 베팅":"진행"}</span><b>{paid?pts(r.trial.fee):wait?(solo?"혼자 연습":ready+"명"):end?winner:mine?pts(call?.cost??0):f?.turnSeat?pts(f.bet):stage}</b></div>
 </>}
 </div>
 {solo&&<aside className="shoe" aria-label="카드 더미"><i/><i/><i/><span>DECK</span></aside>}
 <aside className="ticker"><strong>{end?"게임 결과":wait?"테이블 안내":"진행 기록"}</strong>
 {wait?<span>{solo?"연습 상대와 1:1":ready>=2?"곧 시작합니다":"2명 준비 시 자동 시작"}</span>:end?<><span>{winner} 승리</span>{r.trial&&<span>총 팟 {pts(r.trial.pot)}</span>}</>:<>
 {feed.slice(-3).map((v:string,i:number)=><span key={i}>{v}</span>)}
 {!feed.length&&<span>{stage}</span>}</>}
 </aside>
 <details className="pocket"><summary>기록</summary><div>{feed.length?feed.slice(-5).map((x:string,i:number)=><p key={i}>{x}</p>):stage}</div></details>
 </div>
}
export function Decision({room:r,send,busy}:any){
 const [picked,set]=useState<string[]>([]),me=r.players.find((p:any)=>p.me),f=r.flow;
 if(f.stage==="gusa")return <div className="decision"><div className="mycards" aria-hidden="true"/><div className="decision-title">94 구사 · 팟을 이월하고 {r.n===5?"도리짓고땡":"2장 섯다"}로 다시 시작합니다</div></div>;
 const open=f.stage==="open",pair=f.stage==="pair",squeeze=f.stage==="squeeze",bet=f.turnSeat!=null;
 const make=f.stage==="make",dori=r.n===5,combos=make?doriBestMake(me.hand):null;
 const select=open||pair||make,enabled=select&&!me.done&&!busy&&!me.folded;
 const mine=f.turnSeat===me.pos,limit=make?3:open?1:2;
 const title=me.folded?"다이 · 이번 판 관전 중":bet?mine?"내 차례":f.turnSeat+"번 자리 차례":me.done?"다른 자리 대기 중":open?"상대에게 보여줄 패 한 장을 고르세요":pair?"승부패 두 장을 고르세요":make?combos?.made?"세 장의 합을 10 · 20 · 30으로 맞추세요":"짓기 불가 · 황":"두 번째 패를 눌러 확인하세요";
 const match=dori&&me.hand.length===5?validateDoriMake(me.hand,me.selected??picked):null;
 const pairCards=pair?picked:me.hand;
 return <div className="decision">
 <div className="decision-title">{title} {match?.ok&&<b>{match.hand?.label} · {match.makeTotal}짓기</b>} {pairCards.length===2&&!me.folded&&(!squeeze||me.done)&&<b>{evaluateSutda2(pairCards).name}</b>}</div>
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
   return <button key={move} data-action={move} disabled={busy||!option} onClick={()=>{if(move!=="all_in"||confirm(pts(option.cost)+(r.points?" 게임 포인트를 올인할까요?":" 모의 올인을 할까요?")))send("bet",{move})}}>{label}<small>{option?.cost?pts(option.cost):" "}</small></button>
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
    if(f.stage==="gusa")return;
    if(f.turnSeat===2){
      const moves=f.actions.map(x=>x.move);
      const move=moves.includes("check")?(Math.random()<.35&&moves.includes("ping")?"ping":"check"):"call";
      act("bet",{move},"1");
    }else if(!f.turnSeat&&!v.done)act("pick",{pick:f.stage==="make"?doriBestMake(bot.hand).combo?.selected??[]:f.stage==="pair"?bestCombo(bot.hand):[bot.hand[0]]},"1");
  },850);
  return()=>{clearInterval(timer);clearTimeout(ai)};
 },[round]);
 const r=round?{phase:round.phase,log:round.log,trial:round.trial,n:round.n,max:2,flow:info(round,"0"),players:round.players.map((p:any)=>({pos:p.pos,name:p.name,me:p.pos===1,label:p.label,won:p.won,...visible(round,p,"0",round.phase==="end")}))}:
 {max:2,phase:"wait",n,players:[{name:"나",me:true,pos:1,ready:true},{name:"연습 상대",pos:2,ready:true}]};
 return <div className="aa-box at-table seat-table solo-table">
 <div className="aa-tabs">{game?DORI_GRADES.map(g=><button key={g.id} disabled={r.phase==="play"} aria-pressed={grade===g.id} onClick={()=>choose(g.id)}>{g.name} · {pts(g.ante)}</button>):[2,3].map(x=><button key={x} disabled={r.phase==="play"} aria-pressed={x===n} onClick={()=>size(x)}>{x}장 섯다</button>)}</div>
 <Felt room={r} game={game} dealer={dealer} seconds={time} solo/>
 {r.phase==="play"?<Decision key={round.turn} room={r} send={act}/>:<>
 {r.phase==="end"&&<h3>{r.players.every((x:any)=>x.won)?"무승부":r.players[0].won?"승리":"패배"} · {r.players[0].label}</h3>}
 {r.trial&&<p>총 팟 {pts(r.trial.pot)} · 수수료 {pts(r.trial.fee)} · 승자 지급 {pts(r.trial.net)}</p>}
 <button className="aa-go" onClick={()=>start(n)}>{round?"다음 판":"연습 시작"}</button></>}
 <p>모의 포인트 · 잔액 변동 없음</p>
 {previous.current&&<details><summary>직전 판 다시보기</summary><Replay players={previous.current.players.map((p:any)=>({...p,...visible(previous.current,p,"0",true)}))} log={previous.current.log}/></details>}
 </div>
}
