import { useEffect, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Farm } from '../types';

interface DeleteFarmDialogProps {
  farms: Farm[];
  onConfirm: () => void;
  onClose: () => void;
}

export default function DeleteFarmDialog({ farms, onConfirm, onClose }: DeleteFarmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const open = farms.length > 0;
  const count = farms.length;
  const single = farms[0];
  const names = farms
    .slice(0, 3)
    .map((farm) => farm.name.trim())
    .join(', ');
  const more = count > 3 ? ` and ${count - 3} more` : '';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      requestAnimationFrame(() => cancelRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
      previousFocus.current?.focus();
    }
  }, [open]);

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
            <span className="eyebrow">{count > 1 ? 'DELETE FARMS' : 'DELETE FARM'}</span>
            <h2 id="delete-farm-title">
              {count > 1 ? `Remove ${count} farms?` : 'Remove this farm?'}
            </h2>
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
          {count > 1 ? (
            <>
              <p>
                <strong>
                  {names}
                  {more}
                </strong>{' '}
                and their saved boundaries will be removed from this device.
              </p>
              <span>{count} farms selected</span>
            </>
          ) : (
            <>
              <p>
                <strong>{single?.name}</strong> and its saved boundary will be removed from this
                device.
              </p>
              <span>{single?.id}</span>
            </>
          )}
          <p>Existing exported files are unaffected. This action cannot be undone.</p>
        </div>
        <footer className="dialog-actions">
          <button ref={cancelRef} className="button secondary-action" onClick={onClose}>
            {count > 1 ? 'Keep farms' : 'Keep farm'}
          </button>
          <button className="button danger-button" onClick={onConfirm}>
            <Trash2 size={16} />
            {count > 1 ? `Delete ${count} farms` : 'Delete farm'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
