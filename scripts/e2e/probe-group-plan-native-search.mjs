import assert from "node:assert/strict";
import {chromium} from "playwright";
const BASE="http://127.0.0.1:8190";
assert.match((await(await fetch(BASE+"/workspace2/workflows")).json()).root,/groups-v2-p0-20261205/);
const browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1600,height:1000}});
try{
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized);
 await page.evaluate(async()=>{await window.app.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:5}}},"G4 node search");const a=window.app;a.graph.getNodeById(1).pos=[80,220];a.canvas.ds.scale=1;a.canvas.ds.offset=[0,0];a.canvas.setDirty(true,true);});
 await page.mouse.dblclick(820,300);
 const inputs=await page.evaluate(()=>[...document.querySelectorAll('input')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height).map(e=>({id:e.id,cls:e.className,placeholder:e.placeholder,role:e.getAttribute("role"),aria:e.getAttribute("aria-label")})));
 console.log("inputs "+JSON.stringify(inputs));
 const active=await page.evaluate(()=>({tag:document.activeElement?.tagName,outer:document.activeElement?.outerHTML?.slice(0,1500)}));console.log("active "+JSON.stringify(active));
 await page.keyboard.type("WK Group Execution Plan");
 await page.waitForFunction(()=>document.body.innerText.includes("WK Group Execution Plan"),null,{timeout:6000});
 const matches=await page.evaluate(()=>[...document.querySelectorAll("body *")].filter(e=>e.childElementCount===0&&e.textContent.trim()==="WK Group Execution Plan").map(e=>e.parentElement.outerHTML.slice(0,1800)));
 console.log("matches "+JSON.stringify(matches.slice(0,8)));
 await page.keyboard.press("Enter");
 await page.waitForFunction(()=>window.app.graph._nodes.some(n=>n.type==="WorkspaceKit/GroupExecutionPlan"),null,{timeout:6000});
 console.log("native search creates plan node PASS");
}finally{await browser.close();}
