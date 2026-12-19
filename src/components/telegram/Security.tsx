import {useState} from "react";
async function post(body:any){
 const r=await fetch("/api/public/railway-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(!r.ok)throw Error(r.status===409?"참여 중인 방과 잔액, 미처리 신청 및 총판 등록 상태를 확인해 주세요.":r.status===429?"시도 횟수가 많아요. 잠시 후 다시 시도하세요.":"입력 정보와 인증 상태를 확인해 주세요.");
 return r.json()
}
export function Recovery(){
 const [msg,set]=useState(""),[busy,lock]=useState(false);
 return <details className="ar-sec"><summary>비밀번호 찾기</summary>
 <p>미리 발급한 일회용 복구 코드가 필요해요. 운영 계정에는 사용할 수 없어요.</p>
 <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget,d=new FormData(f);if(busy)return;
 if(d.get("next")!==d.get("repeat")){set("새 비밀번호가 다릅니다.");return}
 lock(true);try{await post({action:"recover",login:d.get("login"),next:d.get("next"),code:d.get("code")});f.reset();set("변경됐어요. 새 비밀번호로 로그인해 주세요.")}catch(e){set((e as Error).message)}finally{lock(false)}}}>
 <input required autoComplete="username" name="login" placeholder="가입 아이디"/>
 <input required type="password" autoComplete="off" name="code" placeholder="일회용 복구 코드"/>
 <input required type="password" autoComplete="new-password" name="next" minLength={10} maxLength={128} placeholder="새 비밀번호 10자 이상"/>
 <input required type="password" autoComplete="new-password" name="repeat" placeholder="새 비밀번호 확인"/>
 <button disabled={busy}>비밀번호 재설정</button></form><p role="status">{msg}</p></details>
}
export function Security({staff=false,enabled=false}:{staff?:boolean,enabled?:boolean}){
 const [msg,set]=useState(""),[busy,lock]=useState(false),[secret,key]=useState(""),[code,backup]=useState(""),[done,finish]=useState(false);
 async function submit(e:React.FormEvent<HTMLFormElement>,action:string){
   e.preventDefault();const f=e.currentTarget,d=new FormData(f);if(busy)return;
   if(action==="closeAccount"&&!confirm("탈퇴 후에는 복구할 수 없습니다. 계정을 삭제할까요?"))return;
   lock(true);set("");backup("");
   try{
     const result=await post({action,current:d.get("current"),otp:d.get("otp"),confirm:d.get("confirm")});
     if(action==="closeAccount"){location.replace("/");return}
     f.reset();
     if(result.secret){key(result.secret);return}
     if(result.code){backup(result.code);key("");if(staff)finish(true)}
   }catch(err){set((err as Error).message)}finally{lock(false)}
 }
 const password=<input name="current" type="password" autoComplete="current-password" required placeholder="현재 비밀번호"/>;
 return <details className="aa-box ar-sec" onToggle={e=>{if(!e.currentTarget.open){key("");backup("");set("");e.currentTarget.querySelectorAll("form").forEach(f=>f.reset())}}}>
 <summary>{staff?"운영 계정 2단계 인증"+(enabled||done?" · 사용 중":" · 설정하기"):"계정 복구 및 탈퇴"}</summary>
 {staff?(enabled||done?<p>로그인할 때 인증 앱의 6자리 코드를 입력하세요.</p>:<>
 <p>인증 앱에 설정 키를 직접 등록하세요. 30초 주기의 6자리 코드로 확인하면 적용됩니다.</p>
 {secret&&<><strong>설정 키 · 5분 유효</strong><code>{secret}</code></>}
 <form onSubmit={e=>submit(e,secret?"otpConfirm":"otpStart")}>{password}
 {secret&&<input required name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" placeholder="인증 앱 코드"/>}
 <button disabled={busy}>{secret?"인증 완료":"설정 키 발급"}</button></form>
 {secret&&<button onClick={()=>key("")}>다시 시작</button>}</>):<>
 <p>비밀번호를 잊었을 때 사용할 코드를 발급하세요. 다시 발급하면 이전 코드는 만료됩니다.</p>
 <form onSubmit={e=>submit(e,"recoveryCode")}>{password}<button disabled={busy}>복구 코드 발급</button></form>
 <details><summary>회원 탈퇴</summary><p>프로필·친구·채팅·자유게시판 작성 내용을 삭제하고 계정을 비활성화합니다. 경기·정산·문의·운영 기록 및 백업에는 일부 정보가 남습니다. 무료 게임 포인트는 다시 쓸 수 없습니다.</p>
 <form onSubmit={e=>submit(e,"closeAccount")}>{password}<input required name="confirm" placeholder="회원탈퇴 입력" pattern="회원탈퇴"/><button disabled={busy}>탈퇴 확정</button></form></details></>}
 {code&&<><p>한 번만 표시됩니다. 안전한 곳에 보관하세요. {staff?"인증 앱 분실 시 비밀번호와 함께 입력하면 2단계 인증이 해제됩니다.":""}</p><code>{code}</code><button onClick={()=>backup("")}>보관 완료</button></>}
 <p role="status">{msg}</p></details>
}
