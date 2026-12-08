# Farm groups plan

## Goal

Organize farms into simple collections, filter the library and map by group, and assign meaningful colors to groups and individual farms without changing the on-demand analysis panel.

## Model and storage

- Add `FarmGroup`: `id`, `name`, `color`, `createdAt`, `updatedAt`.
- Extend `Farm` with `groupId: string | null` and `color: string | null`.
- Each farm belongs to zero or one group; no nested groups or many-to-many membership.
- Store groups in `farmsat.groups.v1`. Keep existing farms readable by defaulting new fields to `null`.
- Farm color overrides its group color; group color overrides the default map amber.
- Deleting a group preserves its farms and clears only their `groupId`.

## User flow

- Add **Create group** to the farm library, with name and palette selection.
- Add group and color fields to the add/edit farm form.
- Add library filters: **All farms**, **Ungrouped**, and one entry per group with its color and farm count.
- Selecting a group filters the library and map to its farms and fits the map to their combined bounds.
- Group management remains in dialogs or popovers; the analysis side panel appears only when analyzing a farm.
- Editing a group updates its name/color and all member polygons except farms with individual color overrides.
- Show the active group in the selected-farm card and include group identity in exported metadata and CSV identity columns.

## Implementation

1. Add group types, validation, ID generation, and a `useFarmGroups` storage hook; migrate farm parsing compatibly.
2. Extend farm forms with group selection and color controls using a small accessible palette plus custom color input.
3. Add group create/edit/delete controls and filters to `FarmLibraryDialog`; add a clear-group-filter action.
4. Update `App` state with `selectedGroupId` and derive visible farms without changing `analysisFarmId` isolation.
5. Update `MapPicker` to resolve farm/group/default colors, fit group bounds, and retain a distinct selection outline independent of farm color.
6. Extend export identity helpers and README documentation.

## Verification

- Create, rename, recolor, filter, and delete groups; confirm farms survive group deletion.
- Verify individual overrides, group inheritance, selection contrast, reload persistence, and combined-bounds fitting.
- Confirm analysis and exports always use the intended farm and group.
- Run formatting, type checking, production build, desktop/mobile browser tests, and `git diff --check` with no errors or warnings.
