import assert from "node:assert/strict";
import {GroupMembershipIndex,reconcileMemberIds} from "../entry/canvas-groups/group-membership-index.js";
import {groupPaintKey,samePaintKey,isAnimatedGroup} from "../entry/canvas-groups/group-paint-state.js";
import {isNodeInsideGroup} from "../entry/canvas-groups/node-membership.js";
const rect=(x,y,w=20,h=20)=>({x,y,w,h});
const a={id:1,bounds:rect(10,10)},b={id:"2",bounds:rect(210,10)},c={id:3,bounds:rect(500,500)};
const graph={_nodes:[a,b,c],_version:1};
const A={id:"A",bounds:rect(0,0,100,100),nodeIds:[1]};
const B={id:"B",bounds:rect(200,0,100,100),nodeIds:["2"]};
const groups={A,B};
const index=new GroupMembershipIndex();
let measured=0;
const observe=now=>{
  const report=index.observe(graph,groups,n=>{measured++;return n.bounds},now);
  for(const g of report.dirty){
    const bounds=g._previewBounds||g.bounds;
    g.nodeIds=reconcileMemberIds(g.nodeIds,[...report.records.values()].filter(r=>isNodeInsideGroup(bounds,r.bounds)).map(r=>r.node.id)).ids;
    index.remember(g,bounds);
  }
  return report.dirty.map(g=>g.id);
};
assert.ok(index.shouldObserve(graph,0));
assert.deepEqual(observe(0),["A","B"]);assert.equal(measured,3);
assert.equal(index.shouldObserve(graph,159),false);
assert.equal(index.shouldObserve(graph,160),true);
assert.deepEqual(observe(160),[]);assert.equal(measured,6);
// A move from one group to another invalidates exactly those groups.
a.bounds.x=220;
assert.deepEqual(observe(320),["A","B"]);
assert.deepEqual(A.nodeIds,[]);assert.deepEqual(B.nodeIds,["2",1]);
// A distant geometry change does not rescan either group's membership.
c.bounds.x=600;
assert.deepEqual(observe(480),[]);
// New/deleted nodes and collapse/resize affecting the visual centre.
graph._nodes.push({id:4,bounds:rect(30,30)});
assert.ok(index.shouldObserve(graph,481));
assert.deepEqual(observe(481),["A"]);assert.deepEqual(A.nodeIds,[4]);
graph._nodes.splice(1,1);
assert.deepEqual(observe(482),["B"]);assert.deepEqual(B.nodeIds,[1]);
graph._nodes.find(n=>n.id===4).bounds.w=200;
assert.deepEqual(observe(642),["A"]);assert.deepEqual(A.nodeIds,[]);
A.bounds.w=200;
assert.deepEqual(observe(802),["A"]);assert.deepEqual(A.nodeIds,[4]);
// In-place external member edit and group bounds preview are observed.
A.nodeIds.push("not-live");
assert.deepEqual(observe(962),["A"]);assert.deepEqual(A.nodeIds,[4]);
A._previewBounds=rect(500,480,200,100);
assert.deepEqual(observe(1122),["A"]);assert.deepEqual(A.nodeIds,[3]);
delete A._previewBounds;
assert.deepEqual(observe(1282),["A"]);assert.deepEqual(A.nodeIds,[4]);
// Replacing a group or graph object cannot reuse stale membership.
groups.A={...A,nodeIds:[]};
assert.deepEqual(observe(1442),["A"]);
assert.deepEqual(groups.A.nodeIds,[4]);
const fresh={_nodes:[{id:4,bounds:rect(900,900)}],_version:1};
assert.ok(index.shouldObserve(fresh,1443));
assert.equal(index.observe(fresh,groups,n=>n.bounds,1443).dirty.length,2);
// Stable historical int/string ordering, new nodes appended, stale IDs removed.
assert.deepEqual(reconcileMemberIds(["2",1,99],[1,2,3]),{ids:["2",1,3],changed:true});
assert.deepEqual(reconcileMemberIds([1,"2"],["1",2]),{ids:[1,"2"],changed:false});
const group={title:"A",fontSize:16,effect:"none",headerBgColor:"#aabbcc",executionMode:null};
const props={group,bounds:rect(0,0,200,100),scale:1,ox:0,oy:0,selected:false,
 iconsVisible:false,resizeVisible:false,renameInput:null,queueOpacity:null,queueTitle:null,bypassColor:"#ff00ff",refs:{}};
const key=groupPaintKey(props);
assert.ok(samePaintKey(key,groupPaintKey(props)));
for(const changes of [{scale:.5},{ox:1},{oy:1},{selected:true},{iconsVisible:true},{resizeVisible:true},{renameInput:{}},{queueOpacity:.35},{queueTitle:"union"},{bypassColor:"#ff0000"},{refs:{}},{bounds:{...props.bounds,w:201}},{group:{...group,title:"new"}},{group:{...group,fontSize:20}},{group:{...group,executionMode:"mute"}},{group:{...group,headerBgColor:"#cceeff"}}]){
 assert.equal(samePaintKey(key,groupPaintKey({...props,...changes})),false);
}
assert.equal(isAnimatedGroup(group),false);assert.equal(isAnimatedGroup({...group,effect:"pulse"}),true);assert.equal(isAnimatedGroup({...group,effect:"pulse",bypassed:true}),false);
console.log("WK group geometry and paint invalidation contract PASS");
