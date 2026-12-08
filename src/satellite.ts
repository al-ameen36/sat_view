import { fromUrl, writeArrayBuffer } from 'geotiff';
import type { GeoTIFFImage, TypedArray, TypedArrayArrayWithDimensions } from 'geotiff';
import proj4 from 'proj4';
import type {
  BandName,
  Bbox,
  Farm,
  FarmGroup,
  IndexName,
  LngLat,
  SceneData,
  SceneItem,
} from './types';
import { SOURCE_BY_KEY } from './sources';
import type { SourceKey } from './sources';

const STAC = 'https://earth-search.aws.element84.com/v1/search';
const MAX_PIXELS = 2048;
const BANDS: Record<BandName, string> = {
  B02: 'blue',
  B03: 'green',
  B04: 'red',
  B08: 'nir',
  B11: 'swir16',
  B12: 'swir22',
};

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out fetching ${label}. Try again.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function withRetry<T>(
  fn: () => Promise<T>,
  tries: number,
  ms: number,
  label: string,
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await withTimeout(fn(), ms, label);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

interface StacResponse {
  features: SceneItem[];
}

async function stacQuery(
  bbox: Bbox,
  start: string,
  end: string,
  query: number | null,
  limit: number,
  collection: string,
): Promise<SceneItem[]> {
  const { features } = await withRetry(
    async () => {
      const res = await fetch(STAC, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collections: [collection],
          bbox,
          datetime: `${start}T00:00:00Z/${end}T23:59:59Z`,
          limit,
          ...(query ? { query: { 'eo:cloud_cover': { lt: query } } } : {}),
          sortby: [{ field: 'properties.datetime', direction: 'desc' }],
        }),
      });
      if (!res.ok) throw new Error(`Scene search failed (${res.status})`);
      return res.json() as Promise<StacResponse>;
    },
    2,
    30000,
    'scene search',
  );
  return features;
}

const coverageOf = (sceneBbox: Bbox, fieldBbox: Bbox): number => {
  const w = Math.min(sceneBbox[2], fieldBbox[2]) - Math.max(sceneBbox[0], fieldBbox[0]);
  const h = Math.min(sceneBbox[3], fieldBbox[3]) - Math.max(sceneBbox[1], fieldBbox[1]);
  if (w <= 0 || h <= 0) return 0;
  const fieldArea = Math.max(1e-12, (fieldBbox[2] - fieldBbox[0]) * (fieldBbox[3] - fieldBbox[1]));
  return Math.min(1, (w * h) / fieldArea);
};

export async function searchScenes(
  bbox: Bbox,
  start: string,
  end: string,
  maxCloud: number,
  sourceKey: SourceKey,
): Promise<SceneItem[]> {
  const features = await stacQuery(
    bbox,
    start,
    end,
    maxCloud,
    100,
    SOURCE_BY_KEY[sourceKey].collection,
  );
  return features
    .map((feature) => ({ feature, coverage: coverageOf(feature.bbox, bbox) }))
    .filter((result) => result.coverage > 0)
    .map(({ feature, coverage }) => Object.assign(feature, { coverage }));
}

export async function probeClearest(
  bbox: Bbox,
  start: string,
  end: string,
  sourceKey: SourceKey,
): Promise<SceneItem | null> {
  const features = await stacQuery(
    bbox,
    start,
    end,
    null,
    200,
    SOURCE_BY_KEY[sourceKey].collection,
  );
  if (!features.length) return null;
  return features.reduce((a, b) =>
    a.properties['eo:cloud_cover'] <= b.properties['eo:cloud_cover'] ? a : b,
  );
}

