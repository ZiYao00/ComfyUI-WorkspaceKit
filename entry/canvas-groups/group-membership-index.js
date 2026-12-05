// Shared, transient geometry observation for WK groups. Never persisted.
// Native geometry is measured once per observation, not once per group.
// The manager remains the sole owner of the actual membership list.
import { isNodeInsideGroup } from "./node-membership.js";

const sameRect = (a,b) => a === b || Boolean(a && b
  && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);
const copyRect = b => b ? {x:b.x,y:b.y,w:b.w,h:b.h} : null;
const sameIds = (a,b) => a.length === b.length
  && a.every((id,i) => String(id) === String(b[i]));
const idsOf = group => Array.isArray(group?.nodeIds) ? group.nodeIds : [];
const boundsOf = group => group?._previewBounds || group?.bounds;
const idOf = n => n?.id == null ? null : String(n.id);

/**
 * Read-only geometry index, with a bounded compatibility observation.
 * Graph mutations/version changes are hints, not the only source of truth:
 * third-party nodes and Nodes 2.0 can update visible geometry independently.
 */
export class GroupMembershipIndex {
  constructor({intervalMs=160}={}) {
    this.intervalMs=intervalMs;
    this.reset();
  }
  reset() {
    this.graph=null;
    this.version=undefined;
    this.records=new Map();
    this.groupStates=new WeakMap();
    this.nextAt=0;
  }
  shouldObserve(graph,now,force=false) {
    return force || this.graph!==graph || this.version!==graph?._version
      || this.records.size!==(graph?._nodes?.length??0) || now>=this.nextAt;
  }
  observe(graph,groups,measure,now=0) {
    const sameGraph=this.graph===graph;
    const previous=sameGraph?this.records:new Map();
    if(!sameGraph)this.groupStates=new WeakMap();
    const records=new Map(),changed=new Map();
    for(const node of graph?._nodes??[]) {
      const id=idOf(node);
      if(id===null)continue;
      const bounds=copyRect(measure(node));
      const old=previous.get(id);
      records.set(id,{node,bounds});
      if(!old||old.node!==node||!sameRect(old.bounds,bounds)){
        changed.set(id,{before:old?.bounds??null,after:bounds});
      }
    }
    for(const [id,old] of previous)if(!records.has(id)){
      changed.set(id,{before:old.bounds,after:null});
    }
    const dirty=[];
    for(const group of Object.values(groups??{})){
      if(!group)continue;
      const bounds=boundsOf(group);
      if(!bounds)continue;
      const state=this.groupStates.get(group);
      const members=idsOf(group);
      if(!state||!sameRect(state.bounds,bounds)||!sameIds(state.ids,members)){
        dirty.push(group);continue;
      }
      if(!changed.size)continue;
      const memberIds=new Set(members.map(String));
      for(const [id,c] of changed){
        if(memberIds.has(id)||isNodeInsideGroup(bounds,c.before)||isNodeInsideGroup(bounds,c.after)){
          dirty.push(group);break;
        }
      }
    }
    this.graph=graph;this.version=graph?._version;this.records=records;
    this.nextAt=now+this.intervalMs;
    return {records,dirty,changedCount:changed.size};
  }
  remember(group,bounds=boundsOf(group)) {
    this.groupStates.set(group,{bounds:copyRect(bounds),ids:[...idsOf(group)]});
  }
}

/** Preserve historical member order and int/string identity equivalence. */
export function reconcileMemberIds(current,insideIds) {
  const inside=new Set(insideIds.map(String));
  const kept=(Array.isArray(current)?current:[]).filter(id=>inside.has(String(id)));
  const seen=new Set(kept.map(String));
  for(const id of insideIds){
    if(!seen.has(String(id))){kept.push(id);seen.add(String(id));}
  }
  return {ids:kept,changed:!sameIds(Array.isArray(current)?current:[],kept)};
}
