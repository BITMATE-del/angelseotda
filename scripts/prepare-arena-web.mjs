// Staging-only migration. Keep existing Telegram identities and sessions intact.
import postgres from "postgres";
if (process.env.RAILWAY_ENVIRONMENT_NAME !== "staging" ||
    process.env.BACKEND_MODE !== "railway_postgres_staging" || !process.env.DATABASE_URL)
  throw Error("WEB_STAGING_ONLY");
const db=postgres(process.env.DATABASE_URL,{max:1,prepare:false,connect_timeout:10});
try {
 await db.begin(async tx=>{
   await tx`set local lock_timeout = '5s'`;
   await tx`select pg_advisory_xact_lock(9182710)`;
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
   await tx`create table if not exists public.arena_web_tables(
     id uuid primary key default gen_random_uuid(), game int not null check(game between 0 and 2),
     state jsonb not null, touched timestamptz not null default now())`;
   await tx`create index if not exists arena_recent on public.arena_web_tables(game,touched desc)`;
   await tx`create table if not exists public.arena_operators(
     account_id uuid primary key references public.angel_accounts(id))`;
 });
 console.log("ARENA_WEB_READY");
} finally {await db.end({timeout:5})}
