import { validateWorkspaceKitGroupConversionArchive } from "./conversion-archive.js";

// Representation is a compatibility projection, never a switch that erases data.
export function legacyRepresentation(workspaceKitCount,nativeCount){
  return workspaceKitCount===0&&nativeCount>0?"native":"workspacekit";
}
export function legacyNativeOnly(workflow){
  return workflow?.extra?.workspacekit?.groupRepresentation==="native"
    && !Object.hasOwn(workflow?.extra??{},"xzgGroups") && !Object.hasOwn(workflow??{},"_xzgGroups");
}
export function selectConversionIds(allIds,selectedIds,scope="all"){
  const all=[...new Set(allIds.map(String))];
  if(scope==="all")return all;
  if(scope==="selected"){
    const selected=new Set(selectedIds.map(String));
    return all.filter(id=>selected.has(id));
  }
  throw new Error("Unknown conversion scope");
}
const clone=value=>JSON.parse(JSON.stringify(value));
// Keep historical archive records. Only live mappings may claim a native ID;
// old reverse conversions left stale mappings for IDs now active as WK groups.
export function reconcileConversionArchive(archive,nativeIds,liveWKIds){
  if(!archive)return {schemaVersion:1,source:"workspacekit",groups:{},nativeGroupIds:{}};
  const checked=validateWorkspaceKitGroupConversionArchive(archive);
  if(!checked.valid)throw new Error("Invalid conversion archive: "+checked.reason);
  const copy=clone(archive),liveNative=new Set(nativeIds.map(String)),liveWK=new Set(liveWKIds.map(String)),used=new Set();
  const mapping=copy.nativeGroupIds??{};
  if(typeof mapping!=="object"||Array.isArray(mapping))throw new Error("Invalid native group identity map");
  copy.nativeGroupIds={};
  for(const [wkId,nativeId] of Object.entries(mapping)){
    if(!Object.hasOwn(copy.groups,wkId))throw new Error("Native group mapping has no archive: "+wkId);
    if(liveWK.has(wkId)||!liveNative.has(String(nativeId)))continue;
    if(used.has(String(nativeId)))throw new Error("Ambiguous native group identity: "+nativeId);
    used.add(String(nativeId));copy.nativeGroupIds[wkId]=nativeId;
  }
  return copy;
}
export function mergeForwardArchive(previous,addition,nativeGroupIds){
  return {...previous,...addition,groups:{...previous.groups,...addition.groups},
    nativeGroupIds:{...previous.nativeGroupIds,...nativeGroupIds}};
}
export function consumeReverseMappings(archive,convertedNativeIds){
  const copy=clone(archive),ids=new Set(convertedNativeIds.map(String));
  copy.nativeGroupIds=Object.fromEntries(Object.entries(copy.nativeGroupIds??{}).filter(([,id])=>!ids.has(String(id))));
  return copy;
}
