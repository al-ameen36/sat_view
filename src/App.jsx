import { useEffect, useMemo, useRef, useState } from 'react';
import { MousePointer2, Pencil, Satellite, ScanLine, ShieldCheck, Sprout } from 'lucide-react';
import { searchScenes, probeClearest, scoreFieldClear, loadScene, makeGeoTiff, makeCsv, makeMeta } from './satellite.js';
import { createFarmId, slugify } from './farms.js';
import useFarms from './hooks/useFarms.js';
import MapPicker from './components/MapPicker.jsx';
import MapToolbar from './components/MapToolbar.jsx';
import FarmFormDialog from './components/FarmFormDialog.jsx';
import FarmLibraryDialog from './components/FarmLibraryDialog.jsx';
import AnalysisPanel from './components/AnalysisPanel.jsx';
import PreviewDialog from './components/PreviewDialog.jsx';

const RAMPS = {
  veg: ['#7a4a21', '#d9b45a', '#e8e17a', '#8fc75a', '#1f7a3a', '#0b4a24'],
  moist: ['#7a4a21', '#d9b45a', '#f2f0c9', '#6fb7d8', '#1c4f9c'],
  soil: ['#2e6b3a', '#b9c97a', '#e5d3a3', '#c08a55', '#7a4a21'],
};
const LAYERS = [
  { key: 'TRUE', label: 'True color', help: 'What the farm looks like to the eye' },
  { key: 'NDVI', label: 'NDVI', ramp: 'veg', range: [-0.1, 0.9], help: 'Plant greenness and vigor' },
  { key: 'EVI', label: 'EVI', ramp: 'veg', range: [0, 0.8], help: 'Greenness, better in dense crops' },
  { key: 'SAVI', label: 'SAVI', ramp: 'veg', range: [0, 0.8], help: 'Greenness corrected for bare soil' },
  { key: 'NBR', label: 'NBR', ramp: 'veg', range: [-0.2, 0.8], help: 'Crop stress and residue' },
  { key: 'NDMI', label: 'NDMI', ramp: 'moist', range: [-0.4, 0.6], help: 'Water content in leaves' },
  { key: 'NDWI', label: 'NDWI', ramp: 'moist', range: [-0.5, 0.5], help: 'Surface water and wet ground' },
  { key: 'BSI', label: 'BSI', ramp: 'soil', range: [-0.4, 0.4], help: 'Exposed bare soil' },
  { key: 'ClayRatio', label: 'Clay ratio', ramp: 'soil', range: [0.9, 1.6], help: 'SWIR1/SWIR2, a clay mineral proxy' },
];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function colorAt(ramp, t) {
  const stops = RAMPS[ramp].map(hex);
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
}
const ymd = (d) => d.toISOString().slice(0, 10);
const save = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

