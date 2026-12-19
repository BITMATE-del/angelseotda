import {createFileRoute} from "@tanstack/react-router";
import {createHmac,timingSafeEqual} from "node:crypto";
import postgres from "postgres";
import {creditConfirmedDeposit} from "@/lib/railway/funding.server";
export const Route=createFileRoute("/api/public/funding-webhook")({server:{handlers:{
 POST:async({request})=>{
  const secret=process.env.USDT_VENDOR_WEBHOOK_SECRET;
  if(process.env.BACKEND_MODE!=="railway_postgres_staging"||process.env.RAILWAY_ENVIRONMENT_NAME!=="staging"||!secret||secret.length<32||!process.env.DATABASE_URL)
   return Response.json({error:"UNAVAILABLE"},{status:503});
  const timestamp=request.headers.get("x-angel-timestamp")??"";
  const signature=request.headers.get("x-angel-signature")??"";
  const epoch=Number(timestamp);
  if(!/^\d{10,13}$/.test(timestamp)||!Number.isSafeInteger(epoch)||Math.abs(Date.now()-(timestamp.length===10?epoch*1000:epoch))>300_000||!/^sha256=[a-f0-9]{64}$/i.test(signature))
   return Response.json({error:"UNAUTHORIZED"},{status:401});
  const body=await request.text();
  if(body.length>2048)return Response.json({error:"TOO_LARGE"},{status:413});
  const expected=createHmac("sha256",secret).update(timestamp+"."+body).digest("hex");
  if(!timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(signature.slice(7),"hex")))
   return Response.json({error:"UNAUTHORIZED"},{status:401});
  let data:any;
  try{data=JSON.parse(body)}catch{return Response.json({error:"BAD_REQUEST"},{status:400})}
  if(!data||data.network!=="TRC20"||data.token!=="USDT"||data.confirmed!==true)return Response.json({error:"UNCONFIRMED"},{status:422});
  const db=postgres(process.env.DATABASE_URL,{max:1,prepare:false,connect_timeout:8});
  try{
   const result=await creditConfirmedDeposit(db,data);
   return Response.json(result,{headers:{"Cache-Control":"no-store"}});
  }catch(e){
   console.error("FUNDING_CONFIRM_FAILED",(e as any)?.code??(e as Error).message);
   return Response.json({error:"FAILED"},{status:422});
  }finally{await db.end({timeout:5})}
 }
}}});
