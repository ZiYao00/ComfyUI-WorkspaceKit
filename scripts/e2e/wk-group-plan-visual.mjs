// G5 real theme and node-control visual geometry, isolated service only.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190",root=await(await fetch(BASE+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));assert.equal(basename(lab),"groups-v2-p0-20261205");
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1920,height:1080}});
const report={status:"RUNNING",cases:[],errors:[]};page.on("pageerror",e=>report.errors.push(e.message));let original,originalRenderer;
const paletteKey="Comfy.ColorPalette",rendererKey="Comfy.VueNodes.Enabled";
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?._groupPlanRuntime);
 original=await page.evaluate(k=>window.app.extensionManager.setting.get(k),paletteKey);
 originalRenderer=await page.evaluate(k=>window.app.extensionManager.setting.get(k),rendererKey);
 console.log("original palette",JSON.stringify(original));
 for(const renderer of [false,true]){
  await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[rendererKey,renderer]);await page.reload({waitUntil:"domcontentloaded",timeout:45000});await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?._groupPlanRuntime);
  const ids=await page.evaluate(async()=>{
   const a=window.app,wk=window.Workspace2CanvasGroups;await a.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:31}},"2":{class_type:"PreviewAny",inputs:{source:["1",0]}}},"G5 visual fixture");
   a.graph.getNodeById(1).pos=[140,300];a.graph.getNodeById(2).pos=[490,300];a.canvas.ds.scale=1;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);a.graph.change();
   let stable=0,last="";for(let i=0;i<90&&stable<3;i++){await new Promise(requestAnimationFrame);const cur=JSON.stringify(a.graph._nodes.map(n=>wk.nodeVisualBounds(n)));stable=cur===last?stable+1:0;last=cur;}
   a.canvas.deselectAllNodes();a.canvas.selectItems(a.graph._nodes.slice());await wk.createGroupFromSelection();const gid=Object.keys(wk.groups)[0];wk.groups[gid].title="G5 Long group name — 测试执行计划长编组名称";wk.syncGroupsToExtra();wk.rebuildAllEls();a.canvas.deselectAllNodes();wk.clearGroupSelection();
   const n=window.LiteGraph.createNode("WorkspaceKit/GroupExecutionPlan");n.pos=[850,220];a.graph.add(n);a.canvas.setDirty(true,true);return {gid,id:String(n.id)};
  });
  const panel=page.getByTestId("wk-group-plan-node");await panel.waitFor({state:"visible"});await panel.locator(".wk-plan-tools select").selectOption(ids.gid);await panel.getByTestId("wk-plan-add").click();await panel.getByTestId("wk-plan-add").click();
  for(const palette of ["dark","light"]){
   await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[paletteKey,palette]);await page.waitForFunction(([k,v])=>window.app.extensionManager.setting.get(k)===v,[paletteKey,palette]);
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const data=await panel.evaluate(p=>{const s=getComputedStyle(p),r=p.getBoundingClientRect(),buttons=[...p.querySelectorAll("button:not([hidden])")].map(b=>{const x=b.getBoundingClientRect();return {text:b.textContent,inside:x.left>=r.left-1&&x.right<=r.right+1&&x.top>=r.top-1&&x.bottom<=r.bottom+1};});return {bg:s.backgroundColor,fg:s.color,w:r.width,h:r.height,buttons,bodyBg:getComputedStyle(document.body).backgroundColor,rootClass:document.documentElement.className};});
   assert.ok(data.w>500&&data.h>320);assert.ok(data.buttons.every(b=>b.inside),JSON.stringify(data));assert.ok(!(await panel.getByTestId("wk-plan-start").isDisabled()));
   await page.screenshot({path:join(lab,"g5-plan-"+(renderer?"nodes2":"legacy")+"-"+palette+".png")});
   report.cases.push({renderer,palette,...data,status:"PASS"});console.log(JSON.stringify({renderer,palette,bg:data.bg,fg:data.fg,w:data.w,h:data.h,rootClass:data.rootClass}));
  }
 }
 assert.deepEqual(report.errors,[]);assert.notEqual(report.cases[0].bg,report.cases[1].bg,"native palette did not actually change plan background");report.status="PASS";
}catch(e){report.error=e.stack;report.status="FAIL";console.error(e.stack);process.exitCode=1;}
finally{try{if(original!==undefined)await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[paletteKey,original]);if(originalRenderer!==undefined)await page.evaluate(([k,v])=>window.app.extensionManager.setting.set(k,v),[rendererKey,originalRenderer]);}catch{}await browser.close();await writeFile(join(lab,"g5-plan-visual.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify({status:report.status,error:report.error,cases:report.cases.length,errors:report.errors}));}
