import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, FolderPlus, Trash2, X } from 'lucide-react';
import { DEFAULT_FARM_COLOR, groupNameExists } from '../groups';
import type { FarmGroup, FarmGroupDetails, GroupDialogState } from '../types';
import ColorPicker from './ColorPicker';

interface GroupFormDialogProps {
  dialog: GroupDialogState | null;
  groups: FarmGroup[];
  memberCount: number;
  onSave: (details: FarmGroupDetails) => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function GroupFormDialog({
  dialog,
  groups,
  memberCount,
  onSave,
  onDelete,
  onClose,
}: GroupFormDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const open = Boolean(dialog);
  const editGroup = dialog?.mode === 'edit' ? dialog.group : null;
  const editing = Boolean(editGroup);
  const assignCount = dialog?.mode === 'add' ? (dialog.assignTo?.length ?? 0) : memberCount;

  useEffect(() => {
    if (!dialog) return;
    setName(editGroup?.name ?? '');
    setColor(editGroup?.color ?? null);
    setError('');
  }, [dialog, editGroup]);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (open && !element.open) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      element.showModal();
      requestAnimationFrame(() => nameRef.current?.focus());
    } else if (!open && element.open) {
      element.close();
      previousFocus.current?.focus();
    }
  }, [open]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Enter a group name.');
      nameRef.current?.focus();
      return;
    }
    if (groupNameExists(groups, name, editGroup?.id)) {
      setError('Another group already uses this name.');
      nameRef.current?.focus();
      return;
    }
    onSave({ name: name.trim(), color });
  }

  return (
    <dialog
      ref={dialogRef}
      className="farm-form-dialog group-form-dialog"
      aria-labelledby="group-form-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {dialog && (
        <form className="farm-form" onSubmit={submit}>
          <header className="dialog-heading">
            <span className="dialog-symbol">
              <FolderPlus size={20} />
            </span>
            <div>
              <span className="eyebrow">{editing ? 'FARM GROUP' : 'NEW GROUP'}</span>
              <h2 id="group-form-title">{editing ? 'Edit group' : 'Create a farm group'}</h2>
            </div>
            <button
              type="button"
              className="icon-button dialog-close"
              onClick={onClose}
              aria-label="Close group form"
            >
              <X size={18} />
            </button>
          </header>

          <div className="farm-form-body">
            <div className="farm-record-id">
              <span>
                {editing
                  ? 'Update the group name and shared color. Individual farm colors still win.'
                  : assignCount
                    ? `${assignCount} selected farm${assignCount === 1 ? '' : 's'} will move into this group when you create it.`
                    : 'Create a group to organize related farms. You can assign farms at any time.'}
              </span>
              <code>{editGroup ? editGroup.id : 'NEW GROUP'}</code>
            </div>
            <div className="field-group">
              <label htmlFor="group-form-name">
                Group name <span>Required</span>
              </label>
              <input
                ref={nameRef}
                id="group-form-name"
                type="text"
                maxLength={80}
                autoComplete="off"
                placeholder="e.g. North Block"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError('');
                }}
                aria-describedby={error ? 'group-name-error' : undefined}
                aria-invalid={Boolean(error)}
              />
              {error && (
                <span id="group-name-error" className="field-error" role="alert">
                  {error}
                </span>
              )}
            </div>
            <div className="field-group">
              <label>
                Group color <span>Optional</span>
              </label>
              <ColorPicker
                idPrefix="group-color"
                value={color}
                onChange={setColor}
                noneLabel="No group color"
                previewColor={DEFAULT_FARM_COLOR}
                description={
                  color
                    ? 'Farms without their own color use this color.'
                    : 'Farms keep their own color, or the default amber.'
                }
              />
            </div>
            <p className="form-footnote">
              {memberCount
                ? `${memberCount} farm${memberCount === 1 ? ' is' : 's are'} currently in this group.`
                : 'Assign farms from the farm form, library checkboxes, or map multi-select.'}
            </p>
          </div>

          <footer className="dialog-actions">
            {editing && (
              <button
                type="button"
                className="button danger-button farm-modal-delete"
                onClick={onDelete}
              >
                <Trash2 size={16} />
                Delete group
              </button>
            )}
            <button type="button" className="button secondary-action" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button primary">
              <Check size={16} />
              {editing ? 'Save group' : 'Create group'}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
