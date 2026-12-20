const valid=(x:unknown)=>typeof x==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);
function ensure(ok:unknown,msg="STALE"):asserts ok {if(!ok)throw Error(msg)}
export async function installOperations(tx:any){
 await tx`alter table arena_funding_balances add column if not exists frozen boolean not null default false,
   add column if not exists ops_version bigint not null default 0`;
 await tx`create table if not exists arena_wallet_actions(
   request_id uuid primary key,member uuid not null references angel_accounts(id),
   actor uuid not null references angel_accounts(id),at timestamptz not null default clock_timestamp(),
   kind text not null check(kind in ('credit','debit','freeze','thaw','note','logout')),
   delta bigint not null,previous bigint not null,remaining bigint not null,
   reserved bigint not null,frozen boolean not null,reason text not null,
   revision bigint not null,unique(member,revision),check(actor<>member),
   check(remaining>=reserved and remaining=previous+delta),
   check((kind='credit' and delta>0) or (kind='debit' and delta<0) or (kind not in ('credit','debit') and delta=0)))`;
 await tx`create index if not exists arena_actions_time on arena_wallet_actions(at desc)`;
 await tx`create index if not exists arena_actions_member on arena_wallet_actions(member,at desc)`;
 await tx`create index if not exists arena_frozen_wallets on arena_funding_balances(member) where frozen`;
}
export async function operations(db:any,actor:string,b:any){
 const [op]=await db`select role from arena_operators where account_id=${actor}`;
 ensure(op?.role==="owner","FORBIDDEN");
 const member=b.member,kind=b.kind,query=String(b.query??"").trim().slice(0,60);
 const page=Number.isSafeInteger(b.page)&&b.page>=0&&b.page<1000000?b.page:0;
 const filter=String(b.filter??"all");
 if(b.action==="opsMembers"){
   const rows=await db`select a.id,a.nickname,a.web_login,a.status,a.created_at,p.alias,p.last_login,p.quiet,p.restricted,
     p.seen>now()-interval '55 seconds' as online,o.role,coalesce(w.frozen,false) as frozen,
     coalesce(w.points,0) as points,coalesce(w.reserved,0) as reserved,h.game,
     coalesce(w.ops_version,0) as revision,c.code
     from angel_accounts a left join arena_people p on p.id=a.id
     left join arena_operators o on o.account_id=a.id left join arena_funding_balances w on w.member=a.id
     left join arena_referrals r on r.member=a.id left join arena_partners c on c.partner=r.partner
     left join arena_funding_game_holds g on g.member=a.id left join arena_web_tables h on h.id=g.room
     where strpos(lower(concat_ws(' ',a.web_login,a.nickname,p.alias,c.code)),lower(${query}::text))>0
     and case ${filter}::text when 'frozen' then w.frozen when 'held' then w.reserved>0
       when 'online' then p.seen>now()-interval '55 seconds' when 'restricted' then p.restricted or p.quiet
       when 'staff' then o.role is not null when 'new' then a.created_at>now()-interval '1 day'
       when 'funded' then w.points>0 else true end
     order by a.created_at desc,a.id limit 21 offset ${page*20}`;
   return {rows:rows.slice(0,20),more:rows.length>20};
 }
 if(b.action==="opsLog"){
   const rows=await db`select l.*,coalesce(a.web_login,a.nickname) as login,coalesce(o.web_login,o.nickname) as operator
    from arena_wallet_actions l join angel_accounts a on a.id=l.member join angel_accounts o on o.id=l.actor
    where (${filter}='all' or kind=${filter}) and strpos(lower(concat_ws(' ',a.web_login,a.nickname,o.web_login,l.reason)),lower(${query}::text))>0
    order by l.at desc,l.request_id limit 31 offset ${page*30}`;
   return {rows:rows.slice(0,30),more:rows.length>30};
 }
 ensure(valid(member));
 if(b.action==="opsWallet"){
   const [account]=await db`select a.id,a.nickname,a.web_login,a.web_wallet_address,a.web_telegram_username,a.created_at,a.status,p.alias,p.last_login,p.restricted,p.quiet,o.role,o.scope,
     coalesce(w.points,0) points,coalesce(w.reserved,0) reserved,coalesce(w.frozen,false) frozen,
     coalesce(w.ops_version,0) revision,c.code,
     (select count(*) from angel_auth_sessions s where s.account_id=a.id and s.revoked_at is null and s.expires_at>now()) as sessions,
     (select count(*) from arena_cases where member=a.id and answer is null) as cases
     from angel_accounts a left join arena_people p on p.id=a.id left join arena_operators o on o.account_id=a.id
     left join arena_funding_balances w on w.member=a.id left join arena_referrals r on r.member=a.id
     left join arena_partners c on c.partner=r.partner where a.id=${member}`;
   ensure(account);
   const history=await db`select * from (
    select at,kind,delta,remaining,reason,actor,null::int as game,request_id::text as ref from arena_wallet_actions where member=${member}
    union all select at,'deposit',points,null,null,null,null,tx_hash from arena_funding_deposits where member=${member}
    union all select r.settled_at,'match',e.received-e.spent,e.balance_after,null,null,r.game,r.turn::text
     from arena_funding_game_entries e join arena_funding_game_rounds r using(turn) where e.member=${member}
    union all select at,'share',cut,balance_after,null,null,game,turn::text from arena_funding_splits where partner=${member} and cut>0
    ) x left join lateral (select coalesce(a.web_login,a.nickname) as operator from angel_accounts a where a.id=x.actor) y on true
    order by x.at desc,x.kind,x.ref limit 21 offset ${page*20}`;
   return {account,rows:history.slice(0,20),more:history.length>20};
 }
 ensure(b.action==="opsChange"&&valid(b.token)&&["credit","debit","freeze","thaw","note","logout"].includes(kind));
 const reason=typeof b.reason==="string"?b.reason.trim():"";
 ensure(reason.length>0&&reason.length<=200&&actor!==member);
 const adjust=kind==="credit"||kind==="debit";
 ensure(adjust?Number.isSafeInteger(b.amount)&&b.amount>0:b.amount===0);
 const delta=kind==="debit"?-b.amount:b.amount;
 return db.begin(async(tx:any)=>{
   const [owner]=await tx`select role from arena_operators where account_id=${actor} for share`;
   ensure(owner?.role==="owner","FORBIDDEN");
   const [user]=await tx`select status from angel_accounts where id=${member} for update`;
   const [role]=await tx`select role from arena_operators where account_id=${member}`;
   ensure(user?.status==="ACTIVE"&&role?.role!=="owner","FORBIDDEN");
   const [prior]=await tx`select * from arena_wallet_actions where request_id=${b.token}`;
   if(prior){
     ensure(prior.member===member&&prior.actor===actor&&prior.kind===kind&&Number(prior.delta)===delta&&prior.reason===reason);
     return {ok:true,duplicate:true};
   }
   await tx`insert into arena_funding_balances(member,points,reserved) values(${member},0,0) on conflict do nothing`;
   const [w]=await tx`select points,reserved,ops_version,frozen from arena_funding_balances where member=${member} for update`;
   const before=Number(w.points),reserved=Number(w.reserved),after=before+delta;
   ensure(before===b.before&&reserved===b.reserved&&b.revision===Number(w.ops_version)&&w.frozen===b.frozen,"WALLET_CHANGED");
   ensure(!adjust||!w.frozen,"FROZEN");
   ensure(Number.isSafeInteger(after)&&after>=reserved,"HELD_POINTS");
   ensure(!(kind==="freeze"&&w.frozen||kind==="thaw"&&!w.frozen),"WALLET_CHANGED");
   const frozen=kind==="freeze"?true:kind==="thaw"?false:w.frozen;
   if(kind==="logout")await tx`update angel_auth_sessions set revoked_at=now() where account_id=${member} and revoked_at is null`;
   const [saved]=await tx`update arena_funding_balances set points=${after},frozen=${frozen},ops_version=ops_version+1 where member=${member} returning ops_version`;
   await tx`insert into arena_wallet_actions(request_id,actor,member,kind,delta,previous,remaining,reserved,frozen,reason,revision)
     values(${b.token},${actor},${member},${kind},${delta},${before},${after},${reserved},${frozen},${reason},${saved.ops_version})`;
   await tx`insert into arena_events(actor,action,detail) values(${actor},'wallet',${kind+" / "+member+" / "+b.token})`;
   return {ok:true};
 });
}

