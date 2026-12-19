// Independent, non-transferable promotional event credits.
// Never reads game winnings, payment wallets, blockchain, or cash-out destinations.
const uuid = (x:unknown) => typeof x==="string" && /^[0-9a-f-]{36}$/i.test(x);
const amount = (x:unknown) => Number.isSafeInteger(x) && (x as number)>0 && (x as number)<=1_000_000;
function ensure(value:unknown):asserts value {if(!value)throw Error("STALE")}
export async function eventPoints(sql:any,user:{id:string},input:any){
 const id=user?.id,action=input?.action;
 ensure(uuid(id));
 if(action==="eventBalance"){
  const [wallet]=await sql`select points from arena_event_balances where member=${id}`;
  const requests=await sql`select id,kind,points,status,created_at,reviewed_at from arena_event_requests where member=${id} order by created_at desc limit 30`;
  const history=await sql`select id,delta,balance_after,note,at from arena_event_ledger where member=${id} order by id desc limit 30`;
  return {balance:Number(wallet?.points??0),requests,history};
 }
 if(action==="eventRequest"){
  ensure(["award","redeem"].includes(input.kind) && amount(input.points));
  const kind=input.kind,points=input.points;
  const note=typeof input.note==="string"?input.note.trim().slice(0,120):"";
  ensure(note.length>=4);
  return sql.begin(async(tx:any)=>{
   const [locked]=await tx`select id from angel_accounts where id=${id} and status='ACTIVE' for update`;
   ensure(locked);
   const [prior]=await tx`select id from arena_event_requests where member=${id} and status='pending' and kind=${kind} limit 1`;
   ensure(!prior);
   if(kind==="redeem"){
    const [balance]=await tx`select points from arena_event_balances where member=${id} for update`;
    ensure(balance && Number(balance.points)>=points);
   }
   const [request]=await tx`insert into arena_event_requests(member,kind,points,note) values(${id},${kind},${points},${note}) returning id,status`;
   return request;
  });
 }
 if(action==="eventReview"){
  ensure(uuid(input.requestId) && ["approve","reject"].includes(input.decision));
  return sql.begin(async(tx:any)=>{
   const [operator]=await tx`select role from arena_operators where account_id=${id}`;
   ensure(operator?.role==="owner");
   const [request]=await tx`select * from arena_event_requests where id=${input.requestId} for update`;
   ensure(request?.status==="pending");
   const [account]=await tx`select id from angel_accounts where id=${request.member} and status='ACTIVE' for update`;
   ensure(account);
   let balanceAfter:null|number=null;
   if(input.decision==="approve"){
    await tx`insert into arena_event_balances(member,points) values(${request.member},0) on conflict do nothing`;
    const [wallet]=await tx`select points from arena_event_balances where member=${request.member} for update`;
    const next=Number(wallet.points)+(request.kind==="award"?1:-1)*Number(request.points);
    ensure(Number.isSafeInteger(next)&&next>=0);
    const [updated]=await tx`update arena_event_balances set points=${next} where member=${request.member} returning points`;
    balanceAfter=Number(updated.points);
    await tx`insert into arena_event_ledger(member,request_id,delta,balance_after,note)
      values(${request.member},${request.id},${request.kind==="award"?request.points:-request.points},${balanceAfter},${request.kind==="award"?"event award":"in-app event reward claim"})`;
   }
   const [result]=await tx`update arena_event_requests set status=${input.decision==="approve"?"approved":"rejected"},reviewer=${id},reviewed_at=now()
      where id=${request.id} and status='pending' returning id,status`;
   ensure(result);
   return {...result,balanceAfter};
  });
 }
 if(action==="eventQueue"){
  const [operator]=await sql`select role from arena_operators where account_id=${id}`;
  ensure(operator?.role==="owner");
  const rows=await sql`select r.id,r.kind,r.points,r.note,r.status,r.created_at,a.nickname from arena_event_requests r join angel_accounts a on a.id=r.member
    where r.status='pending' order by r.created_at asc limit 80`;
  return {rows};
 }
 return null;
}
