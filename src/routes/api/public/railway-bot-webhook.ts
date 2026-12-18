import { createFileRoute } from "@tanstack/react-router";
// Retired on the website. Do not accept bot updates or send chat messages.
export const Route=createFileRoute("/api/public/railway-bot-webhook")({
  server:{handlers:{POST:()=>new Response(null,{status:410})}}
});
