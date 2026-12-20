import {pointTier} from "./pointTiers";
import {doriBestMake,doriWinners,validateDoriMake,DORI_HWANG,resolveDoriBet} from "./dori/doriRules";
import {doriGrade} from "./dori/doriRooms";
// Shared by offline practice and authoritative web rooms. No wallet or storage access.
import {nextDealerSeat,seatOrderFrom} from "./seatOrder";
import {gusaRematchRequired} from "./gusaRematch";
import {bestCombo} from "./sutda3Rules";
import {compareHands,evaluateSutda2} from "./sutda2Rules";
export const PREVIEW_ACTIONS = ["die","check","call","ping","ttadang","half","quarter","all_in"] as const;
export type PreviewBetAction = typeof PREVIEW_ACTIONS[number];
const MAX_UNITS = 999_999_999_999_999_999n; // < numeric(20,3) and avoids huge payloads
const VALID = /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,3})?$/;

export function toMilli(value:string):bigint {
  if (!VALID.test(value)) throw new Error("INVALID_BET_AMOUNT");
  const [whole,frac=""] = value.split(".");
  const v=BigInt(whole!)*1000n+BigInt(frac.padEnd(3,"0"));
  if (v>MAX_UNITS) throw new Error("INVALID_BET_AMOUNT");
  return v;
}
export function fromMilli(value:bigint):string {
  if (value<0n) throw new Error("INVALID_BET_AMOUNT");
  const whole=value/1000n, fraction=(value%1000n).toString().padStart(3,"0");
  return whole.toString()+"."+fraction;
}
const max=(a:bigint,b:bigint)=>a>b?a:b;
const min=(a:bigint,b:bigint)=>a<b?a:b;

export interface BetSample {
  pot:bigint; currentBet:bigint; baseBet:bigint;
  stageBet:bigint; balance:bigint; previousPaidActions:number;
}
export function previewAdditionalAmount(action:PreviewBetAction,s:BetSample):bigint|null {
  if ([s.pot,s.currentBet,s.baseBet,s.stageBet,s.balance].some(n=>n<0n) ||
      !Number.isInteger(s.previousPaidActions) || s.previousPaidActions<0)
    throw new Error("INVALID_BET_STATE");
  const owed=max(s.currentBet-s.stageBet,0n);
  let amount:bigint;
  switch(action) {
    case "die":
    case "check": amount=0n;break;
    case "call": amount=owed;break;
    case "ping": amount=owed+s.baseBet;break;
    case "ttadang": {
      const target=max(s.currentBet,s.baseBet)*2n;
      amount=max(target-s.stageBet,owed+s.baseBet);
      break;
    }
    case "half": amount=owed+max(s.pot/2n,s.baseBet);break;
    case "quarter": amount=owed+max(s.pot/4n,s.baseBet);break;
    case "all_in": amount=s.balance;break;
    default:return null;
  }
  return min(max(amount,0n),s.balance);
}

