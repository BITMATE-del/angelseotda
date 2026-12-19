import {useEffect,useState} from "react";
import {QRCodeSVG} from "qrcode.react";
import {request} from "./requests";

const fmt=(v:unknown)=>Number(v||0).toLocaleString("ko-KR",{maximumFractionDigits:3});
const status=(s:string)=>s==="confirmed"?"충전 완료":s==="pending"?"확인 대기":s==="cancelled"?"취소":s==="approved"?"승인":s==="rejected"?"반려":s;
export function FundingPanel({admin=false}:{admin?:boolean}){
 const [data,set]=useState<any>(null),[message,notify]=useState(""),[busy,lock]=useState(false);
 const [tab,changeTab]=useState<"deposit"|"withdrawal">("deposit");
 const [usdt,changeUSDT]=useState(""),[points,changePoints]=useState("");
 const [account,chooseAccount]=useState(""),[address,changeAddress]=useState("");
 const [error,fail]=useState("");
 async function refresh(){
  try{
   const data=admin?await Promise.all([
     request({action:"fundingDepositQueue"}),request({action:"fundingWithdrawalsQueue"})
    ]).then(([deposit,withdrawal])=>({...deposit,withdrawals:withdrawal.rows})):
    await request({action:"fundingStatus"});
   set(data);fail("");
  }catch(e){fail((e as Error).message)}
 }
 useEffect(()=>{void refresh()},[admin]);
 async function act(body:Record<string,unknown>,confirmation?:string){
  if(confirmation&&!confirm(confirmation))return;
  lock(true);notify("");fail("");
  try{
   await request(body);
   notify("요청이 접수됐어요.");
   if(body.action==="fundingDepositRequest")changeUSDT("");
   if(body.action==="fundingWithdrawal")changePoints("");
   if(body.action==="fundingAssignAddress")changeAddress("");
   await refresh();
  }catch(e){fail((e as Error).message)}
  finally{lock(false)}
 }
 const active=(data?.depositRequests??[]).find((r:any)=>r.status==="pending");
 const rate=Number(data?.rate);
 const expected=Number(usdt)*rate;
 const canRequest=!!data?.address&&!!data?.automaticDepositEnabled&&!active&&
    /^\d+(?:\.\d{1,6})?$/.test(usdt)&&Number(usdt)>0&&Number.isSafeInteger(Math.floor(expected))&&Math.floor(expected)>0;
 return <section className="aa-box">
  <div className="at-tools"><b>{admin?"충전·출금 신청 관리":"충전신청"}</b><button type="button" onClick={()=>void refresh()}>새로고침</button></div>
  {error&&<p role="alert">{error}</p>}
  {message&&<p role="status">{message}</p>}
  {admin?<div>
   <h3>회원별 TRC20 입금 주소 등록</h3>
   <p>충전 주소는 회원마다 다르게 지정하며, 등록한 주소는 임의로 다른 회원에게 재사용하지 않아요.</p>
   <label>회원 선택
    <select value={account} onChange={e=>chooseAccount(e.target.value)}>
     <option value="">회원을 선택하세요</option>
     {data?.members?.map((m:any)=><option key={m.id} value={m.id}>{m.nickname} ({m.web_login}) {m.address?"· 등록완료":""}</option>)}
    </select>
   </label>
   {account&&data?.members?.find((m:any)=>m.id===account)?.address?
    <p>등록 주소: <code>{data.members.find((m:any)=>m.id===account).address}</code></p>:
    <>
     <label>TRON 입금 주소
      <input value={address} onChange={e=>changeAddress(e.target.value.trim())} placeholder="T로 시작하는 TRC20 주소" maxLength={34}/>
     </label>
     <button type="button" disabled={busy||!account||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)} onClick={()=>void act({action:"fundingAssignAddress",memberId:account,address},"해당 회원의 입금 주소를 등록할까요?")}>주소 등록</button>
    </>}
   {!data?.configured&&<p role="status">TronGrid API 키와 포인트 환산 설정이 필요해요. 설정 전에는 자동 충전이 활성화되지 않습니다.</p>}
   <h3>충전신청 대기 {data?.requests?.length??0}건</h3>
   {!data?.requests?.length&&<p>대기 중인 신청이 없어요.</p>}
   {data?.requests?.map((r:any)=><div className="aa-row" key={r.id}>
    <div><b>{r.nickname} · {fmt(r.amount_usdt)} USDT</b>
     <p>{fmt(r.expected_points)}P · 자동 입금 확인 대기</p>
     <small>{r.address}</small>
    </div>
   </div>)}
   <h3>출금신청 대기 {data?.withdrawals?.length??0}건</h3>
   {!data?.withdrawals?.length&&<p>대기 중인 출금신청이 없어요.</p>}
   {data?.withdrawals?.map((r:any)=><div className="aa-row" key={r.id}>
     <div><b>{r.nickname}</b><p>신청 {fmt(r.points)}P · {new Date(r.created_at).toLocaleString("ko-KR")}</p></div>
     <div className="at-combos">
      <button type="button" disabled={busy} onClick={()=>void act({action:"fundingWithdrawalReview",withdrawalId:r.id,decision:"approve"},"포인트 출금신청을 승인할까요? 외부 송금은 발생하지 않습니다.")}>승인</button>
      <button type="button" disabled={busy} onClick={()=>void act({action:"fundingWithdrawalReview",withdrawalId:r.id,decision:"reject"},"출금신청을 반려하고 예약을 해제할까요?")}>반려</button>
     </div>
    </div>)}
   </div>:<>
    <div className="aa-tabs"><button type="button" aria-pressed={tab==="deposit"} onClick={()=>changeTab("deposit")}>충전신청</button>
     <button type="button" aria-pressed={tab==="withdrawal"} onClick={()=>changeTab("withdrawal")}>출금신청</button></div>
    <p>보유 포인트 {fmt(data?.balance)}P · 이용 가능 {fmt(data?.available)}P</p>
    {tab==="deposit"?<>
     <h3>USDT(TRC20) 충전신청</h3>
     {!data?.address?<p>충전 주소가 아직 등록되지 않았어요. 고객센터에 주소 등록을 요청해 주세요.</p>:
      <div style={{display:"grid",justifyItems:"center",gap:12,margin:"18px 0"}}>
       <div style={{background:"#fff",padding:12,borderRadius:12}}><QRCodeSVG value={data.address} size={160}/></div>
       <code style={{wordBreak:"break-all"}}>{data.address}</code>
       <button type="button" onClick={()=>void navigator.clipboard.writeText(data.address).then(()=>notify("충전 주소가 복사됐어요."))}>주소 복사</button>
      </div>}
     {!data?.automaticDepositEnabled&&<p>TronGrid 자동 충전 확인 설정이 아직 완료되지 않았어요.</p>}
     {active?<div>
      <b>입금 확인 대기 중</b>
      <p>신청 금액 {fmt(active.amount_usdt)} USDT · 예상 충전 {fmt(active.expected_points)}P</p>
      <button type="button" disabled={busy} onClick={()=>void act({action:"fundingDepositCancel",requestId:active.id},"이미 USDT를 보냈다면 취소하지 마세요. 신청을 취소할까요?")}>신청 취소</button>
     </div>:<>
      <label>충전할 USDT 수량
       <input type="text" inputMode="decimal" placeholder="예: 10" value={usdt} onChange={e=>changeUSDT(e.target.value.trim())}/>
      </label>
      {Number.isFinite(expected)&&expected>0&&<p>예상 충전 포인트 {fmt(Math.floor(expected))}P</p>}
      <button className="aa-go" type="button" disabled={busy||!canRequest} onClick={()=>void act({action:"fundingDepositRequest",amountUsdt:usdt})}>충전신청</button>
     </>}
     <details><summary>충전 내역</summary>
      {!data?.deposits?.length&&<p>확인된 충전 내역이 없어요.</p>}
      {data?.deposits?.map((d:any)=><p key={d.tx_hash}>{fmt(d.amount_usdt)} USDT → {fmt(d.points)}P · {new Date(d.at).toLocaleString("ko-KR")}</p>)}
     </details>
     <details><summary>충전 신청 기록</summary>
      {data?.depositRequests?.map((r:any)=><p key={r.id}>{fmt(r.amount_usdt)} USDT · {status(r.status)}</p>)}
     </details>
    </>:<>
     <h3>포인트 출금신청</h3>
     {Number(data?.reserved)>0&&<p>승인 대기 예약 포인트 {fmt(data.reserved)}P</p>}
     <label>출금 포인트 수량<input type="number" min="1" step="1" value={points} onChange={e=>changePoints(e.target.value)} placeholder="출금 포인트 입력"/></label>
     <button type="button" className="aa-go" disabled={busy||!Number.isSafeInteger(Number(points))||Number(points)<=0||Number(points)>Number(data?.available??0)}
      onClick={()=>void act({action:"fundingWithdrawal",points:Number(points)})}>출금신청</button>
     <p>출금은 관리자가 승인·반려하며, 신청 단계에서 외부 USDT 송금은 발생하지 않아요.</p>
     <details open><summary>출금신청 기록</summary>
      {!data?.withdrawals?.length&&<p>출금신청 내역이 없어요.</p>}
      {data?.withdrawals?.map((r:any)=><p key={r.id}>{fmt(r.points)}P · {status(r.status)}</p>)}
     </details>
    </>}
   </>}
 </section>;
}
