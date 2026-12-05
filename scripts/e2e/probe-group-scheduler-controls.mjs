// Probe native controls on the same target frontend; no models.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const BASE="http://127.0.0.1:8190";
const root=await (await fetch(BASE+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
const browser=await chromium.launch({headless:true});
const report={status:"RUNNING",cases:[]};
try{
 const page=await browser.newPage();
 await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:45000});
 await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized);
 report.result=await page.evaluate(async()=>{
  const {api}=await import("/scripts/api.js");
  const app=window.app;
  await app.loadApiJson({"1":{class_type:"PrimitiveInt",inputs:{value:71}},"2":{class_type:"PreviewAny",inputs:{source:["1",0]}}},"WK P3 seed probe");
  const n=app.graph.getNodeById(1),value=n.widgets.find(w=>w.name==="value"),control=n.widgets.find(w=>w.name==="control_after_generate");
  const old=api.queuePrompt,rows=[];
  api.queuePrompt=async function(...args){
    const p=args[1],node=p.workflow.nodes.find(n=>String(n.id)==="1");
    rows.push({mode:control.value,seed:p.output["1"].inputs.value,snapshot:node.widgets_values,named:node.widgets_values_named,targets:args[2]?.partialExecutionTargets});
    return old.apply(this,args);
  };
  try{
   for(const mode of ["fixed","increment","randomize"]){
     control.value=mode;value.value=71;
     for(let i=0;i<2;i++){
       await app.queuePrompt(0,1,{queueNodeIds:["2"]});
       rows.at(-1).live=value.value;
     }
   }
  }finally{api.queuePrompt=old;}
  return {rows,widgetIndex:n.widgets.indexOf(value),setting:app.extensionManager.setting.get("Comfy.WidgetControlMode")};
 });
 assert.equal(report.result.rows.length,6);
 report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"p3-native-control.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
