# Native ComfyUI Behavior Reference

Verified facts about how native ComfyUI / LiteGraph behaves, with the source
location for each claim. **Purpose: never look the same thing up twice.**

Reading the frontend bundle is expensive — it is minified into single-line
megabyte files, and a naive `grep` can return hundreds of KB for a two-line
answer. Everything below was extracted with targeted offset reads. Add to this
file whenever you verify another native behaviour; do not re-derive.

**Verified against:** `comfyui_frontend_package` **1.45.20**, at
`ComfyUI/web_custom_versions/comfyui-frontend-package-1.45.20/comfyui_frontend_package/static/assets/`
(main bundle `api-*.js`; Vue graph view in `GraphView-*.js`). All snippets are
verbatim minified source, so single letters are minifier-renamed locals.

> **Version caution:** these are facts about *this* frontend build. When the test
> package's frontend version changes, re-verify anything you depend on before
> trusting it. Record the new version alongside the old rather than overwriting.

## Verified supplement — 2026-12-05, G4 virtual plan node lifecycle

- Frontend 1.59.6: `registerCustomNodes` registers the frontend-only LiteGraph
  class; `beforeRegisterVueAppNodeDefs` sets the bilingual display name for
  native search. `isVirtualNode=true` excludes the node from graphToPrompt
  execution. Native `addDOMWidget` handles layout/zoom/cleanup.
  Source: [app.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/scripts/app.ts),
  [domWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/scripts/domWidget.ts).
- Native search can leave a ghost placement until a real canvas click after
  the search dialog closes. Nodes2 programmatic fixture positioning requires
  DOM bounds settlement before creating groups.
- Actual Nodes2 history regression: native Undo/Redo recreated the graph node,
  but reused the visible widget with the old owner, detached graph and invalid
  scope. The plan's widget is nonserialized, so a fresh unique widget name per
  instance forces remount; repeated Save/F5/Undo/Redo and Start passed. Do not
  weaken ownership checks or make the widget name part of saved configuration.
- Node.configure is also invoked for clipboard operations. Only root graph
  configure owns the group restoration flag; per-node marker migration does
  not set it. Copy/paste and legacy official group-save regression passed.

## Verified supplement — 2026-12-05, G3 coexistence and conversion

Target frontend 1.59.6: native groups remain owned by LGraph; use graph.add/remove and group recomputeInsideNodes, and canvas.selectedItems / selectItems for native selection. Native group serialization covers native identity, title, geometry, color and flags; WK-specific style and execution ownership remain in WK metadata. Native ID allocation remains native. Reference: [LGraph](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/lib/litegraph/src/LGraph.ts), [LGraphGroup](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/lib/litegraph/src/LGraphGroup.ts), [LGraphCanvas](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/lib/litegraph/src/LGraphCanvas.ts).

Live tests confirm mixed serialization and official Undo/Redo, scoped conversion, both-direction rollback and stable WK logical IDs (native IDs may be newly allocated). The legacy representation marker is derived, not an exclusive mode. Canonical extra.xzgGroups, including an empty map, wins over the old marker. Active WK execution ownership and pinned native groups require release before conversion; historical execution snapshots are restored only when compatible with current node modes. See TESTING G3 for evidence and limitations.

## Verified supplement — 2026-12-05, G0–G2 shortcuts and virtual node capability

- Frontend 1.59.6 exposes command execution through extensionManager.command.
  `Comfy.Graph.GroupSelectedNodes` creates the official group. The installed
  extensionManager did not expose a public keybinding manager in the probe.
  WK uses an exact enabled-runtime capture of original Ctrl+G, not persisted
  official binding mutation. With WK JS blocked in a disposable browser,
  original native Ctrl+G worked; with WK active, WK Ctrl+G and official
  Ctrl+Shift+G each created their own kind, one per press. Held-key repetition
  suppressed. Editable and settings input contexts are excluded.
- Native group ID survived native graph serialization/reload on 1.59.6.
  A minimal frontend-only LiteGraph node with isVirtualNode=true and a
  properties config registered, serialized and reloaded; graphToPrompt
  excluded it from the execution payload. G4 can use this verified native
  capability; node lifecycle, reference identity and plan runtime still
  require implementation and acceptance.
- See TESTING G0–G2 for actual runtime, gesture and small-zoom hit checks.

## Verified supplement — 2026-12-05, P3 native job identity and scheduler

