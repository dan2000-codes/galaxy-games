/** Full-screen panels: title, docked station services, ship destroyed, help. */
import { SECURITY, UPGRADES, UPGRADE_LABEL, type UpgradeKind } from '../config';
import { nextUpgrade, rankFor, refuelCost, repairCost, stats } from '../logic/pilot';
import { useRanger } from '../store';
import { useTouchMode } from '@/shell/touch';
import { useEngine } from './engineContext';

export function TitleScreen() {
  const engine = useEngine();
  const { pilot, hasSave } = useRanger();
  const sys = engine && pilot ? engine.galaxy.systems[pilot.systemId] : null;
  return (
    <div className="sr-title">
      <h1>Space Ranger</h1>
      <p className="sr-tagline">Explore the galaxy. Hunt pirates. Keep the spacelanes safe.</p>
      {hasSave && pilot && sys && (
        <p className="sr-save">
          {rankFor(pilot.kills)} · {pilot.credits.toLocaleString()} cr · docked at {sys.name} · {pilot.visited.length}/{engine!.galaxy.systems.length} systems charted
        </p>
      )}
      <div className="sr-title-buttons">
        <button className="sr-btn primary" onClick={() => engine?.launch(false)}>
          {hasSave ? 'Continue' : 'Launch'}
        </button>
        {hasSave && (
          <button
            className="sr-btn"
            onClick={() => {
              if (confirm('Start a new career? Your credits, upgrades and charts will be lost.')) engine?.launch(true);
            }}
          >
            New career
          </button>
        )}
      </div>
      <Controls />
    </div>
  );
}

export function Controls() {
  if (useTouchMode()) return <TouchControlsHelp />;
  return (
    <dl className="sr-controls">
      <dt>Mouse</dt>
      <dd>steer (move away from the centre to turn)</dd>
      <dt>Click / Space</dt>
      <dd>fire lasers</dd>
      <dt>W / S</dt>
      <dd>throttle up / down</dd>
      <dt>A / D</dt>
      <dd>roll</dd>
      <dt>Shift</dt>
      <dd>boost</dd>
      <dt>Arrows</dt>
      <dd>pitch &amp; yaw (keyboard steering)</dd>
      <dt>T</dt>
      <dd>next target</dd>
      <dt>M</dt>
      <dd>galaxy map &amp; hyperspace jump</dd>
      <dt>F</dt>
      <dd>dock (slowly, at the green bay)</dd>
      <dt>H</dt>
      <dd>help</dd>
      <dt>Esc</dt>
      <dd>back to the library</dd>
    </dl>
  );
}

function TouchControlsHelp() {
  return (
    <dl className="sr-controls">
      <dt>Left stick</dt>
      <dd>steer</dd>
      <dt>Fire</dt>
      <dd>hold to fire lasers</dd>
      <dt>Thr + / −</dt>
      <dd>throttle up / down</dd>
      <dt>⟲ ⟳</dt>
      <dd>roll</dd>
      <dt>Boost</dt>
      <dd>hold to boost</dd>
      <dt>Tgt</dt>
      <dd>next target</dd>
      <dt>Map</dt>
      <dd>galaxy map &amp; hyperspace jump</dd>
      <dt>Dock</dt>
      <dd>slow down at the green bay, then tap "Tap to dock"</dd>
    </dl>
  );
}

export function HelpPanel() {
  const setHelpOpen = useRanger((s) => s.setHelpOpen);
  return (
    <div className="sr-panel sr-help" role="dialog" aria-label="Help">
      <header className="sr-panel-head">
        <h2>Ranger's manual</h2>
        <span className="sr-dim">Paused</span>
        <button className="sr-close" onClick={() => setHelpOpen(false)} aria-label="Close help">
          ✕
        </button>
      </header>
      <div className="sr-help-body">
        <p>
          Each star system has a safety rating. <b style={{ color: SECURITY[0]!.color }}>Secure</b> systems have almost no pirates;
          <b style={{ color: SECURITY[3]!.color }}> Anarchy</b> systems swarm with them, but pay double bounties.
        </p>
        <p>
          Earn credits by destroying pirates, charting new systems and surveying planets (fly close to one). Spend them at a station
          on fuel, repairs and upgrades. Jumps cost fuel equal to the distance.
        </p>
        <p>
          The <b>yellow pip</b> shows where to aim to hit your target. Pirates near you <b>mass-lock</b> your hyperdrive: deal with
          them, or fly away first. To dock, slow down and fly into the green bay, then press <b>F</b> (or tap <b>Tap to dock</b>).
        </p>
        <Controls />
      </div>
    </div>
  );
}

