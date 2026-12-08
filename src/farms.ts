import { normalizeHexColor } from './groups';
import type { Farm, LngLat } from './types';

export const createFarmId = (): string => {
  const value = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `FARM-${value
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 8)
    .toUpperCase()}`;
};

export const slugify = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

const validPoint = (point: unknown): point is LngLat =>
  Array.isArray(point) &&
  point.length === 2 &&
  Number.isFinite(point[0]) &&
  Number.isFinite(point[1]) &&
  Math.abs(point[0]) <= 180 &&
  Math.abs(point[1]) <= 90;

export function parseStoredFarms(value: unknown): Farm[] {
  if (!Array.isArray(value)) return [];
  const farms: Farm[] = [];

  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') continue;
    const farm = candidate as Partial<Farm>;
    if (
      !farm.id ||
      !farm.name?.trim() ||
      !Array.isArray(farm.polygon) ||
      farm.polygon.length < 3 ||
      !farm.polygon.every(validPoint)
    )
      continue;
    farms.push({
      id: farm.id,
      name: farm.name.trim(),
      owner: typeof farm.owner === 'string' ? farm.owner : '',
      crop: typeof farm.crop === 'string' ? farm.crop : '',
      polygon: farm.polygon.map(([lng, lat]) => [lng, lat]),
      groupId: typeof farm.groupId === 'string' && farm.groupId.trim() ? farm.groupId : null,
      color: normalizeHexColor(farm.color),
      createdAt: farm.createdAt || new Date().toISOString(),
      updatedAt: farm.updatedAt || farm.createdAt || new Date().toISOString(),
    });
  }
  return farms;
}
