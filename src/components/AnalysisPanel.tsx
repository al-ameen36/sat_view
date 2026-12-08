import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  CloudSun,
  Info,
  Layers3,
  LoaderCircle,
  MapPinned,
  Pencil,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { Farm, FarmGroup, LngLat, SceneData, SceneItem } from '../types';
import type { SatelliteSource } from '../sources';

interface StepHeadingProps {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  active: boolean;
  complete: boolean;
}

function StepHeading({ id, number, title, subtitle, active, complete }: StepHeadingProps) {
  return (
    <div className={`step-heading${active ? ' active' : ''}${complete ? ' complete' : ''}`}>
      <span className="step-number" aria-hidden="true">
        {complete ? <Check size={14} /> : number}
      </span>
      <div>
        <h2 id={id}>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

interface AnalysisPanelProps {
  farm: Farm;
  group: FarmGroup | null;
  color: string;
  source: SatelliteSource;
  polygon: LngLat[] | null;
  days: number;
  setDays: Dispatch<SetStateAction<number>>;
  maxCloud: number;
  setMaxCloud: Dispatch<SetStateAction<number>>;
  busy: boolean;
  busyAction: string | null;
  scenes: SceneItem[];
  sceneId: string;
  setSceneId: Dispatch<SetStateAction<string>>;
  onFindScenes: () => void;
  onFetchImagery: () => void;
  data: SceneData | null;
  onOpenPreview: () => void;
  onEditFarm: () => void;
  onClose: () => void;
  status: string;
}

export default function AnalysisPanel({
  farm,
  group,
  color,
  source,
  polygon,
  days,
  setDays,
  maxCloud,
  setMaxCloud,
  busy,
  busyAction,
  scenes,
  sceneId,
  setSceneId,
  onFindScenes,
  onFetchImagery,
  data,
  onOpenPreview,
  onEditFarm,
  onClose,
  status,
}: AnalysisPanelProps) {
  const selectedScene = scenes.find((scene) => scene.id === sceneId);
  const bestScene = scenes[0];
  const isError =
    /failed|no scenes|no sentinel|denied|out of range|enter exactly|unavailable/i.test(status);
  const currentStep = data ? 2 : scenes.length ? 1 : 0;

  return (
    <aside className="workflow analysis-panel" aria-label={`Analyze ${farm.name}`} aria-busy={busy}>
      <header className="analysis-panel-header">
        <div className="analysis-panel-title">
          <span className="eyebrow">FARM ANALYSIS</span>
          <h1 title={farm.name}>{farm.name}</h1>
          <div>
            <code>{farm.id}</code>
            <span>
              <span
                className="group-color-dot"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              {[group?.name, farm.crop, farm.owner].filter(Boolean).join(' · ') ||
                'Farm details not provided'}
            </span>
          </div>
        </div>
        <div className="analysis-panel-header-actions">
          <button
            className="icon-button"
            onClick={onEditFarm}
            aria-label={`Edit ${farm.name}`}
            title="Edit farm details"
          >
            <Pencil size={16} />
          </button>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close analysis panel"
            title="Close analysis"
          >
            <X size={18} />
          </button>
        </div>
      </header>
      <div className="progress-track" aria-label={`Analysis step ${currentStep + 1} of 3`}>
        {[0, 1, 2].map((step) => (
          <span key={step} className={step <= currentStep ? 'filled' : ''} />
        ))}
      </div>

      <section className="workflow-section" aria-labelledby="scene-step">
        <StepHeading
          id="scene-step"
          number="01"
          title="Find a clear capture"
          subtitle="Rank scenes by clarity over this farm’s exact boundary."
          active={!scenes.length}
          complete={scenes.length > 0}
        />
        <div className="filter-grid">
          <div className="field-group">
            <label htmlFor="lookback">Look back</label>
            <div className="suffix-input">
              <input
                id="lookback"
                type="number"
                min="5"
                max="365"
                value={days}
                onChange={(event) => setDays(+event.target.value)}
              />
              <span>days</span>
            </div>
          </div>
          <div className="field-group">
            <label htmlFor="max-cloud">Max tile cloud</label>
            <div className="suffix-input">
              <input
                id="max-cloud"
                type="number"
                min="1"
                max="100"
                value={maxCloud}
                onChange={(event) => setMaxCloud(+event.target.value)}
              />
              <span>%</span>
            </div>
          </div>
        </div>
        <button
          className="button primary full-width"
          disabled={!polygon || busy}
          onClick={onFindScenes}
        >
          {busyAction === 'search' ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Search size={17} />
          )}
          {busyAction === 'search' ? 'Searching scenes…' : 'Find scenes'}
        </button>

        {scenes.length > 0 && (
          <div className="scene-results">
            <div className="results-summary">
              <div>
                <CloudSun size={18} />
                <span>
                  <strong>{scenes.length}</strong> captures found
                </span>
              </div>
              {bestScene?.fieldClear != null && (
                <span className="quality-label">
                  <span />
                  Best {Math.round(bestScene.fieldClear)}% clear
                </span>
              )}
            </div>
            <div className="field-group">
              <label htmlFor="scene-date">Capture date</label>
              <div className="select-wrap">
                <select
                  id="scene-date"
                  value={sceneId}
                  onChange={(event) => setSceneId(event.target.value)}
                >
                  {scenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.properties.datetime.slice(0, 10)} ·{' '}
                      {scene.fieldClear != null
                        ? `${Math.round(scene.fieldClear)}% clear over field`
                        : `${Math.round(scene.properties['eo:cloud_cover'])}% cloud`}
                      {(scene.coverage ?? 1) < 0.999
                        ? ` · ${Math.round((scene.coverage ?? 1) * 100)}% covered`
                        : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </div>
            </div>
            {selectedScene && (
              <div className="scene-facts">
                <span>
                  <small>FIELD CLARITY</small>
                  <strong>
                    {selectedScene.fieldClear != null
                      ? `${Math.round(selectedScene.fieldClear)}%`
                      : 'Not scored'}
                  </strong>
                </span>
                <span>
                  <small>FIELD COVERAGE</small>
                  <strong>{Math.round((selectedScene.coverage ?? 1) * 100)}%</strong>
                </span>
                {selectedScene.id === bestScene?.id && (
                  <span className="recommended">
                    <Check size={12} />
                    Recommended
                  </span>
                )}
              </div>
            )}
            <button className="button primary full-width" disabled={busy} onClick={onFetchImagery}>
              {busyAction === 'imagery' ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <MapPinned size={17} />
              )}
              {busyAction === 'imagery' ? 'Loading imagery…' : 'Get imagery'}
            </button>
          </div>
        )}
      </section>

      {data && (
        <section className="workflow-section analysis-ready" aria-labelledby="analysis-step">
          <StepHeading
            id="analysis-step"
            number="02"
            title="Your analysis is ready"
            subtitle="Explore nine layers and export this farm’s data."
            active
            complete
          />
          <button className="button analysis-button full-width" onClick={onOpenPreview}>
            <Layers3 size={18} />
            Open analysis workspace
            <ArrowRight size={17} className="button-end" />
          </button>
        </section>
      )}

      <div className={`workflow-status${isError ? ' error' : ''}`} role="status" aria-live="polite">
        {busy ? (
          <LoaderCircle className="spin" size={16} />
        ) : isError ? (
          <AlertCircle size={16} />
        ) : (
          <Info size={16} />
        )}
        <p>
          {status || 'Choose a date range and find the clearest available capture for this farm.'}
        </p>
      </div>
      <footer className="workflow-footer">
        <span>
          <ShieldCheck size={14} />
          Processed locally in your browser
        </span>
        <span>
          {source.label} <i /> {source.resolutionM} m resolution
        </span>
      </footer>
    </aside>
  );
}
