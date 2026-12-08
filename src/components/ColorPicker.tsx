import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { colorLabel, GROUP_COLORS, normalizeHexColor } from '../groups';

interface ColorPickerProps {
  idPrefix: string;
  value: string | null;
  onChange: (value: string | null) => void;
  noneLabel: string;
  previewColor: string;
  description: string;
}

export default function ColorPicker({
  idPrefix,
  value,
  onChange,
  noneLabel,
  previewColor,
  description,
}: ColorPickerProps) {
  const [hexDraft, setHexDraft] = useState(value ?? '');

  useEffect(() => {
    setHexDraft(value ?? '');
  }, [value]);

  function commitHex() {
    if (!hexDraft.trim()) {
      onChange(null);
      return;
    }
    const normalized = normalizeHexColor(hexDraft);
    if (normalized) {
      onChange(normalized);
      setHexDraft(normalized);
    } else {
      setHexDraft(value ?? '');
    }
  }

  return (
    <div className="color-picker">
      <div className={`color-picker-preview${value ? '' : ' inherited'}`}>
        <span
          className={`color-preview-chip${value ? '' : ' inherited'}`}
          style={{ backgroundColor: value ?? previewColor }}
          aria-hidden="true"
        />
        <span className="color-picker-copy">
          <strong>{value ? colorLabel(value) : noneLabel}</strong>
          <small>{description}</small>
        </span>
        {value && (
          <button
            type="button"
            className="color-clear-button"
            onClick={() => onChange(null)}
            aria-label="Clear custom color"
          >
            <X size={13} />
            Clear
          </button>
        )}
      </div>
      <div className="color-swatches" role="group" aria-label="Color palette">
        {GROUP_COLORS.map((color) => (
          <button
            key={color.value}
            type="button"
            className={`color-swatch${value === color.value ? ' selected' : ''}`}
            style={{ backgroundColor: color.value }}
            aria-label={color.label}
            aria-pressed={value === color.value}
            title={color.label}
            onClick={() => onChange(color.value)}
          >
            {value === color.value && <Check size={13} />}
          </button>
        ))}
      </div>
      <div className="color-custom-row">
        <label htmlFor={`${idPrefix}-native`}>Custom</label>
        <input
          id={`${idPrefix}-native`}
          className="color-native-input"
          type="color"
          value={value ?? previewColor}
          onChange={(event) => onChange(normalizeHexColor(event.target.value))}
        />
        <label className="sr-only" htmlFor={`${idPrefix}-hex`}>
          Custom hex color
        </label>
        <input
          id={`${idPrefix}-hex`}
          className="color-hex-input"
          type="text"
          maxLength={7}
          autoComplete="off"
          spellCheck={false}
          placeholder="#rrggbb"
          value={hexDraft}
          onChange={(event) => setHexDraft(event.target.value)}
          onBlur={commitHex}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            commitHex();
          }}
        />
      </div>
    </div>
  );
}
