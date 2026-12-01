/** The galaxy chart: every system coloured by safety, your jump range, and system details + Jump. */
import { GALAXY, SECURITY } from '../config';
import { distance, jumpCost } from '../logic/galaxy';
import { stats } from '../logic/pilot';
import { useRanger } from '../store';
import { useEngine } from './engineContext';

export function GalaxyMap() {
  const engine = useEngine();
  const { pilot, mapSelected, selectSystem, setMapOpen, screen } = useRanger();
  if (!engine || !pilot) return null;
  const { systems } = engine.galaxy;
  const here = systems[pilot.systemId]!;
  const sel = mapSelected != null ? systems[mapSelected] : null;
  const tank = stats(pilot).tankMax;
  const blocker = sel ? engine.jumpBlocker(sel.id) : null;

  return (
    <div className="sr-panel sr-map" role="dialog" aria-label="Galaxy map">
      <header className="sr-panel-head">
        <h2>Galaxy chart</h2>
        <span className="sr-dim">{screen === 'flight' ? 'Flight paused while the chart is open' : 'Docked'}</span>
        <button className="sr-close" onClick={() => setMapOpen(false)} aria-label="Close map">
          ✕
        </button>
      </header>
      <div className="sr-map-body">
        <svg className="sr-chart" viewBox={`0 0 ${GALAXY.width} ${GALAXY.height}`} onClick={() => selectSystem(null)}>
          <circle cx={here.x} cy={here.y} r={tank} className="sr-range-tank" />
          <circle cx={here.x} cy={here.y} r={pilot.fuel} className="sr-range-fuel" />
          {sel && <line x1={here.x} y1={here.y} x2={sel.x} y2={sel.y} className={blocker ? 'sr-route blocked' : 'sr-route'} />}
          {systems.map((s) => {
            const visited = pilot.visited.includes(s.id);
            const color = SECURITY[s.security]!.color;
            return (
              <g
                key={s.id}
                className="sr-sys"
                onClick={(e) => {
                  e.stopPropagation();
                  selectSystem(s.id);
                }}
              >
                <circle cx={s.x} cy={s.y} r={2.4} fill="transparent" />
                <circle cx={s.x} cy={s.y} r={visited ? 1 : 0.8} fill={visited ? color : 'none'} stroke={color} strokeWidth={0.3} />
                {s.id === here.id && <circle cx={s.x} cy={s.y} r={2} className="sr-here" />}
                {s.id === mapSelected && <circle cx={s.x} cy={s.y} r={2.2} className="sr-selected" />}
                <text x={s.x} y={s.y - 1.8} className={visited ? 'sr-sys-name visited' : 'sr-sys-name'}>
                  {s.name}
                </text>
              </g>
            );
          })}
        </svg>
        <aside className="sr-sys-info">
          {sel ? (
            <>
              <h3>{sel.name}</h3>
              <div className="sr-sec" style={{ color: SECURITY[sel.security]!.color }}>
                {SECURITY[sel.security]!.name} · {SECURITY[sel.security]!.pirates.join('–')} pirates
              </div>
              <p className="sr-desc">{sel.description}</p>
              <dl>
                <dt>Star</dt>
                <dd>{sel.star.kind}</dd>
                <dt>Distance</dt>
                <dd>{sel.id === here.id ? 'You are here' : `${jumpCost(here, sel).toFixed(1)} ly`}</dd>
                <dt>Charted</dt>
                <dd>{pilot.visited.includes(sel.id) ? 'Yes' : 'No: +150 cr on arrival'}</dd>
              </dl>
              <ul className="sr-planets">
                {sel.planets.map((p) => (
                  <li key={p.id}>
                    <span>{p.name}</span>
                    <span className="sr-dim">
                      {p.kind}
                      {p.ringed ? ', ringed' : ''}
                    </span>
                    {pilot.surveyed.includes(p.id) ? <span className="sr-ok">surveyed</span> : <span className="sr-dim">unsurveyed</span>}
                  </li>
                ))}
              </ul>
              {sel.id !== here.id && (
                <>
                  <button className="sr-btn primary" disabled={!!blocker} onClick={() => engine.jump(sel.id)}>
                    Jump · {jumpCost(here, sel).toFixed(1)} ly
                  </button>
                  {blocker && <p className="sr-warn">{blocker}</p>}
                </>
              )}
            </>
          ) : (
            <>
              <h3>Pick a system</h3>
              <p className="sr-desc">
                You are at <b>{here.name}</b> with {pilot.fuel.toFixed(1)} ly of fuel. The solid ring shows how far you can jump now;
                the dashed ring is your full tank.
              </p>
              <ul className="sr-legend">
                {SECURITY.map((s) => (
                  <li key={s.name}>
                    <i style={{ background: s.color }} /> {s.name}: {s.pirates.join('–')} pirates, bounty ×{s.bountyMult}
                  </li>
                ))}
                <li>
                  <i className="hollow" /> Not yet charted · nearest: {nearestUncharted(engine.galaxy.systems, here, pilot.visited)}
                </li>
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function nearestUncharted(systems: { id: number; x: number; y: number; name: string }[], here: { x: number; y: number }, visited: number[]) {
  const left = systems.filter((s) => !visited.includes(s.id)).sort((a, b) => distance(here, a) - distance(here, b));
  return left[0] ? `${left[0].name} (${distance(here, left[0]).toFixed(1)} ly)` : 'none, you have charted them all!';
}
