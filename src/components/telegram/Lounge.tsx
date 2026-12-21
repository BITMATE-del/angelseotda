import {Desk,Directory} from "./OpsDesk";
import {SponsorEditor,ImageSetting} from "./Sponsors";
import {BarChart3,Wallet,UserRound,UsersRound,ShieldCheck,MessageCircle,LogOut,ChevronRight,Settings,Medal} from "lucide-react";
import "./member.css";
const memberMenu=[
 ["","내 전적",BarChart3],["wallet","충전·내역",Wallet],["profile","프로필",UserRound],
 ["referrals","추천코드",UsersRound],["security","계정 보안",ShieldCheck],["support","고객센터",MessageCircle]
] as const;
import {Security} from "./Security";
import {Community} from "./Community";
import {Referrals} from "./Referrals";
import {FundingPanel} from "./FundingPanel";
import {useEffect,useState} from "react";
import {request} from "./requests";
import {Replay} from "./PlayTools";

const games=["섯다","도리짓고땡","바둑이","맞고","고스톱","윷놀이"];
const slug=["seotda","dori","badugi","matgo","gostop","yut"];
const date=(v:any)=>v?new Date(v).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):"—";
const level=(xp:number)=>["BRONZE","SILVER","GOLD","PLATINUM","DIAMOND","MASTER","ANGEL"][[0,100,300,700,1500,3000,6000].filter(x=>xp>=x).length-1];
const pct=(x:any)=>x.games?Math.round(x.wins*100/x.games)+"%":"—";
export function Password(){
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
return <details className="aa-box"><summary>비밀번호 변경</summary>
  <form onSubmit={change}><label>현재 비밀번호<input required type="password" autoComplete="current-password" name="current"/></label>
  <label>새 비밀번호 (10자 이상)<input required minLength={10} maxLength={128} type="password" autoComplete="new-password" name="next"/></label>
  <label>새 비밀번호 확인<input required type="password" autoComplete="new-password" name="repeat"/></label>
  <p role="status">{notice}</p><button className="aa-go">변경 후 모든 기기에서 로그아웃</button></form></details>
}

