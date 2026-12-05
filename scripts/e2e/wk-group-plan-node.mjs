// G4: actual node controls -> native CPU job identity/output verification.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190",TYPE="WorkspaceKit/GroupExecutionPlan";
const root=await(await fetch(BASE+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const stats=await(await fetch(BASE+"/system_stats")).json();assert.ok(stats.devices.every(d=>d.type==="cpu"));
const queue=await(await fetch(BASE+"/queue")).json();assert.equal(queue.queue_pending.length+queue.queue_running.length,0);
const prompt={
 "1":{class_type:"PrimitiveInt",inputs:{value:31}},"2":{class_type:"ComfyMathExpression",inputs:{expression:"a * 2","values.a":["1",0]}},"3":{class_type:"PreviewAny",inputs:{source:["2",1]}},
 "4":{class_type:"ComfyMathExpression",inputs:{expression:"a + 5","values.a":["2",1]}},"5":{class_type:"PreviewAny",inputs:{source:["4",1]}},
 "6":{class_type:"PrimitiveInt",inputs:{value:131}},"7":{class_type:"ComfyMathExpression",inputs:{expression:"a * 3","values.a":["6",0]}},"8":{class_type:"PreviewAny",inputs:{source:["7",1]}}
};
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1920,height:1080}}),page=await context.newPage();
const report={status:"RUNNING",cases:[],errors:[]};page.on("pageerror",e=>report.errors.push(e.stack||e.message));
const pass=(name,details={})=>{report.cases.push({name,status:"PASS",...details});console.log("PASS "+name);};
const runState=()=>page.evaluate(()=>JSON.parse(JSON.stringify(window.Workspace2CanvasGroups._groupPlanRuntime.controller.state)));
async function terminal(){
 await page.waitForFunction(()=>{const c=window.Workspace2CanvasGroups._groupPlanRuntime.controller;return !c.running&&["completed","failed","stopped","unconfirmed"].includes(c.state.status);},null,{timeout:90000});return runState();
}
async function job(id){const r=await fetch(BASE+"/api/jobs/"+id);assert.equal(r.status,200);const data=await r.json();assert.equal(data.id,id);return data;}
let originalSetting;
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.Workspace2CanvasGroups?._groupPlanRuntime);
 originalSetting=await page.evaluate(()=>window.app.extensionManager.setting.get("Comfy.VueNodes.Enabled"));
 await page.evaluate(()=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",false));
 const groups=await page.evaluate(async prompt=>{
  const a=window.app,wk=window.Workspace2CanvasGroups;
  await a.loadApiJson(prompt,"WK G4 numeric scheduler");
  const positions={1:[100,240],2:[410,240],3:[740,240],4:[410,620],5:[740,620],6:[1150,680],7:[1450,680],8:[1780,680]};
  for(const n of a.graph._nodes)n.pos=positions[n.id];
  a.canvas.ds.scale=.85;a.canvas.ds.offset=[20,20];a.graph.change();
  async function create(ids,title){const before=new Set(Object.keys(wk.groups));a.canvas.deselectAllNodes();a.canvas.selectItems(ids.map(id=>a.graph.getNodeById(id)));await wk.createGroupFromSelection();const id=Object.keys(wk.groups).find(k=>!before.has(k));if(!id)throw Error("group create failed");wk.groups[id].title=title;wk.syncGroupsToExtra();return id;}
  const result={A:await create([1,2,3],"G4 A"),B:await create([4,5],"G4 B"),C:await create([6,7,8],"G4 C")};
  a.canvas.deselectAllNodes();wk.clearGroupSelection();a.canvas.setDirty(true,true);
  for(const id of [1,6])a.graph.getNodeById(id).widgets.find(w=>w.name==="control_after_generate").value="fixed";
  return {ids:result,targets:Object.fromEntries(Object.entries(result).map(([k,v])=>[k,wk._getGroupExecutionTargets([v]).map(t=>t.executionId)]))};
 },prompt);
 assert.deepEqual(groups.targets,{A:["3"],B:["5"],C:["8"]});
 // Actual double-click native search and keyboard Enter create the node.
 await page.mouse.dblclick(1100,180);await page.getByRole("combobox").last().fill("WK Group Execution Plan");
 await page.getByText("WK Group Execution Plan",{exact:true}).waitFor({state:"visible",timeout:8000});
 await page.keyboard.press("Enter");
 await page.waitForFunction(type=>window.app.graph._nodes.some(n=>n.type===type),TYPE);
 await page.waitForFunction(()=>!document.querySelector('input[aria-controls="results-list"]'));
 const ghost=await page.evaluate(()=>window.app.canvas.state?.ghostNodeId??null);
 if(ghost!==null){
   // Native search has ghost placement until a genuine canvas click.
   await page.mouse.move(1160,150);
   const hit=await page.evaluate(()=>document.elementFromPoint(1160,150)?.outerHTML?.slice(0,220));
   console.log("placement hit "+hit);
   await page.mouse.click(1160,150);
   await page.waitForFunction(()=>window.app.canvas.state.ghostNodeId==null,null,{timeout:6000});
 }
 const id=await page.evaluate(type=>{const a=window.app,n=a.graph._nodes.find(n=>n.type===type);a.canvas.ds.scale=.8;a.canvas.ds.offset=[0,0];n.pos=[1120,120];n.size=[720,485];a.canvas.setDirty(true,true);return String(n.id);},TYPE);
 const panel=page.getByTestId("wk-group-plan-node");await panel.waitFor({state:"visible"});
 const select=panel.locator(".wk-plan-tools select"),row=i=>panel.locator('[data-step-index="'+i+'"]');
 async function add(gid){await select.selectOption(gid);await panel.getByTestId("wk-plan-add").click();}
 async function field(locator,value){await locator.fill(String(value));await locator.press("Tab");}
 await add(groups.ids.A);await add(groups.ids.C);await add(groups.ids.B);
 await row(2).locator("button").first().click({timeout:6000});
 assert.match(await row(1).innerText(),/G4 B/);
 await row(2).locator('input[type="checkbox"]').uncheck();
 await field(row(0).locator('input[type="number"]').nth(0),2);
 await field(row(0).locator('input[type="number"]').nth(1),1);
 await row(0).locator("select").selectOption("increment");await row(1).locator("select").selectOption("fixed");
 await page.evaluate(({A,C})=>{const wk=window.Workspace2CanvasGroups;wk.selectOnlyGroup(A);wk.toggleGroupSelection(C);},groups.ids);
 await panel.getByTestId("wk-plan-add-union").click();
 await field(panel.getByTestId("wk-plan-loops"),2);
 const initial=await page.evaluate(id=>{const a=window.app,n=a.graph.getNodeById(id);return {cfg:n.properties.wkGroupPlan,scope:a.graph.extra.workspacekit.groupPlanScopeId};},id);
 assert.equal(initial.cfg.scopeId,initial.scope);assert.equal(initial.cfg.loops,2);assert.equal(initial.cfg.steps.length,4);
 assert.deepEqual(initial.cfg.steps[3].groupIds,[groups.ids.A,groups.ids.C]);assert.equal(initial.cfg.steps[2].enabled,false);
 await panel.getByTestId("wk-plan-start").click();
 await page.waitForFunction(()=>{const c=window.Workspace2CanvasGroups._groupPlanRuntime.controller;return c.running||c.state.status==="completed";},null,{timeout:15000});
 const result=await terminal();assert.equal(result.status,"completed",JSON.stringify(result));assert.equal(result.done,8);assert.equal(result.total,8);assert.equal(new Set(result.jobs.map(j=>j.promptId)).size,8);
 const details=await Promise.all(result.jobs.map(j=>job(j.promptId)));
 const values=details.map(j=>Object.fromEntries(Object.entries(j.outputs).map(([id,v])=>[id,v.text])));
 assert.deepEqual(values,[{"3":["62"]},{"3":["64"]},{"5":["69"]},{"3":["62"],"8":["393"]},{"3":["66"]},{"3":["68"]},{"5":["73"]},{"3":["62"],"8":["393"]}]);
 for(let i=1;i<details.length;i++)assert.ok(details[i].create_time>=details[i-1].execution_end_time);
 for(const [a,b] of [[0,1],[1,2],[4,5],[5,6]])assert.ok(details[b].create_time-details[a].execution_end_time>=900);
 for(const detail of details)assert.ok(!Object.hasOwn(detail.workflow.prompt,id),"virtual plan leaked into backend payload");
 assert.equal(await page.evaluate(()=>window.app.graph.getNodeById(1).widgets.find(w=>w.name==="value").value),31);
 pass("native search, real node controls, ordered/union/repeat/loop/delay/seed, eight actual CPU jobs",{values,ids:result.jobs.map(j=>j.promptId)});
 await page.screenshot({path:join(lab,"g4-plan-node.png")});
 // Same-workflow native copy/paste keeps config; both use one runtime.
 const saved=await page.evaluate(id=>{
  const a=window.app,n=a.graph.getNodeById(id);
  a.canvas.deselectAllNodes();a.canvas.selectItems([n]);a.canvas.copyToClipboard();
  a.canvas.graph_mouse=[1120,620];const prior=new Set(a.graph._nodes.map(n=>String(n.id)));a.canvas.pasteFromClipboard();
  const clone=a.graph._nodes.find(n=>!prior.has(String(n.id))&&n.type===n.type&&n.type==="WorkspaceKit/GroupExecutionPlan");
  if(!clone)throw Error("native paste missing");clone.pos=[1120,640];
  a.canvas.setDirty(true,true);
  return {id:String(clone.id),cfg:clone.properties.wkGroupPlan,source:n.properties.wkGroupPlan,detached:clone.properties.wkGroupPlan!==n.properties.wkGroupPlan};
 },id);
 assert.deepEqual(saved.cfg,saved.source);assert.ok(saved.detached);assert.notEqual(saved.id,id);
 pass("native same-workflow clipboard paste preserves independent configuration");
 // Keep one owner: change original plan to delayed two jobs, start, then
 // ensure the other node cannot submit and deleting owner stops subsequent jobs.
 await page.evaluate(({id,A})=>{const a=window.app,n=a.graph.getNodeById(id);const cfg=n.properties.wkGroupPlan;n.properties.wkGroupPlan={...cfg,loops:1,steps:[{groupIds:[A],enabled:true,repeat:2,delayMs:10000,seedPolicy:"native"}]};n._refreshPlan(true);window.Workspace2CanvasGroups.commitGroupChange(a.graph);},{id,A:groups.ids.A});
 const panels=page.getByTestId("wk-group-plan-node");assert.equal(await panels.count(),2);
 const primary=panels.first();await primary.getByTestId("wk-plan-start").click();
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status==="delay");
 assert.ok(await panels.nth(1).getByTestId("wk-plan-start").isDisabled());assert.ok(await panels.nth(1).getByTestId("wk-plan-stop").isDisabled());
 const refused=await page.evaluate(async other=>{const rt=window.Workspace2CanvasGroups._groupPlanRuntime;try{await rt.start(window.app.graph.getNodeById(other));return false;}catch(e){return e.message==="scheduler-busy";}},saved.id);
 assert.ok(refused);
 await page.evaluate(id=>{const a=window.app;a.graph.remove(a.graph.getNodeById(id));a.graph.change();},id);
 const stopped=await terminal();assert.equal(stopped.status,"stopped");assert.equal(stopped.done,1);assert.equal(stopped.jobs.length,1);
 pass("single browser owner, delete executing node stops subsequent jobs");
 // Copy the remaining plan to a different workflow with deliberately identical
 // WK IDs. Scope, not names or accidental IDs, must refuse execution.
 const source=await page.evaluate(()=>window.app.graph.serialize());
 const foreign=JSON.parse(JSON.stringify(source));foreign.nodes=foreign.nodes.filter(n=>n.type!==TYPE);foreign.extra.workspacekit.groupPlanScopeId="foreign-scope-fixture";
 await page.evaluate(({wf,other})=>{const a=window.app;a.canvas.deselectAllNodes();a.canvas.selectItems([a.graph.getNodeById(other)]);a.canvas.copyToClipboard();return a.loadGraphData(wf,true,true,"G4 foreign fixture");},{wf:foreign,other:saved.id});
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._restoreReady);
 const pasted=await page.evaluate(()=>{const a=window.app;a.canvas.graph_mouse=[1100,150];a.canvas.pasteFromClipboard();const n=a.graph._nodes.find(n=>n.type==="WorkspaceKit/GroupExecutionPlan");n.pos=[1120,120];n.size=[720,485];a.canvas.setDirty(true,true);return {id:String(n.id),cfg:n.properties.wkGroupPlan,scope:a.graph.extra.workspacekit.groupPlanScopeId};});
 assert.equal(pasted.cfg.scopeId,initial.scope);assert.notEqual(pasted.scope,initial.scope);
 const fp=page.getByTestId("wk-group-plan-node");await fp.waitFor({state:"visible"});
 assert.ok(await fp.getByTestId("wk-plan-start").isDisabled());
 console.log("foreign state "+JSON.stringify(await page.evaluate(id=>{const a=window.app,wk=window.Workspace2CanvasGroups,n=a.graph.getNodeById(id);return {live:wk._groupPlanRuntime.live(n),mode:n.mode,needRestore:wk._needRestore,ready:wk._restoreReady,root:a.graph===a.rootGraph,scope:a.graph.extra.workspacekit.groupPlanScopeId,nodeScope:n.properties.wkGroupPlan.scopeId};},pasted.id)));
 await page.waitForFunction(()=>!window.Workspace2CanvasGroups._needRestore,null,{timeout:6000});
 const bad=await page.evaluate(async id=>{const rt=window.Workspace2CanvasGroups._groupPlanRuntime;try{await rt.start(window.app.graph.getNodeById(id));return null;}catch(e){return e.message;}},pasted.id);
 assert.equal(bad,"foreign-plan-scope");
 assert.deepEqual(pasted.cfg,saved.cfg);
 pass("cross-workflow clipboard paste refuses even colliding IDs and retains original plan");
 // Explicit rebind requires confirmation; no automatic wipe or execution.
 page.once("dialog",d=>d.dismiss());await fp.getByTestId("wk-plan-reset-binding").click();
 assert.deepEqual(await page.evaluate(id=>window.app.graph.getNodeById(id).properties.wkGroupPlan,pasted.id),pasted.cfg);
 page.once("dialog",d=>d.accept());await fp.getByTestId("wk-plan-reset-binding").click();
 const empty=await page.evaluate(id=>window.app.graph.getNodeById(id).properties.wkGroupPlan,pasted.id);
 assert.deepEqual(empty,{schemaVersion:1,scopeId:null,loops:1,steps:[]});
 pass("cross-workflow rebind cancel and explicit reset");
 assert.deepEqual(report.errors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{if(originalSetting!==undefined)try{await page.evaluate(v=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",v),originalSetting);}catch{}await browser.close();await writeFile(join(lab,"g4-node-execution-results.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
