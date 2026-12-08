import type { Dispatch, SetStateAction } from 'react';
import {
  ArrowRight,
  FolderOpen,
  LoaderCircle,
  LocateFixed,
  Plus,
  ScanLine,
  Sprout,
  Trash2,
} from 'lucide-react';
import type { DraftFarm } from '../types';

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

      {(mapStatus || storageError) && (
        <div className={`map-status${storageError ? ' warning' : ''}`} role="status">
          {storageError || mapStatus}
          {storageError && mapStatus && <span>{mapStatus}</span>}
        </div>
      )}

      {draft && (
        <div className="draft-actions">
          <div className="draft-identity">
            <span>
              <Sprout size={16} />
            </span>
            <div>
              <strong>Unsaved area</strong>
              <small>{draft.id}</small>
            </div>
          </div>
          <div className="draft-buttons">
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
    </>
  );
}
