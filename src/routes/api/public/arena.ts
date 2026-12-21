import {createFileRoute} from "@tanstack/react-router";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
export const Route=createFileRoute("/api/public/arena")({server:{handlers:{
 GET:async({request})=>{
   const asset=new URL(request.url).searchParams.get("asset");
   if(process.env["ARENA_WEB_ENABLED"]!=="true"||!asset||!/^(?:dealer[0-5]|logo|sponsor(?:[0-9]|1[0-5]))-[a-f0-9]{32}$/.test(asset))return json({},404);
   const {imageBytes}=await import("@/lib/railway/arena.server");
   const bytes=await imageBytes(asset);
   if(!bytes)return json({},404);
   return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/webp","Cache-Control":"private, max-age=3600","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
 },
 POST:async({request})=>{
   if(process.env['BACKEND_MODE']!=="railway_postgres_production"||process.env['RAILWAY_ENVIRONMENT_NAME']!=="production"||process.env['ARENA_WEB_ENABLED']!=="true")return json({},404);
   const {isSameOriginPost,getRailwaySession,tokenFromCookie}=await import("@/lib/railway/session.server");
   if(!isSameOriginPost(request))return json({},403);
   const token=tokenFromCookie(request.headers.get("cookie"));
   try{
     const u=token?await getRailwaySession(token):null;

     const body=await request.text();
     const upload=u?.role==="owner"&&u.verifiedStaff;
     if(body.length>(upload?710000:35000))return json({},413);
     const {arena}=await import("@/lib/railway/arena.server");
     let input;
     try{input=JSON.parse(body)}catch{return json({},400)}
     if(!input||typeof input.action!=="string")return json({},400);
     const limit=input.action==="profile"?35000:input.action==="communityWrite"?6500:2048;
     const imageSize=upload&&input.action==="manage"&&typeof input.image==="string"?Math.min(input.image.length,700000):0;
     if(body.length>limit+imageSize)return json({},413);
     if(input.action==="otherSessions"&&u&&token){
       const {revokeOthers}=await import("@/lib/railway/session.server");
       return json({count:await revokeOthers(u.id,token)});
     }
     if(u?.role&&!u.verifiedStaff){
       if(["overview","signals","scheduleNotice","staff","manage","report","opsChange","opsLog","opsMembers","opsWallet","partners","eventQueue","fundingWithdrawalsQueue","fundingDepositQueue","fundingAssignAddress"].includes(input.action))return json({},403);
     }
     if(input.action==="fundingQuote"){
       const {currentQuote}=await import("@/lib/railway/usdt-rate.server");
       return json({quote:await currentQuote()});
     }
     if(!u&&input.action!=="adSignal"&&input?.action!=="lobby"&&input.action!=="communityRead")return json({},401);
     const data=await arena(u!,input);
     if(["create","ready","join","start","pick","bet","seat","leave","say","reset","away","tick","transfer","idle","manage"].includes(input.action)){
       const peers=(globalThis as any).__arenaPeers;
       if(peers)for(const [peer,game] of peers)if(game===input.game||input.action==="manage"){
         try{peer.send("refresh")}catch{peers.delete(peer)}
       }
     }
     return json(data);
   }catch(e){
     const msg=e instanceof Error?e.message:"";
     if(msg==="FORBIDDEN")return json({},403);
     if(["FX_CHANGED","FX_UNAVAILABLE","WALLET_CHANGED","HELD_POINTS","FROZEN","INVALID_AMOUNT","PENDING_EXISTS","ADDRESS_ALREADY_ASSIGNED","INSUFFICIENT","ALREADY_PLAYING","NOT_CONFIGURED","ADDRESS_NOT_ASSIGNED","SEATED","STALE","MAINTENANCE","PASSWORD","RATE","TAKEN","NOT_READY"].includes(msg))return json({error:msg},409);
     if((e as any)?.code==="23505")return json({error:"TAKEN"},409);
     const state=globalThis as any;
     state.__arenaErrors=(state.__arenaErrors??0)+1;
     console.error("ARENA_REQUEST_FAILED",(e as any)?.code??"UNKNOWN");return json({},503);
   }
 }
}}});



