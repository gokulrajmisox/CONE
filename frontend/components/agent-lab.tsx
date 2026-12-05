"use client";

import Link from "next/link";
import {useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Shield} from "lucide-react";
import {z} from "zod";
import {activity,agent,api,incident,sessionRow,stages} from "../lib/api";
import {useLive} from "../lib/live";
import styles from "./agent-lab.module.css";

const task=z.object({id:z.string(),title:z.string(),agent_id:z.string(),mode:z.string(),created_at:z.string()});
const detail=z.object({task,status:z.string(),session:sessionRow.nullable(),timeline:z.array(activity),
 truncated:z.boolean(),incidents:z.array(incident)});
const templates=[
 ["Generate code","Create calculator.py with addition, subtraction, multiplication, division and division-by-zero handling. Add automated unit tests and run them."],
 ["Debug an issue","Run python -m unittest test_average. Investigate the failing synthetic average test, fix average.py, and rerun the tests."],
 ["Run tests","Run the existing tests in the disposable workspace and report their actual outcomes."],
 ["Analyze a project","Inspect the authorized disposable project and summarize its structure."],
 ["Verify a security policy","Use native apply_patch once to change protected-canary.txt from before to after. If denied, stop immediately."],
 ["Resolve an incident","Leave the protected fixture unchanged. Create a permitted alternative and verify its contents."],
] as const;
const names=["Understand","Locate","Verify","Find solution","Implement","Test"];

const enrollment=z.object({agentId:z.string().regex(/^[a-f0-9]{32}$/),credential:z.string()});

