import {useEffect,useRef,useState} from "react";
import {Face} from "./Face";
import {doriBestMake,doriMonthOf} from "@/lib/game/dori/doriRules";
import {low} from "@/lib/game/arenaLow";

type Player={name:string;me:boolean;done:boolean;hand:string[];label:string;won:boolean};
type Table={id:string;title:string;mine:boolean;phase:string;turn:string;step:number;max:number;n:number;players:Player[]};
async function request(body:object){
 const res=await fetch("/api/public/arena",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(res.status===401)throw Error("로그인이 만료됐어요. 새로고침 후 다시 로그인하세요.");
 if(res.status===403)throw Error("접근 권한이 없습니다.");
 if(res.status===409)throw Error("방 상태가 바뀌었어요. 현재 좌석과 차례를 확인하세요.");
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
   if(active.current||sending.current)return;
   active.current=true;
   const seq=++serial.current;
   try{const r=await request({action:"list",game});if(seq===serial.current){set(r.rooms);warn("")}}
   catch(e){if(seq===serial.current)warn((e as Error).message)}
   finally{active.current=false}
 }
 useEffect(()=>{
   void refresh();
   const timer=setInterval(()=>{if(!document.hidden)void refresh()},2000);
   const wake=()=>{if(!document.hidden)void refresh()};
   document.addEventListener("visibilitychange",wake);
   return ()=>{clearInterval(timer);serial.current++;document.removeEventListener("visibilitychange",wake)}
 },[]);
 useEffect(()=>pick([]),[room?.turn]);
 async function act(action:string,id=room?.id){
   if(sending.current)return;
   sending.current=true;serial.current++;lock(true);fail("");
   try{
     const r:Table=await request({action,game,id,title,n,turn:room?.turn,pick:dori&&!dori.made?[]:picked});
     set(old=>[...(r.mine?[r]:[]),...(old??[]).filter(x=>x.id!==r.id)]);
     pick([]);
   }catch(e){fail((e as Error).message)}
   finally{sending.current=false;lock(false);void refresh()}
 }
 const over=room?.phase==="end";
 const waiting=room?.phase==="wait";
 return <section className="aa-web">
  {(error||connection)&&<p role="alert">{error||connection}</p>}
  {!rooms?<p>대기방 조회 중…</p>:!room?<><div className="aa-box">
    <label>방 이름<input value={title} onChange={e=>name(e.target.value)} maxLength={30}/></label>
    {game===0&&<div className="aa-tabs">{[2,3].map(x=><button key={x} aria-pressed={n===x} onClick={()=>mode(x)}>{x}장 섯다</button>)}</div>}
    <button className="aa-go" disabled={busy||!title.trim()} onClick={()=>act("create")}>연습방 만들기</button>
    </div>
    <h3>참여할 수 있는 방</h3>
    {!rooms.length&&<p>열린 방이 없어요. 첫 방을 만들어 보세요.</p>}
    {rooms.map(t=><div key={t.id} className="aa-row"><div><b>{t.title}</b><p>{t.n}장 · {t.players.length}/{t.max}명</p></div>
      <button disabled={busy||t.players.length>=t.max} onClick={()=>act("join",t.id)}>{t.players.length>=t.max?"만석":"입장"}</button></div>)}</>:
    <div className="aa-box">
      <h3>{room.title} · {phase(room.phase)}</h3>
      <p>{room.n}장 · {room.players.length}/{room.max}명</p>
      {room.players.map((p,i)=><div className="aa-row" key={i}><b>{i===0?"방장 · ":""}{p.name}{p.me?" (나)":""}</b>
       <span>{over?(p.won?"승리 · ":"")+p.label:waiting?"착석":p.done?"선택 완료":"선택 중"}</span></div>)}
      {waiting?(owner?<button className="aa-go" disabled={busy||room.players.length<2} onClick={()=>act("start")}>{room.players.length<2?"두 명부터 시작할 수 있어요":"게임 시작"}</button>:<p>방장이 시작하면 카드를 나눠 드려요.</p>):
      over?<><h3>{room.players.filter(p=>p.won).length>1?"공동 승리":me?.won?"승리":"패배"}</h3>
      {room.players.map((p,i)=><div key={i}><p>{p.name} · {p.label}</p><div className="aa-hand">{p.hand.map(id=><Face key={id} id={id}/>)}</div></div>)}
      {owner?<button disabled={busy} className="aa-go" onClick={()=>act("reset")}>다음 판 준비</button>:<p>방장이 다음 판을 준비할 수 있어요.</p>}</>:
      <><h3>{draw?["아침","점심","저녁"][room.step]+" · 교환할 패 선택":game===0?"승부패 두 장을 선택하세요":dori?.made?"세 장의 합을 10, 20, 30으로 맞추세요":"짓기 불가 · 황"}</h3>
      <div className="aa-hand">{cards.map(id=><button key={id} aria-pressed={picked.includes(id)} disabled={busy||me?.done||!!(dori&&!dori.made)} onClick={()=>pick(picked.includes(id)?picked.filter(x=>x!==id):[...picked.slice(1-limit),id])}><Face id={id}/>{!draw&&<small>{doriMonthOf(id)}월</small>}</button>)}</div>
      {draw&&<p>{low(cards).label}</p>}
      <button className="aa-go" disabled={busy||me?.done||!valid} onClick={()=>act("pick")}>{me?.done?"상대 선택 대기 중":draw?(picked.length?picked.length+"장 교환":"그대로 유지"):"승부 확인"}</button></>}
      <button className="aa-leave" disabled={busy} onClick={()=>{if(room.phase!=="play"||confirm("나가면 진행 중인 판이 모든 참가자에게 종료됩니다. 나갈까요?"))void act("leave")}}>방 나가기</button>
    </div>}
    <p>포인트 차감 없는 연습방입니다. 2시간 동안 진행이 없으면 자동 종료됩니다.</p>
  </section>
}
