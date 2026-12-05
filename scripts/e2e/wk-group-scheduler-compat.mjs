// Actual installed rgthree and legacy LG compatibility, isolated CPU instance.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import { basename,dirname,join } from "node:path";
const BASE="http://127.0.0.1:8191";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const compat=dirname(dirname(dirname(root.root)));
assert.equal(basename(compat),"compat");
assert.equal(basename(dirname(compat)),"groups-v2-p0-20261205");
const stats=await (await fetch(BASE+"/system_stats")).json();
assert.ok(stats.devices.every(d=>d.type==="cpu"));
const queue=await (await fetch(BASE+"/queue")).json();
assert.equal(queue.queue_running.length+queue.queue_pending.length,0);
const report={status:"RUNNING",cases:[],pageErrors:[],blockedLG:[]};
const prompt={
 "1":{class_type:"PrimitiveInt",inputs:{value:37}},
 "2":{class_type:"ComfyMathExpression",inputs:{expression:"a * 2","values.a":["1",0]}},
 "3":{class_type:"PreviewAny",inputs:{source:["2",1]}},
 "4":{class_type:"PrimitiveInt",inputs:{value:99}},
 "5":{class_type:"PreviewAny",inputs:{source:["4",0]}}
};
const browser=await chromium.launch({headless:true});
async function prepare(page){
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.rgthree,null,{timeout:60000});
 return await page.evaluate(async prompt=>{
   const app=window.app,wk=window.Workspace2CanvasGroups;
   await app.loadApiJson(prompt,"WK P3 compatibility numeric");
   const positions={1:[100,200],2:[410,200],3:[740,200],4:[100,600],5:[410,600]};
   for(const n of app.graph._nodes)n.pos=positions[n.id];
   app.canvas.deselectAllNodes();app.canvas.selectItems([1,2,3].map(id=>app.graph.getNodeById(id)));
   const existing=new Set(Object.keys(wk.groups));await wk.createGroupFromSelection();
   const gid=Object.keys(wk.groups).find(k=>!existing.has(k));
   if(!gid)throw Error("group not created");
   app.canvas.deselectAllNodes();wk.clearGroupSelection();
   return {gid,rgthree:!!window.rgthree,extensions:app.extensions.map(e=>e.name),
     targets:wk._getGroupExecutionTargets([gid]).map(x=>x.executionId)};
 },prompt);
}
try{
 let context=await browser.newContext({viewport:{width:1440,height:900}});
 let page=await context.newPage();
 page.on("pageerror",e=>report.pageErrors.push({case:"rgthree",stack:e.stack||e.message}));
 // Both actual plugins are installed in the server. Suppress only LG's module
 // requests in this disposable context so rgthree alone is tested first.
 await page.route(/\/extensions\/Comfyui-LG_GroupExecutor\/.*\.js(?:\?|$)/i,async route=>{
  report.blockedLG.push(new URL(route.request().url()).pathname);
  await route.fulfill({contentType:"application/javascript",body:"export {};"});
 });
 const rg=await prepare(page);
 assert.ok(report.blockedLG.length>0,"no LG script was intercepted");
 assert.ok(rg.rgthree);assert.ok(!rg.extensions.includes("GroupExecutor"));
 assert.deepEqual(rg.targets,["3"]);
 const targetsPosted=[];
  page.on("request",r=>{if(r.method()==="POST"&&/\/prompt$/.test(new URL(r.url()).pathname))targetsPosted.push(r.postDataJSON().partial_execution_targets);});
  const run=await page.evaluate(async gid=>{
    const wk=window.Workspace2CanvasGroups;
    window.app.graph.getNodeById(1).widgets.find(w=>w.name==="control_after_generate").value="fixed";
    wk.openExecutionPlan();
    return wk._executionPlanPanel.controller.start({steps:[{groupIds:[gid],repeat:2,seedPolicy:"increment"}]});
  },rg.gid);
  assert.equal(run.status,"completed",JSON.stringify(run));assert.equal(run.done,2);
  assert.deepEqual(targetsPosted,[["3"],["3"]]);
  const history=[];
  for(const j of run.jobs){
    const d=await (await fetch(BASE+"/api/jobs/"+j.promptId)).json();
    assert.equal(d.status,"completed");assert.deepEqual(Object.keys(d.outputs),["3"]);history.push(d.outputs["3"].text[0]);
  }
  assert.deepEqual(history,["74","76"]);
  report.cases.push({name:"actual rgthree active; LG frontend suppressed; P3 native tracking and seeds",status:"PASS",posts:targetsPosted,history,ids:run.jobs.map(j=>j.promptId)});
  await context.close();
 context=await browser.newContext({viewport:{width:1440,height:900}});
 page=await context.newPage();
 page.on("pageerror",e=>report.pageErrors.push({case:"legacy-LG",stack:e.stack||e.message}));
 let posts=0;
 page.on("request",r=>{if(r.method()==="POST"&&/\/prompt$/.test(new URL(r.url()).pathname))posts++;});
 const lg=await prepare(page);
 assert.ok(lg.extensions.some(name=>["GroupExecutor","GroupExecutorQueueManager","GroupExecutorUI","GroupExecutorSender"].includes(name)),"actual LG did not register");
 const rejected=await page.evaluate(async gid=>{
    const wk=window.Workspace2CanvasGroups;wk.openExecutionPlan();
    return wk._executionPlanPanel.controller.start({steps:[{groupIds:[gid],repeat:2}]});
  },lg.gid);
  assert.equal(rejected.status,"failed",JSON.stringify(rejected));
  assert.equal(rejected.error,"legacy-conflict");
  assert.equal(posts,0);
  report.cases.push({name:"actual LG + rgthree active, reject unsafe scheduler submission",status:"PASS",extensions:lg.extensions.filter(n=>n.startsWith("GroupExecutor")),posts,rejected});
  await context.close();
 report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{
 await browser.close();
 await writeFile(join(compat,"p3-compat-results.json"),JSON.stringify(report,null,2),"utf8");
 console.log(JSON.stringify({status:report.status,blockedLG:report.blockedLG.length,cases:report.cases,pageErrors:report.pageErrors,error:report.error}));
}
