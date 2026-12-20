import {Security} from "./Security";
import {TierPicker,tierTitle} from "./TierPicker";
import {ROOM_LIMITS as limits} from "@/lib/game/seatOrder";
import {doriGrade,DORI_GRADES} from "@/lib/game/dori/doriRooms";
import {TableChat,type TableMessage} from "./TableChat";
import {Felt,Decision} from "./Felt";

import {request} from "./requests";
import {Staff} from "./Lounge";
import {Hint,ordered,sound,Replay,useLive} from "./PlayTools";
import {useEffect,useRef,useState} from "react";
import {Face} from "./Face";
import {doriBestMake,doriMonthOf} from "@/lib/game/dori/doriRules";
import {low} from "@/lib/game/arenaLow";

type Player={settled?:{spent:number;received:number;after:number};watching?:boolean;left?:boolean;pos:number;last?:string;idle?:boolean;id:string;ready:boolean;away:boolean;draws:number[];portrait:string;name:string;me:boolean;done:boolean;hand:string[];label:string;won:boolean};
type Table={tier?:number;wagerVersion?:1;points?:boolean;limit:number;grade?:string;flow?:any;trial?:{version:number;fee:number;pot:number;net:number};log:string[];locked:boolean;privateRoom:boolean;deadline:number;id:string;title:string;mine:boolean;phase:string;turn:string;step:number;max:number;n:number;players:Player[]};
const phase=(s:string)=>s==="wait"?"대기 중":s==="play"?"진행 중":"결과";
function OperatorLogin(){
 const [busy,lock]=useState(false),[error,fail]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(busy)return;
   const form=new FormData(e.currentTarget);
   lock(true);fail("");
   try{
    const res=await fetch("/api/public/railway-auth",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"login",operatorLogin:true,login:form.get("login"),password:form.get("password"),otp:String(form.get("otp")||"").trim()})});
    if(res.status===428){fail("인증 앱의 새 코드 또는 백업 코드를 입력해 주세요.");return}
    if(!res.ok){fail(res.status===429?"잠시 후 다시 시도해 주세요.":res.status>=500?"서버에 연결할 수 없어요.":"운영 계정과 비밀번호를 확인해 주세요.");return}
    if(!(await res.json()).account?.role){fail("접근 권한이 없습니다.");return}
    location.replace("/admin");
   }catch{fail("연결을 확인한 후 다시 시도해 주세요.")}
   finally{lock(false)}
 }
 return <form className="aa-box operator-login" onSubmit={submit}>
   <h2>관리자 로그인</h2>
   <label>아이디<input required name="login" autoComplete="username" maxLength={20}/></label>
   <label>비밀번호<input required type="password" name="password" autoComplete="current-password" maxLength={128}/></label>
   <label>운영자 인증 코드<input type="password" name="otp" autoComplete="one-time-code" maxLength={48} placeholder="인증 앱 또는 백업 코드"/></label>
   <small>2단계 인증을 설정한 계정만 입력하세요.</small>
   {error&&<p role="alert">{error}</p>}
   <button type="submit" className="aa-go" disabled={busy}>{busy?"확인 중…":"로그인"}</button>
 </form>
}
export function WebAdmin(){
 const [data,set]=useState<{setup?:boolean;summary:{total:number;web:number};tables:{game:number;title:string;phase:string;seats:number}[]}>();
 const [error,fail]=useState("");
 const [outage,signal]=useState(""),health=useRef(false);
 useEffect(()=>{
 let live=true,running=false,recover=0;
 async function check(){
 if(running||!live||!data||data.setup)return;
 running=true;
 try{
 const res=await fetch("/healthz",{cache:"no-store",signal:AbortSignal.timeout(4500)});
 if(!res.ok)throw Error();
 if(live&&health.current){health.current=false;signal("운영 서버 연결이 복구됐습니다.");recover=window.setTimeout(()=>{if(live&&!health.current)signal("")},5000)}
 }catch{if(live){health.current=true;signal(navigator.onLine?"서버 응답 지연 · 자동 재확인 중":"기기 인터넷 연결 끊김")}}
 finally{running=false}
 }
 const t=setInterval(check,7000);window.addEventListener("offline",check);
 return()=>{live=false;clearInterval(t);clearTimeout(recover);window.removeEventListener("offline",check)}
 },[!!data,data?.setup]);
 async function refresh(){
   try{set(await request({action:"overview"}));fail("");if(health.current)signal("")}catch(e){const msg=(e as Error).message;if(/로그인|권한/.test(msg)){set(undefined);fail(msg)}else{health.current=true;signal("운영센터 연결 지연 · 자동 재확인 중")}}
 }
 useEffect(()=>{void refresh();const timer=setInterval(()=>{if(!document.hidden&&!data?.setup)void refresh()},15000);return()=>clearInterval(timer)},[data?.setup]);
 return <main className="aa ar ar-admin" data-game="home"><div className="aa-inner aa-lobby">
  <header><a href="/">← 로비</a><strong>엔젤아레나 운영센터</strong>{data?<span className="op-live">운영 계정</span>:<button onClick={refresh}>다시 확인</button>}</header>
  {outage&&<p role="alert" className="op-warn">{outage}</p>}
  {error?<OperatorLogin/>:!data?<p>조회 중…</p>:data.setup?<section className="aa-box"><h2>운영센터 보호 설정</h2><p>인증 앱 등록 후 백업 코드를 따로 보관해 주세요.</p><Security staff/><button className="aa-go" onClick={refresh}>등록 후 운영센터 열기</button></section>:<>
  <Staff overview={data} refresh={refresh}/>
  <button className="aa-go operator-exit" onClick={async()=>{
    try{const r=await fetch("/api/public/railway-auth",{method:"DELETE"});if(r.ok){location.replace("/admin");return}}catch{}
    alert("로그아웃에 실패했어요. 다시 시도하세요.")
  }}>로그아웃</button>
  </>}
 </div></main>
}

