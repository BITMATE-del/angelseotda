// TronGrid is a read-only indexer. All credited transfers are confirmed on-chain USDT.
import {creditTronGridRequest} from "./funding.server";

export const TRON_USDT="TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const api="https://api.trongrid.io";
const hash=/^[a-f0-9]{64}$/i;
const address=/^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const UNIT=1000000n;

export function pointsPerUsdt():number|null {
 const raw=process.env.TRONGRID_POINTS_PER_USDT;
 if(!raw||!/^[1-9][0-9]*$/.test(raw))return null;
 const rate=Number(raw);
 return Number.isSafeInteger(rate)?rate:null;
}
export function tronGridReady():boolean{
 return !!process.env.TRONGRID_API_KEY && !!pointsPerUsdt();
}
export function usdtMicro(value:string):bigint{
 if(!/^(?:0|[1-9][0-9]{0,16})(?:\.[0-9]{1,6})?$/.test(value))throw Error("INVALID_AMOUNT");
 const [whole,fraction=""]=value.split(".");
 const units=BigInt(whole)*UNIT+BigInt(fraction.padEnd(6,"0"));
 if(units<=0n)throw Error("INVALID_AMOUNT");
 return units;
}
export function toUsdt(value:bigint):string{
 return (value/UNIT).toString()+"."+(value%UNIT).toString().padStart(6,"0");
}
export function expectedPoints(micro:bigint):number{
 const rate=pointsPerUsdt();
 if(!rate)throw Error("NOT_CONFIGURED");
 const sum=micro*BigInt(rate)/UNIT;
 if(sum<=0n||sum>BigInt(Number.MAX_SAFE_INTEGER))throw Error("INVALID_AMOUNT");
 return Number(sum);
}

type TronTransfer={transaction_id?:string;type?:string;token_info?:{address?:string;decimals?:number|string};
  to?:string;value?:string;block_timestamp?:number};
export function confirmedUsdtTransfer(t:TronTransfer,receiver:string,micro:bigint,since:number):boolean{
 if(!t||t.type!=="Transfer"||!hash.test(t.transaction_id??"")||!address.test(receiver))return false;
 if(t.to!==receiver||t.token_info?.address!==TRON_USDT||Number(t.token_info?.decimals)!==6)return false;
 if(!Number.isSafeInteger(t.block_timestamp)||Number(t.block_timestamp)<since)return false;
 return typeof t.value==="string"&&/^\d+$/.test(t.value)&&BigInt(t.value)===micro;
}
async function fetchTransfers(wallet:string,since:number):Promise<TronTransfer[]>{
 const key=process.env.TRONGRID_API_KEY;
 if(!key||!address.test(wallet))throw Error("NOT_CONFIGURED");
 const result:TronTransfer[]=[];
 let fingerprint="";
 for(let i=0;i<5;i++){
  const url=new URL(api+"/v1/accounts/"+wallet+"/transactions/trc20");
  url.searchParams.set("contract_address",TRON_USDT);
  url.searchParams.set("only_confirmed","true");
  url.searchParams.set("only_to","true");
  url.searchParams.set("limit","200");
  url.searchParams.set("min_timestamp",String(since));
  if(fingerprint)url.searchParams.set("fingerprint",fingerprint);
  const response=await fetch(url,{headers:{"TRON-PRO-API-KEY":key},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error("TRONGRID_HTTP_"+response.status);
  const json:any=await response.json();
  if(json?.success!==true||!Array.isArray(json.data))throw Error("TRONGRID_RESPONSE");
  result.push(...json.data);
  const next=json.meta?.fingerprint;
  if(!next||!json.data.length)break;
  if(typeof next!=="string"||next.length>1024||next===fingerprint)throw Error("TRONGRID_CURSOR");
  fingerprint=next;
  if(i===4)throw Error("TRONGRID_PAGES_EXCEEDED");
 }
 return result;
}
let cursor="00000000-0000-0000-0000-000000000000";
let running=false,failures=0,retryAfter=0;
export function depositAvailable(){return tronGridReady()&&Date.now()>=retryAfter}
function fault(){
 if(++failures>=3){retryAfter=Date.now()+120000;console.error("ARENA_EXTERNAL_PAUSED")}
}
export async function scanTronGridDeposits(db:any):Promise<number>{
 if(!depositAvailable()||running)return 0;
 running=true;
 let credited=0;
 try{
  const rows=await db`select id,member,address,amount_usdt,expected_points,created_at from arena_funding_deposit_requests
    where status='pending' order by (id > ${cursor}::uuid) desc,id asc limit 12`;
  for(const row of rows){
   cursor=row.id;
   try{
    const micro=usdtMicro(String(row.amount_usdt));
    const from=new Date(row.created_at).getTime();
    if(!Number.isSafeInteger(from))continue;
    const transactions=await fetchTransfers(row.address,from);
    failures=0;
    const matches=transactions.filter((item)=>confirmedUsdtTransfer(item,row.address,micro,from))
      .sort((a,b)=>Number(a.block_timestamp)-Number(b.block_timestamp));
    for(const tx of matches){
     const outcome=await creditTronGridRequest(db,{
      requestId:row.id,accountId:row.member,txHash:tx.transaction_id!.toLowerCase(),
      amountUsdt:toUsdt(micro),points:Number(row.expected_points),blockTimestamp:Number(tx.block_timestamp)
     });
     if(outcome.credited){credited++;break}
    }
   }catch(e){
    // A failing address never blocks monitoring other members.
    console.error("TRONGRID_SCAN_FAILED");fault();if(!depositAvailable())break;
   }
  }
 }finally{running=false}
 return credited;
}
export function startTronGridMonitor(db:any){
 const env=process.env.RAILWAY_ENVIRONMENT_NAME;
 if(!tronGridReady()||process.env.ARENA_SELFTEST==="1"||!["production","staging"].includes(env??"")||process.env.BACKEND_MODE!=="railway_postgres_"+env)return;
 const state=globalThis as any;
 if(state.__tronGridMonitor)return;
 const poll=()=>void scanTronGridDeposits(db).catch(()=>{fault();console.error("TRONGRID_POLL_FAILED")});
 state.__tronGridMonitor=setInterval(poll,30000);
 state.__tronGridMonitor.unref?.();
 poll();
}