- Frontend v1.59.6 `src/scripts/app.ts` queuePrompt passes its supplied
  queueNodeIds array into `api.queuePrompt` partialExecutionTargets;
  actual PC1 probe observed the identical object, even with two concurrent
  identical-target requests processed out of submission order. Native
  app.queuePrompt returns boolean; API response owns prompt_id. The scoped
  WK observer reads the exact owned response, forwards foreign calls and
  restores its temporary wrapper; it is not a permanent global hook.
  Unknown wrapper/runtime changes require fresh compatibility evidence.
- Frontend v1.59.6 `src/scripts/api.ts` queuePrompt returns parsed response
  and serializes partial_execution_targets. Core 0.46.0
  `GET /api/jobs/{id}` exposes actual status and execution timing; its
  targeted `POST /api/jobs/{id}/cancel` returns cancellation acceptance.
  P3 verifies terminal success before sequential submission and preserves
  foreign queue entries. Removed pending jobs can return 404, while a running
  interrupted job was observed as cancelled. Never infer success/cancel from
  global queue emptiness.
- Native numeric control on this actual build: PrimitiveInt fixed 71/71,
  increment 71/72 and randomize changed between two partial submissions.
  `src/core/graph/widgets/valueControlWidgets.ts` before/afterQueued
  implementation is version-sensitive. P3 native policy preserves native
  hooks; explicit integer policy updates only the owned serialized payload
  plus validated workflow widget snapshot, leaving live widgets unmodified
  by the explicit override. Actual image samplers and explicit subgraph
  seeds remain outside P3 CPU proof.
- Actual workflow switch during delay halts the old plan; graph/workflow/group
  identity plus output-target checks protect subsequent submissions. See
  [TESTING.md](TESTING.md) P3 for measured 100 real jobs, pending/running
  targeted cancellation, native control and third-party compatibility.

## Verified supplement — 2026-12-05, P2 shared geometry and paint

- Target Frontend 1.59.6 native graph lookup `getNodeById(stringId)` resolves
  root numeric IDs as tested by the P1 arithmetic button regression.
  Use member-ID lookup for output resolution; retain the portable scan for
  graph implementations without the lookup.
- The same `nodeVisualBounds` and native centre-point containment rule
  drive both the shared geometry observations and explicit gesture commits.
  Graph identity/version/count are useful hints but cannot be relied on
  alone for extension-driven geometry changes. Retain bounded observation
  (160 ms) to detect direct position mutation, replacement, and visual
  bounds changes; real A -> B transfer and deletion passed in Legacy and
  Nodes 2.0. No new prototype hooks, private layout-store dependency,
  spatial index dependency, or periodic group serialization.
- Geometry and paint caches are transient derivations, never another
  workflow persistence authority. Keep real pointer/viewport hit checks
  each frame, even while paint is skipped; active animations still update.
  Static unchanged member/style recalculation count fell to zero in the
  measured idle/hover cases. See [TESTING.md](TESTING.md) for exact measurements
  and limits. Native disk Save/F5 and official history/conversion regressed
  successfully on the tested version.

## Verified supplement — 2026-12-05, P1 native group execution

- [SubgraphNode.ts v1.59.6](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/lib/litegraph/src/subgraph/SubgraphNode.ts):
  SubgraphNode isVirtualNode is true while isSubgraphNode() is also true.
  Resolve native subgraph descendants before filtering ordinary virtual
  leaves; use instance-path execution IDs, not local IDs or graph UUIDs.
  Real subgraph target 9:8 submitted and produced 393; shared definitions
  may have distinct execution paths per instance.
- [useCoreCommands.ts v1.59.6](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/composables/useCoreCommands.ts)
  and [extensionTypes.ts v1.59.6](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/types/extensionTypes.ts):
  the native selected-output command resolves targets then calls native
  app.queuePrompt with queueNodeIds. Actual 8190 supports the command
  capability and preserves node/group selection with direct target options.
  The native app queue return boolean is not a job ID; its busy early false
  may mean an item is already added to the queue. P1 never retries or
  infers a prompt ID. Production identity correlation is P3 scope.
- The PC1 installed LG GroupExecutor web/queue_utils.js:73-89 discards
  api.queuePrompt's third argument, confirmed by local source inspection.
  Actual LG registration names: GroupExecutor, GroupExecutorQueueManager,
  GroupExecutorUI, GroupExecutorSender. Exact guard prevented all submission
  while loaded. Actual rgthree app/API wrappers forwarded native targets
  in 8191 compatibility test. The app.extensions compatibility accessor is
  used only for the read-only legacy conflict guard; no global override.
