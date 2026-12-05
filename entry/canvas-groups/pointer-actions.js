// Canonical v3 gesture -> action settings. V1/V2 enter through migration only.
export const GROUP_POINTER_ACTION = Object.freeze({
  BYPASS:"group.toggleIgnore", MUTE:"group.toggleDisable",
  SELECT:"group.toggleSelection", DISABLED:"group.disabled",
});
const A=GROUP_POINTER_ACTION;
export const GROUP_POINTER_BINDINGS_KEY="workspace2.canvasGroups.pointerBindings";
export const GROUP_POINTER_BINDINGS_BACKUP_KEY=GROUP_POINTER_BINDINGS_KEY+".legacy";
export const GROUP_POINTER_BINDINGS_VERSION=3;
export const CONFIGURABLE_GESTURES=Object.freeze(["none","control","alt"]);
export const CLICK_ACTIONS=Object.freeze([A.DISABLED,A.BYPASS,A.MUTE]);
export const DEFAULT_GROUP_POINTER_BINDINGS=Object.freeze({none:A.BYPASS,control:A.MUTE,alt:A.DISABLED});
const LEGACY_DEFAULT=Object.freeze({
 [A.BYPASS]:{modifier:"control",button:"left"},
 [A.MUTE]:{modifier:"alt",button:"left"},
 [A.SELECT]:{modifier:"shift",button:"left"},
});
const defaults=()=>({...DEFAULT_GROUP_POINTER_BINDINGS});
export function normalizeGroupPointerBindings(candidate){
 const raw=candidate?.bindings??candidate??{};
 return Object.fromEntries(CONFIGURABLE_GESTURES.map(k=>[k,CLICK_ACTIONS.includes(raw[k])?raw[k]:DEFAULT_GROUP_POINTER_BINDINGS[k]]));
}
export function migrateGroupPointerBindings(candidate){
 if(candidate==null)return {bindings:defaults(),issues:[]};
 const raw=candidate.bindings??candidate;
 if(candidate.version===3)return {bindings:normalizeGroupPointerBindings(raw),issues:Array.isArray(candidate.issues)?candidate.issues.map(String):[]};
 // Recognize both historic action->modifier/button and modifier->action maps.
 let legacy;
 if(["control","alt","shift","none"].some(k=>typeof raw[k]==="string")){
   legacy=Object.fromEntries(Object.keys(LEGACY_DEFAULT).map(action=>{
     const key=["none","control","alt","shift"].find(k=>raw[k]===action);
     return [action,{modifier:key??"disabled",button:"left"}];
   }));
 }else if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&Object.keys(LEGACY_DEFAULT).some(k=>Object.hasOwn(raw,k))){
   legacy=Object.fromEntries(Object.entries(LEGACY_DEFAULT).map(([k,v])=>[k,Object.hasOwn(raw,k)?raw[k]:v]));
 }else return {bindings:defaults(),issues:["unrecognized-legacy-config"]};
 const untouched=Object.keys(LEGACY_DEFAULT).every(k=>legacy[k]?.modifier===LEGACY_DEFAULT[k].modifier&&legacy[k]?.button===LEGACY_DEFAULT[k].button);
 if(untouched)return {bindings:defaults(),issues:[]};
 const bindings={none:A.DISABLED,control:A.DISABLED,alt:A.DISABLED},issues=[];
 for(const action of Object.keys(LEGACY_DEFAULT)){
   const b=legacy[action];
   if(b?.modifier==="disabled")continue;
   if(action===A.SELECT&&b?.modifier==="shift"&&b?.button==="left")continue;
   if(!b||b.button!=="left"||!CONFIGURABLE_GESTURES.includes(b.modifier)||action===A.SELECT){
     issues.push(action);continue;
   }
   if(bindings[b.modifier]!==A.DISABLED){issues.push(action);continue;}
   bindings[b.modifier]=action;
 }
 return {bindings,issues};
}
function save(config,storage){
 storage?.setItem?.(GROUP_POINTER_BINDINGS_KEY,JSON.stringify({version:3,bindings:normalizeGroupPointerBindings(config.bindings),issues:config.issues??[]}));
 return config;
}
export function readGroupPointerConfig(storage=globalThis.localStorage){
 let raw=null;
 try{raw=storage?.getItem?.(GROUP_POINTER_BINDINGS_KEY);}catch{return {bindings:defaults(),issues:["storage-unavailable"]};}
 if(!raw)return {bindings:defaults(),issues:[]};
 let parsed;
 try{parsed=JSON.parse(raw);}catch{}
 const config=parsed===undefined?{bindings:defaults(),issues:["invalid-legacy-config"]}:migrateGroupPointerBindings(parsed);
 if(parsed?.version!==3){
   try{
     // Never overwrite the previous user's exact preferences without retaining them.
     if(storage.getItem(GROUP_POINTER_BINDINGS_BACKUP_KEY)==null)storage.setItem(GROUP_POINTER_BINDINGS_BACKUP_KEY,raw);
     save(config,storage);
   }catch{config.issues=[...config.issues,"storage-unavailable"];}
 }
 return config;
}
export const readGroupPointerBindings=storage=>readGroupPointerConfig(storage).bindings;
export function setGroupPointerBinding(gesture,action,storage=globalThis.localStorage){
 const config=readGroupPointerConfig(storage);
 if(!CONFIGURABLE_GESTURES.includes(gesture)||!CLICK_ACTIONS.includes(action))return config.bindings;
 config.bindings[gesture]=action;save(config,storage);return config.bindings;
}
export function resetGroupPointerBindings(storage=globalThis.localStorage){
 // Preserve migration backup; reset only group pointer settings.
 readGroupPointerConfig(storage);
 const config={bindings:defaults(),issues:[]};save(config,storage);return config.bindings;
}
export function pointerModifierFromEvent(event){
 const active=[event?.ctrlKey||event?.metaKey?"control":null,event?.altKey?"alt":null,event?.shiftKey?"shift":null].filter(Boolean);
 return active.length===0?"none":active.length===1?active[0]:null;
}
export function resolveGroupPointerAction(event,bindings=DEFAULT_GROUP_POINTER_BINDINGS){
 if(!event||event.button!==0)return null;
 const modifier=pointerModifierFromEvent(event);
 if(modifier==="shift")return A.SELECT;
 if(!modifier)return null;
 const action=normalizeGroupPointerBindings(bindings)[modifier];
 return action===A.DISABLED?null:action;
}
