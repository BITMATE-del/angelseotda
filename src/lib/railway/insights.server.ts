import {slots,readSponsor} from "../game/sponsor";
import {createHash} from "node:crypto";
export async function installInsights(tx:any){
 await tx`alter table arena_operators add column if not exists scope text not null default 'all'`;
 await tx`alter table angel_auth_sessions add column if not exists login_group text,add column if not exists verified_staff boolean not null default false`;
 await tx`create table if not exists arena_invites(sender uuid references angel_accounts(id),recipient uuid references angel_accounts(id),room uuid references arena_web_tables(id) on delete cascade,at timestamptz default now(),primary key(sender,recipient))`;
 await tx`create index if not exists arena_invite_target on arena_invites(recipient,at)`;
 await tx`create table if not exists arena_ad_counts(day date,slot text,brand text,views bigint default 0,clicks bigint default 0,primary key(day,slot,brand))`;
 await tx`create index if not exists arena_score_date on arena_scores(at)`;
 await tx`create index if not exists arena_active_sessions on angel_auth_sessions(account_id,expires_at) where revoked_at is null`;
}
const recent=new Map<string,number>();
export async function metric(sql:any,id:string|undefined,b:any){
 const i=slots.indexOf(b.slot);
 if(i<0||!["view","click"].includes(b.event)||!id&&!/^[a-f0-9-]{36}$/i.test(String(b.visit)))return {};
 const now=Date.now(),key=createHash("sha256").update([id||b.visit,b.slot,b.event].join("|")).digest("hex");
 if((recent.get(key)??0)>now)return {};
 if(recent.size>=30000){for(const [k,end] of recent)if(end<=now)recent.delete(k);if(recent.size>=30000)return {}}
 recent.set(key,now+60000);
 const [raw]=await sql`select value from arena_options where key=${b.slot}`;
 const ad=readSponsor(raw?.value,i<6);
 if(ad?.active&&ad.name===b.brand)await sql`insert into arena_ad_counts(day,slot,brand,views,clicks)
 values((now() at time zone 'Asia/Seoul')::date,${b.slot},${ad.name},${Number(b.event==="view")},${Number(b.event==="click")})
 on conflict(day,slot,brand) do update set views=arena_ad_counts.views+excluded.views,clicks=arena_ad_counts.clicks+excluded.clicks`;
 return {};
}
export async function inbox(sql:any,id:string,b:any){
 if(b.action==="inviteFriend"){
  if(![b.other,b.room].every(x=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x)))throw Error("STALE");
  const [ok]=await sql`insert into arena_invites(sender,recipient,room)
   select l.a,l.b,t.id from arena_links l join arena_links r on r.a=l.b and r.b=l.a join arena_web_tables t on t.id=${b.room}
   where l.a=${id} and l.b=${b.other} and l.kind='friend' and r.kind='friend' and t.state->>'phase'='wait'
   and exists(select from jsonb_array_elements(t.state->'players') p where p->>'id'=${id} and coalesce(p->>'left','false')='false')
   on conflict(sender,recipient) do update set at=now(),room=excluded.room where arena_invites.at<now()-interval '45 seconds' returning at`;
  if(!ok)throw Error("RATE");return {ok:true}
 }
 const [rooms,friends,answers]=await Promise.all([
 sql`select t.id,t.game,t.state->>'phase' phase from arena_web_tables t where (t.state->>'phase'='play' or t.touched>now()-interval '2 hours')
 and exists(select from jsonb_array_elements(t.state->'players') p where p->>'id'=${id} and coalesce(p->>'left','false')='false') order by (t.state->>'phase'='play') desc,t.touched desc`,
 sql`select l.b as id,coalesce(p.alias,a.nickname) as name,p.seen>now()-interval '55 seconds' as online,t.game,t.id as room,i.at
 from arena_links l join arena_links r on r.a=l.b and r.b=l.a join angel_accounts a on a.id=l.b left join arena_people p on p.id=a.id
 left join arena_invites i on i.recipient=l.a and i.sender=l.b and i.at>now()-interval '5 minutes'
 left join arena_web_tables t on t.id=i.room and t.state->>'phase'='wait' and t.state->'players' @> jsonb_build_array(jsonb_build_object('id',l.b::text))
 where l.a=${id} and r.kind='friend' and l.kind='friend' and a.status='ACTIVE' and not coalesce(p.restricted,false) order by i.at desc nulls last,p.seen desc nulls last limit 100`,
 sql`select max(answered_at) at from arena_cases where member=${id} and answered_at>now()-interval '7 days'`]);
 return {rooms,friends,answer:answers[0]?.at}
}
export async function report(sql:any,id:string,yesterday=false){
 const [op]=await sql`select role from arena_operators where account_id=${id}`;
 if(op?.role!=="owner")throw Error("FORBIDDEN");
 const date=new Date(Date.now()+32400000-(yesterday?86400000:0)).toISOString().slice(0,10);
 const start=date+"T00:00:00+09:00",end=new Date(Date.parse(start)+86400000).toISOString();
 const [[summary],games,ads,pairs,alerts,balances,[broken]]=await Promise.all([
 sql`select (select count(*) from angel_accounts where created_at>=${start} and created_at<${end}) joined,
 (select count(distinct actor) from arena_events where action='login' and at>=${start} and at<${end}) logins,
 (select count(*) from arena_cases where answered_at>=${start} and answered_at<${end}) resolved,
 (select coalesce(sum(points),0) from arena_funding_deposits where at>=${start} and at<${end}) deposits,
 (select coalesce(sum(cut),0) from arena_funding_splits s join arena_funding_game_rounds r using(turn) where settled_at>=${start} and settled_at<${end}) shares`,
 sql`select game,count(*) rounds,sum(fee) fee,sum(pot) pot from arena_funding_game_rounds where settled_at>=${start} and settled_at<${end} group by game order by game`,
 sql`select * from arena_ad_counts where day=${date} order by views desc`,
 sql`with s as (select turn,member,won from arena_scores where at>=${start} and at<${end})
 select x.nickname a,y.nickname b,count(*) n,count(*) filter(where l.won) wins,count(*) filter(where r.won) other
 from s l join s r on r.turn=l.turn and l.member<r.member join angel_accounts x on x.id=l.member join angel_accounts y on y.id=r.member
 group by l.member,r.member,x.nickname,y.nickname having count(*)>=10 and greatest(count(*) filter(where l.won),count(*) filter(where r.won))>=count(*)*.9 order by n desc limit 30`,
 sql`with signals as (
 select member,'10분간 30판 이상' reason,count(*) n from arena_scores where at>=${start} and at<${end} group by member,floor(extract(epoch from at)/600) having count(*)>=30
 union all select member,'10분간 충전 5회 이상',count(*) from arena_funding_deposits where at>=${start} and at<${end} group by member,floor(extract(epoch from at)/600) having count(*)>=5
 union all select account_id,'현재 복수 세션',count(*) from angel_auth_sessions where revoked_at is null and expires_at>now() group by account_id having count(*)>1
 union all select account_id,'같은 네트워크·브라우저에서 3개 이상 계정',count(*) from angel_auth_sessions where created_at>=${start} and created_at<${end} and login_group in (select login_group from angel_auth_sessions where created_at>=${start} and created_at<${end} and login_group is not null group by login_group having count(distinct account_id)>=3) group by account_id)
 select distinct a.nickname,reason,n from signals join angel_accounts a on a.id=member limit 50`,
 sql`with moves as (select member,points delta from arena_funding_deposits union all select member,delta from arena_wallet_actions
 union all select member,received-spent from arena_funding_game_entries union all select partner,cut from arena_funding_splits where cut>0
 union all select member,-points from arena_funding_withdrawals where status='approved'),
 sums as (select member,sum(delta) total from moves group by member),
 holds as (select member,sum(units) held from (select member,units from arena_funding_game_holds union all select member,points from arena_funding_withdrawals where status='pending') h group by member)
 select nickname,coalesce(points,0)-coalesce(total,0) diff,coalesce(reserved,0)-coalesce(held,0) gap from arena_funding_balances full join sums using(member) full join holds using(member) join angel_accounts a on a.id=member
 where coalesce(points,0)<>coalesce(total,0) or coalesce(reserved,0)<>coalesce(held,0) limit 50`,
 sql`select count(*) n from (select r.turn from arena_funding_game_rounds r left join arena_funding_game_entries e using(turn) left join arena_funding_splits s using(turn)
 group by r.turn having coalesce(sum(e.spent),-1)<>r.pot or sum(e.received)<>r.pot-r.fee or coalesce(max(s.fee),0)<>r.fee or max(s.cut)>r.fee) z`
 ]);
 return {date,summary,games,ads,pairs,alerts,balances,broken:broken.n}
}
