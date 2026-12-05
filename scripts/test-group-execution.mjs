import assert from "node:assert/strict";
import {
  resolveGroupExecutionTargets,
  resolveGroupQueueSelection,
  getGroupQueueAvailability,
  submitGroupExecutionTargets,
} from "../entry/canvas-groups/group-execution.js";

const makeNode=(id,{output=false,mode=0,children,virtual=false}={})=>({
  id,mode,isVirtualNode:virtual || children != null, // native SubgraphNode is virtual
  constructor:{nodeData:{output_node:output}},
  isSubgraphNode:()=>children!=null,
  ...(children ? {subgraph:{nodes:children}} : {}),
});
const shared=[makeNode(20,{output:true}),makeNode(21,{output:true,mode:2}),
  makeNode(22,{output:true,mode:4}),makeNode(23,{children:[makeNode(24,{output:true})]})];
const graph={nodes:[
  makeNode(1),makeNode(2,{output:true}),makeNode(3,{output:true,mode:2}),
  makeNode(4,{output:true,mode:4}),makeNode(5,{children:shared}),
  makeNode(6,{children:shared}),makeNode(7,{children:shared,mode:4}),
  makeNode(8,{output:true,virtual:true}),makeNode(9,{output:true}),
  makeNode(10,{output:true}),makeNode(11,{output:true}),
]};
const bounds=(x,y,w,h)=>({x,y,w,h});
const groups={
  A:{nodeIds:[1,"2",2,3,4,5,8,999],bounds:bounds(0,0,900,800)},
  child:{nodeIds:[6,7],bounds:bounds(100,100,300,300)},
  grand:{nodeIds:[10],bounds:bounds(150,150,100,100)},
  B:{nodeIds:[9],bounds:bounds(1000,0,500,500)},
  overlap:{nodeIds:[11],bounds:bounds(800,0,400,400)},
  empty:{nodeIds:[1,3,4,7,8],bounds:bounds(2000,0,200,200)},
};
const targets=(ids)=>resolveGroupExecutionTargets({groups,groupIds:ids,graph});
const ids=(xs)=>xs.map(x=>x.executionId).sort();
assert.deepEqual(ids(targets(["A"])),["10","2","5:20","5:23:24","6:20","6:23:24"]);
assert.deepEqual(ids(targets(["A","child","A","B"])),["10","2","5:20","5:23:24","6:20","6:23:24","9"]);
assert.deepEqual(ids(targets(["child"])),["10","6:20","6:23:24"]);
assert.deepEqual(ids(targets(["empty"])),[]);
assert.deepEqual(ids(targets(["B"])),["9"]);
assert.deepEqual(ids(targets(["missing"])),[]);
assert.deepEqual(resolveGroupQueueSelection("A",new Set(["A","B"])),["A","B"]);
assert.deepEqual(resolveGroupQueueSelection("C",new Set(["A","B"])),["C"]);
assert.deepEqual(resolveGroupQueueSelection("A",new Set(["A"])),["A"]);
assert.deepEqual(resolveGroupQueueSelection(null,new Set(["A"])),[]);
const calls=[];
const app={
  extensions:[],
  extensionManager:{command:{commands:[{id:"Comfy.QueueSelectedOutputNodes"}]}},
  queuePrompt:async(...args)=>{calls.push(args);return true;},
};
assert.equal(getGroupQueueAvailability(app),"available");
let result=await submitGroupExecutionTargets(app,targets(["A","B"]));
assert.equal(result.status,"submitted");
assert.equal(calls.length,1);
assert.equal(calls[0][0],0);assert.equal(calls[0][1],1);
assert.deepEqual(calls[0][2].queueNodeIds.sort(),ids(targets(["A","B"])));
assert.equal((await submitGroupExecutionTargets(app,targets(["empty"]))).status,"empty");
app.extensions=[{name:"GroupExecutor"}];
assert.equal((await submitGroupExecutionTargets(app,targets(["A"]))).status,"legacy-conflict");
assert.equal(calls.length,1,"legacy LG must never submit");
app.extensions=[];
app.processingQueue=true;
assert.equal((await submitGroupExecutionTargets(app,targets(["A"]))).status,"busy");
assert.equal(calls.length,1);
app.processingQueue=false;
app.extensionManager.command.commands=[];
assert.equal((await submitGroupExecutionTargets(app,targets(["A"]))).status,"unavailable");
assert.equal(calls.length,1);
app.extensionManager.command.commands=[{id:"Comfy.QueueSelectedOutputNodes"}];
app.queuePrompt=async(...args)=>{calls.push(args);return false;};
assert.equal((await submitGroupExecutionTargets(app,targets(["A"]))).status,"unconfirmed");
assert.equal(calls.length,2,"never retry an ambiguous submission");
console.log("WK native group execution contract PASS (nested/subgraph/union/modes/conflict/busy/empty/ambiguous response)");
