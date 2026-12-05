// Workflow-owned virtual node, with one browser-session scheduler shared by
// every node. Native DOM widget lifecycle owns layout, zoom, and cleanup.
import { createGroupPlanController } from "./group-scheduler-panel.js?v=20261205_g4";
import { normalizeExecutionPlan } from "./group-scheduler.js?v=20261205_p3";
import { GROUP_PLAN_NODE_TYPE, GROUP_PLAN_PROPERTY, GROUP_PLAN_SCOPE_KEY,
  newGroupPlan, readGroupPlan, newPlanStep, groupPlanScope, planBindingStatus,
  bindGroupPlan } from "./group-plan-config.js?v=20261205_g4";

const STYLE=`
.wk-group-plan-node{box-sizing:border-box;width:100%;height:100%;min-height:0;display:flex;flex-direction:column;gap:7px;padding:8px;border:1px solid var(--border-color,#555);border-radius:8px;color:var(--fg-color,#eee);background:var(--comfy-menu-bg,#25262a);font:12px/1.4 system-ui,sans-serif;overflow:hidden}
.wk-group-plan-node *{box-sizing:border-box}
.wk-group-plan-node button,.wk-group-plan-node select,.wk-group-plan-node input{font:inherit;color:inherit;background:var(--comfy-input-bg,#333);border:1px solid var(--border-color,#666);border-radius:5px;padding:3px 6px;min-height:26px}
.wk-group-plan-node button{cursor:pointer;white-space:nowrap}.wk-group-plan-node button:disabled,.wk-group-plan-node input:disabled,.wk-group-plan-node select:disabled{opacity:.5;cursor:default}
.wk-group-plan-node .wk-plan-head,.wk-group-plan-node .wk-plan-tools,.wk-group-plan-node .wk-plan-footer,.wk-group-plan-node .wk-plan-status,.wk-group-plan-node .wk-plan-step{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.wk-group-plan-node .wk-plan-head{justify-content:space-between;font-size:13px}.wk-group-plan-node .wk-plan-tools select{flex:1;min-width:85px;max-width:100%}
.wk-group-plan-node .wk-plan-rows{flex:1;min-height:60px;overflow:auto;border-top:1px solid var(--border-color,#555);border-bottom:1px solid var(--border-color,#555)}
.wk-group-plan-node .wk-plan-step{padding:6px 0;border-bottom:1px solid var(--border-color,#555)}
.wk-group-plan-node .wk-plan-step-title{flex:1;min-width:100px;overflow-wrap:anywhere}
.wk-group-plan-node .wk-plan-step label,.wk-group-plan-node .wk-plan-footer label{display:flex;align-items:center;gap:3px}
.wk-group-plan-node input[type=number]{width:54px}.wk-group-plan-node input[type=checkbox]{min-height:0;accent-color:#2d9d88}
.wk-group-plan-node .wk-plan-primary{background:#247b68;color:white;border-color:#247b68;font-weight:600}
.wk-group-plan-node .wk-plan-stop{background:#a13c36;color:white;border-color:#a13c36}
.wk-group-plan-node progress{height:7px;width:100%;accent-color:#37a58a}
.wk-group-plan-node .wk-plan-status strong{font-size:15px}.wk-group-plan-node .wk-plan-hint{opacity:.82;font-size:11px;overflow-wrap:anywhere}
.wk-group-plan-node .wk-plan-error{color:#d5766b;max-height:52px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.wk-group-plan-node .wk-plan-jobs{max-height:45px;overflow:auto;font-size:11px;line-height:1.4;opacity:.9}
.wk-group-plan-node [hidden]{display:none!important}
`;

const idle=()=>({status:"idle",done:0,total:0,jobs:[],current:null,error:null});
function el(tag,attrs={},children=[]){
 const node=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs)){
   if(k==="text")node.textContent=v;
   else if(k==="class")node.className=v;
   else if(k==="onClick")node.addEventListener("click",v);
   else if(k==="onChange")node.addEventListener("change",v);
   else if(k==="value")node.value=v;
   else if(k==="checked")node.checked=v;
   else node.setAttribute(k,String(v));
 }
 node.append(...children);return node;
}

