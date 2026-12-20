import {attach} from "./referrals.server";
import { createHmac, createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import { findOrCreateRailwayTelegramAccount } from "./accounts.server";

const SESSION_SECONDS = 12 * 60 * 60;
export const ANGEL_SESSION_COOKIE = "__Host-angel_session";

let pool: ReturnType<typeof postgres> | undefined;
function db() {
  if (process.env['BACKEND_MODE'] !== "railway_postgres_production" ||
      process.env['RAILWAY_ENVIRONMENT_NAME'] !== "production" ||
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
 if(process.env['RAILWAY_ENVIRONMENT_NAME']==="production"&&host)return origin==="https://"+host;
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
    select a.id, a.telegram_id, coalesce(p.alias,a.nickname) nickname, a.status, w.balance, a.web_login, o.role,s.verified_staff,exists(select from arena_security z where z.member=a.id and z.secret is not null) enrolled, p.portrait, p.photo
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
  return { verifiedStaff:!!a["verified_staff"],enrolled:!!a["enrolled"],id:String(a['id']), telegramId:a['telegram_id']==null?null:String(a['telegram_id']),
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
  if(signup&&(data.adult!==true||data.terms!=="web-20261219"))throw Error("INPUT");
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
    if(!signup && (!row||!stored||!timingSafeEqual(key,Buffer.from(stored,"hex")))){if(row)await rejectLogin(sql,row.id);throw Error("DENIED")}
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
        await tx`insert into arena_events(actor,action,detail) values(${id},'signup','웹 가입 · 약관 web-20261219 동의 · 만 19세 이상 자가확인')`;
        await tx`insert into public.angel_wallets(account_id,balance) values(${id},0)`;
      }
      let verified=false;
      if(!signup){
        const [same]=await tx`select id from angel_accounts where id=${id} and web_digest=${row!.web_digest} and status='ACTIVE' for update`;
        if(!same)throw Error("DENIED");
        if(data.operatorLogin===true){
          const [op]=await tx`select account_id from arena_operators where account_id=${id} and role in ('owner','moderator')`;
          if(!op)throw Error("DENIED");
        }
        const [sec]=await tx`select secret,rescue,last_step from arena_security where member=${id} for update`;
        if(sec?.secret){
          if(typeof data.otp==="string"&&data.otp.length===48&&sec.rescue&&timingSafeEqual(Buffer.from(sec.rescue),Buffer.from(hashToken(data.otp)))){
            await tx`update arena_security set rescue=null,secret=null,last_step=-1 where member=${id}`;
            await tx`insert into arena_events(actor,action,detail) values(${id},'otp_recovered','백업코드 사용 · 재등록 필요')`;
          }else{
            const step=verifiedStep(sec.secret,data.otp,Number(sec.last_step));verified=true;
            await tx`update arena_security set last_step=${step} where member=${id}`
          }
        }
        await tx`update arena_security set failed=0,first_fail=null where member=${id} and failed>0`;
        await tx`update angel_auth_sessions set revoked_at=now() where account_id=${id} and revoked_at is null`;
      }
      const [permitted]=await tx`insert into arena_people(id,last_login,seen) values(${id},now(),now())
        on conflict(id) do update set last_login=now(),seen=now() returning restricted`;
      if(permitted?.['restricted'])throw Error("DENIED");
      await tx`insert into arena_events(actor,action,detail) values(${id},'login','웹 로그인')`;
      await tx`insert into public.angel_auth_sessions(account_id,token_sha256,expires_at,verified_staff,login_group)
        values(${id},${hashToken(token)},now()+interval '12 hours',${verified},${peer==="shared"?null:hashToken(process.env['DATABASE_URL']+"|"+new Date().toISOString().slice(0,10)+"|"+peer+"|"+request.headers.get("user-agent"))})`;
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


const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(raw:Buffer){
 let bits="",s="";
 for(const n of raw)bits+=n.toString(2).padStart(8,"0");
 for(let i=0;i<bits.length;i+=5)s+=alphabet[parseInt(bits.slice(i,i+5).padEnd(5,"0"),2)];
 return s
}
export function otpValue(secret:string,step:number){
 const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(step));
 const bytes=createHmac("sha1",Buffer.from(secret,"hex")).update(b).digest();
 return String((bytes.readUInt32BE(bytes[19]!&15)&0x7fffffff)%1000000).padStart(6,"0")
}
function verifiedStep(secret:string,v:unknown,last=-1){
 if(typeof v!=="string"||!/^\d{6}$/.test(v))throw Error("OTP");
 const step=Math.floor(Date.now()/30000);
 for(const i of [step,step-1,step+1])if(i>last&&timingSafeEqual(Buffer.from(v),Buffer.from(otpValue(secret,i))))return i;
 throw Error("OTP")
}
async function rejectLogin(sql:any,id:string){
 const [r]=await sql`insert into arena_security(member,failed,first_fail) values(${id},1,now())
 on conflict(member) do update set failed=case when arena_security.first_fail>now()-interval '10 minutes' then arena_security.failed+1 else 1 end,
 first_fail=case when arena_security.first_fail>now()-interval '10 minutes' then arena_security.first_fail else now() end returning failed`;
 if(r.failed===5)await sql`insert into arena_events(actor,action,detail) values(${id},'login_alert','10분 내 로그인 실패 5회')`
}
export async function securityAction(request:Request,data:any,sql:any=db()){
 const token=tokenFromCookie(request.headers.get("cookie"));
 const action=data.action;
 const reset=action==="recover";
 const self=reset?null:await getRailwaySession(token||"",sql);
 if(!reset&&!self?.login)throw Error("DENIED");
 const login=String(reset?data.login:self!.login).toLowerCase().trim();
 if(!/^[a-z0-9_]{4,20}$/.test(login)||!allow("security:"+login,6)||!allow("security-total",100)||pending>=3)throw Error("LIMIT");
 pending++;
 try{
 const [account]=await sql`select id,web_digest from angel_accounts where web_login=${login} and status='ACTIVE'`;
 if(reset){
  if(typeof data.next!=="string"||data.next.length<10||data.next.length>128||typeof data.code!=="string")throw Error("INPUT");
 }else{
  if(account?.id!==self?.id||typeof data.current!=="string"||data.current.length>128)throw Error("DENIED");
  const [salt,key]=account.web_digest.split(":");
  if(!timingSafeEqual(await digest(data.current,salt),Buffer.from(key,"hex")))throw Error("DENIED")
 }
 const salt=randomBytes(16).toString("hex");
 const changed=reset?salt+":"+(await digest(data.next,salt)).toString("hex"):"";
 if(!account)throw Error("DENIED");
 const id=account.id;
 return await sql.begin(async(tx:any)=>{
  const [active]=await tx`select id from angel_accounts where id=${id} and web_digest=${account.web_digest} and status='ACTIVE' for update`;
  if(!active)throw Error("DENIED");
  if(!reset){
   const [session]=await tx`select account_id from angel_auth_sessions where account_id=${id} and token_sha256=${hashToken(token!)} and revoked_at is null and expires_at>now()`;
   if(!session)throw Error("DENIED")
  }
  const [op]=await tx`select role from arena_operators where account_id=${id}`;
  await tx`insert into arena_security(member) values(${id}) on conflict do nothing`;
  const [s]=await tx`select * from arena_security where member=${id} for update`;
  const audit=async(kind:string)=>tx`insert into arena_events(actor,action,detail) values(${id},${kind},'계정 보안')`;
  const revoke=async()=>tx`update angel_auth_sessions set revoked_at=now() where account_id=${id} and revoked_at is null`;
  if(reset){
   if(op||s.secret||!s.rescue||!timingSafeEqual(Buffer.from(s.rescue),Buffer.from(hashToken(data.code.trim()))))throw Error("DENIED");
   await tx`update angel_accounts set web_digest=${changed} where id=${id}`;
   await tx`update arena_security set rescue=null,failed=0 where member=${id}`;
   await revoke();await audit("password_recovered");return {ok:true}
  }
  if(action==="recoveryCode"&&!op&&!s.secret){
   const code=randomBytes(24).toString("hex");
   await tx`update arena_security set rescue=${hashToken(code)} where member=${id}`;
   await audit("recovery_issued");return {code}
  }
  if(action==="otpStart"&&op&&!s.secret){
   const secret=randomBytes(20);
   await tx`update arena_security set enrolling=${secret.toString("hex")},until_at=now()+interval '5 minutes' where member=${id}`;
   return {secret:base32(secret)}
  }
  if(action==="otpConfirm"&&op&&!s.secret&&s.enrolling&&new Date(s.until_at).getTime()>Date.now()){
   const step=verifiedStep(s.enrolling,data.otp);
   const code=randomBytes(24).toString("hex");
   await tx`update arena_security set secret=enrolling,enrolling=null,last_step=${step},rescue=${hashToken(code)} where member=${id}`;
   await tx`update angel_auth_sessions set revoked_at=now() where account_id=${id} and token_sha256<>${hashToken(token!)} and revoked_at is null`;
   await tx`update angel_auth_sessions set verified_staff=true where account_id=${id} and token_sha256=${hashToken(token!)}`;await audit("otp_enabled");return {code}
  }
  if(action==="closeAccount"&&!op&&!s.secret&&data.confirm==="회원탈퇴"){
   const [hold]=await tx`select 1 where exists(select 1 from angel_wallets where account_id=${id} and (balance<>0 or locked_balance<>0))
     or exists(select 1 from arena_web_tables where state->'players' @> ${JSON.stringify([{id}])}::jsonb)
     or exists(select 1 from arena_event_balances where member=${id} and points>0)
     or exists(select 1 from arena_play_holds where member=${id})
     or exists(select 1 from arena_funding_balances where member=${id} and (points>0 or reserved>0))
     or exists(select 1 from arena_funding_deposit_requests where member=${id} and status='pending')
     or exists(select 1 from arena_funding_withdrawals where member=${id} and status='pending')
     or exists(select 1 from arena_partners where partner=${id})
     or exists(select 1 from arena_event_requests where member=${id} and status='pending')`;
   if(hold)throw Error("PENDING");
   const alias="x"+randomBytes(7).toString("hex");
   await tx`update angel_accounts set web_login=${alias},nickname=${alias},web_digest=${salt+":"+randomBytes(64).toString("hex")} where id=${id}`;
   await tx`update arena_people set photo='',portrait='♠',alias=null,restricted=true,quiet=true,seen=null,title='' where id=${id}`;
   await tx`delete from arena_links where a=${id} or b=${id}`;
   await tx`delete from arena_messages where actor=${id}`;
   await tx`update arena_topics set deleted=true,title='삭제된 글',body='' where author=${id} and kind='board'`;
   await tx`update arena_replies set deleted=true,body='' where author=${id}`;
   await tx`delete from arena_votes where member=${id}`;
   await tx`delete from arena_security where member=${id}`;
   await tx`delete from arena_events where actor=${id} and action='login'`;
   await revoke();await audit("account_closed");return {ok:true}
  }
  throw Error("DENIED")
 })
 }finally{pending--}
}

