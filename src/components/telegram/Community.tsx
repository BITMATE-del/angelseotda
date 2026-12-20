import {useEffect,useState} from "react";
import {Trophy,Flame,Target,Star,Gift,MessagesSquare,ArrowRight,ArrowLeft,ChevronRight,Vote,MessageCircle,PenLine,Search,Check,Flag,Pin} from "lucide-react";
import {request} from "./requests";
import "./community.css";

const categories=["자유"];
const kst=(s:any)=>new Date(+new Date(s)+32400000).toISOString().slice(0,16);
const date=(s:string)=>kst(s).replaceAll("-",".").replace("T"," ");
const range=(x:any)=>x.ends?date(x.starts)+" ~ "+date(x.ends):date(x.starts).slice(0,10)+"부터 · 종료일 미정";
export function Community({kind,topic="",admin=false,user,login=()=>{}}:{kind:string;topic?:string;admin?:boolean;user:any;login?:()=>void}){
 const events=kind==="events",title=events?"이벤트":"자유게시판";
 const [mode,change]=useState("일일 달성");
 const [id,open]=useState(topic),[data,set]=useState<any>(),[error,fail]=useState(""),[busy,lock]=useState(false),[editor,edit]=useState<any>(null),[filter,choose]=useState(""),[query,search]=useState(""),[offset,page]=useState(0),[tick,refresh]=useState(0),[draft,type]=useState("");
 useEffect(()=>{let valid=true;set(undefined);fail("");
 request({action:"communityRead",kind,id,admin,filter,query,offset}).then(d=>{if(valid)set(d)}).catch(e=>{if(valid)fail(e.message)});return()=>{valid=false}
 },[id,filter,query,offset,tick,kind]);
 const item=id?data?.rows[0]:null;
 const go=(next="")=>{edit(null);type("");page(0);fail("");if(admin){open(next);refresh(n=>n+1)}else location.hash=kind+(next?"/"+next:"")};
 async function send(op:string,fields:any={}){
  if(!user)return login();if(busy)return;lock(true);fail("");
  try{
   if(op==="report"){await request({action:"ticket",kind:"신고",body:title+" / "+item.title+" / "+id+" / "+fields.note});fail("신고를 접수했어요.");return}
   const result=await request({action:"communityWrite",kind,id,op,...fields});
   if(op==="create"){choose("");go(result.id)}
   else if(op==="cancel"||op==="restore"){choose(op==="cancel"?"취소":"");go()}
   else if(op==="edit"&&admin&&events){choose("");go(result.id)}
   else if(op==="remove")go();
   else {edit(null);if(op==="reply"){type("");page(0)}refresh(n=>n+1)}
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 const report=(target:string)=>{if(!user)return login();const note=prompt("신고 사유를 적어 주세요.");if(note?.trim())void send("report",{note:target+" · "+note.slice(0,240)})};
 const remove=(reply?:string)=>{if(confirm(reply?"이 댓글을 삭제할까요?":"이 글을 목록에서 내릴까요?"))void send(reply?"removeReply":"remove",{reply})};
 const pager=(step:number)=>(offset>0||data?.more)&&<div className="cm-pages"><button disabled={!offset} onClick={()=>page(offset-step)}>이전</button>{Math.floor(offset/step)+1} 페이지<button disabled={!data?.more} onClick={()=>page(offset+step)}>다음</button></div>;
 const tabNames=events?["진행 중","예정","종료",...(admin?["취소"]:[])]:categories;
 const controls=(x:any)=><div className="cm-controls">
  <button disabled={busy} onClick={()=>{change(x.category);edit(x)}}>수정</button>
  <button disabled={busy} className={x.status==="취소"?"cm-restore":"cm-cancel"} onClick={()=>{
   const restore=x.status==="취소";
   if(confirm("‘"+x.title+"’"+(restore?" 이벤트를 설정된 기간으로 다시 게시할까요? 기간 중 완료한 대전도 집계됩니다.":" 이벤트를 취소할까요? 회원 화면에서 숨겨지고 참여가 중지됩니다. 기록은 보존됩니다.")))void send(restore?"restore":"cancel",{id:x.id,revision:x.revision})
  }}>{x.status==="취소"?"재게시":"이벤트 취소"}</button></div>;
 const Icon=events?Gift:MessagesSquare;
 return <div className={"cm "+(events?"cm-events":"cm-board")}>
 {admin&&events&&!id&&!editor&&<div className="cm-manager"><h2>이벤트 관리</h2><p>배너 순서와 목표, 기간을 설정하세요. 취소한 이벤트는 취소 탭에서 다시 게시할 수 있어요.</p></div>}
 {!admin&&!id&&!editor&&<div className="cm-hero"><div><small>{events?"EVENTS":"COMMUNITY"}</small><h1>{title}</h1><p>{events?"함께하기에서 완료한 대전으로 목표를 달성하세요.":"자유로운 소통부터 광고와 구인까지, 한곳에서 나눠요."}</p></div><div className="cm-art"><i/><Icon strokeWidth={1.6}/><i/></div></div>}
 {(id||editor)&&<button className="cm-back" onClick={()=>editor?edit(null):go()}><ArrowLeft size={17}/>{editor?"작성 취소":title+" 목록"}</button>}
 {error&&<p className="cm-note" role="status">{error} {!data&&<button onClick={()=>refresh(tick+1)}>새로고침</button>}</p>}
 {editor?<form className="cm-paper cm-editor" onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);
   const instant=(key:string)=>f.get(key)?String(f.get(key))+":00+09:00":null;
   const starts=instant("starts"),ends=instant("ends");
   if(ends&&starts&&ends<=starts){fail("종료 시간을 시작 시간 이후로 지정해 주세요.");return}
   void send(editor.id?"edit":"create",{category:f.get("category")||editor.category||"자유",title:f.get("title"),body:f.get("body"),revision:editor.revision,starts,ends,seq:Number(f.get("seq")||100),goal:Number(f.get("goal")||0)})
 }}>
 <h2>{events?"이벤트":"게시글"} {editor.id?"수정":"등록"}</h2>
 {(events||admin&&data.staff)&&<label>{events?"이벤트 유형":"게시 유형"}<select name="category" onChange={e=>change(e.target.value)} defaultValue={editor.category} disabled={!!editor.id&&(events||editor.category==="공지")}>{(events?["일일 달성","누적 달성","토너먼트","댓글","투표"]:["자유","공지"]).map(c=><option key={c}>{c}</option>)}</select></label>}
 {events&&<>
 <label>배너 순서 (작은 숫자부터 표시)<input name="seq" type="number" min="1" max="999" required defaultValue={editor.seq??Math.min(999,1+Math.max(0,...data.rows.map((x:any)=>x.seq)))}/></label>
 {["일일 달성","누적 달성","토너먼트"].includes(mode)&&<label>목표 대전 횟수<input type="number" name="goal" min="1" max="10000" defaultValue={editor.goal||1} required/></label>}
 <p>{mode==="일일 달성"?"한국 시간 매일 0시에 초기화됩니다.":mode==="토너먼트"?"이벤트 기간 중 목표를 채운 회원은 참가 자격 명단에 표시됩니다.":mode==="투표"?"세 게임 중 하나를 고르는 투표입니다.":"이벤트 기간 기준으로 집계합니다."}</p>
 <label>시작 일시 (한국 시간)<input type="datetime-local" name="starts" required defaultValue={kst(editor.starts||Date.now())}/></label>
 <label>종료 일시 (선택)<input type="datetime-local" name="ends" defaultValue={editor.ends?kst(editor.ends):""}/></label></>}
 <input aria-label="제목" name="title" required maxLength={70} defaultValue={editor.title} placeholder="제목을 입력하세요"/>
 <textarea aria-label="내용" name="body" rows={8} required maxLength={2400} defaultValue={editor.body} placeholder="공개 게시물입니다. 개인정보는 작성하지 마세요."/>
 <button className="cm-primary" disabled={busy}>{events?(editor.id?"수정 저장":"이벤트 등록"):"저장하기"}</button></form>
 :!id?<>
 <div className="cm-tools">{events?<div>{["전체",...tabNames].map((label,i)=><button key={label} aria-pressed={filter===(i?label:"")} onClick={()=>{page(0);choose(i?label:"")}}>{label}</button>)}</div>:<b>전체 게시글</b>}
 {(!events||admin&&data?.staff)&&<button className="cm-primary" disabled={!data} onClick={()=>user?(change("일일 달성"),edit({})):login()}><PenLine size={16}/>{events?"이벤트 등록":"글쓰기"}</button>}</div>
 {!events&&<form className="cm-search" onSubmit={e=>{e.preventDefault();search(String(new FormData(e.currentTarget).get("term")).trim());page(0)}}><Search size={18}/><input name="term" aria-label="게시글 검색" placeholder="제목 또는 내용 검색" maxLength={60}/><button>검색</button></form>}
 {events&&!user&&<button className="cm-login" onClick={login}>로그인하면 내 진행률을 확인할 수 있어요 <ChevronRight size={16}/></button>}
 {data&&<div className={events?"cm-stairs":"cm-paper cm-list"}>{data.rows.map((x:any,index:number)=>{
 if(admin&&events)return <section key={x.id} className="cm-managed">
 <button className="cm-open" onClick={()=>go(x.id)}><span>{x.status} · 순서 {x.seq}</span><b>{x.title}</b><small>{x.category}{x.goal?" · 목표 "+x.goal+"판":""} · {range(x)}</small></button>{controls(x)}</section>;
 if(x.goal)return <button key={x.id} className={"cm-stair "+(x.category==="토너먼트"?"cm-cup":"")} onClick={()=>go(x.id)}><Step x={x} index={offset+index}/><ChevronRight/></button>;
 const poll=x.category==="투표",Art=poll?Vote:MessageCircle;
 return events?<button key={x.id} className={"cm-event "+(poll?"jade":"blue")} onClick={()=>go(x.id)}>
 <div><span>{x.status}</span><Art size={60} strokeWidth={1.6}/><b>{x.title}</b><small>{range(x)}</small></div>
 <span className="cm-foot">{poll?"투표 "+x.votes+"명":"댓글 "+x.replies+"개"}<ArrowRight size={18}/></span></button>:
 <button key={x.id} className="cm-line" onClick={()=>go(x.id)}><span>{x.category==="공지"&&<Pin size={13}/>}{x.category}</span><div><b>{x.title}</b><small>{x.name} · {date(x.created)}</small></div><MessageCircle size={16}/>{x.replies}</button>
 })}</div>}
 {data&&!data.rows.length&&<p className="cm-empty">{events?"이 조건에 해당하는 이벤트가 없어요.":"해당하는 글이 없어요. 첫 이야기를 남겨 보세요."}</p>}
 {pager(10)}</>:item?<article className="cm-paper">
 <div className="cm-label">{item.category}{events?" · "+item.status:""}</div><h2>{item.title}</h2>
 <small>{events?range(item)+" (한국 시간)":item.name+" · "+date(item.created)}</small>
 {item.goal>0&&<><div className={"cm-stair "+(item.category==="토너먼트"?"cm-cup":"")}><Step x={item} index={0} detail/></div>
 <p>혼자 연습과 취소된 판은 집계되지 않아요. {item.category==="일일 달성"?"매일 한국 시간 0시에 초기화됩니다.":"이벤트 시작일부터 누적됩니다."}</p>
 {item.status==="진행 중"&&(user?<a className="cm-play" href="/#games">게임 고르기 <ArrowRight size={16}/></a>:<button className="cm-primary" onClick={login}>로그인하고 내 진행률 확인</button>)}
 {admin&&data.staff&&data.qualified&&<details><summary>운영자 전용 · 자격 달성 {data.qualified.length}명</summary>{data.qualified.map((r:any,i:number)=><p key={i}>{r.login} · {r.games}판</p>)}</details>}</>}
 <p className="cm-body">{item.body}</p>
 {data.poll&&<div className="cm-poll">{["섯다","도리짓고땡","바둑이"].map((n,i)=>{
  const r=data.poll.find((p:any)=>p.choice===i),count=r?.n||0;
  return <button disabled={busy||item.status!=="진행 중"} aria-pressed={!!r?.mine} key={n} onClick={()=>send("vote",{choice:i})}><i style={{width:(item.votes?count/item.votes*100:0)+"%"}}/>{r?.mine&&<Check size={17}/>}{n}<span>{count}표</span></button>
 })}</div>}
 <div className="cm-ops">
 {admin&&events&&data.staff&&controls(item)}
 {!events&&(item.mine&&item.category!=="공지"||admin&&data.staff&&item.category==="공지")&&<button onClick={()=>{change(item.category);edit(item)}}>수정</button>}
 {!events&&(item.mine&&item.category!=="공지"||admin&&data.staff)&&<button disabled={busy} onClick={()=>remove()}>삭제</button>}
 {!item.mine&&!events&&<button onClick={()=>report("게시글")}><Flag size={14}/>신고</button>}</div>
 {!item.goal&&<><h3>댓글 {item.replies}</h3>
 {events&&item.status!=="진행 중"?<p>진행 중에만 참여할 수 있어요.</p>:user?<form className="cm-reply" onSubmit={e=>{e.preventDefault();void send("reply",{body:draft})}}><textarea value={draft} onChange={e=>type(e.target.value)} placeholder="댓글을 남겨 주세요" maxLength={500} required/><button className="cm-primary" disabled={busy||!draft.trim()}>등록</button></form>:<button className="cm-primary" onClick={login}>로그인하고 {events?"참여하기":"댓글 쓰기"}</button>}
 {data.comments.map((r:any)=><div className="cm-comment" key={r.id}><b>{r.name}</b> <small>{date(r.created)}</small><p className="cm-body">{r.body}</p>
 {r.mine||admin&&data.staff?<button disabled={busy} onClick={()=>remove(r.id)}>삭제</button>:<button onClick={()=>report("댓글 "+r.id)}>신고</button>}</div>)}{pager(30)}</>}</article>:data?<p className="cm-empty">삭제되었거나 찾을 수 없는 글이에요.</p>:null}
 {!data&&!error&&<p className="cm-empty">불러오는 중…</p>}
 </div>
}

function Step({x,index,detail=false}:{x:any;index:number;detail?:boolean}){
 const cup=x.category==="토너먼트",pct=Math.min(100,Math.floor(x.completed*100/x.goal)),Icon=cup?Trophy:([Star,Target,Flame][index%3]||Star);
 return <><i><Icon size={31}/></i><div className="cm-stepinfo">
 <small>{detail?x.category:"STEP "+String(index+1).padStart(2,"0")+" · "+x.category} · {x.status}</small>
 <b>{x.title}</b><div className="cm-track"><div style={{width:pct+"%"}}/></div>
 <div className="cm-count"><span>{x.category==="일일 달성"?"오늘":"누적"} {x.completed} / {x.goal}판</span><strong>{pct===100?(cup?"자격 달성 · ":"달성 · "):""}{pct}% / 100%</strong></div>
 </div></>
}

