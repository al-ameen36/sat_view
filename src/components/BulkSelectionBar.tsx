import { useEffect, useId, useRef, useState } from 'react';
import { FolderOpen, Plus, Trash2, X } from 'lucide-react';
import type { FarmGroup } from '../types';

interface BulkSelectionBarProps {
  count: number;
  groups: FarmGroup[];
  variant?: 'map' | 'library';
  onAssignGroup: (groupId: string | null) => void;
  onNewGroup: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export default function BulkSelectionBar({
  count,
  groups,
  variant = 'map',
  onAssignGroup,
  onNewGroup,
  onDelete,
  onClear,
}: BulkSelectionBarProps) {
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const frame = requestAnimationFrame(() =>
      menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus(),
    );
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onResize = () => setMenuOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!count) setMenuOpen(false);
  }, [count]);

  function choose(groupId: string | null) {
    setMenuOpen(false);
    onAssignGroup(groupId);
  }

  function handleMenuKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      setMenuOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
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

  return (
    <div
      className={`bulk-selection-bar${variant === 'library' ? ' library-bulk-bar' : ''}`}
      role="region"
      aria-label="Bulk farm actions"
    >
      <div className="bulk-selection-summary">
        <span className="bulk-count" aria-hidden="true">
          {count}
        </span>
        <strong>
          {count} farm{count === 1 ? '' : 's'} selected
        </strong>
      </div>
      <div className="bulk-selection-actions">
        <div className="bulk-group-picker" ref={menuRef}>
          <button
            ref={triggerRef}
            type="button"
            className="button secondary-action"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            onClick={() => setMenuOpen((value) => !value)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              setMenuOpen(true);
            }}
          >
            <FolderOpen size={14} />
            Add to group
          </button>
          {menuOpen && (
            <div
              id={menuId}
              className="bulk-group-menu"
              role="menu"
              aria-label="Move selected farms to a group"
              onKeyDown={handleMenuKeys}
            >
              <button type="button" role="menuitem" onClick={() => choose(null)}>
                <span className="group-color-dot no-color" aria-hidden="true" />
                No group
              </button>
              {groups.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  role="menuitem"
                  onClick={() => choose(group.id)}
                >
                  <span
                    className={`group-color-dot${group.color ? '' : ' no-color'}`}
                    style={group.color ? { backgroundColor: group.color } : undefined}
                    aria-hidden="true"
                  />
                  {group.name}
                </button>
              ))}
              <div className="bulk-group-separator" role="separator" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onNewGroup();
                }}
              >
                <Plus size={14} />
                New group…
              </button>
            </div>
          )}
        </div>
        <button type="button" className="button danger-button" onClick={onDelete}>
          <Trash2 size={14} />
          Delete
        </button>
        <button
          type="button"
          className="icon-button bulk-clear-button"
          onClick={onClear}
          aria-label="Clear farm selection"
          title="Clear selection"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
