import type { Farm, FarmGroup } from './types';

export const DEFAULT_FARM_COLOR = '#f2c96d';
export const ALL_GROUPS = 'all';
export const UNGROUPED_GROUPS = 'ungrouped';

export const GROUP_COLORS = [
  { value: '#c9ef7c', label: 'Lime' },
  { value: '#5fd0b5', label: 'Teal' },
  { value: '#73b7ff', label: 'Sky' },
  { value: '#b79bff', label: 'Violet' },
  { value: '#ff8f7a', label: 'Coral' },
  { value: '#f39ac7', label: 'Rose' },
  { value: '#d8c8a0', label: 'Sand' },
  { value: '#a9c0d6', label: 'Steel' },
] as const;

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  const short = /^#?([0-9a-f]{3})$/i.exec(raw);
  if (short) {
    return `#${short[1]
      .split('')
      .map((character) => character + character)
      .join('')}`.toLowerCase();
  }
  const long = /^#?([0-9a-f]{6})$/i.exec(raw);
  return long ? `#${long[1]}`.toLowerCase() : null;
}

export function colorLabel(value: string | null): string {
  if (!value) return 'No color';
  return GROUP_COLORS.find((color) => color.value === value)?.label || value.toUpperCase();
}

export function createGroupId(existingIds: Iterable<string> = []): string {
  const used = new Set(existingIds);
  for (let attempt = 0; attempt < 20; attempt++) {
    const value = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    const id = `GROUP-${value
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 8)
      .toUpperCase()}`;
    if (!used.has(id)) return id;
  }
  throw new Error('Could not create a unique group ID.');
}

export function groupNameExists(groups: FarmGroup[], name: string, excludeId?: string): boolean {
  const normalized = name.trim().toLowerCase();
  return groups.some(
    (group) => group.id !== excludeId && group.name.trim().toLowerCase() === normalized,
  );
}

export function resolveFarmColor(farm: Farm, group?: FarmGroup | null): string {
  return farm.color || group?.color || DEFAULT_FARM_COLOR;
}

export function matchesGroupFilter(farm: Farm, groupFilter: string): boolean {
  if (groupFilter === ALL_GROUPS) return true;
  if (groupFilter === UNGROUPED_GROUPS) return !farm.groupId;
  return farm.groupId === groupFilter;
}

export function filterFarms(farms: Farm[], groupFilter: string): Farm[] {
  return groupFilter === ALL_GROUPS
    ? farms
    : farms.filter((farm) => matchesGroupFilter(farm, groupFilter));
}

export function parseStoredGroups(value: unknown): FarmGroup[] {
  if (!Array.isArray(value)) return [];
  const groups: FarmGroup[] = [];
  const seen = new Set<string>();

  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') continue;
    const group = candidate as Partial<FarmGroup>;
    if (typeof group.id !== 'string' || !group.id.trim() || seen.has(group.id)) continue;
    if (typeof group.name !== 'string' || !group.name.trim()) continue;

    const now = new Date().toISOString();
    seen.add(group.id);
    groups.push({
      id: group.id,
      name: group.name.trim().slice(0, 80),
      color: normalizeHexColor(group.color),
      createdAt: typeof group.createdAt === 'string' ? group.createdAt : now,
      updatedAt:
        typeof group.updatedAt === 'string'
          ? group.updatedAt
          : typeof group.createdAt === 'string'
            ? group.createdAt
            : now,
    });
  }
  return groups;
}