export type SimAction=PreviewBetAction;
export interface SimPlayer {
  seat:number;credit:string;contributed:string;folded:boolean;allIn:boolean;
}
export interface SimState {
  whole?:boolean;
  dori?:boolean;pot:string;currentBet:string;baseBet:string;
  turnSeat:number|null;pending:number[];players:SimPlayer[];
  paidActions:number;complete:boolean;
}
const eligible=(p:SimPlayer)=>!p.folded && !p.allIn;
const money=(v:string)=>toMilli(v);
export function newSimState(seats:readonly number[],baseBet:string):SimState {
  const base=money(baseBet);
  if(base<=0n||base>1000000000000n||seats.length<2||seats.length>10||
    new Set(seats).size!==seats.length||seats.some(s=>!Number.isInteger(s)||s<1||s>10))
    throw new Error("INVALID_SIM_SETUP");
  const ordered=[...seats].sort((a,b)=>a-b);
  return {
    pot:"0.000",currentBet:"0.000",baseBet:fromMilli(base),
    turnSeat:ordered[0]!,pending:ordered,paidActions:0,complete:false,
    players:ordered.map(seat=>({
      seat,credit:fromMilli(base*10n),contributed:"0.000",
      folded:false,allIn:false,
    })),
  };
}
function nextSeat(order:number[],pending:number[],current:number):number|null {
  const from=order.indexOf(current);
  for(let i=1;i<=order.length;i++){
    const seat=order[(from+i)%order.length]!;
    if(pending.includes(seat))return seat;
  }
  return null;
}
export function applySimAction(state:SimState,seat:number,action:SimAction):SimState {
  if(state.complete||state.turnSeat===null)throw new Error("SIM_ROUND_COMPLETE");
  if(seat!==state.turnSeat)throw new Error("NOT_YOUR_TURN");
  const players=state.players.map(p=>({...p}));
  const me=players.find(p=>p.seat===seat);
  if(!me||!eligible(me))throw new Error("NOT_ACTIVE_PLAYER");
  const base=money(state.baseBet),current=money(state.currentBet),
    personal=money(me.contributed),pot=money(state.pot),balance=money(me.credit);
  const owed=current>personal?current-personal:0n;
  if(action==="check"&&owed>0n)throw new Error("CHECK_NOT_ALLOWED");
  if(action==="call"&&owed===0n)throw new Error("CALL_NOT_ALLOWED");
  if(state.dori&&action==="check"&&current>0n)throw Error("CHECK_NOT_ALLOWED");
  if(!state.dori&&action==="ping"&&current>base)throw new Error("PING_NOT_ALLOWED");
  if(!state.dori&&action==="all_in"&&state.paidActions<2)throw new Error("ALL_IN_TOO_EARLY");
  let amount=state.dori?BigInt(resolveDoriBet(action,{
    pot:Number(pot)/1000,currentBet:Number(current)/1000,myBet:Number(personal)/1000,baseBet:Number(base)/1000,balance:Number(balance)/1000
  }).additionalAmount??0)*1000n:previewAdditionalAmount(action,{
    pot,currentBet:current,baseBet:base,stageBet:personal,balance,
    previousPaidActions:state.paidActions,
  });
  if(state.whole&&amount!==null)amount=amount/1000n*1000n;
  if(amount===null || (action!=="die"&&action!=="check"&&amount<=0n))
    throw new Error("SIM_ACTION_NOT_ALLOWED");
  if((action==="ping"||action==="ttadang"||action==="half"||action==="quarter") &&
      amount<=owed && amount<balance)throw new Error("SIM_RAISE_NOT_ALLOWED");
  if(action==="die")me.folded=true;
  else{
    me.credit=fromMilli(balance-amount);
    me.contributed=fromMilli(personal+amount);
    if(balance===amount && amount>0n)me.allIn=true;
  }
  const newPersonal=personal+amount;
  const raised=action!=="die"&&action!=="check"&&newPersonal>current;
  const nextBet=raised?newPersonal:current;
  const active=players.filter(p=>!p.folded);
  let pending=raised
    ? players.filter(p=>eligible(p)&&p.seat!==seat).map(p=>p.seat)
    : state.pending.filter(s=>s!==seat);
  pending=pending.filter(s=>players.some(p=>p.seat===s&&eligible(p)));
  const complete=active.length<=1 || pending.length===0;
  const next=complete?null:nextSeat(players.map(p=>p.seat),pending,seat);
  if(!complete&&next===null)throw new Error("SIM_TURN_STATE_INVALID");
  return {
    whole:state.whole,dori:!!state.dori,pot:fromMilli(pot+amount),currentBet:fromMilli(nextBet),
    baseBet:state.baseBet,players,turnSeat:next,pending,
    paidActions:state.paidActions+(amount>0n?1:0),complete,
  };
}
export function simPublicView(state:SimState,mySeat:number) {
  const p=state.players.find(x=>x.seat===mySeat);
  if(!p)throw new Error("NOT_IN_ROUND");
  return {
    previewOnly:true,realSettlement:false,
    mySeat,turnSeat:state.turnSeat,complete:state.complete,
    samplePot:state.pot,sampleCurrentBet:state.currentBet,
    sampleCredit:p.credit,sampleContributed:p.contributed,
    foldedSeats:state.players.filter(x=>x.folded).map(x=>x.seat),
    allInSeats:state.players.filter(x=>x.allIn).map(x=>x.seat),
    availableActions:state.complete||state.turnSeat!==mySeat?[]:
      (["die","check","call","ping","ttadang","half","quarter","all_in"] as const).filter(action=>{
        try{applySimAction(state,mySeat,action);return true;}catch{return false;}
      }),
  };
}

