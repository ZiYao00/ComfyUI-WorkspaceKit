/**
 * WorkspaceKit Groups V2 — native partial execution boundary.
 * Core 0.46.0 / Frontend 1.59.6: app.queuePrompt(0, 1, {queueNodeIds}).
 * No graph/selection mutations, prompt trimming, global hook, or retry.
 * Group membership remains owned by the canvas groups manager.
 */
const DISABLED_MODES = new Set([2, 4]); // LiteGraph NEVER / BYPASS
const LEGACY_LG_EXTENSIONS = new Set([
  "GroupExecutor", "GroupExecutorQueueManager", "GroupExecutorUI", "GroupExecutorSender",
]);
const idOf = (value) => value == null ? "" : String(value);
const area = (b) => Number(b?.w) * Number(b?.h);

function containsGroup(outer, inner) {
  return Boolean(outer && inner && area(inner) > 0 && area(outer) > area(inner)
    && inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.w <= outer.x + outer.w
    && inner.y + inner.h <= outer.y + outer.h);
}

export function resolveGroupQueueSelection(groupId, selectedIds = []) {
  const id = idOf(groupId);
  if (!id) return [];
  const selection = [...new Set(Array.from(selectedIds, idOf).filter(Boolean))];
  return selection.includes(id) && selection.length > 1 ? selection : [id];
}

/**
 * Only fully-contained descendants participate (same WK hierarchy rule).
 * Root node IDs and execution IDs are deduplicated separately, since two
 * instances of one subgraph can contain the same local node ID.
 */
export function resolveGroupExecutionTargets({ groups = {}, groupIds = [], graph } = {}) {
  const roots = [...new Set(Array.from(groupIds, idOf).filter(Boolean))];
  const memberIds = new Set();
  const includedGroups = new Set();
  for (const id of roots) {
    const group = groups[id];
    if (!group) continue;
    includedGroups.add(id);
    for (const [childId, child] of Object.entries(groups)) {
      if (containsGroup(group.bounds, child?.bounds)) includedGroups.add(childId);
    }
  }
  for (const id of includedGroups) {
    for (const member of groups[id]?.nodeIds ?? []) {
      if (member != null) memberIds.add(idOf(member));
    }
  }
  const targets = new Map();
  function visit(node, prefix, ancestors) {
    if (!node || DISABLED_MODES.has(node.mode)) return;
    const id = idOf(node.id);
    if (!id || id === "-1") return;
    const path = prefix ? prefix + ":" + id : id;
    if (node.isSubgraphNode?.()) {
      const subgraph = node.subgraph;
      if (!subgraph || ancestors.has(subgraph)) return;
      const next = new Set(ancestors);
      next.add(subgraph);
      for (const child of subgraph.nodes ?? subgraph._nodes ?? []) visit(child, path, next);
      return;
    }
    // A native SubgraphNode is virtual too; only skip ordinary virtual leaves
    // after expanding the subgraph instance above.
    if (node.isVirtualNode === true) return;
    if (node.constructor?.nodeData?.output_node === true) {
      targets.set(path, { executionId: path, node });
    }
  }
  // Native graph identity lookup avoids scanning all root nodes for every
  // hovered frame. Portable/legacy graphs without the lookup use one scan.
  if (typeof graph?.getNodeById === "function") {
    for (const id of memberIds) visit(graph.getNodeById(id), "", new Set([graph]));
  } else {
    for (const node of graph?.nodes ?? graph?._nodes ?? []) {
      if (memberIds.has(idOf(node?.id))) visit(node, "", new Set([graph]));
    }
  }
  return [...targets.values()];
}

/**
 * Native selected-output command presence is a capability gate. The older LG
 * plugin currently installed on PC1 discards api.queuePrompt's third arg;
 * reject the known conflict rather than allow a full-graph submission.
 * app.extensions is the target frontend's compatibility accessor; this
 * read-only guard is deliberately confined to the adapter.
 */
export function getGroupQueueAvailability(app) {
  if (Array.isArray(app?.extensions)
      && app.extensions.some((entry) => LEGACY_LG_EXTENSIONS.has(entry?.name))) {
    return "legacy-conflict";
  }
  if (typeof app?.queuePrompt !== "function"
      || !app?.extensionManager?.command?.commands?.some?.(
        (command) => command?.id === "Comfy.QueueSelectedOutputNodes")) return "unavailable";
  // The target frontend enqueues a request even when queuePrompt returns false
  // because another request is being processed. Refuse a known busy state
  // instead of submitting and then misreporting or automatically resubmitting.
  if (app.processingQueue === true) return "busy";
  return "available";
}

export async function submitGroupExecutionTargets(app, targets) {
  const executionIds = [...new Set((targets ?? []).map((target) => idOf(target?.executionId)).filter(Boolean))];
  if (!executionIds.length) return { status: "empty", executionIds };
  const availability = getGroupQueueAvailability(app);
  if (availability !== "available") return { status: availability, executionIds };
  // Preserve the native widget lifecycle and Core dependency/cache resolution.
  // The boolean is not a prompt_id or a terminal execution result.
  const result = await app.queuePrompt(0, 1, { queueNodeIds: executionIds });
  return { status: result === true ? "submitted" : "unconfirmed", executionIds };
}
