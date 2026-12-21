export type Sponsor={name:string;copy:string;logo:string;link:string;tone:number;active:boolean;banner?:string};
export const slots=Array.from({length:16},(_,i)=>"sponsor"+i);
export function readSponsor(raw:unknown,main:boolean,upload=false):Sponsor|null{
 try{
  if(typeof raw!=="string"||raw.length>1100)return null;
  const {name,copy,logo,link,tone,active,banner=""}=JSON.parse(raw);
  const url=(s:string)=>typeof s==="string"&&s.length<=320&&/^https:\/\/[^\s\\]+$/i.test(s)&&!!new URL(s).hostname&&!new URL(s).username&&!new URL(s).password;
  if(typeof name!=="string"||!name.trim()||name.length>18||typeof copy!=="string"||copy.length>32||(main&&!copy.trim()&&!banner&&!upload)||(banner!==""&&(typeof banner!=="string"||!/^\/api\/public\/arena\?asset=sponsor(?:[0-9]|1[0-5])-[a-f0-9]{32}$/.test(banner)))||!url(link)||(logo!==""&&!url(logo))||!Number.isInteger(tone)||tone<0||tone>3||typeof active!=="boolean")return null;
  return {name:name.trim(),copy:copy.trim(),logo,link,tone,active,...(banner?{banner}:{})}
 }catch{return null}
}