export function Staff({overview,refresh}:{overview:any,refresh:()=>void}){
 const [data,set]=useState<any>(null),[query,q]=useState(""),[message,show]=useState(""),[tab,select]=useState("홈"),[filter,chooseFilter]=useState("all");
 function navigate(k:string,f="all"){select(k);chooseFilter(f);show("");window.scrollTo(0,0)}
 const [audit,logTerm]=useState(""),[ticket,caseTerm]=useState("");
 async function load(term=query){
  try{set(await request({action:"staff",query:term,audit,ticket}))}catch(e){show((e as Error).message)}
 }
 useEffect(()=>{void load()},[overview]);
 useEffect(()=>{
   const timer=setInterval(async()=>{
    if(document.hidden)return;
    try{const obj=await request({action:"signals"});if(obj.clock)show("게임 진행 서버 오류가 감지됐어요. 진행 중인 방을 확인하세요.");else if(obj.calls||obj.errors||obj.suspicious)show("로그인 경고 "+obj.suspicious+"건 · 미처리 신고·문의·호출 "+obj.calls+"건 · 서버 오류 "+obj.errors+"건 · 새로고침으로 확인하세요.")}
    catch{show("운영 서버와 연결을 확인해 주세요.")}
   },30000);
   return()=>clearInterval(timer)
 },[]);
 async function save(key:string,value:string,other?:string){
   if((other||key==="emergency"||key.startsWith("pause"))&&!confirm("선택한 항목에 변경을 적용할까요?"))return;
   try{await request({action:"manage",key,value:key==="starts"&&value?new Date(value).toISOString():value,other});show("저장됐어요.");refresh()}catch(e){show((e as Error).message)}
 }
 async function saveImage(key:string,value:string,image?:string){
  await request({action:"manage",key,value,image});
  await load();refresh()
 }
 const owner=data?.role==="owner";
 function field(key:string,label:string,type="text"){
   return <form key={key+data.options[key]} onSubmit={e=>{e.preventDefault();void save(key,String(new FormData(e.currentTarget).get("value")??""))}}><label>{label}
    <input name="value" maxLength={500} defaultValue={key==="starts"&&data.options[key]?new Date(Date.parse(data.options[key])-new Date(data.options[key]).getTimezoneOffset()*60000).toISOString().slice(0,16):data.options[key]??""} type={type}/></label><button>저장</button></form>
 }
 return <section className="at-panel">
 {message&&<p role="status">{message}</p>}
 {data&&<>
 <Desk data={data} overview={overview} tab={tab} go={navigate} refresh={refresh}>
 {tab==="보안"&&<div className="op-box"><Password/></div>}
 {owner&&(tab==="회원"||tab==="포인트")&&<Directory key={tab+filter} initial={filter} log={tab==="포인트"} refresh={refresh}/>}
 {(tab==="이벤트"||tab==="자유게시판")&&<Community key={tab} kind={tab==="이벤트"?"events":"board"} admin user={{}}/>}
 {owner&&tab==="충전신청"&&<FundingPanel admin/>}
 {!owner&&tab==="회원"&&<><form onSubmit={e=>{e.preventDefault();void load()}}><input placeholder="아이디·닉네임 검색" value={query} onChange={e=>q(e.target.value)}/><button>검색</button></form>
 {data.members.map((m:any)=><div className="aa-row" key={m.id}><div><b>{m.alias||m.nickname} · {m.web_login||"회원"}</b><p>{m.online?"접속 중":owner?"최근 로그인":"오프라인"} {owner&&date(m.last_login)} {m.role==="owner"?"최고관리자":m.role?"운영자":""}</p></div>
 {m.role!=="owner"&&(owner||!m.role)&&<div className="at-combos">
 <button onClick={()=>save("quiet",m.quiet?"0":"1",m.id)}>{m.quiet?"채팅 허용":"채팅 제한"}</button>
 {owner&&<><button onClick={()=>save("restricted",m.restricted?"0":"1",m.id)}>{m.restricted?"이용 허용":"이용 제한"}</button>
 {m.web_login&&<button onClick={()=>save("moderator",m.role?"0":"1",m.id)}>{m.role?"운영자 해제":"운영자 지정"}</button>}</>}</div>}
 </div>)}</>}
 {tab==="방"&&<>{owner&&<button className="aa-go" onClick={()=>save("emergency",data.options.emergency==="1"?"0":"1")}>{data.options.emergency==="1"?"전체 긴급점검 해제":"전체 긴급점검 시작"}</button>}{owner&&<div className="at-combos">{games.map((g,i)=><button key={g} aria-pressed={data.options["pause"+i]==="1"} onClick={()=>save("pause"+i,data.options["pause"+i]==="1"?"0":"1")}>{g} {data.options["pause"+i]==="1"?"재개":"점검 시작"}</button>)}</div>}
 <p>점검 중에는 새 방과 입장, 시작이 제한됩니다. 진행 중인 판은 끝까지 진행됩니다.</p>
 {overview.tables.map((t:any)=><div key={t.id} className="aa-row"><div>{games[t.game]} · {t.title} · {t.phase==="play"?"진행":t.phase==="end"?"결과":"대기"}<p>{t.names.join(", ")}</p></div><button disabled={t.phase==="play"} onClick={()=>save("close","",t.id)}>종료</button></div>)}
 {!overview.tables.length&&<p>열린 방이 없습니다.</p>}</>}
 {tab==="신고·문의"&&<><form onSubmit={e=>{e.preventDefault();void load()}}><input value={ticket} onChange={e=>caseTerm(e.target.value)} placeholder="접수번호 · 닉네임 · 내용"/><button>처리 이력 검색</button></form>{data.tickets.map((t:any)=><div key={t.id} className="aa-box">{date(t.at)} · {t.kind} · {t.nickname} · #{t.id.slice(0,8)} · {t.answer?"답변 완료":"접수"}
 {t.answered_at&&<small> · 답변 {date(t.answered_at)}</small>}{t.target_login&&<p>신고 대상 · {t.target_login}</p>}<p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{t.body}</p>{t.answer||<form onSubmit={e=>{e.preventDefault();void save("reply",String(new FormData(e.currentTarget).get("reply")),t.id)}}><input name="reply" required maxLength={500} placeholder="답변"/><button>등록</button></form>}</div>)}{!data.tickets.length&&<p>접수된 문의가 없습니다.</p>}</>}
 {owner&&tab==="총판 관리"&&<Referrals admin/>}
 {owner&&tab==="수수료·손익"&&<Economics rows={data.trials??[]}/>}
 {owner&&tab==="게임 기록"&&<>{data.history.map((x:any)=><details key={x.turn}><summary>{date(x.at)} · {games[x.game]} · {x.details.players.map((p:any)=>p.name).join(", ")}</summary>{x.details.trial&&<p>{x.details.points?"총 팟":"모의 팟"} {x.details.trial.pot}P · 수수료 {x.details.trial.fee===0?"면제":x.details.trial.version===2?"3.3%":"1%"} · {x.details.trial.fee}P · 정산액 {x.details.trial.net}P {x.funded||x.details.funded?"":"(모의)"}</p>}<Replay {...x.details}/></details>)}{!data.history.length&&<p>종료된 대전이 없습니다.</p>}</>}
 {tab==="운영 기록"&&<form onSubmit={e=>{e.preventDefault();void load()}}><input value={audit} onChange={e=>logTerm(e.target.value)} placeholder="담당자 · 작업 · 변경 내용"/><button>기록 검색</button></form>}
 {tab==="운영 기록"&&data.logs.map((l:any,i:number)=><p key={i} style={{overflowWrap:"anywhere"}}>{date(l.at)} · {l.nickname} · {l.action} · {l.detail}</p>)}
 {owner&&tab==="일일 보고서"&&<Daily/>}
 {owner&&tab==="배너 관리"&&<SponsorEditor options={data.options} save={saveImage}/>}
 {owner&&tab==="디자인·공지"&&<>
 <form className="ar-sec" key={data.options.notice+"|"+data.options.starts} onSubmit={async e=>{
 e.preventDefault();const form=new FormData(e.currentTarget),time=String(form.get("starts")||"");
 try{await request({action:"scheduleNotice",notice:form.get("notice"),starts:time?new Date(time).toISOString():""});show("공지와 게시 시각을 저장했어요.");refresh()}catch(err){show((err as Error).message)}
 }}><label>공지 내용<textarea name="notice" maxLength={500} defaultValue={data.options.notice}/></label>
 <label>예약 시각 · 기기 현지 시간 (비우면 즉시 게시)<input type="datetime-local" name="starts" defaultValue={data.options.starts?new Date(Date.parse(data.options.starts)-new Date(data.options.starts).getTimezoneOffset()*60000).toISOString().slice(0,16):""}/></label><button>공지 저장</button></form>
 <button onClick={()=>save("popup",data.options.popup==="1"?"0":"1")}>팝업 {data.options.popup==="1"?"끄기":"켜기"}</button>
 {field("banner","배너 문구 (줄 구분은 | 사용)")}
 <div className="sp-settings">{["logo",...games.map((_,i)=>"dealer"+i)].map((k,i)=><ImageSetting key={k+(data.options[k]||"")} name={k} label={i?games[i-1]+" 딜러":"사이트 로고"} current={data.options[k]||""} save={saveImage}/>)}</div></>}
 </Desk></>}
 </section>
}

