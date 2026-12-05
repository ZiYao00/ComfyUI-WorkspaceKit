// Explicit plan controls apply only to the owned serialized request, never
// mutate live widgets or other requests. Preserve native policy as default.
// Root native seed/noise_seed and PrimitiveInt.value are supported only when
// workflow snapshot mapping and numeric bounds can be proven.
const NAMES=new Set(["seed","noise_seed"]);
export const SEED_POLICIES=["native","fixed","increment","randomize"];
export function collectPromptDependencyIds(output,targets){
 const seen=new Set(),stack=[...targets];
 while(stack.length){
   const id=String(stack.pop());
   if(seen.has(id))continue;
   const node=output[id];
   if(!node)throw new Error("dependency-missing");
   seen.add(id);
   for(const value of Object.values(node.inputs??{})){
     if(Array.isArray(value)&&value.length===2&&typeof value[0]==="string"&&Number.isInteger(value[1])&&Object.hasOwn(output,value[0]))stack.push(value[0]);
   }
 }
 return seen;
}
export function createPlanSeedPolicy(graph,random=Math.random){
 const prior=new Map();
 return (prompt,targets,policy="native")=>{
   if(policy==="native")return prompt;
   if(!SEED_POLICIES.includes(policy))throw new Error("invalid-seed-policy");
   const output=prompt.output,workflow=prompt.workflow;
   const changes=[];
   for(const id of collectPromptDependencyIds(output,targets)){
     const item=output[id];
     for(const [name,value] of Object.entries(item.inputs??{})){
       if(!NAMES.has(name)&&!(item.class_type==="PrimitiveInt"&&name==="value"))continue;
       if(Array.isArray(value))continue; // upstream literal, if supported, owns it.
       if(id.includes(":"))throw new Error("explicit-seed-subgraph-unsupported");
       if(!Number.isSafeInteger(value))throw new Error("seed-not-safe-integer");
       const node=graph.getNodeById(id),widgets=node?.widgets??[];
       const index=widgets.findIndex(w=>w.name===name);
       const widget=widgets[index];
       const control=widget?.linkedWidgets?.find(w=>w.name==="control_after_generate"||w.name.endsWith(" control_after_generate"));
       if(!control)throw new Error("seed-control-unsupported");
       const snapshot=workflow?.nodes?.find(n=>String(n.id)===id);
       if(!Array.isArray(snapshot?.widgets_values)||snapshot.widgets_values[index]!==value)throw new Error("seed-snapshot-mapping-unsupported");
       if(snapshot.widgets_values_named&&snapshot.widgets_values_named[name]!==value)throw new Error("seed-snapshot-mapping-unsupported");
       const min=Math.ceil(Math.max(Number.MIN_SAFE_INTEGER,Number(widget.options?.min??0)));
       const max=Math.floor(Math.min(Number.MAX_SAFE_INTEGER,Number(widget.options?.max??Number.MAX_SAFE_INTEGER)));
       if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min>max||value<min||value>max)throw new Error("seed-range-unsupported");
       const key=id+":"+name;
       const old=prior.get(key);
       if(old&&old.node!==node)throw new Error("seed-node-changed");
       const last=old?.value??value;
       let next=last;
       if(policy==="increment"&&old)next=last>=max?min:last+1;
       if(policy==="randomize"){
         next=Math.min(max,Math.max(min,Math.floor(min+random()*(max-min+1))));
         if(old&&next===last&&max>min)next=last>=max?min:last+1;
       }
       if(!Number.isSafeInteger(next)||next<min||next>max)throw new Error("seed-range-changed");
       changes.push({id,name,index,next,key,node});
     }
   }
   if(!changes.length)throw new Error("no-supported-seed-control");
   // Clone only when all mappings are validated. The metadata snapshot must
   // describe the actual submitted numerical value; do not touch live graph.
   const next={...prompt,output:structuredClone(output),workflow:structuredClone(workflow)};
   for(const c of changes){
     next.output[c.id].inputs[c.name]=c.next;
     const saved=next.workflow.nodes.find(n=>String(n.id)===c.id);
     saved.widgets_values[c.index]=c.next;
     if(saved.widgets_values_named)saved.widgets_values_named[c.name]=c.next;
     prior.set(c.key,{node:c.node,value:c.next});
   }
   return next;
 };
}
