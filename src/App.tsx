import { useEffect, useMemo, useRef, useState } from 'react';
import { Satellite } from 'lucide-react';
import {
  searchScenes,
  probeClearest,
  scoreFieldClear,
  loadScene,
  makeGeoTiff,
  makeCsv,
  makeMeta,
} from './satellite';
import { createFarmId, slugify } from './farms';
import useFarms from './hooks/useFarms';
import MapPicker from './components/MapPicker';
import MapToolbar from './components/MapToolbar';
import FarmFormDialog from './components/FarmFormDialog';
import FarmLibraryDialog from './components/FarmLibraryDialog';
import AnalysisPanel from './components/AnalysisPanel';
import PreviewDialog from './components/PreviewDialog';
import FarmContextMenu from './components/FarmContextMenu';
import DeleteFarmDialog from './components/DeleteFarmDialog';
import SourceSelector from './components/SourceSelector';
import { DEFAULT_SOURCE_KEY, isSourceKey, SOURCE_BY_KEY } from './sources';
import type { SourceKey } from './sources';
import type {
  Bbox,
  ChannelStretch,
  Coordinates,
  DraftFarm,
  Farm,
  FarmDetails,
  FarmDialogState,
  IndexName,
  IndexStats,
  LayerDefinition,
  LayerKey,
  LngLat,
  RampName,
  SceneData,
  SceneItem,
  ScreenPoint,
} from './types';

const RAMPS: Record<RampName, string[]> = {
  veg: ['#7a4a21', '#d9b45a', '#e8e17a', '#8fc75a', '#1f7a3a', '#0b4a24'],
  moist: ['#7a4a21', '#d9b45a', '#f2f0c9', '#6fb7d8', '#1c4f9c'],
  soil: ['#2e6b3a', '#b9c97a', '#e5d3a3', '#c08a55', '#7a4a21'],
};
const LAYERS: LayerDefinition[] = [
  { key: 'TRUE', label: 'True color', help: 'What the farm looks like to the eye' },
  {
    key: 'NDVI',
    label: 'NDVI',
    ramp: 'veg',
    range: [-0.1, 0.9],
    help: 'Plant greenness and vigor',
  },
  {
    key: 'EVI',
    label: 'EVI',
    ramp: 'veg',
    range: [0, 0.8],
    help: 'Greenness, better in dense crops',
  },
  {
    key: 'SAVI',
    label: 'SAVI',
    ramp: 'veg',
    range: [0, 0.8],
    help: 'Greenness corrected for bare soil',
  },
  { key: 'NBR', label: 'NBR', ramp: 'veg', range: [-0.2, 0.8], help: 'Crop stress and residue' },
  {
    key: 'NDMI',
    label: 'NDMI',
    ramp: 'moist',
    range: [-0.4, 0.6],
    help: 'Water content in leaves',
  },
  {
    key: 'NDWI',
    label: 'NDWI',
    ramp: 'moist',
    range: [-0.5, 0.5],
    help: 'Surface water and wet ground',
  },
  { key: 'BSI', label: 'BSI', ramp: 'soil', range: [-0.4, 0.4], help: 'Exposed bare soil' },
  {
    key: 'ClayRatio',
    label: 'Clay ratio',
    ramp: 'soil',
    range: [0.9, 1.6],
    help: 'SWIR1/SWIR2, a clay mineral proxy',
  },
];

const hex = (value: string): number[] => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
function colorAt(ramp: RampName, t: number): number[] {
  const stops = RAMPS[ramp].map(hex);
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x)),
    f = x - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
}
const ymd = (date: Date): string => date.toISOString().slice(0, 10);
const SOURCE_STORAGE_KEY = 'farmsat.source.v1';
function readSourceKey(): SourceKey {
  try {
    const stored = localStorage.getItem(SOURCE_STORAGE_KEY);
    return stored && isSourceKey(stored) ? stored : DEFAULT_SOURCE_KEY;
  } catch {
    return DEFAULT_SOURCE_KEY;
  }
}
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const fetchWithTimeout = (url: string, ms: number): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
};
const save = (blob: Blob, name: string): void => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

