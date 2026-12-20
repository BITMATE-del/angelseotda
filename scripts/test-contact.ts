import {createHash} from "node:crypto";
export function testWallet(seed:string){
 const hash=(v:Buffer|string)=>createHash("sha256").update(v).digest();
 const raw=Buffer.concat([Buffer.from([65]),hash(seed).subarray(0,20)]);
 let n=BigInt("0x"+Buffer.concat([raw,hash(hash(raw)).subarray(0,4)]).toString("hex")),out="";
 while(n){out="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz".charAt(Number(n%58n))+out;n/=58n}
 return out
}
