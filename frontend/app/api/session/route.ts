import {NextRequest,NextResponse} from "next/server";
import {backend,body,cookieOptions,error,mutationAllowed,session,sessionName} from "../../../lib/server";

async function authenticate(req:NextRequest,switching:boolean){
 if(!mutationAllowed(req)) return error(403);
 let input;
 try{input=JSON.parse(await body(req,1024));}catch{return error(400);}
 const {workspace}=input??{};
 const token=switching?(await session())?.token:input?.token;
 if(typeof workspace!=="string"||typeof token!=="string"||!/^[a-f0-9]{32}$/.test(workspace)||!/^fgd_[A-Za-z0-9_-]{43}$/.test(token))return error(422);
 try{
  const headers={Authorization:"Bearer "+token,"X-Workspace-Id":workspace};
  const probe=await fetch(backend()+"/api/v1/agents?limit=1",{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  if(!probe.ok)return error(probe.status===401||probe.status===403?401:503);
  const audit=await fetch(backend()+"/api/v1/audit-logs?limit=1",{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  const res=NextResponse.json({workspace},{headers:{"Cache-Control":"no-store"}});
  res.cookies.set(sessionName,[workspace,token,audit.ok?"admin":"member"].join("."),cookieOptions(req));
  return res;
 }catch{return error(503);}
}
export const POST=(req:NextRequest)=>authenticate(req,false);
export const PATCH=(req:NextRequest)=>authenticate(req,true);
export async function DELETE(req:NextRequest){
 if(!mutationAllowed(req))return error(403);
 const res=NextResponse.json({signedOut:true});
 res.cookies.set(sessionName,"",{...cookieOptions(req),maxAge:0});return res;
}
