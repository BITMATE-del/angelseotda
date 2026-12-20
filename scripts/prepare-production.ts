import {installInsights} from "../src/lib/railway/insights.server";
import {installOperations} from "../src/lib/railway/operations.server";
import {randomBytes,scryptSync,timingSafeEqual} from "node:crypto";
import postgres from "postgres";
import {migrateReferrals,migrateFundingSplits} from "../src/lib/railway/referrals.server";
import {migrateCommunity} from "../src/lib/railway/community.server";
import {webLogin} from "../src/lib/railway/session.server";
import {arena} from "../src/lib/railway/arena.server";
const env=process.env;
if(env.RAILWAY_PROJECT_ID!=="6df22d58-8dda-4a90-a7bc-3754c15c7923"||env.RAILWAY_ENVIRONMENT_ID!=="395b7429-af1e-4ada-807d-3cd5f655d22c"||
 env.RAILWAY_ENVIRONMENT_NAME!=="production"||env.BACKEND_MODE!=="railway_postgres_production"||
 !env.DATABASE_URL||new URL(env.DATABASE_URL).hostname!=="postgres.railway.internal"||
 !env.ARENA_ADMIN_INITIAL_PASSWORD||env.ARENA_WEB_ENABLED!=="true")throw Error("PRODUCTION_CONFIG_REQUIRED");
