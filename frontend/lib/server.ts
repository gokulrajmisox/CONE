import {cookies} from "next/headers";
import {NextRequest,NextResponse} from "next/server";

export const sessionName = "flowgrid_dashboard";
const loopback = new Set(["localhost","127.0.0.1","[::1]"]);
export function backend(){
 const url = new URL(process.env.FLOWGRID_BACKEND_URL ?? "http://127.0.0.1:8000");
 const composeNetwork=process.env.FLOWGRID_COMPOSE_NETWORK==="1" && url.origin==="http://backend:8000";
 if ((url.protocol!=="https:" && !(url.protocol==="http:" && loopback.has(url.hostname)) && !composeNetwork) || url.username || url.password || url.pathname!=="/" || url.search || url.hash) throw Error("Invalid backend origin");
 return url.origin;
}
export async function session(){
 const value=(await cookies()).get(sessionName)?.value ?? "";
 const [workspace,token,role]=value.split(".");
 if(!/^[a-f0-9]{32}$/.test(workspace) || !/^fgd_[A-Za-z0-9_-]{43}$/.test(token)) return null;
 return {workspace,token,admin:role==="admin"};
}
export function mutationAllowed(req:NextRequest){
 return req.headers.get("origin")===(process.env.FLOWGRID_DASHBOARD_ORIGIN ?? req.nextUrl.origin);
}
export function error(status:number){return NextResponse.json({status},{status,headers:{"Cache-Control":"no-store"}});}
export function cookieOptions(req:NextRequest){
 const origin = new URL(process.env.FLOWGRID_DASHBOARD_ORIGIN ?? req.nextUrl.origin);
 return {httpOnly:true,secure:origin.protocol==="https:"||!loopback.has(origin.hostname),sameSite:"strict" as const,path:"/",maxAge:60*60*8};
}
export async function body(req:NextRequest,limit:number){
 const reader=req.body?.getReader(); if(!reader) return "";
 let bytes=0; const decoder=new TextDecoder(); let result="";
 try { while(true){const chunk=await reader.read(); if(chunk.done) break; bytes+=chunk.value.byteLength;
 if(bytes>limit){await reader.cancel();throw new RangeError("body limit");}
 result+=decoder.decode(chunk.value,{stream:true});
 } return result+decoder.decode(); } finally{reader.releaseLock();}
}
