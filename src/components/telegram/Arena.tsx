import {TierPicker} from "./TierPicker";
import {Sponsors} from "./Sponsors";
import {Flower} from "./Flower";
import {ROOM_LIMITS as limits} from "@/lib/game/seatOrder";
import {Felt,PracticeSeotda} from "./Felt";
import {Community} from "./Community";

import {ArenaArt,Sections} from "./ArenaArt";
import {ArrowRight,ChevronRight,UsersRound,Volume2,History,LogIn,UserRound} from "lucide-react";
import {Hint,ordered,sound,bindProfile,Tools,Replay} from "./PlayTools";
import {Member} from "./Lounge";
import {request} from "./requests";
import {Face} from "./Face";
import {WebTables} from "./WebTables";
import {low} from "@/lib/game/arenaLow";
import { useEffect, useState, type ReactNode } from "react";
import { SUTDA_CARDS } from "@/data/sutdaCards";
import { doriBestMake, doriShuffle, doriWinners, DORI_DECK } from "@/lib/game/dori/doriRules";
import { compareHands, evaluateSutda2 } from "@/lib/game/sutda2Rules";
import "./arena.css";
import {GuestHub,recordPractice} from "./GuestHub";

const games = [
  {name:"섯다", en:"SEOTDA", hint:"2장 · 3장 섯다"},
  {name:"도리짓고땡", en:"DORI", hint:"세 장의 합을 10, 20, 30으로 맞추세요"},
  {name:"바둑이", en:"BADUGI", hint:"아침 · 점심 · 저녁, 세 번의 교환"},
  {name:"맞고",en:"MATGO",hint:"2인 · 7점"}, {name:"고스톱",en:"GOSTOP",hint:"3인 · 3점"}, {name:"윷놀이",en:"YUT",hint:"2~4인 · 말 4개"}
];
function deal(game:number,count=3){
  const n=[count,5,4][game]!;
  const deck=doriShuffle(game===2?Array.from({length:52},(_,i)=>String(i)):DORI_DECK);
  return {mine:deck.splice(0,n),cpu:deck.splice(0,n),deck,step:0};
}

