import {useEffect,useState} from "react";
import {request} from "./requests";
export function FundingPanel({admin=false}:{admin?:boolean}){
 const [data,set]=useState<any>(null),[error,fail]=useState(""),[busy,lock]=useState(false),[points,value]=useState("");
 const fmt=(v:unknown)=>Number(v||0).toLocaleString("ko-KR")+"P";
 async function refresh(){
  try{set(await request({action:admin?"fundingWithdrawalsQueue":"fundingStatus"}));fail("")}
  catch(e){fail((e as Error).message)}
 }
 useEffect(()=>{void refresh()},[admin]);
 async function submit(){
  const p=Number(points);
  if(!Number.isSafeInteger(p)||p<=0)return;
  lock(true);
  try{await request({action:"fundingWithdrawal",points:p});value("");await refresh()}
  catch(e){fail((e as Error).message)}
  finally{lock(false)}
 }
 async function review(withdrawalId:string,decision:"approve"|"reject"){
  if(!confirm(decision==="approve"?"포인트 차감을 승인할까요? 외부 USDT 송금은 실행되지 않습니다.":"출금 요청을 반려하고 예약 포인트를 해제할까요?"))return;
  lock(true);try{await request({action:"fundingWithdrawalReview",withdrawalId,decision});await refresh()}
  catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 return <section className="aa-box">
   <div className="at-tools"><b>{admin?"출금 신청 승인 관리":"USDT 충전 내역 · 포인트 출금 신청"}</b><button onClick={refresh}>새로고침</button></div>
   {error&&<p role="alert">{error}</p>}
   {admin?<>{!data?.rows?.length&&<p>대기 중인 출금 요청이 없습니다.</p>}
    {data?.rows?.map((r:any)=><div key={r.id} className="aa-row"><div>
      <strong>{r.nickname}</strong><p>신청 {fmt(r.points)} · {new Date(r.created_at).toLocaleString("ko-KR")}</p>
     </div><div className="at-combos"><button disabled={busy} onClick={()=>review(r.id,"approve")}>승인</button><button disabled={busy} onClick={()=>review(r.id,"reject")}>반려</button></div></div>)}
   </>:<>
     <p>USDT 입금은 공급사 확인 후 자동 기록됩니다. 출금은 포인트 신청 및 관리자 확인 방식이며, 별도 가상자산 송금을 자동 실행하지 않습니다.</p>
     <h3>이용 가능 잔액 {fmt(data?.available)}</h3>
     {Number(data?.reserved)>0&&<p>출금 심사 예약 {fmt(data.reserved)} · 전체 잔액 {fmt(data.balance)}</p>}
     {!data?.automaticDepositEnabled&&<p>USDT 자동 입금 확인 연결 준비 중</p>}
     <label>출금 신청 포인트<input type="number" min="1" step="1" value={points} onChange={e=>value(e.target.value)} placeholder="포인트 입력"/></label>
     <button className="aa-go" disabled={busy||!Number.isSafeInteger(Number(points))||Number(points)<=0||Number(points)>Number(data?.available??0)} onClick={submit}>출금 신청</button>
     <details><summary>USDT 충전 내역</summary>{!data?.deposits?.length&&<p>확인된 충전 내역이 없습니다.</p>}
      {data?.deposits?.map((d:any)=><p key={d.tx_hash}>+{fmt(d.points)} · {d.amount_usdt} USDT · {new Date(d.at).toLocaleString("ko-KR")}</p>)}</details>
     <details><summary>출금 신청 내역</summary>{!data?.withdrawals?.length&&<p>출금 신청 내역이 없습니다.</p>}
      {data?.withdrawals?.map((w:any)=><p key={w.id}>{fmt(w.points)} · {w.status==="pending"?"승인 대기":w.status==="approved"?"승인":"반려"} · {new Date(w.created_at).toLocaleString("ko-KR")}</p>)}</details>
   </>}
 </section>
}
