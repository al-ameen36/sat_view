import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import type { Coordinates, DraftFarm, Farm, LngLat, LocatedCoordinates } from '../types';

interface MapPickerProps {
  farms: Farm[];
  draft: DraftFarm | null;
  selectedFarmId: string | null;
  analysisOpen: boolean;
  drawRequest: number;
  onPolygon: (polygon: LngLat[]) => void;
  onSelectFarm: (id: string) => void;
  goTo: Coordinates | null;
  onLocated: (coordinates: LocatedCoordinates) => void;
  onLocateError: (message: string) => void;
}

const fetchWithTimeout = (url: string, ms: number): Promise<Response> => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
};

const tooltipOptions: L.TooltipOptions = {
  permanent: true,
  direction: 'center',
  className: 'farm-map-label',
  interactive: false,
  opacity: 1,
};
const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#039;',
};
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
const farmTooltip = (farm: Farm) =>
  `<strong>${escapeHtml(farm.name.trim())}</strong><span>${escapeHtml(farm.id)}</span>`;
const draftTooltip = (draft: DraftFarm) =>
  `<strong>Unsaved area</strong><span>${escapeHtml(draft.id)}</span>`;
const toLatLngs = (polygon: LngLat[]): L.LatLngExpression[] =>
  polygon.map(([lng, lat]) => [lat, lng]);
const farmStyle = (selected: boolean): L.PolylineOptions =>
  selected
    ? {
        color: '#c9ef7c',
        weight: 3,
        fillColor: '#c9ef7c',
        fillOpacity: 0.16,
      }
    : {
        color: '#f2c96d',
        weight: 2,
        fillColor: '#f2c96d',
        fillOpacity: 0.1,
      };

