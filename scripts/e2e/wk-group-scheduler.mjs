// P3 CPU-only native plan integration. No models, no external API nodes.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
assert.ok(lab.replaceAll("\\","/").includes("/_wk_validation/"));
const stats=await (await fetch(BASE+"/system_stats")).json();
assert.ok(stats.devices.every(d=>d.type==="cpu"));
const queue=await (await fetch(BASE+"/queue")).json();
assert.equal(queue.queue_running.length+queue.queue_pending.length,0);
const report={status:"RUNNING",cases:[],errors:[]};
const node=(class_type,inputs)=>({class_type,inputs});
const prompt={
 "1":node("PrimitiveInt",{value:31}),"2":node("ComfyMathExpression",{expression:"a * 2","values.a":["1",0]}),"3":node("PreviewAny",{source:["2",1]}),
 "4":node("ComfyMathExpression",{expression:"a + 5","values.a":["2",1]}),"5":node("PreviewAny",{source:["4",1]}),
 "6":node("PrimitiveInt",{value:131}),"7":node("ComfyMathExpression",{expression:"a * 3","values.a":["6",0]}),"8":node("PreviewAny",{source:["7",1]})
};
const browser=await chromium.launch({headless:true});
let page;
async function job(id){
 const r=await fetch(BASE+"/api/jobs/"+id);assert.equal(r.status,200);
 const data=await r.json();assert.equal(data.id,id);return data;
}
const state=()=>page.evaluate(()=>structuredClone(window.Workspace2CanvasGroups._groupPlanRuntime.controller.state));
const completed=async()=>{await page.waitForFunction(()=>!window.Workspace2CanvasGroups._groupPlanRuntime.controller.running&&["completed","failed","stopped","unconfirmed"].includes(window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status),null,{timeout:120000});return state();};
try{
 page=await browser.newPage({viewport:{width:1600,height:1000}});
 page.on("pageerror",e=>report.errors.push(e.stack||e.message));
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.app.extensionManager?.command?.commands?.length,null,{timeout:45000});
 const groups=await page.evaluate(async prompt=>{
  const app=window.app,wk=window.Workspace2CanvasGroups;
  await app.loadApiJson(prompt,"WK P3 numeric scheduler");
  const positions={1:[100,240],2:[410,240],3:[740,240],4:[410,620],5:[740,620],6:[1150,520],7:[1450,520],8:[1780,520]};
  for(const n of app.graph._nodes)n.pos=positions[n.id];
  app.canvas.ds.scale=.62;app.canvas.ds.offset=[30,30];app.graph.change();
  async function create(ids,title){
    const before=new Set(Object.keys(wk.groups));app.canvas.deselectAllNodes();app.canvas.selectItems(ids.map(id=>app.graph.getNodeById(id)));
    await wk.createGroupFromSelection();const id=Object.keys(wk.groups).find(k=>!before.has(k));if(!id)throw Error("group create failed");
    wk.groups[id].title=title;wk.syncGroupsToExtra();return id;
  }
  const result={A:await create([1,2,3],"P3 A"),B:await create([4,5],"P3 B"),C:await create([6,7,8],"P3 C")};
  app.canvas.deselectAllNodes();wk.clearGroupSelection();app.canvas.setDirty(true,true);
  for(const id of [1,6]){
    const n=app.graph.getNodeById(id);n.widgets.find(w=>w.name==="control_after_generate").value="fixed";
  }
  const targets=Object.fromEntries(Object.entries(result).map(([k,v])=>[k,wk._getGroupExecutionTargets([v]).map(t=>t.executionId)]));
  const plan=window.LiteGraph.createNode("WorkspaceKit/GroupExecutionPlan");plan.pos=[1120,90];plan.size=[750,500];app.graph.add(plan);app.canvas.setDirty(true,true);
  return {ids:result,targets};
 },prompt);
 assert.deepEqual(groups.targets,{A:["3"],B:["5"],C:["8"]});
 const panel=page.getByTestId("wk-group-plan-node");
 await panel.waitFor({state:"visible"});
 const select=panel.locator(".wk-plan-tools select");
 async function add(gid){await select.selectOption(gid);await page.getByTestId("wk-plan-add").click();}
 const row=i=>panel.locator('[data-step-index="'+i+'"]');
 await add(groups.ids.A);await add(groups.ids.C);await add(groups.ids.B);
 await row(2).locator("button").first().click();
 assert.match(await row(1).innerText(),/P3 B/);
 await row(2).locator('input[type="checkbox"]').uncheck();
 await row(0).locator('input[type="number"]').nth(0).fill("2");
 await row(0).locator('input[type="number"]').nth(0).press("Tab");
 await row(0).locator('input[type="number"]').nth(1).fill("1");
 await row(0).locator('input[type="number"]').nth(1).press("Tab");
 await row(0).locator("select").selectOption("increment");
 await row(1).locator("select").selectOption("fixed");
 await page.evaluate(({A,C})=>{const wk=window.Workspace2CanvasGroups;wk.selectOnlyGroup(A);wk.toggleGroupSelection(C);},groups.ids);
 await page.getByTestId("wk-plan-add-union").click();
 await page.getByTestId("wk-plan-loops").fill("2");await page.getByTestId("wk-plan-loops").press("Tab");
 await page.getByTestId("wk-plan-start").click();
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.running||window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status==="completed",null,{timeout:15000});
 const result=await completed();
 assert.equal(result.status,"completed",JSON.stringify(result));
 assert.equal(result.done,8);assert.equal(result.total,8);
 assert.equal(new Set(result.jobs.map(j=>j.promptId)).size,8);
 const details=await Promise.all(result.jobs.map(j=>job(j.promptId)));
 const expected=[{"3":["62"]},{"3":["64"]},{"5":["69"]},{"3":["62"],"8":["393"]},{"3":["66"]},{"3":["68"]},{"5":["73"]},{"3":["62"],"8":["393"]}];
 const values=details.map(j=>Object.fromEntries(Object.entries(j.outputs).map(([id,v])=>[id,v.text])));
 assert.deepEqual(values,expected);
 for(let i=1;i<details.length;i++)assert.ok(details[i].create_time>=details[i-1].execution_end_time,"job submitted before previous terminal");
 for(const [a,b] of [[0,1],[1,2],[4,5],[5,6]])assert.ok(details[b].create_time-details[a].execution_end_time>=900,"configured delay missing");
 const snapshot=await page.evaluate(()=>window.app.graph.getNodeById(1).widgets.find(w=>w.name==="value").value);
 assert.equal(snapshot,31,"explicit policies must not mutate live fixed widget");
 report.cases.push({name:"actual UI add/reorder/disable/union/repeat/loop/delay and fixed/increment",status:"PASS",values,ids:result.jobs.map(j=>j.promptId)});
 await page.screenshot({path:join(lab,"g4-p3-execution-plan.png")});
 // Run the actual controller with a scoped random integer; live and unrelated
 // inputs are untouched, and the backend snapshot records the submitted value.
 const random=await page.evaluate(async({A})=>{
   const wk=window.Workspace2CanvasGroups,n=window.app.graph.getNodeById(1),w=n.widgets.find(x=>x.name==="value");
   const old={min:w.options.min,max:w.options.max};w.options.min=0;w.options.max=1000;
   try{return await wk._groupPlanRuntime.controller.start({steps:[{groupIds:[A],repeat:3,seedPolicy:"randomize",label:"random"}]});}
   finally{w.options.min=old.min;w.options.max=old.max;}
 },groups.ids);
 assert.equal(random.status,"completed",JSON.stringify(random));assert.equal(random.done,3);
 const randomJobs=await Promise.all(random.jobs.map(j=>job(j.promptId)));
 const nums=randomJobs.map(j=>j.workflow.prompt["1"].inputs.value);
 assert.ok(nums.every(n=>Number.isInteger(n)&&n>=0&&n<=1000));assert.notEqual(nums[0],nums[1]);assert.notEqual(nums[1],nums[2]);
 for(let i=0;i<nums.length;i++){
   assert.deepEqual(randomJobs[i].outputs["3"].text,[String(nums[i]*2)]);
   assert.equal(randomJobs[i].workflow.prompt["6"].inputs.value,131);
 }
 report.cases.push({name:"explicit random seed scope and actual arithmetic",status:"PASS",nums});
 // Actual request identity with two equal-target native calls; only the
 // scheduler-owned job counts towards plan progress.
 const identity=await page.evaluate(async({A})=>{
   const {api}=await import("/scripts/api.js");
   const app=window.app,wk=window.Workspace2CanvasGroups;
   const orig=api.queuePrompt;let foreignId=null,armed=true;
   const foreignTargets=["3"];
   const tracking=async function(...args){const res=await orig.apply(this,args);if(args[2]?.partialExecutionTargets===foreignTargets)foreignId=res.prompt_id;return res;};
   api.queuePrompt=tracking;
   const listener=()=>{if(armed){armed=false;queueMicrotask(()=>void app.queuePrompt(0,1,{queueNodeIds:foreignTargets}));}};
   api.addEventListener("promptQueueing",listener);
   try{
     const run=await wk._groupPlanRuntime.controller.start({steps:[{groupIds:[A],label:"owned"}]});
     return {run,foreignId,restored:api.queuePrompt===tracking};
   }finally{api.removeEventListener("promptQueueing",listener);if(api.queuePrompt===tracking)api.queuePrompt=orig;}
 },groups.ids);
 assert.equal(identity.run.status,"completed",JSON.stringify(identity));assert.equal(identity.run.done,1);
 assert.ok(identity.foreignId);assert.notEqual(identity.foreignId,identity.run.jobs[0].promptId);assert.ok(identity.restored);
 assert.equal((await job(identity.foreignId)).status,"completed");
 report.cases.push({name:"real same-target foreign queue identity",status:"PASS",foreignId:identity.foreignId,ownedId:identity.run.jobs[0].promptId});
 // Cancel a real delayed sequence via UI, no active task to interrupt.
 await page.evaluate(({A})=>{const wk=window.Workspace2CanvasGroups;window._p3Run=wk._groupPlanRuntime.controller.start({steps:[{groupIds:[A],repeat:2,delayMs:10000,label:"stop delay"}]});},groups.ids);
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status==="delay");
 await page.getByTestId("wk-plan-stop").click();
 const stopped=await page.evaluate(()=>window._p3Run);
 assert.equal(stopped.status,"stopped");assert.equal(stopped.done,1);assert.equal(stopped.jobs.length,1);assert.equal(stopped.cancelResult,null);
 report.cases.push({name:"real Stop button during delay",status:"PASS"});
 // A real backend numerical error must stop before the next group.
 const failed=await page.evaluate(async({B,C})=>{
   const app=window.app,wk=window.Workspace2CanvasGroups;
   const widget=app.graph.getNodeById(4).widgets.find(w=>w.name==="expression");const old=widget.value;widget.value="a / 0";
   try{return await wk._groupPlanRuntime.controller.start({steps:[{groupIds:[B],label:"error"},{groupIds:[C],label:"never"}]});}
   finally{widget.value=old;}
 },groups.ids);
 assert.equal(failed.status,"failed",JSON.stringify(failed));assert.equal(failed.jobs.length,1);assert.equal(failed.done,0);
 assert.equal((await job(failed.jobs[0].promptId)).status,"failed");
 report.cases.push({name:"backend divide-by-zero stops remaining steps",status:"PASS",promptId:failed.jobs[0].promptId});
 assert.deepEqual(report.errors,[]);
 report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"g4-p3-scheduler-regression.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
