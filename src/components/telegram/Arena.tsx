import { useEffect, useState, type ReactNode } from "react";
import { SUTDA_CARDS } from "@/data/sutdaCards";
import { doriBestMake, doriShuffle, doriWinners, DORI_DECK } from "@/lib/game/dori/doriRules";
import { compareHands, evaluateSutda2 } from "@/lib/game/sutda2Rules";
import "./arena.css";

const games = [
  {name:"섯다", en:"SEOTDA", hint:"세 장 중 두 장을 선택하세요"},
  {name:"도리짓고땡", en:"DORI", hint:"세 장의 합을 10, 20, 30으로 맞추세요"},
  {name:"바둑이", en:"BADUGI", hint:"아침 · 점심 · 저녁, 세 번의 교환"}
];
const rank = (id:string) => Number(id)%13+1;
const suit = (id:string) => Math.floor(Number(id)/13);
const pip = (v:number) => " A23456789TJQK"[v] === "T" ? "10" : " A23456789TJQK"[v];

function low(cards:string[]) {
  let keep:string[] = [], score = 0;
  for(let mask=1;mask<16;mask++){
    const part=cards.filter((_,i)=>mask & (1<<i));
    if(new Set(part.map(rank)).size!==part.length || new Set(part.map(suit)).size!==part.length) continue;
    const value=part.length*16384-part.reduce((n,c)=>n+2**rank(c),0);
    if(value>score){score=value;keep=part}
  }
  const ranks=keep.map(rank).sort((a,b)=>b-a).map(pip);
  return {score,keep,label:["","한 장","두 장","베이스","메이드"][keep.length]+" · "+ranks.join(" ")}
}

function Face({id}:{id:string}){
  const card=SUTDA_CARDS.find(c=>c.id===id);
  if(card) return <img className="aa-face" src={card.assetUrl} alt={card.name}/>;
  const symbol="♠♥♣♦"[suit(id)];
  return <span className="aa-face" style={{color:suit(id)%2?"#ab2931":"#192336"}}>{pip(rank(id))}<b>{symbol}</b></span>
}

function deal(game:number){
  const n=[3,5,4][game]!;
  const deck=doriShuffle(game===2?Array.from({length:52},(_,i)=>String(i)):DORI_DECK);
  return {mine:deck.splice(0,n),cpu:deck.splice(0,n),deck,step:0};
}

function Practice({game}:{game:number}){
  const [round,setRound]=useState(()=>deal(game));
  const [picked,pick]=useState<string[]>([]);
  const {mine,cpu,step}=round;
  const draw=game===2;
  const over=step===(draw?3:1);
  const limit=[2,3,4][game]!;
  const options=game===1?doriBestMake(mine):null;
  const combo=options?.combos.find(c=>c.selected.every(id=>picked.includes(id)));
  const valid=draw || (game===0?picked.length===2:!options?.made || !!combo);
  function advance(){
    if(draw){
      const deck=round.deck.slice();
      const keep=low(cpu).keep;
      const swap=()=>deck.shift()!;
      setRound({deck,step:step+1,mine:mine.map(c=>picked.includes(c)?swap():c),cpu:cpu.map(c=>keep.includes(c)?c:swap())});
      pick([]);
    }else setRound({...round,step:1});
  }
  function result(){
    if(draw){
      const a=low(mine),b=low(cpu);
      return {me:a.label,other:b.label,diff:a.score-b.score};
    }
    if(game===0){
      const a=evaluateSutda2(picked);
      const b=cpu.map((_,i)=>evaluateSutda2(cpu.filter((_,j)=>i!==j))).sort((x,y)=>y.score-x.score)[0]!;
      const w=compareHands([a,b]);
      return {me:a.name,other:b.name,diff:w.length>1?0:w[0]===0?1:-1};
    }
    const best=doriBestMake(cpu);
    const a={...(combo?.hand??options!.hand),makeTotal:combo?.makeTotal};
    const b={...best.hand,makeTotal:best.combo?.makeTotal};
    const w=doriWinners([a,b]);
    return {me:a.label+(a.makeTotal?" · "+a.makeTotal+"짓기":""),other:b.label+(b.makeTotal?" · "+b.makeTotal+"짓기":""),diff:w.length>1?0:w[0]===0?1:-1};
  }
  const verdict=over?result():null;
  return <article className="aa-practice">
    <div className="aa-dealer"><i className="aa-photo" style={{backgroundPositionX:game*50+"%"}}/><small>컴퓨터</small></div>
    <div className="aa-hand">{cpu.map(id=>over?<Face key={id} id={id}/>:<i key={id} className="aa-face"/>)}</div>
    <div aria-live="polite">{verdict?<><p>{verdict.other}</p><h2>{verdict.diff===0?"무승부":verdict.diff>0?"승리":"패배"}</h2><p>{verdict.me}</p></>:
      <><h2>{draw?["아침","점심","저녁"][step]:games[game]!.name}</h2>
      <p>{draw?"교환할 패를 고르세요":options&&!options.made?"짓기가 불가능해 황입니다":games[game]!.hint}</p></>}</div>
    <div className="aa-hand">{mine.map(id=><button key={id} disabled={over} aria-pressed={picked.includes(id)} onClick={()=>pick(picked.includes(id)?picked.filter(c=>c!==id):[...picked.slice(1-limit),id])}>
      <Face id={id}/>{!draw&&<small>{SUTDA_CARDS.find(c=>c.id===id)?.month}월</small>}
    </button>)}</div>
    {!over&&draw&&<p>{low(mine).label} · 숫자와 무늬가 모두 다르고 낮을수록 유리해요. A가 가장 낮아요.</p>}
    {!over&&options?.made&&picked.length===3&&!combo&&<p>세 장의 합을 다시 확인하세요</p>}
    {over?<button className="aa-go" onClick={()=>{setRound(deal(game));pick([])}}>한 판 더</button>:
      <button className="aa-go" disabled={!valid} onClick={advance}>{draw?(picked.length?picked.length+"장 교환":"그대로 유지"):"승부 확인"}</button>}
  </article>
}

