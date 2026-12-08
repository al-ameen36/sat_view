# Farm groups, colors, and bulk actions plan

## Goal

Let farms share a named group with an optional common color, while any farm — grouped or not — can keep an individual color override. Groups should also be usable as library and map filters, and the map should support modifier-key multi-selection for bulk group assignment and deletion without changing the farm-first analysis flow or introducing a backend.

## Locked decisions

- A farm belongs to zero or one flat group; no nested groups or many-to-many membership.
- Group color is optional. A group can exist purely as an organizational label.
- Color precedence is **farm color → group color → default amber**. A colored group paints every member the same color unless that farm deliberately overrides it.
- Individual farm colors work with or without a group, and survive being moved between groups.
- Deleting a group offers two explicit outcomes: keep its farms and make them ungrouped (the default), or delete the group and its member farms together.
- Group filters apply to both the farm library and the map. Analysis remains scoped to one farm; opening analysis for a farm outside the active filter resets the filter to **All farms**.
- Single and bulk selection are separate modes. A plain map click selects one farm; Ctrl-click (Windows/Linux) or Cmd-click (macOS) toggles farms into a bulk selection. A touch-friendly **Select farms** mode provides the same flow without a keyboard modifier.
- Bulk actions are limited to **move to group / remove from group** and **delete selected farms**. Bulk group changes preserve individual farm colors; bulk deletion removes only the selected farms after confirmation.
- Bulk selection is session-only. It clears when the group filter changes, analysis opens, a single farm is selected, or a new polygon is started.
- Groups persist in `farmsat.groups.v1`; farms remain in `farmsat.farms.v1`.
- No backend, sharing, nested groups, multi-group membership, or group-level analysis.

## Color resolution

```
displayColor(farm) = farm.color ?? groupById(farm.groupId)?.color ?? DEFAULT_FARM_COLOR
```

| Farm color | Group     | Group color | Result      |
| ---------- | --------- | ----------- | ----------- |
| set        | any       | any         | Farm color  |
| none       | grouped   | set         | Group color |
| none       | grouped   | none        | Default     |
| none       | ungrouped | —           | Default     |

- `DEFAULT_FARM_COLOR = '#f2c96d'` (current amber).
- Palette for groups and farms, plus a custom color input:
  - Lime `#c9ef7c`
  - Teal `#5fd0b5`
  - Sky `#73b7ff`
  - Violet `#b79bff`
  - Coral `#ff8f7a`
  - Rose `#f39ac7`
  - Sand `#d8c8a0`
  - Steel `#a9c0d6`
- Colors normalize to `#rrggbb`. Invalid stored colors become `null`.
- Color is never the only carrier of meaning: group names, swatch labels, and text labels remain available.

## Data model and persistence

```ts
interface FarmGroup {
  id: string; // GROUP-XXXXXXXX
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Farm {
  // existing fields
  groupId: string | null;
  color: string | null;
}

interface FarmDetails {
  name: string;
  owner: string;
  crop: string;
  groupId: string | null;
  color: string | null;
}
```

- Generate group IDs with the same crypto-UUID strategy as farms: `GROUP-XXXXXXXX`, checked against existing group IDs.
- Group names are required, trimmed, max 80 characters, and case-insensitively unique.
- `parseStoredGroups` validates shape, IDs, names, timestamps, and colors; skip unrecoverable entries instead of discarding the whole list.
- Extend `parseStoredFarms` so missing `groupId` / `color` become `null`; existing saved farms remain readable with no migration step.
- On load, clear memberships whose group no longer exists and write the normalized farms back. Orphaned farms become ungrouped.
- Group colors and farm colors are stored as hex strings or `null`. `null` on a group means “no group color”; `null` on a farm means “inherit”.
- Surface group storage failures alongside the existing farm storage warning; when storage is unavailable, groups and edits still work for the session.

## User experience

### Farm library

- Add a **Groups** filter row above the farm list:
  - **All farms**
  - **Ungrouped**
  - One chip per group with its color dot, name, and member count.
  - **New group** action.
