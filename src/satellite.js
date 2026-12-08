import { fromUrl, writeArrayBuffer } from 'geotiff';
import proj4 from 'proj4';

const STAC = 'https://earth-search.aws.element84.com/v1/search';
const MAX_PIXELS = 2048; // longest side of the output grid; larger polygons are downsampled
const BANDS = { B02: 'blue', B03: 'green', B04: 'red', B08: 'nir', B11: 'swir16', B12: 'swir22' };

// a stalled range request would otherwise hang the whole flow forever
function withTimeout(p, ms, label) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(`Timed out fetching ${label}. Try again.`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

async function withRetry(fn, tries, ms, label) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await withTimeout(fn(), ms, label); }
    catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function stacQuery(bbox, start, end, query, limit) {
  const { features } = await withRetry(async () => {
    const res = await fetch(STAC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collections: ['sentinel-2-l2a'],
        bbox,
        datetime: `${start}T00:00:00Z/${end}T23:59:59Z`,
        limit,
        ...(query ? { query: { 'eo:cloud_cover': { lt: query } } } : {}),
        sortby: [{ field: 'properties.datetime', direction: 'desc' }],
      }),
    });
    if (!res.ok) throw new Error(`Scene search failed (${res.status})`);
    return res.json();
  }, 2, 30000, 'scene search');
  return features;
}

// fraction of the field's bbox covered by the scene's bbox
const coverageOf = (sceneBbox, fieldBbox) => {
  const w = Math.min(sceneBbox[2], fieldBbox[2]) - Math.max(sceneBbox[0], fieldBbox[0]);
  const h = Math.min(sceneBbox[3], fieldBbox[3]) - Math.max(sceneBbox[1], fieldBbox[1]);
  if (w <= 0 || h <= 0) return 0;
  const fieldArea = Math.max(1e-12, (fieldBbox[2] - fieldBbox[0]) * (fieldBbox[3] - fieldBbox[1]));
  return Math.min(1, (w * h) / fieldArea);
};

// scene-level cloud is only a coarse pre-filter; keep any scene that intersects
// the field and attach its coverage ratio (full containment silently dropped
// tile-edge scenes)
export async function searchScenes(bbox, start, end, maxCloud) {
  const features = await stacQuery(bbox, start, end, maxCloud, 100);
  return features
    .map((f) => ({ f, cov: coverageOf(f.bbox, bbox) }))
    .filter((x) => x.cov > 0)
    .map(({ f, cov }) => Object.assign(f, { coverage: cov }));
}

// unfiltered probe used to explain an empty result: returns the scene with the
// lowest scene-level cloud cover (or null if nothing intersects at all)
export async function probeClearest(bbox, start, end) {
  const features = await stacQuery(bbox, start, end, null, 200);
  if (!features.length) return null;
  return features.reduce((a, b) =>
    a.properties['eo:cloud_cover'] <= b.properties['eo:cloud_cover'] ? a : b);
}

// true per-field cloud scoring: read ONLY the SCL band over the field window
// (tiny request) and count pixels that aren't cloud/shadow/snow/nodata/saturated.
// returns % of the window that is clear, or throws if SCL is unavailable.
export async function scoreFieldClear(item, bbox) {
  const def = utmDef(epsgOf(item));
  const corners = [
    [bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[2], bbox[3]], [bbox[0], bbox[3]],
  ].map(([lng, lat]) => proj4('EPSG:4326', def, [lng, lat]));
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs);
  const ymin = Math.min(...ys), ymax = Math.max(...ys);

  const im = await withRetry(async () => {
    const tif = await fromUrl(item.assets.scl.href);
    return tif.getImage();
  }, 2, 15000, 'SCL header');
  const [ox, oy] = im.getOrigin();
  const [rx, ry] = im.getResolution(); // ry negative
  const cl = (v, max) => Math.max(0, Math.min(max, v));
  const c0 = cl(Math.floor((xmin - ox) / rx), im.getWidth());
  const c1 = cl(Math.ceil((xmax - ox) / rx), im.getWidth());
  const r0 = cl(Math.floor((ymax - oy) / ry), im.getHeight());
  const r1 = cl(Math.ceil((ymin - oy) / ry), im.getHeight());
  if (c1 <= c0 || r1 <= r0) return 0;
  const out = await withRetry(
    () => im.readRasters({ window: [c0, r0, c1, r1], samples: [0], resampleMethod: 'nearest' }),
    2, 15000, 'SCL window'
  );
  const vals = out[0];
  const bad = new Set([0, 1, 3, 8, 9, 10, 11]); // nodata, saturated, shadow, cloud, cirrus, snow
  let good = 0;
  for (let i = 0; i < vals.length; i++) if (!bad.has(vals[i])) good++;
  return (100 * good) / vals.length;
}

