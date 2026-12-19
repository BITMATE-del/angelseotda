import {createFileRoute} from "@tanstack/react-router";
import {lazy,Suspense} from "react";
import {RailwayTelegramPreview as ArenaWeb} from "@/components/telegram/RailwayTelegramPreview";
const classic=lazy(()=>import("@/components/LegacySiteLobby"));
const web=import.meta.env["VITE_RAILWAY_TELEGRAM_PREVIEW"]==="true";
export const Route = createFileRoute("/")({
  head: () => web?{meta:[
    {title:"엔젤아레나 | ANGEL ARENA"},
    {name:"description",content:"섯다, 도리짓고땡, 로우바둑이를 웹에서 즐겨보세요."},
    {property:"og:title",content:"엔젤아레나 | ANGEL ARENA"},
    {property:"og:description",content:"섯다 · 도리짓고땡 · 바둑이"}
  ]}:({
    meta: [
      { title: "엔젤섯다 ANGEL SUTDA · 프리미엄 온라인 섯다" },
      {
        name: "description",
        content:
          "실시간 온라인 섯다 웹게임 엔젤섯다. 2장·3장 섯다, 38광땡부터 망통까지 정통 족보와 프리미엄 홀덤 테이블에서 즐기세요.",
      },
      { property: "og:title", content: "엔젤섯다 ANGEL SUTDA · 프리미엄 온라인 섯다" },
      {
        property: "og:description",
        content: "정통 화투 족보와 실시간 대전. 지금 엔젤섯다 테이블에 입장하세요.",
      },
    ],
    links: [{ rel: "canonical", href: "https://angel-sd.com/" }],
  }),
  component: Home,
});


function Home(){
 const Classic=classic;
 return web?<ArenaWeb/>:<Suspense fallback={null}><Classic/></Suspense>
}