- Use a `GroupFilter = 'all' | 'ungrouped' | groupId` state. Generated IDs start with `GROUP-`, so reserved literals cannot collide.
- Selecting a filter narrows the library list and the map to matching farms, then fits the map to their combined bounds.
- When a specific group filter is active, expose an **Edit group** action next to the filter row; open the group dialog in edit mode.
- Show the active filter outside the library as a compact map pill, e.g. `Viewing North Block · Show all`, so hidden farms are discoverable after the dialog closes.
- Farm rows show a color dot and group name. Search also matches group names.
- Counts distinguish “shown” from total; update the footer accordingly.
- Empty states cover no groups, no farms in a group, and no matching search results.

### Group dialog

- One reusable create/edit dialog with:
  - Name (required, unique, max 80).
  - Color picker with **No color**, palette swatches, custom hex/native color input, and a live preview.
  - Member count and a short explanation of inheritance: `Farms without their own color use this color.`
- Edit mode includes **Delete group**, which opens a dedicated delete confirmation.
- The confirmation shows the group name, member count, and up to three member farm names.
- If the group has members, offer two explicit radio choices, defaulting to the safe option:
  - **Keep member farms** — delete the group, detach its members, and keep each farm's own color.
  - **Delete member farms too** — permanently remove the group and every current member farm from this device. Existing exports are unaffected.
- The primary danger button reflects the choice: `Delete group` or `Delete group and N farms`.
- Cancel makes no changes. Initial focus stays on the keep-farms option to avoid accidental farm deletion.
- A group with no member farms skips the farm choice and only confirms group deletion.
- Status feedback:
  - Keep farms: `North Block deleted; 4 farms are now ungrouped.`
  - Delete farms: `North Block and 4 farms were deleted.`
- Deleting the active filter group resets the filter to **All farms**.
- Group creation does not require assigning farms immediately; assignment happens from the farm form.

### Farm form

- Add a **Group** select: `No group` plus every group, with a color dot per option.
- Add a **Farm color** control:
  - `Inherit group color` / `Use default` for `null`, depending on whether a group is selected.
  - Palette swatches, custom hex input, and a clear action.
  - Live effective-color preview with copy such as `Inherited from North Block` or `Overrides North Block`.
- Selecting a group never clears an existing farm color override; show that the override remains active.
- Moving a farm to **No group** keeps its individual color.
- `FarmDetails` carries `groupId` and `color` through add and edit saves.

### Map

- Resolve every polygon’s fill and stroke from `farm.color → group.color → default`.
- Keep the selected farm’s identity color recognizable:
  - Use a thicker, high-contrast selection stroke (white/accent halo) and increased fill opacity.
  - Bring the selected layer to the front.
  - Do not replace the fill with the selection accent.
- Keep the unsaved draft amber and dashed, independent of saved farm colors.
- Tooltips show farm name, ID, and group name, with an escaped color dot.
- When a group filter is active, fit the map to the filtered farms’ combined bounds. Selecting or analyzing a farm still fits that farm.
- If the selected or analyzed farm no longer matches the active filter (membership edit, group deletion), reset the filter to **All farms** instead of hiding the active farm.
- Clicking empty map space clears the single-farm selection as well as the bulk selection. Zooming and panning preserve them.

### Multi-select and bulk actions

- **Entering bulk mode**
  - On desktop, Ctrl-click (Windows/Linux) or Cmd-click (macOS) a farm polygon toggles that farm in the selection. One additive-selected farm uses the normal selected-farm strip; the bulk action bar appears only when two or more farms are selected.
  - A **Select farms** toggle in the map toolbar enables tap-to-toggle selection for touch and pointer users without a modifier key.
  - Farm library rows expose selection checkboxes as the keyboard-accessible path to the same selection. The library also offers **Select all shown** and **Clear**.
  - A plain farm click exits bulk mode and performs the existing single-farm selection. Ctrl/Cmd-clicking an already selected farm removes it; removing the last farm exits bulk mode.
