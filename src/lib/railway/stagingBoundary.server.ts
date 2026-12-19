/**
 * Fail-closed Railway staging perimeter. This runs BEFORE TanStack Start,
 * including server functions, API routes and SSR loaders. A browser-only
 * route gate is NOT an authorization boundary.
 *
 * The legacy app remains intact for non-staging production deployment.
 */
export const STAGING_PAGE_PATH = "/";
const STAGING_ENDPOINTS = new Set([
  "/api/public/railway-auth",
  "/api/public/arena",
]);
const STATIC_PREFIXES = ["/assets/","/_build/","/brand/","/cards/","/fonts/"];
const STATIC_FILES = new Set(["/favicon.png","/robots.txt"]);
const READ_METHODS = new Set(["GET","HEAD"]);

export function isRailwayIsolatedStaging(environment:NodeJS.ProcessEnv):boolean{
  return environment['BACKEND_MODE']==="railway_postgres_production" &&
    environment['RAILWAY_ENVIRONMENT_NAME']==="production";
}
export type StagingDecision="ALLOW"|"REDIRECT"|"DENY";
export function classifyStagingRequest(pathname:string,method:string):StagingDecision{
  if((pathname==="/telegram"||pathname==="/auth")&&READ_METHODS.has(method))return "REDIRECT";
  if(pathname==="/admin"&&READ_METHODS.has(method))return "ALLOW";
  if(STAGING_ENDPOINTS.has(pathname))return "ALLOW";
  if(pathname===STAGING_PAGE_PATH && READ_METHODS.has(method))return "ALLOW";
  if(READ_METHODS.has(method) &&
     (STATIC_FILES.has(pathname)||STATIC_PREFIXES.some(prefix=>pathname.startsWith(prefix))))
    return "ALLOW";
  return "DENY";
}
export function enforceRailwayStagingBoundary(request:Request,environment:NodeJS.ProcessEnv):Response|null{
  if(!isRailwayIsolatedStaging(environment)||environment.ARENA_WEB_ENABLED!=="true"||environment.RAILWAY_PROJECT_ID!=="6df22d58-8dda-4a90-a7bc-3754c15c7923")return new Response("Unavailable",{status:503});
  const url=new URL(request.url);
  const decision=classifyStagingRequest(url.pathname,request.method);
  if(decision==="ALLOW")return null;
  if(decision==="REDIRECT")return new Response(null,{
    status:307,
    headers:{location:STAGING_PAGE_PATH,"Cache-Control":"no-store"},
  });
  // Explicitly block legacy Supabase Auth, server functions, webhook,
  // crypto watcher, settlement, wallet and affiliate routes.
  return Response.json({error:"NOT_FOUND"},{status:404,
    headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}

