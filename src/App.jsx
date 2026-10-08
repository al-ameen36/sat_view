import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import { searchScenes, probeClearest, scoreFieldClear, loadScene, makeGeoTiff, makeCsv, makeMeta } from './satellite.js';

const RAMPS = {
  veg: ['#7a4a21', '#d9b45a', '#e8e17a', '#8fc75a', '#1f7a3a', '#0b4a24'],
  moist: ['#7a4a21', '#d9b45a', '#f2f0c9', '#6fb7d8', '#1c4f9c'],
  soil: ['#2e6b3a', '#b9c97a', '#e5d3a3', '#c08a55', '#7a4a21'],
};
const LAYERS = [
  { key: 'TRUE', label: 'True color', help: 'What the field looks like to the eye' },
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
const fetchWithTimeout = (url, ms) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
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

// tone-maps the loaded data to a native-size RGBA canvas; shared by the
// preview, the PNG export and the AI-ready export so they are always WYSIWYG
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

function MapPicker({ onPolygon, goTo, onLocated, onLocateError }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const goToRef = useRef(null);
  useEffect(() => { goToRef.current = goTo; }, [goTo]);
  useEffect(() => {
    let map;
    (async () => {
      window.L = L;
      window.type = ''; // leaflet-draw + bundler quirk
      await import('leaflet-draw');
      map = L.map(el.current, { zoomControl: true }).setView([9.07, 7.4], 6);
      mapRef.current = map;
      if (goToRef.current) map.setView([goToRef.current.lat, goToRef.current.lng], 14);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', maxNativeZoom: 19, maxZoom: 20,
      }).addTo(map);
      const group = new L.FeatureGroup().addTo(map);
      map.addControl(new L.Control.Draw({
        draw: { polygon: { shapeOptions: { color: '#f2c14e' } }, polyline: false, rectangle: false, circle: false, marker: false, circlemarker: false },
        edit: false,
      }));
      // my-location button, styled to sit in the same top-left control cluster
      const Locate = L.Control.extend({
        options: { position: 'topleft' },
        onAdd() {
          const bar = L.DomUtil.create('div', 'leaflet-bar locate-control');
          const a = L.DomUtil.create('a', 'locate-me');
          a.href = '#';
          a.title = 'My location';
          a.setAttribute('role', 'button');
          a.innerHTML =
            '<svg viewBox="0 0 30 30" width="30" height="30" aria-hidden="true">' +
            '<circle cx="15" cy="15" r="4.5" fill="none" stroke="#1f6e43" stroke-width="2"/>' +
            '<circle cx="15" cy="15" r="1.5" fill="#1f6e43"/>' +
            '<path d="M15 2v5M15 23v5M2 15h5M23 15h5" stroke="#1f6e43" stroke-width="2" stroke-linecap="round"/></svg>';
          bar.appendChild(a);
          let pending = false;
          const settle = () => { pending = false; a.classList.remove('locating'); };
          const clean = (m) => (m || '').toString().trim().replace(/\.+$/, '');
          const ipFallback = async () => {
            try {
              const res = await fetchWithTimeout('https://ipinfo.io/json', 8000);
              if (!res.ok) throw new Error(String(res.status));
              const j = await res.json();
              const m = /([\d.]+),([\d.-]+)/.exec(j.loc || '');
              if (!m) throw new Error('no location data');
              const label = [j.city, j.region].filter(Boolean).join(', ') || `lat ${m[1]}, lng ${m[2]}`;
              if (onLocated) onLocated({ lat: +m[1], lng: +m[2], approximate: true, label });
            } catch {
              if (onLocateError) onLocateError('IP location lookup failed. Enter coordinates instead.');
            }
          };
          L.DomEvent.disableClickPropagation(bar);
          L.DomEvent.on(a, 'click', (ev) => {
            L.DomEvent.preventDefault(ev);
            if (pending) return;
            pending = true;
            a.classList.add('locating');
            map.locate({ setView: true, maxZoom: 16, enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
          });
          map.on('locationfound', (e) => {
            settle();
            if (onLocated) onLocated({ lat: e.latlng.lat, lng: e.latlng.lng, approximate: false });
          });
          map.on('locationerror', (e) => {
            settle();
            const msg = clean(e.message);
            if (/denied|not allowed/i.test(msg)) {
              if (onLocateError) onLocateError('you denied the permission prompt. Enable location for this site.');
              return;
            }
            if (onLocateError) onLocateError(`the browser's location provider returned "${msg || 'an error'}". Trying an approximate IP location…`);
            ipFallback();
          });
          return bar;
        },
      });
      map.addControl(new Locate());
      map.on(L.Draw.Event.CREATED, (e) => {
        group.clearLayers();
        group.addLayer(e.layer);
        onPolygon(e.layer.getLatLngs()[0].map((p) => [p.lng, p.lat]));
      });
    })();
    return () => { mapRef.current = null; map && map.remove(); };
  }, []);
  useEffect(() => {
    if (mapRef.current && goTo) mapRef.current.setView([goTo.lat, goTo.lng], 14);
  }, [goTo]);
  return <div ref={el} className="map" />;
}

export default function App() {
  const [polygon, setPolygon] = useState(null);
  const [goTo, setGoTo] = useState(null);
  const [coordsText, setCoordsText] = useState('');
  const [days, setDays] = useState(90);
  const [maxCloud, setMaxCloud] = useState(60);
  const [scenes, setScenes] = useState([]);
  const [sceneId, setSceneId] = useState('');
  const [data, setData] = useState(null);
  const [layer, setLayer] = useState('NDVI');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [renderError, setRenderError] = useState(null);
  const [zoomed, setZoomed] = useState(false);
  const [tick, setTick] = useState(0);
  const canvas = useRef(null);

  const bbox = useMemo(() => {
    if (!polygon) return null;
    const lo = polygon.map((p) => p[0]), la = polygon.map((p) => p[1]);
    return [Math.min(...lo), Math.min(...la), Math.max(...lo), Math.max(...la)];
  }, [polygon]);

  function goToCoords() {
    const nums = coordsText.split(/[,\s;]+/).filter((s) => s.length).map(Number);
    if (nums.length !== 2 || !nums.every((n) => Number.isFinite(n))) {
      setStatus('Enter exactly two numbers: lat, lng (e.g. 9.07, 7.40).');
      return;
    }
    const [lat, lng] = nums;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setStatus('Coordinates out of range — lat ±90, lng ±180.');
      return;
    }
    setGoTo({ lat, lng });
    setStatus(`View moved to ${lat.toFixed(5)}, ${lng.toFixed(5)} — draw the field to continue.`);
  }

  async function findScenes() {
    setBusy(true); setData(null); setScenes([]); setSceneId('');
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
      setStatus('Scoring cloud cover over your field…');
      await Promise.all(
        found.slice(0, 15).map((f) =>
          scoreFieldClear(f, bbox).then((v) => { f.fieldClear = v; }, () => { f.fieldClear = null; })
        )
      );
      // scene-level cloud is unreliable at field scale — rank by what SCL says
      // about THIS field, preferring scenes that cover more of it
      const score = (s) =>
        (s.fieldClear != null ? s.fieldClear : 100 - s.properties['eo:cloud_cover']) * s.coverage;
      found.sort((a, b) =>
        score(b) - score(a) ||
        b.properties.datetime.localeCompare(a.properties.datetime));
      setScenes(found);
      const best = found[0];
      setSceneId(best.id);
      const clear = best.fieldClear;
      let msg = `${found.length} scene${found.length > 1 ? 's' : ''} found (${from} – ${to}).`;
      if (clear != null) {
        msg += ` Best over your field: ${Math.round(clear)}% clear.`;
        if (clear < 10) msg += ' Every date is mostly cloudy over this field — extend Look back.';
      }
      setStatus(msg);
    } catch (e) { setStatus(e.message); }
    setBusy(false);
  }

  async function fetchImagery() {
    setBusy(true);
    try {
      setStatus('Downloading bands for your polygon…');
      setRenderError(null);
      setData(await loadScene(scenes.find((s) => s.id === sceneId), polygon));
      setStatus('Done. Pick a layer to preview, then export.');
      setZoomed(false);
      setPreviewOpen(true);
    } catch (e) { setStatus(e.message); }
    setBusy(false);
  }

  const def = LAYERS.find((l) => l.key === layer);

  // 2-98 percentile stretch per RGB channel over valid pixels only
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
    try {
      const { W, H } = data;
      const cv = canvas.current;
      const dpr = window.devicePixelRatio || 1;
      const nat = renderLayerNat(data, layer, def, stretch);

      const wrap = cv.parentElement;
      const fitH = Math.round(window.innerHeight * 0.55);
      const scale = zoomed ? 1 : Math.min((wrap.clientWidth || 640) / W, fitH / H);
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
  }, [data, layer, def, previewOpen, stretch, zoomed, tick, validCount]);

  useEffect(() => {
    if (!previewOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') setPreviewOpen(false); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [previewOpen]);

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

  const stem = data ? `${data.item.properties.datetime.slice(0, 10)}_${data.item.id}` : '';
  const selScene = scenes.find((s) => s.id === sceneId);
  const metaExtra = () => ({
    selected_layer: layer,
    layer_range: def.ramp ? def.range : null,
    layer_ramp_colors: def.ramp ? RAMPS[def.ramp] : null,
    index_means: Object.fromEntries(
      Object.entries(stats).map(([k, v]) => [k, Number.isFinite(v) ? +v.toFixed(4) : null])
    ),
    field_clear_over_polygon_pct:
      selScene && selScene.fieldClear != null ? Math.round(selScene.fieldClear) : null,
    ai_png: {
      file: `${stem}_${layer}_ai1024.png`,
      longest_edge_px: 1024,
      encoding: 'PNG, uint8 RGBA, nodata transparent',
      sharpening: 'none (faithful rendering for model input)',
      recipe:
        layer === 'TRUE'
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
      <MapPicker onPolygon={(p) => { setPolygon(p); setScenes([]); setData(null); setStatus('Field drawn. Find scenes next.'); }} goTo={goTo}
        onLocated={(c) => { setGoTo({ lat: c.lat, lng: c.lng }); setStatus(c.approximate
          ? `Approximate location from network IP (${c.label}) — coarse accuracy; zoom in or draw the field.`
          : `Moved to your location (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}) — draw the field.`); }}
        onLocateError={(m) => setStatus(`Location unavailable — ${m}`)} />

      <div className="overlay">
        <div className="badge">Farm Sat Export</div>

        <section className="panel">
          <div className="controls">
            <input className="coords" placeholder="Go to lat, lng (e.g. 9.07, 7.40)" value={coordsText}
              onChange={(e) => setCoordsText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') goToCoords(); }} />
            <button onClick={goToCoords}>Go</button>
          </div>
          <div className="controls">
            <label>Look back <input type="number" min="5" max="365" value={days} onChange={(e) => setDays(+e.target.value)} /> days</label>
            <label>Max cloud <input type="number" min="1" max="100" value={maxCloud} onChange={(e) => setMaxCloud(+e.target.value)} /> %</label>
          </div>
          <div className="controls">
            <button disabled={!polygon || busy} onClick={findScenes}>Find scenes</button>
          </div>
          {scenes.length > 0 && (
            <div className="controls">
              <select value={sceneId} onChange={(e) => setSceneId(e.target.value)}>
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.properties.datetime.slice(0, 10)} ·{' '}
                    {s.fieldClear != null
                      ? `${Math.round(s.fieldClear)}% clear over field`
                      : `${Math.round(s.properties['eo:cloud_cover'])}% cloud`}
                    {(s.coverage ?? 1) < 0.999 ? ` · ${Math.round(s.coverage * 100)}% covered` : ''}
                  </option>
                ))}
              </select>
              <button disabled={busy} onClick={fetchImagery}>Get imagery</button>
            </div>
          )}
          <p className="status" aria-live="polite">{status || 'Use the polygon tool on the map to outline a field.'}</p>
        </section>

        {data && <button className="fab" onClick={() => setPreviewOpen(true)}>Preview layers</button>}
      </div>

      {previewOpen && data && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setPreviewOpen(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Imagery preview">
            <div className="modal-head">
              <h2>Preview · {stem.slice(0, 10)}</h2>
              <button className="close" onClick={() => setPreviewOpen(false)} aria-label="Close preview">✕</button>
            </div>
            <div className="tabs">
              {LAYERS.map((l) => (
                <button key={l.key} className={l.key === layer ? 'on' : ''} onClick={() => setLayer(l.key)}>{l.label}</button>
              ))}
            </div>
            <p className="help">{def.help}</p>
            <p className="res">{data.W}×{data.H} px · {data.pxX.toFixed(1)} m/px · click the image for {zoomed ? 'fit view' : '100% pixels'}</p>
            {renderError && <p className="notice err">Preview failed: {renderError} — exports may still work.</p>}
            <div className="preview-wrap">
              {validCount === 0 ? (
                <p className="notice">No valid pixels over this field — every pixel was masked as cloud, shadow, or nodata. Pick another scene or date.</p>
              ) : (
                <canvas ref={canvas} className={`preview${zoomed ? ' zoomed' : ''}`} onClick={() => setZoomed((z) => !z)} />
              )}
            </div>
            {def.ramp && (
              <div className="legend">
                <span>{def.range[0]}</span>
                <i style={{ background: `linear-gradient(90deg, ${RAMPS[def.ramp].join(',')})` }} />
                <span>{def.range[1]}</span>
              </div>
            )}
            <table className="stats"><tbody>
              {Object.entries(stats).map(([k, v]) => <tr key={k}><td>{k}</td><td>{Number.isFinite(v) ? v.toFixed(3) : '–'}</td></tr>)}
            </tbody></table>
            <div className="export">
              <button className="primary" onClick={exportAiPng}>AI-ready PNG + meta</button>
              <button onClick={exportPng}>PNG of this layer</button>
              <button onClick={async () => save(new Blob([await makeGeoTiff(data)], { type: 'image/tiff' }), `${stem}_bands.tif`)}>GeoTIFF, all bands</button>
              <button onClick={() => save(new Blob([makeCsv(data)], { type: 'text/csv' }), `${stem}_pixels.csv`)}>Pixel table CSV</button>
              <button onClick={() => save(new Blob([makeMeta(data, polygon, metaExtra())], { type: 'application/json' }), `${stem}_meta.json`)}>Metadata JSON</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
