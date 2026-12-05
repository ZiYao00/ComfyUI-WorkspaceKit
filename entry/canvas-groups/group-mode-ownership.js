// Shared group-mode ownership. Group claims use the SAME original node mode,
// not the already overridden mode captured by the most recently toggled frame.
// Keep the existing serialized snapshot format; each claim carries its base
// so archives and legacy single-group workspaces remain readable.
export const groupExecutionMode = group =>
  group?.executionMode==="mute"||group?.executionMode==="bypass"
    ? group.executionMode : group?.bypassed ? "bypass" : null;
const validMode=v=>typeof v==="number"&&Number.isInteger(v);
const own=(o,k)=>Object.hasOwn(o??{},k);
const members=g=>new Set((g?.nodeIds??[]).map(String));
const snapshot=g=>g?.executionModeSnapshot&&typeof g.executionModeSnapshot==="object"&&!Array.isArray(g.executionModeSnapshot)?g.executionModeSnapshot:null;
export function planGroupModeTransition({groups,nodes,changes={},affectedGroupIds=Object.keys(groups??{})}){
 const entries=Object.entries(groups??{}),byId=new Map((nodes??[]).map(n=>[String(n.id),n]));
 const affected=new Set();
 for(const gid of new Set([...affectedGroupIds,...Object.keys(changes)])){
   const g=groups[gid];if(!g)continue;
   for(const id of members(g))affected.add(id);
   for(const id of Object.keys(snapshot(g)??{}))affected.add(id);
 }
 const before=new Map(),after=new Map(),patches=new Map(),nodeModes=new Map();
 const claim=(map,id,gid,mode,base)=>{
   if(!affected.has(id))return;
   if(!map.has(id))map.set(id,[]);
   map.get(id).push({gid,mode,base});
 };
 for(const [gid,g] of entries){
   const old=groupExecutionMode(g),next=own(changes,gid)?changes[gid]:old,ids=members(g),oldSnapshot=snapshot(g);
   if(next!==null&&next!=="mute"&&next!=="bypass")throw new Error("invalid-group-mode");
   if(old){
     // The old snapshot owns departing members until reconciliation releases
     // them. Very old bypass-only files had no base; preserve their historic
     // unbypass-to-Always behavior, never invent a base for a corrupt new claim.
     if(oldSnapshot){for(const [id,base] of Object.entries(oldSnapshot))claim(before,id,gid,old,base);}
     else for(const id of ids)claim(before,id,gid,old,g.bypassed&&!g.executionMode?0:undefined);
   }
   if(next)for(const id of ids)claim(after,id,gid,next,undefined);
   if(own(changes,gid))patches.set(gid,{executionMode:next,bypassed:false,executionModeSnapshot:next?{...(oldSnapshot??{})}:null});
 }
 const patchFor=gid=>{
   if(!patches.has(gid)){
     const g=groups[gid];
     const legacyBase=g.bypassed&&!g.executionMode&&!snapshot(g)?Object.fromEntries([...members(g)].map(id=>[id,0])):{};
     patches.set(gid,{executionMode:groupExecutionMode(g),bypassed:false,executionModeSnapshot:{...legacyBase,...(snapshot(g)??{})}});
   }
   return patches.get(gid);
 };
 // Validate all affected claims before returning ANY mutations.
 for(const id of affected){
   const prior=before.get(id)??[],desired=after.get(id)??[],node=byId.get(id);
   if(!node){
     for(const c of prior){const p=patchFor(c.gid);if(p.executionModeSnapshot)delete p.executionModeSnapshot[id];}
     continue;
   }
   if(!prior.length&&!desired.length)continue;
   const bases=[...new Set(prior.map(c=>c.base))];
   if(bases.length>1||bases.some(v=>!validMode(v)))throw new Error("ambiguous-group-mode-baseline:"+id);
   const base=bases.length?bases[0]:(validMode(node.mode)?node.mode:0);
   for(const c of prior){
     if(!desired.some(d=>d.gid===c.gid)){
       const p=patchFor(c.gid);if(p.executionModeSnapshot)delete p.executionModeSnapshot[id];
     }
   }
   for(const c of desired){
     const p=patchFor(c.gid);
     // patchFor must preserve all unrelated members; a new group starts empty.
     p.executionMode=c.mode;p.bypassed=false;p.executionModeSnapshot??={};p.executionModeSnapshot[id]=base;
   }
   // Disable dominates bypass, both dominate the underlying manual mode while
   // an owner is active. The last owner releases to the exact original base.
   nodeModes.set(id,desired.some(c=>c.mode==="mute")?2:desired.length?4:base);
 }
 return {patches,nodeModes};
}
