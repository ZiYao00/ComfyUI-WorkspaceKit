// One left-button gesture owner for a WK frame. Time is needed only for a
// plain click that can become a double-click. Modified clicks commit on release.
export const GROUP_DRAG_THRESHOLD=4;
export const GROUP_DOUBLE_CLICK_MS=300;
const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
export function createGroupGestureController({
 valid,onDrag,onClick,onDoubleClick,now=()=>performance.now(),
 setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),
 threshold=GROUP_DRAG_THRESHOLD,doubleMs=GROUP_DOUBLE_CLICK_MS,
}){
 let press=null,pending=null;
 function clearPending(commit=false){
   const item=pending;pending=null;
   if(!item)return;
   clearTimer(item.timer);
   if(commit&&valid(item.context))onClick(item.context,item.down);
 }
 function down(context,event,modifier){
   if(event.button!==0||press)return false;
   const t=now();
   const second=Boolean(pending&&pending.context.group===context.group&&pending.context.graph===context.graph
     &&modifier==="none"&&t-pending.at<=doubleMs&&distance(event,pending.down)<=threshold);
   // A second plain press on the same group is provisional. If it becomes a
   // drag, discard the pending single click rather than changing execution mode.
   clearPending(!second);
   press={context,down:event,modifier,second,drag:null,dragging:false};
   return true;
 }
 function move(event){
   const p=press;
   if(!p||event.pointerId!==p.down.pointerId)return;
   if(!valid(p.context)||event.buttons===0){cancel();return;}
   if(!p.dragging&&distance(p.down,event)>=threshold){
     p.dragging=true;
     p.drag=onDrag(p.context,p.down,event)??null;
   }
 }
 function up(event){
   const p=press;
   if(!p||event.pointerId!==p.down.pointerId)return;
   press=null;
   if(p.dragging){p.drag?.finish?.();return;}
   if(!valid(p.context)||distance(p.down,event)>=threshold)return;
   if(p.modifier==="none"){
     if(p.second){onDoubleClick(p.context,p.down);return;}
     const item={context:p.context,down:p.down,at:now(),timer:null};
     pending=item;
     item.timer=setTimer(()=>{if(pending===item)clearPending(true);},doubleMs);
   }else if(p.modifier!==null)onClick(p.context,p.down);
 }
 function cancel(){
   const p=press;press=null;clearPending(false);
   p?.drag?.finish?.();
 }
 return {down,move,up,cancel,get active(){return Boolean(press);}};
}
