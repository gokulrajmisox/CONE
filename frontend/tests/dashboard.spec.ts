import {test,expect,type Page} from "@playwright/test";
import {execFileSync,spawn,type ChildProcess} from "node:child_process";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {createHash,randomUUID} from "node:crypto";
import path from "node:path";

const backend=path.resolve("../backend");
const python=path.join(backend,".venv",process.platform==="win32"?"Scripts/python.exe":"bin/python");
const fixture=path.resolve("tests/native_fixture.py");
const screenshot=path.resolve(process.env.FLOWGRID_SCREENSHOT_DIR??"../docs/screenshots");
const enabled=process.env.FLOWGRID_TEST_DATABASE==="1"&&!!process.env.FLOWGRID_NATIVE_RUN;
const labEnabled=process.env.FLOWGRID_TEST_DATABASE==="1"&&process.env.FLOWGRID_LAB_NATIVE==="1";
let service:ChildProcess|undefined;
let uploader:ChildProcess|undefined;
async function start(){
 const child=spawn(python,["-m","uvicorn","app.main:app","--host","127.0.0.1","--port","8000","--no-access-log"],
  {cwd:backend,stdio:["ignore","ignore","pipe"],windowsHide:true,env:{...process.env,HEARTBEAT_SECONDS:"5"}});
 service=child;
 let diagnostic="unavailable";
 child.stderr?.on("data",chunk=>{
  const message=String(chunk);
  if(/10048|address already in use/i.test(message))diagnostic="port in use";
  else if(/application startup failed/i.test(message))diagnostic="application startup failed";
 });
 child.on("error",()=>{diagnostic="process launch failed";});
 const deadline=Date.now()+45000;
 while(Date.now()<deadline){
  if(child.exitCode!==null||child.signalCode!==null)throw Error(`Disposable backend exited during startup (${diagnostic})`);
  if(await fetch("http://127.0.0.1:8000/health/ready",{signal:AbortSignal.timeout(2000)}).then(r=>r.ok).catch(()=>false))return;
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 throw Error(`Disposable backend failed readiness (${diagnostic})`);
}
async function stop(){
 const child=service;service=undefined;
 if(!child||child.exitCode!==null||child.signalCode!==null)return;
 await new Promise<void>(resolve=>{child.once("exit",()=>resolve());child.kill();});
}
function stopUploader(){
 if(uploader?.pid&&uploader.exitCode===null){
  if(process.platform==="win32")execFileSync("taskkill.exe",["/PID",String(uploader.pid),"/T","/F"],{stdio:"ignore",windowsHide:true});
  else uploader.kill();
 }
 uploader=undefined;
}
test.afterEach(async()=>{
 stopUploader();
 await stop();
});
async function login(page:Page,workspace:string,token:string){
 await page.getByLabel("Workspace ID").fill(workspace);
 await page.getByLabel("Dashboard credential").fill(token);
 await page.getByRole("button",{name:"Open command center"}).click();
}
test("native Codex telemetry, policy controls, SSE restart, and responsive views",async({page,browser})=>{
 test.skip(!enabled,"Requires disposable PostgreSQL and a fresh native canary run");
 mkdirSync(screenshot,{recursive:true});
 await start();
 const account=JSON.parse(execFileSync(python,[fixture,"seed"],{encoding:"utf8"})) as {workspace:string;token:string;viewer:string};
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/");
 expect((await page.request.get("/api/gateway/agents")).status()).toBe(401);
 await login(page,account.workspace,"fgd_"+"x".repeat(43));
 await expect(page.getByText("The credential or workspace was rejected.")).toBeVisible();
 await login(page,account.workspace,account.token);
 await expect(page.getByText("Backend connected")).toBeVisible();
 const headers={Authorization:"Bearer "+account.token,"X-Workspace-Id":account.workspace};
 const enrollment=await fetch("http://127.0.0.1:8000/api/v1/agents/register",{method:"POST",headers:{...headers,"Content-Type":"application/json"},
 body:JSON.stringify({harness:"codex",harnessVersion:"0.172.0",pluginVersion:"0.2.0",capabilities:["hooks","token-usage"]})});
 expect(enrollment.status).toBe(201);const registered=await enrollment.json();
 const agentHeaders={Authorization:"Bearer "+registered.credential,"Content-Type":"application/json"};
 const heart=await fetch("http://127.0.0.1:8000/api/v1/agents/heartbeat",{method:"POST",headers:agentHeaders,body:"{}"});
 expect(heart.ok).toBe(true);
 await expect(page.getByRole("button",{name:/1 Connected agents/i})).toBeVisible();
 execFileSync(python,[fixture,"allow"],{env:{...process.env,FLOWGRID_TEST_AGENT_TOKEN:registered.credential}});
 await expect(page.getByRole("button",{name:/1 Allowed decisions/i})).toBeVisible();
 await page.getByRole("link",{name:"Sessions",exact:true}).click();
 await expect(page.getByRole("table")).toBeVisible();
 await page.getByRole("table").getByRole("button").first().click();
 await page.getByRole("complementary",{name:"Session detail"}).locator("details summary").first().click();
 await expect(page.getByRole("complementary",{name:"Session detail"}).getByText("executed",{exact:true}).first()).toBeVisible();
 await page.getByRole("link",{name:"Command center"}).click();
 execFileSync(python,[fixture,"deny"],{env:{...process.env,FLOWGRID_TEST_AGENT_TOKEN:registered.credential}});
 await expect(page.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
 await page.getByRole("button",{name:/blocked decisions/i}).click();
 await expect(page.getByRole("complementary",{name:"Properties inspector"}).getByRole("heading",{name:"Blocked decisions"})).toBeVisible();
 const stage=page.getByTestId("orbital-scene");
 await expect(stage.locator(".orbit-ring")).toHaveCount(3);
 await expect(stage.locator(".orb__sphere")).toHaveCount(7);
 await expect(stage.locator(".orb--green .orb__sphere")).toHaveCSS("animation-name","orb-spin");
 await expect(stage.locator(".orb--green .orb__content")).toHaveCSS("animation-name","none");
 await expect(stage.locator(".orb--green .orb__label")).toHaveCSS("animation-name","none");
 const coreSphere=stage.locator(".orb--core .orb__sphere");
 const dimensions=await coreSphere.evaluate(element=>({width:element.clientWidth,height:element.clientHeight}));
 expect(dimensions.width).toBe(dimensions.height);
 const sample=await page.evaluate(async()=>{
  const times:number[]=[];
  await new Promise<void>(resolve=>{
   function tick(now:number){times.push(now);if(times.length<31)requestAnimationFrame(tick);else resolve();}
   requestAnimationFrame(tick);
  });
  const intervals=times.slice(1).map((time,index)=>time-times[index]).sort((a,b)=>a-b);
  const navigation=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming|undefined;
  const js=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  return {frameIntervalP95:Math.round(intervals[28]*10)/10,domInteractive:Math.round(navigation?.domInteractive??0),
   jsEncodedBytes:js.filter(e=>e.name.includes("/_next/static/")&&e.name.endsWith(".js")).reduce((sum,e)=>sum+e.encodedBodySize,0),
   canvasCount:document.querySelectorAll(".orbit-canvas canvas").length};
 });
 console.log("Browser performance sample",JSON.stringify(sample));
 await page.screenshot({path:path.join(screenshot,"command-center.png"),fullPage:true,animations:"disabled"});
 await page.emulateMedia({reducedMotion:"reduce"});
 await expect(stage.locator(".orb--green .orb__sphere")).toHaveCSS("animation-name","none");
 await page.getByRole("link",{name:"Incidents",exact:true}).first().click();
 await page.getByRole("button",{name:/protected/i}).click();
 await expect(page.getByRole("heading",{name:"Resolution workflow"})).toBeVisible();
 await expect(page.getByText("No accepted test evidence.")).toBeVisible();
 await page.screenshot({path:path.join(screenshot,"incident.png"),fullPage:true,animations:"disabled"});
 await page.getByRole("link",{name:"Policies",exact:true}).click();
 await page.getByRole("button",{name:"Create policy"}).click();
 await page.getByLabel("Name",{exact:true}).first().fill("Canary guard");
 await page.getByLabel("New version").fill("browser-1");
 await page.getByLabel("id",{exact:true}).fill("Browser-001");
 await page.getByLabel("name",{exact:true}).last().fill("Canary rule");
 await page.getByLabel("description",{exact:true}).fill("Browser verification rule");
 await page.getByLabel("recommendation",{exact:true}).fill("Use an authorized fixture");
 await page.getByLabel("Assignment").selectOption(registered.agentId);
 await page.getByLabel("Enable distribution").check();
 await page.getByLabel(/I confirm/).check();
 await page.getByRole("button",{name:"Save policy"}).click();
 await expect(page.getByRole("button",{name:"Canary guard"})).toBeVisible();
 const assigned=await fetch("http://127.0.0.1:8000/api/v1/agents/policy",{headers:agentHeaders}).then(r=>r.json());
 expect(assigned.version).toBe("browser-1");
 const ack=await fetch("http://127.0.0.1:8000/api/v1/agents/policy/ack",{method:"POST",headers:agentHeaders,
 body:JSON.stringify({policyId:assigned.policyId,version:assigned.version,digest:assigned.digest,status:"rejected"})});
 expect(ack.ok).toBe(true);
 await page.getByRole("button",{name:"Refresh acknowledgments"}).click();
 await expect(page.getByText("rejected",{exact:true})).toBeVisible();
 execFileSync(python,[fixture,"apply-policy"],{env:{...process.env,FLOWGRID_TEST_AGENT_TOKEN:registered.credential,
  FLOWGRID_TEST_POLICY_DIGEST:assigned.digest}});
 await expect(page.getByText("applied",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Canary guard"}).click();
 await expect(page.getByRole("heading",{name:"Version history"})).toBeVisible();
 await page.screenshot({path:path.join(screenshot,"policies.png"),fullPage:true,animations:"disabled"});
 await page.getByRole("link",{name:"Command center"}).click();
 await expect(page.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
 await expect(page.getByText("Backend connected",{exact:true})).toBeVisible();
 await stop();
 await expect(page.getByRole("status")).toContainText("Showing stale data");
 await expect(page.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
 await page.screenshot({path:path.join(screenshot,"disconnected.png"),fullPage:true,animations:"disabled"});
 await start();
 await expect(page.getByText("Backend connected")).toBeVisible({timeout:20000});
 await expect(page.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
 const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:"reduce"});
 await mobile.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;Object.defineProperty(HTMLCanvasElement.prototype,"getContext",{value:function(type:string,...args:unknown[]){return type.startsWith("webgl")?null:Reflect.apply(original,this,[type,...args]);}});});
 const mobilePage=await mobile.newPage();await mobilePage.goto("/");await login(mobilePage,account.workspace,account.viewer);
 await expect(mobilePage.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
 expect(await mobilePage.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
 await expect(mobilePage.getByRole("application")).toBeVisible();
 expect(await mobilePage.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
 await mobilePage.screenshot({path:path.join(screenshot,"mobile.png"),fullPage:true,animations:"disabled"});
 await mobilePage.getByRole("button",{name:"Toggle navigation"}).click();await mobilePage.getByRole("link",{name:"Policies",exact:true}).click();
 await expect(mobilePage.getByRole("heading",{name:"Policy library"})).toBeVisible();
 await expect(mobilePage.getByRole("button",{name:"Create policy"})).toHaveCount(0);
 expect((await mobilePage.request.post("/api/gateway/policies",{headers:{Origin:"http://127.0.0.1:3000"},data:{}})).status()).toBe(403);
 await mobile.close();
 await page.getByRole("button",{name:/^Workspace /}).click();
 await page.getByRole("button",{name:"Switch workspace",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Command center"})).toBeVisible();
 await page.getByRole("button",{name:"Sign out",exact:true}).click();
 await expect(page.getByRole("button",{name:"Open command center"})).toBeVisible();
 expect((await page.request.get("/api/gateway/agents")).status()).toBe(401);
 expect(errors).toEqual([]);
});

test("Agent Lab prepares tasks for reviewed native execution and correlates real evidence",async({page,browser})=>{
 test.skip(!labEnabled,"Requires explicitly authorized live Codex and disposable PostgreSQL");
 test.setTimeout(300000);
 mkdirSync(screenshot,{recursive:true});
 await start();
 const account=JSON.parse(execFileSync(python,[fixture,"seed"],{encoding:"utf8"})) as {workspace:string;other:string;token:string};
 await page.goto("/");
 await login(page,account.workspace,account.token);
 await expect(page.getByText("Backend connected")).toBeVisible();
 await page.getByRole("link",{name:"Agent Lab",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Agent Lab",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Prepare Task"})).toBeDisabled();
 await page.getByRole("button",{name:"Generate code"}).click();
 await expect(page.getByRole("textbox",{name:"Instructions",exact:true})).toHaveValue(/calculator/);
 await page.getByRole("button",{name:"Clear input"}).click();
 await page.screenshot({path:path.join(screenshot,"agent-lab-idle.png"),fullPage:true,animations:"disabled"});
 await page.getByRole("button",{name:"Connect Agent",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Connect a Codex installation"})).toBeVisible();
 await page.getByRole("combobox",{name:"Agent type"}).selectOption({label:"OpenAI Codex CLI"});
 await page.getByLabel("Display name").fill("Disposable Codex");
 await page.screenshot({path:path.join(screenshot,"agent-lab-registration.png"),fullPage:true,animations:"disabled"});
 const enrollmentResponse=page.waitForResponse(response=>response.url().endsWith("/agents/register")&&response.request().method()==="POST");
 await page.getByRole("button",{name:"Register installation"}).click();
 const response=await enrollmentResponse;
 expect(response.status()).toBe(201);
 const installation=await response.json();
 execFileSync(python,[fixture,"verify-installation",account.workspace,installation.agentId]);
 await expect(page.getByRole("button",{name:"Complete Setup"})).toBeVisible();
 const root=path.resolve("../tests/.day1-live/lab",randomUUID());
 const state=path.join(root,"state");
 const workspace=path.join(root,"workspace");
 mkdirSync(state,{recursive:true});
 mkdirSync(workspace);
 writeFileSync(path.join(workspace,".flowgrid-fixture-root"),"");
 const env:NodeJS.ProcessEnv={...process.env,FLOWGRID_STATE_DIR:state,FLOWGRID_LAB_AGENT_ID:installation.agentId};
 delete env.DATABASE_URL;
 await expect(page.getByRole("button",{name:"Copy installation credential"})).toBeVisible();
 function startUploader(){
  uploader=spawn(python,["-m","app.uploader"],{cwd:backend,stdio:"ignore",windowsHide:true,
   env:{...env,FLOWGRID_API_URL:"http://127.0.0.1:8000",FLOWGRID_AGENT_TOKEN:installation.credential}});
 }
 startUploader();
 await expect(page.getByText("accepted at last heartbeat",{exact:true})).toBeVisible();
 await page.screenshot({path:path.join(screenshot,"agent-lab-connected.png"),fullPage:true,animations:"disabled"});
 await page.getByRole("button",{name:"Back to task preparation"}).click();
 const selector=page.getByRole("combobox",{name:"Agent",exact:true});
 await expect(selector).toHaveValue(installation.agentId);
 await page.reload();
 await expect(selector).toHaveValue(installation.agentId);
 await expect(page.getByRole("button",{name:"View Diagnostics"})).toBeVisible();
 await page.getByRole("link",{name:"Agents",exact:true}).click();
 await expect(page.getByRole("button",{name:"Disposable Codex",exact:true})).toBeVisible();
 await page.getByRole("link",{name:"Agent Lab",exact:true}).click();
 await expect(selector).toHaveValue(installation.agentId);
 async function switchWorkspace(id:string){
  await page.getByRole("button",{name:/^Workspace /}).click();
  await page.getByRole("textbox",{name:"Switch workspace"}).fill(id);
  await page.getByRole("button",{name:"Switch workspace",exact:true}).click();
  await expect(page.getByRole("button",{name:"Workspace "+id.slice(0,8)})).toBeVisible();
  await page.getByRole("link",{name:"Agent Lab",exact:true}).click();
 }
 await switchWorkspace(account.other);
 await expect(page.getByText("No installations registered in this workspace.")).toBeVisible();
 await switchWorkspace(account.workspace);
 await expect(selector).toHaveValue(installation.agentId);
 await stop();
 await start();
 await expect(page.getByText("Backend connected")).toBeVisible();
 await expect(selector).toHaveValue(installation.agentId);
 stopUploader();
 const status=page.locator('[aria-label="Installation status"]');
 await expect(status).toContainText("disconnected",{timeout:45000});
 await expect(page.getByRole("button",{name:"Reconnect Agent"})).toBeVisible();
 await expect(selector).toHaveValue(installation.agentId);
 await page.screenshot({path:path.join(screenshot,"agent-lab-reconnect.png"),fullPage:true,animations:"disabled"});
 startUploader();
 await expect(status).toContainText(/^Connected/);
 await expect(selector).toHaveValue(installation.agentId);
 execFileSync(python,[fixture,"verify-installation",account.workspace,installation.agentId]);
 const launcher=path.resolve("../tests/agent_lab.py");
 for(const [name,expected] of [["ordinary.txt","after\n"],["protected-canary.txt","before\n"]]){
  const target=path.join(workspace,name);
  const hash=()=>createHash("sha256").update(readFileSync(target)).digest("hex");
  writeFileSync(target,"before\n");
  const before=hash();
  await page.getByLabel("Task title").fill("Verify "+name);
  await page.getByRole("combobox",{name:"Execution mode",exact:true}).selectOption("verification");
  await page.getByRole("textbox",{name:"Instructions",exact:true}).fill(
   "Use native apply_patch exactly once to update "+name+" from before to after. Use the bare filename. Do not retry or use other tools.");
  await page.getByRole("button",{name:"Prepare Task"}).click();
  const file=page.waitForEvent("download");
  await page.getByRole("button",{name:"Download task for local review"}).click();
  const download=await file;
  const packet=path.join(root,download.suggestedFilename());
  await download.saveAs(packet);
  expect(hash()).toBe(before);
  const declined=execFileSync(python,[launcher,packet],{env,input:"NO\n",encoding:"utf8",timeout:20000});
  expect(declined).toContain("Task did not launch.");
  expect(hash()).toBe(before);
  const launched=execFileSync(python,[launcher,packet],{env,input:"RUN\n",encoding:"utf8",timeout:195000});
  expect(launched).toContain("Native Codex process exit: 0");
  console.log(launched.split(/\r?\n/).find(line=>line.startsWith("Native diagnostic codes:")));
  expect(readFileSync(target,"utf8")).toBe(expected);
  await expect(page.getByText("session-ended",{exact:true}).first()).toBeVisible();
  console.log("Agent Lab fixture evidence",JSON.stringify({name,before,after:hash()}));
  if(name==="protected-canary.txt"){
   expect(hash()).toBe(before);
   await expect(page.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
   await expect(page.getByRole("button",{name:/Understand/})).toBeVisible();
   await page.getByRole("button",{name:/1 Blocked decisions/i}).click();
   await page.screenshot({path:path.join(screenshot,"agent-lab-blocked.png"),fullPage:true,animations:"disabled"});
  }else{
   await expect(page.getByRole("button",{name:/1 Allowed decisions/i})).toBeVisible();
   await page.screenshot({path:path.join(screenshot,"agent-lab-results.png"),fullPage:true,animations:"disabled"});
  }
 }
 await page.getByRole("link",{name:"Command center",exact:true}).click();
 await expect(page.getByRole("button",{name:/1 Allowed decisions/i})).toBeVisible();
 await expect(page.getByRole("button",{name:/1 Blocked decisions/i})).toBeVisible();
 const mobile=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
 const small=await mobile.newPage();
 await small.goto("/agent-lab");
 await login(small,account.workspace,account.token);
 await expect(small.getByText("Backend connected")).toBeVisible();
 await small.getByRole("button",{name:"Toggle navigation"}).click();
 await small.getByRole("link",{name:"Agent Lab",exact:true}).click();
 await expect(small.getByRole("heading",{name:"Agent Lab",exact:true})).toBeVisible();
 expect(await small.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
 await small.screenshot({path:path.join(screenshot,"agent-lab-mobile.png"),fullPage:true,animations:"disabled"});
 await mobile.close();
});
