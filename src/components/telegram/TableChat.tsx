import {useEffect,useRef,useState} from "react";
import {request} from "./requests";

export type TableMessage={id:string|number;name:string;body:string};
export function TableChat({roomId,game,messages,refresh,muted,toggle}:{
 roomId:string;game:number;messages:TableMessage[];refresh:()=>Promise<void>;muted:boolean;toggle:()=>void;
}){
 const [draft,edit]=useState(""),[pending,setPending]=useState(false),[error,report]=useState("");
 const lock=useRef(false),input=useRef<HTMLInputElement>(null);
 useEffect(()=>{
   const v=window.visualViewport;
   let frame=0;
   const sync=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
     if(!input.current||input.current!==document.activeElement)return;
     const rect=input.current.getBoundingClientRect();
     if(rect.bottom>(v?.height??innerHeight)+(v?.offsetTop??0)-12||rect.top<(v?.offsetTop??0))input.current.scrollIntoView({block:"center"})
   })};
   v?.addEventListener("resize",sync);window.addEventListener("orientationchange",sync);
   return ()=>{cancelAnimationFrame(frame);v?.removeEventListener("resize",sync);window.removeEventListener("orientationchange",sync)}
 },[]);
 function back(){const el=input.current;el?.blur();setTimeout(()=>el?.closest(".seat-table")?.querySelector(".decision,.ready-strip")?.scrollIntoView({block:"center"}),250)}
 async function post(body:string,typed=false){
   if(lock.current||muted||!body.trim())return;
   lock.current=true;setPending(true);report("");
   try{
     await request({action:"say",game,id:roomId,body:body.trim()});
     if(typed)edit(value=>value===body?"":value);
     void refresh();
   }catch(e){report((e as Error).message)}
   finally{lock.current=false;setPending(false)}
 }
 return <section className="table-chat" aria-label="테이블 채팅">
  <div className="chat-head"><strong>테이블 채팅</strong>
   <button type="button" onClick={toggle}>{muted?"채팅 켜기":"채팅 숨기기"}</button>
  </div>
  {!muted&&<>
   <div className="chat-latest" aria-live="polite" aria-relevant="additions">
    {messages.length?messages.slice(-2).map(m=><p key={m.id}><b>{m.name}</b> {m.body}</p>):<p>이 방의 참가자와 대화해 보세요.</p>}
   </div>
   <form onSubmit={e=>{e.preventDefault();void post(draft,true)}}>
    <input ref={input} maxLength={100} value={draft} aria-label="채팅 메시지" placeholder="메시지 입력" autoComplete="off" enterKeyHint="send"
     onKeyDown={e=>{if(e.key==="Enter"&&e.nativeEvent.isComposing)e.preventDefault()}} onChange={e=>edit(e.target.value)}/>
    <button disabled={pending||!draft.trim()}>전송</button>
   </form>
   <button className="chat-back" type="button" onClick={back}>키보드 닫고 게임으로</button>
   {error&&<p role="alert">{error}</p>}
   <div className="chat-quick">{["반가워요","나이스","👏","😮","한 판 더","수고했어요"].map(x=>
    <button type="button" key={x} disabled={pending} onClick={()=>void post(x)}>{x}</button>)}</div>
   {!!messages.length&&<details><summary>최근 대화 {messages.length}개</summary><div className="chat-log">
    {messages.slice().reverse().map(m=><p key={m.id}><b>{m.name}</b> {m.body}</p>)}
   </div></details>}
  </>}
 </section>
}

