import {cardName} from "@/lib/game/flower";
import {useEffect,useState} from "react";
import {SUTDA2_TABLE,evaluateSutda2} from "@/lib/game/sutda2Rules";
import {doriBestMake,doriMonthOf} from "@/lib/game/dori/doriRules";
import {low,rank,suit} from "@/lib/game/arenaLow";
import {Face} from "./Face";

let profile="guest";
export function bindProfile(id:string){profile=id||"guest";document.documentElement.classList.toggle("arena-lite",pref("aaSound-lite")==="off")}
function pref(k:string){try{return localStorage.getItem(k+":"+profile)??localStorage.getItem(k)}catch{return null}}
function savePref(k:string,v:string){try{localStorage.setItem(k+":"+profile,v)}catch{}}
let context:AudioContext|undefined;
export function sound(kind="tap"){
 try{
   if(pref("aaSound")!=="yes"||pref("aaSound-"+kind)==="off")return;
   const ctx=context??=new AudioContext();
   if(ctx.state==="suspended")void ctx.resume().catch(()=>{});
   const len=kind==="win"?.48:kind==="deal"?.19:.055;
   const buf=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*len),ctx.sampleRate);
   const out=buf.getChannelData(0);
   for(let i=0;i<out.length;i++){
     const time=i/ctx.sampleRate;
     const envelope=kind==="win"?Math.pow(Math.sin(time/len*Math.PI),2):
       Math.exp(-(time%(kind==="deal"?.063:len))*70);
     out[i]=(Math.random()*2-1)*envelope*.24;
   }
   const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
   src.buffer=buf;filter.type="bandpass";filter.frequency.value=kind==="tap"?550:kind==="deal"?2700:4900;
   src.connect(filter).connect(ctx.destination);src.start();
 }catch{}
}
export function Tools({game,userId}:{game:number;userId?:string}){
 useEffect(()=>{if(userId)bindProfile(userId)},[userId]);
 const [on,set]=useState(false),[rules,toggle]=useState(false);
 const [full,wide]=useState(false),[settings,open]=useState(false);
 const [choice,change]=useState<Record<string,boolean>>({});
 useEffect(()=>{change(Object.fromEntries(["tap","deal","win","lite"].map(k=>[k,pref("aaSound-"+k)!=="off"])))},[]);
 useEffect(()=>{set(pref("aaSound")==="yes");const sync=()=>wide(!!document.fullscreenElement);
   document.addEventListener("fullscreenchange",sync);return()=>document.removeEventListener("fullscreenchange",sync)},[]);
 return <><div className="at-tools">
  {game<3&&<button onClick={()=>toggle(!rules)} aria-expanded={rules}>족보 · 규칙</button>}
  <button aria-pressed={on} onClick={()=>{savePref("aaSound",on?"no":"yes");set(!on);if(!on)sound("deal")}}>효과음 {on?"켜짐":"꺼짐"}</button>
  <button aria-expanded={settings} onClick={()=>open(!settings)}>소리·화면</button>
  <button onClick={async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.fullscreenEnabled)await document.documentElement.requestFullscreen();else wide(!full)}catch{wide(!full)}}}>{full?"축소":"전체화면"}</button>
 </div>
 {settings&&<section className="aa-box aa-rules"><div className="at-combos">{[["tap","버튼"],["deal","패 분배"],["win","승리"],["lite","애니메이션"]].map(([k,label])=><button key={k} aria-pressed={choice[k]} onClick={()=>{
 const next=!choice[k];savePref("aaSound-"+k,next?"on":"off");change({...choice,[k]:next});
 if(k==="lite")document.documentElement.classList.toggle("arena-lite",!next);
 else if(next){savePref("aaSound","yes");set(true);sound(k)}
 }}>{label} {choice[k]?"켜짐":"꺼짐"}</button>)}</div><p>전체 효과음을 끄면 개별 소리도 재생되지 않아요.</p></section>}
 {full&&<style>{".aa header,.aa footer{display:none}.aa-inner{padding-top:10px}"}</style>}
 {rules&&<section className="aa-box aa-rules">
 {game===2?<><b>로우 바둑이</b><p>숫자와 무늬가 겹치지 않는 카드를 최대한 많이 모으세요. 메이드 4장, 베이스 3장, 두 장, 한 장 순입니다. 장수가 같으면 가장 높은 카드부터 차례로 비교해 낮은 쪽이 이겨요. A는 1입니다.</p><p>세 차례 원하는 만큼 교환하거나 그대로 유지하세요.</p></>:<>
 <b>{game===1?"다섯 장 중 세 장의 합을 10, 20, 30으로 맞추고 남은 두 장으로 승부합니다. 짓기 불가는 황입니다. 같은 족보면 짓기 합이 큰 쪽이 유리합니다.":"두 장으로 승부합니다. 세 장 섯다는 승부패를 직접 선택하세요."}</b>
 <p>광땡은 두 장 모두 광일 때만 인정됩니다. 특수패는 상대 족보에 따라 순위가 달라집니다.</p>
 <div className="at-ranks">{SUTDA2_TABLE.map(r=><span key={r.code}>{r.name} · {r.cards.join(" + ")}</span>)}</div></>}
 {game===2?<p>대전에서 20초가 지나면 교환 없이 넘어가요.</p>:<>
 <p>{game===1?"세 장으로 1차 베팅 → 네 번째 패로 2차 베팅 → 다섯 번째 패로 짓기 → 최종 베팅. 같은 족보는 30, 20, 10짓기 순으로 비교합니다.":"2장 섯다는 첫 패로 1차 베팅 후 두 번째 패를 쪼고 최종 베팅합니다. 3장 섯다는 두 장 중 한 장을 모두 동시에 공개한 뒤 1차 베팅, 세 번째 패, 최종 베팅, 승부패 선택 순서입니다."}</p>
 <p>암행어사(4·7 지정패)는 13·18광땡을, 땡잡이(3광·7 지정패)는 1~9땡을 잡습니다. 일반 끗은 두 달의 합에서 일의 자리로 비교해요. 갑오(9끗)가 가장 높고 망통(0끗)이 가장 낮아요.</p>
 <p>구사는 상대 최고 패가 알리 이하, 멍텅구리구사는 9땡 이하면 재경기예요. 3장 섯다에서 구사가 나오면 5초 안내 후 2장으로 재경기합니다. 동점도 팟을 이월하며 다이한 자리는 제외해요.</p>
 <p>베팅은 20초 안에 선택하세요. 시간이 지나면 체크가 가능할 때 체크, 그 외에는 다이로 처리합니다. {game===1?"짓기는 20초 후 자동 선택됩니다.":"공개패와 승부패는 15초 후 자동 선택하고 쪼기는 8초 후 열립니다."}</p></>}
 <button className="aa-go" onClick={()=>toggle(false)}>닫기</button></section>}
 </>
}

