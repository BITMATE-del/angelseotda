import {useEffect,useState,useRef} from "react";
import {ArrowLeft,ArrowRight,ChevronRight,Search,UsersRound,Wallet,Gamepad2,LifeBuoy,RefreshCw,ShieldCheck,Activity} from "lucide-react";
import {request} from "./requests";
import "./ops.css";

const fmt=(x:any)=>Number(x??0).toLocaleString("ko-KR"),points=(x:any)=>fmt(x)+"P";
const time=(x:any)=>x?new Date(x).toLocaleString("ko-KR",{year:"2-digit",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Seoul"}):"기록 없음";
const games=["섯다","도리짓고땡","바둑이","맞고","고스톱","윷놀이"];
const kinds:Record<string,string>={credit:"지급",debit:"차감",freeze:"포인트 동결",thaw:"동결 해제",note:"운영 메모",logout:"전체 로그아웃",match:"대전",share:"총판 배분",deposit:"충전"};
const labels:Record<string,string>={"홈":"운영 현황","회원":"회원 관리","방":"게임방 · 점검","포인트":"포인트 처리 기록","충전신청":"충전 관리","디자인·공지":"공지 · 사이트 설정","보안":"관리자 보안"};
const groups=[["운영",["홈","일일 보고서","회원","신고·문의","방"]],["포인트",["충전신청","포인트","총판 관리","수수료·손익"]],["콘텐츠",["이벤트","자유게시판","배너 관리","디자인·공지"]],["기록과 보안",["게임 기록","운영 기록","보안"]]] as const;
type Navigate=(tab:string,filter?:string)=>void;
export function Desk({data,overview,tab,go,refresh,children}:{data:any,overview:any,tab:string,go:Navigate,refresh:()=>void,children:React.ReactNode}){
 const owner=data.role==="owner",s=data.summary,c=data.counts;
 const allowed=(k:string)=>owner||["홈","보안","운영 기록"].includes(k)||(["회원","방"].includes(k)&&["all","rooms"].includes(data.scope||"all"))||(k==="신고·문의"&&["all","support"].includes(data.scope||"all"))||(["이벤트","자유게시판"].includes(k)&&["all","content"].includes(data.scope||"all"));
 const groupsForRole=groups.map(([label,list])=>({label,list:list.filter(allowed)})).filter(g=>g.list.length);
 const title=(k:string)=>labels[k]??k;
 const open=s?.open??data.tickets.filter((x:any)=>!x.answer).length;
 const metrics=[
  [UsersRound,"전체 회원",overview.summary.total,"회원","all"],
  [Activity,"접속 중",c.online,"회원","online"],
  [Gamepad2,"진행 중인 방",c.active,"방","all"],
  [LifeBuoy,"미답변 문의",open,"신고·문의","all"]
 ] as const;
 return <div className="ops">
 <aside><div className="op-role"><ShieldCheck size={19}/>{owner?"총관리자":"운영자"}</div>
 {groupsForRole.map(g=><div key={g.label}><small>{g.label}</small>{g.list.map(k=><button type="button" key={k} aria-current={tab===k?"page":undefined} onClick={()=>go(k)}>{title(k)}{k==="신고·문의"&&Number(open)>0?<em>{open}</em>:tab===k?<ChevronRight size={15}/>:null}</button>)}</div>)}</aside>
 <div className="op-main">
 <div className="op-head"><h2>{title(tab)}</h2><select aria-label="운영 메뉴" value={tab} onChange={e=>go(e.target.value)}>{groupsForRole.map(g=><optgroup label={g.label} key={g.label}>{g.list.map(k=><option key={k} value={k}>{title(k)}</option>)}</optgroup>)}</select>
 {tab!=="회원"&&tab!=="포인트"?<button onClick={refresh}><RefreshCw size={15}/> 새로고침</button>:<button onClick={()=>go("홈")}>운영 현황</button>}</div>
 {data.options.emergency==="1"&&<button className="op-warn" onClick={()=>go("방")}>전체 긴급점검 중 · 게임방 관리 열기</button>}
 {tab==="홈"&&<>
 <div className="op-grid">{metrics.filter(m=>allowed(m[3])).map(([Icon,label,num,k,f])=><button key={label} onClick={()=>go(k,f)}><span><Icon size={17}/>{label}</span><b>{fmt(num)}</b></button>)}</div>
 {owner&&s&&<div className="op-split">
 <div className="op-total"><span><Wallet size={19}/> 전체 회원 보유잔액</span><strong>{points(s.balance)}</strong>
 <div>예약 중 {points(s.reserved)} · 동결 잔액 {points(s.blocked)}</div>
 <button onClick={()=>go("회원")}>회원 포인트 관리 <ArrowRight size={16}/></button></div>
 <div className="op-box"><h3>확인이 필요한 항목</h3>
 {([["충전 확인 대기",s.deposits,"충전신청","all"],["동결된 회원",s.frozen,"회원","frozen"],["미답변 신고·문의",open,"신고·문의","all"]] as const).map(([l,n,k,f])=><button className="op-line" key={l} onClick={()=>go(k,f)}>{l}<b>{fmt(n)} <ChevronRight size={15}/></b></button>)}</div></div>}
 <div className="op-box"><h3>오늘의 운영 <small>한국 시간 기준</small></h3>
 <button className="op-line" onClick={()=>go("회원","new")}>최근 24시간 가입<b>{fmt(c.joined)}명</b></button>
 {owner&&<><button className="op-line" onClick={()=>go("수수료·손익")}>오늘 포인트전<b>{fmt(s?.rounds)}판</b></button><button className="op-line" onClick={()=>go("포인트")}>오늘 지급 − 차감<b>{points(s?.changed)}</b></button></>}
 <button className="op-line" onClick={()=>go("방")}>게임 점검 현황<b>{games.filter((_,i)=>data.options["pause"+i]==="1").join(", ")||"개별 점검 없음"}</b></button>
 <button className="op-line" onClick={()=>go("보안")}>관리자 비밀번호<b>변경하기</b></button>
 <p>현재 서버 오류 누계 {fmt(data.errors)}건 · 15초마다 갱신</p></div>
 </>}
 {children}</div></div>
}

function Pager({page,set,more}:{page:number,set:(n:number)=>void,more:boolean}){
 if(!page&&!more)return null;
 return <div className="op-pager"><button disabled={!page} onClick={()=>set(page-1)}>이전</button>{page+1} 쪽<button disabled={!more} onClick={()=>set(page+1)}>다음</button></div>
}
function Entry({r}:{r:any}){
 return <div className="op-entry"><div><b>{r.login&&r.login+" · "}{kinds[r.kind]} {r.game!=null&&games[r.game]}</b>
 <small>{time(r.at)} {r.operator&&" · "+r.operator}</small>{r.reason&&<p>{r.reason}</p>}</div>
 <div>{Number(r.delta)!==0&&<b style={{color:Number(r.delta)>0?"#00826a":"#b73a33"}}>{Number(r.delta)>0?"+":""}{points(r.delta)}</b>}
 {r.remaining!=null&&<small>잔액 {points(r.remaining)}</small>}</div></div>
}
export function Directory({log=false,initial,refresh}:{log?:boolean,initial:string,refresh:()=>void}){
 const [filter,setFilter]=useState(initial),[page,setPage]=useState(0),[query,search]=useState(""),[rows,set]=useState<any>(),[error,fail]=useState(""),[rev,update]=useState(0),[member,open]=useState("");
 useEffect(()=>{let live=true;set(undefined);fail("");
 const timer=setTimeout(()=>{void request({action:log?"opsLog":"opsMembers",query,filter,page}).then(r=>{if(live)set(r)}).catch(e=>{if(live)fail(e.message)})},query?220:0);
 return()=>{live=false;clearTimeout(timer)}},[query,page,filter,rev,log]);
 const filters=log?{all:"전체 처리",...Object.fromEntries(Object.entries(kinds).slice(0,6))}:{all:"전체 회원",online:"접속 중",new:"신규 가입",frozen:"포인트 동결",restricted:"이용·채팅 제한",funded:"잔액 보유",held:"예약 잔액",staff:"운영진"};
 if(member)return <MemberDesk key={member} id={member} close={()=>{open("");update(x=>x+1)}} refresh={refresh}/>;
 return <div className="op-box">
 <div className="op-find"><label><Search size={18}/><input type="search" aria-label="회원 검색" value={query} placeholder={log?"회원 · 담당자 · 사유 검색":"아이디 · 닉네임 · 추천코드"} onChange={e=>{search(e.target.value);setPage(0)}}/></label>
 <select aria-label="조회 조건" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>{Object.entries(filters).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <button aria-label="목록 갱신" onClick={()=>update(x=>x+1)}><RefreshCw size={16}/></button></div>
 {error?<p role="alert">{error}</p>:!rows?<p>불러오는 중…</p>:<>
 {!rows.rows.length&&<p>조건에 맞는 결과가 없습니다.</p>}
 {rows.rows.map((m:any)=>log?<Entry key={m.request_id} r={m}/>:<button className="op-person" key={m.id} onClick={()=>open(m.id)}>
 <span><b>{m.alias||m.nickname}</b><small>{m.web_login||"웹 아이디 없음"} · {m.code||"직속"}</small></span>
 <span>{m.status!=="ACTIVE"?"비활성":m.frozen?<em>동결</em>:m.restricted?"이용 제한":m.role==="owner"?"총관리자":m.role?"운영자":m.online?"접속 중":"오프라인"}{m.quiet&&" · 채팅 제한"}</span>
 <span><b>{points(m.points)}</b><small>{Number(m.reserved)?points(m.reserved)+" 예약":"보유잔액"}</small></span><ChevronRight size={17}/></button>)}
 <Pager page={page} set={setPage} more={rows.more}/></>}
 </div>
}

function MemberDesk({id,close,refresh}:{id:string,close:()=>void,refresh:()=>void}){
 const [data,set]=useState<any>(),[page,setPage]=useState(0),[message,show]=useState(""),[busy,lock]=useState(false),[kind,pick]=useState(""),[amount,write]=useState(""),[reason,note]=useState(""),[review,preview]=useState<any>();
 const seq=useRef(0),submitting=useRef(false);
 async function load(p=0){
   const n=++seq.current;
   try{const r=await request({action:"opsWallet",member:id,page:p});if(n===seq.current){set(r);setPage(p)}}
   catch(e){if(n===seq.current){show((e as Error).message);set(undefined)}}
 }
 useEffect(()=>{void load()},[id]);
 const a=data?.account,adjust=kind==="credit"||kind==="debit",value=adjust?Number(amount):0;
 const after=Number(a?.points)+(kind==="debit"?-value:value),available=a?.frozen?0:Number(a?.points)-Number(a?.reserved);
 function reset(k=""){pick(k);note("");write("");preview(undefined);show("")}
 function check(){
   preview({action:"opsChange",token:crypto.randomUUID(),member:id,kind,amount:value,reason:reason.trim(),before:Number(a.points),reserved:Number(a.reserved),revision:Number(a.revision),frozen:a.frozen})
 }
 async function execute(body:any){
   if(submitting.current)return;
   submitting.current=true;lock(true);show("");
   try{await request(body);reset();show("처리했습니다. 변경 내역을 확인해 주세요.");refresh();await load()}
   catch(e){show((e as Error).message)}
   finally{submitting.current=false;lock(false)}
 }
 const editable=a&&a.status==="ACTIVE"&&a.role!=="owner";
 const title=a?.web_login||a?.nickname;
 return <>
 <div className="op-tools"><button disabled={busy} onClick={close}><ArrowLeft size={16}/>회원 목록</button>
 <button disabled={busy} onClick={()=>{reset();void load()}}>잔액 새로고침</button></div>
 {message&&<p role="status">{message}</p>}
 {a&&<><div className="op-box">
 <h3>{a.alias||a.nickname} <small>{a.web_login} · {a.code||"본사 직속"}</small> {a.frozen&&<em>포인트 동결</em>}</h3>
 <details style={{marginBlock:12}}><summary>가입 정보 · 지갑주소와 텔레그램</summary>
 <div style={{display:"grid",gap:6,padding:"12px 0",overflowWrap:"anywhere",userSelect:"text"}}>
 <strong>지갑주소 (TRC20)</strong><span>{a.web_wallet_address||"미등록"}</span>
 <strong>텔레그램 아이디</strong><span>{a.web_telegram_username?"@"+a.web_telegram_username:"미등록"}</span>
 <small>회원이 입력한 정보입니다. 소유 인증은 거치지 않았습니다.</small></div></details>
 <p>가입 {time(a.created_at)} · 최근 로그인 {time(a.last_login)} · 로그인 세션 {a.sessions}개 · 미답변 {a.cases}건</p>
 <div className="op-money">{[["보유잔액",a.points],["이용 가능",available],["예약 중",a.reserved]].map(([label,v])=><div key={label}>{label}<strong>{points(v)}</strong></div>)}</div>
 {editable?<><div className="op-tools">{["credit","debit",a.frozen?"thaw":"freeze","note"].map(k=><button type="button" key={k} disabled={busy||a.frozen&&(k==="credit"||k==="debit")} aria-pressed={kind===k} onClick={()=>reset(k)}>{kinds[k]}</button>)}</div>
 {kind&&<div className="op-edit"><h3>{title} · {kinds[kind]}</h3>
 {kind==="freeze"&&<p>새 충전 신청과 포인트전 참여를 막습니다. 이미 접수된 충전과 진행 중인 판은 정산되고 잔액은 동결됩니다.</p>}
 {kind==="thaw"&&<p>예약 중인 포인트를 제외한 잔액을 다시 사용할 수 있습니다.</p>}
 {kind==="logout"&&<p>이 회원의 모든 기기에서 로그인이 해제됩니다.</p>}
 {kind==="note"&&<p>총관리자만 열람할 수 있습니다. 비밀번호나 인증 코드는 기록하지 마세요.</p>}
 {!review?<>{adjust&&<><label>포인트 수량<input inputMode="numeric" autoComplete="off" value={amount} placeholder="정수로 입력" onChange={e=>{const s=e.target.value.replace(/,/g,"");if(/^\d{0,16}$/.test(s))write(s)}}/></label>
 <p>변경 후 잔액 <b>{points(after)}</b>{kind==="debit"&&value>available&&" · 이용 가능 잔액을 초과했습니다."}</p></>}
 <label>{kind==="note"?"운영 메모":"처리 사유"}<textarea rows={2} maxLength={200} value={reason} onChange={e=>note(e.target.value)} placeholder="처리 기록에 남길 내용을 입력하세요"/></label>
 <div className="op-tools"><button onClick={()=>reset()}>취소</button><button className="op-primary" disabled={!reason.trim()||adjust&&(!Number.isSafeInteger(value)||!Number.isSafeInteger(after)||value<=0||kind==="debit"&&value>available)} onClick={check}>내용 확인</button></div></>:<>
 <p><b>{kinds[kind]} {adjust&&points(value)}</b>{adjust&&" · "+points(a.points)+" → "+points(after)}</p><p>{review.reason}</p>
 <div className="op-tools"><button disabled={busy} onClick={()=>preview(undefined)}>수정</button><button className="op-primary" disabled={busy} onClick={()=>execute(review)}>{busy?"처리 중…":kinds[kind]+" 확정"}</button></div></>}
 </div>}
 <details><summary>접속 · 이용 제한 · 운영자 권한</summary>
 <div className="op-tools"><button disabled={busy} onClick={()=>reset("logout")}>전체 로그아웃</button>
 {([["quiet",a.quiet,"채팅 허용","채팅 제한"],["restricted",a.restricted,"이용 허용","이용 제한"],["moderator",a.role,"운영자 해제","운영자 지정"]] as const).map(([key,on,undo,apply])=>key==="moderator"&&!a.web_login?null:<button key={key} disabled={busy} onClick={()=>{if(confirm(title+" 회원에게 "+(on?undo:apply)+"을 적용할까요?"))void execute({action:"manage",key,value:on?"0":"1",other:id})}}>{on?undo:apply}</button>)}</div>
 {a.role==="moderator"&&<label>운영 범위<select disabled={busy} value={a.scope??"all"} onChange={e=>void execute({action:"manage",key:"scope",other:id,value:e.target.value})}><option value="support">문의 답변</option><option value="rooms">게임방 · 채팅</option><option value="content">이벤트 · 게시판</option><option value="all">일반 운영 전체</option></select></label>}
 <p>이용 제한은 로그인과 서비스 이용을 차단합니다. 운영자는 회원 잔액을 변경할 수 없습니다.</p></details></>:<p>보호 계정 또는 비활성 계정입니다. 조회만 가능합니다.</p>}
 </div>
 <div className="op-box"><h3>거래 및 처리 이력 <small>최신순 · 한국 시간</small></h3>
 {!data.rows.length&&<p>기록이 없습니다.</p>}{data.rows.map((r:any,i:number)=><Entry key={i} r={r}/>)}<Pager page={page} set={n=>{if(!busy&&!review)void load(n)}} more={data.more}/></div></>}
 </>
}


