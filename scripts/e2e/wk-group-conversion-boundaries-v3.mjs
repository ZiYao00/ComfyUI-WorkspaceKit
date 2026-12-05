// G3 destructive-boundary tests use only disposable browser state.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190",root=await(await fetch(BASE+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1600,height:1000}});
const renderer=process.argv[2]??"legacy";assert.ok(["legacy","nodes2"].includes(renderer));const nodes2=renderer==="nodes2",setting="Comfy.VueNodes.Enabled";let originalRenderer;
const report={renderer,status:"RUNNING",cases:[],pageErrors:[]};
page.on("pageerror",e=>report.pageErrors.push(e.stack||e.message));
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized);
 originalRenderer=await page.evaluate(k=>window.app.extensionManager.setting.get(k),setting);if(Boolean(originalRenderer)!==nodes2){await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[setting,nodes2]);await page.reload({waitUntil:"domcontentloaded",timeout:45000});await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized);}
 assert.equal(await page.evaluate(k=>Boolean(window.app.extensionManager.setting.get(k)),setting),nodes2);
 const results=await page.evaluate(async()=>{
  const a=window.app,wk=window.Workspace2CanvasGroups,rows=[];
  function check(v,message){if(!v)throw Error(message);}
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const snap=()=>({wk:Object.fromEntries(Object.entries(wk.groups).map(([id,g])=>[id,wk.serializeGroup(g)])),native:a.graph._groups.map(g=>g.serialize()),extra:JSON.parse(JSON.stringify(a.graph.extra)),markers:a.graph._nodes.map(n=>[String(n.id),n.mode,n._xzgGroupId??null,n.properties?._xzgGroup?.id??null])});
  function expectedError(fn,label){try{const result=fn();throw Error("Expected failure did not happen: "+label+" result="+JSON.stringify(result));}catch(e){if(e.message.startsWith("Expected failure"))throw e;return e.message;}}
  async function create(ids){
    const before=new Set(Object.keys(wk.groups));a.canvas.deselectAllNodes();a.canvas.selectItems(ids.map(id=>a.graph.getNodeById(id)));await wk.createGroupFromSelection();
    const id=Object.keys(wk.groups).find(id=>!before.has(id));check(id,"new WK group missing");return id;
  }
  const selectWK=ids=>{wk.clearGroupSelection();a.canvas.deselectAllNodes();for(const id of ids)wk.toggleGroupSelection(id);};
  const selectNative=ids=>{wk.clearGroupSelection();a.canvas.selectItems(a.graph._groups.filter(g=>ids.map(String).includes(String(g.id))));};
  async function reload(wf){await a.loadGraphData(wf,true,true,"G3 boundary reload");for(let i=0;i<30&&!wk._restoreReady;i++)await new Promise(requestAnimationFrame);check(wk._restoreReady,"restore failed");}
  await a.loadApiJson(Object.fromEntries([1,2,3].map(id=>[String(id),{class_type:"PrimitiveInt",inputs:{value:id}}])),"G3 boundaries");
  for(const n of a.graph._nodes)n.pos=[120+(Number(n.id)-1)*320,280];
  a.canvas.ds.scale=.75;a.canvas.ds.offset=[20,20];a.graph.change();a.canvas.setDirty(true,true);
  let stable=0,previous="";
  for(let i=0;i<90&&stable<3;i++){
    await new Promise(requestAnimationFrame);
    const current=JSON.stringify(a.graph._nodes.map(n=>wk.nodeVisualBounds(n)));
    stable=current===previous?stable+1:0;previous=current;
  }
  check(stable>=3,"fixture geometry did not settle");
  const A=await create([1,2]),B=await create([2,3]);wk._syncMembershipIndex(true);
  check(wk.groups[A].nodeIds.map(String).includes("2")&&wk.groups[B].nodeIds.map(String).includes("2"),"shared member fixture "+JSON.stringify({A:wk.groups[A],B:wk.groups[B],positions:a.graph._nodes.map(n=>({id:n.id,pos:[...n.pos],bounds:wk.nodeVisualBounds(n)}))}));
  selectWK([A]);const one=wk.convertCurrentWorkflowToNative(wk.getConversionInfo("selected"));
  check(one.converted===1&&Object.keys(wk.groups).length===1&&wk.groups[B],"partial conversion");
  check(a.graph.getNodeById(2)._xzgGroupId===B,"unconverted shared member lost its marker");
  selectNative([one.nativeGroupIds[A]]);const back=wk.convertCurrentWorkflowToWorkspaceKit(wk.getConversionInfo("selected"));
  check(back.converted===1&&wk.groups[A]&&wk.groups[B],"logical ID not restored");
  rows.push({name:"shared member retains surviving WK marker",status:"PASS"});
  // Guard active group claims; no source or destination change.
  wk._syncMembershipIndex(true);
  check(wk.toggleGroupExecutionMode(A,"bypass"),"active mode setup failed: "+JSON.stringify(wk.groups[A]));
  selectWK([A]);wk._syncMembershipIndex(true);
  check(wk.groups[A].executionMode==="bypass","active mode not set");
  let before=snap();
  expectedError(()=>wk.convertCurrentWorkflowToNative(wk.getConversionInfo("selected")),"active mode");
  check(same(before,snap()),"active-mode rejection changed graph");
  wk.toggleGroupExecutionMode(A,"bypass");
  rows.push({name:"active WK mode conversion rejects without mutation",status:"PASS"});
  // Fail the second native add, after the first really registered.
  selectWK([A,B]);wk._syncMembershipIndex(true);before=snap();const graph=a.graph,originalAdd=graph.add;let adds=0;
  graph.add=function(item,...args){if(item instanceof window.LiteGraph.LGraphGroup&&++adds===2)throw Error("G3 test injected second add failure");return originalAdd.call(this,item,...args);};
  try{expectedError(()=>wk.convertCurrentWorkflowToNative(wk.getConversionInfo("selected")),"add rollback");}finally{graph.add=originalAdd;}
  check(same(before,snap()),"forward rollback lost graph data or marker");
  rows.push({name:"forward second-add fault rolls back whole transaction",status:"PASS"});
  const all=wk.convertCurrentWorkflowToNative();check(all.converted===2,"all forward failed");
  const firstId=all.nativeGroupIds[A],secondId=all.nativeGroupIds[B];
  // Native pin has no equivalent WK behavior; refuse rather than silently unpin.
  const pinned=graph._groups.find(g=>String(g.id)===String(firstId));pinned.pin(true);selectNative([firstId]);before=snap();
  expectedError(()=>wk.convertCurrentWorkflowToWorkspaceKit(wk.getConversionInfo("selected")),"pinned native");
  check(same(before,snap()),"pinned native mutation");pinned.pin(false);
  rows.push({name:"pinned native frame is preserved and conversion refused",status:"PASS"});
  // Native remove fault after one real removal, prove IDs and geometry survive.
  selectNative([firstId,secondId]);before=snap();const originalRemove=graph.remove;let removes=0;
  graph.remove=function(item,...args){if(item instanceof window.LiteGraph.LGraphGroup&&++removes===2)throw Error("G3 test injected second remove failure");return originalRemove.call(this,item,...args);};
  try{expectedError(()=>wk.convertCurrentWorkflowToWorkspaceKit(wk.getConversionInfo("selected")),"remove rollback");}finally{graph.remove=originalRemove;}
  const after=snap();const order=s=>({...s,native:s.native.slice().sort((x,y)=>String(x.id).localeCompare(String(y.id)))});
  check(same(order(before),order(after)),"reverse rollback lost native identity, geometry or metadata");
  rows.push({name:"reverse second-remove fault restores native IDs and metadata",status:"PASS"});
  // Create a genuine old archive configuration with a compatible active mode.
  const archive=graph.extra.workspacekit.groupConversion,archived=archive.groups[A];
  archived.executionMode="bypass";archived.bypassed=false;archived.executionModeSnapshot=Object.fromEntries(archived.nodeIds.map(id=>[String(id),0]));
  for(const id of archived.nodeIds)graph.getNodeById(id).mode=4;
  const oldFile=graph.serialize();
  await reload(oldFile);selectNative([firstId]);
  const legacy=wk.convertCurrentWorkflowToWorkspaceKit(wk.getConversionInfo("selected"));
  check(legacy.converted===1&&wk.groups[A].executionMode==="bypass","compatible archived execution mode not restored");
  check(wk.groups[A].nodeIds.every(id=>a.graph.getNodeById(id).mode===4),"archive changed current actual mode");
  check(wk.toggleGroupExecutionMode(A,"bypass"),"restore legacy active claim");
  check(wk.groups[A].nodeIds.every(id=>a.graph.getNodeById(id).mode===0),"legacy original mode not restored");
  rows.push({name:"compatible historical active archive round trip restores original mode",status:"PASS"});
  // Delete the other mapped native group and reload; historical data is
  // retained but must not claim a later newly minted native ID.
  const doomed=a.graph._groups.find(g=>String(g.id)===String(secondId));a.graph.remove(doomed);
  await reload(a.graph.serialize());
  check(!Object.hasOwn(a.graph.extra.workspacekit.groupConversion.nativeGroupIds,B),"stale native identity link remains");
  check(a.graph.extra.workspacekit.groupConversion.groups[B],"historical archive removed");
  const fresh=new window.LiteGraph.LGraphGroup("Same title");fresh.pos=[1200,600];fresh.size=[200,100];a.graph.add(fresh);
  selectNative([fresh.id]);const freshResult=wk.convertCurrentWorkflowToWorkspaceKit(wk.getConversionInfo("selected"));
  check(freshResult.converted===1&&!wk.groups[B]&&freshResult.plan.newGroupIds.length===1,"new native incorrectly matched historical WK ID");
  rows.push({name:"deleted native mapping pruned; new same-name native gets new identity",status:"PASS"});
  // Legacy native-only file with no canonical map must not resurrect node backups.
  const nativeOnly=a.graph.serialize();nativeOnly.extra.workspacekit.groupRepresentation="native";delete nativeOnly.extra.xzgGroups;
  await reload(nativeOnly);check(Object.keys(wk.groups).length===0,"legacy native-only resurrected WK markers");
  rows.push({name:"legacy native-only with stale node backups remains native-only",status:"PASS"});
  return rows;
 });
 report.cases=results;assert.deepEqual(report.pageErrors,[]);report.status="PASS";
}catch(e){report.error=e.stack;report.status="FAIL";console.error(e.stack);process.exitCode=1;}
finally{if(originalRenderer!==undefined)try{await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[setting,originalRenderer]);}catch{}await browser.close();await writeFile(join(lab,"g5-conversion-boundaries-"+renderer+".json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