export function Hint({game,cards,picked,pick,sort}:{game:number;cards:string[];picked:string[];pick:(ids:string[])=>void;sort:()=>void}){
 if(!cards.length)return null;
 if(game===0)return <p className="at-hint">{picked.length===2?evaluateSutda2(picked).name:"승부패 "+picked.length+" / 2"}</p>;
 if(game===2)return <div className="at-tools"><span>{low(cards).label}</span><button onClick={sort}>숫자순 정렬</button></div>;
 const {combos}=doriBestMake(cards);
 if(!combos.length)return <p>황 · 남길 수 있는 조합이 없어요.</p>;
 const selected=combos.find(c=>c.selected.every(id=>picked.includes(id)));
 return <div className="at-combos"><button onClick={()=>pick(combos[0]!.selected)}>자동 짓기</button>
 {combos.map((c,i)=><button key={i} aria-pressed={c===selected} onClick={()=>pick(c.selected)}>{c.selected.map(doriMonthOf).join("+")} · {c.hand.label}</button>)}
 {selected&&<p>짓기 {selected.makeTotal} · 승부패 {selected.remaining.map(doriMonthOf).join(", ")}월</p>}</div>
}
export function ordered(cards:string[],sort:boolean){
 return sort?[...cards].sort((a,b)=>rank(a)-rank(b)||suit(a)-suit(b)):cards;
}
export function Replay({players,log=[],flower}:{players:any[];flower?:number[][];log?:string[]}){
 const [cursor,seek]=useState(log.length),[running,run]=useState(false);
 useEffect(()=>{if(!running)return;if(cursor>=log.length){run(false);return}const timer=setTimeout(()=>seek(cursor+1),1300);return()=>clearTimeout(timer)},[cursor,running,log.length]);
 return <div className="at-replay">{!!log.length&&<section className="aa-timeline">
 <div><button onClick={()=>{if(cursor===log.length)seek(0);run(!running)}}>{running?"일시정지":cursor===log.length?"처음부터 재생":"이어보기"}</button><span>{cursor} / {log.length}</span><button onClick={()=>{run(false);seek(log.length)}}>결과 보기</button></div>
 <input type="range" aria-label="경기 진행 순서" min="0" max={log.length} value={cursor} onChange={e=>{run(false);seek(+e.target.value)}}/>
 <strong key={cursor}>{cursor?log[cursor-1]:"대전 시작"}</strong></section>}
 {cursor===log.length&&players.map((p,i)=><div key={i}><b>{p.name} · {p.won?"승리 · ":""}{p.label}</b>{flower?.[i]&&<p>{flower[i]!.map(cardName).join(" · ")}</p>}
   <div className="aa-hand">{p.hand.map((id:string)=><div key={id} className={(p.chosen??p.selected)?.includes(id)?"at-chosen":""}><Face id={id}/></div>)}</div>
   {!!p.draws?.length&&<p>교환 {p.draws.join(" → ")}장</p>}</div>)}
 {log.length>0&&<details><summary>진행 순서</summary>{log.map((x,i)=><p key={i}>{x}</p>)}</details>}</div>
}
export function useLive(game:number,refresh:()=>void){
 const [live,set]=useState(false);
 useEffect(()=>{
   let closed=false,ws:WebSocket|undefined,timeout=0,last=0,delay=1000;
   function retry(){
     if(closed||!navigator.onLine)return;
     clearTimeout(timeout);
     timeout=window.setTimeout(connect,delay+Math.random()*300);
     delay=Math.min(30000,delay*2);
   }
   function connect(){
     if(closed||!navigator.onLine||ws&&ws.readyState<=1)return;
     clearTimeout(timeout);
     try{
       const socket=new WebSocket((location.protocol==="https:"?"wss://":"ws://")+location.host+"/arena-live");
       ws=socket;last=Date.now();
       socket.onmessage=e=>{
         if(closed||socket!==ws)return;
         last=Date.now();
         if(e.data==="hello"){socket.send(String(game));set(true);delay=1000;refresh()}
         if(e.data==="refresh"&&!document.hidden)refresh();
       };
       socket.onclose=()=>{if(!closed&&socket===ws){set(false);retry()}};
       socket.onerror=()=>socket.close();
     }catch{set(false);retry()}
   }
   function offline(){
     clearTimeout(timeout);const old=ws;ws=undefined;old?.close();set(false);
   }
   function resume(){
     if(document.hidden||!navigator.onLine)return;
     if(ws&&Date.now()-last>44000)offline();
     delay=1000;connect();
   }
   connect();
   window.addEventListener("online",resume);
   window.addEventListener("offline",offline);
   document.addEventListener("visibilitychange",resume);
   const timer=setInterval(()=>{
     if(ws&&Date.now()-last>44000){offline();connect()}
     else if(ws?.readyState===1)ws.send("ping");
   },18000);
   return ()=>{closed=true;clearTimeout(timeout);clearInterval(timer);ws?.close();
     window.removeEventListener("online",resume);window.removeEventListener("offline",offline);
     document.removeEventListener("visibilitychange",resume)};
 },[game]);
 return live;
}