export function createGroupPlanRuntime({app,api,manager}){
 const attached=new Set();
 const controller=createGroupPlanController({app,api,manager});
 const root=()=>app.rootGraph??app.graph;
 const live=node=>Boolean(node&&app.graph===root()&&node.graph===root()&&root()?._nodes?.includes(node));
 const runtime={
   controller,owner:null,
   live,
   attach(node){attached.add(node);queueMicrotask(()=>{if(attached.has(node))node._refreshPlan?.();});},
   detach(node){
     attached.delete(node);
     if(runtime.owner===node){if(controller.running)void controller.stop();else runtime.owner=null;}
   },
   refresh(){for(const node of attached)node._refreshPlan?.();},
   stateFor(node){return runtime.owner===node?controller.state:idle();},
   async start(node){
     if(controller.running)throw Error("scheduler-busy");
     if(!live(node)||node.mode!==0)throw Error("root-workflow-required");
     if(manager._needRestore)throw Error("root-workflow-required");
     const cfg=readGroupPlan(node.properties[GROUP_PLAN_PROPERTY]),graph=root();
     const binding=planBindingStatus(cfg,graph,manager.groups);
     if(binding.kind==="foreign")throw Error("foreign-plan-scope");
     if(binding.blockingMissing.length)throw Error("missing-group");
     const raw={loops:cfg.loops,steps:cfg.steps.map(s=>({...s,label:s.groupIds.map(id=>manager.groups[id]?.title??id).join(" + ")}))};
     normalizeExecutionPlan(raw);
     runtime.owner=node;
     const scope=cfg.scopeId;
     return controller.start(raw,{ownerGuard:()=>live(node)&&runtime.owner===node&&node.mode===0&&groupPlanScope(graph)===scope});
   },
   stop(node){if(runtime.owner===node)return controller.stop();},
 };
 controller.subscribe(()=>{if(runtime.owner&&!attached.has(runtime.owner)&&!controller.running)runtime.owner=null;for(const node of attached)node._updatePlanStatus?.();});
 return runtime;
}

