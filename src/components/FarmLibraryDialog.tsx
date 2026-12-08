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
import type { Farm } from '../types';

interface FarmLibraryDialogProps {
  open: boolean;
  farms: Farm[];
  selectedFarmId: string | null;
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
  selectedFarmId,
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

  const normalized = query.trim().toLowerCase();
  const visibleFarms = farms.filter(
    (farm) =>
      !normalized ||
      [farm.name, farm.id, farm.owner, farm.crop].join(' ').toLowerCase().includes(normalized),
  );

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
              placeholder="Search by farm, owner, crop, or ID"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button className="button primary" onClick={onAdd}>
            <Plus size={16} />
            Add farm
          </button>
        </div>

        <div className="farm-list">
          {visibleFarms.map((farm) => (
            <article
              className={`farm-list-item${farm.id === selectedFarmId ? ' selected' : ''}`}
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
                  <button className="farm-list-select" onClick={() => onSelect(farm)}>
                    <span className="farm-list-icon">
                      <Sprout size={18} />
                    </span>
                    <span className="farm-list-identity">
                      <strong>{farm.name}</strong>
                      <small>{farm.id}</small>
                    </span>
                    <span className="farm-list-details">
                      <span>{farm.crop || 'No crop listed'}</span>
                      <span>{farm.owner || 'No owner listed'}</span>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                  <div className="farm-list-actions">
                    <button className="button farm-analyze-action" onClick={() => onAnalyze(farm)}>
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
          ))}
          {!visibleFarms.length && (
            <div className="library-empty">
              <Sprout size={30} />
              <h3>{farms.length ? 'No matching farms' : 'Your farm library is empty'}</h3>
              <p>
                {farms.length
                  ? 'Try a different name, crop, owner, or farm ID.'
                  : 'Draw your first farm boundary to create a reusable farm record.'}
              </p>
              {!farms.length && (
                <button className="button primary" onClick={onAdd}>
                  <Plus size={16} />
                  Draw your first farm
                </button>
              )}
            </div>
          )}
        </div>
        <footer className="library-footer">
          <span>Farm records are stored locally on this device.</span>
          <span>
            {visibleFarms.length} of {farms.length} shown
          </span>
        </footer>
      </div>
    </dialog>
  );
}
