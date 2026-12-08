import { useEffect, useRef } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  Box,
  Check,
  Database,
  Download,
  Expand,
  FileImage,
  FileJson,
  Image,
  Layers3,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import type {
  Farm,
  IndexName,
  IndexStats,
  LayerDefinition,
  LayerKey,
  RampName,
  SceneData,
} from '../types';
import type { SatelliteSource } from '../sources';

interface PreviewDialogProps {
  open: boolean;
  onClose: () => void;
  farm: Farm;
  data: SceneData;
  source: SatelliteSource;
  layers: LayerDefinition[];
  ramps: Record<RampName, string[]>;
  layer: LayerKey;
  setLayer: Dispatch<SetStateAction<LayerKey>>;
  def: LayerDefinition;
  zoomed: boolean;
  setZoomed: Dispatch<SetStateAction<boolean>>;
  canvasRef: RefObject<HTMLCanvasElement>;
  renderError: string | null;
  validCount: number;
  stats: IndexStats;
  onExportAi: () => void;
  onExportPng: () => void;
  onExportGeoTiff: () => void;
  onExportCsv: () => void;
  onExportMeta: () => void;
}

const LAYER_GROUPS: { label: string; keys: LayerKey[] }[] = [
  { label: 'Optical', keys: ['TRUE'] },
  { label: 'Vegetation', keys: ['NDVI', 'EVI', 'SAVI', 'NBR'] },
  { label: 'Water', keys: ['NDMI', 'NDWI'] },
  { label: 'Soil', keys: ['BSI', 'ClayRatio'] },
];

