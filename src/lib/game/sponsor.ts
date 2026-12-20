export type Sponsor={name:string;copy:string;logo:string;link:string;tone:number;active:boolean};
export const slots=Array.from({length:16},(_,i)=>"sponsor"+i);
export function readSponsor(raw:unknown,main:boolean):Sponsor|null{
 try{
  if(typeof raw!=="string"||raw.length>1100)return null;
  const {name,copy,logo,link,tone,active}=JSON.parse(raw);
  const url=(s:string)=>typeof s==="string"&&s.length<=320&&/^https:\/\/[^\s\\]+$/i.test(s)&&!!new URL(s).hostname&&!new URL(s).username&&!new URL(s).password;
  if(typeof name!=="string"||!name.trim()||name.length>18||typeof copy!=="string"||copy.length>32||(main&&!copy.trim())||!url(link)||(logo!==""&&!url(logo))||!Number.isInteger(tone)||tone<0||tone>3||typeof active!=="boolean")return null;
  return {name:name.trim(),copy:copy.trim(),logo,link,tone,active}
 }catch{return null}
}
