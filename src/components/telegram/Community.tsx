import {useEffect,useState} from "react";
import {Gift,MessagesSquare,ArrowRight,ArrowLeft,ChevronRight,Vote,MessageCircle,PenLine,Search,Check,Flag,Pin} from "lucide-react";
import {request} from "./requests";
import "./community.css";

const categories=["자유","질문","공략","친구 찾기"];
const kst=(s:any)=>new Date(+new Date(s)+32400000).toISOString().slice(0,16);
const date=(s:string)=>kst(s).replaceAll("-",".").replace("T"," ");
const range=(x:any)=>x.ends?date(x.starts)+" ~ "+date(x.ends):date(x.starts).slice(0,10)+"부터 · 종료일 미정";
export function Doors(){return <div className="cm-doors">{[Gift,MessagesSquare].map((Icon,i)=><a key={i} href={i?"#board":"#events"}><i><Icon/></i><div><b>{i?"자유게시판":"이벤트"}</b><span>{i?"공략을 나누고 함께할 친구를 찾아보세요":"진행 중인 투표와 댓글 이벤트를 만나보세요"}</span></div><ChevronRight size={19}/></a>)}</div>}
export function Community({kind,topic="",admin=false,user,login=()=>{}}:{kind:string;topic?:string;admin?:boolean;user:any;login?:()=>void}){
 const events=kind==="events",title=events?"이벤트":"자유게시판";
 const [id,open]=useState(topic),[data,set]=useState<any>(),[error,fail]=useState(""),[busy,lock]=useState(false),[editor,edit]=useState<any>(null),[filter,choose]=useState(""),[query,search]=useState(""),[offset,page]=useState(0),[tick,refresh]=useState(0),[draft,type]=useState("");
 useEffect(()=>{let valid=true;set(undefined);fail("");
 request({action:"communityRead",kind,id,filter,query,offset}).then(d=>{if(valid)set(d)}).catch(e=>{if(valid)fail(e.message)});return()=>{valid=false}
 },[id,filter,query,offset,tick,kind]);
 const item=id?data?.rows[0]:null;
 const go=(next="")=>{edit(null);type("");page(0);fail("");if(admin){open(next);refresh(n=>n+1)}else location.hash=kind+(next?"/"+next:"")};
 async function send(op:string,fields:any={}){
  if(!user)return login();if(busy)return;lock(true);fail("");
  try{
   if(op==="report"){await request({action:"ticket",kind:"신고",body:title+" / "+item.title+" / "+id+" / "+fields.note});fail("신고를 접수했어요.");return}
   const result=await request({action:"communityWrite",kind,id,op,...fields});
   if(op==="create")go(result.id);
   else if(op==="remove")go();
   else {edit(null);if(op==="reply"){type("");page(0)}refresh(n=>n+1)}
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 const report=(target:string)=>{if(!user)return login();const note=prompt("신고 사유를 적어 주세요.");if(note?.trim())void send("report",{note:target+" · "+note.slice(0,240)})};
 const remove=(reply?:string)=>{if(confirm(reply?"이 댓글을 삭제할까요?":"이 글을 목록에서 내릴까요?"))void send(reply?"removeReply":"remove",{reply})};
 const pager=(step:number)=>(offset>0||data?.more)&&<div className="cm-pages"><button disabled={!offset} onClick={()=>page(offset-step)}>이전</button>{Math.floor(offset/step)+1} 페이지<button disabled={!data?.more} onClick={()=>page(offset+step)}>다음</button></div>;
 const tabNames=events?["진행 중","예정","종료"]:categories;
 const Icon=events?Gift:MessagesSquare;
 return <div className={"cm "+(events?"cm-events":"cm-board")}>
 {!admin&&!id&&!editor&&<div className="cm-hero"><div><small>{events?"EVENTS":"COMMUNITY"}</small><h1>{title}</h1><p>{events?"한 표로 고르고, 댓글로 참여해 보세요.":"오늘의 한 판부터 나만의 공략까지, 자유롭게 이야기해요."}</p></div><div className="cm-art"><i/><Icon strokeWidth={1.6}/><i/></div></div>}
 {(id||editor)&&<button className="cm-back" onClick={()=>editor?edit(null):go()}><ArrowLeft size={17}/>{editor?"작성 취소":title+" 목록"}</button>}
 {error&&<p className="cm-note" role="status">{error} {!data&&<button onClick={()=>refresh(tick+1)}>새로고침</button>}</p>}
 {editor?<form className="cm-paper cm-editor" onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);
   const instant=(key:string)=>f.get(key)?String(f.get(key))+":00+09:00":null;
   const starts=instant("starts"),ends=instant("ends");
   if(ends&&starts&&ends<=starts){fail("종료 시간을 시작 시간 이후로 지정해 주세요.");return}
   void send(editor.id?"edit":"create",{category:f.get("category")||editor.category,title:f.get("title"),body:f.get("body"),revision:editor.revision,starts,ends})
 }}>
 <h2>{events?"이벤트":"게시글"} {editor.id?"수정":"등록"}</h2>
 <label>분류<select name="category" defaultValue={editor.category} disabled={!!editor.id&&(events||editor.category==="공지")}>{(events?["댓글","투표"]:data.staff?[...categories,"공지"]:categories).map(c=><option key={c}>{c}</option>)}</select></label>
 {events&&<><p>투표는 섯다·도리짓고땡·바둑이 중 하나를 고르는 방식입니다.</p>
 <label>시작 일시 (한국 시간)<input type="datetime-local" name="starts" required defaultValue={kst(editor.starts||Date.now())}/></label>
 <label>종료 일시 (선택)<input type="datetime-local" name="ends" defaultValue={editor.ends?kst(editor.ends):""}/></label></>}
 <input aria-label="제목" name="title" required maxLength={70} defaultValue={editor.title} placeholder="제목을 입력하세요"/>
 <textarea aria-label="내용" name="body" rows={8} required maxLength={2400} defaultValue={editor.body} placeholder="공개 게시물입니다. 개인정보는 작성하지 마세요."/>
 <button className="cm-primary" disabled={busy}>저장하기</button></form>
 :!id?<>
 <div className="cm-tools"><div>{["전체",...tabNames].map((label,i)=><button key={label} aria-pressed={filter===(i?label:"")} onClick={()=>{page(0);choose(i?label:"")}}>{label}</button>)}</div>
 {(!events||data?.staff)&&<button className="cm-primary" disabled={!data} onClick={()=>user?edit({}):login()}><PenLine size={16}/>{events?"이벤트 등록":"글쓰기"}</button>}</div>
 {!events&&<form className="cm-search" onSubmit={e=>{e.preventDefault();search(String(new FormData(e.currentTarget).get("term")).trim());page(0)}}><Search size={18}/><input name="term" aria-label="게시글 검색" placeholder="제목 또는 내용 검색" maxLength={60}/><button>검색</button></form>}
 {data&&<div className={events?"cm-grid":"cm-paper cm-list"}>{data.rows.map((x:any)=>{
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
 <p className="cm-body">{item.body}</p>
 {data.poll&&<div className="cm-poll">{["섯다","도리짓고땡","바둑이"].map((n,i)=>{
  const r=data.poll.find((p:any)=>p.choice===i),count=r?.n||0;
  return <button disabled={busy||item.status!=="진행 중"} aria-pressed={!!r?.mine} key={n} onClick={()=>send("vote",{choice:i})}><i style={{width:(item.votes?count/item.votes*100:0)+"%"}}/>{r?.mine&&<Check size={17}/>}{n}<span>{count}표</span></button>
 })}</div>}
 <div className="cm-ops">
 {(item.mine||data.staff&&(events||item.category==="공지"))&&<button onClick={()=>edit(item)}>수정</button>}
 {(item.mine||data.staff)&&<button disabled={busy} onClick={()=>remove()}>삭제</button>}
 {!item.mine&&!events&&<button onClick={()=>report("게시글")}><Flag size={14}/>신고</button>}</div>
 <h3>댓글 {item.replies}</h3>
 {events&&item.status!=="진행 중"?<p>진행 중에만 참여할 수 있어요.</p>:user?<form className="cm-reply" onSubmit={e=>{e.preventDefault();void send("reply",{body:draft})}}><textarea value={draft} onChange={e=>type(e.target.value)} placeholder="댓글을 남겨 주세요" maxLength={500} required/><button className="cm-primary" disabled={busy||!draft.trim()}>등록</button></form>:<button className="cm-primary" onClick={login}>로그인하고 {events?"참여하기":"댓글 쓰기"}</button>}
 {data.comments.map((r:any)=><div className="cm-comment" key={r.id}><b>{r.name}</b> <small>{date(r.created)}</small><p className="cm-body">{r.body}</p>
 {r.mine||data.staff?<button disabled={busy} onClick={()=>remove(r.id)}>삭제</button>:<button onClick={()=>report("댓글 "+r.id)}>신고</button>}</div>)}{pager(30)}</article>:data?<p className="cm-empty">삭제되었거나 찾을 수 없는 글이에요.</p>:null}
 {!data&&!error&&<p className="cm-empty">불러오는 중…</p>}
 </div>
}
