// G4: Nodes 2.0 real controls, native save/open/reload/history and switch during a run.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190",TYPE="WorkspaceKit/GroupExecutionPlan",TEST_PATH="__WK_TEST__/wk-g4-plan-save-"+Date.now()+".json",OFFICIAL_PATH="workflows/"+TEST_PATH;
const root=await(await fetch(BASE+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));assert.equal(basename(lab),"groups-v2-p0-20261205");
const stats=await(await fetch(BASE+"/system_stats")).json();assert.ok(stats.devices.every(d=>d.type==="cpu"));
const queue=await(await fetch(BASE+"/queue")).json();assert.equal(queue.queue_pending.length+queue.queue_running.length,0);
const browser=await chromium.launch({headless:true}),context=await browser.newContext({viewport:{width:1920,height:1080}}),page=await context.newPage();
const report={status:"RUNNING",path:TEST_PATH,cases:[],errors:[]};page.on("pageerror",e=>report.errors.push(e.stack||e.message));let submissions=0;page.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname.endsWith("/prompt"))submissions++;});
const pass=(name,details={})=>{report.cases.push({name,status:"PASS",...details});console.log("PASS "+name);};
const prompt={"1":{class_type:"PrimitiveInt",inputs:{value:31}},"2":{class_type:"PreviewAny",inputs:{source:["1",0]}},"3":{class_type:"PrimitiveInt",inputs:{value:47}},"4":{class_type:"PreviewAny",inputs:{source:["3",0]}}};
async function req(path,body){const r=await fetch(BASE+path,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const data=await r.json();assert.ok(r.ok&&data.ok!==false,JSON.stringify(data));return data;}
async function ready(){await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.Workspace2CanvasGroups?._groupPlanRuntime,null,{timeout:45000});}
async function open(){await page.evaluate(async()=>window.app.extensionManager.workflow.syncWorkflows?.());
const sidebar=page.locator('[aria-label="WorkspaceKit"], .workspace2-tab-button').first();await sidebar.waitFor({state:"visible",timeout:35000});if(!(await sidebar.evaluate(e=>e.classList.contains("side-bar-button-selected"))))await sidebar.click();
await page.locator('[data-workspace2-module-id="workflows"]').click();
const folder=page.locator('[data-workspace2-item-path="__WK_TEST__"]');await folder.waitFor({state:"visible"});const disclosure=folder.locator(".workspace2-disclosure");if(!(await disclosure.evaluate(e=>e.classList.contains("is-open"))))await disclosure.click();
await page.locator('[data-workspace2-item-path="'+TEST_PATH+'"]').click();
await page.waitForFunction(path=>window.app.extensionManager.workflow.activeWorkflow?.path===path,OFFICIAL_PATH,{timeout:35000});await page.waitForFunction(()=>window.Workspace2CanvasGroups._restoreReady&&!window.Workspace2CanvasGroups._needRestore);if(await sidebar.evaluate(e=>e.classList.contains("side-bar-button-selected")))await sidebar.click();
}
const panel=page.getByTestId("wk-group-plan-node"),row=i=>panel.locator('[data-step-index="'+i+'"]');
const cfg=()=>page.evaluate(type=>JSON.parse(JSON.stringify(window.app.graph._nodes.find(n=>n.type===type).properties.wkGroupPlan)),TYPE);
async function field(locator,value){await locator.fill(String(value));await locator.press("Tab");}
let original;
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});await ready();
 original=await page.evaluate(()=>window.app.extensionManager.setting.get("Comfy.VueNodes.Enabled"));await page.evaluate(()=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",true));
 const fixture=await page.evaluate(async({prompt,type})=>{
  const a=window.app,wk=window.Workspace2CanvasGroups;await a.loadApiJson(prompt,"G4 persistence fixture");
  const positions={1:[120,250],2:[450,250],3:[120,610],4:[450,610]};for(const n of a.graph._nodes)n.pos=positions[n.id];a.graph.change();a.canvas.ds.scale=.85;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);
  // Let Nodes 2.0 publish fresh DOM bounds after programmatic fixture positioning.
  await new Promise(resolve=>setTimeout(resolve,800));
  const ids=[];for(const members of [[1,2],[3,4]]){const before=new Set(Object.keys(wk.groups));a.canvas.deselectAllNodes();a.canvas.selectItems(members.map(i=>a.graph.getNodeById(i)));await wk.createGroupFromSelection();const id=Object.keys(wk.groups).find(k=>!before.has(k));wk.groups[id].title="G4 persistent "+ids.length;ids.push(id);}
  wk.syncGroupsToExtra();a.canvas.deselectAllNodes();wk.clearGroupSelection();const n=window.LiteGraph.createNode(type);n.pos=[950,160];n.size=[760,500];a.graph.add(n);a.canvas.ds.scale=.85;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);
  return {workflow:a.graph.serialize(),ids,id:String(n.id)};
 },{prompt,type:TYPE});
 await req("/workspace2/workflow/save",{path:TEST_PATH,workflow:fixture.workflow});await open();
 await page.evaluate(()=>{const a=window.app;a.canvas.ds.scale=.85;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);});await panel.waitFor({state:"visible"});
 for(const id of fixture.ids){await panel.locator(".wk-plan-tools select").selectOption(id);await panel.getByTestId("wk-plan-add").click();}
 await field(row(0).locator('input[type="number"]').nth(0),2);await field(row(0).locator('input[type="number"]').nth(1),10);await row(1).locator('input[type="checkbox"]').uncheck();await field(panel.getByTestId("wk-plan-loops"),2);
 const saved=await cfg();assert.equal(saved.steps.length,2);assert.equal(saved.steps[0].repeat,2);assert.equal(saved.steps[0].delayMs,10000);assert.equal(saved.loops,2);assert.ok(saved.scopeId);assert.equal(saved.steps[1].enabled,false);
 await page.waitForFunction(()=>window.app.extensionManager.workflow.activeWorkflow.isModified);
 await page.locator(".workspacekit-topbar-save-button").click();await page.waitForFunction(()=>!window.app.extensionManager.workflow.activeWorkflow.isModified,null,{timeout:20000});
 const disk=(await req("/workspace2/workflow/read?path="+encodeURIComponent(TEST_PATH))).workflow,dn=disk.nodes.find(n=>String(n.id)===fixture.id);
 assert.deepEqual(dn.properties.wkGroupPlan,saved);assert.equal(disk.extra.workspacekit.groupPlanScopeId,saved.scopeId);assert.ok(!dn.widgets_values?.length);
 assert.ok(!Object.hasOwn(dn.properties.wkGroupPlan,"status")&&!Object.hasOwn(dn.properties.wkGroupPlan,"jobs"));assert.equal(submissions,0);pass("Nodes 2.0 actual edits and official Save persist only plan configuration");
 await page.reload({waitUntil:"domcontentloaded",timeout:45000});await ready();await open();await page.evaluate(()=>{const a=window.app;a.canvas.ds.scale=.85;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);});
 await panel.waitFor({state:"visible"});assert.deepEqual(await cfg(),saved);console.log("REOPEN",JSON.stringify(await page.evaluate(type=>{const wk=window.Workspace2CanvasGroups,a=window.app,n=a.graph._nodes.find(n=>n.type===type);return {config:n?.properties.wkGroupPlan,scope:a.graph.extra.workspacekit.groupPlanScopeId,groups:Object.keys(wk.groups),restore:wk._needRestore,ready:wk._restoreReady,mode:n?.mode,live:wk._groupPlanRuntime.live(n),running:wk._groupPlanRuntime.controller.running,state:wk._groupPlanRuntime.controller.state,html:document.querySelector(".wk-group-plan-node")?.innerText,startDisabled:document.querySelector('[data-testid="wk-plan-start"]')?.disabled};},TYPE)));await page.waitForFunction(()=>!document.querySelector('[data-testid="wk-plan-start"]').disabled,null,{timeout:8000});
 assert.equal(await panel.getByTestId("wk-plan-loops").inputValue(),"2");assert.equal(await row(0).locator('input[type="number"]').nth(0).inputValue(),"2");assert.equal(await row(1).locator('input[type="checkbox"]').isChecked(),false);assert.equal(submissions,0);
 const state=await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state);assert.equal(state.status,"idle");pass("F5 and official Open restore exact plan, controls ready, no auto execution");
 await field(panel.getByTestId("wk-plan-loops"),3);assert.equal((await cfg()).loops,3);
 await page.evaluate(()=>window.app.extensionManager.workflow.activeWorkflow.changeTracker.undo());await page.waitForFunction(type=>window.app.graph._nodes.find(n=>n.type===type)?.properties.wkGroupPlan.loops===2,TYPE);assert.deepEqual(await cfg(),saved);
 await page.evaluate(()=>window.app.extensionManager.workflow.activeWorkflow.changeTracker.redo());await page.waitForFunction(type=>window.app.graph._nodes.find(n=>n.type===type)?.properties.wkGroupPlan.loops===3,TYPE);assert.equal(await panel.getByTestId("wk-plan-loops").inputValue(),"3");assert.equal(submissions,0);pass("official Undo/Redo restores plan data and widgets");
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._restoreReady&&!window.Workspace2CanvasGroups._needRestore);
 await page.evaluate(()=>{const a=window.app;a.canvas.ds.scale=.85;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);});
 await page.waitForTimeout(800);
 console.log("REDO",JSON.stringify(await page.evaluate(type=>{const wk=window.Workspace2CanvasGroups,a=window.app,n=a.graph._nodes.find(n=>n.type===type);return {groups:Object.fromEntries(Object.entries(wk.groups).map(([id,g])=>[id,g.nodeIds])),restore:wk._needRestore,mode:n?.mode,live:wk._groupPlanRuntime.live(n),running:wk._groupPlanRuntime.controller.running,html:document.querySelector(".wk-group-plan-node")?.innerText,startDisabled:document.querySelector('[data-testid="wk-plan-start"]')?.disabled};},TYPE)));
 await panel.getByTestId("wk-plan-start").click({timeout:8000});await page.waitForFunction(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status==="delay",null,{timeout:30000});
 await page.evaluate(async p=>window.app.loadApiJson(p,"G4 switch during delay"),prompt);
 await page.waitForFunction(()=>!window.Workspace2CanvasGroups._groupPlanRuntime.controller.running,null,{timeout:30000});
 const terminal=await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state);
 assert.ok(["stopped","failed"].includes(terminal.status),JSON.stringify(terminal));assert.equal(terminal.jobs.length,1);assert.equal(terminal.done,1);assert.equal(submissions,1);
 pass("workflow switch stops remaining tasks without auto restart",{statusAtEnd:terminal.status});
 assert.deepEqual(report.errors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);try{console.log("FAILSTATE",JSON.stringify(await page.evaluate(()=>{const wk=window.Workspace2CanvasGroups,b=document.querySelector('[data-testid="wk-plan-start"]'),r=b?.getBoundingClientRect();return {graphScope:window.app.graph?.extra?.workspacekit?.groupPlanScopeId,rootScope:window.app.rootGraph?.extra?.workspacekit?.groupPlanScopeId,nodes:window.app.graph?._nodes.filter(n=>n.type==="WorkspaceKit/GroupExecutionPlan").map(n=>({id:n.id,scope:n.properties.wkGroupPlan.scopeId,graphScope:n.graph?.extra?.workspacekit?.groupPlanScopeId,live:wk._groupPlanRuntime.live(n),graphMatches:n.graph===window.app.graph})),panels:[...document.querySelectorAll(".wk-group-plan-node")].map(p=>({ownerId:p._wkPlanNode?.id,ownerScope:p._wkPlanNode?.graph?.extra?.workspacekit?.groupPlanScopeId,ownerLive:wk._groupPlanRuntime.live(p._wkPlanNode),ownerIsActual:p._wkPlanNode===window.app.graph.getNodeById(p._wkPlanNode?.id),widgetMatches:window.app.graph.getNodeById(p._wkPlanNode?.id)?.widgets?.some(w=>w.element===p)})),groups:Object.keys(wk.groups),need:wk._needRestore,ready:wk._restoreReady,state:wk._groupPlanRuntime.controller.state,html:document.querySelector(".wk-group-plan-node")?.innerText,rect:r?.toJSON(),hit:r&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML?.slice(0,400)};})));}catch{}process.exitCode=1;}
finally{if(original!==undefined)try{await page.evaluate(v=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",v),original);}catch{}await browser.close();await writeFile(join(lab,"g4-plan-persistence-results.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
