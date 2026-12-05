// Browser-session scheduler. No background resume or global queue control.
import { SEED_POLICIES } from "./group-scheduler-seeds.js?v=20261205_p3";
export function normalizeExecutionPlan(plan){
 if(!Array.isArray(plan?.steps)||!plan.steps.length||plan.steps.length>100)throw new Error("invalid-plan");
 const steps=plan.steps.filter(s=>s.enabled!==false).map(s=>{
   const groupIds=[...new Set((Array.isArray(s.groupIds)?s.groupIds:[]).map(String).filter(Boolean))];
   const repeat=Number(s.repeat??1),delayMs=Number(s.delayMs??0),seedPolicy=s.seedPolicy??"native";
   if(!groupIds.length||!Number.isInteger(repeat)||repeat<1||repeat>100||!Number.isInteger(delayMs)||delayMs<0||delayMs>3600000||!SEED_POLICIES.includes(seedPolicy))throw new Error("invalid-step");
   return {groupIds,repeat,delayMs,seedPolicy,label:String(s.label??"")};
 });
 const loops=Number(plan.loops??1);
 if(!steps.length||!Number.isInteger(loops)||loops<1||loops>100)throw new Error("invalid-loops");
 const total=steps.reduce((s,x)=>s+x.repeat,0)*loops;
 if(total>1000)throw new Error("plan-too-large");
 return {steps,loops,total};
}
export class GroupExecutionScheduler {
 constructor({submit,wait,cancel,guard=()=>true,onChange=()=>{},wake=()=>{}}){
   Object.assign(this,{submit,wait,cancel,guard,onChange,wake});
   this.state={status:"idle",done:0,total:0,jobs:[],current:null,error:null};
   this.running=false;this.stopRequested=false;this.cancelPromise=null;this.delayWake=null;
 }
 update(patch){Object.assign(this.state,patch);try{this.onChange(this.state);}catch(error){console.warn("[WK scheduler] UI update",error);}}
 async stop(){
   if(!this.running)return;
   this.stopRequested=true;this.update({status:"stopping"});
   this.delayWake?.();this.wake();
   if(this.state.current?.promptId)await this.cancelCurrent();
 }
 async cancelCurrent(){
   if(this.cancelPromise)return this.cancelPromise;
   const id=this.state.current?.promptId;
   if(!id)return;
   this.cancelPromise=(async()=>{
     try{const accepted=await this.cancel(id);this.update({cancelResult:{id,accepted}});}
     catch(error){this.update({cancelResult:{id,accepted:null,error:String(error.message??error)}});}
   })();
   return this.cancelPromise;
 }
 async delay(ms){
   if(!ms||this.stopRequested)return;
   this.update({status:"delay"});
   await new Promise(resolve=>{
     const timer=setTimeout(done,ms);
     const self=this;
     function done(){clearTimeout(timer);self.delayWake=null;resolve();}
     this.delayWake=done;
   });
 }
 async run(raw){
   if(this.running)throw new Error("scheduler-busy");
   const plan=normalizeExecutionPlan(raw);
   this.running=true;this.stopRequested=false;this.cancelPromise=null;
   this.update({status:"starting",done:0,total:plan.total,jobs:[],current:null,error:null,cancelResult:null});
   try{
     for(let loop=0;loop<plan.loops;loop++)for(let stepIndex=0;stepIndex<plan.steps.length;stepIndex++){
       const step=plan.steps[stepIndex];
       for(let repeat=0;repeat<step.repeat;repeat++){
         if(this.stopRequested)break;
         if(!this.guard(step))throw new Error("workflow-or-target-changed");
         this.cancelPromise=null;
         const current={loop:loop+1,step:stepIndex+1,repeat:repeat+1,label:step.label,promptId:null,status:"submitting",submittedAt:Date.now()};
         this.update({status:"submitting",current});
         const result=await this.submit(step,()=>!this.stopRequested&&this.guard(step),id=>{
           current.promptId=id;
           if(this.stopRequested)void this.cancelCurrent();
         });
         current.promptId=result.promptId;
         if(this.stopRequested){await this.cancelCurrent();break;}
         current.status="pending";this.update({status:"waiting"});
         const terminal=await this.wait(current.promptId,job=>{
           current.status=job.status;this.update({status:job.status==="in_progress"?"running":"waiting"});
         },()=>this.stopRequested);
         if(this.stopRequested){await this.cancelCurrent();break;}
         current.status=terminal.status;current.finishedAt=Date.now();
         const jobs=[...this.state.jobs,{...current}];
         this.update({jobs,current:null,done:this.state.done+(terminal.status==="completed"?1:0)});
         if(terminal.status!=="completed")throw new Error("job-"+terminal.status);
         if(this.state.done<plan.total)await this.delay(step.delayMs);
       }
       if(this.stopRequested)break;
     }
     if(this.stopRequested){
       if(this.state.current?.promptId)await this.cancelCurrent();
       this.update({status:"stopped"});
     }else this.update({status:"completed"});
   }catch(error){
     if(this.stopRequested&&!error.unconfirmed){if(this.state.current?.promptId)await this.cancelCurrent();this.update({status:"stopped"});}
     else this.update({status:error.unconfirmed||String(error.message).includes("unconfirmed")?"unconfirmed":"failed",error:String(error.message??error)});
   }finally{this.running=false;this.delayWake=null;this.update({});}
   return this.state;
 }
}
