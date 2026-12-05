// CPU-only, isolated WK Groups V2 integration. Run against the approved 8190
// validation instance, never the user's main ComfyUI. No model/API nodes.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
assert.ok(lab.replaceAll("\\","/").includes("/_wk_validation/"));
const stats=await (await fetch(BASE+"/system_stats")).json();
assert.ok(stats.devices.every(d=>d.type==="cpu"));
const queue=await (await fetch(BASE+"/queue")).json();
assert.equal(queue.queue_running.length,0);assert.equal(queue.queue_pending.length,0);
const report={status:"RUNNING",cases:[],pageErrors:[],runtime:stats.system.comfyui_version};
const node=(class_type,inputs)=>({class_type,inputs});
const prompt={
  "1":node("PrimitiveInt",{value:31}),
  "2":node("ComfyMathExpression",{expression:"a * 2","values.a":["1",0]}),
  "3":node("PreviewAny",{source:["2",1]}),
  "4":node("ComfyMathExpression",{expression:"a + 5","values.a":["2",1]}),
  "5":node("PreviewAny",{source:["4",1]}),
  "6":node("PrimitiveInt",{value:131}),
  "7":node("ComfyMathExpression",{expression:"a * 3","values.a":["6",0]}),
  "8":node("PreviewAny",{source:["7",1]}),
};
let browser;
try{
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1600,height:1000}});
  const page=await context.newPage();
  page.on("pageerror",e=>{report.pageErrors.push(e.stack || e.message); console.error("PAGE ERROR",e.stack || e.message);});
  await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
  await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.app.extensionManager?.command?.commands?.length,null,{timeout:60000});
  const state=await page.evaluate(async({prompt})=>{
    const app=window.app,groups=window.Workspace2CanvasGroups;
    await app.loadApiJson(prompt,"WK Groups V2 P1 Numeric");
    const positions={1:[100,140],2:[410,140],3:[740,140],4:[410,560],5:[740,560],6:[1150,520],7:[1450,520],8:[1780,520]};
    for(const n of app.graph._nodes)n.pos=positions[n.id];
    app.canvas.ds.scale=.62;app.canvas.ds.offset=[30,30];
    app.graph.change();
    async function create(ids,title){
      const before=new Set(Object.keys(groups.groups));
      app.canvas.deselectAllNodes();
      app.canvas.selectItems(ids.map(id=>app.graph.getNodeById(id)));
      await groups.createGroupFromSelection();
      const id=Object.keys(groups.groups).find(k=>!before.has(k));
      if(!id)throw Error("group creation failed "+title);
      groups.groups[id].title=title;
      groups.syncGroupsToExtra();
      return id;
    }
    const ids={A:await create([1,2,3],"P1 A"),B:await create([4,5],"P1 B"),C:await create([6,7,8],"P1 C")};
    app.canvas.deselectAllNodes();groups.clearGroupSelection();
    app.canvas.setDirty(true,true);
    return {ids,commands:app.extensionManager.command.commands.some(c=>c.id==="Comfy.QueueSelectedOutputNodes"),
      legacy:app.extensions.filter(e=>e.name==="GroupExecutor").length,
      targets:Object.fromEntries(Object.entries(ids).map(([k,v])=>[k,groups._getGroupExecutionTargets([v]).map(t=>t.executionId)]))};
  },{prompt});
  report.initial=state;
  assert.deepEqual(state.targets,{A:["3"],B:["5"],C:["8"]});
  assert.ok(state.commands);assert.equal(state.legacy,0);
  const header=(gid)=>page.locator('[data-group-id="'+gid+'"] .xzg-group-header');
  const button=(gid)=>page.locator('[data-group-id="'+gid+'"] .xzg-group-queue-btn');
  const selected=()=>page.evaluate(()=>({groups:[...window.Workspace2CanvasGroups.selectedGroupIds].sort(),nodes:Object.keys(window.app.canvas.selected_nodes||{}).sort()}));
  async function readyClick(gid){
    await header(gid).hover();
    await button(gid).waitFor({state:"visible",timeout:10000});
  }
  async function check(name,gid,targets,expected){
    await readyClick(gid);
    const before=await selected();
    const wait=page.waitForResponse(r=>r.request().method()==="POST"&&/\/prompt$/.test(new URL(r.url()).pathname),{timeout:15000});
    const [res]=await Promise.all([wait,button(gid).click()]);
    const body=res.request().postDataJSON();const response=await res.json();
    assert.equal(res.status(),200,JSON.stringify(response));
    assert.deepEqual(body.partial_execution_targets.map(String).sort(),targets.map(String).sort());
    assert.ok(response.prompt_id);
    let h;
    for(let i=0;i<150;i++){
      const data=await (await fetch(BASE+"/history/"+response.prompt_id)).json();
      if(data[response.prompt_id]){h=data[response.prompt_id];break;}
      await new Promise(r=>setTimeout(r,50));
    }
    assert.ok(h,"history missing");
    const outputs=Object.fromEntries(Object.entries(h.outputs||{}).map(([k,v])=>[k,v.text]));
    assert.deepEqual(outputs,expected);
    assert.equal(h.status.status_str,"success");
    await page.waitForFunction(()=>!window.Workspace2CanvasGroups._groupQueueSubmitting,null,{timeout:10000});
    assert.deepEqual(await selected(),before,"selection must be unchanged by queue action");
    const row={name,targets:body.partial_execution_targets,prompt_id:response.prompt_id,outputs,selectionPreserved:true};
    report.cases.push(row);console.log(JSON.stringify(row));
  }
  await check("single A via real button",state.ids.A,["3"],{"3":["62"]});
  await check("cross-group B via real button",state.ids.B,["5"],{"5":["67"]});
  // Use real pointer selection, as in the existing T-021 regression.
  await header(state.ids.A).click({modifiers:["Shift"]});
  await header(state.ids.C).click({modifiers:["Shift"]});
  assert.deepEqual((await selected()).groups,[state.ids.A,state.ids.C].sort());
  await check("multi A+C via selected group's button",state.ids.A,["3","8"],{"3":["62"],"8":["393"]});
  await check("unselected B remains single",state.ids.B,["5"],{"5":["67"]});
  await page.evaluate(()=>{window.app.graph.getNodeById(3).mode=4;window.app.graph.change();});
  await check("bypassed output omitted from union",state.ids.C,["8"],{"8":["393"]});
  await page.evaluate(()=>{window.app.graph.getNodeById(3).mode=0;window.app.graph.getNodeById(8).mode=2;window.app.graph.change();});
  await check("disabled output omitted from union",state.ids.A,["3"],{"3":["62"]});
  await page.evaluate(()=>{window.app.graph.getNodeById(8).mode=0;window.app.graph.change();});
  // Parent plus nested child must only submit the shared output once.
  const child=await page.evaluate(async()=>{
    const app=window.app,wk=window.Workspace2CanvasGroups;
    wk.clearGroupSelection();app.canvas.deselectAllNodes();app.canvas.selectItems([app.graph.getNodeById(2),app.graph.getNodeById(3)]);
    const before=new Set(Object.keys(wk.groups));await wk.createGroupFromSelection();
    const id=Object.keys(wk.groups).find(k=>!before.has(k));
    if(!id)throw Error("child missing");
    wk.groups[id].title="P1 nested child";wk.syncGroupsToExtra();
    app.canvas.deselectAllNodes();
    return id;
  });
  await page.evaluate(({parent,child})=>{const wk=window.Workspace2CanvasGroups;wk.selectOnlyGroup(parent);wk.toggleGroupSelection(child);},{parent:state.ids.A,child});
  await check("nested parent+child deduplicated",state.ids.A,["3"],{"3":["62"]});
  // Root-level WK group with a real native subgraph that owns a preview node.
  const sg=await page.evaluate(async({prompt})=>{
    const app=window.app,wk=window.Workspace2CanvasGroups;
    await app.loadApiJson(prompt,"WK P1 Subgraph");
    const graph=app.graph;
    // Keep the dynamic Math Expression outside the conversion. Converting a
    // connected Autogrow formula node itself triggers the target frontend's
    // native NullGraphError even with all WK modules blocked; see
    // probe-native-autogrow-subgraph.mjs. This separately tests a valid
    // cross-subgraph dependency into a native subgraph output node.
    const nodes=[graph.getNodeById(6),graph.getNodeById(7),graph.getNodeById(8)];
    nodes.forEach((n,i)=>n.pos=[100+i*320,140]);
    const {node}=graph.convertToSubgraph(new Set([nodes[2]]));
    node.pos=[320,230];
    app.canvas.ds.scale=.8;app.canvas.ds.offset=[30,30];
    wk.clearGroupSelection();app.canvas.deselectAllNodes();app.canvas.selectItems([node]);
    const before=new Set(Object.keys(wk.groups));
    await wk.createGroupFromSelection();
    const gid=Object.keys(wk.groups).find(k=>!before.has(k));
    if(!gid)throw Error("subgraph group missing");
    wk.groups[gid].title="P1 Native Subgraph";wk.syncGroupsToExtra();
    app.canvas.deselectAllNodes();app.canvas.setDirty(true,true);
    const target=wk._getGroupExecutionTargets([gid]).map(x=>x.executionId);
    const flattened=(await app.graphToPrompt()).output;
    return {gid,nodeId:node.id,target,flatIds:Object.keys(flattened),outputNodeIds:node.subgraph.nodes.filter(n=>n.constructor?.nodeData?.output_node).map(n=>n.id)};
  },{prompt});
  report.subgraph=sg;
  assert.equal(sg.target.length,1);assert.ok(sg.target[0].includes(":"));
  assert.ok(sg.flatIds.includes(sg.target[0]));
  await check("native subgraph leaf execution",sg.gid,sg.target,{[sg.target[0]]:["393"]});
  // Empty/disabled target cannot invoke the full graph. Capture the notice
  // without creating another modal in the disposable browser.
  const negative=await page.evaluate(async(gid)=>{
    const wk=window.Workspace2CanvasGroups,app=window.app;
    const output=wk._getGroupExecutionTargets([gid])[0].node;
    output.mode=2;
    const orig=wk.noticeHandler;let notice="";
    wk.setNoticeHandler(({message})=>{notice=message;});
    try{return {result:await wk.queueGroupsOutputNodes([gid]),notice};}
    finally{wk.setNoticeHandler(orig);}
  },sg.gid);
  assert.equal(negative.result.status,"empty");assert.ok(negative.notice);
  report.cases.push({name:"disabled subgraph output no submit",...negative});
  assert.deepEqual(report.pageErrors,[]);
  await page.screenshot({path:join(lab,"p1-native-queue.png")});
  report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{if(browser)await browser.close();await writeFile(join(lab,"p1-browser-results.json"),JSON.stringify(report,null,2),"utf8");}