export default function PreviewDialog({
  open,
  onClose,
  farm,
  data,
  source,
  layers,
  ramps,
  layer,
  setLayer,
  def,
  zoomed,
  setZoomed,
  canvasRef,
  renderError,
  validCount,
  stats,
  onExportAi,
  onExportPng,
  onExportGeoTiff,
  onExportCsv,
  onExportMeta,
}: PreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      previousFocus.current?.focus();
    }
  }, [open]);

  const mean = layer === 'TRUE' ? undefined : stats[layer];
  const selectedIndex = layers.findIndex((item) => item.key === layer);

  return (
    <dialog
      ref={dialogRef}
      className="analysis-dialog"
      aria-labelledby="analysis-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="analysis-shell">
        <header className="analysis-header">
          <div className="analysis-heading">
            <span className="analysis-mark">
              <ScanLine size={20} />
            </span>
            <div>
              <span className="eyebrow">
                FARM ANALYSIS · {data.item.properties.datetime.slice(0, 10)}
              </span>
              <h2 id="analysis-title">
                {farm?.name.trim() || 'Untitled farm'}{' '}
                <span>
                  / {farm?.id} · {source.label}
                </span>
              </h2>
            </div>
          </div>
          <div className="analysis-header-right">
            <span className="pixel-badge">
              <span />
              Analysis ready
            </span>
            <button
              className="icon-button dialog-close"
              onClick={onClose}
              aria-label="Close analysis workspace"
              autoFocus
            >
              <X size={19} />
            </button>
          </div>
        </header>

        <div className="analysis-body">
          <aside className="layer-browser" aria-label="Visualization layers">
            <div className="panel-label">
              <Layers3 size={15} />
              <span>Visual layers</span>
              <small>{layers.length}</small>
            </div>
            <div className="layer-groups">
              {LAYER_GROUPS.map((group) => (
                <div className="layer-group" key={group.label}>
                  <h3>{group.label}</h3>
                  <div className="layer-options">
                    {group.keys.map((key) => {
                      const item = layers.find((entry) => entry.key === key)!;
                      const active = item.key === layer;
                      return (
                        <button
                          key={item.key}
                          className={`layer-option${active ? ' active' : ''}`}
                          onClick={() => setLayer(item.key)}
                          aria-pressed={active}
                        >
                          {item.key === 'TRUE' ? (
                            <span className="layer-symbol">
                              <Image size={15} />
                            </span>
                          ) : (
                            <span
                              className="layer-ramp"
                              style={{
                                background: `linear-gradient(90deg, ${ramps[item.ramp].join(',')})`,
                              }}
                            />
                          )}
                          <span>{item.label}</span>
                          {active && <Check size={14} className="layer-check" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="layer-note">
              <ShieldCheck size={15} />
              <span>Every export uses the same validated field pixels.</span>
            </div>
          </aside>

          <main className="viewer-panel">
            <div className="viewer-toolbar">
              <div className="viewer-title">
                <span className="eyebrow">
                  ACTIVE LAYER · {String(selectedIndex + 1).padStart(2, '0')}
                </span>
                <h3>{def.label}</h3>
                <p>{def.help}</p>
              </div>
              <div className="view-switch" aria-label="Image scale">
                <button
                  className={!zoomed ? 'active' : ''}
                  onClick={() => setZoomed(false)}
                  aria-pressed={!zoomed}
                >
                  <Expand size={15} />
                  Fit view
                </button>
                <button
                  className={zoomed ? 'active' : ''}
                  onClick={() => setZoomed(true)}
                  aria-pressed={zoomed}
                >
                  <Box size={15} />
                  100% pixels
                </button>
              </div>
            </div>

            {renderError && (
              <p className="notice err" role="alert">
                Preview failed: {renderError} — exports may still work.
              </p>
            )}
            <div className={`preview-wrap${zoomed ? ' is-zoomed' : ''}`}>
              {validCount === 0 ? (
                <div className="empty-preview">
                  <ScanLine size={30} />
                  <h3>No valid pixels in this capture</h3>
                  <p>
                    Every pixel was masked as cloud, shadow, or nodata. Close this workspace and
                    select another scene.
                  </p>
                </div>
              ) : (
                <canvas
                  ref={canvasRef}
                  className={`preview${zoomed ? ' zoomed' : ''}`}
                  role="img"
                  onClick={() => setZoomed((value) => !value)}
                  aria-label={`${def.label} field preview. Activate the scale buttons above to change zoom.`}
                />
              )}
            </div>

            <div className="viewer-footer">
              <div className="legend-block">
                {def.ramp ? (
                  <>
                    <span className="legend-label">
                      LOW <strong>{def.range[0]}</strong>
                    </span>
                    <i
                      className="legend-ramp"
                      style={{ background: `linear-gradient(90deg, ${ramps[def.ramp].join(',')})` }}
                    />
                    <span className="legend-label">
                      HIGH <strong>{def.range[1]}</strong>
                    </span>
                  </>
                ) : (
                  <span className="true-color-note">
                    <Image size={14} />
                    Per-band 2–98 percentile color stretch
                  </span>
                )}
              </div>
              <div className="resolution-meta">
                <span>
                  {data.W} × {data.H} px
                </span>
                <i />
                <span>{data.pxX.toFixed(1)} m / pixel</span>
              </div>
            </div>
          </main>

          <aside className="inspector" aria-label="Layer statistics">
            <section className="inspector-section">
              <span className="eyebrow">LAYER SUMMARY</span>
              <div className="primary-metric">
                <span>{def.ramp ? `Mean ${def.label}` : 'Valid field pixels'}</span>
                <strong>
                  {def.ramp
                    ? typeof mean === 'number' && Number.isFinite(mean)
                      ? mean.toFixed(3)
                      : '—'
                    : validCount.toLocaleString()}
                </strong>
                <small>
                  {def.ramp
                    ? `${validCount.toLocaleString()} valid pixels included`
                    : 'Clouds, shadows, and nodata excluded'}
                </small>
              </div>
            </section>
            <section className="inspector-section stats-section">
              <div className="section-title">
                <h3>Index means</h3>
                <span>FIELD AVERAGE</span>
              </div>
              <table className="stats">
                <tbody>
                  {(Object.entries(stats) as [IndexName, number | undefined][]).map(
                    ([key, value]) => (
                      <tr key={key} className={key === layer ? 'active' : ''}>
                        <th scope="row">{layers.find((item) => item.key === key)?.label || key}</th>
                        <td>
                          {typeof value === 'number' && Number.isFinite(value)
                            ? value.toFixed(3)
                            : '—'}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </section>
            <div className="inspector-footnote">
              <ShieldCheck size={14} />
              <span>Values are calculated only from unmasked pixels inside your field.</span>
            </div>
          </aside>
        </div>

        <footer className="export-dock">
          <div className="export-intro">
            <Download size={18} />
            <div>
              <strong>Export field data</strong>
              <span>Analysis-ready. No fabricated detail.</span>
            </div>
          </div>
          <div className="export-actions">
            <button className="button primary ai-export" onClick={onExportAi}>
              <Sparkles size={16} />
              AI-ready PNG + metadata
            </button>
            <button className="button export-button" onClick={onExportPng}>
              <FileImage size={16} />
              <span>PNG</span>
            </button>
            <button className="button export-button" onClick={onExportGeoTiff}>
              <Database size={16} />
              <span>GeoTIFF</span>
            </button>
            <button className="button export-button" onClick={onExportCsv}>
              <Table2 size={16} />
              <span>CSV</span>
            </button>
            <button className="button export-button" onClick={onExportMeta}>
              <FileJson size={16} />
              <span>Metadata</span>
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
