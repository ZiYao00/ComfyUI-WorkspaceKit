// Modeless, browser-session plan editor; native canvas remains usable.
import { GroupExecutionScheduler, normalizeExecutionPlan } from "./group-scheduler.js?v=20261205_p3";
import { submitTrackedGroup, createNativeJobMonitor } from "./group-scheduler-native.js?v=20261205_p3";
import { createPlanSeedPolicy } from "./group-scheduler-seeds.js?v=20261205_p3";
const signature=items=>items.map(String).sort().join("|");
export function createGroupPlanController({app,api,manager,onChange=()=>{}}){
 let scheduler=null,monitor=null,preparing=false,preflightStopped=false;
 const idle=()=>({status:"idle",done:0,total:0,jobs:[],current:null,error:null});
 let preflightState=idle();
 const context=()=>({graph:app.rootGraph??app.graph,workflow:app.extensionManager?.workflow?.activeWorkflow,groups:manager.groups});
 function current(scope){
   const live=context();
   return app.graph===scope.graph&&live.graph===scope.graph&&live.workflow===scope.workflow&&live.groups===scope.groups;
 }
 const controller={
   get running(){return preparing||Boolean(scheduler?.running);},
   get state(){return preparing?preflightState:scheduler?.state??preflightState;},
   reset(){if(!controller.running){scheduler=null;preflightState=idle();onChange(preflightState);}},
   async start(raw){
     if(controller.running)throw new Error("scheduler-busy");
     const plan=normalizeExecutionPlan(raw),scope=context();
     preparing=true;preflightStopped=false;scheduler=null;
     preflightState={...idle(),status:"starting",total:plan.total};onChange(preflightState);
     try{
       if(!current(scope)||!scope.workflow||!scope.graph)throw new Error("root-workflow-required");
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
       if(!current(scope))throw new Error("workflow-or-target-changed");
       const guard=step=>{
         if(!current(scope))return false;
         const snapshot=expected.get(signature(step.groupIds));
         if(!snapshot||step.groupIds.some(id=>manager.groups[id]!==snapshot.refs.get(id)))return false;
         manager._syncMembershipIndex(true);
         return signature(manager._getGroupExecutionTargets(step.groupIds,scope.graph).map(x=>x.executionId))===snapshot.ids;
       };
       const applySeeds=createPlanSeedPolicy(scope.graph);
       monitor=createNativeJobMonitor(api);
       scheduler=new GroupExecutionScheduler({
         guard,onChange,wake:monitor.wake,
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
       preparing=false;monitor?.close();monitor=null;onChange(controller.state);
     }
   },
   stop(){
     if(preparing){preflightStopped=true;preflightState.status="stopping";onChange(preflightState);return Promise.resolve();}
     return scheduler?.stop();
   },
 };
 return controller;
}
const STYLE=`
.wk-group-plan{position:fixed;right:22px;top:100px;z-index:10020;width:min(720px,calc(100vw - 44px));max-height:calc(100vh - 130px);overflow:auto;background:var(--comfy-menu-bg,#202126);color:var(--fg-color,#eee);border:1px solid var(--border-color,#555);border-radius:10px;box-shadow:0 8px 32px #0005;padding:16px;box-sizing:border-box;font:13px/1.45 system-ui,sans-serif;}
.wk-group-plan[hidden]{display:none!important}
.wk-group-plan h3{margin:0;font-size:16px}.wk-plan-head,.wk-plan-tools,.wk-plan-footer,.wk-plan-step,.wk-plan-status{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.wk-plan-head{justify-content:space-between}.wk-plan-tools,.wk-plan-footer,.wk-plan-status{margin:12px 0}.wk-group-plan button,.wk-group-plan select,.wk-group-plan input{font:inherit;box-sizing:border-box;color:inherit;background:var(--comfy-input-bg,transparent);border:1px solid var(--border-color,#777);border-radius:5px;min-height:30px;padding:4px 8px;}.wk-group-plan button{cursor:pointer}.wk-group-plan button:disabled,.wk-group-plan input:disabled,.wk-group-plan select:disabled{opacity:.5;cursor:default}.wk-plan-step{border-top:1px solid var(--border-color,#555);padding:9px 0}.wk-plan-step-title{flex:1;min-width:90px;overflow-wrap:anywhere}.wk-plan-step label{display:flex;align-items:center;gap:4px;font-size:12px}.wk-plan-step input[type=number],.wk-plan-footer input[type=number]{width:65px}.wk-plan-hint{font-size:12px;opacity:.8;margin:8px 0}.wk-plan-primary{background:#247b68!important;color:#fff!important;border-color:#247b68!important}.wk-plan-stop{background:#a13c36!important;color:#fff!important;border-color:#a13c36!important}.wk-plan-progress{width:100%;height:8px;accent-color:#37a58a}.wk-plan-jobs{max-height:180px;overflow:auto;font-size:12px;line-height:1.6}.wk-plan-error{color:#f08080;white-space:pre-wrap;overflow-wrap:anywhere}.wk-plan-status strong{font-size:17px}
`;
function el(tag,attrs={},children=[]){
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)){
   if(key==="text")node.textContent=value;
   else if(key==="class")node.className=value;
   else if(key==="onClick")node.addEventListener("click",value);
   else if(key==="onChange")node.addEventListener("change",value);
   else if(key==="value")node.value=value;
   else if(key==="checked")node.checked=value;
   else node.setAttribute(key,String(value));
 }
 node.append(...children);return node;
}
export function createGroupExecutionPlanPanel({app,api,manager,t}){
 const tr=(key)=>t("groups.plan."+key);
 let panel=null,rows=null,summary=null,status=null,jobs=null,controls=null,startButton=null,stopButton=null,errorEl=null;
 let steps=[],loops=1,draftWorkflow=null,starting=false,localError="";
 let groupSelect=null;
 const controller=createGroupPlanController({app,api,manager,onChange:()=>renderStatus()});
 function currentWorkflow(){return app.extensionManager?.workflow?.activeWorkflow;}
 function busy(){return starting||controller.running;}
 function groupName(id){return manager.groups[id]?.title||id;}
 function makeStep(ids){return {groupIds:[...ids],repeat:1,delayMs:0,seedPolicy:"native",enabled:true};}
 function add(ids,union=false){
   if(busy())return;
   if(union&&ids.length)steps.push(makeStep(ids));
   else for(const id of ids)steps.push(makeStep([id]));
   renderRows();
 }
 function button(text,action,cls="",testid=""){
   const b=el("button",{type:"button",text,class:cls,onClick:action});if(testid)b.dataset.testid=testid;return b;
 }
 function number(value,min,max,change){
   return el("input",{type:"number",min,max,step:1,value,onChange:e=>change(Number(e.target.value))});
 }
 function renderRows(){
   if(!panel)return;
   const previous=groupSelect.value;
   groupSelect.replaceChildren(...Object.entries(manager.groups).map(([id,g])=>el("option",{value:id,text:g.title||id})));
   if(manager.groups[previous])groupSelect.value=previous;
   rows.replaceChildren();
   steps.forEach((step,index)=>{
     const enable=el("input",{type:"checkbox",checked:step.enabled,onChange:e=>{step.enabled=e.target.checked;renderStatus();}});
     enable.setAttribute("aria-label",tr("enabled"));
     const repeats=number(step.repeat,1,100,v=>{step.repeat=v;renderStatus();});
     const delay=number(step.delayMs/1000,0,3600,v=>{step.delayMs=Math.round(v*1000);renderStatus();});
     const policy=el("select",{onChange:e=>{step.seedPolicy=e.target.value;}},["native","fixed","increment","randomize"].map(p=>el("option",{value:p,text:tr(p)})));
     policy.value=step.seedPolicy;
     const reorder=delta=>{const to=index+delta;if(to<0||to>=steps.length||busy())return;[steps[index],steps[to]]=[steps[to],steps[index]];renderRows();};
     const row=el("div",{class:"wk-plan-step","data-step-index":index},[
       enable,el("strong",{class:"wk-plan-step-title",text:(index+1)+". "+step.groupIds.map(groupName).join(" + ")}),
       el("label",{text:tr("repeat")},[repeats]),el("label",{text:tr("interval")},[delay]),
       el("label",{text:tr("seed")},[policy]),
       button("↑",()=>reorder(-1)),button("↓",()=>reorder(1)),button(tr("remove"),()=>{if(!busy()){steps.splice(index,1);renderRows();}})
     ]);
     rows.append(row);
   });
   renderStatus();
 }
 function renderStatus(){
   if(!panel)return;
   const state=controller.state,locked=busy();
   for(const node of panel.querySelectorAll("[data-plan-edit],.wk-plan-step input,.wk-plan-step select,.wk-plan-step button"))node.disabled=locked;
   stopButton.disabled=!controller.running;
   let total=0;try{total=normalizeExecutionPlan({steps,loops}).total;}catch{}
   startButton.disabled=locked||!total;
   summary.textContent=tr("total")+": "+(locked?state.total:total);
   status.replaceChildren(el("strong",{text:tr(state.status)}),el("span",{text:state.done+" / "+state.total}),
     el("span",{text:state.current?(" #"+state.current.loop+" · "+state.current.step+" · "+state.current.repeat+" "+state.current.label+" "+(state.current.promptId??"").slice(0,8)):""}));
   const progress=panel.querySelector("progress");progress.max=Math.max(1,state.total);progress.value=state.done;
   jobs.replaceChildren(...state.jobs.slice(-20).map(j=>el("div",{text:j.loop+"."+j.step+"."+j.repeat+" · "+j.label+" · "+tr(j.status)+" · "+j.promptId.slice(0,8)})));
   const cancel=state.cancelResult;
   const error=localError||state.error||"";
   const errorKeys=new Set(["legacy-conflict","workflow-or-target-changed","root-workflow-required","missing-group","empty-targets","tracking-unavailable","busy","scheduler-busy","submission-unconfirmed","job-status-unconfirmed","job-failed","job-cancelled","no-supported-seed-control","seed-control-unsupported","explicit-seed-subgraph-unsupported","seed-snapshot-mapping-unsupported","seed-not-safe-integer","seed-range-unsupported","seed-range-changed","seed-node-changed"]);
   const readable=errorKeys.has(error)?tr("error."+error):error;
   errorEl.textContent=[readable,cancel?(tr("cancelResult")+": "+cancel.id.slice(0,8)+" · "+tr(cancel.accepted===true?"cancelAccepted":cancel.accepted===false?"cancelAlready":"cancelUnknown")):""].filter(Boolean).join("\n");
 }
 async function start(){
   if(busy())return;
   localError="";starting=true;renderStatus();
   try{
     await controller.start({loops,steps:steps.map(s=>({...s,groupIds:[...s.groupIds],label:s.groupIds.map(groupName).join(" + ")}))});
   }catch(e){localError=String(e.message??e);}
   finally{starting=false;renderStatus();}
 }
 function build(){
   if(!document.getElementById("wk-group-plan-styles"))document.head.append(el("style",{id:"wk-group-plan-styles",text:STYLE}));
   panel=el("section",{class:"wk-group-plan",role:"dialog","aria-label":tr("title"),"data-testid":"wk-group-plan"});
   const close=button("×",()=>{panel.hidden=true;});close.setAttribute("aria-label",tr("close"));
   groupSelect=el("select",{"aria-label":tr("choose"),"data-plan-edit":""});
   const addOne=button(tr("add"),()=>{if(groupSelect.value)add([groupSelect.value]);},"","wk-plan-add");
   const addSelected=button(tr("addSelected"),()=>add([...manager.selectedGroupIds].filter(id=>manager.groups[id])),"","wk-plan-add-selected");
   const addUnion=button(tr("addUnion"),()=>add([...manager.selectedGroupIds].filter(id=>manager.groups[id]),true),"","wk-plan-add-union");
   for(const b of [addOne,addSelected,addUnion])b.dataset.planEdit="";
   rows=el("div",{class:"wk-plan-rows"});
   const loopInput=number(loops,1,100,v=>{loops=v;renderStatus();});loopInput.dataset.planEdit="";loopInput.dataset.testid="wk-plan-loops";
   summary=el("span");status=el("div",{class:"wk-plan-status","aria-live":"polite"});
   startButton=button(tr("start"),start,"wk-plan-primary","wk-plan-start");stopButton=button(tr("stop"),()=>{void controller.stop();},"wk-plan-stop","wk-plan-stop");
   jobs=el("div",{class:"wk-plan-jobs"});errorEl=el("div",{class:"wk-plan-error","aria-live":"polite"});
   panel.append(
     el("div",{class:"wk-plan-head"},[el("h3",{text:tr("title")}),close]),
     el("div",{class:"wk-plan-hint",text:tr("hint")}),
     el("div",{class:"wk-plan-tools"},[groupSelect,addOne,addSelected,addUnion]),
     rows,
     el("div",{class:"wk-plan-footer"},[el("label",{text:tr("loops")},[loopInput]),summary,startButton,stopButton]),
     status,el("progress",{class:"wk-plan-progress",max:1,value:0}),jobs,errorEl
   );
   // Keep keyboard/pointer actions inside the panel from reaching graph shortcuts.
   for(const type of ["keydown","keyup","pointerdown","mousedown","wheel","contextmenu"])panel.addEventListener(type,e=>e.stopPropagation());
   document.body.append(panel);
 }
 return {controller,open(){
   if(!panel)build();
   const workflow=currentWorkflow();
   if(draftWorkflow!==workflow&&!busy()){
     draftWorkflow=workflow;steps=[...manager.selectedGroupIds].filter(id=>manager.groups[id]).map(id=>makeStep([id]));loops=1;localError="";
     panel.querySelector('[data-testid="wk-plan-loops"]').value=1;
     controller.reset();
   }
   panel.hidden=false;renderRows();
 }};
}
