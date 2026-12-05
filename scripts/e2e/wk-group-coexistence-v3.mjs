// G3 real mixed-workflow persistence and scoped conversion. Isolated 8190 only.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
let TEST_PATH="__WK_TEST__/wk-g3-coexistence-"+Date.now()+".json",OFFICIAL_PATH="workflows/"+TEST_PATH;
const renderer=process.argv[2]??"legacy";assert.ok(["legacy","nodes2"].includes(renderer));const nodes2=renderer==="nodes2",setting="Comfy.VueNodes.Enabled";let originalRenderer;
const report={renderer,status:"RUNNING",cases:[],pageErrors:[],testPath:TEST_PATH};
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1800,height:1100}});
const page=await context.newPage();
page.on("pageerror",e=>report.pageErrors.push(e.stack||e.message));
const pass=(name,details={})=>{report.cases.push({name,status:"PASS",...details});console.log("PASS "+name);};
const ready=()=>page.waitForFunction(()=>window.app?.rootGraph&&window.Workspace2CanvasGroups?.initialized&&window.app.extensionManager?.workflow,null,{timeout:45000});
const read=()=>page.evaluate(()=>{
 const a=window.app,g=a.rootGraph,wk=window.Workspace2CanvasGroups;
 return {wk:Object.fromEntries(Object.entries(wk.groups).map(([id,v])=>[id,wk.serializeGroup(v)])),native:g._groups.map(n=>n.serialize()),extra:g.extra.xzgGroups??{},archive:g.extra.workspacekit?.groupConversion??null,rep:g.extra.workspacekit?.groupRepresentation,dom:Object.keys(wk.groupEls).sort(),modes:g._nodes.map(n=>[String(n.id),n.mode])};
});
async function counts(w,n){
 await page.waitForFunction(({w,n})=>Object.keys(window.Workspace2CanvasGroups.groups).length===w&&window.app.rootGraph._groups.length===n,{w,n},{timeout:10000});
 const s=await read();assert.equal(Object.keys(s.extra).length,w);assert.equal(s.dom.length,w);assert.equal(s.native.length,n);return s;
}
async function openFixture(){
 await page.evaluate(async()=>window.app.extensionManager.workflow.syncWorkflows?.());
 const sidebar=page.locator('[aria-label="WorkspaceKit"], .workspace2-tab-button').first();
 await sidebar.waitFor({state:"visible",timeout:35000});
 if(!(await sidebar.evaluate(el=>el.classList.contains("side-bar-button-selected"))))await sidebar.click();
 await page.locator('[data-workspace2-module-id="workflows"]').click();
 const folder=page.locator('[data-workspace2-item-path="__WK_TEST__"]');
 await folder.waitFor({state:"visible"});
 const disclosure=folder.locator(".workspace2-disclosure");
 if(!(await disclosure.evaluate(el=>el.classList.contains("is-open"))))await disclosure.click();
 await page.locator('[data-workspace2-item-path="'+TEST_PATH+'"]').click();
 await page.waitForFunction(path=>window.app.extensionManager.workflow.activeWorkflow?.path===path,OFFICIAL_PATH,{timeout:35000});
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._restoreReady,null,{timeout:15000});
}
async function json(url,body){
 const res=await fetch(BASE+url,body===undefined?undefined:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const v=await res.json();assert.ok(res.ok&&v.ok!==false,JSON.stringify(v));return v;
}
async function selectWK(ids){
 await page.evaluate(ids=>{const wk=window.Workspace2CanvasGroups,a=window.app;wk.clearGroupSelection();a.canvas.deselectAllNodes();for(const id of ids)wk.toggleGroupSelection(id);},ids);
}
async function selectNative(ids){
 await page.evaluate(ids=>{const wk=window.Workspace2CanvasGroups,a=window.app;wk.clearGroupSelection();a.canvas.deselectAllNodes();a.canvas.selectItems(a.graph._groups.filter(g=>ids.includes(String(g.id))));},ids.map(String));
}
async function scopeConvert(direction,scope="selected"){
 await page.evaluate(()=>window.Workspace2CanvasGroups.openShortcutSettings());
 const dialog=page.locator(".workspace2-settings-dialog");
 await dialog.waitFor({state:"visible"});
 const sel=dialog.locator('select:has(option[value="all"]):has(option[value="selected"])');
 await sel.selectOption(scope);
 const button=dialog.getByRole("button",{name:direction==="native"?/转换为 ComfyUI 默认编组|Convert to ComfyUI/i:/转换为 WK 编组|Convert to WK|Convert to WorkspaceKit/i});
 await button.click({timeout:10000});
 const confirm=page.locator(".workspace2-confirm-dialog");
 await confirm.waitFor({state:"visible",timeout:10000});
 const msg=await confirm.locator(".workspace2-confirm-message").textContent();
 await confirm.locator(".workspace2-confirm-button:not(.is-secondary)").click();
 await confirm.waitFor({state:"detached"});
 // Success must be observable in the graph as well as the status line.
 await page.waitForFunction(()=>!window.Workspace2CanvasGroups._conversionInProgress);
 await page.keyboard.press("Escape");await dialog.waitFor({state:"detached"});
 return msg;
}
async function reloadInMemory(suffix){
 const wf=await page.evaluate(()=>window.app.rootGraph.serialize());
 await page.evaluate(({wf,suffix})=>window.app.loadGraphData(wf,true,true,"G3 "+suffix),{wf,suffix});
 await page.waitForFunction(()=>window.Workspace2CanvasGroups._restoreReady);
 return wf;
}
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});await ready();
 originalRenderer=await page.evaluate(k=>window.app.extensionManager.setting.get(k),setting);if(Boolean(originalRenderer)!==nodes2){await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[setting,nodes2]);await page.reload({waitUntil:"domcontentloaded",timeout:45000});await ready();}
 assert.equal(await page.evaluate(k=>Boolean(window.app.extensionManager.setting.get(k)),setting),nodes2);
 await page.evaluate(async()=>{
  const a=window.app;await a.loadApiJson(Object.fromEntries([1,2,3,4,5,6].map(id=>[String(id),{class_type:"PrimitiveInt",inputs:{value:id*10}}])),"G3 fixture");
  const pos={1:[150,280],2:[520,280],3:[150,640],4:[520,640],5:[1050,280],6:[1050,640]};
  for(const n of a.graph._nodes)n.pos=pos[n.id];a.canvas.ds.scale=.75;a.canvas.ds.offset=[20,20];a.graph.change();a.canvas.setDirty(true,true);
  const wk=window.Workspace2CanvasGroups;let stable=0,previous="";for(let i=0;i<90&&stable<3;i++){await new Promise(requestAnimationFrame);const current=JSON.stringify(a.graph._nodes.map(n=>wk.nodeVisualBounds(n)));stable=current===previous?stable+1:0;previous=current;}if(stable<3)throw Error("DOM geometry not stable");
 });
 async function create(ids,native=false){
  const before=await read();
  await page.evaluate(ids=>{const a=window.app,wk=window.Workspace2CanvasGroups;wk.clearGroupSelection();a.canvas.deselectAllNodes();a.canvas.selectItems(ids.map(id=>a.graph.getNodeById(id)));a.canvas.canvas.focus();},ids);
  await page.keyboard.press(native?"Control+Shift+g":"Control+g");
  await page.waitForFunction(({w,n})=>Object.keys(window.Workspace2CanvasGroups.groups).length===w&&window.app.graph._groups.length===n,{w:Object.keys(before.wk).length+(native?0:1),n:before.native.length+(native?1:0)});
  const s=await read();return native?s.native.find(g=>!before.native.some(x=>String(x.id)===String(g.id))).id:Object.keys(s.wk).find(id=>!before.wk[id]);
 }
 const A=await create([1,2]),B=await create([3]),N=await create([5],true),M=await create([6],true);
 await page.evaluate(({A,B,N,M})=>{
  const a=window.app,wk=window.Workspace2CanvasGroups;
  Object.assign(wk.groups[A],{title:"Same name",fontSize:22,borderWidth:3,backgroundFillEnabled:true});
  wk.groups[B].title="Same name";
  for(const id of [N,M])a.graph._groups.find(g=>String(g.id)===String(id)).title="Same name";
  wk.rebuildAllEls();wk.syncGroupsToExtra();wk.commitGroupChange();a.canvas.deselectAllNodes();wk.clearGroupSelection();
 },{A,B,N,M});
 const fixture=await page.evaluate(()=>window.app.rootGraph.serialize());
 await json("/workspace2/workflow/save",{path:TEST_PATH,workflow:fixture});
 await openFixture();let s=await counts(2,2);
 assert.ok(s.wk[A]&&s.wk[B]&&s.native.some(g=>g.id===N)&&s.native.some(g=>g.id===M));
 pass("mixed native/WK same-title file opens with stable identities");
 // Real pointer selection of one WK frame; preserve the other WK and both native objects.
 const sidebar=page.locator('[aria-label="WorkspaceKit"], .workspace2-tab-button').first();
 if(await sidebar.evaluate(el=>el.classList.contains("side-bar-button-selected")))await sidebar.click();
 await page.evaluate(()=>{const a=window.app; a.canvas.ds.scale=.65;a.canvas.ds.offset=[180,60];a.canvas.setDirty(true,true);});
 const header=page.locator('[data-group-id="'+A+'"] .xzg-group-header');
 await header.waitFor({state:"visible"});
 const hit=await page.waitForFunction(id=>{const el=document.querySelector('[data-group-id="'+id+'"] .xzg-group-header');if(!el)return false;const r=el.getBoundingClientRect();for(let x=.1;x<.9;x+=.06)for(const y of [.5,.65,.35]){const px=r.x+r.width*x,py=r.y+r.height*y,t=document.elementFromPoint(px,py);if(t&&el.contains(t)&&!t.closest("button,input,.xzg-resize-handle"))return {x:px,y:py};}return false;},A,{timeout:10000});
 const pt=await hit.jsonValue();assert.ok(pt,"real header hit");
 await page.mouse.move(pt.x,pt.y);
 await page.waitForFunction(({x,y,id})=>{const el=document.elementFromPoint(x,y);return Boolean(el?.closest('[data-group-id="'+id+'"] .xzg-group-header')&&!el?.closest("button,input,.xzg-resize-handle"));},{...pt,id:A});
 await page.evaluate(()=>{window._g5Events=[];for(const name of ["pointerdown","pointerup","mousedown","mouseup","click"])document.addEventListener(name,e=>window._g5Events.push({name,shift:e.shiftKey,target:e.target.className?.toString(),x:e.clientX,y:e.clientY}),true);});
 await page.keyboard.down("Shift");await page.mouse.click(pt.x,pt.y);await page.keyboard.up("Shift");
 console.log("selection events "+JSON.stringify(await page.evaluate(()=>({events:window._g5Events,selected:[...window.Workspace2CanvasGroups.selectedGroupIds],modes:Object.values(window.Workspace2CanvasGroups.groups).map(g=>[g.id,g.executionMode])}))));
 await page.waitForFunction(id=>window.Workspace2CanvasGroups.selectedGroupIds.size===1&&window.Workspace2CanvasGroups.selectedGroupIds.has(id),A,{timeout:5000});
 assert.deepEqual(await page.evaluate(()=>[...window.Workspace2CanvasGroups.selectedGroupIds]),[A]);
 const keepB=s.wk[B];await page.evaluate(()=>{window._g3OriginalNative=[...window.app.graph._groups];});
 const msg=await scopeConvert("native");assert.match(msg,/1/);
 s=await counts(1,3);assert.deepEqual(s.wk[B],keepB);assert.ok(!s.wk[A]);
 const nativeA=s.archive.nativeGroupIds[A];assert.ok(nativeA!==undefined);
 assert.ok(await page.evaluate(()=>window._g3OriginalNative.every(g=>window.app.graph._groups.includes(g))));
 pass("real selected-single WK -> native; unrelated native object and WK style preserved",{nativeA});
 // Native history tracks the conversion as one reversible change.
 await page.evaluate(async()=>window.app.extensionManager.workflow.activeWorkflow.changeTracker.undo());
 s=await counts(2,2);assert.ok(s.wk[A]&&s.wk[B]);
 await page.evaluate(async()=>window.app.extensionManager.workflow.activeWorkflow.changeTracker.redo());
 s=await counts(1,3);assert.equal(s.archive.nativeGroupIds[A],nativeA);
 pass("official undo/redo of mixed selected conversion");
 // Native rename/style/bounds remain authoritative; archive style/ID restored.
 await page.evaluate(id=>{const a=window.app,g=a.graph._groups.find(g=>String(g.id)===String(id));g.title="Edited native name";g.color="#8844aa";g.pos=[g.pos[0]+12,g.pos[1]+9];a.graph.change();},nativeA);
 await selectNative([nativeA]);await scopeConvert("workspacekit");
 s=await counts(2,2);assert.ok(s.wk[A]);assert.equal(s.wk[A].title,"Edited native name");assert.equal(s.wk[A].fontSize,22);assert.equal(s.wk[A].borderWidth,3);assert.equal(s.wk[A].backgroundFillEnabled,true);assert.equal(s.wk[A].nativeGroupColor,"#8844aa");assert.ok(!Object.hasOwn(s.archive.nativeGroupIds,A));assert.ok(s.archive.groups[A]);
 pass("real selected-single native -> WK restores logical ID and archived style");
 // Add unselected third WK group then convert selected A+B only.
 const C=await create([4]);
 await selectWK([A,B]);await scopeConvert("native");
 s=await counts(1,4);assert.ok(s.wk[C]);const nativeAB=[s.archive.nativeGroupIds[A],s.archive.nativeGroupIds[B]];assert.equal(new Set(nativeAB.map(String)).size,2);assert.ok(nativeAB.every(id=>id!==N&&id!==M));
 await selectNative(nativeAB);await scopeConvert("workspacekit");
 s=await counts(3,2);assert.ok(s.wk[A]&&s.wk[B]&&s.wk[C]);assert.ok(s.native.some(g=>g.id===N)&&s.native.some(g=>g.id===M));
 pass("real selected-multi conversions both directions; unselected groups preserved");
 // Refuse an old confirmation after selection or native state changes.
 const stale=await page.evaluate(({A,B,N})=>{
  const wk=window.Workspace2CanvasGroups,a=window.app;
  wk.clearGroupSelection();wk.toggleGroupSelection(A);const one=wk.getConversionInfo("selected");wk.clearGroupSelection();wk.toggleGroupSelection(B);
  const r1=wk.convertCurrentWorkflowToNative(one);const two=wk.getConversionInfo();a.graph._groups.find(g=>String(g.id)===String(N)).title+=" changed";
  const r2=wk.convertCurrentWorkflowToWorkspaceKit(two);return [r1.stale,r2.stale];
 },{A,B,N});
 assert.deepEqual(stale,[true,true]);await counts(3,2);pass("stale selected/native confirmation refused");
 // All to native, then create a WK group in the previously native-only workflow.
 await scopeConvert("native","all");s=await counts(0,5);assert.equal(s.rep,"native");
 await reloadInMemory("native-only reload");await counts(0,5);
 const D=await create([1]);s=await counts(1,5);assert.equal(s.rep,"workspacekit");
 // Canonical WK data must win over stale legacy native flag on reload.
 const staleFlag=await page.evaluate(()=>{const wf=window.app.rootGraph.serialize();wf.extra.workspacekit.groupRepresentation="native";return wf;});
 await page.evaluate(wf=>window.app.loadGraphData(wf,true,true,"G3 stale legacy flag"),staleFlag);
 s=await counts(1,5);assert.ok(s.wk[D]);
 pass("native-only workflow can create WK and stale legacy marker cannot erase it");
 // Write a uniquely named mixed fixture to disk, then use native official Save
 // for a change and reopen after full browser refresh.
 TEST_PATH="__WK_TEST__/wk-g3-coexistence-mixed-"+Date.now()+".json";OFFICIAL_PATH="workflows/"+TEST_PATH;report.mixedTestPath=TEST_PATH;
 await json("/workspace2/workflow/save",{path:TEST_PATH,workflow:await page.evaluate(()=>window.app.rootGraph.serialize())});
 await openFixture();await counts(1,5);
 await page.evaluate(id=>{const wk=window.Workspace2CanvasGroups;wk.groups[id].title="G3 disk mixed";wk.rebuildAllEls();wk.syncGroupsToExtra();wk.commitGroupChange();},D);
 await page.waitForFunction(()=>window.app.extensionManager.workflow.activeWorkflow.isModified,null,{timeout:12000});
 const save=page.locator(".workspacekit-topbar-save-button");await save.waitFor({state:"visible"});await save.click();
 await page.waitForFunction(()=>!window.app.extensionManager.workflow.activeWorkflow.isModified,null,{timeout:20000});
 const disk=await json("/workspace2/workflow/read?path="+encodeURIComponent(TEST_PATH));assert.equal(disk.workflow.extra.xzgGroups[D].title,"G3 disk mixed");assert.equal(disk.workflow.groups.length,5);
 await page.reload({waitUntil:"domcontentloaded",timeout:45000});await ready();await openFixture();s=await counts(1,5);assert.equal(s.wk[D].title,"G3 disk mixed");assert.equal(s.archive.nativeGroupIds[A],disk.workflow.extra.workspacekit.groupConversion.nativeGroupIds[A]);
 pass("official Save -> disk -> full browser refresh -> reopen mixed file");
 // All native -> WK with the existing WK group, including an empty frame.
 await page.evaluate(()=>{const a=window.app,g=new window.LiteGraph.LGraphGroup("G3 empty");g.pos=[1400,900];g.size=[200,120];a.graph.add(g);});
 await counts(1,6);await scopeConvert("workspacekit","all");s=await counts(7,0);assert.ok(s.wk[D]&&s.wk[A]&&s.wk[B]&&s.wk[C]);assert.ok(Object.values(s.wk).some(g=>g.title==="G3 empty"&&g.allowEmpty&&g.nodeIds.length===0));
 assert.deepEqual(s.archive.nativeGroupIds,{});pass("all reverse merges existing WK, preserves empty group and consumes mappings");
 assert.deepEqual(report.pageErrors,[]);report.status="PASS";
}catch(error){report.status="FAIL";report.error=error.stack;console.error(error.stack);process.exitCode=1;}
finally{if(originalRenderer!==undefined)try{await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[setting,originalRenderer]);}catch{}await browser.close();await writeFile(join(lab,"g5-coexistence-"+renderer+".json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
