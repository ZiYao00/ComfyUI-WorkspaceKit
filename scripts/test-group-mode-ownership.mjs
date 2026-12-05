import assert from "node:assert/strict";
import {planGroupModeTransition} from "../entry/canvas-groups/group-mode-ownership.js";
const nodes=[{id:1,mode:0},{id:2,mode:2},{id:3,mode:0}];
const groups={A:{id:"A",nodeIds:[1,2]},B:{id:"B",nodeIds:[1]}};
const apply=(changes={},affectedGroupIds=Object.keys(groups))=>{const p=planGroupModeTransition({groups,nodes,changes,affectedGroupIds});for(const [id,m] of p.nodeModes)nodes.find(n=>String(n.id)===id).mode=m;for(const [id,patch] of p.patches)Object.assign(groups[id],patch);};
apply({A:"bypass"},["A"]);assert.deepEqual(nodes.map(n=>n.mode),[4,4,0]);
apply({B:"mute"},["B"]);assert.deepEqual(nodes.map(n=>n.mode),[2,4,0]);assert.equal(groups.B.executionModeSnapshot["1"],0);
apply({A:null},["A"]);assert.deepEqual(nodes.map(n=>n.mode),[2,2,0]);
apply({B:null},["B"]);assert.deepEqual(nodes.map(n=>n.mode),[0,2,0]);
apply({A:"mute"},["A"]);apply({B:"bypass"},["B"]);assert.equal(nodes[0].mode,2);
apply({A:null},["A"]);assert.equal(nodes[0].mode,4);apply({B:null},["B"]);assert.equal(nodes[0].mode,0);
// Moving into/out of an active group restores only the released owner.
apply({A:"bypass"},["A"]);groups.A.nodeIds=[2,3];apply({},["A"]);
assert.deepEqual(nodes.map(n=>n.mode),[0,4,4]);assert.deepEqual(groups.A.executionModeSnapshot,{"2":2,"3":0});
apply({A:null},["A"]);assert.deepEqual(nodes.map(n=>n.mode),[0,2,0]);
// Old conflicting snapshots are not overwritten or guessed.
const broken={A:{nodeIds:[1],executionMode:"bypass",executionModeSnapshot:{"1":0}},B:{nodeIds:[1],executionMode:"mute",executionModeSnapshot:{"1":4}}};
assert.throws(()=>planGroupModeTransition({groups:broken,nodes,changes:{A:null},affectedGroupIds:["A"]}),/ambiguous/);
assert.equal(broken.A.executionMode,"bypass");assert.equal(nodes[0].mode,0);
const legacy={A:{nodeIds:[1],bypassed:true}};const p=planGroupModeTransition({groups:legacy,nodes,changes:{A:null},affectedGroupIds:["A"]});
assert.equal(p.nodeModes.get("1"),0);
console.log("Group mode ownership: nested/overlap priority, exact last-owner restore, membership, legacy conflict PASS");