const epsgOf = (item) => String(item.properties['proj:code'] || item.properties['proj:epsg']).replace('EPSG:', '');
const utmDef = (epsg) =>
  `+proj=utm +zone=${+epsg.slice(-2)}${epsg.startsWith('327') ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;

function inPoly(x, y, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export async function loadScene(item, polygon /* [[lng,lat],...] */) {
  const epsg = epsgOf(item);
  const def = utmDef(epsg);
  const ring = polygon.map((p) => proj4('EPSG:4326', def, p));
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const [xmin, xmax, ymin, ymax] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

  const open = (k) => withRetry(
    async () => (await fromUrl(item.assets[k].href)).getImage(),
    3, 30000, k
  );
  const redImg = await open('red');
  const [ox, oy] = redImg.getOrigin();
  const [rx, ry] = redImg.getResolution(); // ry is negative
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  const c0 = clamp(Math.floor((xmin - ox) / rx), redImg.getWidth());
  const c1 = clamp(Math.ceil((xmax - ox) / rx), redImg.getWidth());
  const r0 = clamp(Math.floor((ymax - oy) / ry), redImg.getHeight());
  const r1 = clamp(Math.ceil((ymin - oy) / ry), redImg.getHeight());
  if (c1 <= c0 || r1 <= r0) throw new Error('The polygon is outside this scene.');

  const s = Math.max(1, Math.max(c1 - c0, r1 - r0) / MAX_PIXELS);
  const W = Math.ceil((c1 - c0) / s), H = Math.ceil((r1 - r0) / s);
  const X0 = ox + c0 * rx, Y0 = oy + r0 * ry, X1 = ox + c1 * rx, Y1 = oy + r1 * ry;
  const pxX = (X1 - X0) / W, pxY = (Y1 - Y0) / H;

  const read = async (k, img, resample = 'bilinear') => {
    const im = img || (await open(k));
    const [ax, ay] = im.getOrigin();
    const [arx, ary] = im.getResolution();
    const window = [
      Math.floor((X0 - ax) / arx), Math.floor((Y0 - ay) / ary),
      Math.ceil((X1 - ax) / arx), Math.ceil((Y1 - ay) / ary),
    ];
    const out = await withRetry(
      () => im.readRasters({ window, width: W, height: H, resampleMethod: resample, samples: [0] }),
      3, 30000, `${k} pixels`
    );
    return out[0];
  };

  const keys = Object.values(BANDS);
  // SCL is a categorical mask — bilinear would invent class codes at edges
  const raw = await Promise.all([...keys.map((k) => read(k, k === 'red' ? redImg : null)), read('scl', null, 'nearest')]);
  const scl = raw.pop();

  // Scenes processed after 2022-01-25 carry a -1000 DN offset
  const off = item.properties.datetime >= '2022-01-25' ? -0.1 : 0;
  const bands = {};
  Object.keys(BANDS).forEach((name, i) => {
    const out = new Float32Array(W * H);
    for (let p = 0; p < out.length; p++) out[p] = Math.max(0, raw[i][p] * 1e-4 + off);
    bands[name] = out;
  });

  // valid = inside polygon, and SCL is not nodata/saturated/shadow/cloud/snow
  const badScl = new Set([0, 1, 3, 8, 9, 10, 11]);
  const valid = new Uint8Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const p = j * W + i;
      valid[p] = !badScl.has(scl[p]) && inPoly(X0 + (i + 0.5) * pxX, Y0 + (j + 0.5) * pxY, ring) ? 1 : 0;
    }

  const { B02: B, B03: G, B04: R, B08: N, B11: S1, B12: S2 } = bands;
  const fns = {
    NDVI: (p) => (N[p] - R[p]) / (N[p] + R[p]),
    EVI: (p) => (2.5 * (N[p] - R[p])) / (N[p] + 6 * R[p] - 7.5 * B[p] + 1),
    SAVI: (p) => (1.5 * (N[p] - R[p])) / (N[p] + R[p] + 0.5),
    NBR: (p) => (N[p] - S2[p]) / (N[p] + S2[p]),
    NDMI: (p) => (N[p] - S1[p]) / (N[p] + S1[p]),
    NDWI: (p) => (G[p] - N[p]) / (G[p] + N[p]),
    BSI: (p) => (S1[p] + R[p] - (N[p] + B[p])) / (S1[p] + R[p] + N[p] + B[p]),
    ClayRatio: (p) => S1[p] / S2[p],
  };
  const indices = {};
  for (const [name, fn] of Object.entries(fns)) {
    const out = new Float32Array(W * H);
    for (let p = 0; p < out.length; p++) {
      const v = valid[p] ? fn(p) : NaN;
      out[p] = Number.isFinite(v) ? v : NaN;
    }
    indices[name] = out;
  }

  return { W, H, X0, Y0, pxX, pxY, epsg, def, bands, indices, valid, scl, item };
}

/* ---------- exports ---------- */
const layerNames = (r) => [...Object.keys(r.bands), ...Object.keys(r.indices)];
const layerData = (r, n) => r.bands[n] || r.indices[n];

export async function makeGeoTiff(r) {
  const names = layerNames(r), n = names.length;
  const data = new Float32Array(r.W * r.H * n);
  for (let p = 0; p < r.W * r.H; p++)
    names.forEach((name, b) => {
      const v = layerData(r, name)[p];
      data[p * n + b] = r.valid[p] && Number.isFinite(v) ? v : -9999;
    });
  return writeArrayBuffer(data, {
    width: r.W, height: r.H,
    SamplesPerPixel: n,
    BitsPerSample: Array(n).fill(32),
    SampleFormat: Array(n).fill(3),
    PlanarConfiguration: 1,
    PhotometricInterpretation: 1,
    ExtraSamples: Array(n - 1).fill(0),
    ModelPixelScale: [r.pxX, -r.pxY, 0],
    ModelTiepoint: [0, 0, 0, r.X0, r.Y0, 0],
    GTModelTypeGeoKey: 1,
    GTRasterTypeGeoKey: 1,
    ProjectedCSTypeGeoKey: +r.epsg,
    GDAL_NODATA: '-9999',
  });
}

export function makeCsv(r, maxRows = 50000, farm = null) {
  const names = layerNames(r);
  const total = r.valid.reduce((a, b) => a + b, 0);
  const step = Math.max(1, Math.ceil(total / maxRows));
  const inv = proj4(r.def, 'EPSG:4326');
  const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const identityColumns = farm ? ['farm_id', 'farm_name', 'owner_or_manager', 'crop'] : [];
  const identityValues = farm ? [farm.id, farm.name, farm.owner, farm.crop].map(csvCell) : [];
  const rows = [[...identityColumns, 'lon', 'lat', 'x_utm', 'y_utm', ...names].join(',')];
  let seen = 0;
  for (let j = 0; j < r.H; j++)
    for (let i = 0; i < r.W; i++) {
      const p = j * r.W + i;
      if (!r.valid[p] || seen++ % step) continue;
      const x = r.X0 + (i + 0.5) * r.pxX, y = r.Y0 + (j + 0.5) * r.pxY;
      const [lon, lat] = inv.forward([x, y]);
      rows.push([...identityValues, lon.toFixed(6), lat.toFixed(6), x.toFixed(1), y.toFixed(1),
        ...names.map((nm) => { const v = layerData(r, nm)[p]; return Number.isFinite(v) ? v.toFixed(4) : ''; })].join(','));
    }
  return rows.join('\n');
}

export function makeMeta(r, polygon, extra = {}) {
  return JSON.stringify({
    source: 'Sentinel-2 L2A via Earth Search (AWS), ESA/Copernicus',
    scene_id: r.item.id,
    acquired: r.item.properties.datetime,
    scene_cloud_cover_pct: r.item.properties['eo:cloud_cover'],
    crs: `EPSG:${r.epsg}`,
    size: [r.W, r.H],
    pixel_size_m: [r.pxX, -r.pxY],
    top_left_xy: [r.X0, r.Y0],
    geotiff_band_order: layerNames(r),
    nodata: -9999,
    masked_when: 'outside polygon, or SCL class is nodata/saturated/cloud shadow/cloud/cirrus/snow',
    normalization: {
      geotiff:
        'float32 surface reflectance 0-1 = DN * 1e-4, minus 0.1 for scenes acquired >= 2022-01-25 (post-baseline offset); clipped at 0. Index bands are unitless ratios. Nodata = -9999.',
      ai_png:
        'uint8 RGB of one layer, faithful display rendering (no sharpening): true color = per-band 2nd-98th percentile stretch of valid pixels, gamma 0.8, saturation x1.12; index layers = documented fixed ramp/range below. Nodata pixels are transparent. Resized smoothly to <=1024 px longest edge. Suitable as VLM input as-is.',
      csv:
        'One row per valid pixel: farm identity columns when assigned, then lon, lat, x_utm, y_utm, and geotiff_band_order columns (4 decimal places).',
    },
    ...extra,
    polygon_lng_lat: polygon,
  }, null, 2);
}
