# Changelog

## 0.3.0 - 2026-12-06

Public beta / PC2 acceptance candidate. PC1 Core 0.46.0 / Frontend 1.59.6 passed the CPU and browser regression gates. Real GPU sampling and PC2 target-version acceptance remain pending.

### Removed

- Retired the unreleased WK Theme editor and its runtime, storage API, and shortcut. Native ComfyUI palettes and user.css remain untouched; existing theme JSON is recoverable from the pre-retirement Git snapshot or preserved local assets. WK panel appearance and Layout remain available.

### Added

- Added the WK Group Execution Plan frontend-only node, with persistent ordered and union steps, repeats, delays, loops, native/scoped integer controls, exact job identity tracking and targeted stop. Search for WK Group Execution Plan / 编组执行计划. Plans save with the workflow, while runtime status remains browser-session only; no automatic resume. The standalone plan panel is retired. Explicit seed strategies are limited to supported root integer controls. Verified on Core 0.46.0 / Frontend 1.59.6 with actual CPU arithmetic and image outputs.
- Unified WK group shortcuts and gestures: Ctrl+G creates a WK group, Ctrl+Shift+G creates a native group, click/Ctrl-click/Alt-click defaults to bypass/mute/off, double-click selects contents, and right-click opens settings. Shared execution-mode ownership preserves overlapping group member modes.
- Native and WK groups can coexist and convert selected/all frames in either direction, preserving WK logical IDs, compatible archived styles, native geometry/color and official Undo/Redo. Unsafe active or pinned conversion is refused.

- Integrated **Layout V2** into the main plugin with one pure Layout Engine, stable `workspacekit.layout.*` commands, visual-bound alignment, three-item distribution, non-negative fixed spacing, logical node-size matching, one-transaction apply/rollback, a WorkspaceKit-UI-Kit panel, and a compact eight-command topbar.
- Added WorkspaceKit Group LayoutTargets so Groups can participate in alignment, distribution, and fixed spacing together with normal/collapsed Nodes; group-controlled nodes are de-duplicated and Group/member movement shares one rollbackable transaction plan.

### Changed

- Groups V2 uses native partial execution for single and union group targets, including nested frames and subgraph output paths, instead of temporary canvas selection or an optional third-party queue helper. Known legacy LG queue conflicts are blocked before submission.
- Shared geometry observation, affected-group reconciliation and static paint invalidation reduce redundant canvas-group work while preserving existing membership, selection, animation and workflow persistence contracts.

- Relicensed ComfyUI WorkspaceKit from MIT to **GNU GPL version 3 only (GPL-3.0-only)** as the foundation for merging WK Layout and WK Theme into the main plugin. Existing third-party components retain their original compatible license notices and attribution.
- Unified Layout no longer uses the former NodeAligner Shadow-DOM command bridge, standalone/Vendor UI, legacy floating toolbar modes, or permanent canvas polling. Old presentation preferences are mapped non-destructively to the new topbar preference, and old standalone Layout sidebar registrations are suppressed at runtime without deleting their plugin files. The retired standalone Theme is not an active dependency; WorkspaceKit no longer manages its sidebar registration.

### Fixed

- Running an otherwise clean workflow no longer makes WorkspaceKit show a false Save requirement solely because ComfyUI's queue-time widgets (for example random/increment seed) changed serialized workflow state. The Workflows > Open Save action and floating top-bar Save now share one queue-aware semantic dirty baseline; clean persisted workflows keep the top-bar Save visible but disabled, while real manual edits and never-saved workflows remain actionable.
- Synchronized Workflows > Open after the floating top-bar Save command completes, so the active workflow's unsaved marker and duplicate Save action disappear immediately after a successful save instead of remaining clickable with stale WorkspaceKit dirty state.

## 0.2.6 - 2026-08-08

### Added

- Added a streamlined selector for merged family-plugin tabs. It lists every
  registered plugin, identifies the active plugin with a theme-coloured
  triangle, and opens the selected plugin directly.
- Added reversible WorkspaceKit/native canvas-group conversion safeguards,
  together with follow-up group interaction improvements.

### Changed

- Refined workflow history pinning, Browse scrolling, active-trail contrast,
  folder dissolve/flatten handling, and create-feedback behaviour.
- Improved node and template management, including atomic node-library writes
  under concurrent updates.
