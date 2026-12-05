// P3 workflow identity / running-job cancellation on isolated CPU instance.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const stats=await (await fetch(BASE+"/system_stats")).json();
assert.ok(stats.devices.every(d=>d.type==="cpu"));
const req=async(path,body)=>{
 const r=await fetch(BASE+path,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 return {status:r.status,data:await r.json()};
};
const q=(await req("/queue")).data;
assert.equal(q.queue_running.length+q.queue_pending.length,0);
const report={status:"RUNNING",cases:[],pageErrors:[]};
const node=(class_type,inputs)=>({class_type,inputs});
const simple={"1":node("PrimitiveInt",{value:23}),"2":node("PreviewAny",{source:["1",0]})};
const browser=await chromium.launch({headless:true});
let owned=null,sentinel=null;
async function terminal(id){
 for(let i=0;i<1200;i++){
   const d=await req("/api/jobs/"+id);
   if(d.status===200&&["completed","failed","cancelled"].includes(d.data.status))return d.data;
   await new Promise(r=>setTimeout(r,50));
 }
 throw Error("terminal timeout "+id);
}
try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 page.on("pageerror",e=>report.pageErrors.push(e.stack||e.message));
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized,null,{timeout:45000});
 async function fixture(prompt,title,targets){
   return page.evaluate(async({prompt,title,targets})=>{
     const app=window.app,wk=window.Workspace2CanvasGroups;
     await app.loadApiJson(prompt,title);
     const wanted=new Set(targets.map(String));
     let a=0,b=0;
     for(const n of app.graph._nodes){
       const inside=wanted.has(String(n.id)),i=inside?a++:b++;
       n.pos=[(inside?150:18000)+(i%20)*360,250+Math.floor(i/20)*240];
     }
     app.canvas.ds.scale=.65;app.canvas.ds.offset=[20,20];app.graph.change();
     const previous=new Set(Object.keys(wk.groups));
     app.canvas.deselectAllNodes();app.canvas.selectItems(targets.map(id=>app.graph.getNodeById(id)));
     await wk.createGroupFromSelection();
     const gid=Object.keys(wk.groups).find(id=>!previous.has(id));
     if(!gid)throw Error("group creation failed");
     app.canvas.deselectAllNodes();wk.clearGroupSelection();
     const ids=wk._getGroupExecutionTargets([gid]).map(t=>String(t.executionId)).sort();
     return {gid,ids};
   },{prompt,title,targets});
 }
 const A=await fixture(simple,"WK P3 before switch",["2"]);
 assert.deepEqual(A.ids,["2"]);
 await page.evaluate(gid=>{
   const wk=window.Workspace2CanvasGroups;
   window._switchRun=wk._groupPlanRuntime.controller.start({steps:[{groupIds:[gid],repeat:2,delayMs:1800}]});
 },A.gid);
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status==="delay");
 await page.evaluate(prompt=>window.app.loadApiJson(prompt,"WK P3 different workflow"),simple);
 const switched=await page.evaluate(()=>window._switchRun);
 assert.equal(switched.status,"failed",JSON.stringify(switched));
 assert.equal(switched.error,"workflow-or-target-changed");
 assert.equal(switched.jobs.length,1);assert.equal(switched.done,1);
 report.cases.push({name:"native workflow switch during delay",status:"PASS",firstId:switched.jobs[0].promptId,submissions:switched.jobs.length});
 console.log(JSON.stringify(report.cases.at(-1)));
 // Large arithmetic graph, no image/model/API nodes. The selected group owns
 // only its output nodes; native dependency calculation pulls the inputs.
 const heavy={},targets=[];
 for(let i=0;i<600;i++){
   const [a,b,c]=[10000+i*3,10001+i*3,10002+i*3].map(String);
   heavy[a]=node("PrimitiveInt",{value:70000+i});
   heavy[b]=node("ComfyMathExpression",{expression:"a * 2 + 1","values.a":[a,0]});
   heavy[c]=node("PreviewAny",{source:[b,1]});targets.push(c);
 }
 const B=await fixture(heavy,"WK P3 owned running job",targets);
 assert.deepEqual(B.ids,targets.slice().sort());
 await page.evaluate(gid=>{
   const wk=window.Workspace2CanvasGroups;
   window._runningRun=wk._groupPlanRuntime.controller.start({steps:[{groupIds:[gid],repeat:2,label:"owned running arithmetic"}]});
 },B.gid);
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.status==="running",null,{timeout:60000});
 owned=await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.current.promptId);
 const before=(await req("/queue")).data;
 assert.ok(before.queue_running.some(x=>x[1]===owned),"owned job not running");
 const s=await req("/prompt",{client_id:"wk-p3-running-sentinel",prompt:simple,partial_execution_targets:["2"]});
 assert.equal(s.status,200);sentinel=s.data.prompt_id;
 // Controller-level cancellation regression; actual node Stop is exercised in the node UI regression.
  await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.stop());
 const stopped=await page.evaluate(()=>window._runningRun);
 assert.equal(stopped.status,"stopped");assert.equal(stopped.done,0);
 assert.equal(stopped.cancelResult.id,owned);assert.equal(stopped.cancelResult.accepted,true,JSON.stringify(stopped.cancelResult));
 const j=await terminal(owned),other=await terminal(sentinel);
 assert.equal(j.status,"cancelled",JSON.stringify({status:j.status,execution_status:j.execution_status}));
 assert.equal(other.status,"completed");assert.deepEqual(other.outputs["2"].text,["23"]);
 report.cases.push({name:"controller Stop cancels running owned job only",status:"PASS",owned,ownedState:j.status,sentinel,sentinelOutput:23});
 assert.deepEqual(report.pageErrors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{
 if(owned){try{const j=await req("/api/jobs/"+owned);if(j.data.status==="pending"||j.data.status==="in_progress")await req("/api/jobs/"+owned+"/cancel",{});}catch{}}
 await browser.close();await writeFile(join(lab,"g4-p3-scheduler-boundaries.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));
}
