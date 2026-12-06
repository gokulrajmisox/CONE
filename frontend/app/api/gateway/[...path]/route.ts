import {NextRequest,NextResponse} from "next/server";
import {backend,body,error,mutationAllowed,session} from "../../../../lib/server";

const id="[a-f0-9]{32,64}";
const reads=new RegExp("^(agents(/"+id+")?|events(/stream)?|sessions(/"+id+"(/tools)?)?|policies(/"+id+"/versions)?|incidents(/"+id+")?|tasks(/[a-f0-9]{32})?|approvals|analytics/overview)$");
const writes=new RegExp("^incidents/"+id+"/steps$");
function cleanDisconnect(body:ReadableStream<Uint8Array>){
 const reader=body.getReader();
 return new ReadableStream<Uint8Array>({
  async pull(controller){
   try{const item=await reader.read();if(item.done)controller.close();else controller.enqueue(item.value);}
   catch{controller.close();}
  },
  async cancel(){await reader.cancel().catch(()=>{});}
 });
}
async function proxy(req:NextRequest,params:Promise<{path:string[]}>){
 const auth=await session();
 if(!auth)return error(401);
 const {path}=await params; const slug=path.join("/");
 const method=req.method;
 const valid=method==="GET"?(reads.test(slug)||slug==="health/ready"||slug==="health/live")
 :method==="POST"?((slug==="policies"||slug==="agents/register")&&auth.admin||slug==="tasks"||writes.test(slug))
 :method==="PATCH"&&auth.admin&&new RegExp("^policies/"+id+"$").test(slug);
 if(!valid)return error(403);
 if(method!=="GET"&&!mutationAllowed(req))return error(403);
 const stream=slug==="events/stream";
 try{
  const query = new URLSearchParams();
  for(const key of ["after","limit","agent_id"]){const v=req.nextUrl.searchParams.get(key);if(v!==null)query.set(key,v);}
  const target=backend()+"/"+(slug.startsWith("health/")?slug:"api/v1/"+slug)+(query.size?"?"+query:"");
  const headers=new Headers({Authorization:"Bearer "+auth.token,"X-Workspace-Id":auth.workspace});
  const cursor=req.headers.get("last-event-id");
  if(stream&&cursor&&/^\d{1,19}$/.test(cursor))headers.set("last-event-id",cursor);
  if(method!=="GET")headers.set("content-type","application/json");
  const upstream=await fetch(target,{headers,method,body:method==="GET"?undefined:await body(req,256*1024),
   cache:"no-store",redirect:"error",signal:stream?req.signal:AbortSignal.any([req.signal,AbortSignal.timeout(15000)])});
  if(!upstream.ok){await upstream.body?.cancel();return error(upstream.status);}
  return new NextResponse(stream&&upstream.body?cleanDisconnect(upstream.body):upstream.body,{status:upstream.status,headers:{"Content-Type":stream?"text/event-stream":"application/json","Cache-Control":"no-store","X-Accel-Buffering":"no"}});
 }catch(cause){return error(cause instanceof RangeError?413:503);}
}
type Context={params:Promise<{path:string[]}>};
export const GET=(req:NextRequest,{params}:Context)=>proxy(req,params);
export const POST=GET;
export const PATCH=GET;