function scaleUpInto(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  dw: number,
  dh: number,
): void {
  let cur = src;
  while (cur.width * 2 < dw && cur.height * 2 < dh) {
    const n = document.createElement('canvas');
    n.width = Math.min(dw, cur.width * 2);
    n.height = Math.min(dh, cur.height * 2);
    const nc = n.getContext('2d');
    if (!nc) throw new Error('Canvas rendering is unavailable.');
    nc.imageSmoothingEnabled = true;
    nc.imageSmoothingQuality = 'high';
    nc.drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  ctx.drawImage(cur, 0, 0, dw, dh);
}

function unsharp(rgba: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const hor = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = y * w + (x > 0 ? x - 1 : 0);
      const r = y * w + (x < w - 1 ? x + 1 : w - 1);
      for (let c = 0; c < 3; c++)
        hor[i * 3 + c] = (rgba[l * 4 + c] + rgba[i * 4 + c] + rgba[r * 4 + c]) / 3;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const u = (y > 0 ? y - 1 : 0) * w + x;
      const d = (y < h - 1 ? y + 1 : h - 1) * w + x;
      for (let c = 0; c < 3; c++) {
        const blur = (hor[u * 3 + c] + hor[i * 3 + c] + hor[d * 3 + c]) / 3;
        rgba[i * 4 + c] = rgba[i * 4 + c] + (rgba[i * 4 + c] - blur) * amount;
      }
    }
  }
}

