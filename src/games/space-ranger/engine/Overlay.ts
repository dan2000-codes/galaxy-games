/**
 * The 2D cockpit overlay, drawn every frame on a canvas over the 3D view:
 * crosshair, steering cursor, target brackets with lead pip, off-screen arrows, waypoints, radar.
 */
import * as THREE from 'three';
import { WORLD } from '../config';

export interface Contact {
  pos: THREE.Vector3;
  kind: 'pirate' | 'station' | 'planet';
  label?: string;
  /** 0..1 for pirates. */
  health?: number;
  targeted?: boolean;
  /** Planet radius, so markers sit on the surface distance. */
  radius?: number;
}

const COLORS = { pirate: '#ff4a4a', station: '#3dff9a', planet: '#5ff3f0' };
const _v = new THREE.Vector3();
const _inv = new THREE.Quaternion();

const fmtDist = (d: number) => (d >= 1000 ? `${(d / 1000).toFixed(1)}k` : `${Math.round(d)}`);

export class Overlay {
  private readonly ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  /** Full-screen white-blue flash (hyperspace entry/exit). */
  flash(alpha: number) {
    this.ctx.fillStyle = `rgba(220,240,255,${alpha})`;
    this.ctx.fillRect(0, 0, this.w, this.h);
  }

  /** Screen position of a world point, or null when it's behind the camera. */
  private project(p: THREE.Vector3, camera: THREE.PerspectiveCamera) {
    _v.copy(p).applyMatrix4(camera.matrixWorldInverse);
    if (_v.z > -1) return null;
    _v.applyMatrix4(camera.projectionMatrix);
    return { x: (_v.x * 0.5 + 0.5) * this.w, y: (-_v.y * 0.5 + 0.5) * this.h };
  }

