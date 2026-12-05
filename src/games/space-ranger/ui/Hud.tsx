/** Flight HUD: system/safety/credits, ship bars, alerts, messages and the top buttons. */
import { SECURITY } from '../config';
import { rankFor } from '../logic/pilot';
import { useRanger } from '../store';
import { useTouchMode } from '@/shell/touch';
import { useEngine } from './engineContext';

function Bar({ label, value, max, kind, text }: { label: string; value: number; max: number; kind: string; text?: string }) {
  const pct = Math.max(0, Math.min(1, value / max));
  return (
    <div className={`sr-bar ${kind}${pct < 0.25 ? ' low' : ''}`}>
      <span className="sr-bar-label">{label}</span>
      <span className="sr-bar-track">
        <span className="sr-bar-fill" style={{ transform: `scaleX(${pct})` }} />
      </span>
      <span className="sr-bar-value">{text ?? Math.round(value)}</span>
    </div>
  );
}

export function Messages() {
  const messages = useRanger((s) => s.messages);
  return (
    <div className="sr-messages" aria-live="polite">
      {messages.map((m) => (
        <div key={m.id} className={`sr-msg ${m.tone}`}>
          {m.text}
        </div>
      ))}
    </div>
  );
}

export function TopBar({ onExit }: { onExit: () => void }) {
  const engine = useEngine();
  const { muted, setMapOpen, mapOpen, helpOpen, setHelpOpen, screen } = useRanger();
  const canMap = screen === 'flight' || screen === 'docked';
  return (
    <div className="sr-topbar">
      <button className="sr-btn small" onClick={onExit} title="Back to the Galaxy Games library (Esc)">
        ‹ Library
      </button>
      <span className="sr-spacer" />
      {canMap && (
        <button className="sr-btn small" onClick={() => setMapOpen(!mapOpen)} title="Galaxy map (M)">
          Map
        </button>
      )}
      <button className="sr-btn small" onClick={() => setHelpOpen(!helpOpen)} title="Help (H)">
        ?
      </button>
      <button className="sr-btn small" onClick={() => engine?.toggleMute()} aria-label={muted ? 'Unmute' : 'Mute'}>
        {muted ? '🔇' : '🔊'}
      </button>
    </div>
  );
}

export function FlightHud() {
  const engine = useEngine();
  const { hud, pilot } = useRanger();
  const touch = useTouchMode();
  if (!engine || !pilot) return null;
  const sys = engine.galaxy.systems[pilot.systemId]!;
  const sec = SECURITY[sys.security]!;
  return (
    <>
      <div className="sr-status">
        <div className="sr-sysname">{sys.name}</div>
        <div className="sr-sec" style={{ color: sec.color }}>
          {sec.name}
        </div>
        <div className="sr-hostiles">
          {hud.piratesTotal === 0 ? 'No pirates' : hud.pirates === 0 ? 'System clear' : `Pirates ${hud.pirates} / ${hud.piratesTotal}`}
        </div>
        <div className="sr-credits">{pilot.credits.toLocaleString()} cr</div>
        <div className="sr-dim">
          {rankFor(pilot.kills)} · {pilot.kills} kills
        </div>
      </div>

      <div className="sr-bars">
        <Bar label="Shield" value={hud.shield} max={hud.shieldMax} kind="shield" />
        <Bar label="Hull" value={hud.hull} max={hud.hullMax} kind="hull" />
        <Bar label="Fuel" value={hud.fuel} max={hud.fuelMax} kind="fuel" text={`${hud.fuel.toFixed(1)} ly`} />
        <Bar label="Speed" value={hud.throttle} max={1} kind={hud.boosting ? 'speed boost' : 'speed'} text={`${hud.speed}`} />
      </div>

      <div className="sr-alerts">
        {hud.massLocked && <div className="sr-alert bad">Mass-locked</div>}
        {hud.boosting && <div className="sr-alert">Boost</div>}
        {hud.dockable && (
          <button className="sr-alert good" onClick={() => engine.dock()}>
            {touch ? 'Tap to dock' : 'Press F to dock'}
          </button>
        )}
      </div>
    </>
  );
}