export const names={die:"다이",check:"체크",call:"콜",ping:"삥",ttadang:"따당",quarter:"쿼터",half:"하프",all_in:"올인"};
export const stages={gusa:"94 재경기 안내",second:"2차 베팅",make:"짓기 선택",open:"공개패 선택",first:"1차 베팅",squeeze:"두 번째 패 쪼기",final:"최종 베팅",pair:"승부패 선택",end:"결과"};
type Player={pos:number,id:string,name:string,hand:string[],pick:string[]|null,won:boolean,label:string,open?:string,shown?:boolean,last?:string};
type Room={tier?:number,wagerVersion?:1,grade?:string,players:Player[],n:number,phase:string,deck:string[],turn:string,deadline:number,log:string[],dealer?:number,s?:{stage:keyof typeof stages,sim:SimState,rematch:number,originalN?:number,foldWin?:boolean},trial?:any};
function must(ok:unknown):asserts ok{if(!ok)throw Error("STALE")}
const active=(t:Room)=>t.players.filter(p=>!t.s!.sim.players.find(x=>x.seat===p.pos)!.folded);
const note=(t:Room,msg:string)=>{t.log.push(msg);if(t.log.length>120)t.log.shift()};
function change(t:Room,stage:keyof typeof stages){
 t.s!.stage=stage;t.turn=crypto.randomUUID();t.deadline=stage==="end"?0:Date.now()+((stage==="squeeze"?8:stage==="open"||stage==="pair"?15:20)*1000);
}
function street(t:Room,first:boolean,second=false){
 const s=t.s!,sim=s.sim;
 const pending=seatOrderFrom(t.dealer!,sim.players.filter(eligible).map(p=>p.seat));
 for(const p of sim.players)p.contributed="0.000";
 sim.pending=pending;sim.turnSeat=pending[0]??null;sim.complete=pending.length<2;sim.currentBet="0.000";
 change(t,first?"first":second?"second":"final");
 note(t,stages[s.stage]);
}
export function begin(t:Room,deck:string[],again=false,shuffle?:()=>string[]){
 const seats=t.players.map(p=>p.pos);
 if(!again)t.dealer=nextDealerSeat(t.dealer??null,seats);
 const preset=t.n===5?doriGrade(t.grade??"beginner"):null;
 const tier=t.tier!=null?pointTier(t.n===5?1:0,t.tier):null;
 const base=tier?.ante??preset?.ante??1000;
 const sim=newSimState(seats,String(base));sim.dori=t.n===5;sim.whole=t.wagerVersion===1;
 let pot=again?toMilli(t.s!.sim.pot):0n;
 for(const p of sim.players){
   const old=again?t.s!.sim.players.find(y=>y.seat===p.seat):null;
   if(old?.folded){p.folded=true;p.credit=old.credit;continue}
   const credit=old?toMilli(old.credit):BigInt(tier?.limit??preset?.minPoints??11000)*1000n;
   const paid=min(credit,BigInt(base)*1000n);
   pot+=paid;p.credit=fromMilli(credit-paid);p.allIn=credit===paid;
 }
 sim.pot=fromMilli(pot);
 const originalN=again?t.s!.originalN??t.n:t.n;
 t.s={sim,stage:"open",originalN,rematch:again?t.s!.rematch+1:0};
 t.deck=deck;t.phase="play";
 for(const p of t.players){p.hand=[];p.pick=null;p.label="";p.won=false;delete p.open;delete p.shown;delete p.last}
 for(let i=0;i<(t.n===5?3:t.n-1);i++)for(const pos of seatOrderFrom(t.dealer!,active(t).map(x=>x.pos)))t.players.find(p=>p.pos===pos)!.hand.push(t.deck.pop()!);
 for(const p of t.players)if(!p.hand.length)p.label="다이";
 if(t.n===3)change(t,"open");else {street(t,true);if(sim.complete&&shuffle)closeStreet(t,shuffle)}
}
function announceGusa(t:Room){
 const s=t.s!;
 s.sim.turnSeat=null;
 change(t,"gusa");
 t.deadline=Date.now()+5000;
 note(t,t.n===5?"94 구사 · 팟 이월 후 도리짓고땡 재경기":"94 구사 · 팟 이월 후 2장 섯다 재경기");
}
function showdown(t:Room,shuffle:()=>string[]){
 const alive=active(t),s=t.s!;
 if(alive.length===1){s.foldWin=true;alive[0]!.won=true;alive[0]!.label="기권승"}
 else if(t.n===5){
  const hands=alive.map(p=>{
    const v=validateDoriMake(p.hand,p.pick??[]);
    const h=v.hand??DORI_HWANG;
    p.label=v.ok?h.label+" · "+v.makeTotal+"짓기":"황";
    return {...h,makeTotal:v.makeTotal??null};
  });
  const win=doriWinners(hands);
  const gusa=gusaRematchRequired(hands.map(h=>({score:h.rank,code:h.code==="GUSA"?"gusa":h.code==="MUNG_GUSA"?"gusa_meongteong":h.code})));
  if(gusa)return announceGusa(t);
  if(win.length!==1){
    note(t,"동점"+" · 재경기");
    begin(t,shuffle(),true,shuffle);return;
  }
  alive[win[0]!]!.won=true;
 }
 else{
  const hands=alive.map(p=>evaluateSutda2(p.pick??p.hand));
  const win=compareHands(hands),gusa=gusaRematchRequired(hands);
  if(gusa)return announceGusa(t);
  if(win.length!==1){
    note(t,"무승부"+" · 팟 이월 재경기");
    begin(t,shuffle(),true,shuffle);return;
  }
  alive.forEach((p,i)=>{p.pick??=p.hand.slice();p.label=hands[i]!.name;p.won=win.includes(i)});
 }
 // The pot remains the historical gross. Only the net is added to the winner's table credit.
 const gross=toMilli(s.sim.pot),fee=gross*33n/1000000n;
 const payout=gross-fee*1000n;
 const winner=alive.find(p=>p.won);
 const seat=s.sim.players.find(x=>x.seat===winner?.pos);
 must(seat&&!t.trial);
 seat.credit=fromMilli(toMilli(seat.credit)+payout);
 t.trial={version:2,pot:Number(gross)/1000,fee:Number(fee),net:Number(payout)/1000};
 note(t,"수수료 "+t.trial.fee+"P · 승자 지급 "+t.trial.net+"P");
 t.phase="end";t.deck=[];s.sim.turnSeat=null;change(t,"end");
}
function closeStreet(t:Room,shuffle:()=>string[]){
 const s=t.s!,alive=active(t);
 if(alive.length===1)return showdown(t,shuffle);
 if(t.n===5&&s.stage!=="final"){
   for(const pos of seatOrderFrom(t.dealer!,alive.map(p=>p.pos)))alive.find(x=>x.pos===pos)!.hand.push(t.deck.pop()!);
   if(s.stage==="second"){change(t,"make");return}
   street(t,false,true);if(s.sim.complete)closeStreet(t,shuffle);return;
 }
 if(s.stage==="first"){
  for(const pos of seatOrderFrom(t.dealer!,alive.map(p=>p.pos)))alive.find(x=>x.pos===pos)!.hand.push(t.deck.pop()!);
  if(t.n===2){change(t,"squeeze");return}
  street(t,false);if(!s.sim.complete)return;
 }
 if(t.n===3)change(t,"pair");else showdown(t,shuffle);
}
export function play(t:Room,id:string,b:any,shuffle:()=>string[]){
 const s=t.s!,sim=s.sim,alive=active(t),p=alive.find(x=>x.id===id);
 const timeout=b.action==="tick";
 must(t.phase==="play"&&t.turn===b.turn&&t.players.some(x=>x.id===id));
 must(timeout?Date.now()>=t.deadline:Date.now()<t.deadline&&p);
 if(s.stage==="gusa"){
   must(timeout);
   if(t.n===3){s.originalN=3;t.n=2}
   begin(t,shuffle(),true,shuffle);
   return;
 }
 if(s.stage==="first"||s.stage==="second"||s.stage==="final"){
  const who=alive.find(x=>x.pos===sim.turnSeat)!;
  must(timeout||b.action==="bet"&&who===p);
  const actions=simPublicView(sim,who.pos).availableActions;
  const a:SimAction=timeout?(actions.includes("check")?"check":"die"):b.move;
  must(actions.includes(a));
  s.sim=applySimAction(sim,who.pos,a);
  const cost=Number(toMilli(s.sim.pot)-toMilli(sim.pot))/1000;
  who.last=names[a]+(cost?" "+cost.toLocaleString()+"P":"");if(a==="die")who.label="다이";
  note(t,who.name+" · "+who.last+(timeout?" (시간 초과)":""));
  if(s.sim.complete)closeStreet(t,shuffle);else change(t,s.stage);
  return;
 }
 const pending=alive.filter(x=>s.stage==="open"?!x.open:s.stage==="squeeze"?!x.shown:!x.pick);
 must(timeout||b.action==="pick"&&pending.includes(p!));
 for(const x of timeout?pending:[p!]){
  if(s.stage==="squeeze"){x.shown=true;continue}
  if(s.stage==="make"){
    const best=doriBestMake(x.hand);
    const ids=timeout?best.combo?.selected??[]:b.pick;
    must(Array.isArray(ids)&&(best.made?validateDoriMake(x.hand,ids).ok:ids.length===0));
    x.pick=ids;continue;
  }
  const ids=timeout?(s.stage==="open"?[x.hand[0]]:bestCombo(x.hand)):b.pick;
  must(Array.isArray(ids)&&ids.length===(s.stage==="open"?1:2)&&new Set(ids).size===ids.length&&ids.every(c=>x.hand.includes(c)));
  if(s.stage==="open")x.open=ids[0];else x.pick=ids;
 }
 if(!timeout&&pending.length>1)return;
 if(s.stage==="pair")showdown(t,shuffle);
 else{street(t,s.stage==="open");if(s.sim.complete)closeStreet(t,shuffle)}
}
export function info(t:Room,id:string){
 const s=t.s!,sim=s.sim,seat=t.players.find(p=>p.id===id)?.pos;
 const betting=s.stage==="first"||s.stage==="second"||s.stage==="final";
 const actions=betting&&seat===sim.turnSeat?simPublicView(sim,seat).availableActions.map(move=>({move,cost:Number(toMilli(applySimAction(sim,seat,move).pot)-toMilli(sim.pot))/1000})):[];
 return {stage:s.stage,rematch:s.rematch,pot:+sim.pot,turnSeat:betting?sim.turnSeat:null,dealer:t.dealer,actions,bet:+sim.currentBet};
}
export function visible(t:Room,p:Player,id:string,reveal:boolean){
 const s=t.s!,x=s.sim.players.find(v=>v.seat===p.pos)!;
 const publicHand=reveal&&!x.folded&&!s.foldWin;
 return {open:!x.folded&&(s.stage!=="open"||id===p.id)?p.open:undefined,folded:x.folded,credit:+x.credit,last:p.last,count:p.hand.length,
  hand:id===p.id||publicHand?p.hand:[],selected:publicHand||p.id===id?p.pick:null,
  done:x.folded||(s.stage==="make"?id===p.id&&!!p.pick:false)||(s.stage==="open"?!!p.open:s.stage==="squeeze"?!!p.shown:s.stage==="pair"?!!p.pick:s.stage==="end")};
}
