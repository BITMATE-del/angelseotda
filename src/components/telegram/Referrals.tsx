import {useEffect,useState} from "react";
import {request} from "./requests";
const points=(v:number)=>v.toLocaleString("ko-KR",{maximumFractionDigits:2})+"P";
const time=(x:string)=>new Date(x).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
function PotRate({milli}:{milli?:number}){
 const [raw,change]=useState(milli==null?"":String(milli/1000));
 const value=Math.round(Number(raw)*1000);
 const valid=raw!==""&&value>=0&&value<=3300&&value/1000===Number(raw);
 return <><label>총판 요율 (팟 기준 %)
  <input type="number" name="potRate" inputMode="decimal" min={0} max={3.3} step={0.001} required
   placeholder="0 ~ 3.3" value={raw} onChange={e=>change(e.target.value)}/></label>
  <span style={{gridColumn:"1 / -1",order:2,fontSize:14,fontWeight:600,color:valid?"#087969":"inherit"}} aria-live="polite">
   {valid?`총판 ${value/1000}% · 본사 ${(3300-value)/1000}%`:"0~3.3% · 소수점 세 자리까지"}
  </span>
 </>
}
export function Referrals({admin=false}:{admin?:boolean}){
 const [data,set]=useState<any>(),[msg,show]=useState(""),[busy,wait]=useState(false);
 async function load(edit?:any){
  wait(true);show("");
  try{
   const result=await request({action:admin?"partners":"myPartner",...edit});
   set(result);if(edit)show("저장됐어요. 이후 종료되는 판부터 적용됩니다.");
   return true;
  }catch(e){show((e as Error).message);return false}finally{wait(false)}
 }
 useEffect(()=>{void load()},[]);
 const [reset,setReset]=useState(0);
 async function save(e:React.FormEvent<HTMLFormElement>,p?:any){
  e.preventDefault();const form=e.currentTarget,f=new FormData(form);
  const rate=Number(f.get("potRate")),potMilli=Math.round(rate*1000);
  if(!f.get("potRate")||potMilli/1000!==rate||potMilli<0||potMilli>3300){show("0~3.3% 범위에서 소수점 세 자리까지 입력해 주세요.");return}
  if(await load({edit:true,login:p?.login??f.get("login"),code:p?.code??f.get("code"),potMilli,enabled:!p||f.has("enabled"),revision:p?.revision??0})&&!p){form.reset();setReset(x=>x+1)}
 }
 const s=data?.summary;
 return <section className="aa-box ar-partner" style={{textAlign:"left",lineHeight:1.6}}>
 <div className="at-tools"><b>{admin?"총판 · 추천코드":"내 추천 정보"}</b><button disabled={busy} onClick={()=>load()}>새로고침</button></div>
 {msg&&<p role="status">{msg}</p>}
 {!admin&&data&&<p>고정 소속 코드 · {data.links[0]?.code??"본사 직속"}</p>}
 {admin&&<><p>가입한 웹 회원을 총판으로 지정하세요. 계정당 코드 1개, 발급 후 코드 고정.</p>
 <form onSubmit={e=>save(e)}>
 <label>총판 아이디<input name="login" required maxLength={20} placeholder="가입된 웹 아이디"/></label>
 <label>추천코드<input name="code" required pattern="[A-Za-z0-9_]{4,20}" placeholder="영문·숫자·밑줄 4~20자"/></label>
 <PotRate key={reset}/>
 <button disabled={busy} className="aa-go">총판 등록 및 코드 발급</button></form>
 <p>팟 수수료 3.3% 안에서 나눕니다. 예를 들어 총판에 1%를 지정하면 본사에 2.3%가 남습니다.</p>
 <p>중지하면 신규 가입 코드 사용과 이후 배분이 멈춥니다. 기존 소속과 기록은 유지되며 다른 총판으로 이관되지 않습니다.</p></>}
 {data&&(admin||data.partners.length>0)&&<>
 <p>단독 승자의 추천코드 기준 · 최종 팟 3.3% 안에서 한 번만 배분 · 1P 미만 버림 · 보유잔액에 적립 · 환전 불가</p>
 <div style={{background:"#0a625b",borderRadius:12,padding:14,color:"white",margin:"14px 0"}}>
 <strong>{admin?"전체 총판":"내 총판"} 누적 {points(+s.cuts)} · 오늘 {points(+s.today)}</strong>
 <div>배분 기능 도입 후 {s.n}판 · 포인트전 수수료 {points(+s.fees)}</div>
 {admin&&<div>본사 몫 {points(s.fees-s.cuts)}</div>}
 </div>
 {data.partners.map((p:any)=>{
  const url=location.origin+"/?ref="+encodeURIComponent(p.code);
  return <details key={p.partner+":"+p.revision} open={!admin}>
   <summary>{p.code} · {p.login} · {p.enabled?"팟 "+p.milli/1000+"%":"중지"} · {p.members}명 · {points(+p.allocated)}</summary>
   <p style={{overflowWrap:"anywhere"}}>{url}</p>
   <button disabled={!p.enabled} onClick={async()=>{try{await navigator.clipboard.writeText(url);show("가입 링크 복사 완료")}catch{prompt("가입 링크",url)}}}>추천 링크 복사</button>
   <p>예시 팟 4,000P 기준 · 수수료 132P 중 총판 {points(p.enabled?Math.floor(4*p.milli/100):0)}</p>
   {admin&&<form onSubmit={e=>save(e,p)}><PotRate milli={p.milli}/>
    <label><input type="checkbox" name="enabled" defaultChecked={p.enabled} style={{width:"auto",marginRight:8}}/>가입·배분 활성화</label>
    <button disabled={busy}>변경 저장</button></form>}
  </details>
 })}
 {admin&&<details><summary>최근 추천 가입 · 최대 50명</summary>{data.links.map((r:any)=><p key={r.login}>{time(r.joined)} · {r.login} → {r.code} · {r.enabled?"현재 팟 "+r.current_milli/1000+"%":"중지"}</p>)}</details>}
 <details><summary>최근 배분 기록 · 최대 50판</summary>
 {data.entries.map((r:any)=><div className="aa-row" key={r.turn}><div>{time(r.at)} · {["섯다","도리짓고땡","바둑이","맞고","고스톱"][r.game]} · {r.code??"본사 귀속"}<p>수수료 {points(+r.fee)} · 팟 기준 {r.milli/1000}% · 총판 {points(+r.cut)}{admin?" · 본사 "+points(r.fee-r.cut):""}</p></div></div>)}
 {!data.entries.length&&<p>아직 배분 기록이 없습니다.</p>}</details>
 </>}
 </section>
}
