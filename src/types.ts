import type { TypedArray } from 'geotiff';

export type LngLat = [number, number];
export type Bbox = [number, number, number, number];

export interface Farm {
  id: string;
  name: string;
  owner: string;
  crop: string;
  polygon: LngLat[];
  groupId: string | null;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FarmGroup {
  id: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FarmDetails {
  name: string;
  owner: string;
  crop: string;
  groupId: string | null;
  color: string | null;
}

export interface FarmGroupDetails {
  name: string;
  color: string | null;
}

export type GroupFilter = string;

export type FarmDialogState =
  | { mode: 'add'; farm: DraftFarm; intent: 'add' | 'analyze' }
  | { mode: 'edit'; farm: Farm; intent: 'edit' };

export type GroupDialogState =
  { mode: 'add'; assignTo: string[] | null } | { mode: 'edit'; group: FarmGroup };

export type DraftFarm = Pick<Farm, 'id' | 'polygon'>;

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface SceneAsset {
  href: string;
  'raster:bands'?: Array<{
    scale?: number;
    offset?: number;
    nodata?: number;
  }>;
}

export interface SceneProperties {
  datetime: string;
  'eo:cloud_cover': number;
  'proj:code'?: string;
  'proj:epsg'?: number | string;
  [key: string]: unknown;
}

export interface SceneItem {
  id: string;
  bbox: Bbox;
  properties: SceneProperties;
  assets: Record<string, SceneAsset>;
  coverage?: number;
  fieldClear?: number | null;
}

export type BandName = 'B02' | 'B03' | 'B04' | 'B08' | 'B11' | 'B12';
export type IndexName = 'NDVI' | 'EVI' | 'SAVI' | 'NBR' | 'NDMI' | 'NDWI' | 'BSI' | 'ClayRatio';
export type LayerKey = 'TRUE' | IndexName;
export type RampName = 'veg' | 'moist' | 'soil';

export type LayerDefinition =
  | { key: 'TRUE'; label: string; help: string; ramp?: never; range?: never }
  | { key: IndexName; label: string; help: string; ramp: RampName; range: [number, number] };

export interface SceneData {
  W: number;
  H: number;
  X0: number;
  Y0: number;
  pxX: number;
  pxY: number;
  epsg: string;
  def: string;
  bands: Record<BandName, Float32Array>;
  indices: Record<IndexName, Float32Array>;
  valid: Uint8Array;
  scl: TypedArray;
  item: SceneItem;
}

export type IndexStats = Partial<Record<IndexName, number>>;
export type ChannelStretch = Record<'r' | 'g' | 'b', [number, number]>;
