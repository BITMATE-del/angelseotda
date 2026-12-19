import "./prepare-arena-web.mjs";
import { execFileSync } from "node:child_process";
execFileSync("bun",["scripts/full-tables.ts"],{stdio:"inherit"});
execFileSync("bun",["scripts/arena-check.ts"],{stdio:"inherit"});

import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
if(existsSync(".output/server/index.mjs")&&process.env.RAILWAY_PUBLIC_DOMAIN){
 const app=spawn(process.execPath,[".output/server/index.mjs"],{env:{...process.env,ARENA_SELFTEST:"1",HOST:"127.0.0.1",PORT:"39467",NITRO_PORT:"39467",NITRO_HOST:"127.0.0.1"},stdio:"ignore"});
 const base="http://127.0.0.1:39467";
 try{
   for(let i=0;i<40;i++){
     if(await fetch(base+"/healthz").then(r=>r.ok).catch(()=>false))break;
     await new Promise(r=>setTimeout(r,250));
   }
   for(const [path,status,body] of [["/",200],["/admin",200],["/telegram",307],["/api/public/arena",401,{action:"list",game:0}],["/api/public/railway-auth",400,{}]]){
     const r=await fetch(base+path,{redirect:"manual",method:body?"POST":"GET",headers:{origin:"https://"+process.env.RAILWAY_PUBLIC_DOMAIN,"content-type":"application/json"},body:body?JSON.stringify(body):undefined});
     console.log("ARENA_HTTP",path,r.status);
     if(r.status!==status)throw Error("HTTP_CHECK_FAILED");
   }
   const wrong=await fetch(base+"/api/public/arena",{method:"POST",headers:{origin:"https://invalid.example","content-type":"application/json"},body:"{}"});
   if(wrong.status!==403)throw Error("ORIGIN_GUARD");
   console.log("ARENA_ORIGIN_CHECK_OK");
   if(typeof WebSocket==="function"){
     const ws=new WebSocket("ws://127.0.0.1:39467/arena-live");
     const result=await new Promise(resolve=>{
       const timeout=setTimeout(()=>resolve("timeout"),4000);
       ws.onmessage=e=>{clearTimeout(timeout);resolve(String(e.data).slice(0,30))};
       ws.onerror=()=>resolve("error");
       ws.onclose=()=>resolve("closed")
     });
     console.log("ARENA_WS",result);ws.close();if(result!=="hello")throw Error("SOCKET_CHECK_FAILED");
   }
   const started=Date.now();
   const lat=[];
   for(let group=0;group<5;group++)await Promise.all(Array.from({length:10},async()=>{
     const then=Date.now();
     const r=await fetch(base+"/api/public/arena",{method:"POST",headers:{origin:"https://"+process.env.RAILWAY_PUBLIC_DOMAIN,"content-type":"application/json"},body:'{"action":"lobby"}'});
     if(!r.ok||!Array.isArray((await r.json()).counts))throw Error("LOBBY_READ");
     lat.push(Date.now()-then)
   }));
   console.log("ARENA_LOBBY_50",Date.now()-started,"p95ms",lat.sort((a,b)=>a-b)[47]);
   // Private loopback only. Stop escalation on a failed batch.
   for(const count of [100,300,500]){
     const latencies=[],sockets=[];
     try{
       await Promise.all(Array.from({length:count},(_,i)=>new Promise((resolve,reject)=>{
         const ws=new WebSocket("ws://127.0.0.1:39467/arena-live");
         sockets.push(ws);
         const timer=setTimeout(()=>reject(Error("TIMEOUT")),12000);
         ws.onerror=()=>{clearTimeout(timer);reject(Error("SOCKET"))};
         ws.onmessage=e=>{if(e.data==="hello"){clearTimeout(timer);ws.send(String(i%3));resolve()}}
       })));
       const settled=await Promise.allSettled(sockets.map(async(ws,i)=>{
         const then=Date.now();
         const r=await fetch(base+"/api/public/arena",{method:"POST",signal:AbortSignal.timeout(15000),headers:{origin:"https://"+process.env.RAILWAY_PUBLIC_DOMAIN,"content-type":"application/json"},body:JSON.stringify({action:"lobby",game:i%3})});
         if(!r.ok||!Array.isArray((await r.json()).counts)||ws.readyState!==1)throw Error("LOBBY");
         latencies.push(Date.now()-then)
       }));
       const failures=settled.filter(x=>x.status==="rejected").length;
       console.log("ARENA_BATCH",count,"failed",failures,"p95ms",latencies.sort((a,b)=>a-b)[Math.ceil(.95*count)-1]);
       if(failures||latencies.at(-1)>10000)break;
     }catch(e){console.log("ARENA_BATCH_STOP",count,String(e.message).slice(0,50));break}
     finally{sockets.forEach(s=>s.close())}
     await new Promise(r=>setTimeout(r,1000))
   }
 }finally{app.kill()}
}

