"use client";
import dynamic from "next/dynamic";
import {Component,useEffect,useRef,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from "react";
import {Check,Shield,ShieldAlert,RadioTower,Layers3,Fingerprint,ShieldCheck} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {useLive} from "../lib/live";
import type {Overview} from "../lib/api";

const Scene=dynamic(()=>import("./orbit-scene"),{ssr:false});
const subscribe=()=>()=>{};
let webgl:boolean|undefined;
let introSeen=false;
function supportsWebGL(){
 if(webgl!==undefined)return webgl;
 try{const canvas=document.createElement("canvas");const gl=canvas.getContext("webgl2");webgl=!!gl;gl?.getExtension("WEBGL_lose_context")?.loseContext();}catch{webgl=false;}
 return webgl;
}
class GraphicsBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false}; static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?null:this.props.children;}
}
export const spheres=[
 {id:"agents",label:"Connected agents",metric:"connectedAgents",color:"#8ebeff",ink:"#204b93",x:24,y:36,size:.75,icon:RadioTower,link:"/agents"},
 {id:"allow",label:"Allowed decisions",metric:"allowedDecisions",color:"#87e0b7",ink:"#1f614a",x:70,y:23,size:.71,icon:Check,link:"/sessions"},
 {id:"block",label:"Blocked decisions",metric:"blockedDecisions",color:"#f6a6c5",ink:"#883352",x:76,y:58,size:.89,icon:ShieldAlert,link:"/incidents"},
 {id:"policies",label:"Active policies",metric:"activePolicies",color:"#c4b1fc",ink:"#523d8c",x:35,y:78,size:.67,icon:Layers3,link:"/policies"},
 {id:"approvals",label:"Approval observations",metric:null,color:"#f6cc83",ink:"#764814",x:31,y:13,size:.52,icon:Fingerprint,link:"/approvals"},
 {id:"resolved",label:"Resolved incidents",metric:"resolvedIncidents",color:"#96e6ec",ink:"#235d6b",x:61,y:81,size:.63,icon:ShieldCheck,link:"/incidents"},
] as const;
const treatment={
 agents:["blue",17,-3],allow:["green",14,-2],block:["pink",19,-6],
 policies:["violet",22,-4],approvals:["gold",16,-8],resolved:["teal",24,-11],
} as const;
export function Orbit({overview,approvals,selected,onSelect}:{overview?:Overview;approvals?:number;selected?:string;onSelect:(id:string)=>void}){
 const supported=useSyncExternalStore(subscribe,supportsWebGL,()=>false);
 const reduced=useReducedMotion(); const live=useLive(s=>s.status==="live");const pulses=useLive(s=>s.pulses);
 const [intro]=useState(()=>!introSeen);
 const field=useRef<HTMLDivElement>(null);
 const [visible,setVisible]=useState(true);
 useEffect(()=>{introSeen=true;},[]);
 useEffect(()=>{
  if(!field.current||typeof IntersectionObserver==="undefined")return;
  const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting));
  observer.observe(field.current);
  return ()=>observer.disconnect();
 },[]);
 const animateIntro=intro&&!reduced;
 return <div ref={field} className="orbit-field orbit-stage" data-testid="orbital-scene">
  <span className="orbit-ring orbit-ring--1" aria-hidden="true"/>
  <span className="orbit-ring orbit-ring--2" aria-hidden="true"/>
  <span className="orbit-ring orbit-ring--3" aria-hidden="true"/>
  {supported&&<div className="orbit-canvas"><GraphicsBoundary><Scene pulses={live&&visible?pulses:[]} still={!!reduced||!visible}/></GraphicsBoundary></div>}
  <motion.div className="core orb orb--core" style={{"--spin":"28s","--delay":"-5s"} as CSSProperties}
   initial={animateIntro?{opacity:0,scale:.82}:false} animate={{opacity:1,scale:1}} transition={{duration:.45}}>
   <span className="orb__sphere" aria-hidden="true"/>
   <span className="orb__content"><Shield size={45} strokeWidth={1.55}/><span>AgentGuard</span><small className="orb__label">Governance core</small></span>
  </motion.div>
  {spheres.map(({id,label,metric,x,y,color,ink,icon:Icon},i)=>{
   const [tone,spin,delay]=treatment[id];
   return <motion.button key={id} type="button" aria-pressed={selected===id}
   onClick={()=>onSelect(id)} className="sphere" style={{left:x+"%",top:y+"%","--orb":color,"--ink":ink} as CSSProperties}
   initial={animateIntro?{opacity:0,y:8}:false} animate={{opacity:1,y:0}} transition={{delay:animateIntro?i*.04:0,duration:.3}}>
   <span className={`orb orb--${tone}`} style={{"--spin":`${spin}s`,"--delay":`${delay}s`} as CSSProperties}>
    <span className="orb__sphere sphere-face" aria-hidden="true"/>
    <span className="orb__content sphere-face"><Icon size={16}/><strong>{(metric?overview?.[metric]:approvals)??"—"}</strong></span>
    <span className="orb__label sphere-label">{label}</span>
   </span>
  </motion.button>})}
 </div>;
}