function Practice({game,guest,dealer}:{game:number;guest:boolean;dealer?:string}){
  const [count,mode]=useState(3);
  const [sorted,sort]=useState(false);
  const [last,setLast]=useState<any>(null);
  const [exchanges,drawLog]=useState<number[]>([]);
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
    sound("deal");
    if(draw){
      const deck=round.deck.slice();
      const keep=low(cpu).keep;
      drawLog(old=>[...old,cpu.filter(id=>!keep.includes(id)).length]);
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
      const b=cpu.length===2?evaluateSutda2(cpu):cpu.map((_,i)=>evaluateSutda2(cpu.filter((_,j)=>i!==j))).sort((x,y)=>y.score-x.score)[0]!;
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
  useEffect(()=>{if(over&&verdict){if(verdict.diff>0)sound("win");if(guest)recordPractice(game,verdict.diff,verdict.me)}},[over]);
  function again(size=count){
    if(verdict)setLast([{name:"나",hand:mine,chosen:picked,label:verdict.me,won:verdict.diff>=0},{name:"컴퓨터",hand:cpu,label:verdict.other,won:verdict.diff<=0}]);
    sound("deal");mode(size);setRound(deal(game,size));pick([]);drawLog([]);
  }
  return <>{game===0&&<div className="aa-tabs">{[2,3].map(n=><button key={n} aria-pressed={n===count} onClick={()=>{if(count!==n)again(n)}}>{n}장 섯다</button>)}</div>}
  <article className="aa-practice at-table seat-table solo-table badugi-table">
    <Felt room={{n:4,max:2,phase:over?"end":"play",step,log:exchanges.map((n,i)=>["아침","점심","저녁"][i]+" · 상대 "+n+"장 교환"),players:[
     {pos:1,me:true,name:"나",hand:mine,won:over&&verdict!.diff>=0,label:verdict?.me},
     {pos:2,name:"연습 상대",hand:over?cpu:[],won:over&&verdict!.diff<=0,label:verdict?.other}
    ]}} game={game} dealer={dealer} solo/>
    <div className="decision">
    <div aria-live="polite">{verdict?<><p>{verdict.other}</p><h2 className="at-result">{verdict.diff===0?"무승부":verdict.diff>0?"승리":"패배"}</h2><p>내 패 · {verdict.me}</p><small>{draw?"유효한 카드 수가 같으면 높은 숫자부터 비교합니다.":game===1?"같은 족보는 짓기 합을 비교합니다.":"특수패 상성을 반영한 결과입니다."}</small></>:
      <><h2>{draw?["아침","점심","저녁"][step]:games[game]!.name}</h2>
      <p>{draw?"교환할 패를 고르세요":options&&!options.made?"짓기가 불가능해 황입니다":count===2?"두 장을 선택해 승부를 확인하세요":games[game]!.hint}</p></>}</div>
    <div className="mycards">{ordered(mine,draw&&sorted).map(id=><button key={id} disabled={over} aria-pressed={picked.includes(id)} onClick={()=>pick(picked.includes(id)?picked.filter(c=>c!==id):[...picked.slice(1-limit),id])}>
      <Face id={id}/>{!draw&&<small>{SUTDA_CARDS.find(c=>c.id===id)?.month}월</small>}
    </button>)}</div>
    {!over&&<Hint game={game} cards={mine} picked={picked} pick={pick} sort={()=>sort(!sorted)}/>}
    {!over&&draw&&<p> 숫자와 무늬가 모두 다르고 낮을수록 유리해요. A가 가장 낮아요.</p>}
    {!over&&options?.made&&picked.length===3&&!combo&&<p>세 장의 합을 다시 확인하세요</p>}
    {over?<button className="aa-go" onClick={()=>again()}>한 판 더</button>:
      <button className="aa-go" disabled={!valid} onClick={advance}>{draw?(picked.length?picked.length+"장 교환":"그대로 유지"):"승부 확인"}</button>}
  </div></article>{last&&<details className="aa-box"><summary>이전 연습 다시 보기</summary><Replay players={last}/></details>}</>
}

export function Arena({logout,user,children,choose,identity,busy,accountPanel,toggleAccount,signup,signedIn}:{logout:()=>void;user:any;signedIn:boolean;accountPanel:ReactNode;toggleAccount:()=>void;signup:()=>void;children:ReactNode;choose:(dori:boolean)=>void;identity:string;busy:boolean}){
  useEffect(()=>{bindProfile(user?.id)},[user?.id]);
  const [game,select]=useState<number|null>(null);
  const [rooms,open]=useState(false);
  const [hashGames,setGames]=useState(false);
  const [topic,setTopic]=useState("");
  const [page,setPage]=useState("");
  const [last,recent]=useState("");
  const [lobby,load]=useState<any>({options:{},counts:[],pending:true});
  const [index,rotate]=useState(0);
  const [alert,announce]=useState("");
  useEffect(()=>{
    const sync=(e:any)=>{if(Number.isFinite(e.detail))load((old:any)=>old.fundingBalance===e.detail?old:{...old,fundingBalance:e.detail})};
    window.addEventListener("fundingBalance",sync);
    return()=>window.removeEventListener("fundingBalance",sync);
  },[]);
  const opt=lobby.options;
  const online=lobby.counts.reduce((n:number,r:any)=>n+r.n,0);
  useEffect(()=>{
    let valid=true;
    const update=async()=>{
      if(document.hidden)return;
      try{
        const data=await request({action:"lobby",game});
        if(!valid)return;if(signedIn&&!data.authenticated){location.reload();return}load(data);
        if(data.options.notice&&data.options.popup==="1"&&sessionStorage.getItem("aaNotice")!==data.options.notice){
          announce(data.options.notice);sessionStorage.setItem("aaNotice",data.options.notice)
        }
      }catch{if(valid)load((old:any)=>({...old,pending:true}))}
    };
    void update();const timer=setInterval(update,25000);
    document.addEventListener("visibilitychange",update);
    return()=>{valid=false;clearInterval(timer);document.removeEventListener("visibilitychange",update)}
  },[game,signedIn]);
  useEffect(()=>{
    let timer=0;
    function rest(){
      clearInterval(timer);
      const n=Number(localStorage.getItem("arenaRest"));
      if([30,60,90].includes(n))timer=window.setInterval(()=>announce(n+"분이 지났어요. 잠시 쉬어 가세요."),n*60000)
    }
    rest();window.addEventListener("arena-rest",rest);
    const slider=setInterval(()=>rotate(x=>x+1),6500);
    return()=>{clearInterval(timer);clearInterval(slider);window.removeEventListener("arena-rest",rest)}
  },[]);
  const banners=(opt.banner||"카드를 골라 혼자 연습해 보세요|함께하기에서 친구를 초대할 수 있어요").split("|").filter(Boolean);
  const resume=games.find(x=>last.split("/")[0]===x.en.toLowerCase());
  useEffect(()=>{
    function sync(){
      const [slug,tab]=location.hash.slice(1).split("/");
      const i=games.findIndex(g=>g.en.toLowerCase()===slug);
      setGames(slug==="games");setTopic(tab||"");setPage(["friends","rank","me","events","board"].includes(slug!)?slug!:"");
      if(i>=0)localStorage.setItem("aaLast",slug+(tab==="rooms"?"/rooms":""));
      recent(localStorage.getItem("aaLast")||"");
      select(i<0?null:i);
      open(i>=0&&tab==="rooms");
      if(i>=0&&i<3)choose(i===1);
      if(slug==="games")requestAnimationFrame(()=>document.getElementById("games")?.scrollIntoView());else window.scrollTo(0,0);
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
  const active=page||(game!==null||hashGames?"games":"");
  const current=game===null?null:games[game];
  return <main className={game!==null&&game>=3?"aa ar flower-mode":"aa ar"} data-game={game??"home"} onClickCapture={e=>{if((e.target as Element).closest("button,a"))sound()}}><div className={game===null&&(!page||page==="me")?"aa-inner aa-lobby":"aa-inner"}>
    <header><a href="/" aria-label="엔젤아레나 홈">{opt.logo?<img src={opt.logo} className="at-logo" alt="ANGEL ARENA" referrerPolicy="no-referrer"/>:<strong><svg width="38" height="32" viewBox="0 0 44 36" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 31 22 5l12 26-12-6zM3 9l11 4-2 4-7-3m3 5 3 1M41 9l-11 4 2 4 7-3m-3 5-3 1M22 15l2 5-2 2-2-2Z"/></svg>ANGEL <em>ARENA</em></strong>}</a><div className="ar-nav"><Sections active={active}/></div><div className="at-user">{user&&<span>{lobby.fundingBalance==null?"—":Number(lobby.fundingBalance).toLocaleString("ko-KR")} P</span>}<button className="aa-login" onClick={toggleAccount}>{user?.photo?<img className="at-profile" src={user.photo} alt=""/>:user?<UserRound size={16}/>:<LogIn size={16}/>}<span>{identity}</span></button></div></header>
    {signedIn&&user?.id&&<Inbox key={user.id} uid={user.id} active={rooms?game:null}/>}
    {alert&&<aside role="alert" className="at-alert">{alert}<button onClick={()=>announce("")}>닫기</button></aside>}
    {accountPanel&&<dialog className="aa-dialog" aria-label="회원 메뉴" onCancel={toggleAccount}><button aria-label="닫기" className="aa-close" onClick={toggleAccount}>×</button>{accountPanel}</dialog>}
    {page==="events"||page==="board"?<Community key={page+":"+topic+":"+!!user} kind={page} topic={topic} user={user} login={toggleAccount}/>:page?(user?<><Member page={page} user={user} key={page+":"+user.id} section={topic} balance={lobby.fundingBalance} logout={logout}/>{page==="friends"&&<GuestHub signed page={page} login={toggleAccount} signup={signup} last={last} options={opt}/>}</>:<GuestHub key={page} page={page} login={toggleAccount} signup={signup} last={last} options={opt}/>):game===null?<><div className="sp-home"><section className="ar-hero">
       <ArenaArt/>
       <div><small>ANGEL ARENA</small><h1>한 판의 즐거움,<br/>엔젤아레나</h1>
       <a href={"#"+(resume?.en.toLowerCase()??"seotda")}>{resume?resume.name:"섯다"} 연습하기 <ArrowRight size={16}/></a></div>
      </section>
      {opt.emergency==="1"&&<div className="at-notice" role="status">전체 대전 긴급점검 중 · 진행 중인 판은 정상 종료됩니다.</div>}
      {opt.notice&&<div className="at-notice"><b>공지</b> {opt.notice}</div>}
      
      <div className="ar-heading" id="games"><h2>게임 라운지</h2><span><i/>{lobby.pending?"집계 중":"현재 "+online+"명 접속"}</span></div>
      <div className="aa-grid">
      {games.map((g,i)=><article key={g.en} className="ar-card">
      <a className="aa-tile" href={"#"+g.en.toLowerCase()} aria-label={g.name+" 연습하기"}>
        {opt["dealer"+i]?<img className="aa-photo custom" src={opt["dealer"+i]} referrerPolicy="no-referrer" alt=""/>:<span className="aa-photo" data-host={i} style={{backgroundPositionX:(i===5?50:i>=3?(i-3)*100:i*50)+"%"}} aria-hidden="true"/>}
        <small>{g.en}</small><h2>{g.name}</h2>
        <span className="ar-status"><UsersRound size={14}/>{(opt.emergency==="1"||opt["pause"+i]==="1")?"대전 점검 중":lobby.pending?"집계 중":(lobby.counts.find((x:any)=>x.game===i)?.n??0)+"명 접속"}</span>
      </a>
      <div className="ar-actions"><a href={"#"+g.en.toLowerCase()}>혼자 연습</a><a href={"#"+g.en.toLowerCase()+"/rooms"}>함께하기 <ChevronRight size={16}/></a></div>
      </article>)}</div><div className="sp-wings"><Sponsors options={opt} main rail/><Sponsors options={opt} rail/></div></div>
      <div className="ar-news"><button onClick={()=>rotate(index+1)}><Volume2 size={18}/><span>{banners[index%banners.length]}</span><ChevronRight size={16}/></button>
      {resume?<a href={"#"+last}><History size={18}/>최근 플레이 · {resume.name} {last.includes("/")?"함께하기":"혼자 연습"}<ChevronRight size={16}/></a>:<button onClick={signedIn?()=>{location.hash="me"}:toggleAccount}><UserRound size={18}/>{signedIn?"내 전적 확인하기":"로그인하고 친구와 플레이하기"}<ChevronRight size={16}/></button>}</div></>:
      <><nav><button disabled={busy} onClick={()=>{location.hash=""}}>← 로비</button><b>{current?.name}</b><small>{rooms?"대기방":"연습"}</small></nav>
      {<div className="aa-tabs"><button disabled={busy} aria-pressed={!rooms} onClick={()=>{location.hash=current!.en.toLowerCase()}}>혼자 연습</button><button disabled={busy} aria-pressed={rooms} onClick={()=>{location.hash=current!.en.toLowerCase()+"/rooms"}}>함께하기</button></div>}
      <Tools key={(user?.id||"guest")+":"+game} game={game} userId={user?.id||"guest"}/>
      {rooms&&(opt.emergency==="1"||opt["pause"+game]==="1")&&<p>점검 중입니다. 진행 중인 판은 마칠 수 있어요.</p>}
      {rooms&&!signedIn&&game<5&&<div className="aa-box"><TierPicker game={game}/></div>}
      {rooms&&!signedIn&&<div className="aa-box ar-locked"><UsersRound/><h2>{current?.name} 함께하기</h2><p>{game<3||game===5?"2~":""}{limits[game]}명 · {location.hash.split("/")[2]?"초대받은 방에 입장하려면 로그인하세요.":"로그인 후 방을 만들거나 친구의 방에 입장하세요."}</p><button className="aa-go" onClick={toggleAccount}>로그인 · 회원가입</button></div>}
      {game>=3?(!rooms||signedIn?<Flower ads={opt} key={game+":"+rooms} game={game} online={rooms} paused={opt.emergency==="1"||opt["pause"+game]==="1"}/>:null):rooms?signedIn?<><WebTables ads={opt} paused={opt.emergency==="1"||opt["pause"+game]==="1"} key={game} game={game} dealer={opt["dealer"+game]}/></>:null:game<=1?<PracticeSeotda key={game} game={game} guest={!signedIn} dealer={opt["dealer"+game]}/>:<Practice key={game} game={game} guest={!signedIn} dealer={opt["dealer"+game]}/>}</>}
    {["board","events","rank"].includes(page)&&<>{page!=="rank"&&<Sponsors options={opt} compact main/>}<Sponsors options={opt} compact/></>}
    <footer><Sections active={active}/></footer>
    </div></main>
}


function Inbox({uid,active}:{uid:string;active:number|null}){
 const [data,set]=useState<any>(),[note,show]=useState(""),[dismiss,hide]=useState("");
 const storage="arena-notice-"+uid;
 useEffect(()=>{
 let alive=true,loading=false,previous:Set<string>|undefined,t=0;
 try{hide(localStorage.getItem(storage)||"")}catch{}
 async function read(){
 if(!alive||loading||document.hidden)return;
 loading=true;clearTimeout(t);
 try{
 const next=await request({action:"inbox"});
 if(!alive)return;
 const online=next.friends.filter((p:any)=>p.online);
 const arrived=online.find((p:any)=>previous&&!previous.has(p.id));
 if(arrived)show(arrived.name+"님이 접속했어요");
 previous=new Set(online.map((p:any)=>p.id));set(next)
 }catch{}finally{loading=false;if(alive)t=window.setTimeout(read,8000)}
 }
 void read();window.addEventListener("online",read);document.addEventListener("visibilitychange",read);
 return()=>{alive=false;clearTimeout(t);window.removeEventListener("online",read);document.removeEventListener("visibilitychange",read)}
 },[uid,active]);
 useEffect(()=>{if(note){const t=setTimeout(()=>show(""),5000);return()=>clearTimeout(t)}},[note]);
 if(!data)return null;
 const path=(r:any)=>"#"+games[r.game]!.en.toLowerCase()+"/rooms/"+(r.room||r.id);
 const room=data.rooms.find((r:any)=>r.game===active),waiting=room?.phase==="wait";
 const invites=data.friends.filter((p:any)=>p.room&&p.room!==room?.id&&p.at>dismiss);
 const reply=data.answer>dismiss&&!location.hash.startsWith("#me/support");
 const resume=active===null?data.rooms:[];
 if(!note&&!invites.length&&!reply&&!resume.length&&(!waiting||!data.friends.length))return null;
 function clear(){const now=[dismiss,...invites.map((x:any)=>x.at),reply?data.answer:""].sort().at(-1);hide(now);try{localStorage.setItem(storage,now)}catch{}}
 return <aside className="aa-inbox" aria-live="polite">
 {resume.map((r:any)=><a key={r.id} href={path(r)}>{games[r.game]!.name} · {r.phase==="play"?"진행 중인 판으로 복귀":"내 방으로"}</a>)}
 {note&&<span>{note}</span>}
 {reply&&<a href="#me/support" onClick={clear}>고객센터 답변 도착 →</a>}
 {invites.map((p:any)=><a key={p.id} href={path(p)}>{p.name}님의 {games[p.game]!.name} 초대 →</a>)}
 {(reply||invites.length>0)&&<button onClick={clear}>읽음</button>}
 {waiting&&data.friends.length>0&&<details><summary>친구 초대</summary>{data.friends.map((p:any)=><button key={p.id} onClick={async()=>{try{await request({action:"inviteFriend",other:p.id,room:room.id});show("초대를 보냈어요")}catch(e){show((e as Error).message)}}}>{p.name} · {p.online?"접속 중":"오프라인"}</button>)}</details>}
 </aside>
}

