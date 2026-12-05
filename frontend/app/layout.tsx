import type {Metadata} from "next";
import {Dashboard,SignIn} from "../components/dashboard";
import {session} from "../lib/server";
import "./globals.css";
import "./orbit-animation.css";
export const metadata:Metadata={title:"Flowgrid AgentGuard",description:"Agent governance command center"};
export default async function Layout({children}:{children:React.ReactNode}){
 const auth=await session();
 return <html lang="en"><body>{auth?<Dashboard key={auth.workspace} workspace={auth.workspace} admin={auth.admin}/>:<SignIn/>}{children}</body></html>;
}
