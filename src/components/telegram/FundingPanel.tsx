import {useEffect,useState,useRef} from "react";
import {QRCodeSVG} from "qrcode.react";
import {request} from "./requests";

const fmt=(v:unknown)=>Number(v||0).toLocaleString("ko-KR",{maximumFractionDigits:3});
const status=(s:string)=>s==="confirmed"?"충전 완료":s==="pending"?"확인 대기":s==="cancelled"?"취소":s==="approved"?"승인":s==="rejected"?"반려":s;
function Balance({data}:{data:any}){
 const amount=(v:unknown)=>v==null?"—":fmt(v)+" P";
 return <div className="af-balance" aria-live="polite">
 <div>보유잔액<strong>{amount(data?.balance)}</strong></div>
 <div>이용 가능<b>{amount(data?.available)}</b></div>
 <div>출금 대기<b>{amount(data?.reserved)}</b></div>
 </div>
}
export function AccountBalance(){
 const [data,set]=useState<any>(null),[failed,fail]=useState(false),[attempt,retry]=useState(0);
 useEffect(()=>{
 let live=true;
 request({action:"fundingStatus"}).then(x=>{if(live)set(x)}).catch(()=>{if(live)fail(true)});
 return ()=>{live=false}
 },[attempt]);
 return <><Balance data={data}/>{failed&&<button type="button" onClick={()=>{fail(false);retry(attempt+1)}}>잔액 조회 실패 · 다시 시도</button>}</>
}
const stamp=(v:string)=>new Date(v).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
function Records({data}:{data:any}){
 const [view,pick]=useState(0);
 const rows=[data.deposits,data.depositRequests,data.withdrawals][view]??[];
 return <><h3>거래 내역</h3>
 <div className="af-tabs">{["충전 완료","충전 신청","출금 신청"].map((name,i)=><button key={name} type="button" aria-pressed={i===view} onClick={()=>pick(i)}>{name}</button>)}</div>
 {!rows.length?<div className="af-empty">{["완료된 충전이 없어요.","충전 신청 내역이 없어요.","출금 신청 내역이 없어요."][view]}</div>:
 <div className="af-list">{rows.map((r:any)=><div key={r.id??r.tx_hash}><div><b>{view===2?fmt(r.points)+" P":fmt(r.amount_usdt)+" USDT"}</b><time>{stamp(r.created_at??r.at)}</time></div><span>{view===0?"+"+fmt(r.points)+" P":status(r.status)}</span></div>)}</div>}</>
}
export function FundingPanel({admin=false}:{admin?:boolean}){
 const [data,set]=useState<any>(null),[message,notify]=useState(""),[busy,lock]=useState(false);
 const [tab,changeTab]=useState<"deposit"|"withdrawal">("deposit");
 const [usdt,changeUSDT]=useState(""),[points,changePoints]=useState("");
 const [account,chooseAccount]=useState(""),[address,changeAddress]=useState("");
 const [history,openHistory]=useState(false);
 const sequence=useRef(0);
 const [error,fail]=useState("");
 async function refresh(){
  const id=++sequence.current;
  try{
   const data=admin?await Promise.all([
     request({action:"fundingDepositQueue"}),request({action:"fundingWithdrawalsQueue"})
    ]).then(([deposit,withdrawal])=>({...deposit,withdrawals:withdrawal.rows})):
    await request({action:"fundingStatus"});
   if(sequence.current===id){set(data);fail("");if(!admin)window.dispatchEvent(new CustomEvent("fundingBalance",{detail:data.balance}))}
  }catch(e){if(sequence.current===id){if(!admin)set(null);fail((e as Error).message)}}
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
 return <section className={admin?"aa-box":"af-wallet"}>
  <div className="at-tools"><b>{admin?"충전·출금 신청 관리":"충전 잔액"}</b><button type="button" onClick={()=>void refresh()}>새로고침</button></div>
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
    <Balance data={data}/>
    {!data?!error&&<p role="status">잔액을 확인하고 있어요.</p>:<>
    <div className="af-tabs af-mobile"><button aria-pressed={!history} onClick={()=>openHistory(false)}>신청</button><button aria-pressed={history} onClick={()=>openHistory(true)}>거래 내역</button></div>
    <div className="af-columns" data-history={history}>
    <section><h3>충전·출금 신청</h3>
    <div className="af-tabs"><button type="button" aria-pressed={tab==="deposit"} onClick={()=>changeTab("deposit")}>충전신청</button>
     <button type="button" aria-pressed={tab==="withdrawal"} onClick={()=>changeTab("withdrawal")}>출금신청</button></div>
    {tab==="deposit"?<>
     {!data.automaticDepositEnabled&&!active?<div className="af-empty">USDT(TRC20) 자동 충전 준비 중입니다.<br/><a href="#me/support">고객센터로 이동 →</a></div>:<>
     <b>USDT(TRC20)</b>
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
     </>}
    </>:<>
     <h3>포인트 출금신청</h3>
     {Number(data?.reserved)>0&&<p>승인 대기 예약 포인트 {fmt(data.reserved)}P</p>}
     <label>출금 포인트 수량<input type="number" min="1" step="1" value={points} onChange={e=>changePoints(e.target.value)} placeholder="출금 포인트 입력"/></label>
     <button type="button" className="aa-go" disabled={busy||!Number.isSafeInteger(Number(points))||Number(points)<=0||Number(points)>Number(data?.available??0)}
      onClick={()=>void act({action:"fundingWithdrawal",points:Number(points)})}>출금신청</button>
     <p>출금은 관리자가 승인·반려하며, 신청 단계에서 외부 USDT 송금은 발생하지 않아요.</p>
    </>}
    </section>
    <section><Records data={data}/>
    {!!data.gameEntries?.length&&<details><summary>포인트전 정산 내역</summary>
      <div className="af-list">{data.gameEntries.map((e:any,i:number)=><div key={i}><div>
        <b>{["섯다","도리짓고땡","바둑이"][e.game]} · {Number(e.received)-Number(e.spent)>=0?"+":""}{fmt(Number(e.received)-Number(e.spent))}P</b>
        <time>{stamp(e.at)}</time></div>
        <span>투입 {fmt(e.spent)}P · 수령 {fmt(e.received)}P · 정산 후 {fmt(e.remaining)}P</span>
      </div>)}</div></details>}
    {!!data.archived?.length&&<details><summary>이전 게임 기록 · 사용 종료</summary>
    <p>무료 지급분과 이전 승패 기록은 보유잔액에 포함되지 않습니다. 최근 30건까지 표시합니다.</p>
    <div className="af-list">{data.archived.map((r:any,i:number)=><div key={i}><div><b>{r.game==null?"기존 지급":["섯다","도리짓고땡","바둑이"][r.game]}</b><time>{stamp(r.at)}</time></div><span>{fmt((Number(r.received)-Number(r.spent))/1000)} P · 당시 {fmt(Number(r.remaining)/1000)} P</span></div>)}</div></details>}
    </section>
    </div>
    </>}
   </>}
 </section>;
}
