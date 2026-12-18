import "./prepare-arena-web.mjs";
import { execFileSync } from "node:child_process";
execFileSync("bun",["scripts/arena-check.ts"],{stdio:"inherit"});

if(process.env.RAILWAY_PUBLIC_DOMAIN==="angelseotda-preview-staging.up.railway.app"){
 const origin="https://"+process.env.RAILWAY_PUBLIC_DOMAIN;
 for(const [path,body] of [["arena",{action:"list",game:0}],["railway-auth",{}]]){
  try{
    const res=await fetch(origin+"/api/public/"+path,{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(5000),redirect:"error"});
    console.log("ARENA_GATE_CHECK",path,res.status);
  }catch{console.log("ARENA_GATE_CHECK_UNAVAILABLE")}
 }
}