- **Selection visuals**
  - Bulk-selected polygons keep their resolved color fill and gain a bright dashed or double outline with higher fill opacity.
  - Bring all selected layers to the front without changing their farm/group colors.
  - Single-selection styling remains distinct from bulk selection.
- **Bulk action bar**
  - Show a compact bar in the map activity stack and in the library while two or more farms are selected.
  - Contents: `N farms selected`, **Add to group**, **Delete**, **Clear**.
  - **Add to group** opens a menu with `No group` plus every group (color dot + name) and **New group…**. Choosing a group updates every selected farm in one batch and preserves each farm's individual color override.
  - **New group…** opens the group dialog; on save, the new group is assigned to the active selection.
  - **Delete** opens a shared bulk-delete confirmation showing the count and up to three farm names, with a warning that existing exports are unaffected.
  - After a group action or deletion, clear the bulk selection and update status, e.g. `4 farms moved to North Block.` or `3 farms deleted.`
- **Interaction rules**
  - Selecting a second farm enters bulk mode, closes the analysis panel, and clears `selectedFarmId`; one selected farm keeps the normal single-farm presentation.
  - Opening analysis, selecting a farm normally, changing the group filter, or starting a polygon clears bulk selection.
  - An unsaved draft may remain visible; the draft strip takes precedence above the bulk bar. Bulk actions never modify the draft.
  - Escape clears bulk selection when no dialog is open; the **Clear** button always works.
  - On mobile, the **Select farms** toggle remains visible while active, farm taps toggle selection, and the bulk bar wraps without horizontal overflow at 320 px.
- **Bulk deletion**
  - Delete only the selected farms; unrelated farms, groups, and the active source/scene state remain untouched.
  - Close analysis, the single-farm strip, context menu, and any edit-farm dialog that references a deleted farm.
  - If the active group filter becomes empty, fall back to **All farms**.

### Selected farm, analysis, and context menu

- Selected-farm strip: show the group name and resolved color dot alongside the farm ID and details.
- While bulk selection is active, replace the single-farm strip with the bulk action bar; selecting one farm or opening analysis restores the single-farm presentation.
- Analysis panel: include the group name in the farm identity line.
- Context menu: include the group name in its header. Right-click remains the context-menu gesture and must not be confused with Ctrl/Cmd-click multi-selection.
- Analysis, exports, and filenames remain farm-scoped; group filtering and bulk selection never change which farm is analyzed or exported.

### Exports

- CSV identity columns become `farm_id, farm_name, owner_or_manager, crop, group_id, group_name`.
- Metadata `farm` object gains:
  - `group: { id, name, color } | null`
  - `color`: the farm-level override (`null` when inherited)
  - `display_color`: the resolved color used on the map
- Keep export filenames unchanged to avoid breaking existing workflows.
- README updates: grouping/coloring feature bullets, group filter usage, color precedence, group deletion semantics (keep farms vs delete member farms), and the new CSV/meta fields.

## State and data flow

- New `useFarmGroups` hook: load/parse, add, update, delete, storage error.
- Extend `useFarms`:
  - `addFarm` / `updateFarm` accept `groupId` and `color`.
  - Add `clearGroupMembership(groupId)` for the keep-farms deletion path.
  - Add `assignGroup(ids, groupId)` for one-batch bulk group moves and ungrouping.
  - Add `deleteFarms(ids)` so group-and-farm and bulk deletion are single state/storage updates.
- `App` owns:
  - `groupFilter` state.
  - `groupById` lookup and resolved colors.
  - `visibleFarms` derived from the active filter.
  - `bulkSelectedIds: Set<string>` and a touch `selectionMode` flag, with toggle, clear, and prune helpers.
  - Group create/edit/delete handlers for both outcomes: detach farms or delete current members, then delete the group. Clean up analysis, selection, context menu, and open farm dialogs that reference deleted farms.
  - Combined storage warning text.