export async function scoreFieldClear(item: SceneItem, bbox: Bbox): Promise<number> {
  const def = utmDef(epsgOf(item));
  const corners = [
    [bbox[0], bbox[1]],
    [bbox[2], bbox[1]],
    [bbox[2], bbox[3]],
    [bbox[0], bbox[3]],
  ].map(([lng, lat]) => proj4('EPSG:4326', def, [lng, lat]));
  const xs = corners.map((point) => point[0]),
    ys = corners.map((point) => point[1]);
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs);
  const ymin = Math.min(...ys),
    ymax = Math.max(...ys);

  const image = await withRetry(
    async () => {
      const tif = await fromUrl(item.assets.scl.href);
      return tif.getImage();
    },
    2,
    15000,
    'SCL header',
  );
  const [ox, oy] = image.getOrigin();
  const [rx, ry] = image.getResolution();
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
  const c0 = clamp(Math.floor((xmin - ox) / rx), image.getWidth());
  const c1 = clamp(Math.ceil((xmax - ox) / rx), image.getWidth());
  const r0 = clamp(Math.floor((ymax - oy) / ry), image.getHeight());
  const r1 = clamp(Math.ceil((ymin - oy) / ry), image.getHeight());
  if (c1 <= c0 || r1 <= r0) return 0;
  const out = await withRetry(
    () => image.readRasters({ window: [c0, r0, c1, r1], samples: [0], resampleMethod: 'nearest' }),
    2,
    15000,
    'SCL window',
  );
  const values = (out as TypedArrayArrayWithDimensions)[0];
  const bad = new Set([0, 1, 3, 8, 9, 10, 11]);
  let good = 0;
  for (let i = 0; i < values.length; i++) if (!bad.has(values[i])) good++;
  return (100 * good) / values.length;
}

const epsgOf = (item: SceneItem): string =>
  String(item.properties['proj:code'] || item.properties['proj:epsg']).replace('EPSG:', '');