import {Sponsors} from "./Sponsors";
export function WebTables({game,dealer,paused,ads}:{ads?:Record<string,string>;game:number;dealer?:string;paused?:boolean}){
 const [password,pw]=useState(""),[hidden,hide]=useState(false),[sorted,sort]=useState(false);
 const [messages,receive]=useState<TableMessage[]>([]),[muted,mute]=useState(false);
 const invite=typeof window==="undefined"?"":location.hash.split("/")[2]??"";
 const [auto,autoSet]=useState(()=>localStorage.getItem("arenaPersonalReady")==="1");
 const [watch,observe]=useState(""),[note,info]=useState("");
 const [seconds,tick]=useState(60),delta=useRef(0),pending=useRef(false);
 const [rooms,set]=useState<Table[]|null>(null);
 const [credits,showCredits]=useState<any>(null),[points,wager]=useState(false);
 const fmt=(v:number)=>v.toLocaleString("ko-KR")+"P";
 const [title,name]=useState("엔젤 연습방");
 const [tier,setTier]=useState(100000);
 const [grade,choose]=useState("beginner");
 const [n,mode]=useState(3);
 const [picked,pick]=useState<string[]>([]);
 const [busy,lock]=useState(false);
 const [error,fail]=useState("");
 const [connection,warn]=useState("");
 const serial=useRef(0),active=useRef(false),sending=useRef(false);
 const room=rooms?.find(x=>x.mine);
 const latest=messages[messages.length-1];
 const [preview,showPreview]=useState(false);
 useEffect(()=>{
   if(!latest||muted){showPreview(false);return}
   showPreview(true);
   const timer=setTimeout(()=>showPreview(false),6500);
   return ()=>clearTimeout(timer);
 },[room?.id,latest?.id,muted]);
 const me=room?.players.find(x=>x.me);
 const timerReady=useRef(""),acted=useRef(false);
 const cards=me?.hand??[];
 const draw=game===2;
 const dori=game===1&&cards.length===5?doriBestMake(cards):null;
 const limit=draw?4:dori?3:2;
 const valid=draw||(game===0?picked.length===2:dori&&(!dori.made||picked.length===3&&dori.combos.some(c=>c.selected.every(id=>picked.includes(id)))));
 async function refresh(){
   if(!navigator.onLine){serial.current++;warn("연결이 끊겼어요. 복구되면 자동으로 갱신됩니다.");return}
   if(active.current||sending.current){pending.current=true;return;}
   active.current=true;
   const seq=++serial.current;
   try{const r=await request({action:"list",game,invite});if(seq===serial.current){set(r.rooms);showCredits(r.credits);window.dispatchEvent(new CustomEvent("fundingBalance",{detail:r.credits?.balance}));receive(r.messages);delta.current=r.now-Date.now();warn("")}}
   catch(e){if(seq===serial.current)warn((e as Error).message)}
   finally{active.current=false;if(pending.current){pending.current=false;setTimeout(refresh,100)}}
 }
 const live=useLive(game,refresh);
 useEffect(()=>{
   void refresh();
   const timer=setInterval(()=>{if(!document.hidden)void refresh()},live?9000:2000);
   const wake=()=>{if(!document.hidden)void refresh()};
   window.addEventListener("online",wake);window.addEventListener("offline",wake);document.addEventListener("visibilitychange",wake);
   return ()=>{clearInterval(timer);serial.current++;window.removeEventListener("online",wake);window.removeEventListener("offline",wake);document.removeEventListener("visibilitychange",wake)}
 },[live]);
 useEffect(()=>{pick([]);},[room?.turn]);
 useEffect(()=>{
   if(room?.phase==="play"&&room.flow?.stage!=="gusa"&&cards.length)sound("deal");
   if(room?.phase==="end"&&me?.won&&!me.watching&&!room.players.filter(p=>!p.watching).every(p=>p.won))sound("win");
 },[room?.phase,cards.length,room?.step]);
 useEffect(()=>{
   if(!room?.deadline){tick(0);return}
   const update=()=>{
     const remaining=Math.max(0,Math.ceil((room.deadline-Date.now()-delta.current)/1000));tick(remaining);
     if(!remaining&&!document.hidden&&!sending.current)void refresh();
   };
   update();const timer=setInterval(update,1000);return()=>clearInterval(timer)
 },[room?.turn,room?.deadline]);
 async function aux(body:object){
   try{await request(body);info("처리됐어요.");void refresh()}catch(e){fail((e as Error).message)}
 }

 function join(t:Table,pos?:number){
   const code=t.locked?prompt("방 비밀번호"):"";
   if(code!==null)void act("join",t.id,{password:code,pos})
 }
 async function act(action:string,id=room?.id,extra:object={}){
   if(sending.current)return;
   if(!navigator.onLine){warn("오프라인 상태예요. 다시 연결한 뒤 시도해 주세요.");return}
   sending.current=true;serial.current++;lock(true);fail("");
   try{
     const r:Table=await request({action,game,id,title,n,grade,points,tier:points?tier:undefined,password:action==="create"?password:undefined,privateRoom:hidden,turn:room?.turn,acceptLimit:action==="ready"&&room?.points&&!me?.ready?room.limit:undefined,pick:dori&&!dori.made?[]:picked,...extra});
     if(action==="pick"||action==="bet")acted.current=true;
     set(old=>[...(r.mine?[r]:[]),...(old??[]).filter(x=>x.id!==r.id)]);
     observe("");if(action==="create")pw("");if(action==="leave")receive([]);if(!["ready","away","transfer"].includes(action))pick([]);
   }catch(e){fail((e as Error).message)}
   finally{sending.current=false;lock(false);void refresh()}
 }
 const over=room?.phase==="end";
 useEffect(()=>{
   if(room?.phase==="wait")acted.current=false;
   if(room?.points||!acted.current||!auto||!room||!over||me?.watching||me?.ready||me?.away||timerReady.current===room.turn)return;
   const timer=setTimeout(()=>{
     if(!document.hidden&&!sending.current){
       timerReady.current=room.turn;void act("ready");
     }
   },3500);
   return ()=>clearTimeout(timer);
 },[room?.turn,over,auto,me?.ready,me?.watching,me?.away]);
 const waiting=room?.phase==="wait";
 const quick=rooms?.find(t=>!t.points&&!t.locked&&!t.privateRoom&&t.phase==="wait"&&t.players.length<t.max);
 const watching=rooms?.find(t=>t.id===watch);
 return <section className="aa-web">
  {ads&&rooms&&!watching&&(!room||waiting)&&<><Sponsors options={ads} compact main/><Sponsors options={ads} compact/></>}
  <div className="at-tools"><small>{live?"● 실시간 연결":"자동 새로고침"}</small><button onClick={()=>void refresh()}>새로고침</button></div>
  {credits&&!room&&<div className="aa-row"><span>{credits.frozen?"포인트 동결 · ":""}보유잔액 <b>{fmt(credits.balance)}</b> · 이용 가능 {fmt(credits.available)}</span><a href="#me/wallet">충전·내역 ›</a></div>}
  {note&&<p role="status" onClick={()=>info("")}>{note}</p>}
  {!room&&watching&&<div className="aa-box at-table seat-table"><b>{watching.phase==="wait"?"빈자리를 선택하세요":"관전"} · {watching.title}</b>
  <Felt room={watching} game={game} seconds={Math.max(0,Math.ceil((watching.deadline-Date.now()-delta.current)/1000))} dealer={dealer} busy={busy} move={(pos:number)=>join(watching,pos)}/><p>{phase(watching.phase)} · {watching.players.map(p=>p.name+(p.done?" ✓":"")).join(" / ")}</p>
    {watching.phase==="end"&&<Replay players={watching.players} log={watching.log}/>}<button onClick={()=>observe("")}>닫기</button></div>}
  {(error||connection)&&<p role="alert">{connection||error}</p>}
  {!rooms?<p>대기방 조회 중…</p>:!room&&paused?<div className="aa-box" role="status"><h2>대전 점검 중</h2><p>새 대전은 잠시 쉬어 갑니다. 점검이 끝나면 방 목록이 자동으로 열립니다.</p><a href="#games">게임 라운지로</a></div>:!room?<><button className="aa-go" disabled={!quick||busy} onClick={()=>quick&&join(quick)}>{quick?"빠른 입장":"현재 빈 공개방이 없어요"}</button>
    <details className="aa-box" open={!rooms.length}><summary>새 방 만들기 · 최대 {limits[game]}명</summary>
    <label>방 이름<input value={title} onChange={e=>name(e.target.value)} maxLength={30}/></label>
    <div className="aa-tabs"><button aria-pressed={!points} onClick={()=>{wager(false);name("엔젤 연습방")}}>연습방</button><button aria-pressed={points} onClick={()=>{wager(true);name("엔젤 포인트전")}}>포인트전</button></div>
    {points&&<TierPicker game={game} value={tier} choose={setTier} available={credits?.available}/>}
    {game===0&&<div className="aa-tabs">{[2,3].map(x=><button key={x} aria-pressed={n===x} onClick={()=>mode(x)}>{x}장 섯다</button>)}</div>}
    {game===1&&!points&&<div className="aa-tabs">{DORI_GRADES.map(g=><button key={g.id} aria-pressed={grade===g.id} onClick={()=>choose(g.id)}>{g.name} · {g.ante.toLocaleString()}P</button>)}</div>}
    <label>방 비밀번호 (선택)<input type="password" autoComplete="new-password" value={password} placeholder="비워두거나 4~32자 입력" onChange={e=>pw(e.target.value)} maxLength={32}/></label>
    <label><input style={{width:18,display:"inline",marginRight:10}} type="checkbox" checked={hidden} onChange={e=>hide(e.target.checked)}/>초대 링크로만 표시</label>
    <button className="aa-go" disabled={busy||points&&(credits?.available??0)<tier||!title.trim()||!!password&&password.length<4} onClick={()=>act("create")}>{points?"포인트전":"연습방"} 만들기</button>
    </details>
    <h3 className="ar-roomtitle">대기방 <span>{rooms.length}</span></h3>
    {!rooms.length&&<p>열린 방이 없어요. 첫 방을 만들어 보세요.</p>}
    {[...rooms].sort((a,b)=>Number(b.id===invite)-Number(a.id===invite)).map(t=><div key={t.id} className="aa-row ar-room"><div><b>{t.id===invite?"초대 · ":""}{t.points?"[포인트전] ":"[연습] "}{t.title}{t.locked?" · 비공개":""}</b><p>{phase(t.phase)} · {t.tier?tierTitle(game,t.tier)+(game===0?" · "+t.n+"장":""):game===1?doriGrade(t.grade)?.name:t.n+"장"} · {t.players.length}/{t.max}명</p></div>
      {!t.locked&&!t.privateRoom&&<button onClick={()=>observe(t.id)}>관전</button>}{t.phase==="wait"&&<button disabled={busy||t.players.length>=t.max||!!t.tier&&credits?.available<t.tier} onClick={()=>observe(watch===t.id?"":t.id)}>{t.players.length>=t.max?"만석":t.tier&&credits?.available<t.tier?"잔액 부족":"자리 선택"}</button>}</div>)}</>:
    <div className="aa-box at-table seat-table">
      <div className="at-tools"><button className="chat-jump" aria-label="테이블 채팅으로 이동" onClick={e=>{
        const panel=e.currentTarget.closest(".seat-table")?.querySelector(".table-chat");
        panel?.scrollIntoView({block:"nearest"});(panel?.querySelector("input")??panel?.querySelector("button"))?.focus({preventScroll:true});
      }}>채팅</button>
      <b className="room-caption">{!muted&&preview&&latest?<span key={latest.id}>{latest.name} · {latest.body}</span>:(room.points?"포인트전 · ":"")+room.title+" · "+room.n+"장"}</b><span>{phase(room.phase)} · {room.players.length}/{room.max}명</span></div>
      <Felt room={room} game={game} seconds={seconds} dealer={dealer} busy={busy} move={(pos:number)=>act("seat",room.id,{pos})}/>
      {waiting&&<p>{room.points?(room.wagerVersion===1?""+tierTitle(game,room.tier!)+" · 시작 시 최대 "+fmt(room.limit)+" 예약 · 퇴장해도 자동 진행됩니다. 단독 승리 시 전체 팟의 3.3%를 한 번 공제합니다.":"이전 포인트 사용이 종료됐어요. 이 방에서 연습 대전으로 전환하면 모두 다시 준비해야 해요."):"연습 대전 · 회원 잔액에 영향을 주지 않습니다."}</p>}
      {waiting&&(!room.points||room.wagerVersion===1)&&<div className="at-tools"><button onClick={async()=>{const link=location.origin+"/#"+["seotda","dori","badugi"][game]+"/rooms/"+room.id;try{await navigator.clipboard.writeText(link);info("초대 링크를 복사했어요.")}catch{prompt("초대 링크",link)}}}>초대 링크 복사</button><button disabled={busy} onClick={()=>act("away")}>{me?.away?"복귀":"자리 비우기"}</button></div>}
      {waiting?room.points&&!room.wagerVersion?<button className="aa-go" disabled={busy} onClick={()=>act("practice")}>연습 대전으로 전환</button>:<div className="ready-strip">
       <b>{room.deadline?"자동 시작 · "+seconds+"초":"2명 이상 준비하면 자동 시작"}</b>
       <button className="aa-go" disabled={busy||!me?.ready&&(!!paused||!!room.tier&&credits?.available<room.tier)} onClick={()=>void act("ready")}>{me?.ready?"준비 취소":room.tier&&credits?.available<room.tier?"등급 잔액 부족":"준비 완료"}</button>
      </div>:
      over?<><h3 className="at-result">{me?.watching?"관전 종료":!me?.won?"패배":room.players.filter(p=>!p.watching).every(p=>p.won)?"무승부":room.players.filter(p=>p.won).length>1?"공동 승리":"승리"}</h3>
      {room.trial&&<p>{room.points?"총 팟":"모의 팟"} {room.trial.pot.toLocaleString()}P · 수수료 {room.trial.fee===0?"면제":room.trial.version===2?"3.3%":"1%"} · {room.trial.fee}P · {room.players.filter(p=>p.won).length===1?"승자 지급":"공동 정산 총액"} {room.trial.net.toLocaleString()}P {room.points?(room.wagerVersion===1?"(통합 포인트 정산 완료)":"(이전 게임 포인트 정산)"):"(모의 포인트)"}</p>}
      <details><summary>판 기록 보기</summary><Replay players={room.players} log={room.log}/></details>
      {me?.settled&&<p>내 투입 {fmt(me.settled.spent)} · 수령 {fmt(me.settled.received)} · 정산 직후 보유잔액 <b>{fmt(me.settled.after)}</b></p>}
      {room.points&&room.wagerVersion===1&&<p>다음 판 최대 {fmt(room.limit)} 예약 · 단독 승리 시 팟 수수료 3.3% · 퇴장 시 자동 진행</p>}<div className="ready-strip"><b>대기실 전환 · {seconds}초</b>{(!room.points||room.wagerVersion===1)&&<button disabled={busy} className="aa-go" onClick={()=>{timerReady.current=room.turn;void act("ready")}}>{me?.ready?"준비 취소":"다음 판 준비"}</button>}</div></>:
      me?.watching?<p>이번 판 관전 중 · 종료 후 다음 판을 준비할 수 있어요.</p>:
      room.flow?<Decision key={room.turn} room={room} busy={busy} send={(action:string,extra:any)=>act(action,room.id,extra)}/>:<div className="decision"><h3>{draw?["아침","점심","저녁"][room.step]+" · 교환할 패 선택":game===0?"승부패 두 장을 선택하세요":dori?.made?"세 장의 합을 10, 20, 30으로 맞추세요":"짓기 불가 · 황"}</h3>
      <div className="mycards">{ordered(cards,sorted&&draw).map(id=><button key={id} aria-pressed={picked.includes(id)} disabled={busy||me?.done||!!(dori&&!dori.made)} onClick={()=>pick(picked.includes(id)?picked.filter(x=>x!==id):[...picked.slice(1-limit),id])}><Face id={id}/>{!draw&&<small>{doriMonthOf(id)}월</small>}</button>)}</div>
      {!me?.done&&<Hint game={game} cards={cards} picked={picked} pick={pick} sort={()=>sort(!sorted)}/>} 
      <button className="aa-go" disabled={busy||me?.done||!valid} onClick={()=>act("pick")}>{me?.done?"상대 선택 대기 중":draw?(picked.length?picked.length+"장 교환":"그대로 유지") :"승부 확인"}</button></div>}
      <TableChat key={room.id} roomId={room.id} game={game} messages={messages} refresh={refresh} muted={muted} toggle={()=>mute(!muted)}/>
      {!waiting&&<details className="mobile-history">
        <summary>{over?"결과 요약":"진행 기록"}</summary>
        {over&&<p>{room.players.filter(p=>p.won).map(p=>p.me?"나":p.name).join(", ")} 승리</p>}
        {room.log?.length?room.log.slice(-5).map((entry,i)=><p key={i}>{entry}</p>):
          room.players.map(p=>p.last&&<p key={p.pos}>{p.me?"나":p.name} · {p.last}</p>)}
      </details>}
      <details className="seat-members"><summary>참가자 메뉴 · {room.players.length}명</summary>{room.players.map((p,i)=><div className="aa-row" key={i}><b className={!p.done&&!waiting&&!over?"at-active":""}>{p.portrait} {p.pos}번 · {p.name}{p.me?" (나)":""}</b>
       <span>{p.left?"퇴장":p.watching?"관전 중":over?(p.won?"승리 · ":"")+p.label:waiting?p.idle?"접속 끊김":p.away?"자리 비움":p.ready?"준비 완료":"대기":p.done?"선택 완료":"선택 중"}{draw&&p.draws?.length?" · "+p.draws.join("/")+"장":""}</span>
       {!p.me&&<details className="at-person"><summary>메뉴</summary>
        {p.idle&&waiting&&<button onClick={()=>{if(confirm("2분 이상 미접속한 참가자의 좌석을 비울까요?"))void act("idle",room.id,{other:p.id})}}>빈자리 정리</button>}
        <button onClick={()=>aux({action:"link",other:p.id,kind:"friend"})}>친구 신청</button>
        <button onClick={()=>aux({action:"link",other:p.id,kind:"block"})}>차단</button>
        <button onClick={()=>{const body=prompt("신고 사유");if(body)void aux({action:"ticket",kind:"신고",other:p.id,body:room.title+" · "+p.name+" · "+body})}}>신고</button>
       </details>}</div>)}</details> 
      {!room.points&&<label><input style={{display:"inline",width:"auto",marginRight:8}} type="checkbox" checked={auto} onChange={e=>{autoSet(e.target.checked);localStorage.setItem("arenaPersonalReady",e.target.checked?"1":"0")}}/>직접 행동한 판 종료 후 자동 준비</label>}

      <div className="at-tools"><button onClick={()=>aux({action:"ticket",kind:"호출",body:room.title+" · "+room.id})}>관리자 호출</button>
      <button className="aa-leave" disabled={busy} onClick={()=>{if(room.phase!=="play"||confirm("현재 판은 자동 진행되고 종료 후 좌석이 비워져요. 나갈까요?"))void act("leave")}}>방 나가기</button></div>
    </div>}
    <p>{room?.points?(room.wagerVersion===1?"보유잔액으로 정산됩니다. 출금·환전 불가":"기존 판 종료 후 추가 이용이 중단됩니다."):"연습 대전은 보유잔액이 변동되지 않습니다."} 2시간 동안 진행이 없으면 자동 종료됩니다.</p>
  </section>
}

