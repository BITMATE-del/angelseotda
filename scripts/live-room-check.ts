import {testWallet} from "./test-contact";
import postgres from 'postgres';
import {randomBytes} from 'node:crypto';
import {doriBestMake} from '../src/lib/game/dori/doriRules';
const host='angelseotda-preview-staging.up.railway.app',origin='https://'+host;
if(process.env.RAILWAY_ENVIRONMENT_NAME!=='staging'||process.env.RAILWAY_PUBLIC_DOMAIN!==host||process.env.BACKEND_MODE!=='railway_postgres_staging'||!process.env.DATABASE_URL)throw Error('stage guard');
const db=postgres(process.env.DATABASE_URL,{max:1,prepare:false});
const tag='qa'+randomBytes(7).toString('hex'),users=[],sockets=[];
const ensure=(v,m)=>{if(!v)throw Error(m)};
let game,id,phase='signup',calls=0;
async function api(u,action,params={},deny=false){
 const auth=action==='signup';
 const r=await fetch(origin+'/api/public/'+(auth?'railway-auth':'arena'),{method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),headers:{origin,'content-type':'application/json',...(auth?{}:{cookie:u.cookie})},body:JSON.stringify({game,id,action,...params})});
 calls++;
 const data=await r.json().catch(()=>({}));
 if(deny){ensure(r.status===409&&data.error==='STALE','overflow '+r.status);return}
 ensure(r.ok,action+' '+r.status+' '+(data.error||''));
 if(auth){u.cookie=r.headers.get('set-cookie')?.split(';')[0];u.id=data.account.id;ensure(u.cookie&&u.id,'auth')}
 return data;
}
function connect(u){
 u.count=0;
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket('wss://'+host+'/arena-live',{headers:{Origin:origin,Cookie:u.cookie}});
  sockets.push(ws);u.ws=ws;
  const timer=setTimeout(()=>reject(Error('timeout ws')),7000);
  ws.onerror=()=>reject(Error('socket'));
  ws.onmessage=e=>{if(e.data==='hello'){ws.send(String(game));clearTimeout(timer);resolve(true)}if(e.data==='refresh')u.count++};
 })
}
async function run(g,n,max){
 game=g;id=undefined;phase='socket '+g+' '+n;
 const group=users.slice(0,max),a=users[0],tail=group.slice(1);
 await Promise.all(group.map(connect));
 const password=randomBytes(10).toString('hex');
 phase='create';
 id=(await api(a,'create',{title:tag,privateRoom:true,password,n})).id;
 phase='seat';
 await api(a,'seat',{pos:max});
 await api(a,'seat',{pos:1});
 phase='join';
 await Promise.all(tail.map((u,i)=>api(u,'join',{password,pos:i+2})));
 await api(users[max],'join',{password},true);
 let frames=0,notifications=0;
 async function read(){
  const rooms=await Promise.all(group.map(async u=>(await api(u,'list')).rooms.find(x=>x.id===id)));
  const first=rooms[0],me=rooms.map(x=>x.players.find(p=>p.me));
  for(const [i,t] of rooms.entries()){
    ensure(t.mine&&t.max===max&&t.players.length===max&&me[i].id===group[i].id&&me[i].pos===i+1,'seat map');
    ensure(t.turn===first.turn&&t.phase===first.phase&&t.flow?.turnSeat===first.flow?.turnSeat&&t.step===first.step,'desync');
    if(t.phase==='play')ensure(t.players.every(p=>p.me?p.hand.length>0:!p.hand.length),'privacy');
    if(t.phase==='end')ensure(JSON.stringify(t.trial)===JSON.stringify(first.trial)&&t.players.filter(p=>p.won).map(p=>p.pos).join()===first.players.filter(p=>p.won).map(p=>p.pos).join(),'result');
  }
  if(first.phase==='play'){const cards=me.flatMap(p=>p.hand);ensure(cards.every(Boolean)&&new Set(cards).size===cards.length,'cards')}
  frames++;return {first,me};
 }
 async function notify(fn){
  const before=group.map(u=>u.count);await fn();
  const ok=()=>group.every((u,i)=>u.ws.readyState===1&&u.count>before[i]);
  for(let i=0;i<60&&!ok();i++)await Bun.sleep(30);
  ensure(ok(),'refresh '+group.map((u,i)=>u.count-before[i]).join());notifications++;
 }
 phase='ready';await read();
 await notify(()=>Promise.all(group.map(u=>api(u,'ready'))));
 const start=(await read()).first;
 phase='start';ensure(start.deadline,'no countdown');
 await notify(async()=>{
  for(let i=0;i<16;i++){
    await Bun.sleep(450);
    const t=(await api(a,'list')).rooms.find(x=>x.id===id);
    if(t?.phase==='play')return;
  }
  throw Error('no automatic start')
 });
 console.log('AUTO_START PASS',g,n,max);
 phase='reconnect';
 const returning=group[max-1];
 const old=returning.ws;
 old.close();
 await connect(returning);
 const restored=await read();
 ensure(restored.first.phase==='play'&&restored.me[max-1].hand.length>0,'restore');
 console.log('SOCKET_REJOIN PASS',g,n,max);
 phase='chat';
 const body='좋은 한 판 👏 '+n;
 await notify(()=>api(group[n-2],'say',{body}));
 const reports=await Promise.all([...group,users[max]].map(u=>api(u,'list')));
 ensure(reports.slice(0,max).every(r=>r.messages.some(m=>m.body===body)),'message not delivered');
 ensure(!reports[max].messages.some(m=>m.body===body),'message leaked');
 await api(users[max],'say',{body:'비참가자'},true);
 console.log('ROOM_CHAT PASS',g,n,max,'private and live');
 for(let i=0;i<100;i++){
  const {first:t,me}=await read(),turn=t.turn;
  if(t.phase==='end'){
   ensure(t.players.some(p=>p.won)&&t.trial.fee+t.trial.net===t.trial.pot,'trial');
   console.log('ROOM_QA PASS',g,n,max,'frames',frames,'pushCycles',notifications,'overflow blocked');break;
  }
  ensure(i<99,'loop');
  const f=t.flow;phase='play '+g+' '+(f?.stage??t.step);
  if(f?.stage==="gusa"){await Bun.sleep(1000);continue}
  if(f?.turnSeat)await notify(()=>api(group[f.turnSeat-1],'bet',{turn,move:'check'}));
  else await notify(()=>Promise.all(group.map((u,j)=>{
    const hand=me[j].hand;
    const pick=g===2?hand:g===1?doriBestMake(hand).combo?.selected??[]:hand.slice(0,f.stage==='open'?1:2);
    return api(u,'pick',{pick,turn});
  })));
 }
 phase='leave';await Promise.all(group.map(u=>api(u,'leave')));
 sockets.splice(0).forEach(ws=>ws.close());
}
try{
 for(let i=0;i<6;i++){
  const u={login:tag+i};users.push(u);
  const password=randomBytes(18).toString('hex');
  await api(u,'signup',{adult:true,terms:'web-20261219',login:u.login,password,confirm:password,wallet:testWallet(u.login),telegram:"qa"+u.login});
 }
 ensure(new Set(users.map(u=>u.id)).size===6,'sessions');
 console.log('ROOM_QA sessions',users.length);
 for(const [g,n,m] of [[0,2,5],[0,3,5],[1,5,4],[2,4,5]])await run(g,n,m);
 phase='unattended';game=0;id=undefined;
 const [host,b,c]=users;
 const password=randomBytes(10).toString('hex');
 id=(await api(host,'create',{privateRoom:true,title:tag,password,n:2})).id;
 await api(b,'join',{password,pos:2});await api(c,'join',{password,pos:3});
 const read=async u=>(await api(u,'list')).rooms.find(x=>x.id===id);
 await api(b,'ready');ensure(!(await read(b)).deadline,'single ready');
 await api(c,'ready');await api(c,'ready');
 ensure(!(await read(b)).deadline,'cancel countdown');
 await api(c,'ready');
 await Bun.sleep(5900);
 const room=await read(host);
 ensure(room.phase==='play'&&room.flow.turnSeat===2&&room.players[0].watching&&room.players.every(p=>!p.hand.length)&&room.flow.pot===2000,'spectator');
 await api(host,'bet',{turn:room.turn,move:'check'},true);
 await api(host,'leave');
 // No subscription, polling, or client timeout messages until the first turn expires.
 await Bun.sleep(Math.max(0,room.deadline-Date.now())+2500);
 const advanced=await read(c);
 ensure(advanced.phase==='play'&&advanced.flow.turnSeat===3&&advanced.players[0].last==='체크','timeout check');
 const raised=await api(c,'bet',{turn:advanced.turn,move:'ping'});
 await api(b,'leave');
 ensure((await read(c)).phase==='play','leave cancelled hand');
 await Bun.sleep(Math.max(0,raised.deadline-Date.now())+2500);
 const end=await read(c);
 ensure(end.phase==='end'&&end.players[1].won&&end.trial.pot===3000,'timeout fold');
 await api(c,'ready',{turn:end.turn});
 await Bun.sleep(11800);
 const again=await read(c);
 ensure(again.phase==='wait'&&again.players.length===1&&again.players[0].ready&&!again.deadline,'auto reset');
 const [score]=await db`select count(*)::int as n from arena_scores where turn=${end.turn} and member<>${host.id}`;
 ensure(score.n===2,'score count');
 await api(c,'leave');
 console.log('ROOM_QA AFK PASS countdown cancel, creator spectates, server check/fold, leave, reset');
 console.log('ROOM_QA COMPLETE',calls);
}catch(e){console.log('ROOM_QA FAIL',phase,String(e.message).slice(0,100));throw Error('ROOM_QA_FAILED')}
finally{
 sockets.forEach(ws=>ws.close());
 await Bun.sleep(400);
 try{
 await db.begin(async tx=>{
  for(const u of users){
   if(!u.id)continue;
   const [owned]=await tx`select id from angel_accounts where id=${u.id} and web_login=${u.login} and telegram_id is null for update`;
   ensure(owned,'ownership');
   await tx`delete from arena_web_tables where state->>'title'=${tag} and state->'players' @> ${JSON.stringify([{id:u.id}])}::text::jsonb`;
   await tx`delete from arena_messages where actor=${u.id}`;
   await tx`delete from arena_trial_splits where winner_id=${u.id} and partner is null`;
   await tx`delete from arena_scores where member=${u.id}`;
   await tx`delete from arena_events where actor=${u.id}`;
   await tx`delete from arena_people where id=${u.id}`;
   await tx`delete from angel_auth_sessions where account_id=${u.id}`;
   await tx`delete from angel_wallets where account_id=${u.id} and balance=0`;
   await tx`delete from angel_accounts where id=${u.id} and web_login=${u.login}`;
  }
 });
 console.log('ROOM_QA CLEAN',users.filter(u=>u.id).length)
 }catch(e){console.log('ROOM_QA CLEAN_FAIL',e.code,e.constraint_name);throw Error('CLEAN_FAIL')}finally{await db.end()}
}
