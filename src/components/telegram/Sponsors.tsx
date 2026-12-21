import {useState,useEffect,useRef} from "react";
import {slots,readSponsor,type Sponsor} from "@/lib/game/sponsor";
import "./sponsors.css";

function Mark({ad}:{ad:Sponsor}){
 const [bad,fail]=useState(false);
 return ad.logo&&!bad?<img src={ad.logo} onError={()=>fail(true)} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span aria-hidden="true">{ad.name.slice(0,1).toUpperCase()}</span>
}
let visit="";
function Unit({ad,main,preview,slot,inline=false}:{inline?:boolean;slot?:string;ad:Sponsor;main:boolean;preview:boolean}){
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
 const content=ad.banner?<><img className="sp-art" src={ad.banner} alt={ad.name}/><em>광고</em></>:<><i key={ad.logo}><Mark ad={ad}/></i><span><strong>{ad.name}</strong>{main&&<b>{ad.copy}</b>}</span>{main&&<em>광고</em>}</>;
 const style="sp-unit "+(ad.banner?"sp-poster":main?"sp-main":"sp-logo");
 return preview?<div className={style} data-tone={ad.tone}>{content}</div>:<a style={inline && ad.banner ? {maxWidth:180,height:"auto",aspectRatio:"10 / 7",justifySelf:"center",alignSelf:"center",background:"transparent"} : undefined} ref={ref} onClick={()=>record("click")} className={style} data-tone={ad.tone} href={ad.link} aria-label={"광고 · "+ad.name+" "+ad.copy+" 새 창"} rel="noopener noreferrer sponsored" target="_blank">{content}</a>
}
export function Sponsors({options,main=false,compact=false,preview=false,rail=false}:{options:Record<string,string>;main?:boolean;compact?:boolean;preview?:boolean;rail?:boolean}){
 const [mobile,size]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(max-width:729px)").matches);
 const [index,step]=useState(0),[paused,pause]=useState(false),[hover,hold]=useState(false),[focused,focus]=useState(false);
 const items=slots.slice(main?0:6,main?6:16).flatMap(key=>{const ad=readSponsor(options?.[key],main);return ad?.active && !(main && ad.banner && !rail && !preview) ? [{ad,key}] : []});
 const [wide,setWide]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(min-width:1500px)").matches);
 useEffect(()=>{
   if(!rail)return;
   const mq=window.matchMedia("(min-width:1500px)");
   const sync=()=>setWide(mq.matches);
   sync();mq.addEventListener("change",sync);return()=>mq.removeEventListener("change",sync)
 },[rail]);
 const side=rail&&wide;
 const n=items.length,count=Math.min(n,side?(main?1:4):rail?(main?1:mobile?2:4):main?(compact||mobile?1:2):(compact?2:mobile?3:5));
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
 return <section className={"sp-strip "+(rail?"sp-rail ":"")+(main?"sp-premium":"sp-partners")} aria-label={main?"제휴 광고":"파트너 광고"}
 onMouseEnter={()=>hold(true)} onMouseLeave={()=>hold(false)} onFocus={e=>focus(e.target.tagName==="A")} onBlur={()=>focus(false)}>
 <div className="sp-line">{!main&&!rail&&<span>파트너 <small>광고</small></span>}
 {n>count&&<div className="sp-controls">
 <button type="button" aria-label={paused?"광고 자동 전환 시작":"광고 자동 전환 정지"} onClick={()=>pause(!paused)}>{paused?"▶":"Ⅱ"}</button>
 <button type="button" aria-label="다음 광고" onClick={()=>step(x=>(x+count)%n)}>›</button></div>}</div>
 <div className="sp-items">{Array.from({length:count},(_,i)=>{const {ad,key}=items[(i+index)%n]!;return <Unit inline={!rail && !main} slot={key} key={key} ad={ad} main={main} preview={preview}/>})}</div>
 </section>
}
const blank:Sponsor={name:"",copy:"",link:"",logo:"",tone:0,active:true};
const examples=["Mellow","Onda","모닝빈","DAYO","리프","누리","LUMI","노트","Brio","BLOOM","모아","Wave","리듬","오후","Hue","단비"];
const sample=Object.fromEntries(slots.map((k,i)=>[k,JSON.stringify({...blank,name:examples[i],tone:i%4,link:"https://example.com",copy:["취향을 담은 작은 선물","주말에 떠나는 짧은 여행","오늘의 커피 한 잔","매일 만나는 새로운 취향","나를 위한 작은 쉼표","좋은 하루의 시작"][i]||""})]));
export async function encodeImage(file:File){
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5242880)throw Error("5MB 이하 PNG, JPG, WebP 파일을 선택하세요.");
 const img=await createImageBitmap(file);
 try{
   if(img.width*img.height>24000000)throw Error("이미지 해상도가 너무 커요. 2,400만 화소 이하로 선택하세요.");
   const canvas=document.createElement("canvas");
   for(const max of [1600,1200,900,640]){
     const ratio=Math.min(1,max/Math.max(img.width,img.height));
     canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));
     canvas.getContext("2d")!.drawImage(img,0,0,canvas.width,canvas.height);
     const data=canvas.toDataURL("image/webp",.9);
     if(data.startsWith("data:image/webp;base64,")&&data.length<=700000)return data
   }
   throw Error("변환할 수 없는 이미지입니다. 다른 파일을 선택하세요.")
 }finally{img.close()}
}
function FilePicker({label,busy,change,lock}:{label:string;busy:boolean;change:(data:string)=>void;lock:(busy:boolean)=>void}){
 const [error,warn]=useState("");
 return <div className="sp-file"><label>{label}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async e=>{
   const file=e.currentTarget.files?.[0];e.currentTarget.value="";
   if(!file)return;
   lock(true);warn("");
   try{change(await encodeImage(file))}catch(err){warn(err instanceof DOMException?"파일을 읽지 못했어요. 다른 이미지를 선택하세요.":(err as Error).message)}finally{lock(false)}
 }}/></label><small>JPG · PNG · WebP / 최대 5MB</small>{error&&<p role="alert">{error}</p>}</div>
}
type Save=(key:string,value:string,image?:string)=>Promise<void>;
export function ImageSetting({name,label,current,save}:{name:string;label:string;current:string;save:Save}){
 const [image,set]=useState<string|null>(null),[busy,lock]=useState(false),[msg,show]=useState("");
 const src=image??current;
 return <div className="sp-setting">
 <FilePicker label={label} busy={busy} change={v=>{set(v);show("")}} lock={lock}/>
 {src?<img src={src} alt={label+" 미리보기"} referrerPolicy="no-referrer"/>:<small>기본 이미지</small>}
 <div><button disabled={busy||image===null} onClick={async()=>{lock(true);try{await save(name,"",image||undefined);set(null);show("저장됐어요.")}catch(e){show((e as Error).message)}finally{lock(false)}}}>저장</button>
 {image!==null?<button disabled={busy} onClick={()=>set(null)}>취소</button>:current&&<button disabled={busy} onClick={()=>{set("");show("저장하면 기본 이미지로 돌아갑니다.")}}>기본으로</button>}</div><small role="status">{msg}</small></div>
}
export function SponsorEditor({options,save}:{options:Record<string,string>;save:Save}){
 const [slot,pick]=useState(0),[demo,toggle]=useState(false),[busy,lock]=useState(false);
 const key=slots[slot]!,main=slot<6,raw=options[key]||"";
 const [ad,edit]=useState<Sponsor>(readSponsor(raw,main)||blank);
 const [image,setImage]=useState(""),[msg,show]=useState("");
 useEffect(()=>{edit(readSponsor(raw,main)||blank);setImage("")},[slot,raw]);
 const value=JSON.stringify({...ad,copy:main?ad.copy:""});
 const valid=readSponsor(value,main,!!image)&&(image||ad.banner||readSponsor(raw,main));
 const preview={...ad,name:ad.name||"업체명",banner:image||ad.banner};
 async function submit(v:string){
   lock(true);show("");
   try{await save(key,v,v?image||undefined:undefined);setImage("");show(v?"저장됐어요.":"삭제됐어요.")}
   catch(e){show((e as Error).message)}finally{lock(false)}
 }
 return <section className="sp-admin">
 <h3>배너 관리</h3>
 <p>홈 왼쪽 메인 1개 · 오른쪽 서브 최대 4개 · 8초마다 교체</p>
 <p>메인 이미지는 홈에만 표시돼요. 대기방에는 서브 이미지를 등록해 주세요.</p>
 <div className="sp-slots">{slots.map((k,i)=><button key={k} disabled={busy} aria-pressed={slot===i} onClick={()=>{pick(i);toggle(false);show("")}}>{i<6?"메인 "+(i+1):"서브 "+(i-5)}<small>{readSponsor(options[k],i<6)?.active?"게시 중":options[k]?"중지":"비어 있음"}</small></button>)}</div>
 <form onChange={()=>show("")} className="sp-form" onSubmit={e=>{e.preventDefault();if(valid&&!busy)void submit(value)}}>
 <FilePicker key={key} busy={busy} lock={lock} label={main?"메인 이미지 · 권장 600 × 1800px":"서브 이미지 · 권장 600 × 420px"} change={data=>{setImage(data);show("");toggle(false)}}/>
 {image&&<button type="button" disabled={busy} onClick={()=>setImage("")}>선택 취소</button>}
 <label>업체명<input disabled={busy} required maxLength={18} value={ad.name} onChange={e=>edit({...ad,name:e.target.value})}/></label>
 <label>클릭 시 연결 주소<input disabled={busy} type="url" required maxLength={320} placeholder="https://" value={ad.link} onChange={e=>edit({...ad,link:e.target.value})}/></label>
 <label>상태<select disabled={busy} value={Number(ad.active)} onChange={e=>edit({...ad,active:e.target.value==="1"})}><option value="1">게시</option><option value="0">중지</option></select></label>
 <button disabled={!valid||busy}>저장</button><button type="button" disabled={!raw||busy} onClick={()=>{if(confirm("선택한 광고를 삭제할까요?"))void submit("")}}>삭제</button>
 </form>
 <p role="status">{busy?"처리 중…":msg||(!valid?"이미지, 업체명, HTTPS 연결 주소를 입력하세요.":"저장하면 로비에 반영됩니다.")}</p>
 <div className={"sp-demo "+(main?"sp-tall":"sp-short")}><strong>선택한 광고 미리보기</strong>
 {preview.banner||raw?<Unit ad={preview} main={main} preview/>:<p>파일을 선택하면 여기에 표시돼요.</p>}</div>
 <button type="button" onClick={()=>toggle(!demo)}>{demo?"예시 닫기":"기존 문구형 광고 예시"}</button>
 {demo&&<><Sponsors options={sample} main preview/><Sponsors options={sample} preview/></>}
 </section>
}
