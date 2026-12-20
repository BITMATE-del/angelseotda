import {AccountBalance} from "./FundingPanel";
import {Recovery} from "./Security";
import { Arena } from "./Arena";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { doriBestMake } from "@/lib/game/dori/doriRules";

interface RailwayWalletView {
  balance:string;locked:string;available:string;
  transactions:Array<{id:string;amount:string;type:string;createdAt:string}>;
  depositEnabled:false;withdrawEnabled:false;settlementEnabled:false;
}
interface AngelAccount {
  portrait?:string;role?:string;
  id: string;
  telegramId: string|null;
  nickname: string;
  balance: string;
  status: string;
}
interface PreviewRoom { id: string; mode: string; title: string; baseBet: string; seats: number; joined: boolean; }
interface PreviewSeat { number: number; nickname: string; isMe: boolean; isOwner: boolean; }
interface PreviewRoomDetail {
  id: string; mode: string; title: string; status: string;
  ownerId: string; baseBet: string; seats: PreviewSeat[];
}
interface PreparedRound {
  id: string; phase: "PREPARING" | "DEALT_PREVIEW"; roundNumber: number;
  playerCount: number; pot: string; realGameStarted: false;
}
interface PrivatePreview {
  roundId: string; phase: "DEALT_PREVIEW"; mySeat: number;
  turnSeat: number; myCards: string[]; playerCount: number;
  acceptsBets: false; passes: number; didPass: boolean;
  previewComplete: boolean; realGameStarted: false;
}
interface PreviewTurnStatus {
  complete:boolean;turnSeat:number|null;mySeat:number;
  activeSeats:number[];foldedSeats:number[];actedSeats:number[];
  previewOnly:true;realSettlement:false;
}
interface MyFinalChoice { mode:string;selected:string[];previewOnly:true; }
type PreviewOutcome={
  status:"WAITING_FOR_PREVIEW_TURNS"|"BLOCKED"|"PREVIEW_RESULT_ONLY";
  passed?:number;players?:number;reason?:string;winnerSeats?:number[];
  realSettlement:false;
};
type SimulatedShowdown={
  status:"WAITING_FOR_SIMULATION"|"WAITING_FOR_BETS"|"BLOCKED"|"CALCULATED";
  reason?:string;pot?:string;fee?:string;
  winnerSeats?:number[];payouts?:Array<{seat:number;amount:string}>;
  realSettlement:false;
};
interface WagerSimulation {
  previewOnly:true;realSettlement:false;mySeat:number;turnSeat:number|null;
  complete:boolean;samplePot:string;sampleCurrentBet:string;
  sampleCredit:string;sampleContributed:string;
  foldedSeats:number[];allInSeats:number[];availableActions:string[];
}
interface BetDryRun {
  previewOnly: true; canExecute: false; monetaryEffects: false;
  isMyTurn: boolean;
  sample: { pot:string; currentBet:string; stageBet:string; hypotheticalBalance:string };
  actions: Array<{ action:string; enabled:boolean; sampleAdditionalAmount:string }>;
}
type Screen = "checking" | "outside" | "ready" | "unavailable" | "error";

/**
 * Staging-only Telegram sign-in preview.
 * Deliberately separated from the Supabase-dependent game UI:
 * successful login does not imply game, wallet or deposit readiness.
 */
