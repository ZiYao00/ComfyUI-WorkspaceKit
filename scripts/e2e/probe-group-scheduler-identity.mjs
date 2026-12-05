// Isolated CPU probe: exact native array identity survives into API boundary,
 // even while an unrelated native request with equal target IDs is queued.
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
const queue=await (await fetch(BASE+"/queue")).json();
assert.equal(queue.queue_running.length+queue.queue_pending.length,0);
const browser=await chromium.launch({headless:true});
const report={status:"RUNNING",errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 page.on("pageerror",e=>report.errors.push(e.stack||e.message));
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized,null,{timeout:45000});
 const result=await page.evaluate(async()=>{
  const {api}=await import("/scripts/api.js");
  const app=window.app;
  await app.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:71}},"2":{class_type:"PreviewAny",inputs:{source:["1",0]}}},"WK P3 identity probe");
  const node=app.graph.getNodeById(1);
  const widgets=node.widgets.map(w=>({name:w.name,value:w.value,linked:w.linkedWidgets?.map(x=>x.name),before:typeof w.beforeQueued,after:typeof w.afterQueued,min:w.options?.min,max:w.options?.max}));
  const own=["2"],foreign=["2"],seen=[],events=[];
  const listener=e=>events.push({type:e.type,detail:e.detail});
  api.addEventListener("promptQueueing",listener);
  api.addEventListener("promptQueued",listener);
  const original=api.queuePrompt;
  api.queuePrompt=async function(...args){
   const record={kind:args[2]?.partialExecutionTargets===own?"own":args[2]?.partialExecutionTargets===foreign?"foreign":"unknown",targets:args[2]?.partialExecutionTargets,value:args[1].output["1"].inputs.value};
   const res=await original.apply(this,args);seen.push({...record,id:res.prompt_id});return res;
  };
  let result,other;
  try{
   const task=app.queuePrompt(0,1,{queueNodeIds:own});
   const concurrent=app.queuePrompt(0,1,{queueNodeIds:foreign});
   [result,other]=await Promise.all([task,concurrent]);
  }finally{api.queuePrompt=original;api.removeEventListener("promptQueueing",listener);api.removeEventListener("promptQueued",listener);}
  return {result,other,seen,events,widgets,after:node.widgets.map(w=>({name:w.name,value:w.value})),activePath:app.extensionManager.workflow.activeWorkflow?.path,restored:api.queuePrompt===original,apiJob:typeof api.getJobDetail,fetchApi:typeof api.fetchApi};
 });
 report.result=result;
 assert.deepEqual(result.seen.map(x=>x.kind).sort(),["foreign","own"]);
 assert.equal(new Set(result.seen.map(x=>x.id)).size,2);
 assert.ok(result.restored);assert.deepEqual(report.errors,[]);
 for(const job of result.seen){
  let detail;for(let i=0;i<100;i++){detail=await (await fetch(BASE+"/api/jobs/"+job.id)).json();if(detail.status==="completed")break;await new Promise(r=>setTimeout(r,50));}
  assert.equal(detail.status,"completed");assert.ok(detail.outputs["2"].text.length);
 }
 report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"p3-native-identity.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