const utmDef = (epsg: string): string =>
  `+proj=utm +zone=${+epsg.slice(-2)}${epsg.startsWith('327') ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;

function inPoly(x: number, y: number, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export async function loadScene(item: SceneItem, polygon: LngLat[]): Promise<SceneData> {
  const epsg = epsgOf(item);
  const def = utmDef(epsg);
  const ring = polygon.map((point) => proj4('EPSG:4326', def, point));
  const xs = ring.map((point) => point[0]),
    ys = ring.map((point) => point[1]);
  const [xmin, xmax, ymin, ymax] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];

  const open = (key: string): Promise<GeoTIFFImage> =>
    withRetry(async () => (await fromUrl(item.assets[key].href)).getImage(), 3, 30000, key);
  const redImage = await open('red');
  const [ox, oy] = redImage.getOrigin();
  const [rx, ry] = redImage.getResolution();
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
  const c0 = clamp(Math.floor((xmin - ox) / rx), redImage.getWidth());
  const c1 = clamp(Math.ceil((xmax - ox) / rx), redImage.getWidth());
  const r0 = clamp(Math.floor((ymax - oy) / ry), redImage.getHeight());
  const r1 = clamp(Math.ceil((ymin - oy) / ry), redImage.getHeight());
  if (c1 <= c0 || r1 <= r0) throw new Error('The polygon is outside this scene.');

  const s = Math.max(1, Math.max(c1 - c0, r1 - r0) / MAX_PIXELS);
  const W = Math.ceil((c1 - c0) / s),
    H = Math.ceil((r1 - r0) / s);
  const X0 = ox + c0 * rx,
    Y0 = oy + r0 * ry,
    X1 = ox + c1 * rx,
    Y1 = oy + r1 * ry;
  const pxX = (X1 - X0) / W,
    pxY = (Y1 - Y0) / H;

  const read = async (
    key: string,
    image: GeoTIFFImage | null,
    resample = 'bilinear',
  ): Promise<TypedArray> => {
    const currentImage = image || (await open(key));
    const [ax, ay] = currentImage.getOrigin();
    const [arx, ary] = currentImage.getResolution();
    const window = [
      Math.floor((X0 - ax) / arx),
      Math.floor((Y0 - ay) / ary),
      Math.ceil((X1 - ax) / arx),
      Math.ceil((Y1 - ay) / ary),
    ];
    const out = await withRetry(
      () =>
        currentImage.readRasters({
          window,
          width: W,
          height: H,
          resampleMethod: resample,
          samples: [0],
        }),
      3,
      30000,
      `${key} pixels`,
    );
    return (out as TypedArrayArrayWithDimensions)[0];
  };

  const keys = Object.values(BANDS);
  const raw: TypedArray[] = await Promise.all([
    ...keys.map((key) => read(key, key === 'red' ? redImage : null)),
    read('scl', null, 'nearest'),
  ]);
  const scl = raw.pop();
  if (!scl) throw new Error('The scene classification band is unavailable.');

  const off =
    item.assets.blue['raster:bands']?.[0]?.offset ??
    (item.properties.datetime >= '2022-01-25' ? -0.1 : 0);
  const scale = item.assets.blue['raster:bands']?.[0]?.scale ?? 1e-4;
  const bands = {} as SceneData['bands'];
  (Object.keys(BANDS) as BandName[]).forEach((name, i) => {
    const out = new Float32Array(W * H);
    for (let p = 0; p < out.length; p++) out[p] = Math.max(0, raw[i][p] * scale + off);
    bands[name] = out;
  });

  const badScl = new Set([0, 1, 3, 8, 9, 10, 11]);
  const valid = new Uint8Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const p = j * W + i;
      valid[p] =
        !badScl.has(scl[p]) && inPoly(X0 + (i + 0.5) * pxX, Y0 + (j + 0.5) * pxY, ring) ? 1 : 0;
    }

  const { B02: B, B03: G, B04: R, B08: N, B11: S1, B12: S2 } = bands;
  const fns: Record<IndexName, (p: number) => number> = {
    NDVI: (p) => (N[p] - R[p]) / (N[p] + R[p]),
    EVI: (p) => (2.5 * (N[p] - R[p])) / (N[p] + 6 * R[p] - 7.5 * B[p] + 1),
    SAVI: (p) => (1.5 * (N[p] - R[p])) / (N[p] + R[p] + 0.5),
    NBR: (p) => (N[p] - S2[p]) / (N[p] + S2[p]),
    NDMI: (p) => (N[p] - S1[p]) / (N[p] + S1[p]),
    NDWI: (p) => (G[p] - N[p]) / (G[p] + N[p]),
    BSI: (p) => (S1[p] + R[p] - (N[p] + B[p])) / (S1[p] + R[p] + N[p] + B[p]),
    ClayRatio: (p) => S1[p] / S2[p],
  };
  const indices = {} as SceneData['indices'];
  for (const [name, fn] of Object.entries(fns) as [IndexName, (p: number) => number][]) {
    const out = new Float32Array(W * H);
    for (let p = 0; p < out.length; p++) {
      const value = valid[p] ? fn(p) : NaN;
      out[p] = Number.isFinite(value) ? value : NaN;
    }
    indices[name] = out;
  }

  return { W, H, X0, Y0, pxX, pxY, epsg, def, bands, indices, valid, scl, item };
}

const layerNames = (data: SceneData): string[] => [
  ...Object.keys(data.bands),
  ...Object.keys(data.indices),
];
const layerData = (data: SceneData, name: string): Float32Array =>
  data.bands[name as BandName] || data.indices[name as IndexName];

export async function makeGeoTiff(data: SceneData): Promise<ArrayBuffer> {
  const names = layerNames(data),
    n = names.length;
  const values = new Float32Array(data.W * data.H * n);
  for (let p = 0; p < data.W * data.H; p++)
    names.forEach((name, band) => {
      const value = layerData(data, name)[p];
      values[p * n + band] = data.valid[p] && Number.isFinite(value) ? value : -9999;
    });
  return writeArrayBuffer(values, {
    width: data.W,
    height: data.H,
    SamplesPerPixel: n,
    BitsPerSample: Array(n).fill(32),
    SampleFormat: Array(n).fill(3),
    PlanarConfiguration: 1,
    PhotometricInterpretation: 1,
    ExtraSamples: Array(n - 1).fill(0),
    ModelPixelScale: [data.pxX, -data.pxY, 0],
    ModelTiepoint: [0, 0, 0, data.X0, data.Y0, 0],
    GTModelTypeGeoKey: 1,
    GTRasterTypeGeoKey: 1,
    ProjectedCSTypeGeoKey: +data.epsg,
    GDAL_NODATA: '-9999',
  }) as ArrayBuffer;
}

export function makeCsv(
  data: SceneData,
  maxRows = 50000,
  farm: Farm | null = null,
  group: FarmGroup | null = null,
): string {
  const names = layerNames(data);
  const total = data.valid.reduce((a, b) => a + b, 0);
  const step = Math.max(1, Math.ceil(total / maxRows));
  const inv = proj4(data.def, 'EPSG:4326');
  const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const identityColumns = farm
    ? ['farm_id', 'farm_name', 'owner_or_manager', 'crop', 'group_id', 'group_name']
    : [];
  const identityValues = farm
    ? [farm.id, farm.name, farm.owner, farm.crop, group?.id ?? '', group?.name ?? ''].map(csvCell)
    : [];
  const rows = [[...identityColumns, 'lon', 'lat', 'x_utm', 'y_utm', ...names].join(',')];
  let seen = 0;
  for (let j = 0; j < data.H; j++)
    for (let i = 0; i < data.W; i++) {
      const p = j * data.W + i;
      if (!data.valid[p] || seen++ % step) continue;
      const x = data.X0 + (i + 0.5) * data.pxX,
        y = data.Y0 + (j + 0.5) * data.pxY;
      const [lon, lat] = inv.forward([x, y]);
      rows.push(
        [
          ...identityValues,
          lon.toFixed(6),
          lat.toFixed(6),
          x.toFixed(1),
          y.toFixed(1),
          ...names.map((name) => {
            const value = layerData(data, name)[p];
            return Number.isFinite(value) ? value.toFixed(4) : '';
          }),
        ].join(','),
      );
    }
  return rows.join('\n');
}

export function makeMeta(
  data: SceneData,
  polygon: LngLat[],
  sourceKey: SourceKey,
  extra: Record<string, unknown> = {},
): string {
  const source = SOURCE_BY_KEY[sourceKey];
  return JSON.stringify(
    {
      source: source.metaLabel,
      collection: source.collection,
      scene_id: data.item.id,
      acquired: data.item.properties.datetime,
      scene_cloud_cover_pct: data.item.properties['eo:cloud_cover'],
      crs: `EPSG:${data.epsg}`,
      size: [data.W, data.H],
      pixel_size_m: [data.pxX, -data.pxY],
      top_left_xy: [data.X0, data.Y0],
      geotiff_band_order: layerNames(data),
      nodata: -9999,
      masked_when:
        'outside polygon, or SCL class is nodata/saturated/cloud shadow/cloud/cirrus/snow',
      normalization: {
        geotiff:
          'float32 surface reflectance 0-1 = DN * STAC asset raster scale + offset, clipped at 0. Earth Search supplies scale 0.0001 and offset -0.1 for processing baseline 04.00+ (including Collection 1 reprocessed scenes), falling back to the acquisition-date baseline rule when absent. Index bands are unitless ratios. Nodata = -9999.',
        ai_png:
          'uint8 RGB of one layer, faithful display rendering (no sharpening): true color = per-band 2nd-98th percentile stretch of valid pixels, gamma 0.8, saturation x1.12; index layers = documented fixed ramp/range below. Nodata pixels are transparent. Resized smoothly to <=1024 px longest edge. Suitable as VLM input as-is.',
        csv: 'One row per valid pixel: farm and group identity columns when assigned, then lon, lat, x_utm, y_utm, and geotiff_band_order columns (4 decimal places).',
      },
      ...extra,
      polygon_lng_lat: polygon,
    },
    null,
    2,
  );
}
