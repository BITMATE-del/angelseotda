import {defineWebSocketHandler} from "nitro";
// Sockets carry refresh hints only. No user data, actions, or cards.
const scope=globalThis as any;
const peers:Map<any,number>=scope.__arenaPeers??=new Map();
export default defineWebSocketHandler({
 open(peer){
   const origin=peer.request.headers.get("origin");
   if(process.env.RAILWAY_ENVIRONMENT_NAME!=="production" || !process.env.RAILWAY_PUBLIC_DOMAIN ||
      (origin!=="https://"+process.env.RAILWAY_PUBLIC_DOMAIN && !(process.env.ARENA_SELFTEST==="1"&&!origin))){
     peer.close(1008);return;
   }
   peers.set(peer,-1);peer.send("hello");
 },
 message(peer,message){
   if(!peers.has(peer))return;
   const text=message.text();
   if(/^[0-4]$/.test(text))peers.set(peer,Number(text));
   else if(text==="ping")peer.send("pong");
   else peer.close(1008);
 },
 close(peer){peers.delete(peer)},error(peer){peers.delete(peer)}
});

