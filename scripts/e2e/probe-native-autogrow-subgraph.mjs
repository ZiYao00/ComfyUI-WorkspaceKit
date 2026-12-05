// Native-only diagnostic: no WK frontend module is loaded. Do not run on main.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import { basename,dirname,join } from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const report={blockedWKModules:[],pageErrors:[],stages:[]};
const prompt={
 "1":{class_type:"PrimitiveInt",inputs:{value:15}},
 "2":{class_type:"ComfyMathExpression",inputs:{expression:"a*3","values.a":["1",0]}},
 "3":{class_type:"PreviewAny",inputs:{source:["2",1]}}
};
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:1600,height:1000}});
 const page=await context.newPage();
 let stage="startup";
 page.on("pageerror",e=>report.pageErrors.push({stage,stack:e.stack||e.message}));
 await page.route(/\/extensions\/ComfyUI-WorkspaceKit\/.*\.js(?:\?|$)/i,async route=>{
   report.blockedWKModules.push(new URL(route.request().url()).pathname);
   await route.fulfill({contentType:"application/javascript",body:"export {};"});
 });
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.app?.extensionManager?.command?.commands?.length,null,{timeout:60000});
 assert.ok(report.blockedWKModules.length>0);
 assert.equal(await page.evaluate(()=>Boolean(window.Workspace2CanvasGroups)),false);
 stage="native-load-math";
 await page.evaluate(async prompt=>window.app.loadApiJson(prompt,"Native autogrow probe"),prompt);
 await page.waitForTimeout(500);
 stage="native-reload-math";
 await page.evaluate(async prompt=>window.app.loadApiJson(prompt,"Native autogrow probe reload"),prompt);
 await page.waitForTimeout(500);
 stage="native-convert-subgraph";
 const data=await page.evaluate(async()=>{
   const app=window.app;
   const graph=app.graph;
   const {node}=graph.convertToSubgraph(new Set(graph._nodes));
   const flat=await app.graphToPrompt();
   return {id:node.id,virtual:node.isVirtualNode,keys:Object.keys(flat.output)};
 });
 report.stages.push(data);
 await page.waitForTimeout(500);
 report.status="DIAGNOSTIC_COMPLETE";
}catch(e){report.status="FAIL";report.error=e.stack;process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"p1-native-autogrow-diagnostic.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify({status:report.status,blockedWKModules:report.blockedWKModules.length,stages:report.stages,pageErrors:report.pageErrors,error:report.error}));}
