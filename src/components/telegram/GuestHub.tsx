import {ROOM_LIMITS as limits} from "@/lib/game/seatOrder";
import {DealerPortrait} from "./DealerPortrait";
import {useState} from "react";
import {ArrowUpRight,Check,ChevronRight,Gamepad2,Link2,Send,UsersRound,Trophy,ChartNoAxesColumn,History,UserRoundPlus,DoorOpen,MessagesSquare} from "lucide-react";
import {ArenaArt} from "./ArenaArt";
import "./guest.css";

const names=["섯다","도리짓고땡","바둑이","맞고","고스톱","윷놀이"],slugs=["seotda","dori","badugi","matgo","gostop","yut"];
type Round={game:number,result:number,label:string};
function records():Round[]{
 try{const list=JSON.parse(sessionStorage.getItem("arenaPracticeLog")||"[]");return Array.isArray(list)?list.filter(x=>x&&names[x.game]&&typeof x.label==="string").slice(0,30):[]}catch{return []}
}
export function recordPractice(game:number,result:number,label:string){
 try{sessionStorage.setItem("arenaPracticeLog",JSON.stringify([{game,result:Math.sign(result),label},...records()].slice(0,30)))}catch{}
}
function SocialArt(){
 return <svg viewBox="0 0 440 242" className="gh-art" aria-hidden="true">
 <defs>
 <linearGradient id="gh-green" x2=".45" y2="1"><stop stopColor="#64f3cb"/><stop offset=".45" stopColor="#00c696"/><stop offset="1" stopColor="#008d76"/></linearGradient>
 <linearGradient id="gh-paper" x2=".5" y2="1"><stop stopColor="white"/><stop offset=".7" stopColor="#f6faff"/><stop offset="1" stopColor="#c6e1f1"/></linearGradient>
 <linearGradient id="gh-ink" x2=".6" y2="1"><stop stopColor="#456895"/><stop offset="1" stopColor="#122f50"/></linearGradient>
 <filter id="gh-shadow" x="-60%" y="-55%" width="230%" height="235%"><feDropShadow dx="2" dy="11" stdDeviation="9" floodColor="#004944" floodOpacity=".23"/></filter>
 </defs>
 <path d="M14 180C161 193-14 19 86 86S328 69 367 45" fill="none" stroke="#48b8a7" strokeDasharray="5 7" strokeWidth="2.5" strokeLinecap="round"/>
 <g filter="url(#gh-shadow)">
 <g transform="translate(96 51) rotate(-10 87 70)">
 <path d="M48 0H137Q182 0 182 46V90Q182 138 133 138H81L42 161Q34 165 35 155L39 136Q0 134 0 90V47Q0 0 48 0" fill="url(#gh-green)" stroke="#87ffe0" strokeWidth="2"/>
 <g fill="url(#gh-paper)"><circle cx="91" cy="47" r="23"/><path d="M49 104C49 65 133 65 133 104Q133 115 91 115T49 104"/></g>
 </g>
 <g transform="translate(228 93) rotate(11 71 50)"><path d="M39 0H110Q150 0 150 40V77Q150 109 118 113L122 131Q124 139 115 135L81 114H39Q0 114 0 75V39Q0 0 39 0" fill="url(#gh-paper)" stroke="white" strokeWidth="2"/>
 <g fill="url(#gh-ink)"><circle cx="74" cy="39" r="19"/><path d="M39 85C40 51 109 51 110 85Q110 94 74 94T39 85"/></g></g>
 <g transform="translate(327 16) rotate(8 40 30)"><path d="M0 36 77 0 50 70 32 47Z" fill="url(#gh-ink)"/><path d="M32 47 77 0 26 40 24 63Z" fill="#7fabc5"/></g>
 <g transform="translate(57 155) rotate(-14)"><circle r="25" fill="url(#gh-paper)"/><path d="M-10 0H10M0-10V10" stroke="#03ac8b" strokeWidth="7" strokeLinecap="round"/></g>
 <path d="M287 61C249 44 267 18 284 34 295 12 322 30 287 61" fill="#ff7586"/>
 </g><path d="M111 15Q111 31 127 31Q111 31 111 47Q111 31 95 31Q111 31 111 15" fill="#fff"/><circle cx="394" cy="155" r="7" fill="url(#gh-green)"/>
 </svg>
}
export function GuestHub({page,login,signup,last,options,signed=false}:{page:string;login:()=>void;signup:()=>void;last:string;options:any;signed?:boolean}){
 const friends=page==="friends",rank=page==="rank";
 const [pick,select]=useState(Math.max(0,slugs.indexOf(last.split("/")[0]!)));
 const [state,set]=useState(""),[games,played]=useState(20),[wins,won]=useState(10);
 const rounds=records(),xp=games*10+wins*5;
 const levels=["BRONZE","SILVER","GOLD","PLATINUM","DIAMOND","MASTER","ANGEL"],steps=[0,100,300,700,1500,3000,6000],tier=steps.filter(x=>xp>=x).length-1;
 const name=names[pick],url=location.origin+"/#"+slugs[pick]+"/rooms";
 async function invite(share:boolean){
  try{
   if(share&&navigator.share){await navigator.share({title:"엔젤아레나",text:name+" 같이 할까요? 로그인 후 대기방에서 만나요.",url});return}
   await navigator.clipboard.writeText(url);set("copied");
  }catch(e){if((e as Error).name!=="AbortError")set("manual")}
 }
 const guide=friends?[[UserRoundPlus,"친구 찾기","로그인 후 아이디나 닉네임으로 검색하세요."],[DoorOpen,"우리만의 방 만들기","함께하기에서 초대 전용 방을 만들 수 있어요."],[MessagesSquare,"초대하고 대화하기","방에서 전용 링크를 복사해 보내고 채팅으로 만나요."]]:rank?[[Trophy,"주간 · 월간 · 시즌","로그인하면 기간별 순위를 볼 수 있어요."],[ChartNoAxesColumn,"게임별 순위","전체 기록과 종목별 기록을 비교해 보세요."],[Gamepad2,"대전 경험치","한 판에 10 XP, 승리하면 5 XP가 더해져요."]]:[[History,"대전 다시 보기","함께하기에서 마친 최근 30판을 확인하세요."],[Trophy,"나만의 프로필","칭호와 테두리를 골라 내 프로필을 꾸며 보세요."],[MessagesSquare,"고객센터","마이페이지에서 문의와 답변을 모아 볼 수 있어요."]];
 return <div className="gh">
 {!signed&&<section className="gh-hero">
 <div><span>{friends?"FRIENDS":rank?"RANKING":"MY ARENA"}</span>
 <h1>{friends?"친구와 함께 한 판":rank?"나의 다음 등급은?":"내 플레이 기록"}</h1>
 <p>{friends?"게임을 고르고 친구에게 링크를 보내세요.":rank?"대전 횟수와 승수로 예상 등급을 확인하세요.":"이 탭에서 즐긴 연습 결과를 모아 보세요."}</p>
 <div className="gh-cta"><button onClick={login}>{friends?"로그인하고 친구 찾기":rank?"로그인하고 순위 보기":"로그인하고 전적 보기"}</button><button onClick={signup}>회원가입 <ChevronRight size={15}/></button></div></div>
 {friends?<SocialArt/>:<ArenaArt/>}</section>}
 <div className="gh-layout"><section>
 <h2>{friends?<Send/>:rank?<Trophy/>:<History/>}{friends?"친구 초대":rank?"등급 계산기":"최근 연습 기록"}</h2>
 {rank?<><div className="gh-tier"><b>{levels[tier]}</b><span>{xp.toLocaleString()} XP</span></div>
 <progress max={1} value={tier===6?1:(xp-steps[tier]!)/(steps[tier+1]!-steps[tier]!)}/>
 <p>{tier===6?"최고 등급입니다":levels[tier+1]+"까지 "+(steps[tier+1]!-xp)+" XP"}</p>
 <label>대전 {games}판<input type="range" min={0} max={600} value={games} onChange={e=>{const n=Number(e.target.value);played(n);won(Math.min(n,wins))}}/></label>
 <label>승리 {wins}판<input type="range" min={0} max={games} value={wins} onChange={e=>won(Number(e.target.value))}/></label><p>예상 등급이며 실제 순위에는 반영되지 않아요.</p></>:<>
 {!friends&&<><div className="gh-log">{rounds.length?rounds.slice(0,5).map((r,i)=><div key={i}><b>{names[r.game]}</b><span>{r.label}</span><b>{r.result===0?"무승부":r.result>0?"승리":"패배"}</b></div>):<p>아직 연습 기록이 없어요. 아래에서 첫 게임을 골라 보세요.</p>}</div></>}
 <div className="gh-games">{names.map((n,i)=><button key={n} aria-pressed={i===pick} onClick={()=>{select(i);set("")}}>
 <DealerPortrait game={i} custom={options["dealer"+i]}/>
 <b>{n}</b><span><UsersRound size={13}/>{i<3||i===5?"2~":""}{limits[i]}명</span>{pick===i&&<Check size={18}/>}</button>)}</div>
 {friends&&<><div className="gh-copy"><button onClick={()=>invite(false)}>{state==="copied"?<Check/>:<Link2/>}{state==="copied"?"대기방 링크 복사 완료":name+" 대기방 링크 복사"}</button>
 {typeof navigator.share==="function"&&<button onClick={()=>invite(true)}><Send/>공유</button>}</div>
 <div role="status">{state==="manual"&&<input aria-label="복사할 링크" readOnly value={url} onFocus={e=>e.target.select()}/>}</div>
 <p>이 링크는 대기방 목록으로 연결돼요. 특정 방으로 초대하려면 방 안에서 링크를 복사하세요.</p></>}
 <a className="gh-practice" href={"#"+slugs[pick]}><Gamepad2 size={19}/>{name} 혼자 연습하기 <ArrowUpRight size={16}/></a></>}
 </section><section><h2>{friends?"친구와 플레이하는 방법":rank?"랭킹과 등급 안내":"회원 전용 기능"}</h2>
 {guide.map(([Icon,title,body]:any)=><div className="gh-step" key={title}><i><Icon size={21}/></i><div><b>{title}</b><p>{body}</p></div></div>)}
 </section></div></div>
}


