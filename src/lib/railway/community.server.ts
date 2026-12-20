import {randomUUID} from "node:crypto";
export async function migrateCommunity(db:any){
 await db.begin(async(t:any)=>{
  await t`create table if not exists arena_topics(
   id uuid primary key,kind text not null check(kind in ('events','board')),author uuid references angel_accounts(id),
   title text not null,body text not null,category text not null,created timestamptz not null default now(),
   starts timestamptz not null default now(),ends timestamptz,deleted boolean not null default false,revision integer not null default 1)`;
  await t`create index if not exists arena_topics_feed on arena_topics(kind,created desc) where not deleted`;
  await t`create table if not exists arena_replies(id uuid primary key,topic uuid not null references arena_topics(id),
   author uuid not null references angel_accounts(id),body text not null,created timestamptz not null default now(),deleted boolean not null default false)`;
  await t`create index if not exists arena_reply_list on arena_replies(topic,created) where not deleted`;
  await t`create table if not exists arena_votes(topic uuid references arena_topics(id),member uuid references angel_accounts(id),choice int not null check(choice between 0 and 2),primary key(topic,member))`;
  await t`alter table arena_topics add column if not exists cancelled_at timestamptz, add column if not exists goal int not null default 0, add column if not exists seq int not null default 100`;
  await t`create index if not exists arena_scores_progress on arena_scores(member,at)`;
  await t`insert into arena_topics(id,kind,title,body,category,goal,seq,starts) select ('ba042d43-ea29-4081-a010-02d15085de'||n)::uuid,'events',title,body,category,goal,seq,date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
  from (values
  ('d1','오늘의 첫 대전','함께하기에서 한 판을 끝내면 첫 단계가 완료돼요.','일일 달성',1,1),
  ('d2','오늘 세 판 도전','세 게임 중 원하는 종목으로 오늘 총 3판을 완료하세요. 첫 단계 기록도 포함됩니다.','일일 달성',3,2),
  ('d3','하루 다섯 판 완주','오늘 함께하기에서 총 5판을 마치면 마지막 일일 목표를 달성해요.','일일 달성',5,3),
  ('d4','토너먼트 참가 자격','이벤트 시작 이후 함께하기에서 총 10판을 완료하면 참가 자격을 달성해요. 자격 달성은 대회 참가 신청과 별개입니다. 대회 일정과 접수는 추후 안내됩니다.','토너먼트',10,4)
  ) as v(n,title,body,category,goal,seq) on conflict(id) do nothing`;
  await t`insert into arena_topics(id,kind,title,body,category) values
   ('ba042d43-ea29-4081-a010-02d15085dec1','events','가장 좋아하는 게임은?','섯다, 도리짓고땡, 바둑이 중 가장 즐겨 하는 게임을 골라 주세요. 한 계정당 한 표가 반영되며 진행 중에는 선택을 바꿀 수 있어요.','투표'),
   ('ba042d43-ea29-4081-a010-02d15085dec2','events','나만의 한 수를 들려주세요','처음 게임을 시작하는 친구에게 알려 주고 싶은 팁이 있나요? 게임 이름과 함께 댓글로 남겨 주세요.','댓글'),
   ('ba042d43-ea29-4081-a010-02d15085dec3','board','자유게시판 이용 안내','일상 이야기, 게임 공략, 광고, 구인 글을 한곳에 자유롭게 올려 주세요. 글과 댓글은 비회원도 볼 수 있어요. 개인정보, 비밀번호, 반복 도배나 욕설은 올리지 말아 주세요. 문제가 있는 글은 신고 버튼으로 알려 주세요.','공지')
   on conflict(id) do nothing`;
  await t`update arena_topics set deleted=true where id in ('ba042d43-ea29-4081-a010-02d15085dec1','ba042d43-ea29-4081-a010-02d15085dec2') and revision=1 and not deleted and not exists(select 1 from arena_replies where topic=arena_topics.id) and not exists(select 1 from arena_votes where topic=arena_topics.id)`;
  await t`update arena_topics set body='일상 이야기, 게임 공략, 광고, 구인 글을 한곳에 자유롭게 올려 주세요. 글과 댓글은 비회원도 볼 수 있어요. 개인정보, 비밀번호, 반복 도배나 욕설은 올리지 말아 주세요. 문제가 있는 글은 신고 버튼으로 알려 주세요.' where id='ba042d43-ea29-4081-a010-02d15085dec3' and revision=1 and body like '%광고나 욕설%'`;
 })
}
function check(ok:any,why="STALE"){if(!ok)throw Error(why)}
const clean=(x:any,n:number)=>{check(typeof x==="string"&&x.trim()&&x.length<=n);return x.trim()};
const uuid=(x:any)=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
export async function community(sql:any,u:any,b:any){
 const uid=u?.id??null,kind=b.kind,op=b.op;
 check(kind==="events"||kind==="board");
 const [actor]=uid?await sql`select o.role,o.scope,p.quiet,p.restricted from angel_accounts a left join arena_operators o on a.id=o.account_id left join arena_people p on p.id=a.id where a.id=${uid} and a.status='ACTIVE'`:[];
 const staff=!!u?.verifiedStaff&&(actor?.role==="owner"||actor?.role==="moderator"&&["all","content"].includes(actor.scope));
 if(b.action==="communityRead"){
  check(!b.id||uuid(b.id));
  const offset=Number.isSafeInteger(b.offset)&&b.offset>=0&&b.offset<=100000?b.offset:0;
  const query=typeof b.query==="string"?b.query.trim().slice(0,60):"";
  const cat=typeof b.filter==="string"?b.filter.slice(0,10):"";
  const manage=staff&&b.admin===true&&kind==="events";
  const rows=await sql`select t.id,t.category,t.title,t.created,t.starts,t.ends,t.revision,t.seq,t.goal,
   case when t.goal>0 and t.starts<=now() then (select count(distinct s.turn)::int from arena_scores s where s.member=${uid}
     and s.at>=t.starts and s.at<=now() and (t.ends is null or s.at<t.ends)
     and (t.category<>'일일 달성' or s.at>=date_trunc('day',least(now(),coalesce(t.ends-interval '1 microsecond',now())) at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'))
   else 0 end as completed,
   case when t.cancelled_at is not null then '취소' when t.starts>now() then '예정' when t.ends<=now() then '종료' else '진행 중' end as status,
   case when t.author is null or t.category='공지' or t.kind='events' then '엔젤아레나' else coalesce(nullif(p.alias,a.web_login),'회원 '||left(md5(t.author::text),6)) end as name,
   coalesce(t.author=${uid},false) as mine,case when ${!!b.id||manage} then t.body else left(t.body,100) end as body,
   (select count(*)::int from arena_replies where topic=t.id and not deleted) as replies,
   (select count(*)::int from arena_votes where topic=t.id) as votes
   from arena_topics t left join arena_people p on p.id=t.author left join angel_accounts a on a.id=t.author
   where not t.deleted and (t.cancelled_at is null or ${manage}) and t.kind=${kind} and (${b.id||null}::uuid is null or t.id=${b.id||null})
   and (${!!b.id} or ((${cat}='' or (case when t.kind='board' then t.category when t.cancelled_at is not null then '취소' when t.starts>now() then '예정' when t.ends<=now() then '종료' else '진행 중' end)=${cat})
   and position(lower(${query}) in lower(t.title||' '||t.body))>0))
   order by (t.category='공지') desc,case when t.cancelled_at is not null then 3 when t.kind='events' and t.ends<=now() then 2 when t.starts>now() then 1 else 0 end,t.seq,t.created desc,t.id limit 11 offset ${b.id?0:offset}`;
  const response:any={rows:rows.slice(0,10),more:rows.length>10,staff:staff&&b.admin===true};
  if(b.id&&rows.length){
   const comments=await sql`select r.id,r.body,r.created,r.author=${uid} as mine,coalesce(nullif(p.alias,a.web_login),'회원 '||left(md5(r.author::text),6)) as name from arena_replies r left join arena_people p on p.id=r.author join angel_accounts a on a.id=r.author where r.topic=${b.id} and not r.deleted order by r.created desc,r.id limit 31 offset ${offset}`;
   response.comments=comments.slice(0,30);response.more=comments.length>30;
   if(manage&&rows[0].category==="토너먼트"){
    response.qualified=await sql`select a.web_login as login,count(distinct s.turn)::int as games from arena_scores s join angel_accounts a on a.id=s.member join arena_topics t on t.id=${b.id} where s.at>=t.starts and s.at<=now() and (t.ends is null or s.at<t.ends) group by a.id,a.web_login,t.goal having count(distinct s.turn)>=t.goal order by games desc,a.id`;
   }
   if(rows[0].category==="투표")response.poll=await sql`select choice,count(*)::int as n,bool_or(member=${uid}) as mine from arena_votes where topic=${b.id} group by choice`;
  }
  return response;
 }
 check(uid&&actor&&!actor.restricted,"FORBIDDEN");
 return sql.begin(async(t:any)=>{
  const [me]=await t`select id from angel_accounts where id=${uid} for update`;check(me,"FORBIDDEN");
  const create=op==="create";
  check(create||uuid(b.id));
  const id=create?randomUUID():b.id;
  const [row]=create?[]:await t`select *,starts<=now() and (ends is null or ends>now()) as live from arena_topics where id=${id} and kind=${kind} and not deleted for update`;
  check(create||row);
  const official=kind==="events"||row?.category==="공지";
  if(op==="cancel"||op==="restore"){
   check(kind==="events"&&staff,"FORBIDDEN");
   check(row.revision===b.revision&&Boolean(row.cancelled_at)===(op==="restore"));
   await t`update arena_topics set cancelled_at=case when ${op==="cancel"} then now() else null end,revision=revision+1 where id=${id}`;
  }else if(op==="remove"||op==="edit"||create){
   check(op!=="remove"||kind==="board");
   check(official||b.category==="공지"?staff:create||row.author===uid||op==="remove"&&staff,"FORBIDDEN");
   if(op==="remove")await t`update arena_topics set deleted=true where id=${id}`;
   else{
    check(!actor.quiet,"FORBIDDEN");
    const category=b.category,title=clean(b.title,70),body=clean(b.body,2400);
    check((kind==="events"?["일일 달성","누적 달성","토너먼트","댓글","투표"]:["자유","질문","공략","친구 찾기","공지"]).includes(category));
    const goal=["일일 달성","누적 달성","토너먼트"].includes(category)?b.goal:0;
    const seq=kind==="events"?b.seq??100:100;
    check(Number.isInteger(seq)&&seq>=1&&seq<=999&&Number.isInteger(goal)&&goal>=(["일일 달성","누적 달성","토너먼트"].includes(category)?1:0)&&goal<=10000);
    if(!create)check(row.revision===b.revision&&(!official||row.category===category));
    const start=kind==="events"&&b.starts?new Date(b.starts):new Date();
    const end=kind==="events"&&b.ends?new Date(b.ends):null;
    check(Number.isFinite(+start)&&(!end||end>start));
    if(create){
     if(!staff){const [recent]=await t`select id from arena_topics where author=${uid} and created>now()-interval '10 seconds'`;check(!recent,"RATE")}
     await t`insert into arena_topics(id,kind,author,category,title,body,starts,ends,goal,seq) values(${id},${kind},${uid},${category},${title},${body},${start},${end},${goal},${seq})`;
    }else await t`update arena_topics set goal=${goal},seq=${seq},title=${title},body=${body},category=${category},starts=${start},ends=${end},revision=revision+1 where id=${id}`;
   }
  }else if(op==="reply"||op==="vote"){
   check(!actor.quiet,"FORBIDDEN");check(kind==="board"||row.live&&!row.cancelled_at);
   if(op==="reply"){
    const [recent]=await t`select id from arena_replies where author=${uid} and created>now()-interval '3 seconds'`;check(!recent,"RATE");
    await t`insert into arena_replies(id,topic,author,body) values(${randomUUID()},${id},${uid},${clean(b.body,500)})`;
   }else{
    check(row.category==="투표"&&[0,1,2].includes(b.choice));
    await t`insert into arena_votes(topic,member,choice) values(${id},${uid},${b.choice}) on conflict(topic,member) do update set choice=excluded.choice`;
   }
  }else if(op==="removeReply"){
   check(uuid(b.reply));
   const [r]=await t`update arena_replies set deleted=true where topic=${id} and id=${b.reply} and not deleted and (author=${uid} or ${staff}) returning id`;check(r,"FORBIDDEN");
  }else throw Error("STALE");
  if(staff)await t`insert into arena_events(actor,action,detail) values(${uid},'community',${kind+" "+op+" "+id})`;
  return {id}
 });
}

