import {metric,inbox,report} from "./insights.server";
import {operations} from "./operations.server";
import {slots,readSponsor} from "../game/sponsor";
import {community} from "./community.server";
import {referrals} from "./referrals.server";
import {eventPoints} from "./event-points.server";
import {fundingAction} from "./funding.server";
function requireOk(ok:unknown,msg="STALE"){if(!ok)throw Error(msg)}
const text=(value:unknown,max=140)=>typeof value==="string"?value.trim().slice(0,max):"";
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f-]{36}$/.test(v);
const publicKeys=[...slots,"notice","starts","emergency","banner","pause0","pause1","pause2","pause3","pause4","pause5","dealer5","dealer3","dealer4","logo","dealer0","dealer1","dealer2","popup"];
export async function lounge(sql:any,u:any,b:any){
 const id=u?.id,action=b.action;
 if(action==="adSignal")return metric(sql,id,b);
 if(action==="communityRead"||action==="communityWrite")return community(sql,u,b);
 if(["eventRequest","eventReview","fundingWithdrawal","fundingWithdrawalReview"].includes(action))throw Error("FORBIDDEN");
 if(["eventBalance","eventQueue"].includes(action))return eventPoints(sql,u,b);
 if(["fundingStatus","fundingWithdrawalsQueue","fundingDepositRequest","fundingDepositCancel","fundingDepositQueue","fundingAssignAddress"].includes(action))return fundingAction(sql,u,b);
 if(action==="lobby"){
   if(id)await sql`insert into arena_people(id,seen,game) values(${id},now(),${[0,1,2,3,4,5].includes(b.game)?b.game:null})
     on conflict(id) do update set seen=now(),game=excluded.game`;
   const [counts,opt]=await Promise.all([
    sql`select game,count(*)::int as n from arena_people where seen>now()-interval '55 seconds' and not restricted group by game`,
    sql`select key,value from arena_options where key not like 'media:%'`
   ]);
   const options=Object.fromEntries(opt.filter((r:any)=>publicKeys.includes(r.key)&&(!slots.includes(r.key)||readSponsor(r.value,slots.indexOf(r.key)<6)?.active)).map((r:any)=>[r.key,r.value]));
   if(Date.parse(options.starts)>Date.now()){delete options.notice;delete options.popup}
   const [credits]=id?await sql`select points from arena_funding_balances where member=${id}`:[];
   return {options,counts,authenticated:!!id,balance:u?.balance,fundingBalance:Number(credits?.points??0)};
 }
 requireOk(id,"FORBIDDEN");
 if(action==="inbox"||action==="inviteFriend")return inbox(sql,id,b);
 if(action==="report")return report(sql,id,b.yesterday===true);
 if(["opsChange","opsLog","opsMembers","opsWallet"].includes(action))return operations(sql,id,b);
 if(action==="partners"||action==="myPartner")return referrals(sql,id,b);
 if(action==="history"){
   const [matches,stats,sessions,issues,active,results]=await Promise.all([
    sql`select game,at,won,label,details,exists(select 1 from arena_funding_game_rounds r where r.turn=arena_scores.turn) funded from arena_scores where member=${id} order by at desc limit 30`,
    sql`select game,count(*)::int as games,count(*) filter(where won)::int as wins, coalesce(sum((details->'trial'->>'fee')::int) filter(where won and exists(select 1 from arena_funding_game_rounds f where f.turn=arena_scores.turn)),0)::text as burden from arena_scores where member=${id} group by game`,
    sql`select at from arena_events where actor=${id} and action='login' order by at desc limit 10`,
    sql`select id,at,body,answer,kind from arena_cases where member=${id} order by at desc limit 20`,
    sql`select count(*)::int as n from angel_auth_sessions where account_id=${id} and revoked_at is null and expires_at>now()`,
    sql`select game,label,count(*)::int as n from arena_scores where member=${id} group by game,label order by game,n desc`]);
   return {matches,stats,sessions,issues,results,active:active[0].n};
 }
 if(action==="rank"){
   const period=["week","month","quarter"].includes(b.period)?b.period:"month";
   const rows=await sql`select coalesce(p.alias,a.nickname) as name,p.portrait,count(*)::int as games,count(*) filter(where s.won)::int as wins
     from arena_scores s join angel_accounts a on a.id=s.member left join arena_people p on p.id=s.member
     where s.at>=date_trunc(${period},now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
      and not coalesce(p.restricted,false) and (${Number.isInteger(b.game)?b.game:-1}=-1 or s.game=${Number.isInteger(b.game)?b.game:-1})
     group by a.id,p.alias,p.portrait order by wins desc,games asc,a.nickname limit 50`;
   return {rows};
 }
 if(action==="profile"){
   const alias=text(b.alias,16);
   requireOk(/^[가-힣a-z0-9_]{2,16}$/i.test(alias)&&(!/admin|관리자|운영자/i.test(alias)||alias===u.login));
   requireOk(["♠","♦","♥","♣","🌙","🦊","🐯","🦋","👑","🐉"].includes(b.portrait));
   const [duplicate]=await sql`select id from angel_accounts where id<>${id} and (lower(nickname)=lower(${alias}) or web_login=lower(${alias})) limit 1`;
   requireOk(!duplicate,"TAKEN");
   const photo=typeof b.photo==="string"?b.photo:"";
   requireOk(!photo||photo.length<32000&&/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(photo));
   await sql`update arena_people set photo=${photo},alias=${alias},portrait=${b.portrait} where id=${id}`;
   return {ok:true};
 }
 if(action==="people"){
   const q=text(b.query,30);
   const rows=await sql`select a.id,coalesce(p.alias,a.nickname) as name,p.portrait,p.photo,
    l.kind as relation,rev.kind as incoming,coalesce(p.seen>now()-interval '55 seconds',false) as online,
    (select count(*)::int from arena_scores where member=a.id) as games,
    (select count(*)::int from arena_scores where member=a.id and won) as wins,
    case when l.kind='friend' and rev.kind='friend' then
     (select json_build_object('game',t.game,'id',t.id) from arena_web_tables t where t.touched>now()-interval '2 hours'
       and t.state->>'phase'='wait' and coalesce(t.state->>'secret','')='' and t.state->'players' @> jsonb_build_array(jsonb_build_object('id',a.id::text)) order by touched desc limit 1) end as room
    from angel_accounts a left join arena_people p on p.id=a.id
    left join arena_links l on l.a=${id} and l.b=a.id left join arena_links rev on rev.b=${id} and rev.a=a.id
    where a.id<>${id} and a.status='ACTIVE' and not coalesce(p.restricted,false) and coalesce(rev.kind,'')<>'block'
      and (l.kind is not null or rev.kind is not null or lower(coalesce(p.alias,a.nickname))=lower(${q}) or a.web_login=lower(${q}))
    order by name limit 100`;
   return {rows};
 }
 if(action==="link"){
   const other=b.other;
   requireOk(uuid(other)&&id!==other&&["friend","block","remove"].includes(b.kind));
   await sql.begin(async(tx:any)=>{
     await tx`select id from angel_accounts where id in (${id},${other}) order by id for update`;
     if(b.kind==="remove"||b.kind==="block")await tx`delete from arena_links where (a=${id} and b=${other}) or (a=${other} and b=${id} and kind='friend')`;
     if(b.kind!=="remove"){
       if(b.kind==="friend"){const [own]=await tx`select a from arena_links where a=${id} and b=${other} and kind='block'`;requireOk(!own,"FORBIDDEN")}
       const [blocked]=await tx`select a from arena_links where a=${other} and b=${id} and kind='block'`;
       requireOk(!blocked);
       await tx`insert into arena_links(a,b,kind) values(${id},${other},${b.kind}) on conflict(a,b) do update set kind=excluded.kind`;
     }
   });
   return {ok:true};
 }
 if(action==="ticket"){
   const body=text(b.body,500);requireOk(body&&["문의","신고","호출"].includes(b.kind));
   return sql.begin(async(tx:any)=>{
     await tx`select id from angel_accounts where id=${id} for update`;
     const [recent]=await tx`select id from arena_cases where member=${id} and at>clock_timestamp()-interval '10 seconds' limit 1`;
     requireOk(!recent,"RATE");
     const [ticket]=await tx`insert into arena_cases(member,kind,subject,body,at) values(${id},${b.kind},${uuid(b.other)?b.other:null},${body},clock_timestamp()) returning id`;
     return {ok:true,id:ticket.id};
   });
 }
 if(action==="say"){
   const body=text(b.body,100).replace(/시발|씨발|병신|개새끼|ㅅㅂ|ㅂㅅ/gi,"••");
   requireOk(body&&uuid(b.id));
   return sql.begin(async(tx:any)=>{
     const [ok]=await tx`select id from arena_people where id=${id} and not quiet and not restricted for update`;
     requireOk(ok,"FORBIDDEN");
     const [table]=await tx`select id from arena_web_tables where id=${b.id} and game=${b.game} and state->'players' @> ${JSON.stringify([{id}])}::text::jsonb and not (state->'players' @> ${JSON.stringify([{id,left:true}])}::text::jsonb)`;
     requireOk(table);
     const [recent]=await tx`select id from arena_messages where actor=${id} and at>now()-interval '1 second' limit 1`;
     requireOk(!recent,"RATE");
     await tx`insert into arena_messages(room,actor,body) values(${b.id},${id},${body})`;
     return {ok:true};
   });
 }
 if(action==="scheduleNotice"){
   const notice=text(b.notice,500),starts=text(b.starts,40);
   requireOk(!starts||Number.isFinite(Date.parse(starts)));
   return sql.begin(async(tx:any)=>{
     const [owner]=await tx`select role,scope from arena_operators where account_id=${id} for share`;
     requireOk(owner?.role==="owner","FORBIDDEN");
     await tx`select pg_advisory_xact_lock(9182711)`;
     await tx`insert into arena_options(key,value) values('notice',${notice}),('starts',${starts}) on conflict(key) do update set value=excluded.value`;
     await tx`insert into arena_events(actor,action,detail) values(${id},'notice',${JSON.stringify({notice,starts})})`;
     return {ok:true}
   })
 }
 if(action==="signals"){
   const [op]=await sql`select role,scope from arena_operators where account_id=${id}`;
   requireOk(op,"FORBIDDEN");
   const [pending]=await sql`select count(*)::int as calls, (select count(*)::int from arena_events where action='login_alert' and at>now()-interval '10 minutes') as suspicious from arena_cases where answer is null`;
   return {clock:Date.now()-((globalThis as any).__roomFailure||0)<60000,calls:pending.calls,suspicious:pending.suspicious,errors:(globalThis as any).__arenaErrors??0};
 }
 if(action==="staff"||action==="manage"){
   const [op]=await sql`select role,scope from arena_operators where account_id=${id}`;
   requireOk(op,"FORBIDDEN");
   if(action==="staff"){
     const search=text(b.query,40),term="%"+text(b.audit,60)+"%",filter="%"+text(b.ticket,60)+"%";
     const [members,tickets,logs,options,history,trials,counts]=await Promise.all([
      sql`select a.id,a.nickname,a.web_login,p.alias,p.last_login,p.quiet,p.restricted,o.role,p.seen>now()-interval '55 seconds' as online from angel_accounts a
       left join arena_people p on p.id=a.id left join arena_operators o on o.account_id=a.id
       where concat_ws(' ',case when ${op.role==='owner'} then a.web_login end,a.nickname,p.alias) ilike ${('%'+search+'%')} order by p.last_login desc nulls last limit 60`,
      sql`select c.*,a.nickname,target.nickname as target_login from arena_cases c join angel_accounts a on a.id=c.member left join angel_accounts target on target.id=c.subject where concat_ws(' ',c.id::text,c.kind,c.body,c.answer,a.nickname,target.nickname) ilike ${filter} order by (c.answer is null) desc,c.at desc limit 60`,
      sql`select e.at,e.action,e.detail,a.nickname from arena_events e left join angel_accounts a on a.id=e.actor where e.action<>'login' and (${op.role==='owner'} or e.actor=${id}) and (e.action<>'wallet' or ${op.role==='owner'}) and concat_ws(' ',e.action,e.detail,a.nickname) ilike ${term} order by e.id desc limit 60`,
      sql`select key,value from arena_options where key not like 'media:%'`,
      op.role==="owner"?sql`select distinct on(at,turn) at,turn,game,details from arena_scores order by at desc,turn limit 30`:[],
      op.role==="owner"?sql`with rounds as (
       select turn,game,settled_at as at,'2'::text as model,pot,fee from arena_funding_game_rounds)
       select game,model,count(*)::int as n,count(*) filter(where fee=0)::int as free,
       sum(pot)::text as pot,sum(fee)::text as fee,
       coalesce(sum(fee) filter(where at>=date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),0)::text as today
       from rounds group by game,model`:[],
      sql`select (select count(*) from arena_people where seen>now()-interval '55 seconds') as online,(select count(*) from arena_web_tables where state->>'phase'='play' and touched>now()-interval '2 hours') as active,(select count(*) from arena_events where action='signup' and at>now()-interval '24 hours') as joined`]);
     const [summary]=op.role==="owner"?await sql`select count(*) filter(where frozen)::int as frozen,
       count(*) filter(where reserved>0)::int as held,coalesce(sum(points),0)::text as balance,
       coalesce(sum(reserved),0)::text as reserved,coalesce(sum(points-reserved) filter(where frozen),0)::text as blocked,
       (select count(*) from arena_funding_deposit_requests where status='pending') as deposits,
       (select count(*) from arena_cases where answer is null) as open,
       (select count(*) from arena_funding_game_rounds where settled_at>=date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as rounds,
       (select coalesce(sum(delta),0) from arena_wallet_actions where at>=date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as changed
       from arena_funding_balances`:[];
     return {summary,scope:op.scope,errors:(globalThis as any).__arenaErrors??0,members:op.role==="owner"?members:members.map(({web_login,last_login,...safe}:any)=>safe).filter(()=>["all","rooms"].includes(op.scope)),tickets:op.role==="owner"||["all","support"].includes(op.scope)?tickets:[],logs,history,trials,counts:counts[0],role:op.role,options:Object.fromEntries(options.map((r:any)=>[r.key,r.value]))};
   }
   const key=b.key,other=b.other;
   let value=text(b.value,500);
   const imageKey=typeof key==="string"&&/^(?:logo|dealer[0-5])$/.test(key);
   let media="",src="";
   if(b.image!==undefined){
     requireOk(op.role==="owner"&&u.verifiedStaff&&(imageKey||slots.includes(key)),"FORBIDDEN");
     requireOk(typeof b.image==="string"&&b.image.length<=700000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.image));
     media=b.image.slice(23);
     const buf=Buffer.from(media,"base64");
     requireOk(buf.length>=30&&buf.toString("ascii",0,4)==="RIFF"&&buf.readUInt32LE(4)===buf.length-8&&buf.toString("ascii",8,12)==="WEBP");
     const format=buf.toString("ascii",12,16);
     let w=0,h=0;
     if(format==="VP8 "&&buf.readUIntLE(23,3)===0x2a019d){w=buf.readUInt16LE(26)&16383;h=buf.readUInt16LE(28)&16383}
     if(format==="VP8L"&&buf[20]===47){const bits=buf.readUInt32LE(21);w=(bits&16383)+1;h=((bits>>>14)&16383)+1}
     if(format==="VP8X"&&!(buf.readUInt8(20)&2)){w=1+buf.readUIntLE(24,3);h=1+buf.readUIntLE(27,3)}
     requireOk(w>0&&h>0&&w<=1600&&h<=1600);
     src="/api/public/arena?asset="+key+"-"+crypto.randomUUID().replaceAll("-","");
     if(imageKey)value=src;
   }
   if(slots.includes(key)&&b.value!==""){
     const parsed=readSponsor(b.value,slots.indexOf(key)<6,!!src);
     requireOk(parsed);if(src){parsed.banner=src;parsed.logo=""}value=JSON.stringify(parsed)
   }
   if(!["reply","quiet","close"].includes(key))requireOk(op.role==="owner","FORBIDDEN");
   await sql.begin(async(tx:any)=>{
     const [current]=await tx`select role,scope from arena_operators where account_id=${id} for share`;
     requireOk(current&&current.role===op.role,"FORBIDDEN");
     if(current.role!=="owner")requireOk(current.scope==="all"||current.scope==="rooms"&&["close","quiet"].includes(key)||current.scope==="support"&&key==="reply","FORBIDDEN");
     let before="";
     if(publicKeys.includes(key)){
       await tx`select pg_advisory_xact_lock(9182711)`;
       const [previous]=await tx`select value from arena_options where key=${key}`;
       before=previous?.value??"(미설정)";
       if(key.startsWith("pause")||key==="popup"||key==="emergency")requireOk(["0","1"].includes(value));
       if(key==="starts"&&value)requireOk(Number.isFinite(Date.parse(value)));
       if(imageKey||slots.includes(key)){
         const previousSrc=imageKey?previous?.value:readSponsor(previous?.value,slots.indexOf(key)<6)?.banner;
         const nextSrc=imageKey?value:readSponsor(value,slots.indexOf(key)<6)?.banner;
         requireOk(!nextSrc||nextSrc===src||nextSrc===previousSrc);
         if(media){
           requireOk(nextSrc===src);
           await tx`insert into arena_options(key,value) values(${"media:"+src.split("=")[1]},${media})`;
         }
         if(previousSrc?.startsWith("/api/public/arena?asset="+key+"-")&&previousSrc!==nextSrc){
           await tx`delete from arena_options where key=${"media:"+previousSrc.split("=")[1]}`;
         }
       }
       await tx`insert into arena_options(key,value) values(${key},${value}) on conflict(key) do update set value=excluded.value`;
     }else{
       requireOk(uuid(other)&&other!==id);
       if(key==="close"){
         const [r]=await tx`delete from arena_web_tables where id=${other} and state->>'phase'<>'play' returning id`;
         requireOk(r);
       }else if(key==="reply"){
         requireOk(value);
         const [r]=await tx`update arena_cases set answered_at=clock_timestamp(),answered_by=${id},answer=${value} where id=${other} and answer is null returning id`;
         requireOk(r);
       }else{
         requireOk(["quiet","restricted","moderator"].includes(key)&&["0","1"].includes(value)||key==="scope"&&["all","rooms","support","content"].includes(value));
         const [member]=await tx`select id from angel_accounts where id=${other} and status='ACTIVE' for update`;
         requireOk(member);
         const [o]=await tx`select role,scope from arena_operators where account_id=${other}`;
         requireOk(!o||o.role==="moderator"&&op.role==="owner","FORBIDDEN");
         if(key==="scope"){
           requireOk(o?.role==="moderator");before=o.scope;
           await tx`update arena_operators set scope=${value} where account_id=${other}`;
         }else if(key==="moderator"){
           await tx`update angel_auth_sessions set revoked_at=now() where account_id=${other} and revoked_at is null`;
           before=o?"1":"0";
           if(value==="1")await tx`insert into arena_operators(account_id,role,scope) values(${other},'moderator','support') on conflict do nothing`;
           else await tx`delete from arena_operators where account_id=${other} and role='moderator'`;
         }else{
           await tx`insert into arena_people(id) values(${other}) on conflict do nothing`;
           const [flags]=await tx`select quiet,restricted from arena_people where id=${other} for update`;
           before=flags[key]?"1":"0";
           if(key==="quiet")await tx`update arena_people set quiet=${value==="1"} where id=${other}`;
           else {
             await tx`update arena_people set restricted=${value==="1"} where id=${other}`;
             if(value==="1")await tx`update angel_auth_sessions set revoked_at=now() where account_id=${other} and revoked_at is null`;
           }
         }
       }
     }
     await tx`insert into arena_events(actor,action,detail) values(${id},${key},${(publicKeys.includes(key)?"":String(other??"")+" ")+(key==="reply"?"답변 완료":key==="close"?"방 종료":JSON.stringify({from:before,to:value}))})`;
   });
   return {ok:true};
 }
 return null;
}


