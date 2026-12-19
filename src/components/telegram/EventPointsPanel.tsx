import {useEffect,useState} from "react";
import {request} from "./requests";
export function EventPointsPanel({admin=false}:{admin?:boolean}){
 const [data,setData]=useState<any>(null),[error,fail]=useState("");
 const [amount,change]=useState(100),[note,describe]=useState("이벤트 참여 보상");
 const [kind,choose]=useState<"award"|"redeem">("award"),[loading,busy]=useState(false);
 async function refresh(){try{setData(await request({action:admin?"eventQueue":"eventBalance"}));fail("")}catch(e){fail((e as Error).message)}}
 useEffect(()=>{void refresh()},[admin]);
 async function submit(){
  busy(true);try{
   await request({action:"eventRequest",kind,points:amount,note});
   await refresh();
  }catch(e){fail((e as Error).message)}finally{busy(false)}
 }
 async function review(requestId:string,decision:string){
  if(!confirm(decision==="approve"?"요청을 승인할까요?":"요청을 반려할까요?"))return;
  busy(true);try{await request({action:"eventReview",requestId,decision});await refresh()}
  catch(e){fail((e as Error).message)}finally{busy(false)}
 }
 return <section className="aa-box">
  <div className="at-tools"><b>이벤트 포인트 {admin?"승인 관리":"관리"}</b><button onClick={refresh}>새로고침</button></div>
  <p>게임 대전 포인트 및 결제 지갑과 구분됩니다. 외부 송금이나 현금·USDT 전환 기능은 포함하지 않습니다.</p>
  {error&&<p role="alert">{error}</p>}
  {!admin&&<>
   <h3>보유 이벤트 포인트 {Number(data?.balance??0).toLocaleString("ko-KR")}P</h3>
   <div className="at-combos"><button aria-pressed={kind==="award"} onClick={()=>choose("award")}>이벤트 지급 신청</button><button aria-pressed={kind==="redeem"} onClick={()=>choose("redeem")}>앱 내 리워드 사용 신청</button></div>
   <label>포인트 수량 (1~1,000,000)<input type="number" min={1} max={1000000} step={1} value={amount} onChange={e=>change(Number(e.target.value))}/></label>
   <label>이벤트명 및 신청 내용<input maxLength={120} value={note} onChange={e=>describe(e.target.value)}/></label>
   <button className="aa-go" disabled={loading||!Number.isSafeInteger(amount)||amount<1||amount>1000000||note.trim().length<4} onClick={submit}>신청하기</button>
   <h4>신청 기록</h4>
   {data?.requests?.map((r:any)=><p key={r.id}>{r.kind==="award"?"지급":"리워드 사용"} · {Number(r.points).toLocaleString()}P · {r.status==="pending"?"대기":r.status==="approved"?"승인":"반려"}</p>)}
   <details><summary>이벤트 포인트 변동 내역</summary>
    {data?.history?.map((r:any)=><p key={r.id}>{Number(r.delta)>0?"+":""}{Number(r.delta).toLocaleString()}P · 잔액 {Number(r.balance_after).toLocaleString()}P</p>)}
   </details>
  </>}
  {admin&&<>
   <h4>승인 대기 요청</h4>
   {!data?.rows?.length&&<p>대기 중인 요청이 없습니다.</p>}
   {data?.rows?.map((r:any)=><div className="aa-row" key={r.id}>
    <div><b>{r.nickname} · {r.kind==="award"?"이벤트 지급":"리워드 사용"} {Number(r.points).toLocaleString()}P</b><p>{r.note}</p></div>
    <div className="at-combos"><button disabled={loading} onClick={()=>review(r.id,"approve")}>승인</button><button disabled={loading} onClick={()=>review(r.id,"reject")}>반려</button></div>
   </div>)}
  </>}
 </section>;
}
