// CPU-only Groups V2 performance comparison. Never overwrite P0 evidence.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile,writeFile } from "node:fs/promises";
import { basename,dirname,join } from "node:path";
const label=process.argv[2]||"candidate";
assert.match(label,/^[a-z0-9-]+$/);
const base="http://127.0.0.1:8190";
const root=await (await fetch(base+"/workspace2/workflows")).json();
const lab=dirname(dirname(dirname(root.root)));
assert.equal(basename(lab),"groups-v2-p0-20261205");
assert.ok(lab.replaceAll("\\","/").includes("/_wk_validation/"));
const stats=await (await fetch(base+"/system_stats")).json();
assert.ok(stats.devices.every(d=>d.type==="cpu"));
const source=JSON.parse(await readFile(join(lab,"numeric_workflow.json"),"utf8"));
const report={label,status:"RUNNING",method:"headless Chromium 1600x1000; 2s per idle/hover; inclusive JS method elapsed time; DOM style mutation count",cases:[],pageErrors:[]};
function fixture(total,numGroups){
 const groups={},nodes=[];
 const groupTemplate=Object.values(source.extra.xzgGroups)[0];
 for(let g=0;g<numGroups;g++){
   const count=Math.floor(total/numGroups)+(g<total%numGroups?1:0);
   const columns=4,x=100+(g%5)*1500,y=100+Math.floor(g/5)*1100;
   const id="g_perf_"+g,nodeIds=[];
   for(let i=0;i<count;i++){
     const node=structuredClone(source.nodes[0]);
     node.id=nodes.length+1;node.pos=[x+(i%columns)*320,y+Math.floor(i/columns)*145];
     node.order=nodes.length;node.outputs[0].links=null;delete node.properties._xzgGroup;
     node.widgets_values[0]=node.id;node.widgets_values_named.value=node.id;
     nodeIds.push(String(node.id));nodes.push(node);
   }
   groups[id]={...structuredClone(groupTemplate),id,title:"Perf "+(g+1),nodeIds,bounds:{x:x-20,y:y-85,w:1270,h:Math.ceil(count/columns)*145+60}};
 }
 return {last_node_id:total,last_link_id:0,nodes,links:[],groups:[],config:{},extra:{xzgGroups:groups,ds:{scale:.6,offset:[0,0]}},version:.4};
}
async function measure(page,phase){
 return page.evaluate(async phase=>{
   const wk=window.Workspace2CanvasGroups;
   const names=["updatePositions","syncNodeMembership","_getGroupOutputNodes","updateGroupStyle","nodeVisualBounds","_syncHitRegionPassThrough","_syncMembershipIndex"];
   const metrics=Object.fromEntries(names.map(n=>[n,{calls:0,ms:0}]));
   const orig=Object.fromEntries(names.filter(n=>typeof wk[n]==="function").map(n=>[n,wk[n]]));
   for(const n of Object.keys(orig))wk[n]=function(...args){const s=performance.now();try{return orig[n].apply(this,args);}finally{metrics[n].calls++;metrics[n].ms+=performance.now()-s;}};
   let mutations=0;
   const observer=new MutationObserver(list=>{mutations+=list.length;});
   observer.observe(wk.overlay,{attributes:true,subtree:true,attributeFilter:["style"]});
   const frames=[];let previous,raf;
   const tick=t=>{if(previous!==undefined)frames.push(t-previous);previous=t;raf=requestAnimationFrame(tick);};
   const start=performance.now();raf=requestAnimationFrame(tick);
   try{await new Promise(r=>setTimeout(r,2000));}
   finally{cancelAnimationFrame(raf);mutations+=observer.takeRecords().length;observer.disconnect();for(const n of Object.keys(orig))wk[n]=orig[n];}
   const sorted=frames.slice().sort((a,b)=>a-b),groups=Object.values(wk.groups);
   return {phase,elapsed_ms:Math.round(performance.now()-start),nodes:window.app.graph._nodes.length,groups:groups.length,member_count:groups.reduce((s,g)=>s+g.nodeIds.length,0),frame_count:frames.length,frame_p95_ms:sorted[Math.floor(sorted.length*.95)]??null,style_mutations:mutations,methods:metrics};
 },phase);
}
let browser;
try{
 browser=await chromium.launch({headless:true});
 for(const [total,numGroups] of [[100,10],[500,30],[1000,60]]){
   const context=await browser.newContext({viewport:{width:1600,height:1000}});
   const page=await context.newPage();
   page.on("pageerror",e=>report.pageErrors.push(e.stack||e.message));
   try{
     await page.goto(base,{waitUntil:"domcontentloaded",timeout:45000});
     await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized,null,{timeout:45000});
     await page.evaluate(async ({graph,name})=>{await window.app.loadGraphData(graph,true,true,name);},{graph:fixture(total,numGroups),name:"WK-P2-"+label+"-"+total});
     await page.waitForFunction(({total,numGroups})=>window.app.graph._nodes.length===total&&Object.keys(window.Workspace2CanvasGroups.groups).length===numGroups,{total,numGroups},{timeout:20000});
     await page.waitForFunction(()=>Object.values(window.Workspace2CanvasGroups.groups).reduce((s,g)=>s+g.nodeIds.length,0)===window.app.graph._nodes.length,null,{timeout:10000});
     // Settle initial load/restore, then use the identical observation window.
     await page.waitForTimeout(500);
     for(const phase of ["idle","hover"]){
       if(phase==="hover"){
         // The full frame is the hover target, not the toolbar-covered header.
         const frame=page.locator('[data-group-id="g_perf_0"]');
         const box=await frame.boundingBox();
         assert.ok(box&&box.height>100);
         await page.mouse.move(box.x+Math.min(80,box.width/2),box.y+Math.min(150,box.height/2));
         await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-group-id="g_perf_0"] .xzg-group-queue-btn')).visibility==="visible",null,{timeout:10000});
       }
       const r=await measure(page,phase);
       assert.equal(r.nodes,total);assert.equal(r.groups,numGroups);assert.equal(r.member_count,total);
       report.cases.push(r);
       console.log(JSON.stringify(r));
     }
   }finally{await context.close();}
 }
 assert.deepEqual(report.pageErrors,[]);
 report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{if(browser)await browser.close();await writeFile(join(lab,"p2-performance-"+label+".json"),JSON.stringify(report,null,2),"utf8");}
