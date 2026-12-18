// Staging only. All allocations are non-redeemable simulation data, in hundredths of a point.
export async function migrateReferrals(db:any){
 await db.begin(async(t:any)=>{
 await t`create table if not exists arena_partners(
  partner uuid primary key references angel_accounts(id),code text unique not null check(code ~ '^[A-Z0-9_]{4,20}$'),
  rate int not null check(rate between 0 and 100),enabled boolean not null default true, revision int not null default 1)`;
 await t`create table if not exists arena_referrals(
  member uuid primary key references angel_accounts(id),partner uuid not null references arena_partners(partner),
  joined timestamptz not null default now(),check(member<>partner))`;
 await t`create index if not exists arena_referrals_partner on arena_referrals(partner)`;
 await t`create table if not exists arena_trial_splits(
  turn uuid primary key,at timestamptz not null default now(),game int not null,partner uuid references arena_partners(partner),
  fee int not null check(fee>=0),rate int not null check(rate between 0 and 100),cut int generated always as (fee*rate) stored,
  check(partner is not null or rate=0))`;
 await t`create index if not exists arena_trial_by_partner on arena_trial_splits(partner,at desc)`;
 await t`create unique index if not exists arena_ref_member_pair on arena_referrals(member,partner)`;
 await t`alter table arena_trial_splits add column if not exists winner_id uuid`;
 await t`do $block$ begin
 if not exists (select 1 from pg_constraint where conrelid='arena_trial_splits'::regclass and conname='arena_ref_winner_pair') then
 alter table arena_trial_splits add constraint arena_ref_winner_pair foreign key(winner_id,partner) references arena_referrals(member,partner) not valid;
 end if;
 end $block// Staging only. All allocations are non-redeemable simulation data, in hundredths of a point.
export async function migrateReferrals(db:any){
 await db.begin(async(t:any)=>{
 await t`create table if not exists arena_partners(
  partner uuid primary key references angel_accounts(id),code text unique not null check(code ~ '^[A-Z0-9_]{4,20}$'),
  rate int not null check(rate between 0 and 100),enabled boolean not null default true, revision int not null default 1)`;
 await t`create table if not exists arena_referrals(
  member uuid primary key references angel_accounts(id),partner uuid not null references arena_partners(partner),
  joined timestamptz not null default now(),check(member<>partner))`;
 await t`create index if not exists arena_referrals_partner on arena_referrals(partner)`;
 await t`create table if not exists arena_trial_splits(
  turn uuid primary key,at timestamptz not null default now(),game int not null,partner uuid references arena_partners(partner),
  fee int not null check(fee>=0),rate int not null check(rate between 0 and 100),cut int generated always as (fee*rate) stored,
  check(partner is not null or rate=0))`;
 await t`create index if not exists arena_trial_by_partner on arena_trial_splits(partner,at desc)`;
;
 await t`create or replace function arena_guard_trial_partner() returns trigger language plpgsql as $guard$
 begin
 if new.partner is not null and (new.winner_id is null or not exists (
 select 1 from arena_partners p join arena_referrals r on r.partner=p.partner
 where r.member=new.winner_id and p.partner=new.partner and p.enabled and p.rate=new.rate
 )) then raise exception 'REFERRAL_MISMATCH' using errcode='23514'; end if;
 return new;
 end $guard// Staging only. All allocations are non-redeemable simulation data, in hundredths of a point.
export async function migrateReferrals(db:any){
 await db.begin(async(t:any)=>{
 await t`create table if not exists arena_partners(
  partner uuid primary key references angel_accounts(id),code text unique not null check(code ~ '^[A-Z0-9_]{4,20}$'),
  rate int not null check(rate between 0 and 100),enabled boolean not null default true, revision int not null default 1)`;
 await t`create table if not exists arena_referrals(
  member uuid primary key references angel_accounts(id),partner uuid not null references arena_partners(partner),
  joined timestamptz not null default now(),check(member<>partner))`;
 await t`create index if not exists arena_referrals_partner on arena_referrals(partner)`;
 await t`create table if not exists arena_trial_splits(
  turn uuid primary key,at timestamptz not null default now(),game int not null,partner uuid references arena_partners(partner),
  fee int not null check(fee>=0),rate int not null check(rate between 0 and 100),cut int generated always as (fee*rate) stored,
  check(partner is not null or rate=0))`;
 await t`create index if not exists arena_trial_by_partner on arena_trial_splits(partner,at desc)`;
;
 await t`create or replace trigger arena_guard_trial_split before insert on arena_trial_splits
 for each row execute function arena_guard_trial_partner()`;
 });
}
function code(v:unknown){return typeof v==="string"?v.trim().toUpperCase():""}
export async function attach(tx:any,id:string,value:unknown){
 if(value==null||value==="")return;
 const c=code(value);
 if(!/^[A-Z0-9_]{4,20}$/.test(c))throw Error("REFERRAL");
 const [p]=await tx`select p.partner from arena_partners p join angel_accounts a on a.id=p.partner
 left join arena_people m on m.id=a.id where p.code=${c} and p.enabled and a.status='ACTIVE'
 and not coalesce(m.restricted,false) for share of p`;
 if(!p||p.partner===id)throw Error("REFERRAL");
 const [linked]=await tx`insert into arena_referrals(member,partner) values(${id},${p.partner}) on conflict(member) do nothing returning member`;
 if(!linked)throw Error("REFERRAL");
}
export async function split(tx:any,t:any){
 if(t.phase!=="end"||t.trial?.version!==2||t.trial.fee<=0)return;
 const wins=t.players.filter((x:any)=>x.won);
 if(wins.length!==1)return;
 const [p]=await tx`select p.partner,p.rate from arena_referrals r join arena_partners p on r.partner=p.partner
 join angel_accounts a on a.id=p.partner left join arena_people m on m.id=a.id where r.member=${wins[0].id}
 and p.enabled and a.status='ACTIVE' and not coalesce(m.restricted,false) for share of p`;
 await tx`insert into arena_trial_splits(turn,game,partner,fee,rate,winner_id)
 values(${t.turn},${t.game},${p?.partner??null},${t.trial.fee},${p?.rate??0},${wins[0].id}) on conflict(turn) do nothing`;
}
export async function referrals(sql:any,id:string,b:any){
 const admin=b.action==="partners";
 if(admin){
  const [op]=await sql`select role from arena_operators where account_id=${id}`;
  if(op?.role!=="owner")throw Error("FORBIDDEN");
  if(b.edit){
   const c=code(b.code),login=String(b.login??"").trim().toLowerCase();
   if(!/^[A-Z0-9_]{4,20}$/.test(c)||!Number.isInteger(b.rate)||b.rate<0||b.rate>100||typeof b.enabled!=="boolean"||!Number.isInteger(b.revision))throw Error("STALE");
   await sql.begin(async(t:any)=>{
    const [a]=await t`select id from angel_accounts where web_login=${login} and status='ACTIVE' and id<>${id} for update`;
    if(!a)throw Error("STALE");
    if(b.revision===0){
      await t`insert into arena_partners(partner,code,rate,enabled) values(${a.id},${c},${b.rate},${b.enabled})`;
    }else{
      const [r]=await t`update arena_partners set rate=${b.rate},enabled=${b.enabled},revision=revision+1
       where partner=${a.id} and code=${c} and revision=${b.revision} returning revision`;
      if(!r)throw Error("STALE");
    }
    await t`insert into arena_events(actor,action,detail) values(${id},'partner',${login+" / "+c+" / "+b.rate+"% / "+(b.enabled?"활성":"중지")})`;
   });
  }
 }
 const [partners,entries,summary,links]=await Promise.all([
 sql`select p.*,a.web_login as login,(select count(*) from arena_referrals r where r.partner=p.partner)::int as members,
  (select coalesce(sum(cut),0)::text from arena_trial_splits s where s.partner=p.partner) as allocated
  from arena_partners p join angel_accounts a on a.id=p.partner where (${admin} or p.partner=${id}) order by p.code`,
 sql`select s.turn,s.at,s.game,p.code,s.fee,s.rate,s.cut from arena_trial_splits s left join arena_partners p on p.partner=s.partner
 where (${admin} or s.partner=${id}) order by s.at desc limit 50`,
 sql`select count(*)::int as n,coalesce(sum(fee),0)::text as fees,coalesce(sum(cut),0)::text as cuts,
 coalesce(sum(cut) filter(where at>=date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),0)::text as today
 from arena_trial_splits where (${admin} or partner=${id})`,
 sql`select p.code,r.joined,case when ${admin} then p.rate end as current_rate,case when ${admin} then p.enabled end as enabled,case when ${admin} then a.web_login end as login from arena_referrals r join arena_partners p on p.partner=r.partner
 join angel_accounts a on a.id=r.member where (${admin} or r.member=${id}) order by r.joined desc limit 50`
 ]);
 return {partners,entries,summary:summary[0],links};
}