// The preview and exports share this renderer so they always represent the same pixels.
function renderLayerNat(
  data: SceneData,
  layer: LayerKey,
  def: LayerDefinition,
  stretch: ChannelStretch,
): HTMLCanvasElement {
  const { W, H } = data;
  const nat = document.createElement('canvas');
  nat.width = W;
  nat.height = H;
  const nctx = nat.getContext('2d');
  if (!nctx) throw new Error('Canvas rendering is unavailable.');
  const img = nctx.createImageData(W, H);
  const chan = (v: number, [lo, hi]: [number, number]) =>
    Math.pow(Math.min(1, Math.max(0, (v - lo) / (hi - lo))), 0.8) * 255;
  for (let p = 0; p < W * H; p++) {
    let rgb = null;
    if (data.valid[p]) {
      if (layer === 'TRUE') {
        const r = chan(data.bands.B04[p], stretch.r);
        const g = chan(data.bands.B03[p], stretch.g);
        const b = chan(data.bands.B02[p], stretch.b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        rgb = [lum + (r - lum) * 1.12, lum + (g - lum) * 1.12, lum + (b - lum) * 1.12];
      } else if (def.ramp) {
        const v = data.indices[layer][p];
        if (Number.isFinite(v))
          rgb = colorAt(def.ramp, (v - def.range[0]) / (def.range[1] - def.range[0]));
      }
    }
    img.data.set(rgb ? [...rgb, 255] : [0, 0, 0, 0], p * 4);
  }
  nctx.putImageData(img, 0, 0);
  return nat;
}

export default function App() {
  const { farms, addFarm, updateFarm, deleteFarm, storageError } = useFarms();
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(null);
  const [analysisFarmId, setAnalysisFarmId] = useState<string | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [draft, setDraft] = useState<DraftFarm | null>(null);
  const [farmDialog, setFarmDialog] = useState<FarmDialogState | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Farm | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ farmId: string; point: ScreenPoint } | null>(
    null,
  );
  const [drawRequest, setDrawRequest] = useState(0);
  const [goTo, setGoTo] = useState<Coordinates | null>(null);
  const [coordsText, setCoordsText] = useState('');
  const [mapStatus, setMapStatus] = useState('');
  const [locating, setLocating] = useState(false);
  const [days, setDays] = useState(90);
  const [maxCloud, setMaxCloud] = useState(60);
  const [sourceKey, setSourceKey] = useState<SourceKey>(readSourceKey);
  const [scenes, setScenes] = useState<SceneItem[]>([]);
  const [sceneId, setSceneId] = useState('');
  const [data, setData] = useState<SceneData | null>(null);
  const [layer, setLayer] = useState<LayerKey>('NDVI');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<'search' | 'imagery' | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [tick, setTick] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);

  const selectedFarm = farms.find((farm) => farm.id === selectedFarmId) || null;
  const analysisFarm = farms.find((farm) => farm.id === analysisFarmId) || null;
  const contextFarm = farms.find((farm) => farm.id === contextMenu?.farmId) || null;
  const farm = analysisFarm;
  const polygon = analysisFarm?.polygon || null;
  const source = SOURCE_BY_KEY[sourceKey];

  const bbox = useMemo<Bbox | null>(() => {
    if (!polygon) return null;
    const lo = polygon.map((p) => p[0]),
      la = polygon.map((p) => p[1]);
    return [Math.min(...lo), Math.min(...la), Math.max(...lo), Math.max(...la)];
  }, [polygon]);

  function goToCoords() {
    const nums = coordsText
      .split(/[,\s;]+/)
      .filter((s) => s.length)
      .map(Number);
    if (nums.length !== 2 || !nums.every((n) => Number.isFinite(n))) {
      setMapStatus('Enter exactly two numbers: lat, lng (e.g. 9.07, 7.40).');
      return;
    }
    const [lat, lng] = nums;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setMapStatus('Coordinates out of range — lat ±90, lng ±180.');
      return;
    }
    setGoTo({ lat, lng });
    setMapStatus(
      `View moved to ${lat.toFixed(5)}, ${lng.toFixed(5)}. Draw a farm or choose a saved farm to continue.`,
    );
  }

  async function locateByIp() {
    try {
      const response = await fetchWithTimeout('https://ipinfo.io/json', 8000);
      if (!response.ok) throw new Error(`IP location failed (${response.status})`);
      const result = (await response.json()) as { loc?: string; city?: string; region?: string };
      const match = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(result.loc || '');
      if (!match) throw new Error('No coordinates were returned.');
      const lat = Number(match[1]),
        lng = Number(match[2]);
      setGoTo({ lat, lng });
      const label = [result.city, result.region].filter(Boolean).join(', ') || `${lat}, ${lng}`;
      setMapStatus(
        `Approximate location from network IP (${label}) — coarse accuracy; zoom in or draw the farm.`,
      );
    } catch (error) {
      setMapStatus(`Location unavailable — ${errorMessage(error)}. Enter coordinates instead.`);
    } finally {
      setLocating(false);
    }
  }

  function locateMe() {
    if (locating) return;
    setLocating(true);
    setMapStatus('Finding your location…');
    if (!navigator.geolocation) {
      setMapStatus('Browser geolocation is unavailable. Trying an approximate IP location…');
      void locateByIp();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude,
          lng = position.coords.longitude;
        setGoTo({ lat, lng });
        setMapStatus(`Moved to your location (${lat.toFixed(5)}, ${lng.toFixed(5)}).`);
        setLocating(false);
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setMapStatus(
            'Location unavailable — permission denied. Enable location for this site or enter coordinates.',
          );
          setLocating(false);
          return;
        }
        setMapStatus('Browser location failed. Trying an approximate IP location…');
        void locateByIp();
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  function resetAnalysis() {
    setScenes([]);
    setSceneId('');
    setData(null);
    setStatus('');
    setBusy(false);
    setBusyAction(null);
    setPreviewOpen(false);
    setRenderError(null);
    setZoomed(false);
  }

  function closeAnalysis() {
    setAnalysisOpen(false);
    setAnalysisFarmId(null);
    resetAnalysis();
  }

  function changeSource(nextKey: SourceKey) {
    if (nextKey === sourceKey) return;
    const nextSource = SOURCE_BY_KEY[nextKey];
    setSourceKey(nextKey);
    try {
      localStorage.setItem(SOURCE_STORAGE_KEY, nextKey);
    } catch {
      // The source still applies for this session when storage is unavailable.
    }
    if (analysisOpen) {
      resetAnalysis();
      setStatus(`${nextSource.label} selected. Find scenes again for this farm.`);
    } else {
      setMapStatus(`Imagery source set to ${nextSource.label}.`);
    }
  }

  function openAnalysis(nextFarm: Farm) {
    setContextMenu(null);
    resetAnalysis();
    setSelectedFarmId(nextFarm.id);
    setAnalysisFarmId(nextFarm.id);
    setAnalysisOpen(true);
    setLibraryOpen(false);
    setMapStatus('');
  }

  function startDrawing() {
    setContextMenu(null);
    if (draft && !window.confirm('Replace the current unsaved area with a new drawing?')) return;
    if (analysisOpen) closeAnalysis();
    setLibraryOpen(false);
    setFarmDialog(null);
    setSelectedFarmId(null);
    setDraft(null);
    setDrawRequest((value) => value + 1);
    setMapStatus(
      'Draw the farm boundary on the map. You will identify it when the shape is complete.',
    );
  }

  function handlePolygon(points: LngLat[]) {
    if (analysisOpen) closeAnalysis();
    const nextDraft = { id: createFarmId(), polygon: points };
    setDraft(nextDraft);
    setSelectedFarmId(null);
    setFarmDialog({ mode: 'add', farm: nextDraft, intent: 'add' });
    setMapStatus('');
  }

  function selectFarm(id: string) {
    setContextMenu(null);
    if (analysisOpen && id !== analysisFarmId) closeAnalysis();
    setSelectedFarmId(id);
  }

  function editFarm(nextFarm: Farm) {
    setContextMenu(null);
    setLibraryOpen(false);
    setFarmDialog({ mode: 'edit', farm: nextFarm, intent: 'edit' });
  }

  function saveFarm(details: FarmDetails) {
    if (!farmDialog) return;
    if (farmDialog.mode === 'edit') {
      updateFarm(farmDialog.farm.id, details);
      setMapStatus(`${details.name} was updated.`);
      setFarmDialog(null);
      return;
    }
    const newFarm = addFarm(details, farmDialog.farm.polygon, farmDialog.farm.id);
    const shouldAnalyze = farmDialog.intent === 'analyze';
    setDraft(null);
    setSelectedFarmId(newFarm.id);
    setFarmDialog(null);
    if (shouldAnalyze) openAnalysis(newFarm);
    else setMapStatus(`${newFarm.name} was saved to your farm library.`);
  }

  function removeFarm(nextFarm: Farm) {
    setDeleteCandidate(null);
    setContextMenu(null);
    deleteFarm(nextFarm.id);
    if (analysisFarmId === nextFarm.id) closeAnalysis();
    if (selectedFarmId === nextFarm.id) setSelectedFarmId(null);
    if (farmDialog?.farm.id === nextFarm.id) setFarmDialog(null);
    setMapStatus(`${nextFarm.name} was removed from this device.`);
  }

  async function findScenes() {
    if (!bbox) {
      setStatus('Select a farm before searching for scenes.');
      return;
    }
    setBusy(true);
    setBusyAction('search');
    setData(null);
    setScenes([]);
    setSceneId('');
    try {
      setStatus(`Searching for ${source.label} scenes…`);
      const end = new Date(),
        start = new Date(Date.now() - days * 864e5);
      const from = ymd(start),
        to = ymd(end);
      const found = await searchScenes(bbox, from, to, maxCloud, sourceKey);
      if (!found.length) {
        const cl = await probeClearest(bbox, from, to, sourceKey);
        if (cl) {
          const c = Math.round(cl.properties['eo:cloud_cover']);
          throw new Error(
            `No scenes under ${maxCloud}% cloud cover here (${from} – ${to}). ` +
              `The clearest was ${c}% on ${cl.properties.datetime.slice(0, 10)} — ` +
              `raise Max cloud to ${c}, or extend Look back.`,
          );
        }
        throw new Error(
          `No ${source.label} scenes cover this area between ${from} and ${to}. Extend Look back.`,
        );
      }
      setStatus('Scoring cloud cover over your farm…');
      await Promise.all(
        found.slice(0, 15).map((f) =>
          scoreFieldClear(f, bbox).then(
            (v) => {
              f.fieldClear = v;
            },
            () => {
              f.fieldClear = null;
            },
          ),
        ),
      );
      const score = (s: SceneItem): number =>
        (s.fieldClear != null ? s.fieldClear : 100 - s.properties['eo:cloud_cover']) *
        (s.coverage ?? 1);
      found.sort(
        (a, b) => score(b) - score(a) || b.properties.datetime.localeCompare(a.properties.datetime),
      );
      setScenes(found);
      const best = found[0];
      setSceneId(best.id);
      const clear = best.fieldClear;
      let msg = `${found.length} scene${found.length > 1 ? 's' : ''} found (${from} – ${to}).`;
      if (clear != null) {
        msg += ` Best over your farm: ${Math.round(clear)}% clear.`;
        if (clear < 10) msg += ' Every date is mostly cloudy over this farm — extend Look back.';
      }
      setStatus(msg);
    } catch (error) {
      setStatus(errorMessage(error));
    }
    setBusy(false);
    setBusyAction(null);
  }

  async function fetchImagery() {
    const item = scenes.find((scene) => scene.id === sceneId);
    if (!item || !polygon) {
      setStatus('Select a farm and capture before loading imagery.');
      return;
    }
    setBusy(true);
    setBusyAction('imagery');
    try {
      setStatus('Downloading bands for your farm…');
      setRenderError(null);
      setData(await loadScene(item, polygon));
      setStatus('Done. Pick a layer to preview, then export.');
      setZoomed(false);
      setPreviewOpen(true);
    } catch (error) {
      setStatus(errorMessage(error));
    }
    setBusy(false);
    setBusyAction(null);
  }

  const def = LAYERS.find((item) => item.key === layer)!;
  const stretch = useMemo<ChannelStretch | null>(() => {
    if (!data) return null;
    const { W, H, valid, bands } = data;
    const total = W * H;
    const step = Math.max(1, Math.floor(total / 150000));
    const out = {} as ChannelStretch;
    (
      [
        ['r', 'B04'],
        ['g', 'B03'],
        ['b', 'B02'],
      ] as const
    ).forEach(([ch, key]) => {
      const vals: number[] = [];
      for (let p = 0; p < total; p += step) if (valid[p]) vals.push(bands[key][p]);
      if (!vals.length) {
        out[ch] = [0, 0.25];
        return;
      }
      vals.sort((a, b) => a - b);
      const q = (f: number): number =>
        vals[Math.min(vals.length - 1, Math.floor(f * (vals.length - 1)))];
      const lo = q(0.02),
        hi = q(0.98);
      out[ch] = [lo, hi > lo ? hi : lo + 1e-4];
    });
    return out;
  }, [data]);

  const validCount = useMemo(() => {
    if (!data) return 0;
    let n = 0;
    for (let p = 0; p < data.valid.length; p++) n += data.valid[p];
    return n;
  }, [data]);

  useEffect(() => {
    const onResize = () => setTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!data || !stretch || !canvas.current || !validCount) return;
    const frame = requestAnimationFrame(() => {
      try {
        const { W, H } = data;
        const cv = canvas.current;
        if (!cv) return;
        const dpr = window.devicePixelRatio || 1;
        const nat = renderLayerNat(data, layer, def, stretch);
        const wrap = cv.parentElement;
        if (!wrap) return;
        const fitW = wrap.clientWidth || 640;
        const fitH = Math.max(160, wrap.clientHeight || window.innerHeight * 0.5);
        const scale = zoomed ? 1 : Math.min(fitW / W, fitH / H);
        const cssW = Math.max(1, Math.round(W * scale));
        const cssH = Math.max(1, Math.round(H * scale));
        cv.style.width = `${cssW}px`;
        cv.style.height = `${cssH}px`;
        cv.width = Math.max(1, Math.round(cssW * dpr));
        cv.height = Math.max(1, Math.round(cssH * dpr));
        const ctx = cv.getContext('2d');
        if (!ctx) throw new Error('Canvas rendering is unavailable.');
        if (zoomed) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(nat, 0, 0, cv.width, cv.height);
        } else {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          scaleUpInto(ctx, nat, cv.width, cv.height);
          if (cv.width > W) {
            const id = ctx.getImageData(0, 0, cv.width, cv.height);
            unsharp(id.data, cv.width, cv.height, 0.55);
            ctx.putImageData(id, 0, 0);
          }
        }
        setRenderError(null);
      } catch (error) {
        setRenderError(errorMessage(error));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [data, layer, def, previewOpen, stretch, zoomed, tick, validCount]);

  const stats = useMemo<IndexStats>(() => {
    if (!data) return {};
    const out: IndexStats = {};
    for (const [k, arr] of Object.entries(data.indices) as [IndexName, Float32Array][]) {
      let s = 0,
        n = 0;
      for (const v of arr)
        if (Number.isFinite(v)) {
          s += v;
          n++;
        }
      out[k] = n ? s / n : NaN;
    }
    return out;
  }, [data]);

  const farmStem = farm ? `${slugify(farm.name) || 'untitled-farm'}_${farm.id}` : 'farm';
  const stem = data
    ? `${farmStem}_${data.item.properties.datetime.slice(0, 10)}_${data.item.id}`
    : '';
  const selScene = scenes.find((s) => s.id === sceneId);
  const metaExtra = () => ({
    farm: farm
      ? {
          id: farm.id,
          name: farm.name.trim(),
          owner_or_manager: farm.owner.trim(),
          crop: farm.crop.trim(),
        }
      : null,
    selected_layer: layer,
    layer_range: def.ramp ? def.range : null,
    layer_ramp_colors: def.ramp ? RAMPS[def.ramp] : null,
    index_means: Object.fromEntries(
      (Object.entries(stats) as [IndexName, number | undefined][]).map(([k, v]) => [
        k,
        typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(4) : null,
      ]),
    ),
    field_clear_over_polygon_pct:
      selScene && selScene.fieldClear != null ? Math.round(selScene.fieldClear) : null,
    ai_png: {
      file: `${stem}_${layer}_ai1024.png`,
      longest_edge_px: 1024,
      encoding: 'PNG, uint8 RGBA, nodata transparent',
      sharpening: 'none (faithful rendering for model input)',
      recipe: def.ramp
        ? `${layer}: fixed ramp ${RAMPS[def.ramp].join(' ')} over range ${def.range[0]}..${def.range[1]}`
        : 'true color: per-band 2nd-98th percentile stretch of valid pixels, gamma 0.8, saturation x1.12',
    },
  });
  const exportPng = () => {
    if (!data || !stretch || !validCount) return;
    try {
      renderLayerNat(data, layer, def, stretch).toBlob((blob) => {
        if (blob) save(blob, `${stem}_${layer}.png`);
      });
    } catch (error) {
      setStatus(`PNG export failed: ${errorMessage(error)}`);
    }
  };
  const exportAiPng = () => {
    if (!data || !stretch || !validCount || !polygon) return;
    try {
      const nat = renderLayerNat(data, layer, def, stretch);
      let out = nat;
      const scale = Math.min(1, 1024 / Math.max(nat.width, nat.height));
      if (scale < 1) {
        out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(nat.width * scale));
        out.height = Math.max(1, Math.round(nat.height * scale));
        const c = out.getContext('2d');
        if (!c) throw new Error('Canvas rendering is unavailable.');
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'high';
        c.drawImage(nat, 0, 0, out.width, out.height);
      }
      out.toBlob((blob) => {
        if (!blob) return;
        save(blob, `${stem}_${layer}_ai1024.png`);
        save(
          new Blob([makeMeta(data, polygon, sourceKey, metaExtra())], {
            type: 'application/json',
          }),
          `${stem}_meta.json`,
        );
      });
    } catch (error) {
      setStatus(`AI PNG export failed: ${errorMessage(error)}`);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand" aria-label="FarmSat field intelligence">
          <span className="brand-mark">
            <Satellite size={23} strokeWidth={1.7} />
          </span>
          <span className="brand-type">
            <strong>FarmSat</strong>
            <small>FIELD INTELLIGENCE</small>
          </span>
        </div>
        <div className="topbar-meta">
          <SourceSelector value={sourceKey} onChange={changeSource} disabled={busy} />
        </div>
      </header>

      <div className={`workspace${analysisOpen && analysisFarm ? ' analysis-active' : ''}`}>
        <main className="map-shell">
          <MapPicker
            farms={farms}
            draft={draft}
            selectedFarmId={selectedFarmId}
            analysisOpen={analysisOpen}
            drawRequest={drawRequest}
            onPolygon={handlePolygon}
            onSelectFarm={selectFarm}
            onFarmContextMenu={(farmId, point) => setContextMenu({ farmId, point })}
            goTo={goTo}
          />
          <MapToolbar
            coordsText={coordsText}
            setCoordsText={setCoordsText}
            onGoTo={goToCoords}
            onLocate={locateMe}
            locating={locating}
            farmCount={farms.length}
            onOpenFarms={() => {
              setContextMenu(null);
              setLibraryOpen(true);
            }}
            onAddFarm={startDrawing}
            draft={draft}
            onAddDraft={() => {
              if (draft) setFarmDialog({ mode: 'add', farm: draft, intent: 'add' });
            }}
            onAnalyzeDraft={() => {
              if (draft) setFarmDialog({ mode: 'add', farm: draft, intent: 'analyze' });
            }}
            onDiscardDraft={() => {
              setDraft(null);
              setFarmDialog(null);
              setMapStatus('Unsaved area discarded.');
            }}
            selectedFarm={analysisOpen ? null : selectedFarm}
            onEditSelected={() => {
              if (selectedFarm) editFarm(selectedFarm);
            }}
            onDeleteSelected={() => {
              if (selectedFarm) setDeleteCandidate(selectedFarm);
            }}
            onAnalyzeSelected={() => {
              if (selectedFarm) openAnalysis(selectedFarm);
            }}
            onDeselectSelected={() => setSelectedFarmId(null)}
            mapStatus={mapStatus}
            storageError={storageError}
          />
        </main>

        {analysisOpen && analysisFarm && (
          <AnalysisPanel
            farm={analysisFarm}
            source={source}
            polygon={polygon}
            days={days}
            setDays={setDays}
            maxCloud={maxCloud}
            setMaxCloud={setMaxCloud}
            busy={busy}
            busyAction={busyAction}
            scenes={scenes}
            sceneId={sceneId}
            setSceneId={setSceneId}
            onFindScenes={findScenes}
            onFetchImagery={fetchImagery}
            data={data}
            onOpenPreview={() => setPreviewOpen(true)}
            onEditFarm={() => editFarm(analysisFarm)}
            onClose={closeAnalysis}
            status={status}
          />
        )}
      </div>

      {data && farm && polygon && (
        <PreviewDialog
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          farm={farm}
          data={data}
          source={source}
          layers={LAYERS}
          ramps={RAMPS}
          layer={layer}
          setLayer={setLayer}
          def={def}
          zoomed={zoomed}
          setZoomed={setZoomed}
          canvasRef={canvas}
          renderError={renderError}
          validCount={validCount}
          stats={stats}
          onExportAi={exportAiPng}
          onExportPng={exportPng}
          onExportGeoTiff={async () =>
            save(new Blob([await makeGeoTiff(data)], { type: 'image/tiff' }), `${stem}_bands.tif`)
          }
          onExportCsv={() =>
            save(new Blob([makeCsv(data, 50000, farm)], { type: 'text/csv' }), `${stem}_pixels.csv`)
          }
          onExportMeta={() =>
            save(
              new Blob([makeMeta(data, polygon, sourceKey, metaExtra())], {
                type: 'application/json',
              }),
              `${stem}_meta.json`,
            )
          }
        />
      )}
      {contextFarm && contextMenu && (
        <FarmContextMenu
          farm={contextFarm}
          x={contextMenu.point.x}
          y={contextMenu.point.y}
          onAnalyze={() => openAnalysis(contextFarm)}
          onEdit={() => editFarm(contextFarm)}
          onDelete={() => removeFarm(contextFarm)}
          onClose={() => setContextMenu(null)}
        />
      )}
      <FarmLibraryDialog
        open={libraryOpen}
        farms={farms}
        selectedFarmId={selectedFarmId}
        onSelect={(nextFarm) => {
          selectFarm(nextFarm.id);
          setLibraryOpen(false);
        }}
        onAnalyze={openAnalysis}
        onEdit={editFarm}
        onDelete={removeFarm}
        onAdd={startDrawing}
        onClose={() => setLibraryOpen(false)}
      />
      <FarmFormDialog
        dialog={farmDialog}
        onSave={saveFarm}
        onDelete={() => {
          if (farmDialog?.mode === 'edit') setDeleteCandidate(farmDialog.farm);
        }}
        onClose={() => setFarmDialog(null)}
      />
      <DeleteFarmDialog
        farm={deleteCandidate}
        onConfirm={() => {
          if (deleteCandidate) removeFarm(deleteCandidate);
        }}
        onClose={() => setDeleteCandidate(null)}
      />
    </div>
  );
}
