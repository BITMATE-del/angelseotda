import {TierPicker,tierTitle} from "./TierPicker";
import {YutBoard,YutPractice,YutRules} from "./Yut";
import type {State as YutState} from "@/lib/game/yut";
import {DealerPortrait} from "./DealerPortrait";
import {useState,useEffect,useCallback,useRef} from "react";
import {start,move,automatic,publicRound,month,kind,score,cardName,type Move} from "@/lib/game/flower";
import {request} from "./requests";
import {sound,useLive} from "./PlayTools";
import {recordPractice} from "./GuestHub";
import {TableChat} from "./TableChat";
import "./flower.css";

type Board=ReturnType<typeof publicRound>;
const tones=["#235841","#984059","#bd4053","#745290","#3b6589","#a32f55","#866028","#283b55","#cd762a","#9d3524","#324845","#3e5768","#c48724"];
function Tile({c}:{c:number}){
 const m=month(c),face=kind(c),ink=tones[m-1],band="홍청초띠".includes(face);
 return <svg className="fw-tile" viewBox="0 0 60 94" role="img" aria-label={cardName(c)}>
 <rect width="60" height="94" rx="5" fill="#fff6dc"/>
 <circle cx="44" cy="18" r="12" fill={face==="광"?"#fa452d":"#f3d7aa"}/>
 <path fill={ink} d={'M0 57 Q18 '+(12+m*2)+' 35 45 L60 '+(20+m*2)+' V94H0Z'}/>
 <path d="M0 86Q26 35 53 31 M10 67L6 46 M26 51L25 36" stroke="#202322" strokeWidth="3" fill="none"/>
 {[0,1,2].map(i=><g key={i} transform={'translate('+(9+i*19)+' '+(54-i*9)+') rotate('+m*21+')'}>
 {[0,72,144,216,288].map(a=><ellipse key={a} cy="-6" rx="4" ry="5" fill={m%2?"#ffcf7e":"#fff1db"} transform={'rotate('+a+')'}/>)}<circle r="3" fill="#db4533"/></g>)}
 {band&&<path d="M0 28L60 62V80L0 46Z" fill={face==="청"?"#365ac4":"#d32734"}/>}
 {face==="새"&&<path d="M8 34Q17 19 31 30Q38 13 57 16Q40 20 32 39Q20 28 8 34" fill="#172034"/>}
 <path d="M0 80Q25 59 60 67V94H0Z" fill="#151c23"/>
 <g fontWeight="900"><text x="3" y="22" fontSize="23" fill="#1c282b">{m===13?"★":m}</text>
 <text x="55" y="89" textAnchor="end" fontSize="19" fill={face==="광"?"#ffd058":"white"}>{face==="새"?"새":face==="쌍"?"쌍피":face}</text></g></svg>
}
function Field({s,me,act,busy,seconds,dealer}:{dealer?:string;s:Board;me:number;act:(m:Move)=>void;busy:boolean;seconds?:number}){
 const mine=s.seats[me]!,end=s.stage==="end",on=me===s.actor&&!end,can=on&&!busy,play=can&&s.stage==="card";
 const count=(cards:number[],c:number)=>cards.filter(x=>month(x)===month(c)).length;
 const outcome=s.winner<0?"나가리":s.winner===me?"승리":"패배";
 const title=end?outcome+" · "+(s.winner<0?"다음 판 두 배":s.seats[s.winner]!.name+" "+s.notice):!on?s.seats[s.actor]!.name+" 차례":s.stage==="target"?cardName(s.chosen)+"와 맞출 패를 고르세요":s.stage==="go"?"고 또는 스톱을 선택하세요":"내 차례 · 낼 패를 고르세요";
 function player(i:number){
 const p=s.seats[i]!,a=score(p.pile);
 return <div key={i} className={'fw-player '+(s.actor===i?'active':'')}>
 <strong>{p.name} {p.go>0&&p.go+"고"}</strong> <b>{a.total}점</b> {end?<b>{s.results[i]!>0?"+":""}{s.results[i]}점</b>:<span>손패 {p.count}장</span>}
 <div>광 {a.lights}　열 {a.animals}　띠 {a.strips}　피 {a.junk} {a.birds?"고도리":""} {a.sets.join(" ")}</div></div>
 }
 return <><div className="fw-felt" data-ended={end} data-revision={s.rev}>
 <div className="fw-rivals">{s.seats.map((_,i)=>i===me?null:player(i))}</div>
 <div className="fw-host"><DealerPortrait game={s.seats.length===2?3:4} custom={dealer}/><span className="fw-toast" key={s.rev}>{s.notice} {s.bonus>1&&" · ×2"}</span></div>
 <div className="fw-floor"><span className="fw-back">{s.remaining}</span>
 {[...s.floor].sort((a,b)=>a-b).map(c=><button key={c} disabled={!can||!s.choices.includes(c)} onClick={()=>act({op:"target",card:c})}><Tile c={c}/></button>)}</div>
 <div className={'fw-turn '+(on||end?'active':'')} role="status">{title} {seconds!==undefined&&<span>{seconds}초</span>}</div>
 {player(me)}
 <div className="fw-hand">{mine.hand.map((c,i)=><button style={{animationDelay:(i*34)+"ms"}} key={c} disabled={!play} className={play&&count(s.floor,c)?"match":""} onClick={()=>act({op:"play",card:c})}><Tile c={c}/></button>)}</div>
 <div className="fw-actions">
 {can&&s.stage==="go"&&<><button onClick={()=>act({op:"go"})}>고</button><button onClick={()=>act({op:"stop"})}>스톱</button></>}
 {play&&mine.skip>0&&<button onClick={()=>act({op:"skip"})}>추가 뒤집기 ×{mine.skip}</button>}
 {play&&mine.hand.map((c,i)=>count(mine.hand,c)===3&&month(mine.hand[i-1]??-1)!==month(c)&&!mine.declared.includes(month(c))?<button key={c} onClick={()=>act({op:count(s.floor,c)?"bomb":"shake",card:c})}>{month(c)}월 {count(s.floor,c)?"폭탄":"흔들기"}</button>:null)}
 </div></div>
 <details><summary>획득한 패와 진행 기록</summary>
 {s.seats.map((p,i)=><div key={i}><b>{p.name}</b><div className="fw-pile">{p.pile.map(c=><Tile key={c} c={c}/>)}</div></div>)}
 <ol>{s.events.map((e,i)=><li key={i}>{e}</li>)}</ol></details></>
}
function Practice({game,dealer}:{game:number;dealer?:string}){
 const deal=(bonus=1)=>start(game===3?["나","매화"]:["나","매화","단풍"],n=>Math.floor(Math.random()*n),bonus);
 const [s,set]=useState(()=>deal());
 const recorded=useRef<typeof s|null>(null);
 function act(m:Move){set(old=>{if(s!==old)return old;const next=structuredClone(old);move(next,m);return next})}
 useEffect(()=>{
 if(s.stage==="end"){
 if(recorded.current!==s){recorded.current=s;recordPractice(game,s.winner<0?0:s.winner===0?1:-1,s.results[0]+"점");sound(s.winner===0?"win":"tap")}return
 }
 sound("deal");
 if(s.actor!==0){const t=setTimeout(()=>act(automatic(s)),850);return ()=>clearTimeout(t)}
 },[s]);
 return <><Field dealer={dealer} s={publicRound(s,0)} me={0} busy={false} act={act}/>
 {s.stage==="end"&&<button className="fw-primary" onClick={()=>set(deal(s.winner<0?2:1))}>다음 판 시작</button>}</>
}
type Room={points?:boolean;tier?:number;limit:number;trial?:{pot:number;fee:number;net:number};yut?:YutState;id:string;mine:boolean;title:string;max:number;phase:string;turn:string;deadline:number;locked:boolean;privateRoom:boolean;double:boolean;flower?:Board;players:{settled?:{after:number;spent:number;received:number};name:string;ready:boolean;me:boolean;left:boolean}[]};
import {Sponsors} from "./Sponsors";
function Online({game,paused,ads}:{ads:Record<string,string>;game:number;paused:boolean}){
 const cap=game===5?4:game===3?2:3,slug=game===5?"yut":game===3?"matgo":"gostop";
 const [points,wager]=useState(false),[tier,choose]=useState(100000);
 const [data,set]=useState<{credits:{frozen?:boolean;balance:number;available:number};rooms:Room[];messages:any[];offset:number}>(),[error,report]=useState(""),[busy,lock]=useState(false),[muted,mute]=useState(false),[clock,time]=useState(Date.now),[copied,copy]=useState("");
 const seq=useRef(0),pending=useRef(false);
 const refresh=useCallback(async()=>{
 const id=++seq.current;
 try{const d=await request({action:"list",game,invite:location.hash.split("/")[2]});if(seq.current===id){time(Date.now());window.dispatchEvent(new CustomEvent("fundingBalance",{detail:d.credits?.balance}));set({...d,offset:d.now-Date.now()})}}
 catch(e){if(seq.current===id)report((e as Error).message)}
 },[game]);
 const live=useLive(game,refresh);
 useEffect(()=>{void refresh();let t=0,done=false;async function poll(){await refresh();if(!done)t=window.setTimeout(poll,live?4500:1700)}t=window.setTimeout(poll,live?4500:1700);const c=setInterval(()=>time(Date.now()),500);return ()=>{done=true;clearTimeout(t);clearInterval(c);seq.current++}},[refresh,live]);
 const room=data?.rooms.find(r=>r.mine),me=room?.players.findIndex(p=>p.me)??-1,s=room?.yut??room?.flower;
 const seconds=Math.max(0,Math.ceil(((room?.deadline||0)-clock-(data?.offset||0))/1000));
 useEffect(()=>{if(room?.deadline&&!seconds)void refresh()},[room?.deadline,seconds,refresh]);
 useEffect(()=>{if(s)sound(s.stage==="end"&&s.winner===me?"win":"deal")},[s?.rev,room?.turn]);
 async function send(action:string,props:object={}){
 if(pending.current)return;
 pending.current=true;lock(true);report("");copy("");
 try{await request({game,action,id:room?.id,turn:room?.turn,acceptLimit:action==="ready"&&room?.tier&&!room.players[me]?.ready?room.limit:undefined,rev:s?.rev,...props})}
 catch(e){report((e as Error).message)}
 finally{await refresh();pending.current=false;lock(false)}
 }
 return <>{error&&<p role="alert">{error}</p>}
 {data&&!s&&<><Sponsors options={ads} compact main/><Sponsors options={ads} compact/></>}
 {!data?<p>방 목록을 불러오는 중…</p>:room?<><div className="fw-row"><b>{room.title} · {room.players.length}/{cap}명</b>
 <button disabled={busy} onClick={()=>{if(room.phase!=="play"||window.confirm("나가면 이번 판은 자동 진행됩니다. 나갈까요?"))void send("leave")}}>나가기</button></div>
 {room.tier&&<div><b>{tierTitle(game,room.tier)}</b> · 1점당 {(room.tier/1000).toLocaleString()}P
 {room.phase==="wait"&&<p>최대 {room.limit.toLocaleString()}P 예약 · 기본 판돈에 패점만큼 추가 부담 · 퇴장 시 자동 진행 · 팟 수수료 3.3%</p>}
 {room.trial&&<p>{room.trial.pot?"총 팟 "+room.trial.pot.toLocaleString()+"P · 수수료 "+room.trial.fee.toLocaleString()+"P · 승자 지급 "+room.trial.net.toLocaleString()+"P":"나가리 · 예약 전액 해제"}<br/>내 정산 후 잔액 {room.players[me]?.settled?.after.toLocaleString()}P</p>}</div>}
 {s?<>{room.yut?<YutBoard dealer={ads.dealer5} state={room.yut} me={me} seconds={seconds} busy={busy} act={m=>void send("pick",m)}/>:<Field dealer={ads["dealer"+game]} s={room.flower!} me={me} busy={busy} seconds={seconds} act={m=>void send("pick",m)}/>}{s.stage==="end"&&<p>{seconds}초 후 대기방으로 돌아갑니다.</p>}</>:<>
 {room.players.map((p,i)=><div className="fw-row" key={i}>{p.name}{p.me?" (나)":""}<b>{p.ready?"준비 완료":"대기 중"}</b></div>)}
 <p>{room.deadline?seconds+"초 후 시작":game===5?"2~4명으로 입장한 전원이 준비하면 시작합니다.":cap+"명이 모두 준비하면 자동 시작합니다."}{room.double&&" 나가리 2배"}</p>
 <button className="fw-primary" disabled={busy||(paused||!!room.tier&&data.credits.available<room.tier)&&!room.players[me]?.ready} onClick={()=>send("ready")}>{room.players[me]?.ready?"준비 취소":room.tier&&data.credits.available<room.tier?"등급 잔액 부족":"준비하기"}</button>
 <button onClick={async()=>{const link=location.origin+"/#"+slug+"/rooms/"+room.id;try{await navigator.clipboard.writeText(link);copy("복사했어요")}catch{copy(link)}}}>초대 링크 복사</button> {copied}</>}
 <TableChat key={room.id} roomId={room.id} game={game} messages={data.messages} refresh={refresh} muted={muted} toggle={()=>mute(!muted)}/></>:<>
 {game<5&&<><p>{data.credits.frozen?"포인트 동결 · ":""}이용 가능 {data.credits.available.toLocaleString()}P</p><div className="aa-tabs"><button aria-pressed={!points} onClick={()=>wager(false)}>연습방</button><button aria-pressed={points} onClick={()=>wager(true)}>포인트전</button></div>
 {points&&<TierPicker game={game} value={tier} choose={choose} available={data.credits.available}/>}</>}
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void send("create",{points,tier:points?tier:undefined,title:f.get("title"),privateRoom:f.has("private")})}}>
 <input name="title" maxLength={30} aria-label="방 이름" defaultValue={game===5?"윷놀이 한 판":game===3?"맞고 한 판":"고스톱 한 판"} required/>
 <label><input type="checkbox" name="private"/> 초대 전용</label>
 <button className="fw-primary" disabled={paused||busy||points&&data.credits.available<tier}>{points?"포인트전":"일반"} 방 만들기</button></form>
 {!data.rooms.length&&<p>열린 방이 없어요. 방을 만들고 친구를 초대해 보세요.</p>}
 {data.rooms.map(r=><div className="fw-row" key={r.id}><b>{r.tier?tierTitle(game,r.tier)+" · ":game<5?"연습 · ":""}{r.title} · {r.players.length}/{cap}명</b><button disabled={busy||paused||!!r.tier&&data.credits.available<r.tier||r.phase!=="wait"||r.players.length>=cap} onClick={()=>send("join",{id:r.id,password:r.locked?prompt("방 비밀번호"):""})}>{r.phase==="wait"?r.tier&&data.credits.available<r.tier?"잔액 부족":"입장":"진행 중"}</button></div>)}</>}
 </>
}
export function Flower({game,online,paused,ads}:{ads:Record<string,string>;game:number;online:boolean;paused:boolean}){
 if(game===5)return <section className="fw yt" data-mode={online?"rooms":"practice"}><YutRules/>{online?<Online ads={ads} game={game} paused={paused}/>:<YutPractice dealer={ads.dealer5}/>}</section>
 return <section className="fw" data-mode={online?"rooms":"practice"}>
 <details><summary>{game===3?"맞고 · 2인 · 7점":"고스톱 · 3인 · 3점"} 　게임 방법</summary>
 <p>같은 월의 패를 맞추세요. 금색 테두리는 바로 맞출 수 있는 패입니다. 바닥에 같은 월이 두 장이면 원하는 패를 선택하세요.</p>
 <p>광 3장부터 3점(비광 포함 2점), 열끗과 띠는 각각 5장부터 1점, 피는 10장부터 1점입니다. 고도리 5점, 홍단·청단·초단 각 3점입니다.</p>
 <p>목표 점수에 도달하면 스톱으로 승리하거나 고로 이어갑니다. 고를 한 뒤에는 점수를 더 내야 다시 선택할 수 있어요. 나가리 다음 판은 2배입니다.</p>
 <p>화투 48장과 보너스 쌍피 2장을 사용합니다. 처음 나온 보너스는 선이 받습니다. 20초가 지나면 자동 선택합니다. 연습방은 잔액이 변하지 않습니다. 포인트전은 모두 기본 판돈을 내고 패자가 잃은 점수만큼 추가 부담합니다. 나가리는 차감 없이 종료됩니다.</p></details>
 {online?<Online ads={ads} game={game} paused={paused}/>:<Practice game={game} dealer={ads["dealer"+game]}/>}</section>
}

