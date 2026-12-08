import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import { resolveFarmColor } from '../groups';
import type { Coordinates, DraftFarm, Farm, FarmGroup, LngLat, ScreenPoint } from '../types';

interface MapPickerProps {
  farms: Farm[];
  groups: FarmGroup[];
  draft: DraftFarm | null;
  selectedFarmId: string | null;
  bulkSelectedIds: ReadonlySet<string>;
  selectionMode: boolean;
  analysisOpen: boolean;
  filterKey: string;
  drawRequest: number;
  onPolygon: (polygon: LngLat[]) => void;
  onSelectFarm: (id: string) => void;
  onToggleFarm: (id: string) => void;
  onClearSelection: () => void;
  onFarmContextMenu: (id: string, point: ScreenPoint) => void;
  goTo: Coordinates | null;
}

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
const farmTooltip = (farm: Farm, group: FarmGroup | null, color: string) => {
  const groupLine = group
    ? `<span class="farm-map-group"><i style="background:${color}"></i>${escapeHtml(group.name)}</span>`
    : '';
  return `<strong>${escapeHtml(farm.name.trim())}</strong><span>${escapeHtml(farm.id)}</span>${groupLine}`;
};
const draftTooltip = (draft: DraftFarm) =>
  `<strong>Unsaved area</strong><span>${escapeHtml(draft.id)}</span>`;
const toLatLngs = (polygon: LngLat[]): L.LatLngExpression[] =>
  polygon.map(([lng, lat]) => [lat, lng]);
const farmStyle = (color: string, mode: 'idle' | 'selected' | 'bulk'): L.PolylineOptions => {
  if (mode === 'selected') {
    return {
      color: '#f7fbf4',
      weight: 4,
      opacity: 1,
      fillColor: color,
      fillOpacity: 0.24,
      bubblingMouseEvents: false,
    };
  }
  if (mode === 'bulk') {
    return {
      color: '#f7fbf4',
      weight: 3,
      opacity: 1,
      dashArray: '9 5',
      fillColor: color,
      fillOpacity: 0.3,
      bubblingMouseEvents: false,
    };
  }
  return {
    color,
    weight: 2,
    fillColor: color,
    fillOpacity: 0.1,
    bubblingMouseEvents: false,
  };
};

export default function MapPicker({
  farms,
  groups,
  draft,
  selectedFarmId,
  bulkSelectedIds,
  selectionMode,
  analysisOpen,
  filterKey,
  drawRequest,
  onPolygon,
  onSelectFarm,
  onToggleFarm,
  onClearSelection,
  onFarmContextMenu,
  goTo,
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
  const onToggleFarmRef = useRef(onToggleFarm);
  const onClearSelectionRef = useRef(onClearSelection);
  const onFarmContextMenuRef = useRef(onFarmContextMenu);
  const selectionModeRef = useRef(selectionMode);
  const drawRequestRef = useRef(drawRequest);
  const filterKeyRef = useRef(filterKey);
  const syncMapRef = useRef<(() => void) | null>(null);

  goToRef.current = goTo;
  onPolygonRef.current = onPolygon;
  onSelectFarmRef.current = onSelectFarm;
  onToggleFarmRef.current = onToggleFarm;
  onClearSelectionRef.current = onClearSelection;
  onFarmContextMenuRef.current = onFarmContextMenu;
  selectionModeRef.current = selectionMode;

  syncMapRef.current = () => {
    const savedGroup = savedGroupRef.current;
    const draftGroup = draftGroupRef.current;
    if (!savedGroup || !draftGroup) return;

    const groupById = new Map(groups.map((group) => [group.id, group]));
    const seen = new Set<string>();
    farms.forEach((farm) => {
      seen.add(farm.id);
      const group = farm.groupId ? (groupById.get(farm.groupId) ?? null) : null;
      const color = resolveFarmColor(farm, group);
      const selected = farm.id === selectedFarmId;
      const bulkSelected = bulkSelectedIds.has(farm.id);
      const mode = selected ? 'selected' : bulkSelected ? 'bulk' : 'idle';
      let layer = savedLayersRef.current.get(farm.id);
      if (!layer) {
        layer = L.polygon(toLatLngs(farm.polygon), farmStyle(color, mode));
        layer.bindTooltip(farmTooltip(farm, group, color), tooltipOptions);
        layer.on('click', (event: L.LeafletMouseEvent) => {
          const additive =
            selectionModeRef.current || event.originalEvent.ctrlKey || event.originalEvent.metaKey;
          if (additive) onToggleFarmRef.current(farm.id);
          else onSelectFarmRef.current(farm.id);
        });
        layer.on('contextmenu', (event: L.LeafletMouseEvent) => {
          L.DomEvent.preventDefault(event.originalEvent);
          onFarmContextMenuRef.current(farm.id, {
            x: event.originalEvent.clientX,
            y: event.originalEvent.clientY,
          });
        });
        savedLayersRef.current.set(farm.id, layer);
        savedGroup.addLayer(layer);
      } else {
        layer.setLatLngs(toLatLngs(farm.polygon));
        layer.setStyle(farmStyle(color, mode));
        layer.setTooltipContent(farmTooltip(farm, group, color));
      }
      if (selected || bulkSelected) layer.bringToFront();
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
      drawHandlerRef.current = new L.Draw.Polygon(map, polygonOptions);
      syncMapRef.current?.();
      if (drawRequestRef.current > 0) drawHandlerRef.current.enable();

      map.on('click', () => onClearSelectionRef.current());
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
  }, [farms, groups, draft, selectedFarmId, bulkSelectedIds]);

  useEffect(() => {
    drawRequestRef.current = drawRequest;
    if (drawRequest > 0) drawHandlerRef.current?.enable();
  }, [drawRequest]);

  useEffect(() => {
    el.current?.classList.toggle('selecting-farms', selectionMode);
  }, [selectionMode]);

  useEffect(() => {
    if (filterKeyRef.current === filterKey) return;
    filterKeyRef.current = filterKey;
    const map = mapRef.current;
    if (!map) return;
    const points = farms.flatMap((farm) => toLatLngs(farm.polygon));
    if (!points.length) return;
    const bounds = L.latLngBounds(points);
    if (!bounds.isValid()) return;
    map.invalidateSize();
    map.fitBounds(bounds, { padding: [72, 72], maxZoom: 16 });
  }, [filterKey, farms]);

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
