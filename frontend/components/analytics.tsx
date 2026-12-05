"use client";
import {Activity,BarChart3} from "lucide-react";
import {Bar,BarChart,CartesianGrid,Cell,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import type {Overview} from "../lib/api";
const colors=["#69cba4","#ee83a6","#a69af1","#7ab8f5","#f4bb72","#71ced8"];
function Chart({title,rows}:{title:string;rows:[string,number][]}){
 const data=rows.map(([name,value])=>({name,value}));
 return <section className="panel chart"><div className="panel-title"><h2>{title}</h2><BarChart3 size={18}/></div>
 {data.some(item=>item.value>0)?<ResponsiveContainer width="100%" height={175}>
 <BarChart data={data} accessibilityLayer margin={{top:8,right:8,bottom:4,left:-20}}>
 <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#e5e6f4"/><XAxis dataKey="name" tick={{fill:"#52597a",fontSize:11}} tickLine={false} axisLine={false}/><YAxis allowDecimals={false} tick={{fill:"#52597a",fontSize:11}} tickLine={false} axisLine={false}/>
 <Tooltip cursor={{fill:"#f2effe"}}/><Bar dataKey="value" name="Records" radius={[6,6,0,0]} isAnimationActive={false}>{data.map((r,i)=><Cell key={r.name} fill={colors[i%colors.length]}/>)}</Bar></BarChart></ResponsiveContainer>:<p className="empty">No records in this category.</p>}
 <div className="chart-key">{rows.map(([name,value],i)=><span key={name}><i style={{background:colors[i%colors.length]}}/>{name} <strong>{value}</strong></span>)}</div></section>;
}
export function Analytics({overview,compact=false}:{overview?:Overview;compact?:boolean}){
 if(!overview)return <section className="panel"><div className="panel-title"><h2>Execution analytics</h2><Activity size={18}/></div><p className="empty">Awaiting backend metrics.</p></section>;
 const execution:[string,number][]=[["Executed",overview.successfulExecutions],["Failed",overview.failedExecutions]];
 if(compact)return <Chart title="Execution analytics" rows={execution}/>;
 return <><p className="muted">Workspace totals from persisted records. The analytics endpoint does not expose a date range.</p>
 <div className="analytics-grid">
 <Chart title="Policy decisions" rows={[["Allowed",overview.allowedDecisions],["Blocked",overview.blockedDecisions]]}/>
 <Chart title="Execution outcomes" rows={execution}/>
 <Chart title="Session activity" rows={[["Active",overview.activeSessions],["Historical",overview.historicalSessions]]}/>
 <Chart title="Incident severity" rows={Object.entries(overview.incidentSeverity)}/>
 <Chart title="Tool categories" rows={Object.entries(overview.toolCategories)}/>
 <Chart title="Incident resolution" rows={[["Open",overview.openIncidents],["Resolved",overview.resolvedIncidents]]}/>
 <Chart title="Connection health" rows={Object.entries(overview.connectionHealth)}/>
 <section className="panel"><div className="panel-title"><h2>Observed measurements</h2><Activity size={18}/></div><dl className="info-list">
 <dt>Mean execution duration</dt><dd>{overview.meanExecutionDurationMs===null?"Unavailable":overview.meanExecutionDurationMs.toFixed(1)+" ms"}</dd>
 <dt>Mean ingestion latency</dt><dd>{overview.meanIngestionLatencyMs===null?"Unavailable":overview.meanIngestionLatencyMs.toFixed(1)+" ms"}</dd>
 <dt>Input tokens</dt><dd>{overview.inputTokens?.toLocaleString()??"Unavailable"}</dd>
 <dt>Output tokens</dt><dd>{overview.outputTokens?.toLocaleString()??"Unavailable"}</dd>
 </dl></section></div></>;
}