export default function MapPicker({
  farms,
  draft,
  selectedFarmId,
  analysisOpen,
  drawRequest,
  onPolygon,
  onSelectFarm,
  goTo,
  onLocated,
  onLocateError,
}: MapPickerProps) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.DrawMap | null>(null);
  const savedGroupRef = useRef<L.FeatureGroup | null>(null);
  const draftGroupRef = useRef<L.FeatureGroup | null>(null);
  const savedLayersRef = useRef(new Map<string, L.Polygon>());
  const draftLayerRef = useRef<L.Polygon | null>(null);
  const drawHandlerRef = useRef<L.Draw.Polygon | null>(null);
  const goToRef = useRef(goTo);
  const onPolygonRef = useRef(onPolygon);
  const onSelectFarmRef = useRef(onSelectFarm);
  const onLocatedRef = useRef(onLocated);
  const onLocateErrorRef = useRef(onLocateError);
  const drawRequestRef = useRef(drawRequest);
  const syncMapRef = useRef<(() => void) | null>(null);

  goToRef.current = goTo;
  onPolygonRef.current = onPolygon;
  onSelectFarmRef.current = onSelectFarm;
  onLocatedRef.current = onLocated;
  onLocateErrorRef.current = onLocateError;

  syncMapRef.current = () => {
    const savedGroup = savedGroupRef.current;
    const draftGroup = draftGroupRef.current;
    if (!savedGroup || !draftGroup) return;

    const seen = new Set<string>();
    farms.forEach((farm) => {
      seen.add(farm.id);
      const selected = farm.id === selectedFarmId;
      let layer = savedLayersRef.current.get(farm.id);
      if (!layer) {
        layer = L.polygon(toLatLngs(farm.polygon), farmStyle(selected));
        layer.bindTooltip(farmTooltip(farm), tooltipOptions);
        layer.on('click', () => onSelectFarmRef.current(farm.id));
        savedLayersRef.current.set(farm.id, layer);
        savedGroup.addLayer(layer);
      } else {
        layer.setLatLngs(toLatLngs(farm.polygon));
        layer.setStyle(farmStyle(selected));
        layer.setTooltipContent(farmTooltip(farm));
      }
      if (selected) layer.bringToFront();
    });
    savedLayersRef.current.forEach((layer, id) => {
      if (!seen.has(id)) {
        savedGroup.removeLayer(layer);
        savedLayersRef.current.delete(id);
      }
    });

    if (draft) {
      if (!draftLayerRef.current) {
        draftLayerRef.current = L.polygon(toLatLngs(draft.polygon), {
          color: '#f2c96d',
          weight: 2,
          fillColor: '#f2c96d',
          fillOpacity: 0.12,
          dashArray: '7 5',
        });
        draftLayerRef.current.bindTooltip(draftTooltip(draft), tooltipOptions);
        draftGroup.addLayer(draftLayerRef.current);
      } else {
        draftLayerRef.current.setLatLngs(toLatLngs(draft.polygon));
        draftLayerRef.current.setTooltipContent(draftTooltip(draft));
      }
    } else if (draftLayerRef.current) {
      draftGroup.removeLayer(draftLayerRef.current);
      draftLayerRef.current = null;
    }
  };

  useEffect(() => {
    let map: L.DrawMap | null = null;
    let cancelled = false;
    let resizeObserver: ResizeObserver | undefined;
    (async () => {
      window.L = L;
      window.type = ''; // leaflet-draw + bundler quirk
      await import('leaflet-draw');
      if (cancelled || !el.current) return;
      map = L.map(el.current, { zoomControl: true }).setView([9.07, 7.4], 16);
      mapRef.current = map;
      if (goToRef.current) map.setView([goToRef.current.lat, goToRef.current.lng], 16);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
          maxNativeZoom: 19,
          maxZoom: 20,
        },
      ).addTo(map);
      L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

      savedGroupRef.current = new L.FeatureGroup().addTo(map);
      draftGroupRef.current = new L.FeatureGroup().addTo(map);
      const polygonOptions: Exclude<L.Control.DrawOptions['polygon'], false | undefined> = {
        shapeOptions: { color: '#f2c96d', weight: 2, fillOpacity: 0.12 },
        icon: new L.DivIcon({
          iconSize: new L.Point(10, 10),
          className: 'leaflet-div-icon leaflet-editing-icon field-vertex',
        }),
      };
      const drawOptions: L.Control.DrawOptions = {
        polygon: polygonOptions,
        polyline: false,
        rectangle: false,
        circle: false,
        marker: false,
        circlemarker: false,
      };
      map.addControl(new L.Control.Draw({ draw: drawOptions }));
      drawHandlerRef.current = new L.Draw.Polygon(map, polygonOptions);
      syncMapRef.current?.();
      if (drawRequestRef.current > 0) drawHandlerRef.current.enable();

      const Locate = L.Control.extend({
        options: { position: 'topleft' },
        onAdd() {
          const bar = L.DomUtil.create('div', 'leaflet-bar locate-control');
          const a = L.DomUtil.create('a', 'locate-me');
          a.href = '#';
          a.title = 'My location';
          a.setAttribute('role', 'button');
          a.setAttribute('aria-label', 'Use my location');
          a.innerHTML =
            '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
            '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
            '<circle cx="12" cy="12" r="1.25" fill="currentColor"/>' +
            '<path d="M12 2v3M12 19v3M2 12h3M19 12h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
          bar.appendChild(a);
          let pending = false;
          const settle = () => {
            pending = false;
            a.classList.remove('locating');
          };
          const clean = (message: unknown) => (message || '').toString().trim().replace(/\.+$/, '');
          const ipFallback = async () => {
            try {
              const res = await fetchWithTimeout('https://ipinfo.io/json', 8000);
              if (!res.ok) throw new Error(String(res.status));
              const j = await res.json();
              const m = /([\d.]+),([\d.-]+)/.exec(j.loc || '');
              if (!m) throw new Error('no location data');
              const label =
                [j.city, j.region].filter(Boolean).join(', ') || `lat ${m[1]}, lng ${m[2]}`;
              onLocatedRef.current({ lat: +m[1], lng: +m[2], approximate: true, label });
            } catch {
              onLocateErrorRef.current('IP location lookup failed. Enter coordinates instead.');
            }
          };
          L.DomEvent.disableClickPropagation(bar);
          L.DomEvent.on(a, 'click', (event) => {
            L.DomEvent.preventDefault(event);
            if (pending) return;
            pending = true;
            a.classList.add('locating');
            map?.locate({
              setView: true,
              maxZoom: 16,
              enableHighAccuracy: false,
              timeout: 10000,
              maximumAge: 60000,
            });
          });
          map?.on('locationfound', (event: L.LocationEvent) => {
            settle();
            onLocatedRef.current({
              lat: event.latlng.lat,
              lng: event.latlng.lng,
              approximate: false,
            });
          });
          map?.on('locationerror', (event: L.ErrorEvent) => {
            settle();
            const msg = clean(event.message);
            if (/denied|not allowed/i.test(msg)) {
              onLocateErrorRef.current(
                'you denied the permission prompt. Enable location for this site.',
              );
              return;
            }
            onLocateErrorRef.current(
              `the browser's location provider returned "${msg || 'an error'}". Trying an approximate IP location…`,
            );
            ipFallback();
          });
          return bar;
        },
      });
      map.addControl(new Locate());
      map.on(L.Draw.Event.CREATED, (event: L.LeafletEvent) => {
        const layer = (event as L.DrawEvents.Created).layer as L.Polygon;
        const points = layer.getLatLngs()[0] as L.LatLng[];
        onPolygonRef.current(points.map((point) => [point.lng, point.lat]));
      });
      if (window.ResizeObserver) {
        resizeObserver = new ResizeObserver(() => map?.invalidateSize());
        resizeObserver.observe(el.current);
      }
    })();
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      mapRef.current = null;
      savedGroupRef.current = null;
      draftGroupRef.current = null;
      drawHandlerRef.current = null;
      savedLayersRef.current.clear();
      draftLayerRef.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    syncMapRef.current?.();
  }, [farms, draft, selectedFarmId]);

  useEffect(() => {
    drawRequestRef.current = drawRequest;
    if (drawRequest > 0) drawHandlerRef.current?.enable();
  }, [drawRequest]);

  useEffect(() => {
    if (!selectedFarmId || !mapRef.current) return;
    const frame = requestAnimationFrame(() => {
      const map = mapRef.current;
      const layer = savedLayersRef.current.get(selectedFarmId);
      if (!map || !layer) return;
      map.invalidateSize();
      map.fitBounds(layer.getBounds(), { padding: [72, 72], maxZoom: 16 });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedFarmId, analysisOpen]);

  useEffect(() => {
    if (mapRef.current && goTo) mapRef.current.setView([goTo.lat, goTo.lng], 14);
  }, [goTo]);

  return <div ref={el} className="map" role="region" aria-label="Interactive farm map" />;
}
