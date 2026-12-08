import { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Farm, FarmGroup } from '../types';

interface DeleteGroupDialogProps {
  group: FarmGroup | null;
  members: Farm[];
  onConfirm: (deleteMembers: boolean) => void;
  onClose: () => void;
}

export default function DeleteGroupDialog({
  group,
  members,
  onConfirm,
  onClose,
}: DeleteGroupDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [deleteMembers, setDeleteMembers] = useState(false);
  const open = Boolean(group);
  const count = members.length;
  const names = members
    .slice(0, 3)
    .map((farm) => farm.name.trim())
    .join(', ');
  const more = count > 3 ? ` and ${count - 3} more` : '';

  useEffect(() => {
    if (group) setDeleteMembers(false);
  }, [group]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      requestAnimationFrame(() => (keepRef.current ?? cancelRef.current)?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
      previousFocus.current?.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="delete-farm-dialog delete-group-dialog"
      aria-labelledby="delete-group-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {group && (
        <div className="delete-farm-content">
          <header className="dialog-heading">
            <span className="dialog-symbol delete-dialog-symbol">
              <Trash2 size={20} />
            </span>
            <div>
              <span className="eyebrow">DELETE GROUP</span>
              <h2 id="delete-group-title">Remove {group?.name}?</h2>
            </div>
            <button
              className="icon-button dialog-close"
              onClick={onClose}
              aria-label="Cancel group deletion"
            >
              <X size={18} />
            </button>
          </header>
          <div className="delete-farm-body delete-group-body">
            {count ? (
              <>
                <p>
                  <strong>{group?.name}</strong> currently contains {count} farm
                  {count === 1 ? '' : 's'}.
                </p>
                <span className="delete-group-members">
                  {names}
                  {more}
                </span>
                <div className="delete-group-choices">
                  <label className="delete-choice">
                    <input
                      ref={keepRef}
                      type="radio"
                      name="group-deletion"
                      checked={!deleteMembers}
                      onChange={() => setDeleteMembers(false)}
                    />
                    <span>
                      <strong>Keep member farms</strong>
                      <small>
                        Delete the group and leave {count === 1 ? 'its farm' : `its ${count} farms`}{' '}
                        ungrouped. Individual farm colors are kept.
                      </small>
                    </span>
                  </label>
                  <label className="delete-choice">
                    <input
                      type="radio"
                      name="group-deletion"
                      checked={deleteMembers}
                      onChange={() => setDeleteMembers(true)}
                    />
                    <span>
                      <strong>Delete member farms too</strong>
                      <small>
                        Permanently remove {count === 1 ? 'this farm' : `these ${count} farms`} and
                        their saved boundaries from this device.
                      </small>
                    </span>
                  </label>
                </div>
              </>
            ) : (
              <p>
                <strong>{group?.name}</strong> has no member farms. The group will be removed from
                this device.
              </p>
            )}
            <p>Existing exported files are unaffected. This action cannot be undone.</p>
          </div>
          <footer className="dialog-actions">
            <button ref={cancelRef} className="button secondary-action" onClick={onClose}>
              Cancel
            </button>
            <button
              className="button danger-button"
              onClick={() => onConfirm(deleteMembers && count > 0)}
            >
              <Trash2 size={16} />
              {deleteMembers && count > 0
                ? `Delete group and ${count} ${count === 1 ? 'farm' : 'farms'}`
                : 'Delete group'}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