export function Member({page,user,section="",balance,logout}:{page:string,user:any,section?:string,balance?:number,logout:()=>void}){
 const current=memberMenu.find(([key])=>key===section)??memberMenu[0];
 const tab=current[0];
 const [filter,pickGame]=useState(-1);
 const [expanded,expand]=useState(false);
 const [visited,visit]=useState(false);
 useEffect(()=>{if(tab==="support")visit(true)},[tab]);

 const [data,set]=useState<any>(null),[message,show]=useState(""),[query,q]=useState(""),[period,periodSet]=useState("week"),[game,select]=useState(-1);
 const [photo,setPhoto]=useState(user.photo??"");
 async function photoFile(file?:File){
   if(!file)return;
   if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>5000000){show("5MB 이하의 JPG, PNG, WebP 파일을 선택하세요.");return}
   try{
    const image=await createImageBitmap(file);
    const side=Math.min(image.width,image.height);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=120;
    canvas.getContext("2d")!.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,120,120);
    image.close();
    const uri=canvas.toDataURL("image/webp",.77);
    if(!uri.startsWith("data:image/webp")||uri.length>=32000)throw Error();
    setPhoto(uri)
   }catch{show("이 파일을 읽을 수 없어요. 다른 사진을 선택하세요.")}
 }
 const [submitting,sending]=useState(false),[receipt,notice]=useState("");
 async function submitCase(form:HTMLFormElement){
   if(submitting)return;
   const body=String(new FormData(form).get("body")||"").trim();
   if(!body){notice("문의 내용을 입력해 주세요.");return}
   sending(true);notice("");
   try{
     const result=await request({action:"ticket",kind:"문의",body});
     form.reset();notice("접수 완료 · #"+result.id.slice(0,8));await load()
   }catch(e){notice((e as Error).message)}
   finally{sending(false)}
 }
 const [alias,rename]=useState(user.nickname),[portrait,avatar]=useState(user.portrait||"♠");
 const [rest,restSet]=useState(()=>Number(localStorage.getItem("arenaRest")||0));
 async function load(){
  try{set(await request({action:page==="friends"?"people":page==="rank"?"rank":"history",query,period,game}))}catch(e){show((e as Error).message)}
 }
 useEffect(()=>{void load();const id=setInterval(()=>{if((page==="friends"||tab==="support")&&!document.hidden)void load()},10000);return()=>clearInterval(id)},[page,period,game,tab]);
 async function send(payload:any){
   try{await request(payload);show("저장됐어요.");if(payload.action==="profile")location.reload();else await load()}
   catch(e){show((e as Error).message)}
 }
 const stats=data?.stats??[];
 const total=stats.reduce((n:number,x:any)=>n+x.games,0),wins=stats.reduce((n:number,x:any)=>n+x.wins,0);
 const xp=total*10+wins*5;
 const [bestTitle,mark]=useState(()=>localStorage.getItem("arenaBadge-"+user.id)||"");
 const [frame,setFrame]=useState(()=>localStorage.getItem("arenaFrame-"+user.id)||"#d8b56e");
 const badges=["연습생",...(total?["첫 대전"]:[]),...(wins?["첫 승"]:[]),...(stats.length>=3?["올라운더"]:[]),...(wins>=10?["10승 달성"]:[])];
 const matches=data?.matches??[];
 let streak=0,best=0;
 for(const m of matches){streak=m.won?streak+1:0;best=Math.max(streak,best)}
 const recent=matches.filter((m:any)=>filter<0||m.game===filter);
 return <section className={page==="me"?"at-panel member":"at-panel"}>
 <nav><a href="#">← 홈</a><b>{page==="friends"?"친구":page==="rank"?"랭킹":"마이페이지"}</b><button onClick={load}>새로고침</button></nav>
 {message&&<p role="status">{message}</p>}
 {page==="friends"?<>
 <form onSubmit={e=>{e.preventDefault();void load()}}><input placeholder="정확한 아이디 또는 닉네임" aria-label="친구 검색" value={query} onChange={e=>q(e.target.value)}/><button>검색</button></form>
 {data?.rows.map((m:any)=>{
 const friend=m.relation==="friend"&&m.incoming==="friend";
 const link=(kind:string)=>send({action:"link",kind,other:m.id});
 return <div className="aa-box" key={m.id}><b>{m.photo?<img className="at-profile" src={m.photo} alt=""/>:m.portrait} {m.name}</b> · {m.online?"접속 중":"오프라인"}<p>{m.games}전 {m.wins}승 · {pct(m)} · {level(m.games*10+m.wins*5)}</p>
 <div className="at-combos">{friend&&m.room&&<a href={"#"+slug[m.room.game]+"/rooms/"+m.room.id}>친구 방으로</a>}
 <button onClick={()=>link(m.relation?"remove":"friend")}>{m.relation==="block"?"차단 해제":friend?"친구 삭제":m.relation?"신청 취소":m.incoming?"친구 수락":"친구 신청"}</button>
 {m.relation!=="block"&&<><button onClick={()=>link("block")}>차단</button><button onClick={()=>{const reason=prompt(m.name+"님 신고 사유");if(reason?.trim())void send({action:"ticket",kind:"신고",other:m.id,body:reason.trim()})}}>신고</button></>}</div></div>})}
 {!data?.rows.length&&<p>친구를 검색하거나 게임방에서 신청하세요.</p>}</>:page==="rank"?<>
 <div className="aa-tabs">{["week","month","quarter"].map((v,i)=><button key={v} aria-pressed={period===v} onClick={()=>periodSet(v)}>{["주간","월간","시즌"][i]}</button>)}</div>
 <div className="at-combos">{["전체",...games].map((x,i)=><button key={i} aria-pressed={game===i-1} onClick={()=>select(i-1)}>{x}</button>)}</div>
 <p>한국 시간 · 시즌은 분기별로 집계합니다. 공동 승리도 1승으로 계산해요.</p>
 {data?.rows.map((r:any,i:number)=><div key={i} className="aa-row"><b>{i+1}　{r.portrait} {r.name}</b><span>{r.wins}승 / {r.games}판 · {pct(r)}</span></div>)}
 {!data?.rows.length&&<p>아직 이 기간의 대전 기록이 없어요.</p>}</>:<>
 <div className="mp-grid">
 <aside>
 <div className="mp-id">
 <a href="#me/profile" aria-label="프로필 편집" className="mp-avatar" style={{borderColor:frame}}>{user.photo?<img src={user.photo} alt=""/>:user.portrait}</a>
 <div><h2>{user.nickname}</h2><span>{data?level(xp)+" · "+xp.toLocaleString()+" XP":"전적 조회 중"}</span></div>
 <a href="#me/profile" aria-label="프로필 설정"><Settings size={19}/></a>
 </div>
 {badges.includes(bestTitle)&&<div className="mp-title"><Medal size={16}/>{bestTitle}</div>}
 <a className="mp-credit" href="#me/wallet"><span>보유잔액</span><b>{balance==null?"—":Number(balance).toLocaleString("ko-KR")+" P"}</b><ChevronRight size={16}/></a>
 <div className="mp-menu" role="navigation" aria-label="마이페이지 메뉴">
 {memberMenu.map(([key,label,Icon])=><a key={key} href={key?"#me/"+key:"#me"} aria-current={tab===key?"page":undefined}><Icon size={20}/>{label}</a>)}
 </div>
 <div className="mp-access"><button type="button" onClick={logout}><LogOut size={15}/>로그아웃</button></div>
 </aside>
 <div className="mp-body">
 {tab===""&&(!data?<p role="status">{message?"전적을 불러오지 못했어요. 새로고침해 주세요.":"전적을 불러오는 중…"}</p>:<>
 <div className="mp-stats">
 <div><span>누적 대전</span><b>{total.toLocaleString()}전</b></div>
 <div><span>승리</span><b>{wins.toLocaleString()}승</b></div>
 <div><span>승률</span><b>{pct({games:total,wins})}</b></div>
 <div><span>최장 연승</span><b>{best}승</b><small>최근 30판</small></div>
 </div>
 <section className="mp-card"><h3>게임별 전적</h3>
 {games.map((name,i)=>{const x=stats.find((r:any)=>r.game===i)??{games:0,wins:0};
 return <a key={name} className="mp-game" href={"#"+slug[i]+"/rooms"} aria-label={name+" 대기방"}>
 <b>{name}</b><div className="mp-track"><div style={{width:x.games?pct(x):0}}/></div><span>{x.games}전 {x.wins}승</span><b>{pct(x)}</b><ChevronRight size={16}/></a>})}
 </section>
 <section className="mp-card"><h3>최근 대전 <small>최대 30판</small></h3>
 <div className="mp-filter">{["전체",...games].map((name,i)=><button key={name} aria-pressed={filter===i-1} onClick={()=>{pickGame(i-1);expand(false)}}>{name}</button>)}</div>
 {filter>=0&&recent.length>0&&<p>최근 {recent.length}판 중 {recent.filter((r:any)=>r.won).length}승 · {recent.filter((r:any)=>r.label==="나가리").length}회 나가리 · {recent.filter((r:any)=>r.funded).length}판 포인트전</p>}
 {recent.slice(0,expanded?30:5).map((x:any)=><details className="mp-match" key={x.game+":"+x.at}><summary><i data-win={x.won}>{x.label==="나가리"?"무":x.won?"승":"패"}</i><span>{games[x.game]} · {x.label}<time>{date(x.at)}</time></span><ChevronRight size={16}/></summary>{x.details.trial&&<p>{x.details.points?"총 팟":"모의 팟"} {x.details.trial.pot}P · 수수료 {x.details.trial.fee===0?"면제":x.details.trial.version===2?"3.3%":"1%"} · {x.details.trial.fee}P · 정산액 {x.details.trial.net}P {x.funded||x.details.funded?"":"(모의)"}</p>}<Replay {...x.details}/></details>)}

 {!recent.length&&<div className="mp-empty"><p>{total?"최근 30판에 이 게임의 기록이 없어요.":"첫 대전을 마치면 여기서 다시 볼 수 있어요."}</p><a href={filter<0?"#games":"#"+slug[filter]+"/rooms"}>게임하러 가기 →</a></div>}
 {recent.length>5&&<button className="mp-more" onClick={()=>expand(!expanded)}>{expanded?"접기":"기록 "+(recent.length-5)+"개 더 보기"}</button>}</section>
 <section className="mp-card"> <details><summary>게임별 족보 기록</summary>{data?.results?.map((r:any,i:number)=><p key={i}>{games[r.game]} · {r.label} · {r.n}회</p>)}{!total&&<p>아직 대전 기록이 없어요.</p>}</details>
 <p>포인트전 누적 수수료 (전체 기간 합산) {stats.reduce((s:number,r:any)=>s+Number(r.burden??0),0).toLocaleString()}P · 본인 단독 승리 팟 기준</p>
</section></>)}
 {tab!==""&&<div className="mp-heading"><h2>{current[1]}</h2><a href="#me">내 전적</a></div>}
 {tab==="wallet"&&<FundingPanel/>}
 {tab==="referrals"&&<Referrals/>}
 <div hidden={tab!=="profile"} className="mp-card">
  <h3>프로필 편집</h3>
 <label>프로필 사진<input type="file" accept="image/jpeg,image/webp,image/png" onChange={e=>void photoFile(e.target.files?.[0])}/></label>
 {photo&&<><img src={photo} className="at-profile" alt="프로필 미리보기"/><button type="button" onClick={()=>setPhoto("")}>사진 제거</button></>}
 <label htmlFor="mp-alias">닉네임</label><input id="mp-alias" maxLength={16} value={alias} onChange={e=>rename(e.target.value)} aria-label="닉네임"/>
 <div className="at-combos">{["♠","♦","♥","♣","🌙","🦊","🐯","🦋","👑","🐉"].map(x=><button key={x} type="button" aria-pressed={portrait===x} onClick={()=>avatar(x)}>{x}</button>)}</div>
 <button className="aa-go" onClick={()=>send({action:"profile",alias,portrait,photo})}>프로필 저장</button>
 <details><summary>업적 · 칭호 · 테두리</summary><p>대전 10 XP, 승리 시 5 XP 추가 · 칭호와 테두리는 이 기기에 저장됩니다.</p>
 <div className="at-combos">{badges.map(x=><button key={x} aria-pressed={bestTitle===x} onClick={()=>{mark(x);localStorage.setItem("arenaBadge-"+user.id,x)}}>{x}</button>)}</div>
 <div className="at-combos">{["#d8b56e","#5ae1af","#e68697","#bfd7fb"].map((x,i)=><button key={x} aria-pressed={frame===x} style={{borderColor:x}} onClick={()=>{setFrame(x);localStorage.setItem("arenaFrame-"+user.id,x)}}>{["골드","에메랄드","루비","실버"][i]}</button>)}</div></details>
</div>
 {tab==="security"&&<div className="mp-security"> <details><summary>로그인 기록 · 한국 시간</summary><p>활성 로그인 {data?.active??0}개</p>
 <button className="at-chip" onClick={()=>{if(confirm("현재 기기를 제외하고 로그아웃할까요?"))void send({action:"otherSessions"})}}>다른 기기 로그아웃</button>{data?.sessions.map((x:any,i:number)=><p key={i}>{date(x.at)}</p>)}</details>
 <Password/>
 {!user.role&&user.login&&<Security/>}
 <details><summary>휴식 알림</summary><div className="at-combos">{[0,30,60,90].map(x=><button key={x} aria-pressed={rest===x} onClick={()=>{localStorage.setItem("arenaRest",String(x));restSet(x);window.dispatchEvent(new Event("arena-rest"))}}>{x?x+"분":"끔"}</button>)}</div></details>
</div>}
 {(visited||tab==="support")&&<div hidden={tab!=="support"} className="mp-card"> <div className="ar-support"><h3>문의 및 답변</h3>
 <form onSubmit={e=>{e.preventDefault();void submitCase(e.currentTarget)}} style={{flexWrap:"wrap"}}>
 <textarea name="body" aria-label="문의 내용" rows={3} disabled={submitting} style={{width:"100%",padding:12,borderRadius:12,border:"1px solid #dae2ea",fontSize:16,resize:"vertical"}} placeholder="문의 내용을 입력하세요. 비밀번호와 개인키는 적지 마세요." maxLength={500} required/>
 <button disabled={submitting}>{submitting?"접수 중":"문의 접수"}</button></form>
 <p role="status">{receipt}</p><button onClick={()=>void load()}>답변 새로고침</button>
 {data?.issues.map((t:any,i:number)=><div key={t.id} style={{overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}><b>#{t.id.slice(0,8)} · {t.answer?"답변 완료":"접수"}</b><p className="ar-question">{t.body}</p><time>{date(t.at)} · {t.kind}</time><p className="ar-answer">{t.answer||"답변 대기 중"}</p></div>)}</div>
</div>}
 </div></div>
 </>}
 </section>
}

function Economics({rows:all}:{rows:any[]}){
 const rows=all;
 const [input,set]=useState(["3000000","9900","10","100","25","500"]);
 const [fixed,price,cost,share,rate,count]=input.map(Number) as [number,number,number,number,number,number];
 const valid=input.every((x,i)=>x.trim()!==""&&Number.isFinite(+x)&&+x>=0&&+x<=([1e11,1e7,100,100,100,1e7][i]!)&&(i>=2&&i<=4||Number.isInteger(+x)));
 const unit=price*(1-cost/100),partner=unit*share/100*rate/100,margin=unit-partner;
 const fmt=(x:number)=>Math.round(x).toLocaleString("ko-KR");
 const sum=(k:string)=>fmt(rows.reduce((a,r)=>a+Number(r[k]),0));
 return <section style={{textAlign:"left",lineHeight:1.65,padding:"12px 0"}}>
 <h3>포인트전 수수료</h3>
 <p>오늘 {sum("today")}P (한국 시간) · 누적 {sum("fee")}P / {sum("n")}판</p>
 <p>단독 승리 시 전체 팟에서 3.3%를 한 번 공제합니다. 총판 배분액이 포함된 수수료입니다.</p>
 {games.map((name,i)=>{const r=rows.find(x=>Number(x.game)===i);return <div className="aa-row" key={name}><div><b>{name} · {fmt(+r?.n||0)}판</b><p>면제 {r?.free??0}판 · 총 팟 {fmt(+r?.pot||0)}P · 오늘 {fmt(+r?.today||0)}P</p></div><strong>{fmt(+r?.fee||0)}P</strong></div>})}
 <hr style={{margin:"20px 0",opacity:.3}}/>
 <h3>월 손익 계산기 · 선택형 상품 (총판 설정과 별도)</h3>
 <p>가정값이며 입력값은 저장되지 않습니다. 추천 매출에서 변동비를 뺀 뒤 총판 몫을 계산합니다. 포인트는 제외합니다.</p>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,190px),1fr))",gap:12,margin:"14px 0"}}>
 {["월 고정비 (원)","결제자당 월매출 (원)","환불·결제 등 변동비율 (%)","추천코드 매출 비중 (%)","총판 배분율 (%)","월 결제자 수 (명)"].map((label,i)=><label key={label}>{label}<input style={{display:"block",width:"100%",padding:10,background:"#101923",color:"#fff",border:"1px solid #64717a",borderRadius:8}} type="number" min="0" step={i>=2&&i<=4?"any":"1"} value={input[i]} onChange={e=>set(input.map((x,j)=>i===j?e.target.value:x))}/></label>)}
 </div>
 {!valid?<p>금액과 인원은 0 이상의 정수, 비율은 0~100으로 입력하세요.</p>:<div style={{padding:16,borderRadius:12,background:"#113e39",color:"white"}}>
 <strong>손익분기점 {margin>0?fmt(Math.ceil(fixed/margin))+"명":fixed?"도달 불가":"0명"} · 월 예상 손익 {fmt(margin*count-fixed)}원</strong>
 <div>상품 매출 {fmt(count*price)}원 · 변동비 {fmt((price-unit)*count)}원</div>
 <div>총판 몫 {fmt(partner*count)}원 · 본사 고정비 차감 전 {fmt(margin*count)}원</div>
 </div>}
 </section>
}