- `MapPicker` receives `selectedFarmIds`, `selectionMode`, and additive-click intent:
  - Reads `ctrlKey` / `metaKey` from the Leaflet click event.
  - Calls single-select on a plain click and toggle-select on an additive click.
  - Clears bulk selection on an empty-map click.
  - Styles single, bulk, and unselected layers differently.
- A shared bulk action bar renders on the map and in the library; the same `bulkSelectedIds` drives both.
- Pass `groups` and the filtered farms to `MapPicker`; pass the unfiltered farms plus group metadata to the library.
- Map fitting gets a filter key or focus value so it fits group bounds when the filter changes without fighting farm-selection fitting.

## Implementation steps

1. **Data layer**
   - Extend types in `src/types.ts`.
   - Add `src/groups.ts`: group ID generation, `parseStoredGroups`, color normalization/validation, palette, `DEFAULT_FARM_COLOR`, and `resolveFarmColor`.
   - Update `src/farms.ts` parsing for `groupId` / `color`.
2. **Persistence hooks**
   - Add `src/hooks/useFarmGroups.ts`.
   - Extend `src/hooks/useFarms.ts` details, group-detach behavior, batch `assignGroup(ids, groupId)`, and batch `deleteFarms(ids)`.
3. **App wiring**
   - Add group filter state, derived visible farms, group CRUD handlers for both deletion outcomes, dependent UI cleanup, orphan cleanup, filter reset rules, and combined storage errors.
   - Add bulk selection state, additive-click handling, mutual exclusion with analysis/single selection, and bulk action handlers.
4. **Shared controls**
   - Add `src/components/ColorPicker.tsx`, `src/components/GroupFormDialog.tsx`, and `src/components/DeleteGroupDialog.tsx`.
   - Add `src/components/BulkSelectionBar.tsx` for the shared map/library action bar.
   - Generalize `DeleteFarmDialog` to handle one or many farms, or add a matching bulk-delete confirmation using the same styling.
   - Extend `FarmFormDialog` with group and color fields.
5. **Library and map UI**
   - Add group filters, counts, color dots, group search, and management actions to `FarmLibraryDialog`.
   - Add library selection checkboxes, **Select all shown**, and the bulk bar in the library footer.
   - Add the active-filter pill, **Select farms** toggle, and group identity to `MapToolbar`.
   - Update `AnalysisPanel` and `FarmContextMenu` identity lines.
   - Update `MapPicker` color resolution, selection styling, tooltips, group fitting, empty-map clearing, and Ctrl/Cmd-click toggling.
6. **Exports and docs**
   - Extend `makeCsv` and `metaExtra` with group/color identity.
   - Update `README.md`.
7. **Styling and verification**
   - Add responsive styles for group chips, dialogs, color pickers, dots, and the filter pill.
   - Run the full verification matrix below.

## Edge cases

- Legacy farms with no group or color fields load as ungrouped/default.
- A group with no color leaves members on their farm color or the default.
- Clearing a group color immediately recolors non-overriding members.
- Deleting a group with **Keep member farms** detaches its farms, preserves farm-level colors, and resets an active matching filter.
- Deleting a group with **Delete member farms too** removes only its current members; ungrouped farms and other groups are untouched. Close analysis, selection, edit-farm, and context-menu state for deleted farms.
- A zero-member group skips the delete-farms choice and only confirms group deletion.
- Member count and names are recomputed when the confirmation opens; cancelling changes nothing.
- Moving a farm to another group keeps its individual color and updates its inherited color only when it has no override.
- Duplicate group names are rejected case-insensitively.
- Invalid stored group colors and orphaned memberships are normalized to `null`.
- A group filter pointing at a deleted/unknown group falls back to **All farms**.
- Analysis stays usable when filters change; conflicting states reset the filter instead of hiding the analyzed farm.
- Additive click toggles a farm on and off; a plain click collapses the bulk selection to one farm; clicking empty map space clears it and hides the bulk bar.
- Bulk selection is pruned after farm/group deletion and cleared by filter changes, analysis, single selection, or starting a new drawing.
- Bulk group moves preserve every farm's individual color; ungrouping also keeps individual colors.
- Bulk delete removes only selected farms, closes dependent analysis/selection/edit/context-menu state, and falls back to **All farms** if the active filter empties.
- Group deletion with member farms clears those IDs from any active bulk selection.
- Ctrl/Cmd-click must not open the context menu. On macOS, Cmd-click is the supported additive gesture; Ctrl-click may remain the OS secondary click.
- The touch **Select farms** mode must not block map panning, pinch zoom, or the single-farm click flow when inactive.
- **Select all shown** applies only to farms currently matching the active group filter and search.
- Dialog focus handling, Escape/backdrop close, and keyboard group selection follow existing dialog patterns.

