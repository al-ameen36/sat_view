export type SourceKey = 'sentinel-2-l2a' | 'sentinel-2-c1-l2a';

export interface SatelliteSource {
  key: SourceKey;
  collection: string;
  label: string;
  description: string;
  resolutionM: number;
  metaLabel: string;
}

export const SOURCE_BY_KEY: Record<SourceKey, SatelliteSource> = {
  'sentinel-2-l2a': {
    key: 'sentinel-2-l2a',
    collection: 'sentinel-2-l2a',
    label: 'Sentinel-2 L2A',
    description: 'Original Earth Search archive',
    resolutionM: 10,
    metaLabel: 'Sentinel-2 L2A via Earth Search (AWS), ESA/Copernicus',
  },
  'sentinel-2-c1-l2a': {
    key: 'sentinel-2-c1-l2a',
    collection: 'sentinel-2-c1-l2a',
    label: 'Sentinel-2 C1 L2A',
    description: 'Collection 1 reprocessed archive',
    resolutionM: 10,
    metaLabel: 'Sentinel-2 Collection 1 L2A via Earth Search (AWS), ESA/Copernicus',
  },
};

export const SATELLITE_SOURCES = Object.values(SOURCE_BY_KEY);
export const DEFAULT_SOURCE_KEY: SourceKey = 'sentinel-2-l2a';

export function isSourceKey(value: string): value is SourceKey {
  return Object.prototype.hasOwnProperty.call(SOURCE_BY_KEY, value);
}
