import {currentQuote} from "./usdt-rate.server";
import {TRON_USDT,expectedPoints,depositAvailable,usdtMicro,toUsdt} from "./trongrid.server";
import {createHash} from "node:crypto";
export function validTronAddress(address:unknown){
 if(address===TRON_USDT||typeof address!=="string"||!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address))return false;
 const alphabet="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
 let n=0n;
 for(const ch of address)n=n*58n+BigInt(alphabet.indexOf(ch));
 const raw=Buffer.from(n.toString(16).padStart(50,"0"),"hex");
 const sha=(b:Buffer)=>createHash("sha256").update(b).digest();
 return raw.length===25&&raw[0]===65&&sha(sha(raw.subarray(0,21))).subarray(0,4).equals(raw.subarray(21));
}
const isUUID=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function validPoints(v:unknown){return typeof v==="number"&&Number.isSafeInteger(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER/1000}
function must(v:unknown,why="STALE"):asserts v {if(!v)throw Error(why)}
export async function fundingAction(db:any,user:{id:string},b:any){
 const id=user?.id;must(isUUID(id),"FORBIDDEN");
 if(b.action==="fundingWithdrawal"||b.action==="fundingWithdrawalReview")throw Error("FORBIDDEN");
 if(b.action==="fundingStatus"){
  const [wallet]=await db`select points,reserved,frozen from arena_funding_balances where member=${id}`;
  const archived=await db`select game,at,spent,received,remaining from arena_play_log where member=${id} order by at desc limit 30`;
  const gameEntries=await db`select r.game,r.settled_at as at,e.spent,e.received,e.balance_after as remaining,r.fee from arena_funding_game_entries e join arena_funding_game_rounds r on r.turn=e.turn where e.member=${id} order by r.settled_at desc limit 30`;
  const commissions=await db`select game,at,cut,balance_after from arena_funding_splits where partner=${id} and cut>0 order by at desc limit 30`;
  const deposits=await db`select tx_hash,amount_usdt,points,at from arena_funding_deposits where member=${id} order by at desc limit 30`;
  const withdrawals=await db`select id,points,status,created_at,reviewed_at from arena_funding_withdrawals where member=${id} order by created_at desc limit 30`;
  const [assigned]=await db`select address from arena_funding_addresses where member=${id}`;
  const requests=await db`select id,amount_usdt,expected_points,krw_rate,rate_at,rate_source,status,tx_hash,created_at,confirmed_at
    from arena_funding_deposit_requests where member=${id} order by created_at desc limit 30`;
  const adjustments=await db`select at,kind,delta,remaining from arena_wallet_actions where member=${id} and kind in ('credit','debit','freeze','thaw') order by at desc limit 50`;
  return {adjustments,frozen:!!wallet?.frozen,available:wallet?.frozen?0:Number(wallet?.points??0)-Number(wallet?.reserved??0),
    balance:Number(wallet?.points??0),reserved:Number(wallet?.reserved??0),
    address:validTronAddress(assigned?.address)?assigned.address:null,depositRequests:requests,
    archived,gameEntries,commissions,deposits,withdrawals,automaticDepositEnabled:depositAvailable()};
 }
 if(b.action==="fundingWithdrawalsQueue"){
  const [op]=await db`select role from arena_operators where account_id=${id}`;must(op?.role==="owner","FORBIDDEN");
  const rows=await db`select w.id,w.points,w.status,w.created_at,a.nickname from arena_funding_withdrawals w
   join angel_accounts a on a.id=w.member where w.status='pending' order by w.created_at limit 100`;
  return {rows};
 }
 if(b.action==="fundingDepositRequest"){
  must(b.gameOnly===true);
  must(typeof b.amountUsdt==="string"&&depositAvailable(),"NOT_CONFIGURED");
  const micro=usdtMicro(b.amountUsdt);
  const quote=await currentQuote();
  must(quote,"FX_UNAVAILABLE");
  const points=expectedPoints(micro,quote.rate);
  must(validPoints(points),"INVALID_AMOUNT");
  must(b.rate===quote.rate&&points===b.expectedPoints,"FX_CHANGED");
  return db.begin(async(tx:any)=>{
   const [user]=await tx`select id from angel_accounts where id=${id} and status='ACTIVE' for update`;must(user);
   const [wallet]=await tx`select frozen from arena_funding_balances where member=${id} for update`;
   must(!wallet?.frozen,"FROZEN");
   const [assigned]=await tx`select address from arena_funding_addresses where member=${id}`;
   must(assigned&&validTronAddress(assigned.address),"ADDRESS_NOT_ASSIGNED");
   const [prior]=await tx`select id from arena_funding_deposit_requests where member=${id} and status='pending'`;
   must(!prior,"PENDING_EXISTS");
   must(Date.now()-Date.parse(quote.asOf)<=300000,"FX_UNAVAILABLE");
   const [request]=await tx`insert into arena_funding_deposit_requests(member,address,amount_usdt,expected_points,krw_rate,rate_at,rate_source)
     values(${id},${assigned.address},${toUsdt(micro)},${points},${quote.rate},${quote.asOf},${quote.source}) returning id,status,address,amount_usdt,expected_points`;
   return request;
  });
 }
 if(b.action==="fundingDepositCancel"){
  must(isUUID(b.requestId));
  return db.begin(async(tx:any)=>{
   const [req]=await tx`update arena_funding_deposit_requests set status='cancelled'
     where id=${b.requestId} and member=${id} and status='pending' returning id,status`;
   must(req);return req;
  });
 }
 if(b.action==="fundingDepositQueue"||b.action==="fundingAssignAddress"){
  const [op]=await db`select role from arena_operators where account_id=${id}`;
  must(op?.role==="owner","FORBIDDEN");
  if(b.action==="fundingDepositQueue"){
   const [requests,members]=await Promise.all([
    db`select r.id,r.member,r.address,r.amount_usdt,r.expected_points,r.krw_rate,r.rate_at,r.status,r.created_at,a.nickname
       from arena_funding_deposit_requests r join angel_accounts a on a.id=r.member
       where r.status='pending' order by r.created_at asc limit 100`,
    db`select a.id,a.nickname,a.web_login,ad.address from angel_accounts a
       left join arena_funding_addresses ad on ad.member=a.id
       where a.status='ACTIVE' and a.web_login is not null order by a.nickname limit 150`
   ]);
   return {requests,members,configured:depositAvailable()};
  }
  must(isUUID(b.memberId) && validTronAddress(b.address));
  return db.begin(async(tx:any)=>{
   const [user]=await tx`select id from angel_accounts where id=${b.memberId} and status='ACTIVE' for update`;
   must(user);
   const [assigned]=await tx`insert into arena_funding_addresses(member,address)
     values(${b.memberId},${b.address}) on conflict do nothing returning address`;
   must(assigned,"ADDRESS_ALREADY_ASSIGNED");
   return {address:assigned.address};
  });
 }

 return null;
}
// Invoked only after authenticating a signed vendor callback. Idempotent by tx_hash.
export async function creditConfirmedDeposit(db:any,data:any){
 must(isUUID(data.accountId)&&typeof data.txHash==="string"&&/^[0-9a-f]{64}$/i.test(data.txHash));
 must(typeof data.amountUsdt==="string"&&/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(data.amountUsdt));
 must(validPoints(data.points) && data.confirmed===true);
 return db.begin(async(tx:any)=>{
  const [user]=await tx`select id from angel_accounts where id=${data.accountId} and status='ACTIVE' for update`;must(user);
  const hash=data.txHash.toLowerCase();
  const [prior]=await tx`select member,points from arena_funding_deposits where tx_hash=${hash} for update`;
  if(prior){
   must(prior.member===data.accountId && Number(prior.points)===data.points,"TX_CONFLICT");
   return {credited:false,duplicate:true};
  }
  await tx`insert into arena_funding_balances(member,points,reserved) values(${data.accountId},0,0) on conflict do nothing`;
  const [wallet]=await tx`select points from arena_funding_balances where member=${data.accountId} for update`;
  must(Number.isSafeInteger(Number(wallet.points)+data.points));
  await tx`insert into arena_funding_deposits(member,tx_hash,amount_usdt,points) values(${data.accountId},${data.txHash.toLowerCase()},${data.amountUsdt},${data.points})`;
  await tx`update arena_funding_balances set points=points+${data.points} where member=${data.accountId}`;
  return {credited:true,duplicate:false};
 });
}

export async function creditTronGridRequest(db:any,data:{
 requestId:string;accountId:string;txHash:string;amountUsdt:string;points:number;blockTimestamp:number
}){
 must(isUUID(data.requestId)&&isUUID(data.accountId)&&/^[a-f0-9]{64}$/.test(data.txHash));
 must(validPoints(data.points)&&Number.isSafeInteger(data.blockTimestamp));
 return db.begin(async(tx:any)=>{
  const [found]=await tx`select member from arena_funding_deposit_requests where id=${data.requestId}`;
  must(found?.member===data.accountId);
  const [user]=await tx`select id from angel_accounts where id=${data.accountId} and status='ACTIVE' for update`;
  must(user);
  const [req]=await tx`select * from arena_funding_deposit_requests where id=${data.requestId} for update`;
  if(req.status==="confirmed")return {credited:false,duplicate:true};
  if(req.krw_rate!=null)must(expectedPoints(usdtMicro(String(req.amount_usdt)),Number(req.krw_rate))===data.points);
  must(req.status==="pending"&&Number(req.expected_points)===data.points);
  must(usdtMicro(String(req.amount_usdt))===usdtMicro(data.amountUsdt));
  must(data.blockTimestamp>=new Date(req.created_at).getTime(),"STALE_DEPOSIT");
  const [existing]=await tx`select member from arena_funding_deposits where tx_hash=${data.txHash} for update`;
  must(!existing,"DUPLICATE_TRANSFER");
  await tx`insert into arena_funding_balances(member,points,reserved) values(${data.accountId},0,0) on conflict do nothing`;
  const [balance]=await tx`select points from arena_funding_balances where member=${data.accountId} for update`;
  must(Number.isSafeInteger(Number(balance.points)+data.points));
  await tx`insert into arena_funding_deposits(member,tx_hash,amount_usdt,points)
    values(${data.accountId},${data.txHash},${data.amountUsdt},${data.points})`;
  const [done]=await tx`update arena_funding_deposit_requests
    set status='confirmed',tx_hash=${data.txHash},confirmed_at=now()
    where id=${data.requestId} and status='pending' returning id`;
  must(done);
  await tx`update arena_funding_balances set points=points+${data.points} where member=${data.accountId}`;
  return {credited:true,duplicate:false};
 });
}

