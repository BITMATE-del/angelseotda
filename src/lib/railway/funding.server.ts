import {expectedPoints,pointsPerUsdt,depositAvailable,usdtMicro,toUsdt} from "./trongrid.server";
// Vendor-confirmed USDT deposits and member-requested point withdrawal reviews.
// This ledger is deliberately separate from the nonredeemable game-play credit engine.
// No TRON signing, blockchain broadcast, or automated external payout.
const isUUID=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function validPoints(v:unknown){return typeof v==="number"&&Number.isSafeInteger(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER/1000}
function must(v:unknown,why="STALE"):asserts v {if(!v)throw Error(why)}
export async function fundingAction(db:any,user:{id:string},b:any){
 const id=user?.id;must(isUUID(id),"FORBIDDEN");
 if(b.action==="fundingStatus"){
  const [wallet]=await db`select points,reserved from arena_funding_balances where member=${id}`;
  const archived=await db`select game,at,spent,received,remaining from arena_play_log where member=${id} order by at desc limit 30`;
  const gameEntries=await db`select r.game,r.settled_at as at,e.spent,e.received,e.balance_after as remaining,r.fee from arena_funding_game_entries e join arena_funding_game_rounds r on r.turn=e.turn where e.member=${id} order by r.settled_at desc limit 30`;
  const deposits=await db`select tx_hash,amount_usdt,points,at from arena_funding_deposits where member=${id} order by at desc limit 30`;
  const withdrawals=await db`select id,points,status,created_at,reviewed_at from arena_funding_withdrawals where member=${id} order by created_at desc limit 30`;
  const [assigned]=await db`select address from arena_funding_addresses where member=${id}`;
  const requests=await db`select id,amount_usdt,expected_points,status,tx_hash,created_at,confirmed_at
    from arena_funding_deposit_requests where member=${id} order by created_at desc limit 30`;
  return {available:Number(wallet?.points??0)-Number(wallet?.reserved??0),
    balance:Number(wallet?.points??0),reserved:Number(wallet?.reserved??0),
    address:assigned?.address??null,rate:pointsPerUsdt(),depositRequests:requests,
    archived,gameEntries,deposits,withdrawals,automaticDepositEnabled:depositAvailable()};
 }
 if(b.action==="fundingWithdrawal"){
  must(validPoints(b.points));
  return db.begin(async(tx:any)=>{
   const [user]=await tx`select id from angel_accounts where id=${id} and status='ACTIVE' for update`;must(user);
   const [wallet]=await tx`select points,reserved from arena_funding_balances where member=${id} for update`;
   must(wallet && Number(wallet.points)-Number(wallet.reserved)>=b.points,"INSUFFICIENT");
   const [request]=await tx`insert into arena_funding_withdrawals(member,points) values(${id},${b.points}) returning id,status`;
   await tx`update arena_funding_balances set reserved=reserved+${b.points} where member=${id}`;
   return request;
  });
 }
 if(b.action==="fundingWithdrawalsQueue"){
  const [op]=await db`select role from arena_operators where account_id=${id}`;must(op?.role==="owner","FORBIDDEN");
  const rows=await db`select w.id,w.points,w.status,w.created_at,a.nickname from arena_funding_withdrawals w
   join angel_accounts a on a.id=w.member where w.status='pending' order by w.created_at limit 100`;
  return {rows};
 }
 if(b.action==="fundingWithdrawalReview"){
  must(isUUID(b.withdrawalId)&&["approve","reject"].includes(b.decision));
  return db.begin(async(tx:any)=>{
   const [op]=await tx`select role from arena_operators where account_id=${id}`;must(op?.role==="owner","FORBIDDEN");
   const [req]=await tx`select id,member,points,status from arena_funding_withdrawals where id=${b.withdrawalId} for update`;
   must(req?.status==="pending");
   const [wallet]=await tx`select points,reserved from arena_funding_balances where member=${req.member} for update`;
   must(wallet && Number(wallet.reserved)>=Number(req.points));
   const approved=b.decision==="approve";
   const [result]=await tx`update arena_funding_withdrawals set status=${approved?"approved":"rejected"},reviewer=${id},reviewed_at=now()
     where id=${req.id} and status='pending' returning id,status`;
   must(result);
   await tx`update arena_funding_balances set reserved=reserved-${req.points},points=points-${approved?req.points:0} where member=${req.member}`;
   return result;
  });
 }
 if(b.action==="fundingDepositRequest"){
  must(typeof b.amountUsdt==="string"&&depositAvailable(),"NOT_CONFIGURED");
  const micro=usdtMicro(b.amountUsdt);
  const points=expectedPoints(micro);
  return db.begin(async(tx:any)=>{
   const [user]=await tx`select id from angel_accounts where id=${id} and status='ACTIVE' for update`;must(user);
   const [assigned]=await tx`select address from arena_funding_addresses where member=${id}`;
   must(assigned,"ADDRESS_NOT_ASSIGNED");
   const [prior]=await tx`select id from arena_funding_deposit_requests where member=${id} and status='pending'`;
   must(!prior,"PENDING_EXISTS");
   const [request]=await tx`insert into arena_funding_deposit_requests(member,address,amount_usdt,expected_points)
     values(${id},${assigned.address},${toUsdt(micro)},${points}) returning id,status,address,amount_usdt,expected_points`;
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
    db`select r.id,r.member,r.address,r.amount_usdt,r.expected_points,r.status,r.created_at,a.nickname
       from arena_funding_deposit_requests r join angel_accounts a on a.id=r.member
       where r.status='pending' order by r.created_at asc limit 100`,
    db`select a.id,a.nickname,a.web_login,ad.address from angel_accounts a
       left join arena_funding_addresses ad on ad.member=a.id
       where a.status='ACTIVE' and a.web_login is not null order by a.nickname limit 150`
   ]);
   return {requests,members,configured:depositAvailable(),rate:pointsPerUsdt()};
  }
  must(isUUID(b.memberId) && typeof b.address==="string" && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(b.address));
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

