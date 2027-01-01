// Spatial ice pebble & persistent broom-glaze field.
// Sweeping polishes micro-pebbles into a glossy melt ribbon that cuts friction and straightens curl
// both for the active running stone and (partially) for subsequent stones thrown over that lane in the same end.

import { SHEET, PHYSICS } from './config.js';

const COLS = 152;
const ROWS = 48;

export class IceField {
  constructor() {
    this.cols = COLS;
    this.rows = ROWS;
    this.glaze = new Float32Array(COLS * ROWS);
    // Visual ribbons of swept strokes for silky top-down rendering
    this.trails = [];
    this.activeTrail = null;
  }

  resetForEnd() {
    this.glaze.fill(0);
    this.trails = [];
    this.activeTrail = null;
  }

  cloneForRollout() {
    const copy = new IceField();
    copy.glaze.set(this.glaze);
    return copy;
  }

  worldToGrid(x, y) {
    const u = (x - SHEET.X_MIN) / (SHEET.X_MAX - SHEET.X_MIN);
    const v = (y + SHEET.HALF_WIDTH) / (SHEET.HALF_WIDTH * 2);
    const c = Math.floor(u * this.cols);
    const r = Math.floor(v * this.rows);
    return { c, r };
  }

  /** Sample persistent glaze polish [0..1] at world position (x, y). */
  sampleGlaze(x, y) {
    const { c, r } = this.worldToGrid(x, y);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return 0;
    return this.glaze[r * this.cols + c];
  }

  /** Compute combined drag and curl multipliers at (x, y) given active sweep intensity [0..1] and mode ('carry'|'carve'). */
  getSurfaceFactors(x, y, activeSweep = 0, sweepMode = 'carry') {
    const g = this.sampleGlaze(x, y);
    const persistentDrag = 1 - g * PHYSICS.GLAZE_MAX_DRAG_REDUCTION;
    const persistentCurl = 1 - g * PHYSICS.GLAZE_MAX_CURL_REDUCTION;

    if (sweepMode === 'carve' && activeSweep > 0.02) {
      // Directional carve sweeping scrubs the outer shoulder: keeps slight carry while sharpening late break curl
      const carveDrag = 1 - activeSweep * (1 - PHYSICS.CARVE_SWEEP_DRAG_MULT);
      const carveCurl = 1 + activeSweep * (PHYSICS.CARVE_SWEEP_CURL_MULT - 1);
      return {
        glaze: g,
        dragMult: Math.min(persistentDrag, carveDrag),
        curlMult: persistentCurl * carveCurl,
      };
    }

    const activeDrag = 1 - activeSweep * (1 - PHYSICS.ACTIVE_SWEEP_DRAG_MULT);
    const activeCurl = 1 - activeSweep * (1 - PHYSICS.ACTIVE_SWEEP_CURL_MULT);

    return {
      glaze: g,
      dragMult: Math.min(persistentDrag, activeDrag) * (1 - 0.04 * g * activeSweep),
      curlMult: Math.min(persistentCurl, activeCurl),
    };
  }

  /** Begin recording a visual brush trail for a newly delivered stone. */
  beginStoneTrail(team, stoneId) {
    this.activeTrail = {
      team,
      stoneId,
      points: [],
      endAge: 0,
    };
    this.trails.push(this.activeTrail);
    // Keep up to 12 trails per end
    if (this.trails.length > 12) this.trails.shift();
  }

  endStoneTrail() {
    this.activeTrail = null;
  }

  /**
   * Apply active broom sweeping ahead of the moving stone.
   * Writes glaze into the 2D ice grid and records high-resolution stroke geometry.
   */
  applySweep(x, y, dirX, dirY, intensity, dt, recordVisual = true, sweepMode = 'carry') {
    if (intensity <= 0.02) return;
    // Sweep head operates ~0.42 m in front of the stone running band
    const bx = x + dirX * 0.42;
    const by = y + dirY * 0.42;

    const { c, r } = this.worldToGrid(bx, by);
    const radiusCols = 2;
    const radiusRows = 2;
    const gain = intensity * dt * (sweepMode === 'carve' ? 1.4 : 2.5);

    for (let dr = -radiusRows; dr <= radiusRows; dr++) {
      const rr = r + dr;
      if (rr < 0 || rr >= this.rows) continue;
      for (let dc = -radiusCols; dc <= radiusCols; dc++) {
        const cc = c + dc;
        if (cc < 0 || cc >= this.cols) continue;
        const dist = Math.hypot(dc / radiusCols, dr / radiusRows);
        if (dist > 1.05) continue;
        const falloff = Math.max(0, 1 - dist);
        const idx = rr * this.cols + cc;
        this.glaze[idx] = Math.min(1, this.glaze[idx] + gain * falloff);
      }
    }

    if (recordVisual && this.activeTrail) {
      const pts = this.activeTrail.points;
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(bx - prev.x, by - prev.y) >= 0.085) {
        pts.push({ x: bx, y: by, intensity, dirX, dirY, mode: sweepMode });
      }
    }
  }

  /** Gently refreeze/age visual trails between stones while preserving lane state for the current end. */
  ageBetweenStones() {
    for (let i = 0; i < this.glaze.length; i++) {
      this.glaze[i] *= 0.86;
    }
    for (const trail of this.trails) {
      trail.endAge += 1;
    }
  }

  /** Aggregate glaze coverage metric (%) along the delivery lane for HUD telemetry. */
  getAverageLaneGlaze() {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < this.glaze.length; i++) {
      if (this.glaze[i] > 0.04) {
        sum += this.glaze[i];
        count++;
      }
    }
    if (count === 0) return 0;
    return Math.min(100, Math.round((sum / 18) * 100));
  }
}
