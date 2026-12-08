import type { Dispatch, SetStateAction } from 'react';
import {
  ArrowRight,
  FolderOpen,
  LoaderCircle,
  LocateFixed,
  Pencil,
  Plus,
  ScanLine,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import type { DraftFarm, Farm } from '../types';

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
  onEditSelected: () => void;
  onDeleteSelected: () => void;
  onAnalyzeSelected: () => void;
  onDeselectSelected: () => void;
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
  onEditSelected,
  onDeleteSelected,
  onAnalyzeSelected,
  onDeselectSelected,
  mapStatus,
  storageError,
}: MapToolbarProps) {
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
          <button className="button primary map-tool-button" onClick={onAddFarm}>
            <Plus size={16} />
            <span>Add farm</span>
          </button>
        </div>
      </div>

      {(mapStatus || storageError || draft || selectedFarm) && (
        <div className="map-activity-stack">
          {(mapStatus || storageError) && (
            <div className={`map-status${storageError ? ' warning' : ''}`} role="status">
              {storageError || mapStatus}
              {storageError && mapStatus && <span>{mapStatus}</span>}
            </div>
          )}

          {draft ? (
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
          ) : (
            selectedFarm && (
              <div className="selected-farm-actions">
                <div className="map-strip-identity">
                  <span>
                    <Sprout size={16} />
                  </span>
                  <div>
                    <strong>{selectedFarm.name}</strong>
                    <small>
                      {selectedFarm.id} ·{' '}
                      {[selectedFarm.crop, selectedFarm.owner].filter(Boolean).join(' · ') ||
                        'No additional details'}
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
            )
          )}
        </div>
      )}
    </>
  );
}
