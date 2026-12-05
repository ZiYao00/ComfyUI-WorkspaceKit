import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const report={status:"RUNNING",cases:[],pageErrors:[]};
const browser=await chromium.launch({headless:true});
const key="Comfy.VueNodes.Enabled";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 for(const nodes2 of [false,true]){
  const context=await browser.newContext({viewport:{width:1600,height:1000}});
  const page=await context.newPage();
  let original;
  try{
   page.on("pageerror",e=>report.pageErrors.push(e.stack||e.message));
   await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
   const ready=()=>page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized&&window.app?.extensionManager?.setting,null,{timeout:45000});
   await ready();original=await page.evaluate(k=>window.app.extensionManager.setting.get(k),key);
   if(Boolean(original)!==nodes2){
    await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[key,nodes2]);
    await page.reload({waitUntil:"domcontentloaded",timeout:45000});await ready();
   }
   await page.evaluate(async()=>{
    const app=window.app,wk=window.Workspace2CanvasGroups;
    await app.loadApiJson(Object.fromEntries([1,2,3,4].map(i=>[String(i),{class_type:"PrimitiveInt",inputs:{value:i}}])),"WK G1/G2 gestures");
    const p={1:[180,290],2:[520,290],3:[180,650],4:[1200,650]};
    for(const n of app.graph._nodes)n.pos=p[n.id];
    app.canvas.ds.scale=.75;app.canvas.ds.offset=[20,20];app.graph.change();app.canvas.setDirty(true,true);
    app.canvas.deselectAllNodes();app.canvas.selectItems([1,2].map(id=>app.graph.getNodeById(id)));app.canvas.canvas.focus();
   });
   await page.keyboard.press("Control+g");
   await page.waitForFunction(()=>Object.keys(window.Workspace2CanvasGroups.groups).length===1);
   const A=await page.evaluate(()=>Object.keys(window.Workspace2CanvasGroups.groups)[0]);
   await page.evaluate(()=>{const a=window.app;a.canvas.deselectAllNodes();a.canvas.selectItems([a.graph.getNodeById(4)]);a.canvas.canvas.focus();});
   await page.keyboard.press("Control+Shift+g");
   await page.waitForFunction(()=>window.app.graph._groups.length===1);
   await page.keyboard.press("Escape");
   assert.deepEqual(await page.evaluate(()=>({wk:Object.keys(window.Workspace2CanvasGroups.groups).length,native:window.app.graph._groups.length})),{wk:1,native:1});
   report.cases.push({nodes2,name:"real Ctrl+G vs Ctrl+Shift+G",status:"PASS"});
   // A held repeat must not fall through to native creation.
   await page.evaluate(()=>{const a=window.app;a.canvas.deselectAllNodes();a.canvas.selectItems([a.graph.getNodeById(3)]);a.canvas.canvas.focus();});
   await page.keyboard.down("Control");await page.keyboard.down("g");await page.keyboard.down("g");await page.keyboard.up("g");await page.keyboard.up("Control");
   await page.waitForFunction(()=>Object.keys(window.Workspace2CanvasGroups.groups).length===2);
   assert.equal(await page.evaluate(()=>window.app.graph._groups.length),1);
   const B=await page.evaluate(A=>Object.keys(window.Workspace2CanvasGroups.groups).find(g=>g!==A),A);
   report.cases.push({nodes2,name:"held Ctrl+G repeat suppression",status:"PASS"});
   const frame=gid=>page.locator('[data-group-id="'+gid+'"]');
   const header=gid=>frame(gid).locator(".xzg-group-header");
   async function hit(gid){
    const p=await header(gid).evaluate(el=>{
     const r=el.getBoundingClientRect();
     const samples=[];
     for(let x=.08;x<.94;x+=.06)for(const y of [.5,.65,.8,.3]){
      const px=r.x+r.width*x,py=r.y+r.height*y,t=document.elementFromPoint(px,py);
      if(t&&el.contains(t)&&!t.closest("button,input,select,textarea,.xzg-resize-handle"))return {x:px,y:py};
      if(samples.length<8)samples.push(t?.className?.baseVal??String(t?.className??""));
     }return {error:true,rect:{x:r.x,y:r.y,w:r.width,h:r.height},samples};
    });
    assert.ok(p&&!p.error,"header must be a genuine pointer hit "+JSON.stringify(p));return p;
   }
   async function click(gid,modifier=null,button="left"){
    const p=await hit(gid);if(modifier)await page.keyboard.down(modifier);
    try{await page.mouse.click(p.x,p.y,{button});}finally{if(modifier)await page.keyboard.up(modifier);}
   }
   async function mode(gid,value,expectedNodes){
    await page.waitForFunction(({gid,value,expectedNodes})=>{
     const wk=window.Workspace2CanvasGroups,g=wk.groups[gid];return (g.executionMode??null)===value&&expectedNodes.every(([id,v])=>window.app.graph.getNodeById(id).mode===v);
    },{gid,value,expectedNodes},{timeout:5000});
   }
   await page.evaluate(()=>{window.app.graph.getNodeById(2).mode=2;});
   await click(A);await mode(A,"bypass",[[1,4],[2,4]]);
   await click(A);await mode(A,null,[[1,0],[2,2]]);
   await click(A,"Control");await mode(A,"mute",[[1,2],[2,2]]);
   await click(A,"Control");await mode(A,null,[[1,0],[2,2]]);
   await click(A,"Alt");await mode(A,null,[[1,0],[2,2]]);
   report.cases.push({nodes2,name:"plain bypass, Ctrl mute, Alt off; restore independent node mode",status:"PASS"});
   await page.evaluate(()=>{window.Workspace2CanvasGroups.clearGroupSelection();window.app.canvas.deselectAllNodes();});
   const p=await hit(A);await page.mouse.dblclick(p.x,p.y,{delay:35});
   await page.waitForFunction(()=>Object.keys(window.app.canvas.selected_nodes||{}).sort().join(",")==="1,2");
   // Wait past the deliberate single/double decision window, not a UI-load sleep.
   await wait(380);await mode(A,null,[[1,0],[2,2]]);
   report.cases.push({nodes2,name:"double-click selects contents, no delayed mode toggle",status:"PASS"});
   await page.evaluate(()=>{const wk=window.Workspace2CanvasGroups;wk.clearGroupSelection();window.app.canvas.deselectAllNodes();});
   await click(A,"Shift");await click(B,"Shift");
   assert.deepEqual(await page.evaluate(()=>[...window.Workspace2CanvasGroups.selectedGroupIds].sort()),[A,B].sort());
   const before=await page.evaluate(A=>({bounds:{...window.Workspace2CanvasGroups.groups[A].bounds},pos:[...window.app.graph.getNodeById(1).pos],scale:window.app.canvas.ds.scale}),A);
   const d=await hit(A);await page.mouse.move(d.x,d.y);await page.mouse.down();await page.mouse.move(d.x+48,d.y+30,{steps:8});await page.mouse.up();await wait(380);
   const after=await page.evaluate(A=>({bounds:{...window.Workspace2CanvasGroups.groups[A].bounds},pos:[...window.app.graph.getNodeById(1).pos],mode:window.Workspace2CanvasGroups.groups[A].executionMode??null,suspended:window.Workspace2CanvasGroups._suspendMembershipSync}),A);
   assert.ok(Math.abs(after.bounds.x-before.bounds.x-48/before.scale)<1);
   assert.ok(Math.abs(after.pos[0]-before.pos[0]-48/before.scale)<1);
   assert.equal(after.mode,null);assert.equal(after.suspended,false);
   report.cases.push({nodes2,name:"Shift multi-select and real drag; no mode toggle",status:"PASS"});
   // Right-click opens actual group modal; jump discards live style preview.
   const prev=await page.evaluate(A=>window.Workspace2CanvasGroups.groups[A].fontSize,A);
   await click(A,null,"right");
   const modal=page.locator(".xzg-settings-modal");await modal.waitFor({state:"visible"});
   await modal.locator(".xzg-set-fontsize").evaluate(el=>{el.value="34";el.dispatchEvent(new Event("input",{bubbles:true}));});
   await modal.locator(".xzg-open-shortcut-settings").click();
   await page.waitForFunction(()=>document.querySelector('[data-workspace2-settings-page="groups"]')?.classList.contains("is-active"));
   assert.equal(await modal.count(),0);assert.equal(await page.evaluate(A=>window.Workspace2CanvasGroups.groups[A].fontSize,A),prev);
   const settings=page.locator(".workspace2-settings-dialog");
   const selector=key=>settings.locator('[data-workspace2-group-pointer-gesture="'+key+'"] select');
   assert.equal(await selector("none").inputValue(),"group.toggleIgnore");
   assert.equal(await selector("control").inputValue(),"group.toggleDisable");
   assert.equal(await selector("alt").inputValue(),"group.disabled");
   await selector("none").selectOption("group.disabled");await selector("control").selectOption("group.toggleIgnore");await selector("alt").selectOption("group.toggleDisable");
   await page.keyboard.press("Escape");await settings.waitFor({state:"detached"});
   await click(A);await wait(380);await mode(A,null,[[1,0],[2,2]]);
   await click(A,"Control");await mode(A,"bypass",[[1,4],[2,4]]);
   await click(A,"Alt");await mode(A,"mute",[[1,2],[2,2]]);
   await click(A,"Alt");await mode(A,null,[[1,0],[2,2]]);
   report.cases.push({nodes2,name:"right-click settings jump rollback; actual configurable gesture changes",status:"PASS"});
   await click(A,null,"right");await modal.locator(".xzg-open-shortcut-settings").click();
   const reset=settings.getByRole("button",{name:/恢复编组默认设置|Restore group defaults/});
   await reset.scrollIntoViewIfNeeded();
   const layout=await reset.evaluate(el=>{const rows=[];for(let p=el;p&&p!==document.body;p=p.parentElement){const r=p.getBoundingClientRect(),s=getComputedStyle(p);rows.push({cls:p.className,rect:[r.x,r.y,r.width,r.height],client:p.clientHeight,scroll:p.scrollHeight,scrollTop:p.scrollTop,overflow:s.overflow,display:s.display,z:s.zIndex});}return rows;});
   console.log("reset layout "+JSON.stringify(layout));
   await reset.click({timeout:5000});assert.equal(await selector("none").inputValue(),"group.toggleIgnore");assert.equal(await selector("control").inputValue(),"group.toggleDisable");assert.equal(await selector("alt").inputValue(),"group.disabled");
   await page.keyboard.press("Escape");
   report.cases.push({nodes2,name:"restore group defaults",status:"PASS"});
   // Probe actual overlapping snapshots before deciding the mode owner fix.
   const overlap=await page.evaluate(async A=>{
     const a=window.app,wk=window.Workspace2CanvasGroups;
     wk.clearGroupSelection();a.canvas.deselectAllNodes();a.canvas.selectItems([a.graph.getNodeById(1)]);
     const prev=new Set(Object.keys(wk.groups));await wk.createGroupFromSelection();
     const C=Object.keys(wk.groups).find(k=>!prev.has(k));
     wk._syncMembershipIndex(true);
     wk.toggleGroupExecutionMode(A,"bypass");wk.toggleGroupExecutionMode(C,"mute");
     wk.toggleGroupExecutionMode(A,"bypass");const afterA=a.graph.getNodeById(1).mode;
     wk.toggleGroupExecutionMode(C,"mute");const final=a.graph.getNodeById(1).mode;
     return {afterA,final};
   },A);
   assert.deepEqual(overlap,{afterA:2,final:0});
   report.cases.push({nodes2,name:"overlapping mode ownership regression",status:"PASS",...overlap});
   console.log(JSON.stringify(report.cases.filter(x=>x.nodes2===nodes2)));
  }finally{
   if(original!==undefined)try{await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[key,original]);}catch{}
   await context.close();
  }
 }
 assert.deepEqual(report.pageErrors,[]);report.status=report.cases.some(x=>x.status!=="PASS")?"MODE_CONFLICT_REPRODUCED":"PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"g1-g2-gesture-results.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