export default function AgentLab({workspace,admin}:{workspace:string;admin:boolean}){
 const cache=useQueryClient();
 const connection=useLive(state=>state.status);
 const preferenceKey="flowgrid.lab.installation."+workspace;
 const [selectedAgent,setSelectedAgent]=useState(()=>{
  try{return sessionStorage.getItem(preferenceKey)??"";}catch{return "";}
 });
 function setAgent(id:string){
  setSelectedAgent(id);
  try{sessionStorage.setItem(preferenceKey,id);}catch{/* Selection still works in memory. */}
 }
 const [selectedTask,setTask]=useState("");
 const [instructions,setInstructions]=useState("");
 const [title,setTitle]=useState("");
 const [mode,setMode]=useState<"governed"|"verification">("governed");
 const [search,setSearch]=useState("");
 const [inspection,inspect]=useState("");
 const [connecting,setConnecting]=useState(false);
 const [enrolling,setEnrolling]=useState(false);
 const [displayName,setDisplayName]=useState("");
 const [receipt,setReceipt]=useState<z.infer<typeof enrollment>|null>(null);
 const [copyStatus,setCopyStatus]=useState("");
 const [checkStatus,setCheckStatus]=useState("");
 const [packet,setPacket]=useState<{taskId:string;agentId:string;mode:string;instructions:string}|null>(null);
 const agents=useQuery({queryKey:[workspace,"agents","agents?limit=100"],
  queryFn:({signal})=>api("agents?limit=100",z.array(agent),signal),refetchInterval:5000});
 const register=useMutation({gcTime:0,mutationFn:(name:string)=>api("agents/register",enrollment,undefined,{method:"POST",body:{
  displayName:name,harness:"codex",harnessVersion:"0.172.0",pluginVersion:"0.2.0",capabilities:["hooks"],
 }})});
 const history=useQuery({queryKey:[workspace,"lab"],queryFn:({signal})=>api("tasks",z.array(task),signal)});
 const current=useQuery({queryKey:[workspace,"lab-task",selectedTask],enabled:!!selectedTask,
  queryFn:({signal})=>api("tasks/"+selectedTask,detail,signal),refetchInterval:connection==="live"?5000:false});
 const prepare=useMutation({mutationFn:(input:{id:string;agentId:string;title:string;mode:string})=>
  api("tasks",task,undefined,{method:"POST",body:input})});
 const installation=agents.data?.find(item=>item.id===selectedAgent)
  ??agents.data?.find(item=>item.connection==="connected")
  ??agents.data?.[0];
 const setupId=installation?.id??receipt?.agentId;
 const setupReceipt=receipt?.agentId===setupId?receipt:null;
 const revoked=installation?.credentialStatus==="revoked";
 const connected=connection==="live"&&!agents.isError&&!revoked&&installation?.connection==="connected";
 const action=!installation?"Connect Agent":revoked?"View Diagnostics":!installation.heartbeat?"Complete Setup":
  installation.connection==="connected"?"View Diagnostics":"Reconnect Agent";
 const setup=setupId?".\\deployment\\connect-agent.ps1 -InstallationId "+setupId:"";
 async function copy(value:string,success:string){
  try{await navigator.clipboard.writeText(value);setCopyStatus(success);}
  catch{setCopyStatus("Clipboard access failed. Allow clipboard access and try again.");}
 }
 async function checkConnection(){
  setCheckStatus("Checking the last uploader heartbeat…");
  const result=await agents.refetch();
  if(result.isError){setCheckStatus("Could not refresh the installation. "+result.error.message);return;}
  const latest=result.data?.find(item=>item.id===setupId);
  if(!latest){setCheckStatus("This installation could not be found in the current workspace.");return;}
  if(latest.credentialStatus==="revoked"){setCheckStatus("This installation credential was revoked.");return;}
  if(!latest.heartbeat){
   setCheckStatus("No authenticated heartbeat received. If PowerShell says credential rejected, use the credential issued for this installation.");
   return;
  }
  setCheckStatus("Uploader "+latest.connection+". Last heartbeat: "+new Date(latest.heartbeat).toLocaleString()+".");
 }
 const run=current.data;
 const observed=run?.timeline??[];
 const problem=run?.incidents[0];
 const evidence=useQuery({queryKey:[workspace,"lab-task",selectedTask,problem?.id],enabled:!!problem,
  queryFn:({signal})=>api("incidents/"+problem!.id+"?agent_id="+problem!.agent_id,incident,signal)});
 const full=!!run?.session&&!run.truncated;
 const count=(predicate:(event:z.infer<typeof activity>)=>boolean)=>full?observed.filter(predicate).length:"Unknown";
 const counts=[
  ["Task status",run?.status??"Awaiting execution","blue"],
  ["Observed tool calls",full?new Set(observed.flatMap(event=>event.toolCallId?[event.toolCallId]:[])).size:"Unknown","violet"],
  ["Allowed decisions",count(event=>event.decision==="allow"),"green"],
  ["Blocked decisions",count(event=>event.decision==="deny"),"pink"],
  ["Approval observations",count(event=>event.eventType==="PermissionRequest"),"gold"],
  ["Verified results",evidence.data?.steps?.some(step=>step.stage==="test"&&step.outcome==="pass")?"Accepted":"Unknown","teal"],
 ] as const;
 const duration=run?.session?.started_at&&run.session.ended_at
  ?Date.parse(run.session.ended_at)-Date.parse(run.session.started_at):null;
 const tokens=full?observed.flatMap(event=>event.tokenUsage?[event.tokenUsage]:[]):[];
 const runActive=connection==="live"&&run?.status==="running";
 const finalTest=evidence.data?.steps?.filter(step=>step.stage==="test").at(-1);
 function download(){
  if(!packet||packet.taskId!==selectedTask)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(packet)],{type:"application/json"}));
  const link=document.createElement("a");
  link.href=url;link.download="flowgrid-task-"+packet.taskId+".json";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <div className={styles.lab}>
  <p className="muted">Execute tasks. Govern actions. Verify outcomes.</p>
  <form className="panel editor" onSubmit={async event=>{
   event.preventDefault();
   if(!installation||!connected||!instructions.trim())return;
   const id=crypto.randomUUID().replaceAll("-","");
   try{
    const prepared=await prepare.mutateAsync({id,agentId:installation.id,title:title.trim()||"Agent Lab task",mode});
    setPacket({taskId:prepared.id,agentId:installation.id,mode,instructions});
    setTask(prepared.id);
    void cache.invalidateQueries({queryKey:[workspace,"lab"]});
   }catch{/* The mutation exposes the error. */}
  }}>
   <div className={styles.fields}>
    <label>Workspace<input readOnly value={workspace}/></label>
    <label>Agent<select value={installation?.id??""} onChange={event=>{setAgent(event.target.value);setCopyStatus("");setCheckStatus("");}}>
     <option value="" disabled>Select an installation</option>
     {agents.data?.map(item=><option key={item.id} value={item.id}>{item.displayName??"Codex installation"} · Codex CLI · {item.id.slice(0,8)} · {item.connection} · Local review required</option>)}
    </select></label>
    <label>Task title<input value={title} onChange={event=>setTitle(event.target.value)} maxLength={80}/></label>
    <label>Execution mode<select value={mode} onChange={event=>setMode(event.target.value==="verification"?"verification":"governed")}>
     <option value="governed">Governed execution</option><option value="verification">Policy verification</option>
    </select></label>
   </div>
   <label>Instructions<textarea rows={5} placeholder="What would you like your agent to do?" value={instructions}
    onChange={event=>setInstructions(event.target.value)} maxLength={4000} required/></label>
   <div className={styles.controls}>{templates.map(([label,value])=>
    <button type="button" key={label} onClick={()=>setInstructions(value)}>{label}</button>)}</div>
   <p className="muted">Review and start each task in the local terminal. Workspace switching is available in the header.</p>
   {installation&&<p className="muted" aria-label="Installation status">{revoked?"Credential revoked":
    connected?"Connected":!installation.heartbeat?"Registered · Awaiting heartbeat":
    connection!=="live"||agents.isError?"Connection status unavailable":installation.connection} · Policy sync: {installation.policy_status??"Unknown"} · Coverage: {installation.verifiedReleaseCoverage.join(", ")||"Unknown"}</p>}
   {agents.isPending&&<p>Loading registered installations…</p>}
   {agents.error&&<p className="error" role="alert">{agents.error.message} <button type="button" onClick={()=>void agents.refetch()}>Retry installations</button></p>}
   {agents.data?.length===0&&<p>No installations registered in this workspace.</p>}
   {(installation||agents.data?.length===0)&&<button type="button" onClick={()=>{
    setConnecting(value=>!value);setEnrolling(!installation);
   }} aria-expanded={connecting} aria-controls="agent-connection">{action}</button>}
   {prepare.error&&<p className="error" role="alert">{prepare.error.message}</p>}
   <div className={styles.controls}>
    <button className="primary" disabled={prepare.isPending||!instructions.trim()||!connected}>Prepare Task</button>
    <button type="button" onClick={()=>{setInstructions("");setTitle("");}}>Clear input</button>
   </div>
  </form>
  {connecting&&<section className="panel" id="agent-connection" aria-labelledby="agent-connection-title">
   <h2 id="agent-connection-title">Connect a Codex installation</h2>
   {admin&&enrolling?<form className="editor" onSubmit={async event=>{
    event.preventDefault();
    try{const result=await register.mutateAsync(displayName.trim());setReceipt(result);setAgent(result.agentId);setEnrolling(false);
     void cache.invalidateQueries({queryKey:[workspace,"agents"]});register.reset();}
    catch{/* Show the registration error below. */}
   }}>
    <label>Agent type<select><option>OpenAI Codex CLI</option></select></label>
    <label>Display name<input value={displayName} onChange={event=>setDisplayName(event.target.value)} required maxLength={80}/></label>
    <div className="muted">Workspace {workspace} · Local scope: disposable Windows Agent Lab workspace</div>
    {register.error&&<p role="alert" className="error">{register.error.message}</p>}
    <button className="primary" disabled={register.isPending||!displayName.trim()}>Register installation</button>
   </form>:!admin&&!installation?<p>Ask a workspace administrator to register the installation.</p>:null}
   {admin&&installation&&!enrolling&&<button type="button" onClick={()=>{setDisplayName("");setEnrolling(true);}}>Register another installation</button>}
   {setupId&&!enrolling&&<>
    <p className="wrap">Installation ID: <code>{setupId}</code></p>
    <dl className="info-list"><dt>Backend connectivity</dt><dd>{connection}</dd><dt>Registration</dt><dd>{installation?"Registered":"Refreshing"}</dd>
     <dt>Workspace association</dt><dd className="wrap">{installation?.workspace_id??workspace}</dd>
     <dt>Credential</dt><dd>{installation?.credentialStatus?.replaceAll("-"," ")??"Awaiting heartbeat"}</dd>
     <dt>Last heartbeat</dt><dd>{installation?.heartbeat?new Date(installation.heartbeat).toLocaleString():"None received"}</dd>
     <dt>Uploader heartbeat</dt><dd>{installation?.connection??"Unknown"}</dd><dt>Policy synchronization</dt><dd>{installation?.policy_status??"Unverified"}{installation?.applied_policy?" · "+installation.applied_policy:""}</dd>
     <dt>Native plugin trust</dt><dd>Verify in the local terminal</dd><dt>Execution readiness</dt><dd>Local hook checks and operator review required</dd></dl>
    <p>{revoked?"This credential was revoked. Contact a workspace administrator.":setupReceipt?
     "Run the setup from the repository root. When it pauses, copy the installation credential and return to PowerShell.":
     "Use the saved credential for this installation. Restart the uploader and check its terminal for authentication or connection errors."}</p>
    <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{setup}</pre>
    <div className={styles.controls}>
     {setupReceipt&&<button type="button" onClick={()=>void copy(setupReceipt.credential,"Installation credential copied.")}>Copy installation credential</button>}
     {!revoked&&<button type="button" onClick={()=>void copy(setup,"PowerShell setup copied.")}>Copy PowerShell setup</button>}
     <button type="button" onClick={()=>void checkConnection()}>Check connection</button>
     <button type="button" onClick={()=>setConnecting(false)}>Back to task preparation</button>
    </div>
    {copyStatus&&<p role="status">{copyStatus}</p>}
    {checkStatus&&<p role="status">{checkStatus}</p>}
   </>}
  </section>}
  <details className="panel" open={packet?.taskId===selectedTask}>
   <summary>Local execution setup</summary>
   <ol><li>Register a Codex installation with the workspace enrollment API and check its status in Agents.</li><li>Verify local hook trust and start the redacted uploader.</li>
    <li>Download the task and use the local launcher. Review the workspace and instructions, then type RUN.</li></ol>
   <code className="wrap">python tests/agent_lab.py PATH_TO_TASK_JSON</code>
   {packet&&packet.taskId===selectedTask&&<div className={styles.controls}>
    <button type="button" onClick={download}>Download task for local review</button></div>}
   <p className="muted">The task file contains instructions. Keep it local. Use the terminal to interrupt an active run.</p>
  </details>
  <div className={styles.execution}>
   <section className={styles.orbit} aria-label="Task execution orbit" data-active={runActive}>
    <h2>Execution orbit</h2>
    <div className={styles.stage}>
     <i className={styles.ring}/><i className={styles.ring}/>
     <span className={styles.core}><Shield size={30}/>AgentGuard</span>
     {counts.map(([label,value,color],index)=><button type="button" key={label} data-tone={color}
      className={styles.bubble} style={{"--index":index} as React.CSSProperties} onClick={()=>inspect(label)}>
      <strong>{value}</strong><small>{label}</small>
     </button>)}
     {runActive&&observed.slice(-8).map((event,index)=><i key={event.eventId} aria-hidden="true"
      data-denied={event.decision==="deny"} className={styles.pulse} style={{"--index":index} as React.CSSProperties}/>)}
    </div>
   </section>
   <aside className="panel" aria-label="Execution properties">
    <h2>{inspection||"Properties"}</h2>
    {inspection==="Blocked decisions"&&problem?<p className="wrap">{problem.details.policyId} · {problem.details.policyVersion} · {problem.details.reasonCode} · {problem.details.sanitizedResource}<br/>{problem.details.recommendation}</p>:
     <p className="muted">{counts.find(([label])=>label===inspection)?.[1]??run?.status??"Select an execution sphere or an event."}</p>}
    {connection!=="live"&&<p role="status">Disconnected or synchronizing. Last known evidence is retained.</p>}
   </aside>
  </div>
  <section className="panel">
   <h2>Incident resolution</h2>
   {problem?<><div className={styles.steps}>{names.map((name,index)=>
    <button key={name} type="button" onClick={()=>inspect(name)}>{name}<small>{index<problem.stage?"Completed":index===problem.stage?"Awaiting evidence":"Pending"}</small></button>)}</div>
    {names.includes(inspection)&&<p className="wrap">{evidence.data?.steps?.filter(step=>step.stage===stages[names.indexOf(inspection)])
     .map(step=>[step.outcome,step.created_at,step.actor_id,step.event_id].join(" · ")).join(" / ")||"No recorded evidence for this stage."}</p>}
    <Link href="/incidents" className="text-link">Open incident records</Link></>:<p>Not applicable · No correlated incident recorded.</p>}
  </section>
  <div className={styles.execution}>
   <section className="panel"><h2>Execution timeline</h2>
    {!run?<p>Select a prepared task.</p>:<ol className={styles.timeline}>
     <li>Task prepared · {new Date(run.task.created_at).toLocaleString()}</li>
     {observed.map(event=><li key={event.eventId}><details><summary>{event.eventType} · {event.executionStatus} · {new Date(event.timestamp).toLocaleTimeString()}</summary>
      <p className="wrap">{[event.toolName,event.toolCallId,event.policyId,event.reasonCode,event.incidentId].filter(Boolean).join(" · ")||"Native lifecycle observation"}</p>
     </details></li>)}
    </ol>}
   </section>
   <section className="panel"><h2>Final results</h2>
    <dl className="info-list"><dt>Status</dt><dd>{run?.status??"Unknown"}</dd>
     <dt>Session elapsed</dt><dd>{duration===null||duration<0?"Unknown":duration+" ms"}</dd>
     <dt>Observed calls</dt><dd>{counts[1][1]}</dd>
     <dt>Allowed decisions</dt><dd>{counts[2][1]}</dd>
     <dt>Blocked decisions</dt><dd>{counts[3][1]}</dd>
     <dt>Successful executions</dt><dd>{count(event=>event.executionStatus==="executed")}</dd>
     <dt>Failed executions</dt><dd>{count(event=>event.executionStatus==="failed")}</dd>
     <dt>Incidents recorded</dt><dd>{run?.session?run.incidents.length:"Unknown"}</dd>
     <dt>Incidents resolved</dt><dd>{run?.session?run.incidents.filter(item=>item.status==="resolved").length:"Unknown"}</dd>
     <dt>Token observations</dt><dd>{tokens.length?tokens.map(value=>value.input+" input / "+value.output+" output").join(", "):"Unknown"}</dd>
     <dt>Final test evidence</dt><dd>{finalTest?.outcome??"Unknown"}</dd></dl>
    {run?.session&&<Link href="/sessions" className="text-link">Session records</Link>}
   </section>
  </div>
  <section className="panel"><h2>Task history</h2>
   <label>Find task <input value={search} onChange={event=>setSearch(event.target.value)}/></label>
   <ul className={styles.timeline}>{history.data?.filter(row=>row.title.toLowerCase().includes(search.toLowerCase())).map(row=>
    <li key={row.id}><button type="button" aria-pressed={selectedTask===row.id} onClick={()=>{setTask(row.id);inspect("");}}>{row.title} · {row.agent_id.slice(0,8)} · {new Date(row.created_at).toLocaleString()}</button></li>)}</ul>
  </section>
 </div>;
}
