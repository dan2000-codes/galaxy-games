/**
 * The 2D layer over the 3D machine: the backbox with its dot-matrix display, effects (drawn
 * through the 3D camera so they sit on the table), mission timer, and the attract / pause text.
 */
import { paintHeader } from './art';
import { H, HEADER, W } from './constants';
import type { Project } from './fx';
import type { Game } from './Game';
import { MISSIONS } from './rules';
import { CX, PLANET_COLORS } from './table';

const FONT = "'Orbitron', sans-serif";

export class Overlay {
  private header: HTMLCanvasElement | null = null;
  private headerRs = 0;

  draw(ctx: CanvasRenderingContext2D, g: Game, rs: number, proj: Project) {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    g.fx.draw(ctx, proj);

    if (!this.header || this.headerRs !== rs) {
      this.header = paintHeader(rs);
      this.headerRs = rs;
    }
    ctx.drawImage(this.header, 0, 0, W, HEADER);
    g.dmd.draw(ctx, 70, 14, 360, 74, rs, g.dmdIdle(), g.t);
    if (g.state === 'play' || g.state === 'tally')
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k < g.rules.ball ? '#ff8a1e' : '#3a2410';
        ctx.beginPath();
        ctx.arc(CX + 7 + k * 10, 92, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    this.timers(ctx, g);
    g.fx.drawFlash(ctx, W, H);
    if (g.state === 'attract') this.attract(ctx, g, proj);
    if (g.paused) this.paused(ctx, g);
  }

  /** A shrinking bar under the backbox while a mission or Galactic Core is running. */
  private timers(ctx: CanvasRenderingContext2D, g: Game) {
    const r = g.rules;
    let frac = 0;
    let color = '';
    let text = '';
    if (r.wizard > 0) {
      frac = r.wizard / 45;
      color = '#ffffff';
      text = 'GALACTIC CORE';
    } else if (r.mission) {
      const m = MISSIONS[r.mission.index]!;
      frac = r.mission.time / 30;
      color = PLANET_COLORS[r.mission.index]!;
      text = `${m.name}  ${r.mission.progress}/${m.target} ${m.goal}`;
    } else return;
    const y = HEADER + 4;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(20, y, W - 40, 16);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(20, y, (W - 40) * frac, 16);
    ctx.globalAlpha = 1;
    ctx.font = `800 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#05030a';
    ctx.fillText(text, W / 2, y + 8.5);
  }

  private attract(ctx: CanvasRenderingContext2D, g: Game, proj: Project) {
    const [x, y] = proj(CX, 800, 20);
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(g.t * 4);
    ctx.font = `900 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    const msg = g.touch ? 'TAP TO START' : 'PRESS ENTER';
    ctx.strokeText(msg, x, y);
    ctx.fillStyle = '#ffdd33';
    ctx.fillText(msg, x, y);
    ctx.globalAlpha = 1;
  }

  private paused(ctx: CanvasRenderingContext2D, g: Game) {
    ctx.fillStyle = 'rgba(4,3,14,0.6)';
    ctx.fillRect(0, HEADER, W, H - HEADER);
    ctx.font = `900 32px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PAUSED', CX, 460);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = '#8fa3c8';
    ctx.fillText(g.touch ? 'TAP TO RESUME' : 'PRESS P TO RESUME', CX, 500);
  }
}
