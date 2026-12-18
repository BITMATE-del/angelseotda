import {useEffect,useState} from "react";
import {request} from "./requests";
const points=(v:number)=>v.toLocaleString("ko-KR",{maximumFractionDigits:2})+"P";
const time=(x:string)=>new Date(x).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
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
 async function save(e:React.FormEvent<HTMLFormElement>,p?:any){
  e.preventDefault();const form=e.currentTarget,f=new FormData(form);
  if(await load({edit:true,login:p?.login??f.get("login"),code:p?.code??f.get("code"),rate:Number(f.get("rate")),enabled:!p||f.has("enabled"),revision:p?.revision??0})&&!p)form.reset();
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
 <label>수수료 중 총판 비율 (%)<input type="number" name="rate" min={0} max={100} required defaultValue="25"/></label>
 <button disabled={busy} className="aa-go">총판 등록 및 코드 발급</button></form>
 <p>중지하면 신규 가입 코드 사용과 이후 배분이 멈춥니다. 기존 소속과 기록은 유지되며 다른 총판으로 이관되지 않습니다.</p></>}
 {data&&(admin||data.partners.length>0)&&<>
 <p>단독 승자의 추천코드 기준 · 최종 팟 3.3% 안에서 한 번만 배분 · 추가 차감 및 환전 없음</p>
 <div style={{background:"#0a625b",borderRadius:12,padding:14,color:"white",margin:"14px 0"}}>
 <strong>{admin?"전체 총판":"내 총판"} 누적 {points(+s.cuts/100)} · 오늘 {points(+s.today/100)}</strong>
 <div>배분 기능 도입 후 {s.n}판 · 모의 수수료 {points(+s.fees)}</div>
 {admin&&<div>본사 몫 {points((s.fees*100-s.cuts)/100)}</div>}
 </div>
 {data.partners.map((p:any)=>{
  const url=location.origin+"/?ref="+encodeURIComponent(p.code);
  return <details key={p.partner+":"+p.revision} open={!admin}>
   <summary>{p.code} · {p.login} · {p.enabled?p.rate+"%":"중지"} · {p.members}명 · {points(+p.allocated/100)}</summary>
   <p style={{overflowWrap:"anywhere"}}>{url}</p>
   <button disabled={!p.enabled} onClick={async()=>{try{await navigator.clipboard.writeText(url);show("가입 링크 복사 완료")}catch{prompt("가입 링크",url)}}}>추천 링크 복사</button>
   <p>모의 팟 4,000P 기준 · 수수료 132P 중 총판 {points(p.enabled?132*p.rate/100:0)}</p>
   {admin&&<form onSubmit={e=>save(e,p)}><label>배분율 (%)<input type="number" name="rate" min={0} max={100} required defaultValue={p.rate}/></label>
    <label><input type="checkbox" name="enabled" defaultChecked={p.enabled} style={{width:"auto",marginRight:8}}/>가입·배분 활성화</label>
    <button disabled={busy}>변경 저장</button></form>}
  </details>
 })}
 {admin&&<details><summary>최근 추천 가입 · 최대 50명</summary>{data.links.map((r:any)=><p key={r.login}>{time(r.joined)} · {r.login} → {r.code} · {r.enabled?"현재 "+r.current_rate+"%":"중지"}</p>)}</details>}
 <details><summary>최근 배분 기록 · 최대 50판</summary>
 {data.entries.map((r:any)=><div className="aa-row" key={r.turn}><div>{time(r.at)} · {["섯다","도리짓고땡","바둑이"][r.game]} · {r.code??"본사 귀속"}<p>수수료 {points(r.fee)} × {r.rate}% · 총판 {points(r.cut/100)}{admin?" · 본사 "+points((r.fee*100-r.cut)/100):""}</p></div></div>)}
 {!data.entries.length&&<p>아직 배분 기록이 없습니다.</p>}</details>
 </>}
 </section>
}