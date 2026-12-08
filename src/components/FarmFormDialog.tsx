import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Sprout, Trash2, X } from 'lucide-react';
import type { FarmDetails, FarmDialogState } from '../types';

interface FarmFormDialogProps {
  dialog: FarmDialogState | null;
  onSave: (details: FarmDetails) => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function FarmFormDialog({ dialog, onSave, onDelete, onClose }: FarmFormDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [crop, setCrop] = useState('');
  const [error, setError] = useState('');
  const open = Boolean(dialog);
  const editing = dialog?.mode === 'edit';

  useEffect(() => {
    if (!dialog) return;
    setName('name' in dialog.farm ? dialog.farm.name : '');
    setOwner('owner' in dialog.farm ? dialog.farm.owner : '');
    setCrop('crop' in dialog.farm ? dialog.farm.crop : '');
    setError('');
  }, [dialog]);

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
      setError('Enter a farm name to identify this boundary.');
      nameRef.current?.focus();
      return;
    }
    onSave({ name: name.trim(), owner: owner.trim(), crop: crop.trim() });
  }

  return (
    <dialog
      ref={dialogRef}
      className="farm-form-dialog"
      aria-labelledby="farm-form-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="farm-form" onSubmit={submit}>
        <header className="dialog-heading">
          <span className="dialog-symbol">
            <Sprout size={21} />
          </span>
          <div>
            <span className="eyebrow">{editing ? 'FARM RECORD' : 'NEW FARM'}</span>
            <h2 id="farm-form-title">{editing ? 'Edit farm details' : 'Identify this farm'}</h2>
          </div>
          <button
            type="button"
            className="icon-button dialog-close"
            onClick={onClose}
            aria-label="Close farm form"
          >
            <X size={18} />
          </button>
        </header>

        <div className="farm-form-body">
          <div className="farm-record-id">
            <span>
              {dialog?.intent === 'analyze'
                ? 'Save this farm to begin its satellite analysis.'
                : editing
                  ? 'Update the identity attached to this boundary.'
                  : 'Give the drawn boundary an identity you can recognize.'}
            </span>
            <code>{dialog?.farm.id}</code>
          </div>
          <div className="field-group">
            <label htmlFor="farm-form-name">
              Farm name <span>Required</span>
            </label>
            <input
              ref={nameRef}
              id="farm-form-name"
              type="text"
              maxLength={80}
              autoComplete="off"
              placeholder="e.g. North Valley Farm"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError('');
              }}
              aria-describedby={error ? 'farm-name-error' : undefined}
              aria-invalid={Boolean(error)}
            />
            {error && (
              <span id="farm-name-error" className="field-error" role="alert">
                {error}
              </span>
            )}
          </div>
          <div className="farm-form-grid">
            <div className="field-group">
              <label htmlFor="farm-form-owner">
                Owner / manager <span>Optional</span>
              </label>
              <input
                id="farm-form-owner"
                type="text"
                maxLength={80}
                autoComplete="off"
                placeholder="e.g. Amina Yusuf"
                value={owner}
                onChange={(event) => setOwner(event.target.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="farm-form-crop">
                Crop <span>Optional</span>
              </label>
              <input
                id="farm-form-crop"
                type="text"
                maxLength={60}
                autoComplete="off"
                placeholder="e.g. Maize"
                value={crop}
                onChange={(event) => setCrop(event.target.value)}
              />
            </div>
          </div>
          <p className="form-footnote">
            The farm record is saved on this device and included in every related export.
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
              Delete farm
            </button>
          )}
          <button type="button" className="button secondary-action" onClick={onClose}>
            {dialog?.intent === 'analyze' ? 'Not now' : 'Cancel'}
          </button>
          <button type="submit" className="button primary">
            <Check size={16} />
            {editing
              ? 'Save changes'
              : dialog?.intent === 'analyze'
                ? 'Save farm & analyze'
                : 'Save farm'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