  draw(opts: {
    camera: THREE.PerspectiveCamera;
    shipPos: THREE.Vector3;
    shipQuat: THREE.Quaternion;
    contacts: Contact[];
    lead: THREE.Vector3 | null;
    steer: { x: number; y: number } | null;
    hitFlash: number;
    /** Touch controls fill the bottom-right corner: draw the radar top right, under the ship bars. */
    radarTop?: boolean;
  }) {
    const { ctx } = this;
    const { camera, shipPos, contacts } = opts;
    this.clear();
    const cx = this.w / 2, cy = this.h / 2;
    ctx.lineWidth = 1.5;
    ctx.font = '600 11px "Exo 2", sans-serif';
    ctx.textAlign = 'center';

    if (opts.hitFlash > 0) {
      const g = ctx.createRadialGradient(cx, cy, Math.min(cx, cy) * 0.6, cx, cy, Math.max(cx, cy) * 1.2);
      g.addColorStop(0, 'rgba(255,40,40,0)');
      g.addColorStop(1, `rgba(255,40,40,${0.45 * opts.hitFlash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // Crosshair: where your guns point (the ship's nose direction, projected).
    const aim = this.project(_v.set(0, 0, -2000).applyQuaternion(opts.shipQuat).add(shipPos).clone(), camera) ?? { x: cx, y: cy };
    ctx.strokeStyle = 'rgba(125,252,255,0.85)';
    ctx.beginPath();
    ctx.arc(aim.x, aim.y, 10, 0, Math.PI * 2);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ctx.moveTo(aim.x + dx * 14, aim.y + dy * 14);
      ctx.lineTo(aim.x + dx * 22, aim.y + dy * 22);
    }
    ctx.stroke();

    // Steering cursor (the mouse "stick").
    if (opts.steer) {
      const half = Math.min(this.w, this.h) / 2;
      const sx = cx + opts.steer.x * half, sy = cy + opts.steer.y * half;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const c of contacts) {
      const color = COLORS[c.kind];
      const raw = c.pos.distanceTo(shipPos);
      const dist = Math.max(0, raw - (c.radius ?? 0));
      const s = this.project(c.pos, camera);
      const onScreen = s && s.x > 0 && s.x < this.w && s.y > 0 && s.y < this.h;
      if (onScreen && s) {
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        if (c.kind === 'pirate') {
          const size = Math.max(10, Math.min(40, 6000 / Math.max(raw, 1)));
          this.brackets(s.x, s.y, size + (c.targeted ? 6 : 0), c.targeted ? 2.5 : 1.2);
          if (c.targeted) {
            ctx.fillText(`${c.label ?? ''}  ${fmtDist(dist)}`, s.x, s.y - size - 12);
            ctx.fillStyle = 'rgba(255,74,74,0.25)';
            ctx.fillRect(s.x - 20, s.y + size + 8, 40, 4);
            ctx.fillStyle = color;
            ctx.fillRect(s.x - 20, s.y + size + 8, 40 * (c.health ?? 1), 4);
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(s.x, s.y - 7);
          ctx.lineTo(s.x + 7, s.y);
          ctx.lineTo(s.x, s.y + 7);
          ctx.lineTo(s.x - 7, s.y);
          ctx.closePath();
          ctx.stroke();
          ctx.fillText(`${c.label ?? ''}  ${fmtDist(dist)}`, s.x, s.y - 12);
        }
      } else if (c.targeted || c.kind === 'station') {
        this.edgeArrow(c.pos, camera, color, c.kind === 'station' ? 'STATION' : fmtDist(dist));
      }
    }

    if (opts.lead) {
      const s = this.project(opts.lead, camera);
      if (s) {
        ctx.strokeStyle = '#ffdd33';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
        ctx.moveTo(s.x - 9, s.y);
        ctx.lineTo(s.x + 9, s.y);
        ctx.stroke();
      }
    }

    this.radar(shipPos, opts.shipQuat, contacts, !!opts.radarTop);
  }

  private brackets(x: number, y: number, s: number, lw: number) {
    const { ctx } = this;
    const k = s * 0.4;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      ctx.moveTo(x + sx * s, y + sy * s - sy * k);
      ctx.lineTo(x + sx * s, y + sy * s);
      ctx.lineTo(x + sx * s - sx * k, y + sy * s);
    }
    ctx.stroke();
    ctx.lineWidth = 1.5;
  }

  /** Arrow on the screen edge pointing toward an off-screen object. */
  private edgeArrow(p: THREE.Vector3, camera: THREE.PerspectiveCamera, color: string, label: string) {
    const { ctx } = this;
    _v.copy(p).applyMatrix4(camera.matrixWorldInverse);
    let a = Math.atan2(-_v.y, _v.x);
    if (_v.x === 0 && _v.y === 0) a = Math.PI / 2;
    const rx = this.w / 2 - 46, ry = this.h / 2 - 46;
    const x = this.w / 2 + Math.cos(a) * rx, y = this.h / 2 + Math.sin(a) * ry;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-6, -8);
    ctx.lineTo(-6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.fillText(label, x - Math.cos(a) * 24, y - Math.sin(a) * 24 + 4);
  }

  /** Top-down radar: forward is up. Above/below you is shown with ▲/▼. */
  private radar(shipPos: THREE.Vector3, q: THREE.Quaternion, contacts: Contact[], top: boolean) {
    const { ctx } = this;
    const R = Math.min(78, this.h * 0.11);
    const x0 = this.w - R - 18, y0 = top ? 176 + R : this.h - R - 18;
    ctx.fillStyle = 'rgba(6,14,30,0.6)';
    ctx.strokeStyle = 'rgba(95,243,240,0.35)';
    ctx.beginPath();
    ctx.arc(x0, y0, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x0, y0, R / 2, 0, Math.PI * 2);
    ctx.moveTo(x0 - R, y0);
    ctx.lineTo(x0 + R, y0);
    ctx.moveTo(x0, y0 - R);
    ctx.lineTo(x0, y0 + R);
    ctx.strokeStyle = 'rgba(95,243,240,0.12)';
    ctx.stroke();
    _inv.copy(q).invert();
    for (const c of contacts) {
      _v.copy(c.pos).sub(shipPos).applyQuaternion(_inv);
      const d = Math.hypot(_v.x, _v.z);
      const k = Math.min(1, d / WORLD.radarRange) / (d || 1);
      const x = x0 + _v.x * k * R, y = y0 + _v.z * k * R;
      ctx.fillStyle = COLORS[c.kind];
      ctx.beginPath();
      if (_v.y > 150) {
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x + 4, y + 3);
        ctx.lineTo(x - 4, y + 3);
      } else if (_v.y < -150) {
        ctx.moveTo(x, y + 4);
        ctx.lineTo(x + 4, y - 3);
        ctx.lineTo(x - 4, y - 3);
      } else ctx.arc(x, y, c.targeted ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x0 - 1.5, y0 - 1.5, 3, 3);
  }
}
