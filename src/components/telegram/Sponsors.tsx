import {useState,useEffect,useRef} from "react";
import {slots,readSponsor,type Sponsor} from "@/lib/game/sponsor";
import "./sponsors.css";

function Mark({ad}:{ad:Sponsor}){
 const [bad,fail]=useState(false);
 return ad.logo&&!bad?<img src={ad.logo} onError={()=>fail(true)} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span aria-hidden="true">{ad.name.slice(0,1).toUpperCase()}</span>
}
let visit="";
function Unit({ad,main,preview,slot}:{slot?:string;ad:Sponsor;main:boolean;preview:boolean}){
 const ref=useRef<HTMLAnchorElement>(null);
 function record(event:string){
 if(preview||!slot||!ad.active)return;
 visit||=crypto.randomUUID();
 void fetch("/api/public/arena",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"adSignal",visit,slot,brand:ad.name,event})}).catch(()=>{})
 }
 useEffect(()=>{
 if(!ref.current||preview||!slot||!window.IntersectionObserver)return;
 let timer=0,visible=false;
 const arm=()=>{clearTimeout(timer);if(visible&&!document.hidden)timer=window.setTimeout(()=>record("view"),1000)};
 const observer=new IntersectionObserver(([entry])=>{visible=!!entry&&entry.intersectionRatio>=.5;arm()},{threshold:.5});
 observer.observe(ref.current);document.addEventListener("visibilitychange",arm);
 return()=>{observer.disconnect();clearTimeout(timer);document.removeEventListener("visibilitychange",arm)}
 },[slot,ad.name,preview]);
 const content=<><i key={ad.logo}><Mark ad={ad}/></i><span><strong>{ad.name}</strong>{main&&<b>{ad.copy}</b>}</span>{main&&<em>광고</em>}</>;
 const style="sp-unit "+(main?"sp-main":"sp-logo");
 return preview?<div className={style} data-tone={ad.tone}>{content}</div>:<a ref={ref} onClick={()=>record("click")} className={style} data-tone={ad.tone} href={ad.link} aria-label={"광고 · "+ad.name+" "+ad.copy+" 새 창"} rel="noopener noreferrer sponsored" target="_blank">{content}</a>
}
export function Sponsors({options,main=false,compact=false,preview=false}:{options:Record<string,string>;main?:boolean;compact?:boolean;preview?:boolean}){
 const [mobile,size]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(max-width:729px)").matches);
 const [index,step]=useState(0),[paused,pause]=useState(false),[hover,hold]=useState(false),[focused,focus]=useState(false);
 const items=slots.slice(main?0:6,main?6:16).flatMap(key=>{const ad=readSponsor(options?.[key],main);return ad?.active?[{ad,key}]:[]});
 const n=items.length,count=Math.min(n,main?(compact||mobile?1:2):(compact?2:mobile?3:5));
 useEffect(()=>{
  const mq=window.matchMedia("(max-width:729px)");const update=()=>size(mq.matches);
  update();mq.addEventListener("change",update);pause(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  step(Math.floor(Math.random()*Math.max(n,1)));
  return ()=>mq.removeEventListener("change",update)
 },[n]);
 useEffect(()=>{
   if(n<=count||paused||hover||focused)return;
   const timer=setInterval(()=>{if(!document.hidden)step(x=>(x+count)%n)},8000);
   return ()=>clearInterval(timer)
 },[n,count,paused,hover,focused]);
 if(!n)return null;
 return <section className={"sp-strip "+(main?"sp-premium":"sp-partners")} aria-label={main?"제휴 광고":"파트너 광고"}
 onMouseEnter={()=>hold(true)} onMouseLeave={()=>hold(false)} onFocus={e=>focus(e.target.tagName==="A")} onBlur={()=>focus(false)}>
 <div className="sp-line">{!main&&<span>파트너 <small>광고</small></span>}
 {n>count&&<div className="sp-controls">
 <button type="button" aria-label={paused?"광고 자동 전환 시작":"광고 자동 전환 정지"} onClick={()=>pause(!paused)}>{paused?"▶":"Ⅱ"}</button>
 <button type="button" aria-label="다음 광고" onClick={()=>step(x=>(x+count)%n)}>›</button></div>}</div>
 <div className="sp-items">{Array.from({length:count},(_,i)=>{const {ad,key}=items[(i+index)%n]!;return <Unit slot={key} key={key} ad={ad} main={main} preview={preview}/>})}</div>
 </section>
}
const blank:Sponsor={name:"",copy:"",link:"",logo:"",tone:0,active:true};
const examples=["Mellow","Onda","모닝빈","DAYO","리프","누리","LUMI","노트","Brio","BLOOM","모아","Wave","리듬","오후","Hue","단비"];
const sample=Object.fromEntries(slots.map((k,i)=>[k,JSON.stringify({...blank,name:examples[i],tone:i%4,link:"https://example.com",copy:["취향을 담은 작은 선물","주말에 떠나는 짧은 여행","오늘의 커피 한 잔","매일 만나는 새로운 취향","나를 위한 작은 쉼표","좋은 하루의 시작"][i]||""})]));
export function SponsorEditor({options,save}:{options:Record<string,string>;save:(key:string,value:string)=>Promise<void>}){
 const [slot,pick]=useState(0),[demo,toggle]=useState(false),[busy,lock]=useState(false);
 const key=slots[slot]!,main=slot<6,raw=options[key]||"";
 const [ad,edit]=useState<Sponsor>(readSponsor(raw,main)||blank);
 useEffect(()=>{edit(readSponsor(raw,main)||blank)},[slot,raw]);
 const value=JSON.stringify({...ad,copy:main?ad.copy:""});
 const valid=readSponsor(value,main);
 async function submit(v:string){lock(true);try{await save(key,v)}finally{lock(false)}}
 const display=demo?sample:{...options,[key]:value};
 return <section className="sp-admin">
 <h3>배너 관리</h3>
 <p>메인 최대 6개 · 하단 파트너 최대 10개 · 8초 자동 순환</p>
 <div className="sp-slots">{slots.map((k,i)=><button key={k} disabled={busy} aria-pressed={slot===i} onClick={()=>{pick(i);toggle(false)}}>{i<6?"메인 "+(i+1):"서브 "+(i-5)}<small>{readSponsor(options[k],i<6)?.active?"게시 중":options[k]?"중지":"비어 있음"}</small></button>)}</div>
 <form className="sp-form" onSubmit={e=>{e.preventDefault();if(valid)void submit(value)}}>
 {(["name","copy","logo","link"] as const).map((f,i)=>!main&&f==="copy"?null:<label key={f}>{["업체명","메인 문구","로고 주소 · 선택","연결 주소"][i]}
 <input required={f!=="logo"} maxLength={[18,32,320,320][i]} placeholder={i>=2?"https://":""} type={i>=2?"url":"text"} value={ad[f]} onChange={e=>edit({...ad,[f]:e.target.value})}/></label>)}
 <label>테마<select value={ad.tone} onChange={e=>edit({...ad,tone:Number(e.target.value)})}>{["민트","라벤더","살구","하늘"].map((t,i)=><option key={t} value={i}>{t}</option>)}</select></label>
 <label>상태<select value={Number(ad.active)} onChange={e=>edit({...ad,active:e.target.value==="1"})}><option value="1">게시</option><option value="0">중지</option></select></label>
 <button disabled={!valid||busy}>저장</button><button type="button" disabled={!raw||busy} onClick={()=>{if(confirm("선택한 광고를 삭제할까요?"))void submit("")}}>삭제</button>
 </form>
 <p role="status">{!valid?"업체명과 필수 항목을 입력하세요. 주소는 HTTPS만 사용할 수 있어요.":"저장하면 25초 이내에 로비에 반영됩니다."}</p>
 <button type="button" onClick={()=>toggle(!demo)}>{demo?"편집 화면으로":"예시 업체 16개로 미리보기"}</button>
 <div className="sp-demo"><strong>{demo?"예시 미리보기 · 실제 게시되지 않아요":"선택한 광고 미리보기"}</strong>
 {demo?<><Sponsors options={display} main preview/><Sponsors options={display} preview/></>:<Unit ad={{...ad,name:ad.name||"업체명",copy:ad.copy||"메인 문구"}} main={main} preview/>}</div>
 </section>
}

