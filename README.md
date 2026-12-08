# Farm Sat Export

Browser app for managing farms and turning their boundaries into analysis-ready Sentinel-2 data: save identifiable farm records on your device, pick the clearest scene over each exact farm, preview vegetation/soil indices, and export pixel-by-pixel NDVI/EVI/… as PNG, GeoTIFF, CSV, or an AI-ready image with a companion metadata recipe.

No backend, no API key, no build-and-deploy dance — `npm run dev` and it runs.

## Features

- **Go-to-coordinates** — type `lat, lng` and the map centers on it (Google Maps convention: latitude first).
- **My location** — use the location button inside the coordinates field. Native browser geolocation requires a secure context (`localhost` or HTTPS); other failures fall back to a clearly identified approximate IP lookup.
- **Farm-first map** — the full map is the default workspace; the analysis side panel appears only when you explicitly analyze a farm.
- **Draw and identify your farm** — outline a polygon on the satellite basemap (Esri World Imagery), then add a required farm name plus optional owner/manager and crop. Dismissing the prompt leaves an unsaved draft; choosing **Analyze area** brings the prompt back before continuing.
- **Persistent farm library** — farm boundaries and identities are stored in browser localStorage, survive reloads, and can be searched, selected, edited, analyzed, or deleted. Every farm receives a stable ID shown on the map and included in filenames, CSV rows, and metadata.
- **Farm groups and colors** — create flat groups with an optional shared color, then filter the library and map by **All farms**, **Ungrouped**, or a specific group. A farm belongs to at most one group, and individual farm colors override the group color: _farm color → group color → default amber_.
- **Group-aware deletion** — deleting a group either keeps its member farms (the default, making them ungrouped) or deletes the group and its current members together after confirmation.
- **Multi-select bulk actions** — Ctrl-click (Windows/Linux) or Cmd-click (macOS) farm polygons, or turn on **Select farms** for touch, then move the selection to a group, remove it from a group, or delete it with confirmation. Library checkboxes offer the same flow with **Select all shown**.
- **Selected-farm action strip** — selecting a saved farm opens the same top strip used for unsaved drafts, showing its identity plus Edit, Delete, Analyze, and dismiss actions.
- **Selectable L2A source** — switch between the original Sentinel-2 L2A archive and the Collection 1 L2A reprocessing from the top bar. The choice persists across reloads, resets stale scenes, and is recorded in metadata exports.
- **Farm context menu** — right-click a farm polygon to analyze it, edit its details, or delete it with confirmation. The menu also supports keyboard navigation. Confirmed deletion is also available from the selected-farm strip and edit-farm modal.
- **Field-level cloud scoring** — scene-level `eo:cloud_cover` is a whole-tile number and misleading at field scale, so each candidate scene is scored by reading only the SCL mask over your field window. Scenes are ranked by _"% clear over your field"_, not by the tile number.
- **Honest search results** — scenes that only partly cover your field are kept with a coverage % (tile-edge fields are no longer silently dropped); empty results probe the archive and tell you the clearest scene found and what to change.
- **Cloud/timeout resilience** — every network read (STAC + COG range requests) has a timeout and retry, so a stalled connection can't hang the flow.
- **Preview** — 9 layers (true color + 8 indices) with a 2–98th percentile stretch, per-layer help, stats table, click-to-zoom.
- **Exports** (discussed below) — all faithful to the same pixels you preview.

## Usage

1. `npm install`
2. `npm run dev` → open the printed URL.
3. (Optional) Enter coordinates in the _Go to_ box to jump to your area.
4. Select **Add farm**, outline the boundary, and fill in its identity details when prompted. If you dismiss the prompt, use **Add farm** or **Analyze area** on the unsaved draft to continue.
5. Open **Farms** to create groups, assign colors, and filter by group. Check farm rows for bulk selection, or Ctrl/Cmd-click polygons on the map (or enable **Select farms**) to move several farms to a group or delete them together.
6. Choose a saved farm on the map or in **Farms**, then select **Analyze farm** to open the analysis panel. Use the top-bar source selector to switch between original and Collection 1 L2A.
7. **Find scenes** (defaults: last 90 days, max 60% tile cloud — generous on purpose; the field-level SCL score does the real filtering).
8. Pick a date from the dropdown (shows _% clear over field_ + coverage), then **Get imagery**.
9. Preview layers; **AI-ready PNG + meta**, **PNG**, **GeoTIFF**, **CSV**, or **Metadata JSON** to export.

## Data & sources

- Sentinel-2 L2A (surface reflectance) from the original Earth Search archive or Collection 1 reprocessing via the [Earth Search STAC API (Element 84)](https://earth-search.aws.element84.com/), with COGs streamed directly from Earth Search's S3 buckets.
- True color: B04/B03/B02 · NDVI/EVI/SAVI/NBR/NDMI/NDWI/BSI/ClayRatio from B02–B12.
- Bands are read windowed over the field only (no full-tile downloads). SCL is read with _nearest_ resampling — it's a categorical mask, so bilinear would invent class codes.

## Exports

| Export                  | Contents                                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI-ready PNG + meta** | The current layer, smooth-resampled to ≤1024 px and capped at 8× native size (tiny fields don't get fake interpolated pixels). Auto-downloads `*_meta.json` describing the normalization recipe so a model (VLM/etc.) knows exactly how to read it. |
| **PNG of this layer**   | The current layer at native resolution.                                                                                                                                                                                                             |
| **GeoTIFF, all bands**  | Float32 surface reflectance (0–1, band offset applied for ≥2022-01-25 scenes), nodata `-9999`, UTM projection.                                                                                                                                      |
| **Pixel table CSV**     | Farm ID, name, owner/manager, crop, group ID, and group name, followed by one row per valid pixel: lon, lat, x/y UTM, then all bands/indices.                                                                                                       |
| **Metadata JSON**       | Farm identity, group/color identity, scene id/date, cloud %, CRS, pixel size, band order, index means, and per-export normalization recipes.                                                                                                        |

Pixel masking: any pixel outside the polygon or flagged by SCL as nodata / saturated / shadow / cloud / cirrus / snow is transparent in images and `-9999`/blank in data exports.

## Limitations

- **Resolution ceiling is 10 m/px** — the physical limit of Sentinel-2. A 560×330 m field is genuinely ~56×33 pixels; sharper look needs higher-res (paid) sources. The preview offers a _smooth_ (photo-like) and a _crisp_ (per-pixel) way to read that real data; the AI export never fabricates detail.
- Scene count over a small window can be low in cloudy seasons — that's the archive, not the app.
- Basemap is Esri World Imagery (view-only); all exported data is ESA/Copernicus Sentinel-2.
- Farm records and groups are local to the current browser and device, not synced to an account or cloud backup. Unsaved drafts and downloaded imagery are session-only.

## Scripts

```bash
npm run dev        # local dev server
npm run typecheck  # strict TypeScript validation
npm run format     # format the project with Prettier
npm run format:check # check formatting without writing files
npm run build      # typecheck + production build to dist/
```

## Tech

TypeScript (strict) · Vite · React 18 · Leaflet + leaflet-draw · geotiff.js · proj4. Data sources: ESA/Copernicus via AWS Earth Search and STAC.
