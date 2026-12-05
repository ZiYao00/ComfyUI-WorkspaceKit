// Stored plan configuration only. Job IDs, status and running state are never
// written into a workflow. The root graph scope guards cross-workflow paste.
import { SEED_POLICIES } from "./group-scheduler-seeds.js?v=20261205_p3";
export const GROUP_PLAN_NODE_TYPE="WorkspaceKit/GroupExecutionPlan";
export const GROUP_PLAN_PROPERTY="wkGroupPlan";
export const GROUP_PLAN_SCOPE_KEY="groupPlanScopeId";
export const newGroupPlan=()=>({schemaVersion:1,scopeId:null,loops:1,steps:[]});
export const clonePlan=value=>JSON.parse(JSON.stringify(value));
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
export function readGroupPlan(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||value.schemaVersion!==1)throw Error("invalid-plan-config");
 if(value.scopeId!==null&&(typeof value.scopeId!=="string"||!value.scopeId))throw Error("invalid-plan-config");
 if(!integer(value.loops,1,100)||!Array.isArray(value.steps)||value.steps.length>100)throw Error("invalid-plan-config");
 for(const s of value.steps){
   if(!s||typeof s!=="object"||!Array.isArray(s.groupIds)||!s.groupIds.length||
      s.groupIds.some(id=>typeof id!=="string"||!id)||new Set(s.groupIds).size!==s.groupIds.length||
      !integer(s.repeat,1,100)||!integer(s.delayMs,0,3600000)||!SEED_POLICIES.includes(s.seedPolicy)||
      typeof s.enabled!=="boolean")throw Error("invalid-plan-config");
 }
 if(value.steps.length&&!value.scopeId)throw Error("invalid-plan-config");
 return clonePlan(value);
}
export function groupPlanScope(graph){return graph?.extra?.workspacekit?.[GROUP_PLAN_SCOPE_KEY]??null;}
export function planBindingStatus(config,graph,groups){
 const scope=groupPlanScope(graph);
 if(config.scopeId!==null&&config.scopeId!==scope)return {kind:"foreign",missing:[],blockingMissing:[]};
 const missingIds=steps=>[...new Set(steps.flatMap(s=>s.groupIds).filter(id=>!Object.hasOwn(groups??{},id)))];
 const missing=missingIds(config.steps),blockingMissing=missingIds(config.steps.filter(s=>s.enabled));
 return {kind:missing.length?"missing":"ok",missing,blockingMissing};
}
export function newPlanStep(ids){
 return {groupIds:[...new Set(ids.map(String))],repeat:1,delayMs:0,seedPolicy:"native",enabled:true};
}
export function bindGroupPlan(config,graph,makeId){
 const old=groupPlanScope(graph);
 if(config.scopeId&&config.scopeId!==old)throw Error("foreign-plan-scope");
 const scope=old??makeId();
 if(typeof scope!=="string"||!scope)throw Error("invalid-plan-scope");
 return {scope,config:{...config,scopeId:scope}};
}
