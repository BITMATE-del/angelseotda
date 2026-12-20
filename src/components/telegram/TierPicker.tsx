import {floors,pointTier} from "@/lib/game/pointTiers";
const fmt=(v:number)=>v.toLocaleString("ko-KR")+"P";
export function tierTitle(game:number,value:number){
 const s=pointTier(game,value);
 return s.name+" · "+value/10000+"만P 이상 · 기본 "+fmt(s.ante);
}
export function TierPicker({game,value,choose,available}:{game:number,value?:number,choose?:(n:number)=>void,available?:number}){
 const selected=value?pointTier(game,value):null;
 return <section style={{margin:"14px 0",textAlign:"left",lineHeight:1.55}}>
 <strong>포인트전 등급</strong> <small>· 1인 기본 판돈</small>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,135px),1fr))",gap:8,margin:"10px 0"}}>
 {floors.map((v,i)=>{
   const s=pointTier(game,v),active=value===v,short=available!=null&&available<v;
   const body=<><b style={{color:["#945431","#486488","#966500","#5744be"][i]}}>{s.name}</b>
    <strong style={{display:"block",fontSize:15}}>{v/10000}만P 이상</strong>
    <span>기본 {fmt(s.ante)}</span>
    {s.perPoint>0&&<small style={{display:"block"}}>1점당 {fmt(s.perPoint)}</small>}
    {short&&<small style={{display:"block",color:"#a84026"}}>잔액 부족</small>}</>;
   const style={borderRadius:14,border:active?"2px solid #00846d":"2px solid #e6ebef",background:active?"#e5faf4":"#f8fafc",padding:"12px 10px",color:"#182c3f",textAlign:"left" as const,fontSize:13,lineHeight:1.6,height:"auto",minWidth:0};
   return choose?<button key={v} type="button" aria-pressed={active} onClick={()=>choose(v)} style={style}>{body}</button>:<div key={v} style={style}>{body}</div>
 })}
 </div>
 {selected&&<div aria-live="polite"><b>한 판 최대 {fmt(selected.limit)} 예약</b>{available!=null&&available<selected.minimum&&<div>입장까지 {fmt(selected.minimum-available)} 부족</div>}</div>}
 <small>이용 가능 잔액 기준 · 단독 승리 시 팟 수수료 3.3% · 출금 및 환전 불가</small>
 </section>
}