export function RailwayTelegramPreview() {
  const [screen, setScreen] = useState<Screen>("checking");
  const [account, setAccount] = useState<AngelAccount | null>(null);
  const [walletView,setWalletView]=useState<RailwayWalletView | null>(null);
  const [walletError,setWalletError]=useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<PreviewRoom[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [roomDetail, setRoomDetail] = useState<PreviewRoomDetail | null>(null);
  const [preparedRound, setPreparedRound] = useState<PreparedRound | null>(null);
  const [privatePreview, setPrivatePreview] = useState<PrivatePreview | null>(null);
  const [betPreview, setBetPreview] = useState<BetDryRun | null>(null);
  const [wagerSimulation,setWagerSimulation] = useState<WagerSimulation | null>(null);
  const [simulatedShowdown,setSimulatedShowdown]=useState<SimulatedShowdown | null>(null);
  const [finalChoice,setFinalChoice] = useState<MyFinalChoice | null>(null);
  const [outcome,setOutcome] = useState<PreviewOutcome | null>(null);
  const [turnStatus,setTurnStatus] = useState<PreviewTurnStatus | null>(null);
  const [chosenCards,setChosenCards] = useState<string[]>([]);
  const [lobbyMessage, setLobbyMessage] = useState("");
  const [roomTitle, setRoomTitle] = useState("엔젤 연습방");
  const [roomMode, setRoomMode] = useState<"SUTDA2" | "SUTDA3" | "DORI">("SUTDA2");
  const [roomBaseBet, setRoomBaseBet] = useState("1000");

  const [signup,setSignup]=useState(false);
  const [showAccount,setShowAccount]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/public/railway-auth",{cache:"no-store",signal:controller.signal})
      .then(async r=>{
        if(r.status===401){setScreen("outside");if(new URLSearchParams(window.location.search).get("ref")){setSignup(true);setShowAccount(true)}return}
        if(!r.ok)throw Error();
        const data=await r.json();
        if(!data.account)throw Error();
        setAccount(data.account);setScreen("ready");
      }).catch(()=>{if(!controller.signal.aborted)setScreen("unavailable")});
    return ()=>controller.abort();
  },[]);

  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
    if(signup && data.get("password")!==data.get("confirm")){setMessage("비밀번호가 일치하지 않습니다.");return}
    setBusy(true);setMessage("");
    try{
      const r=await fetch("/api/public/railway-auth",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:signup?"signup":"login",adult:data.has("adult"),terms:data.get("terms"),login:data.get("login"),...(signup?{confirm:data.get("confirm"),wallet:data.get("wallet"),telegram:data.get("telegram"),referral:data.get("referral")}:{} ),password:data.get("password")})});
      if(r.status===428){location.replace("/admin");return}
      if(signup&&r.status===409&&(await r.json()).error==="CONTACT_USED")throw Error("이미 등록된 지갑주소 또는 텔레그램 아이디입니다. 기존 계정으로 로그인하거나 고객센터에 문의해 주세요.");
      if(signup&&r.status===400){
        const error=(await r.json()).error;
        throw Error(error==="WALLET"?"TRON 지갑주소를 다시 확인해 주세요.":error==="TELEGRAM"?"텔레그램 아이디를 다시 확인해 주세요.":"아이디와 비밀번호, 필수 동의 항목을 확인해 주세요.");
      }
      if(!r.ok)throw Error(r.status===422?"사용할 수 없는 가입코드예요. 확인하거나 비워 주세요.":r.status===409?"이미 사용 중인 아이디입니다.":r.status===429?"잠시 후 다시 시도해 주세요.":r.status===401?"아이디와 비밀번호를 확인해 주세요.":r.status===400?"아이디와 비밀번호 형식을 확인해 주세요.":"서버 연결에 실패했어요. 다시 시도해 주세요.");
      const {account:member}=await r.json();
      setAccount(member);setScreen("ready");setShowAccount(false);
    }catch(e){setMessage(e instanceof Error?e.message:"로그인에 실패했습니다.")}
    finally{setBusy(false)}
  }

  async function refreshOwnWallet() {
    try {
      const res=await fetch("/api/public/railway-wallet",{credentials:"same-origin",cache:"no-store"});
      if(!res.ok) throw new Error("내 포인트 정보를 가져오지 못했습니다.");
      const payload=await res.json() as {wallet:RailwayWalletView};
      setWalletView(payload.wallet);
      setWalletError("");
    }catch(e){setWalletError(e instanceof Error?e.message:"지갑 조회 실패");}
  }

  async function refreshRooms() {
    try {
      const response = await fetch("/api/public/railway-rooms", {
        credentials: "same-origin", cache: "no-store",
      });
      if (!response.ok) throw new Error("대기방 목록을 가져오지 못했습니다.");
      const result = await response.json() as { rooms?: PreviewRoom[] };
      setRooms(result.rooms ?? []);
    } catch (error) {
      setLobbyMessage(error instanceof Error ? error.message : "대기방 조회 실패");
    }
  }

  async function refreshRoomDetail(roomId: string) {
    try {
      const response = await fetch(`/api/public/railway-rooms?roomId=${encodeURIComponent(roomId)}`, {
        credentials: "same-origin", cache: "no-store",
      });
      if (!response.ok) throw new Error("방 좌석을 확인할 수 없습니다.");
      const data = await response.json() as {
        room: PreviewRoomDetail; preparedRound: PreparedRound | null;
        privatePreview: PrivatePreview | null; betPreview: BetDryRun | null;
        finalChoice: MyFinalChoice | null;outcome:PreviewOutcome | null;
        turnStatus:PreviewTurnStatus | null;
        wagerSimulation:WagerSimulation | null;
        simulatedShowdown:SimulatedShowdown | null;
      };
      setRoomDetail(data.room);
      setPreparedRound(data.preparedRound);
      setPrivatePreview(data.privatePreview);
      setBetPreview(data.betPreview);
      setWagerSimulation(data.wagerSimulation);
      setSimulatedShowdown(data.simulatedShowdown);
      setFinalChoice(data.finalChoice);
      setOutcome(data.outcome);
      setTurnStatus(data.turnStatus);
      // Polling must not erase an unsubmitted local final-hand choice.
      if (data.finalChoice) setChosenCards(data.finalChoice.selected);
      setSelectedRoomId(roomId);
    } catch (error) {
      setRoomDetail(null);
      setPreparedRound(null);
      setPrivatePreview(null);
      setBetPreview(null);
      setWagerSimulation(null);
      setSimulatedShowdown(null);
      setFinalChoice(null);
      setOutcome(null);
      setTurnStatus(null);
      setChosenCards([]);
      setLobbyMessage(error instanceof Error ? error.message : "좌석 조회 실패");
    }
  }

  useEffect(() => {
    if (screen !== "ready") return;
    void refreshRooms();
  }, [screen]);

  // Keep every participant's turn, folds, final choice and winner preview
  // synchronized without trusting client-side game state.
  useEffect(() => {
    if(screen!=="ready" || !selectedRoomId) return;
    const timer=window.setInterval(()=>{
      if(!document.hidden && !busy)void refreshRoomDetail(selectedRoomId);
    },5000);
    return ()=>window.clearInterval(timer);
  },[screen,selectedRoomId,busy]);

  useEffect(()=>{setChosenCards([]);},[selectedRoomId]);

  async function roomAction(payload: Record<string, string>) {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/public/railway-rooms", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("방 생성·입장에 실패했습니다.");
      const data = await response.json() as { roomId?: string; seatNumber?: number };
      setLobbyMessage(payload['action'] === "leave"
        ? "대기방에서 나왔습니다."
        : `대기방에 ${data.seatNumber ?? "-"}번 좌석으로 입장했습니다. 게임은 아직 시작할 수 없습니다.`);
      await refreshRooms();
      if (payload['action'] === "leave") {
        setSelectedRoomId(null);
        setRoomDetail(null);
        setPreparedRound(null);
        setPrivatePreview(null);
        setBetPreview(null);
        setFinalChoice(null);
        setOutcome(null);
        setChosenCards([]);
      } else if (payload['action'] === "join" && payload['roomId']) {
        await refreshRoomDetail(payload['roomId']);
      } else if (payload['action'] === "create" && data.roomId) {
        await refreshRoomDetail(data.roomId);
      } else if (payload['action'] === "prepare" && payload['roomId']) {
        await refreshRoomDetail(payload['roomId']);
        setLobbyMessage("라운드 준비가 완료됐습니다. 실제 베팅과 정산은 아직 불가합니다.");
      } else if (payload['action'] === "dealPreview" && payload['roomId']) {
        await refreshRoomDetail(payload['roomId']);
        setLobbyMessage("테스트 카드가 비공개로 배분됐습니다. 실제 게임 시작은 아닙니다.");
      } else if (payload['action']==="startWagerSimulation" && payload['roomId']) {
        await refreshRoomDetail(payload['roomId']);
        setLobbyMessage("가상 베팅 시험이 시작됐습니다. 실제 포인트는 변하지 않습니다.");
      } else if (payload['action']==="wagerSimulationAction" && payload['roomId']) {
        await refreshRoomDetail(payload['roomId']);
        setLobbyMessage("가상 베팅 결과가 기록됐습니다. 실제 차감은 없습니다.");
      } else if (["previewPass","previewCheck","previewFold"].includes(payload['action'] ?? "") && payload['roomId']) {
        await refreshRoomDetail(payload['roomId']);
        setLobbyMessage("테스트 턴을 넘겼습니다. 실제 베팅은 이루어지지 않았습니다.");
      }
    } catch (error) {
      setLobbyMessage(error instanceof Error ? error.message : "입장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function submitFinalHand() {
    if(busy || !selectedRoomId || finalChoice || !roomDetail) return;
    setBusy(true);
    try{
      const response=await fetch("/api/public/railway-rooms",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"content-type":"application/json"},
        body:JSON.stringify({action:"chooseFinal",roomId:selectedRoomId,chosen:chosenCards}),
      });
      if(!response.ok)throw new Error("선택한 패를 확인할 수 없습니다. 카드 선택을 확인해 주세요.");
      await refreshRoomDetail(selectedRoomId);
      setLobbyMessage("최종 패 선택이 서버에 저장됐습니다. 실제 정산은 진행되지 않습니다.");
    }catch(error){
      setLobbyMessage(error instanceof Error?error.message:"최종 패 선택 실패");
    }finally{setBusy(false);}
  }

  function toggleFinalCard(cardId:string){
    if(finalChoice || !roomDetail)return;
    const max=roomDetail.mode==="DORI"?3:2;
    setChosenCards(old=>old.includes(cardId)?old.filter(x=>x!==cardId):
      old.length<max?[...old,cardId]:old);
  }

  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/public/railway-auth", {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("로그아웃 실패");
      window.location.replace("/");
    } catch {
      setMessage("로그아웃에 실패했습니다. 다시 시도해 주세요.");
      setShowAccount(true);
    } finally {
      setBusy(false);
    }
  }

  const visibleRooms = rooms.filter(r=>roomMode==="DORI"?r.mode==="DORI":r.mode==="SUTDA2"||r.mode==="SUTDA3");
  const access=<div className="aa-access">
    {screen==="checking"?<p>로그인 확인 중…</p>:account?<><h2>{account.nickname}님</h2><AccountBalance key={account.id}/>
      <div className="af-links">
       <button type="button" onClick={()=>{setShowAccount(false);location.hash="me"}}>마이페이지</button>
       <button type="button" onClick={()=>{setShowAccount(false);location.hash="me/wallet"}}>충전·내역</button>
       <button type="button" onClick={()=>{setShowAccount(false);location.hash="me/support"}}>고객센터</button>
       <button type="button" disabled={busy} onClick={()=>void signOut()}>로그아웃</button>
      </div>
      {message&&<p role="alert">{message}</p>}</>:
    <form onSubmit={submit} key={String(signup)} onInput={e=>{const f=e.currentTarget;const confirm=f.elements.namedItem("confirm") as HTMLInputElement|null;if(confirm)confirm.setCustomValidity(confirm.value&&confirm.value!==(f.elements.namedItem("password") as HTMLInputElement).value?"비밀번호가 일치하지 않습니다.":"")}}>
      <h2>{signup?"회원가입":"로그인"}</h2>
      <label>아이디<input name="login" required minLength={signup?6:4} pattern={signup?"[a-zA-Z0-9_]{6,20}":"[a-zA-Z0-9_]{4,20}"} placeholder={signup?"영문, 숫자, 밑줄 6~20자":"아이디 입력"} autoCapitalize="none" autoComplete="username" maxLength={20}/></label>
      <label>비밀번호<input type="password" name="password" required minLength={8} maxLength={128} placeholder="8자 이상" autoComplete={signup?"new-password":"current-password"}/></label>
      {signup&&<label>비밀번호 확인<input type="password" name="confirm" maxLength={128} placeholder="한 번 더 입력해 주세요" required autoComplete="new-password"/></label>}
      {signup&&<label>지갑주소<input name="wallet" required autoComplete="off" spellCheck={false} autoCapitalize="none" pattern="T[1-9A-HJ-NP-Za-km-z]{33}" title="T로 시작하는 34자 TRON 주소" placeholder="본인 TRON 주소 (TRC20)"/></label>}
      {signup&&<label>텔레그램 아이디<input name="telegram" required autoComplete="off" spellCheck={false} autoCapitalize="none" pattern="@?[a-zA-Z][a-zA-Z0-9_]{4,31}" title="영문으로 시작하는 영문, 숫자, 밑줄 5~32자" placeholder="@username"/></label>}
      {signup&&<label>가입코드 (선택)<input name="referral" pattern="[A-Za-z0-9_]{4,20}" maxLength={20} placeholder="받은 코드가 있다면 입력해 주세요" defaultValue={typeof window==="undefined"?"":new URLSearchParams(window.location.search).get("ref")??""}/><small>가입 후에는 코드를 변경할 수 없어요.</small></label>}
      {signup&&<section style={{fontSize:14,lineHeight:1.6,textAlign:"left",marginBlock:12}}>
        <p>지갑주소와 텔레그램 아이디는 각각 한 계정에만 등록할 수 있습니다. 두 항목은 회원 정보로 저장되며 탈퇴 시 삭제됩니다.</p>
        <details><summary>이용약관 · 2026.12.19</summary>
          <p>엔젤아레나는 만 19세 이상을 대상으로 하는 게임 서비스입니다. 점검 중에는 접속이 제한될 수 있습니다.</p>
          <p>타인 사칭, 계정 공유, 부정 플레이, 욕설과 개인정보 게시를 금지합니다. 위반 시 채팅 또는 계정 이용이 제한될 수 있습니다. 신고와 이의 신청은 마이페이지 고객센터에서 접수합니다.</p>
          <p>충전과 포인트전은 하나의 보유잔액을 사용합니다. 포인트는 게임 전용이며 출금·환전할 수 없습니다. 포인트전에서 단독 승리 시 팟에서 3.3%를 차감하며, 도중 퇴장해도 판은 자동 진행됩니다.</p>
        </details>
        <label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" name="adult" required style={{width:18,height:18,margin:0}}/>만 19세 이상입니다 (필수)</label>
        <label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" name="terms" value="web-20261219" required style={{width:18,height:18,margin:0}}/>이용약관에 동의합니다 (필수)</label>
      </section>}
      {signup&&<p className="ar-match" aria-live="polite">비밀번호가 일치하지 않습니다.</p>}
      <button disabled={busy} className="aa-go">{busy?"처리 중…":signup?"가입하고 시작하기":"로그인"}</button>
      <button type="button" disabled={busy} onClick={()=>{setSignup(!signup);setMessage("")}}>{signup?"기존 계정으로 로그인":"회원가입"}</button>
    </form>}
    {!account&&!signup&&<Recovery/>}
    {message&&<p role="alert">{message}</p>}
    </div>;
  return (
    <Arena logout={signOut} user={account} signedIn={!!account} identity={account?.nickname ?? "로그인"} busy={busy} choose={dori=>{setRoomMode(dori?"DORI":"SUTDA2");setLobbyMessage("")}}
      signup={()=>{setMessage("");setSignup(true);setShowAccount(true)}} accountPanel={showAccount?access:null} toggleAccount={()=>{setMessage("");setSignup(false);setShowAccount(v=>!v)}}>
      <section className="panel-surface gold-frame w-full max-w-sm space-y-5 rounded-2xl p-5 text-center">
        {!account&&access}
        {screen === "ready" && account && (
          <>
            <p className="text-lg font-semibold">{account.nickname}님</p>
            <p className="text-sm text-muted-foreground">계정 잔액</p>
            <p className="font-display text-2xl text-gold">{account.balance} P</p>
            <div className="space-y-2 rounded-lg border border-white/10 p-3 text-left">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Railway 지갑</h2>
                <Button variant="table" size="sm" disabled={busy}
                  onClick={()=>void refreshOwnWallet()}>내역 조회</Button>
              </div>
              {walletError && <p role="alert" className="text-xs">{walletError}</p>}
              {walletView && (
                <>
                  <p className="text-xs">총잔액 {walletView.balance}P · 잠금 {walletView.locked}P · 사용가능 {walletView.available}P</p>
                  <p className="text-xs text-muted-foreground">연습에서는 보유잔액이 변동되지 않습니다.</p>
                  {walletView.transactions.length===0 ?
                    <p className="text-xs text-muted-foreground">거래 기록이 없습니다.</p> :
                    walletView.transactions.map(tx=>(
                      <div className="flex justify-between gap-2 text-xs" key={tx.id}>
                        <span>{tx.type}</span><span>{tx.amount}P</span>
                      </div>
                    ))}
                </>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              연습 대기방에서는 실제 포인트가 변하지 않아요.
            </p>
            <div className="space-y-3 rounded-xl border border-white/10 p-3 text-left">
              <h2 className="text-center font-semibold">연습 대기방</h2>
              <label className="block text-xs">게임 종류
                <select value={roomMode} onChange={(e) => setRoomMode(e.target.value as typeof roomMode)}
                  className="mt-1 w-full rounded-md border border-white/20 bg-background p-2">
                  {roomMode==="DORI"?<option value="DORI">도리짓고땡</option>:<>
                  <option value="SUTDA2">2장 섯다</option>
                  <option value="SUTDA3">3장 섯다</option></>}
                </select>
              </label>
              <label className="block text-xs">방 이름
                <input value={roomTitle} onChange={(e) => setRoomTitle(e.target.value)}
                  maxLength={80} className="mt-1 w-full rounded-md border border-white/20 bg-background p-2" />
              </label>
              <label className="block text-xs">표시용 기본 베팅액 (실제 차감 없음)
                <input value={roomBaseBet} onChange={(e) => setRoomBaseBet(e.target.value)}
                  inputMode="decimal" className="mt-1 w-full rounded-md border border-white/20 bg-background p-2" />
              </label>
              <Button className="w-full" variant="gold" disabled={busy}
                onClick={() => void roomAction({ action: "create", mode: roomMode,
                  title: roomTitle, baseBet: roomBaseBet })}>
                대기방 만들기
              </Button>
              <Button className="w-full" variant="table" disabled={busy}
                onClick={() => void refreshRooms()}>목록 새로고침</Button>
              {lobbyMessage && <p role="status" className="text-xs">{lobbyMessage}</p>}
              {visibleRooms.length === 0 && <p className="text-center text-xs text-muted-foreground">열린 방이 없어요. 첫 방을 만들어 보세요.</p>}
              {visibleRooms.map((room) => <div key={room.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/10 p-2">
                <div className="min-w-0 text-xs">
                  <p className="truncate font-semibold">{room.title}</p>
                  <p>{room.mode==="DORI"?"도리짓고땡":room.mode==="SUTDA2"?"2장 섯다":"3장 섯다"} · {room.seats}명 · 기본 {room.baseBet}P</p>
                </div>
                <Button variant="table" disabled={busy || room.joined}
                  onClick={() => void roomAction({ action: "join", roomId: room.id })}>
                  {room.joined ? "입장됨" : "입장"}
                </Button>
                {room.joined && (
                  <Button variant="table" disabled={busy}
                    onClick={() => void refreshRoomDetail(room.id)}>좌석 보기</Button>
                )}
              </div>)}
              {selectedRoomId && roomDetail && (roomDetail.mode==='DORI')===(roomMode==='DORI') && (
                <div className="space-y-2 rounded-xl border border-white/20 p-3">
                  <h3 className="text-sm font-semibold">{roomDetail.title} · 대기실</h3>
                  <p className="text-xs text-muted-foreground">
                    카드 공개·게임 시작·베팅은 아직 비활성화되어 있습니다.
                  </p>
                  {roomDetail.seats.map(seat => (
                    <div key={seat.number} className="flex justify-between text-xs">
                      <span>{seat.number}번 좌석 · {seat.nickname}{seat.isMe ? " (나)" : ""}</span>
                      <span>{seat.isOwner ? "방장" : "대기 중"}</span>
                    </div>
                  ))}
                  {preparedRound?.phase === "PREPARING" &&
                    roomDetail.ownerId === account.id && (
                    <Button variant="gold" className="w-full" disabled={busy}
                      onClick={() => void roomAction({ action: "dealPreview", roomId: selectedRoomId })}>
                      비공개 카드 배분 시험 (포인트 차감 없음)
                    </Button>
                  )}
                  {privatePreview && (
                    <div className="space-y-2 rounded-lg border border-white/20 p-3">
                      <p className="text-xs font-semibold">내 카드 — {privatePreview.mySeat}번 좌석</p>
                      <div className="flex flex-wrap gap-2">
                        {privatePreview.myCards.map((id, i) => (
                          <img key={i} src={`/cards/hwatu/base/${id}.png`} alt={`내 카드 ${i + 1}`}
                            className="h-24 w-auto rounded-md" />
                        ))}
                      </div>
                      {turnStatus && (
                        <>
                          <p className="text-xs text-muted-foreground">
                            현재 턴: {turnStatus.turnSeat===null?"종료":turnStatus.turnSeat+"번"} ·
                            행동 완료 {turnStatus.actedSeats.length}/{privatePreview.playerCount}명
                          </p>
                          {turnStatus.foldedSeats.length>0 && (
                            <p className="text-xs">다이한 좌석: {turnStatus.foldedSeats.join(", ")}번</p>
                          )}
                          {turnStatus.complete ? (
                            <p role="status" className="text-xs">테스트 턴이 종료됐습니다. 실제 정산은 진행하지 않습니다.</p>
                          ) : turnStatus.mySeat===turnStatus.turnSeat ? (
                            <div className="grid grid-cols-2 gap-2">
                              <Button variant="gold" disabled={busy}
                                onClick={() => void roomAction({
                                  action:"previewCheck",roomId:selectedRoomId,
                                  requestId:crypto.randomUUID(),
                                })}>체크 (포인트 변동 없음)</Button>
                              <Button variant="table" disabled={busy}
                                onClick={() => void roomAction({
                                  action:"previewFold",roomId:selectedRoomId,
                                  requestId:crypto.randomUUID(),
                                })}>다이 (포인트 변동 없음)</Button>
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">다른 참가자의 턴을 기다리는 중입니다.</p>
                          )}
                        </>
                      )}
                      <p className="text-xs text-muted-foreground">
                        다른 회원 카드는 공개되지 않습니다. 베팅과 정산은 비활성화되어 있습니다.
                      </p>
                      {(roomDetail.mode==="SUTDA3" ||
                        (roomDetail.mode==="DORI" && doriBestMake(privatePreview.myCards).made)) && (
                        <div className="space-y-2 rounded-lg border border-white/10 p-2">
                          <p className="text-xs font-semibold">
                            {roomDetail.mode==="SUTDA3"?"승부패 2장 선택":"짓기 3장 선택"}
                          </p>
                          {finalChoice ? (
                            <p role="status" className="text-xs">
                              최종 선택 저장됨: {finalChoice.selected.join(", ")}
                            </p>
                          ) : (
                            <>
                              <div className="flex flex-wrap gap-2">
                                {privatePreview.myCards.map(id=>(
                                  <button key={id} type="button"
                                    aria-pressed={chosenCards.includes(id)}
                                    className={`rounded border px-2 py-1 text-xs ${chosenCards.includes(id)?"border-amber-300":"border-white/20"}`}
                                    onClick={()=>toggleFinalCard(id)}>{id}</button>
                                ))}
                              </div>
                              <Button variant="gold" disabled={busy ||
                                chosenCards.length!==(roomDetail.mode==="DORI"?3:2)}
                                onClick={()=>void submitFinalHand()} className="w-full">
                                최종 패 확정 (정산 없음)
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                      {roomDetail.mode==="DORI" && !doriBestMake(privatePreview.myCards).made && (
                        <p className="text-xs">짓기 가능한 조합이 없어 황으로 자동 판정합니다. 선택은 필요하지 않습니다.</p>
                      )}
                      {outcome && (
                        <div role="status" className="rounded-lg border border-white/10 p-2 text-xs">
                          <p className="font-semibold">게임 결과 계산 시험 (정산 없음)</p>
                          {outcome.status==="PREVIEW_RESULT_ONLY" ? (
                            <p>예비 승리 좌석: {outcome.winnerSeats?.join(", ")}번 · 포인트 지급 없음</p>
                          ): outcome.status==="BLOCKED" ? (
                            <p>결과 보류: {outcome.reason} · 재경기/최종 선택 검토 필요</p>
                          ): (
                            <p>참가자 턴 완료 대기: {outcome.passed}/{outcome.players}</p>
                          )}
                        </div>
                      )}
                      <div className="space-y-2 rounded-lg border border-white/10 p-3">
                        <h4 className="text-sm font-semibold">베팅 진행 시험</h4>
                        <p className="text-xs text-muted-foreground">
                          별도 가상 잔액만 사용합니다. 실제 회원 지갑·POT·원장은 변경되지 않습니다.
                        </p>
                        {!wagerSimulation && roomDetail.ownerId===account.id && (
                          <Button variant="gold" className="w-full" disabled={busy}
                            onClick={()=>void roomAction({
                              action:"startWagerSimulation",roomId:selectedRoomId,
                            })}>가상 베팅 시작</Button>
                        )}
                        {wagerSimulation && (
                          <>
                            <p className="text-xs">
                              가상 POT {wagerSimulation.samplePot}P · 기준 베팅 {wagerSimulation.sampleCurrentBet}P
                            </p>
                            <p className="text-xs">
                              내 가상 잔액 {wagerSimulation.sampleCredit}P · 내 베팅 {wagerSimulation.sampleContributed}P
                            </p>
                            <p className="text-xs">
                              {wagerSimulation.complete?"가상 베팅 구간 종료":
                                `현재 차례: ${wagerSimulation.turnSeat}번 좌석`}
                            </p>
                            {wagerSimulation.foldedSeats.length>0 && (
                              <p className="text-xs">다이: {wagerSimulation.foldedSeats.join(", ")}번 좌석</p>
                            )}
                            {wagerSimulation.availableActions.length>0 && (
                              <div className="grid grid-cols-2 gap-2">
                                {wagerSimulation.availableActions.map(action=>(
                                  <Button key={action} variant="table" disabled={busy}
                                    onClick={()=>void roomAction({
                                      action:"wagerSimulationAction",
                                      roomId:selectedRoomId,
                                      wagerAction:action,requestId:crypto.randomUUID(),
                                    })}>{({
                                      die:"다이",check:"체크",call:"콜",ping:"삥",
                                      ttadang:"따당",half:"하프",quarter:"쿼터",
                                      all_in:"올인",
                                    } as Record<string,string>)[action]??action}</Button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      {simulatedShowdown && wagerSimulation?.complete && (
                        <div className="space-y-2 rounded-lg border border-white/10 p-3">
                          <h4 className="text-sm font-semibold">가상 베팅 정산 계산</h4>
                          {simulatedShowdown.status==="CALCULATED" ? (
                            <>
                              <p className="text-xs">가상 POT {simulatedShowdown.pot}P · 계산 수수료 {simulatedShowdown.fee}P</p>
                              <p className="text-xs">예비 승리 좌석: {simulatedShowdown.winnerSeats?.join(", ")}번</p>
                              {simulatedShowdown.payouts?.map(p=>(
                                <p className="text-xs" key={p.seat}>{p.seat}번 좌석 가상 지급 {p.amount}P</p>
                              ))}
                            </>
                          ):simulatedShowdown.status==="BLOCKED" ? (
                            <p className="text-xs">정산 계산 보류: {simulatedShowdown.reason} · 패 선택·재경기 검토 필요</p>
                          ):(
                            <p className="text-xs">가상 베팅 완료 후 결과를 계산합니다.</p>
                          )}
                          <p className="text-xs text-muted-foreground">계산 결과만 표시하며 실제 회원 지갑에는 지급하지 않습니다.</p>
                        </div>
                      )}
                      {betPreview && (
                        <div className="space-y-2 rounded-lg border border-white/10 p-2">
                          <p className="text-xs font-semibold">베팅 금액 계산 시험 · 실제 차감 없음</p>
                          <p className="text-xs text-muted-foreground">
                            가상 POT {betPreview.sample.pot}P · 가상 잔액 {betPreview.sample.hypotheticalBalance}P
                          </p>
                          <p className="text-xs text-muted-foreground">
                            아래 금액은 계산 예시이며 실제 포인트나 베팅 가능 여부가 아닙니다.
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            {betPreview.actions.map(option => (
                              <div key={option.action}
                                className="rounded-md border border-white/10 px-2 py-1 text-xs">
                                <div>{option.action}</div>
                                <div>{option.enabled ? option.sampleAdditionalAmount+"P" : "예시 조건 불충족"}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {preparedRound && (
                    <div role="status" className="rounded-lg border border-white/10 p-2 text-xs">
                      <p>라운드 #{preparedRound.roundNumber} · 참가자 {preparedRound.playerCount}명</p>
                      <p>{preparedRound.phase === "DEALT_PREVIEW" ? "비공개 카드 배분 완료" : "라운드 준비 완료"}
                        (실제 게임 시작 전) · POT {preparedRound.pot}P</p>
                    </div>
                  )}
                  {roomDetail.ownerId === account.id && roomDetail.seats.length >= 2 && !preparedRound && (
                    <Button variant="gold" className="w-full" disabled={busy}
                      onClick={() => void roomAction({ action: "prepare", roomId: selectedRoomId })}>
                      라운드 준비 (포인트 차감 없음)
                    </Button>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="table" disabled={busy}
                      onClick={() => void refreshRoomDetail(selectedRoomId)}>좌석 새로고침</Button>
                    <Button variant="table" disabled={busy || !!preparedRound || !roomDetail.seats.some(s => s.isMe)}
                      onClick={() => void roomAction({ action: "leave", roomId: selectedRoomId })}>
                      방 나가기
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <Button className="h-11 w-full" variant="table" onClick={() => void signOut()} disabled={busy}>
              {busy ? "로그아웃 중…" : "로그아웃"}
            </Button>
          </>
        )}
      </section>
    </Arena>
  );
}