export function Arena({children,choose,identity,busy,accountPanel,toggleAccount}:{accountPanel:ReactNode;toggleAccount:()=>void;children:ReactNode;choose:(dori:boolean)=>void;identity:string;busy:boolean}){
  const [game,select]=useState<number|null>(null);
  const [rooms,open]=useState(false);
  useEffect(()=>{
    function sync(){
      const [slug,tab]=location.hash.slice(1).split("/");
      const i=games.findIndex(g=>g.en.toLowerCase()===slug);
      select(i<0?null:i);
      open(i>=0&&i<2&&tab==="rooms");
      if(i>=0)choose(i===1);
      window.scrollTo(0,0);
    }
    sync();window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  useEffect(()=>{
    if(!accountPanel)return;
    const dlg=document.querySelector<HTMLDialogElement>(".aa-dialog");
    if(dlg&&!dlg.open)dlg.showModal();
    return ()=>dlg?.close();
  },[Boolean(accountPanel)]);
  const current=game===null?null:games[game];
  return <main className="aa"><div className={game===null?"aa-inner aa-lobby":"aa-inner"}>
    <header><a href="/" aria-label="엔젤아레나 홈"><strong><svg width="38" height="32" viewBox="0 0 44 36" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 31 22 5l12 26-12-6zM3 9l11 4-2 4-7-3m3 5 3 1M41 9l-11 4 2 4 7-3m-3 5-3 1M22 15l2 5-2 2-2-2Z"/></svg>ANGEL <em>ARENA</em></strong></a><button className="aa-login" onClick={toggleAccount}>{identity}</button></header>
    {accountPanel&&<dialog className="aa-dialog" aria-label="회원 메뉴" onCancel={toggleAccount}><button aria-label="닫기" className="aa-close" onClick={toggleAccount}>×</button>{accountPanel}</dialog>}
    {game===null?<><div className="aa-title"><small>GAME LOUNGE</small><h1>엔젤아레나</h1></div><div className="aa-grid">
      {games.map((g,i)=><button key={g.en} className="aa-tile" onClick={()=>{location.hash=g.en.toLowerCase()}}>
        <span className="aa-photo" style={{backgroundPositionX:i*50+"%"}} aria-hidden="true"/>
        <small>{g.en}</small><h2>{g.name}</h2>
        <span className="aa-enter">입장하기 <span aria-hidden="true">⟶</span></span>
      </button>)}</div>
      <p>로그인 없이 바로 연습하거나, 섯다와 도리짓고땡에서 함께하기를 선택하세요.</p></>:
      <><nav><button disabled={busy} onClick={()=>{location.hash=""}}>← 로비</button><b>{current?.name}</b><small>{rooms?"대기방":"연습"}</small></nav>
      {game!==2&&<div className="aa-tabs"><button disabled={busy} aria-pressed={!rooms} onClick={()=>{location.hash=current!.en.toLowerCase()}}>혼자 연습</button><button disabled={busy} aria-pressed={rooms} onClick={()=>{location.hash=current!.en.toLowerCase()+"/rooms"}}>함께하기</button></div>}
      {rooms?children:<Practice game={game}/>}</>}
    </div></main>
}
