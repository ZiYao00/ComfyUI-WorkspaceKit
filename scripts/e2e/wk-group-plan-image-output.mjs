// G5 actual image execution on isolated CPU service (no diffusion model/GPU).
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {readFile,writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190",root=await(await fetch(BASE+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const stats=await(await fetch(BASE+"/system_stats")).json();assert.ok(stats.devices.every(d=>d.type==="cpu"));assert.ok(stats.system.argv.includes(join(lab,"output")));
const q=await(await fetch(BASE+"/queue")).json();assert.equal(q.queue_running.length+q.queue_pending.length,0);
const prefix="WK_G5_"+Date.now(),prompt={"1":{class_type:"EmptyImage",inputs:{width:96,height:64,batch_size:1,color:16711680}},"2":{class_type:"SaveImage",inputs:{images:["1",0],filename_prefix:prefix+"/red"}},"3":{class_type:"EmptyImage",inputs:{width:80,height:48,batch_size:1,color:255}},"4":{class_type:"SaveImage",inputs:{images:["3",0],filename_prefix:prefix+"/blue"}}};
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1600,height:1000}});const report={status:"RUNNING",errors:[],cases:[]};page.on("pageerror",e=>report.errors.push(e.message));
let original;
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?._groupPlanRuntime);
 original=await page.evaluate(()=>window.app.extensionManager.setting.get("Comfy.VueNodes.Enabled"));
 await page.evaluate(()=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",false));
 const fixture=await page.evaluate(async p=>{
  const a=window.app,wk=window.Workspace2CanvasGroups;await a.loadApiJson(p,"G5 image output");
  const pos={1:[120,260],2:[460,260],3:[120,650],4:[460,650]};for(const n of a.graph._nodes)n.pos=pos[n.id];a.canvas.ds.scale=.75;a.canvas.ds.offset=[10,20];a.canvas.setDirty(true,true);a.graph.change();
  const ids=[];for(const members of [[1,2],[3,4]]){const before=new Set(Object.keys(wk.groups));a.canvas.deselectAllNodes();a.canvas.selectItems(members.map(id=>a.graph.getNodeById(id)));await wk.createGroupFromSelection();ids.push(Object.keys(wk.groups).find(k=>!before.has(k)));}
  wk.clearGroupSelection();a.canvas.deselectAllNodes();const n=window.LiteGraph.createNode("WorkspaceKit/GroupExecutionPlan");n.pos=[1000,180];n.size=[680,460];a.graph.add(n);a.canvas.setDirty(true,true);
  return {ids,targets:ids.map(id=>wk._getGroupExecutionTargets([id]).map(x=>x.executionId))};
 },prompt);
 assert.deepEqual(fixture.targets,[["2"],["4"]]);
 const panel=page.getByTestId("wk-group-plan-node");await panel.waitFor({state:"visible"});for(const id of fixture.ids){await panel.locator(".wk-plan-tools select").selectOption(id);await panel.getByTestId("wk-plan-add").click();}
 await panel.getByTestId("wk-plan-start").click();await page.waitForFunction(()=>{const c=window.Workspace2CanvasGroups._groupPlanRuntime.controller;return !c.running&&["completed","failed","stopped","unconfirmed"].includes(c.state.status);},null,{timeout:45000});
 const state=await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state);assert.equal(state.status,"completed",JSON.stringify(state));assert.equal(state.done,2);
 for(let i=0;i<2;i++){const job=await(await fetch(BASE+"/api/jobs/"+state.jobs[i].promptId)).json(),id=i===0?"2":"4";
  assert.equal(job.status,"completed");assert.deepEqual(Object.keys(job.outputs),[id]);const img=job.outputs[id].images[0];assert.equal(img.type,"output");assert.equal(img.subfolder,prefix);const file=join(lab,"output",img.subfolder,img.filename);const buf=await readFile(file);assert.equal(buf.subarray(1,4).toString(),"PNG");const width=buf.readUInt32BE(16),height=buf.readUInt32BE(20);assert.deepEqual([width,height],i===0?[96,64]:[80,48]);report.cases.push({id:job.id,target:id,file:img.subfolder+"/"+img.filename,width,height,status:"PASS"});
 }
 assert.deepEqual(report.errors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{if(original!==undefined)try{await page.evaluate(v=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",v),original);}catch{}await browser.close();await writeFile(join(lab,"g5-image-output.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
