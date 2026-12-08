import { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Farm } from '../types';

interface DeleteFarmDialogProps {
  farm: Farm | null;
  onConfirm: () => void;
  onClose: () => void;
}

export default function DeleteFarmDialog({ farm, onConfirm, onClose }: DeleteFarmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (farm && !dialog.open) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      requestAnimationFrame(() => cancelRef.current?.focus());
    } else if (!farm && dialog.open) {
      dialog.close();
      previousFocus.current?.focus();
    }
  }, [farm]);

  return (
    <dialog
      ref={dialogRef}
      className="delete-farm-dialog"
      aria-labelledby="delete-farm-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="delete-farm-content">
        <header className="dialog-heading">
          <span className="dialog-symbol delete-dialog-symbol">
            <Trash2 size={20} />
          </span>
          <div>
            <span className="eyebrow">DELETE FARM</span>
            <h2 id="delete-farm-title">Remove this farm?</h2>
          </div>
          <button
            className="icon-button dialog-close"
            onClick={onClose}
            aria-label="Cancel farm deletion"
          >
            <X size={18} />
          </button>
        </header>
        <div className="delete-farm-body">
          <p>
            <strong>{farm?.name}</strong> and its saved boundary will be removed from this device.
          </p>
          <span>{farm?.id}</span>
          <p>Existing exported files are unaffected. This action cannot be undone.</p>
        </div>
        <footer className="dialog-actions">
          <button ref={cancelRef} className="button secondary-action" onClick={onClose}>
            Keep farm
          </button>
          <button className="button danger-button" onClick={onConfirm}>
            <Trash2 size={16} />
            Delete farm
          </button>
        </footer>
      </div>
    </dialog>
  );
}