## Verification

- Create a group with a color; reload and confirm it persists under `farmsat.groups.v1`.
- Assign farms to a group: members with no farm color use the group color; a farm override stays different.
- Set a color on an ungrouped farm; confirm it renders and survives reload.
- Recolor a group: non-overriding members update, overriding farms do not.
- Rename a group: library, map tooltip, selected strip, analysis, and exports update; duplicate names are rejected.
- Filter by **All farms**, **Ungrouped**, and each group: library counts, map polygons, and combined-bounds fitting match.
- Delete a group with **Keep member farms**: farms survive, become ungrouped, keep individual colors, and the filter resets.
- Delete a group with **Delete member farms too**: the group and only its current member farms disappear, storage updates, and analysis/selection/edit/context-menu state for those farms closes; other farms remain.
- Delete an empty group and cancel both deletion confirmations; confirm no farms or groups change on cancel.
- Ctrl-click and Cmd-click multiple farm polygons; verify each toggles on/off, the count and bulk bar update, and the selected polygons are visually distinct without losing their farm/group colors.
- Plain-click a farm and click empty map space; confirm bulk selection collapses or clears as specified.
- Enter bulk mode with the touch **Select farms** toggle at desktop and mobile sizes; confirm taps toggle farms, pan/pinch still work, and Escape/Clear exits.
- Select farms via library checkboxes, **Select all shown**, and **Clear**; confirm keyboard operation works and hidden filtered farms are not selected.
- Bulk **Add to group** and **No group**: confirm one batch update, preserved individual colors, group-color inheritance, and the expected status message.
- Bulk **New group…**: confirm the new group is created and assigned to the active selection.
- Bulk **Delete**: confirm count/names, cancel path, only-selected deletion, storage update, dependent UI cleanup, and filter fallback when the group empties.
- Confirm bulk selection clears on group-filter change, analysis, single selection, and new drawing, and is not restored after reload.
- Verify map selection contrast for every palette color, plus the unsaved draft styling.
- Verify CSV `group_id` / `group_name` columns and metadata group/color fields.
- Verify desktop plus 390 px and 320 px layouts with no overflow, and no browser console errors.
- Re-run existing farm, delete, context-menu, source-selector, and selected-strip regressions.
- Run `pnpm run format`, `pnpm run format:check`, `pnpm run typecheck`, `pnpm run build`, and `git diff --check` with no errors or warnings.

## Acceptance criteria

- Groups can be created, edited, recolored, filtered, and deleted with either keep-farms or delete-farms behavior.
- Group deletion never affects farms outside the group.
- Farms in the same colored group share that color unless individually overridden.
- Ungrouped farms can still carry their own color.
- Farms can be multi-selected with Ctrl/Cmd-click or the touch Select mode, then moved to a group, ungrouped, or deleted in bulk.
- Bulk actions affect only the current selection, preserve individual colors when regrouping, and cannot delete farms without confirmation.
- Group identity and resolved colors appear consistently in the library, map, selection UI, and exports.
- Existing farm-first analysis behavior and all prior regressions continue to pass.

## Out of scope

- Group-level scene search, analysis, or exports.
- Nested groups, multiple groups per farm, drag-and-drop assignment, or bulk color assignment.
- Lasso, Shift-range, and drag-box selection.
- Bulk analysis or export of multiple farms.
- Cloud sync, accounts, sharing, or collaboration.
- Map basemap or Sentinel source changes.
