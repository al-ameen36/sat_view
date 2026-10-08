# Farm Sat Export

Browser app that turns a drawn or located field into analysis-ready Sentinel-2 data: pick the clearest scene over your exact field, preview vegetation/soil indices, and export pixel-by-pixel NDVI/EVI/… as PNG, GeoTIFF, CSV, or an AI-ready image with a companion metadata recipe.

No backend, no API key, no build-and-deploy dance — `npm run dev` and it runs.

## Features

- **Go-to-coordinates** — type `lat, lng` and the map centers on it (Google Maps convention: latitude first).
- **My location** — locate button in the top-left control cluster. Uses the browser's native geolocation (needs a secure context: `localhost` or HTTPS); if that's unavailable, it falls back to an **approximate network-IP lookup** (ipinfo.io, no account, shown clearly as approximate, fires only when native geolocation errors).
- **Draw your field** — polygon tool draws directly on a satellite basemap (Esri World Imagery).
- **Field-level cloud scoring** — scene-level `eo:cloud_cover` is a whole-tile number and misleading at field scale, so each candidate scene is scored by reading only the SCL mask over your field window. Scenes are ranked by *"% clear over your field"*, not by the tile number.
- **Honest search results** — scenes that only partly cover your field are kept with a coverage % (tile-edge fields are no longer silently dropped); empty results probe the archive and tell you the clearest scene found and what to change.
- **Cloud/timeout resilience** — every network read (STAC + COG range requests) has a timeout and retry, so a stalled connection can't hang the flow.
- **Preview** — 9 layers (true color + 8 indices) with a 2–98th percentile stretch, per-layer help, stats table, click-to-zoom.
- **Exports** (discussed below) — all faithful to the same pixels you preview.

## Usage

1. `npm install`
2. `npm run dev` → open the printed URL.
3. (Optional) Enter coordinates in the *Go to* box to jump to your area.
4. Use the polygon tool to outline the field.
5. **Find scenes** (defaults: last 90 days, max 60% tile cloud — generous on purpose; the field-level SCL score does the real filtering).
6. Pick a date from the dropdown (shows *% clear over field* + coverage), then **Get imagery**.
7. Preview layers; **AI-ready PNG + meta**, **PNG**, **GeoTIFF**, **CSV**, or **Metadata JSON** to export.

## Data & sources

- Sentinel-2 L2A (surface reflectance) via the STAC catalog at [Earth Search on AWS (Element 84)](https://earth-search.aws.element84.com/), COGs streamed directly from `sentinel-cogs` S3.
- True color: B04/B03/B02 · NDVI/EVI/SAVI/NBR/NDMI/NDWI/BSI/ClayRatio from B02–B12.
- Bands are read windowed over the field only (no full-tile downloads). SCL is read with *nearest* resampling — it's a categorical mask, so bilinear would invent class codes.

## Exports

| Export | Contents |
| --- | --- |
| **AI-ready PNG + meta** | The current layer, smooth-resampled to ≤1024 px and capped at 8× native size (tiny fields don't get fake interpolated pixels). Auto-downloads `*_meta.json` describing the normalization recipe so a model (VLM/etc.) knows exactly how to read it. |
| **PNG of this layer** | The current layer at native resolution. |
| **GeoTIFF, all bands** | Float32 surface reflectance (0–1, band offset applied for ≥2022-01-25 scenes), nodata `-9999`, UTM projection. |
| **Pixel table CSV** | One row per valid pixel: lon, lat, x/y UTM, then all bands/indices. |
| **Metadata JSON** | Scene id/date, cloud %, CRS, pixel size, band order, index means, and per-export normalization recipes. |

Pixel masking: any pixel outside the polygon or flagged by SCL as nodata / saturated / shadow / cloud / cirrus / snow is transparent in images and `-9999`/blank in data exports.

## Limitations

- **Resolution ceiling is 10 m/px** — the physical limit of Sentinel-2. A 560×330 m field is genuinely ~56×33 pixels; sharper look needs higher-res (paid) sources. The preview offers a *smooth* (photo-like) and a *crisp* (per-pixel) way to read that real data; the AI export never fabricates detail.
- Scene count over a small window can be low in cloudy seasons — that's the archive, not the app.
- Basemap is Esri World Imagery (view-only); all exported data is ESA/Copernicus Sentinel-2.

## Scripts

```bash
npm run dev    # local dev server
npm run build  # production build to dist/
```

## Tech

Vite · React 18 · Leaflet + leaflet-draw · geotiff.js · proj4. Data sources: ESA/Copernicus via AWS Earth Search and STAC.