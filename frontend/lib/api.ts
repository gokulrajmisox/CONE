import {z} from "zod";
const n=z.number();const s=z.string();const maybe=s.nullable();
export const agent=z.object({id:s,workspace_id:s,harness:s,harnessVersion:s,pluginVersion:s,heartbeat:maybe,connection:s,
 displayName:maybe.optional(),credentialStatus:s.optional(),
 applied_policy:maybe,policy_status:maybe,verifiedReleaseCoverage:z.array(s),protectionState:s,approvalMode:s,capabilities:z.array(s),backlog:n.optional(),dropped:n.optional(),appliedPolicyId:s.optional(),appliedPolicyDigest:s.optional()});
export const sessionRow=z.object({id:s,agent_id:s,first_seen:s,started_at:maybe,ended_at:maybe});
export const tool=z.object({id:s,agent_id:s,session_id:s,decision:maybe,execution_status:maybe,decision_at:maybe,execution_at:maybe,category:maybe});
export const activity=z.object({schemaVersion:z.literal(1),eventId:s,eventType:s,timestamp:s,sessionId:s,toolCallId:maybe,toolName:maybe,
 actionCategory:maybe,decision:maybe,executionStatus:s,policyId:maybe,policyVersion:maybe,incidentId:maybe,reasonCode:maybe,sanitizedResource:maybe,durationMs:n.nullable(),hookElapsedMs:n.nullable(),tokenUsage:z.object({input:n,output:n}).nullable()});
export const eventPage=z.object({items:z.array(z.object({sequence:n,id:s,agent_id:s,session_id:s,received_at:s,payload:activity})),nextCursor:n});
export const step=z.object({id:s,actor_id:s,stage:s,event_id:s,outcome:s,created_at:s});
export const stages=["understand","locate","verify","find-solution","implement","test"] as const;
export const incident=z.object({id:s,agent_id:s,session_id:s,event_id:s,status:s,severity:s,stage:n,failures:n,created_at:s,updated_at:s,
 details:z.object({policyId:maybe,policyVersion:maybe,reasonCode:maybe,sanitizedResource:maybe,recommendation:s,toolCallId:maybe}),steps:z.array(step).optional()});
export const policy=z.object({id:s,name:s,active:z.boolean(),current_version:s,workspace_id:s});
export const rule=z.object({id:s,name:s,description:s,recommendation:s,enabled:z.boolean(),
 kind:z.enum(["destructive","sensitive","protected","boundary","tool","repeat","budget","approval"]),match:z.array(s),
 decision:z.enum(["allow","deny"]),severity:z.enum(["low","medium","high"]),priority:z.number().int(),threshold:z.number().int().min(1).max(10000).optional(),windowMs:z.number().int().min(1).max(3600000).optional()});
export const configuration=z.object({version:s.regex(/^[\w.-]{1,64}$/),rules:z.array(rule).min(1).max(128)});
export const version=z.object({id:s,policy_id:s,digest:s,configuration,created_at:s});
export const approval=z.object({id:s,agent_id:s,session_id:s,tool_call_id:maybe,observed_at:s});
export const overview=z.object({registeredAgents:n,connectedAgents:n,historicalSessions:n,activeSessions:n,observedToolCalls:n,allowedDecisions:n,blockedDecisions:n,successfulExecutions:n,failedExecutions:n,openIncidents:n,resolvedIncidents:n,activePolicies:n,incidentSeverity:z.record(s,n),toolCategories:z.record(s,n),meanExecutionDurationMs:n.nullable(),inputTokens:n.nullable(),outputTokens:n.nullable(),meanIngestionLatencyMs:n.nullable(),connectionHealth:z.record(s,n)});
export type Activity=z.infer<typeof activity>;
export type Agent=z.infer<typeof agent>;
export type Incident=z.infer<typeof incident>;
export type Rule=z.infer<typeof rule>;
export type Config=z.infer<typeof configuration>;
export type Overview=z.infer<typeof overview>;
export class APIError extends Error{
 constructor(public status:number){super(({401:"Your session has expired.",403:"This action requires additional workspace access.",404:"This record is unavailable.",409:"The record changed or the evidence does not match the required stage.",422:"Check the fields and use a new version identifier.",429:"Too many requests. Try again shortly.",503:"The service is currently unavailable."} as Record<number,string>)[status]??"The request could not be completed.");}
}
export async function api<T>(path:string,schema:z.ZodType<T>,signal?:AbortSignal,mutation?:{method:string;body:unknown}):Promise<T>{
 const response=await fetch("/api/gateway/"+path,{signal,cache:"no-store",method:mutation?.method,
  headers:mutation?{"Content-Type":"application/json"}:undefined,body:mutation?JSON.stringify(mutation.body):undefined});
 if(!response.ok)throw new APIError(response.status);
 const parsed=schema.safeParse(await response.json()); if(!parsed.success)throw new Error("The service returned an unsupported response.");
 return parsed.data;
}
