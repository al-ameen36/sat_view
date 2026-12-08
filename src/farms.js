export const createFarmId = () => {
  const value = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `FARM-${value.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()}`;
};

export const slugify = (value) => value.trim().toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 60);

const validPoint = (point) => Array.isArray(point) && point.length === 2 &&
  Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
  Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;

export function parseStoredFarms(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((farm) =>
    farm && typeof farm.id === 'string' && farm.id.length > 0 &&
    typeof farm.name === 'string' && farm.name.trim().length > 0 &&
    Array.isArray(farm.polygon) && farm.polygon.length >= 3 && farm.polygon.every(validPoint)
  ).map((farm) => ({
    id: farm.id,
    name: farm.name.trim(),
    owner: typeof farm.owner === 'string' ? farm.owner : '',
    crop: typeof farm.crop === 'string' ? farm.crop : '',
    polygon: farm.polygon.map(([lng, lat]) => [lng, lat]),
    createdAt: farm.createdAt || new Date().toISOString(),
    updatedAt: farm.updatedAt || farm.createdAt || new Date().toISOString(),
  }));
}
