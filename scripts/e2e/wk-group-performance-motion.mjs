// G5: actual pointer drag in large graphs. Independent, no claim of a paired motion baseline.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {readFile,writeFile} from "node:fs/promises";
import {basename,dirname,join} from "node:path";
const base="http://127.0.0.1:8190";
const root=await(await fetch(base+"/workspace2/workflows")).json(),lab=dirname(dirname(dirname(root.root)));assert.equal(basename(lab),"groups-v2-p0-20261205");
const stats=await(await fetch(base+"/system_stats")).json();assert.ok(stats.devices.every(d=>d.type==="cpu"));
const source=JSON.parse(await readFile(join(lab,"numeric_workflow.json"),"utf8"));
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

const browser=await chromium.launch({headless:true}),report={status:"RUNNING",cases:[],errors:[],method:"Actual 24-step pointer drag, verified all node positions and memberships; inclusive instrumentation, not whole CPU."};
try{
 for(const [total,numGroups] of [[100,10],[500,30],[1000,60]]){
  const page=await browser.newPage({viewport:{width:1600,height:1000}});
  page.on("pageerror",e=>report.errors.push(e.message));
  try{
   await page.goto(base,{waitUntil:"domcontentloaded",timeout:45000});
   await page.waitForFunction(()=>window.app?.graph&&window.Workspace2CanvasGroups?.initialized);
   const graph=fixture(total,numGroups);
   await page.evaluate(async g=>{await window.app.loadGraphData(g,true,true,"G5 motion");const a=window.app;a.canvas.ds.scale=.6;a.canvas.ds.offset=[70,120];a.canvas.setDirty(true,true);},graph);
   await page.waitForFunction(total=>{const wk=window.Workspace2CanvasGroups;return !wk._needRestore&&Object.values(wk.groups).reduce((s,g)=>s+g.nodeIds.length,0)===total;},total);
   const id="g_perf_0";
   const read=()=>page.evaluate(id=>{const a=window.app,wk=window.Workspace2CanvasGroups;return {scale:a.canvas.ds.scale,bounds:{...wk.groups[id].bounds},members:Object.fromEntries(Object.entries(wk.groups).map(([k,g])=>[k,[...g.nodeIds].map(String).sort()])),positions:Object.fromEntries(a.graph._nodes.map(n=>[String(n.id),[...n.pos]]))};},id);
   const before=await read(),header=page.locator('[data-group-id="'+id+'"] .xzg-group-header');await header.waitFor({state:"visible"});
   const h=await header.boundingBox();const x=h.x+h.width*.32,y=h.y+h.height/2;await page.mouse.move(x,y);
   await page.waitForFunction(({x,y,id})=>{const el=document.elementFromPoint(x,y);return el?.closest('[data-group-id="'+id+'"] .xzg-group-header')&&!el.closest("button,input,.xzg-resize-handle");},{x,y,id});
   await page.evaluate(()=>{const wk=window.Workspace2CanvasGroups;let ms=0,calls=0,raf;const frames=[];let prior;const original=wk.updatePositions;wk.updatePositions=function(...args){const start=performance.now();try{return original.apply(this,args);}finally{calls++;ms+=performance.now()-start;}};function tick(t){if(prior!==undefined)frames.push(t-prior);prior=t;raf=requestAnimationFrame(tick);}raf=requestAnimationFrame(tick);window._g5EndMotion=()=>{cancelAnimationFrame(raf);wk.updatePositions=original;frames.sort((a,b)=>a-b);return {ms,calls,frames:frames.length,p95:frames[Math.floor(frames.length*.95)]??null};};});
   const dx=60,dy=36;
   await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:24});await page.mouse.up();
   await page.waitForFunction(({id,x})=>window.Workspace2CanvasGroups.groups[id].bounds.x>x+1,{id,x:before.bounds.x});
   const perf=await page.evaluate(()=>window._g5EndMotion());
   const after=await read();assert.deepEqual(after.members,before.members);
   const near=(a,b)=>Math.abs(a-b)<.9;
   assert.ok(near(after.bounds.x-before.bounds.x,dx/before.scale)&&near(after.bounds.y-before.bounds.y,dy/before.scale));
   const changed=new Set(before.members[id]);for(const [k,pos] of Object.entries(before.positions)){const p=after.positions[k];assert.ok(near(p[0]-pos[0],changed.has(k)?dx/before.scale:0)&&near(p[1]-pos[1],changed.has(k)?dy/before.scale:0),"bad movement "+k);}
   report.cases.push({total,numGroups,moved:changed.size,perf,status:"PASS"});console.log(JSON.stringify(report.cases.at(-1)));
  }finally{await page.close();}
 }
 assert.deepEqual(report.errors,[]);report.status="PASS";
}catch(e){report.status="FAIL";report.error=e.stack;console.error(e.stack);process.exitCode=1;}
finally{await browser.close();await writeFile(join(lab,"g5-performance-motion.json"),JSON.stringify(report,null,2),"utf8");console.log(JSON.stringify(report));}
