// Browser-session execution controller (G4: the former standalone UI was retired).
import { GroupExecutionScheduler, normalizeExecutionPlan } from "./group-scheduler.js?v=20261205_p3";
import { submitTrackedGroup, createNativeJobMonitor } from "./group-scheduler-native.js?v=20261205_p3";
import { createPlanSeedPolicy } from "./group-scheduler-seeds.js?v=20261205_p3";
const signature=items=>items.map(String).sort().join("|");
export function createGroupPlanController({app,api,manager,onChange=()=>{}}){
 const listeners=new Set();
 const emit=state=>{try{onChange(state);}catch(e){console.warn('[WK plan]',e);}for(const fn of listeners)try{fn(state);}catch(e){console.warn('[WK plan]',e);}};
 let scheduler=null,monitor=null,preparing=false,preflightStopped=false;
 const idle=()=>({status:"idle",done:0,total:0,jobs:[],current:null,error:null});
 let preflightState=idle();
 const context=()=>({graph:app.rootGraph??app.graph,workflow:app.extensionManager?.workflow?.activeWorkflow,groups:manager.groups});
 function current(scope,ownerGuard=()=>true){
   const live=context();
   return ownerGuard()&&app.graph===scope.graph&&live.graph===scope.graph&&live.workflow===scope.workflow&&live.groups===scope.groups;
 }
 const controller={
   get running(){return preparing||Boolean(scheduler?.running);},
   get state(){return preparing?preflightState:scheduler?.state??preflightState;},
   subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
   reset(){if(!controller.running){scheduler=null;preflightState=idle();emit(preflightState);}},
   async start(raw,{ownerGuard=()=>true}={}){
     if(controller.running)throw new Error("scheduler-busy");
     const plan=normalizeExecutionPlan(raw),scope=context();
     preparing=true;preflightStopped=false;scheduler=null;
     preflightState={...idle(),status:"starting",total:plan.total};emit(preflightState);
     try{
       if(!current(scope,ownerGuard)||!scope.workflow||!scope.graph)throw new Error("root-workflow-required");
       manager._syncMembershipIndex(true);
       const expected=new Map();
       for(const step of plan.steps){
         if(step.groupIds.some(id=>!manager.groups[id]))throw new Error("missing-group");
         const key=signature(step.groupIds);
         if(expected.has(key))continue;
         const ids=manager._getGroupExecutionTargets(step.groupIds,scope.graph).map(x=>x.executionId);
         if(!ids.length)throw new Error("empty-targets");
         expected.set(key,{ids:signature(ids),refs:new Map(step.groupIds.map(id=>[id,manager.groups[id]]))});
       }
       // Check job status capability without mutating a queue. Cancellation is
       // never redirected to global /interrupt on an older runtime.
       const stats=await api.getSystemStats?.();
       if(!stats?.system?.comfyui_version||typeof api.cancelJob!=="function")throw new Error("tracking-unavailable");
       const jobsRoute=await api.fetchApi("/jobs?limit=1",{cache:"no-store",signal:AbortSignal.timeout(5000)});
       if(!jobsRoute.ok)throw new Error("tracking-unavailable");
       if(preflightStopped){preflightState.status="stopped";return preflightState;}
       if(!current(scope,ownerGuard))throw new Error("workflow-or-target-changed");
       const guard=step=>{
         if(!current(scope,ownerGuard))return false;
         const snapshot=expected.get(signature(step.groupIds));
         if(!snapshot||step.groupIds.some(id=>manager.groups[id]!==snapshot.refs.get(id)))return false;
         manager._syncMembershipIndex(true);
         return signature(manager._getGroupExecutionTargets(step.groupIds,scope.graph).map(x=>x.executionId))===snapshot.ids;
       };
       const applySeeds=createPlanSeedPolicy(scope.graph);
       monitor=createNativeJobMonitor(api);
       scheduler=new GroupExecutionScheduler({
         guard,onChange:emit,wake:monitor.wake,
         wait:(...args)=>monitor.wait(...args),cancel:id=>monitor.cancel(id),
         submit:async(step,guardSubmit,onAccepted)=>{
           // Busy wait is safe only before submitting anything.
           const deadline=Date.now()+10000;
           while(app.processingQueue){
             if(!guardSubmit())throw new Error("workflow-or-target-changed");
             if(Date.now()>=deadline)throw new Error("busy");
             await new Promise(r=>setTimeout(r,80));
           }
           if(!guardSubmit())throw new Error("workflow-or-target-changed");
           const executionIds=manager._getGroupExecutionTargets(step.groupIds,scope.graph).map(x=>x.executionId);
           return submitTrackedGroup({app,api,executionIds,guard:guardSubmit,onAccepted,
             prepare:(prompt,ids)=>applySeeds(prompt,ids,step.seedPolicy)});
         },
       });
       preparing=false;
       // Run the validated immutable plan snapshot, not the caller's object.
       return await scheduler.run(plan);
     }catch(error){
       if(preflightStopped){preflightState.status="stopped";return preflightState;}
       preflightState.status="failed";preflightState.error=String(error.message??error);throw error;
     }finally{
       preparing=false;monitor?.close();monitor=null;emit(controller.state);
     }
   },
   stop(){
     if(preparing){preflightStopped=true;preflightState.status="stopping";emit(preflightState);return Promise.resolve();}
     return scheduler?.stop();
   },
 };
 return controller;
}
