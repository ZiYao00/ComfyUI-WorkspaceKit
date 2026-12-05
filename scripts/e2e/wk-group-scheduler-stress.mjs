// Real 100-job sequence and pending-target cancellation. CPU-only fixture.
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
 const data=await r.json();
 return {status:r.status,data};
};
const queue=(await req("/queue")).data;
assert.equal(queue.queue_running.length+queue.queue_pending.length,0);
const report={status:"RUNNING",cases:[],pageErrors:[]};
const node=(class_type,inputs)=>({class_type,inputs});
function branch(n,start){
 const [a,b,c]=[start,start+1,start+2].map(String);
 return {p:{[a]:node("PrimitiveInt",{value:n}),[b]:node("ComfyMathExpression",{expression:"a * 2 + 1","values.a":[a,0]}),[c]:node("PreviewAny",{source:[b,1]})},target:c};
}
async function post(p,targets){
 const r=await req("/prompt",{client_id:"wk-p3-stress-test",prompt:p,partial_execution_targets:targets});
 assert.equal(r.status,200,JSON.stringify(r.data));return r.data.prompt_id;
}
async function terminal(id){
 for(let i=0;i<800;i++){
  const r=await req("/api/jobs/"+id);
  if(r.status===200&&["completed","failed","cancelled"].includes(r.data.status))return r.data;
  await new Promise(r=>setTimeout(r,50));
 }
 throw Error("terminal timeout "+id);
}
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 page.on("pageerror",e=>report.pageErrors.push(e.stack||e.message));
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized);
 const fixture=await page.evaluate(async()=>{
  const app=window.app,wk=window.Workspace2CanvasGroups;
  await app.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:101}},"2":{class_type:"ComfyMathExpression",inputs:{expression:"a * 2","values.a":["1",0]}},"3":{class_type:"PreviewAny",inputs:{source:["2",1]}},"4":{class_type:"PreviewAny",inputs:{source:["1",0]}}},"WK P3 100 jobs");
  const positions={1:[150,250],2:[460,250],3:[780,250],4:[150,670]};
  for(const n of app.graph._nodes)n.pos=positions[n.id];
  app.graph.getNodeById(1).widgets.find(w=>w.name==="control_after_generate").value="fixed";
  app.canvas.ds.scale=.65;app.canvas.ds.offset=[20,20];
  app.canvas.deselectAllNodes();app.canvas.selectItems([1,2,3].map(id=>app.graph.getNodeById(id)));await wk.createGroupFromSelection();
  const A=Object.keys(wk.groups)[0];app.canvas.deselectAllNodes();app.canvas.selectItems([app.graph.getNodeById(4)]);await wk.createGroupFromSelection();
  const B=Object.keys(wk.groups).find(id=>id!==A);wk.clearGroupSelection();app.canvas.deselectAllNodes();
  return {A,B};
 });
 // The backend, not a mock, runs 100 unique requests in alternating order.
 const start=Date.now();
 const stress=await page.evaluate(({A,B})=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.start({steps:[{groupIds:[A],seedPolicy:"increment",label:"A"},{groupIds:[B],seedPolicy:"increment",label:"B"}],loops:50}),fixture);
 assert.equal(stress.status,"completed",JSON.stringify({status:stress.status,error:stress.error,done:stress.done}));assert.equal(stress.done,100);
 const ids=stress.jobs.map(j=>j.promptId);assert.equal(new Set(ids).size,100);
 let last=null;
 for(let i=0;i<ids.length;i++){
   const d=(await req("/api/jobs/"+ids[i])).data;assert.equal(d.status,"completed");assert.equal(d.id,ids[i]);
   const n=101+i,k=i%2===0?"3":"4";
   assert.equal(d.workflow.prompt["1"].inputs.value,n);
   assert.deepEqual(Object.keys(d.outputs),[k]);assert.deepEqual(d.outputs[k].text,[String(i%2===0?n*2:n)]);
   if(last)assert.ok(d.create_time>=last.execution_end_time,"order violation "+i);
   last=d;
 }
 report.cases.push({name:"100 real jobs alternating A/B",status:"PASS",count:100,uniqueIds:100,elapsedMs:Date.now()-start,firstSeed:101,lastSeed:200});
 console.log(JSON.stringify(report.cases.at(-1)));
 // Wait during the native API response on the actual accepted ID while the
 // backend holds an independent arithmetic job. Use only test-owned IDs.
 const heavy={},targets=[];
 for(let i=0;i<1000;i++){const b=branch(30000+i,10000+i*3);Object.assign(heavy,b.p);targets.push(b.target);}
 const blocker=await post(heavy,targets);
 const other=branch(77,501);
 // The native request can be submitted while the other user's job runs.
 await page.evaluate(({A})=>{
   const wk=window.Workspace2CanvasGroups;
   window._p3CancelRun=wk._groupPlanRuntime.controller.start({steps:[{groupIds:[A],repeat:2,label:"pending cancellation"}]});
 },fixture);
 await page.waitForFunction(()=>Boolean(window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.current?.promptId),null,{timeout:15000});
 const owned=await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.state.current.promptId);
 const sentinel=await post(other.p,[other.target]);
 const q=(await req("/queue")).data;
 const before={running:q.queue_running.map(x=>x[1]),pending:q.queue_pending.map(x=>x[1])};
 assert.ok(before.pending.includes(owned)||before.running.includes(owned),"cancel fixture completed before action");
 // Controller-level cancellation regression; actual node Stop is exercised in the node UI regression.
  await page.evaluate(()=>window.Workspace2CanvasGroups._groupPlanRuntime.controller.stop());
 const stopped=await page.evaluate(()=>window._p3CancelRun);
 assert.equal(stopped.status,"stopped");assert.equal(stopped.done,0);
 assert.equal(stopped.cancelResult.id,owned);assert.equal(stopped.cancelResult.accepted,true,JSON.stringify(stopped));
 const a=await terminal(blocker);assert.equal(a.status,"completed","unrelated blocker must not be cancelled");
 const b=await terminal(sentinel);assert.equal(b.status,"completed");assert.deepEqual(b.outputs[other.target].text,["155"]);
 const q2=(await req("/queue")).data;
 assert.ok(!q2.queue_pending.some(x=>x[1]===owned)&&!q2.queue_running.some(x=>x[1]===owned));
 const ownJob=await req("/api/jobs/"+owned);
 assert.ok(ownJob.status===404||ownJob.data.status==="cancelled","owned task not cancelled");
 report.cases.push({name:"controller targeted Stop with unrelated jobs preserved",status:"PASS",before,owned,blocker,sentinel,sentinelOutput:155,ownedHttpStatus:ownJob.status,ownedState:ownJob.data.status});
 assert.deepEqual(report.pageErrors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"g4-p3-scheduler-stress.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
