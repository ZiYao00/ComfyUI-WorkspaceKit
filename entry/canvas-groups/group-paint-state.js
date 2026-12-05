// Paint-state cache for static WK DOM frames. Values are derived, not
// persisted; every element owns its own cache. No global DOM observers.
const STYLE_KEYS=[
 "title","fontSize","colorHue","colorSat","colorLit","useUnifiedColor",
 "headerBgColor","titleColor","borderWidth","borderOpacity","cornerRadius",
 "shadowSize","shadowColor","effect","effectSpeed","bypassed","executionMode",
 "backgroundFillEnabled","backgroundOpacity",
];
export function groupPaintKey({group,bounds,scale,ox,oy,selected,iconsVisible,resizeVisible,renameInput,queueOpacity,queueTitle,bypassColor,refs}){
 return [
  bounds.x,bounds.y,bounds.w,bounds.h,scale,ox,oy,selected,
  iconsVisible,resizeVisible,renameInput,queueOpacity,queueTitle,bypassColor,refs,
  ...STYLE_KEYS.map(k=>group[k]),
 ];
}
export function samePaintKey(a,b){
 return Boolean(a&&b&&a.length===b.length&&a.every((value,i)=>Object.is(value,b[i])));
}
export function isAnimatedGroup(group){
 return Boolean(group?.effect&&group.effect!=="none"&&!group.bypassed);
}
