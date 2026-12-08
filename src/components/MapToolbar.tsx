import type { Dispatch, SetStateAction } from 'react';
import {
  ArrowRight,
  FolderOpen,
  ListChecks,
  LoaderCircle,
  LocateFixed,
  Pencil,
  Plus,
  ScanLine,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import { ALL_GROUPS } from '../groups';
import type { DraftFarm, Farm, FarmGroup, GroupFilter } from '../types';
import BulkSelectionBar from './BulkSelectionBar';

interface MapToolbarProps {
  coordsText: string;
  setCoordsText: Dispatch<SetStateAction<string>>;
  onGoTo: () => void;
  onLocate: () => void;
  locating: boolean;
  farmCount: number;
  onOpenFarms: () => void;
  onAddFarm: () => void;
  draft: DraftFarm | null;
  onAddDraft: () => void;
  onAnalyzeDraft: () => void;
  onDiscardDraft: () => void;
  selectedFarm: Farm | null;
  selectedGroup: FarmGroup | null;
  selectedColor: string;
  onEditSelected: () => void;
  onDeleteSelected: () => void;
  onAnalyzeSelected: () => void;
  onDeselectSelected: () => void;
  groupFilter: GroupFilter;
  groupFilterName: string;
  groupFilterColor: string | null;
  onClearGroupFilter: () => void;
  selectionMode: boolean;
  onToggleSelectionMode: () => void;
  bulkSelectedCount: number;
  groups: FarmGroup[];
  onBulkAssignGroup: (groupId: string | null) => void;
  onBulkNewGroup: () => void;
  onBulkDelete: () => void;
  onClearBulkSelection: () => void;
  mapStatus: string;
  storageError: string;
}

export default function MapToolbar({
  coordsText,
  setCoordsText,
  onGoTo,
  onLocate,
  locating,
  farmCount,
  onOpenFarms,
  onAddFarm,
  draft,
  onAddDraft,
  onAnalyzeDraft,
  onDiscardDraft,
  selectedFarm,
  selectedGroup,
  selectedColor,
  onEditSelected,
  onDeleteSelected,
  onAnalyzeSelected,
  onDeselectSelected,
  groupFilter,
  groupFilterName,
  groupFilterColor,
  onClearGroupFilter,
  selectionMode,
  onToggleSelectionMode,
  bulkSelectedCount,
  groups,
  onBulkAssignGroup,
  onBulkNewGroup,
  onBulkDelete,
  onClearBulkSelection,
  mapStatus,
  storageError,
}: MapToolbarProps) {
  const hasGroupFilter = groupFilter !== ALL_GROUPS;
  const showActivity =
    Boolean(mapStatus || storageError || draft || selectedFarm) ||
    hasGroupFilter ||
    bulkSelectedCount > 1;

  return (
    <>
      <div className="map-toolbar">
        <form
          className="map-coordinate-search"
          onSubmit={(event) => {
            event.preventDefault();
            onGoTo();
          }}
        >
          <button
            type="button"
            className="coordinate-locate-button"
            onClick={onLocate}
            disabled={locating}
            aria-label="Use my location"
            title="Use my location"
          >
            {locating ? <LoaderCircle className="spin" size={17} /> : <LocateFixed size={17} />}
          </button>
          <label className="sr-only" htmlFor="map-coordinates">
            Go to coordinates
          </label>
          <input
            id="map-coordinates"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Go to latitude, longitude"
            value={coordsText}
            onChange={(event) => setCoordsText(event.target.value)}
          />
          <button
            className="icon-button"
            type="submit"
            aria-label="Go to coordinates"
            title="Go to coordinates"
          >
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="map-toolbar-actions">
          <button className="button map-tool-button" onClick={onOpenFarms}>
            <FolderOpen size={16} />
            <span>Farms</span>
            <small>{farmCount}</small>
          </button>
          <button
            type="button"
            className={`button map-tool-button map-select-button${selectionMode ? ' active' : ''}`}
            onClick={onToggleSelectionMode}
            aria-pressed={selectionMode}
            aria-label="Select farms for bulk actions"
            title="Tap farms to select several"
          >
            <ListChecks size={16} />
            <span>Select farms</span>
            {bulkSelectedCount > 1 && <small>{bulkSelectedCount}</small>}
          </button>
          <button className="button primary map-tool-button" onClick={onAddFarm}>
            <Plus size={16} />
            <span>Add farm</span>
          </button>
        </div>
      </div>

      {showActivity && (
        <div className="map-activity-stack">
          {hasGroupFilter && (
            <div className="map-group-filter" role="status">
              <span
                className={`group-color-dot${groupFilterColor ? '' : ' no-color'}`}
                style={groupFilterColor ? { backgroundColor: groupFilterColor } : undefined}
                aria-hidden="true"
              />
              <span>
                Viewing <strong>{groupFilterName}</strong>
              </span>
              <button
                type="button"
                className="button secondary-action"
                onClick={onClearGroupFilter}
              >
                Show all
              </button>
            </div>
          )}

          {(mapStatus || storageError) && (
            <div className={`map-status${storageError ? ' warning' : ''}`} role="status">
              {storageError || mapStatus}
              {storageError && mapStatus && <span>{mapStatus}</span>}
            </div>
          )}

          {draft && (
            <div className="draft-actions">
              <div className="map-strip-identity">
                <span>
                  <Sprout size={16} />
                </span>
                <div>
                  <strong>Unsaved area</strong>
                  <small>{draft.id}</small>
                </div>
              </div>
              <div className="map-strip-buttons">
                <button className="button secondary-action" onClick={onDiscardDraft}>
                  <Trash2 size={14} />
                  Discard
                </button>
                <button className="button secondary-action" onClick={onAddDraft}>
                  Add farm
                </button>
                <button className="button primary" onClick={onAnalyzeDraft}>
                  <ScanLine size={14} />
                  Analyze area
                </button>
              </div>
            </div>
          )}

          {!draft && selectedFarm && bulkSelectedCount < 2 && (
            <div className="selected-farm-actions">
              <div className="map-strip-identity">
                <span
                  style={{
                    color: selectedColor,
                    backgroundColor: `${selectedColor}1f`,
                  }}
                >
                  <Sprout size={16} />
                </span>
                <div>
                  <strong className="map-strip-title">
                    <span
                      className="group-color-dot"
                      style={{ backgroundColor: selectedColor }}
                      aria-hidden="true"
                    />
                    <span>{selectedFarm.name}</span>
                  </strong>
                  <small>
                    {selectedFarm.id} ·{' '}
                    {[selectedGroup?.name, selectedFarm.crop, selectedFarm.owner]
                      .filter(Boolean)
                      .join(' · ') || 'No additional details'}
                  </small>
                </div>
              </div>
              <div className="map-strip-buttons">
                <button
                  className="button secondary-action"
                  onClick={onEditSelected}
                  aria-label={`Edit ${selectedFarm.name}`}
                  title="Edit farm"
                >
                  <Pencil size={14} />
                  Edit
                </button>
                <button
                  className="button secondary-action strip-delete-action"
                  onClick={onDeleteSelected}
                  aria-label={`Delete ${selectedFarm.name}`}
                  title="Delete farm"
                >
                  <Trash2 size={14} />
                  Delete
                </button>
                <button className="button primary" onClick={onAnalyzeSelected}>
                  <ScanLine size={14} />
                  Analyze farm
                </button>
                <button
                  className="icon-button strip-dismiss"
                  onClick={onDeselectSelected}
                  aria-label="Close selected farm actions"
                  title="Close farm actions"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}

          {bulkSelectedCount > 1 && (
            <BulkSelectionBar
              count={bulkSelectedCount}
              groups={groups}
              onAssignGroup={onBulkAssignGroup}
              onNewGroup={onBulkNewGroup}
              onDelete={onBulkDelete}
              onClear={onClearBulkSelection}
            />
          )}
        </div>
      )}
    </>
  );
}
