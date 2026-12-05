import assert from "node:assert/strict";
import {GroupExecutionScheduler,normalizeExecutionPlan} from "../entry/canvas-groups/group-scheduler.js";
import {submitTrackedGroup,createNativeJobMonitor} from "../entry/canvas-groups/group-scheduler-native.js";
import {createPlanSeedPolicy,collectPromptDependencyIds} from "../entry/canvas-groups/group-scheduler-seeds.js";
const plan={steps:[{groupIds:["A"],repeat:2,delayMs:0},{groupIds:["B"],repeat:1},{groupIds:["skip"],enabled:false}],loops:2};
assert.equal(normalizeExecutionPlan(plan).total,6);
assert.throws(()=>normalizeExecutionPlan({steps:[{groupIds:["A"],repeat:101}]}));
assert.throws(()=>normalizeExecutionPlan({steps:[{groupIds:["A"],seedPolicy:"other"}]}));
assert.throws(()=>normalizeExecutionPlan({steps:[{groupIds:["A"],repeat:100}],loops:100}));
const sequence=[];let next=0,inflight=null;
const engine=new GroupExecutionScheduler({
 submit:async(step,guard,accepted)=>{assert.ok(guard());assert.equal(inflight,null);const id="id-"+(++next);inflight=id;sequence.push(step.groupIds[0]);accepted(id);return {promptId:id};},
 wait:async(id,onStatus)=>{assert.equal(id,inflight);onStatus({status:"in_progress"});inflight=null;return {id,status:"completed"};},
 cancel:async()=>{throw Error("unexpected cancel");}
});
assert.equal((await engine.run(plan)).status,"completed");
assert.deepEqual(sequence,["A","A","B","A","A","B"]);
assert.equal(engine.state.done,6);
assert.equal(new Set(engine.state.jobs.map(j=>j.promptId)).size,6);
const stress=await engine.run({steps:[{groupIds:["A"],repeat:100}]});
assert.equal(stress.done,100);assert.equal(new Set(stress.jobs.map(j=>j.promptId)).size,100);
let sent=0;
const fail=new GroupExecutionScheduler({submit:async()=>({promptId:"fail-"+(++sent)}),wait:async()=>({status:"failed"}),cancel:async()=>false});
assert.equal((await fail.run(plan)).status,"failed");assert.equal(sent,1);
let cancelIds=[],startWait;
const entered=new Promise(r=>startWait=r);
let release;
const stopEngine=new GroupExecutionScheduler({
 submit:async(s,g,accepted)=>{accepted("owned");return {promptId:"owned"};},
 wait:async(id,onStatus,stopRequested)=>{startWait();await new Promise(r=>release=r);assert.ok(stopRequested());return {status:"stopped"};},
 cancel:async id=>{cancelIds.push(id);return true;},wake:()=>release?.()
});
const run=stopEngine.run(plan);await entered;await stopEngine.stop();assert.equal((await run).status,"stopped");assert.deepEqual(cancelIds,["owned"]);
let enteredDelay;
const delaying=new Promise(r=>enteredDelay=r);
const delayEngine=new GroupExecutionScheduler({submit:async()=>({promptId:"finished"}),wait:async()=>({status:"completed"}),cancel:async()=>{throw Error("must not cancel finished");},onChange:s=>{if(s.status==="delay")enteredDelay();}});
const delayed=delayEngine.run({steps:[{groupIds:["A"],repeat:2,delayMs:30000}]});
await delaying;await delayEngine.stop();assert.equal((await delayed).status,"stopped");assert.equal(delayEngine.state.done,1);
let allowResponse,enteredSubmit;
const gate=new Promise(r=>allowResponse=r),submitting=new Promise(r=>enteredSubmit=r);
cancelIds=[];
const submitStop=new GroupExecutionScheduler({submit:async(s,g,accepted)=>{enteredSubmit();await gate;accepted("late-owned");return {promptId:"late-owned"};},wait:async()=>{throw Error("no waiting after stop");},cancel:async id=>{cancelIds.push(id);return true;}});
const pending=submitStop.run(plan);await submitting;await submitStop.stop();allowResponse();assert.equal((await pending).status,"stopped");assert.deepEqual(cancelIds,["late-owned"]);
const originalCalls=[];
const api={fetchApi(){},queuePrompt:async(n,p,o)=>{originalCalls.push(o.partialExecutionTargets);return {prompt_id:"id-"+originalCalls.length};}};
const orig=api.queuePrompt;
const app={extensions:[],extensionManager:{command:{commands:[{id:"Comfy.QueueSelectedOutputNodes"}]}},queuePrompt:async(n,b,{queueNodeIds})=>{
 const p={output:{"3":{}},workflow:{}};
 await api.queuePrompt(n,p,{partialExecutionTargets:[...queueNodeIds]});
 await api.queuePrompt(n,p,{partialExecutionTargets:queueNodeIds});
 return true;
}};
const owned=await submitTrackedGroup({app,api,executionIds:["3"]});
assert.equal(owned.promptId,"id-2");assert.equal(api.queuePrompt,orig);
assert.equal(originalCalls.length,2);assert.notEqual(originalCalls[0],originalCalls[1]);
app.queuePrompt=async(n,b,{queueNodeIds})=>{try{await api.queuePrompt(n,{output:{"3":{}}},{partialExecutionTargets:queueNodeIds});}catch{}};
await assert.rejects(submitTrackedGroup({app,api,executionIds:["3"],guard:()=>false}),/workflow-or-target-changed/);
assert.equal(originalCalls.length,2);assert.equal(api.queuePrompt,orig);
app.queuePrompt=async()=>true;
await assert.rejects(submitTrackedGroup({app,api,executionIds:["3"]}),e=>e.unconfirmed===true);
assert.equal(api.queuePrompt,orig);
const control={name:"control_after_generate"};
const node={widgets:[{name:"value",options:{min:0,max:100},linkedWidgets:[control]}]};
const graph={getNodeById:id=>id==="1"?node:null};
const p={output:{"1":{class_type:"PrimitiveInt",inputs:{value:71}},"2":{inputs:{source:["1",0]}},"3":{class_type:"PrimitiveInt",inputs:{value:9}}},workflow:{nodes:[{id:1,widgets_values:[71,"fixed"],widgets_values_named:{value:71,control_after_generate:"fixed"}}]}};
assert.deepEqual([...collectPromptDependencyIds(p.output,["2"])],["2","1"]);
const seed=createPlanSeedPolicy(graph,()=>.25);
assert.equal(seed(p,["2"],"native"),p);
const first=seed(p,["2"],"increment"),second=seed(p,["2"],"increment");
assert.equal(first.output["1"].inputs.value,71);assert.equal(second.output["1"].inputs.value,72);
assert.equal(second.workflow.nodes[0].widgets_values[0],72);assert.equal(second.workflow.nodes[0].widgets_values_named.value,72);
assert.equal(second.output["3"].inputs.value,9);assert.equal(p.output["1"].inputs.value,71);
assert.equal(seed(p,["2"],"fixed").output["1"].inputs.value,72);
assert.equal(seed(p,["2"],"randomize").output["1"].inputs.value,25);
assert.equal(seed(p,["2"],"randomize").output["1"].inputs.value,26);
assert.throws(()=>seed({...p,workflow:{nodes:[]}},["2"],"fixed"),/mapping/);
assert.throws(()=>seed(p,["3"],"fixed"),/unsupported/);
console.log("Group scheduler contract PASS (100 sequential jobs, ownership, failures, delay, stop races, scoped seed metadata)");
