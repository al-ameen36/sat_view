import { useEffect, useRef, useState } from 'react';
import { Pencil, ScanLine, Trash2, X } from 'lucide-react';
import type { Farm, FarmGroup } from '../types';

interface FarmContextMenuProps {
  farm: Farm;
  group: FarmGroup | null;
  x: number;
  y: number;
  onAnalyze: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function FarmContextMenu({
  farm,
  group,
  x,
  y,
  onAnalyze,
  onEdit,
  onDelete,
  onClose,
}: FarmContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setConfirming(false);
    const frame = requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [farm.id]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onViewportChange = () => onClose();
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [onClose]);

  function handleKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'Tab') {
      onClose();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ||
        [],
    );
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1 + items.length) % items.length
            : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  const left = Math.max(8, Math.min(x, window.innerWidth - 238));
  const top = Math.max(8, Math.min(y, window.innerHeight - (confirming ? 190 : 178)));

  return (
    <div
      ref={menuRef}
      className="farm-context-menu"
      role="menu"
      aria-label={`Actions for ${farm.name}`}
      style={{ left, top }}
      onKeyDown={handleKeys}
      onContextMenu={(event) => event.preventDefault()}
    >
      {confirming ? (
        <div className="context-delete-confirmation">
          <strong>Delete {farm.name}?</strong>
          <span>This removes the farm from this device.</span>
          <div>
            <button role="menuitem" className="danger-button" onClick={onDelete}>
              <Trash2 size={14} />
              Delete farm
            </button>
            <button
              role="menuitem"
              className="secondary-action"
              onClick={() => setConfirming(false)}
            >
              <X size={14} />
              Keep farm
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="context-menu-farm">
            <strong>{farm.name}</strong>
            <span>
              {farm.id}
              {group ? ` · ${group.name}` : ''}
            </span>
          </div>
          <button role="menuitem" onClick={onAnalyze}>
            <ScanLine size={16} />
            Analyze farm
          </button>
          <button role="menuitem" onClick={onEdit}>
            <Pencil size={16} />
            Edit details
          </button>
          <div className="context-menu-separator" role="separator" />
          <button
            role="menuitem"
            className="context-delete-action"
            onClick={() => setConfirming(true)}
          >
            <Trash2 size={16} />
            Delete farm
          </button>
        </>
      )}
    </div>
  );
}
