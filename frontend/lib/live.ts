"use client";
import {useEffect} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {create} from "zustand";
import {newer,StreamDecoder} from "./sse";

type Pulse={id:string;type:string};
type Status="connecting"|"live"|"offline"|"database"|"expired";
export const useLive=create<{status:Status;last:string|null;pulses:Pulse[];notifications:Pulse[]}>(()=>({status:"connecting",last:null,pulses:[],notifications:[]}));
export function useFeed(workspace:string){
 const cache=useQueryClient();
 useEffect(()=>{
  const controller=new AbortController();const signal=controller.signal;
  useLive.setState({status:"connecting",last:null,pulses:[],notifications:[]});
  let cursor="",delay=700,scheduled:ReturnType<typeof setTimeout>|undefined;
  const pending=new Set<string>();
  const refresh=(...keys:string[])=>{
   keys.forEach(key=>pending.add(key));
   if(!scheduled)scheduled=setTimeout(()=>{
    scheduled=undefined;
    const keys=[...pending];
    pending.clear();
    void Promise.all(keys.map(async key=>{
     // A first snapshot already in flight can predate this commit. Drop it
     // before refreshing so it cannot consume the invalidation.
     const queryKey=[workspace,key];
     await cache.cancelQueries({queryKey});
     if(!signal.aborted)await cache.invalidateQueries({queryKey});
    }));
   },300);
  };
  const snapshot=()=>refresh("overview","agents","sessions","events","incidents","policies","approvals","lab","lab-task");
  const wait=()=>new Promise<void>(resolve=>{
   const abort=()=>{clearTimeout(timer);resolve();};
   const timer=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve();},delay+Math.random()*200);
   signal.addEventListener("abort",abort,{once:true});
  });
  async function connect(){
   while(!signal.aborted){
    try{
     const result=await fetch("/api/gateway/events/stream",{signal,cache:"no-store",headers:cursor?{"Last-Event-ID":cursor}:undefined});
     if(result.status===401||result.status===403){useLive.setState({status:"expired",pulses:[],notifications:[]});cache.clear();return;}
     if(result.status===409){cursor="";snapshot();throw Error("reset");}
     if(!result.ok||!result.body)throw Error("offline");
     const reader=result.body.getReader();const decoder=new TextDecoder();const parser=new StreamDecoder();
     try{
      while(!signal.aborted){
       const {done,value}=await reader.read();if(done)break;
       for(const event of parser.push(decoder.decode(value,{stream:true}))){
        if(event.type==="stream.reset"){cursor="";snapshot();throw Error("reset");}
        if(event.type==="stream.ready"){
         if(!cursor && /^\d{1,19}$/.test(event.id))cursor=event.id;
         useLive.setState({status:"live",last:new Date().toISOString()});delay=700;snapshot();continue;
        }
        if(!newer(cursor,event.id))continue;
        cursor=event.id;
        const type=event.type;
        const pulse={id:event.id,type};
        const topic=type.split(".")[0];
        if(topic==="tool"||topic==="session"||topic==="approval"||topic==="model")refresh("events","overview","sessions");
        if(topic==="incident")refresh("incidents","overview");
        if(topic==="agent"||topic==="health"||topic==="policy")refresh("agents","policies","overview");
        if(topic==="approval")refresh("approvals");
        if(topic==="session"||topic==="tool"||topic==="approval"||topic==="model"||topic==="incident")refresh("lab-task");
        if(topic==="task")refresh("lab","lab-task");
        useLive.setState(state=>({last:new Date().toISOString(),
         pulses:topic==="tool"||topic==="session"||topic==="approval"?[...state.pulses.slice(-11),pulse]:state.pulses,
         notifications:type==="incident.created"||type==="tool.blocked"||type==="approval.observed"?[pulse,...state.notifications.slice(0,3)]:state.notifications}));
       }
      }
     }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
     throw Error("ended");
    }catch{
     if(signal.aborted)return;
     let status:Status="offline";
     try{
      const options={signal:AbortSignal.any([signal,AbortSignal.timeout(1500)]),cache:"no-store" as const};
      const live=await fetch("/api/gateway/health/live",options);
      if(live.ok&&!(await fetch("/api/gateway/health/ready",options)).ok)status="database";
     }catch{/* retry below */}
     if(signal.aborted)return;
     useLive.setState({status,pulses:[]});await wait();delay=Math.min(delay*2,15000);
    }
   }
  }
  void connect();
  return ()=>{controller.abort();if(scheduled)clearTimeout(scheduled);};
 },[cache,workspace]);
}
