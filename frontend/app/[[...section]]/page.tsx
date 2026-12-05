import {notFound} from "next/navigation";
const sections=["","agent-lab","agents","sessions","policies","incidents","approvals","analytics"];
export default async function Page({params}:{params:Promise<{section?:string[]}>}){
 const requested=(await params).section??[];
 const section=requested[0]??"";
 if(requested.length>1||!sections.includes(section))notFound();
 return null;
}
