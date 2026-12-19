import {attach} from "./referrals.server";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import { findOrCreateRailwayTelegramAccount } from "./accounts.server";

const SESSION_SECONDS = 12 * 60 * 60;
export const ANGEL_SESSION_COOKIE = "__Host-angel_session";

let pool: ReturnType<typeof postgres> | undefined;
function db() {
  if (process.env['BACKEND_MODE'] !== "railway_postgres_staging" ||
      process.env['RAILWAY_ENVIRONMENT_NAME'] !== "staging" ||
      !process.env['DATABASE_URL']) {
    throw new Error("SESSION_STAGING_ONLY");
  }
  pool ??= postgres(process.env['DATABASE_URL'], { max: 5, prepare: false, connect_timeout: 10 });
  return pool;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function cookieHeader(token: string) {
  return `${ANGEL_SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`;
}

export function clearCookieHeader() {
  return `${ANGEL_SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export function tokenFromCookie(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const value = part.trim();
    if (!value.startsWith(`${ANGEL_SESSION_COOKIE}=`)) continue;
    const token = value.slice(ANGEL_SESSION_COOKIE.length + 1);
    if (/^[a-f0-9]{64}$/.test(token)) return token;
  }
  return null;
}

export function webOrigin(request: Request) {
 const origin=request.headers.get("origin");
 const host=process.env['RAILWAY_PUBLIC_DOMAIN'];
 if(process.env['RAILWAY_ENVIRONMENT_NAME']==="staging"&&host)return origin==="https://"+host;
 return origin===new URL(request.url).origin;
}
export function isSameOriginPost(request: Request) {
  const origin = request.headers.get("origin");
  const contentType = request.headers.get("content-type") ?? "";
  if (!origin || !contentType.toLowerCase().startsWith("application/json")) return false;
  try { return webOrigin(request); }
  catch { return false; }
}

/** Issue one server-stored opaque session only after Telegram-signed initData is verified. */
export async function createRailwaySession(initData: string) {
  const account = await findOrCreateRailwayTelegramAccount(initData);
  const token = randomBytes(32).toString("hex");
  const sql = db();
  await sql`
    insert into public.angel_auth_sessions(account_id,token_sha256,expires_at)
    values (${account.id},${hashToken(token)},now()+interval '12 hours')
  `;
  return { account, token };
}

/** DB check on each session-dependent request; cookies alone do not grant rights. */
export async function getRailwaySession(token: string, sql=db()) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const rows = await sql`
    select a.id, a.telegram_id, coalesce(p.alias,a.nickname) nickname, a.status, w.balance, a.web_login, o.role, p.portrait, p.photo
    from public.angel_auth_sessions s
    join public.angel_accounts a on a.id=s.account_id
    join public.angel_wallets w on w.account_id=a.id
    left join arena_people p on p.id=a.id left join arena_operators o on o.account_id=a.id
    where not coalesce(p.restricted,false) and s.token_sha256=${hashToken(token)}
      and s.revoked_at is null
      and s.expires_at > now() and a.status='ACTIVE'
    limit 1
  `;
  const a = rows[0];
  if (!a) return null;
  return { id:String(a['id']), telegramId:a['telegram_id']==null?null:String(a['telegram_id']),
    photo:a['photo']??"",role:a['role']??null,login:a['web_login'],portrait:a['portrait']??'♠',nickname:String(a['nickname']), status:String(a['status']),
    balance:String(a['balance']) };
}

export async function revokeRailwaySession(token: string,sql=db()) {
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  await sql`
    update public.angel_auth_sessions set revoked_at=now()
    where token_sha256=${hashToken(token)} and revoked_at is null
  `;
}

function digest(password:string,salt:string) {
  return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,
    {N:32768,r:8,p:3,maxmem:64*1024*1024},
    (err,value)=>err?reject(err):resolve(value)));
}
let pending=0;
const attempts=new Map<string,{count:number;until:number}>();
function allow(key:string,max:number){
  const now=Date.now();
  if(attempts.size>4000)for(const [k,a] of attempts)if(a.until<=now)attempts.delete(k);
  let a=attempts.get(key);
  if(!a||a.until<=now){
    if(attempts.size>5000)return false;
    a={count:0,until:now+60000};attempts.set(key,a);
  }
  return ++a.count<=max;
}

export async function webLogin(request:Request, data:Record<string,unknown>,sql=db()){
  const login=typeof data.login==="string"?data.login.trim().toLowerCase():"";
  const password=data.password;
  const signup=data.action==="signup";
  if(!/^[a-z0-9_]{4,20}$/.test(login)||typeof password!=="string"||
    password.length<8||password.length>128||(!signup&&data.action!=="login"))throw Error("INPUT");
  if(signup&&(data.adult!==true||data.terms!=="preview-20261219"))throw Error("INPUT");
  if(signup&&login==="admin")throw Error("TAKEN");
  const peer=request.headers.get("x-real-ip")||request.headers.get("x-forwarded-for")?.split(",").pop()?.trim()||"shared";
  if(pending>=3||!allow("ip:"+peer,30)||!allow("id:"+login,10)||!allow("total",180))throw Error("LIMIT");
  pending++;
  try{
    const random=randomBytes(16).toString("hex");
    const [row]=signup?[]:await sql`select id,web_digest from public.angel_accounts
      where web_login=${login} and telegram_id is null and status='ACTIVE'`;
    const [salt,stored]=String(row?.web_digest??random).split(":");
    const key=await digest(password,salt!);
    if(!signup && (!row||!stored||!timingSafeEqual(key,Buffer.from(stored,"hex"))))throw Error("DENIED");
    const token=randomBytes(32).toString("hex");
    await sql.begin(async tx=>{
      let id=row?.id;
      if(signup){
        const [created]=await tx`insert into public.angel_accounts(nickname,web_login,web_digest)
          values (${login},${login},${random+":"+key.toString("hex")})
          on conflict(web_login) do nothing returning id`;
        if(!created)throw Error("TAKEN");
        id=created.id;
        await attach(tx,id,data.referral);
        await tx`insert into arena_events(actor,action,detail) values(${id},'signup','웹 가입 · 약관 preview-20261219 동의 · 만 19세 이상 자가확인')`;
        await tx`insert into public.angel_wallets(account_id,balance) values(${id},0)`;
      }
      const [permitted]=await tx`insert into arena_people(id,last_login,seen) values(${id},now(),now())
        on conflict(id) do update set last_login=now(),seen=now() returning restricted`;
      if(permitted?.['restricted'])throw Error("DENIED");
      await tx`insert into arena_events(actor,action,detail) values(${id},'login','웹 로그인')`;
      await tx`insert into public.angel_auth_sessions(account_id,token_sha256,expires_at)
        values(${id},${hashToken(token)},now()+interval '12 hours')`;
    });
    const account=await getRailwaySession(token,sql);
    if(!account)throw Error("DENIED");
    return {account,token};
  }finally{pending--}
}

export async function changePassword(token:string,current:unknown,next:unknown){
 if(typeof current!=="string"||typeof next!=="string"||next===current||next.length<10||next.length>128||current.length>128)throw Error("INPUT");
 const sql=db();
 const a=await getRailwaySession(token);
 if(!a||!allow("change:"+a.id,6)||!allow("total",180))throw Error("DENIED");
 const [r]=await sql`select web_digest from public.angel_accounts where id=${a.id}`;
 const [salt,key]=String(r?.['web_digest']).split(":");
 if(!salt||!key||!timingSafeEqual(await digest(current,salt),Buffer.from(key,"hex")))throw Error("DENIED");
 const fresh=randomBytes(16).toString("hex");
 const updated=fresh+":"+(await digest(next,fresh)).toString("hex");
 await sql.begin(async tx=>{
    const result=await tx`update public.angel_accounts set web_digest=${updated}
      where id=${a.id} and web_digest=${r!['web_digest']} and status='ACTIVE' returning id`;
    if(!result.length)throw Error("DENIED");
    await tx`update public.angel_auth_sessions set revoked_at=now() where account_id=${a.id} and revoked_at is null`;
 });
}

export async function revokeOthers(id:string,token:string){
 const sql=db();
 const rows=await sql`update angel_auth_sessions set revoked_at=now() where account_id=${id} and token_sha256<>${hashToken(token)}
   and expires_at>now() and revoked_at is null returning account_id`;
 return rows.length;
}

