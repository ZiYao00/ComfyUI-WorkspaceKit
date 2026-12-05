// Target frontend 1.59.6: the same queueNodeIds array reaches api.queuePrompt.
// Scope observation to its object identity, not queue order, values, or global
// execution events. Preserve all foreign submissions and native widget callbacks.
import { getGroupQueueAvailability } from "./group-execution.js?v=20261205_groups_p2_r1";
const active = new WeakSet();
const equalIds=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((id,i)=>String(id)===String(b[i]));
export async function submitTrackedGroup({app,api,executionIds,guard=()=>true,prepare=(_p)=>_p,onAccepted=()=>{}}){
 const ids=[...new Set(executionIds.map(String))], expected=[...ids];
 if(!ids.length)throw new Error("empty-targets");
 const availability=getGroupQueueAvailability(app);
 if(availability!=="available")throw new Error(availability);
 if(typeof api?.queuePrompt!=="function"||typeof api?.fetchApi!=="function"||active.has(api))throw new Error("tracking-unavailable");
 active.add(api);
 const original=api.queuePrompt;
 let accepted=null,ownedCalls=0,failure=null,originalCalled=false,armed=true;
 const wrapped=async function(...args){
   if(!armed||args[2]?.partialExecutionTargets!==ids)return original.apply(this,args);
   ownedCalls++;
   try{
     if(ownedCalls!==1||!guard())throw new Error("workflow-or-target-changed");
     if(!equalIds(args[2].partialExecutionTargets,expected)||ids.some(id=>!Object.hasOwn(args[1]?.output??{},id)))throw new Error("invalid-execution-target");
     args[1]=prepare(args[1],ids);
     originalCalled=true;
     const response=await original.apply(this,args);
     if(typeof response?.prompt_id!=="string"||!response.prompt_id)throw new Error("prompt-id-missing");
     accepted=response.prompt_id;
     onAccepted(accepted);
     return response;
   }catch(error){failure=error;throw error;}
 };
 try{
   api.queuePrompt=wrapped;
   if(api.queuePrompt!==wrapped)throw new Error("tracking-unavailable");
   try{await app.queuePrompt(0,1,{queueNodeIds:ids});}catch(error){failure??=error;}
   if(accepted&&ownedCalls===1)return {promptId:accepted,executionIds:ids};
   if(failure&&!originalCalled)throw failure;
   const error=new Error("submission-unconfirmed");
   error.unconfirmed=true;
   throw error;
 }finally{
   // Do not overwrite another extension's replacement if it changed during
   // the request. Our wrapper becomes inert after the native call completes.
   armed=false;
   if(api.queuePrompt===wrapped)api.queuePrompt=original;
   active.delete(api);
 }
}
const TERMINAL=new Set(["completed","failed","cancelled"]);
const EVENTS=["execution_start","execution_success","execution_error","execution_interrupted","execution_cached","executing"];
export function createNativeJobMonitor(api,{pollMs=1000,unknownMs=20000}={}){
 let closed=false,signalWake=null,currentId=null;
 const wake=()=>{const fn=signalWake;signalWake=null;fn?.();};
 const listener=event=>{if(event.detail?.prompt_id===currentId)wake();};
 for(const type of EVENTS)api.addEventListener(type,listener);
 function nap(ms){
   return new Promise(resolve=>{
     const timer=setTimeout(done,ms);
     function done(){clearTimeout(timer);if(signalWake===done)signalWake=null;resolve();}
     signalWake=done;
   });
 }
 async function detail(id){
   const response=await api.fetchApi("/jobs/"+encodeURIComponent(id),{cache:"no-store",signal:AbortSignal.timeout(5000)});
   if(response.status===404)return null;
   if(!response.ok)throw new Error("job-status-http-"+response.status);
   const data=await response.json();
   if(data.id!==id)throw new Error("job-identity-mismatch");
   return data;
 }
 return {
   async wait(id,onStatus=()=>{},stopRequested=()=>false){
     currentId=id;let missingSince=null;
     try{
       while(!closed){
         if(stopRequested())return {id,status:"stopped"};
         let data=null;
         try{data=await detail(id);}catch{}
         if(stopRequested())return {id,status:"stopped"};
         if(data&&["pending","in_progress","completed","failed","cancelled"].includes(data.status)){
           missingSince=null;onStatus(data);
           if(TERMINAL.has(data.status))return data;
         }else{
           missingSince??=Date.now();
           if(Date.now()-missingSince>=unknownMs)throw new Error("job-status-unconfirmed");
         }
         await nap(pollMs);
       }
       throw new Error("monitor-closed");
     }finally{currentId=null;}
   },
   async cancel(id){
     const response=await api.fetchApi("/jobs/"+encodeURIComponent(id)+"/cancel",{method:"POST",signal:AbortSignal.timeout(5000)});
     if(!response.ok)throw new Error("cancel-http-"+response.status);
     const body=await response.json();
     if(typeof body.cancelled!=="boolean")throw new Error("cancel-unconfirmed");
     return body.cancelled;
   },
   wake,
   close(){closed=true;for(const type of EVENTS)api.removeEventListener(type,listener);wake();},
 };
}
