export async function request(body:object){
 const read=["inbox","list","lobby","history","people","report","overview"].includes((body as any).action);
 let res:Response;
 for(let attempt=0;;attempt++){
 try{
 res=await fetch("/api/public/arena",{method:"POST",signal:AbortSignal.timeout(read?5000:12000),cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(res.status<502||attempt||!read)break;
 }catch{if(!read||attempt||!navigator.onLine)throw Error(read?"연결이 지연되고 있어요. 잠시 후 다시 확인해 주세요.":"처리 결과를 확인하지 못했어요. 내역을 먼저 확인해 주세요.")}
 await new Promise(done=>setTimeout(done,350+Math.random()*300))
 }
 if(res.status===401)throw Error("로그인이 만료됐어요. 새로고침 후 다시 로그인하세요.");
 if(res.status===403)throw Error("접근 권한이 없습니다.");
 if(res.status===409){
   const code=(await res.json()).error;
   const hints:Record<string,string>={FX_CHANGED:"시세가 바뀌었어요. 새 적립액을 확인한 후 다시 신청해 주세요.",FX_UNAVAILABLE:"원화 시세 확인이 지연되고 있어요. 잠시 후 다시 시도해 주세요.",WALLET_CHANGED:"잔액이나 처리 상태가 바뀌었습니다. 새로고침 후 다시 확인해 주세요.",HELD_POINTS:"예약된 포인트를 제외한 이용 가능 잔액을 확인해 주세요.",FROZEN:"포인트 이용이 동결되었습니다. 고객센터에 문의해 주세요.",INVALID_AMOUNT:"충전 수량과 환산율을 다시 확인해 주세요.",PENDING_EXISTS:"확인 중인 충전 신청이 있습니다.",ADDRESS_ALREADY_ASSIGNED:"이미 등록된 주소 또는 회원입니다.",INSUFFICIENT:"이용 가능 잔액이 부족합니다. 등급별 입장 잔액을 확인해 주세요.",ALREADY_PLAYING:"다른 포인트전이 진행 중입니다.",NOT_CONFIGURED:"자동 충전 준비 중입니다.",ADDRESS_NOT_ASSIGNED:"충전 주소 등록이 필요합니다.",SEATED:"이미 같은 게임의 방에 참여 중입니다.",NOT_READY:"두 명 이상 준비하면 자동 시작됩니다.",RATE:"잠시 후 다시 시도하세요.",TAKEN:"이미 사용 중인 이름입니다.",PASSWORD:"방 비밀번호가 일치하지 않습니다.",MAINTENANCE:"현재 점검 중인 게임입니다."};
   throw Error(hints[code]??"입력 내용과 현재 방 상태를 확인하세요.");
 }
 if(!res.ok)throw Error("서버에 연결할 수 없어요. 잠시 후 다시 시도하세요.");
 return res.json();
}


