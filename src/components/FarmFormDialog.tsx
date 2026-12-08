import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, ChevronDown, Sprout, Trash2, X } from 'lucide-react';
import { DEFAULT_FARM_COLOR } from '../groups';
import type { FarmDetails, FarmDialogState, FarmGroup } from '../types';
import ColorPicker from './ColorPicker';

interface FarmFormDialogProps {
  dialog: FarmDialogState | null;
  groups: FarmGroup[];
  onSave: (details: FarmDetails) => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function FarmFormDialog({
  dialog,
  groups,
  onSave,
  onDelete,
  onClose,
}: FarmFormDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [crop, setCrop] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const open = Boolean(dialog);
  const editing = dialog?.mode === 'edit';
  const selectedGroup = groups.find((group) => group.id === groupId) ?? null;

  useEffect(() => {
    if (!dialog) return;
    setName('name' in dialog.farm ? dialog.farm.name : '');
    setOwner('owner' in dialog.farm ? dialog.farm.owner : '');
    setCrop('crop' in dialog.farm ? dialog.farm.crop : '');
    setGroupId('groupId' in dialog.farm ? dialog.farm.groupId : null);
    setColor('color' in dialog.farm ? dialog.farm.color : null);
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
    onSave({
      name: name.trim(),
      owner: owner.trim(),
      crop: crop.trim(),
      groupId,
      color,
    });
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
          <div className="field-group">
            <label htmlFor="farm-form-group">
              Group <span>Optional</span>
            </label>
            <div className="select-wrap">
              <select
                id="farm-form-group"
                value={groupId ?? ''}
                onChange={(event) => setGroupId(event.target.value || null)}
              >
                <option value="">No group</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </div>
            <span className="field-hint group-field-hint">
              <span
                className={`group-color-dot${selectedGroup?.color ? '' : ' no-color'}`}
                style={selectedGroup?.color ? { backgroundColor: selectedGroup.color } : undefined}
                aria-hidden="true"
              />
              {selectedGroup
                ? selectedGroup.color
                  ? `${selectedGroup.name} paints members ${selectedGroup.color.toUpperCase()} unless overridden below.`
                  : `${selectedGroup.name} has no color; members use their own or the default amber.`
                : groups.length
                  ? 'A group is optional and can be changed at any time.'
                  : 'Create a group from the farm library to organize related farms.'}
            </span>
          </div>
          <div className="field-group">
            <label>
              Farm color <span>Optional</span>
            </label>
            <ColorPicker
              idPrefix="farm-color"
              value={color}
              onChange={setColor}
              noneLabel={
                selectedGroup?.color ? `Inherit ${selectedGroup.name} color` : 'Use default amber'
              }
              previewColor={selectedGroup?.color ?? DEFAULT_FARM_COLOR}
              description={
                selectedGroup
                  ? color
                    ? `Overrides ${selectedGroup.name} on the map.`
                    : selectedGroup.color
                      ? `Inherited from ${selectedGroup.name}.`
                      : `${selectedGroup.name} has no color, so the default amber is used.`
                  : color
                    ? 'Used on the map and in this farm’s identity.'
                    : 'The default amber is used.'
              }
            />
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
