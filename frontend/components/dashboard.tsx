"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import {usePathname,useRouter} from "next/navigation";
import {useState} from "react";
import {QueryClient,QueryClientProvider,useQuery,useQueryClient} from "@tanstack/react-query";
import {Activity,ArrowDownRight,ArrowRight,Bell,ChevronDown,CircleDot,Clock3,Fingerprint,LayoutGrid,LogOut,RadioTower,Shield,ShieldAlert,SlidersHorizontal,Terminal,Workflow,X} from "lucide-react";
import {z} from "zod";
import {agent,api,approval,incident,overview} from "../lib/api";
import {useFeed,useLive} from "../lib/live";
import {Orbit,spheres} from "./orbit";
import {Analytics} from "./analytics";
const Agents=dynamic(()=>import("./sections").then(module=>module.Agents));
const AgentLab=dynamic(()=>import("./agent-lab"));
const Sessions=dynamic(()=>import("./sections").then(module=>module.Sessions));
const Policies=dynamic(()=>import("./sections").then(module=>module.Policies));
const Incidents=dynamic(()=>import("./sections").then(module=>module.Incidents));
const Approvals=dynamic(()=>import("./sections").then(module=>module.Approvals));

const nav=[
 {id:"overview",path:"/",label:"Command center",icon:LayoutGrid},
 {id:"agent-lab",path:"/agent-lab",label:"Agent Lab",icon:Terminal},
 {id:"agents",path:"/agents",label:"Agents",icon:RadioTower},
 {id:"sessions",path:"/sessions",label:"Sessions",icon:Workflow},
 {id:"policies",path:"/policies",label:"Policies",icon:SlidersHorizontal},
 {id:"incidents",path:"/incidents",label:"Incidents",icon:ShieldAlert},
 {id:"approvals",path:"/approvals",label:"Approvals",icon:Fingerprint},
 {id:"analytics",path:"/analytics",label:"Analytics",icon:Activity},
];
export const fmtTime=(value?:string|null)=>value?new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)):"—";
export const short=(value?:string|null)=>value?value.slice(0,8):"—";
function LastSync(){
 const last=useLive(s=>s.last);
 return <div className="sync-label"><Clock3 size={15}/>{last?"Last sync "+fmtTime(last):"Awaiting synchronization"}</div>;
}
export function SignIn(){
 const router=useRouter();const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 return <main className="login"><div className="login-orbit" aria-hidden="true"/><form className="login-card" onSubmit={async e=>{
  e.preventDefault();const data=new FormData(e.currentTarget);setBusy(true);setError("");
  try{const result=await fetch("/api/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(data))});
   if(!result.ok){setError(result.status>=500?"The backend is unavailable.":"The credential or workspace was rejected.");return;}
   router.replace("/");router.refresh();
  }catch{setError("The dashboard service is unavailable.");}finally{setBusy(false);}
 }}>
 <div className="brand-mark"><Shield size={26}/></div><p className="eyebrow">FLOWGRID</p><h1>AgentGuard</h1><p className="muted">Sign in to your governance workspace.</p>
 <label>Workspace ID<input name="workspace" required autoComplete="off" pattern="[a-f0-9]{32}"/></label>
 <label>Dashboard credential<input name="token" type="password" autoComplete="off" required/></label>
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="primary" disabled={busy}>{busy?"Connecting…":"Open command center"}<ArrowRight size={16}/></button>
 </form></main>;
}
export function Dashboard(props:{workspace:string;admin:boolean}){
 const [cache]=useState(()=>new QueryClient({defaultOptions:{queries:{staleTime:10000,retry:(count,error)=>count<1&&!([401,403,404].includes((error as {status?:number}).status??0)),refetchOnWindowFocus:false},mutations:{retry:false}}}));
 const section=usePathname().split("/")[1]||"overview";
 return <QueryClientProvider client={cache}><Shell {...props} section={section}/></QueryClientProvider>;
}
function Shell({workspace,admin,section}:{workspace:string;admin:boolean;section:string}){
 useFeed(workspace);
 const router=useRouter();
 const cache=useQueryClient();
 const [selected,setSelected]=useState<string>();
 const [workspaceOpen,setWorkspaceOpen]=useState(false);
 const [switchError,setSwitchError]=useState("");
 const [bellOpen,setBellOpen]=useState(false);
 const [mobileNav,setMobileNav]=useState(false);
 const status=useLive(s=>s.status);const notifications=useLive(s=>s.notifications);
 const summary=useQuery({queryKey:[workspace,"overview"],queryFn:({signal})=>api("analytics/overview",overview,signal)});
 const agents=useQuery({queryKey:[workspace,"agents"],queryFn:({signal})=>api("agents?limit=100",z.array(agent),signal),refetchInterval:30000});
 const approvals=useQuery({queryKey:[workspace,"approvals"],queryFn:({signal})=>api("approvals?limit=100",z.array(approval),signal)});
 const incidents=useQuery({queryKey:[workspace,"incidents"],queryFn:({signal})=>api("incidents?limit=100",z.array(incident),signal)});
 const active=nav.find(item=>item.id===section)??nav[0];const orb=spheres.find(item=>item.id===selected);
 const connection={live:"Backend connected",database:"Database unavailable",offline:"Backend disconnected",connecting:"Connecting",expired:"Session expired"}[status];
 function refreshSession(){cache.clear();router.replace("/");router.refresh();}
 async function logout(){const response=await fetch("/api/session",{method:"DELETE"}).catch(()=>null);if(response?.ok)refreshSession();}
 return <div className="app-shell">
  <a href="#main" className="skip-link">Skip to main content</a>
  <aside className={"sidebar "+(mobileNav?"mobile-open":"")} aria-label="Primary navigation"><Link href="/" aria-label="AgentGuard home" className="brand-mark"><Shield size={23}/></Link>
   <nav>{nav.map(({id,path,label,icon:Icon})=><Link key={id} href={path} title={label} aria-current={section===id?"page":undefined} aria-label={label} onClick={()=>setMobileNav(false)}><Icon size={20}/><span>{id==="overview"?"Orbit":label}</span></Link>)}</nav>
   <button title="Sign out" aria-label="Sign out" onClick={logout}><LogOut size={19}/></button>
  </aside>
  <div className="workspace-shell">
   <header className="topbar">
    <button className="mobile-menu icon-button" aria-label="Toggle navigation" onClick={()=>setMobileNav(!mobileNav)}><LayoutGrid size={20}/></button>
    <Link href="/" className="brand-text"><span>FLOWGRID</span><strong>AgentGuard</strong></Link>
    <span className="top-divider"/>
    <div className="menu-anchor"><button className="workspace-button" aria-expanded={workspaceOpen} onClick={()=>setWorkspaceOpen(!workspaceOpen)}><CircleDot size={16}/> Workspace {short(workspace)} <ChevronDown size={14}/></button>
    {workspaceOpen&&<form className="popover" onSubmit={async e=>{
      e.preventDefault();setSwitchError("");const form=new FormData(e.currentTarget);
      const res=await fetch("/api/session",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(form))}).catch(()=>null);
      if(res?.ok){refreshSession();return;}setSwitchError("Workspace could not be opened.");
    }}><label>Switch workspace<input name="workspace" pattern="[a-f0-9]{32}" required defaultValue={workspace}/></label><button className="primary">Switch workspace</button>{switchError&&<p role="alert">{switchError}</p>}</form>}</div>
    <div className="top-right"><span className={"status-pill "+status}><i/>{connection}</span>
     <div className="menu-anchor"><button className="icon-button" aria-label="Notifications" aria-expanded={bellOpen} onClick={()=>setBellOpen(!bellOpen)}><Bell size={18}/>{notifications.length>0&&<i className="notify-dot"/>}</button>
     {bellOpen&&<div className="popover alerts"><strong>Recent notifications</strong>{notifications.length?notifications.map(item=><p key={item.id}>{item.type.replaceAll("."," ")}</p>):<p className="muted">No notifications since connecting.</p>}</div>}</div>
    </div>
   </header>
   <main id="main" className="main-content">
    <div className="heading"><div><p className="eyebrow">OPERATIONS / {section==="overview"?"OVERVIEW":active.label.toUpperCase()}</p><h1>{active.label}</h1></div>
     <LastSync/></div>
    {status!=="live"&&status!=="connecting"&&<div role="status" className="warning"><ShieldAlert size={16}/>{connection}. {useLive.getState().last?"Showing stale data. ":""}{status==="expired"?<button onClick={logout}>Sign in again</button>:"Reconnecting automatically."}</div>}
    {section==="overview"&&<>
      <Link className="text-link" href="/agent-lab">Open Agent Lab <ArrowRight size={16}/></Link>
      <div className="orbit-layout"><section className="orbital-card">
       <div className="scene-title"><div><p className="eyebrow">LIVE TOPOLOGY</p><h2>Governance orbit</h2></div><span className={"live-chip "+(status==="live"?"active":"")}><i/>{status==="live"?"Live event stream":"Stream offline"}</span></div>
       <Orbit overview={summary.data} approvals={approvals.data?(approvals.data.length<100?approvals.data.length:undefined):undefined} selected={selected} onSelect={setSelected}/>
       <div className="scene-footer"><span><span className="dot blue"/> Agents</span><span><span className="dot green"/> Allowed</span><span><span className="dot red"/> Blocked</span><span><span className="dot amber"/> Approvals</span></div>
      </section>
      <aside className={"inspector "+(orb?"expanded":"")} aria-label="Properties inspector">
       <header><span className="eyebrow">PROPERTIES</span>{orb&&<button className="icon-button" aria-label="Close inspector" onClick={()=>setSelected(undefined)}><X size={16}/></button>}</header>
       {orb?<><span className="inspector-icon" style={{background:orb.color,color:orb.ink}}><orb.icon size={25}/></span><h2>{orb.label}</h2>
        <strong className="inspector-number">{(orb.metric?summary.data?.[orb.metric]:approvals.data?.length)??"—"}{orb.id==="approvals"&&approvals.data?.length===100?"+":""}</strong>
        <p className="muted">{orb.id==="agents"?"Heartbeat connectivity. Release-verified coverage is listed on the agent detail.":orb.id==="allow"?"An allowed decision is separate from execution.":orb.id==="approvals"?"Permission requests observed by the native harness.":orb.id==="resolved"?"Incidents with accepted test evidence.":"Committed workspace records."}</p>
        <Link className="text-link" href={orb.link}>Open {orb.link.slice(1)} <ArrowRight size={16}/></Link></>
       :<><span className="inspector-icon"><Shield size={25}/></span><h2>Protection posture</h2><dl className="compact-dl"><dt>Release coverage</dt><dd>{agents.data?.some(a=>a.verifiedReleaseCoverage.includes("apply_patch"))?"apply_patch":"Unknown"}</dd><dt>Installation protection</dt><dd>Unknown</dd><dt>Native approval</dt><dd>Observation only</dd></dl>
       <p className="muted">Shell and MCP coverage depends on the execution path. Native hook failures can fail open.</p><Link className="text-link" href="/agents">Inspect agents <ArrowRight size={16}/></Link></>}
       {summary.error&&<p className="error" role="alert">{summary.error.message}</p>}
      </aside></div>
      <div className="lower-grid"><Analytics overview={summary.data} compact/><section className="panel"><div className="panel-title"><h2>Recent incidents</h2><Link href="/incidents" aria-label="All incidents"><ArrowDownRight size={19}/></Link></div>
      {incidents.data?.slice(0,3).map(item=><div className="mini-row" key={item.id}><ShieldAlert size={17}/><div><strong>{item.details.reasonCode??"Policy incident"}</strong><small>{fmtTime(item.created_at)}</small></div><span className="tag red">{item.status}</span></div>)}
      {!incidents.data?.length&&<p className="muted">{incidents.isPending?"Loading incidents…":"No incidents recorded."}</p>}</section></div>
    </>}
    {section==="agent-lab"&&<AgentLab workspace={workspace} admin={admin}/>}
    {section==="agents"&&<Agents workspace={workspace}/>}
    {section==="sessions"&&<Sessions workspace={workspace}/>}
    {section==="policies"&&<Policies workspace={workspace} admin={admin}/>}
    {section==="incidents"&&<Incidents workspace={workspace}/>}
    {section==="approvals"&&<Approvals workspace={workspace}/>}
    {section==="analytics"&&<Analytics overview={summary.data}/>}
   </main>
   <footer className="footer"><span>Flowgrid AgentGuard</span><span>Native Codex governance</span></footer>
  </div>
 </div>;
}