- Updated the WK Chinese product name, bilingual README editions, preview
  covers, screenshots, and demonstration GIFs.

### Fixed

- Restored predictable canvas context-menu ordering and protected module-goal
  parsing.
- Repaired top-level folder dissolve metadata handling and automatic naming.

### Notes

- This remains a public beta release. Back up important workflows, settings,
  node favourites, and templates before using it in a production ComfyUI
  installation.

## 0.2.5 - 2026-08-01

### Internal

- Modularized `entry/entry.js` in seven verified splits (12,178 → ~7,900 lines):
  extracted `ui/styles.js`, `core/fallback-strings.js`, `ui/dialogs.js`,
  `core/search-scoring.js` + `nodes/search.js`, `ui/panel-appearance.js`,
  `integrations/official-node-adapter.js`, and `nodes/drag-drop.js`. Fixed a
  temporal-dead-zone regression from the dialogs split and consolidated the docs
  to reduce per-change update burden. No user-visible behavior change.

- Added a dependency-free `npm test` entry point and GitHub Actions contract
  workflow. It runs 65 JavaScript contracts, 3 Python service contracts, and
  release-version consistency checks; browser acceptance remains separate.

- Hardened workflow trash persistence with atomic manifest replacement,
  backup generation, operation journaling, compensation, and interrupted
  operation recovery. Real test-package acceptance now covers delete, restore,
  system recycle-bin transfer, and empty-trash confirmation.

### Documentation

- Reworked the Chinese README around the unified workspace concept and clarified
  that the project is developed with Codex (ChatGPT) for a non-programmer
  designer maintainer.
- Synchronized English README metadata, public installation guidance, current
  limitations, and Preview screenshot references.
- Updated the README audit checklist, bilingual screenshot media guides,
  bilingual roadmaps, architecture naming, and third-party notices.
- Kept `workspace2` references where they identify compatibility storage keys,
  runtime identifiers, or historical test evidence.

### Changed

- Changed Ctrl/Cmd+click on a folder/group disclosure triangle to collapse (or
  expand) only the siblings at that same level, in the Workflows, Templates, and
  Nodes-favorites panels. It previously collapsed the clicked branch and all of
  its descendants; now descendants keep their own expanded state. The official
  node-category tree is unaffected.
- Added optional WorkspaceKit group body fill. The new `背景` control reuses the
  title-bar color, while its opacity is independent from the `标题栏` opacity;
  legacy groups keep their existing header color and opacity.
- Added the first reversible group-conversion archive layer. It records a
  detached, schema-versioned WorkspaceKit snapshot (including background
  fields) without activating native-group conversion yet.
- Delivered reversible WorkspaceKit/native group conversion for the current
  workflow, with preflight validation, archive preservation, rollback
  protection, reverse conversion, and recorded test-package acceptance.

## 0.2.4 - 2026-07-22

### Fixed

- Merge browser-registered virtual nodes with the cached official node library, so rgthree Bypass nodes remain searchable and can be used in favorites.
- Keep panel headers at a stable height when a long node-placement status is shown, with the full message available on hover.
- Restore visible search clear buttons across Workflows, Nodes, and Templates; `Esc` now clears a populated search box without closing the WorkspaceKit sidebar.
- Align the Templates sort menu with its toolbar button using the same fixed-position rule as Workflows and Nodes.

## 0.2.3 - 2026-07-22

### Added

- Added workflow copy from Browse, with locale-aware numbered names, safe collision handling, and no unintended Open-tab activation.
- Added template recycle-bin operations and portable WorkspaceKit data export/import with automatic backup before import.
- Added rgthree Fast Groups interoperability and focused regression contracts for workflow, template, shortcut, data, and canvas-group behavior.

### Changed

- Improved Browse-only workflow rename, cancellation, no-op detection, localized errors, and Open-tab state boundaries.
- Refined the canvas-group header action controls: scalable title-relative sizing, title-color icons, eye-off Ignore, balanced Disable, and centered SVG alignment.
- Strengthened node-cache isolation for installations that share an embedded Python runtime.

### Notes

- This remains a public beta release. The Registry publishing workflow is triggered by the `0.2.2` to `0.2.3` version change.

## 0.2.2 - 2026-07-20

Release-version governance and documentation synchronization.

### Changed