function scaleUpInto(ctx, src, dw, dh) {
  let cur = src;
  while (cur.width * 2 < dw && cur.height * 2 < dh) {
    const n = document.createElement('canvas');
    n.width = Math.min(dw, cur.width * 2);
    n.height = Math.min(dh, cur.height * 2);
    const nc = n.getContext('2d');
    nc.imageSmoothingEnabled = true;
    nc.imageSmoothingQuality = 'high';
    nc.drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  ctx.drawImage(cur, 0, 0, dw, dh);
}

function unsharp(rgba, w, h, amount) {
  const hor = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = y * w + (x > 0 ? x - 1 : 0);
      const r = y * w + (x < w - 1 ? x + 1 : w - 1);
      for (let c = 0; c < 3; c++) hor[i * 3 + c] = (rgba[l * 4 + c] + rgba[i * 4 + c] + rgba[r * 4 + c]) / 3;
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
function renderLayerNat(data, layer, def, stretch) {
  const { W, H } = data;
  const nat = document.createElement('canvas');
  nat.width = W; nat.height = H;
  const nctx = nat.getContext('2d');
  const img = nctx.createImageData(W, H);
  const chan = (v, [lo, hi]) => Math.pow(Math.min(1, Math.max(0, (v - lo) / (hi - lo))), 0.8) * 255;
  for (let p = 0; p < W * H; p++) {
    let rgb = null;
    if (data.valid[p]) {
      if (layer === 'TRUE') {
        const r = chan(data.bands.B04[p], stretch.r);
        const g = chan(data.bands.B03[p], stretch.g);
        const b = chan(data.bands.B02[p], stretch.b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        rgb = [lum + (r - lum) * 1.12, lum + (g - lum) * 1.12, lum + (b - lum) * 1.12];
      } else {
        const v = data.indices[layer][p];
        if (Number.isFinite(v)) rgb = colorAt(def.ramp, (v - def.range[0]) / (def.range[1] - def.range[0]));
      }
    }
    img.data.set(rgb ? [...rgb, 255] : [0, 0, 0, 0], p * 4);
  }
  nctx.putImageData(img, 0, 0);
  return nat;
}

export default function App() {
  const { farms, addFarm, updateFarm, deleteFarm, storageError } = useFarms();
  const [selectedFarmId, setSelectedFarmId] = useState(null);
  const [analysisFarmId, setAnalysisFarmId] = useState(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [farmDialog, setFarmDialog] = useState(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [drawRequest, setDrawRequest] = useState(0);
  const [goTo, setGoTo] = useState(null);
  const [coordsText, setCoordsText] = useState('');
  const [mapStatus, setMapStatus] = useState('');
  const [days, setDays] = useState(90);
  const [maxCloud, setMaxCloud] = useState(60);
  const [scenes, setScenes] = useState([]);
  const [sceneId, setSceneId] = useState('');
  const [data, setData] = useState(null);
  const [layer, setLayer] = useState('NDVI');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [renderError, setRenderError] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [tick, setTick] = useState(0);
  const canvas = useRef(null);

  const selectedFarm = farms.find((farm) => farm.id === selectedFarmId) || null;
  const analysisFarm = farms.find((farm) => farm.id === analysisFarmId) || null;
  const farm = analysisFarm;
  const polygon = analysisFarm?.polygon || null;

  const bbox = useMemo(() => {
    if (!polygon) return null;
    const lo = polygon.map((p) => p[0]), la = polygon.map((p) => p[1]);
    return [Math.min(...lo), Math.min(...la), Math.max(...lo), Math.max(...la)];
  }, [polygon]);

  function goToCoords() {
    const nums = coordsText.split(/[,\s;]+/).filter((s) => s.length).map(Number);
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
    setMapStatus(`View moved to ${lat.toFixed(5)}, ${lng.toFixed(5)}. Draw a farm or choose a saved farm to continue.`);
  }

  function resetAnalysis() {
    setScenes([]); setSceneId(''); setData(null); setStatus('');
    setBusy(false); setBusyAction(null); setPreviewOpen(false); setRenderError(null); setZoomed(false);
  }

  function closeAnalysis() {
    setAnalysisOpen(false);
    setAnalysisFarmId(null);
    resetAnalysis();
  }

  function openAnalysis(nextFarm) {
    resetAnalysis();
    setSelectedFarmId(nextFarm.id);
    setAnalysisFarmId(nextFarm.id);
    setAnalysisOpen(true);
    setLibraryOpen(false);
    setMapStatus('');
  }

  function startDrawing() {
    if (draft && !window.confirm('Replace the current unsaved area with a new drawing?')) return;
    if (analysisOpen) closeAnalysis();
    setLibraryOpen(false);
    setFarmDialog(null);
    setSelectedFarmId(null);
    setDraft(null);
    setDrawRequest((value) => value + 1);
    setMapStatus('Draw the farm boundary on the map. You will identify it when the shape is complete.');
  }

  function handlePolygon(points) {
    if (analysisOpen) closeAnalysis();
    const nextDraft = { id: createFarmId(), polygon: points };
    setDraft(nextDraft);
    setSelectedFarmId(null);
    setFarmDialog({ mode: 'add', farm: nextDraft, intent: 'add' });
    setMapStatus('');
  }

  function selectFarm(id) {
    if (analysisOpen && id !== analysisFarmId) closeAnalysis();
    setSelectedFarmId(id);
  }

  function editFarm(nextFarm) {
    setLibraryOpen(false);
    setFarmDialog({ mode: 'edit', farm: nextFarm, intent: 'edit' });
  }

  function saveFarm(details) {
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

  function removeFarm(nextFarm) {
    deleteFarm(nextFarm.id);
    if (analysisFarmId === nextFarm.id) closeAnalysis();
    if (selectedFarmId === nextFarm.id) setSelectedFarmId(null);
    if (farmDialog?.farm.id === nextFarm.id) setFarmDialog(null);
    setMapStatus(`${nextFarm.name} was removed from this device.`);
  }

  async function findScenes() {
    setBusy(true); setBusyAction('search'); setData(null); setScenes([]); setSceneId('');
    try {
      setStatus('Searching for Sentinel-2 scenes…');
      const end = new Date(), start = new Date(Date.now() - days * 864e5);
      const from = ymd(start), to = ymd(end);
      const found = await searchScenes(bbox, from, to, maxCloud);
      if (!found.length) {
        const cl = await probeClearest(bbox, from, to);
        if (cl) {
          const c = Math.round(cl.properties['eo:cloud_cover']);
          throw new Error(
            `No scenes under ${maxCloud}% cloud cover here (${from} – ${to}). ` +
            `The clearest was ${c}% on ${cl.properties.datetime.slice(0, 10)} — ` +
            `raise Max cloud to ${c}, or extend Look back.`
          );
        }
        throw new Error(`No Sentinel-2 scenes cover this area between ${from} and ${to}. Extend Look back.`);
      }
      setStatus('Scoring cloud cover over your farm…');
      await Promise.all(
        found.slice(0, 15).map((f) =>
          scoreFieldClear(f, bbox).then((v) => { f.fieldClear = v; }, () => { f.fieldClear = null; })
        )
      );
      const score = (s) =>
        (s.fieldClear != null ? s.fieldClear : 100 - s.properties['eo:cloud_cover']) * s.coverage;
      found.sort((a, b) => score(b) - score(a) || b.properties.datetime.localeCompare(a.properties.datetime));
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
    } catch (e) { setStatus(e.message); }
    setBusy(false); setBusyAction(null);
  }

  async function fetchImagery() {
    setBusy(true); setBusyAction('imagery');
    try {
      setStatus('Downloading bands for your farm…');
      setRenderError(null);
      setData(await loadScene(scenes.find((s) => s.id === sceneId), polygon));
      setStatus('Done. Pick a layer to preview, then export.');
      setZoomed(false);
      setPreviewOpen(true);
    } catch (e) { setStatus(e.message); }
    setBusy(false); setBusyAction(null);
  }

  const def = LAYERS.find((l) => l.key === layer);
  const stretch = useMemo(() => {
    if (!data) return null;
    const { W, H, valid, bands } = data;
    const total = W * H;
    const step = Math.max(1, Math.floor(total / 150000));
    const out = {};
    [['r', 'B04'], ['g', 'B03'], ['b', 'B02']].forEach(([ch, key]) => {
      const vals = [];
      for (let p = 0; p < total; p += step) if (valid[p]) vals.push(bands[key][p]);
      if (!vals.length) { out[ch] = [0, 0.25]; return; }
      vals.sort((a, b) => a - b);
      const q = (f) => vals[Math.min(vals.length - 1, Math.floor(f * (vals.length - 1)))];
      const lo = q(0.02), hi = q(0.98);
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
      } catch (e) {
        setRenderError(e.message || String(e));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [data, layer, def, previewOpen, stretch, zoomed, tick, validCount]);

  const stats = useMemo(() => {
    if (!data) return {};
    const out = {};
    for (const [k, arr] of Object.entries(data.indices)) {
      let s = 0, n = 0;
      for (const v of arr) if (Number.isFinite(v)) { s += v; n++; }
      out[k] = n ? s / n : NaN;
    }
    return out;
  }, [data]);

  const farmStem = farm ? `${slugify(farm.name) || 'untitled-farm'}_${farm.id}` : 'farm';
  const stem = data ? `${farmStem}_${data.item.properties.datetime.slice(0, 10)}_${data.item.id}` : '';
  const selScene = scenes.find((s) => s.id === sceneId);
  const metaExtra = () => ({
    farm: farm ? { id: farm.id, name: farm.name.trim(), owner_or_manager: farm.owner.trim(), crop: farm.crop.trim() } : null,
    selected_layer: layer,
    layer_range: def.ramp ? def.range : null,
    layer_ramp_colors: def.ramp ? RAMPS[def.ramp] : null,
    index_means: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Number.isFinite(v) ? +v.toFixed(4) : null])),
    field_clear_over_polygon_pct: selScene && selScene.fieldClear != null ? Math.round(selScene.fieldClear) : null,
    ai_png: {
      file: `${stem}_${layer}_ai1024.png`,
      longest_edge_px: 1024,
      encoding: 'PNG, uint8 RGBA, nodata transparent',
      sharpening: 'none (faithful rendering for model input)',
      recipe: layer === 'TRUE'
        ? 'true color: per-band 2nd-98th percentile stretch of valid pixels, gamma 0.8, saturation x1.12'
        : `${layer}: fixed ramp ${RAMPS[def.ramp].join(' ')} over range ${def.range[0]}..${def.range[1]}`,
    },
  });
  const exportPng = () => {
    if (!data || !stretch || !validCount) return;
    try {
      renderLayerNat(data, layer, def, stretch).toBlob((b) => save(b, `${stem}_${layer}.png`));
    } catch (e) { setStatus(`PNG export failed: ${e.message}`); }
  };
  const exportAiPng = () => {
    if (!data || !stretch || !validCount) return;
    try {
      const nat = renderLayerNat(data, layer, def, stretch);
      let out = nat;
      const scale = Math.min(1, 1024 / Math.max(nat.width, nat.height));
      if (scale < 1) {
        out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(nat.width * scale));
        out.height = Math.max(1, Math.round(nat.height * scale));
        const c = out.getContext('2d');
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'high';
        c.drawImage(nat, 0, 0, out.width, out.height);
      }
      out.toBlob((b) => {
        save(b, `${stem}_${layer}_ai1024.png`);
        save(new Blob([makeMeta(data, polygon, metaExtra())], { type: 'application/json' }), `${stem}_meta.json`);
      });
    } catch (e) { setStatus(`AI PNG export failed: ${e.message}`); }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand" aria-label="FarmSat field intelligence">
          <span className="brand-mark"><Satellite size={23} strokeWidth={1.7} /></span>
          <span className="brand-type"><strong>FarmSat</strong><small>FIELD INTELLIGENCE</small></span>
        </div>
        <div className="topbar-meta">
          <span className="local-note"><ShieldCheck size={15} />{farms.length} saved {farms.length === 1 ? 'farm' : 'farms'} on this device</span>
          <span className="source-badge"><i />Sentinel-2 L2A</span>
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
            goTo={goTo}
            onLocated={(c) => { setGoTo({ lat: c.lat, lng: c.lng }); setMapStatus(c.approximate
              ? `Approximate location from network IP (${c.label}) — coarse accuracy; zoom in or draw the farm.`
              : `Moved to your location (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}).`); }}
            onLocateError={(message) => setMapStatus(`Location unavailable — ${message}`)}
          />
          <MapToolbar
            coordsText={coordsText}
            setCoordsText={setCoordsText}
            onGoTo={goToCoords}
            farmCount={farms.length}
            onOpenFarms={() => setLibraryOpen(true)}
            onAddFarm={startDrawing}
            draft={draft}
            onAddDraft={() => setFarmDialog({ mode: 'add', farm: draft, intent: 'add' })}
            onAnalyzeDraft={() => setFarmDialog({ mode: 'add', farm: draft, intent: 'analyze' })}
            onDiscardDraft={() => { setDraft(null); setFarmDialog(null); setMapStatus('Unsaved area discarded.'); }}
            mapStatus={mapStatus}
            storageError={storageError}
          />

          {selectedFarm && !analysisOpen && (
            <div className="selected-farm-card">
              <span className="selected-farm-icon"><Sprout size={19} /></span>
              <div className="selected-farm-info"><span className="eyebrow">SELECTED FARM</span><strong>{selectedFarm.name}</strong><small>{selectedFarm.id} · {[selectedFarm.crop, selectedFarm.owner].filter(Boolean).join(' · ') || 'No additional details'}</small></div>
              <button className="icon-button" onClick={() => editFarm(selectedFarm)} aria-label={`Edit ${selectedFarm.name}`} title="Edit farm"><Pencil size={16} /></button>
              <button className="button primary" onClick={() => openAnalysis(selectedFarm)}><ScanLine size={15} />Analyze farm</button>
            </div>
          )}
          {!selectedFarm && !draft && !analysisOpen && (
            <div className="map-instruction">
              <span><MousePointer2 size={17} /></span>
              <div><strong>Your farms live here</strong><small>Select Add farm to draw a boundary, or open the farm library</small></div>
            </div>
          )}
        </main>

        {analysisOpen && analysisFarm && (
          <AnalysisPanel
            farm={analysisFarm}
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

      {data && farm && (
        <PreviewDialog
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          farm={farm}
          data={data}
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
          onExportGeoTiff={async () => save(new Blob([await makeGeoTiff(data)], { type: 'image/tiff' }), `${stem}_bands.tif`)}
          onExportCsv={() => save(new Blob([makeCsv(data, 50000, farm)], { type: 'text/csv' }), `${stem}_pixels.csv`)}
          onExportMeta={() => save(new Blob([makeMeta(data, polygon, metaExtra())], { type: 'application/json' }), `${stem}_meta.json`)}
        />
      )}
      <FarmLibraryDialog
        open={libraryOpen}
        farms={farms}
        selectedFarmId={selectedFarmId}
        onSelect={(nextFarm) => { selectFarm(nextFarm.id); setLibraryOpen(false); }}
        onAnalyze={openAnalysis}
        onEdit={editFarm}
        onDelete={removeFarm}
        onAdd={startDrawing}
        onClose={() => setLibraryOpen(false)}
      />
      <FarmFormDialog dialog={farmDialog} onSave={saveFarm} onClose={() => setFarmDialog(null)} />
    </div>
  );
}
