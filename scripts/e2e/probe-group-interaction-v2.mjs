// G0: target frontend capability probe. Disposable browser; no queue requests,
// persisted setting writes, production service access, or runtime plugin edits.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const base="http://127.0.0.1:8190";
const root=await (await fetch(base+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const stats=await (await fetch(base+"/system_stats")).json();
assert.equal(stats.system.comfyui_version,"0.46.0");
assert.equal(stats.system.comfy_package_versions.find(x=>x.name==="comfyui-frontend-package").installed,"1.59.6");
assert.ok(stats.devices.every(d=>d.type==="cpu"));
const report={status:"RUNNING",cases:[],pageErrors:[]};
const browser=await chromium.launch({headless:true});
async function setup(blockWK=false){
 const ctx=await browser.newContext({viewport:{width:1600,height:1000}});
 if(blockWK)await ctx.route(/\/extensions\/ComfyUI-WorkspaceKit\/.*\.js(?:\?.*)?$/,r=>r.abort());
 const page=await ctx.newPage();
 page.on("pageerror",e=>report.pageErrors.push(e.message));
 await page.goto(base,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.app.extensionManager?.command?.commands?.some(c=>c.id==="Comfy.Graph.GroupSelectedNodes"),null,{timeout:45000});
 if(!blockWK)await page.waitForFunction(()=>window.Workspace2CanvasGroups?.initialized);
 await page.evaluate(async()=>{
   const app=window.app;
   await app.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:19}},"2":{class_type:"PreviewAny",inputs:{source:["1",0]}}},"WK G0 capability");
   app.graph.getNodeById(1).pos=[180,270];app.graph.getNodeById(2).pos=[550,270];
   app.canvas.ds.scale=.8;app.canvas.ds.offset=[20,20];app.canvas.deselectAllNodes();
   app.canvas.selectItems(app.graph._nodes);app.canvas.setDirty(true,true);
   app.canvas.canvas.focus();
 });
 return {ctx,page};
}
try{
 {
 const {ctx,page}=await setup(true);
 try{
   await page.keyboard.press("Control+g");
   await page.waitForFunction(()=>window.app.graph._groups.length===1,null,{timeout:10000});
   report.cases.push({name:"WK disabled: native Ctrl+G",status:"PASS",count:1});
 }finally{await ctx.close();}
 }
 {
 const {ctx,page}=await setup();
 try{
   const caps=await page.evaluate(()=>{
     const a=window.app,e=a.extensionManager;
     return {keys:Object.keys(e),command:Object.keys(e.command),setting:Object.keys(e.setting),keybinding:typeof e.keybinding,unset:e.setting.get("Comfy.Keybinding.UnsetBindings"),newBindings:e.setting.get("Comfy.Keybinding.NewBindings"),groupCommand:e.command.commands.some(c=>c.id==="Comfy.Graph.GroupSelectedNodes")};
   });
   report.capabilities=caps;
   await page.keyboard.press("Control+g");
   await page.waitForFunction(()=>Object.keys(window.Workspace2CanvasGroups.groups).length===1,null,{timeout:10000});
   const current=await page.evaluate(()=>({wk:Object.keys(window.Workspace2CanvasGroups.groups).length,native:window.app.graph._groups.length}));
   assert.deepEqual(current,{wk:1,native:0});
   report.cases.push({name:"existing scoped capture: Ctrl+G WK only",status:"PASS",...current});
   // Probe native command by invoking through the actual manager.
   const native=await page.evaluate(async()=>{
     const a=window.app;a.canvas.deselectAllNodes();a.canvas.selectItems(a.graph._nodes);
     await a.extensionManager.command.execute("Comfy.Graph.GroupSelectedNodes");
     const g=a.graph._groups.at(-1),serialized=a.graph.serialize().groups.at(-1);
     return {count:a.graph._groups.length,id:g.id,serializedId:serialized.id,title:g.title,bounding:serialized.bounding};
   });
   assert.equal(native.count,1);assert.notEqual(native.id,undefined);assert.equal(String(native.id),String(native.serializedId));
   report.cases.push({name:"native command and serialized group ID",status:"PASS",...native});
   const virtual=await page.evaluate(async()=>{
     const a=window.app,LG=globalThis.LiteGraph,Base=LG.LGraphNode??globalThis.LGraphNode;
     const type="WorkspaceKit/G0ProbeVirtual";
     class Probe extends Base{
       constructor(){super("WK G0 probe");this.properties={plan:{steps:[{groupIds:["g_probe"],repeat:2}],loops:3}};this.size=[240,100];}
       get isVirtualNode(){return true;}
     }
     LG.registerNodeType(type,Probe);
     const n=LG.createNode(type);n.pos=[1000,600];a.graph.add(n);
     const id=String(n.id);
     const p=await a.graphToPrompt();
     const saved=p.workflow.nodes.find(x=>String(x.id)===id);
     await a.loadGraphData(p.workflow,true,true,"WK G0 virtual reload");
     const restored=a.graph.getNodeById(id);
     return {id,registered:!!LG.registered_node_types[type],serialized:saved?.properties?.plan,promptExcluded:!Object.hasOwn(p.output,id),restored:restored?.properties?.plan,nativeIds:a.graph._groups.map(g=>String(g.id)),virtual:restored?.isVirtualNode};
   });
   assert.ok(virtual.registered&&virtual.promptExcluded&&virtual.virtual);
   assert.deepEqual(virtual.restored,virtual.serialized);
   assert.ok(virtual.nativeIds.includes(String(native.id)));
   report.cases.push({name:"virtual node registered, serialized, excluded, reloaded; native ID stable",status:"PASS",...virtual});
 }finally{await ctx.close();}
 }
 assert.deepEqual(report.pageErrors,[]);
 report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"g0-capabilities.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
