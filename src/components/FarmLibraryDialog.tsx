import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  FolderOpen,
  Pencil,
  Plus,
  ScanLine,
  Search,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import { ALL_GROUPS, filterFarms, resolveFarmColor, UNGROUPED_GROUPS } from '../groups';
import type { Farm, FarmGroup, GroupFilter } from '../types';
import BulkSelectionBar from './BulkSelectionBar';

interface FarmLibraryDialogProps {
  open: boolean;
  farms: Farm[];
  groups: FarmGroup[];
  groupFilter: GroupFilter;
  selectedFarmId: string | null;
  bulkSelectedIds: ReadonlySet<string>;
  onGroupFilterChange: (filter: GroupFilter) => void;
  onNewGroup: () => void;
  onEditGroup: (group: FarmGroup) => void;
  onToggleSelect: (farmId: string) => void;
  onSelectAllShown: (farmIds: string[]) => void;
  onClearSelection: () => void;
  onAssignGroup: (groupId: string | null) => void;
  onBulkDelete: () => void;
  onSelect: (farm: Farm) => void;
  onAnalyze: (farm: Farm) => void;
  onEdit: (farm: Farm) => void;
  onDelete: (farm: Farm) => void;
  onAdd: () => void;
  onClose: () => void;
}

export default function FarmLibraryDialog({
  open,
  farms,
  groups,
  groupFilter,
  selectedFarmId,
  bulkSelectedIds,
  onGroupFilterChange,
  onNewGroup,
  onEditGroup,
  onToggleSelect,
  onSelectAllShown,
  onClearSelection,
  onAssignGroup,
  onBulkDelete,
  onSelect,
  onAnalyze,
  onEdit,
  onDelete,
  onAdd,
  onClose,
}: FarmLibraryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (open && !element.open) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setPendingDelete(null);
      element.showModal();
    } else if (!open && element.open) {
      element.close();
      previousFocus.current?.focus();
    }
  }, [open]);

  const groupById = new Map(groups.map((group) => [group.id, group]));
  const filteredFarms = filterFarms(farms, groupFilter);
  const normalized = query.trim().toLowerCase();
  const visibleFarms = filteredFarms.filter((farm) => {
    if (!normalized) return true;
    const group = farm.groupId ? groupById.get(farm.groupId) : null;
    return [farm.name, farm.id, farm.owner, farm.crop, group?.name ?? '']
      .join(' ')
      .toLowerCase()
      .includes(normalized);
  });
  const activeGroup =
    groupFilter !== ALL_GROUPS && groupFilter !== UNGROUPED_GROUPS
      ? (groupById.get(groupFilter) ?? null)
      : null;
  const hasActiveFilter = groupFilter !== ALL_GROUPS;
  const activeFilterName =
    groupFilter === UNGROUPED_GROUPS ? 'Ungrouped' : (activeGroup?.name ?? 'All farms');
  const ungroupedCount = farms.filter((farm) => !farm.groupId).length;
  const bulkCount = bulkSelectedIds.size;
  const emptyTitle = normalized
    ? 'No matching farms'
    : hasActiveFilter
      ? activeGroup
        ? `No farms in ${activeGroup.name}`
        : 'No ungrouped farms'
      : 'Your farm library is empty';
  const emptyDescription = normalized
    ? 'Try a different name, group, crop, owner, or farm ID.'
    : hasActiveFilter
      ? 'Assign farms to this group or choose another filter.'
      : 'Draw your first farm boundary to create a reusable farm record.';

  return (
    <dialog
      ref={dialogRef}
      className="farm-library-dialog"
      aria-labelledby="farm-library-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="farm-library-shell">
        <header className="dialog-heading">
          <span className="dialog-symbol">
            <FolderOpen size={20} />
          </span>
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h2 id="farm-library-title">
              Farm library <span>{farms.length}</span>
            </h2>
          </div>
          <button
            className="icon-button dialog-close"
            onClick={onClose}
            aria-label="Close farm library"
          >
            <X size={18} />
          </button>
        </header>

        <div className="library-toolbar">
          <div className="library-search">
            <Search size={16} />
            <input
              aria-label="Search farms"
              type="search"
              placeholder="Search by farm, group, owner, crop, or ID"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button className="button primary" onClick={onAdd}>
            <Plus size={16} />
            Add farm
          </button>
        </div>

        <div className="library-groups">
          <div className="library-group-chips" role="group" aria-label="Filter farms by group">
            <button
              type="button"
              className={`group-chip${groupFilter === ALL_GROUPS ? ' active' : ''}`}
              aria-pressed={groupFilter === ALL_GROUPS}
              onClick={() => onGroupFilterChange(ALL_GROUPS)}
            >
              All farms <small>{farms.length}</small>
            </button>
            <button
              type="button"
              className={`group-chip${groupFilter === UNGROUPED_GROUPS ? ' active' : ''}`}
              aria-pressed={groupFilter === UNGROUPED_GROUPS}
              onClick={() => onGroupFilterChange(UNGROUPED_GROUPS)}
            >
              Ungrouped <small>{ungroupedCount}</small>
            </button>
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                className={`group-chip${groupFilter === group.id ? ' active' : ''}`}
                aria-pressed={groupFilter === group.id}
                onClick={() => onGroupFilterChange(group.id)}
              >
                <span
                  className={`group-color-dot${group.color ? '' : ' no-color'}`}
                  style={group.color ? { backgroundColor: group.color } : undefined}
                  aria-hidden="true"
                />
                {group.name}
                <small>{farms.filter((farm) => farm.groupId === group.id).length}</small>
              </button>
            ))}
          </div>
          <div className="library-group-actions">
            {activeGroup && (
              <button
                type="button"
                className="button secondary-action"
                onClick={() => onEditGroup(activeGroup)}
              >
                <Pencil size={14} />
                Edit group
              </button>
            )}
            <button type="button" className="button secondary-action" onClick={onNewGroup}>
              <Plus size={14} />
              New group
            </button>
          </div>
        </div>

        <div className="library-selection-slot">
          <div className="library-selection-tools">
            <span>
              {bulkCount
                ? `${bulkCount} farm${bulkCount === 1 ? '' : 's'} selected`
                : hasActiveFilter
                  ? `Viewing ${activeFilterName}`
                  : 'Select farms for bulk actions'}
            </span>
            <div>
              <button
                type="button"
                className="text-button"
                disabled={!visibleFarms.length}
                onClick={() => onSelectAllShown(visibleFarms.map((farm) => farm.id))}
              >
                Select all shown
              </button>
              {bulkCount > 0 && (
                <button type="button" className="text-button" onClick={onClearSelection}>
                  Clear
                </button>
              )}
            </div>
          </div>

          {bulkCount > 1 && (
            <BulkSelectionBar
              count={bulkCount}
              groups={groups}
              variant="library"
              onAssignGroup={onAssignGroup}
              onNewGroup={onNewGroup}
              onDelete={onBulkDelete}
              onClear={onClearSelection}
            />
          )}
        </div>

        <div className="farm-list">
          {visibleFarms.map((farm) => {
            const group = farm.groupId ? groupById.get(farm.groupId) : null;
            const color = resolveFarmColor(farm, group);
            const checked = bulkSelectedIds.has(farm.id);
            return (
              <article
                className={`farm-list-item${farm.id === selectedFarmId ? ' selected' : ''}${
                  checked ? ' bulk-selected' : ''
                }`}
                key={farm.id}
              >
                {pendingDelete === farm.id ? (
                  <div className="delete-confirmation" role="alert">
                    <div>
                      <strong>Delete {farm.name}?</strong>
                      <span>
                        This removes the farm from this device. Existing exports are unaffected.
                      </span>
                    </div>
                    <div>
                      <button
                        className="button danger-button"
                        onClick={() => {
                          onDelete(farm);
                          setPendingDelete(null);
                        }}
                      >
                        Delete farm
                      </button>
                      <button
                        className="button secondary-action"
                        onClick={() => setPendingDelete(null)}
                      >
                        Keep farm
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <label className="farm-list-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSelect(farm.id)}
                        aria-label={`Select ${farm.name} for bulk actions`}
                      />
                    </label>
                    <button className="farm-list-select" onClick={() => onSelect(farm)}>
                      <span className="farm-list-icon">
                        <span
                          className="farm-list-color"
                          style={{ backgroundColor: color }}
                          aria-hidden="true"
                        />
                        <Sprout size={18} />
                      </span>
                      <span className="farm-list-identity">
                        <strong>{farm.name}</strong>
                        <small>{farm.id}</small>
                      </span>
                      <span className="farm-list-details">
                        <span className="farm-list-group-name">{group?.name ?? 'Ungrouped'}</span>
                        <span>
                          {[farm.crop, farm.owner].filter(Boolean).join(' · ') ||
                            'No additional details'}
                        </span>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                    <div className="farm-list-actions">
                      <button
                        className="button farm-analyze-action"
                        onClick={() => onAnalyze(farm)}
                      >
                        <ScanLine size={14} />
                        Analyze
                      </button>
                      <button
                        className="icon-button"
                        onClick={() => onEdit(farm)}
                        aria-label={`Edit ${farm.name}`}
                        title="Edit farm"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon-button delete-action"
                        onClick={() => setPendingDelete(farm.id)}
                        aria-label={`Delete ${farm.name}`}
                        title="Delete farm"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
          {!visibleFarms.length && (
            <div className="library-empty">
              <Sprout size={30} />
              <h3>{emptyTitle}</h3>
              <p>{emptyDescription}</p>
              {!farms.length && (
                <button className="button primary" onClick={onAdd}>
                  <Plus size={16} />
                  Draw your first farm
                </button>
              )}
              {normalized && farms.length > 0 && (
                <button className="button secondary-action" onClick={() => setQuery('')}>
                  Clear search
                </button>
              )}
              {!normalized && hasActiveFilter && farms.length > 0 && (
                <button
                  className="button secondary-action"
                  onClick={() => onGroupFilterChange(ALL_GROUPS)}
                >
                  Show all farms
                </button>
              )}
            </div>
          )}
        </div>
        <footer className="library-footer">
          <span>
            {hasActiveFilter
              ? `Viewing ${activeFilterName} · stored locally on this device.`
              : 'Farm records are stored locally on this device.'}
          </span>
          <span>
            {visibleFarms.length} of {farms.length} shown
          </span>
        </footer>
      </div>
    </dialog>
  );
}
