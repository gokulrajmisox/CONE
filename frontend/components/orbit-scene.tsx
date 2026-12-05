"use client";
import {Canvas,useFrame,useThree} from "@react-three/fiber";
import {useRef} from "react";
import type {Group,Mesh} from "three";
export default function OrbitScene({pulses,still}:{pulses:{id:string;type:string}[];still:boolean}){
 return <Canvas orthographic camera={{position:[0,0,14],zoom:75}} dpr={1} frameloop={still?"demand":"always"}
  gl={{antialias:false,powerPreference:"low-power",alpha:true}} aria-hidden="true">
  <OrbitalObjects pulses={pulses} still={still}/>
 </Canvas>;
}
function OrbitalObjects({pulses,still}:{pulses:{id:string;type:string}[];still:boolean}){
 const {width,height}=useThree(state=>state.viewport);
 const scale=Math.min(width/10,height/6);
 return still ? null : pulses.map((pulse,i)=><Spark key={pulse.id} index={i} scale={scale} color={pulse.type==="tool.blocked"?"#f14e7c":pulse.type==="approval.observed"?"#edaa48":"#57b4ff"}/>);
}
function Spark({index,scale,color}:{index:number;scale:number;color:string}){
 const node=useRef<Group>(null);const mesh=useRef<Mesh>(null);const age=useRef(0);
 useFrame((_,dt)=>{
  age.current+=Math.min(dt,.1);if(!node.current||!mesh.current)return;
  const t=age.current;const a=t*1.6+index*.7;
  node.current.position.set(Math.cos(a)*scale*(1.1+t*.46),Math.sin(a)*scale*(.6+t*.27),.65);
  mesh.current.visible=t<4;mesh.current.scale.setScalar(Math.max(.001,1-t/4));
 });
 return <group ref={node}><mesh ref={mesh}><sphereGeometry args={[.09*scale,12,8]}/><meshBasicMaterial color={color}/></mesh></group>;
}