- Made `pyproject.toml` the authoritative package and Registry version source.
- Made the backend runtime version read that source instead of maintaining a second literal version.
- Added release-version validation and update tooling for future GitHub and Registry releases.
- Synchronized public-beta version status in the English and Chinese README files.

### Notes

- GitHub and Comfy Registry both publish version `0.2.2`; subsequent version changes are published automatically after the release gate passes.

## 0.2.1 - 2026-07-20

First Comfy Registry release of WorkspaceKit.

### Changed

- Published the public-beta package to the Comfy Registry as `comfyui-workspacekit`.
- Standardized the release version as `0.2.1` across package metadata, runtime reporting, and README status lines.
- Made `pyproject.toml` the runtime version source and added a release-version check/update script.

### Notes

- The product remains a public beta; the semantic release version does not imply a stable 1.0 release.

## 0.2.1-beta / 0.2.1b0 - 2026-07-08

Release documentation, version alignment, and public beta packaging update.

### Added

- Added refreshed English and Chinese README pages for the v0.2.1-beta feature set.
- Added public Roadmap documents for GitHub readers.
- Added screenshot/GIF placeholder documentation without broken image links.
- Added a clearer `0.2.1-beta` release target for GitHub releases and tags.

### Changed

- Updated package and runtime version strings to `0.2.1b0`.
- Updated project metadata to mention reusable node templates.
- Reworked README language around beta status, backup guidance, system trash behavior, and template data.
- Clarified shortcut documentation for Templates, Workspace2 groups, and group-ignore behavior.

### Notes

- This release is still a public beta, not a stable 1.0 release.
- GitHub screenshots, Comfy Registry metadata, and Manager metadata are still pending.

## 0.2.0-beta - 2026-07-08

Feature expansion from the early public beta into the unified Workspace2 sidebar.

### Added

- Added a unified Workspace2 sidebar entry with Workflows, Nodes, and Templates tabs.
- Added the Templates tab for saving selected connected nodes as reusable templates.
- Added `Alt+C` template saving.
- Added template groups, subgroups, search, sorting, drag-and-drop organization, context menus, and inline delete confirmation.
- Added recent workflow history with configurable open history count.
- Added a Workspace2 settings panel.
- Added Nodes2 first-screen loading from frontend-registered nodes.
- Added background `/object_info` completion and IndexedDB node caching for large node libraries.
- Added Windows recycle bin fallback for system trash operations.

### Changed

- Improved Workflows2, Nodes2, and Templates layout consistency.
- Improved list text size and row-density behavior across the three tabs.
- Improved Nodes2 fuzzy search, pinyin search, extension grouping, and node preview modes.
- Replaced several browser confirmation dialogs with inline confirmations.
- Improved Canvas Groups style settings, margins, shadows, presets, and shortcut handling.

### Fixed

- Fixed language-pack path issues after GitHub clone.
- Fixed template loading with empty JSON responses.
- Fixed template placement preserving relative node positions and links.
- Fixed template drag-and-drop into groups.
- Fixed search inputs triggering ComfyUI shortcuts.
- Fixed Windows system trash failures when `send2trash` is unavailable.

## 0.1.1-beta / 0.1.1b0 - 2026-07-07

Public beta cleanup and documentation release preparation.

### Added

- Added an English GitHub homepage README.
- Added `README.zh-CN.md` for the Chinese documentation.
- Added public beta status, first-use backup guidance, known issues, and system trash behavior notes.
- Added pinyin-pro to third-party notices.
- Added a license header to the bundled `entry/pinyin-pro.esm.js` file.

### Changed

- Changed the system trash implementation to use `send2trash`.
- Updated trash UI text from Windows-only wording to generic system trash wording.
- Clarified that Workspace2 is a public beta instead of a private test package.
- Added a short comment to `requirements.txt` explaining why `send2trash` is required.

## 0.1.0 - Initial public beta baseline

Initial Workspace2 release preparation.

### Added

- Workflows2 sidebar tab for official ComfyUI workflow-folder management.
- Nodes2 sidebar tab for node browsing, search, favorites, groups, and drag-to-canvas.
- Node favorite import/export with ComfyUI official bookmarks.
- Plugin trash and restore workflow.
- Folder and favorite-group personalization.
- Title2 node.
- Canvas group enhancement module.
- Chinese-first README and third-party notices.

### Notes

- This release is a public beta baseline, not a stable 1.0 release.
- The project is based on MIT-licensed upstream projects and includes explicit third-party notices.
