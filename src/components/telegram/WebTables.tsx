import {Hint,ordered,sound,Replay,useLive} from "./PlayTools";
import {useEffect,useRef,useState} from "react";
import {Face} from "./Face";
import {doriBestMake,doriMonthOf} from "@/lib/game/dori/doriRules";
import {low} from "@/lib/game/arenaLow";

type Player={id:string;ready:boolean;away:boolean;draws:number[];portrait:string;name:string;me:boolean;done:boolean;hand:string[];label:string;won:boolean};
type Table={log:string[];locked:boolean;privateRoom:boolean;deadline:number;id:string;title:string;mine:boolean;phase:string;turn:string;step:number;max:number;n:number;players:Player[]};
export async function request(body:object){
 const res=await fetch("/api/public/arena",{method:"POST",signal:AbortSignal.timeout(12000),cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(res.status===401)throw Error("로그인이 만료됐어요. 새로고침 후 다시 로그인하세요.");
 if(res.status===403)throw Error("접근 권한이 없습니다.");
 if(res.status===409){
   const code=(await res.json()).error;
   const hints:Record<string,string>={SEATED:"이미 같은 게임의 방에 참여 중입니다.",NOT_READY:"참가자 모두 준비해야 합니다.",RATE:"잠시 후 다시 시도하세요.",TAKEN:"이미 사용 중인 이름입니다.",PASSWORD:"방 비밀번호가 일치하지 않습니다.",MAINTENANCE:"현재 점검 중인 게임입니다."};
   throw Error(hints[code]??"입력 내용과 현재 방 상태를 확인하세요.");
 }
 if(!res.ok)throw Error("서버에 연결할 수 없어요. 잠시 후 다시 시도하세요.");
 return res.json();
}
const phase=(s:string)=>s==="wait"?"대기 중":s==="play"?"진행 중":"결과";
export function WebAdmin(){
 const [data,set]=useState<{summary:{total:number;web:number};tables:{game:number;title:string;phase:string;seats:number}[]}>();
 const [error,fail]=useState("");
 const [notice,show]=useState("");
 async function change(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();
   const form=new FormData(e.currentTarget);
   if(form.get("next")!==form.get("repeat")){show("새 비밀번호가 일치하지 않아요.");return}
   try{
     const res=await fetch("/api/public/railway-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"password",current:form.get("current"),next:form.get("next")})});
     if(!res.ok){show("현재 비밀번호와 새 비밀번호를 확인하세요.");return}
     location.replace("/");
   }catch{show("연결에 실패했어요. 다시 시도하세요.")}
 }
 async function refresh(){
   try{set(await request({action:"overview"}));fail("")}catch(e){set(undefined);fail((e as Error).message)}
 }
 useEffect(()=>{void refresh()},[]);
 return <main className="aa"><div className="aa-inner aa-lobby">
  <header><a href="/">← 로비</a><strong>운영 현황</strong><button onClick={refresh}>새로고침</button></header>
  {error?<div className="aa-box"><h2>관리자 로그인이 필요합니다</h2>
   <p role="alert">{error.startsWith("로그인")?"운영 계정으로 로그인하면 회원 수와 방 현황을 확인할 수 있어요.":error}</p>
   <a className="aa-go block text-center mt-4" href="/?login=admin">로비에서 로그인</a></div>:!data?<p>조회 중…</p>:<>
  <h2>전체 회원 {data.summary.total}명 · 웹 가입 {data.summary.web}명</h2>
  <p>최근 2시간 내 활동한 웹 연습방 · 최대 100개</p>
  {data.tables.map((t,i)=><div className="aa-row" key={i}><b>{["섯다","도리짓고땡","바둑이"][t.game]} · {t.title}</b><span>{phase(t.phase)} · {t.seats}명</span></div>)}
  {!data.tables.length&&<p>활동 중인 방이 없습니다.</p>}
  <details className="aa-box"><summary>관리자 비밀번호 변경</summary>
  <form onSubmit={change}><label>현재 비밀번호<input required type="password" autoComplete="current-password" name="current"/></label>
  <label>새 비밀번호 (10자 이상)<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" name="next"/></label>
  <label>새 비밀번호 확인<input required type="password" autoComplete="new-password" name="repeat"/></label>
  <p role="status">{notice}</p><button className="aa-go">변경 후 모든 기기에서 로그아웃</button></form></details>
  </>}
 </div></main>
}

export function WebTables({game}:{game:number}){
 const [password,pw]=useState(""),[hidden,hide]=useState(false),[sorted,sort]=useState(false);
 const [chat,write]=useState(""),[messages,receive]=useState<any[]>([]),[muted,mute]=useState(false);
 const [invite,setInvite]=useState(()=>typeof window==="undefined"?"":location.hash.split("/")[2]??"");
 const [watch,observe]=useState(""),[note,info]=useState("");
 const [seconds,tick]=useState(60),delta=useRef(0),pending=useRef(false);
 const [rooms,set]=useState<Table[]|null>(null);
 const [title,name]=useState("엔젤 연습방");
 const [n,mode]=useState(3);
 const [picked,pick]=useState<string[]>([]);
 const [busy,lock]=useState(false);
 const [error,fail]=useState("");
 const [connection,warn]=useState("");
 const serial=useRef(0),active=useRef(false),sending=useRef(false);
 const room=rooms?.find(x=>x.mine);
 const me=room?.players.find(x=>x.me);
 const owner=room?.players[0]?.me;
 const cards=me?.hand??[];
 const draw=game===2;
 const dori=game===1&&cards.length===5?doriBestMake(cards):null;
 const limit=draw?4:dori?3:2;
 const valid=draw||(game===0?picked.length===2:dori&&(!dori.made||picked.length===3&&dori.combos.some(c=>c.selected.every(id=>picked.includes(id)))));
 async function refresh(){
   if(active.current||sending.current){pending.current=true;return;}
   active.current=true;
   const seq=++serial.current;
   try{const r=await request({action:"list",game,invite});if(seq===serial.current){set(r.rooms);receive(r.messages);delta.current=r.now-Date.now();warn("")}}
   catch(e){if(seq===serial.current)warn((e as Error).message)}
   finally{active.current=false;if(pending.current){pending.current=false;setTimeout(refresh,100)}}
 }
 const live=useLive(game,refresh);
 useEffect(()=>{
   void refresh();
   const timer=setInterval(()=>{if(!document.hidden)void refresh()},live?9000:2000);
   const wake=()=>{if(!document.hidden)void refresh()};
   document.addEventListener("visibilitychange",wake);
   return ()=>{clearInterval(timer);serial.current++;document.removeEventListener("visibilitychange",wake)}
 },[live]);
 useEffect(()=>{pick([]);if(room?.phase==="play")sound("deal");if(room?.phase==="end"&&me?.won)sound("win")},[room?.turn]);
 useEffect(()=>{
   if(room?.phase!=="play"||!room.deadline)return;
   const update=()=>{
     const remaining=Math.max(0,Math.ceil((room.deadline-Date.now()-delta.current)/1000));tick(remaining);
     if(!remaining&&!document.hidden&&!sending.current)void act("tick");
   };
   update();const timer=setInterval(update,1000);return()=>clearInterval(timer)
 },[room?.turn,room?.deadline]);
 async function aux(body:object){
   try{await request(body);info("처리됐어요.");write("");void refresh()}catch(e){fail((e as Error).message)}
 }
 async function say(body:string){if(body.trim()&&room)await aux({action:"say",id:room.id,game,body})}
 function join(t:Table){
   const code=t.locked?prompt("방 비밀번호"):"";
   if(code!==null)void act("join",t.id,{password:code})
 }
 async function act(action:string,id=room?.id,extra:object={}){
   if(sending.current)return;
   sending.current=true;serial.current++;lock(true);fail("");
   try{
     const r:Table=await request({action,game,id,title,n,password:action==="create"?password:undefined,privateRoom:hidden,...extra,turn:room?.turn,pick:dori&&!dori.made?[]:picked});
     set(old=>[...(r.mine?[r]:[]),...(old??[]).filter(x=>x.id!==r.id)]);
     if(action==="create")pw("");if(action==="leave")receive([]);if(!["ready","away","transfer"].includes(action))pick([]);
   }catch(e){fail((e as Error).message)}
   finally{sending.current=false;lock(false);void refresh()}
 }
 const over=room?.phase==="end";
 const waiting=room?.phase==="wait";
 const quick=rooms?.find(t=>!t.locked&&!t.privateRoom&&t.phase==="wait"&&t.players.length<t.max);
 const watching=rooms?.find(t=>t.id===watch);
 return <section className="aa-web">
  <div className="at-tools"><small>{live?"● 실시간 연결":"자동 새로고침"}</small><button onClick={()=>void refresh()}>새로고침</button></div>
  {note&&<p role="status" onClick={()=>info("")}>{note}</p>}
  {!room&&watching&&<div className="aa-box"><b>관전 · {watching.title}</b><p>{phase(watching.phase)} · {watching.players.map(p=>p.name+(p.done?" ✓":"")).join(" / ")}</p>
    {watching.phase==="end"&&<Replay players={watching.players} log={watching.log}/>}<button onClick={()=>observe("")}>관전 종료</button></div>}
  {(error||connection)&&<p role="alert">{error||connection}</p>}
  {!rooms?<p>대기방 조회 중…</p>:!room?<><button className="aa-go" disabled={!quick||busy} onClick={()=>quick&&join(quick)}>{quick?"빠른 입장":"현재 빈 공개방이 없어요"}</button>
    <details className="aa-box" open={!rooms.length}><summary>새 연습방 만들기</summary>
    <label>방 이름<input value={title} onChange={e=>name(e.target.value)} maxLength={30}/></label>
    {game===0&&<div className="aa-tabs">{[2,3].map(x=><button key={x} aria-pressed={n===x} onClick={()=>mode(x)}>{x}장 섯다</button>)}</div>}
    <label>방 비밀번호 (선택)<input type="password" autoComplete="new-password" value={password} placeholder="비워두거나 4~32자 입력" onChange={e=>pw(e.target.value)} maxLength={32}/></label>
    <label><input style={{width:18,display:"inline",marginRight:10}} type="checkbox" checked={hidden} onChange={e=>hide(e.target.checked)}/>초대 링크로만 표시</label>
    <button className="aa-go" disabled={busy||!title.trim()||!!password&&password.length<4} onClick={()=>act("create")}>연습방 만들기</button>
    </details>
    <h3>연습방 목록</h3>
    {!rooms.length&&<p>열린 방이 없어요. 첫 방을 만들어 보세요.</p>}
    {[...rooms].sort((a,b)=>Number(b.id===invite)-Number(a.id===invite)).map(t=><div key={t.id} className="aa-row"><div><b>{t.id===invite?"초대 · ":""}{t.title}{t.locked?" 🔒":""}</b><p>{phase(t.phase)} · {t.n}장 · {t.players.length}/{t.max}명</p></div>
      {!t.locked&&!t.privateRoom&&<button onClick={()=>observe(t.id)}>관전</button>}{t.phase==="wait"&&<button disabled={busy||t.players.length>=t.max} onClick={()=>join(t)}>{t.players.length>=t.max?"만석":"입장"}</button>}</div>)}</>:
    <div className="aa-box at-table">
      <div className="aa-dealer"><i className="aa-photo" style={{backgroundPositionX:game*50+"%"}}/>
      {room.phase==="play"&&<b className="at-clock" style={{background:"conic-gradient(#e7c184 "+seconds*6+"deg,#ffffff15 0)"}}><span>{seconds}</span></b>}</div>
      <h3>{room.title} · {phase(room.phase)}</h3>
      <p>{room.n}장 · {room.players.length}/{room.max}명</p>
      {waiting&&<div className="at-tools"><button onClick={async()=>{const link=location.origin+"/#"+["seotda","dori","badugi"][game]+"/rooms/"+room.id;try{await navigator.clipboard.writeText(link);info("초대 링크를 복사했어요.")}catch{prompt("초대 링크",link)}}}>초대 링크 복사</button><button disabled={busy} onClick={()=>act("away")}>{me?.away?"복귀":"자리 비우기"}</button></div>}
      {room.players.map((p,i)=><div className="aa-row" key={i}><b>{p.portrait} {i===0?"방장 · ":""}{p.name}{p.me?" (나)":""}</b>
       <span>{over?(p.won?"승리 · ":"")+p.label:waiting?p.away?"자리 비움":p.ready||i===0?"준비 완료":"대기":p.done?"선택 완료":"선택 중"}{draw&&p.draws?.length?" · "+p.draws.join("/")+"장":""}</span>
       {!p.me&&<details className="at-person"><summary>메뉴</summary>
        {owner&&waiting&&<button onClick={()=>act("transfer",room.id,{other:p.id})}>방장 위임</button>}
        <button onClick={()=>aux({action:"link",other:p.id,kind:"friend"})}>친구 신청</button>
        <button onClick={()=>aux({action:"link",other:p.id,kind:"block"})}>차단</button>
        <button onClick={()=>{const body=prompt("신고 사유");if(body)void aux({action:"ticket",kind:"신고",other:p.id,body:room.title+" · "+p.name+" · "+body})}}>신고</button>
       </details>}</div>)} 
      {waiting?(owner?<button className="aa-go" disabled={busy||room.players.length<2||room.players.some((x,i)=>x.away||i>0&&!x.ready)} onClick={()=>act("start")}>{room.players.length<2?"두 명부터 시작할 수 있어요":"게임 시작"}</button>:<button className="aa-go" disabled={busy} onClick={()=>act("ready")}>{me?.ready?"준비 취소":"준비 완료"}</button>):
      over?<><h3>{room.players.filter(p=>p.won).length>1?"공동 승리":me?.won?"승리":"패배"}</h3>
      <Replay players={room.players} log={room.log}/>
      {owner?<button disabled={busy} className="aa-go" onClick={()=>act("reset")}>다음 판 준비</button>:<p>방장이 다음 판을 준비할 수 있어요.</p>}</>:
      <><h3>{draw?["아침","점심","저녁"][room.step]+" · 교환할 패 선택":game===0?"승부패 두 장을 선택하세요":dori?.made?"세 장의 합을 10, 20, 30으로 맞추세요":"짓기 불가 · 황"}</h3>
      <div className="aa-hand">{ordered(cards,sorted&&draw).map(id=><button key={id} aria-pressed={picked.includes(id)} disabled={busy||me?.done||!!(dori&&!dori.made)} onClick={()=>pick(picked.includes(id)?picked.filter(x=>x!==id):[...picked.slice(1-limit),id])}><Face id={id}/>{!draw&&<small>{doriMonthOf(id)}월</small>}</button>)}</div>
      {!me?.done&&<Hint game={game} cards={cards} picked={picked} pick={pick} sort={()=>sort(!sorted)}/>} 
      <button className="aa-go" disabled={busy||me?.done||!valid} onClick={()=>act("pick")}>{me?.done?"상대 선택 대기 중":draw?(picked.length?picked.length+"장 교환":"그대로 유지"):"승부 확인"}</button></>}
      <details className="at-chat"><summary>테이블 채팅 · {messages.length}</summary>
      <button onClick={()=>mute(!muted)}>{muted?"채팅 표시":"채팅 숨기기"}</button>
      {!muted&&<><div className="at-feed">{messages.slice(-15).map(m=><p key={m.id}><b>{m.name}</b>　{m.body}</p>)}</div>
      <div className="at-combos">{["안녕하세요","나이스","한 판 더","👏","😊","수고하셨습니다"].map(x=><button key={x} onClick={()=>void say(x)}>{x}</button>)}</div>
      <form onSubmit={e=>{e.preventDefault();void say(chat)}}><input aria-label="채팅" maxLength={100} value={chat} placeholder="메시지" onChange={e=>write(e.target.value)}/><button>보내기</button></form></>}</details>
      <div className="at-tools"><button onClick={()=>aux({action:"ticket",kind:"호출",body:room.title+" · "+room.id})}>관리자 호출</button>
      <button className="aa-leave" disabled={busy} onClick={()=>{if(room.phase!=="play"||confirm("나가면 진행 중인 판이 모든 참가자에게 종료됩니다. 나갈까요?"))void act("leave")}}>방 나가기</button></div>
    </div>}
    <p>포인트 차감 없는 연습방입니다. 2시간 동안 진행이 없으면 자동 종료됩니다.</p>
  </section>
}