- Known native frontend issue at this version: converting connected
  ComfyMathExpression Autogrow node into native subgraph emits
  NullGraphError in autogrowInputDisconnected -> ComfyNode.getInputLink.
  Reproduced with 157 WK modules suppressed and manager absent in a
  browser-only control; not a WK group execution regression.
  A valid subgraph with external formula dependency passed without errors.
  Do not repair Core/Frontend inside WK or generalize beyond this version.

See [TESTING.md](TESTING.md) P1 entry and local validation reports.

## Verified supplement — 2026-12-05, Core 0.46.0 / Frontend 1.59.6

**Scope:** WK Groups V2 P0, CPU arithmetic only, current WorkspaceKit 0.2.6
(baseline 163e05f). Runtime system_stats verified the versions and CPU device.
Existing test package Junctions were preserved; only user/input/output/temp
arguments pointed to a new physical validation directory. No production service
was started and no dependencies were changed.

- [Frontend app.ts v1.59.6](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/scripts/app.ts):
  app.queuePrompt accepts {queueNodeIds} as its third argument and retains
  native queue/widget lifecycle. The real browser test submitted explicit
  single and multiple output IDs, and the HTTP response contained a prompt_id.
  app.queuePrompt returned true (boolean), not that ID. The promptQueueing and
  promptQueued events expose requestId, but not prompt_id. Browser test response
  observation is **test instrumentation**, not a proven production correlation
  adapter; do not infer ownership from a globally empty queue or first event.
- [Frontend api.ts v1.59.6](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.59.6/src/scripts/api.ts):
  api.queuePrompt forwards partialExecutionTargets as partial_execution_targets
  and returns the backend response. Prefer native app lifecycle for P1; a
  scheduler's request-to-prompt identity bridge remains a separate acceptance gate.