export function registerGroupPlanNode({app,api,manager,t}){
 const LG=globalThis.LiteGraph,Base=LG?.LGraphNode??globalThis.LGraphNode;
 if(!LG||!Base||typeof Base.prototype.addDOMWidget!=="function")return false;
 const runtime=manager._groupPlanRuntime??=createGroupPlanRuntime({app,api,manager});
 if(LG.registered_node_types?.[GROUP_PLAN_NODE_TYPE])return true;
 if(!document.getElementById("wk-group-plan-node-styles"))document.head.append(el("style",{id:"wk-group-plan-node-styles",text:STYLE}));
 const tr=key=>{const full="groups.plan."+key;return t(full);};
 class GroupExecutionPlanNode extends Base{
   static title="WK Group Execution Plan";
   static category="WorkspaceKit";
   static description="Persistent group execution plan; frontend-only, no backend ports.";
   get isVirtualNode(){return true;}
   constructor(){
     super("WK Group Execution Plan");
     this.properties[GROUP_PLAN_PROPERTY]=newGroupPlan();
     this.serialize_widgets=false;
     this._planLocalError="";
     const node=this;
     const panel=el("section",{class:"wk-group-plan-node","data-testid":"wk-group-plan-node","aria-label":tr("title")});
     panel._wkPlanNode=node;
     const button=(key,fn,cls="",testid="")=>{const b=el("button",{type:"button",text:tr(key),class:cls,onClick:fn});if(testid)b.dataset.testid=testid;return b;};
     const number=(value,min,max,fn,step=1)=>el("input",{type:"number",value,min,max,step,onChange:e=>{
       if(!e.target.value||!e.target.checkValidity()){node._refreshPlan(true);return;}
       fn(Number(e.target.value));
     }});
     const groupSelect=el("select",{"aria-label":tr("choose"),"data-plan-edit":""});
     const add=button("add",()=>{if(groupSelect.value)append([groupSelect.value]);},"","wk-plan-add");
     const addSelected=button("addSelected",()=>append([...manager.selectedGroupIds],false),"","wk-plan-add-selected");
     const addUnion=button("addUnion",()=>append([...manager.selectedGroupIds],true),"","wk-plan-add-union");
     const rows=el("div",{class:"wk-plan-rows"});
     const loops=number(1,1,100,v=>edit(c=>{c.loops=v;}));loops.dataset.testid="wk-plan-loops";
     const summary=el("span"),status=el("div",{class:"wk-plan-status","aria-live":"polite"});
     const progress=el("progress",{max:1,value:0});
     const jobs=el("div",{class:"wk-plan-jobs"}),error=el("div",{class:"wk-plan-error","aria-live":"polite"});
     const reset=button("resetBinding",()=>{
       if(runtime.controller.running||!runtime.live(node))return;
       if(!window.confirm(tr("resetBindingConfirm")))return;
       commit(newGroupPlan());
     },"","wk-plan-reset-binding");
     const start=button("start",async()=>{
       node._planLocalError="";
       try{await runtime.start(node);}
       catch(e){node._planLocalError=String(e.message??e);}
       finally{node._updatePlanStatus();}
     },"wk-plan-primary","wk-plan-start");
     const stop=button("stop",()=>void runtime.stop(node),"wk-plan-stop","wk-plan-stop");
     for(const b of [add,addSelected,addUnion,loops])b.dataset.planEdit="";
     panel.append(
       el("div",{class:"wk-plan-head"},[el("strong",{text:tr("title")}),summary]),
       el("div",{class:"wk-plan-hint",text:tr("nodeHint")}),
       el("div",{class:"wk-plan-tools"},[groupSelect,add,addSelected,addUnion]),
       rows,
       el("div",{class:"wk-plan-footer"},[el("label",{text:tr("loops")},[loops]),start,stop,reset]),
       status,progress,jobs,error);
     const get=()=>readGroupPlan(node.properties[GROUP_PLAN_PROPERTY]);
     const groupTitle=id=>{
       const g=manager.groups[id];if(!g)return tr("missingReference")+" "+id;
       const title=g.title||id;
       return Object.values(manager.groups).filter(x=>(x.title||x.id)===title).length>1?title+" · "+id.slice(-6):title;
     };
     function commit(cfg){
       if(runtime.controller.running||!runtime.live(node))return;
       node._planLocalError="";
       if(cfg.steps.length){
         const graph=node.graph,{scope,config}=bindGroupPlan(cfg,graph,()=>crypto.randomUUID());
         cfg=readGroupPlan(config);
         ((graph.extra??={}).workspacekit??={})[GROUP_PLAN_SCOPE_KEY]=scope;
       }else cfg=readGroupPlan(cfg);
       node.properties[GROUP_PLAN_PROPERTY]=cfg;
       manager.commitGroupChange(node.graph);
       runtime.refresh();
     }
     function edit(fn){
       if(runtime.controller.running||!runtime.live(node))return;
       try{const cfg=get();if(planBindingStatus(cfg,node.graph,manager.groups).kind==="foreign")return;fn(cfg);commit(cfg);}
       catch(e){node._planLocalError=String(e.message??e);node._refreshPlan(true);}
     }
     function append(ids,union=false){
       const selected=[...new Set(ids.map(String))].filter(id=>Object.hasOwn(manager.groups,id));
       if(!selected.length)return;
       edit(c=>{const added=union?[newPlanStep(selected)]:selected.map(id=>newPlanStep([id]));if(c.steps.length+added.length>100)throw Error("plan-too-large");c.steps.push(...added);});
     }
     let lastKey=null;
     this._refreshPlan=(force=false)=>{
       const raw=node.properties[GROUP_PLAN_PROPERTY],active=runtime.live(node);
       const titles=active?Object.entries(manager.groups).map(([id,g])=>[id,g.title||id]):[];
       const key=JSON.stringify([raw,active,groupPlanScope(node.graph),titles,tr("title")]);
       if(!force&&key===lastKey){node._updatePlanStatus();return;}
       lastKey=key;
       const prev=groupSelect.value;
       groupSelect.replaceChildren(...titles.map(([id])=>el("option",{value:id,text:groupTitle(id)})));
       if(titles.some(([id])=>id===prev))groupSelect.value=prev;
       rows.replaceChildren();
       try{
         const cfg=get();loops.value=cfg.loops;
         cfg.steps.forEach((s,i)=>{
           const enable=el("input",{type:"checkbox",checked:s.enabled,"aria-label":tr("enabled"),onChange:e=>edit(c=>{c.steps[i].enabled=e.target.checked;})});
           const reps=number(s.repeat,1,100,v=>edit(c=>{c.steps[i].repeat=v;}));
           const delay=number(s.delayMs/1000,0,3600,v=>edit(c=>{c.steps[i].delayMs=Math.round(v*1000);}),.001);
           const policy=el("select",{onChange:e=>edit(c=>{c.steps[i].seedPolicy=e.target.value;})},["native","fixed","increment","randomize"].map(p=>el("option",{value:p,text:tr(p)})));policy.value=s.seedPolicy;
           const move=d=>edit(c=>{const j=i+d;if(j<0||j>=c.steps.length)return;[c.steps[i],c.steps[j]]=[c.steps[j],c.steps[i]];});
           const up=el("button",{type:"button",text:"↑","aria-label":tr("up"),onClick:()=>move(-1)});
           const down=el("button",{type:"button",text:"↓","aria-label":tr("down"),onClick:()=>move(1)});
           rows.append(el("div",{class:"wk-plan-step","data-step-index":i},[
             enable,el("strong",{class:"wk-plan-step-title",text:(i+1)+". "+s.groupIds.map(groupTitle).join(" + ")}),
             el("label",{text:tr("repeat")},[reps]),el("label",{text:tr("interval")},[delay]),
             el("label",{text:tr("seed")},[policy]),up,down,button("remove",()=>edit(c=>{c.steps.splice(i,1);})),
           ]));
         });
       }catch{rows.append(el("div",{class:"wk-plan-hint",text:tr("error.invalid-plan-config")}));}
       node._updatePlanStatus();
     };
     this._updatePlanStatus=()=>{
       const state=runtime.stateFor(node),busy=runtime.controller.running,active=runtime.live(node);
       let config,binding,validation="",total=0;
       try{
         config=get();binding=planBindingStatus(config,node.graph,manager.groups);
         if(binding.kind==="foreign")validation="foreign-plan-scope";
         else if(binding.blockingMissing.length)validation="missing-group";
         else if(config.steps.some(s=>s.enabled))try{total=normalizeExecutionPlan(config).total;}catch(e){validation=String(e.message??e);}
       }catch{validation="invalid-plan-config";}
       const foreign=validation==="foreign-plan-scope"||validation==="invalid-plan-config";
       const locked=busy||!active||foreign;
       for(const item of panel.querySelectorAll("[data-plan-edit],.wk-plan-step input,.wk-plan-step select,.wk-plan-step button"))item.disabled=locked;
       add.disabled=locked||!groupSelect.value;addSelected.disabled=addUnion.disabled=locked;
       start.disabled=locked||!total||!!validation||node.mode!==0||manager._needRestore;
       stop.disabled=!busy||runtime.owner!==node;
       reset.hidden=!foreign;reset.disabled=busy||!active;
       summary.textContent=tr("total")+": "+(busy&&runtime.owner===node?state.total:total);
       const otherBusy=busy&&runtime.owner!==node;
       status.replaceChildren(el("strong",{text:tr(otherBusy?"otherRunning":state.status)}),el("span",{text:state.done+" / "+state.total}),el("span",{text:state.current?(state.current.label+" · "+(state.current.promptId??"").slice(0,8)):""}));
       progress.max=Math.max(1,state.total);progress.value=state.done;
       jobs.replaceChildren(...state.jobs.slice(-8).map(j=>el("div",{text:j.loop+"."+j.step+"."+j.repeat+" · "+j.label+" · "+tr(j.status)+" · "+j.promptId.slice(0,8)})));
       const problem=node._planLocalError||validation||state.error||"";
       const key="groups.plan.error."+problem,translated=problem?t(key):"";
       const cancel=state.cancelResult;
       error.textContent=[translated===key?problem:translated,cancel?(tr("cancelResult")+": "+cancel.id.slice(0,8)+" · "+tr(cancel.accepted===true?"cancelAccepted":cancel.accepted===false?"cancelAlready":"cancelUnknown")):""].filter(Boolean).join("\n");
     };
     // The native DOM widget owns insertion, positioning and removal. The
     // config lives only in node.properties, not widgets_values.
     for(const event of ["keydown","keyup","pointerdown","mousedown","wheel","contextmenu"])panel.addEventListener(event,e=>e.stopPropagation());
     panel.addEventListener("pointerenter",()=>node._refreshPlan());
     // Nodes 2.0 can reuse the same widget-name component after Undo/Redo.
     // This nonserialized editor belongs to a particular node instance, not
     // the persistent node ID. A fresh name forces the native widget remount.
     this.addDOMWidget("group_plan_editor_"+crypto.randomUUID(),"wk-group-plan",panel,{serialize:false,hideOnZoom:true,margin:6,getMinHeight:()=>340,getValue:()=>""});
     this.size=[620,430];
   }
   onAdded(){runtime.attach(this);}
   onConfigure(){this._planLocalError="";queueMicrotask(()=>this._refreshPlan(true));}
   onRemoved(){runtime.detach(this);}
 }
 LG.registerNodeType(GROUP_PLAN_NODE_TYPE,GroupExecutionPlanNode);
 return true;
}
