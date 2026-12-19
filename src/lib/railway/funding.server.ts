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
  const deposits=await db`select tx_hash,amount_usdt,points,at from arena_funding_deposits where member=${id} order by at desc limit 30`;
  const withdrawals=await db`select id,points,status,created_at,reviewed_at from arena_funding_withdrawals where member=${id} order by created_at desc limit 30`;
  return {available:Number(wallet?.points??0)-Number(wallet?.reserved??0),balance:Number(wallet?.points??0),reserved:Number(wallet?.reserved??0),deposits,withdrawals,automaticDepositEnabled:!!process.env.USDT_VENDOR_WEBHOOK_SECRET};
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