- [Core server.py v0.46.0](https://github.com/Comfy-Org/ComfyUI/blob/v0.46.0/server.py):
  partial_execution_targets restricts output targets while preserving dependencies.
  In a real numeric graph, A-only and B with cross-group dependency produced
  precisely their requested outputs; union A+C did not execute B. Identical
  A+C parameters reused all six required nodes from cache and still returned
  both outputs; a changed integer invalidated the corresponding chain.
- Targeted cancellation: GET /api/jobs/{job_id} and POST /api/jobs/{job_id}/cancel
  are available in the target runtime. In a real 1,800-node arithmetic load,
  the designated pending job was removed, the designated running job was
  interrupted, and a third queued job completed with value 155. Unknown and
  terminal job cancellation returned false. Do not use global interrupt for
  routine scheduler cancellation.
- WebSocket prompt_id-specific success/error/cached events and /history/{id}
  were observed for real jobs. A divide-by-zero error did not prevent a later
  independent job from succeeding. Numerical parameter mutation proved cache
  invalidation, not every Seed/Control After Generate widget behavior.
- Current WK 0.2.6 single-group entry, without optional rgthree, correctly
  selected a native output node and returned the expected result. The existing
  frontend is not replaced by this P0. Subgraph execution IDs, optional wrapper
  conflicts, production request identity and full widget lifecycle remain to
  be verified before claiming the corresponding upgrades.

Evidence and repeatable commands: see 2026-12-05 entry in [TESTING.md](TESTING.md).
These observations do not establish compatibility with other Core/Frontend versions.

## Verified supplement — 2026-10-08, ComfyUI 0.38.0 / Frontend 1.53.10

**Scope:** Canvas Groups workflow metadata lifecycle and dirty/undo/save integration.
The older 1.45.20 drawing/geometry facts below have **not** been automatically
promoted to 1.53.10. This supplement is independently supported by the 8190
runtime tests and the version-tagged official source:

- [ChangeTracker.ts at v1.53.10](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.53.10/src/scripts/changeTracker.ts):
  `captureCanvasState()` clones `app.rootGraph.serialize()`, compares workflow
  `extra` (except viewport `ds`), pushes undo and updates modified state.
  A plain repaint/graph `change()` is **not** a substitute for an explicit
  state capture after a WorkspaceKit-only group metadata edit. During an active
  transaction or graph loading, the tracker guards against capturing a partial
  state. The active-workflow tracker is the only valid owner.
- [Workflow Service at v1.53.10](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.53.10/src/platform/workflow/core/services/workflowService.ts):
  official Save/Save As uses the Workflow Store and ChangeTracker preparation;
  workflow switching handles draft capture and activation. Saving exclusively
  through a `graphToPrompt` wrapper is insufficient for the official Save path.
- [Extension lifecycle at v1.53.10](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.53.10/docs/extensions/core.md):
  `init()` is an early extension lifecycle stage; the `setup()` stage runs
  later, and `beforeConfigureGraph`/`afterConfigureGraph` apply to loads.
  WorkspaceKit now installs its group core via idempotent `init()` with a
  `setup()` fallback, while the remaining root-only `LGraph.configure`
  compatibility hook is still separately regression-tested.
- **Observed failure before the fix:** global `LGraph.serialize` injected
  current overlay groups into a foreign graph and erased saved groups when UI
  projection was temporarily empty. New real-page regression first failed on
  both conditions, then passed after making `graph.extra.xzgGroups` canonical.
  ComfyUI's official Save → disk → F5 → official Open, Undo/Redo and A/B
  workflow-switching tests also passed at `:8190`. See `docs/TESTING.md`.

Do **not** generalize this supplement to a different frontend release or use
it to justify returning to multi-authority graph/node/local backup writes.

**How to extract more cheaply than grep:**

```bash
python -c "
s=open('api-DzWNw5Ki.js',encoding='utf-8').read()
i=s.find('functionNameToFind(')
print(s[i:i+400])
"
```

---

## 1. Draw order — why nodes sit above groups

Two canvases. `drawFrontCanvas()` draws the background canvas first, then nodes:

```js
drawFrontCanvas(){ ... if(this.bgcanvas==this.canvas)this.drawBackCanvas();
  else{ ... ctx.drawImage(this.bgcanvas,0,0,...) }
  ... for(let n of visible_nodes){ ctx.save(); ...; this.drawNode(n,ctx); ctx.restore() }
  ... this.onDrawForeground?.(ctx,this.visible_area) ... }
  this.onDrawOverlay?.(ctx) ...
```

Groups are drawn inside `drawBackCanvas()`, **before** `onDrawBackground`:

```js
drawBackCanvas(){ ... this.graph._groups.length&&this.drawGroups(bgcanvas,ctx),
  this.onDrawBackground?.(ctx,this.visible_area), ... this.drawConnections(ctx) ... }
```

**Consequences:**

| Hook | When | Relative to nodes |
| --- | --- | --- |
| `drawGroups` (native groups) | in `drawBackCanvas` | below |
| `onDrawBackground` | in `drawBackCanvas`, right after groups | below |
| node loop | in `drawFrontCanvas` | — |
| `onDrawForeground` | in `drawFrontCanvas`, after nodes | above |
| `onDrawOverlay` | after everything, outside the graph transform | above |

So **`onDrawBackground` is the only hook that renders beneath nodes** — WK's
group body fill, frames, shadows and animations now hook it through
`setupBackgroundRenderer()` / T-042.

A native group's title being covered by a node is therefore **native behaviour**,
not a defect.

`drawGroups` also halves alpha for all groups:

```js
drawGroups(e,t){ ... t.save(),t.globalAlpha=.5*this.editor_alpha; ...
  for(let e of n) overlapBounding(this.visible_area,e._bounding)&&( ... e.draw(this,t)); t.restore() }
```

---

## 2. Node membership in a group — centre point, not a percentage

```js
recomputeInsideNodes(e=100,t=new Set){ ...
  for(let e of n) containsCentre(this._bounding,e.boundingRect)&&(this._nodes.push(e),a.add(e)); ... }

function containsCentre(e,t){ return isInRect(t[0]+t[2]*.5, t[1]+t[3]*.5, e) }
```

**A node belongs to a group iff its centre point is inside the group's bounds.**
It is a boolean test — there is no area-overlap percentage anywhere in this path.
A node may hang far outside the frame and still be a member; a node may overlap
heavily and not be one.

Group-in-group nesting uses **full containment** instead:

```js
function containsRect(e,t){ let n=e[0]+e[2],r=e[1]+e[3],i=t[0]+t[2],a=t[1]+t[3];
  return !(e[0]===t[0]&&e[1]===t[1]&&n===i&&r===a) && e[0]<=t[0]&&e[1]<=t[1]&&n>=i&&r>=a }
```

Note the leading inequality: an exactly-equal rect is **not** contained, so a
group never nests inside itself.

> Both a "more than 1/4" and a "90–95%" guess were recorded in discussion before
> this was checked. Both were wrong. Check here first.

---

## 3. Hit-test order on mouse down — nodes win

```js
processMouseDown(e){ ...
  let o = t.getNodeOnPos(e.canvasX,e.canvasY,this.visible_nodes) ?? void 0; ...
  if(e.button===0&&!n.isDouble) this._processPrimaryButton(e,o); ... }
```

The node lookup happens **before** any group consideration, and the resolved node
is passed into `_processPrimaryButton`. Groups are only reached when no node was
hit — `_getPositionableOnPos` falls through to
`this.graph?.getGroupTitlebarOnPos(e,t)` last, after IO nodes and reroutes.

Group hit tests, newest-group-first:

```js
getGroupOnPos(e,t){ for(let n=this._groups.length-1;n>=0;n--){ let r=this._groups[n];
  if(r.isPointInside(e,t)) return r } }
getGroupTitlebarOnPos(e,t){ for(let n=this._groups.length-1;n>=0;n--){ let r=this._groups[n];
  if(r.isPointInTitlebar(e,t)) return r } }
```

Resize corner and point-inside test:

```js
isInResize(e,t){ let n=this.boundingRect,r=n[0]+n[2],i=n[1]+n[3];
  return e<r&&t<i&&e-r+(t-i)>-LGraphGroup.resizeLength }
isPointInside(e,t){ return isInRect(e,t,this.boundingRect) }
```

**Rule to mirror: node first, group second.** A WK overlay element with
`pointer-events:auto` inverts this and steals the click — the T-041 defect.

Group geometry constants: `minWidth=140`, `minHeight=80`, `resizeLength=10`,
`padding=4`, `defaultColour='#335'`.

---

## 3b. Pointer capture during a node drag — which events a third party still sees

Verified by direct measurement on the live test package (2026-08-05), not from
the bundle: instrument `document` capture-phase listeners for all five names,
drag a node, and count.

LiteGraph takes pointer capture on the node's `pointerdown` and calls
`preventDefault` on the gesture. Observed counts on `document` (capture phase),
with `hasPointerCapture(1) === true` throughout the drag and a
`setPointerCapture(1)` / `releasePointerCapture(1)` pair bracketing it:

| event | during the drag | on release | after release |
| --- | --- | --- | --- |
| `pointermove` | fires (target `CANVAS`, `buttons:1`) | – | fires |
| `mousemove` | **0** | – | fires again |
| `pointerup` | – | **1** (target `CANVAS`, `buttons:0`) | – |
| `mouseup` | – | **0** | – |
| `pointercancel` | – | 0 (normal release) | – |

Two consequences for any extension that wants to follow a native node drag
without taking it over:

1. **Listen on the pointer family for both motion and teardown.** The
   compatibility mouse events are suppressed for the drag's whole duration and
   resume the instant the button is released — the exact inverse of what a
   follower needs. A `mouseup`-based teardown never runs at all.
2. **Assume more than one end signal.** A release can deliver `pointerup` and
   then a trailing move; an interruption delivers `pointercancel` instead. Make
   teardown idempotent rather than picking one event and trusting it.

Both mistakes were live WK defects — see CANVAS_GROUPS_MAP "Drag & resize" and
`entry/canvas-groups/drag-teardown.js`.

---

## 4. Ignore (bypass) and mute (never) visuals

Opacity is applied per node while drawing:

```js
getNodeModeAlpha(e){ return e.flags.ghost ? .3
  : e.mode===B.BYPASS ? .2
  : e.mode===B.NEVER  ? .4
  : this.editor_alpha }
```

Background colour is replaced only for bypass:

```js
get renderingBgColor(){ let e=this.bgcolor||this.constructor.bgcolor||Q.NODE_DEFAULT_BGCOLOR,
  t={opacity:Q.nodeOpacity,lightness:Q.nodeLightness};
  return me(this.mode===B.BYPASS ? Q.NODE_DEFAULT_BYPASS_COLOR : e, t) }
```

```js
NODE_DEFAULT_BYPASS_COLOR = `#FF00FF`
```

| State | Mode | Colour | Alpha |
| --- | --- | --- | --- |
| Ignore / bypass | `BYPASS` (4) | `#FF00FF` magenta replaces bg | `.2` |
| Mute / disable | `NEVER` (2) | unchanged | `.4` |
| Ghost | — | unchanged | `.3` |
| Normal | `ALWAYS` (0) | unchanged | `editor_alpha` |

**The magenta is theme-overridable in name only — read `NODE_DEFAULT_BYPASS_COLOR`,
not `NODE_BYPASS_BGCOLOR`.** `NODE_BYPASS_BGCOLOR` is the name that appears in the
theme colour-palette schema, so it looks like the right source, but the node
rendering path above reads `NODE_DEFAULT_BYPASS_COLOR` and ignores it. Measured on
the live page (2026-08-05, T-038):

```
LiteGraph.NODE_BYPASS_BGCOLOR       = '#cba6f7'   ← lavender, theme value, UNUSED by drawNode
LiteGraph.NODE_DEFAULT_BYPASS_COLOR = '#FF00FF'
bypassed node .renderingBgColor     = 'hsla(300, 100%, 50%, 0.9)'   ← i.e. #FF00FF
app.canvas.getNodeModeAlpha(node)   = 0.2                            ← confirms the table above
app.extensionManager.setting.get('Comfy.ColorPalette') = null        ← not a usable source
```

Reading `NODE_BYPASS_BGCOLOR` first made a bypassed WorkspaceKit frame lavender
while the nodes inside it went magenta. Anything that must match a bypassed node's
colour should read `NODE_DEFAULT_BYPASS_COLOR` first and treat
`NODE_BYPASS_BGCOLOR` only as a fallback for builds lacking it.

Mode values used in WK: `MODE_ALWAYS = 0`, `MODE_BYPASS = 4`; mute/never is `2`.

---

## 5. Node rendering mode — nodes are canvas pixels, not DOM

```js
vueNodesMode = !1
```

Default off in this build, so nodes render through `drawNode()` onto the canvas.
Where `vueNodesMode` is true, node layout comes from a layout store
(`U.getNodeLayoutRef`, `U.querySlotAtPoint`) instead of `boundingRect`.

**Do not assume DOM nodes.** Any WK feature that needs to be under a node must
draw on the canvas. Any feature that hit-tests nodes must use
`graph.getNodeOnPos(x, y, nodes, margin)` in canvas coordinates, not
`document.elementFromPoint`.

---

## 6. Group colour identity

Native group colours come from `LGraphCanvas.node_colors[*].groupcolor`. WK reads
this live palette (`readNativeGroupColorPresets()` in
`entry/canvas-groups/native-color-compat.js`) rather than shipping its own hues,
so a converted group keeps the exact hex a native group would have. This is what
lets rgthree's colour filters and WK ⇄ native conversion agree on identity.
WK's own `GROUP_COLOR_PRESETS` is a fallback for frontends exposing fewer than
ten valid entries.

### The palette, measured (2026-08-06)

Nine entries, in `Object.keys` order — which is the order the native right-click
colour submenu shows:

| # | key | `groupcolor` | expanded |
|---|---|---|---|
| 1 | `red` | `#A88` | `#aa8888` |
| 2 | `brown` | `#b06634` | — |
| 3 | `green` | `#8A8` | `#88aa88` |
| 4 | `blue` | `#88A` | `#8888aa` |
| 5 | `pale_blue` | `#3f789e` | — |
| 6 | `cyan` | `#8AA` | `#88aaaa` |
| 7 | `purple` | `#a1309b` | — |
| 8 | `yellow` | `#b58b2a` | — |
| 9 | `black` | `#444` | `#444444` |

Two things this settles:

**There is no tenth "no colour" entry.** The `No color` item in the native
submenu is not a colour — it is an operation that **deletes the colour field**.
A group with no `color` serializes without the key at all
(`{"id":-1,"title":"probe","bounding":[...],"flags":{}}`) and falls back to
`#333` with an `#AAA` title. Anything counting native colours gets nine.

**Five entries are three-digit shorthands** whose channels all sit between
`0x88` and `0xAA`. `red`/`green`/`blue`/`cyan` are therefore nearly
indistinguishable at swatch size, and sit oddly next to the four modern
six-digit entries. WK brightens them **for display only** — see
"Store native, paint bright (T-044)" in
[CANVAS_GROUPS_MAP.md](CANVAS_GROUPS_MAP.md).

A fresh `LGraphGroup` defaults to `color = '#3f789e'` (`pale_blue`).

---

## 6b. rgthree `matchColors` — what it actually accepts

`rgthree-comfy/src_web/comfyui/fast_groups_muter.ts` L150–176. The resolution is:

```
split on ","  →  trim, lowercase
  →  if LGraphCanvas.node_colors[word] exists, replace with its groupcolor
  →  strip "#", expand a 3-digit value to 6
  →  compare against the group's own color, same normalization
```

Three consequences for anything writing colours a user will filter on:

1. **A colour name and a hex are both valid** (`red`, `pale_blue`, `#a4d399`).
2. **An unrecognised word is treated as a hex, not rejected.** `other` becomes
   the colour `#other`, matches nothing, and **fails silently** — no error, no
   warning. So a swatch with no native colour name must offer its hex, never an
   invented label.
3. **A group with no colour is skipped entirely** (`if (!groupColor) continue`).
   A "no colour" group disappears from the Fast Groups list rather than
   appearing unfiltered.

Verified live: `red` resolves to `#aa8888` and matches a WK group carrying that
stored colour; the brightened display value `#d65151` does not match, which is
the check that proves WK never persists its display colour.

rgthree is MIT (Regis Gaughan III, 2023) — this is a behavioural description
read from its source, no code copied.

---

## 7. rgthree group-header toggles (third-party, for comparison only)

`rgthree-comfy/web/comfyui/feature_group_fast_toggle.js` draws its toggles as
`Path2D` shapes stroked/filled directly on the canvas (eye arcs plus seven
eyelash strokes for mute; a broken vs. continuous line for bypass), configured
through `group_header_fast_toggle.{enabled,toggles,show}`.

Because they are canvas paths and WK's group header is DOM, **the icons cannot be
reused directly** — this was evaluated and declined (see
`.dev-docs/CANVAS_GROUP_INTERACTION_PLAN.zh-CN.md` §7). rgthree is MIT
(Regis Gaughan III, 2023). Copying any implementation code would require a
`THIRD_PARTY_NOTICES.md` entry first.

---

## 8. Queue-time widget mutation and ChangeTracker dirty state

**Verified 2026-09-18 against current `Comfy-Org/ComfyUI_frontend` main
(commit `2e87e50fc498995991e42b6bb57282a881dda81e`).**

The official queue path has an observable public lifecycle:

```text
promptQueueing
  -> widget.beforeQueued / promoted controls
  -> graphToPrompt + backend queue request
  -> widget.afterQueued / promoted controls
  -> promptQueued
```

`ChangeTracker.init()` listens to `promptQueued` and calls
`captureCanvasState()`. Dynamic widget changes such as random/increment seed
can therefore become part of `activeState`, make official `workflow.isModified`
true, and emit `graphChanged` even when the user only pressed Run. This is
native behavior, not evidence by itself of a user-authored workflow edit.

`ChangeTracker.graphEqual()` compares node content while ignoring node-array
order, ignores `extra.ds` (viewport), and compares `links`, `floatingLinks`,
`reroutes`, `groups`, `definitions`, and `subgraphs`. WorkspaceKit's own
semantic save baseline mirrors that scope rather than serializing unrelated
top-level workflow metadata.

`ComfyApi` extends the browser `EventTarget`. A capture option on a listener
attached directly to that target does **not** provide a reliable way to jump
ahead of an earlier listener registered on the same target. WorkspaceKit must
therefore tolerate the official `promptQueued` listener running first and
emitting a nested `graphChanged` before the extension receives
`promptQueued`.

WorkspaceKit's rule is deliberately narrower than official `isModified`:
execution-only queue mutations may advance WorkspaceKit's effective clean
baseline only when the queue started semantically clean and no independent
graph change was observed. It never rewrites ChangeTracker, undo/redo, drafts,
or official `isModified`. Uncertain cases fail closed and remain dirty.

---

## Related documents

- [CANVAS_GROUPS_MAP.md](CANVAS_GROUPS_MAP.md) — where WK's group code lives
- [ENTRY_MAP.md](ENTRY_MAP.md) — where `entry.js` code lives
- `.dev-docs/CANVAS_GROUP_INTERACTION_PLAN.zh-CN.md` — the design decisions these
  facts drove (batch-scoped; expires with the batch)