function Daily(){
 const [yesterday,day]=useState(false),[data,set]=useState<any>(),[error,fail]=useState("");
 useEffect(()=>{
 let active=true,t=0;
 set(undefined);fail("");
 async function load(){
 try{const r=await request({action:"report",yesterday});if(active){set(r);fail("")}}
 catch{if(active)fail("집계 지연 · 자동으로 다시 확인합니다.")}
 if(active)t=window.setTimeout(load,60000)
 }
 void load();return()=>{active=false;clearTimeout(t)}
 },[yesterday]);
 const fmt=(v:any)=>Number(v).toLocaleString("ko-KR");
 const s=data?.summary;
 return <><div className="op-tools">{["오늘","어제"].map((v,i)=><button key={v} aria-pressed={yesterday===!!i} onClick={()=>day(!!i)}>{v}</button>)}<small>{data?.date} · 한국 시간 · 1분마다 갱신</small></div>
 {error&&<p role="alert">{error}</p>}
 {s?<><div className="op-box"><h3>회원과 운영</h3><p>가입 {fmt(s.joined)}명 · 로그인 {fmt(s.logins)}명 · 답변 {fmt(s.resolved)}건</p><p>충전 {fmt(s.deposits)}P · 총판 배분 {fmt(s.shares)}P</p>
 {data.games.map((g:any)=><p key={g.game}>{games[g.game]} · {fmt(g.rounds)}판 · 총 팟 {fmt(g.pot)}P · 수수료 {fmt(g.fee)}P</p>)}</div>
 <div className="op-box"><h3>현재 원장 대조</h3><p role="status">정산 불일치 {data.broken}건 · 잔액 차이 {data.balances.length}{data.balances.length===50?"+":""}명</p>
 {data.balances.map((r:any,i:number)=><p key={i}>{r.nickname} · 잔액 차이 {r.diff}P · 예약 차이 {r.gap}P</p>)}</div>
 <div className="op-box"><h3>확인이 필요한 활동</h3><small>공유 기기나 가족 이용도 포함될 수 있습니다. 자동 제재하지 않습니다.</small>
 {!data.pairs.length&&!data.alerts.length&&<p>감지된 항목 없음</p>}
 {data.pairs.map((r:any,i:number)=><p key={i}>{r.a} · {r.b} 함께 {r.n}판 중 각각 {r.wins}승 · {r.other}승</p>)}
 {data.alerts.map((r:any,i:number)=><p key={i}>{r.nickname} · {r.reason} ({r.n}건)</p>)}</div>
 <div className="op-box"><h3>배너 성과</h3><small>화면 50% 이상 1초 노출 기준 · 동일 슬롯에서 1분 내 반복 집계 제외</small>
 {!data.ads.length&&<p>집계된 광고가 없습니다.</p>}
 {data.ads.map((r:any,i:number)=><p key={i}>{r.brand} · {Number(r.slot.slice(7))<6?"메인 "+(Number(r.slot.slice(7))+1):"서브 "+(Number(r.slot.slice(7))-5)} · 노출 {fmt(r.views)} · 클릭 {fmt(r.clicks)} · 클릭률 {+r.views?(100*r.clicks/r.views).toFixed(1)+"%":"—"}</p>)}</div></>:!error&&<p>집계 중…</p>}</>
}

