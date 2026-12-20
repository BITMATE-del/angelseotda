import { createFileRoute } from "@tanstack/react-router";

/**
 * Isolated Railway login API. Legacy Supabase-powered UI remains unchanged.
 * No public traffic should be routed here until the entire game API is migrated.
 */
function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(data, { status, headers: {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...(headers ?? {})
  } });
}
function previewEnabled() {
  return process.env['BACKEND_MODE'] === "railway_postgres_production"
    && process.env['RAILWAY_ENVIRONMENT_NAME'] === "production"
    && process.env['ARENA_WEB_ENABLED'] === "true";
}
function hidden() {
  return json({ error: "NOT_FOUND" }, 404);
}
export const Route = createFileRoute("/api/public/railway-auth")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!previewEnabled()) return hidden();
        const { isSameOriginPost, webLogin, securityAction, cookieHeader, tokenFromCookie, changePassword, clearCookieHeader } =
          await import("@/lib/railway/session.server");
        if (!isSameOriginPost(request)) return json({ error: "INVALID_ORIGIN" }, 403);
        if (Number(request.headers.get("content-length") ?? "0") > 6000)
          return json({ error: "TOO_LARGE" }, 413);
        const body=await request.json().catch(()=>null);
        if(!body||typeof body!=="object")return json({error:"INPUT"},400);
        try{
          if(["recover","recoveryCode","closeAccount"].includes(body.action)){
            const result=await securityAction(request,body);
            return json(result,200,body.action==="closeAccount"?{"Set-Cookie":clearCookieHeader()}:{})
          }
          if(body.action==="password"){
            const existing=tokenFromCookie(request.headers.get("cookie"));
            if(!existing)return json({},401);
            await changePassword(existing,body.current,body.next);
            return json({ok:true},200,{"Set-Cookie":clearCookieHeader()});
          }
          const {account,token}=await webLogin(request,body);
          return json({ok:true,account},200,{"Set-Cookie":cookieHeader(token)});
        }catch(error){
          const reason=error instanceof Error?error.message:"";
          if(reason==="CONTACT_USED")return json({error:reason},409);
          if(reason==="PENDING")return json({error:"PENDING"},409);
          if(reason==="WALLET"||reason==="TELEGRAM")return json({error:reason},400);
          if(reason==="REFERRAL")return json({error:"REFERRAL"},422);
          const status=reason==="TAKEN"?409:reason==="LIMIT"?429:reason==="INPUT"?400:reason==="DENIED"?401:503;
          return json({error:"WEB_AUTH_FAILED"},status);
        }
      },
      GET: async ({ request }) => {
        if (!previewEnabled()) return hidden();
        const { tokenFromCookie, getRailwaySession } =
          await import("@/lib/railway/session.server");
        const token = tokenFromCookie(request.headers.get("cookie"));
        if (!token) return json({ authenticated: false }, 401);
        try {
          const account = await getRailwaySession(token);
          return account
            ? json({ authenticated: true, account })
            : json({ authenticated: false }, 401);
        } catch {
          return json({ error: "SESSION_UNAVAILABLE" }, 503);
        }
      },
      DELETE: async ({ request }) => {
        if (!previewEnabled()) return hidden();
        const { tokenFromCookie, revokeRailwaySession, clearCookieHeader, webOrigin } =
          await import("@/lib/railway/session.server");
        // Revoke is state-changing; origin required, no JSON body needed.
        const origin = request.headers.get("origin");
        if (!origin || !webOrigin(request)) return json({ error: "INVALID_ORIGIN" }, 403);
        const token = tokenFromCookie(request.headers.get("cookie"));
        if (token) await revokeRailwaySession(token);
        return json({ ok: true }, 200, { "Set-Cookie": clearCookieHeader() });
      }
    }
  }
});


