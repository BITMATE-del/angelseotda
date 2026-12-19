import {Home,Gamepad2,UsersRound,Trophy,Gift,MessagesSquare,UserRound} from "lucide-react";
export function Sections({active}:{active:string}){
 return <>{[Home,Gamepad2,UsersRound,Trophy,Gift,MessagesSquare,UserRound].map((Icon,i)=>{
 const id=["","games","friends","rank","events","board","me"][i];
 return <a key={id} href={"#"+id} aria-current={active===id?"page":undefined}><Icon aria-hidden size={21} strokeWidth={2}/>{i===5?<><span className="cm-wide">자유게시판</span><span className="cm-mini">게시판</span></>:["홈","게임","친구","랭킹","이벤트","자유게시판","마이"][i]}</a>
 })}</>
}
export function ArenaArt(){
 return <svg className="ar-art" aria-hidden="true" viewBox="0 0 480 285" fill="none">
 <defs>
 <linearGradient id="ar-paper" x2=".75" y2="1"><stop stopColor="white"/><stop offset=".65" stopColor="#f8fbff"/><stop offset="1" stopColor="#c2d8ed"/></linearGradient>
 <linearGradient id="ar-ink" x2=".9" y2=".85"><stop stopColor="#465e83"/><stop offset=".52" stopColor="#172d4e"/><stop offset="1" stopColor="#0c1930"/></linearGradient>
 <linearGradient id="ar-jade" x2=".9" y2="1"><stop stopColor="#6cf3c5"/><stop offset=".32" stopColor="#00bd91"/><stop offset="1" stopColor="#047365"/></linearGradient>
 <linearGradient id="ar-brass" x2="1" y2=".5"><stop stopColor="#e48c2a"/><stop offset=".35" stopColor="#ffed9f"/><stop offset=".7" stopColor="#ffc358"/><stop offset="1" stopColor="#c36a16"/></linearGradient>
 <pattern id="ar-print" patternUnits="userSpaceOnUse" width="20" height="28"><path d="M0 14 10 0l10 14-10 14z" stroke="#b8ffeb" opacity=".42"/><circle cx="10" cy="14" r="1.6" fill="#e1fff5" opacity=".6"/></pattern>
 <filter id="ar-drop" x="-60%" y="-60%" width="240%" height="260%"><feDropShadow dx="2" dy="13" stdDeviation="11" floodColor="#035a64" floodOpacity=".24"/></filter>
 <path id="ar-spade" d="M0-49C-9-31-44-15-44 9c0 24 26 34 39 14-1 11-5 17-13 24h36c-8-7-12-13-13-24 13 20 39 10 39-14C44-15 9-31 0-49Z"/>
 <g id="ar-chip">
 <circle cy="8" r="43" fill="#10213e"/><circle cy="8" r="37" stroke="#738a9e" strokeWidth="12" strokeDasharray="12 17.06"/>
 <circle r="43" fill="url(#ar-ink)" stroke="#516986"/><circle r="36" stroke="white" strokeWidth="12" strokeDasharray="12 16.27"/>
 <circle r="26" stroke="#89a9c8"/><circle r="22" stroke="#dbefff" strokeDasharray="2 3"/>
 <use href="#ar-spade" transform="scale(.33)" fill="white"/></g>
 </defs>
 <g filter="url(#ar-drop)">
 <g transform="translate(139 59) rotate(-22 72 97)">
 <rect y="5" width="144" height="200" rx="16" fill="#087464"/>
 <rect width="144" height="200" rx="16" fill="url(#ar-jade)" stroke="#e2fff3" strokeWidth="2"/>
 <rect x="10" y="10" width="124" height="180" rx="10" fill="url(#ar-print)" stroke="#bcffdc" strokeWidth="1.6"/>
 <path d="M72 45 111 101 72 155 33 101Z" fill="#008574" stroke="#aeffe0" strokeWidth="3"/>
 </g>
 <g transform="translate(232 22) rotate(14 72 102)">
 <rect y="5" width="144" height="204" rx="16" fill="#9bb6c9"/>
 <rect width="144" height="204" rx="16" fill="url(#ar-paper)" stroke="white" strokeWidth="2"/>
 <use href="#ar-spade" transform="translate(72 102) scale(.92)" fill="url(#ar-ink)"/>
 {[0,180].map(r=><g key={r} transform={"rotate("+r+" 72 102)"}><path d="m14 33 7-19h2l7 19m-13-6h10" stroke="#172d4e" strokeWidth="3.5" strokeLinejoin="round"/><use href="#ar-spade" transform="translate(22 47) scale(.17)" fill="#162942"/></g>)}
 </g>
 <use href="#ar-chip" transform="translate(133 210) rotate(22) scale(1.18 .97)"/>
 <g transform="translate(396 177) rotate(-34) scale(.84 .68)"><circle cy="8" r="43" fill="#bb6418"/><circle r="43" fill="url(#ar-brass)" stroke="#fff7c5" strokeWidth="2"/><circle r="32" stroke="#b96d1e" strokeWidth="2"/><circle r="29" stroke="#fff6b2" strokeWidth="2"/><path d="M0-21 15 0 0 21-15 0Z" fill="#ec942b" stroke="#fff8b9" strokeWidth="2"/></g>
 </g>
 <path d="m77 84 14 18-14 18-14-18z" fill="url(#ar-jade)" transform="rotate(-15 77 102)"/>
 <path d="M413 54q0 18 18 18-18 0-18 18 0-18-18-18 18 0 18-18" fill="white"/>
 <circle cx="206" cy="26" r="7" fill="url(#ar-brass)"/>
 </svg>
}