let fresh=false;
const db=postgres(process.env.DATABASE_URL,{max:1,prepare:false,connect_timeout:10});
try {
 await db.begin(async tx=>{
   await tx`set local lock_timeout = '5s'`;
   await tx`select pg_advisory_xact_lock(9182710)`;
   await tx`create table if not exists arena_installation(project uuid primary key, verified boolean default false)`;
   const [install]=await tx`select project,verified from arena_installation`;
   if(!install){
     const [prior]=await tx`select to_regclass('public.angel_accounts') as existing`;
     if(prior.existing)throw Error("UNEXPECTED_EXISTING_DB");
     await tx`insert into arena_installation(project) values(${env.RAILWAY_PROJECT_ID})`;
   }else if(install.project!==env.RAILWAY_PROJECT_ID)throw Error("WRONG_DATABASE");
   fresh=!install?.verified;
   await tx`create table if not exists angel_accounts(id uuid primary key default gen_random_uuid(),telegram_id bigint unique not null,nickname text not null,status text not null default 'ACTIVE',created_at timestamptz not null default now())`;
   await tx`create table if not exists angel_wallets(account_id uuid primary key references angel_accounts(id),balance numeric(20,3) not null default 0,locked_balance numeric(20,3) not null default 0,updated_at timestamptz default now())`;
   await tx`create table if not exists angel_auth_sessions(id uuid primary key default gen_random_uuid(),account_id uuid not null references angel_accounts(id),token_sha256 text unique not null,created_at timestamptz default now(),expires_at timestamptz not null,revoked_at timestamptz)`;
   await tx`create index if not exists arena_sessions_account on angel_auth_sessions(account_id)`;
   const [state]=await tx`select count(*)::int as n from information_schema.columns
     where table_schema='public' and table_name='angel_accounts' and column_name in ('web_login','web_digest')`;
   if(state.n===0){
     await tx`alter table public.angel_accounts
       add column web_login text unique,
       add column web_digest text,
       alter column telegram_id drop not null,
       add constraint arena_identity check (
         (telegram_id is not null and web_login is null and web_digest is null)
         or (telegram_id is null and web_login is not null and web_digest is not null)
       )`;
   } else if(state.n!==2) throw Error('INCOMPLETE_WEB_SCHEMA');
   await tx`alter table public.angel_accounts add column if not exists web_wallet_address text, add column if not exists web_telegram_username text`;
   await tx`create index if not exists arena_contact_wallet on public.angel_accounts(web_wallet_address)`;
   await tx`create index if not exists arena_contact_telegram on public.angel_accounts(web_telegram_username)`;
   await tx`create table if not exists public.arena_web_tables(
     id uuid primary key default gen_random_uuid(), game int not null check(game between 0 and 5),
     state jsonb not null, touched timestamptz not null default now())`;
   if(!install?.verified || !(await tx`select 1 from pg_constraint where conrelid='public.arena_web_tables'::regclass and conname='arena_game_range_v3'`).length){
     await tx`alter table public.arena_web_tables drop constraint if exists arena_web_tables_game_check, drop constraint if exists arena_game_range_v2, drop constraint if exists arena_game_range_v3, add constraint arena_game_range_v3 check(game between 0 and 5)`;
   }
   // Unified funding ledger: reservations are never a separate spendable balance.
   await tx`create table if not exists arena_funding_game_holds(
     member uuid primary key references angel_accounts(id),
     room uuid not null references arena_web_tables(id) on delete restrict,
     units bigint not null check(units>0))`;
   await tx`create index if not exists arena_funding_game_room on arena_funding_game_holds(room)`;
   await tx`create table if not exists arena_funding_game_rounds(
     turn uuid primary key,room uuid not null,game int not null,
     pot bigint not null check(pot>=0),fee bigint not null check(fee>=0 and fee<=pot),
     settled_at timestamptz not null default now())`;
   await tx`create table if not exists arena_funding_game_entries(
     turn uuid not null references arena_funding_game_rounds(turn),
     member uuid not null references angel_accounts(id),
     spent bigint not null check(spent>=0),received bigint not null check(received>=0),
     balance_after bigint not null check(balance_after>=0),primary key(turn,member))`;
   await tx`create index if not exists arena_funding_game_member on arena_funding_game_entries(member,turn)`;
   // Non-transferable play credits in thousandths of a point, isolated from payment wallets.
   await tx`create table if not exists arena_play_credits(
     member uuid primary key references angel_accounts(id), units bigint not null default 0 check(units>=0), claimed date)`;
   await tx`create table if not exists arena_play_holds(
     member uuid primary key references arena_play_credits(member), room uuid not null references arena_web_tables(id) on delete cascade,
     units bigint not null check(units>0))`;
   await tx`create table if not exists arena_play_log(
     member uuid references arena_play_credits(member), turn uuid, game int, spent bigint not null check(spent>=0),
     received bigint not null check(received>=0), fee bigint not null check(fee>=0), remaining bigint not null check(remaining>=0),
     at timestamptz default clock_timestamp(), primary key(member,turn))`;
   await tx`create index if not exists arena_play_recent on arena_play_log(member,at desc)`;
   await tx`create index if not exists arena_recent on public.arena_web_tables(game,touched desc)`;
   await tx`create table if not exists arena_event_balances(
     member uuid primary key references angel_accounts(id), points bigint not null default 0 check(points>=0))`;
   await tx`create table if not exists arena_event_requests(
     id uuid primary key default gen_random_uuid(),member uuid not null references angel_accounts(id),
     kind text not null check(kind in ('award','redeem')),
     points bigint not null check(points>0 and points<=1000000), note text not null,
     status text not null default 'pending' check(status in ('pending','approved','rejected')),
     created_at timestamptz not null default now(),reviewer uuid references angel_accounts(id),reviewed_at timestamptz)`;
   await tx`create unique index if not exists arena_event_one_pending on arena_event_requests(member,kind) where status='pending'`;
   await tx`create table if not exists arena_event_ledger(
     id bigint generated always as identity primary key,member uuid not null references angel_accounts(id),
     request_id uuid not null unique references arena_event_requests(id),delta bigint not null,
     balance_after bigint not null check(balance_after>=0),note text not null,at timestamptz not null default now())`;
   await tx`create index if not exists arena_event_history on arena_event_ledger(member,id desc)`;
   await tx`create table if not exists arena_funding_balances(
     member uuid primary key references angel_accounts(id),
     points bigint not null default 0 check(points>=0),
     reserved bigint not null default 0 check(reserved>=0 and reserved<=points))`;
   await installOperations(tx);
   await tx`create table if not exists arena_funding_deposits(
     tx_hash text primary key,member uuid not null references angel_accounts(id),
     amount_usdt numeric(24,6) not null check(amount_usdt>0),
     points bigint not null check(points>0),at timestamptz not null default now())`;
   await tx`create index if not exists arena_funding_deposits_member on arena_funding_deposits(member,at desc)`;
   await tx`create table if not exists arena_funding_withdrawals(
     id uuid primary key default gen_random_uuid(),member uuid not null references angel_accounts(id),
     points bigint not null check(points>0),
     status text not null default 'pending' check(status in ('pending','approved','rejected')),
     reviewer uuid references angel_accounts(id),created_at timestamptz not null default now(),reviewed_at timestamptz)`;
   await tx`create index if not exists arena_funding_withdrawals_member on arena_funding_withdrawals(member,created_at desc)`;
   // Deposit addresses are externally provisioned, never derived from server-side private keys.
   await tx`create table if not exists arena_funding_addresses(
      member uuid primary key references angel_accounts(id),address text not null unique,
      created_at timestamptz not null default now())`;
   await tx`create table if not exists arena_funding_deposit_requests(
      id uuid primary key default gen_random_uuid(),
      member uuid not null references angel_accounts(id),
      address text not null references arena_funding_addresses(address),
      amount_usdt numeric(24,6) not null check(amount_usdt>0),
      expected_points bigint not null check(expected_points>0),
      status text not null default 'pending' check(status in ('pending','confirmed','cancelled')),
      tx_hash text unique,created_at timestamptz not null default now(),
      confirmed_at timestamptz)`;
   await tx`alter table arena_funding_deposit_requests add column if not exists krw_rate integer, add column if not exists rate_at timestamptz, add column if not exists rate_source text`;
   await tx`create unique index if not exists arena_funding_one_pending_deposit
      on arena_funding_deposit_requests(member) where status='pending'`;
   await tx`create index if not exists arena_funding_pending_deposit_scan
      on arena_funding_deposit_requests(status,created_at) where status='pending'`;
   await tx`create table if not exists public.arena_operators(
     account_id uuid primary key references public.angel_accounts(id))`;
   await tx`alter table public.arena_operators add column if not exists role text not null default 'owner'`;
   await tx`create table if not exists arena_people(
     id uuid primary key references angel_accounts(id), seen timestamptz, game smallint, portrait text default '♠',
     last_login timestamptz, restricted boolean default false, quiet boolean default false, alias text, title text default '', photo text default '')`;
   await tx`create unique index if not exists arena_unique_alias on arena_people(lower(alias)) where alias is not null`;
   await tx`create table if not exists arena_links(a uuid references angel_accounts(id),b uuid references angel_accounts(id),
     kind text not null, primary key(a,b),check(a<>b))`;
   await tx`create table if not exists arena_scores(
     turn uuid,member uuid references angel_accounts(id),game smallint,at timestamptz default now(),
     won boolean,label text,details jsonb, primary key(turn,member))`;
   await installInsights(tx);
   await tx`create index if not exists arena_history on arena_scores(member,at desc)`;
   await tx`create index if not exists arena_period on arena_scores(at desc)`;
   await tx`create table if not exists arena_cases(
     id uuid primary key default gen_random_uuid(),member uuid references angel_accounts(id),kind text,
     subject uuid,body text,answer text,at timestamptz default now())`;
   await tx`alter table arena_cases add column if not exists answered_at timestamptz,add column if not exists answered_by uuid`;
   await tx`create index if not exists arena_cases_recent on arena_cases(member,at desc)`;
   await tx`create index if not exists arena_cases_open on arena_cases(at desc) where answer is null`;
   await tx`create table if not exists arena_options(key text primary key,value text not null)`;
   await tx`create table if not exists arena_events(id bigint generated always as identity primary key,
     actor uuid,action text,detail text,at timestamptz default now())`;
   await tx`create index if not exists arena_actor on arena_events(actor,at desc)`;
   await tx`create table if not exists arena_messages(id bigint generated always as identity primary key,
     room uuid,actor uuid,body text, at timestamptz default now())`;
   await tx`create index if not exists arena_chat on arena_messages(room,id desc)`;
   await tx`create index if not exists arena_online on arena_people(seen desc)`;
   await tx`create index if not exists arena_message_actor on arena_messages(actor,at desc)`;
   await tx`create table if not exists arena_security(
      member uuid primary key references angel_accounts(id) on delete cascade,
      secret text,enrolling text,until_at timestamptz,last_step bigint default -1,
      rescue text,failed int default 0,first_fail timestamptz)`;
   await tx`revoke all on arena_security from public`;
   const initial=process.env.ARENA_ADMIN_INITIAL_PASSWORD;
   if(initial){
     const [found]=await tx`select a.id, a.web_digest, o.account_id from public.angel_accounts a
      left join public.arena_operators o on o.account_id=a.id where a.web_login='admin' for update of a`;
     if(found && !found.account_id)throw Error("ADMIN_ALREADY_IN_USE");
     // Accept 10–128 characters for the production admin.
     if(initial.length<10 || initial.length>128 || !initial.trim()){
       if(!found)throw Error("INVALID_SEED");
       console.warn("ADMIN_ENV_INVALID_LENGTH_OR_BLANK_KEEPING_EXISTING");
       return;
     }
     const derive=salt=>scryptSync(initial,salt,64,{N:32768,r:8,p:3,maxmem:67108864});
     const matches=value=>{
       if(!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(value))return false;
       const [salt,hash]=value.split(":");
       return timingSafeEqual(derive(salt),Buffer.from(hash,"hex"));
     };
     if(found && matches(found.web_digest)){
       console.log("ARENA_OPERATOR_CONFIRMED");
       return;
     }
     const salt=randomBytes(16).toString("hex");
     const digest=salt+":"+derive(salt).toString("hex");
     if(!found){
       const [a]=await tx`insert into public.angel_accounts(nickname,web_login,web_digest)
         values('admin','admin',${digest}) returning id`;
       await tx`insert into public.angel_wallets(account_id,balance) values(${a.id},0)`;
       await tx`insert into public.arena_operators(account_id) values(${a.id})`;
       console.log("ARENA_OPERATOR_CREATED");
     }else{
       await tx`update public.angel_accounts set web_digest=${digest} where id=${found.id}`;
       await tx`update public.angel_auth_sessions set revoked_at=now()
         where account_id=${found.id} and revoked_at is null`;
     }
     const [saved]=await tx`select web_digest from public.angel_accounts where web_login='admin'`;
     if(!matches(saved?.web_digest))throw Error("ADMIN_ENV_VERIFY_FAILED");
     console.log("ADMIN_ENV_VERIFIED",found?"ROTATED":"CREATED");
   }
 });
 await migrateReferrals(db);
 await migrateFundingSplits(db);
 await migrateCommunity(db);
 if(fresh){
   const rollback=new Error("ROLLBACK_LOGIN");
   try{
    await db.begin(async tx=>{
     const scoped=new Proxy(tx,{get(o,k){return k==="begin"?fn=>fn(tx):o[k]}});
     const {account}=await webLogin(new Request("https://localhost/"),{action:"login",login:"admin",password:env.ARENA_ADMIN_INITIAL_PASSWORD},scoped);
     if(account.role!=="owner"||Number(account.balance)!==0)throw Error("INVALID_OWNER");
     const staff=await arena(account,{action:"staff"},scoped);
     const [counts]=await tx`select (select count(*) from angel_accounts)::int as members,(select count(*) from arena_play_credits where units<>0)::int as funded,(select count(*) from arena_funding_balances where points<>0)::int as deposits`;
     if(counts.members!==1||counts.funded||counts.deposits||staff.members.length!==1)throw Error("INVALID_BASELINE");
     throw rollback;
    })
   }catch(e){if(e!==rollback)throw e}
   await db`update arena_installation set verified=true where project=${env.RAILWAY_PROJECT_ID}`;
   console.log("OWNER_LOGIN_STAFF_OK MEMBERS=1 BALANCE=0 LOGIN_ROLLED_BACK");
 }
 console.log("ARENA_WEB_READY");
} finally {await db.end({timeout:5})}


