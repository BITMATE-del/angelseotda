// Same USDT/KRW pair, rounding and freshness policy as HFM.
type Quote={rate:number,source:string,asOf:string};
let cached:Quote|null=null,until=0,flight:Promise<Quote|null>|undefined;
export function parseQuote(body:any,now=Date.now()):Quote{
 const value=body?.tether?.krw,updated=body?.tether?.last_updated_at;
 if(!Number.isFinite(value)||value<100||value>10000||!Number.isSafeInteger(updated)||updated*1000<now-300000||updated*1000>now+30000)throw Error("FX_UNAVAILABLE");
 return {rate:Math.round(value),source:"CoinGecko USDT/KRW",asOf:new Date(updated*1000).toISOString()};
}
async function load():Promise<Quote|null>{
 try{
  const headers:Record<string,string>={Accept:"application/json"};
  if(process.env.COINGECKO_DEMO_API_KEY)headers["x-cg-demo-api-key"]=process.env.COINGECKO_DEMO_API_KEY;
  const res=await fetch("https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=krw&include_last_updated_at=true",{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5500)});
  if(!res.ok)throw Error("FX_UNAVAILABLE");
  cached=parseQuote(await res.json());
  until=Math.min(Date.now()+30000,Date.parse(cached.asOf)+300000);
  return cached;
 }catch{
  cached=null;until=Date.now()+30000;
  console.warn("ARENA_FX_UNAVAILABLE");
  return null;
 }
}
export function currentQuote():Promise<Quote|null>{
 if(Date.now()<until)return Promise.resolve(cached);
 return flight??=load().finally(()=>{flight=undefined});
}
