// P2 real interaction regression, native numeric nodes only.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
assert.ok(lab.replaceAll("\\","/").includes("/_wk_validation/"));
const report={status:"RUNNING",cases:[],pageErrors:[]};
const browser=await chromium.launch({headless:true});
const setting="Comfy.VueNodes.Enabled";
const near=(a,b,tol=.8)=>Math.abs(a-b)<tol;
const snap=(page,gid,ids)=>page.evaluate(({gid,ids})=>{
 const app=window.app,wk=window.Workspace2CanvasGroups,g=wk.groups[gid];
 const el=wk.groupEls[gid],r=el.getBoundingClientRect();
 return {bounds:{...g.bounds},members:g.nodeIds.map(String).sort(),positions:ids.map(id=>[...app.graph.getNodeById(id).pos]),scale:app.canvas.ds.scale,offset:[...app.canvas.ds.offset],dom:{x:r.x,y:r.y,w:r.width,h:r.height}};
},{gid,ids});
async function ready(page){
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.app?.extensionManager?.setting,null,{timeout:45000});
}
async function waitMembers(page,gid,ids){
 await page.waitForFunction(({gid,ids})=>{
  const wk=window.Workspace2CanvasGroups,g=wk.groups[gid];
  return g&&JSON.stringify(g.nodeIds.map(String).sort())===JSON.stringify(ids.map(String).sort());
 },{gid,ids},{timeout:10000});
}
async function runRenderer(nodes2){
 const context=await browser.newContext({viewport:{width:1600,height:1000}});
 const page=await context.newPage();
 const tag=nodes2?"nodes2":"legacy";
 let original;
 try{
  page.on("pageerror",e=>report.pageErrors.push({tag,error:e.stack||e.message}));
  await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});await ready(page);
  original=await page.evaluate(s=>window.app.extensionManager.setting.get(s),setting);
  if(Boolean(original)!==nodes2){
    await page.evaluate(([s,v])=>window.app.extensionManager.setting.set(s,v),[setting,nodes2]);
    await page.reload({waitUntil:"domcontentloaded",timeout:45000});await ready(page);
  }
  const fixture=await page.evaluate(async({setting,nodes2})=>{
   const app=window.app,wk=window.Workspace2CanvasGroups;
   if(Boolean(app.extensionManager.setting.get(setting))!==nodes2)throw Error("renderer setting mismatch");
   const prompt=Object.fromEntries([1,2,3,4,5].map(id=>[String(id),{class_type:"PrimitiveInt",inputs:{value:id*10}}]));
   await app.loadApiJson(prompt,"WK P2 "+(nodes2?"Nodes2":"Legacy"));
   const pos={1:[180,290],2:[510,290],3:[180,650],4:[510,650],5:[1100,420]};
   for(const n of app.graph._nodes)n.pos=pos[n.id];
   app.canvas.ds.scale=.75;app.canvas.ds.offset=[20,20];app.canvas.setDirty(true,true);app.graph.change();
   let stable=0,prev="";
   for(let i=0;i<60&&stable<2;i++){
    await new Promise(requestAnimationFrame);
    const signature=JSON.stringify(app.graph._nodes.map(n=>wk.nodeVisualBounds(n)));
    stable=signature===prev?stable+1:0;prev=signature;
   }
   if(stable<2)throw Error("node bounds did not stabilize");
   async function create(ids,title){
    const old=new Set(Object.keys(wk.groups));
    app.canvas.deselectAllNodes();app.canvas.selectItems(ids.map(id=>app.graph.getNodeById(id)));
    await wk.createGroupFromSelection();
    const gid=Object.keys(wk.groups).find(id=>!old.has(id));
    if(!gid)throw Error("group creation failed "+title);
    wk.groups[gid].title=title;wk.syncGroupsToExtra();
    return gid;
   }
   const A=await create([1,2],"P2 A"),B=await create([3,4],"P2 B"),C=await create([5],"P2 C");
   app.canvas.deselectAllNodes();wk.clearGroupSelection();app.canvas.setDirty(true,true);
   return {A,B,C};
  },{setting,nodes2});
  const {A,B,C}=fixture;
  await waitMembers(page,A,[1,2]);await waitMembers(page,B,[3,4]);await waitMembers(page,C,[5]);
  const frame=gid=>page.locator('[data-group-id="'+gid+'"]');
  const header=gid=>frame(gid).locator(".xzg-group-header");
  // Real pointer drag of the frame header.
  let before=await snap(page,A,[1,2]);
  const h=await header(A).boundingBox();assert.ok(h);
  const p={x:h.x+h.width*.35,y:h.y+h.height/2};
  await page.mouse.move(p.x,p.y);
  await page.waitForFunction(({x,y})=>Boolean(document.elementFromPoint(x,y)?.closest(".xzg-group-header")),p);
  await page.mouse.down();await page.mouse.move(p.x+45,p.y+30,{steps:7});await page.mouse.up();
  await page.waitForFunction(({gid,x})=>window.Workspace2CanvasGroups.groups[gid].bounds.x>x+1,{gid:A,x:before.bounds.x});
  let after=await snap(page,A,[1,2]);
  assert.ok(near(after.bounds.x-before.bounds.x,45/before.scale)&&near(after.bounds.y-before.bounds.y,30/before.scale),JSON.stringify({before,after}));
  for(let i=0;i<2;i++){
   assert.ok(near(after.positions[i][0]-before.positions[i][0],45/before.scale));
   assert.ok(near(after.positions[i][1]-before.positions[i][1],30/before.scale));
  }
  assert.deepEqual(after.members,["1","2"]);report.cases.push({tag,name:"real group drag",status:"PASS"});
  // Real pointer resize; nodes stay at exactly the same graph positions.
  before=after;
  const handle=frame(A).locator('[data-resize-corner="se"]');
  const hb=await handle.boundingBox();assert.ok(hb);
  const hp={x:hb.x+hb.width/2,y:hb.y+hb.height/2};
  await page.mouse.move(hp.x,hp.y);
  await page.waitForFunction(({x,y})=>Boolean(document.elementFromPoint(x,y)?.closest(".xzg-resize-handle")),hp,{timeout:10000});
  await page.mouse.down();await page.mouse.move(hp.x+40,hp.y+24,{steps:6});await page.mouse.up();
  after=await snap(page,A,[1,2]);
  assert.ok(near(after.bounds.w-before.bounds.w,40/before.scale)&&near(after.bounds.h-before.bounds.h,24/before.scale),JSON.stringify({before,after}));
  assert.deepEqual(after.positions,before.positions);assert.deepEqual(after.members,["1","2"]);
  report.cases.push({tag,name:"real group resize",status:"PASS"});
  // Real wheel zoom on header; frame scale and graph dimensions stay coherent.
  const zh=await header(A).boundingBox();
  await page.mouse.move(zh.x+80,zh.y+zh.height/2);
  const scale=after.scale;
  await page.mouse.wheel(0,-120);
  await page.waitForFunction(s=>window.app.canvas.ds.scale>s,scale,{timeout:10000});
  await page.waitForFunction(gid=>{
   const wk=window.Workspace2CanvasGroups,g=wk.groups[gid],box=wk.groupEls[gid].getBoundingClientRect();
   return Math.abs(box.width-g.bounds.w*window.app.canvas.ds.scale)<1;
  },A);
  const zoomed=await snap(page,A,[1,2]);assert.deepEqual(zoomed.members,["1","2"]);
  report.cases.push({tag,name:"real wheel zoom",status:"PASS",scale:[scale,zoomed.scale]});
  // Native pan with the pointer fixed in the viewport must invalidate geometry.
  const prior=await snap(page,A,[1,2]);
  await page.evaluate(()=>{const c=window.app.canvas;c.ds.offset=[c.ds.offset[0]+32,c.ds.offset[1]+16];c.setDirty(true,true);});
  await page.waitForFunction(({gid,x})=>window.Workspace2CanvasGroups.groupEls[gid].getBoundingClientRect().x>x+1,{gid:A,x:prior.dom.x});
  const panned=await snap(page,A,[1,2]);
  assert.ok(near(panned.dom.x-prior.dom.x,32*panned.scale));assert.ok(near(panned.dom.y-prior.dom.y,16*panned.scale));
  assert.deepEqual(panned.positions,prior.positions);
  report.cases.push({tag,name:"native viewport pan",status:"PASS"});
  // Move a node directly, as a third-party extension might, without graph.change.
  const beforeMove=await page.evaluate(({A,B,C})=>{
   const app=window.app,wk=window.Workspace2CanvasGroups;
   const node=app.graph.getNodeById(2),target=wk.groups[B].bounds;
   const old=[...node.pos];
   wk._p2DirtyGroups=[];
   const original=wk.syncNodeMembership;
   wk.syncNodeMembership=function(group,bounds){this._p2DirtyGroups.push(group.id);return original.call(this,group,bounds);};
   wk._p2RestoreProbe=()=>{wk.syncNodeMembership=original;delete wk._p2RestoreProbe;};
   node.pos=[target.x+40,target.y+50];
   app.canvas.setDirty(true,true);
   return old;
  },{A,B,C});
  await waitMembers(page,A,[1]);await waitMembers(page,B,[2,3,4]);await waitMembers(page,C,[5]);
  const move=await page.evaluate(({A,B,C})=>{
   const wk=window.Workspace2CanvasGroups,extra=window.app.graph.extra.xzgGroups;
   const dirty=[...new Set(wk._p2DirtyGroups)];wk._p2RestoreProbe();delete wk._p2DirtyGroups;
   return {dirty,extraA:extra[A].nodeIds.map(String).sort(),extraB:extra[B].nodeIds.map(String).sort()};
  },{A,B,C});
  assert.deepEqual(move.extraA,["1"]);assert.deepEqual(move.extraB,["2","3","4"]);
  assert.ok(move.dirty.includes(A)&&move.dirty.includes(B)&&!move.dirty.includes(C),JSON.stringify(move));
  report.cases.push({tag,name:"silent cross-group node move, affected groups only",status:"PASS",dirtyCount:move.dirty.length});
  // Native node deletion triggers membership invalidation and canonical sync.
  await page.evaluate(()=>{const graph=window.app.graph;graph.remove(graph.getNodeById(2));});
  await waitMembers(page,B,[3,4]);
  report.cases.push({tag,name:"native deletion",status:"PASS"});
  // Renaming replaces a live title span. The cached references must be rebuilt.
  const rename=frame(A).locator(".xzg-group-rename-btn");
  const rh=await header(A).boundingBox();await page.mouse.move(rh.x+65,rh.y+rh.height/2);
  // Corner resize handles can overlap the rename button's left pixels at
  // small zoom. Use a real, unobstructed hit point, never force a click.
  await rename.waitFor({state:"visible",timeout:10000});
  const hit=await rename.evaluate(el=>{
    const box=el.getBoundingClientRect();
    for(const xf of [.85,.75,.6,.5,.4,.25])for(const yf of [.5,.75,.9,.25]){
      const x=box.x+box.width*xf,y=box.y+box.height*yf;
      if(el.contains(document.elementFromPoint(x,y)))return {x,y};
    }
    return null;
  });
  assert.ok(hit,"rename button has no genuine pointer hit area");
  await page.mouse.click(hit.x,hit.y);
  const input=frame(A).locator(".xzg-group-title-input");
  await input.fill("P2 renamed");await input.press("Enter");
  await page.waitForFunction(gid=>window.Workspace2CanvasGroups.groups[gid].title==="P2 renamed"&&document.querySelector('[data-group-id="'+gid+'"] .xzg-group-title-text')?.textContent==="P2 renamed",A,{timeout:10000});
  report.cases.push({tag,name:"real rename and reference invalidation",status:"PASS"});
  // Animation remains live and can return to static paint.
  const animation=await page.evaluate(async gid=>{
   const wk=window.Workspace2CanvasGroups,g=wk.groups[gid],el=wk.groupEls[gid];
   g.effect="rainbow";
   const colors=new Set();
   for(let i=0;i<15;i++){await new Promise(requestAnimationFrame);colors.add(el.querySelector(".xzg-group-title-text").style.color);}
   g.effect="none";wk.syncGroupsToExtra();
   return colors.size;
  },A);
  assert.ok(animation>1,"animation must keep changing");
  report.cases.push({tag,name:"animated frame remains live",status:"PASS",colors:animation});
  // Serialize/reload through the native workflow loader (no disk write).
  const workflow=await page.evaluate(()=>window.app.graph.serialize());
  await page.evaluate(workflow=>window.app.loadGraphData(workflow,true,true,"WK P2 restored"),workflow);
  await waitMembers(page,A,[1]);await waitMembers(page,B,[3,4]);await waitMembers(page,C,[5]);
  assert.equal(await page.evaluate(gid=>window.Workspace2CanvasGroups.groups[gid].title,A),"P2 renamed");
  report.cases.push({tag,name:"native serialize and reload",status:"PASS"});
 }finally{
  if(original!==undefined){try{await page.evaluate(([s,v])=>window.app.extensionManager.setting.set(s,v),[setting,original]);}catch{}}
  await context.close();
 }
}
try{
 await runRenderer(false);await runRenderer(true);
 assert.deepEqual(report.pageErrors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"p2-interaction-results.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
