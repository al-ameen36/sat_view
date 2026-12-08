import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { SATELLITE_SOURCES, SOURCE_BY_KEY } from '../sources';
import type { SourceKey } from '../sources';

interface SourceSelectorProps {
  value: SourceKey;
  onChange: (key: SourceKey) => void;
  disabled?: boolean;
}

export default function SourceSelector({ value, onChange, disabled = false }: SourceSelectorProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      SATELLITE_SOURCES.findIndex((source) => source.key === value),
    ),
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = SOURCE_BY_KEY[value];

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => optionRefs.current[activeIndex]?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  function openMenu(index: number) {
    setActiveIndex((index + SATELLITE_SOURCES.length) % SATELLITE_SOURCES.length);
    setOpen(true);
  }

  function moveActive(index: number) {
    const next = (index + SATELLITE_SOURCES.length) % SATELLITE_SOURCES.length;
    setActiveIndex(next);
    optionRefs.current[next]?.focus();
  }

  function choose(nextValue: SourceKey) {
    onChange(nextValue);
    setOpen(false);
    requestAnimationFrame(() => buttonRef.current?.focus());
  }

  return (
    <div className="source-selector" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="source-badge"
        aria-label={`Imagery source: ${current.label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="imagery-source-listbox"
        title={`${current.description} · ${current.resolutionM} m resolution`}
        disabled={disabled}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          openMenu(
            Math.max(
              0,
              SATELLITE_SOURCES.findIndex((source) => source.key === value),
            ),
          );
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          const currentIndex = SATELLITE_SOURCES.findIndex((source) => source.key === value);
          openMenu(currentIndex + (event.key === 'ArrowDown' ? 1 : -1));
        }}
      >
        <i aria-hidden="true" />
        <span>{current.label}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {open && (
        <div
          id="imagery-source-listbox"
          className="source-selector-menu"
          role="listbox"
          aria-label="Imagery sources"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
              buttonRef.current?.focus();
            } else if (event.key === 'Tab') {
              event.preventDefault();
              setOpen(false);
              buttonRef.current?.focus();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              moveActive(activeIndex + (event.key === 'ArrowDown' ? 1 : -1));
            } else if (event.key === 'Home' || event.key === 'End') {
              event.preventDefault();
              moveActive(event.key === 'Home' ? 0 : SATELLITE_SOURCES.length - 1);
            }
          }}
        >
          {SATELLITE_SOURCES.map((source, index) => {
            const selected = source.key === value;
            return (
              <button
                key={source.key}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={-1}
                className="source-option"
                onClick={() => choose(source.key)}
                onFocus={() => setActiveIndex(index)}
              >
                <span className="source-option-copy">
                  <strong>{source.label}</strong>
                  <small>{source.description}</small>
                </span>
                {selected && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
