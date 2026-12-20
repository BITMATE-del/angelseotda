import {useEffect,useRef} from "react";

// Pixels are measured after layout so paths follow seat rotation and mobile reflow.
export function useTableMotion(room:any,pot:number){
 const root=useRef<HTMLDivElement>(null);
 const previous=useRef<any>(null);
 const token=[room.id,room.phase,room.turn,room.step,room.flow?.stage,room.flow?.rematch,room.flow?.turnSeat,pot,
   ...room.players.map((p:any)=>[p.pos,p.ready,p.done,p.last,p.count,p.folded,p.hand.length].join("/"))].join("|");
 useEffect(()=>{
  const node=root.current;
  if(!node)return;
  const old=previous.current;
  previous.current={room,pot};
  if(document.hidden||document.documentElement.classList.contains("arena-lite")||matchMedia("(prefers-reduced-motion: reduce)").matches||!node.animate){node.querySelector(".table-particles")?.replaceChildren();return}
  const surface=node.querySelector(".table-particles");
  const bank=node.querySelector(".pot-amount");
  if(!surface||!bank)return;
  const frame=node.getBoundingClientRect();
  const point=(e:Element)=>{const b=e.getBoundingClientRect();return [b.left+b.width/2-frame.left,b.top+b.height/2-frame.top] as const};
  const origin=point(bank);
  const fly=(source:readonly [number,number],target:readonly [number,number],type:string,delay:number,index=0)=>{
    const particle=document.createElement("i");
    particle.className="flight-"+type;
    surface.appendChild(particle);
    const [x,y]=source,[u,v]=target;
    const offset=(index%3-1)*7;
    const path=(a:number,b:number,angle:number,scale:number)=>"translate("+a+"px,"+b+"px) translate(-50%,-50%) rotate("+angle+"deg) scale("+scale+")";
    const anim=particle.animate([
      {transform:path(x,y,offset*4,.5),opacity:0},
      {transform:path((x+u)/2+offset,(y+v)/2-24,offset,1.12),opacity:1,offset:.48},
      {transform:path(u+offset,v,0,.7),opacity:0}
    ],{duration:type==="card"?360:490,delay,fill:"both",easing:"cubic-bezier(.2,.65,.3,1)"});
    anim.onfinish=anim.oncancel=()=>particle.remove();
  };
  const deal=room.phase==="play"&&(old?.room.phase!=="play"||old.room.flow?.rematch!==room.flow?.rematch);
  const exchange=room.phase==="play"&&room.n===4&&old?.room.step!==room.step;
  if(deal||room.phase!=="play")surface.replaceChildren();
  const compact=frame.width<600||navigator.hardwareConcurrency<=4;
  const nextSeat=room.flow?.turnSeat;
  if(nextSeat&&room.phase==="play"&&old?.room.flow?.turnSeat!==nextSeat){
    const bust=node.querySelector('[data-pos="'+nextSeat+'"] .bust');
    bust?.animate([{boxShadow:"0 0 0 0 #ffd278dd"},{boxShadow:"0 0 0 8px #ffd27800"}],{duration:540,iterations:2});
  }
  let order=0;
  for(const p of room.players){
    const chair=node.querySelector('[data-pos="'+p.pos+'"]');
    if(!chair||p.watching)continue;
    const dest=point(chair.querySelector(".bust")||chair);
    if(room.phase==="end"&&old?.room.phase==="play"){
      chair.querySelector(".bust")?.animate(p.won?[{filter:"brightness(1)"},{filter:"brightness(1.5) drop-shadow(0 0 16px #ffcf63)",transform:"translateY(-5px)"},{filter:"brightness(1)"}]:[{opacity:1},{opacity:.48,filter:"grayscale(1)"},{opacity:1}],{duration:920,delay:order*40});
    }
    const before=old?.room.players.find((x:any)=>x.pos===p.pos);
    const count=p.count??(p.hand.length||room.n);
    if(room.phase==="play"){
      const extra=deal?count:exchange?(p.draws?.at(-1)??1):count-(before?.count??count);
      for(let j=0;j<extra;j++)fly([frame.width*.5,frame.height*.2],dest,"card",j*(compact?90:135)+order*34,j);
      if(!deal&&pot>old?.pot&&old.room.flow?.turnSeat===p.pos){
        bank.animate([{scale:1},{scale:1.1,color:"#fff8cf"},{scale:1}],{duration:420,delay:240});for(let j=0;j<5;j++)fly(dest,origin,"chip",j*46,j);
      }
      if(!deal&&before&&before.last!==p.last&&p.last?.startsWith("올인")){
        bank.animate([{filter:"brightness(1)"},{filter:"brightness(1.7) drop-shadow(0 0 12px #ffa121)"},{filter:"brightness(1)"}],{duration:670});
      }
      if(!deal&&before&&(before.last!==p.last||(!before.done&&p.done))){
        chair.querySelector(".bust")?.animate([{scale:1},{scale:1.12,filter:"brightness(1.45)"},{scale:1}],{duration:340});
      }
    }
    if(room.phase==="end"&&old?.room.phase!=="end"&&p.won&&room.trial&&room.trial.net>0&&room.players.filter((x:any)=>x.won).length===1){
      for(let j=0;j<(compact?7:11);j++)fly(origin,dest,"chip",440+j*52,j);
    }
    order++;
  }
  if(deal||exchange||old?.room.flow?.stage!==room.flow?.stage){
    node.parentElement?.querySelectorAll(".mycards button").forEach((el,i)=>{
      el.animate([{opacity:.2,translate:"0 -16px",rotate:"-4deg"},{opacity:1,translate:"0 0",rotate:"0deg"}],{duration:270,delay:i*55,fill:"backwards"});
    });
  }
 },[token]);
 return root;
}


