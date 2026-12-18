import {createFileRoute} from "@tanstack/react-router";
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
export const Route=createFileRoute("/api/public/arena")({server:{handlers:{
 POST:async({request})=>{
   if(process.env['BACKEND_MODE']!=="railway_postgres_staging"||process.env['RAILWAY_ENVIRONMENT_NAME']!=="staging"||process.env['ANGEL_AUTH_PREVIEW_ENABLED']!=="true")return json({},404);
   const {isSameOriginPost,getRailwaySession,tokenFromCookie}=await import("@/lib/railway/session.server");
   if(!isSameOriginPost(request))return json({},403);
   const token=tokenFromCookie(request.headers.get("cookie"));
   try{
     const u=token?await getRailwaySession(token):null;
     if(!u)return json({},401);
     const body=await request.text();
     if(body.length>2048)return json({},413);
     const {arena}=await import("@/lib/railway/arena.server");
     return json(await arena(u,JSON.parse(body)));
   }catch(e){
     const msg=e instanceof Error?e.message:"";
     if(msg==="FORBIDDEN")return json({},403);
     if(["SEATED","STALE"].includes(msg))return json({error:msg},409);
     return json({},503);
   }
 }
}}});