export function DockPanel() {
  const engine = useEngine();
  const { pilot, hud, setMapOpen } = useRanger();
  if (!engine || !pilot) return null;
  const sys = engine.galaxy.systems[pilot.systemId]!;
  const s = stats(pilot);
  const fuelCost = refuelCost(pilot);
  const fixCost = repairCost(pilot, hud.hull);
  return (
    <div className="sr-panel sr-dock" role="dialog" aria-label="Station services">
      <header className="sr-panel-head">
        <h2>{sys.name} station</h2>
        <span className="sr-credits">{pilot.credits.toLocaleString()} cr</span>
      </header>
      <div className="sr-dock-body">
        <section>
          <h3>Services</h3>
          <div className="sr-service">
            <span>
              Fuel {pilot.fuel.toFixed(1)} / {s.tankMax} ly
            </span>
            <button className="sr-btn" disabled={fuelCost <= 0} onClick={() => engine.refuel()}>
              Refuel · {fuelCost} cr
            </button>
          </div>
          <div className="sr-service">
            <span>
              Hull {Math.round(hud.hull)} / {s.hullMax}
            </span>
            <button className="sr-btn" disabled={fixCost <= 0} onClick={() => engine.repair()}>
              Repair · {fixCost} cr
            </button>
          </div>
          <p className="sr-dim">Shields are recharged free while docked.</p>
        </section>
        <section>
          <h3>Shipyard</h3>
          {(Object.keys(UPGRADES) as UpgradeKind[]).map((kind) => {
            const cur = UPGRADES[kind][pilot.upgrades[kind]]!;
            const next = nextUpgrade(pilot, kind);
            return (
              <div className="sr-service" key={kind}>
                <span>
                  {cur.name}
                  <small className="sr-dim">
                    {' '}
                    · {UPGRADE_LABEL[kind]} {cur.value}
                  </small>
                </span>
                {next ? (
                  <button className="sr-btn" disabled={pilot.credits < next.cost} onClick={() => engine.upgrade(kind)}>
                    {next.name} ({next.value}) · {next.cost.toLocaleString()} cr
                  </button>
                ) : (
                  <span className="sr-ok">Best fitted</span>
                )}
              </div>
            );
          })}
        </section>
        <section>
          <h3>Pilot</h3>
          <p>
            {rankFor(pilot.kills)} · {pilot.kills} pirates destroyed · {pilot.visited.length}/{engine.galaxy.systems.length} systems charted ·{' '}
            {pilot.surveyed.length} planets surveyed
          </p>
        </section>
      </div>
      <footer className="sr-dock-actions">
        <button className="sr-btn" onClick={() => setMapOpen(true)}>
          Galaxy map (M)
        </button>
        <button className="sr-btn primary" onClick={() => engine.undock()}>
          Launch
        </button>
      </footer>
    </div>
  );
}

export function DeadPanel() {
  const engine = useEngine();
  const pilot = useRanger((s) => s.pilot);
  const home = engine && pilot ? engine.galaxy.systems[pilot.homeId] : null;
  return (
    <div className="sr-dead">
      <h2>Ship destroyed</h2>
      <p>Your escape pod was recovered. Insurance will rebuild your ship at {home?.name ?? 'your last'} station, minus a 25% excess.</p>
      <button className="sr-btn primary" onClick={() => engine?.respawn()}>
        Rebuild ship
      </button>
    </div>
  );
}
