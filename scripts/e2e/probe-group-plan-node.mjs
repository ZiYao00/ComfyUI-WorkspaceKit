// Target-version G4 node capability, no backend submissions.
import assert from "node:assert/strict";
import {chromium} from "playwright";
const BASE="http://127.0.0.1:8190";
const r=await(await fetch(BASE+"/workspace2/workflows")).json();assert.match(r.root,/groups-v2-p0-20261205/);
const browser=await chromium.launch({headless:true});
const results=[];
try{
 for(const nodes2 of [false,true]){
  const page=await browser.newPage({viewport:{width:1600,height:1050}}),errors=[];
  page.on("pageerror",e=>errors.push(e.stack||e.message));
  await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
  await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.app.extensionManager?.workflow,null,{timeout:45000});
  const data=await page.evaluate(async nodes2=>{
    const a=window.app,LG=window.LiteGraph,wk=window.Workspace2CanvasGroups;
    const original=a.extensionManager.setting.get("Comfy.VueNodes.Enabled");
    await a.extensionManager.setting.set("Comfy.VueNodes.Enabled",nodes2);
    await a.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:4}},"2":{class_type:"PreviewAny",inputs:{source:["1",0]}}},"G4 probe");
    const type="WorkspaceKit/GroupExecutionPlan",ctor=LG.registered_node_types[type];
    if(!ctor)return {registered:false,addDOMWidget:typeof LG.LGraphNode.prototype.addDOMWidget,original};
    const n=LG.createNode(type);if(!n)return {registered:true,created:false,original};
    n.pos=[540,220];a.graph.add(n);a.canvas.ds.scale=.8;a.canvas.ds.offset=[30,30];a.canvas.setDirty(true,true);
    return {id:String(n.id),registered:true,created:true,original,size:[...n.size],widgets:n.widgets?.map(w=>({name:w.name,type:w.type,serialize:w.options?.serialize})),virtual:n.isVirtualNode,properties:n.properties};
  },nodes2);
  console.log("created",JSON.stringify(data));assert.ok(data.registered&&data.created&&data.virtual);
  const panel=page.getByTestId("wk-group-plan-node");await panel.waitFor({state:"visible",timeout:15000});
  const rect=await panel.boundingBox();assert.ok(rect.width>50&&rect.height>50);
  const detail=await page.evaluate(async id=>{
    const p=await window.app.graphToPrompt(),saved=p.workflow.nodes.find(n=>String(n.id)===id);
    return {excluded:!Object.hasOwn(p.output,id),saved,visible:document.querySelectorAll(".wk-group-plan-node").length};
  },data.id);
  assert.ok(detail.excluded);assert.equal(detail.saved.properties.wkGroupPlan.schemaVersion,1);
  assert.ok(!detail.saved.widgets_values||!detail.saved.widgets_values.length);
  await page.evaluate(original=>window.app.extensionManager.setting.set("Comfy.VueNodes.Enabled",original),data.original);
  assert.deepEqual(errors,[]);
  results.push({nodes2,data,rect,detail,errors});
  console.log("PASS",JSON.stringify({nodes2,rect,detail}));
  await page.close();
 }
}finally{await browser.close();}
console.log(JSON.stringify(results));
