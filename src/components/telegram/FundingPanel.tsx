import {useEffect,useState,useRef} from "react";
import {QRCodeSVG} from "qrcode.react";
import {request} from "./requests";

const fmt=(v:unknown)=>Number(v||0).toLocaleString("ko-KR",{maximumFractionDigits:3});
const status=(s:string)=>s==="confirmed"?"충전 완료":s==="pending"?"확인 대기":s==="cancelled"?"취소":s==="approved"?"승인":s==="rejected"?"반려":s;
function Balance({data}:{data:any}){
 const amount=(v:unknown)=>v==null?"—":fmt(v)+" P";
 return <div className="af-balance" aria-live="polite">
 <div>{data?.frozen?"보유잔액 · 동결":"보유잔액"}<strong>{amount(data?.balance)}</strong></div>
 <div>이용 가능<b>{amount(data?.available)}</b></div>
 <div>예약 중<b>{amount(data?.reserved)}</b></div>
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
 <div className="af-tabs">{["충전 완료","충전 신청",...(data.withdrawals?.length?["과거 기록"]:[])].map((name,i)=><button key={name} type="button" aria-pressed={i===view} onClick={()=>pick(i)}>{name}</button>)}</div>
 {!rows.length?<div className="af-empty">{["완료된 충전이 없어요.","충전 신청 내역이 없어요.","이전 기록이 없어요."][view]}</div>:
 <div className="af-list">{rows.map((r:any)=><div key={r.id??r.tx_hash}><div><b>{view===2?fmt(r.points)+" P":fmt(r.amount_usdt)+" USDT"}</b><time>{stamp(r.created_at??r.at)}{r.krw_rate&&" · 1 USDT = "+fmt(r.krw_rate)+"원"}</time></div><span>{view===0?"+"+fmt(r.points)+" P":status(r.status)}</span></div>)}</div>}</>
}
export function FundingPanel({admin=false}:{admin?:boolean}){
 const [data,set]=useState<any>(null),[message,notify]=useState(""),[busy,lock]=useState(false);
 const [quote,setQuote]=useState<any>(),[reload,tick]=useState(0);
 useEffect(()=>{
 let live=true,busy=false;
 const load=async()=>{
 if(document.hidden||busy)return;
 busy=true;
 try{const r=await request({action:"fundingQuote"});if(live)setQuote(r.quote)}
 catch{if(live)setQuote(null)}finally{busy=false}
 };
 void load();const timer=setInterval(load,30000);
 document.addEventListener("visibilitychange",load);
 return()=>{live=false;clearInterval(timer);document.removeEventListener("visibilitychange",load)}
 },[reload]);
 const [usdt,changeUSDT]=useState("");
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
   if(body.action==="fundingAssignAddress")changeAddress("");
   await refresh();
  }catch(e){fail((e as Error).message);if(body.action==="fundingDepositRequest"){setQuote(null);tick(x=>x+1)}}
  finally{lock(false)}
 }
 const active=(data?.depositRequests??[]).find((r:any)=>r.status==="pending");
 useEffect(()=>{if(!active||admin)return;const timer=setInterval(()=>{if(!document.hidden&&!busy)void refresh()},15000);return ()=>clearInterval(timer)},[active?.id,admin,busy]);
 const rate=Number(quote?.rate);
 const [whole,decimals=""]=usdt.split(".");
 const expected=/^(?:0|[1-9]\d{0,16})(?:\.\d{1,6})?$/.test(usdt)&&Number.isSafeInteger(rate)
   ?Number((BigInt(whole!)*1000000n+BigInt(decimals.padEnd(6,"0")))*BigInt(rate)/1000000n):0;
 const canRequest=!!data?.address&&!!data?.automaticDepositEnabled&&!active&&
    /^\d+(?:\.\d{1,6})?$/.test(usdt)&&Number(usdt)>0&&Number.isSafeInteger(Math.floor(expected))&&Math.floor(expected)>0;
 return <section className={admin?"aa-box":"af-wallet"}>
  <div className="at-tools"><b>{admin?"충전 관리":"보유잔액"}</b><button type="button" onClick={()=>{tick(x=>x+1);void refresh()}}>새로고침</button></div>
  {error&&<p role="alert">{error}</p>}
  {message&&<p role="status">{message}</p>}
  {(!active||admin)&&<div className="af-fx" role="status" style={{padding:16,borderRadius:14,background:"#edf8f5",color:"#12564d",margin:"12px 0"}}>
   {quote?<><strong>1 USDT = {fmt(rate)}원</strong><br/><small><a href="https://www.coingecko.com/en/coins/tether/krw" rel="noreferrer" target="_blank">CoinGecko USDT/KRW</a> · {stamp(quote.asOf)} KST</small><br/><small>신청 시 시세로 확정 · 1원당 1P · 1원 미만 버림</small></>:quote===undefined?"원화 시세 확인 중…":"원화 시세를 확인할 수 없어 새 신청을 잠시 중단했어요. 자동으로 다시 확인합니다."}
  </div>}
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
   {!data?.configured&&<p role="status">TronGrid 연결 상태를 확인해 주세요.</p>}
   <h3>충전신청 대기 {data?.requests?.length??0}건</h3>
   {!data?.requests?.length&&<p>대기 중인 신청이 없어요.</p>}
   {data?.requests?.map((r:any)=><div className="aa-row" key={r.id}>
    <div><b>{r.nickname} · {fmt(r.amount_usdt)} USDT</b>
     <p>{fmt(r.expected_points)}P {r.krw_rate&&"· 적용가 "+fmt(r.krw_rate)+"원"} · 자동 입금 확인 대기</p>
     <small>{r.address}</small>
    </div>
   </div>)}
   <h3>기존 예약 · 조회 전용 {data?.withdrawals?.length??0}건</h3>
   {!data?.withdrawals?.length&&<p>기존 예약이 없습니다.</p>}
   {data?.withdrawals?.map((r:any)=><div className="aa-row" key={r.id}>
     <div><b>{r.nickname}</b><p>신청 {fmt(r.points)}P · {new Date(r.created_at).toLocaleString("ko-KR")}</p></div>
    </div>)}
   </div>:<>
    <Balance data={data}/>
    {!data?!error&&<p role="status">잔액을 확인하고 있어요.</p>:<>
    <div className="af-tabs af-mobile"><button aria-pressed={!history} onClick={()=>openHistory(false)}>신청</button><button aria-pressed={history} onClick={()=>openHistory(true)}>거래 내역</button></div>
    <div className="af-columns" data-history={history}>
    <section><h3>포인트 충전</h3>
    <p>충전 및 승리 포인트는 게임 전용이며 출금·환전할 수 없습니다. 충전 신청 후 안내된 수량만 보내 주세요.</p>
     {data.frozen?<p role="status">포인트 이용이 동결되어 새 충전 신청과 포인트전 참여가 제한됩니다. <a href="#me/support">고객센터 문의</a></p>:!data.automaticDepositEnabled&&!active?<div className="af-empty">USDT(TRC20) 자동 충전 준비 중입니다.<br/><a href="#me/support">고객센터로 이동 →</a></div>:<>
     <b>USDT(TRC20)</b>
     {!data?.address?<p>충전 주소가 아직 등록되지 않았어요. 고객센터에 주소 등록을 요청해 주세요.</p>:!active?null:
      <div style={{display:"grid",justifyItems:"center",gap:12,margin:"18px 0"}}>
       <div style={{background:"#fff",padding:12,borderRadius:12}}><QRCodeSVG value={data.address} size={160}/></div>
       <code style={{wordBreak:"break-all"}}>{data.address}</code>
       <button type="button" onClick={()=>void navigator.clipboard.writeText(data.address).then(()=>notify("충전 주소가 복사됐어요."))}>주소 복사</button>
      </div>}
     {!data?.automaticDepositEnabled&&<p>TronGrid 자동 충전 확인 설정이 아직 완료되지 않았어요.</p>}
     {active?<div>
      <b>입금 확인 대기 중</b>
      {active.krw_rate&&<p>신청 시세 1 USDT = {fmt(active.krw_rate)}원 · {stamp(active.rate_at)} KST</p>}
      <p>신청 금액 {active.amount_usdt} USDT · 확정 적립액 {fmt(active.expected_points)}P</p>
      <button type="button" disabled={busy} onClick={()=>void act({action:"fundingDepositCancel",requestId:active.id},"이미 USDT를 보냈다면 취소하지 마세요. 신청을 취소할까요?")}>신청 취소</button>
     </div>:<>
      <label>충전할 USDT 수량
       <input type="text" inputMode="decimal" placeholder="예: 10" value={usdt} onChange={e=>changeUSDT(e.target.value.trim())}/>
      </label>
      {Number.isFinite(expected)&&expected>0&&<p>예상 적립 {fmt(Math.floor(expected))}P</p>}
      <button className="aa-go" type="button" disabled={busy||!canRequest} onClick={()=>void act({action:"fundingDepositRequest",amountUsdt:usdt,rate,gameOnly:true,expectedPoints:expected})}>충전신청</button>
     </>}
     </>}
    </section>
    <section><Records data={data}/>
    {!!data.adjustments?.length&&<details><summary>잔액 변경 내역</summary><div className="af-list">
    {data.adjustments.map((e:any,i:number)=><div key={i}><div><b>{({credit:"지급",debit:"차감",freeze:"포인트 동결",thaw:"동결 해제"} as any)[e.kind]} {Number(e.delta)?(Number(e.delta)>0?"+":"")+fmt(e.delta)+"P":""}</b><time>{stamp(e.at)}</time></div><span>잔액 {fmt(e.remaining)}P</span></div>)}
    </div></details>}
    {!!data.commissions?.length&&<details><summary>총판 배분 내역</summary><div className="af-list">
     {data.commissions.map((e:any,i:number)=><div key={i}><div><b>{["섯다","도리짓고땡","바둑이","맞고","고스톱"][e.game]} · +{fmt(e.cut)}P</b><time>{stamp(e.at)}</time></div><span>적립 후 {fmt(e.balance_after)}P</span></div>)}
    </div></details>}
    {!!data.gameEntries?.length&&<details><summary>포인트전 정산 내역</summary>
      <div className="af-list">{data.gameEntries.map((e:any,i:number)=><div key={i}><div>
        <b>{["섯다","도리짓고땡","바둑이","맞고","고스톱"][e.game]} · {Number(e.received)-Number(e.spent)>=0?"+":""}{fmt(Number(e.received)-Number(e.spent))}P</b>
        <time>{stamp(e.at)}</time></div>
        <span>팟 수수료 {fmt(e.fee)}P · 투입 {fmt(e.spent)}P · 수령 {fmt(e.received)}P · 정산 후 {fmt(e.remaining)}P</span>
      </div>)}</div></details>}
    {!!data.archived?.length&&<details><summary>이전 게임 기록 · 사용 종료</summary>
    <p>무료 지급분과 이전 승패 기록은 보유잔액에 포함되지 않습니다. 최근 30건까지 표시합니다.</p>
    <div className="af-list">{data.archived.map((r:any,i:number)=><div key={i}><div><b>{r.game==null?"기존 지급":["섯다","도리짓고땡","바둑이","맞고","고스톱"][r.game]}</b><time>{stamp(r.at)}</time></div><span>{fmt((Number(r.received)-Number(r.spent))/1000)} P · 당시 {fmt(Number(r.remaining)/1000)} P</span></div>)}</div></details>}
    </section>
    </div>
    </>}
   </>}
 </section>;
}

