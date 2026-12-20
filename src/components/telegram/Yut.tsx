import {DealerPortrait} from "./DealerPortrait";
import {useState,useEffect,useRef} from "react";
import {type State,type Action,pos,done,options,start,move,auto,label} from "@/lib/game/yut";
import {recordPractice} from "./GuestHub";
import {sound} from "./PlayTools";
import "./yut.css";

const colors=["#007968","#c44542","#345bc5","#904caa"];
const icons=["◆","●","▲","■"];
function xy(i:number){
 if(i<=5)return [90,90-16*i];
 if(i<=10)return [90-16*(i-5),10];
 if(i<=15)return [10,10+16*(i-10)];
 if(i<=20)return [10+16*(i-15),90];
 const j=i>25?i-25+(i>27?1:0):i-20;
 return [i>25?10+j*80/6:90-j*80/6,10+j*80/6]
}
export function YutRules(){
 return <details><summary>윷놀이 · 2~4인 개인전　게임 방법</summary>
 <p>오른쪽 아래에서 출발해 반시계 방향으로 돌아요. 말 4개가 모두 출발 칸을 지나면 승리합니다. 출발 칸에 딱 맞게 도착하면 한 칸 더 가야 해요.</p>
 <p>도·개·걸·윷·모는 각각 1~5칸이에요. 윷과 모는 한 번 더 던진 다음 원하는 순서로 사용하세요. 표시된 윷 하나만 평평한 면이 나오면 빽도예요. 이동할 말이 없으면 차례를 넘기고, 첫 칸에서 뒤로 가면 출발 칸에 도착합니다.</p>
 <p>위쪽 모서리나 중앙에 멈추면 다음 이동 때 지름길로 갑니다. 같은 편 말은 업어서 함께 움직이고, 상대 말을 잡으면 한 번 더 던져요. 윷·모로 잡았을 때는 추가 던지기가 중복되지 않습니다.</p>
 <p>함께하기는 20초 안에 선택하지 않으면 자동 진행됩니다. 회원 잔액은 변동되지 않습니다.</p></details>
}
type Props={dealer?:string;state:State;me:number;busy:boolean;seconds?:number;act:(a:Action)=>void};
export function YutBoard({dealer,state:s,me,busy,seconds,act}:Props){
 const p=s.players[s.actor]!,end=s.stage==="end",turn=s.actor===me&&!busy&&!end;
 const all=options(s),[sel,select]=useState({rev:-1,r:0});
 const r=sel.rev===s.rev&&all.some(v=>v.roll===sel.r)?sel.r:all[0]?.roll;
 const moves=turn&&s.stage==="choose"?all.filter(v=>v.roll===r):[];
 const home=moves.find(v=>!v.from);
 const [preview,show]=useState(-1);
 const play=(v:typeof all[number])=>{show(-1);act({op:"move",piece:v.piece,roll:v.roll})};
 const status=end?s.players[s.winner]!.name+" 승리":(s.actor===me?"내":p.name+" 님")+" 차례";
 return <><div className="yt-wrap">
 <div className="yt-score">{s.players.map((q,i)=><div key={i} className={i===s.actor?"current":""} style={{borderColor:colors[i]}}>
 <b><span style={{color:colors[i]}}>{icons[i]}</span> {q.name}</b><small>완주 {done(q)}/4 · 대기 {q.p.filter(x=>!pos(x)).length}</small></div>)}</div>
 <div className="yt-grid"><div className="yt-board" aria-label="윷판">
 <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
 <g fill="none" stroke="#bb945c"><rect x="3" y="3" width="94" height="94" rx="5" strokeWidth=".35"/><path d="M10 10H90V90H10Z M10 10L90 90 M10 90L90 10" strokeWidth=".65"/>
 <circle cx="50" cy="50" r="8" strokeWidth=".25"/><circle cx="50" cy="50" r="9" strokeDasharray=".5 1.2" strokeWidth=".5"/></g>
 <path fill="#8d6035" d="M96 56V44L94 48H98L96 44 M55 5H45L49 3V7L45 5 M5 44V56L3 52H7L5 56 M44 95H56L52 93V97L56 95"/>
 <g fontSize="3" textAnchor="middle" fill="#a37e53" fontWeight="700"><text x="50" y="24">윷 놀이</text><text x="50" y="78">ANGEL ARENA</text></g>
 </svg>
 {Array.from({length:29},(_,k)=>{
 const i=k+1,[x,y]=xy(i),seat=s.players.findIndex(q=>q.p.some(path=>pos(path)===i));
 const stack=s.players[seat]?.p.filter(path=>pos(path)===i).length||0;
 const v=moves.find(m=>m.from===i);
 const goal=moves.some(m=>m.from===preview&&m.to===i);
 return <button type="button" key={i} style={{left:x+"%",top:y+"%",backgroundColor:colors[seat]}} className={"yt-pos"+(i%5===0||i===23?" corner":"")+(v?" enabled":"")+(goal?" goal":"")+(seat>=0?" occupied":"")} disabled={!v} onClick={()=>v&&play(v)} onMouseEnter={()=>show(i)} onMouseLeave={()=>show(-1)} onFocus={()=>show(i)} onBlur={()=>show(-1)} aria-label={i+"번 칸 "+(seat>=0?s.players[seat]!.name+" 말 "+stack+"개":"빈 칸")}>
 {seat>=0?icons[seat]:i===20?"출발":i===23?"✦":i}{stack>1&&<sup>{stack}</sup>}</button>
 })}</div>
 <div className="yt-side">
 <div className="yt-status"><DealerPortrait game={5} custom={dealer}/><b>{status}</b> {seconds!==undefined&&<span>{seconds}초</span>}</div>
 <div className="yt-result"><div className="yt-sticks" key={s.throws} aria-hidden="true">{[1,2,4,8].map((bit,i)=><i key={bit} className={s.mask>=0&&(s.mask&bit)?"flat":""}>{s.mask>=0&&(s.mask&bit)?i===0?"●":"":"× × ×"}</i>)}</div>
 <div role="status">{s.notice}</div></div>
 {end?<strong className="yt-end">{s.winner===me?"승리!":"아쉽게 패배했어요"}</strong>:s.stage==="roll"?<button className="yt-roll" disabled={!turn} onClick={()=>act({op:"roll"})}>{turn?"윷 던지기":"상대 차례"}</button>:<div className="yt-help">{turn?"이동할 말을 선택하세요":"말을 고르고 있어요"}</div>}
 {!!s.pending.length&&<div className="yt-queue">{Array.from(new Set(s.pending)).map(x=><button key={x} disabled={!turn||s.stage!=="choose"||!all.some(v=>v.roll===x)} aria-pressed={r===x} onClick={()=>select({rev:s.rev,r:x})}>{label(x)} ×{s.pending.filter(t=>t===x).length}</button>)}</div>}
 <div className="yt-moves">{moves.map(v=><button key={v.piece} onClick={()=>play(v)} onMouseEnter={()=>show(v.from)} onMouseLeave={()=>show(-1)} onFocus={()=>show(v.from)} onBlur={()=>show(-1)}>{v===home?"새 말":v.from+"번"} → {v.to===30?"완주":v.to+"번"}{v.hit?" · 잡기":v.join?" · 업기":""}</button>)}</div>
 </div></div></div>
 <details><summary>이번 판 기록 · {s.throws}회 던짐</summary>{s.events.slice().reverse().map((e,i)=><p key={i}>{e}</p>)}</details></>
}
export function YutPractice({dealer}:{dealer?:string}){
 const [s,set]=useState(()=>start(["나","단비"])),last=useRef<State|null>(null);
 function act(a:Action){const next=structuredClone(s);move(next,a,n=>Math.floor(Math.random()*n));set(next)}
 useEffect(()=>{
 if(last.current!==s){
 last.current=s;
 if(s.stage==="end")recordPractice(5,s.winner===0?1:-1,done(s.players[0]!)+"/4 완주");
 if(s.rev)sound(s.winner===0?"win":"deal")
 }
 if(s.stage==="end"||s.actor===0)return;
 const t=setTimeout(()=>act(auto(s)),820);return ()=>clearTimeout(t)
 },[s]);
 return <><div className="yt-count">{[2,3,4].map(n=><button key={n} aria-pressed={s.players.length===n} onClick={()=>{if(n!==s.players.length&&(!s.rev||s.stage==="end"||confirm("진행 중인 연습을 끝내고 다시 시작할까요?")))set(start(["나","단비","한결","여울"].slice(0,n)))}}>{n}인 연습</button>)}</div>
 <YutBoard dealer={dealer} state={s} act={act} busy={false} me={0}/>
 {s.stage==="end"&&<button className="fw-primary" onClick={()=>set(start(s.players.map(p=>p.name)))}>다시 한 판</button>}</>
}
